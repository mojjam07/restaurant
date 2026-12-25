import { useState, type FormEvent } from "react";
import { api, useLive } from "./api";
export function ReviewForm({ number, foodId, name }: { number: string; foodId: string; name: string }) {
  const [message, setMessage] = useState("");
  function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    api(`/orders/${number}/reviews`, "POST", { foodId, rating: Number(f.get("rating")), comment: f.get("comment") }).then(() => setMessage("Thanks for your review")).catch((x) => setMessage(x.message));
  }
  return <form onSubmit={send} className="card space-y-2"><p className="font-semibold">Rate {name}</p>
    <select name="rating" aria-label="Rating" required defaultValue=""><option value="" disabled>Choose a rating</option>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} star{n > 1 && "s"}</option>)}</select>
    <textarea name="comment" aria-label="Comment" placeholder="Comment (optional)" maxLength={300} /><button className="btn">Send review</button><p role="status">{message}</p></form>;
}
type Review = { _id: string; name: string; rating: number; comment?: string; hidden: boolean; onHome: boolean };
export function Reviews() {
  const { data, error, load } = useLive<Review[]>("/reviews");
  const [message, setMessage] = useState("");
  const set = (r: Review, body: object) => api("/reviews/" + r._id, "PATCH", body).then(load).catch((e) => setMessage(e.message));
  return <div className="max-w-2xl space-y-2"><p role="status">{error || message}</p>{data?.length === 0 && <p>No reviews yet.</p>}
    {data?.map((r) => <div key={r._id} className="card flex flex-wrap items-center gap-3"><p className="flex-1">{r.rating}★ {r.name}: {r.comment || "No comment"}{r.hidden && " (hidden)"}</p>
      <button className="underline" onClick={() => set(r, { hidden: !r.hidden })}>{r.hidden ? "Show" : "Hide"}</button>
      {r.comment && <button className="btn" onClick={() => set(r, { onHome: !r.onHome })}>{r.onHome ? "Remove from homepage" : "Put on homepage"}</button>}</div>)}
  </div>;
}
