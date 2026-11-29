import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { brands, getBrand, products } from "@/lib/data";
import ProductListing from "@/components/ProductListing";
import { Breadcrumbs } from "@/components/ui";

type P = { params: Promise<{ slug: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => brands.map((b) => ({ slug: b.slug }));
export async function generateMetadata({ params }: P): Promise<Metadata> {
  const b = getBrand((await params).slug);
  return b ? { title: `${b.name} Products`, description: `Shop genuine ${b.name} products on YouStaCart.` } : {};
}

export default async function BrandPage({ params }: P) {
  const b = getBrand((await params).slug);
  if (!b) notFound();
  const items = products.filter((p) => p.brand === b.slug);
  return (
    <div className="container-x pb-6">
      <Breadcrumbs items={[{ label: "Brands", href: "/brands" }, { label: b.name }]} />
      <div className="card mb-5 flex items-center gap-5 p-6">
        <span className="grid h-20 w-20 place-items-center rounded-full bg-brand-50 text-4xl">{b.emoji}</span>
        <div><h1 className="text-2xl font-bold text-ink">{b.name}</h1><p className="text-sm text-slate-500">{items.length} genuine products · Official brand partner</p></div>
      </div>
      <ProductListing items={items} />
    </div>
  );
}
