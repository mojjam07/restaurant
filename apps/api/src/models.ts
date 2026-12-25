import mongoose, { Schema } from "mongoose";
export const User = mongoose.model("User", new Schema({
  active: { type: Boolean, default: true },
  resetHash: String, resetExpires: Date,
  addresses: [String], deliveryFee: Number,
  name: String, phone: String, available: { type: Boolean, default: true },
  carts: Schema.Types.Mixed,
  branchId: { type: Schema.Types.ObjectId, ref: "Branch" },
  email: { type: String, unique: true, required: true },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ["superadmin", "customer", "admin", "manager", "kitchen", "delivery"], required: true },
}, { timestamps: true }));
export const Branch = mongoose.model("Branch", new Schema({
  restaurantId: { type: Schema.Types.ObjectId, ref: "Restaurant", index: true }, area: String,
  name: { type: String, required: true }, deliveryFee: { type: Number, default: 0, min: 0 }, isOpen: { type: Boolean, default: true },
  address: String, phone: String, opensAt: { type: String, default: "00:00" }, closesAt: { type: String, default: "00:00" },
  days: { type: [Number], default: [0, 1, 2, 3, 4, 5, 6] }, minOrder: { type: Number, default: 0 }, taxPercent: { type: Number, default: 0 },
  bankDetails: String,
  deliveryMinutes: { type: Number, default: 30 },
  prepMinutes: { type: Number, default: 30 },
  delivery: { type: Boolean, default: true }, pickup: { type: Boolean, default: true },
}));
export const Category = mongoose.model("Category", new Schema({ name: { type: String, required: true, unique: true } }));
export const Food = mongoose.model("Food", new Schema({
  name: { type: String, required: true }, category: String, image: String,
  branchId: { type: Schema.Types.ObjectId, ref: "Branch", index: true },
  recipe: [{ _id: false, ingredientId: Schema.Types.ObjectId, qty: Number }], ignoreStock: Boolean,
  featured: Boolean, salePrice: Number, rating: Number, totalReviews: Number,
  options: [{ _id: false, group: { type: String, enum: ["size", "extra"] }, name: String, price: Number }],
  price: { type: Number, required: true, min: 0 }, available: { type: Boolean, default: true },
}, { timestamps: true }));
const order = new Schema({
  number: { type: String, unique: true, required: true },
  userId: { type: Schema.Types.ObjectId, ref: "User", index: true },
  branchId: { type: Schema.Types.ObjectId, ref: "Branch", index: true },
  customer: { name: String, phone: String }, type: { type: String, enum: ["delivery", "pickup"] },
  address: String, notes: String,
  items: [{ _id: false, foodId: Schema.Types.ObjectId, name: String, price: Number, qty: Number }],
  subtotal: Number, discount: Number, promoCode: String, tax: Number, deliveryFee: Number, total: Number,
  payment: { method: String, status: { type: String, default: "Pending" }, email: String, reference: String, refs: { type: [String], index: true }, paidAt: Date, providerId: String, confirmedBy: String, refunding: Boolean, refunded: Number, refunds: [{ _id: false, amount: Number, reason: String, by: String, at: Date }] },
  status: { type: String, default: "Pending", index: true },
  riderFee: Number, freeDelivery: Boolean, delayed: Boolean, etaAt: Date, scheduledFor: Date,
  rider: { email: { type: String, index: true }, assignedBy: String, assignedAt: Date, acceptedAt: Date },
  history: [{ _id: false, from: String, to: String, by: String, reason: String, at: Date }],
}, { timestamps: true });
order.index({ createdAt: -1 });
export const Order = mongoose.model("Order", order);
export const Session = mongoose.model("Session", new Schema({
  tokenHash: { type: String, unique: true, required: true }, userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  expiresAt: { type: Date, required: true, expires: 0 },
}));
export const Ingredient = mongoose.model("Ingredient", new Schema({
  branchId: { type: Schema.Types.ObjectId, ref: "Branch", index: true }, name: { type: String, required: true }, unit: String,
  quantity: { type: Number, default: 0 }, minimum: Number, cost: Number,
}).index({ branchId: 1, name: 1 }, { unique: true }));
export const Movement = mongoose.model("Movement", new Schema({
  branchId: { type: Schema.Types.ObjectId, ref: "Branch", index: true }, ingredient: String, type: String, change: Number, note: String, supplier: String, unitCost: Number, by: String,
}, { timestamps: true }));
export const Supplier = mongoose.model("Supplier", new Schema({ branchId: { type: Schema.Types.ObjectId, ref: "Branch", index: true }, name: { type: String, required: true }, phone: String }));
export const Notification = mongoose.model("Notification", new Schema({ to: String, key: String, title: String, orderNumber: String, read: { type: Boolean, default: false } }, { timestamps: true }).index({ to: 1, key: 1 }, { unique: true }).index({ to: 1, createdAt: -1 }));
export const Promo = mongoose.model("Promo", new Schema({ restaurantId: { type: Schema.Types.ObjectId, ref: "Restaurant" }, code: { type: String, unique: true, required: true }, type: String, value: Number, minOrder: Number,
  usageLimit: Number, perCustomer: Number, used: { type: Number, default: 0 }, expiresAt: Date, active: { type: Boolean, default: true }, branchId: { type: Schema.Types.ObjectId, ref: "Branch" } }));
export const AuditLog = mongoose.model("AuditLog", new Schema({ actor: String, role: String, branchId: String, action: String, details: String, ip: String }, { timestamps: true }).index({ createdAt: -1 }));
export const Restaurant = mongoose.model("Restaurant", new Schema({ paystackSubaccount: String, flwSubaccount: String, name: String, slug: { type: String, index: true }, status: { type: String, default: "pending" }, cuisine: String, tagline: String, about: String, logo: String, cover: String, phone: String, email: String, instagram: String, facebook: String }));
export const Review = mongoose.model("Review", new Schema({ orderNumber: String, foodId: { type: String, index: true }, branchId: { type: Schema.Types.ObjectId, ref: "Branch" }, name: String, rating: Number, comment: String,
  hidden: { type: Boolean, default: false }, onHome: { type: Boolean, default: false } }, { timestamps: true }).index({ orderNumber: 1, foodId: 1 }, { unique: true }));
