export type SaleOrder = { createdAt: Date; status: string; total: number; customer: { name: string; phone: string };
  payment: { method: string; status: string; refunded?: number }; items: { foodId: unknown; name: string; qty: number; price: number }[];
  history: { to: string; at: Date }[] };
export type MealInfo = { category: string; cost: number };
const add = (m: Map<string, number>, k: string, n: number) => m.set(k, (m.get(k) ?? 0) + n);
const list = (m: Map<string, number>) => [...m].map(([name, value]) => ({ name, value: Math.round(value) }));
export function period(date: Date, group: "day" | "week" | "month") {
  const d = new Date(date.getTime() + 3_600_000); // Lagos
  if (group === "week") d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, group === "month" ? 7 : 10);
}
export function summarise(orders: SaleOrder[], meals: Map<string, MealInfo>, group: "day" | "week" | "month", returning: Set<string>) {
  const sales = new Map<string, number>(), counts = new Map<string, number>(), qty = new Map<string, number>(), categories = new Map<string, number>(),
    profit = new Map<string, number>(), methods = new Map<string, number>(), newCustomers = new Map<string, number>();
  const customers = new Map<string, { name: string; phone: string; orders: number; spent: number }>();
  const seen = new Set(returning), minutes: number[] = [];
  let revenue = 0, paidOrders = 0, completed = 0, cancelled = 0, pendingCount = 0, pendingAmount = 0, failed = 0;
  for (const o of [...orders].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())) {
    const key = period(o.createdAt, group), dead = ["Cancelled", "Rejected"].includes(o.status);
    add(counts, key, 1);
    const c = customers.get(o.customer.phone) ?? { name: o.customer.name, phone: o.customer.phone, orders: 0, spent: 0 };
    c.orders++; customers.set(c.phone, c);
    if (!seen.has(c.phone)) { seen.add(c.phone); add(newCustomers, key, 1); }
    if (dead) cancelled++;
    if (["Delivered", "Collected"].includes(o.status)) completed++;
    failed += o.history.filter((h) => h.to === "Delivery Failed").length;
    const at = (s: string) => o.history.find((h) => h.to === s)?.at.getTime();
    if (at("Delivered") && at("Out for Delivery")) minutes.push((at("Delivered")! - at("Out for Delivery")!) / 60_000);
    if (!dead && o.payment.status === "Pending") { pendingCount++; pendingAmount += o.total; }
    if (dead || !["Successful", "Partially Refunded"].includes(o.payment.status)) continue;
    const net = o.total - (o.payment.refunded ?? 0);
    revenue += net; paidOrders++; c.spent += net; add(sales, key, net); add(methods, o.payment.method, net);
    for (const i of o.items) {
      const meal = meals.get(String(i.foodId));
      add(qty, i.name, i.qty); add(categories, meal?.category ?? "Other", i.price * i.qty);
      if (meal?.cost) add(profit, meal.category, (i.price - meal.cost) * i.qty);
    }
  }
  const ranked = list(qty).sort((a, b) => b.value - a.value);
  return {
    totals: { revenue, orders: orders.length, average: paidOrders ? Math.round(revenue / paidOrders) : 0, completed, cancelled, pendingCount, pendingAmount, failedDeliveries: failed,
      deliveryMinutes: minutes.length ? Math.round(minutes.reduce((a, b) => a + b, 0) / minutes.length) : 0 },
    trend: [...counts.keys()].sort().map((name) => ({ name, sales: sales.get(name) ?? 0, orders: counts.get(name)!, newCustomers: newCustomers.get(name) ?? 0 })),
    best: ranked.slice(0, 8), least: ranked.slice(-5).reverse(), categories: list(categories), profit: list(profit).sort((a, b) => b.value - a.value), methods: list(methods),
    customers: [...customers.values()].sort((a, b) => b.spent - a.spent).slice(0, 50),
  };
}
