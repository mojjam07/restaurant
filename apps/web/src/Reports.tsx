import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api, naira, type Branch } from "./api";
type Point = { name: string; value: number };
type Report = { totals: Record<string, number>; trend: { name: string; sales: number; orders: number; newCustomers: number }[]; best: Point[]; least: Point[]; categories: Point[]; profit: Point[]; methods: Point[];
  customers: { name: string; phone: string; orders: number; spent: number }[]; inventory: { name: string; unit: string; quantity: number; low: boolean; value: number; bought: number; used: number; removed: number }[] };
const date = (daysAgo: number) => new Date(Date.now() + 3_600_000 - daysAgo * 86_400_000).toISOString().slice(0, 10);
function download(name: string, rows: object[]) {
  if (!rows.length) return;
  const cell = (v: unknown) => { const s = String(v); return '"' + (/^[=+\-@]/.test(s) && typeof v === "string" ? "'" + s : s).replace(/"/g, '""') + '"'; };
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([[Object.keys(rows[0]), ...rows.map(Object.values)].map((r) => r.map(cell).join(",")).join("\n")], { type: "text/csv" }));
  a.download = name + ".csv"; a.click(); URL.revokeObjectURL(a.href);
}
function Card({ title, rows, children }: { title: string; rows: object[]; children: React.ReactNode }) {
  return <section className="card"><div className="flex justify-between"><h2 className="font-bold">{title}</h2><button className="no-print underline text-sm" onClick={() => download(title, rows)}>CSV</button></div>{rows.length ? children : <p>No data for this period.</p>}</section>;
}
const bars = (data: Point[]) => <ResponsiveContainer width="100%" height={240}><BarChart data={data} layout="vertical"><XAxis type="number" /><YAxis type="category" dataKey="name" width={120} tick={{ fontSize: 11 }} /><Tooltip /><Bar dataKey="value" fill="#F97316" /></BarChart></ResponsiveContainer>;

export default function Reports() {
  const [from, setFrom] = useState(date(29)), [to, setTo] = useState(date(0)), [group, setGroup] = useState("day"), [branch, setBranch] = useState("");
  const [branches, setBranches] = useState<Branch[]>([]);
  const [data, setData] = useState<Report>();
  const [error, setError] = useState("");
  useEffect(() => { api<Branch[]>("/branches?mine=1").then(setBranches).catch((e) => setError(e.message)); }, []);
  useEffect(() => {
    let stale = false;
    setData(undefined); setError("");
    api<Report>("/reports/summary?" + new URLSearchParams({ from, to, group, branch })).then((d) => !stale && setData(d)).catch((e) => !stale && setError(e.message));
    return () => { stale = true; };
  }, [from, to, group, branch]);
  const [money, setMoney] = useState<{ restaurant: string; orders: number; cash: number; online: number; transfer: number; refunds: number; riderFees: number }[]>([]);
  useEffect(() => { api<typeof money>("/statement?" + new URLSearchParams({ from, to })).then(setMoney).catch(() => setMoney([])); }, [from, to]);
  const t = data?.totals;
  return <div className="space-y-3">
    <div className="no-print flex flex-wrap gap-2">
      <div><input type="date" aria-label="From" value={from} onChange={(e) => setFrom(e.target.value)} /></div><div><input type="date" aria-label="To" value={to} onChange={(e) => setTo(e.target.value)} /></div>
      <div><select aria-label="Group by" value={group} onChange={(e) => setGroup(e.target.value)}><option value="day">Daily</option><option value="week">Weekly</option><option value="month">Monthly</option></select></div>
      {branches.length > 1 && <div><select aria-label="Branch" value={branch} onChange={(e) => setBranch(e.target.value)}><option value="">All branches</option>{branches.map((b) => <option key={b._id} value={b._id}>{b.restaurantName} – {b.name}</option>)}</select></div>}
      <button className="btn" onClick={() => window.print()}>Print or save PDF</button>
    </div>
    <h1 className="text-xl font-black">Report, {from} to {to}</h1>
    {error ? <p role="alert" className="text-red-700">{error}</p> : !data && <p>Loading report</p>}
    {data && t && <>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">{[["Revenue", naira(t.revenue)], ["Orders", t.orders], ["Average order", naira(t.average)], ["Completed", t.completed], ["Cancelled or rejected", t.cancelled], ["Unpaid", `${t.pendingCount}, ${naira(t.pendingAmount)}`], ["Failed deliveries", t.failedDeliveries], ["Avg. delivery minutes", t.deliveryMinutes]].map(([k, v]) => <div key={k} className="card"><p className="text-sm">{k}</p><p className="text-xl font-black">{v}</p></div>)}</div>
      {([["Revenue (₦)", "sales"], ["Orders", "orders"], ["New customers", "newCustomers"]] as const).map(([title, key]) => <Card key={key} title={title} rows={data.trend}>
        <ResponsiveContainer width="100%" height={220}><LineChart data={data.trend}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="name" tick={{ fontSize: 11 }} /><YAxis width={70} /><Tooltip /><Line dataKey={key} stroke="#F97316" strokeWidth={3} /></LineChart></ResponsiveContainer></Card>)}
      <div className="grid gap-3 xl:grid-cols-2">{([["Best sellers (portions)", data.best], ["Least sold (portions)", data.least], ["Sales by category (₦)", data.categories], ["Estimated profit by category (₦)", data.profit], ["Revenue by payment method (₦)", data.methods]] as const).map(([title, rows]) => <Card key={title} title={title} rows={rows}>{bars(rows)}</Card>)}</div>
      {money.length > 0 && <Card title="Money by restaurant" rows={money}>{money.map((m) => <p key={m.restaurant} className="text-sm"><b>{m.restaurant}</b>: {m.orders} orders, cash {naira(m.cash)}, online {naira(m.online)}, transfer {naira(m.transfer)}, refunds {naira(m.refunds)}, rider fees {naira(m.riderFees)}</p>)}</Card>}
      <Card title="Top customers" rows={data.customers}><ul className="text-sm">{data.customers.map((c) => <li key={c.phone}>{c.name}, {c.phone}: {c.orders} orders, {naira(c.spent)}</li>)}</ul></Card>
      <Card title="Inventory" rows={data.inventory}><ul className="text-sm">{data.inventory.map((i, n) => <li key={n}>{i.name}: {i.quantity} {i.unit}{i.low && " (low)"}, bought {i.bought}, used {i.used}, removed {i.removed}, value {naira(i.value)}</li>)}</ul></Card>
    </>}
  </div>;
}
