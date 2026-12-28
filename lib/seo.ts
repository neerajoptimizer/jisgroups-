import type { Metadata } from "next";
import { e164, getPageSeo, getSocialProfiles, seoSettings, site } from "./site";
import { fullTitle, SITE_URL } from "./site-data";

export const absoluteUrl = (path = "/") => `${SITE_URL}${path === "/" ? "" : path}`;

export function buildMetadata({
  title: defaultTitle,
  description: defaultDescription,
  path,
  image = seoSettings.shareImage,
  keywords,
  type = "website",
}: {
  title: string;
  description: string;
  path: string;
  image?: string;
  keywords?: string[];
  type?: "website" | "article";
}): Metadata {
  const url = absoluteUrl(path);
  // Admins can replace any page's title and description from the dashboard (Settings → Page titles).
  const override = getPageSeo(path);
  const title = override?.title || defaultTitle;
  const description = override?.description || defaultDescription;
  return {
    // The root layout adds the business name to titles. One that already ends with it stays as it is.
    title: title === fullTitle(title, site.name) ? { absolute: title } : title,
    description,
    keywords,
    alternates: { canonical: url },
    openGraph: {
      title,
      description,
      url,
      type,
      siteName: site.name,
      locale: "en_IN",
      images: [{ url: image, alt: title }],
    },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

const orgId = `${SITE_URL}/#organization`;
const DAY_NAMES: Record<string, string> = { Mo: "Monday", Tu: "Tuesday", We: "Wednesday", Th: "Thursday", Fr: "Friday", Sa: "Saturday", Su: "Sunday" };

export const organizationSchema = () => {
  const socialProfiles = getSocialProfiles();
  return {
  "@context": "https://schema.org",
  "@type": ["Organization", "LocalBusiness", "ProfessionalService"],
  "@id": orgId,
  name: site.name,
  legalName: site.legalName,
  alternateName: site.alternateNames.length ? site.alternateNames : undefined,
  url: site.url,
  logo: absoluteUrl("/images/logo.png"),
  image: absoluteUrl(seoSettings.shareImage),
  description: site.description,
  telephone: e164(site.phone),
  email: site.emails[0],
  priceRange: "₹₹",
  address: {
    "@type": "PostalAddress",
    streetAddress: site.address.street,
    addressLocality: site.address.locality,
    addressRegion: site.address.region,
    postalCode: site.address.postalCode,
    addressCountry: site.address.country,
  },
  geo: { "@type": "GeoCoordinates", latitude: site.geo.lat, longitude: site.geo.lng },
  areaServed: { "@type": "Country", name: "India" },
  openingHoursSpecification: [
    {
      "@type": "OpeningHoursSpecification",
      dayOfWeek: site.openingHours.days.map((d) => DAY_NAMES[d]),
      opens: site.openingHours.opens,
      closes: site.openingHours.closes,
    },
  ],
  contactPoint: [
    {
      "@type": "ContactPoint",
      telephone: e164(site.phone),
      contactType: "sales",
      areaServed: "IN",
      availableLanguage: ["English", "Hindi"],
      url: `https://wa.me/${site.whatsappNumber}`,
    },
    {
      "@type": "ContactPoint",
      telephone: e164(site.officePhone),
      contactType: "customer support",
      name: "Head Office — Operations",
      areaServed: "IN",
      availableLanguage: ["English", "Hindi"],
    },
  ],
  hasMap: site.mapLink,
  sameAs: socialProfiles.length ? socialProfiles.map((p) => p.url) : undefined,
  };
};

export const websiteSchema = () => ({
  "@context": "https://schema.org",
  "@type": "WebSite",
  "@id": `${site.url}/#website`,
  url: site.url,
  name: site.name,
  publisher: { "@id": orgId },
  inLanguage: "en-IN",
});

export const breadcrumbSchema = (items: { name: string; path: string }[]) => ({
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: items.map((it, i) => ({
    "@type": "ListItem",
    position: i + 1,
    name: it.name,
    item: absoluteUrl(it.path),
  })),
});

export const faqSchema = (faqs: { q: string; a: string }[]) => ({
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: faqs.map((f) => ({
    "@type": "Question",
    name: f.q,
    acceptedAnswer: { "@type": "Answer", text: f.a },
  })),
});

export const serviceSchema = ({
  name,
  description,
  path,
  area,
}: {
  name: string;
  description: string;
  path: string;
  area?: { name: string; state: string };
}) => ({
  "@context": "https://schema.org",
  "@type": "Service",
  name,
  serviceType: name,
  description,
  url: absoluteUrl(path),
  provider: { "@id": orgId },
  areaServed: area
    ? {
        "@type": "City",
        name: area.name,
        containedInPlace: { "@type": "State", name: area.state },
      }
    : { "@type": "Country", name: "India" },
});

export const articleSchema = ({
  title,
  description,
  path,
  image,
  date,
  author,
}: {
  title: string;
  description: string;
  path: string;
  image: string;
  date: string;
  author?: string;
}) => ({
  "@context": "https://schema.org",
  "@type": "BlogPosting",
  headline: title,
  description,
  image: absoluteUrl(image),
  datePublished: date,
  dateModified: date,
  mainEntityOfPage: absoluteUrl(path),
  author: author && author !== site.name ? { "@type": "Person", name: author } : { "@type": "Organization", name: site.name, url: site.url },
  publisher: { "@id": orgId },
});
