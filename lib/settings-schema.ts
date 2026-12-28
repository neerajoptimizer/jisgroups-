/**
 * Site settings: business details, SEO and homepage content that admins change from /admin.
 * They live in content/settings.json. This module is the single definition of their shape and
 * limits: the build (app/layout.tsx), the admin API (server/admin.ts) and the admin forms all use it.
 * Dependency-free, so the Node API server can compile it too.
 */

export const SETTINGS_PATH = "content/settings.json";

/** Folders under public/images that admins can upload into. */
export const UPLOAD_DIRS = ["blog", "clients", "gallery", "banners", "testimonials", "seo", "services"] as const;
export type UploadDir = (typeof UPLOAD_DIRS)[number];

// ---------------------------------------------------------------------------------------------
// Types of the stored settings
// ---------------------------------------------------------------------------------------------

export type Settings = {
  business: { name: string; legalName: string; shortName: string; alternateNames: string[]; tagline: string; description: string };
  contact: {
    phone: string;
    officePhone: string;
    whatsapp: string;
    whatsappMessage: string;
    emails: string[];
    street: string;
    locality: string;
    region: string;
    postalCode: string;
    country: string;
    fullAddress: string;
    branchOfficeCities: string[];
    hours: string;
    openingDays: string[];
    opens: string;
    closes: string;
    lat: number;
    lng: number;
    mapEmbed: string;
    mapLink: string;
  };
  seo: { shareImage: string; keywords: string[]; googleVerification: string; bingVerification: string; gtmId: string };
  social: { facebook: string; instagram: string; linkedin: string; youtube: string; x: string; googleBusiness: string };
  pages: { items: { path: string; title: string; description: string }[] };
  registrations: { items: { label: string; number: string }[] };
  highlights: { stats: { value: string; label: string }[]; whyChoose: { title: string; text: string }[]; steps: { title: string; text: string }[] };
  testimonials: { items: { quote: string; author: string; org: string; photo: string }[] };
  clients: { items: { name: string; logo: string }[] };
  gallery: { items: { src: string; alt: string }[] };
  banners: { items: { src: string; alt: string }[] };
};
export type SectionId = keyof Settings;

// ---------------------------------------------------------------------------------------------
// Field descriptors (drive both validation and the admin forms)
// ---------------------------------------------------------------------------------------------

type Base = {
  key: string;
  label: string;
  help?: string;
  /** Fields are required unless marked optional. */
  optional?: boolean;
  placeholder?: string;
  /** Lay out side by side with the neighbouring half-width field. */
  half?: boolean;
};
export type TextField = Base & {
  type: "text" | "textarea" | "email" | "tel" | "url" | "time";
  max: number;
  pattern?: RegExp;
  /** Shown when the value does not match `pattern`. */
  hint?: string;
  rows?: number;
  /** Recommended length range for search results, shown as a counter. */
  seo?: [number, number];
};
export type NumberField = Base & { type: "number"; min: number; max: number; step: number };
export type ImageField = Base & { type: "image"; dir: UploadDir; /** Largest width kept when uploading, in px. */ width: number; aspect?: string };
export type StringsField = Base & { type: "strings"; item: "text" | "email"; maxItems: number; itemMax: number; pattern?: RegExp; hint?: string };
export type DaysField = Base & { type: "days" };
/** Sentences or paragraphs, one text box each ("strings" are short entries, typed like tags). */
export type LinesField = Base & { type: "lines"; noun: string; minItems: number; maxItems: number; itemMax: number; rows?: number };
export type ItemField = TextField | NumberField | ImageField;
export type ListField = Base & {
  type: "list";
  /** What one item is called, e.g. "client". */
  noun: string;
  minItems: number;
  maxItems: number;
  fields: ItemField[];
  /** Key of the item field used as the item's heading in the form. */
  title: string;
};
export type Field = TextField | NumberField | ImageField | StringsField | DaysField | LinesField | ListField;

