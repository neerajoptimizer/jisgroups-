import { cityPageText, citySeo } from "./local";
import type { City } from "./locations";
import { servicePageText, serviceSeo, type CityContent, type SeoText, type Service } from "./service-content";
import { fullTitle } from "./site-data";

/**
 * SEO checks of the service pages, in simple words. The admin API runs them for the list of pages
 * and the page editor runs them while an admin types, so both always agree.
 */

/** What the checks look at. */
export type PageFacts = {
  /** Title and description as Google shows them. */
  title: string;
  description: string;
  /** Main heading (H1). */
  heading: string;
  /** The rest only for a service or city page. */
  phrase?: string;
  intro?: string;
  words?: number;
  questions?: number;
};

export type SeoCheck = { id: string; ok: boolean; text: string };

/** A service page as it would be with `content` (all texts of its form) and the admin's `seo` text. */
export type PageDraft = {
  service?: Service;
  city?: City;
  content: Record<string, unknown>;
  /** The admin's own title and description; empty where the built-in text is used. */
  seo: SeoText;
  /** The built-in title and description of /services. */
  listingSeo?: SeoText;
  siteName: string;
  phone: string;
};

/** The built-in title and description of a page being edited. */
export function draftSeo({ service, city, content, listingSeo, phone }: PageDraft): SeoText {
  if (!service) return listingSeo ?? { title: "", description: "" };
  return city ? citySeo(service, city, phone) : serviceSeo({ ...service, ...content });
}

export function pageFacts(draft: PageDraft): PageFacts {
  const { service, city, content, seo, siteName, phone } = draft;
  const builtIn = draftSeo(draft);
  const search = { title: fullTitle(seo.title || builtIn.title, siteName), description: seo.description || builtIn.description };
  if (!service) return { ...search, heading: String(content.heroTitle ?? "") };
  const s: Service = city ? service : { ...service, ...content };
  const text = city ? cityPageText(s, city, content as CityContent, phone) : servicePageText(s);
  return {
    ...search,
    heading: text.heroTitle,
    phrase: city ? `${s.keyword} in ${city.name}` : s.keyword,
    intro: text.intro[0] ?? "",
    words: words([text, s.highlights, s.roles, s.benefits, s.process, city?.areas, city ? [] : [s.heroPoints, s.flow, s.compare]]),
    questions: text.faqs.length,
  };
}

const TITLE = [30, 60];
const DESCRIPTION = [120, 160];
const WORDS = 300;
const QUESTIONS = 3;

export function seoChecks({ title, description, heading, phrase, intro, words, questions }: PageFacts): SeoCheck[] {
  const length = (id: string, name: string, value: string, [min, max]: number[]): SeoCheck => {
    const n = value.length;
    if (n < min) return { id, ok: false, text: `${name} is short (${n} characters). Use ${min} to ${max}.` };
    if (n > max) return { id, ok: false, text: `${name} is long (${n} characters). Google may cut it off after about ${max}.` };
    return { id, ok: true, text: `${name} has a good length (${n} characters).` };
  };
  const checks = [length("title", "Google title", title, TITLE), length("description", "Google description", description, DESCRIPTION)];
  if (phrase) {
    const uses = (id: string, value: string, where: string) => {
      const ok = hasPhrase(value, phrase);
      checks.push({ id, ok, text: ok ? `“${phrase}” is in the ${where}.` : `Use “${phrase}” in the ${where}.` });
    };
    uses("phrase-title", title, "Google title");
    uses("phrase-heading", heading, "main heading");
    uses("phrase-description", description, "Google description");
    uses("phrase-intro", intro ?? "", "first paragraph of the overview");
  }
  if (words !== undefined) checks.push({ id: "words", ok: words >= WORDS, text: words >= WORDS ? `The page has enough text (${words} words).` : `The page has little text (${words} words). Aim for ${WORDS} or more.` });
  if (questions !== undefined)
    checks.push({ id: "questions", ok: questions >= QUESTIONS, text: questions >= QUESTIONS ? `The page has ${questions} questions and answers.` : `Add questions and answers (${questions} now, aim for ${QUESTIONS} or more).` });
  return checks;
}

/** Added by the server, which knows the other pages. */
export const sameTextCheck = (what: "title" | "description", page: string): SeoCheck => ({
  id: `same-${what}`,
  ok: false,
  text: `“${page}” has the same Google ${what}. Give every page its own.`,
});

/** The words of a text in small letters without common endings, so "outsourced guards" has the words of "outsourcing guard". */
const stems = (text: string) => (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).map((word) => (word.length > 3 ? word.replace(/ies$/, "y").replace(/(?:ing|ed|es|e|s)$/, "") : word));
/** Words that make no difference to a search: "security guard company" also answers "security guard services". */
const MINOR = new Set(stems("in for of and the services company agency staff"));

/** Whether a text has every main word of a search phrase, in any order. */
export function hasPhrase(text: string, phrase: string): boolean {
  const found = new Set(stems(text));
  return stems(phrase).every((word) => MINOR.has(word) || found.has(word));
}

function words(value: unknown): number {
  if (typeof value === "string") return value.match(/[\p{L}\p{N}][\p{L}\p{N}’'×&/.-]*/gu)?.length ?? 0;
  return value && typeof value === "object" ? Object.values(value).reduce((sum: number, item) => sum + words(item), 0) : 0;
}
