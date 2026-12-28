import { parsePost, SLUG_RE } from "../lib/blog-format";
import { SETTINGS_PATH } from "../lib/settings-schema";
import { inScope, StoreError, type AdminStore, type ListedPost, type Upload, type UploadScope } from "./admin-store";
import { UPLOAD_PATH, versionId, type ContentDb, type ContentWrite } from "./content-db";
import { getServicePage, listServicePages, saveServicePage } from "./service-pages";

const MAX_IMAGES = 24;
const MAX_IMAGE_BASE64 = 4_200_000; // ≈3 MB decoded

/**
 * The admin dashboard's storage: the content database the website renders from. Every save
 * (content, its new images, a version-history entry and an activity line) is one transaction, and
 * the version check runs inside it, so concurrent editors cannot overwrite each other.
 */
export function createDbContentStore(db: ContentDb, mode: AdminStore["mode"]): AdminStore {
  const checkSlug = (slug: string) => {
    if (!SLUG_RE.test(slug) || slug.length > 100) throw new StoreError(400, "Invalid post.");
  };
  const checkSettingsPath = (path: string) => {
    if (path !== SETTINGS_PATH) throw new StoreError(400, "Only site settings can be read or saved here.");
  };

  /** Stores new images and returns how many were new. Re-sending an identical image is harmless; a different one under a used name is refused. */
  function saveImages(tx: ContentWrite, images: Upload[], scope: UploadScope, author: string) {
    if (images.length > MAX_IMAGES) throw new StoreError(400, `Attach at most ${MAX_IMAGES} new images per save.`);
    const seen = new Set<string>();
    let added = 0;
    for (const image of images) {
      if (!UPLOAD_PATH.test(image.path) || !inScope(scope, image.path) || seen.has(image.path))
        throw new StoreError(400, "Invalid image upload path.");
      if (!image.base64 || image.base64.length > MAX_IMAGE_BASE64 || !/^[A-Za-z0-9+/]+=*$/.test(image.base64))
        throw new StoreError(400, "Invalid image upload.");
      seen.add(image.path);
      const bytes = Buffer.from(image.base64, "base64");
      const existing = tx.upload(image.path);
      if (existing?.sha === versionId(bytes)) continue;
      if (existing) throw new StoreError(409, "An image with this name was already uploaded. Add the image again and save.");
      tx.putUpload(image.path, bytes, author);
      added++;
    }
    return added;
  }

  return {
    mode,

    listPosts: async (): Promise<ListedPost[]> =>
      db
        .posts()
        .map(({ slug, text, sha }) => {
          const { body, related, ...meta } = parsePost(slug, text);
          return { ...meta, sha };
        })
        .sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title)),

    getPost: async (slug) => {
      checkSlug(slug);
      const stored = db.post(slug);
      if (!stored) throw new StoreError(404, "This post no longer exists.");
      return { post: parsePost(slug, stored.text), sha: stored.sha };
    },

    savePost: async ({ post, text, isNew, baseSha, images, user }) => {
      checkSlug(post.slug);
      return db.write((tx) => {
        const current = tx.post(post.slug);
        if (isNew && current) throw new StoreError(409, "A post with this URL already exists. Change the URL slug.");
        if (!isNew && !current) throw new StoreError(409, "This post was deleted by someone else.");
        if (!isNew && current!.sha !== baseSha) throw new StoreError(409, "Someone else saved this post after you opened it. Reload it to see their changes.");
        saveImages(tx, images, "blog", user);
        const sha = tx.putPost(post.slug, text, user);
        const verb = isNew ? "add" : post.draft ? "update draft" : "update";
        tx.log(`blog: ${verb} "${post.title}" (${user} via admin)`, user);
        return { sha };
      });
    },

    deletePost: async (slug, baseSha, user) => {
      checkSlug(slug);
      return db.write((tx) => {
        const current = tx.post(slug);
        if (!current) throw new StoreError(404, "This post no longer exists.");
        if (current.sha !== baseSha) throw new StoreError(409, "Someone else changed this post. Reload the list and try again.");
        tx.deletePost(slug, user);
        tx.log(`blog: delete ${slug} (${user} via admin)`, user);
        return {};
      });
    },

    getFile: async (path) => {
      checkSettingsPath(path);
      return db.settings();
    },

    saveFile: async ({ path, text, baseSha, images, message, user }) => {
      checkSettingsPath(path);
      return db.write((tx) => {
        const current = tx.settings();
        if (!current) throw new StoreError(409, "The site settings are missing from the content database.");
        if (current.sha !== baseSha) throw new StoreError(409, "Someone else saved these settings after you opened them. Reload to see their changes.");
        saveImages(tx, images, "settings", user);
        const sha = tx.putSettings(text, user);
        tx.log(message, user);
        return { sha };
      });
    },

    listServicePages: async () => listServicePages(db),

    getServicePage: async (path) => getServicePage(db, path),

    saveServicePage: async ({ images, ...input }) => db.write((tx) => saveServicePage(tx, input, () => saveImages(tx, images, "services", input.user))),

    listActivity: async (limit = 30) => db.activity(Math.max(1, Math.min(limit, 500))),
  };
}
