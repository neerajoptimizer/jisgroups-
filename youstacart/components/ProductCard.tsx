"use client";

import Link from "next/link";
import { Eye, Heart, ShoppingCart } from "lucide-react";
import { inr, productUrl, type Product } from "@/lib/data";
import { useStore } from "@/lib/store";
import { ProductImage, Stars } from "./ui";

export default function ProductCard({ p, variant = "grid" }: { p: Product; variant?: "grid" | "row" | "save" }) {
  const { add, toggleWish, wishlist } = useStore();
  const wished = wishlist.includes(p.slug);
  const out = p.stock === 0;

  if (variant === "row") {
    return (
      <Link href={productUrl(p)} className="group card flex items-center gap-3 p-2.5 transition hover:shadow-md">
        <div className="relative w-20 shrink-0 overflow-hidden rounded-lg">
          {p.discount > 0 && <span className="absolute left-1 top-1 z-10 rounded bg-ink px-1.5 py-0.5 text-[10px] font-bold text-white">-{p.discount}%</span>}
          <ProductImage emoji={p.emoji} hue={p.hue} size="sm" />
        </div>
        <div className="min-w-0">
          <p className="line-clamp-2 text-sm font-medium text-slate-800 group-hover:text-brand-600">{p.name}</p>
          <p className="mt-1 text-sm"><span className="font-bold text-ink">{inr(p.price)}</span> <span className="text-xs text-slate-400 line-through">{inr(p.mrp)}</span></p>
          <Stars value={p.rating} count={p.reviews} small />
        </div>
      </Link>
    );
  }

  return (
    <div className="group card relative flex h-full flex-col overflow-hidden transition hover:-translate-y-0.5 hover:shadow-lg">
      <Link href={productUrl(p)} className="relative block">
        <ProductImage emoji={p.emoji} hue={p.hue} />
        {p.discount > 0 && (
          <span className="absolute left-2 top-2 rounded-md bg-ink px-2 py-0.5 text-[11px] font-bold text-white">-{p.discount}%</span>
        )}
        {out && <span className="absolute inset-x-0 bottom-0 bg-slate-800/80 py-1 text-center text-xs font-semibold text-white">Out of Stock</span>}
        <span className="absolute inset-0 hidden place-items-center bg-ink/10 md:group-hover:grid">
          <span className="grid h-10 w-10 place-items-center rounded-full bg-white text-ink shadow"><Eye size={18} /></span>
        </span>
      </Link>
      <button
        aria-label={wished ? "Remove from wishlist" : "Add to wishlist"}
        onClick={() => toggleWish(p.slug)}
        className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full bg-white/90 shadow-sm hover:bg-white"
      >
        <Heart size={16} className={wished ? "fill-red-500 text-red-500" : "text-slate-500"} />
      </button>
      <div className="flex flex-1 flex-col p-3">
        <Stars value={p.rating} count={p.reviews} small />
        <Link href={productUrl(p)} className="mt-1 line-clamp-2 min-h-[2.5rem] text-sm font-medium text-slate-800 hover:text-brand-600">{p.name}</Link>
        <div className="mt-1.5 flex flex-wrap items-baseline gap-x-2">
          <span className="text-base font-bold text-ink">{inr(p.price)}</span>
          {p.mrp > p.price && <span className="text-xs text-slate-400 line-through">{inr(p.mrp)}</span>}
        </div>
        {variant === "save" ? (
          <p className="mt-2 rounded-md bg-brand-50 py-1 text-center text-xs font-semibold text-brand-600">You save {inr(p.mrp - p.price)}</p>
        ) : (
          <button
            disabled={out}
            onClick={() => add(p)}
            className="btn btn-outline mt-auto w-full !py-1.5 text-sm"
            style={{ marginTop: "0.75rem" }}
          >
            <ShoppingCart size={15} /> {out ? "Sold out" : "Add to cart"}
          </button>
        )}
      </div>
    </div>
  );
}
