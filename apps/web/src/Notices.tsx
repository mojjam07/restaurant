import { Link } from "react-router-dom";
import { api, useLive } from "./api";
import { useAuth } from "./auth";
type Data = { unread: number; items: { _id: string; title: string; orderNumber: string; read: boolean; createdAt: string }[] };
export function Badge() {
  const { data } = useLive<Data>("/notifications");
  return data?.unread ? <span className="ml-1 rounded-full bg-orange-500 px-2 text-sm text-neutral-900">{data.unread}</span> : null;
}
export default function Notices() {
  const { user } = useAuth();
  if (!user) return <p>Sign in to see notifications.</p>;
  return <List staff={user.role !== "customer"} />;
}
function List({ staff }: { staff: boolean }) {
  const { data, error, load } = useLive<Data>("/notifications");
  return <div className="mx-auto max-w-lg space-y-2">
    <div className="flex justify-between"><h1 className="text-2xl font-black">Notifications</h1><button className="underline" onClick={() => api("/notifications/read", "POST").then(() => location.reload())}>Mark all read</button></div>
    {error && <p role="alert">{error} <button className="underline" onClick={load}>Retry</button></p>}
    {data?.items.length === 0 && <p>Nothing yet.</p>}
    {data?.items.map((n) => <Link key={n._id} to={staff ? "/staff" : "/track/" + n.orderNumber} className={"card block " + (n.read ? "" : "!border-orange-500 font-semibold")}>
      {n.title}<span className="block break-all text-sm font-normal">{n.orderNumber}, {new Date(n.createdAt).toLocaleString()}</span></Link>)}
  </div>;
}
