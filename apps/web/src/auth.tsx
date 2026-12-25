import { createContext, useContext, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { api, naira, onUser, refresh, setAuth, useLive, type Auth, type User } from "./api";
import { Link } from "react-router-dom";
import { Lock, Mail, User as UserIcon } from "lucide-react";
import { Alert, Field, Shell, Submit } from "./AuthShell";

const Context = createContext<{ user: User | null }>({ user: null });
export const useAuth = () => useContext(Context);
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => { onUser(setUser); refresh().catch(() => {}).finally(() => setReady(true)); }, []);
  return <Context.Provider value={{ user }}>{ready ? children : <p className="p-4">Loading</p>}</Context.Provider>;
}
export function SignIn({ staff = false }) {
  const [join, setJoin] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setError("");
    const data = Object.fromEntries(new FormData(e.currentTarget));
    if (join && data.password !== data.confirm) return setError("The passwords don't match");
    setBusy(true);
    try { setAuth(await api<Auth>("/auth/" + (join ? "register" : "login"), "POST", data)); }
    catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }
  return <Shell staff={staff} title={staff ? "Staff sign in" : join ? "Create your account" : "Welcome back"}
    text={staff ? "Use the account your administrator gave you." : join ? "It takes less than a minute." : "Sign in to see your orders."}>
    {!staff && <div className="grid grid-cols-2 gap-1 rounded-xl bg-neutral-100 p-1">{[false, true].map((v) =>
      <button key={String(v)} type="button" aria-pressed={join === v} className={"rounded-lg py-2 text-sm font-bold " + (join === v ? "bg-white shadow-sm" : "text-neutral-500")} onClick={() => { setJoin(v); setError(""); }}>{v ? "Create account" : "Sign in"}</button>)}</div>}
    <form onSubmit={submit} className="space-y-4">
      {join && <Field label="Full name" icon={UserIcon} name="name" autoComplete="name" minLength={2} />}
      <Field label="Email address" icon={Mail} name="email" type="email" autoComplete="email" />
      <Field key={join ? "new" : "old"} label="Password" icon={Lock} name="password" type="password" minLength={join ? 8 : undefined} autoComplete={join ? "new-password" : "current-password"} />
      {join && <Field label="Confirm password" icon={Lock} name="confirm" type="password" autoComplete="new-password" />}
      {!join && <p className="text-right text-sm"><Link to="/reset" className="font-medium text-orange-700 hover:underline">Forgot password?</Link></p>}
      {error && <Alert>{error}</Alert>}
      <Submit busy={busy}>{join ? "Create account" : "Sign in"}</Submit>
    </form>
  </Shell>;
}
type Mine = { number: string; status: string; total: number; createdAt: string };
function History() {
  const { data, error } = useLive<Mine[]>("/my/orders");
  return <div className="mx-auto max-w-lg space-y-3">
    <h1 className="text-2xl font-black">My orders</h1>
    {error && <p role="alert">{error}</p>}
    {data?.length === 0 && <p>No orders yet. <Link to="/menu" className="underline">Choose a meal</Link></p>}
    {data?.map((o) => <Link key={o.number} to={"/track/" + o.number} className="card block">{new Date(o.createdAt).toLocaleDateString()}, {naira(o.total)}, {o.status}</Link>)}
  </div>;
}
export const Account = () => (useAuth().user ? <History /> : <SignIn />);
