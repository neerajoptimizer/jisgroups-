"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

const SLIDES = [
  { kicker: "Hot Deals on Cool Gadgets!", big: "40% OFF", sub: "Smartphones, earbuds, laptops & more", cta: "Shop Electronics", href: "/category/electronics", emojis: ["📱", "🎧", "⌚"], bg: "linear-gradient(120deg,#e9f7ec 0%,#d3efd9 60%,#bfe6c7 100%)", accent: "#ff7a1a" },
  { kicker: "Festive Fashion Edit", big: "Flat 50% OFF", sub: "Sarees, kurtis, lehengas & ethnic picks", cta: "Shop Women", href: "/category/womens-fashion", emojis: ["🥻", "👗", "👜"], bg: "linear-gradient(120deg,#fff1f5 0%,#ffe0ea 60%,#ffd0de 100%)", accent: "#db2777" },
  { kicker: "Upgrade Your Kitchen", big: "Starting ₹399", sub: "Air fryers, mixers, cookware & décor", cta: "Shop Home", href: "/category/home-and-kitchen", emojis: ["🍟", "🍳", "🪴"], bg: "linear-gradient(120deg,#fff6ec 0%,#ffe9d2 60%,#ffdcb8 100%)", accent: "#c2410c" },
];

export default function HeroSlider() {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((v) => (v + 1) % SLIDES.length), 5000);
    return () => clearInterval(t);
  }, []);
  const s = SLIDES[i];
  return (
    <div className="relative h-full min-h-[240px] overflow-hidden rounded-2xl md:min-h-[380px]" style={{ background: s.bg }}>
      <div key={i} className="fade-up grid h-full grid-cols-5 items-center gap-2 p-6 md:p-12">
        <div className="col-span-3">
          <p className="text-base font-bold text-ink md:text-3xl">{s.kicker}</p>
          <p className="mt-1 text-3xl font-extrabold md:mt-2 md:text-6xl" style={{ color: s.accent }}>{s.big}</p>
          <p className="mt-2 text-sm text-slate-600 md:text-lg">{s.sub}</p>
          <Link href={s.href} className="btn btn-dark mt-4 text-sm md:mt-7 md:text-base">{s.cta} →</Link>
        </div>
        <div className="relative col-span-2 h-full min-h-[160px]">
          <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-[90px] drop-shadow-2xl md:text-[190px]">{s.emojis[0]}</span>
          <span className="absolute right-0 top-2 rotate-12 text-[44px] drop-shadow-xl md:text-[90px]">{s.emojis[1]}</span>
          <span className="absolute bottom-2 left-0 -rotate-12 text-[44px] drop-shadow-xl md:text-[80px]">{s.emojis[2]}</span>
        </div>
      </div>
      <button aria-label="Previous slide" onClick={() => setI((i + SLIDES.length - 1) % SLIDES.length)} className="absolute left-2 top-1/2 hidden h-9 w-9 -translate-y-1/2 place-items-center rounded-full bg-white/80 shadow md:grid"><ChevronLeft size={18} /></button>
      <button aria-label="Next slide" onClick={() => setI((i + 1) % SLIDES.length)} className="absolute right-2 top-1/2 hidden h-9 w-9 -translate-y-1/2 place-items-center rounded-full bg-white/80 shadow md:grid"><ChevronRight size={18} /></button>
      <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-1.5">
        {SLIDES.map((_, k) => (
          <button key={k} aria-label={`Slide ${k + 1}`} onClick={() => setI(k)} className={`h-2 rounded-full transition-all ${k === i ? "w-6 bg-ink" : "w-2 bg-ink/30"}`} />
        ))}
      </div>
    </div>
  );
}
