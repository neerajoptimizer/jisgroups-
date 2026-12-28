import { cities, type City } from "./locations";
import { autoTexts, CITY_PLACEHOLDERS, sharedQuestions, type CityContent, type PageText, type Question, type SeoText, type Service } from "./service-content";

const cityIndex = (city: City) => cities.findIndex((c) => c.slug === city.slug);

const list = (arr: string[]) => (arr.length < 2 ? arr.join("") : `${arr.slice(0, -1).join(", ")} and ${arr[arr.length - 1]}`);

// ---- City pages of a service: /services/<slug>/<city> ----

function serviceCityIntro(service: Service, city: City): string[] {
  const areas = list(city.areas.slice(0, 4));
  const k = service.keyword;
  const variants = [
    [
      `Looking for reliable ${k} in ${city.name}? JIS Group deploys verified, trained and uniformed staff for businesses across ${city.name}, ${city.state} — from ${areas} to every major commercial and industrial pocket of the city.`,
      `${city.name} is home to ${city.economy}. These organisations need people they can trust on the ground every single day. Our ${service.shortName.toLowerCase()} teams follow the same SOPs, supervision and reporting we use for our corporate clients nationwide, with a dedicated account manager for your ${city.name} sites.`,
    ],
    [
      `JIS Group provides professional ${k} in ${city.name} for corporates, institutions and commercial establishments. Whether you operate a single office in ${city.areas[0]} or multiple sites across ${list(city.areas.slice(1, 5))}, we deliver trained staff with complete documentation and round-the-clock support.`,
      `With demand driven by ${city.economy}, businesses in ${city.name} need a partner that can deploy fast and replace quickly. That is exactly what JIS does — a customised proposal within 24 hours and staff on site within days, with no placement fee.`,
    ],
    [
      `Businesses in ${city.name} trust JIS for ${k} that is dependable, compliant and easy to manage. Our verified workforce serves clients in ${areas} and surrounding areas of ${city.state}, backed by a 24×7 operations desk.`,
      `From ${city.economy}, every ${city.name} facility has different needs. We start with a free site assessment, design a deployment plan around your shifts and footfall, and take complete responsibility for wages, statutory compliance and replacements.`,
    ],
  ];
  return variants[(cityIndex(city) + service.order) % variants.length];
}

function serviceCityFaqs(service: Service, city: City): Question[] {
  return [
    {
      q: `How much do ${service.keyword} cost in ${city.name}?`,
      a: `Pricing depends on the number of staff, shift duration, skill level and the minimum wages notified for ${city.state}. Share your requirement and we will send a transparent, itemised proposal within 24 hours.`,
    },
    {
      q: `Which areas of ${city.name} do you cover?`,
      a: `We cover all of ${city.name}, including ${list(city.areas)}, and nearby industrial and residential zones.`,
    },
    {
      q: `How quickly can JIS deploy ${service.shortName.toLowerCase()} in ${city.name}?`,
      a: `You receive a customised proposal within 24 hours. Once the work order is confirmed, verified staff are typically deployed within a few days, depending on headcount.`,
    },
    {
      q: `Are your ${service.shortName.toLowerCase()} staff in ${city.name} verified?`,
      a: `Yes. Every staff member is background-checked and trained before deployment, and works under a supervisor with regular site checks and reporting.`,
    },
    ...sharedQuestions(service).slice(0, 2),
  ];
}

/** Puts a city's details into text written for all city pages (see CITY_PLACEHOLDERS). */
function fill(text: string, city: City, phone: string) {
  const values: Record<(typeof CITY_PLACEHOLDERS)[number], string> = { city: city.name, state: city.state, areas: list(city.areas), economy: city.economy, phone };
  return CITY_PLACEHOLDERS.reduce((t, p) => t.replaceAll(`{${p}}`, values[p]), text);
}

