import Link from "next/link";
import { Flame, Trophy, Award, Zap, Info, Headphones, HelpCircle, Truck } from "lucide-react";
import { brands, byTag, categories, inr, products, productUrl, vendors } from "@/lib/data";
import CategoryMenu from "@/components/CategoryMenu";
import HeroSlider from "@/components/HeroSlider";
import Countdown from "@/components/Countdown";
import Rail from "@/components/Rail";
import ProductCard from "@/components/ProductCard";
import VendorCard from "@/components/VendorCard";
import { Features } from "@/components/Footer";
import { ProductImage, SectionHead } from "@/components/ui";

export default function Home() {
  const flash = byTag("flash").slice(0, 10);
  const featured = byTag("featured").slice(0, 12);
  const clearance = [...byTag("clearance")].sort((a, b) => b.discount - a.discount).slice(0, 10);
  const featuredDeal = [...products].sort((a, b) => b.mrp - b.price - (a.mrp - a.price)).slice(0, 4);
  const latest = byTag("new").slice(-8).reverse();
  const newArrivals = byTag("new").slice(0, 4);
  const best = [...products].sort((a, b) => b.sold - a.sold).slice(0, 6);
  const top = [...products].sort((a, b) => b.rating - a.rating || b.reviews - a.reviews).slice(0, 6);
  const dotd = [...products].filter((p) => p.cat === "womens-fashion").sort((a, b) => b.price - a.price)[0];

  return (
    <div className="space-y-6 pb-4 md:space-y-8">
      {/* HERO */}
      <section className="container-x mt-4 grid gap-4 lg:grid-cols-[256px_1fr] xl:grid-cols-[256px_1fr_260px]">
        <aside className="card hidden lg:block"><CategoryMenu /></aside>
        <HeroSlider />
        <div className="hidden grid-rows-2 gap-4 xl:grid">
          <Link href="/category/beauty-and-health" className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-pink-100 to-rose-200 p-5">
            <p className="text-xs font-bold uppercase text-rose-700">Beauty Week</p>
            <p className="mt-1 text-xl font-bold text-ink">Glow up<br />from ₹199</p>
            <span className="absolute -bottom-2 right-2 text-7xl">💄</span>
          </Link>
          <Link href="/category/grocery" className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-lime-100 to-green-200 p-5">
            <p className="text-xs font-bold uppercase text-green-700">Daily Fresh</p>
            <p className="mt-1 text-xl font-bold text-ink">Grocery<br />Upto 30% OFF</p>
            <span className="absolute -bottom-2 right-2 text-7xl">🛒</span>
          </Link>
        </div>
      </section>

      {/* CATEGORY CIRCLES */}
      <section className="container-x">
        <div className="card p-4 md:p-6">
          <SectionHead title="Shop by Categories" href="/categories" />
          <div className="no-scrollbar flex gap-4 overflow-x-auto md:grid md:grid-cols-8">
            {categories.map((c) => (
              <Link key={c.slug} href={`/category/${c.slug}`} className="group flex w-20 shrink-0 flex-col items-center gap-2 text-center md:w-auto">
                <span className="grid h-16 w-16 place-items-center rounded-full text-3xl ring-2 ring-transparent transition group-hover:ring-brand md:h-20 md:w-20 md:text-4xl" style={{ background: `hsl(${c.hue} 70% 93%)` }}>{c.emoji}</span>
                <span className="text-xs font-medium text-slate-700 group-hover:text-brand-600 md:text-sm">{c.name}</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* FLASH DEAL */}
      <section className="container-x">
        <div className="rounded-2xl bg-gradient-to-r from-brand-50 to-[#e6f3f1] p-4 md:p-6">
          <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
            <div className="flex flex-col justify-center rounded-2xl bg-ink p-6 text-white">
              <p className="flex items-center gap-2 text-2xl font-extrabold"><Zap className="fill-accent text-accent" /> FLASH DEAL</p>
              <p className="mb-4 mt-1 text-sm text-white/75">Hurry up! The offer is limited. Grab while it lasts.</p>
              <Countdown />
              <Link href="/deals" className="btn btn-accent mt-5 w-full">View All Deals</Link>
            </div>
            <Rail item="w-[46%] sm:w-[31%] md:w-[23.5%]">{flash.map((p) => <ProductCard key={p.id} p={p} />)}</Rail>
          </div>
        </div>
      </section>

      {/* FEATURED PRODUCTS */}
      <section className="container-x">
        <div className="card p-4 md:p-6">
          <SectionHead title="Featured Products" href="/products?tag=featured" />
          <Rail>{featured.map((p) => <ProductCard key={p.id} p={p} />)}</Rail>
        </div>
      </section>

      {/* FEATURED DEAL */}
      <section className="container-x">
        <div className="rounded-2xl bg-[#e8f4ff] p-4 md:p-6">
          <SectionHead title="Featured Deal" sub="See the latest deals and exciting new offers!" href="/deals" />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {featuredDeal.map((p) => <ProductCard key={p.id} p={p} variant="row" />)}
          </div>
        </div>
      </section>

      {/* CLEARANCE */}
      <section className="container-x">
        <div className="card p-4 md:p-6">
          <SectionHead title="" href="/products?tag=clearance" icon={<span className="rounded-r-full bg-accent px-4 py-1 text-sm font-extrabold uppercase tracking-wide text-white">🔥 Clearance Sale</span>} />
          <Rail>{clearance.map((p) => <ProductCard key={p.id} p={p} variant="save" />)}</Rail>
        </div>
      </section>

      {/* BIG BANNER */}
      <section className="container-x">
        <Link href="/category/electronics/audio" className="relative grid overflow-hidden rounded-2xl bg-gradient-to-r from-ink to-[#14636f] p-8 text-white md:grid-cols-2 md:p-14">
          <div className="absolute -left-10 -top-10 h-48 w-48 rounded-full bg-white/5" />
          <div className="relative">
            <p className="text-3xl font-bold leading-tight md:text-5xl">Dive Into A World Of<br /><span className="text-brand">Crystal Clear Sound</span></p>
            <p className="mt-3 text-white/70">Headphones, earbuds & speakers — up to 50% off.</p>
            <span className="btn btn-primary mt-6">BUY NOW</span>
          </div>
          <div className="relative hidden place-items-center md:grid">
            <div className="absolute h-72 w-72 rounded-full bg-brand/25" />
            <span className="relative text-[180px] drop-shadow-2xl">🎧</span>
          </div>
        </Link>
      </section>

      {/* TOP SELLERS */}
      <section className="container-x">
        <div className="card p-4 md:p-6">
          <SectionHead title="Top Sellers" href="/vendors" />
          <Rail item="w-[78%] sm:w-[46%] md:w-[31%] lg:w-[24%]">{vendors.map((v) => <VendorCard key={v.slug} v={v} />)}</Rail>
        </div>
      </section>

      {/* DEAL OF DAY + LATEST */}
      <section className="container-x grid gap-4 lg:grid-cols-[300px_1fr]">
        <div className="card overflow-hidden">
          <div className="flex items-center gap-3 border-b bg-brand-50 p-4">
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-brand text-white"><Flame size={18} /></span>
            <div><p className="text-sm font-bold uppercase text-ink">Deal of the Day</p><p className="text-xs text-slate-500">Limited stock only</p></div>
          </div>
          <div className="p-4">
            <Link href={productUrl(dotd)} className="group relative block overflow-hidden rounded-xl">
              <span className="absolute left-2 top-2 z-10 rounded bg-ink px-2 py-0.5 text-xs font-bold text-white">-{dotd.discount}%</span>
              <ProductImage emoji={dotd.emoji} hue={dotd.hue} />
            </Link>
            <p className="mt-3 text-center font-semibold text-ink">{dotd.name}</p>
            <p className="mt-1 text-center"><span className="text-2xl font-bold text-ink">{inr(dotd.price)}</span> <span className="text-sm text-slate-400 line-through">{inr(dotd.mrp)}</span></p>
            <div className="mt-3 space-y-1 rounded-lg bg-slate-50 p-3 text-sm">
              <p className="flex justify-between"><span className="text-slate-500">You save</span><b className="text-brand-600">{inr(dotd.mrp - dotd.price)}</b></p>
              <p className="flex justify-between"><span className="text-slate-500">Availability</span><b className="text-brand-600">In Stock</b></p>
            </div>
            <Link href={productUrl(dotd)} className="btn btn-primary mt-4 w-full">Grab This Deal</Link>
          </div>
        </div>
        <div>
          <SectionHead title="Latest Products" href="/products?sort=new" />
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{latest.map((p) => <ProductCard key={p.id} p={p} />)}</div>
        </div>
      </section>

      {/* NEW ARRIVALS */}
      <section className="container-x">
        <SectionHead title="New Arrivals" href="/products?tag=new" />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{newArrivals.map((p) => <ProductCard key={p.id} p={p} variant="row" />)}</div>
      </section>

      {/* BEST + TOP */}
      <section className="container-x grid gap-4 lg:grid-cols-2">
        {[
          { t: "Best Sellings", icon: <Trophy className="text-amber-500" size={20} />, list: best, href: "/products?sort=popular" },
          { t: "Top Rated", icon: <Award className="text-accent" size={20} />, list: top, href: "/products?sort=rating" },
        ].map((b) => (
          <div key={b.t} className="card p-4 md:p-6">
            <SectionHead title={b.t} icon={b.icon} href={b.href} />
            <div className="grid gap-3 sm:grid-cols-2">{b.list.map((p) => <ProductCard key={p.id} p={p} variant="row" />)}</div>
          </div>
        ))}
      </section>

      {/* TWO BANNERS */}
      <section className="container-x grid gap-4 md:grid-cols-2">
        <Link href="/category/electronics/audio/earbuds" className="relative flex min-h-44 items-center overflow-hidden rounded-2xl bg-[#ead9cc] p-8">
          <div className="relative z-10"><p className="text-2xl font-bold text-[#6b4a2f]">Elevate Your<br />Audio Experience</p><span className="btn mt-4 bg-[#9b6b43] text-sm text-white">Explore Now</span></div>
          <span className="absolute -right-2 bottom-0 text-[120px]">🎵</span>
        </Link>
        <Link href="/category/kids-and-toys" className="relative flex min-h-44 items-center overflow-hidden rounded-2xl bg-sky-200 p-8">
          <div className="relative z-10"><p className="text-2xl font-bold text-sky-900">Cozy Comfort for<br />Little Ones!</p><span className="btn mt-4 bg-white text-sm text-sky-800">Shop Baby Essentials</span></div>
          <span className="absolute -right-2 bottom-0 text-[120px]">🧸</span>
        </Link>
      </section>

      {/* BRANDS */}
      <section className="container-x">
        <SectionHead title="Top Brands" href="/brands" />
        <div className="no-scrollbar flex gap-4 overflow-x-auto pb-1">
          {brands.map((b) => (
            <Link key={b.slug} href={`/brand/${b.slug}`} className="group flex w-24 shrink-0 flex-col items-center gap-1.5">
              <span className="grid h-20 w-20 place-items-center rounded-full border border-slate-200 bg-white text-3xl shadow-sm transition group-hover:border-brand">{b.emoji}</span>
              <span className="text-xs font-bold uppercase tracking-wide text-ink">{b.name}</span>
            </Link>
          ))}
        </div>
      </section>

      {/* CATEGORY RAILS */}
      {categories.map((c) => (
        <section key={c.slug} className="container-x">
          <div className="card p-4 md:p-6">
            <SectionHead title={c.name.toUpperCase()} href={`/category/${c.slug}`} icon={<span>{c.emoji}</span>} />
            <div className="no-scrollbar mb-4 flex gap-2 overflow-x-auto">
              {c.children.map((sb) => (
                <Link key={sb.slug} href={`/category/${c.slug}/${sb.slug}`} className="shrink-0 rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600 hover:bg-brand-50 hover:text-brand-600">{sb.name}</Link>
              ))}
            </div>
            <Rail>{products.filter((p) => p.cat === c.slug && p.tags.length > 0).slice(0, 10).map((p) => <ProductCard key={p.id} p={p} />)}</Rail>
          </div>
        </section>
      ))}

      <Features />

      <section className="container-x grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          { icon: Info, t: "About Us", d: "Know about our company", h: "/about" },
          { icon: Headphones, t: "Contact Us", d: "We are here to help", h: "/contact" },
          { icon: HelpCircle, t: "FAQ", d: "Get all answers", h: "/faq" },
          { icon: Truck, t: "Track Order", d: "Where is my parcel?", h: "/track-order" },
        ].map((x) => (
          <Link key={x.t} href={x.h} className="card flex flex-col items-center p-5 text-center transition hover:shadow-md">
            <x.icon className="text-brand-600" size={28} />
            <p className="mt-2 font-semibold text-ink">{x.t}</p>
            <p className="text-xs text-slate-500">{x.d}</p>
          </Link>
        ))}
      </section>
    </div>
  );
}
