"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CreditCard, Lock, Smartphone, Truck, Wallet } from "lucide-react";
import { getProduct, inr } from "@/lib/data";
import { useStore } from "@/lib/store";
import OrderSummary, { totals } from "@/components/OrderSummary";
import { Breadcrumbs } from "@/components/ui";

const STATES = ["Andhra Pradesh", "Bihar", "Delhi", "Gujarat", "Haryana", "Karnataka", "Kerala", "Madhya Pradesh", "Maharashtra", "Punjab", "Rajasthan", "Tamil Nadu", "Telangana", "Uttar Pradesh", "West Bengal", "Other"];

export default function CheckoutPage() {
  const { cart, ready, clear, subtotal } = useStore();
  const router = useRouter();
  const [pay, setPay] = useState("upi");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [coupon, setCoupon] = useState(0);
  // Coupon applied on the cart page is passed as ?c=; re-capped here (10% of subtotal, max ₹500).
  useEffect(() => {
    const c = Number(new URLSearchParams(window.location.search).get("c")) || 0;
    setCoupon(Math.max(0, Math.min(c, 500, Math.round(subtotal * 0.1))));
  }, [subtotal]);

  if (!ready) return <div className="container-x py-20 text-center text-slate-400">Loading…</div>;
  if (!cart.length)
    return (
      <div className="container-x py-16 text-center">
        <p className="text-6xl">🧾</p>
        <h1 className="mt-3 text-xl font-bold text-ink">Nothing to checkout</h1>
        <Link href="/" className="btn btn-primary mt-5">Start Shopping</Link>
      </div>
    );

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (!/^[6-9]\d{9}$/.test(String(f.get("phone")))) return setErr("Enter a valid 10-digit mobile number");
    if (!/^[1-9]\d{5}$/.test(String(f.get("pin")))) return setErr("Enter a valid 6-digit pincode");
    setErr("");
    setBusy(true);
    const id = "YSC" + Date.now().toString().slice(-8);
    const order = { id, name: f.get("name"), total: totals(subtotal, coupon).total, items: cart.length, pay, date: new Date().toISOString() };
    try {
      const prev = JSON.parse(localStorage.getItem("ysc_orders") || "[]");
      localStorage.setItem("ysc_orders", JSON.stringify([order, ...prev]));
    } catch {}
    setTimeout(() => { clear(); router.push(`/order-success?id=${id}`); }, 900);
  };

  return (
    <div className="container-x pb-6">
      <Breadcrumbs items={[{ label: "Cart", href: "/cart" }, { label: "Checkout" }]} />
      <h1 className="mb-4 flex items-center gap-2 text-2xl font-bold text-ink"><Lock size={20} className="text-brand-600" /> Secure Checkout</h1>
      <form onSubmit={submit} className="grid gap-5 lg:grid-cols-[1fr_360px]">
        <div className="space-y-5">
          <section className="card p-5">
            <h2 className="mb-4 flex items-center gap-2 font-bold text-ink"><span className="grid h-7 w-7 place-items-center rounded-full bg-brand text-sm text-white">1</span> Delivery Address</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <input required name="name" className="input" placeholder="Full name *" />
              <input required name="phone" className="input" placeholder="Mobile number *" inputMode="numeric" maxLength={10} />
              <input name="email" type="email" className="input sm:col-span-2" placeholder="Email (for order updates)" />
              <input required name="address" className="input sm:col-span-2" placeholder="House no., Building, Street, Area *" />
              <input required name="city" className="input" placeholder="City *" />
              <input required name="pin" className="input" placeholder="Pincode *" inputMode="numeric" maxLength={6} />
              <select required name="state" className="input" defaultValue=""><option value="" disabled>State *</option>{STATES.map((s) => <option key={s}>{s}</option>)}</select>
              <input name="landmark" className="input" placeholder="Landmark (optional)" />
            </div>
          </section>

          <section className="card p-5">
            <h2 className="mb-4 flex items-center gap-2 font-bold text-ink"><span className="grid h-7 w-7 place-items-center rounded-full bg-brand text-sm text-white">2</span> Payment Method</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                ["upi", Smartphone, "UPI", "GPay, PhonePe, Paytm, BHIM"],
                ["card", CreditCard, "Credit / Debit Card", "Visa, Mastercard, RuPay"],
                ["wallet", Wallet, "Net Banking / Wallet", "All major banks"],
                ["cod", Truck, "Cash on Delivery", "Pay when you receive"],
              ].map(([v, I, t, d]) => {
                const Icon = I as typeof Truck;
                return (
                  <label key={v as string} className={`flex cursor-pointer items-center gap-3 rounded-xl border-2 p-4 ${pay === v ? "border-brand bg-brand-50" : "border-slate-200"}`}>
                    <input type="radio" name="pay" className="accent-[#2faf40]" checked={pay === v} onChange={() => setPay(v as string)} />
                    <Icon size={22} className="text-ink" />
                    <span><b className="block text-sm text-ink">{t as string}</b><span className="text-xs text-slate-500">{d as string}</span></span>
                  </label>
                );
              })}
            </div>
            {pay === "upi" && <input className="input mt-3" placeholder="Enter UPI ID (e.g. name@upi)" />}
            {pay === "card" && (
              <div className="mt-3 grid grid-cols-2 gap-3">
                <input className="input col-span-2" placeholder="Card number" inputMode="numeric" />
                <input className="input" placeholder="MM / YY" />
                <input className="input" placeholder="CVV" inputMode="numeric" />
              </div>
            )}
            <p className="mt-3 text-xs text-slate-500">This is a demo store — no real payment is taken. Connect Razorpay/Stripe in production.</p>
          </section>

          <section className="card p-5">
            <h2 className="mb-3 flex items-center gap-2 font-bold text-ink"><span className="grid h-7 w-7 place-items-center rounded-full bg-brand text-sm text-white">3</span> Review Items</h2>
            <ul className="divide-y text-sm">
              {cart.map((l, i) => {
                const p = getProduct(l.slug);
                return p ? (
                  <li key={i} className="flex items-center gap-3 py-2.5">
                    <span className="text-2xl">{p.emoji}</span>
                    <span className="flex-1">{p.name} <span className="text-slate-400">× {l.qty}</span></span>
                    <b>{inr(p.price * l.qty)}</b>
                  </li>
                ) : null;
              })}
            </ul>
          </section>
        </div>
        <OrderSummary coupon={coupon}>
          {err && <p className="mt-3 rounded-lg bg-red-50 p-2 text-sm text-red-600">{err}</p>}
          <button disabled={busy} className="btn btn-accent mt-4 w-full py-3">{busy ? "Placing order…" : "Place Order"}</button>
          <p className="mt-2 text-center text-xs text-slate-500">By placing the order you agree to our <Link href="/terms" className="underline">Terms</Link>.</p>
        </OrderSummary>
      </form>
    </div>
  );
}
