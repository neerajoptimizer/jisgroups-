import type { City } from "./locations";
import { checkFields, sectionById, type Field, type FieldProblem, type ListField, type TextField } from "./settings-schema";

/**
 * Service pages: what admins can change on them (/admin → Service pages), the limits, and the text a
 * page writes itself where a field is empty. The website, the admin API and the admin forms all use
 * this module, so it never touches the database. The built-in text is in service-defaults.ts.
 */

export type IconName = "shield" | "sparkles" | "building" | "users" | "arrowUpDown" | "headset" | "wallet";

export type TitledText = { title: string; text: string };
export type Question = { q: string; a: string };
export type SeoText = { title: string; description: string };

/** What admins can change on a service page. Texts listed in autoTexts() may be empty. */
export type ServiceContent = {
  name: string;
  shortName: string;
  /** Main search phrase, e.g. "security guard services". */
  keyword: string;
  summary: string;
  image: string;
  imageAlt: string;

  heroEyebrow: string;
  heroTitle: string;
  heroSubtitle: string;
  heroPoints: string[];
  formTitle: string;
  staffLabel: string;

  overviewTitle: string;
  intro: string[];
  highlights: string[];
  rolesTitle: string;
  rolesText: string;
  roles: TitledText[];
  benefitsTitle: string;
  benefits: TitledText[];
  processTitle: string;
  process: string[];

  trustTitle: string;
  photosTitle: string;
  photosText: string;
  /** Empty: landing pages show gallery photos, other pages have no photo section. */
  photos: { src: string; alt: string }[];
  industriesTitle: string;
  locationsTitle: string;
  locationsText: string;

  faqTitle: string;
  faqs: Question[];
  /** Shown on /faq and the city pages. Empty: `faqs` (see sharedQuestions). */
  sharedFaqs: Question[];
  finalTitle: string;
  finalText: string;

  /** All city pages of the service at once, with {city} placeholders. Empty: the built-in text of local.ts. */
  cityHeroTitle: string;
  cityHeroSubtitle: string;
  cityOverviewTitle: string;
  cityIntro: string[];
  cityFaqs: Question[];
  citySeoTitle: string;
  citySeoDescription: string;

  /** Payroll page only. */
  flowTitle: string;
  flow: { title: string; text: string; sends: string }[];
  compareTitle: string;
  compareText: string;
  payrollFit: string;
  outsourcingFit: string;
  compare: { label: string; payroll: string; outsourcing: string }[];
};

export type Service = ServiceContent & {
  slug: string;
  icon: IconName;
  /** "landing": business quote form, client logos after the first screen, photos and a closing quote form. "payroll": a page of its own. */
  layout: "standard" | "landing" | "payroll";
  /** false: one page for all of India, without /services/<slug>/<city> pages (their copy is about staff on site). */
  cityPages: boolean;
  /** Position in menus. It also picks the variant of the built-in city text. */
  order: number;
  /** Landing pages: the gallery photos shown while `photos` is empty. */
  galleryPhotos: string[];
  /** Built-in description for search results. */
  seoDescription: string;
};

/** What admins can change on one city's page. The rest of it comes from the service. */
export type CityContent = Pick<ServiceContent, "heroTitle" | "heroSubtitle" | "overviewTitle" | "intro" | "faqs">;

/** What admins can change on /services. */
export type ListingContent = Pick<ServiceContent, "heroEyebrow" | "heroTitle" | "heroSubtitle" | "finalTitle" | "finalText"> & { tableTitle: string };

// ---------------------------------------------------------------------------------------------
// Text
// ---------------------------------------------------------------------------------------------

export const CTA_TEXT = "Our business team will contact you within 24 hours with a tailored proposal. No placement fee. No compliance burden. Just reliable people.";

