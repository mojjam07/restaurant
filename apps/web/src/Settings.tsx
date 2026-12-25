import { useEffect, useState, type FormEvent } from "react";
import { api, type Branch } from "./api";
import { useAuth } from "./auth";
export default function Settings() {
  const user = useAuth().user!;
  const [branches, setBranches] = useState<Branch[]>([]);
  const [id, setId] = useState(user.branch ?? "");
  const [message, setMessage] = useState("");
  useEffect(() => { api<Branch[]>("/branches?mine=1").then((b) => { setBranches(b); setId((x) => x || (b[0]?._id ?? "")); }).catch((e) => setMessage(e.message)); }, []);
  const b = branches.find((x) => x._id === id);
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget), body: Record<string, unknown> = Object.fromEntries(f);
    for (const k of ["deliveryMinutes", "prepMinutes", "minOrder", "taxPercent"]) body[k] = Number(body[k]);
    for (const k of ["isOpen", "delivery", "pickup"]) body[k] = f.has(k);
    body.days = f.getAll("days").map(Number);
    try { const saved = await api<Branch>("/branches/" + id, "PATCH", body); setBranches((all) => all.map((x) => (x._id === id ? saved : x))); setMessage("Saved"); }
    catch (err) { setMessage((err as Error).message); }
  }
  const field = (name: keyof Branch, label: string, type = "text") => <label>{label}<input name={name} type={type} defaultValue={String(b?.[name] ?? "")} step="any" /></label>;
  return <div className="mx-auto max-w-2xl space-y-3">
    {branches.length > 1 && <select aria-label="Branch" value={id} onChange={(e) => setId(e.target.value)}>{branches.map((x) => <option key={x._id} value={x._id}>{x.restaurantName} – {x.name}</option>)}</select>}
    <p role="status">{message}</p>
    {b && <form key={id} onSubmit={save} className="card grid gap-3 sm:grid-cols-2">
      {field("name", "Branch name")}{field("phone", "Phone")}{field("address", "Address")}{field("bankDetails", "Bank transfer details (empty turns it off)")}
      {field("prepMinutes", "Preparation target (minutes)", "number")}{field("deliveryMinutes", "Typical travel time (minutes)", "number")}{field("opensAt", "Opens", "time")}{field("closesAt", "Closes", "time")}{field("minOrder", "Minimum order (₦)", "number")}{field("taxPercent", "Tax and service (%)", "number")}
      <fieldset className="sm:col-span-2">{["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d, i) => <label key={d} className="mr-3"><input type="checkbox" name="days" value={i} defaultChecked={b.days.includes(i)} className="mr-1 !w-auto" />{d}</label>)}</fieldset>
      <fieldset className="sm:col-span-2">{([["isOpen", "Accepting orders"], ["delivery", "Delivery"], ["pickup", "Pickup"]] as const).map(([k, label]) => <label key={k} className="mr-4"><input type="checkbox" name={k} defaultChecked={b[k]} className="mr-1 !w-auto" />{label}</label>)}</fieldset>
      <button className="btn sm:col-span-2">Save settings</button>
    </form>}
  </div>;
}
