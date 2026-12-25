import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Lock, Mail, MapPin, Phone, Store, User } from "lucide-react";
import { api } from "./api";
import { Alert, Field, Shell, Submit } from "./AuthShell";
export default function Partner() {
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setError(""); setBusy(true);
    try { await api("/restaurants/apply", "POST", Object.fromEntries(new FormData(e.currentTarget))); setDone(true); }
    catch (x) { setError((x as Error).message); }
    finally { setBusy(false); }
  }
  return <Shell staff title="Add your restaurant" text="Apply now and set up your menu while we review you.">
    {done ? <><Alert ok>Application received. You can sign in and build your menu. Customers will see you once you're approved.</Alert><Link to="/staff" className="btn">Staff sign in</Link></>
      : <form onSubmit={send} className="space-y-4">
        <Field label="Restaurant name" icon={Store} name="restaurant" /><Field label="Area" icon={MapPin} name="area" placeholder="Yaba, Lagos" /><Field label="Phone" icon={Phone} name="phone" />
        <Field label="Your name" icon={User} name="owner" /><Field label="Email" icon={Mail} name="email" type="email" /><Field label="Password" icon={Lock} name="password" type="password" minLength={10} autoComplete="new-password" />
        {error && <Alert>{error}</Alert>}<Submit busy={busy}>Send application</Submit></form>}
  </Shell>;
}
