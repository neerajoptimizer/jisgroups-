"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Heart, LogOut, MapPin, Package, ShoppingCart, User } from "lucide-react";
import { inr } from "@/lib/data";
import { useStore } from "@/lib/store";

type U = { name: string; email: string; phone: string };
type O = { id: string; total: number; items: number; pay: string; date: string };

export default function AccountPage() {
  const [user, setUser] = useState<U | null | undefined>(undefined);
  const [orders, setOrders] = useState<O[]>([]);
  const [tab, setTab] = useState("orders");
  const { wishlist, cartCount } = useStore();
  useEffect(() => {
    try {
      setUser(JSON.parse(localStorage.getItem("ysc_user") || "null"));
      setOrders(JSON.parse(localStorage.getItem("ysc_orders") || "[]"));
    } catch { setUser(null); }
  }, []);

  if (user === undefined) return <div className="container-x py-20" />;
  if (!user)
    return (
      <div className="container-x py-16 text-center">
        <p className="text-6xl">👤</p>
        <h1 className="mt-3 text-2xl font-bold text-ink">Sign in to your account</h1>
        <p className="text-slate-500">View orders, manage addresses and more.</p>
        <div className="mt-5 flex justify-center gap-3"><Link href="/login" className="btn btn-primary">Sign In</Link><Link href="/register" className="btn btn-outline">Register</Link></div>
      </div>
    );

  const TABS = [["orders", Package, "My Orders"], ["profile", User, "Profile"], ["address", MapPin, "Addresses"]] as const;
  return (
    <div className="container-x py-6">
      <div className="grid gap-5 lg:grid-cols-[260px_1fr]">
        <aside className="card h-fit p-4">
          <div className="flex items-center gap-3 border-b pb-4">
            <span className="grid h-12 w-12 place-items-center rounded-full bg-brand text-lg font-bold text-white">{user.name[0]?.toUpperCase()}</span>
            <div><p className="text-xs text-slate-500">Hello,</p><p className="font-bold text-ink">{user.name}</p></div>
          </div>
          <nav className="mt-3 space-y-1 text-sm">
            {TABS.map(([k, I, l]) => (
              <button key={k} onClick={() => setTab(k)} className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 ${tab === k ? "bg-brand-50 font-semibold text-brand-600" : "hover:bg-slate-50"}`}><I size={16} /> {l}</button>
            ))}
            <Link href="/wishlist" className="flex items-center gap-2 rounded-lg px-3 py-2 hover:bg-slate-50"><Heart size={16} /> Wishlist ({wishlist.length})</Link>
            <Link href="/cart" className="flex items-center gap-2 rounded-lg px-3 py-2 hover:bg-slate-50"><ShoppingCart size={16} /> Cart ({cartCount})</Link>
            <button onClick={() => { localStorage.removeItem("ysc_user"); setUser(null); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-red-500 hover:bg-red-50"><LogOut size={16} /> Logout</button>
          </nav>
        </aside>
        <section className="card p-5 md:p-7">
          {tab === "orders" && (
            <>
              <h1 className="mb-4 text-xl font-bold text-ink">My Orders</h1>
              {orders.length === 0 ? (
                <div className="py-10 text-center"><p className="text-5xl">📦</p><p className="mt-2 text-slate-500">No orders yet.</p><Link href="/" className="btn btn-primary mt-4">Shop Now</Link></div>
              ) : (
                <div className="space-y-3">
                  {orders.map((o) => (
                    <div key={o.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4">
                      <div><p className="font-mono font-bold text-ink">{o.id}</p><p className="text-xs text-slate-500">{new Date(o.date).toLocaleString("en-IN")} · {o.items} item(s) · {o.pay.toUpperCase()}</p></div>
                      <div className="flex items-center gap-3"><b className="text-ink">{inr(o.total)}</b><span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-700">Processing</span><Link href={`/track-order?id=${o.id}`} className="text-sm font-semibold text-brand-600">Track</Link></div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
          {tab === "profile" && (
            <>
              <h1 className="mb-4 text-xl font-bold text-ink">Profile Information</h1>
              <div className="grid max-w-xl gap-3 sm:grid-cols-2">
                <input className="input" defaultValue={user.name} />
                <input className="input" defaultValue={user.phone} placeholder="Mobile" />
                <input className="input sm:col-span-2" defaultValue={user.email} />
                <button className="btn btn-primary w-fit">Save Changes</button>
              </div>
            </>
          )}
          {tab === "address" && (
            <>
              <h1 className="mb-4 text-xl font-bold text-ink">Saved Addresses</h1>
              <div className="rounded-xl border-2 border-dashed p-8 text-center text-slate-500">Addresses you use at checkout will appear here.<br /><Link href="/checkout" className="mt-3 inline-block font-semibold text-brand-600">+ Add new address</Link></div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
