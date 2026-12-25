import { useState, type FormEvent } from "react";
import { api, naira, useLive } from "./api";
import { useAuth } from "./auth";
type Item = { _id: string; branchId: string; name: string; unit: string; quantity: number; minimum: number; cost: number };
type Meal = { _id: string; branchId: string; name: string; recipe?: { ingredientId: string; qty: number }[]; ignoreStock?: boolean };
type Data = { suppliers: { _id: string; branchId: string; name: string; phone?: string }[]; items: Item[]; meals: Meal[]; movements: { _id: string; ingredient: string; type: string; change: number; note: string; by: string; createdAt: string }[] };

export default function Inventory() {
  const user = useAuth().user!;
  const { data, error, load } = useLive<Data>("/inventory");
  const [message, setMessage] = useState("");
  const [mealId, setMealId] = useState("");
  const [picked, setPicked] = useState("");
  const branches = [...new Set(data?.meals.map((m) => m.branchId))];
  const branchId = picked || user.branch || branches[0] || "";
  const items = data?.items.filter((i) => i.branchId === branchId) ?? [];
  const meals = data?.meals.filter((m) => m.branchId === branchId) ?? [];
  const meal = meals.find((m) => m._id === mealId);
  const send = (path: string, method: string, body: object) => api(path, method, body).then(() => { setMessage("Saved"); load(); return true; }).catch((e) => { setMessage(e.message); return false; });
  const submit = (run: (d: Record<string, string>) => Promise<boolean>) => async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); const form = e.currentTarget;
    if (await run(Object.fromEntries(new FormData(form)) as Record<string, string>)) form.reset();
  };
  return <div className="max-w-2xl space-y-3">
    {branches.length > 1 && <select aria-label="Branch" value={branchId} onChange={(e) => { setPicked(e.target.value); setMealId(""); }}>{branches.map((b, n) => <option key={b} value={b}>Branch {n + 1}: {data?.meals.find((m) => m.branchId === b)?.name}</option>)}</select>}
    <p role="status">{error || message}</p>
    <p className="font-bold">Stock value {naira(Math.round(items.reduce((s, i) => s + Math.max(0, i.quantity) * i.cost, 0)))}</p>
    {items.map((i) => <div key={i._id} className="card space-y-2">
      <p className="font-semibold">{i.name}: {Math.round(i.quantity * 1000) / 1000} {i.unit} {i.quantity <= 0 ? <span className="text-red-700">Out of stock</span> : i.quantity <= i.minimum && <span className="text-amber-700">Low</span>}</p>
      <form className="flex gap-2" onSubmit={submit((d) => send(`/inventory/${i._id}/move`, "POST", { ...d, qty: Number(d.qty), unitCost: d.unitCost ? Number(d.unitCost) : undefined }))}>
        <select name="type" aria-label="Movement"><option value="in">Stock in</option><option value="out">Stock out</option><option value="count">Set counted</option></select>
        <input name="qty" type="number" min="0" step="any" placeholder="Quantity" required /><select name="supplier" aria-label="Supplier"><option value="">No supplier</option>{data?.suppliers.filter((s) => s.branchId === branchId).map((s) => <option key={s._id}>{s.name}</option>)}</select><input name="unitCost" type="number" min="0" step="any" placeholder="Unit cost" /><input name="note" placeholder="Note" /><button className="btn">Save</button></form>
    </div>)}
    <form className="card grid gap-2 sm:grid-cols-2" onSubmit={submit((d) => send("/inventory", "POST", { ...d, branchId, minimum: Number(d.minimum), cost: Number(d.cost) }))}>
      <input name="name" placeholder="Ingredient" required /><input name="unit" placeholder="Unit, e.g. kg" required />
      <input name="minimum" type="number" min="0" step="any" placeholder="Low-stock level" required /><input name="cost" type="number" min="0" step="any" placeholder="Cost per unit (₦)" required />
      <button className="btn sm:col-span-2">Add ingredient</button></form>
    <form className="card flex flex-wrap gap-2" onSubmit={submit((d) => send("/inventory/suppliers", "POST", { ...d, branchId }))}>
      <input name="name" placeholder="Supplier name" required /><input name="phone" placeholder="Supplier phone" /><button className="btn">Add supplier</button></form>
    <h2 className="font-bold">Recipes (amount per portion)</h2>
    <select aria-label="Meal" value={mealId} onChange={(e) => setMealId(e.target.value)}><option value="">Choose a meal</option>{meals.map((m) => <option key={m._id} value={m._id}>{m.name}</option>)}</select>
    {meal && <form key={meal._id} className="card space-y-2" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget);
      send("/inventory/recipe/" + meal._id, "PUT", { ignoreStock: f.has("ignore"), recipe: items.map((i) => ({ ingredientId: i._id, qty: Number(f.get(i._id)) })).filter((r) => r.qty > 0) }); }}>
      {items.map((i) => <label key={i._id} className="block">{i.name} ({i.unit})<input name={i._id} type="number" min="0" step="any" defaultValue={meal.recipe?.find((r) => r.ingredientId === i._id)?.qty} /></label>)}
      <label className="block"><input type="checkbox" name="ignore" defaultChecked={meal.ignoreStock} className="mr-2 !w-auto" />Keep selling even when stock is short</label>
      <button className="btn">Save recipe</button></form>}
    <h2 className="font-bold">Recent movements</h2>
    <ul className="text-sm">{data?.movements.map((m) => <li key={m._id}>{new Date(m.createdAt).toLocaleString()}: {m.ingredient} {m.change > 0 && "+"}{Math.round(m.change * 1000) / 1000} ({m.type}) {m.note}, {m.by}</li>)}</ul>
  </div>;
}
