import { useEffect, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Routes, Route, NavLink, useLocation } from "react-router-dom";
import { Bell, House, LayoutDashboard, LogOut, Menu as Burger, ReceiptText, Store, User, Utensils, UtensilsCrossed, X, type LucideIcon } from "lucide-react";
import { Menu, Track } from "./Customer";
import Staff from "./Staff";
import Home from "./Home";
import Partner from "./Partner";
import Notices, { Badge } from "./Notices";
import Reset from "./Reset";
import { AuthProvider, Account, useAuth } from "./auth";
import { api, setAuth } from "./api";
import "./index.css";

function Item({ to, icon: Icon, children }: { to: string; icon: LucideIcon; children: ReactNode }) {
  return <NavLink to={to} end={to === "/"} className={({ isActive }) => "flex items-center gap-2 rounded-full px-4 py-2 text-sm font-bold transition " + (isActive ? "bg-orange-500 text-neutral-900" : "text-neutral-300 hover:bg-white/10 hover:text-white")}>
    <Icon size={18} aria-hidden />{children}</NavLink>;
}
function Layout() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname]);
  const out = () => api("/auth/logout", "POST").finally(() => setAuth(null));
  return <div className="flex min-h-screen flex-col">
    <header className="sticky top-0 z-30 px-3 pt-3">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2 rounded-3xl bg-neutral-900/95 p-2 text-white shadow-xl backdrop-blur">
        <NavLink to="/" className="mr-auto flex items-center gap-2 px-2 text-lg font-extrabold"><span className="rounded-2xl bg-gradient-to-br from-orange-500 to-yellow-400 p-2 text-neutral-900"><UtensilsCrossed size={20} aria-hidden /></span>Order food</NavLink>
        <button className="rounded-full p-3 lg:hidden" aria-expanded={open} aria-label="Menu" onClick={() => setOpen(!open)}>{open ? <X /> : <Burger />}</button>
        <nav className={(open ? "flex" : "hidden") + " w-full flex-col gap-1 lg:flex lg:w-auto lg:flex-row lg:items-center"}>
          <Item to="/" icon={House}>Home</Item><Item to="/menu" icon={Utensils}>Menu</Item>{user?.restaurantName && user.role !== "customer" ? <Item to="/staff" icon={Store}>{user.restaurantName} | Staff</Item> : user?.role !== "superadmin" && <Item to="/partner" icon={Store}>Add your restaurant</Item>}
          {user && <Item to="/notifications" icon={Bell}>Alerts<Badge /></Item>}
          {user?.role === "superadmin" && <Item to="/staff" icon={LayoutDashboard}>Dashboard</Item>}
          {!user && <Item to="/staff" icon={LayoutDashboard}>Staff</Item>}
          <Item to="/account" icon={user ? ReceiptText : User}>{user ? "My orders" : "Sign in"}</Item>
          {user && <button className="flex items-center gap-2 rounded-full px-4 py-2 text-sm font-bold text-neutral-400 hover:text-white" onClick={out}><LogOut size={18} aria-hidden />Sign out</button>}
        </nav>
      </div>
    </header>
    <main className="mx-auto w-full max-w-7xl flex-1 p-4 pt-6">
      <Routes>
        <Route path="/" element={<Home />} /><Route path="/menu" element={<Menu />} /><Route path="/partner" element={<Partner />} />
        <Route path="/track/:number" element={<Track />} /><Route path="/account" element={<Account />} /><Route path="/staff" element={<Staff />} />
        <Route path="/notifications" element={<Notices />} /><Route path="/reset" element={<Reset />} />
        <Route path="*" element={<p>Page not found.</p>} />
      </Routes>
    </main>
  </div>;
}
createRoot(document.getElementById("root")!).render(<BrowserRouter><AuthProvider><Layout /></AuthProvider></BrowserRouter>);
