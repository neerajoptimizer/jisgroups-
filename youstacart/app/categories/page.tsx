import Link from "next/link";
import type { Metadata } from "next";
import { categories, products } from "@/lib/data";
import { Breadcrumbs } from "@/components/ui";

export const metadata: Metadata = { title: "All Categories", description: "Browse every category, sub category and sub sub category on YouStaCart." };

export default function CategoriesPage() {
  return (
    <div className="container-x pb-6">
      <Breadcrumbs items={[{ label: "All Categories" }]} />
      <h1 className="mb-5 text-2xl font-bold text-ink md:text-3xl">All Categories</h1>
      <div className="grid gap-5 md:grid-cols-2">
        {categories.map((c) => (
          <div key={c.slug} className="card overflow-hidden">
            <Link href={`/category/${c.slug}`} className="flex items-center gap-4 p-5" style={{ background: `hsl(${c.hue} 70% 95%)` }}>
              <span className="text-5xl">{c.emoji}</span>
              <div>
                <h2 className="text-lg font-bold text-ink hover:text-brand-600">{c.name}</h2>
                <p className="text-sm text-slate-500">{products.filter((p) => p.cat === c.slug).length} products · {c.children.length} sub categories</p>
              </div>
            </Link>
            <div className="grid gap-4 p-5 sm:grid-cols-3">
              {c.children.map((sb) => (
                <div key={sb.slug}>
                  <Link href={`/category/${c.slug}/${sb.slug}`} className="text-sm font-bold text-ink hover:text-brand-600">{sb.name}</Link>
                  <ul className="mt-1.5 space-y-1">
                    {sb.children.map((l) => (
                      <li key={l.slug}><Link href={`/category/${c.slug}/${sb.slug}/${l.slug}`} className="text-sm text-slate-600 hover:text-brand-600">{l.emoji} {l.name}</Link></li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
