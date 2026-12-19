import { contentSeedDir, readContent, readSeedPosts, type StoredPost } from "../server/content-db";
import { parsePost, readMinutes, validatePost, type PostFile } from "./blog-format";

/**
 * Published blog posts, written in the /admin dashboard and stored in the content database.
 * Drafts are skipped. Posts are re-read whenever the database changes, so a save is live at once.
 */
export type Post = PostFile & { readMins: number };

let cache: { version: string; posts: Post[] } | undefined;

export function getPosts(): Post[] {
  return readContent(
    "the blog posts",
    (db) => {
      const version = db.version();
      if (cache?.version !== version) cache = { version, posts: published(db.posts()) };
      return cache.posts;
    },
    // The database is unavailable: keep the last posts read, else use this release's content/.
    () => (cache ??= { version: "seed", posts: published(readSeedPosts(contentSeedDir())) }).posts,
  );
}

function published(stored: Pick<StoredPost, "slug" | "text">[]): Post[] {
  return stored
    .map(({ slug, text }) => parsePost(slug, text))
    .filter((post) => !post.draft)
    .flatMap((post) => {
      // Saves are validated; this only skips a post edited by hand into an invalid state.
      const problem = validatePost(post);
      if (problem) {
        console.error(`[blog] Not showing post "${post.slug}": ${problem}`);
        return [];
      }
      return [{ ...post, readMins: readMinutes(post.body) }];
    })
    .sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
}

export const getPost = (slug: string) => getPosts().find((p) => p.slug === slug);
