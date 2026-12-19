import { contentSeedDir, readContent, readSeedSettings } from "../server/content-db";
import { parseSettings, type Settings } from "./settings-schema";
import { derivePageSeo, deriveSeo, deriveSite, deriveSocialProfiles, type SeoSettings, type Site } from "./site-data";

export { e164, nav, siteContact, type SiteContact } from "./site-data";

/**
 * The site settings admins edit at /admin, read from the content database (server only: client
 * components get what they need from <SiteContactProvider>).
 *
 * `site` and `seoSettings` always return the latest saved values: each property read checks whether
 * the database changed (well under a microsecond) and re-reads it when it did. So never copy their
 * values into module-level constants; read them while rendering, in metadata functions or handlers.
 */

type Snapshot = {
  version: string;
  settings: Settings;
  site: Site;
  seo: SeoSettings;
  pageSeo: ReturnType<typeof derivePageSeo>;
  socialProfiles: ReturnType<typeof deriveSocialProfiles>;
};
let snapshot: Snapshot | undefined;

const toSnapshot = (version: string, settings: Settings): Snapshot => ({
  version,
  settings,
  site: deriveSite(settings),
  seo: deriveSeo(settings),
  pageSeo: derivePageSeo(settings),
  socialProfiles: deriveSocialProfiles(settings),
});

function current(): Snapshot {
  return readContent(
    "the site settings",
    (db) => {
      const version = db.version();
      if (snapshot?.version === version) return snapshot;
      let settings: Settings;
      try {
        const stored = db.settings();
        if (!stored) throw new Error("The site settings are missing from the content database.");
        settings = parseSettings(JSON.parse(stored.text));
      } catch (error) {
        // Saves are validated, so this needs a hand-edited database. Keep serving the last good settings.
        if (!snapshot) throw error;
        console.error("[site] Ignoring invalid site settings:", error instanceof Error ? error.message : error);
        return (snapshot = { ...snapshot, version });
      }
      return (snapshot = toSnapshot(version, settings));
    },
    // The database is unavailable: keep the last settings read, else use this release's content/.
    () => snapshot ?? (snapshot = toSnapshot("seed", parseSettings(JSON.parse(readSeedSettings(contentSeedDir()))))),
  );
}

/** An object whose properties always come from the latest `read()`. */
function live<T extends object>(read: () => T): T {
  return new Proxy({} as T, {
    get: (_, key) => Reflect.get(read(), key),
    has: (_, key) => Reflect.has(read(), key),
    ownKeys: () => Reflect.ownKeys(read()),
    getOwnPropertyDescriptor: (_, key) => {
      const descriptor = Reflect.getOwnPropertyDescriptor(read(), key);
      return descriptor && { ...descriptor, configurable: true };
    },
  });
}

export const site: Site = live(() => current().site);
export const seoSettings: SeoSettings = live(() => current().seo);

export const getSettings = (): Settings => current().settings;
/** The admin's title and description override for a page path, if any. */
export const getPageSeo = (path: string) => current().pageSeo[path];
export const getSocialProfiles = () => current().socialProfiles;
/** Licences & registrations shown as badges (footer, About page). Only entries with a number are displayed. */
export const getRegistrations = () => current().settings.registrations.items;
export const getClients = () => current().settings.clients.items;
export const getGallery = () => current().settings.gallery.items;
export const getTestimonials = () => current().settings.testimonials.items;
export const getBanners = () => current().settings.banners.items;
export const getWhyChoose = () => current().settings.highlights.whyChoose;
export const getSteps = () => current().settings.highlights.steps;
export const getStats = () => current().settings.highlights.stats;
