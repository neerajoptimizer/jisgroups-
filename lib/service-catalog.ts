import { cityContent, citySeo } from "./local";
import { cities, getCity, type City } from "./locations";
import {
  checkPageContent,
  formSections,
  serviceSeo,
  type CityContent,
  type ListingContent,
  type PageSection,
  type SeoText,
  type Service,
} from "./service-content";
import { defaultListing, defaultServices, listingSeo } from "./service-defaults";

/**
 * Puts the admins' changes over the built-in text of the service pages. Pure: the website
 * (lib/services.ts) and the admin API (server/service-pages.ts) read the changes from the content
 * database and pass them in, so both always see the same text.
 */

/** One of the pages edited under Service pages: /services, a service's page, or with `city` a city's page. */
export type ServicePage = { path: string; slug?: string; city?: City };

/** The page at an address, or null when no service page has it. */
export function servicePageAt(path: string): ServicePage | null {
  const [root, section, slug, citySlug, ...rest] = path.split("/");
  if (root || section !== "services" || rest.length) return null;
  if (slug === undefined) return { path };
  const service = defaultServices.find((s) => s.slug === slug);
  if (!service) return null;
  if (citySlug === undefined) return { path, slug };
  const city = service.cityPages ? getCity(citySlug) : undefined;
  return city ? { path, slug, city } : null;
}

/** Every service page: /services, then each service followed by its city pages. */
export const allServicePages = (): ServicePage[] => [
  { path: "/services" },
  ...defaultServices.flatMap(({ slug, cityPages }) => [
    { path: `/services/${slug}`, slug },
    ...(cityPages ? cities.map((city) => ({ path: `/services/${slug}/${city.slug}`, slug, city })) : []),
  ]),
];

const builtInService = (slug: string) => defaultServices.find((s) => s.slug === slug)!;

/** The cards of a page's form. */
export const pageSections = ({ slug, city }: ServicePage): PageSection[] => formSections({ service: slug ? builtInService(slug) : undefined, city });

/** A page's saved changes: the changed fields as JSON, and when they were saved. */
export type PageRow = { path: string; text: string; updatedAt: string };

export type Catalog = {
  /** In menu order, with the admins' changes. */
  services: Service[];
  listing: ListingContent;
  /** Changes made to single city pages, by path. */
  cityChanges: Map<string, Partial<CityContent>>;
  /** When a page was last saved in the dashboard (ISO date), by path. */
  savedAt: Map<string, string>;
};

export function buildCatalog(rows: PageRow[]): Catalog {
  const changes = new Map(rows.map((row) => [row.path, savedChanges(row)]));
  return {
    services: defaultServices.map((service) => ({ ...service, ...changes.get(`/services/${service.slug}`) })),
    listing: { ...defaultListing, ...changes.get("/services") },
    cityChanges: changes as Catalog["cityChanges"],
    savedAt: new Map(rows.map((row) => [row.path, row.updatedAt])),
  };
}

/** Saves are validated; a field that is no longer valid (edited by hand, or a limit changed) keeps its built-in text. */
function savedChanges({ path, text }: PageRow): Record<string, unknown> {
  const page = servicePageAt(path);
  if (!page) return {};
  const ignore = (what: string, why: unknown) => console.error(`[services] Not using ${what} saved for ${path}: ${why instanceof Error ? why.message : why}`);
  let saved: Record<string, unknown>;
  try {
    saved = JSON.parse(text);
  } catch (error) {
    ignore("the changes", error);
    return {};
  }
  const valid: Record<string, unknown> = {};
  for (const section of pageSections(page)) {
    for (const field of section.fields) {
      if (!saved || !Object.hasOwn(saved, field.key)) continue;
      const checked = checkPageContent([{ ...section, fields: [field] }], saved);
      if ("problem" in checked) ignore(`"${field.key}"`, checked.problem.message);
      else Object.assign(valid, checked.value);
    }
  }
  return valid;
}

export const catalogService = (catalog: Catalog, slug: string) => catalog.services.find((s) => s.slug === slug);

/** "Security Guard Services in Noida" */
export function pageName(page: ServicePage, catalog: Catalog): string {
  if (!page.slug) return "Services overview";
  const { name } = catalogService(catalog, page.slug)!;
  return page.city ? `${name} in ${page.city.name}` : name;
}

/** The text of a page without its own changes. For a city's page this follows the service's current text. */
export function builtInContent(page: ServicePage, catalog: Catalog, phone: string): Record<string, unknown> {
  if (page.city) return cityContent(catalogService(catalog, page.slug!)!, page.city, phone);
  const all: Record<string, unknown> = page.slug ? builtInService(page.slug) : defaultListing;
  return Object.fromEntries(pageSections(page).flatMap((s) => s.fields.map(({ key }) => [key, all[key]])));
}

/** The text of a page with its own changes. */
export function currentContent(page: ServicePage, catalog: Catalog, phone: string): Record<string, unknown> {
  const builtIn = builtInContent(page, catalog, phone);
  if (page.city) return { ...builtIn, ...catalog.cityChanges.get(page.path) };
  const all: Record<string, unknown> = page.slug ? catalogService(catalog, page.slug)! : catalog.listing;
  return Object.fromEntries(Object.keys(builtIn).map((key) => [key, all[key]]));
}

/** The search title and description of a page, unless an admin wrote others under Page titles. */
export function builtInSeo(page: ServicePage, catalog: Catalog, phone: string): SeoText {
  if (!page.slug) return listingSeo;
  const service = catalogService(catalog, page.slug)!;
  return page.city ? citySeo(service, page.city, phone) : serviceSeo(service);
}
