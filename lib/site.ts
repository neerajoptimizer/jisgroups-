import data from "../content/settings.json";
import type { Settings } from "./settings-schema";

/**
 * Site-wide details. Everything except the site URL and navigation comes from content/settings.json,
 * which admins edit at /admin (validated at build time in app/layout.tsx).
 */
const settings = data as Settings;
const { business, contact, seo, social } = settings;

/** Phone number in international form: "0120-4216290" → "+911204216290" (Indian numbers by default). */
export function e164(phone: string) {
  const d = phone.replace(/[^\d+]/g, "");
  if (d.startsWith("+")) return d;
  if (d.startsWith("00")) return `+${d.slice(2)}`;
  if (d.startsWith("0")) return `+91${d.slice(1)}`;
  return d.length === 10 ? `+91${d}` : `+${d}`;
}

const whatsappNumber = e164(contact.whatsapp).slice(1);

export const site = {
  name: business.name,
  legalName: business.legalName,
  shortName: business.shortName,
  alternateNames: business.alternateNames,
  url: ((typeof process !== "undefined" && process.env.NEXT_PUBLIC_SITE_URL) || "https://jisgroup.in").replace(/\/$/, ""),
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

/** Search defaults set by admins. */
export const seoSettings = {
  shareImage: seo.shareImage,
  keywords: seo.keywords,
  googleVerification: seo.googleVerification || (typeof process !== "undefined" && process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION) || "",
  bingVerification: seo.bingVerification,
};

/** Title and description overrides per page path, set under Settings → Page titles. */
export const pageSeo: Record<string, { title: string; description: string }> = Object.fromEntries(
  settings.pages.items.map(({ path, title, description }) => [path, { title, description }]),
);

const SOCIAL_LABELS: Record<keyof Settings["social"], string> = {
  linkedin: "LinkedIn",
  facebook: "Facebook",
  instagram: "Instagram",
  youtube: "YouTube",
  x: "X",
  googleBusiness: "Google",
};
/** The business's social profiles that are filled in. */
export const socialProfiles = (Object.keys(SOCIAL_LABELS) as (keyof Settings["social"])[])
  .filter((k) => social[k])
  .map((k) => ({ key: k, label: SOCIAL_LABELS[k], url: social[k] }));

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

/**
 * Licences & registrations shown as badges (footer, About page). Only entries with a number are
 * displayed.
 */
export const registrations = settings.registrations.items;
export const clients = settings.clients.items;
export const gallery = settings.gallery.items;
export const testimonials = settings.testimonials.items;
export const banners = settings.banners.items;
export const whyChoose = settings.highlights.whyChoose;
export const steps = settings.highlights.steps;
export const stats = settings.highlights.stats;
