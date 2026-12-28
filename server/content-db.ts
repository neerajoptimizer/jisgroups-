import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync, type StatementSync } from "node:sqlite";
import { parsePost, SLUG_RE, validatePost } from "../lib/blog-format";
import { parseSettings, UPLOAD_DIRS } from "../lib/settings-schema";

/**
 * The website's content database (SQLite): site settings, blog posts, changes to the service
 * pages, uploaded images, the version history of every save and the admin activity log.
 *
 * The admin API writes it and the Next.js server renders every page from it, so a save is live on
 * the next page view; nothing is rebuilt or redeployed. On first start an empty database is filled
 * from the checked-in content/ folder (settings.json and blog/*.md). After that the database is
 * the source of truth and content/ is only the initial seed.
 *
 * Both processes open the same file. WAL mode lets the website read while the API writes, and a
 * write transaction is synchronous, so it can never interleave with another request.
 */

/** Releases refuse a database with a higher version, so tables that older releases can ignore do not raise it. */
const SCHEMA_VERSION = 1;

/** Git's blob id for a text, used as its version id: a save must name the version it started from. */
export function versionId(data: string | Uint8Array): string {
  const bytes = typeof data === "string" ? Buffer.from(data, "utf8") : Buffer.from(data);
  return createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex");
}

