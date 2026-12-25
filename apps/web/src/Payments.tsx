import { useState } from "react";
import { api, naira, useLive } from "./api";
import { useAuth } from "./auth";
type Tx = { number: string; total: number; status: string; createdAt: string; payment: { method: string; status: string; reference?: string; refunded?: number } };
export default function Payments() {
  const admin = ["superadmin", "admin"].includes(useAuth().user!.role);
  const { data, error, load } = useLive<Tx[]>("/payments/transactions");
  const [message, setMessage] = useState("");
  const post = (path: string, body: object) => api(path, "POST", body).then(() => { setMessage("Saved"); load(); }).catch((e) => setMessage(e.message));
  function refund(t: Tx) {
    const left = t.total - (t.payment.refunded ?? 0);
    const amount = Number(window.prompt(`Refund amount (up to ${left})`, String(left)));
    const reason = amount ? window.prompt("Reason for refund")?.trim() : "";
    if (reason) post(`/orders/${t.number}/refund`, { amount, reason });
  }
  return <div className="space-y-3">
    <p role="status">{error || message}</p>
    {data?.length === 0 && <p>No transactions yet.</p>}
    {data?.map((t) => <div key={t.number} className="card flex flex-wrap items-center gap-3">
      <div className="flex-1"><p className="break-all font-semibold">{t.number}, {naira(t.total)}</p>
        <p className="text-sm">{t.payment.method}, {t.payment.status}, order {t.status}{t.payment.reference && `, ref ${t.payment.reference}`}{t.payment.refunded ? `, refunded ${naira(t.payment.refunded)}` : ""}</p></div>
      {t.payment.method === "Bank Transfer" && t.payment.status === "Pending" && t.status === "Pending" && <button className="btn" onClick={() => { const reference = window.prompt("Bank reference, after checking the account"); if (reference) post(`/orders/${t.number}/mark-paid`, { reference }); }}>Mark received</button>}
      {admin && ["Successful", "Partially Refunded"].includes(t.payment.status) && <button className="underline" onClick={() => refund(t)}>{t.payment.method.startsWith("Cash") || t.payment.method === "Bank Transfer" ? "Record refund" : "Refund"}</button>}
    </div>)}
  </div>;
}