export type Section = {
  id: SectionId;
  title: string;
  description: string;
  group: "settings" | "content";
  fields: Field[];
  /** Checks across fields; returns a problem message or null. */
  check?: (value: Record<string, unknown>) => { key: string; message: string } | null;
};

export const DAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"] as const;
export const DAY_NAMES: Record<string, string> = { Mo: "Monday", Tu: "Tuesday", We: "Wednesday", Th: "Thursday", Fr: "Friday", Sa: "Saturday", Su: "Sunday" };

const TEL = /^\+?[0-9][0-9 ()-]{5,18}[0-9]$/;
const TEL_HINT = "Use digits, spaces and dashes, e.g. +91 72101 06050 or 0120-4216290.";
const CODE = /^[A-Za-z0-9_-]{8,100}$/;
const profile = (hosts: string, path = "[^\\s?#]+") => new RegExp(`^https://(?:www\\.)?(?:${hosts})/${path}`, "i");

export const SECTIONS: Section[] = [
  {
    id: "business",
    title: "Business details",
    description: "Your company's names and the short description used across the website and on Google.",
    group: "settings",
    fields: [
      { key: "name", type: "text", label: "Business name", max: 60, half: true, help: "Shown in the header, footer, emails and search results." },
      { key: "shortName", type: "text", label: "Short name", max: 30, half: true, help: "Used when the site is added to a phone's home screen." },
      { key: "legalName", type: "text", label: "Registered company name", max: 100, help: "Shown in the footer and legal pages." },
      {
        key: "alternateNames",
        type: "strings",
        item: "text",
        label: "Other names customers search for",
        optional: true,
        maxItems: 6,
        itemMax: 80,
        help: "Helps Google connect searches like “JIS Business Solutions” to your business.",
      },
      { key: "tagline", type: "text", label: "Tagline", max: 120 },
      {
        key: "description",
        type: "textarea",
        label: "Business description",
        max: 400,
        rows: 4,
        seo: [120, 160],
        help: "The default summary in Google results and link previews when a page has none of its own.",
      },
    ],
  },
  {
    id: "contact",
    title: "Contact & location",
    description: "Phone numbers, emails, address and working hours. They update the header, footer, contact page and the business details Google reads.",
    group: "settings",
    fields: [
      { key: "phone", type: "tel", label: "Sales phone", max: 24, pattern: TEL, hint: TEL_HINT, half: true, help: "Every “Call” button uses this number." },
      { key: "officePhone", type: "tel", label: "Head office phone", max: 24, pattern: TEL, hint: TEL_HINT, half: true },
      { key: "whatsapp", type: "tel", label: "WhatsApp number", max: 24, pattern: TEL, hint: TEL_HINT, half: true },
      { key: "whatsappMessage", type: "text", label: "WhatsApp greeting", max: 300, optional: true, half: true, help: "Pre-filled message when a visitor taps WhatsApp." },
      { key: "emails", type: "strings", item: "email", label: "Email addresses", maxItems: 4, itemMax: 120, help: "The first address is the main one." },
      { key: "street", type: "text", label: "Street address", max: 120 },
      { key: "locality", type: "text", label: "City", max: 60, half: true },
      { key: "region", type: "text", label: "State", max: 60, half: true },
      { key: "postalCode", type: "text", label: "PIN code", max: 10, pattern: /^[A-Za-z0-9 -]{3,10}$/, hint: "Enter a valid PIN code.", half: true },
      { key: "country", type: "text", label: "Country code", max: 2, pattern: /^[A-Z]{2}$/, hint: "Two capital letters, e.g. IN.", half: true },
      { key: "fullAddress", type: "text", label: "Address as displayed", max: 200, help: "How the address appears on the website." },
      { key: "branchOfficeCities", type: "strings", item: "text", label: "Branch office cities", optional: true, maxItems: 12, itemMax: 40 },
      { key: "hours", type: "text", label: "Working hours (as displayed)", max: 120 },
      { key: "openingDays", type: "days", label: "Open on", help: "Used for the opening hours Google shows." },
      { key: "opens", type: "time", label: "Opens at", max: 5, half: true },
      { key: "closes", type: "time", label: "Closes at", max: 5, half: true },
      { key: "lat", type: "number", label: "Latitude", min: -90, max: 90, step: 0.000001, half: true },
      { key: "lng", type: "number", label: "Longitude", min: -180, max: 180, step: 0.000001, half: true },
      {
        key: "mapEmbed",
        type: "url",
        label: "Map embed link",
        max: 1000,
        pattern: /^https:\/\/(?:www\.google\.com|maps\.google\.com)\/maps(?:\/embed)?\?\S+$/,
        hint: "Use the link from Google Maps → Share → Embed a map (the src=\"…\" part).",
        help: "The map on the contact section. In Google Maps: Share → Embed a map → copy the address inside src=\"…\".",
      },
      {
        key: "mapLink",
        type: "url",
        label: "Directions link",
        max: 500,
        pattern: /^https:\/\/(?:(?:www\.)?google\.[a-z.]+\/maps|maps\.google\.[a-z.]+|maps\.app\.goo\.gl|goo\.gl\/maps|g\.page)\/?\S*$/,
        hint: "Use a Google Maps link.",
      },
    ],
    check: (v) => (typeof v.opens === "string" && typeof v.closes === "string" && v.opens >= v.closes ? { key: "closes", message: "Closing time must be after opening time." } : null),
  },
  {
    id: "seo",
    title: "SEO & analytics",
    description: "Search engine verification, the default image for shared links, and Google Tag Manager.",
    group: "settings",
    fields: [
      {
        key: "shareImage",
        type: "image",
        label: "Default share image",
        dir: "seo",
        width: 1200,
        aspect: "1200/630",
        help: "Shown when a page is shared on WhatsApp, LinkedIn or Facebook. 1200 × 630 px works best.",
      },
      {
        key: "googleVerification",
        type: "text",
        label: "Google Search Console code",
        max: 100,
        optional: true,
        pattern: CODE,
        hint: "Paste only the content=\"…\" value of the verification meta tag.",
        help: "From Search Console → Settings → Ownership verification → HTML tag. Paste only the content value.",
      },
      { key: "bingVerification", type: "text", label: "Bing Webmaster code", max: 100, optional: true, pattern: CODE, hint: "Paste only the content=\"…\" value of the msvalidate.01 meta tag." },
      {
        key: "gtmId",
        type: "text",
        label: "Google Tag Manager ID",
        max: 20,
        optional: true,
        pattern: /^GTM-[A-Z0-9]{4,12}$/,
        hint: "Looks like GTM-XXXXXXX.",
        placeholder: "GTM-XXXXXXX",
        help: "Loads your Analytics and ads tags. Leave empty to turn tracking off.",
      },
      { key: "keywords", type: "strings", item: "text", label: "Keywords", optional: true, maxItems: 20, itemMax: 60, help: "Optional. Google ignores keywords; some other search engines still read them." },
    ],
  },
  {
    id: "social",
    title: "Social profiles",
    description: "Links to your official profiles. They appear in the footer and tell Google these accounts belong to your business.",
    group: "settings",
    fields: [
      { key: "linkedin", type: "url", label: "LinkedIn", max: 300, optional: true, pattern: profile("[a-z]{2,3}\\.linkedin\\.com|linkedin\\.com", "(?:company|in|school)/\\S+"), hint: "Use your LinkedIn page link.", placeholder: "https://www.linkedin.com/company/…" },
      { key: "facebook", type: "url", label: "Facebook", max: 300, optional: true, pattern: profile("facebook\\.com|m\\.facebook\\.com"), hint: "Use your Facebook page link.", placeholder: "https://www.facebook.com/…" },
      { key: "instagram", type: "url", label: "Instagram", max: 300, optional: true, pattern: profile("instagram\\.com"), hint: "Use your Instagram profile link.", placeholder: "https://www.instagram.com/…" },
      { key: "youtube", type: "url", label: "YouTube", max: 300, optional: true, pattern: profile("youtube\\.com"), hint: "Use your YouTube channel link.", placeholder: "https://www.youtube.com/@…" },
      { key: "x", type: "url", label: "X (Twitter)", max: 300, optional: true, pattern: profile("x\\.com|twitter\\.com"), hint: "Use your X profile link.", placeholder: "https://x.com/…" },
      {
        key: "googleBusiness",
        type: "url",
        label: "Google Business Profile",
        max: 500,
        optional: true,
        pattern: /^https:\/\/(?:g\.page|maps\.app\.goo\.gl|(?:www\.)?google\.[a-z.]+\/maps|g\.co\/kgs)\/?\S*$/i,
        hint: "Use the share link of your Google Business Profile.",
      },
    ],
  },
  {
    id: "pages",
    title: "Page titles",
    description: "The title and description Google shows for each page. Leave a page empty to keep its built-in text.",
    group: "settings",
    fields: [
      {
        key: "items",
        type: "list",
        label: "Pages",
        noun: "page",
        minItems: 0,
        maxItems: 1000,
        title: "path",
        optional: true,
        fields: [
          { key: "path", type: "text", label: "Page", max: 120, pattern: /^\/(?:[a-z0-9-]+(?:\/[a-z0-9-]+)*)?$/, hint: "A page address such as /about." },
          { key: "title", type: "text", label: "Title", max: 70, optional: true, seo: [30, 60] },
          { key: "description", type: "textarea", label: "Description", max: 200, rows: 3, optional: true, seo: [120, 160] },
        ],
      },
    ],
    check: (v) => {
      const items = (v.items as { path: string }[]) || [];
      const seen = new Set<string>();
      for (const it of items) {
        if (seen.has(it.path)) return { key: "items", message: `${it.path} is listed twice.` };
        seen.add(it.path);
      }
      return null;
    },
  },
  {
    id: "registrations",
    title: "Licences & registrations",
    description: "Licence and registration numbers. Entries with a number are shown as trust badges in the footer and on the About page.",
    group: "settings",
    fields: [
      {
        key: "items",
        type: "list",
        label: "Registrations",
        noun: "registration",
        minItems: 0,
        maxItems: 12,
        title: "label",
        optional: true,
        fields: [
          { key: "label", type: "text", label: "Name", max: 60, half: true, placeholder: "PSARA Licence" },
          { key: "number", type: "text", label: "Number", max: 60, optional: true, half: true, help: "Leave empty to hide this badge." },
        ],
      },
    ],
  },
  {
    id: "highlights",
    title: "Homepage highlights",
    description: "The numbers, reasons to choose JIS and how-it-works steps on the homepage.",
    group: "content",
    fields: [
      {
        key: "stats",
        type: "list",
        label: "Key numbers",
        noun: "number",
        help: "Four fit the homepage layout best.",
        minItems: 2,
        maxItems: 8,
        title: "label",
        fields: [
          { key: "value", type: "text", label: "Value", max: 12, half: true, placeholder: "10+" },
          { key: "label", type: "text", label: "Label", max: 40, half: true, placeholder: "Years of experience" },
        ],
      },
      {
        key: "whyChoose",
        type: "list",
        label: "Why choose us",
        noun: "reason",
        minItems: 1,
        maxItems: 8,
        title: "title",
        fields: [
          { key: "title", type: "text", label: "Heading", max: 80 },
          { key: "text", type: "textarea", label: "Text", max: 300, rows: 2 },
        ],
      },
      {
        key: "steps",
        type: "list",
        label: "How it works",
        noun: "step",
        minItems: 1,
        maxItems: 6,
        title: "title",
        fields: [
          { key: "title", type: "text", label: "Heading", max: 60 },
          { key: "text", type: "textarea", label: "Text", max: 300, rows: 2 },
        ],
      },
    ],
  },
  {
    id: "testimonials",
    title: "Testimonials",
    description: "Client quotes shown on the homepage.",
    group: "content",
    fields: [
      {
        key: "items",
        type: "list",
        label: "Testimonials",
        noun: "testimonial",
        minItems: 1,
        maxItems: 12,
        title: "author",
        fields: [
          { key: "quote", type: "textarea", label: "Quote", max: 400, rows: 3 },
          { key: "author", type: "text", label: "Name or role", max: 60, half: true },
          { key: "org", type: "text", label: "Organisation", max: 80, optional: true, half: true },
          { key: "photo", type: "image", label: "Photo", dir: "testimonials", width: 320, aspect: "1/1" },
        ],
      },
    ],
  },
  {
    id: "clients",
    title: "Clients",
    description: "Client logos on the homepage and the Clients page.",
    group: "content",
    fields: [
      {
        key: "items",
        type: "list",
        label: "Clients",
        noun: "client",
        minItems: 1,
        maxItems: 150,
        title: "name",
        fields: [
          { key: "name", type: "text", label: "Client name", max: 80 },
          { key: "logo", type: "image", label: "Logo", dir: "clients", width: 480, aspect: "2/1" },
        ],
      },
    ],
  },
  {
    id: "gallery",
    title: "Gallery",
    description: "Photos on the homepage and the Gallery page.",
    group: "content",
    fields: [
      {
        key: "items",
        type: "list",
        label: "Photos",
        noun: "photo",
        minItems: 1,
        maxItems: 60,
        title: "alt",
        fields: [
          { key: "src", type: "image", label: "Photo", dir: "gallery", width: 1600, aspect: "4/5" },
          { key: "alt", type: "text", label: "Description", max: 160, help: "Describe the photo for search engines and screen readers." },
        ],
      },
    ],
  },
  {
    id: "banners",
    title: "Banners",
    description: "Promotional banners on the Gallery page. Each links to the quote page.",
    group: "content",
    fields: [
      {
        key: "items",
        type: "list",
        label: "Banners",
        noun: "banner",
        minItems: 1,
        maxItems: 6,
        title: "alt",
        fields: [
          { key: "src", type: "image", label: "Banner image", dir: "banners", width: 1600, aspect: "925/698", help: "925 × 698 px images fit best." },
          { key: "alt", type: "text", label: "Banner text", max: 200, help: "What the banner says, for search engines and screen readers." },
        ],
      },
    ],
  },
];