/** A city page's text before the page's own changes: the admin's text for all city pages, else the built-in text. */
export function cityContent(service: Service, city: City, phone: string): CityContent {
  const auto = autoTexts(service, city);
  const own = (text: string) => fill(text, city, phone);
  return {
    heroTitle: own(service.cityHeroTitle) || auto.heroTitle,
    heroSubtitle: own(service.cityHeroSubtitle) || auto.heroSubtitle,
    overviewTitle: own(service.cityOverviewTitle) || auto.overviewTitle,
    intro: service.cityIntro.length ? service.cityIntro.map(own) : serviceCityIntro(service, city),
    faqs: service.cityFaqs.length ? service.cityFaqs.map(({ q, a }) => ({ q: own(q), a: own(a) })) : serviceCityFaqs(service, city),
  };
}

/** Everything a city page shows. `changes`: what an admin changed on this page only. */
export function cityPageText(service: Service, city: City, changes: Partial<CityContent>, phone: string): PageText {
  const auto = autoTexts(service, city);
  return {
    ...auto,
    // These two never name the city, so the service's own text fits here too.
    rolesText: service.rolesText || auto.rolesText,
    processTitle: service.processTitle || auto.processTitle,
    ...cityContent(service, city, phone),
    ...changes,
  };
}

/** The search title and description of a city page, unless an admin wrote others for it. */
export function citySeo(service: Service, city: City, phone: string): SeoText {
  return {
    title: fill(service.citySeoTitle, city, phone) || `${service.name} in ${city.name}`,
    description: fill(service.citySeoDescription, city, phone) || cityDescription(service, city, phone),
  };
}

/** The built-in text for all city pages with its {placeholders}, as the admin form shows it. */
export function cityTemplateTexts(service: Service) {
  const city: City = { slug: "", name: "{city}", state: "{state}", region: "North India", areas: [], economy: "{economy}" };
  const { heroTitle, heroSubtitle, overviewTitle } = autoTexts(service, city);
  const seo = citySeo({ ...service, citySeoTitle: "", citySeoDescription: "" }, city, "{phone}");
  return { cityHeroTitle: heroTitle, cityHeroSubtitle: heroSubtitle, cityOverviewTitle: overviewTitle, citySeoTitle: seo.title, citySeoDescription: seo.description };
}

/** Google shows about 160 characters, so this names some of the city's areas only where they fit. */
function cityDescription(service: Service, city: City, phone: string) {
  const place = city.name === city.state ? city.name : `${city.name}, ${city.state}`;
  const variants = [` Proposal in 24 hours. Call ${phone}.`, " Proposal in 24 hours.", ""].flatMap((end) =>
    [3, 2, 0].map((n) => {
      const areas = n && city.areas.length >= n ? ` in ${list(city.areas.slice(0, n))}` : "";
      return `Hire trusted ${service.keyword} in ${place}. Verified, trained & supervised staff${areas}.${end}`;
    }),
  );
  return variants.find((text) => text.length <= 160) ?? variants[variants.length - 1];
}

// ---- City pages: /locations/<city> ----

export function cityIntro(city: City): string[] {
  return [
    `JIS Group offers end-to-end security, housekeeping, facility management and manpower outsourcing services in ${city.name}, ${city.state}. ${
      city.hq
        ? `Our head office is right here in ${city.name}, so our operations team is never far from your site.`
        : `Backed by our head office in Noida and our PAN India operations network, we serve clients across ${city.name} with the same quality standards.`
    }`,
    `${city.name}'s economy is powered by ${city.economy}. We support these organisations with verified, trained and uniformed staff — from security guards and lady guards to housekeeping executives, lift operators, receptionists and facility supervisors — across ${list(city.areas)}.`,
  ];
}

export function cityFaqs(city: City, phone: string) {
  return [
    {
      q: `Do you provide security guards and housekeeping staff in ${city.name}?`,
      a: `Yes. JIS provides security guards, housekeeping staff, facility management teams, lift operators and admin support staff across ${city.name}, ${city.state}.`,
    },
    {
      q: `Can you manage multiple sites in ${city.name} and other cities?`,
      a: `Yes. With PAN India capability, we manage multi-site contracts with centralised billing, a single account manager and consistent SOPs across all locations.`,
    },
    {
      q: `How do I get a quotation for ${city.name}?`,
      a: `Fill in the enquiry form on this page or call ${phone}. Our team will share a customised proposal within 24 hours.`,
    },
  ];
}
