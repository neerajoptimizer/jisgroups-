import fs from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import { AdminLoader } from "@/components/admin/AdminLoader";
import { getCityServices, getServices } from "@/lib/services";
import { industries } from "@/lib/industries";
import { cities } from "@/lib/locations";
import { getPosts } from "@/lib/blog";
import { UPLOAD_DIRS } from "@/lib/settings-schema";
import { site } from "@/lib/site";
import { readContent } from "@/server/content-db";
// Dashboard styles: linked from this page only, so the public pages never load them.
import "./admin.css";

export const metadata: Metadata = {
  title: "Admin",
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
  referrer: "same-origin",
};

/** Images admins can pick, by folder: uploads from the content database (newest first), then the site's own files. */
function imageLibrary() {
  return Object.fromEntries(
    UPLOAD_DIRS.map((dir) => {
      // Copied next to the server (scripts/assemble-standalone.mjs), so not traced by the build.
      const abs = path.join(/*turbopackIgnore: true*/ process.cwd(), "public/images", dir);
      const files = fs.existsSync(abs) ? fs.readdirSync(abs).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)) : [];
      const uploads = readContent(`the uploaded ${dir} images`, (db) => db.uploadPaths(dir), () => []);
      return [dir, [...uploads, ...files.map((f) => `/images/${dir}/${f}`).filter((p) => !uploads.includes(p))]];
    }),
  );
}

/** Pages whose search title and description admins can change (Settings → Page titles). */
const MAIN_PAGES: [string, string][] = [
  ["/", "Home"],
  ["/about", "About"],
  ["/services", "Services"],
  ["/industries", "Industries"],
  ["/locations", "Locations"],
  ["/clients", "Clients"],
  ["/gallery", "Gallery"],
  ["/blog", "Blog"],
  ["/faq", "FAQs"],
  ["/contact", "Contact"],
  ["/get-a-quote", "Get a quote"],
  ["/privacy-policy", "Privacy policy"],
  ["/terms", "Terms"],
];
const sitePages = () => [
  ...MAIN_PAGES.map(([p, name]) => ({ path: p, name, group: "Main pages" })),
  ...getServices().map((s) => ({ path: `/services/${s.slug}`, name: s.name, group: "Services" })),
  ...industries.map((i) => ({ path: `/industries/${i.slug}`, name: i.name, group: "Industries" })),
  ...cities.map((c) => ({ path: `/locations/${c.slug}`, name: `Services in ${c.name}`, group: "Locations" })),
  ...getCityServices().flatMap((s) => cities.map((c) => ({ path: `/services/${s.slug}/${c.slug}`, name: `${s.name} in ${c.name}`, group: "Services by location" }))),
  ...getPosts().map((p) => ({ path: `/blog/${p.slug}`, name: p.title, group: "Blog posts" })),
];

export default function AdminPage() {
  return (
    <AdminLoader
      siteUrl={site.url}
      services={getServices().map(({ slug, name }) => ({ slug, name }))}
      library={imageLibrary()}
      pages={sitePages()}
    />
  );
}
