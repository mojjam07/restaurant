import { Branch, User } from "./models.js";
// Owners (admin) cover every branch of their restaurant. Other staff cover one.
export async function loadAccess(userId: string) {
  const u = await User.findOne({ _id: userId, active: { $ne: false } }).select("role branchId").lean();
  if (!u) return null;
  let branches = u.branchId ? [String(u.branchId)] : [], restaurantId: string | undefined;
  if (u.branchId) restaurantId = (await Branch.findById(u.branchId))?.restaurantId?.toString();
  if (u.role === "admin" && restaurantId) branches = (await Branch.find({ restaurantId }).distinct("_id")).map(String);
  return { role: u.role as string, branches, restaurantId };
}
export const scope = (u: { role: string; branches: string[] }) => (u.role === "superadmin" ? {} : { branchId: { $in: u.branches } });