/** The text a service page, or a city's page, writes itself where the admin left a field empty. */
export function autoTexts(s: Pick<Service, "name" | "shortName" | "keyword" | "summary" | "layout">, city?: City) {
  const where = city ? ` in ${city.name}` : "";
  const staff = s.shortName.toLowerCase();
  return {
    imageAlt: `${s.name}${where} — JIS staff on duty`,
    heroEyebrow: city ? `${city.name}, ${city.state}` : "Our Services",
    heroTitle: `${s.name}${where}`,
    heroSubtitle: city ? `Verified, trained and supervised ${staff} for offices, industries and institutions across ${city.name}. Proposal within 24 hours.` : s.summary,
    formTitle: `Get a quote for ${staff}${where}`,
    staffLabel: "Staff required",
    overviewTitle: city ? `Trusted ${s.keyword} company in ${city.name}` : `Professional ${s.keyword} by JIS`,
    rolesTitle: `${s.shortName} roles${where}`,
    rolesText: "Every role is filled with background-checked, trained and uniformed staff, supervised by JIS.",
    benefitsTitle: `Why businesses${where} choose JIS`,
    processTitle: "From enquiry to deployment",
    trustTitle: "Organisations that trust JIS",
    photosTitle: "Real JIS teams on real client sites",
    photosText: "Uniformed, trained and on duty at client workplaces.",
    industriesTitle: `${s.name} for every sector`,
    locationsTitle: city ? `${s.name} near ${city.name}` : `${s.name} across India`,
    locationsText: city ? `We also provide ${s.keyword} in these nearby cities.` : `Find ${s.keyword} in your city.`,
    faqTitle: `${s.shortName}${where}: FAQs`,
    finalTitle: `Need ${staff}${where}?`,
    finalText: s.layout === "landing" && !city ? "Proposal in 24 hours · Free site assessment" : CTA_TEXT,
  };
}
export type AutoTexts = ReturnType<typeof autoTexts>;

/** All the text of one page that depends on whether it is the service's page or a city's. */
export type PageText = AutoTexts & { intro: string[]; faqs: Question[] };

export function servicePageText(s: Service): PageText {
  const text = autoTexts(s);
  for (const key of Object.keys(text) as (keyof AutoTexts)[]) text[key] = s[key] || text[key];
  return { ...text, intro: s.intro, faqs: s.faqs };
}

/** The search title and description of a service page, unless an admin wrote others. */
export const serviceSeo = (s: Service): SeoText => ({
  title: `${s.name} in India`,
  description: s.seoDescription,
});

/** The service's questions on /faq; the first two are also on its city pages. */
export const sharedQuestions = (s: ServiceContent) => (s.sharedFaqs.length ? s.sharedFaqs : s.faqs);

// ---------------------------------------------------------------------------------------------
// Fields (drive both validation and the admin forms)
// ---------------------------------------------------------------------------------------------

/** One card of the admin form. */
export type PageSection = { id: string; title: string; description: string; fields: Field[] };

/** What {placeholders} in the text for all city pages stand for. */
export const CITY_PLACEHOLDERS = ["city", "state", "areas", "economy", "phone"] as const;
const placeholderList = CITY_PLACEHOLDERS.map((p) => `{${p}}`).join(", ");

/** Search title and description, with the limits of Settings → Page titles, where they are stored. */
export const SEO_FIELDS = (sectionById("pages")!.fields[0] as ListField).fields.filter((f) => f.key !== "path") as TextField[];

