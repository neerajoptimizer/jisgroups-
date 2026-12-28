// Built on request from the current settings and posts.
export const dynamic = "force-dynamic";

import type { MetadataRoute } from "next";
import { site } from "@/lib/site";
import { getCityServices, getServicePageDate, getServices } from "@/lib/services";
import { industries } from "@/lib/industries";
import { cities } from "@/lib/locations";
import { getPosts } from "@/lib/blog";

export default function sitemap(): MetadataRoute.Sitemap {
  type Entry = MetadataRoute.Sitemap[number];
  // Only known dates: search engines stop trusting the dates of a site that calls every page new.
  const u = (path: string, priority: number, changeFrequency: Entry["changeFrequency"] = "monthly", lastModified?: Date): Entry => ({
    url: `${site.url}${path}`,
    ...(lastModified && { lastModified }),
    changeFrequency,
    priority,
  });
  const services = getServices().map((s) => `/services/${s.slug}`);

  return [
    u("/", 1, "weekly"),
    u("/services", 0.9, "weekly", getServicePageDate("/services", ...services)),
    u("/get-a-quote", 0.9),
    u("/contact", 0.8),
    u("/about", 0.7),
    u("/industries", 0.7),
    u("/locations", 0.8, "weekly"),
    u("/clients", 0.6),
    u("/gallery", 0.5),
    u("/faq", 0.6),
    u("/blog", 0.6, "weekly"),
    u("/privacy-policy", 0.2, "yearly"),
    u("/terms", 0.2, "yearly"),
    ...services.map((path) => u(path, 0.9, "monthly", getServicePageDate(path))),
    ...industries.map((i) => u(`/industries/${i.slug}`, 0.7)),
    ...cities.map((c) => u(`/locations/${c.slug}`, c.hq ? 0.9 : 0.8)),
    ...getCityServices().flatMap((s) =>
      cities.map((c) => {
        const service = `/services/${s.slug}`;
        const path = `${service}/${c.slug}`;
        // The service's text is on its city pages too.
        return u(path, c.hq ? 0.8 : 0.7, "monthly", getServicePageDate(service, path));
      }),
    ),
    ...getPosts().map((p) => u(`/blog/${p.slug}`, 0.6, "monthly", new Date(p.date))),
  ];
}
