import { BLOG_DIR, parsePost, type PostFile, type PostMeta } from "../lib/blog-format";
import type { Env } from "./env";

/**
 * The admin dashboard's storage: blog posts (content/blog/*.md), site settings (content/settings.json)
 * and images live in the site repository on GitHub. Each save is one commit on the deploy branch
 * (file + images together), which the existing GitHub Actions workflow builds and deploys.
 */

type Gh = { api: string; repo: string; branch: string; token: string };

export type SavedContent = { sha: string; commit?: string };
export type SavePostInput = { post: PostFile; text: string; isNew: boolean; baseSha: string; images: Upload[]; user: string };
export type SaveFileInput = { path: string; text: string; baseSha: string; images: Upload[]; message: string };
export interface AdminStore {
  readonly mode: "local" | "github";
  listPosts(): Promise<ListedPost[]>;
  getPost(slug: string): Promise<{ post: PostFile; sha: string }>;
  savePost(input: SavePostInput): Promise<SavedContent>;
  deletePost(slug: string, baseSha: string, user: string): Promise<{ commit?: string }>;
  getFile(path: string): Promise<{ text: string; sha: string } | null>;
  readBlob(sha: string): Promise<string>;
  saveFile(input: SaveFileInput): Promise<SavedContent>;
  listActivity(limit?: number): Promise<Activity[]>;
  isDeployed(target: string, live: string): Promise<boolean>;
}

/** Production adapter. Local storage is only supplied explicitly by the development server. */
export function createGitHubStore(env: Env): AdminStore | null {
  const g = ghConfig(env);
  if (!g) return null;
  return {
    mode: "github",
    listPosts: () => listPosts(g),
    getPost: (slug) => getPost(g, slug),
    savePost: (input) => savePost(g, input),
    deletePost: (slug, sha, user) => deletePost(g, slug, sha, user),
    getFile: (path) => getFile(g, path),
    readBlob: (sha) => readBlob(g, sha),
    saveFile: (input) => saveFile(g, input),
    listActivity: (limit) => listActivity(g, limit),
    isDeployed: (target, live) => isDeployed(g, target, live),
  };
}

export class StoreError extends Error {
  constructor(
    public status: number,
    message: string,
    /** True when GitHub returned the error (message is GitHub's), false for our own refusals. */
    public fromGitHub = false,
  ) {
    super(message);
  }
}

export function ghConfig(env: Env): Gh | null {
  const repo = env.ADMIN_GITHUB_REPO || "";
  const branch = env.ADMIN_GITHUB_BRANCH || "main";
  if (!env.ADMIN_GITHUB_TOKEN || !/^[\w.-]+\/[\w.-]+$/.test(repo) || !/^[\w.-]+(?:\/[\w.-]+)*$/.test(branch)) return null;
  return { api: (env.ADMIN_GITHUB_API || "https://api.github.com").replace(/\/+$/, ""), repo, branch, token: env.ADMIN_GITHUB_TOKEN };
}

const encPath = (p: string) => p.split("/").map(encodeURIComponent).join("/");

async function gh<T>(g: Gh, method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${g.api}/repos/${g.repo}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${g.token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "jis-site-admin",
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    const detail = ((await res.json().catch(() => ({}))) as { message?: string }).message || "";
    throw new StoreError(res.status, detail, true);
  }
  return (await res.json()) as T;
}

const notFound = (e: unknown) => e instanceof StoreError && e.status === 404;

const fromBase64 = (b64: string) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, "")), (c) => c.charCodeAt(0)));

