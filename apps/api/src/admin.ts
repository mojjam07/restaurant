import { scope } from "./scope.js";
import { Router, type RequestHandler } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { auth } from "./auth.js";
import { AuditLog, Branch, Order, Promo, Restaurant } from "./models.js";
import { applyPromo } from "./promo.js";

const wrap = (fn: RequestHandler): RequestHandler => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const only = (...roles: string[]): RequestHandler => (_req, res, next) => roles.includes(res.locals.user.role) ? next() : void res.status(403).json({ error: "Not allowed" });
const ownPromos = (u: { role: string; restaurantId?: string }) => (u.role === "superadmin" ? {} : { restaurantId: u.restaurantId ?? "0".repeat(24) });
const admins = only("superadmin", "admin");

// Records successful staff changes. Secrets are removed before saving.
export const audit: RequestHandler = (req, res, next) => {
  res.on("finish", () => {
    const u = res.locals.user;
    if (req.method === "GET" || res.statusCode >= 400 || !u || u.role === "customer" || /\/(cart|notifications)/.test(req.originalUrl)) return;
    const details = JSON.stringify(req.body ?? {}, (k, v) => (/password|token/i.test(k) ? undefined : v)).slice(0, 500);
    AuditLog.create({ actor: u.email, role: u.role, branchId: u.branch, action: `${req.method} ${req.originalUrl}`, details, ip: req.ip }).catch(console.error);
  });
  next();
};
export const admin = Router();
admin.post("/promos/check", rateLimit({ windowMs: 60_000, limit: 15 }), wrap(async (req, res) => {
  const b = z.object({ code: z.string().trim().toUpperCase().max(20), branchId: z.string(), type: z.string(), subtotal: z.number().min(0) }).parse(req.body);
  const p = await Promo.findOne({ code: b.code });
  const restaurant = (await Branch.findById(b.branchId.match(/^[a-f\d]{24}$/) ? b.branchId : null))?.restaurantId;
  const result = applyPromo(p, b.branchId, b.type, b.subtotal, new Date(), String(restaurant));
  const error = result.error ?? (p!.usageLimit && p!.used >= p!.usageLimit ? "That code has been used up" : undefined);
  error ? res.status(409).json({ error }) : res.json(result);
}));
admin.get("/promos", auth, admins, wrap(async (_req, res) => { res.json(await Promo.find(ownPromos(res.locals.user)).sort({ _id: -1 }).lean()); }));
admin.post("/promos", auth, admins, wrap(async (req, res) => {
  const b = z.object({ code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{3,20}$/, "Use 3 to 20 letters or numbers"), type: z.enum(["percent", "fixed", "freeDelivery"]), value: z.number().int().min(0),
    minOrder: z.number().int().min(0), usageLimit: z.number().int().min(0), perCustomer: z.number().int().min(0), expiresAt: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/) })
    .refine((p) => p.type !== "percent" || (p.value > 0 && p.value <= 100), "Percentage must be 1 to 100").parse(req.body);
  if (await Promo.exists({ code: b.code })) return void res.status(409).json({ error: "That code exists" });
  const u = res.locals.user;
  res.status(201).json(await Promo.create({ ...b, expiresAt: b.expiresAt ? new Date(b.expiresAt + "T23:59:59+01:00") : null, restaurantId: u.role === "superadmin" ? null : u.restaurantId }));
}));
admin.patch("/promos/:id", auth, admins, wrap(async (req, res) => {
  const { active } = z.object({ active: z.boolean() }).parse(req.body);
  const r = await Promo.updateOne({ _id: z.string().regex(/^[a-f\d]{24}$/).parse(req.params.id), ...ownPromos(res.locals.user) }, { active });
  r.matchedCount ? res.json({ ok: true }) : res.status(404).json({ error: "Code not found" });
}));
admin.get("/statement", auth, admins, wrap(async (req, res) => {
  const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/), q = z.object({ from: day, to: day }).parse(req.query);
  const orders = await Order.find({ ...scope(res.locals.user), createdAt: { $gte: new Date(q.from + "T00:00:00+01:00"), $lte: new Date(q.to + "T23:59:59.999+01:00") } }).select("branchId status total riderFee payment").lean();
  const branches = await Branch.find({ _id: { $in: orders.map((o) => o.branchId) } }).select("restaurantId").lean();
  const places = await Restaurant.find({ _id: { $in: branches.map((b) => b.restaurantId) } }).select("name").lean();
  const rows = new Map<string, { restaurant: string; orders: number; cash: number; online: number; transfer: number; refunds: number; riderFees: number }>();
  for (const o of orders) {
    const owner = String(branches.find((b) => String(b._id) === String(o.branchId))?.restaurantId);
    const row = rows.get(owner) ?? { restaurant: places.find((p) => String(p._id) === owner)?.name ?? "Unknown", orders: 0, cash: 0, online: 0, transfer: 0, refunds: 0, riderFees: 0 };
    rows.set(owner, row); row.orders++;
    const p = o.payment!;
    row.refunds += p.refunded ?? 0;
    if (o.status === "Delivered") row.riderFees += o.riderFee ?? 0;
    if (["Successful", "Partially Refunded", "Refunded"].includes(p.status!)) row[p.method!.startsWith("Cash") ? "cash" : p.method === "Bank Transfer" ? "transfer" : "online"] += o.total!;
  }
  res.json([...rows.values()]);
}));
admin.get("/audit", auth, admins, wrap(async (_req, res) => { res.json(await AuditLog.find(scope(res.locals.user)).sort({ createdAt: -1 }).limit(200).lean()); }));
