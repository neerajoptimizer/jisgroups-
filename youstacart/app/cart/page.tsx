"use client";

import Link from "next/link";
import { useState } from "react";
import { Minus, Plus, Trash2, Heart } from "lucide-react";
import { getProduct, inr, productUrl } from "@/lib/data";
import { useStore } from "@/lib/store";
import OrderSummary from "@/components/OrderSummary";
import { Breadcrumbs, ProductImage } from "@/components/ui";

export default function CartPage() {
  const { cart, setQty, remove, ready, toggleWish, subtotal, notify } = useStore();
  const [code, setCode] = useState("");
  const [coupon, setCoupon] = useState(0);
  const apply = () => {
    if (code.trim().toUpperCase() === "YOUSTA10") { const c = Math.min(500, Math.round(subtotal * 0.1)); setCoupon(c); notify(`Coupon applied: ${inr(c)} off`); }
    else notify("Invalid coupon. Try YOUSTA10");
  };

  if (!ready) return <div className="container-x py-20 text-center text-slate-400">Loading cart…</div>;
  if (!cart.length)
    return (
      <div className="container-x py-16 text-center">
        <p className="text-7xl">🛒</p>
        <h1 className="mt-4 text-2xl font-bold text-ink">Your cart is empty</h1>
        <p className="mt-1 text-slate-500">Looks like you haven&apos;t added anything yet.</p>
        <Link href="/" className="btn btn-primary mt-6">Continue Shopping</Link>
      </div>
    );

  return (
    <div className="container-x pb-6">
      <Breadcrumbs items={[{ label: "Shopping Cart" }]} />
      <h1 className="mb-4 text-2xl font-bold text-ink">Shopping Cart</h1>
      <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
        <div className="space-y-3">
          {cart.map((l, i) => {
            const p = getProduct(l.slug);
            if (!p) return null;
            return (
              <div key={i} className="card flex gap-4 p-4">
                <Link href={productUrl(p)} className="w-24 shrink-0 overflow-hidden rounded-xl md:w-28"><ProductImage emoji={p.emoji} hue={p.hue} size="sm" /></Link>
                <div className="min-w-0 flex-1">
                  <Link href={productUrl(p)} className="line-clamp-2 font-semibold text-ink hover:text-brand-600">{p.name}</Link>
                  <p className="mt-0.5 text-xs text-slate-500">{[l.color && `Color: ${l.color}`, l.size && `Size: ${l.size}`].filter(Boolean).join(" · ")}</p>
                  <p className="mt-1"><b className="text-ink">{inr(p.price)}</b> <span className="text-xs text-slate-400 line-through">{inr(p.mrp)}</span> <span className="text-xs font-semibold text-accent">{p.discount}% off</span></p>
                  <div className="mt-3 flex flex-wrap items-center gap-4">
                    <div className="flex items-center rounded-lg border">
                      <button aria-label="Decrease" onClick={() => setQty(i, l.qty - 1)} className="px-2.5 py-1.5"><Minus size={14} /></button>
                      <span className="w-8 text-center text-sm font-semibold">{l.qty}</span>
                      <button aria-label="Increase" onClick={() => setQty(i, l.qty + 1)} className="px-2.5 py-1.5"><Plus size={14} /></button>
                    </div>
                    <button onClick={() => { toggleWish(p.slug); remove(i); }} className="flex items-center gap-1 text-sm text-slate-500 hover:text-brand-600"><Heart size={15} /> Save for later</button>
                    <button onClick={() => remove(i)} className="flex items-center gap-1 text-sm text-slate-500 hover:text-red-500"><Trash2 size={15} /> Remove</button>
                  </div>
                </div>
                <p className="hidden font-bold text-ink sm:block">{inr(p.price * l.qty)}</p>
              </div>
            );
          })}
          <Link href="/" className="inline-block text-sm font-semibold text-brand-600">← Continue Shopping</Link>
        </div>
        <OrderSummary coupon={coupon}>
          <div className="mt-4 flex gap-2">
            <input className="input !py-2 text-sm uppercase" placeholder="Coupon code" value={code} onChange={(e) => setCode(e.target.value)} />
            <button onClick={apply} className="btn btn-dark !py-2 text-sm">Apply</button>
          </div>
          <p className="mt-1.5 text-xs text-slate-500">Use <b>YOUSTA10</b> for 10% off (max ₹500)</p>
          <Link href={`/checkout${coupon ? `?c=${coupon}` : ""}`} className="btn btn-accent mt-4 w-full py-3">Proceed to Checkout</Link>
        </OrderSummary>
      </div>
    </div>
  );
}
