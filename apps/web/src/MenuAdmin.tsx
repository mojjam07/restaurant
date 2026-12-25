import { useEffect, useState, type FormEvent } from "react";
import { api, useLive, type Branch, type Food, type Option } from "./api";
import { useAuth } from "./auth";

const parse = (text: string, group: Option["group"]): Option[] => text.split(",").filter((p) => p.trim()).map((p) => {
  const [name, price] = p.split("="); return { group, name: name.trim(), price: Number(price ?? 0) };
});
export default function MenuAdmin() {
  const user = useAuth().user!, isSuper = user.role === "superadmin";
  const { data = [], error, load } = useLive<Food[]>("/admin/foods");
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchId, setBranchId] = useState(user.branch ?? "");
  const [message, setMessage] = useState("");
  const [categories, setCategories] = useState<{ _id: string; name: string }[]>([]);
  const getCategories = () => api<{ _id: string; name: string }[]>("/categories").then(setCategories).catch((e) => setMessage(e.message));
  async function upload(foodId: string, file?: File) {
    if (!file) return;
    if (file.size > 5_000_000) return setMessage("Choose an image under 5 MB");
    try {
      const { url, fields } = await api<{ url: string; fields: Record<string, string> }>("/uploads/signature");
      const form = new FormData();
      Object.entries({ ...fields, file }).forEach(([k, v]) => form.append(k, v));
      const r = await fetch(url, { method: "POST", body: form });
      if (!r.ok) throw new Error("Upload failed. Try another image.");
      await save("/foods/" + foodId, "PATCH", { image: (await r.json()).secure_url });
    } catch (e) { setMessage((e as Error).message); }
  }
  const branch = branches.find((b) => b._id === branchId);
  const getBranches = () => api<Branch[]>("/branches?mine=1").then((b) => { setBranches(b); setBranchId((x) => x || (b[0]?._id ?? "")); }).catch((e) => setMessage(e.message));
  useEffect(() => { getBranches(); getCategories(); }, []);
  const save = (path: string, method: string, body: object) => api(path, method, body).then(() => { setMessage("Saved"); load(); getBranches(); getCategories(); return true; }).catch((e) => { setMessage(e.message); return false; });
  const submit = (path: string, build: (d: Record<string, string>) => object) => async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); const form = e.currentTarget;
    if (await save(path, "POST", build(Object.fromEntries(new FormData(form)) as Record<string, string>))) form.reset();
  };
  return <div className="mx-auto max-w-2xl space-y-3">
    {branches.length > 1 && <select aria-label="Branch" value={branchId} onChange={(e) => setBranchId(e.target.value)}>{branches.map((b) => <option key={b._id} value={b._id}>{b.restaurantName} – {b.name}</option>)}</select>}
    <p role="status">{error || message}</p>
    <form className="card grid gap-2 sm:grid-cols-2" onSubmit={submit("/foods", (d) => ({ branchId, name: d.name, category: d.category, price: Number(d.price), image: d.image, available: true, options: [...parse(d.sizes, "size"), ...parse(d.extras, "extra")] }))}>
      <input name="name" placeholder="Meal name" required /><select name="category" aria-label="Category" required><option value="">Category</option>{categories.map((c) => <option key={c._id}>{c.name}</option>)}</select>
      <input name="price" type="number" min="0" placeholder="Base price (₦)" required /><input name="image" type="url" placeholder="Image link (https)" />
      <input name="sizes" placeholder="Sizes: Regular=0, Large=1000" /><input name="extras" placeholder="Extras: Chicken=1500" />
      <button className="btn sm:col-span-2">Add meal</button>
    </form>
    {data.filter((f) => f.branchId === branchId).map((f) => <div key={f._id} className="card flex flex-wrap items-center gap-3">
      <label className="flex-1">{f.name}<input type="file" accept="image/jpeg,image/png,image/webp" className="text-xs" onChange={(e) => upload(f._id, e.target.files?.[0])} /></label>
      <div className="w-28"><input key={f.price} aria-label={"Price of " + f.name} type="number" min="0" defaultValue={f.price}
        onBlur={(e) => e.target.value !== "" && Number(e.target.value) !== f.price && save("/foods/" + f._id, "PATCH", { price: Number(e.target.value) })} /></div>
      <div className="w-28"><input key={f.salePrice} aria-label={"Sale price of " + f.name} placeholder="Sale ₦" type="number" min="0" defaultValue={f.salePrice || ""} onBlur={(e) => Number(e.target.value) !== (f.salePrice ?? 0) && save("/foods/" + f._id, "PATCH", { salePrice: Number(e.target.value) })} /></div>
      <button className="underline" onClick={() => save("/foods/" + f._id, "PATCH", { featured: !f.featured })}>{f.featured ? "Unfeature" : "Feature"}</button>
      <button className="btn" onClick={() => save("/foods/" + f._id, "PATCH", { available: !f.available })}>{f.available ? "Mark sold out" : "Mark available"}</button>
    </div>)}
    {isSuper && <div className="card space-y-2">
      {isSuper && <form className="flex gap-2" onSubmit={submit("/categories", (d) => d)}><input name="name" placeholder="New category" required /><button className="btn">Add</button></form>}
      {categories.map((c) => <button key={c._id} className="mr-3 underline" onClick={() => save("/categories/" + c._id, "DELETE", {})}>Delete {c.name}</button>)}
      {categories.map((c) => <input key={c._id + c.name} aria-label={"Rename " + c.name} defaultValue={c.name} onBlur={(e) => e.target.value !== c.name && save("/categories/" + c._id, "PATCH", { name: e.target.value })} />)}
    </div>}
    {["superadmin", "admin"].includes(user.role) && <>
      {["superadmin", "admin"].includes(user.role) && <form className="card flex gap-2" onSubmit={submit("/branches", (d) => ({ name: d.name, restaurantId: branch?.restaurantId }))}>
        <input name="name" placeholder="New branch name" required /><button className="btn">Add branch to this restaurant</button></form>}
      <form className="card grid gap-2 sm:grid-cols-2" onSubmit={submit("/staff", (d) => ({ ...d, branchId }))}>
        <input name="email" type="email" placeholder="Staff email" required /><input name="password" type="password" minLength={10} placeholder="Temporary password" autoComplete="new-password" required />
        <select name="role" aria-label="Role"><option value="manager">Manager</option>{isSuper && <option value="admin">Admin</option>}<option value="kitchen">Kitchen</option><option value="delivery">Rider</option></select>
        <button className="btn">Add staff to branch</button></form>
    </>}
  </div>;
}
