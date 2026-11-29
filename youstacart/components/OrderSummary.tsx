"use client";
import { inr } from "@/lib/data";
import { useStore } from "@/lib/store";

export function totals(subtotal: number, coupon: number) {
  const shipping = subtotal === 0 || subtotal >= 499 ? 0 : 49;
  const total = Math.max(0, subtotal - coupon) + shipping;
  return { shipping, total };
}

export default function OrderSummary({ coupon = 0, children }: { coupon?: number; children?: React.ReactNode }) {
  const { subtotal, mrpTotal, cartCount } = useStore();
  const { shipping, total } = totals(subtotal, coupon);
  return (
    <div className="card h-fit p-5 lg:sticky lg:top-36">
      <p className="mb-4 text-sm font-bold uppercase tracking-wide text-slate-500">Price Details ({cartCount} items)</p>
      <div className="space-y-2.5 text-sm">
        <p className="flex justify-between"><span>Total MRP</span><span>{inr(mrpTotal)}</span></p>
        <p className="flex justify-between"><span>Discount on MRP</span><span className="text-brand-600">−{inr(mrpTotal - subtotal)}</span></p>
        {coupon > 0 && <p className="flex justify-between"><span>Coupon Discount</span><span className="text-brand-600">−{inr(coupon)}</span></p>}
        <p className="flex justify-between"><span>Delivery Charges</span><span className={shipping ? "" : "text-brand-600"}>{shipping ? inr(shipping) : "FREE"}</span></p>
        <p className="flex justify-between border-t pt-3 text-base font-bold text-ink"><span>Total Amount</span><span>{inr(total)}</span></p>
      </div>
      {mrpTotal - subtotal + coupon > 0 && <p className="mt-3 rounded-lg bg-brand-50 p-2 text-center text-sm font-semibold text-brand-600">🎉 You save {inr(mrpTotal - subtotal + coupon)} on this order</p>}
      {children}
    </div>
  );
}
