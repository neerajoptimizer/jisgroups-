"use client";

import { useEffect, useState } from "react";

/** Counts down to the end of the current day (resets daily) so the flash sale always looks live. */
export default function Countdown({ dark = true }: { dark?: boolean }) {
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => {
      const now = new Date();
      const end = new Date(now);
      end.setHours(23, 59, 59, 999);
      setLeft(end.getTime() - now.getTime());
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, []);
  const v = left ?? 0;
  const parts = [
    [Math.floor(v / 3.6e6), "Hours"],
    [Math.floor((v % 3.6e6) / 6e4), "Minutes"],
    [Math.floor((v % 6e4) / 1000), "Seconds"],
  ] as const;
  return (
    <div className="flex items-center gap-2">
      {parts.map(([n, l], i) => (
        <div key={l} className="flex items-center gap-2">
          <div className={`min-w-14 rounded-lg px-2 py-2 text-center ${dark ? "bg-white/15 text-white" : "bg-ink text-white"}`}>
            <p className="text-xl font-bold tabular-nums md:text-2xl">{left === null ? "--" : String(n).padStart(2, "0")}</p>
            <p className="text-[10px] uppercase tracking-wide opacity-80">{l}</p>
          </div>
          {i < 2 && <span className={`text-xl font-bold ${dark ? "text-white" : "text-ink"}`}>:</span>}
        </div>
      ))}
    </div>
  );
}
