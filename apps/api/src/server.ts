import { scope, loadAccess } from "./scope.js";
import helmet from "helmet";
import express, { type RequestHandler } from "express";
import cors from "cors";
import { createServer } from "node:http";
import { createHash, randomBytes } from "node:crypto";
import { Server } from "socket.io";
import mongoose from "mongoose";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { authRouter, auth, optionalAuth, staff, verify } from "./auth.js";
import bcrypt from "bcryptjs";
import { isOpenAt } from "./hours.js";
import { inventory } from "./inventory.js";
import { needed } from "./stock.js";
import { payments, methods } from "./payments.js";
import { summarise, type SaleOrder } from "./summary.js";
import { notify } from "./notify.js";
import { admin, audit } from "./admin.js";
import { applyPromo } from "./promo.js";
import { reviews } from "./reviews.js";
import { marketplace, liveBranches } from "./marketplace.js";
import { priceItem } from "./pricing.js";
import {
  Review,
  Session,
  Restaurant,
  Promo,
  Notification,
  Ingredient,
  Movement,
  Category,
  Branch,
  User,
  Food,
  Order,
} from "./models.js";
import { steps } from "./flow.js";

const { MONGODB_URI, JWT_SECRET, WEB_ORIGIN, PORT = "4000" } = process.env;
if (!MONGODB_URI || !JWT_SECRET)
  throw new Error("Set MONGODB_URI and JWT_SECRET");
