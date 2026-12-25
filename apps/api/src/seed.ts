import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { Promo, Restaurant, Category, User, Food, Order, Branch } from "./models.js";
const { MONGODB_URI, SEED_PASSWORD } = process.env;
if (!SEED_PASSWORD || SEED_PASSWORD.length < 10) throw new Error("SEED_PASSWORD needs 10+ characters");
await mongoose.connect(MONGODB_URI!);
const place = (await Restaurant.findOne()) ?? (await Restaurant.create({ name: "Demo Kitchen" }));
await Restaurant.updateOne({ _id: place._id, slug: null }, { slug: "demo-kitchen", status: "approved", name: place.name ?? "Demo Kitchen" });
await Branch.syncIndexes(); // drops the old rule that branch names must be unique everywhere
await Branch.updateMany({ restaurantId: null }, { restaurantId: place._id });
for (const p of await Promo.find({ branchId: { $ne: null }, restaurantId: null }))
  await Promo.updateOne({ _id: p._id }, { restaurantId: (await Branch.findById(p.branchId))?.restaurantId, branchId: null });
const branch = (await Branch.findOne({ restaurantId: place._id })) ?? (await Branch.create({ restaurantId: place._id, name: "Main branch", deliveryFee: 1500 }));
const branchId = branch._id;
const passwordHash = await bcrypt.hash(SEED_PASSWORD, 12);
for (const [n, role] of [["super", "superadmin"], ["admin", "admin"], ["manager", "manager"], ["kitchen", "kitchen"], ["rider", "delivery"]])
  await User.updateOne({ email: `${n}@demo.ng` }, { role, passwordHash, branchId }, { upsert: true });
for (const [name, category, price] of [["Smoky jollof and chicken", "Rice", 4500], ["Fried rice and turkey", "Rice", 5500], ["Amala, ewedu and gbegiri", "Swallow", 3500], ["Pounded yam and egusi", "Swallow", 5000], ["Beef suya", "Grills", 3000], ["Chilled zobo", "Drinks", 1000]] as const)
  if (!(await Food.exists({ name }))) await Food.create({ name, category, price, branchId });
for (const name of await Food.distinct("category")) if (name) await Category.updateOne({ name }, {}, { upsert: true });
await User.updateMany({ role: "delivery", email: "rider@demo.ng", deliveryFee: null }, { deliveryFee: 1500 });
const unset = { branchId: null };
await Food.updateMany(unset, { branchId });
await Order.updateMany(unset, { branchId });
await User.updateMany({ ...unset, role: { $ne: "customer" } }, { branchId });
await mongoose.disconnect();
