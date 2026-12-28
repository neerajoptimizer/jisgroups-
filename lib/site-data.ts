import type { Settings } from "./settings-schema";

/**
 * Pure helpers that turn the saved site settings into what pages show. Safe in client components:
 * no database access here. Server code reads the current settings through lib/site.ts.
 */

/** Phone number in international form: "0120-4216290" → "+911204216290" (Indian numbers by default). */
export function e164(phone: string) {
  const d = phone.replace(/[^\d+]/g, "");
  if (d.startsWith("+")) return d;
  if (d.startsWith("00")) return `+${d.slice(2)}`;
  if (d.startsWith("0")) return `+91${d.slice(1)}`;
  return d.length === 10 ? `+91${d}` : `+${d}`;
}

/** The website's address, set per environment (not an admin setting). */
export const SITE_URL = ((typeof process !== "undefined" && process.env.NEXT_PUBLIC_SITE_URL) || "https://jisgroup.in").replace(/\/$/, "");

/** Site-wide details. Everything except the site URL comes from the settings admins edit at /admin. */
export function deriveSite({ business, contact, seo }: Settings) {
  const whatsappNumber = e164(contact.whatsapp).slice(1);
  return {
    name: business.name,
    legalName: business.legalName,
    shortName: business.shortName,
    alternateNames: business.alternateNames,
    url: SITE_URL,
    /** Empty when tracking is turned off. */
    gtmId: seo.gtmId,
    tagline: business.tagline,
    description: business.description,
    // Client-facing sales number (calls + WhatsApp)
    phone: contact.phone,
    phoneHref: `tel:${e164(contact.phone)}`,
    // Head office landline — operations team
    officePhone: contact.officePhone,
    officePhoneHref: `tel:${e164(contact.officePhone)}`,
    whatsapp: contact.whatsapp,
    whatsappNumber,
    whatsappHref: `https://wa.me/${whatsappNumber}${contact.whatsappMessage ? `?text=${encodeURIComponent(contact.whatsappMessage)}` : ""}`,
    emails: contact.emails,
    address: {
      street: contact.street,
      locality: contact.locality,
      region: contact.region,
      postalCode: contact.postalCode,
      country: contact.country,
      full: contact.fullAddress,
    },
    branchOfficeCities: contact.branchOfficeCities,
    geo: { lat: contact.lat, lng: contact.lng },
    hours: contact.hours,
    /** Structured opening hours for search engines. */
    openingHours: { days: contact.openingDays, opens: contact.opens, closes: contact.closes },
    mapEmbed: contact.mapEmbed,
    mapLink: contact.mapLink,
  };
}
export type Site = ReturnType<typeof deriveSite>;

/** A page's title as browsers and Google show it: with the business name at the end, once. */
export const fullTitle = (title: string, siteName: string) =>
  title.trim().toLowerCase().endsWith(siteName.trim().toLowerCase()) ? title.trim() : `${title.trim()} | ${siteName}`;

/** Search defaults set by admins. */
export function deriveSeo({ seo }: Settings) {
  return {
    shareImage: seo.shareImage,
    keywords: seo.keywords,
    googleVerification: seo.googleVerification || (typeof process !== "undefined" && process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION) || "",
    bingVerification: seo.bingVerification,
  };
}
export type SeoSettings = ReturnType<typeof deriveSeo>;

/** Title and description overrides per page path, set under Settings → Page titles. */
export const derivePageSeo = (settings: Settings): Record<string, { title: string; description: string }> =>
  Object.fromEntries(settings.pages.items.map(({ path, title, description }) => [path, { title, description }]));

const SOCIAL_LABELS: Record<keyof Settings["social"], string> = {
  linkedin: "LinkedIn",
  facebook: "Facebook",
  instagram: "Instagram",
  youtube: "YouTube",
  x: "X",
  googleBusiness: "Google",
};
/** The business's social profiles that are filled in. */
export const deriveSocialProfiles = ({ social }: Settings) =>
  (Object.keys(SOCIAL_LABELS) as (keyof Settings["social"])[]).filter((k) => social[k]).map((k) => ({ key: k, label: SOCIAL_LABELS[k], url: social[k] }));

/** The contact details client components show. The root layout passes them down (see SiteContact.tsx). */
export type SiteContact = { name: string; phone: string; phoneHref: string; whatsappHref: string; email: string; hours: string };
export const siteContact = (site: Site): SiteContact => ({
  name: site.name,
  phone: site.phone,
  phoneHref: site.phoneHref,
  whatsappHref: site.whatsappHref,
  email: site.emails[0],
  hours: site.hours,
});

export const nav = [
  { label: "Home", href: "/" },
  { label: "About", href: "/about" },
  { label: "Services", href: "/services", menu: "services" },
  { label: "Industries", href: "/industries", menu: "industries" },
  { label: "Locations", href: "/locations", menu: "locations" },
  { label: "Clients", href: "/clients" },
  { label: "Gallery", href: "/gallery" },
  { label: "Contact", href: "/contact" },
] as const;
