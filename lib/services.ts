import { readContent } from "../server/content-db";
import { buildCatalog, catalogService, type Catalog } from "./service-catalog";
import type { Service } from "./service-content";
import { getGallery } from "./site";

export type { Service } from "./service-content";

/**
 * The service pages' text: the built-in text (service-defaults.ts) with what admins changed at
 * /admin → Service pages, read from the content database (server only: client components get what
 * they need as props). Read it while rendering, never in module-level constants.
 */

let cache: { version: string; catalog: Catalog } | undefined;

function catalog(): Catalog {
  return readContent(
    "the service pages",
    (db) => {
      const version = db.version();
      if (cache?.version !== version) cache = { version, catalog: buildCatalog(db.pages()) };
      return cache.catalog;
    },
    // The database is unavailable: keep the last text read, else use the built-in text.
    () => (cache ??= { version: "built-in", catalog: buildCatalog([]) }).catalog,
  );
}

/** Every service, in menu order. */
export const getServices = (): Service[] => catalog().services;
export const getService = (slug: string) => catalogService(catalog(), slug);

/** The services with a page for each city: /services/<slug>/<city>. */
export const getCityServices = (): Service[] => getServices().filter((s) => s.cityPages);
export const getCityService = (slug: string) => getCityServices().find((s) => s.slug === slug);

/** What an admin changed on one city's page of a service. */
export const getCityChanges = (slug: string, city: string) => catalog().cityChanges.get(`/services/${slug}/${city}`) ?? {};

/** The text of /services. */
export const getServicesListing = () => catalog().listing;

/** When a service page's text was last saved in the dashboard; undefined for text never edited. */
export function getServicePageDate(...paths: string[]): Date | undefined {
  const { savedAt } = catalog();
  const dates = paths.flatMap((path) => savedAt.get(path) ?? []).sort();
  return dates.length ? new Date(dates[dates.length - 1]) : undefined;
}

/**
 * The photos on a service's page: the ones chosen for it, else on landing pages four photos of the
 * gallery. Admins can change the gallery too, so removed photos are replaced by others from it.
 */
export function getServicePhotos(service: Service) {
  if (service.photos.length || service.layout !== "landing") return service.photos;
  const gallery = getGallery();
  const preferred = service.galleryPhotos.flatMap((name) => gallery.find((image) => image.src === `/images/gallery/${name}.jpg`) ?? []);
  return [...preferred, ...gallery.filter((image) => !preferred.includes(image))].slice(0, 4);
}
