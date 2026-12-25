import { scope } from "./scope.js";
import { Router, type RequestHandler } from "express";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { auth } from "./auth.js";
import { Branch, Order, Restaurant } from "./models.js";

const { PAYSTACK_SECRET_KEY: PS, FLW_SECRET_KEY: FLW, FLW_WEBHOOK_HASH: HASH, WEB_ORIGIN } = process.env;
export const methods = (b: { bankDetails?: string | null }) => ["cash", ...(PS ? ["paystack"] : []), ...(FLW ? ["flutterwave"] : []), ...(b.bankDetails ? ["transfer"] : [])];
class Rejected extends Error {}
async function call(provider: "Paystack" | "Flutterwave", path: string, body?: object) {
  const base = provider === "Paystack" ? "https://api.paystack.co" : "https://api.flutterwave.com/v3";
  const r = await fetch(base + path, { method: body ? "POST" : "GET", body: body && JSON.stringify(body), signal: AbortSignal.timeout(15_000),
    headers: { Authorization: "Bearer " + (provider === "Paystack" ? PS : FLW), "Content-Type": "application/json" } });
  const j = (await r.json()) as any;
  if (!r.ok || !(j.status === true || j.status === "success")) throw new Rejected(`${provider}: ${j.message}`);
  return j.data;
}
const wrap = (fn: RequestHandler): RequestHandler => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const only = (...roles: string[]): RequestHandler => (_req, res, next) => roles.includes(res.locals.user.role) ? next() : void res.status(403).json({ error: "Not allowed" });
const office = only("superadmin", "admin", "manager");
const same = (a: unknown, b: string) => { const x = Buffer.from(String(a ?? "")), y = Buffer.from(b); return !!b && x.length === y.length && timingSafeEqual(x, y); };
const limit = rateLimit({ windowMs: 60_000, limit: 10 });

