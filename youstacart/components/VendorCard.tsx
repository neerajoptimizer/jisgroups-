import Link from "next/link";
import { BadgeCheck, Star } from "lucide-react";
import { products, type Vendor } from "@/lib/data";

export default function VendorCard({ v }: { v: Vendor }) {
  const count = products.filter((p) => p.vendor === v.slug).length;
  return (
    <Link href={`/vendor/${v.slug}`} className="group card block overflow-hidden transition hover:-translate-y-0.5 hover:shadow-lg">
      <div className="relative h-24 px-4 pt-4" style={{ background: `linear-gradient(120deg, ${v.color}, ${v.color}cc)` }}>
        <p className="max-w-[70%] text-sm font-bold leading-snug text-white">{v.tagline}</p>
        <span className="absolute -bottom-7 left-4 grid h-14 w-14 place-items-center rounded-full border-4 border-white bg-white text-2xl shadow">{v.emoji}</span>
      </div>
      <div className="px-4 pb-4 pt-9">
        <p className="flex items-center gap-1.5 font-bold text-ink group-hover:text-brand-600">
          {v.name} {v.verified && <BadgeCheck size={16} className="fill-brand text-white" />}
        </p>
        <p className="text-xs text-slate-500">{v.city} · Since {v.since}</p>
        <div className="mt-3 grid grid-cols-2 gap-2 text-center text-xs">
          <span className="rounded-lg bg-brand-50 py-1.5"><b className="flex items-center justify-center gap-1 text-ink"><Star size={12} className="fill-amber-400 text-amber-400" />{v.rating}</b>{v.reviews.toLocaleString("en-IN")} Ratings</span>
          <span className="rounded-lg bg-brand-50 py-1.5"><b className="block text-ink">{count}</b>Products</span>
        </div>
      </div>
    </Link>
  );
}
