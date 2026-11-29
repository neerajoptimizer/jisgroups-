"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { categories } from "@/lib/data";

/** Vertical category list with a 3-level mega flyout (category → sub → sub-sub). */
export default function CategoryMenu({ className = "", onNavigate }: { className?: string; onNavigate?: () => void }) {
  const [active, setActive] = useState<number | null>(null);
  const cat = active !== null ? categories[active] : null;
  return (
    <div className={`relative ${className}`} onMouseLeave={() => setActive(null)}>
      <ul className="py-1.5">
        {categories.map((c, i) => (
          <li key={c.slug} onMouseEnter={() => setActive(i)}>
            <Link
              href={`/category/${c.slug}`}
              onClick={onNavigate}
              className={`flex items-center gap-3 px-4 py-2.5 text-sm transition ${active === i ? "bg-brand-50 text-brand-600" : "text-slate-700 hover:bg-brand-50"}`}
            >
              <span className="grid h-7 w-7 place-items-center rounded-full text-base" style={{ background: `hsl(${c.hue} 70% 94%)` }}>{c.emoji}</span>
              <span className="flex-1 font-medium">{c.name}</span>
              <ChevronRight size={15} className="text-slate-400" />
            </Link>
          </li>
        ))}
        <li>
          <Link href="/categories" onClick={onNavigate} className="block px-4 py-2.5 text-sm font-semibold text-brand-600 hover:underline">
            View all categories →
          </Link>
        </li>
      </ul>
      {cat && (
        <div className="fade-up absolute left-full top-0 z-40 hidden min-h-full w-[min(760px,calc(100vw-340px))] rounded-r-xl border border-slate-100 bg-white p-6 shadow-2xl lg:block">
          <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
            <Link href={`/category/${cat.slug}`} onClick={onNavigate} className="text-lg font-bold text-ink hover:text-brand-600">{cat.emoji} {cat.name}</Link>
            <Link href={`/category/${cat.slug}`} onClick={onNavigate} className="text-sm font-semibold text-brand-600">Shop all →</Link>
          </div>
          <div className="grid grid-cols-3 gap-6">
            {cat.children.map((sb) => (
              <div key={sb.slug}>
                <Link href={`/category/${cat.slug}/${sb.slug}`} onClick={onNavigate} className="mb-2 block text-sm font-bold uppercase tracking-wide text-ink hover:text-brand-600">{sb.name}</Link>
                <ul className="space-y-1.5">
                  {sb.children.map((l) => (
                    <li key={l.slug}>
                      <Link href={`/category/${cat.slug}/${sb.slug}/${l.slug}`} onClick={onNavigate} className="flex items-center gap-2 text-sm text-slate-600 hover:translate-x-0.5 hover:text-brand-600">
                        <span>{l.emoji}</span> {l.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
