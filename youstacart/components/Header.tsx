"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ChevronDown, Heart, LayoutGrid, Menu, Phone, Search, ShoppingCart, Store, Truck, User, X, Home, Plus, Minus } from "lucide-react";
import { categories, SITE } from "@/lib/data";
import { useStore } from "@/lib/store";
import CategoryMenu from "./CategoryMenu";

const NAV = [
  { href: "/", label: "Home" },
  { href: "/products", label: "All Products" },
  { href: "/deals", label: "Today's Deals" },
  { href: "/brands", label: "Brands" },
  { href: "/vendors", label: "All Vendors" },
  { href: "/sell", label: "Become a Seller" },
];

export default function Header() {
  const { cartCount, wishlist, ready } = useStore();
  const router = useRouter();
  const path = usePathname();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [drawer, setDrawer] = useState(false);
  const [catOpen, setCatOpen] = useState(false);
  const [bar, setBar] = useState(true);

  useEffect(() => { setDrawer(false); setCatOpen(false); }, [path]);
  useEffect(() => { document.body.style.overflow = drawer ? "hidden" : ""; }, [drawer]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const sp = new URLSearchParams();
    if (q.trim()) sp.set("q", q.trim());
    if (cat) sp.set("cat", cat);
    router.push(`/products?${sp.toString()}`);
  };

  const Badge = ({ n }: { n: number }) =>
    ready && n > 0 ? <span className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1 text-[10px] font-bold text-white">{n}</span> : null;

  return (
    <>
      {bar && (
        <div className="bg-ink text-white">
          <div className="container-x flex items-center justify-between gap-4 py-2 text-xs md:text-sm">
            <p className="hidden items-center gap-2 md:flex"><Phone size={14} /> {SITE.phone}</p>
            <p className="flex-1 text-center md:flex-none">🎉 Mega Sale: up to <b className="text-brand-100">70% OFF</b> + Free delivery above ₹499</p>
            <div className="hidden items-center gap-4 md:flex">
              <Link href="/track-order" className="flex items-center gap-1 hover:text-brand-100"><Truck size={14} /> Track Order</Link>
              <Link href="/sell" className="flex items-center gap-1 hover:text-brand-100"><Store size={14} /> Sell on YouStaCart</Link>
            </div>
            <button aria-label="Close" onClick={() => setBar(false)} className="md:hidden"><X size={14} /></button>
          </div>
        </div>
      )}

      <header className="sticky top-0 z-50 bg-white shadow-sm">
        <div className="container-x flex items-center gap-3 py-3 md:gap-6">
          <button aria-label="Menu" className="lg:hidden" onClick={() => setDrawer(true)}><Menu /></button>
          <Link href="/" className="shrink-0">
            <Image src="/logo.png" alt="YouStaCart" width={772} height={301} priority className="h-10 w-auto md:h-12" />
          </Link>
          <form onSubmit={submit} className="hidden flex-1 overflow-hidden rounded-xl border-2 border-brand md:flex">
            <select value={cat} onChange={(e) => setCat(e.target.value)} className="hidden max-w-40 border-r border-slate-200 bg-slate-50 px-3 text-sm text-slate-600 outline-none lg:block" aria-label="Category">
              <option value="">All Categories</option>
              {categories.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
            </select>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search for products, brands and more…" className="min-w-0 flex-1 px-4 py-2.5 text-sm outline-none" />
            <button className="bg-brand px-5 text-white hover:bg-brand-600" aria-label="Search"><Search size={20} /></button>
          </form>
          <div className="ml-auto flex items-center gap-4 md:ml-0 md:gap-5">
            <Link href="/account" className="hidden items-center gap-2 text-sm md:flex">
              <span className="grid h-10 w-10 place-items-center rounded-full bg-brand-50 text-brand-600"><User size={20} /></span>
              <span className="hidden leading-tight xl:block"><span className="block text-xs text-slate-500">Hello, Sign in</span><b className="text-ink">My Account</b></span>
            </Link>
            <Link href="/wishlist" aria-label="Wishlist" className="relative text-ink hover:text-brand-600"><Heart size={24} /><Badge n={wishlist.length} /></Link>
            <Link href="/cart" aria-label="Cart" className="relative text-ink hover:text-brand-600"><ShoppingCart size={24} /><Badge n={cartCount} /></Link>
          </div>
        </div>
        <form onSubmit={submit} className="container-x pb-3 md:hidden">
          <div className="flex overflow-hidden rounded-xl border-2 border-brand">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search YouStaCart…" className="min-w-0 flex-1 px-3 py-2 text-sm outline-none" />
            <button className="bg-brand px-4 text-white" aria-label="Search"><Search size={18} /></button>
          </div>
        </form>

        <nav className="hidden bg-brand lg:block">
          <div className="container-x flex items-center gap-2">
            <div className="relative" onMouseLeave={() => setCatOpen(false)}>
              <button onMouseEnter={() => setCatOpen(true)} onClick={() => setCatOpen((v) => !v)} className="my-1.5 flex w-64 items-center gap-2 rounded-lg bg-ink px-4 py-2.5 text-sm font-semibold text-white">
                <LayoutGrid size={18} /> All Categories <ChevronDown size={16} className="ml-auto" />
              </button>
              {catOpen && (
                <div className="absolute left-0 top-full z-50 w-64 rounded-b-xl bg-white shadow-2xl">
                  <CategoryMenu onNavigate={() => setCatOpen(false)} />
                </div>
              )}
            </div>
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} className={`rounded-lg px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-white/15 ${path === n.href ? "bg-white/20" : ""}`}>
                {n.label}
              </Link>
            ))}
            <Link href="/deals" className="ml-auto rounded-full bg-accent px-4 py-1.5 text-xs font-bold text-white">⚡ Flash Sale Live</Link>
          </div>
        </nav>
      </header>

      {/* Mobile drawer */}
      {drawer && (
        <div className="fixed inset-0 z-[60] lg:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setDrawer(false)} />
          <aside className="fade-up absolute inset-y-0 left-0 flex w-[86%] max-w-sm flex-col bg-white">
            <div className="flex items-center justify-between border-b p-4">
              <Image src="/logo.png" alt="YouStaCart" width={772} height={301} className="h-9 w-auto" />
              <button aria-label="Close menu" onClick={() => setDrawer(false)}><X /></button>
            </div>
            <div className="flex-1 overflow-y-auto">
              <div className="grid grid-cols-2 gap-2 p-4">
                {NAV.map((n) => (
                  <Link key={n.href} href={n.href} className="rounded-lg bg-brand-50 px-3 py-2 text-sm font-semibold text-ink">{n.label}</Link>
                ))}
              </div>
              <p className="px-4 pb-1 text-xs font-bold uppercase tracking-wider text-slate-400">Shop by Category</p>
              <MobileTree />
              <div className="space-y-1 border-t p-4 text-sm">
                <Link href="/account" className="block py-1.5">👤 My Account</Link>
                <Link href="/track-order" className="block py-1.5">🚚 Track Order</Link>
                <Link href="/contact" className="block py-1.5">📞 Help & Contact</Link>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Mobile bottom nav */}
      <nav className="fixed inset-x-0 bottom-0 z-50 grid grid-cols-5 border-t bg-white py-1.5 text-[11px] text-slate-600 shadow-[0_-4px_16px_rgba(0,0,0,.06)] lg:hidden">
        {[
          { href: "/", icon: Home, label: "Home" },
          { href: "/categories", icon: LayoutGrid, label: "Categories" },
          { href: "/cart", icon: ShoppingCart, label: "Cart", n: cartCount },
          { href: "/wishlist", icon: Heart, label: "Wishlist", n: wishlist.length },
          { href: "/account", icon: User, label: "Account" },
        ].map((t) => (
          <Link key={t.href} href={t.href} className={`flex flex-col items-center gap-0.5 ${path === t.href ? "text-brand-600" : ""}`}>
            <span className="relative"><t.icon size={21} />{t.n ? <Badge n={t.n} /> : null}</span>
            {t.label}
          </Link>
        ))}
      </nav>
    </>
  );
}

