import { Minus, Plus, ShoppingBag, UtensilsCrossed, Star, Search } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useAuth } from "./auth";
import { ReviewForm } from "./Reviews";
import { basePrice, api, naira, useLive, type Branch, type Food } from "./api";
type Line = { key: string; food: Food; options: string[]; price: number; qty: number };

function Meal({ food, onAdd }: { food: Food; onAdd: (l: Omit<Line, "qty">) => void }) {
  const sizes = food.options.filter((o) => o.group === "size");
  const [size, setSize] = useState(sizes[0]?.name ?? "");
  const [extras, setExtras] = useState<string[]>([]);
  const options = [size, ...extras].filter(Boolean);
  const price = basePrice(food) + food.options.filter((o) => options.includes(o.name)).reduce((s, o) => s + o.price, 0);
  return <article className="card group flex flex-col !p-0 overflow-hidden">
    <div className="relative h-40 overflow-hidden bg-gradient-to-br from-orange-100 to-yellow-100">
      {food.image ? <img src={food.image} alt={food.name} loading="lazy" className="h-full w-full object-cover transition duration-300 group-hover:scale-105" /> : <UtensilsCrossed aria-hidden className="m-auto mt-14 text-orange-400" size={40} />}
      {basePrice(food) < food.price && <span className="absolute left-3 top-3 rounded-full bg-yellow-400 px-3 py-1 text-xs font-bold">Sale</span>}
    </div>
    <div className="flex flex-1 flex-col gap-2 p-4">
      <p className="text-xs font-bold uppercase text-orange-700">{food.category}</p>
      <h3 className="text-lg font-bold leading-tight">{food.name}</h3>
      {!!food.totalReviews && <p className="flex items-center gap-1 text-sm"><Star size={14} className="fill-yellow-400 text-yellow-400" />{food.rating} ({food.totalReviews})</p>}
      {sizes.length > 0 && <select aria-label={"Size of " + food.name} value={size} onChange={(e) => setSize(e.target.value)}>{sizes.map((o) => <option key={o.name}>{o.name}</option>)}</select>}
      {food.options.filter((o) => o.group === "extra").map((o) => <label key={o.name} className="text-sm">
        <input type="checkbox" className="mr-2 !w-auto accent-orange-500" checked={extras.includes(o.name)} onChange={() => setExtras((x) => x.includes(o.name) ? x.filter((n) => n !== o.name) : [...x, o.name])} />{o.name} +{naira(o.price)}</label>)}
      <div className="mt-auto flex items-center justify-between pt-2">
        <p className="text-xl font-extrabold">{naira(price)} {basePrice(food) < food.price && <s className="text-sm font-normal text-neutral-500">{naira(price - basePrice(food) + food.price)}</s>}</p>
        <button className="btn" aria-label={"Add " + food.name} onClick={() => onAdd({ key: food._id + options.join(), food, options, price })}><Plus size={18} />Add</button>
      </div>
    </div>
  </article>;
}