export function payments(changed: (n: string, branch: unknown) => void) {
  const router = Router();
  async function confirm(ref: string) {
    const o = await Order.findOne({ "payment.refs": ref });
    if (!o || o.payment!.paidAt) return;
    const flw = o.payment!.method === "Flutterwave";
    const t = flw ? await call("Flutterwave", "/transactions/verify_by_reference?tx_ref=" + encodeURIComponent(ref)) : await call("Paystack", "/transaction/verify/" + encodeURIComponent(ref));
    if (t.status !== (flw ? "successful" : "success") || t.currency !== "NGN" || t.amount !== o.total! * (flw ? 1 : 100)) return;
    await Order.updateOne({ _id: o._id, "payment.paidAt": null }, { "payment.status": "Successful", "payment.reference": ref, "payment.providerId": String(t.id), "payment.paidAt": new Date() });
    changed(o.number, o.branchId);
  }
  router.post("/orders/:number/pay", limit, wrap(async (req, res) => {
    const o = await Order.findOne({ number: req.params.number });
    const method = o?.payment?.method;
    if (!o || (method !== "Paystack" && method !== "Flutterwave") || o.payment!.paidAt || ["Cancelled", "Rejected"].includes(o.status))
      return void res.status(409).json({ error: "This order can't be paid online" });
    if (o.type === "delivery" && o.deliveryFee == null) return void res.status(409).json({ error: "You can pay once the restaurant picks a rider" });
    const reference = o.number + "-" + randomBytes(3).toString("hex"), back = `${WEB_ORIGIN}/track/${o.number}`, email = o.payment!.email;
    // Record the attempt first: it locks the price, then read the locked total.
    o.total = (await Order.findByIdAndUpdate(o._id, { $push: { "payment.refs": reference } }, { returnDocument: "after" }))!.total;
    // The restaurant's subaccount receives its share; the split percentage is set with the provider.
    const place = await Restaurant.findById((await Branch.findById(o.branchId))?.restaurantId);
    const d = method === "Paystack"
      ? await call(method, "/transaction/initialize", { reference, email, amount: o.total! * 100, currency: "NGN", callback_url: back, ...(place?.paystackSubaccount && { subaccount: place.paystackSubaccount }) })
      : await call(method, "/payments", { tx_ref: reference, amount: o.total, currency: "NGN", redirect_url: back, customer: { email, name: o.customer!.name, phonenumber: o.customer!.phone }, ...(place?.flwSubaccount && { subaccounts: [{ id: place.flwSubaccount }] }) });
    res.json({ url: d.authorization_url ?? d.link });
  }));
  router.post("/orders/:number/verify", limit, wrap(async (req, res) => {
    const o = await Order.findOne({ number: req.params.number });
    for (const ref of o?.payment?.refs ?? []) await confirm(ref).catch(() => {});
    res.json({ ok: true });
  }));
  router.post("/webhooks/paystack", wrap(async (req, res) => {
    const want = PS ? createHmac("sha512", PS).update((req as any).raw ?? "").digest("hex") : "";
    if (!same(req.headers["x-paystack-signature"], want)) return void res.sendStatus(401);
    if (req.body.event === "charge.success") await confirm(String(req.body.data?.reference));
    res.sendStatus(200);
  }));
  router.post("/webhooks/flutterwave", wrap(async (req, res) => {
    if (!same(req.headers["verif-hash"], HASH ?? "")) return void res.sendStatus(401);
    await confirm(String(req.body.data?.tx_ref));
    res.sendStatus(200);
  }));
  router.post("/orders/:number/mark-paid", auth, office, wrap(async (req, res) => {
    const { reference } = z.object({ reference: z.string().trim().min(3).max(80) }).parse(req.body);
    const o = await Order.findOneAndUpdate({ number: req.params.number, ...scope(res.locals.user), "payment.method": "Bank Transfer", "payment.paidAt": null, status: "Pending", deliveryFee: { $ne: null } },
      { "payment.status": "Successful", "payment.reference": reference, "payment.paidAt": new Date(), "payment.confirmedBy": res.locals.user.email });
    if (!o) return void res.status(409).json({ error: "This order can't be marked as paid" });
    changed(o.number, o.branchId); res.json({ ok: true });
  }));
  router.post("/orders/:number/refund", auth, only("superadmin", "admin"), wrap(async (req, res) => {
    const b = z.object({ amount: z.number().int().positive(), reason: z.string().trim().min(3).max(200) }).parse(req.body);
    const o = await Order.findOneAndUpdate({ number: req.params.number, ...scope(res.locals.user), "payment.status": { $in: ["Successful", "Partially Refunded"] }, "payment.refunding": { $ne: true } }, { "payment.refunding": true });
    if (!o) return void res.status(409).json({ error: "Not refundable, or a refund needs checking" });
    const unlock = () => Order.updateOne({ _id: o._id }, { "payment.refunding": false });
    const done = o.payment!.refunded ?? 0, p = o.payment!;
    if (b.amount > o.total! - done) { await unlock(); return void res.status(400).json({ error: "Amount is more than what's left" }); }
    try {
      if (p.method === "Paystack") await call(p.method, "/refund", { transaction: p.reference, amount: b.amount * 100 });
      if (p.method === "Flutterwave") await call(p.method, `/transactions/${p.providerId}/refund`, { amount: b.amount });
    } catch (e) {
      // Stay locked after a timeout: the provider may have processed it.
      if (e instanceof Rejected) await unlock();
      return void res.status(502).json({ error: e instanceof Rejected ? e.message : "No reply from the provider. Check its dashboard before retrying." });
    }
    await Order.updateOne({ _id: o._id }, { "payment.refunding": false, "payment.refunded": done + b.amount, "payment.status": done + b.amount === o.total ? "Refunded" : "Partially Refunded",
      $push: { "payment.refunds": { ...b, by: res.locals.user.email, at: new Date() } } });
    changed(o.number, o.branchId); res.json({ ok: true });
  }));
  router.get("/payments/transactions", auth, office, wrap(async (_req, res) => {
    const list = await Order.find({ ...scope(res.locals.user), $or: [{ "payment.status": { $ne: "Pending" } }, { "payment.method": { $in: ["Paystack", "Flutterwave", "Bank Transfer"] } }] })
      .sort({ createdAt: -1 }).limit(100).select("-_id number total status payment createdAt").lean();
    res.json(list);
  }));
  return router;
}
