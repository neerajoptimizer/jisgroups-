import { pageFacts, sameTextCheck, seoChecks, type PageDraft } from "../lib/seo-checks";
import {
  allServicePages,
  buildCatalog,
  builtInContent,
  builtInSeo,
  catalogService,
  currentContent,
  pageName,
  pageSections,
  servicePageAt,
  type ServicePage,
} from "../lib/service-catalog";
import { checkPageContent, SEO_FIELDS, type SeoText } from "../lib/service-content";
import { listingSeo } from "../lib/service-defaults";
import { checkFields, checkSettings, serializeSettings, type Settings } from "../lib/settings-schema";
import { fullTitle } from "../lib/site-data";
import { StoreError, type ListedServicePage, type SaveServicePageInput, type SavedServicePage, type ServicePageFile } from "./admin-store";
import { versionId, type ContentWrite, type StoredPage, type StoredText } from "./content-db";

/**
 * The service pages in the admin dashboard. A page's row in the content database holds only the
 * fields an admin changed, so everything else keeps following the built-in text (and a city page its
 * service). Google titles and descriptions stay in the site settings, where Page titles edits them too.
 */

type Source = { pages(): StoredPage[]; settings(): StoredText | null };
const NO_CHANGES = "{}";
const NO_SEO: SeoText = { title: "", description: "" };

function read(source: Source) {
  const stored = source.settings();
  if (!stored) throw new StoreError(409, "The site settings are missing from the content database.");
  let raw: unknown;
  try {
    raw = JSON.parse(stored.text);
  } catch {}
  const checked = checkSettings(raw);
  if ("problem" in checked) throw new StoreError(409, `The site settings need a fix before service pages can be edited. ${checked.problem.message}`);
  const { settings } = checked;
  const rows = new Map(source.pages().map((row) => [row.path, row]));
  const seo = new Map(settings.pages.items.map((item) => [item.path, item]));
  return {
    settings,
    rows,
    catalog: buildCatalog([...rows.values()]),
    phone: settings.contact.phone,
    siteName: settings.business.name,
    ownSeo: (path: string): SeoText => {
      const { title, description } = seo.get(path) ?? NO_SEO;
      return { title, description };
    },
  };
}
type State = ReturnType<typeof read>;

function pageAt(path: string): ServicePage {
  const page = servicePageAt(path);
  if (!page) throw new StoreError(404, "This is not a service page.");
  return page;
}

/** Identifies what an editor opened: the page's own text and its Google title and description. */
const versionOf = ({ rows, ownSeo }: State, path: string) => {
  const { title, description } = ownSeo(path);
  return versionId([rows.get(path)?.text ?? NO_CHANGES, title, description].join("\n"));
};

const draftOf = (page: ServicePage, { catalog, phone, siteName, ownSeo }: State): PageDraft => ({
  service: page.slug ? catalogService(catalog, page.slug) : undefined,
  city: page.city,
  content: currentContent(page, catalog, phone),
  seo: ownSeo(page.path),
  listingSeo: page.slug ? undefined : listingSeo,
  siteName,
  phone,
});

/** Finds another page with the same Google title or description as a page. */
function sameSeo({ catalog, phone, siteName, ownSeo }: State) {
  const pages = allServicePages().map((page) => {
    const own = ownSeo(page.path);
    const auto = builtInSeo(page, catalog, phone);
    return { page, title: fullTitle(own.title || auto.title, siteName).toLowerCase(), description: (own.description || auto.description).toLowerCase() };
  });
  const by = (key: "title" | "description") => {
    const found = new Map<string, ServicePage[]>();
    for (const entry of pages) found.set(entry[key], [...(found.get(entry[key]) ?? []), entry.page]);
    return new Map(pages.map((entry) => [entry.page.path, found.get(entry[key])!.find((other) => other.path !== entry.page.path)]));
  };
  const titles = by("title");
  const descriptions = by("description");
  const name = (page?: ServicePage) => page && pageName(page, catalog);
  return (path: string) => ({ title: name(titles.get(path)), description: name(descriptions.get(path)) });
}