/** Git's object id for a file's contents, so the client can detect later edits without a refetch. */
async function blobSha(text: string) {
  const bytes = new TextEncoder().encode(text);
  const data = new Uint8Array([...new TextEncoder().encode(`blob ${bytes.length}\0`), ...bytes]);
  return [...new Uint8Array(await crypto.subtle.digest("SHA-1", data))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export type ListedPost = Omit<PostMeta, "related"> & { sha: string };

// The slug comes from the filename, so identical blobs at different paths need separate entries.
const metaCache = new Map<string, ListedPost>();

export async function listPosts(g: Gh): Promise<ListedPost[]> {
  let entries: { name: string; sha: string; type: string }[];
  try {
    entries = await gh(g, "GET", `/contents/${BLOG_DIR}?ref=${encodeURIComponent(g.branch)}`);
  } catch (e) {
    if (notFound(e)) return [];
    throw e;
  }
  const files = entries.filter((e) => e.type === "file" && /^[a-z0-9-]+\.md$/.test(e.name));
  const out: ListedPost[] = [];
  for (let i = 0; i < files.length; i += 8) {
    const batch = await Promise.all(
      files.slice(i, i + 8).map(async (f) => {
        const key = `${f.sha}:${f.name}`;
        const hit = metaCache.get(key);
        if (hit) return hit;
        const blob = await gh<{ content: string }>(g, "GET", `/git/blobs/${f.sha}`);
        const { body, related, ...meta } = parsePost(f.name.slice(0, -3), fromBase64(blob.content));
        const listed = { ...meta, sha: f.sha };
        if (metaCache.size > 1000) metaCache.clear();
        metaCache.set(key, listed);
        return listed;
      }),
    );
    out.push(...batch);
  }
  return out.sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
}

export async function getPost(g: Gh, slug: string): Promise<{ post: PostFile; sha: string }> {
  try {
    const f = await gh<{ content: string; sha: string }>(g, "GET", `/contents/${BLOG_DIR}/${slug}.md?ref=${encodeURIComponent(g.branch)}`);
    return { post: parsePost(slug, fromBase64(f.content)), sha: f.sha };
  } catch (e) {
    if (notFound(e)) throw new StoreError(404, "This post no longer exists.");
    throw e;
  }
}

type Change = { path: string; text?: string; base64?: string; remove?: boolean };
export type Upload = { repoPath: string; base64: string };

/**
 * Commits `changes` on top of the branch head. `check` sees the current sha of the main file
 * (null when absent) and may throw to refuse the commit. Retries when another commit lands first.
 */
async function commit(g: Gh, filePath: string, message: string, changes: Change[], check: (current: string | null) => void) {
  // Binary files become blobs once, however many attempts the ref update needs. A few upload at a
  // time: faster than one by one, while each large upload keeps enough bandwidth for its timeout.
  const blobs = new Map<string, string>();
  const binary = changes.filter((c) => c.base64);
  for (let i = 0; i < binary.length; i += 4)
    await Promise.all(
      binary.slice(i, i + 4).map(async (c) => blobs.set(c.path, (await gh<{ sha: string }>(g, "POST", "/git/blobs", { content: c.base64, encoding: "base64" })).sha)),
    );

  for (let attempt = 0; attempt < 3; attempt++) {
    const head = (await gh<{ object: { sha: string } }>(g, "GET", `/git/ref/heads/${encPath(g.branch)}`)).object.sha;
    const [base, current] = await Promise.all([
      gh<{ tree: { sha: string } }>(g, "GET", `/git/commits/${head}`),
      gh<{ sha: string }>(g, "GET", `/contents/${encPath(filePath)}?ref=${head}`).then(
        (f) => f.sha,
        (e) => {
          if (notFound(e)) return null;
          throw e;
        },
      ),
    ]);
    check(current);
    const tree = await gh<{ sha: string }>(g, "POST", "/git/trees", {
      base_tree: base.tree.sha,
      tree: changes.map((c) =>
        c.remove
          ? { path: c.path, mode: "100644", type: "blob", sha: null }
          : c.base64
            ? { path: c.path, mode: "100644", type: "blob", sha: blobs.get(c.path) }
            : { path: c.path, mode: "100644", type: "blob", content: c.text },
      ),
    });
    const created = await gh<{ sha: string }>(g, "POST", "/git/commits", { message, tree: tree.sha, parents: [head] });
    try {
      await gh(g, "PATCH", `/git/refs/heads/${encPath(g.branch)}`, { sha: created.sha, force: false });
      return created.sha;
    } catch (e) {
      // "Not a fast forward": the branch moved since we read it (another save or a push). Rebuild on the new head.
      if (!(e instanceof StoreError && e.status === 422 && /fast.?forward/i.test(e.message))) throw e;
    }
  }
  throw new StoreError(409, "The repository is busy. Please try again.");
}

export async function savePost(
  g: Gh,
  { post, text, isNew, baseSha, images, user }: { post: PostFile; text: string; isNew: boolean; baseSha: string; images: Upload[]; user: string },
) {
  const path = `${BLOG_DIR}/${post.slug}.md`;
  const verb = isNew ? "add" : post.draft ? "update draft" : "update";
  const commitSha = await commit(
    g,
    path,
    `blog: ${verb} "${post.title}" (${user} via admin)`,
    [{ path, text }, ...images.map((i) => ({ path: i.repoPath, base64: i.base64 }))],
    (current) => {
      if (isNew && current) throw new StoreError(409, "A post with this URL already exists. Change the URL slug.");
      if (!isNew && !current) throw new StoreError(409, "This post was deleted by someone else.");
      if (!isNew && current !== baseSha) throw new StoreError(409, "Someone else saved this post after you opened it. Reload it to see their changes.");
    },
  );
  return { commit: commitSha, sha: await blobSha(text) };
}

export async function deletePost(g: Gh, slug: string, baseSha: string, user: string) {
  const path = `${BLOG_DIR}/${slug}.md`;
  const commitSha = await commit(g, path, `blog: delete ${slug} (${user} via admin)`, [{ path, remove: true }], (current) => {
    if (!current) throw new StoreError(404, "This post no longer exists.");
    if (current !== baseSha) throw new StoreError(409, "Someone else changed this post. Reload the list and try again.");
  });
  return { commit: commitSha };
}

/** True when the commit `live` (what the website runs) already contains `target`. */
export async function isDeployed(g: Gh, target: string, live: string) {
  if (target === live) return true;
  try {
    const { status } = await gh<{ status: string }>(g, "GET", `/compare/${target}...${live}`);
    return status === "identical" || status === "ahead";
  } catch (e) {
    if (notFound(e)) return false;
    throw e;
  }
}

// ---- Site settings ----

/** A text file on the deploy branch with its blob sha, or null when it does not exist. */
export async function getFile(g: Gh, path: string): Promise<{ text: string; sha: string } | null> {
  try {
    const f = await gh<{ content: string; sha: string }>(g, "GET", `/contents/${encPath(path)}?ref=${encodeURIComponent(g.branch)}`);
    return { text: fromBase64(f.content), sha: f.sha };
  } catch (e) {
    if (notFound(e)) return null;
    throw e;
  }
}

/** The text of a blob, e.g. the version of a file an editor started from. */
export async function readBlob(g: Gh, sha: string): Promise<string> {
  return fromBase64((await gh<{ content: string }>(g, "GET", `/git/blobs/${sha}`)).content);
}

/** Replaces an existing file (plus new images) if nobody changed it since `baseSha`. */
export async function saveFile(g: Gh, { path, text, baseSha, images, message }: { path: string; text: string; baseSha: string; images: Upload[]; message: string }) {
  const commitSha = await commit(g, path, message, [{ path, text }, ...images.map((i) => ({ path: i.repoPath, base64: i.base64 }))], (current) => {
    if (!current) throw new StoreError(409, `${path} is missing from the repository.`);
    if (current !== baseSha) throw new StoreError(409, "Someone else saved these settings after you opened them. Reload to see their changes.");
  });
  return { commit: commitSha, sha: await blobSha(text) };
}

// ---- Activity ----

export type Activity = { sha: string; message: string; date: string; author: string; url: string };

/** Recent commits that changed site content (posts and settings), newest first. */
export async function listActivity(g: Gh, limit = 30): Promise<Activity[]> {
  const list = await gh<{ sha: string; html_url?: string; commit: { message: string; author?: { name?: string; date?: string } } }[]>(
    g,
    "GET",
    `/commits?sha=${encodeURIComponent(g.branch)}&path=content&per_page=${limit}`,
  );
  return list.map((c) => ({
    sha: c.sha,
    message: c.commit.message.split("\n")[0].slice(0, 200),
    date: c.commit.author?.date || "",
    author: c.commit.author?.name || "",
    url: c.html_url || "",
  }));
}
