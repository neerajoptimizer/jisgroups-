import type { Metadata } from "next";
import Link from "next/link";
import { PageHero } from "@/components/ui";
import { Features } from "@/components/Footer";

export const metadata: Metadata = { title: "About Us", description: "About YouStaCart — India's trusted multi-vendor marketplace." };

export default function About() {
  return (
    <>
      <PageHero title="About YouStaCart" sub="Bringing India's best sellers and shoppers together — one cart at a time." />
      <div className="container-x grid items-center gap-8 py-10 md:grid-cols-2">
        <div className="prose-ysc">
          <h2>Our Story</h2>
          <p>YouStaCart started with a simple idea: every local seller deserves a storefront that reaches the whole country, and every shopper deserves genuine products at fair prices. Today we connect thousands of verified vendors with customers across 19,000+ pin codes.</p>
          <h2>Our Mission</h2>
          <p>To make online shopping simple, safe and rewarding — with transparent pricing, fast delivery, easy returns and a marketplace where small businesses can grow.</p>
          <Link href="/sell" className="btn btn-primary mt-4">Become a Seller</Link>
        </div>
        <div className="grid grid-cols-2 gap-4">
          {[["2M+", "Happy customers"], ["10K+", "Verified sellers"], ["5L+", "Products"], ["4.6★", "Average rating"]].map(([a, b]) => (
            <div key={b} className="card p-6 text-center"><p className="text-3xl font-bold text-brand-600">{a}</p><p className="text-sm text-slate-500">{b}</p></div>
          ))}
        </div>
      </div>
      <Features />
    </>
  );
}
