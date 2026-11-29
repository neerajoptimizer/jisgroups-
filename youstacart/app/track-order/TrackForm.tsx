"use client";
import { useState } from "react";
import { Check } from "lucide-react";

const STEPS = ["Order Placed", "Packed by Seller", "Shipped", "Out for Delivery", "Delivered"];

export default function TrackForm({ initial }: { initial: string }) {
  const [id, setId] = useState(initial);
  const [shown, setShown] = useState(initial);
  const step = shown ? (shown.split("").reduce((a, c) => a + c.charCodeAt(0), 0) % 3) + 1 : 0;
  return (
    <div className="mx-auto max-w-2xl">
      <form onSubmit={(e) => { e.preventDefault(); setShown(id.trim()); }} className="card grid gap-3 p-5 sm:grid-cols-[1fr_1fr_auto]">
        <input required className="input" placeholder="Order ID (e.g. YSC12345678)" value={id} onChange={(e) => setId(e.target.value)} />
        <input className="input" placeholder="Mobile number" inputMode="numeric" />
        <button className="btn btn-primary">Track</button>
      </form>
      {shown && (
        <div className="card fade-up mt-5 p-6">
          <p className="text-sm text-slate-500">Order <b className="font-mono text-ink">{shown}</b></p>
          <p className="mb-6 font-semibold text-brand-600">Current status: {STEPS[step]}</p>
          <ol className="relative space-y-6 border-l-2 border-slate-200 pl-6">
            {STEPS.map((s, i) => (
              <li key={s} className="relative">
                <span className={`absolute -left-[35px] grid h-6 w-6 place-items-center rounded-full ${i <= step ? "bg-brand text-white" : "bg-slate-200"}`}>{i <= step && <Check size={14} />}</span>
                <p className={`font-semibold ${i <= step ? "text-ink" : "text-slate-400"}`}>{s}</p>
                <p className="text-xs text-slate-400">{i <= step ? "Completed" : "Pending"}</p>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
