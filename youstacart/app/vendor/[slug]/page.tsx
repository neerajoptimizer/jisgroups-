import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BadgeCheck, Calendar, MapPin, Star } from "lucide-react";
import { getVendor, products, vendors } from "@/lib/data";
import ProductListing from "@/components/ProductListing";
import { Breadcrumbs } from "@/components/ui";

type P = { params: Promise<{ slug: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => vendors.map((v) => ({ slug: v.slug }));
export async function generateMetadata({ params }: P): Promise<Metadata> {
  const v = getVendor((await params).slug);
  return v ? { title: `${v.name} Store`, description: `${v.tagline}. Shop ${v.name} on YouStaCart.` } : {};
}

export default async function VendorPage({ params }: P) {
  const v = getVendor((await params).slug);
  if (!v) notFound();
  const items = products.filter((p) => p.vendor === v.slug);
  return (
    <div className="container-x pb-6">
      <Breadcrumbs items={[{ label: "Vendors", href: "/vendors" }, { label: v.name }]} />
      <div className="card mb-6 overflow-hidden">
        <div className="relative h-36 md:h-48" style={{ background: `linear-gradient(120deg, ${v.color}, ${v.color}aa)` }}>
          <p className="absolute right-6 top-6 hidden max-w-sm text-right text-2xl font-bold text-white md:block">{v.tagline}</p>
        </div>
        <div className="flex flex-col gap-4 p-5 md:flex-row md:items-end">
          <span className="-mt-16 grid h-24 w-24 place-items-center rounded-2xl border-4 border-white bg-white text-5xl shadow-lg">{v.emoji}</span>
          <div className="flex-1">
            <h1 className="flex items-center gap-2 text-2xl font-bold text-ink">{v.name} {v.verified && <BadgeCheck className="fill-brand text-white" />}</h1>
            <div className="mt-1 flex flex-wrap gap-4 text-sm text-slate-500">
              <span className="flex items-center gap-1"><Star size={14} className="fill-amber-400 text-amber-400" /> {v.rating} ({v.reviews.toLocaleString("en-IN")} ratings)</span>
              <span className="flex items-center gap-1"><MapPin size={14} /> {v.city}</span>
              <span className="flex items-center gap-1"><Calendar size={14} /> Selling since {v.since}</span>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center text-xs">
            <div className="rounded-lg bg-brand-50 px-4 py-2"><b className="block text-lg text-ink">{items.length}</b>Products</div>
            <div className="rounded-lg bg-brand-50 px-4 py-2"><b className="block text-lg text-ink">98%</b>On-time</div>
            <div className="rounded-lg bg-brand-50 px-4 py-2"><b className="block text-lg text-ink">24h</b>Response</div>
          </div>
        </div>
      </div>
      <ProductListing items={items} />
    </div>
  );
}
