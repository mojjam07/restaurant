import { useCallback, useEffect, useState } from "react";
import { io } from "socket.io-client";
export const URL_ = import.meta.env.VITE_API_URL ?? "http://localhost:4000";
export const naira = (n: number) => "₦" + n.toLocaleString("en-NG");
export type User = { name?: string; email: string; role: string; branch?: string; restaurantName?: string };
export type Branch = { _id: string; name: string; deliveryFee: number; isOpen: boolean; openNow: boolean; address?: string; phone?: string; opensAt: string; closesAt: string; days: number[]; minOrder: number; deliveryMinutes: number; restaurantId: string; restaurantName?: string; area?: string; methods: string[]; bankDetails?: string; prepMinutes: number; taxPercent: number; delivery: boolean; pickup: boolean };
export type Option = { group: "size" | "extra"; name: string; price: number };
export type Food = { _id: string; name: string; category: string; price: number; available: boolean; featured?: boolean; salePrice?: number; rating?: number; totalReviews?: number; image?: string; branchId: string; options: Option[] };
export type Auth = { token: string; user: User };
let token = "";
let listener = (_: User | null) => {};
export const onUser = (fn: (u: User | null) => void) => { listener = fn; };
export function setAuth(a: Auth | null) { token = a?.token ?? ""; listener(a?.user ?? null); }
const send = (path: string, method: string, body?: unknown) => fetch(URL_ + "/api" + path, {
  signal: AbortSignal.timeout(30_000),
  method, credentials: "include", body: body ? JSON.stringify(body) : undefined,
  headers: { "Content-Type": "application/json", ...(token && { Authorization: "Bearer " + token }) } })
  .catch(() => { throw new Error(`Can't reach the server at ${URL_}. Check that the API is running.`); });
let pending: Promise<void> | null = null;
export function refresh() {
  const run = async () => { const r = await send("/auth/refresh", "POST"); setAuth(r.ok ? await r.json() : null); };
  return (pending ??= Promise.resolve(navigator.locks ? navigator.locks.request("refresh", run) : run()).finally(() => { pending = null; }));
}
export async function api<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  let r = await send(path, method, body);
  if (r.status === 401 && token && !path.startsWith("/auth/")) { await refresh(); r = await send(path, method, body); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error ?? "Request failed. Try again.");
  return data;
}
export function useLive<T>(path: string, track?: string) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState("");
  const load = useCallback(() => api<T>(path).then((d) => { setData(d); setError(""); }).catch((e) => setError(e.message)), [path]);
  useEffect(() => {
    load();
    const s = io(URL_, { auth: (cb) => { (token ? refresh() : Promise.resolve()).catch(() => {}).finally(() => cb({ token })); } });
    s.on("connect", () => { if (track) s.emit("track", track); load(); });
    s.on("order:changed", load);
    return () => { s.disconnect(); };
  }, [load, track]);
  return { data, error, load };
}
export const basePrice = (f: { price: number; salePrice?: number }) => (f.salePrice && f.salePrice < f.price ? f.salePrice : f.price);
