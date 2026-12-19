import type { PostFile, PostMeta } from "../lib/blog-format";

/**
 * What the admin dashboard's API needs from content storage. The only implementation is the
 * database store (server/db-content-store.ts); the website reads the same database, so a save is
 * live as soon as it returns.
 */
export interface AdminStore {
  /** "local": the development database in this checkout. "database": the production website's database. */
  readonly mode: "local" | "database";
  listPosts(): Promise<ListedPost[]>;
  getPost(slug: string): Promise<{ post: PostFile; sha: string }>;
  savePost(input: SavePostInput): Promise<SavedContent>;
  deletePost(slug: string, baseSha: string, user: string): Promise<Record<string, never>>;
  /** Site settings with their version id, or null when they are missing. */
  getFile(path: string): Promise<{ text: string; sha: string } | null>;
  saveFile(input: SaveFileInput): Promise<SavedContent>;
  listActivity(limit?: number): Promise<Activity[]>;
}

/** `sha` identifies the saved version: the client sends it back to detect conflicting edits. */
export type SavedContent = { sha: string };
export type SavePostInput = { post: PostFile; text: string; isNew: boolean; baseSha: string; images: Upload[]; user: string };
export type SaveFileInput = { path: string; text: string; baseSha: string; images: Upload[]; message: string; user: string };
/** A new image sent with a save: `path` is where the website serves it (/images/<dir>/<name>). */
export type Upload = { path: string; base64: string };
export type ListedPost = Omit<PostMeta, "related"> & { sha: string };
export type Activity = { sha: string; message: string; date: string; author: string };

export class StoreError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
