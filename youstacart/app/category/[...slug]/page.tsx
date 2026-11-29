import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { allCategoryPaths, categories, resolveCategoryPath } from "@/lib/data";
import ProductListing from "@/components/ProductListing";
import { Breadcrumbs } from "@/components/ui";

type P = { params: Promise<{ slug: string[] }> };

export const dynamicParams = false;
export function generateStaticParams() {
  return allCategoryPaths().map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const r = resolveCategoryPath((await params).slug);
  if (!r) return {};
  const name = r.leaf?.name ?? r.sub?.name ?? r.cat.name;
  return { title: `${name} — Buy Online`, description: `Shop ${name} online at the best prices on YouStaCart. ${r.products.length}+ products from verified sellers with fast delivery and easy returns.` };
}

export default async function CategoryPage({ params }: P) {
  const path = (await params).slug;
  const r = resolveCategoryPath(path);
  if (!r) notFound();
  const { cat, sub, leaf, products } = r;
  const title = leaf?.name ?? sub?.name ?? cat.name;
  const crumbs = [
    { label: "Categories", href: "/categories" },
    { label: cat.name, href: leaf || sub ? `/category/${cat.slug}` : undefined },
    ...(sub ? [{ label: sub.name, href: leaf ? `/category/${cat.slug}/${sub.slug}` : undefined }] : []),
    ...(leaf ? [{ label: leaf.name }] : []),
  ];

  // Children to show as tiles: subs for level 1, leaves for level 2
  const tiles = !sub
    ? cat.children.map((x) => ({ name: x.name, emoji: x.children[0].emoji, href: `/category/${cat.slug}/${x.slug}`, n: products.filter((p) => p.sub === x.slug).length }))
    : !leaf
      ? sub.children.map((x) => ({ name: x.name, emoji: x.emoji, href: `/category/${cat.slug}/${sub.slug}/${x.slug}`, n: products.filter((p) => p.leaf === x.slug).length }))
      : [];

  const tree = (
    <div>
      <p className="mb-2 font-bold text-ink">Categories</p>
      <ul className="space-y-1">
        {categories.map((c) => (
          <li key={c.slug}>
            <Link href={`/category/${c.slug}`} className={`block rounded px-2 py-1 ${c.slug === cat.slug ? "bg-brand-50 font-semibold text-brand-600" : "text-slate-600 hover:text-brand-600"}`}>{c.emoji} {c.name}</Link>
            {c.slug === cat.slug && (
              <ul className="ml-3 mt-1 space-y-1 border-l pl-3">
                {c.children.map((sb) => (
                  <li key={sb.slug}>
                    <Link href={`/category/${c.slug}/${sb.slug}`} className={`block py-0.5 ${sub?.slug === sb.slug ? "font-semibold text-brand-600" : "text-slate-600 hover:text-brand-600"}`}>{sb.name}</Link>
                    {sub?.slug === sb.slug && (
                      <ul className="ml-3 space-y-1 border-l pl-3">
                        {sb.children.map((l) => (
                          <li key={l.slug}><Link href={`/category/${c.slug}/${sb.slug}/${l.slug}`} className={`block py-0.5 text-xs ${leaf?.slug === l.slug ? "font-semibold text-brand-600" : "text-slate-500 hover:text-brand-600"}`}>{l.name}</Link></li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </div>
  );

  return (
    <div className="container-x pb-6">
      <Breadcrumbs items={crumbs} />
      <div className="relative mb-5 overflow-hidden rounded-2xl p-6 md:p-10" style={{ background: `linear-gradient(110deg, hsl(${cat.hue} 70% 94%), hsl(${cat.hue} 60% 86%))` }}>
        <p className="text-xs font-bold uppercase tracking-widest text-slate-500">{leaf ? "Sub Sub Category" : sub ? "Sub Category" : "Category"}</p>
        <h1 className="mt-1 text-2xl font-bold text-ink md:text-4xl">{title}</h1>
        <p className="mt-2 max-w-xl text-sm text-slate-600 md:text-base">Explore {products.length} handpicked products in {title} from verified YouStaCart sellers — best prices, fast delivery, easy returns.</p>
        <span className="absolute -bottom-4 right-4 hidden text-[90px] opacity-90 sm:block md:right-12 md:text-[150px]">{leaf?.emoji ?? cat.emoji}</span>
      </div>

      {tiles.length > 0 && (
        <div className="mb-5 grid grid-cols-3 gap-3 md:grid-cols-6">
          {tiles.map((t) => (
            <Link key={t.href} href={t.href} className="card group flex flex-col items-center p-3 text-center transition hover:border-brand hover:shadow-md">
              <span className="grid h-14 w-14 place-items-center rounded-full text-3xl transition group-hover:scale-110" style={{ background: `hsl(${cat.hue} 70% 94%)` }}>{t.emoji}</span>
              <span className="mt-2 text-xs font-semibold text-ink md:text-sm">{t.name}</span>
              <span className="text-[11px] text-slate-400">{t.n} items</span>
            </Link>
          ))}
        </div>
      )}

      <ProductListing key={path.join("/")} items={products} aside={tree} />
    </div>
  );
}
