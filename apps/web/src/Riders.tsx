import { useEffect, useState, type FormEvent } from "react";
import { api, useLive } from "./api";
type Rider = { email: string; name?: string; phone?: string; available?: boolean; deliveryFee?: number; active: number; delivered: number; failed: number; minutes: number | null };
export function Riders() {
  const { data, error } = useLive<Rider[]>("/riders");
  return <div className="space-y-3">
    {error && <p role="alert">{error}</p>}
    {data?.length === 0 && <p>No riders yet. A super admin can add one under Menu.</p>}
    {data?.map((r) => <div key={r.email} className="card"><p className="font-bold">{r.name || r.email} ({r.available === false ? "unavailable" : "available"})</p>
      <p>{r.phone} {r.deliveryFee != null ? `Fee ₦${r.deliveryFee}` : "No fee set"}</p><p className="text-sm">Active {r.active}, delivered {r.delivered}, failed {r.failed}{r.minutes !== null && `, average ${r.minutes} min on the road`}</p></div>)}
  </div>;
}
export function Profile() {
  const [me, setMe] = useState<{ name?: string; phone?: string; available?: boolean; deliveryFee?: number }>();
  const [message, setMessage] = useState("");
  useEffect(() => { api<NonNullable<typeof me>>("/me/profile").then(setMe).catch((e) => setMessage(e.message)); }, []);
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    await api("/me/profile", "PATCH", { name: f.get("name"), phone: f.get("phone"), available: f.has("available"), deliveryFee: Number(f.get("deliveryFee")) }).then(() => setMessage("Saved")).catch((x) => setMessage(x.message));
  }
  return <div className="max-w-sm space-y-3"><p role="status">{message}</p>
    {me && <form onSubmit={save} className="card space-y-3"><input name="name" placeholder="Name" defaultValue={me.name} required /><input name="phone" placeholder="Phone" defaultValue={me.phone} required />
      <label className="block">Your delivery fee (₦)<input name="deliveryFee" type="number" min="0" max="50000" defaultValue={me.deliveryFee} required /></label>
      <label className="block"><input type="checkbox" name="available" defaultChecked={me.available !== false} className="mr-2 !w-auto" />Available for deliveries</label><button className="btn">Save profile</button></form>}
  </div>;
}
