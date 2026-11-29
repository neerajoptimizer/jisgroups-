"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BadgeCheck, Heart, MapPin, Minus, Plus, RotateCcw, Share2, ShieldCheck, ShoppingCart, Star, Store, Tag, Truck, Zap } from "lucide-react";
import { inr, type Brand, type Product, type Vendor } from "@/lib/data";
import { useStore } from "@/lib/store";
import { ProductImage, Stars } from "./ui";

const NAMES = ["Aarav S.", "Priya M.", "Rohit K.", "Sneha P.", "Vikram R.", "Ananya G.", "Karan J.", "Meera T."];
const TEXTS = [
  "Excellent quality, exactly as shown. Delivery was super quick. Highly recommended!",
  "Value for money. Packaging was good and the seller was responsive.",
  "Good product overall. Fits well and looks premium.",
  "Loved it! Ordering another one for my family.",
  "Decent product for the price. Would buy again from this seller.",
];

export default function ProductDetail({ p, vendor, brand, leafName, vendorCount }: { p: Product; vendor: Vendor; brand: Brand; leafName: string; vendorCount: number }) {
  const { add, toggleWish, wishlist, notify } = useStore();
  const router = useRouter();
  const [img, setImg] = useState(0);
  const [color, setColor] = useState(p.colors[0]);
  const [size, setSize] = useState(p.sizes[0]);
  const [qty, setQty] = useState(1);
  const [tab, setTab] = useState<"desc" | "spec" | "rev">("desc");
  const [pin, setPin] = useState("");
  const [pinMsg, setPinMsg] = useState("");
  const [reviews, setReviews] = useState(() =>
    Array.from({ length: 5 }, (_, i) => ({
      name: NAMES[(p.id + i) % NAMES.length],
      rating: Math.max(3, 5 - ((p.id + i * 3) % 3)),
      text: TEXTS[(p.id + i) % TEXTS.length],
      date: `${(p.id * (i + 3)) % 27 + 1} Oct 2026`,
    })),
  );
  const [rv, setRv] = useState({ name: "", rating: 5, text: "" });
  const out = p.stock === 0;
  const wished = wishlist.includes(p.slug);
  const dist = [62, 21, 9, 5, 3];

  const delivery = new Date(Date.now() + 3 * 864e5).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });

  return (
    <>
      <div className="grid gap-6 lg:grid-cols-[1fr_1fr_300px]">
        {/* Gallery */}
        <div className="lg:sticky lg:top-36 lg:h-fit">
          <div className="card relative overflow-hidden">
            {p.discount > 0 && <span className="absolute left-3 top-3 z-10 rounded-md bg-accent px-2.5 py-1 text-xs font-bold text-white">{p.discount}% OFF</span>}
            <ProductImage emoji={p.emoji} hue={p.hue} size="lg" variant={img} />
          </div>
          <div className="mt-3 grid grid-cols-4 gap-2">
            {[0, 1, 2, 3].map((v) => (
              <button key={v} aria-label={`View image ${v + 1}`} onClick={() => setImg(v)} className={`overflow-hidden rounded-xl border-2 ${img === v ? "border-brand" : "border-transparent"}`}>
                <ProductImage emoji={p.emoji} hue={p.hue} size="sm" variant={v} />
              </button>
            ))}
          </div>
        </div>

        {/* Info */}
        <div>
          <Link href={`/brand/${brand.slug}`} className="text-sm font-semibold text-brand-600 hover:underline">{brand.name}</Link>
          <h1 className="mt-1 text-xl font-bold text-ink md:text-2xl">{p.name}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
            <span className="inline-flex items-center gap-1 rounded bg-brand px-2 py-0.5 font-bold text-white">{p.rating} <Star size={12} className="fill-white" /></span>
            <span className="text-slate-500">{p.reviews} Ratings & Reviews</span>
            <span className="text-slate-300">|</span>
            <span className="text-slate-500">{p.sold.toLocaleString("en-IN")} sold</span>
          </div>

          <div className="mt-4 rounded-xl bg-brand-50 p-4">
            <div className="flex flex-wrap items-baseline gap-3">
              <span className="text-3xl font-bold text-ink">{inr(p.price)}</span>
              {p.mrp > p.price && <><span className="text-lg text-slate-400 line-through">{inr(p.mrp)}</span><span className="font-bold text-accent">{p.discount}% off</span></>}
            </div>
            <p className="mt-1 text-xs text-slate-500">Inclusive of all taxes · You save <b className="text-brand-600">{inr(p.mrp - p.price)}</b></p>
          </div>

          <div className="mt-4 space-y-2 text-sm">
            <p className="font-bold text-ink">Available Offers</p>
            {[`Bank Offer: 10% instant discount on HDFC & ICICI cards, up to ₹1,500`, `Special Price: Get extra ₹${Math.min(500, Math.round(p.price * 0.05))} off (price inclusive of discount)`, `No Cost EMI from ₹${Math.ceil(p.price / 6).toLocaleString("en-IN")}/month`].map((o) => (
              <p key={o} className="flex gap-2 text-slate-600"><Tag size={16} className="mt-0.5 shrink-0 text-brand-600" />{o}</p>
            ))}
          </div>

          {p.colors.length > 0 && (
            <div className="mt-5">
              <p className="mb-2 text-sm font-bold text-ink">Color: <span className="font-normal text-slate-600">{color}</span></p>
              <div className="flex flex-wrap gap-2">
                {p.colors.map((c) => (
                  <button key={c} onClick={() => setColor(c)} className={`rounded-lg border-2 px-3 py-1.5 text-sm ${color === c ? "border-brand bg-brand-50 font-semibold text-brand-600" : "border-slate-200"}`}>{c}</button>
                ))}
              </div>
            </div>
          )}
          {p.sizes.length > 0 && (
            <div className="mt-4">
              <p className="mb-2 text-sm font-bold text-ink">Size: <span className="font-normal text-slate-600">{size}</span></p>
              <div className="flex flex-wrap gap-2">
                {p.sizes.map((s) => (
                  <button key={s} onClick={() => setSize(s)} className={`grid h-10 min-w-10 place-items-center rounded-full border-2 px-2 text-sm ${size === s ? "border-brand bg-brand text-white" : "border-slate-200"}`}>{s}</button>
                ))}
              </div>
            </div>
          )}

          <div className="mt-5 flex items-center gap-4">
            <p className="text-sm font-bold text-ink">Quantity</p>
            <div className="flex items-center rounded-lg border">
              <button aria-label="Decrease" onClick={() => setQty((q) => Math.max(1, q - 1))} className="px-3 py-2"><Minus size={16} /></button>
              <span className="w-10 text-center font-semibold">{qty}</span>
              <button aria-label="Increase" onClick={() => setQty((q) => Math.min(10, q + 1))} className="px-3 py-2"><Plus size={16} /></button>
            </div>
            <span className={`text-sm font-semibold ${out ? "text-red-500" : p.stock < 15 ? "text-accent" : "text-brand-600"}`}>
              {out ? "Out of stock" : p.stock < 15 ? `Only ${p.stock} left!` : "In stock"}
            </span>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3">
            <button disabled={out} onClick={() => add(p, qty, { color, size })} className="btn btn-outline py-3"><ShoppingCart size={18} /> Add to Cart</button>
            <button disabled={out} onClick={() => { add(p, qty, { color, size }); router.push("/checkout"); }} className="btn btn-accent py-3"><Zap size={18} /> Buy Now</button>
          </div>
          <div className="mt-3 flex gap-4 text-sm">
            <button onClick={() => toggleWish(p.slug)} className="flex items-center gap-1.5 text-slate-600 hover:text-red-500"><Heart size={16} className={wished ? "fill-red-500 text-red-500" : ""} /> {wished ? "Wishlisted" : "Add to Wishlist"}</button>
            <button
              onClick={async () => {
                try { await navigator.clipboard.writeText(location.href); notify("Link copied"); } catch { notify("Copy failed"); }
              }}
              className="flex items-center gap-1.5 text-slate-600 hover:text-brand-600"
            ><Share2 size={16} /> Share</button>
          </div>

          <div className="mt-5 rounded-xl border p-4">
            <p className="flex items-center gap-2 text-sm font-bold text-ink"><MapPin size={16} /> Check Delivery</p>
            <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); setPinMsg(/^[1-9]\d{5}$/.test(pin) ? `✓ Delivery by ${delivery} · Free delivery · COD available` : "Please enter a valid 6-digit pincode"); }}>
              <input className="input !py-2" inputMode="numeric" maxLength={6} placeholder="Enter pincode" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} />
              <button className="btn btn-dark !py-2 text-sm">Check</button>
            </form>
            {pinMsg && <p className={`mt-2 text-sm ${pinMsg.startsWith("✓") ? "text-brand-600" : "text-red-500"}`}>{pinMsg}</p>}
          </div>

          <ul className="mt-5 space-y-1.5 text-sm text-slate-600">
            {p.highlights.map((h) => <li key={h} className="flex gap-2"><span className="text-brand">●</span>{h}</li>)}
          </ul>
        </div>

        {/* Seller */}
        <aside className="space-y-4">
          <div className="card p-4">
            <p className="text-xs font-semibold uppercase text-slate-400">Sold by</p>
            <div className="mt-2 flex items-center gap-3">
              <span className="grid h-12 w-12 place-items-center rounded-full text-2xl text-white" style={{ background: vendor.color }}>{vendor.emoji}</span>
              <div>
                <Link href={`/vendor/${vendor.slug}`} className="flex items-center gap-1 font-bold text-ink hover:text-brand-600">{vendor.name} {vendor.verified && <BadgeCheck size={16} className="fill-brand text-white" />}</Link>
                <p className="text-xs text-slate-500">{vendor.city}</p>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 text-center text-xs">
              <div className="rounded-lg bg-slate-50 py-2"><b className="block text-base text-ink">{vendor.rating}★</b>{vendor.reviews.toLocaleString("en-IN")} ratings</div>
              <div className="rounded-lg bg-slate-50 py-2"><b className="block text-base text-ink">{vendorCount}</b>Products</div>
            </div>
            <Link href={`/vendor/${vendor.slug}`} className="btn btn-dark mt-3 w-full text-sm"><Store size={16} /> Visit Store</Link>
          </div>
          <div className="card space-y-3 p-4 text-sm">
            {[
              [Truck, "Fast Delivery", `Get it by ${delivery}`],
              [RotateCcw, "7 Days Return", "Easy return & replacement"],
              [ShieldCheck, "Secure Payment", "100% protected checkout"],
              [BadgeCheck, "Authentic Product", "Sourced from brand/vendor"],
            ].map(([I, t, d]) => {
              const Icon = I as typeof Truck;
              return (
                <div key={t as string} className="flex gap-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-600"><Icon size={18} /></span>
                  <div><p className="font-semibold text-ink">{t as string}</p><p className="text-xs text-slate-500">{d as string}</p></div>
                </div>
              );
            })}
          </div>
        </aside>
      </div>

      {/* Tabs */}
      <div className="card mt-8">
        <div className="no-scrollbar flex overflow-x-auto border-b">
          {([["desc", "Description"], ["spec", "Specifications"], ["rev", `Reviews (${p.reviews})`]] as const).map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)} className={`shrink-0 border-b-2 px-5 py-3.5 text-sm font-semibold ${tab === k ? "border-brand text-brand-600" : "border-transparent text-slate-500"}`}>{l}</button>
          ))}
        </div>
        <div className="p-5 md:p-7">
          {tab === "desc" && (
            <div className="prose-ysc max-w-3xl">
              <p>{p.description}</p>
              <h2>Why you&apos;ll love it</h2>
              <ul>{p.highlights.map((h) => <li key={h}>{h}</li>)}</ul>
              <p>Browse more in <b>{leafName}</b> to compare similar options from other trusted sellers on YouStaCart.</p>
            </div>
          )}
          {tab === "spec" && (
            <table className="w-full max-w-2xl text-sm">
              <tbody>
                {[...p.specs, ...(p.colors.length ? [["Available Colors", p.colors.join(", ")]] : []), ...(p.sizes.length ? [["Available Sizes", p.sizes.join(", ")]] : []), ["Sold By", vendor.name]].map(([k, v]) => (
                  <tr key={k} className="border-b last:border-0"><td className="w-44 py-2.5 pr-4 text-slate-500">{k}</td><td className="py-2.5 font-medium text-ink">{v}</td></tr>
                ))}
              </tbody>
            </table>
          )}
          {tab === "rev" && (
            <div className="grid gap-8 md:grid-cols-[260px_1fr]">
              <div>
                <p className="text-5xl font-bold text-ink">{p.rating}</p>
                <Stars value={p.rating} />
                <p className="mt-1 text-sm text-slate-500">{p.reviews} verified ratings</p>
                <div className="mt-4 space-y-1.5">
                  {dist.map((d, i) => (
                    <div key={i} className="flex items-center gap-2 text-xs">
                      <span className="w-6">{5 - i}★</span>
                      <span className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100"><span className="block h-full bg-brand" style={{ width: `${d}%` }} /></span>
                      <span className="w-8 text-right text-slate-500">{d}%</span>
                    </div>
                  ))}
                </div>
                <form
                  className="mt-6 space-y-2 rounded-xl border p-4"
                  onSubmit={(e) => { e.preventDefault(); if (!rv.name || !rv.text) return; setReviews((r) => [{ ...rv, date: "Just now" }, ...r]); setRv({ name: "", rating: 5, text: "" }); notify("Thanks for your review!"); }}
                >
                  <p className="text-sm font-bold text-ink">Write a review</p>
                  <div className="flex gap-1">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button type="button" key={n} aria-label={`${n} stars`} onClick={() => setRv({ ...rv, rating: n })}><Star size={20} className={n <= rv.rating ? "fill-amber-400 text-amber-400" : "text-slate-300"} /></button>
                    ))}
                  </div>
                  <input className="input !py-2 text-sm" placeholder="Your name" value={rv.name} onChange={(e) => setRv({ ...rv, name: e.target.value })} />
                  <textarea className="input text-sm" rows={3} placeholder="Share your experience" value={rv.text} onChange={(e) => setRv({ ...rv, text: e.target.value })} />
                  <button className="btn btn-primary w-full !py-2 text-sm">Submit Review</button>
                </form>
              </div>
              <div className="divide-y">
                {reviews.map((r, i) => (
                  <div key={i} className="py-4 first:pt-0">
                    <div className="flex items-center gap-3">
                      <span className="grid h-9 w-9 place-items-center rounded-full bg-ink text-sm font-bold text-white">{r.name[0]}</span>
                      <div><p className="text-sm font-semibold text-ink">{r.name} <span className="ml-1 text-xs font-normal text-brand-600">✓ Verified Buyer</span></p><p className="text-xs text-slate-400">{r.date}</p></div>
                    </div>
                    <div className="mt-2"><Stars value={r.rating} small /></div>
                    <p className="mt-1 text-sm text-slate-600">{r.text}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
