import { useState, type FormEvent } from "react";
import { api, useLive } from "./api";
import type { Restaurant } from "./Home";
import { useAuth } from "./auth";
export function Team() {
  const { data, error, load } = useLive<{ _id: string; email: string; name?: string; role: string; active?: boolean }[]>("/staff");
  const [message, setMessage] = useState("");
  return <div className="max-w-2xl space-y-2"><p role="status">{error || message}</p>
    {data?.map((u) => <div key={u._id} className="card flex items-center gap-3"><p className="flex-1 break-all">{u.name || u.email}, {u.role}{u.active === false && " (turned off)"}</p>
      <button className="btn" onClick={() => { if (u.active !== false && !window.confirm(`Turn off ${u.email}? They lose access immediately.`)) return;
        api("/staff/" + u._id, "PATCH", { active: u.active === false }).then(() => { setMessage("Saved"); load(); }).catch((e) => setMessage(e.message)); }}>{u.active === false ? "Turn on" : "Turn off"}</button></div>)}
  </div>;
}
const fields = [["name", "Restaurant name"], ["cuisine", "Cuisine"], ["tagline", "Headline"], ["about", "About"], ["logo", "Logo link (https)"], ["cover", "Cover image link (https)"], ["phone", "Phone"], ["email", "Email"], ["instagram", "Instagram link"], ["facebook", "Facebook link"]] as const;
export function Restaurants() {
  const { data, error, load } = useLive<Restaurant[]>("/restaurants/manage");
  const [picked, setPicked] = useState("");
  const [message, setMessage] = useState("");
  const superadmin = useAuth().user!.role === "superadmin";
  const current = data?.find((r) => r._id === picked) ?? data?.[0];
  const send = (path: string, method: string, body: object) => api(path, method, body).then(() => { setMessage("Saved"); load(); }).catch((e) => setMessage(e.message));
  function save(e: FormEvent<HTMLFormElement>) { e.preventDefault(); send("/restaurants/" + current!._id, "PUT", Object.fromEntries(new FormData(e.currentTarget))); }
  return <div className="max-w-2xl space-y-2"><p role="status">{error || message}</p>
    {superadmin && data?.map((r) => <div key={r._id} className="card flex items-center gap-3"><button className="flex-1 text-left font-bold" onClick={() => setPicked(r._id)}>{r.name} <span className="text-sm font-normal">({r.status})</span></button>
      <button className="btn" onClick={() => send(`/restaurants/${r._id}/status`, "PATCH", { status: r.status === "approved" ? "suspended" : "approved" })}>{r.status === "approved" ? "Suspend" : "Approve"}</button></div>)}
    {current && <form key={current._id} onSubmit={save} className="card space-y-2">{!superadmin && current.status !== "approved" && <p>Your restaurant is {current.status}. Customers can't see it yet.</p>}
      {fields.map(([k, label]) => <label key={k} className="block">{label}<input name={k} defaultValue={current[k] ?? ""} required={k === "name"} /></label>)}<button className="btn">Save profile</button></form>}
    {superadmin && current && <form key={"pay" + current._id} className="card space-y-2" onSubmit={(e) => { e.preventDefault(); send(`/restaurants/${current._id}/payout`, "PATCH", Object.fromEntries(new FormData(e.currentTarget))); }}>
      <p className="font-bold">Payouts for {current.name}</p><input name="paystackSubaccount" aria-label="Paystack subaccount" placeholder="Paystack subaccount (ACCT_…)" defaultValue={current.paystackSubaccount ?? ""} />
      <input name="flwSubaccount" aria-label="Flutterwave subaccount" placeholder="Flutterwave subaccount (RS_…)" defaultValue={current.flwSubaccount ?? ""} /><button className="btn">Save payout codes</button></form>}
  </div>;
}