const titled: ListField["fields"] = [
  { key: "title", type: "text", label: "Heading", max: 80 },
  { key: "text", type: "textarea", label: "Text", max: 300, rows: 2 },
];
const question: ListField["fields"] = [
  { key: "q", type: "text", label: "Question", max: 200 },
  { key: "a", type: "textarea", label: "Answer", max: 1200, rows: 3 },
];
const faqs = (extra: Partial<ListField> & Pick<ListField, "key" | "label">): ListField => ({ type: "list", noun: "question", minItems: 1, maxItems: 20, title: "q", fields: question, ...extra });
const heading = (key: string, label = "Heading", extra: Partial<TextField> = {}): TextField => ({ key, type: "text", label, max: 140, optional: true, ...extra });
const intro: Field = { key: "intro", type: "lines", label: "Text", noun: "paragraph", minItems: 1, maxItems: 10, itemMax: 1500, rows: 4, help: "Use the main search phrase once in the first paragraph." };
const heroTitle = heading("heroTitle", "Main heading (H1)", { max: 100, help: "The most important heading for Google. Include the main search phrase." });
const heroSubtitle: TextField = { key: "heroSubtitle", type: "textarea", label: "Text under the heading", max: 320, rows: 2, optional: true };

/** The cards of a service's form, in the order of the page. */
function serviceSections({ layout, cityPages }: Pick<Service, "layout" | "cityPages">): PageSection[] {
  const payroll = layout === "payroll";
  const sections: (PageSection | false)[] = [
    {
      id: "details",
      title: "Service details",
      description: "The name, search phrase and photo, used on every page that mentions this service.",
      fields: [
        { key: "name", type: "text", label: "Service name", max: 60, half: true, help: "Shown in menus, headings and the leads you receive." },
        { key: "shortName", type: "text", label: "Short name", max: 40, half: true, help: "Used where space is short, e.g. “Security Guards in Noida”." },
        { key: "keyword", type: "text", label: "Main search phrase", max: 60, help: "What customers type in Google, in small letters, e.g. “security guard services”. Headings, city pages and the SEO checks use it." },
        { key: "summary", type: "textarea", label: "Short summary", max: 300, rows: 2, help: "Shown in the menu and on the Services page." },
        { key: "image", type: "image", label: "Main photo", dir: "services", width: 1600, aspect: "4/3", help: "Behind the main heading, on the service's cards and in link previews." },
        heading("imageAlt", "Photo description", { max: 160, help: "Describes the photo for Google Images and screen readers." }),
      ],
    },
    {
      id: "hero",
      title: "First screen",
      description: "The heading, points and form that visitors see first.",
      fields: [
        heading("heroEyebrow", "Small line above the heading", { max: 60 }),
        heroTitle,
        heroSubtitle,
        { key: "heroPoints", type: "lines", label: "Key points", noun: "point", minItems: 0, maxItems: 6, itemMax: 100, optional: true },
        heading("formTitle", "Form heading", { max: 80, half: true }),
        ...(layout === "standard" ? [] : [heading("staffLabel", "Name of the number field in the form", { max: 40, half: true })]),
      ],
    },
    {
      id: "overview",
      title: "Overview",
      description: "The introduction to the service.",
      fields: [
        payroll ? { key: "overviewTitle", type: "textarea", label: "Heading", max: 140, rows: 2, help: "Press Enter to start a new line." } : heading("overviewTitle"),
        intro,
        { key: "highlights", type: "lines", label: "Highlights", noun: "highlight", minItems: 1, maxItems: 12, itemMax: 90, help: "The first four are also on the service's card." },
      ],
    },
    payroll && {
      id: "flow",
      title: "How the money moves",
      description: "The three steps beside the overview.",
      fields: [
        { key: "flowTitle", type: "text", label: "Heading", max: 80 },
        {
          key: "flow",
          type: "list",
          label: "Steps",
          noun: "step",
          minItems: 3,
          maxItems: 3,
          title: "title",
          fields: [...titled, { key: "sends", type: "text", label: "What it sends to the next step", max: 40, optional: true }],
        },
      ],
    },
    {
      id: "roles",
      title: payroll ? "What's included" : "Staff roles",
      description: payroll ? "The work the service covers." : "The staff you provide. City pages show the same roles.",
      fields: [
        heading("rolesTitle"),
        { key: "rolesText", type: "textarea", label: "Text under the heading", max: 300, rows: 2, optional: true },
        { key: "roles", type: "list", label: payroll ? "Items" : "Roles", noun: payroll ? "item" : "role", minItems: 1, maxItems: 12, title: "title", fields: titled },
      ],
    },
    {
      id: "benefits",
      title: "Benefits and process",
      description: cityPages ? "Why to choose JIS, and the steps to start. City pages show the same lists." : "Why to choose JIS, and the steps to start.",
      fields: [
        heading("benefitsTitle", "Benefits heading"),
        { key: "benefits", type: "list", label: "Benefits", noun: "benefit", minItems: 1, maxItems: 12, title: "title", fields: titled },
        heading("processTitle", "Process heading"),
        { key: "process", type: "lines", label: "Steps", noun: "step", minItems: 1, maxItems: 10, itemMax: 200 },
      ],
    },
    payroll && {
      id: "compare",
      title: "Payroll or outsourcing",
      description: "The two options side by side.",
      fields: [
        { key: "compareTitle", type: "text", label: "Heading", max: 140 },
        { key: "compareText", type: "textarea", label: "Text under the heading", max: 300, rows: 2 },
        { key: "payrollFit", type: "text", label: "When to choose payroll", max: 140 },
        { key: "outsourcingFit", type: "text", label: "When to choose outsourcing", max: 140 },
        {
          key: "compare",
          type: "list",
          label: "Rows",
          noun: "row",
          minItems: 1,
          maxItems: 8,
          title: "label",
          fields: [
            { key: "label", type: "text", label: "Row", max: 40 },
            { key: "payroll", type: "text", label: "Payroll", max: 100, half: true },
            { key: "outsourcing", type: "text", label: "Outsourcing", max: 100, half: true },
          ],
        },
      ],
    },
    {
      id: "more",
      title: payroll ? "Client logos" : "Client logos, photos and more headings",
      description: payroll ? "The heading above the client logos." : "Headings of the shared parts of the page, and the page's photos.",
      fields: [
        heading("trustTitle", "Heading above the client logos"),
        ...(payroll
          ? []
          : ([
              heading("industriesTitle", "Industries heading"),
              heading("locationsTitle", "Cities heading"),
              { key: "locationsText", type: "textarea", label: "Text under the cities heading", max: 300, rows: 2, optional: true },
              heading("photosTitle", "Photos heading"),
              { key: "photosText", type: "textarea", label: "Text under the photos heading", max: 300, rows: 2, optional: true },
              {
                key: "photos",
                type: "list",
                label: "Photos",
                noun: "photo",
                minItems: 0,
                maxItems: 8,
                title: "alt",
                optional: true,
                help: layout === "landing" ? "While this is empty, four photos come from your Gallery." : "While this is empty, the page has no photo section.",
                fields: [
                  { key: "src", type: "image", label: "Photo", dir: "services", width: 1200, aspect: "4/5" },
                  { key: "alt", type: "text", label: "Description", max: 160 },
                ],
              },
            ] satisfies Field[])),
      ],
    },
    {
      id: "faqs",
      title: "Questions and answers",
      description: "Google can also read these as FAQs of the page.",
      fields: [
        heading("faqTitle"),
        faqs({ key: "faqs", label: "Questions on this page" }),
        faqs({
          key: "sharedFaqs",
          label: cityPages ? "Questions on the FAQs page and city pages" : "Questions on the FAQs page",
          minItems: 0,
          optional: true,
          help: `While this is empty, the questions above are used.${cityPages ? " City pages show the first two." : ""}`,
        }),
      ],
    },
    {
      id: "final",
      title: "End of the page",
      description: "The last call to action.",
      fields: [heading("finalTitle"), { key: "finalText", type: "textarea", label: "Text", max: 300, rows: 2, optional: true }],
    },
    cityPages && {
      id: "cities",
      title: "All city pages at once",
      description: `Text for every city page of this service. A city page you edit on its own keeps its own text. Write ${placeholderList} where the city's details go.`,
      fields: [
        heading("cityHeroTitle", "Main heading (H1)", { max: 120 }),
        { key: "cityHeroSubtitle", type: "textarea", label: "Text under the heading", max: 320, rows: 2, optional: true },
        heading("cityOverviewTitle", "Overview heading"),
        { key: "cityIntro", type: "lines", label: "Overview text", noun: "paragraph", minItems: 0, maxItems: 10, itemMax: 1500, rows: 4, optional: true, help: "While this is empty, the built-in text is used. It differs from city to city, which is better for Google." },
        faqs({ key: "cityFaqs", label: "Questions", minItems: 0, optional: true, help: "While this is empty, the built-in questions about price, areas and deployment are used." }),
        heading("citySeoTitle", "Google title", { max: 100 }),
        { key: "citySeoDescription", type: "textarea", label: "Google description", max: 260, rows: 3, optional: true },
      ],
    },
  ];
  return sections.filter((s) => !!s);
}