function MobileTree() {
  const [open, setOpen] = useState<string | null>(null);
  const [openSub, setOpenSub] = useState<string | null>(null);
  return (
    <ul className="pb-2">
      {categories.map((c) => (
        <li key={c.slug} className="border-b border-slate-100">
          <div className="flex items-center">
            <Link href={`/category/${c.slug}`} className="flex flex-1 items-center gap-3 px-4 py-3 text-sm font-medium">
              <span>{c.emoji}</span>{c.name}
            </Link>
            <button aria-label={`Expand ${c.name}`} className="px-4 py-3" onClick={() => setOpen(open === c.slug ? null : c.slug)}>
              {open === c.slug ? <Minus size={16} /> : <Plus size={16} />}
            </button>
          </div>
          {open === c.slug && (
            <ul className="bg-slate-50">
              {c.children.map((sb) => {
                const key = c.slug + sb.slug;
                return (
                  <li key={key}>
                    <div className="flex items-center">
                      <Link href={`/category/${c.slug}/${sb.slug}`} className="flex-1 py-2.5 pl-10 text-sm font-semibold text-ink">{sb.name}</Link>
                      <button aria-label={`Expand ${sb.name}`} className="px-4 py-2.5" onClick={() => setOpenSub(openSub === key ? null : key)}>
                        {openSub === key ? <Minus size={14} /> : <Plus size={14} />}
                      </button>
                    </div>
                    {openSub === key && (
                      <ul className="pb-2">
                        {sb.children.map((l) => (
                          <li key={l.slug}><Link href={`/category/${c.slug}/${sb.slug}/${l.slug}`} className="block py-2 pl-14 text-sm text-slate-600">{l.emoji} {l.name}</Link></li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
}
