import Link from "next/link";
import type { Metadata } from "next";
import { brands, products } from "@/lib/data";
import { PageHero } from "@/components/ui";

export const metadata: Metadata = { title: "All Brands", description: "Shop top brands on YouStaCart." };

export default function BrandsPage() {
  return (
    <>
      <PageHero title="Top Brands" sub="Genuine products from the brands you love." />
      <div className="container-x grid grid-cols-2 gap-4 py-8 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
        {brands.map((b) => (
          <Link key={b.slug} href={`/brand/${b.slug}`} className="card group flex flex-col items-center p-5 transition hover:border-brand hover:shadow-md">
            <span className="grid h-20 w-20 place-items-center rounded-full bg-brand-50 text-4xl transition group-hover:scale-105">{b.emoji}</span>
            <p className="mt-3 font-bold text-ink">{b.name}</p>
            <p className="text-xs text-slate-500">{products.filter((p) => p.brand === b.slug).length} products</p>
          </Link>
        ))}
      </div>
    </>
  );
}
