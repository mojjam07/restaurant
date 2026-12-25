export type Role = "superadmin" | "customer" | "admin" | "manager" | "kitchen" | "delivery";
type Type = "delivery" | "pickup";
const office: Role[] = ["superadmin", "admin", "manager"];
export function nextSteps(status: string, type: Type, role: Role): string[] {
  const rules: Record<string, [string, Role[]][]> = {
    Pending: [["Confirmed", office], ["Rejected", office]],
    Confirmed: [["Preparing", [...office, "kitchen"]], ["Cancelled", office]],
    Preparing: [["Ready", [...office, "kitchen"]], ["Cancelled", office]],
    Ready: type === "pickup" ? [["Collected", office], ["Cancelled", office]]
      : [["Out for Delivery", [...office, "delivery"]], ["Cancelled", office]],
    "Delivery Failed": [["Out for Delivery", [...office, "delivery"]], ["Cancelled", office]],
    "Out for Delivery": [["Delivered", [...office, "delivery"]], ["Delivery Failed", [...office, "delivery"]], ["Cancelled", office]],
  };
  return (rules[status] ?? []).filter(([, r]) => r.includes(role)).map(([s]) => s);
}

type Order = { status: string; type?: string | null; payment?: { method?: string | null; status?: string | null } | null; rider?: { email?: string | null; acceptedAt?: Date | null } | null };
export function steps(o: Order, role: Role, email: string) {
  const unpaid = !!o.payment?.method && !o.payment.method.startsWith("Cash") && o.payment.status !== "Successful";
  const mine = o.rider?.email === email && !!o.rider.acceptedAt;
  if (role === "delivery" && !mine) return [];
  return nextSteps(o.status, o.type as Type, role)
    .filter((s) => !((unpaid || (o.type === "delivery" && !o.rider?.email)) && s === "Confirmed") && !(s === "Out for Delivery" && !o.rider?.email));
}
