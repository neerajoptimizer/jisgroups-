import Link from "next/link";
import { ChevronRight, Star } from "lucide-react";

export function ProductImage({ emoji, hue, size = "md", variant = 0, className = "" }: { emoji: string; hue: number; size?: "sm" | "md" | "lg"; variant?: number; className?: string }) {
  const fs = size === "lg" ? "clamp(110px, 22vw, 220px)" : size === "sm" ? "34px" : "clamp(54px, 9vw, 84px)";
  const rot = [0, -12, 10, -4][variant % 4];
  const sc = [1, 0.85, 1.1, 0.95][variant % 4];
  const pos = ["30% 20%", "70% 30%", "50% 80%", "20% 70%"][variant % 4];
  return (
    <div
      className={`relative grid aspect-square w-full place-items-center overflow-hidden ${className}`}
      style={{ background: `radial-gradient(circle at ${pos}, hsl(${hue} 85% 97%), hsl(${hue} 55% 90%))` }}
    >
      <div className="absolute inset-x-[18%] bottom-[14%] h-[8%] rounded-[50%] blur-md" style={{ background: `hsl(${hue} 40% 60% / .35)` }} />
      <span
        aria-hidden
        className="relative select-none transition-transform duration-300 group-hover:scale-110"
        style={{ fontSize: fs, lineHeight: 1, transform: `rotate(${rot}deg) scale(${sc})`, filter: "drop-shadow(0 10px 14px rgba(0,0,0,.18))" }}
      >
        {emoji}
      </span>
    </div>
  );
}

export function Stars({ value, count, small }: { value: number; count?: number; small?: boolean }) {
  const s = small ? 12 : 15;
  return (
    <span className="inline-flex items-center gap-1 text-xs text-slate-500">
      <span className="inline-flex">
        {[1, 2, 3, 4, 5].map((i) => (
          <Star key={i} size={s} className={i <= Math.round(value) ? "fill-amber-400 text-amber-400" : "fill-slate-200 text-slate-200"} />
        ))}
      </span>
      <span className="font-semibold text-slate-700">{value.toFixed(1)}</span>
      {count !== undefined && <span>({count})</span>}
    </span>
  );
}

export function SectionHead({ title, href, sub, icon }: { title: string; href?: string; sub?: string; icon?: React.ReactNode }) {
  return (
    <div className="mb-4 flex items-end justify-between gap-3">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-bold text-ink md:text-xl">
          {icon}
          {title}
        </h2>
        {sub && <p className="mt-0.5 text-sm text-slate-500">{sub}</p>}
      </div>
      {href && (
        <Link href={href} className="inline-flex shrink-0 items-center gap-1 rounded-full border border-brand/40 bg-white px-3.5 py-1.5 text-xs font-semibold text-brand-600 hover:bg-brand-50">
          View All <ChevronRight size={14} />
        </Link>
      )}
    </div>
  );
}

export function Breadcrumbs({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="no-scrollbar overflow-x-auto py-3 text-sm">
      <ol className="flex items-center gap-1.5 whitespace-nowrap text-slate-500">
        <li><Link href="/" className="hover:text-brand-600">Home</Link></li>
        {items.map((it, i) => (
          <li key={i} className="flex items-center gap-1.5">
            <ChevronRight size={14} />
            {it.href ? <Link href={it.href} className="hover:text-brand-600">{it.label}</Link> : <span className="font-medium text-ink">{it.label}</span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function PageHero({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="relative overflow-hidden bg-ink text-white">
      <div className="absolute -right-16 -top-20 h-64 w-64 rounded-full bg-brand/30" />
      <div className="absolute -bottom-24 right-40 h-48 w-48 rounded-full bg-brand/20" />
      <div className="container-x relative py-10 md:py-14">
        <h1 className="text-2xl font-bold md:text-4xl">{title}</h1>
        {sub && <p className="mt-2 max-w-2xl text-white/75">{sub}</p>}
      </div>
    </div>
  );
}
