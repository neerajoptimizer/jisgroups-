import fs from "node:fs";
import path from "node:path";
import { BLOG_DIR, parsePost, readMinutes, validatePost, type PostFile } from "./blog-format";

/**
 * Blog posts are Markdown files in content/blog/, written in the /admin dashboard or by hand.
 * Production reads them at build time; development rereads them so local CMS saves are visible.
 * Drafts are skipped. An invalid file fails the build rather than publishing a broken page.
 */
export type Post = PostFile & { readMins: number };

function load(): Post[] {
  const dir = path.join(process.cwd(), BLOG_DIR);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".md"))
    .map((f) => parsePost(f.slice(0, -3), fs.readFileSync(path.join(dir, f), "utf8")))
    .filter((p) => !p.draft)
    .map((post) => {
      const problem = validatePost(post);
      if (problem) throw new Error(`${BLOG_DIR}/${post.slug}.md: ${problem}`);
      return { ...post, readMins: readMinutes(post.body) };
    })
    .sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
}

const builtPosts = process.env.NODE_ENV === "production" ? load() : null;

export const getPosts = (): Post[] => builtPosts ?? load();

export const getPost = (slug: string) => getPosts().find((p) => p.slug === slug);
