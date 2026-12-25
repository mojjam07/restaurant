import { useEffect, useState } from "react";
import { api, useLive } from "./api";
type Ticket = { _id: string; number: string; status: string; notes?: string; delayed?: boolean; scheduledFor?: string; prepMinutes: number; next: string[];
  items: { name: string; qty: number }[]; history: { to: string; at: string }[] };
export default function Kitchen() {
  const { data = [], error, load } = useLive<Ticket[]>("/orders");
  const [now, setNow] = useState(Date.now());
  const [problem, setProblem] = useState("");
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 15_000); return () => clearInterval(t); }, []);
  const send = (path: string, method: string, body: object) => api(path, method, body).then(() => { setProblem(""); load(); }).catch((e) => setProblem(e.message));
  const tickets = data.filter((o) => ["Confirmed", "Preparing", "Ready"].includes(o.status)).map((o) => {
    const at = (s: string) => new Date(o.history.find((h) => h.to === s)?.at ?? now).getTime();
    const start = o.scheduledFor ? Math.max(at("Confirmed"), new Date(o.scheduledFor).getTime() - o.prepMinutes * 60_000) : at("Confirmed");
    const minutes = Math.max(0, Math.floor(((o.status === "Ready" ? at("Ready") : now) - start) / 60_000));
    return { ...o, minutes, late: o.status !== "Ready" && (o.delayed || minutes >= o.prepMinutes), since: start };
  }).sort((a, b) => Number(a.status === "Ready") - Number(b.status === "Ready") || Number(b.late) - Number(a.late) || a.since - b.since);
  return <div className="space-y-3">
    <p role="alert" className="text-red-700">{error || problem}</p>
    {!tickets.length && <p>The kitchen queue is clear.</p>}
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{tickets.map((o) => <article key={o._id} className={"card space-y-2 !border-4 " + (o.late ? "!border-red-600" : o.status === "Ready" ? "!border-green-600" : o.status === "Preparing" ? "!border-yellow-400" : "")}>
      <p className="flex justify-between font-bold"><span>{o.status === "Confirmed" ? "New" : o.status}{o.late && ", delayed"}</span><span>{o.minutes} min</span></p>
      <p className="break-all text-sm">{o.number}</p>
      {o.scheduledFor && <p className="font-bold text-orange-700">Scheduled for {new Date(o.scheduledFor).toLocaleString()}</p>}
      <ul className="text-xl font-bold">{o.items.map((i) => <li key={i.name}>{i.qty} × {i.name}</li>)}</ul>
      {o.notes && <p className="rounded bg-yellow-100 p-2 text-lg">{o.notes}</p>}
      <div className="flex flex-wrap gap-2">
        {o.next.filter((s) => ["Preparing", "Ready"].includes(s)).map((s) => <button key={s} className="btn" onClick={() => send(`/orders/${o.number}/status`, "PATCH", { status: s })}>{s === "Preparing" ? "Start preparing" : "Mark ready"}</button>)}
        {o.status !== "Ready" && <button className="underline" onClick={() => send(`/orders/${o.number}/flag`, "POST", { delayed: !o.delayed })}>{o.delayed ? "Clear delay flag" : "Flag delay"}</button>}
      </div>
    </article>)}</div>
  </div>;
}
