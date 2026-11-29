"use client";
import { useState } from "react";
import { useStore } from "@/lib/store";

export default function Newsletter() {
  const [email, setEmail] = useState("");
  const { notify } = useStore();
  return (
    <form
      onSubmit={(e) => { e.preventDefault(); if (!email) return; notify("Thanks for subscribing!"); setEmail(""); }}
      className="flex overflow-hidden rounded-xl bg-white"
    >
      <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Your email address" className="min-w-0 flex-1 px-4 py-3 text-sm text-slate-800 outline-none" />
      <button className="bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-600">Subscribe</button>
    </form>
  );
}
