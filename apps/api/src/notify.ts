import nodemailer from "nodemailer";
import { Branch, Notification, Order, User } from "./models.js";

const { SMTP_URL, MAIL_FROM, SMS_WEBHOOK_URL, WHATSAPP_WEBHOOK_URL } = process.env;
const mailer = SMTP_URL ? nodemailer.createTransport(SMTP_URL) : null;
export const sendMail = async (to: string, subject: string, text: string) => { await mailer?.sendMail({ from: MAIL_FROM, to, subject, text }); };
// SMS and WhatsApp: point these at a small adapter for your provider. It receives { to, message }.
const post = (url: string | undefined, to: string, message: string) => url
  ? fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ to, message }), signal: AbortSignal.timeout(10_000) })
  : Promise.resolve();

// The unique (to, key) index means a retry can't create or send the same message twice.
async function once(to: string, key: string, title: string, orderNumber: string) {
  const r = await Notification.updateOne({ to, key }, { $setOnInsert: { title, orderNumber } }, { upsert: true });
  return r.upsertedCount === 1;
}
const forCustomer: Record<string, string> = { Pending: "We received your order", Confirmed: "Your order is confirmed", Rejected: "Your order was rejected", Preparing: "Your food is being prepared",
  Ready: "Your food is ready", "Out for Delivery": "Your order is on the way", "Delivery Failed": "We couldn't deliver your order", Delivered: "Your order was delivered", Collected: "Your order was collected", Cancelled: "Your order was cancelled" };
const forStaff: Record<string, [string, string[]]> = { Pending: ["New order", ["admin", "manager"]], Confirmed: ["Order for the kitchen", ["kitchen"]], Ready: ["Food ready", ["admin", "manager"]],
  "Delivery Failed": ["Delivery failed", ["admin", "manager"]], Cancelled: ["Order cancelled", ["admin", "manager", "kitchen"]] };

export async function notify(number: string) {
  const o = await Order.findOne({ number });
  if (!o) return [];
  const rooms: string[] = [];
  async function customer(key: string, title: string) {
    const to = o!.userId ? String(o!.userId) : "guest:" + o!.customer!.phone;
    if (!(await once(to, key, title, number))) return;
    rooms.push("user:" + to);
    const text = `${title}. Order ${number}`, phone = o!.customer!.phone!;
    Promise.allSettled([o!.payment?.email && sendMail(o!.payment.email, title, text), post(SMS_WEBHOOK_URL, phone, text), post(WHATSAPP_WEBHOOK_URL, phone, text)])
      .then((all) => all.forEach((x) => x.status === "rejected" && console.error("Notification failed:", x.reason)));
  }
  async function staff(key: string, title: string, filter: object) {
    const siblings = await Branch.find({ restaurantId: (await Branch.findById(o!.branchId))?.restaurantId }).distinct("_id");
    for (const u of await User.find({ $and: [filter, { $or: [{ branchId: o!.branchId }, { role: "admin", branchId: { $in: siblings } }] }] }).select("_id")) await once(u.id, key, title, number);
  }
  const step = `${number}:status:${o.history.length}`;
  await customer(step, forCustomer[o.status]);
  if (o.riderFee != null && o.status === "Pending") await customer(number + ":fee", `Delivery fee added. Your total is ₦${o.total}`);
  if (forStaff[o.status]) await staff(step, forStaff[o.status][0], { role: { $in: forStaff[o.status][1] } });
  if (o.rider?.email && !o.rider.acceptedAt) await staff(`${number}:assigned:${o.rider.assignedAt?.getTime()}`, "Delivery assigned to you", { email: o.rider.email });
  if (o.payment?.paidAt) {
    await customer(number + ":paid", "Payment received");
    await staff(number + ":paid", "Payment received", { role: { $in: ["admin", "manager"] } });
  }
  return rooms;
}
