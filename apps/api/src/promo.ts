type Promo = { active?: boolean | null; type?: string | null; value?: number | null; minOrder?: number | null; expiresAt?: Date | null; branchId?: unknown; restaurantId?: unknown };
export function applyPromo(p: Promo | null, branchId: string, type: string, subtotal: number, now = new Date(), restaurantId?: string) {
  if (!p?.active || (p.restaurantId && String(p.restaurantId) !== restaurantId) || (p.branchId && String(p.branchId) !== branchId)) return { error: "That code isn't valid here" };
  if (p.expiresAt && p.expiresAt < now) return { error: "That code has expired" };
  if (subtotal < (p.minOrder ?? 0)) return { error: `That code needs an order of at least ₦${p.minOrder}` };
  if (p.type === "freeDelivery") return type === "delivery" ? { discount: 0, freeDelivery: true } : { error: "That code is for delivery orders" };
  const raw = p.type === "percent" ? Math.round((subtotal * p.value!) / 100) : p.value!;
  return { discount: Math.min(subtotal, raw), freeDelivery: false };
}
