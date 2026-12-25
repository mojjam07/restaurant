import { useState, type FormEvent } from "react";
import { api, naira, useLive } from "./api";
type Row = { _id: string; number: string; status: string; type: string; total: number; subtotal: number; discount?: number; tax?: number; deliveryFee: number; address?: string; notes?: string; createdAt: string;
  customer: { name: string; phone: string }; payment: { method: string; status: string; reference?: string }; rider?: { email?: string };
  items: { name: string; qty: number; price: number }[]; history: { from?: string; to: string; by: string; at: string; reason?: string }[] };
type Result = { rows: Row[]; total: number; counts: [string, number][] };
const statuses = ["Pending", "Confirmed", "Preparing", "Ready", "Out for Delivery", "Delivery Failed", "Delivered", "Collected", "Cancelled", "Rejected"];
const cell = (v: unknown) => { const s = String(v ?? ""); return '"' + (/^[=+\-@]/.test(s) ? "'" + s : s).replace(/"/g, '""') + '"'; };

export default function Orders() {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<Row>();
  const [problem, setProblem] = useState("");
  const { data, error } = useLive<Result>(`/orders/search?${query}&page=${page}`);
  function search(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setPage(1);
    setQuery(new URLSearchParams(Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>).toString());
  }
  async function download() {
    try {
      const { rows } = await api<Result>(`/orders/search?${query}&all=1`);
      const csv = [["Order", "Date", "Customer", "Phone", "Type", "Status", "Payment", "Total"], ...rows.map((o) => [o.number, o.createdAt, o.customer.name, o.customer.phone, o.type, o.status, o.payment.status, o.total])].map((r) => r.map(cell).join(",")).join("\n");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = "orders.csv"; a.click(); URL.revokeObjectURL(a.href);
    } catch (e) { setProblem((e as Error).message); }
  }
  const pick = (name: string, label: string, options: string[]) => <select name={name} aria-label={label}><option value="">{label}</option>{options.map((o) => <option key={o}>{o}</option>)}</select>;
  return <div className="space-y-3">
    <div className="grid grid-cols-3 gap-2 lg:grid-cols-9">{data?.counts.map(([s, n]) => <div key={s} className="card !p-2"><p className="text-xl font-black">{n}</p><p className="text-xs">{s}</p></div>)}</div>
    <form onSubmit={search} className="grid gap-2 sm:grid-cols-4">
      <input name="q" placeholder="Order, name or phone" />{pick("status", "Any status", statuses)}{pick("type", "Any type", ["delivery", "pickup"])}{pick("payment", "Any payment", ["Pending", "Successful", "Refunded", "Partially Refunded"])}
      <input name="rider" placeholder="Rider email" /><input name="from" type="date" aria-label="From" /><input name="to" type="date" aria-label="To" />
      <select name="sort" aria-label="Sort"><option value="-createdAt">Newest</option><option value="createdAt">Oldest</option><option value="-total">Highest total</option><option value="total">Lowest total</option></select>
      <button className="btn">Search</button><button type="button" className="underline" onClick={download}>Export CSV</button>
    </form>
    <p role="alert" className="text-red-700">{error || problem}</p>
    <div className="overflow-x-auto"><table className="w-full whitespace-nowrap text-left text-sm">
      <thead><tr>{["Order", "Customer", "Phone", "Type", "Items", "Total", "Payment", "Status", "Rider", "Date", ""].map((h, i) => <th key={i} className="p-2">{h}</th>)}</tr></thead>
      <tbody>{data?.rows.map((o) => <tr key={o._id} className="border-t">
        {[o.number, o.customer.name, o.customer.phone, o.type, o.items.reduce((s, i) => s + i.qty, 0), naira(o.total), o.payment.status, o.status, o.rider?.email ?? "None", new Date(o.createdAt).toLocaleString()].map((v, i) => <td key={i} className="p-2">{v}</td>)}
        <td><button className="underline" onClick={() => setOpen(o)}>View</button></td></tr>)}</tbody>
    </table></div>
    {data?.total === 0 && <p>No orders match these filters.</p>}
    <div className="flex items-center gap-3"><button className="btn" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page} of {Math.max(1, Math.ceil((data?.total ?? 0) / 20))}</span><button className="btn" disabled={page * 20 >= (data?.total ?? 0)} onClick={() => setPage(page + 1)}>Next</button></div>
    {open && <aside role="dialog" aria-label="Order details" className="fixed inset-y-0 right-0 w-full max-w-md space-y-2 overflow-y-auto border-l bg-white p-4 shadow-xl">
      <button className="btn" onClick={() => setOpen(undefined)}>Close</button>
      <h2 className="font-black">{open.number}</h2><p>{open.customer.name}, {open.customer.phone}</p>
      <p>{open.type}. {open.address}</p><p>{open.notes}</p>
      <ul>{open.items.map((i, n) => <li key={n}>{i.qty} × {i.name}, {naira(i.price)} each</li>)}</ul>
      <p>Subtotal {naira(open.subtotal)}, discount {naira(open.discount ?? 0)}, tax {naira(open.tax ?? 0)}, delivery {naira(open.deliveryFee ?? 0)}, total {naira(open.total)}</p>
      <p>{open.payment.method}, {open.payment.status} {open.payment.reference}</p><p>Rider: {open.rider?.email ?? "None"}</p>
      <h3 className="font-bold">History</h3>
      <ol>{open.history.map((h, n) => <li key={n}>{new Date(h.at).toLocaleString()}: {h.from ? h.from + " to " : ""}{h.to}, by {h.by}{h.reason && `. ${h.reason}`}</li>)}</ol>
    </aside>}
  </div>;
}