export const sectionById = (id: string) => SECTIONS.find((s) => s.id === id);

// ---------------------------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------------------------

/** A validation failure: `path` points at the field, e.g. ["items", 3, "logo"]. */
export type FieldProblem = { path: (string | number)[]; message: string };
export type Problem = FieldProblem & { section: SectionId };

const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u2028\u2029]/g;
const EMAIL = /^[^\s@<>"'(),;:]+@[^\s@<>"'(),;:]+\.[A-Za-z]{2,}$/;
const TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
/** Site images only: no external URLs, no path tricks. */
export const IMAGE_PATH = /^\/images\/(?:[A-Za-z0-9][A-Za-z0-9_-]*\/)*[A-Za-z0-9][A-Za-z0-9._-]*\.(?:png|jpe?g|webp|svg|avif|gif)$/;

class Invalid extends Error {
  path: (string | number)[];
  constructor(path: (string | number)[], message: string) {
    super(message);
    this.path = path;
  }
}

function text(f: TextField | ItemField, raw: unknown, path: (string | number)[]): string {
  if (raw !== undefined && raw !== null && typeof raw !== "string") throw new Invalid(path, `${f.label}: expected text.`);
  let v = (raw ?? "").replace(/\r\n?/g, "\n").replace(CONTROL, "");
  v = f.type === "textarea" ? v.replace(/\n{3,}/g, "\n\n").trim() : v.replace(/\s*\n\s*/g, " ").trim();
  if (!v) {
    if (f.optional) return "";
    throw new Invalid(path, `${f.label} is required.`);
  }
  const max = f.type === "image" ? 300 : (f as TextField).max;
  if (v.length > max) throw new Invalid(path, `${f.label} is too long (${v.length}/${max} characters).`);
  const bad = (msg: string) => new Invalid(path, `${f.label}: ${msg}`);
  switch (f.type) {
    case "email":
      if (!EMAIL.test(v)) throw bad("enter a valid email address.");
      break;
    case "time":
      if (!TIME.test(v)) throw bad("use a 24-hour time such as 09:30.");
      break;
    case "url": {
      let u: URL;
      try {
        u = new URL(v);
      } catch {
        throw bad("enter a full link starting with https://.");
      }
      if (u.protocol !== "https:" || u.username || u.password) throw bad("enter a full link starting with https://.");
      break;
    }
    case "image":
      if (!IMAGE_PATH.test(v) || v.includes("..")) throw bad("choose an image from the website.");
      break;
  }
  const pattern = (f as TextField).pattern;
  if (pattern && !pattern.test(v)) throw bad((f as TextField).hint || "the format is not valid.");
  return v;
}

function number(f: NumberField, raw: unknown, path: (string | number)[]): number {
  const n = typeof raw === "string" && raw.trim() ? Number(raw) : raw;
  if (typeof n !== "number" || !Number.isFinite(n)) throw new Invalid(path, `${f.label}: enter a number.`);
  if (n < f.min || n > f.max) throw new Invalid(path, `${f.label} must be between ${f.min} and ${f.max}.`);
  const decimals = Math.max(0, -Math.floor(Math.log10(f.step)));
  return Number(n.toFixed(decimals));
}

function field(f: Field, raw: unknown, path: (string | number)[]): unknown {
  switch (f.type) {
    case "number":
      return number(f, raw, path);
    case "strings": {
      if (raw !== undefined && !Array.isArray(raw)) throw new Invalid(path, `${f.label}: expected a list.`);
      // Each entry is checked like a text field of the item type (and `pattern`, when set).
      const entry: TextField = { key: f.key, label: f.label, type: f.item, max: f.itemMax, pattern: f.pattern, hint: f.hint, optional: true };
      const items = [...new Set(((raw as unknown[]) || []).map((x, i) => text(entry, x, [...path, i])).filter(Boolean))];
      if (!items.length && !f.optional) throw new Invalid(path, `Add at least one entry to ${f.label}.`);
      if (items.length > f.maxItems) throw new Invalid(path, `${f.label}: at most ${f.maxItems} entries.`);
      return items;
    }
    case "days": {
      if (raw !== undefined && !Array.isArray(raw)) throw new Invalid(path, `${f.label}: expected a list of days.`);
      const set = new Set(((raw as unknown[]) || []).filter((d) => typeof d === "string"));
      const days = DAYS.filter((d) => set.has(d));
      if (!days.length && !f.optional) throw new Invalid(path, `Choose at least one day for ${f.label}.`);
      return days;
    }
    case "lines": {
      if (raw !== undefined && !Array.isArray(raw)) throw new Invalid(path, `${f.label}: expected a list.`);
      const line: TextField = { key: f.key, label: f.label, type: "text", max: f.itemMax, optional: true };
      const lines = ((raw as unknown[]) || []).map((x, i) => text(line, x, [...path, i])).filter(Boolean);
      if (lines.length < f.minItems) throw new Invalid(path, `${f.label}: keep at least ${f.minItems} ${f.noun}${f.minItems === 1 ? "" : "s"}.`);
      if (lines.length > f.maxItems) throw new Invalid(path, `${f.label}: at most ${f.maxItems} ${f.noun}s.`);
      return lines;
    }
    case "list": {
      if (raw !== undefined && !Array.isArray(raw)) throw new Invalid(path, `${f.label}: expected a list.`);
      const list = (raw as unknown[]) || [];
      if (list.length > f.maxItems) throw new Invalid(path, `${f.label}: at most ${f.maxItems} ${f.noun}s.`);
      const out = list.map((item, i) => {
        if (!item || typeof item !== "object" || Array.isArray(item)) throw new Invalid([...path, i], `${f.label}: invalid entry.`);
        const o: Record<string, unknown> = {};
        for (const sub of f.fields) o[sub.key] = field(sub, (item as Record<string, unknown>)[sub.key], [...path, i, sub.key]);
        return o;
      });
      if (out.length < f.minItems) throw new Invalid(path, `${f.label}: keep at least ${f.minItems} ${f.noun}${f.minItems === 1 ? "" : "s"}.`);
      return out;
    }
    default:
      return text(f, raw, path);
  }
}

/** Validates and normalises the values of a group of fields (unknown keys are dropped). */
export function checkFields(title: string, fields: Field[], raw: unknown): { value: Record<string, unknown> } | { problem: FieldProblem } {
  try {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Invalid([], `${title}: missing.`);
    const value: Record<string, unknown> = {};
    for (const f of fields) value[f.key] = field(f, (raw as Record<string, unknown>)[f.key], [f.key]);
    return { value };
  } catch (e) {
    if (e instanceof Invalid) return { problem: { path: e.path, message: e.message } };
    throw e;
  }
}

/** Validates and normalises one section's values. */
export function checkSection(section: Section, raw: unknown): { value: Record<string, unknown> } | { problem: Problem } {
  const checked = checkFields(section.title, section.fields, raw);
  if ("problem" in checked) return { problem: { section: section.id, ...checked.problem } };
  const { value } = checked;
  if (section.id === "pages") value.items = (value.items as { title: string; description: string }[]).filter((p) => p.title || p.description);
  const cross = section.check?.(value);
  return cross ? { problem: { section: section.id, path: [cross.key], message: cross.message } } : { value };
}

/** Validates a whole settings object, returning the normalised settings or the first problem. */
export function checkSettings(raw: unknown): { settings: Settings } | { problem: Problem } {
  const out: Record<string, unknown> = {};
  for (const s of SECTIONS) {
    const r = checkSection(s, raw && typeof raw === "object" ? (raw as Record<string, unknown>)[s.id] : undefined);
    if ("problem" in r) return r;
    out[s.id] = r.value;
  }
  return { settings: out as Settings };
}

/** For the build: the settings, or an error naming the broken field. */
export function parseSettings(raw: unknown): Settings {
  const r = checkSettings(raw);
  if ("problem" in r) throw new Error(`${SETTINGS_PATH}: ${r.problem.section}.${r.problem.path.join(".")} — ${r.problem.message}`);
  return r.settings;
}

/** The file's text: stable key order and a trailing newline, so commits diff cleanly. */
export const serializeSettings = (s: Settings) => `${JSON.stringify(s, null, 2)}\n`;

/** Every image path in the values of a group of fields. */
export const fieldImages = (fields: Field[], value: Record<string, unknown>): string[] =>
  fields.flatMap((f) => {
    const v = value[f.key];
    if (f.type === "image") return typeof v === "string" && v ? [v] : [];
    return f.type === "list" && Array.isArray(v) ? v.flatMap((item) => fieldImages(f.fields, item as Record<string, unknown>)) : [];
  });

/** Every image path the settings refer to. */
export const settingsImages = (s: Settings): string[] => [
  ...new Set(SECTIONS.flatMap((sec) => fieldImages(sec.fields, s[sec.id] as unknown as Record<string, unknown>))),
];
