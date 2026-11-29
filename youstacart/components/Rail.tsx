"use client";

import { useRef } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

/** Horizontal scroll-snap carousel with arrow buttons. Children should be fixed-width items. */
export default function Rail({ children, item = "w-[46%] sm:w-[31%] md:w-[23.5%] lg:w-[18.8%]" }: { children: React.ReactNode[]; item?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const go = (d: number) => ref.current?.scrollBy({ left: d * ref.current.clientWidth * 0.8, behavior: "smooth" });
  return (
    <div className="relative min-w-0">
      <div ref={ref} className="no-scrollbar flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-smooth pb-1">
        {children.map((c, i) => (
          <div key={i} className={`shrink-0 snap-start ${item}`}>{c}</div>
        ))}
      </div>
      <button aria-label="Scroll left" onClick={() => go(-1)} className="absolute -left-3 top-1/2 hidden h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-ink text-white shadow-lg hover:bg-brand md:grid"><ChevronLeft size={20} /></button>
      <button aria-label="Scroll right" onClick={() => go(1)} className="absolute -right-3 top-1/2 hidden h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-ink text-white shadow-lg hover:bg-brand md:grid"><ChevronRight size={20} /></button>
    </div>
  );
}