/** Uploaded image paths: an admin upload folder, a lowercase name and an image extension. */
export const UPLOAD_PATH = new RegExp(`^/images/(?:${UPLOAD_DIRS.join("|")})/[a-z0-9][a-z0-9-]{0,99}\\.(webp|jpg|jpeg|png)$`);
const UPLOAD_TYPES: Record<string, string> = { webp: "image/webp", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png" };

export type StoredText = { text: string; sha: string };
export type StoredPost = StoredText & { slug: string };
/** node:sqlite returns BLOBs as Uint8Array over a plain ArrayBuffer. */
export type StoredUpload = { type: string; bytes: Uint8Array<ArrayBuffer>; sha: string };
/** The changed fields of one service page as JSON ("{}" when an admin restored the built-in text). */
export type StoredPage = { path: string; text: string; updatedAt: string; updatedBy: string };
export type ActivityRow = { sha: string; message: string; date: string; author: string };

/** The writes one admin save may make; all of them commit together or not at all. */
export type ContentWrite = {
  settings(): StoredText | null;
  post(slug: string): StoredText | null;
  pages(): StoredPage[];
  upload(path: string): { sha: string } | null;
  putSettings(text: string, author: string): string;
  putPost(slug: string, text: string, author: string): string;
  deletePost(slug: string, author: string): void;
  putPage(path: string, text: string, author: string): void;
  putUpload(path: string, bytes: Uint8Array, author: string): void;
  log(message: string, author: string): void;
};

export class ContentDb {
  readonly file: string;
  private db: DatabaseSync;
  private statements = new Map<string, StatementSync>();
  private localWrites = 0;

  constructor(file: string, seedDir: string) {
    this.file = file;
    fs.mkdirSync(path.dirname(/*turbopackIgnore: true*/ file), { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(file);
    try {
      // Wait for a concurrent writer (the other process) instead of failing at once.
      this.db.exec("PRAGMA busy_timeout = 5000");
      this.db.exec("PRAGMA journal_mode = WAL");
      // Admin saves are rare: make each one durable even across a power loss.
      this.db.exec("PRAGMA synchronous = FULL");
      this.migrate();
      this.seed(seedDir);
    } catch (error) {
      this.db.close();
      throw error;
    }
  }

  /**
   * Changes whenever this database changes, in this process or another one. Readers cache parsed
   * content per version; checking it costs well under a microsecond.
   */
  version(): string {
    const { data_version } = this.q("PRAGMA data_version").get() as { data_version: number };
    return `${data_version}.${this.localWrites}`;
  }

  settings(): StoredText | null {
    return (this.q("SELECT text, sha FROM settings WHERE id = 1").get() as StoredText | undefined) ?? null;
  }

  /** Every post, drafts included, newest first. */
  posts(): StoredPost[] {
    return this.q("SELECT slug, text, sha FROM posts ORDER BY date DESC, title ASC").all() as StoredPost[];
  }

  post(slug: string): StoredText | null {
    return (this.q("SELECT text, sha FROM posts WHERE slug = ?").get(slug) as StoredText | undefined) ?? null;
  }

  /** Every service page that was ever saved in the dashboard. */
  pages(): StoredPage[] {
    return this.q("SELECT path, text, updated_at AS updatedAt, updated_by AS updatedBy FROM pages").all() as StoredPage[];
  }

  upload(imagePath: string): StoredUpload | null {
    return (this.q("SELECT type, bytes, sha FROM uploads WHERE path = ?").get(imagePath) as StoredUpload | undefined) ?? null;
  }

  /** Paths of uploaded images in one folder, newest first. */
  uploadPaths(dir: string): string[] {
    const rows = this.q("SELECT path FROM uploads WHERE path LIKE ? ESCAPE '\\' ORDER BY created_at DESC, path ASC").all(`/images/${dir.replace(/[\\%_]/g, "\\$&")}/%`);
    return (rows as { path: string }[]).map((r) => r.path);
  }

  activity(limit: number): ActivityRow[] {
    return this.q("SELECT sha, message, date, author FROM activity ORDER BY id DESC LIMIT ?").all(limit) as ActivityRow[];
  }

  /** Runs `change` in one write transaction. It must be synchronous: nothing else runs meanwhile. */
  write<T>(change: (tx: ContentWrite) => T): T {
    const now = () => new Date().toISOString();
    const q = (sql: string) => this.q(sql);
    const revision = (kind: "settings" | "post", key: string, sha: string | null, text: string | null, author: string) =>
      q("INSERT INTO revisions (kind, key, sha, text, created_at, author) VALUES (?, ?, ?, ?, ?, ?)").run(kind, key, sha, text, now(), author);
    const tx: ContentWrite = {
      settings: () => this.settings(),
      post: (slug) => this.post(slug),
      pages: () => this.pages(),
      upload: (imagePath) => (q("SELECT sha FROM uploads WHERE path = ?").get(imagePath) as { sha: string } | undefined) ?? null,
      putSettings(text, author) {
        const sha = versionId(text);
        q(
          "INSERT INTO settings (id, text, sha, updated_at, updated_by) VALUES (1, ?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET text = excluded.text, sha = excluded.sha, updated_at = excluded.updated_at, updated_by = excluded.updated_by",
        ).run(text, sha, now(), author);
        revision("settings", "settings", sha, text, author);
        return sha;
      },
      putPost(slug, text, author) {
        if (!SLUG_RE.test(slug) || slug.length > 100) throw new Error(`Invalid post slug: ${slug}`);
        const post = parsePost(slug, text);
        const sha = versionId(text);
        const at = now();
        q(
          `INSERT INTO posts (slug, text, sha, title, date, draft, created_at, updated_at, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (slug) DO UPDATE SET text = excluded.text, sha = excluded.sha, title = excluded.title, date = excluded.date,
             draft = excluded.draft, updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
        ).run(slug, text, sha, post.title, post.date, post.draft ? 1 : 0, at, at, author);
        revision("post", slug, sha, text, author);
        return sha;
      },
      deletePost(slug, author) {
        q("DELETE FROM posts WHERE slug = ?").run(slug);
        revision("post", slug, null, null, author);
      },
      putPage(pagePath, text, author) {
        const at = now();
        q(
          "INSERT INTO pages (path, text, updated_at, updated_by) VALUES (?, ?, ?, ?) ON CONFLICT (path) DO UPDATE SET text = excluded.text, updated_at = excluded.updated_at, updated_by = excluded.updated_by",
        ).run(pagePath, text, at, author);
        q("INSERT INTO page_revisions (path, text, created_at, author) VALUES (?, ?, ?, ?)").run(pagePath, text, at, author);
      },
      putUpload(imagePath, bytes, author) {
        const ext = UPLOAD_PATH.exec(imagePath)?.[1];
        if (!ext) throw new Error(`Invalid upload path: ${imagePath}`);
        q("INSERT INTO uploads (path, type, bytes, sha, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?)").run(
          imagePath,
          UPLOAD_TYPES[ext],
          bytes,
          versionId(bytes),
          now(),
          author,
        );
      },
      log(message, author) {
        const date = now();
        const sha = createHash("sha1").update(`${date}:${randomBytes(16).toString("hex")}:${message}`).digest("hex");
        q("INSERT INTO activity (sha, message, date, author) VALUES (?, ?, ?, ?)").run(sha, message, date, author);
      },
    };
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const result = change(tx);
      this.db.exec("COMMIT");
      this.localWrites++;
      return result;
    } catch (error) {
      // SQLite may already have rolled back (for example on a full disk); keep the original error.
      try {
        this.db.exec("ROLLBACK");
      } catch {}
      throw error;
    }
  }

  close() {
    this.statements.clear();
    this.db.close();
  }

  /** A prepared statement, compiled once per connection. */
  private q(sql: string): StatementSync {
    let statement = this.statements.get(sql);
    if (!statement) this.statements.set(sql, (statement = this.db.prepare(sql)));
    return statement;
  }

  /** Low-level access for maintenance scripts and tests. */
  get sqlite(): DatabaseSync {
    return this.db;
  }

  private migrate() {
    const { user_version } = this.db.prepare("PRAGMA user_version").get() as { user_version: number };
    if (user_version > SCHEMA_VERSION) throw new Error(`${this.file} was created by a newer version of the website (schema ${user_version}).`);
    if (user_version < SCHEMA_VERSION) this.createTables();
    // Added after version 1 was in use, so created in existing databases too.
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS pages (
        path TEXT PRIMARY KEY,
        text TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        updated_by TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS page_revisions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        path TEXT NOT NULL,
        text TEXT NOT NULL,
        created_at TEXT NOT NULL,
        author TEXT NOT NULL
      );
    `);
  }

  private createTables() {
    this.db.exec(`
      BEGIN IMMEDIATE;
      CREATE TABLE IF NOT EXISTS settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        text TEXT NOT NULL,
        sha TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        updated_by TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS posts (
        slug TEXT PRIMARY KEY,
        text TEXT NOT NULL,
        sha TEXT NOT NULL,
        title TEXT NOT NULL,
        date TEXT NOT NULL,
        draft INTEGER NOT NULL CHECK (draft IN (0, 1)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        updated_by TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS uploads (
        path TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        bytes BLOB NOT NULL,
        sha TEXT NOT NULL,
        created_at TEXT NOT NULL,
        created_by TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS revisions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        kind TEXT NOT NULL CHECK (kind IN ('settings', 'post')),
        key TEXT NOT NULL,
        sha TEXT,
        text TEXT,
        created_at TEXT NOT NULL,
        author TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS revisions_by_key ON revisions (kind, key, id);
      CREATE TABLE IF NOT EXISTS activity (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sha TEXT NOT NULL UNIQUE,
        message TEXT NOT NULL,
        date TEXT NOT NULL,
        author TEXT NOT NULL
      );
      PRAGMA user_version = ${SCHEMA_VERSION};
      COMMIT;
    `);
  }

  /** Fills an empty database from content/. Invalid seed content stops startup, as it stopped the build. */
  private seed(seedDir: string) {
    if (this.settings()) return;
    let settingsText: string;
    let posts: StoredSeedPost[];
    try {
      settingsText = readSeedSettings(seedDir);
      posts = readSeedPosts(seedDir);
    } catch (error) {
      throw new Error(`The content database ${this.file} is empty and cannot be filled: ${error instanceof Error ? error.message : error}`);
    }
    this.write((tx) => {
      // Another process may have filled it while this one waited for the write lock.
      if (tx.settings()) return;
      tx.putSettings(settingsText, "system");
      for (const post of posts) tx.putPost(post.slug, post.text, "system");
      tx.log(`content: imported site settings and ${posts.length} blog post${posts.length === 1 ? "" : "s"} from content/`, "system");
    });
  }
}

type StoredSeedPost = { slug: string; text: string };

/** The site settings in the content/ folder an empty database is filled from: settings.json, validated. */
export function readSeedSettings(seedDir: string): string {
  // turbopackIgnore: the seed folder is only known at run time (see contentSeedDir).
  const settingsFile = path.join(/*turbopackIgnore: true*/ seedDir, "settings.json");
  let settingsText: string;
  try {
    settingsText = fs.readFileSync(/*turbopackIgnore: true*/ settingsFile, "utf8");
  } catch {
    throw new Error(`${settingsFile} could not be read.`);
  }
  let raw: unknown;
  try {
    raw = JSON.parse(settingsText);
  } catch {
    throw new Error(`${settingsFile} is not valid JSON.`);
  }
  parseSettings(raw);
  return settingsText;
}

/** The blog posts in the content/ folder an empty database is filled from: blog/*.md, validated. */
export function readSeedPosts(seedDir: string): StoredSeedPost[] {
  const blogDir = path.join(/*turbopackIgnore: true*/ seedDir, "blog");
  return (fs.existsSync(/*turbopackIgnore: true*/ blogDir) ? fs.readdirSync(/*turbopackIgnore: true*/ blogDir) : [])
    .filter((name) => /^[a-z0-9]+(?:-[a-z0-9]+)*\.md$/.test(name))
    .map((name) => {
      const slug = name.slice(0, -3);
      const file = path.join(/*turbopackIgnore: true*/ blogDir, name);
      const text = fs.readFileSync(/*turbopackIgnore: true*/ file, "utf8");
      const problem = validatePost(parsePost(slug, text));
      if (problem) throw new Error(`${file}: ${problem}`);
      return { slug, text };
    });
}

/** The database file: CONTENT_DB_PATH, else the service's state directory, else .jis-admin/ in development. */
export function contentDbPath(): string {
  // turbopackIgnore: these paths are only known at run time, so the build must not try to trace them.
  if (process.env.CONTENT_DB_PATH) return path.resolve(/*turbopackIgnore: true*/ process.env.CONTENT_DB_PATH);
  if (process.env.NODE_ENV !== "production") return path.join(/*turbopackIgnore: true*/ process.cwd(), ".jis-admin", "content.db");
  return process.platform === "win32"
    ? path.join(/*turbopackIgnore: true*/ process.env.ProgramData || "C:\\ProgramData", "JISGroup", "content.db")
    : "/var/lib/jis-group/content.db";
}

/** Where an empty database is filled from: CONTENT_SEED_DIR, else ./content. */
export const contentSeedDir = () => path.resolve(/*turbopackIgnore: true*/ process.env.CONTENT_SEED_DIR || path.join(/*turbopackIgnore: true*/ process.cwd(), "content"));

// Versioned: after a code change in development, a connection opened by the old code is not reused.
const SHARED = Symbol.for("jis.contentDb.v2");

/** This process's connection, opened (and created or filled when needed) on first use. */
export function contentDb(): ContentDb {
  const holder = globalThis as unknown as Record<symbol, ContentDb | undefined>;
  const open = holder[SHARED];
  if (open) return open;
  // Pages read the content per request. A read while `next build` runs means some code reads the
  // settings outside a request (often a module-level constant), which would bake old content into
  // the build: stop the build and name the problem instead.
  if (process.env.NEXT_PHASE === "phase-production-build") {
    throw new Error("The content database was read during `next build`. Read settings and posts while rendering (not in module-level constants) and keep pages dynamic.");
  }
  return (holder[SHARED] = new ContentDb(contentDbPath(), contentSeedDir()));
}

let unavailableUntil = 0;

/**
 * Reads from the content database. While it cannot be opened or read, returns `fallback()` instead
 * (the last content read, else the content/ folder of this release), so the website and the
 * enquiry form keep working; opening is retried every 30 seconds, and the website's /healthz
 * reports the problem (deployments check it).
 */
export function readContent<T>(what: string, read: (db: ContentDb) => T, fallback: () => T): T {
  if (Date.now() < unavailableUntil) return fallback();
  try {
    return read(contentDb());
  } catch (error) {
    if (process.env.NEXT_PHASE === "phase-production-build") throw error;
    unavailableUntil = Date.now() + 30_000;
    console.error(`[content] Could not read ${what} from the content database ${contentDbPath()}; showing the last content available:`, error instanceof Error ? error.message : error);
    return fallback();
  }
}
