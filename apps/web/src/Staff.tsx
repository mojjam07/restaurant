import { LayoutGrid, ChefHat, ClipboardList, Bike, Utensils, Package, CreditCard, ChartColumn, Star, Users, Tag, Palette, ScrollText, Cog, User, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { useAuth, SignIn } from "./auth";
import { Reviews } from "./Reviews";
import { Team, Restaurants } from "./Team";
import { Promos, Audit } from "./Admin";
import Reports from "./Reports";
import Payments from "./Payments";
import Inventory from "./Inventory";
import Kitchen from "./Kitchen";
import { Riders, Profile } from "./Riders";
import Orders from "./Orders";
import Settings from "./Settings";
import MenuAdmin from "./MenuAdmin";
import { api, naira, useLive } from "./api";
type Order = { _id: string; number: string; status: string; type: string; total: number; notes?: string; address?: string; createdAt: string; next: string[]; branchId: string; scheduledFor?: string; rider?: { email?: string; acceptedAt?: string }; payment: { method: string; status: string }; customer: { name: string; phone: string }; items: { name: string; qty: number }[] };

const icons: Record<string, LucideIcon> = { Board: LayoutGrid, Kitchen: ChefHat, "All orders": ClipboardList, Riders: Bike, Menu: Utensils, Inventory: Package, Payments: CreditCard, Reports: ChartColumn, Reviews: Star, Team: Users, Promotions: Tag, Restaurants: Palette, "Audit log": ScrollText, Settings: Cog, Profile: User };
export default function Staff() {
  const { user } = useAuth();
  const [view, setView] = useState(user?.role === "kitchen" ? "Kitchen" : "Board");
  if (!user || user.role === "customer") return <SignIn staff />;
  const office = ["superadmin", "admin", "manager"].includes(user.role);
  const tab = (on: boolean) => "flex shrink-0 items-center gap-3 rounded-xl px-3 py-2 text-left text-sm font-medium " + (on ? "bg-orange-500 text-neutral-900" : "text-neutral-300 hover:bg-white/10");
  return <div className="gap-6 md:flex">
    <nav className="mb-4 flex gap-1 overflow-x-auto rounded-2xl bg-neutral-900 p-2 md:sticky md:top-24 md:max-h-[calc(100vh-7rem)] md:w-52 md:shrink-0 md:flex-col md:self-start md:overflow-y-auto">
      {["Board", ...(office || user.role === "kitchen" ? ["Kitchen"] : []), ...(user.role === "delivery" ? ["Profile"] : []), ...(office ? ["All orders", "Riders", "Menu", "Inventory", "Payments", "Reports", "Reviews", ...(["superadmin", "admin"].includes(user.role) ? ["Team", "Promotions"] : []), ...(["superadmin", "admin"].includes(user.role) ? ["Restaurants"] : []), ...(["superadmin", "admin"].includes(user.role) ? ["Audit log"] : [])] : []), ...(["superadmin", "admin"].includes(user.role) ? ["Settings"] : [])].map((v) => <button key={v} className={tab(view === v)} onClick={() => setView(v)}>{(() => { const Icon = icons[v]; return Icon && <Icon size={18} aria-hidden />; })()}{v}</button>)}
    </nav>
    <div className="min-w-0 flex-1">{view === "Reviews" ? <Reviews /> : view === "Team" ? <Team /> : view === "Restaurants" ? <Restaurants /> : view === "Promotions" ? <Promos /> : view === "Audit log" ? <Audit /> : view === "Reports" ? <Reports /> : view === "Payments" ? <Payments /> : view === "Inventory" ? <Inventory /> : view === "Kitchen" ? <Kitchen /> : view === "Riders" ? <Riders /> : view === "Profile" ? <Profile /> : view === "Menu" ? <MenuAdmin /> : view === "Settings" ? <Settings /> : view === "All orders" ? <Orders /> : <Board />}</div>
  </div>;
}
function Board() {
  const { data = [], error, load } = useLive<Order[]>("/orders");
  const [problem, setProblem] = useState("");
  const me = useAuth().user!;
  const office = ["superadmin", "admin", "manager"].includes(me.role);
  const [riders, setRiders] = useState<{ email: string; name?: string; deliveryFee?: number; branchId: string }[]>([]);
  useEffect(() => { if (office) api<typeof riders>("/riders").then(setRiders).catch((e) => setProblem(e.message)); }, [office]);
  const post = (path: string, body?: object) => api(path, "POST", body).then(() => { setProblem(""); load(); }).catch((e) => setProblem(e.message));
  async function move(o: Order, status: string) {
    const needs = ["Cancelled", "Rejected", "Delivery Failed", "Delivered"].includes(status);
    const reason = needs ? window.prompt(status === "Delivered" ? "Who received the order?" : "Reason")?.trim() : undefined;
    if (needs && !reason) return;
    try { await api(`/orders/${o.number}/status`, "PATCH", { status, reason }); setProblem(""); }
    catch (e) { setProblem((e as Error).message); }
    load();
  }
  const columns = ["Pending", "Confirmed", "Preparing", "Ready", "Out for Delivery", "Delivery Failed", "Delivered", "Collected", "Cancelled", "Rejected"];
  return <>
    <p role="alert" className="text-red-700">{error || problem}</p>
    {!data.length && <p>No orders to work on. New ones appear here automatically.</p>}
    <div className="flex gap-3 overflow-x-auto pb-4">{columns.filter((c) => data.some((o) => o.status === c)).map((c) =>
      <section key={c} className="w-72 shrink-0 space-y-3"><h2 className="font-bold">{c} ({data.filter((o) => o.status === c).length})</h2>
        {data.filter((o) => o.status === c).map((o) => <article key={o._id} className="card space-y-2">
          <p className="break-all text-sm font-bold">{o.number}</p>
          {o.scheduledFor && <p className="font-bold text-orange-700">For {new Date(o.scheduledFor).toLocaleString()}</p>}
          <p>{o.customer.name}, <a href={"tel:" + o.customer.phone}>{o.customer.phone}</a></p>
          <ul className="font-semibold">{o.items.map((i) => <li key={i.name}>{i.qty} × {i.name}</li>)}</ul>
          {o.notes && <p className="rounded bg-yellow-100 p-2">{o.notes}</p>}
          <p className="text-sm">{o.type}, {naira(o.total)}, {o.payment.method} ({o.payment.status}), {new Date(o.createdAt).toLocaleTimeString()}</p>
          {o.address && <p className="text-sm">{o.address}</p>}
          {office && o.type === "delivery" && o.status === "Pending" && !o.rider?.email && <p className="text-sm text-orange-700">Pick a rider to confirm this order.</p>}
          {o.rider?.email && <p className="text-sm">Rider: {o.rider.email} ({o.rider.acceptedAt ? "accepted" : "not accepted yet"})</p>}
          {office && o.type === "delivery" && ["Pending", "Confirmed", "Preparing", "Ready", "Delivery Failed"].includes(o.status) &&
            <select aria-label="Assign rider" value={o.rider?.email ?? ""} onChange={(e) => post(`/orders/${o.number}/assign-delivery`, { email: e.target.value })}>
              <option value="" disabled>Assign a rider</option>{riders.filter((r) => r.branchId === o.branchId).map((r) => <option key={r.email} value={r.email}>{r.name || r.email}{r.deliveryFee != null ? `, ${naira(r.deliveryFee)}` : ", no fee set"}</option>)}</select>}
          {me.role === "delivery" && !o.rider?.acceptedAt && <button className="btn text-sm" onClick={() => post(`/orders/${o.number}/accept`)}>Accept delivery</button>}
          {me.role === "delivery" && !o.rider?.acceptedAt && <button className="btn text-sm" onClick={() => post(`/orders/${o.number}/reject`)}>Reject</button>}
          <div className="flex flex-wrap gap-2">{o.next.map((s) => <button key={s} className="btn text-sm" onClick={() => move(o, s)}>{s}</button>)}</div>
        </article>)}
      </section>)}</div>
  </>;
}
