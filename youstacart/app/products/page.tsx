import type { Metadata } from "next";
import { brands, categories, getCategory, products, type Product } from "@/lib/data";
import ProductListing from "@/components/ProductListing";
import { Breadcrumbs } from "@/components/ui";

export const metadata: Metadata = { title: "All Products", description: "Search and shop all products on YouStaCart." };

type SP = { searchParams: Promise<{ q?: string; cat?: string; tag?: string; sort?: string }> };

const TAG_TITLES: Record<string, string> = { featured: "Featured Products", new: "New Arrivals", clearance: "Clearance Sale", flash: "Flash Deals", best: "Best Sellers", top: "Top Rated" };

export default async function ProductsPage({ searchParams }: SP) {
  const { q = "", cat = "", tag = "", sort = "relevance" } = await searchParams;
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  let items: Product[] = products;
  if (cat) items = items.filter((p) => p.cat === cat);
  if (tag) items = items.filter((p) => p.tags.includes(tag as Product["tags"][number]));
  if (terms.length) {
    items = items.filter((p) => {
      const c = getCategory(p.cat)!;
      const hay = [p.name, p.leaf, p.sub, c.name, brands.find((b) => b.slug === p.brand)?.name].join(" ").toLowerCase();
      return terms.every((t) => hay.includes(t));
    });
  }
  const title = q ? `Results for “${q}”` : TAG_TITLES[tag] ?? (cat ? categories.find((c) => c.slug === cat)?.name : "All Products");

  return (
    <div className="container-x pb-6">
      <Breadcrumbs items={[{ label: title ?? "Products" }]} />
      <h1 className="mb-4 text-2xl font-bold text-ink">{title}</h1>
      <ProductListing key={`${q}|${cat}|${tag}|${sort}`} items={items} initialSort={sort} />
    </div>
  );
}
