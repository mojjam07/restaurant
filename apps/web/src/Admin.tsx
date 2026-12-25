import { useState, type FormEvent } from "react";
import { api, useLive } from "./api";
type Promo = { _id: string; code: string; type: string; value: number; used: number; usageLimit: number; active: boolean; expiresAt?: string };
export function Promos() {
  const { data, error, load } = useLive<Promo[]>("/promos");
  const [message, setMessage] = useState("");
  const send = (path: string, method: string, body: object) => api(path, method, body).then(() => { setMessage("Saved"); load(); return true; }).catch((e) => { setMessage(e.message); return false; });
  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget, d = Object.fromEntries(new FormData(form)) as Record<string, string>;
    if (await send("/promos", "POST", { ...d, value: Number(d.value), minOrder: Number(d.minOrder), usageLimit: Number(d.usageLimit), perCustomer: Number(d.perCustomer) })) form.reset();
  }
  const number = (name: string, label: string) => <label>{label}<input name={name} type="number" min="0" defaultValue="0" /></label>;
  return <div className="max-w-2xl space-y-3">
    <p role="status">{error || message}</p>
    <form onSubmit={add} className="card grid gap-2 sm:grid-cols-2">
      <label>Code<input name="code" required /></label>
      <label>Type<select name="type"><option value="percent">Percentage off</option><option value="fixed">Amount off (₦)</option><option value="freeDelivery">Free delivery</option></select></label>
      {number("value", "Value")}{number("minOrder", "Minimum order (₦)")}{number("usageLimit", "Total uses (0 = unlimited)")}{number("perCustomer", "Uses per phone (0 = unlimited)")}
      <label>Expires<input name="expiresAt" type="date" /></label><button className="btn self-end">Create code</button>
    </form>
    {data?.map((p) => <div key={p._id} className="card flex items-center gap-3"><p className="flex-1">{p.code}: {p.type === "freeDelivery" ? "free delivery" : p.type === "percent" ? p.value + "% off" : "₦" + p.value + " off"}, used {p.used}{p.usageLimit ? " of " + p.usageLimit : ""}{p.expiresAt && `, ends ${new Date(p.expiresAt).toLocaleDateString()}`}</p>
      <button className="btn" onClick={() => send("/promos/" + p._id, "PATCH", { active: !p.active })}>{p.active ? "Turn off" : "Turn on"}</button></div>)}
  </div>;
}
export function Audit() {
  const { data, error } = useLive<{ _id: string; actor: string; role: string; action: string; details: string; createdAt: string }[]>("/audit");
  return <div className="space-y-2">{error && <p role="alert">{error}</p>}{data?.length === 0 && <p>No staff actions recorded yet.</p>}
    {data?.map((a) => <div key={a._id} className="card break-all text-sm"><p className="font-bold">{a.actor} ({a.role}), {new Date(a.createdAt).toLocaleString()}</p><p>{a.action}</p><p className="text-neutral-600">{a.details}</p></div>)}</div>;
}
