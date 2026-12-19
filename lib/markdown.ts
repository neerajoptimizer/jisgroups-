import { Marked } from "marked";
import { slugify } from "./blog-format";
import { SITE_URL } from "./site-data";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Links: web, email, phone, site-relative and in-page anchors. Anything else (javascript:, data:) is dropped. */
const SAFE_LINK = /^(?:https?:\/\/|mailto:|tel:|\/(?!\/)|#)/i;
const SAFE_IMAGE = /^(?:https:\/\/|\/(?!\/))/i;
const isExternal = (href: string) => /^https?:\/\//i.test(href) && !href.startsWith(SITE_URL);

/**
 * Renders blog Markdown to HTML for the website and the admin preview (so both look identical).
 * Raw HTML is shown as text, unsafe URLs are removed, and `#` headings become `<h2>` because the
 * page title is the only `<h1>`. `resolveImage` lets the editor preview images not yet uploaded.
 */
export function renderMarkdown(md: string, opts: { resolveImage?: (src: string) => string | undefined } = {}): string {
  const ids = new Map<string, number>();
  const marked = new Marked({ gfm: true, async: false });
  marked.use({
    renderer: {
      html({ text }) {
        return esc(text);
      },
      heading({ tokens, depth, text }) {
        const level = Math.min(Math.max(depth, 2), 4);
        const base = slugify(text.replace(/[*_`[\]]/g, "")) || "section";
        const n = ids.get(base) ?? 0;
        ids.set(base, n + 1);
        return `<h${level} id="${n ? `${base}-${n + 1}` : base}">${this.parser.parseInline(tokens)}</h${level}>\n`;
      },
      link({ href, title, tokens }) {
        const inner = this.parser.parseInline(tokens);
        if (!SAFE_LINK.test(href)) return inner;
        const t = title ? ` title="${esc(title)}"` : "";
        const ext = isExternal(href) ? ' target="_blank" rel="noopener noreferrer"' : "";
        return `<a href="${esc(href)}"${t}${ext}>${inner}</a>`;
      },
      image({ href, title, text }) {
        if (!SAFE_IMAGE.test(href)) return esc(text);
        const src = opts.resolveImage?.(href) ?? href;
        const t = title ? ` title="${esc(title)}"` : "";
        return `<img src="${esc(src)}" alt="${esc(text)}"${t} loading="lazy" decoding="async">`;
      },
    },
  });
  return marked.parse(md) as string;
}
