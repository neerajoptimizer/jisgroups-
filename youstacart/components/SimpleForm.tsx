"use client";
import { useState } from "react";

/** Generic demo form: shows a success panel on submit. */
export default function SimpleForm({ children, success, button }: { children: React.ReactNode; success: string; button: string }) {
  const [done, setDone] = useState(false);
  if (done)
    return (
      <div className="fade-up rounded-xl bg-brand-50 p-8 text-center">
        <p className="text-5xl">✅</p>
        <p className="mt-3 font-semibold text-ink">{success}</p>
      </div>
    );
  return (
    <form onSubmit={(e) => { e.preventDefault(); setDone(true); }} className="grid gap-3 sm:grid-cols-2">
      {children}
      <button className="btn btn-primary sm:col-span-2">{button}</button>
    </form>
  );
}
