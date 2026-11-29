"use client";

import { useMemo, useState } from "react";
import { SlidersHorizontal, X } from "lucide-react";
import { brands, type Product } from "@/lib/data";
import ProductCard from "./ProductCard";

const SORTS = [
  ["relevance", "Relevance"],
  ["popular", "Popularity"],
  ["price-asc", "Price: Low to High"],
  ["price-desc", "Price: High to Low"],
  ["rating", "Customer Rating"],
  ["discount", "Biggest Discount"],
  ["new", "Newest First"],
] as const;

export default function ProductListing({ items, initialSort = "relevance", aside }: { items: Product[]; initialSort?: string; aside?: React.ReactNode }) {
  const [sort, setSort] = useState(initialSort);
  const [sel, setSel] = useState<string[]>([]);
  const [min, setMin] = useState("");
  const [max, setMax] = useState("");
  const [rating, setRating] = useState(0);
  const [disc, setDisc] = useState(0);
  const [inStock, setInStock] = useState(false);
  const [open, setOpen] = useState(false);
  const [limit, setLimit] = useState(24);

  const brandOpts = useMemo(() => {
    const m = new Map<string, number>();
    items.forEach((p) => m.set(p.brand, (m.get(p.brand) ?? 0) + 1));
    return [...m.entries()].map(([slug, n]) => ({ slug, n, name: brands.find((b) => b.slug === slug)?.name ?? slug }));
  }, [items]);

  const list = useMemo(() => {
    let l = items.filter(
      (p) =>
        (!sel.length || sel.includes(p.brand)) &&
        (!min || p.price >= +min) &&
        (!max || p.price <= +max) &&
        p.rating >= rating &&
        p.discount >= disc &&
        (!inStock || p.stock > 0),
    );
    const by: Record<string, (a: Product, b: Product) => number> = {
      popular: (a, b) => b.sold - a.sold,
      "price-asc": (a, b) => a.price - b.price,
      "price-desc": (a, b) => b.price - a.price,
      rating: (a, b) => b.rating - a.rating,
      discount: (a, b) => b.discount - a.discount,
      new: (a, b) => b.id - a.id,
    };
    if (by[sort]) l = [...l].sort(by[sort]);
    return l;
  }, [items, sel, min, max, rating, disc, inStock, sort]);

  const active = sel.length + (min || max ? 1 : 0) + (rating ? 1 : 0) + (disc ? 1 : 0) + (inStock ? 1 : 0);
  const reset = () => { setSel([]); setMin(""); setMax(""); setRating(0); setDisc(0); setInStock(false); };

  const filters = (
    <div className="space-y-6 text-sm">
      {aside}
      <div>
        <p className="mb-2 font-bold text-ink">Price Range (₹)</p>
        <div className="flex items-center gap-2">
          <input className="input !py-2" inputMode="numeric" placeholder="Min" value={min} onChange={(e) => setMin(e.target.value.replace(/\D/g, ""))} />
          <span>–</span>
          <input className="input !py-2" inputMode="numeric" placeholder="Max" value={max} onChange={(e) => setMax(e.target.value.replace(/\D/g, ""))} />
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {[[0, 999], [1000, 4999], [5000, 19999], [20000, 0]].map(([a, b]) => (
            <button key={a} onClick={() => { setMin(a ? String(a) : ""); setMax(b ? String(b) : ""); }} className="rounded-full border px-2.5 py-1 text-xs hover:border-brand hover:text-brand-600">
              {b ? `₹${a.toLocaleString("en-IN")}–${b.toLocaleString("en-IN")}` : `₹${a.toLocaleString("en-IN")}+`}
            </button>
          ))}
        </div>
      </div>
      {brandOpts.length > 1 && (
        <div>
          <p className="mb-2 font-bold text-ink">Brands</p>
          <div className="space-y-2">
            {brandOpts.map((b) => (
              <label key={b.slug} className="flex cursor-pointer items-center gap-2">
                <input type="checkbox" className="h-4 w-4 accent-[#2faf40]" checked={sel.includes(b.slug)} onChange={() => setSel((s) => (s.includes(b.slug) ? s.filter((x) => x !== b.slug) : [...s, b.slug]))} />
                <span className="flex-1">{b.name}</span><span className="text-xs text-slate-400">{b.n}</span>
              </label>
            ))}
          </div>
        </div>
      )}
      <div>
        <p className="mb-2 font-bold text-ink">Customer Rating</p>
        {[4, 3].map((r) => (
          <label key={r} className="mb-2 flex cursor-pointer items-center gap-2">
            <input type="radio" name="rating" className="accent-[#2faf40]" checked={rating === r} onChange={() => setRating(r)} /> {r}★ & above
          </label>
        ))}
      </div>
      <div>
        <p className="mb-2 font-bold text-ink">Discount</p>
        {[50, 40, 30, 10].map((d) => (
          <label key={d} className="mb-2 flex cursor-pointer items-center gap-2">
            <input type="radio" name="disc" className="accent-[#2faf40]" checked={disc === d} onChange={() => setDisc(d)} /> {d}% or more
          </label>
        ))}
      </div>
      <label className="flex cursor-pointer items-center gap-2 font-medium">
        <input type="checkbox" className="h-4 w-4 accent-[#2faf40]" checked={inStock} onChange={(e) => setInStock(e.target.checked)} /> In stock only
      </label>
      {active > 0 && <button onClick={reset} className="text-sm font-semibold text-accent">Clear all filters</button>}
    </div>
  );

  return (
    <div className="grid gap-5 lg:grid-cols-[260px_1fr]">
      <aside className="card hidden h-fit p-5 lg:sticky lg:top-36 lg:block">{filters}</aside>

      <div>
        <div className="card mb-4 flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <p className="text-sm text-slate-600"><b className="text-ink">{list.length}</b> products found</p>
          <div className="flex items-center gap-2">
            <button onClick={() => setOpen(true)} className="flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm lg:hidden">
              <SlidersHorizontal size={16} /> Filters {active > 0 && <span className="rounded-full bg-brand px-1.5 text-xs text-white">{active}</span>}
            </button>
            <select value={sort} onChange={(e) => setSort(e.target.value)} className="rounded-lg border px-3 py-2 text-sm outline-none" aria-label="Sort by">
              {SORTS.map(([v, l]) => <option key={v} value={v}>Sort: {l}</option>)}
            </select>
          </div>
        </div>
        {list.length === 0 ? (
          <div className="card py-16 text-center">
            <p className="text-5xl">🔍</p>
            <p className="mt-3 font-semibold text-ink">No products match your filters</p>
            <button onClick={reset} className="btn btn-primary mt-4">Reset filters</button>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
              {list.slice(0, limit).map((p) => <ProductCard key={p.id} p={p} />)}
            </div>
            {list.length > limit && (
              <div className="mt-6 text-center"><button onClick={() => setLimit((l) => l + 24)} className="btn btn-outline">Load more products</button></div>
            )}
          </>
        )}
      </div>

      {open && (
        <div className="fixed inset-0 z-[70] lg:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setOpen(false)} />
          <div className="fade-up absolute inset-x-0 bottom-0 max-h-[85vh] overflow-y-auto rounded-t-2xl bg-white p-5">
            <div className="mb-4 flex items-center justify-between"><p className="text-lg font-bold text-ink">Filters</p><button aria-label="Close filters" onClick={() => setOpen(false)}><X /></button></div>
            {filters}
            <button onClick={() => setOpen(false)} className="btn btn-primary mt-6 w-full">Show {list.length} products</button>
          </div>
        </div>
      )}
    </div>
  );
}
