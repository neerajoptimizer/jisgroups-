import type { PostFile, PostMeta } from "../lib/blog-format";
import type { PageDraft } from "../lib/seo-checks";
import type { FieldProblem } from "../lib/settings-schema";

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
  listServicePages(): Promise<ListedServicePage[]>;
  getServicePage(path: string): Promise<ServicePageFile>;
  saveServicePage(input: SaveServicePageInput): Promise<SavedServicePage>;
  listActivity(limit?: number): Promise<Activity[]>;
}

/** `sha` identifies the saved version: the client sends it back to detect conflicting edits. */
export type SavedContent = { sha: string };
export type SavePostInput = { post: PostFile; text: string; isNew: boolean; baseSha: string; images: Upload[]; user: string };
export type SaveFileInput = { path: string; text: string; baseSha: string; images: Upload[]; message: string; user: string };
/** A new image sent with a save: `path` is where the website serves it (/images/<dir>/<name>). */
export type Upload = { path: string; base64: string };
/** What is being saved. Posts and service pages have an image folder of their own; settings use several. */
export type UploadScope = "blog" | "services" | "settings";
export const inScope = (scope: UploadScope, path: string) => scope === "settings" || path.startsWith(`/images/${scope}/`);
export type ListedPost = Omit<PostMeta, "related"> & { sha: string };
export type Activity = { sha: string; message: string; date: string; author: string };

/** A service page in the dashboard's list. `service` is empty for /services itself. */
export type ListedServicePage = {
  path: string;
  name: string;
  service: string;
  city?: string;
  /** The title as Google shows it. */
  title: string;
  /** The page has text written by an admin (other than its Google title and description). */
  edited: boolean;
  /** What could be better for search engines, in words. */
  suggestions: string[];
  updatedAt?: string;
  updatedBy?: string;
};
/** A service page as the editor opens it: its current text (`content`) and what it would be without its own changes. */
export type ServicePageFile = PageDraft & {
  path: string;
  name: string;
  builtIn: Record<string, unknown>;
  sha: string;
  updatedAt?: string;
  updatedBy?: string;
  /** Names of other service pages with the same Google title or description. */
  same: { title?: string; description?: string };
  /** On a service: how many of its city pages have a Google title or description of their own. */
  citySeo: { title: number; description: number };
};
export type SaveServicePageInput = {
  path: string;
  /** Every field that differs from the built-in text the editor opened. */
  content: Record<string, unknown>;
  seo: Record<string, unknown>;
  /** Removes the city pages' own Google titles or descriptions, so that they use the service's text for all city pages. */
  replaceCitySeo: ("title" | "description")[];
  baseSha: string;
  images: Upload[];
  user: string;
};
export type SavedServicePage = ServicePageFile & { unchanged?: boolean };

export class StoreError extends Error {
  constructor(
    public status: number,
    message: string,
    /** The form field that needs a fix. */
    public problem?: FieldProblem,
  ) {
    super(message);
  }
}