const CITY_SECTIONS: PageSection[] = [
  { id: "hero", title: "First screen", description: "The heading visitors see first.", fields: [heroTitle, heroSubtitle] },
  { id: "overview", title: "Overview", description: "Write about this city in your own words. Pages with their own text do better on Google.", fields: [heading("overviewTitle"), intro] },
  { id: "faqs", title: "Questions and answers", description: "Google can also read these as FAQs of the page.", fields: [faqs({ key: "faqs", label: "Questions" })] },
];

const LISTING_SECTIONS: PageSection[] = [
  { id: "hero", title: "First screen", description: "The heading visitors see first.", fields: [heading("heroEyebrow", "Small line above the heading", { max: 60 }), heroTitle, heroSubtitle] },
  { id: "table", title: "Services table", description: "The table is filled from your service pages.", fields: [heading("tableTitle")] },
  { id: "final", title: "End of the page", description: "The last call to action.", fields: [heading("finalTitle"), { key: "finalText", type: "textarea", label: "Text", max: 300, rows: 2, optional: true }] },
];

/** The cards of the form of a service's page, a city's page or (without a service) /services. */
export const formSections = ({ service, city }: { service?: Pick<Service, "layout" | "cityPages">; city?: City }): PageSection[] =>
  city ? CITY_SECTIONS : service ? serviceSections(service) : LISTING_SECTIONS;