const origins = (WEB_ORIGIN ?? "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim().replace(/\/$/, ""))
  .filter(Boolean);
const app = express();
app.set("trust proxy", 1);
const corsOptions = {
  origin: (
    origin: string | undefined,
    callback: (error: Error | null, allow?: boolean) => void,
  ) => callback(null, !origin || origins.includes(origin.replace(/\/$/, ""))),
  credentials: true,
};
app.use(
  helmet(),
  cors(corsOptions),
  express.json({
    limit: "50kb",
    verify: (req, _res, buf) => {
      (req as any).raw = buf;
    },
  }),
);
const http = createServer(app);
const io = new Server(http, { cors: corsOptions });

io.on("connection", async (s) => {
  s.on("track", (n: unknown) => {
    if (typeof n === "string" && n.startsWith("ORD-")) s.join(n);
  });
  try {
    const u = verify(s.handshake.auth.token);
    const access = await loadAccess(u.sub);
    if (!access) throw new Error("off");
    s.join("user:" + u.sub);
    if (u.role !== "customer")
      s.join(
        u.role === "superadmin"
          ? ["all"]
          : access.branches.map((b) => "branch:" + b),
      );
  } catch {
    /* customer */
  }
});
const changed = (n: string, branch: unknown) => {
  notify(n)
    .catch((e) => {
      console.error(e);
      return [] as string[];
    })
    .then((users) =>
      io
        .to(["all", "branch:" + String(branch), n, ...users])
        .emit("order:changed", n),
    );
};
const wrap =
  (fn: RequestHandler): RequestHandler =>
  (req, res, next) =>
    Promise.resolve(fn(req, res, next)).catch(next);
app.use(audit);
app.use(rateLimit({ windowMs: 60_000, limit: 600 }));
app.get("/api/health", (_req, res) => {
  res
    .status(mongoose.connection.readyState === 1 ? 200 : 503)
    .json({ ok: mongoose.connection.readyState === 1 });
});
app.use("/api/auth", authRouter);
app.use("/api", admin);
app.use("/api", reviews);
app.use("/api", marketplace);
app.use("/api/inventory", inventory);
const stockOf = async (branchId: string) =>
  new Map(
    (await Ingredient.find({ branchId }).lean()).map((i) => [
      String(i._id),
      i.quantity,
    ]),
  );
const id = z.string().regex(/^[a-f\d]{24}$/);
app.get(
  "/api/branches",
  optionalAuth,
  wrap(async (req, res) => {
    const u = res.locals.user;
    const filter: Record<string, unknown> =
      u?.role === "superadmin"
        ? {}
        : {
            $or: [
              { _id: { $in: await liveBranches() } },
              ...(u ? [{ _id: { $in: u.branches } }] : []),
            ],
          };
    if (req.query.mine && u && u.role !== "superadmin")
      filter._id = { $in: u.branches };
    if (req.query.restaurant)
      filter.restaurantId = id.parse(req.query.restaurant);
    const list = await Branch.find(filter).sort({ name: 1 });
    const names = new Map(
      (
        await Restaurant.find({
          _id: { $in: list.map((b) => b.restaurantId) },
        }).lean()
      ).map((r) => [String(r._id), r.name]),
    );
    res.json(
      list.map((b) => ({
        ...b.toObject(),
        restaurantName: names.get(String(b.restaurantId)),
        openNow: isOpenAt(b),
        methods: methods(b),
      })),
    );
  }),
);
app.get(
  "/api/branches/:id/delivery-range",
  wrap(async (req, res) => {
    const fees = (
      await User.find({
        role: "delivery",
        branchId: id.parse(req.params.id),
        active: { $ne: false },
        available: { $ne: false },
        deliveryFee: { $ne: null },
      })
        .select("deliveryFee")
        .lean()
    ).map((u) => u.deliveryFee!);
    res.json(
      fees.length ? { min: Math.min(...fees), max: Math.max(...fees) } : null,
    );
  }),
);
app.get(
  "/api/foods",
  wrap(async (req, res) => {
    const branchId = id.parse(req.query.branch);
    if (!(await liveBranches()).some((b) => String(b) === branchId))
      return void res.json([]);
    const stock = await stockOf(branchId);
    const foods = await Food.find({ branchId, available: true }).lean();
    res.json(
      foods
        .filter(
          (f) =>
            f.ignoreStock ||
            f.recipe.every(
              (r) => (stock.get(String(r.ingredientId)) ?? 0) >= r.qty!,
            ),
        )
        .map(({ recipe, ignoreStock, ...f }) => f),
    );
  }),
);
const newOrder = z
  .object({
    scheduledFor: z.coerce.date().optional(),
    code: z.string().trim().toUpperCase().max(20).default(""),
    branchId: z.string().regex(/^[a-f\d]{24}$/),
    method: z
      .enum(["cash", "paystack", "flutterwave", "transfer"])
      .default("cash"),
    email: z.string().email().optional(),
    customer: z.object({
      name: z.string().trim().min(2).max(80),
      phone: z
        .string()
        .regex(/^(\+234|0)\d{10}$/, "Enter a Nigerian phone number"),
    }),
    type: z.enum(["delivery", "pickup"]),
    address: z.string().max(300).default(""),
    notes: z.string().max(300).default(""),
    items: z
      .array(
        z.object({
          foodId: z.string().regex(/^[a-f\d]{24}$/),
          qty: z.number().int().min(1).max(50),
          options: z.array(z.string()).max(20).default([]),
        }),
      )
      .min(1)
      .max(30),
  })
  .refine(
    (o) => o.type === "pickup" || o.address.trim().length > 5,
    "Enter a delivery address",
  )
  .refine(
    (o) => !["paystack", "flutterwave"].includes(o.method) || !!o.email,
    "Enter your email to pay online",
  );

app.post(
  "/api/orders",
  rateLimit({ windowMs: 60_000, limit: 10 }),
  optionalAuth,
  wrap(async (req, res) => {
    const b = newOrder.parse(req.body);
    const branch = await Branch.findById(b.branchId);
    if (
      !branch ||
      !isOpenAt(branch, b.scheduledFor) ||
      !(await liveBranches()).some((x) => String(x) === branch.id)
    )
      return void res
        .status(409)
        .json({
          error: b.scheduledFor
            ? "The branch is closed at that time"
            : "This branch is closed",
        });
    if (!methods(branch).includes(b.method))
      return void res
        .status(409)
        .json({ error: "That payment method isn't available" });
    if (!branch[b.type])
      return void res
        .status(409)
        .json({ error: `This branch doesn't offer ${b.type}` });
    const foods = await Food.find({
      branchId: branch._id,
      _id: { $in: b.items.map((i) => i.foodId) },
      available: true,
    });
    const items = b.items.map((i) => {
      const f = foods.find((x) => x.id === i.foodId);
      const p = f && priceItem(f as any, i.options);
      return p && { foodId: f!._id, ...p, qty: i.qty };
    });
    if (items.some((i) => !i))
      return void res
        .status(409)
        .json({ error: "An item is no longer available" });
    const lead =
      (branch.prepMinutes +
        (b.type === "delivery" ? branch.deliveryMinutes : 0)) *
      60_000;
    const wait = b.scheduledFor ? b.scheduledFor.getTime() - Date.now() : 0;
    if (b.scheduledFor && (wait < lead || wait > 7 * 86_400_000))
      return void res
        .status(409)
        .json({
          error: `Choose a time at least ${lead / 60_000} minutes from now and within 7 days`,
        });
    const stock = await stockOf(branch.id);
    if (
      [
        ...needed(
          b.items,
          foods.filter((f) => !f.ignoreStock),
        ),
      ].some(([k, q]) => q > (stock.get(k) ?? 0))
    )
      return void res
        .status(409)
        .json({
          error: "Not enough stock for this order. Reduce the quantity.",
        });
    const subtotal = items.reduce((s, i) => s + i!.price * i!.qty, 0);
    if (subtotal < branch.minOrder)
      return void res
        .status(409)
        .json({ error: "Minimum order is ₦" + branch.minOrder });
    const userId =
      res.locals.user?.role === "customer" ? res.locals.user.sub : undefined;
    const method = {
      paystack: "Paystack",
      flutterwave: "Flutterwave",
      transfer: "Bank Transfer",
      cash: b.type === "delivery" ? "Cash on Delivery" : "Cash at Pickup",
    }[b.method];
    const number = "ORD-" + randomBytes(8).toString("hex").toUpperCase();
    let problem = "";
    await mongoose.connection
      .transaction(async (session) => {
        problem = "";
        let discount = 0,
          freeDelivery = false;
        if (b.code) {
          // Writing the promo first makes concurrent uses of one code run one at a time.
          const p = await Promo.findOneAndUpdate(
            { code: b.code },
            { $inc: { used: 1 } },
            { session },
          );
          const r = applyPromo(
            p,
            branch.id,
            b.type,
            subtotal,
            new Date(),
            String(branch.restaurantId),
          );
          const mine = p?.perCustomer
            ? await Order.countDocuments({
                promoCode: b.code,
                "customer.phone": b.customer.phone,
                status: { $nin: ["Cancelled", "Rejected"] },
              }).session(session)
            : 0;
          problem =
            r.error ??
            (p!.usageLimit && p!.used >= p!.usageLimit
              ? "That code has been used up"
              : p!.perCustomer && mine >= p!.perCustomer
                ? "You've already used that code"
                : "");
          if (problem) throw new Error("promo");
          discount = r.discount!;
          freeDelivery = r.freeDelivery!;
        }
        // The rider's price is added when staff pick one; null means "not priced yet".
        const deliveryFee = b.type === "delivery" && !freeDelivery ? null : 0;
        const tax = Math.round(
            ((subtotal - discount) * branch.taxPercent) / 100,
          ),
          total = subtotal - discount + tax;
        if (b.method !== "cash" && total < 100) {
          problem = "Choose cash for this order total";
          throw new Error("promo");
        }
        await Order.create(
          [
            {
              ...b,
              userId,
              items,
              subtotal,
              discount,
              promoCode: b.code || undefined,
              deliveryFee,
              freeDelivery,
              tax,
              total,
              number,
              etaAt: b.scheduledFor ?? new Date(Date.now() + lead),
              payment: { method, email: b.email },
              history: [{ to: "Pending", by: "customer", at: new Date() }],
            },
          ],
          { session },
        );
      })
      .catch((e) => {
        if (!problem) throw e;
      });
    if (problem) return void res.status(409).json({ error: problem });
    const o = { number, branchId: branch._id };
    if (userId && b.type === "delivery") {
      const u = await User.findById(userId).select("addresses").lean(),
        address = b.address.trim();
      await User.updateOne(
        { _id: userId },
        {
          addresses: [
            address,
            ...(u?.addresses ?? []).filter((a) => a !== address),
          ].slice(0, 5),
        },
      );
    }
    if (userId)
      await User.updateOne(
        { _id: userId },
        { $unset: { ["carts." + b.branchId]: 1 } },
      );
    changed(o.number, o.branchId);
    res.status(201).json({ number: o.number });
  }),
);
app.get(
  "/api/orders/track/:number",
  wrap(async (req, res) => {
    const o = await Order.findOne({ number: req.params.number })
      .select(
        "-_id number status type items total payment.method payment.status createdAt etaAt deliveryFee history.to history.at history.reason",
      )
      .lean();
    if (!o) return void res.status(404).json({ error: "Order not found" });
    const full = await Order.findOne({ number: req.params.number })
      .select("rider status branchId")
      .lean();
    const rider =
      full?.rider?.acceptedAt &&
      ["Ready", "Out for Delivery", "Delivery Failed"].includes(full.status!)
        ? await User.findOne({ email: full.rider.email })
            .select("-_id name phone")
            .lean()
        : null;
    const bank =
      o.payment?.method === "Bank Transfer"
        ? (await Branch.findById(full!.branchId))?.bankDetails
        : undefined;
    res.json({ ...o, rider, bank });
  }),
);
app.get(
  "/api/my/orders",
  auth,
  wrap(async (_req, res) => {
    res.json(
      await Order.find({ userId: res.locals.user.sub })
        .sort({ createdAt: -1 })
        .limit(50)
        .select("-_id number status total createdAt")
        .lean(),
    );
  }),
);
app.get(
  "/api/orders",
  auth,
  staff,
  wrap(async (_req, res) => {
    const { role } = res.locals.user;
    const filter: Record<string, unknown> =
      role === "kitchen"
        ? { status: { $in: ["Confirmed", "Preparing", "Ready"] } }
        : role === "delivery"
          ? {
              "rider.email": res.locals.user.email,
              status: {
                $in: [
                  "Pending",
                  "Confirmed",
                  "Preparing",
                  "Ready",
                  "Out for Delivery",
                  "Delivery Failed",
                ],
              },
            }
          : {};
    const list = await Order.find({ ...filter, ...scope(res.locals.user) })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    const prep = new Map(
      (await Branch.find()).map((b) => [b.id, b.prepMinutes]),
    );
    res.json(
      list.map((o) => {
        const full = {
          ...o,
          prepMinutes: prep.get(String(o.branchId)) ?? 30,
          next: steps(o, role, res.locals.user.email),
        };
        if (role !== "kitchen") return full;
        const { customer, address, payment, userId, ...ticket } = full; // the kitchen only needs what to cook
        return ticket;
      }),
    );
  }),
);
app.patch(
  "/api/orders/:number/status",
  auth,
  staff,
  wrap(async (req, res) => {
    const b = z
      .object({
        status: z.string(),
        reason: z.string().trim().max(200).optional(),
      })
      .parse(req.body);
    const { role, email } = res.locals.user;
    const o = await Order.findOne({
      number: req.params.number,
      ...scope(res.locals.user),
    });
    if (!o) return void res.status(404).json({ error: "Order not found" });
    if (!steps(o, role, email).includes(b.status))
      return void res.status(409).json({ error: "That change isn't allowed" });
    if (
      ["Rejected", "Cancelled", "Delivery Failed", "Delivered"].includes(
        b.status,
      ) &&
      !b.reason
    )
      return void res
        .status(400)
        .json({
          error:
            b.status === "Delivered"
              ? "Enter who received the order"
              : "Give a reason",
        });
    const paid =
      ["Delivered", "Collected"].includes(b.status) &&
      !!o.payment?.method?.startsWith("Cash");
    const at =
      b.status === "Confirmed" ? await Branch.findById(o.branchId) : null;
    const etaAt =
      at &&
      !o.scheduledFor &&
      new Date(
        Date.now() +
          (at.prepMinutes + (o.type === "delivery" ? at.deliveryMinutes : 0)) *
            60_000,
      );
    let moved = false;
    await mongoose.connection.transaction(async (session) => {
      const r = await Order.updateOne(
        { _id: o._id, status: o.status },
        {
          $set: {
            status: b.status,
            ...(etaAt && { etaAt }),
            ...(paid && { "payment.status": "Successful" }),
          },
          $push: {
            history: {
              from: o.status,
              to: b.status,
              by: email,
              reason: b.reason,
              at: new Date(),
            },
          },
        },
        { session },
      );
      moved = r.modifiedCount === 1;
      if (moved && o.promoCode && ["Rejected", "Cancelled"].includes(b.status))
        await Promo.updateOne(
          { code: o.promoCode },
          { $inc: { used: -1 } },
          { session },
        );
      if (!moved || b.status !== "Preparing") return;
      const meals = await Food.find({
        _id: { $in: o.items.map((i) => i.foodId) },
      }).session(session);
      for (const [ingredientId, qty] of needed(o.items, meals)) {
        const item = await Ingredient.findByIdAndUpdate(
          ingredientId,
          { $inc: { quantity: -qty } },
          { session, returnDocument: "after" },
        );
        if (item)
          await Movement.create(
            [
              {
                branchId: item.branchId,
                ingredient: item.name,
                type: "used",
                change: -qty,
                note: o.number,
                by: email,
              },
            ],
            { session },
          );
      }
    });
    if (!moved)
      return void res
        .status(409)
        .json({ error: "Order already changed. Refresh." });
    changed(o.number, o.branchId);
    res.json({ ok: true });
  }),
);
const food = z.object({
  name: z.string().trim().min(2).max(80),
  category: z.string().trim().min(2).max(40),
  price: z.number().int().min(0),
  available: z.boolean(),
  featured: z.boolean().optional(),
  salePrice: z.number().int().min(0).optional(),
  image: z
    .union([z.string().url().startsWith("https://"), z.literal("")])
    .optional(),
  options: z
    .array(
      z.object({
        group: z.enum(["size", "extra"]),
        name: z.string().trim().min(1).max(40),
        price: z.number().int().min(0),
      }),
    )
    .max(20)
    .optional(),
});
const office: RequestHandler = (_req, res, next) =>
  ["superadmin", "admin", "manager"].includes(res.locals.user.role)
    ? next()
    : void res.status(403).json({ error: "Not allowed" });
app.get(
  "/api/admin/foods",
  auth,
  office,
  wrap(async (_req, res) => {
    res.json(
      await Food.find(scope(res.locals.user))
        .sort({ category: 1, name: 1 })
        .lean(),
    );
  }),
);
app.post(
  "/api/foods",
  auth,
  office,
  wrap(async (req, res) => {
    const u = res.locals.user;
    const data = food.parse(req.body),
      target = id.parse(req.body.branchId ?? u.branch);
    if (u.role !== "superadmin" && !u.branches.includes(target))
      return void res.status(403).json({ error: "Not your branch" });
    if (!(await Category.exists({ name: data.category })))
      return void res
        .status(400)
        .json({ error: "Choose an existing category" });
    res.status(201).json(await Food.create({ ...data, branchId: target }));
  }),
);
app.patch(
  "/api/foods/:id",
  auth,
  office,
  wrap(async (req, res) => {
    const f = await Food.findOneAndUpdate(
      { _id: id.parse(req.params.id), ...scope(res.locals.user) },
      food.partial().parse(req.body),
      { returnDocument: "after" },
    );
    f ? res.json(f) : res.status(404).json({ error: "Meal not found" });
  }),
);

app.use("/api", payments(changed));
const only2: RequestHandler = (_req, res, next) =>
  ["superadmin", "admin", "manager", "kitchen"].includes(res.locals.user.role)
    ? next()
    : void res.status(403).json({ error: "Not allowed" });
app.get(
  "/api/riders",
  auth,
  office,
  wrap(async (_req, res) => {
    const mine = scope(res.locals.user);
    const riders = await User.find({
      role: "delivery",
      active: { $ne: false },
      ...mine,
    })
      .select("-_id email name phone available deliveryFee branchId")
      .lean();
    res.json(
      await Promise.all(
        riders.map(async (r) => {
          const orders = await Order.find({ ...mine, "rider.email": r.email })
            .select("status history")
            .lean();
          const times = orders
            .filter((o) => o.status === "Delivered")
            .map((o) => {
              const at = (s: string) =>
                [...o.history]
                  .reverse()
                  .find((h: { to?: string | null }) => h.to === s)
                  ?.at?.getTime() ?? 0;
              return (at("Delivered") - at("Out for Delivery")) / 60_000;
            });
          return {
            ...r,
            active: orders.filter(
              (o) =>
                !["Delivered", "Cancelled", "Rejected"].includes(o.status!),
            ).length,
            delivered: times.length,
            failed: orders.reduce(
              (n, o) =>
                n + o.history.filter((h) => h.to === "Delivery Failed").length,
              0,
            ),
            minutes: times.length
              ? Math.round(times.reduce((a, b) => a + b, 0) / times.length)
              : null,
          };
        }),
      ),
    );
  }),
);
app.get(
  "/api/me/profile",
  auth,
  staff,
  wrap(async (_req, res) => {
    res.json(
      await User.findById(res.locals.user.sub)
        .select("-_id name phone available deliveryFee")
        .lean(),
    );
  }),
);
app.patch(
  "/api/me/profile",
  auth,
  staff,
  wrap(async (req, res) => {
    const b = z
      .object({
        name: z.string().trim().min(2).max(80),
        phone: z
          .string()
          .regex(/^(\+234|0)\d{10}$/, "Enter a Nigerian phone number"),
        available: z.boolean(),
        deliveryFee: z.number().int().min(0).max(50_000).optional(),
      })
      .parse(req.body);
    await User.updateOne({ _id: res.locals.user.sub }, b);
    res.json({ ok: true });
  }),
);
app.post(
  "/api/orders/:number/reject",
  auth,
  staff,
  wrap(async (req, res) => {
    const r = await Order.updateOne(
      {
        number: req.params.number,
        "rider.email": res.locals.user.email,
        "rider.acceptedAt": null,
      },
      { $unset: { rider: 1 } },
    );
    if (!r.modifiedCount)
      return void res.status(409).json({ error: "Nothing to reject" });
    changed(String(req.params.number), res.locals.user.branch);
    res.json({ ok: true });
  }),
);
app.post(
  "/api/orders/:number/flag",
  auth,
  only2,
  wrap(async (req, res) => {
    const { delayed } = z.object({ delayed: z.boolean() }).parse(req.body);
    const o = await Order.findOneAndUpdate(
      {
        number: req.params.number,
        ...scope(res.locals.user),
        status: { $in: ["Confirmed", "Preparing"] },
      },
      { delayed },
    );
    if (!o)
      return void res
        .status(409)
        .json({ error: "This order isn't in the kitchen" });
    changed(o.number, o.branchId);
    res.json({ ok: true });
  }),
);
app.post(
  "/api/orders/:number/assign-delivery",
  auth,
  office,
  wrap(async (req, res) => {
    const { email } = z.object({ email: z.string().email() }).parse(req.body);
    const o = await Order.findOne({
      number: req.params.number,
      ...scope(res.locals.user),
    });
    const rider =
      o &&
      (await User.findOne({
        email,
        role: "delivery",
        branchId: o.branchId,
        available: { $ne: false },
        active: { $ne: false },
      }));
    if (!o || !rider)
      return void res
        .status(400)
        .json({ error: "Choose an available rider from this branch" });
    // The price is fixed once the order is confirmed or a payment has been started.
    const price =
      o.status === "Pending" && !o.payment!.paidAt && !o.payment!.refs.length;
    if (price && rider.deliveryFee == null)
      return void res
        .status(409)
        .json({ error: "That rider hasn't set a delivery fee yet" });
    const fee = o.freeDelivery ? 0 : rider.deliveryFee!;
    const r = await Order.updateOne(
      {
        _id: o._id,
        type: "delivery",
        status: {
          $in: [
            "Pending",
            "Confirmed",
            "Preparing",
            "Ready",
            "Delivery Failed",
          ],
        },
        ...(price && {
          status: "Pending",
          "payment.paidAt": null,
          "payment.refs.0": { $exists: false },
        }),
      },
      {
        rider: {
          email,
          assignedAt: new Date(),
          assignedBy: res.locals.user.email,
        },
        ...(price && {
          riderFee: rider.deliveryFee,
          deliveryFee: fee,
          total: o.subtotal! - (o.discount ?? 0) + (o.tax ?? 0) + fee,
        }),
      },
    );
    if (!r.matchedCount)
      return void res
        .status(409)
        .json({ error: "This order can't be assigned now" });
    changed(o.number, o.branchId);
    res.json({ ok: true });
  }),
);
app.post(
  "/api/orders/:number/accept",
  auth,
  staff,
  wrap(async (req, res) => {
    const r = await Order.updateOne(
      {
        number: req.params.number,
        ...scope(res.locals.user),
        "rider.email": res.locals.user.email,
        "rider.acceptedAt": null,
      },
      { "rider.acceptedAt": new Date() },
    );
    if (!r.modifiedCount)
      return void res.status(409).json({ error: "Nothing to accept" });
    changed(String(req.params.number), res.locals.user.branch);
    res.json({ ok: true });
  }),
);
const only =
  (...roles: string[]): RequestHandler =>
  (_req, res, next) =>
    roles.includes(res.locals.user.role)
      ? next()
      : void res.status(403).json({ error: "Not allowed" });
const settings = z.object({
  name: z.string().trim().min(2).max(60),
  deliveryFee: z.number().int().min(0).optional(),
  isOpen: z.boolean(),
  address: z.string().max(200).optional(),
  phone: z.string().max(20).optional(),
  opensAt: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .optional(),
  closesAt: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .optional(),
  days: z.array(z.number().int().min(0).max(6)).optional(),
  prepMinutes: z.number().int().min(5).max(240).optional(),
  bankDetails: z.string().max(200).optional(),
  area: z.string().max(60).optional(),
  deliveryMinutes: z.number().int().min(5).max(240).optional(),
  minOrder: z.number().int().min(0).optional(),
  taxPercent: z.number().min(0).max(50).optional(),
  delivery: z.boolean().optional(),
  pickup: z.boolean().optional(),
});
app.post(
  "/api/branches",
  auth,
  only("superadmin", "admin"),
  wrap(async (req, res) => {
    const me = res.locals.user;
    const restaurantId = id.parse(
      me.role === "superadmin" ? req.body.restaurantId : me.restaurantId,
    );
    res
      .status(201)
      .json(
        await Branch.create({
          ...settings.partial({ isOpen: true }).parse(req.body),
          restaurantId,
        }),
      );
  }),
);
app.patch(
  "/api/branches/:id",
  auth,
  only("superadmin", "admin"),
  wrap(async (req, res) => {
    const u = res.locals.user,
      branch = id.parse(req.params.id);
    if (u.role !== "superadmin" && !u.branches.includes(branch))
      return void res.status(403).json({ error: "Not your branch" });
    res.json(
      await Branch.findByIdAndUpdate(
        branch,
        settings.partial().parse(req.body),
        { returnDocument: "after" },
      ),
    );
  }),
);
app.post(
  "/api/staff",
  auth,
  only("superadmin", "admin"),
  wrap(async (req, res) => {
    const b = z
      .object({
        email: z.string().trim().toLowerCase().email(),
        password: z.string().min(10).max(72),
        role: z.enum(["admin", "manager", "kitchen", "delivery"]),
        branchId: id,
      })
      .parse(req.body);
    const me = res.locals.user;
    if (
      me.role !== "superadmin" &&
      (b.role === "admin" || !me.branches.includes(b.branchId))
    )
      return void res
        .status(403)
        .json({ error: "You can only add staff to your own branches" });
    if (await User.exists({ email: b.email }))
      return void res
        .status(409)
        .json({ error: "That email already has an account" });
    await User.create({
      email: b.email,
      role: b.role,
      branchId: b.branchId,
      passwordHash: await bcrypt.hash(b.password, 12),
    });
    res.status(201).json({ ok: true });
  }),
);
const category = z.object({ name: z.string().trim().min(2).max(40) });
app.get(
  "/api/categories",
  wrap(async (_req, res) => {
    res.json(await Category.find().sort({ name: 1 }).lean());
  }),
);
app.post(
  "/api/categories",
  auth,
  only("superadmin"),
  wrap(async (req, res) => {
    const b = category.parse(req.body);
    if (await Category.exists(b))
      return void res.status(409).json({ error: "That category exists" });
    res.status(201).json(await Category.create(b));
  }),
);
app.delete(
  "/api/categories/:id",
  auth,
  only("superadmin"),
  wrap(async (req, res) => {
    const c = await Category.findById(id.parse(req.params.id));
    if (c && (await Food.exists({ category: c.name })))
      return void res
        .status(409)
        .json({ error: "Meals still use this category" });
    await c?.deleteOne();
    res.json({ ok: true });
  }),
);
app.patch(
  "/api/categories/:id",
  auth,
  only("superadmin"),
  wrap(async (req, res) => {
    const b = category.parse(req.body);
    const c = await Category.findById(id.parse(req.params.id));
    if (!c) return void res.status(404).json({ error: "Category not found" });
    if (await Category.exists({ ...b, _id: { $ne: c._id } }))
      return void res.status(409).json({ error: "That category exists" });
    await Food.updateMany({ category: c.name }, { category: b.name });
    c.name = b.name;
    await c.save();
    res.json(c);
  }),
);
app.get(
  "/api/orders/search",
  auth,
  office,
  wrap(async (req, res) => {
    const date = z
      .string()
      .regex(/^(\d{4}-\d{2}-\d{2})?$/)
      .default("");
    const q = z
      .object({
        q: z.string().max(60).default(""),
        status: z.string().default(""),
        type: z.string().default(""),
        payment: z.string().default(""),
        rider: z.string().default(""),
        from: date,
        to: date,
        sort: z
          .enum(["-createdAt", "createdAt", "-total", "total"])
          .default("-createdAt"),
        page: z.coerce.number().int().min(1).default(1),
        all: z.string().optional(),
      })
      .parse(req.query);
    const mine = scope(res.locals.user);
    const filter: Record<string, unknown> = { ...mine };
    if (q.status) filter.status = q.status;
    if (q.type) filter.type = q.type;
    if (q.payment) filter["payment.status"] = q.payment;
    if (q.rider) filter["rider.email"] = q.rider;
    if (q.from || q.to)
      filter.createdAt = {
        ...(q.from && { $gte: new Date(q.from + "T00:00:00+01:00") }),
        ...(q.to && { $lte: new Date(q.to + "T23:59:59.999+01:00") }),
      };
    if (q.q) {
      const rx = new RegExp(q.q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      filter.$or = [
        { number: rx },
        { "customer.name": rx },
        { "customer.phone": rx },
      ];
    }
    const names = [
      "Pending",
      "Confirmed",
      "Preparing",
      "Ready",
      "Out for Delivery",
      "Delivery Failed",
      "Delivered",
      "Collected",
      "Cancelled",
      "Rejected",
    ];
    const [rows, total, counts] = await Promise.all([
      Order.find(filter)
        .sort(q.sort)
        .skip(q.all ? 0 : (q.page - 1) * 20)
        .limit(q.all ? 5000 : 20)
        .lean(),
      Order.countDocuments(filter),
      Promise.all(
        names.map(async (s) => [
          s,
          await Order.countDocuments({ ...mine, status: s }),
        ]),
      ),
    ]);
    res.json({ rows, total, counts });
  }),
);
app.get(
  "/api/reports/summary",
  auth,
  office,
  wrap(async (req, res) => {
    const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
    const q = z
      .object({
        from: day,
        to: day,
        group: z.enum(["day", "week", "month"]).default("day"),
        branch: z.string().default(""),
      })
      .parse(req.query);
    const from = new Date(q.from + "T00:00:00+01:00"),
      to = new Date(q.to + "T23:59:59.999+01:00"),
      span = to.getTime() - from.getTime();
    if (!(span > 0 && span <= 367 * 86_400_000))
      return void res
        .status(400)
        .json({ error: "Choose a range of up to one year" });
    const u = res.locals.user,
      mine =
        q.branch && (u.role === "superadmin" || u.branches.includes(q.branch))
          ? { branchId: id.parse(q.branch) }
          : scope(u);
    const range = { $gte: from, $lte: to };
    const [orders, foods, stock, moves, earlier] = await Promise.all([
      Order.find({ ...mine, createdAt: range })
        .select("createdAt status total customer payment items history")
        .lean(),
      Food.find(mine).select("category recipe").lean(),
      Ingredient.find(mine).lean(),
      Movement.find({ ...mine, createdAt: range }).lean(),
      Order.distinct("customer.phone", { ...mine, createdAt: { $lt: from } }),
    ]);
    const cost = new Map(stock.map((i) => [String(i._id), i.cost ?? 0]));
    const meals = new Map(
      foods.map((f) => [
        String(f._id),
        {
          category: f.category ?? "Other",
          cost: f.recipe.reduce(
            (s, r) => s + r.qty! * (cost.get(String(r.ingredientId)) ?? 0),
            0,
          ),
        },
      ]),
    );
    const inventory = stock.map((i) => {
      const sum = (type: string) =>
        Math.round(
          Math.abs(
            moves
              .filter(
                (m) =>
                  m.ingredient === i.name &&
                  String(m.branchId) === String(i.branchId) &&
                  m.type === type,
              )
              .reduce((s, m) => s + m.change!, 0),
          ) * 1000,
        ) / 1000;
      return {
        name: i.name,
        unit: i.unit,
        quantity: i.quantity,
        low: i.quantity <= (i.minimum ?? 0),
        value: Math.round(Math.max(0, i.quantity) * (i.cost ?? 0)),
        bought: sum("in"),
        used: sum("used"),
        removed: sum("out"),
      };
    });
    res.json({
      ...summarise(
        orders as unknown as SaleOrder[],
        meals,
        q.group,
        new Set(earlier as string[]),
      ),
      inventory,
    });
  }),
);
app.get(
  "/api/notifications",
  auth,
  wrap(async (_req, res) => {
    const to = res.locals.user.sub;
    const [items, unread] = await Promise.all([
      Notification.find({ to }).sort({ createdAt: -1 }).limit(50).lean(),
      Notification.countDocuments({ to, read: false }),
    ]);
    res.json({ items, unread });
  }),
);
app.post(
  "/api/notifications/read",
  auth,
  wrap(async (_req, res) => {
    await Notification.updateMany(
      { to: res.locals.user.sub, read: false },
      { read: true },
    );
    res.json({ ok: true });
  }),
);
const managed = (u: any): Record<string, any> => ({
  _id: { $ne: u.sub },
  role: {
    $in:
      u.role === "superadmin"
        ? ["superadmin", "admin", "manager", "kitchen", "delivery"]
        : ["manager", "kitchen", "delivery"],
  },
  ...scope(u),
});
app.get(
  "/api/staff",
  auth,
  only("superadmin", "admin"),
  wrap(async (_req, res) => {
    res.json(
      await User.find(managed(res.locals.user))
        .select("email name role active")
        .lean(),
    );
  }),
);
app.patch(
  "/api/staff/:id",
  auth,
  only("superadmin", "admin"),
  wrap(async (req, res) => {
    const { active } = z.object({ active: z.boolean() }).parse(req.body);
    const u = await User.findOne({
      $and: [{ _id: id.parse(req.params.id) }, managed(res.locals.user)],
    });
    if (!u)
      return void res.status(404).json({ error: "Staff member not found" });
    u.active = active;
    await u.save();
    if (!active) {
      await Session.deleteMany({ userId: u._id });
      await Order.updateMany(
        {
          "rider.email": u.email,
          status: { $nin: ["Delivered", "Collected", "Cancelled", "Rejected"] },
        },
        { $unset: { rider: 1 } },
      );
      io.in("user:" + u.id).disconnectSockets(true);
    }
    res.json({ ok: true });
  }),
);
app.get(
  "/api/home",
  wrap(async (_req, res) => {
    const live = await liveBranches();
    const top = await Order.aggregate([
      {
        $match: {
          branchId: { $in: live },
          createdAt: { $gte: new Date(Date.now() - 30 * 86_400_000) },
          status: { $nin: ["Cancelled", "Rejected"] },
        },
      },
      { $unwind: "$items" },
      { $group: { _id: "$items.foodId", n: { $sum: "$items.qty" } } },
      { $sort: { n: -1 } },
      { $limit: 20 },
    ]);
    const show =
      "name category price salePrice rating totalReviews image branchId";
    const [featured, popular, categories, offers, said] = await Promise.all([
      Food.find({ branchId: { $in: live }, featured: true, available: true })
        .select(show)
        .limit(6)
        .lean(),
      Food.find({
        branchId: { $in: live },
        _id: { $in: top.map((t) => t._id) },
        available: true,
      })
        .select(show)
        .lean(),
      Food.distinct("category", { branchId: { $in: live }, available: true }),
      Food.find({
        branchId: { $in: live },
        available: true,
        salePrice: { $gt: 0 },
      })
        .select(show)
        .limit(6)
        .lean(),
      Review.find({ branchId: { $in: live }, onHome: true, hidden: false })
        .select("name rating comment")
        .limit(6)
        .lean(),
    ]);
    const rank = new Map(top.map((t) => [String(t._id), t.n]));
    res.json({
      offers: offers.filter((f) => f.salePrice! < f.price),
      reviews: said,
      featured,
      best: popular
        .sort((a, b) => rank.get(String(b._id))! - rank.get(String(a._id))!)
        .slice(0, 6),
      categories,
    });
  }),
);
app.get("/api/uploads/signature", auth, office, (_req, res) => {
  const {
    CLOUDINARY_CLOUD_NAME: cloud,
    CLOUDINARY_API_KEY: api_key,
    CLOUDINARY_API_SECRET: secret,
  } = process.env;
  if (!cloud || !api_key || !secret)
    return void res
      .status(503)
      .json({ error: "Image upload isn't set up. Add the Cloudinary keys." });
  const signed = {
    allowed_formats: "jpg,png,webp",
    folder: "menu",
    timestamp: String(Math.floor(Date.now() / 1000)),
  };
  const signature = createHash("sha1")
    .update(
      Object.entries(signed)
        .map(([k, v]) => `${k}=${v}`)
        .join("&") + secret,
    )
    .digest("hex");
  res.json({
    url: `https://api.cloudinary.com/v1_1/${cloud}/image/upload`,
    fields: { ...signed, api_key, signature },
  });
});
const cart = z.object({
  branchId: id,
  items: z
    .array(
      z.object({
        foodId: id,
        qty: z.number().int().min(1).max(50),
        options: z.array(z.string().max(40)).max(20),
      }),
    )
    .max(30),
});
app.get(
  "/api/addresses",
  auth,
  wrap(async (_req, res) => {
    res.json(
      (await User.findById(res.locals.user.sub).select("addresses").lean())
        ?.addresses ?? [],
    );
  }),
);
app.delete(
  "/api/addresses",
  auth,
  wrap(async (req, res) => {
    await User.updateOne(
      { _id: res.locals.user.sub },
      { $pull: { addresses: z.string().max(300).parse(req.body.address) } },
    );
    res.json({ ok: true });
  }),
);
app.get(
  "/api/cart",
  auth,
  wrap(async (req, res) => {
    const u = await User.findById(res.locals.user.sub).lean();
    res.json((u?.carts as any)?.[id.parse(req.query.branch)] ?? []);
  }),
);
app.put(
  "/api/cart",
  auth,
  wrap(async (req, res) => {
    const b = cart.parse(req.body);
    await User.updateOne(
      { _id: res.locals.user.sub },
      { $set: { ["carts." + b.branchId]: b.items } },
    );
    res.json({ ok: true });
  }),
);
app.use(((err, _req, res, _next) => {
  if (err instanceof z.ZodError)
    return void res.status(400).json({ error: err.issues[0].message });
  if (err.code === 11000)
    return void res.status(409).json({ error: "That already exists" });
  if (err.status >= 400 && err.status < 500)
    return void res.status(err.status).json({ error: "Invalid request" });
  console.error(err);
  res.status(500).json({ error: "Something went wrong" });
}) as express.ErrorRequestHandler);
await mongoose
  .connect(MONGODB_URI, { serverSelectionTimeoutMS: 8000 })
  .catch((e) => {
    console.error(
      `\nAPI NOT STARTED: can't reach MongoDB.\n${e.message}\nStart it with "docker compose up -d", or put your Atlas connection string in apps/api/.env as MONGODB_URI.\n`,
    );
    process.exit(1);
  });
await Branch.syncIndexes(); // removes the old "branch names are unique everywhere" rule from existing databases
http.listen(Number(PORT), () => console.log("API on " + PORT));
