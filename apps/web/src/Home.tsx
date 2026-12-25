import { Search, Star, UtensilsCrossed } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, basePrice, naira, type Branch } from "./api";
export type Restaurant = { _id: string; name: string; status?: string; cuisine?: string; tagline?: string; about?: string; logo?: string; cover?: string; phone?: string; email?: string; instagram?: string; facebook?: string; areas?: string[]; paystackSubaccount?: string; flwSubaccount?: string };
type Meal = { _id: string; name: string; price: number; salePrice?: number; rating?: number; totalReviews?: number; image?: string; branchId: string };
function useGet<T>(path: string) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState("");
  useEffect(() => { api<T>(path).then(setData).catch((e) => setError(e.message)); }, [path]);
  return { data, error };
}
export default function Home() {
  const { data: places } = useGet<Restaurant[]>("/restaurants");
  const [find, setFind] = useState("");
  const shown = places?.filter((p) => [p.name, p.cuisine, ...(p.areas ?? [])].join(" ").toLowerCase().includes(find.toLowerCase()));
  const { data: home, error } = useGet<{ offers: Meal[]; reviews: { name: string; rating: number; comment: string }[]; featured: Meal[]; best: Meal[]; categories: string[] }>("/home");
  const { data: branches } = useGet<Branch[]>("/branches");
  const meals = (title: string, list?: Meal[]) => !!list?.length && <section><h2 className="mb-4 text-3xl font-extrabold">{title}</h2>
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{list.map((m) => <Link key={m._id} to={`/menu?branch=${m.branchId}&q=${encodeURIComponent(m.name)}`} className="card group !p-0 overflow-hidden transition hover:-translate-y-1 hover:shadow-lg">
      <div className="flex h-44 items-center justify-center bg-gradient-to-br from-orange-100 to-yellow-100">{m.image ? <img src={m.image} alt={m.name} loading="lazy" className="h-full w-full object-cover" /> : <UtensilsCrossed aria-hidden size={40} className="text-orange-400" />}</div>
      <div className="p-4"><p className="text-lg font-bold">{m.name}</p><p className="text-sm text-neutral-500">{branches?.find((b) => b._id === m.branchId)?.restaurantName}</p>
        <p className="mt-2 flex items-center justify-between"><span className="text-xl font-extrabold">{naira(basePrice(m))} {basePrice(m) < m.price && <s className="text-sm font-normal text-neutral-500">{naira(m.price)}</s>}</span>
          {!!m.totalReviews && <span className="flex items-center gap-1 text-sm"><Star size={14} className="fill-yellow-400 text-yellow-400" />{m.rating}</span>}</p></div></Link>)}</div></section>;
  return <div className="space-y-14">
    <section className="relative overflow-hidden rounded-3xl bg-neutral-900 px-6 py-16 text-white md:px-12 md:py-24">
      <div aria-hidden className="absolute -right-24 -top-24 h-80 w-80 rounded-full bg-orange-500/50 blur-3xl" />
      <div className="relative space-y-6">
        <h1 className="max-w-2xl text-5xl font-extrabold leading-none md:text-7xl">Find your next meal.</h1>
        <p className="max-w-md text-lg text-neutral-200">Order from restaurants near you and follow the food to your door.</p>
        <div className="flex max-w-lg gap-2 rounded-2xl bg-white p-2 text-neutral-900"><Search aria-hidden className="ml-2 self-center text-neutral-400" />
          <input aria-label="Search restaurants" placeholder="Restaurant, cuisine or area" className="!border-0" value={find} onChange={(e) => setFind(e.target.value)} /></div>
      </div>
    </section>
    <section><h2 className="mb-4 text-3xl font-extrabold">Restaurants</h2>
      {shown?.length === 0 && <p>No restaurants match that search.</p>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{shown?.map((p) => <Link key={p._id} to={"/menu?restaurant=" + p._id} className="card !p-0 overflow-hidden transition hover:-translate-y-1 hover:shadow-lg">
        <div className="h-32 bg-gradient-to-br from-orange-200 to-yellow-100 bg-cover bg-center" style={p.cover ? { backgroundImage: `url("${encodeURI(p.cover)}")` } : undefined} />
        <div className="flex gap-3 p-4">{p.logo && <img src={p.logo} alt="" className="h-12 w-12 rounded-full object-cover" />}<div><p className="text-lg font-bold">{p.name}</p>
          <p className="text-sm text-neutral-500">{[p.cuisine, ...new Set(p.areas)].filter(Boolean).join(", ")}</p><p className="text-sm">{p.tagline}</p></div></div></Link>)}</div></section>
    {error && <p role="alert" className="card !border-red-300 text-red-700">{error}</p>}
    {!!home?.categories.length && <div className="flex gap-2 overflow-x-auto">{home.categories.map((c) => <Link key={c} to="/menu" className="chip">{c}</Link>)}</div>}
    {meals("Special offers", home?.offers)}{meals("Featured meals", home?.featured)}{meals("Best sellers this month", home?.best)}
    {!!home?.reviews.length && <section><h2 className="mb-4 text-3xl font-extrabold">What customers say</h2><div className="grid gap-4 md:grid-cols-3">{home.reviews.map((x, i) => <figure key={i} className="card"><p className="text-yellow-500">{"★".repeat(x.rating)}</p><blockquote className="my-2">{x.comment}</blockquote><figcaption className="font-bold">{x.name}</figcaption></figure>)}</div></section>}
    <footer className="flex flex-wrap gap-5 rounded-3xl bg-neutral-900 p-8 text-sm text-neutral-200"><span className="mr-auto font-bold">Order food</span><Link to="/partner">Add your restaurant</Link></footer>
  </div>;
}
