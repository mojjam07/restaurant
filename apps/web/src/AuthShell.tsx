import { useState, type InputHTMLAttributes, type ReactNode } from "react";
import { Bike, ChefHat, Eye, EyeOff, LoaderCircle, ReceiptText, type LucideIcon } from "lucide-react";

const points = {
  customer: [[ReceiptText, "Your order history in one place"], [Bike, "Follow every order live"], [ChefHat, "Your cart is saved for next time"]],
  staff: [[ReceiptText, "Orders appear as they come in"], [ChefHat, "A live queue for the kitchen"], [Bike, "Assign and follow deliveries"]],
} satisfies Record<string, [LucideIcon, string][]>;

export function Shell({ title, text, staff = false, children }: { title: string; text: string; staff?: boolean; children: ReactNode }) {
  return <div className="mx-auto my-4 grid max-w-5xl overflow-hidden rounded-3xl border border-neutral-200 bg-white shadow-xl md:my-10 md:grid-cols-2">
    <aside className="relative hidden flex-col justify-between gap-12 overflow-hidden bg-neutral-900 p-10 text-white md:flex">
      <div aria-hidden className="absolute -right-20 -top-20 h-72 w-72 rounded-full bg-orange-500/60 blur-3xl" />
      <div aria-hidden className="absolute -bottom-24 -left-16 h-64 w-64 rounded-full bg-yellow-400/30 blur-3xl" />
      <h2 className="relative text-4xl font-extrabold leading-tight">{staff ? "Run the whole service from one screen." : "Good food is a few taps away."}</h2>
      <ul className="relative space-y-4">{points[staff ? "staff" : "customer"].map(([Icon, label]) => <li key={label} className="flex items-center gap-3">
        <span className="rounded-xl bg-white/10 p-2"><Icon aria-hidden size={20} className="text-yellow-400" /></span>{label}</li>)}</ul>
    </aside>
    <section className="space-y-6 p-6 sm:p-10">
      <header><h1 className="text-3xl font-extrabold">{title}</h1><p className="mt-1 text-neutral-500">{text}</p></header>
      {children}
    </section>
  </div>;
}
export function Field({ label, icon: Icon, type = "text", ...props }: { label: string; icon: LucideIcon } & InputHTMLAttributes<HTMLInputElement>) {
  const [show, setShow] = useState(false);
  const secret = type === "password";
  return <label className="block text-sm font-medium">{label}
    <span className="relative mt-1 block">
      <Icon aria-hidden size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
      <input {...props} type={secret && show ? "text" : type} className="!pl-10 !pr-11 text-base" required />
      {secret && <button type="button" className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-500" aria-label={show ? "Hide password" : "Show password"} onClick={() => setShow(!show)}>{show ? <EyeOff size={18} /> : <Eye size={18} />}</button>}
    </span>
  </label>;
}
export const Submit = ({ busy, children }: { busy: boolean; children: ReactNode }) =>
  <button className="btn w-full !py-3" disabled={busy}>{busy && <LoaderCircle aria-hidden size={18} className="animate-spin" />}{children}</button>;
export const Alert = ({ children, ok }: { children: ReactNode; ok?: boolean }) =>
  <p role={ok ? "status" : "alert"} className={"rounded-xl px-4 py-3 text-sm " + (ok ? "bg-green-50 text-green-800" : "bg-red-50 text-red-800")}>{children}</p>;
