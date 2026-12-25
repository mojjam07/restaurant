import { scope } from "./scope.js";
import { Router, type RequestHandler } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { auth } from "./auth.js";
import { Food, Ingredient, Movement, Supplier } from "./models.js";

const id = z.string().regex(/^[a-f\d]{24}$/);
const wrap = (fn: RequestHandler): RequestHandler => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const office: RequestHandler = (_req, res, next) => ["superadmin", "admin", "manager"].includes(res.locals.user.role) ? next() : void res.status(403).json({ error: "Not allowed" });

export const inventory = Router();
inventory.use(auth, office);
inventory.get("/", wrap(async (_req, res) => {
  const mine = scope(res.locals.user);
  res.json({ suppliers: await Supplier.find(mine).sort({ name: 1 }).lean(), items: await Ingredient.find(mine).sort({ name: 1 }).lean(), movements: await Movement.find(mine).sort({ createdAt: -1 }).limit(50).lean(),
    meals: await Food.find(mine).select("name branchId recipe ignoreStock").lean() });
}));
inventory.post("/", wrap(async (req, res) => {
  const b = z.object({ branchId: id, name: z.string().trim().min(2).max(60), unit: z.string().trim().min(1).max(10), minimum: z.number().min(0), cost: z.number().min(0) }).parse(req.body);
  const u = res.locals.user;
  if (u.role !== "superadmin" && !u.branches.includes(b.branchId)) return void res.status(403).json({ error: "Not your branch" });
  res.status(201).json(await Ingredient.create({ ...b, branchId: b.branchId }));
}));
inventory.post("/suppliers", wrap(async (req, res) => {
  const b = z.object({ branchId: id, name: z.string().trim().min(2).max(80), phone: z.string().max(20).default("") }).parse(req.body), u = res.locals.user;
  if (u.role !== "superadmin" && !u.branches.includes(b.branchId)) return void res.status(403).json({ error: "Not your branch" });
  res.status(201).json(await Supplier.create({ ...b, branchId: b.branchId }));
}));
inventory.post("/:id/move", wrap(async (req, res) => {
  const b = z.object({ type: z.enum(["in", "out", "count"]), qty: z.number().min(0).max(1e6), note: z.string().max(200).default(""), supplier: z.string().max(80).default(""), unitCost: z.number().min(0).optional() }).parse(req.body);
  let found = false;
  await mongoose.connection.transaction(async (session) => {
    const item = await Ingredient.findOne({ _id: id.parse(req.params.id), ...scope(res.locals.user) }).session(session);
    found = !!item;
    if (!item) return;
    const change = b.type === "in" ? b.qty : b.type === "out" ? -b.qty : b.qty - item.quantity;
    item.quantity += change; if (b.type === "in" && b.unitCost) item.cost = b.unitCost; await item.save({ session });
    await Movement.create([{ branchId: item.branchId, ingredient: item.name, type: b.type, change, note: b.note, supplier: b.supplier, unitCost: b.unitCost, by: res.locals.user.email }], { session });
  });
  found ? res.json({ ok: true }) : res.status(404).json({ error: "Ingredient not found" });
}));
inventory.put("/recipe/:id", wrap(async (req, res) => {
  const b = z.object({ recipe: z.array(z.object({ ingredientId: id, qty: z.number().positive() })).max(30), ignoreStock: z.boolean() }).parse(req.body);
  const meal = await Food.findOne({ _id: id.parse(req.params.id), ...scope(res.locals.user) });
  if (!meal || (await Ingredient.countDocuments({ _id: { $in: b.recipe.map((r) => r.ingredientId) }, branchId: meal.branchId })) !== b.recipe.length)
    return void res.status(400).json({ error: "Use a meal and ingredients from the same branch" });
  await Food.updateOne({ _id: meal._id }, b); res.json({ ok: true });
}));
