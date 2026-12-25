import { scope } from "./scope.js";
import { Router, type RequestHandler } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { auth } from "./auth.js";
import { Food, Order, Review } from "./models.js";

const wrap = (fn: RequestHandler): RequestHandler => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const office: RequestHandler = (_req, res, next) => ["superadmin", "admin", "manager"].includes(res.locals.user.role) ? next() : void res.status(403).json({ error: "Not allowed" });
const id = z.string().regex(/^[a-f\d]{24}$/);

async function recount(foodId: unknown) {
  const list = await Review.find({ foodId: String(foodId), hidden: false }).select("rating").lean();
  await Food.updateOne({ _id: String(foodId) }, { totalReviews: list.length, rating: list.length ? Math.round((list.reduce((s, r) => s + r.rating!, 0) / list.length) * 10) / 10 : 0 });
}
export const reviews = Router();
reviews.post("/orders/:number/reviews", rateLimit({ windowMs: 60_000, limit: 10 }), wrap(async (req, res) => {
  const b = z.object({ foodId: id, rating: z.number().int().min(1).max(5), comment: z.string().trim().max(300).default("") }).parse(req.body);
  const o = await Order.findOne({ number: req.params.number, status: { $in: ["Delivered", "Collected"] }, "items.foodId": b.foodId });
  if (!o) return void res.status(409).json({ error: "You can review a meal after you receive it" });
  if (await Review.exists({ orderNumber: o.number, foodId: b.foodId })) return void res.status(409).json({ error: "You've already reviewed this meal" });
  await Review.create({ ...b, orderNumber: o.number, branchId: o.branchId, name: o.customer!.name!.split(" ")[0] });
  await recount(b.foodId);
  res.status(201).json({ ok: true });
}));
reviews.get("/foods/:id/reviews", wrap(async (req, res) => {
  res.json(await Review.find({ foodId: id.parse(req.params.id), hidden: false }).sort({ createdAt: -1 }).limit(20).select("-_id name rating comment createdAt").lean());
}));
reviews.get("/reviews", auth, office, wrap(async (_req, res) => { res.json(await Review.find(scope(res.locals.user)).sort({ createdAt: -1 }).limit(100).lean()); }));
reviews.patch("/reviews/:id", auth, office, wrap(async (req, res) => {
  const b = z.object({ hidden: z.boolean(), onHome: z.boolean() }).partial().parse(req.body);
  const r = await Review.findOneAndUpdate({ _id: id.parse(req.params.id), ...scope(res.locals.user) }, b);
  if (!r) return void res.status(404).json({ error: "Review not found" });
  await recount(r.foodId); res.json({ ok: true });
}));
