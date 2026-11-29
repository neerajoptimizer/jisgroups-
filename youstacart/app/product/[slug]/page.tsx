import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getBrand, getCategory, getProduct, getVendor, inr, leafName, products, SITE } from "@/lib/data";
import ProductDetail from "@/components/ProductDetail";
import ProductCard from "@/components/ProductCard";
import Rail from "@/components/Rail";
import { Breadcrumbs, SectionHead } from "@/components/ui";

type P = { params: Promise<{ slug: string }> };

export const dynamicParams = false;
export function generateStaticParams() {
  return products.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const p = getProduct((await params).slug);
  if (!p) return {};
  return { title: `${p.name} — ${inr(p.price)}`, description: `Buy ${p.name} online at ${inr(p.price)} (${p.discount}% off). ${p.description.slice(0, 120)}` };
}

export default async function ProductPage({ params }: P) {
  const p = getProduct((await params).slug);
  if (!p) notFound();
  const cat = getCategory(p.cat)!;
  const sub = cat.children.find((s) => s.slug === p.sub)!;
  const vendor = getVendor(p.vendor)!;
  const brand = getBrand(p.brand)!;
  const lname = leafName(p);
  const related = [...products.filter((x) => x.leaf === p.leaf && x.id !== p.id), ...products.filter((x) => x.sub === p.sub && x.leaf !== p.leaf)].slice(0, 10);
  const fromVendor = products.filter((x) => x.vendor === p.vendor && x.id !== p.id).slice(0, 10);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: p.name,
    sku: `YSC-${p.id}`,
    brand: { "@type": "Brand", name: brand.name },
    aggregateRating: { "@type": "AggregateRating", ratingValue: p.rating, reviewCount: p.reviews },
    offers: { "@type": "Offer", priceCurrency: "INR", price: p.price, availability: p.stock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock", url: `${SITE.url}/product/${p.slug}`, seller: { "@type": "Organization", name: vendor.name } },
  };

  return (
    <div className="container-x pb-6">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <Breadcrumbs items={[{ label: cat.name, href: `/category/${cat.slug}` }, { label: sub.name, href: `/category/${cat.slug}/${sub.slug}` }, { label: lname, href: `/category/${cat.slug}/${sub.slug}/${p.leaf}` }, { label: p.name }]} />
      <ProductDetail p={p} vendor={vendor} brand={brand} leafName={lname} vendorCount={products.filter((x) => x.vendor === vendor.slug).length} />
      <section className="mt-8">
        <SectionHead title="Similar Products" href={`/category/${cat.slug}/${sub.slug}`} />
        <Rail>{related.map((x) => <ProductCard key={x.id} p={x} />)}</Rail>
      </section>
      <section className="mt-8">
        <SectionHead title={`More from ${vendor.name}`} href={`/vendor/${vendor.slug}`} />
        <Rail>{fromVendor.map((x) => <ProductCard key={x.id} p={x} />)}</Rail>
      </section>
    </div>
  );
}
