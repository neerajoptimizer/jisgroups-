import { createHash, randomUUID } from "node:crypto";
import { lstatSync, realpathSync } from "node:fs";
import * as fs from "node:fs/promises";
import path from "node:path";
import { BLOG_DIR, parsePost, SLUG_RE } from "../lib/blog-format";
import { SETTINGS_PATH, UPLOAD_DIRS } from "../lib/settings-schema";
import { StoreError, type Activity, type AdminStore, type Upload } from "./content-store";

const ACTIVITY = ".jis-admin/activity.json";
const queues = new Map<string, Promise<unknown>>();
const imagePath = new RegExp(`^public/images/(?:${UPLOAD_DIRS.join("|")})/[a-z0-9][a-z0-9-]{0,99}\\.(?:webp|jpg|jpeg|png)$`);
const missing = (error: unknown) => (error as NodeJS.ErrnoException)?.code === "ENOENT";
const hash = (data: Buffer) => createHash("sha1").update(`blob ${data.length}\0`).update(data).digest("hex");
type Change = { path: string; data: Buffer | null };

/** Real development storage. The caller must explicitly select it and supply the workspace root. */
export function createLocalContentStore(rootPath: string): AdminStore {
  if (!path.isAbsolute(rootPath)) throw new StoreError(400, "The local content root must be an absolute directory.");
  const root = realpathSync(rootPath);
  if (!lstatSync(root).isDirectory()) throw new StoreError(400, "The local content root must be a directory.");

  const relative = (value: string) => {
    if (!value || value.includes("\\") || value.split("/").some((part) => !part || part === "." || part === "..") || path.isAbsolute(value))
      throw new StoreError(400, "Invalid local content path.");
    const absolute = path.resolve(root, value);
    if (!absolute.startsWith(root + path.sep)) throw new StoreError(400, "The content path is outside the workspace.");
    return absolute;
  };

  /** Check every existing path component, including the final file, without following links. */
  async function safePath(value: string, directory = false) {
    const absolute = relative(value);
    const parts = value.split("/");
    for (let i = 0; i < parts.length; i++) {
      try {
        const info = await fs.lstat(path.join(root, ...parts.slice(0, i + 1)));
        if (info.isSymbolicLink()) throw new StoreError(400, "Local content paths cannot include symbolic links.");
        const needsDirectory = i < parts.length - 1 || directory;
        if (needsDirectory ? !info.isDirectory() : !info.isFile())
          throw new StoreError(400, "A local content path has an unexpected file type.");
      } catch (error) {
        if (!missing(error)) throw error;
        break;
      }
    }
    return absolute;
  }

  async function ensureDirectory(value: string) {
    const parts = value.split("/");
    for (let i = 1; i <= parts.length; i++) {
      const part = parts.slice(0, i).join("/");
      const absolute = await safePath(part, true);
      try { await fs.mkdir(absolute, { mode: value.startsWith(".jis-admin") ? 0o700 : 0o755 }); }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error; }
      await safePath(part, true);
    }
  }

  async function read(value: string): Promise<Buffer | null> {
    try { return await fs.readFile(await safePath(value)); }
    catch (error) { if (missing(error)) return null; throw error; }
  }

  const textPath = (value: string) => {
    if (value !== SETTINGS_PATH && !/^content\/blog\/[a-z0-9]+(?:-[a-z0-9]+)*\.md$/.test(value))
      throw new StoreError(400, "Only local site settings and blog posts can be read here.");
    return value;
  };
  const postPath = (slug: string) => {
    if (!SLUG_RE.test(slug) || slug.length > 100) throw new StoreError(400, "Invalid post.");
    return `${BLOG_DIR}/${slug}.md`;
  };

  async function getFile(value: string) {
    const data = await read(textPath(value));
    return data ? { text: data.toString("utf8"), sha: hash(data) } : null;
  }

  async function postFiles() {
    try { return (await fs.readdir(await safePath(BLOG_DIR, true))).filter((name) => /^[a-z0-9]+(?:-[a-z0-9]+)*\.md$/.test(name)); }
    catch (error) { if (missing(error)) return []; throw error; }
  }

  async function activity(): Promise<Activity[]> {
    const bytes = await read(ACTIVITY);
    if (!bytes) return [];
    let items: unknown;
    try { items = JSON.parse(bytes.toString("utf8")); }
    catch { throw new StoreError(500, "The local activity log is not valid JSON. Restore .jis-admin/activity.json from its backup."); }
    if (!Array.isArray(items) || items.some((item) => !item || ["sha", "message", "date", "author", "url"].some((key) => typeof item[key] !== "string")))
      throw new StoreError(500, "The local activity log has an invalid format.");
    return items;
  }

  function uploads(images: Upload[], scope: "blog" | "settings"): Change[] {
    if (images.length > 24) throw new StoreError(400, "Attach at most 24 new images per save.");
    const seen = new Set<string>();
    return images.map((image) => {
      if (!imagePath.test(image.repoPath) || (scope === "blog" && !image.repoPath.startsWith("public/images/blog/")) || seen.has(image.repoPath))
        throw new StoreError(400, "Invalid local image upload path.");
      if (!image.base64 || image.base64.length > 4_200_000 || !/^[A-Za-z0-9+/]+=*$/.test(image.base64))
        throw new StoreError(400, "Invalid local image upload.");
      seen.add(image.repoPath);
      return { path: image.repoPath, data: Buffer.from(image.base64, "base64") };
    });
  }

  /** Serialize readers and writers across all store instances pointing at this workspace. */
  function serial<T>(action: () => Promise<T>): Promise<T> {
    const previous = queues.get(root) ?? Promise.resolve();
    const next = previous.catch(() => undefined).then(action);
    queues.set(root, next);
    void next.finally(() => { if (queues.get(root) === next) queues.delete(root); }).catch(() => undefined);
    return next;
  }

  async function replace(value: string, bytes: Buffer) {
    await ensureDirectory(path.posix.dirname(value));
    const temporary = `${path.posix.dirname(value)}/.jis-${randomUUID()}.tmp`;
    await fs.writeFile(await safePath(temporary), bytes, { flag: "wx", mode: value.startsWith(".jis-admin") ? 0o600 : 0o644 });
    try { await fs.rename(await safePath(temporary), await safePath(value)); }
    finally { await fs.unlink(await safePath(temporary)).catch((error) => { if (!missing(error)) throw error; }); }
  }

  /** Stage all files and a durable backup before replacing any content; undo a partially applied save. */
  async function transaction(changes: Change[], message: string, author: string) {
    const date = new Date().toISOString();
    const entry: Activity = { sha: createHash("sha1").update(`${date}:${randomUUID()}:${message}`).digest("hex"), message, date, author, url: "" };
    const history = [entry, ...await activity()].slice(0, 500);
    const all = [...changes, { path: ACTIVITY, data: Buffer.from(JSON.stringify(history, null, 2) + "\n") }];
    const id = randomUUID();
    const backupDirectory = `.jis-admin/transactions/${id}`;
    await ensureDirectory(backupDirectory);
    const prepared: { path: string; before: Buffer | null; after: Buffer | null; stage: string | null }[] = [];
    const applied: typeof prepared = [];
    let keepBackup = false;
    try {
      for (const [index, change] of all.entries()) {
        const before = await read(change.path);
        await ensureDirectory(path.posix.dirname(change.path));
        if (before !== null) await fs.writeFile(await safePath(`${backupDirectory}/${index}.bak`), before, { flag: "wx", mode: 0o600 });
        const stage = change.data === null ? null : `${path.posix.dirname(change.path)}/.jis-${id}-${index}.tmp`;
        prepared.push({ path: change.path, before, after: change.data, stage });
        if (stage) await fs.writeFile(await safePath(stage), change.data!, { flag: "wx", mode: change.path.startsWith(".jis-admin") ? 0o600 : 0o644 });
      }
      await fs.writeFile(await safePath(`${backupDirectory}/manifest.json`), JSON.stringify(prepared.map((file, index) => ({ path: file.path, backup: file.before === null ? null : `${index}.bak`, stage: file.stage })), null, 2), { flag: "wx", mode: 0o600 });
      for (const file of prepared) {
        // Also catches an external edit made while files were being staged.
        const current = await read(file.path);
        if (current === null ? file.before !== null : file.before === null || !current.equals(file.before))
          throw new StoreError(409, "A local file changed while saving. Reload and try again.");
        if (file.stage) await fs.rename(await safePath(file.stage), await safePath(file.path));
        else await fs.unlink(await safePath(file.path));
        applied.push(file);
      }
    } catch (error) {
      for (const file of applied.reverse()) {
        try {
          const current = await read(file.path);
          if (file.after === null ? current !== null : current === null || !current.equals(file.after))
            throw new StoreError(409, "A local file changed during rollback.");
          if (file.before !== null) await replace(file.path, file.before);
          else await fs.unlink(await safePath(file.path));
        } catch { keepBackup = true; }
      }
      if (keepBackup) throw new StoreError(500, `The local save could not be restored completely. Original files are backed up in ${backupDirectory}.`);
      throw error;
    } finally {
      for (const file of prepared) if (file.stage) {
        try { await fs.unlink(await safePath(file.stage)); }
        catch (error) { if (!missing(error)) keepBackup = true; }
      }
      if (!keepBackup) {
        try { await fs.rm(await safePath(backupDirectory, true), { recursive: true, force: true }); }
        catch { console.warn(`[admin] Local save backup retained at ${backupDirectory}.`); }
      }
    }
  }

  return {
    mode: "local",
    listPosts: () => serial(async () => {
      const result = [];
      for (const name of await postFiles()) {
        const file = await getFile(`${BLOG_DIR}/${name}`);
        if (!file) continue;
        const { body, related, ...meta } = parsePost(name.slice(0, -3), file.text);
        result.push({ ...meta, sha: file.sha });
      }
      return result.sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
    }),
    getPost: (slug) => serial(async () => {
      const file = await getFile(postPath(slug));
      if (!file) throw new StoreError(404, "This post no longer exists.");
      return { post: parsePost(slug, file.text), sha: file.sha };
    }),
    savePost: (input) => serial(async () => {
      const value = postPath(input.post.slug);
      const current = await getFile(value);
      if (input.isNew && current) throw new StoreError(409, "A post with this URL already exists. Change the URL slug.");
      if (!input.isNew && !current) throw new StoreError(409, "This post was deleted by someone else.");
      if (!input.isNew && current!.sha !== input.baseSha) throw new StoreError(409, "Someone else saved this post after you opened it. Reload it to see their changes.");
      const verb = input.isNew ? "add" : input.post.draft ? "update draft" : "update";
      const data = Buffer.from(input.text);
      await transaction([{ path: value, data }, ...uploads(input.images, "blog")], `blog: ${verb} "${input.post.title}" (${input.user} via admin)`, input.user);
      return { sha: hash(data) };
    }),
    deletePost: (slug, baseSha, user) => serial(async () => {
      const value = postPath(slug);
      const current = await getFile(value);
      if (!current) throw new StoreError(404, "This post no longer exists.");
      if (current.sha !== baseSha) throw new StoreError(409, "Someone else changed this post. Reload the list and try again.");
      await transaction([{ path: value, data: null }], `blog: delete ${slug} (${user} via admin)`, user);
      return {};
    }),
    getFile: (value) => serial(() => getFile(value)),
    readBlob: (sha) => serial(async () => {
      if (!/^[0-9a-f]{40}$/.test(sha)) throw new StoreError(400, "Invalid content version.");
      // Settings saves must compare with the current file, not an archived version from an old tab.
      const current = await getFile(SETTINGS_PATH);
      if (current?.sha === sha) return current.text;
      throw new StoreError(404, "This local content version is no longer current.");
    }),
    saveFile: (input) => serial(async () => {
      if (input.path !== SETTINGS_PATH) throw new StoreError(400, "Only site settings can be saved here.");
      const current = await getFile(input.path);
      if (!current) throw new StoreError(409, `${input.path} is missing from the workspace.`);
      if (current.sha !== input.baseSha) throw new StoreError(409, "Someone else saved these settings after you opened them. Reload to see their changes.");
      const data = Buffer.from(input.text);
      const author = /\(([^()]+) via admin\)$/.exec(input.message)?.[1] ?? "Local admin";
      await transaction([{ path: input.path, data }, ...uploads(input.images, "settings")], input.message, author);
      return { sha: hash(data) };
    }),
    listActivity: (limit = 30) => serial(async () => (await activity()).slice(0, Math.max(0, Math.min(limit, 500)))),
    isDeployed: async () => true,
  };
}
