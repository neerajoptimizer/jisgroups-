import type { MetadataRoute } from "next";
import { allCategoryPaths, brands, products, SITE, vendors } from "@/lib/data";

export default function sitemap(): MetadataRoute.Sitemap {
  const pages = ["", "/categories", "/products", "/deals", "/brands", "/vendors", "/sell", "/about", "/contact", "/faq", "/track-order", "/privacy-policy", "/terms", "/refund-policy", "/shipping-policy"];
  return [
    ...pages.map((p) => `${SITE.url}${p}`),
    ...allCategoryPaths().map((p) => `${SITE.url}/category/${p.join("/")}`),
    ...products.map((p) => `${SITE.url}/product/${p.slug}`),
    ...vendors.map((v) => `${SITE.url}/vendor/${v.slug}`),
    ...brands.map((b) => `${SITE.url}/brand/${b.slug}`),
  ].map((url) => ({ url }));
}