/** Text for all city pages that Google expects to differ from page to page. */
const NAMES_THE_CITY = ["cityHeroTitle", "citySeoTitle", "citySeoDescription"];

/** Validates and normalises a page's content, or names the first problem. */
export function checkPageContent(sections: PageSection[], raw: unknown): { value: Record<string, unknown> } | { problem: FieldProblem } {
  const checked = checkFields("This page", sections.flatMap((s) => s.fields), raw);
  if ("problem" in checked) return checked;
  const cities = sections.find((s) => s.id === "cities");
  for (const f of cities?.fields ?? []) {
    const value = checked.value[f.key];
    const path = unknownPlaceholder(value, [f.key]);
    if (path) return { problem: { path, message: `${f.label}: only ${placeholderList} can be in curly brackets.` } };
    if (NAMES_THE_CITY.includes(f.key) && value && !String(value).includes("{city}"))
      return { problem: { path: [f.key], message: `${f.label}: write {city} where the city's name goes, so that every city page has its own.` } };
  }
  return checked;
}

/** The path of the first text with a {placeholder} that has no meaning. */
function unknownPlaceholder(value: unknown, path: (string | number)[]): (string | number)[] | null {
  if (typeof value === "string") {
    const rest = CITY_PLACEHOLDERS.reduce((text, p) => text.replaceAll(`{${p}}`, ""), value);
    return /[{}]/.test(rest) ? path : null;
  }
  for (const [key, item] of Object.entries((value ?? {}) as object)) {
    const found = unknownPlaceholder(item, [...path, Array.isArray(value) ? Number(key) : key]);
    if (found) return found;
  }
  return null;
}