export function Menu() {
  const [foods, setFoods] = useState<Food[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchId, setBranchId] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [address, setAddress] = useState("");
  const [when, setWhen] = useState("");
  const [range, setRange] = useState<{ min: number; max: number } | null>(null);
  const [saved, setSaved] = useState<string[]>([]);
  const [q, setQ] = useState(new URLSearchParams(location.search).get("q") ?? "");
  const [code, setCode] = useState("");
  const [promo, setPromo] = useState<{ discount: number; freeDelivery: boolean }>();
  const [cat, setCat] = useState("");
  const [sort, setSort] = useState("");
  const [synced, setSynced] = useState(false);
  const [type, setType] = useState("delivery");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [method, setMethod] = useState("cash");
  const go = useNavigate();
  const { user } = useAuth();
  const saves = user?.role === "customer";
  useEffect(() => { const p = new URLSearchParams(location.search), r = p.get("restaurant");
    api<Branch[]>("/branches" + (r ? "?restaurant=" + encodeURIComponent(r) : "")).then((b) => { setBranches(b); setBranchId(b.find((x) => x._id === p.get("branch"))?._id ?? b[0]?._id ?? ""); }).catch((e) => setError(e.message)); }, []);
  useEffect(() => {
    let stale = false;
    setLines([]); setFoods([]); setSynced(false); setCat("");
    if (branchId) (async () => {
      const list = await api<Food[]>("/foods?branch=" + branchId);
      const saved = saves ? await api<{ foodId: string; qty: number; options: string[] }[]>("/cart?branch=" + branchId) : [];
      if (stale) return;
      setFoods(list);
      setLines(saved.flatMap((x) => {
        const food = list.find((f) => f._id === x.foodId);
        if (!food) return [];
        const price = basePrice(food) + food.options.filter((o) => x.options.includes(o.name)).reduce((s, o) => s + o.price, 0);
        return [{ key: food._id + x.options.join(), food, options: x.options, price, qty: x.qty }];
      }));
      setSynced(true);
    })().catch((e) => setError(e.message));
    return () => { stale = true; };
  }, [branchId, saves]);
  useEffect(() => {
    if (!synced || !saves) return;
    const t = setTimeout(() => api("/cart", "PUT", { branchId, items: lines.map((l) => ({ foodId: l.food._id, qty: l.qty, options: l.options })) }).catch((e) => setError(e.message)), 400);
    return () => clearTimeout(t);
  }, [lines]);
  const change = (l: Omit<Line, "qty">, n: number) => setLines((all) => all.some((x) => x.key === l.key)
    ? all.map((x) => x.key === l.key ? { ...x, qty: Math.min(50, x.qty + n) } : x).filter((x) => x.qty > 0) : [...all, { ...l, qty: 1 }]);
  const branch = branches.find((b) => b._id === branchId);
  const subtotal = lines.reduce((s, l) => s + l.price * l.qty, 0);
  const off = promo?.discount ?? 0;
  const total = subtotal - off + Math.round(((subtotal - off) * (branch?.taxPercent ?? 0)) / 100);
  useEffect(() => setPromo(undefined), [subtotal, type, branchId]);
  useEffect(() => { if (saves) api<string[]>("/addresses").then((a) => { setSaved(a); setAddress((x) => x || (a[0] ?? "")); }).catch(() => {}); else { setSaved([]); setAddress(""); } }, [saves]);
  const forget = (a: string) => api("/addresses", "DELETE", { address: a }).then(() => { setSaved((all) => all.filter((x) => x !== a)); if (address === a) setAddress(""); }).catch((e) => setError(e.message));
  useEffect(() => { setRange(null); if (branchId) api<typeof range>(`/branches/${branchId}/delivery-range`).then(setRange).catch(() => {}); }, [branchId]);
  const applyCode = () => api<{ discount: number; freeDelivery: boolean }>("/promos/check", "POST", { code, branchId, type, subtotal }).then((r) => { setPromo(r); setError(""); }).catch((e) => setError(e.message));
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setError("");
    const d = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    try {
      const { number } = await api<{ number: string }>("/orders", "POST", { branchId, type, method, code, scheduledFor: when ? new Date(when).toISOString() : undefined, email: d.email || undefined, address: d.address ?? "", notes: d.notes,
        customer: { name: d.name, phone: d.phone }, items: lines.map((l) => ({ foodId: l.food._id, qty: l.qty, options: l.options })) });
      if (["paystack", "flutterwave"].includes(method)) {
        try { location.href = (await api<{ url: string }>(`/orders/${number}/pay`, "POST")).url; return; } catch { /* retry from the tracking page */ }
      }
      go("/track/" + number);
    } catch (err) { setError((err as Error).message); setBusy(false); }
  }
  return <div className="grid gap-8 pb-20 lg:grid-cols-[1fr_23rem] lg:pb-0">
    <section className="space-y-5">
      <h1 className="text-4xl font-extrabold">What are you eating today?</h1>
      <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto]">
        <div className="relative"><Search aria-hidden size={18} className="absolute left-3 top-3.5 text-neutral-400" /><input className="!pl-10" aria-label="Search meals" placeholder="Search meals" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <select aria-label="Branch" value={branchId} onChange={(e) => setBranchId(e.target.value)}>{branches.map((b) => <option key={b._id} value={b._id}>{b.restaurantName} – {b.name}{b.openNow ? "" : " (closed)"}</option>)}</select>
        <select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value)}><option value="">Menu order</option><option value="low">Price: low to high</option><option value="high">Price: high to low</option></select>
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1">{["", ...new Set(foods.map((f) => f.category))].map((c) => <button key={c} type="button" aria-pressed={cat === c} className={"chip " + (cat === c ? "chip-on" : "")} onClick={() => setCat(c)}>{c || "All"}</button>)}</div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{foods.filter((f) => f.name.toLowerCase().includes(q.toLowerCase()) && (!cat || f.category === cat)).sort((a, b) => sort ? (sort === "low" ? basePrice(a) - basePrice(b) : basePrice(b) - basePrice(a)) : 0).map((f) => <Meal key={f._id} food={f} onAdd={(l) => change(l, 1)} />)}</div>
    </section>
    {lines.length > 0 && <a href="#cart" className="btn fixed inset-x-4 bottom-4 z-20 justify-center shadow-xl lg:hidden"><ShoppingBag size={18} />View order, {naira(total)}</a>}
    <form onSubmit={submit} id="cart" className="card h-fit space-y-3 lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto">
      <h2 className="text-xl font-bold">Your order</h2>
      {lines.map((l) => <div key={l.key} className="flex items-center gap-2 text-sm"><span className="flex-1">{l.food.name}{l.options.length > 0 && ` (${l.options.join(", ")})`}</span>
        <button type="button" className="btn" aria-label="Remove one" onClick={() => change(l, -1)}><Minus size={14} /></button>{l.qty}<button type="button" className="btn" aria-label="Add one" onClick={() => change(l, 1)}><Plus size={14} /></button></div>)}
      <select aria-label="Delivery or pickup" value={type} onChange={(e) => setType(e.target.value)}><option value="delivery">Home delivery</option><option value="pickup">Restaurant pickup</option></select>
      <input name="name" placeholder="Name" defaultValue={user?.role === "customer" ? user.name : ""} required />
      <input name="phone" placeholder="Phone, e.g. 08012345678" required />
      {type === "delivery" && <>
        {saved.map((a) => <div key={a} className="flex items-center gap-2 text-sm"><button type="button" aria-pressed={address === a} className={"chip flex-1 !rounded-xl text-left " + (address === a ? "chip-on" : "")} onClick={() => setAddress(a)}>{a}</button>
          <button type="button" className="underline" aria-label={"Remove address " + a} onClick={() => forget(a)}>Remove</button></div>)}
        <textarea name="address" placeholder="Delivery address" value={address} onChange={(e) => setAddress(e.target.value)} required /></>}
      <label className="block text-sm">Schedule for later (optional)<input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} /></label>
      <textarea name="notes" placeholder="Special instructions" />
      <div className="flex gap-2"><input aria-label="Discount code" placeholder="Discount code" value={code} onChange={(e) => { setCode(e.target.value); setPromo(undefined); }} /><button type="button" className="btn" disabled={!code || !lines.length} onClick={applyCode}>Apply</button></div>
      {promo && <p role="status" className="text-green-700">{promo.freeDelivery ? "Free delivery applied" : `You save ${naira(off)}`}</p>}
      {branch && !when && <p className="text-sm">{type === "delivery" ? "Arrives in" : "Ready in"} about {branch.prepMinutes + (type === "delivery" ? branch.deliveryMinutes : 0)} minutes</p>}
      {type === "delivery" && !promo?.freeDelivery && <p className="text-sm">Delivery fee is set by the rider{range && `: ${naira(range.min)}${range.max > range.min ? " to " + naira(range.max) : ""}`}. It's added once the restaurant picks one.</p>}
      <p className="text-lg font-bold">Total {naira(lines.length ? total : 0)}</p>
      <select aria-label="Payment method" value={method} onChange={(e) => setMethod(e.target.value)}><option value="cash">Cash {type === "delivery" ? "on delivery" : "at pickup"}</option>{([["paystack", "Pay online with Paystack"], ["flutterwave", "Pay online with Flutterwave"], ["transfer", "Bank transfer"]] as const).filter(([v]) => branch?.methods.includes(v)).map(([v, label]) => <option key={v} value={v}>{label}</option>)}</select>
      {["paystack", "flutterwave"].includes(method) && <input name="email" type="email" placeholder="Email" required />}
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <button className="btn w-full" disabled={busy || !lines.length || (!branch?.openNow && !when)}>Place order</button>
    </form>
  </div>;
}
type Tracked = { deliveryFee?: number | null; etaAt?: string; bank?: string; rider?: { name?: string; phone?: string } | null; number: string; status: string; type: string; total: number; createdAt: string; payment: { status: string; method: string }; items: { foodId: string; name: string; qty: number }[]; history: { to: string; at: string; reason?: string }[] };
export function Track() {
  const { number = "" } = useParams();
  const { data: o, error } = useLive<Tracked>("/orders/track/" + number, number);
  useEffect(() => { api(`/orders/${number}/verify`, "POST").catch(() => {}); }, [number]);
  const [payError, setPayError] = useState("");
  const pay = () => api<{ url: string }>(`/orders/${number}/pay`, "POST").then((r) => { location.href = r.url; }).catch((e) => setPayError(e.message));
  if (!o) return <p>{error || "Loading your order"}</p>;
  const steps = ["Pending", "Confirmed", "Preparing", "Ready", ...(o.type === "delivery" ? ["Out for Delivery", "Delivered"] : ["Collected"])];
  return <div className="mx-auto max-w-lg space-y-4">
    <h1 className="text-2xl font-black break-all">{o.number}</h1>
    <p>Placed {new Date(o.createdAt).toLocaleString()}. Total {naira(o.total)}. Payment {o.payment.status}.</p>
    {["Paystack", "Flutterwave"].includes(o.payment.method) && o.payment.status === "Pending" && o.deliveryFee != null && !["Cancelled", "Rejected"].includes(o.status) && <button className="btn" onClick={pay}>Pay now</button>}
    {payError && <p role="alert" className="text-red-700">{payError}</p>}
    {o.rider?.phone && <p className="card">Your rider: {o.rider.name}, <a href={"tel:" + o.rider.phone}>{o.rider.phone}</a></p>}
    {o.status === "Delivery Failed" && <p className="card text-red-700">Delivery failed: {o.history.at(-1)?.reason}. The restaurant will follow up.</p>}
    {o.bank && o.payment.status === "Pending" && o.deliveryFee != null && <p className="card">Transfer {naira(o.total)} to {o.bank}. Use {o.number} as the description. We confirm your order once the money arrives.</p>}
    {["Delivered", "Collected"].includes(o.status) && [...new Map(o.items.map((i) => [i.foodId, i])).values()].map((i) => <ReviewForm key={i.foodId} number={o.number} foodId={i.foodId} name={i.name} />)}
    {o.etaAt && !["Delivered", "Collected", "Cancelled", "Rejected", "Delivery Failed"].includes(o.status) && <p className="card font-bold">Estimated {o.type === "delivery" ? "arrival" : "pickup"}: {new Date(o.etaAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</p>}
    {o.type === "delivery" && <p className="card">{o.deliveryFee == null ? "Delivery fee: waiting for the restaurant to pick a rider. Your total will update here." : `Delivery fee ${naira(o.deliveryFee)}, included in your total.`}</p>}
    <ul>{o.items.map((i) => <li key={i.name}>{i.qty} × {i.name}</li>)}</ul>
    {["Cancelled", "Rejected"].includes(o.status)
      ? <p className="card text-red-700">{o.status}: {o.history.at(-1)?.reason}</p>
      : <ol className="border-l-4 border-neutral-200">{steps.map((s) => {
          const h = o.history.find((x) => x.to === s);
          return <li key={s} className={"-ml-1 border-l-4 py-3 pl-4 " + (h ? "border-orange-500 font-semibold" : "border-transparent text-neutral-500")}>
            {s === "Pending" ? "Order placed" : s}{h && <span className="block text-sm font-normal">{new Date(h.at).toLocaleTimeString()}</span>}</li>;
        })}</ol>}
  </div>;
}
