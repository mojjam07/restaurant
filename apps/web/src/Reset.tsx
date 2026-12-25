import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Lock, Mail } from "lucide-react";
import { api } from "./api";
import { Alert, Field, Shell, Submit } from "./AuthShell";
export default function Reset() {
  const token = location.hash.slice(1);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setError("");
    const data = Object.fromEntries(new FormData(e.currentTarget));
    if (token && data.password !== data.confirm) return setError("The passwords don't match");
    setBusy(true);
    try { await api(token ? "/auth/reset-password" : "/auth/forgot-password", "POST", token ? { token, password: data.password } : data); setDone(true); }
    catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }
  return <Shell title={token ? "Choose a new password" : "Reset your password"} text={token ? "Use at least 10 characters." : "Enter your email and we'll send you a link."}>
    {done ? <Alert ok>{token ? "Password changed. You can sign in now." : "If that account exists, a reset link is on its way. It lasts 30 minutes."}</Alert>
      : <form onSubmit={submit} className="space-y-4">
        {token ? <>
          <Field label="New password" icon={Lock} name="password" type="password" minLength={10} autoComplete="new-password" />
          <Field label="Confirm password" icon={Lock} name="confirm" type="password" autoComplete="new-password" />
        </> : <Field label="Email address" icon={Mail} name="email" type="email" autoComplete="email" />}
        {error && <Alert>{error}</Alert>}
        <Submit busy={busy}>{token ? "Change password" : "Send reset link"}</Submit>
      </form>}
    <Link to="/account" className="flex items-center gap-2 text-sm font-medium hover:underline"><ArrowLeft aria-hidden size={16} />Back to sign in</Link>
  </Shell>;
}
