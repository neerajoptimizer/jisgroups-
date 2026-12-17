/**
 * Blog post files: `content/blog/<slug>.md` — a front matter block with one JSON value per line
 * (which is also valid YAML), then the Markdown body. Shared by the site build, the admin page and
 * the admin API, so it must stay free of dependencies and Node-only APIs.
 */

export type PostMeta = {
  slug: string;
  title: string;
  /** Listing summary, and the meta description unless metaDescription is set. */
  description: string;
  /** Search-result title; the post title is used when empty. */
  metaTitle: string;
  /** Search-result description; the summary is used when empty. */
  metaDescription: string;
  /** Publication date, YYYY-MM-DD. */
  date: string;
  /** Cover image path under /images/. */
  image: string;
  /** Caption shown under the cover image (optional). */
  imageCaption: string;
  tags: string[];
  /** Service slugs shown as "Related services". */
  related: string[];
  author: string;
  /** Drafts are stored in the repository but never built into the website. */
  draft: boolean;
};

export type PostFile = PostMeta & { body: string };

export const BLOG_DIR = "content/blog";
/** Uploaded images are committed here and served from /images/blog/. */
export const BLOG_IMAGE_DIR = "public/images/blog";

export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** Site-relative image paths only: no protocol, no "..", no query string. */
export const IMAGE_PATH_RE = /^\/images\/(?:[a-z0-9_-]+\/)*[a-z0-9][a-z0-9_.-]*\.(?:jpe?g|png|webp|avif)$/i;

export const LIMITS = {
  slug: 100,
  title: 150,
  description: 300,
  metaTitle: 70,
  metaDescription: 200,
  imageCaption: 200,
  author: 80,
  tags: 8,
  tag: 40,
  related: 6,
  body: 100_000,
} as const;

const KEYS = ["title", "metaTitle", "description", "metaDescription", "date", "image", "imageCaption", "tags", "related", "author", "draft"] as const;
/** Optional keys are left out of the file when empty, so older posts keep their exact text. */
const OPTIONAL_KEYS: readonly string[] = ["metaTitle", "metaDescription", "imageCaption"];

export function slugify(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, LIMITS.slug)
    .replace(/-+$/, "");
}

export function readMinutes(body: string): number {
  const words = body.replace(/[#>*_`[\]()!-]/g, " ").split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

const oneLine = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");

/** Parses a front matter value: JSON when it is JSON, otherwise the plain YAML-style scalar or list. */
function value(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    const s = raw.trim();
    if (s === "true" || s === "false") return s === "true";
    if (s.startsWith("[") && s.endsWith("]"))
      return s
        .slice(1, -1)
        .split(",")
        .map((x) => x.trim().replace(/^["']|["']$/g, ""))
        .filter(Boolean);
    return s.replace(/^["']|["']$/g, "");
  }
}

const list = (v: unknown) => (Array.isArray(v) ? v : typeof v === "string" && v ? v.split(",") : []).map(oneLine).filter(Boolean);

export function parsePost(slug: string, text: string): PostFile {
  const src = text.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  const m = src.match(/^---\n([\s\S]*?)\n---[ \t]*(?:\n|$)([\s\S]*)$/);
  const fm: Record<string, unknown> = {};
  if (m)
    for (const line of m[1].split("\n")) {
      const i = line.indexOf(":");
      if (i > 0 && !line.startsWith("#")) fm[line.slice(0, i).trim()] = value(line.slice(i + 1));
    }
  return {
    slug,
    title: oneLine(fm.title),
    description: oneLine(fm.description),
    metaTitle: oneLine(fm.metaTitle),
    metaDescription: oneLine(fm.metaDescription),
    date: oneLine(fm.date),
    image: oneLine(fm.image),
    imageCaption: oneLine(fm.imageCaption),
    tags: list(fm.tags),
    related: list(fm.related),
    author: oneLine(fm.author),
    draft: fm.draft === true,
    body: (m ? m[2] : src).trim(),
  };
}

export function serializePost(p: PostFile): string {
  const fm = KEYS.filter((k) => !(OPTIONAL_KEYS.includes(k) && !p[k]))
    .map((k) => `${k}: ${JSON.stringify(p[k])}`)
    .join("\n");
  return `---\n${fm}\n---\n\n${p.body.replace(/\r\n?/g, "\n").trim()}\n`;
}

/** Cleans untrusted input into a PostFile (unknown keys dropped, strings trimmed). */
export function normalizePost(input: Record<string, unknown>): PostFile {
  return {
    slug: oneLine(input.slug),
    title: oneLine(input.title),
    description: oneLine(input.description),
    metaTitle: oneLine(input.metaTitle),
    metaDescription: oneLine(input.metaDescription),
    date: oneLine(input.date),
    image: oneLine(input.image),
    imageCaption: oneLine(input.imageCaption),
    tags: list(input.tags),
    related: list(input.related),
    author: oneLine(input.author),
    draft: input.draft === true,
    body: typeof input.body === "string" ? input.body.replace(/\r\n?/g, "\n").trim() : "",
  };
}

const validDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().startsWith(d);

/** Returns the first problem with a post, or null when it can be saved (drafts may be incomplete). */
export function validatePost(p: PostFile): string | null {
  if (!SLUG_RE.test(p.slug) || p.slug.length > LIMITS.slug) return "URL slug may contain only lowercase letters, numbers and single hyphens.";
  if (!p.title) return "Title is required.";
  if (p.title.length > LIMITS.title) return `Title must be at most ${LIMITS.title} characters.`;
  if (p.description.length > LIMITS.description) return `Summary must be at most ${LIMITS.description} characters.`;
  if (p.metaTitle.length > LIMITS.metaTitle) return `Meta title must be at most ${LIMITS.metaTitle} characters.`;
  if (p.metaDescription.length > LIMITS.metaDescription) return `Meta description must be at most ${LIMITS.metaDescription} characters.`;
  if (!validDate(p.date)) return "Date must be a valid date (YYYY-MM-DD).";
  if (p.image && !IMAGE_PATH_RE.test(p.image)) return "The cover image must be a JPG, PNG or WebP under /images/.";
  if (p.imageCaption.length > LIMITS.imageCaption) return `Cover image caption must be at most ${LIMITS.imageCaption} characters.`;
  // Drafts may be unfinished; a published post needs everything the website shows.
  if (!p.draft && !p.description) return "Add a summary before publishing (or save as a draft).";
  if (!p.draft && !p.image) return "Choose a cover image before publishing (or save as a draft).";
  if (p.author.length > LIMITS.author) return `Author must be at most ${LIMITS.author} characters.`;
  if (p.tags.length > LIMITS.tags) return `Use at most ${LIMITS.tags} tags.`;
  if (p.tags.some((t) => t.length > LIMITS.tag)) return `Each tag must be at most ${LIMITS.tag} characters.`;
  if (p.related.length > LIMITS.related || p.related.some((s) => !SLUG_RE.test(s))) return "Related services are invalid.";
  if (p.body.length > LIMITS.body) return `The article must be at most ${LIMITS.body.toLocaleString("en-IN")} characters.`;
  if (!p.draft && !p.body) return "Write the article before publishing it (or save it as a draft).";
  return null;
}
