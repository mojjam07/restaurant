import { Router, type RequestHandler } from "express";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { auth } from "./auth.js";
import { Branch, Restaurant, User } from "./models.js";

const wrap = (fn: RequestHandler): RequestHandler => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const only = (...roles: string[]): RequestHandler => (_req, res, next) => roles.includes(res.locals.user.role) ? next() : void res.status(403).json({ error: "Not allowed" });
const id = z.string().regex(/^[a-f\d]{24}$/);
const link = z.union([z.string().url().startsWith("https://"), z.literal("")]);
const profile = z.object({ name: z.string().trim().min(2).max(60), cuisine: z.string().max(40), tagline: z.string().max(100), about: z.string().max(600), logo: link, cover: link, phone: z.string().max(20), email: z.string().max(80), instagram: link, facebook: link });
const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export const liveBranches = async () => (await Branch.find({ restaurantId: { $in: await Restaurant.find({ status: "approved" }).distinct("_id") } }).distinct("_id"));
const own = async (u: { branch?: string }) => (await Branch.findById(u.branch))?.restaurantId;

export const marketplace = Router();
marketplace.get("/restaurants", wrap(async (_req, res) => {
  const list = await Restaurant.find({ status: "approved" }).sort({ name: 1 }).select("-paystackSubaccount -flwSubaccount").lean();
  const branches = await Branch.find({ restaurantId: { $in: list.map((r) => r._id) } }).select("restaurantId area").lean();
  res.json(list.map((r) => ({ ...r, areas: branches.filter((b) => String(b.restaurantId) === String(r._id)).map((b) => b.area).filter(Boolean) })));
}));
marketplace.post("/restaurants/apply", rateLimit({ windowMs: 60 * 60_000, limit: 5 }), wrap(async (req, res) => {
  const b = z.object({ restaurant: z.string().trim().min(2).max(60), area: z.string().trim().min(2).max(60), phone: z.string().regex(/^(\+234|0)\d{10}$/, "Enter a Nigerian phone number"),
    owner: z.string().trim().min(2).max(80), email: z.string().trim().toLowerCase().email(), password: z.string().min(10).max(72) }).parse(req.body);
  const slug = slugify(b.restaurant);
  if (!slug || (await Restaurant.exists({ slug }))) return void res.status(409).json({ error: "That restaurant name is taken" });
  if (await User.exists({ email: b.email })) return void res.status(409).json({ error: "That email already has an account" });
  const passwordHash = await bcrypt.hash(b.password, 12);
  await mongoose.connection.transaction(async (session) => {
    const [r] = await Restaurant.create([{ name: b.restaurant, slug, phone: b.phone, status: "pending" }], { session });
    const [branch] = await Branch.create([{ restaurantId: r._id, name: "Main branch", area: b.area, phone: b.phone }], { session });
    await User.create([{ name: b.owner, email: b.email, phone: b.phone, role: "admin", branchId: branch._id, passwordHash }], { session });
  });
  res.status(201).json({ ok: true });
}));
marketplace.get("/restaurants/manage", auth, only("superadmin", "admin"), wrap(async (_req, res) => {
  const u = res.locals.user;
  res.json(await Restaurant.find(u.role === "superadmin" ? {} : { _id: await own(u) }).sort({ name: 1 }).lean());
}));
marketplace.put("/restaurants/:id", auth, only("superadmin", "admin"), wrap(async (req, res) => {
  const u = res.locals.user, target = id.parse(req.params.id);
  if (u.role !== "superadmin" && String(await own(u)) !== target) return void res.status(403).json({ error: "Not your restaurant" });
  await Restaurant.updateOne({ _id: target }, profile.parse(req.body)); res.json({ ok: true });
}));
marketplace.patch("/restaurants/:id/payout", auth, only("superadmin"), wrap(async (req, res) => {
  const b = z.object({ paystackSubaccount: z.string().trim().regex(/^(ACCT_\w+)?$/, "Paystack codes start with ACCT_"), flwSubaccount: z.string().trim().regex(/^(RS_\w+)?$/, "Flutterwave codes start with RS_") }).parse(req.body);
  await Restaurant.updateOne({ _id: id.parse(req.params.id) }, b); res.json({ ok: true });
}));
marketplace.patch("/restaurants/:id/status", auth, only("superadmin"), wrap(async (req, res) => {
  const { status } = z.object({ status: z.enum(["approved", "suspended"]) }).parse(req.body);
  await Restaurant.updateOne({ _id: id.parse(req.params.id) }, { status }); res.json({ ok: true });
}));