export function listServicePages(source: Source): ListedServicePage[] {
  const state = read(source);
  const same = sameSeo(state);
  return allServicePages().map((page) => {
    const row = state.rows.get(page.path);
    const facts = pageFacts(draftOf(page, state));
    const { title, description } = same(page.path);
    const checks = [...seoChecks(facts), ...(title ? [sameTextCheck("title", title)] : []), ...(description ? [sameTextCheck("description", description)] : [])];
    return {
      path: page.path,
      name: pageName(page, state.catalog),
      service: page.slug ?? "",
      city: page.city?.name,
      title: facts.title,
      edited: !!row && row.text !== NO_CHANGES,
      suggestions: checks.filter((c) => !c.ok).map((c) => c.text),
      updatedAt: row?.updatedAt,
      updatedBy: row?.updatedBy,
    };
  });
}

function open(state: State, path: string): ServicePageFile {
  const page = pageAt(path);
  const row = state.rows.get(path);
  const cityItems = state.settings.pages.items.filter((item) => isCityPageOf(page, item.path));
  return {
    ...draftOf(page, state),
    path,
    name: pageName(page, state.catalog),
    builtIn: builtInContent(page, state.catalog, state.phone),
    sha: versionOf(state, path),
    updatedAt: row?.updatedAt,
    updatedBy: row?.updatedBy,
    same: sameSeo(state)(path),
    citySeo: { title: cityItems.filter((item) => item.title).length, description: cityItems.filter((item) => item.description).length },
  };
}

export const getServicePage = (source: Source, path: string): ServicePageFile => open(read(source), path);

const isCityPageOf = ({ slug, city }: ServicePage, path: string) => {
  const other = servicePageAt(path);
  return !!slug && !city && !!other?.city && other.slug === slug;
};

/** Saves one page. Runs inside a write transaction, so the version check and the save cannot be interleaved. */
export function saveServicePage(tx: ContentWrite, { path, content, seo, replaceCitySeo, baseSha, user }: Omit<SaveServicePageInput, "images">, saveImages: () => number): SavedServicePage {
  const page = pageAt(path);
  const before = read(tx);
  if (versionOf(before, path) !== baseSha) throw new StoreError(409, "Someone else saved this page after you opened it. Reload it to see their changes.");

  const builtIn = builtInContent(page, before.catalog, before.phone);
  const checked = checkPageContent(pageSections(page), { ...builtIn, ...content });
  if ("problem" in checked) throw new StoreError(400, checked.problem.message, checked.problem);
  const checkedSeo = checkFields("Google result", SEO_FIELDS, seo);
  if ("problem" in checkedSeo) throw new StoreError(400, checkedSeo.problem.message, { ...checkedSeo.problem, path: ["seo", ...checkedSeo.problem.path] });

  // Keep only what differs from the built-in text. An optional text left empty means the built-in text; an emptied list stays empty.
  const changes = Object.fromEntries(Object.entries(checked.value).filter(([key, value]) => value !== "" && JSON.stringify(value) !== JSON.stringify(builtIn[key])));
  const text = JSON.stringify(changes);
  const stored = before.rows.get(path)?.text ?? NO_CHANGES;
  const now = new Date().toISOString();
  const catalog = buildCatalog([...[...before.rows.values()].filter((row) => row.path !== path), { path, text, updatedAt: now }]);

  const auto = builtInSeo(page, catalog, before.phone);
  const { title, description } = checkedSeo.value as SeoText;
  const own = { path, title: title === auto.title ? "" : title, description: description === auto.description ? "" : description };
  const items: Settings["pages"]["items"] = before.settings.pages.items.map((item) =>
    item.path === path
      ? own
      : isCityPageOf(page, item.path)
        ? { ...item, ...(replaceCitySeo.includes("title") && { title: "" }), ...(replaceCitySeo.includes("description") && { description: "" }) }
        : item,
  );
  if (!items.some((item) => item.path === path)) items.push(own);
  const settings = checkSettings({ ...before.settings, pages: { items } });
  if ("problem" in settings) throw new StoreError(400, settings.problem.message);
  const seoChanged = JSON.stringify(settings.settings.pages) !== JSON.stringify(before.settings.pages);

  const images = saveImages();
  if (text === stored && !seoChanged && !images) return { ...open(before, path), unchanged: true };
  if (seoChanged) tx.putSettings(serializeSettings(settings.settings), user);
  // Also when only the Google text changed: this is the date the sitemap reports.
  tx.putPage(path, text, user);
  const after = read(tx);
  tx.log(`services: update "${pageName(page, after.catalog)}" (${user} via admin)`, user);
  return open(after, path);
}
