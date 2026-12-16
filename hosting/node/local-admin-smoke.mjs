// Run after build:api. All writes are inside an isolated temporary fixture; no network is allowed.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fsPromises, { mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { onAdminRequest } from "../../build/node/server/admin.js";
import { hashPassword } from "../../build/node/server/admin-auth.js";
import { createLocalContentStore } from "../../build/node/server/local-content-store.js";
import { parsePost } from "../../build/node/lib/blog-format.js";

const fixture = await mkdtemp(join(tmpdir(), "jis-local-admin-"));
const root = join(fixture, "site");
const originalSettings = await readFile(resolve("content/settings.json"), "utf8");
const originalFetch = globalThis.fetch;
globalThis.fetch = async () => { throw new Error("Local admin unexpectedly attempted a network request."); };
const password = "local-smoke-only-password";
const hash = await hashPassword(password);
const env = {
  ADMIN_USERS: `owner:admin:${hash},writer:editor:${hash}`,
  ADMIN_SESSION_SECRET: "local-smoke-only-session-secret-at-least-32-chars",
};
let store;
const apiChildren = new Set();
let ip = 0;
const blobSha = (value) => createHash("sha1").update(`blob ${Buffer.byteLength(value)}\0`).update(value).digest("hex");
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j0xkAAAAASUVORK5CYII=", "base64");
const exists = async (path) => stat(path).then(() => true, (e) => { if (e.code === "ENOENT") return false; throw e; });

function request(path, { body, cookie, origin = "http://localhost:3000" } = {}) {
  return onAdminRequest({
    request: new Request(`http://localhost:3000/api/admin${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { Origin: origin, ...(cookie ? { Cookie: cookie } : {}), ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    env,
    ip: `192.0.2.${++ip}`,
    store,
  });
}

async function expect(path, options, status = 200) {
  const response = await request(path, options);
  assert.equal(response.status, status, `${path}: ${await response.clone().text()}`);
  return response.json();
}

async function signIn(username) {
  const response = await request("/login", { body: { username, password } });
  assert.equal(response.status, 200);
  const cookie = response.headers.get("set-cookie");
  assert.match(cookie, /; HttpOnly; Secure; SameSite=Strict; Max-Age=43200$/);
  return cookie.split(";")[0];
}

async function denied(path, options) {
  const response = await request(path, options);
  assert.ok(response.status >= 400 && response.status < 500, `${path} should reject the unsafe path, got ${response.status}: ${await response.text()}`);
}

async function startApi(mode) {
  const child = spawn(process.execPath, [resolve("build/node/hosting/node/server.js")], {
    cwd: root,
    env: {
      ...process.env,
      ...env,
      NODE_ENV: mode,
      PORT: "0",
      JIS_ADMIN_LOCAL_ROOT: root,
      ADMIN_REPLY_SEND_IN_PREVIEW: "",
      ENQUIRY_DATA_DIR: join(fixture, "production-enquiries"),
      ADMIN_ALLOWED_IPS: "",
      ADMIN_GITHUB_TOKEN: "",
      ADMIN_GITHUB_REPO: "",
      ADMIN_GITHUB_BRANCH: "main",
      ADMIN_GITHUB_API: "",
      CAPTCHA_SECRET: "isolated-local-api-test-captcha-secret",
      RECAPTCHA_SITE_KEY: "",
      RECAPTCHA_SECRET_KEY: "",
      BREVO_API_KEY: "",
      RESEND_API_KEY: "",
      ENQUIRY_WEBHOOK_URL: "",
      FORMSUBMIT_DISABLED: "1",
    },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  apiChildren.add(child);
  child.once("exit", () => apiChildren.delete(child));
  let errors = "";
  child.stderr.on("data", (chunk) => { errors = (errors + chunk).slice(-2000); });
  const base = await new Promise((resolveBase, reject) => {
    const timer = setTimeout(() => { child.kill(); reject(new Error(`Local API startup timed out: ${errors}`)); }, 10_000);
    let output = "";
    child.stdout.on("data", (chunk) => {
      output += chunk;
      const match = output.match(/listening on 127\.0\.0\.1:(\d+)/);
      if (match) { clearTimeout(timer); resolveBase(`http://127.0.0.1:${match[1]}`); }
    });
    child.once("error", (error) => { clearTimeout(timer); reject(error); });
    child.once("exit", (code) => { clearTimeout(timer); reject(new Error(`Local API exited (${code}): ${errors}`)); });
  });
  return {
    child,
    call: async (path, cookie, body) => {
      // This bypasses the no-network stub only for this freshly allocated loopback API.
      const response = await originalFetch(`${base}/api/admin${path}`, {
        method: body === undefined ? "GET" : "POST",
        headers: { Cookie: cookie, Origin: "http://localhost:3000", ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(5000),
      });
      assert.equal(response.status, 200, await response.clone().text());
      return response.json();
    },
  };
}

async function stopApi(child) {
  if (child.exitCode !== null) return;
  await new Promise((done) => {
    const timer = setTimeout(() => { child.kill("SIGKILL"); done(); }, 2000);
    child.once("exit", () => { clearTimeout(timer); done(); });
    child.kill("SIGTERM");
  });
}

try {
  await mkdir(join(root, "content/blog"), { recursive: true });
  await mkdir(join(root, "public/images"), { recursive: true });
  await writeFile(join(root, "content/settings.json"), originalSettings);
  store = createLocalContentStore(root);

  await expect("/settings", {}, 401);
  await expect("/login", { body: { username: "owner", password: "wrong" } }, 401);
  await expect("/login", { body: { username: "owner", password }, origin: "https://untrusted.example" }, 403);
  const owner = await signIn("owner");
  const writer = await signIn("writer");
  const me = await expect("/me", { cookie: owner });
  assert.equal(me.publishing, true, "Local persistence is available without GitHub credentials");
  assert.equal(me.storage, "local");
  await expect("/settings", { cookie: writer }, 403);
  await expect("/activity", { cookie: writer }, 403);

  const initial = await expect("/settings", { cookie: owner });
  assert.equal(initial.sha, blobSha(originalSettings));
  const settings = structuredClone(initial.settings);
  settings.business.description = "Isolated local settings saved by the smoke test.";
  settings.contact.phone = "+91 98765 43210";
  settings.seo.shareImage = "/images/seo/local-share.png";
  settings.pages.items = [{ path: "/contact", title: "Local contact title", description: "Local description." }];
  await expect("/settings", { cookie: writer, body: { settings, baseSha: initial.sha } }, 403);
  await expect("/settings", { cookie: owner, body: { settings: { ...settings, contact: { ...settings.contact, emails: ["invalid"] } }, baseSha: initial.sha } }, 400);

  const savedSettings = await expect("/settings", {
    cookie: owner,
    body: {
      settings,
      baseSha: initial.sha,
      images: [
        { path: "/images/seo/local-share.png", data: png.toString("base64") },
        { path: "/images/seo/unused.png", data: png.toString("base64") },
      ],
    },
  });
  assert.equal(savedSettings.commit, undefined, "A local save must not claim to have created a GitHub commit");
  assert.notEqual(savedSettings.sha, initial.sha);
  assert.deepEqual(JSON.parse(await readFile(join(root, "content/settings.json"), "utf8")), savedSettings.settings);
  assert.deepEqual(await readFile(join(root, "public/images/seo/local-share.png")), png);
  assert.equal(await exists(join(root, "public/images/seo/unused.png")), false);
  await expect("/settings", { cookie: owner, body: { settings: initial.settings, baseSha: initial.sha } }, 409);

  const activityBeforeNoop = (await expect("/activity", { cookie: owner })).activity;
  const noop = await expect("/settings", { cookie: owner, body: { settings: savedSettings.settings, baseSha: savedSettings.sha } });
  assert.equal(noop.unchanged, true);
  assert.deepEqual((await expect("/activity", { cookie: owner })).activity, activityBeforeNoop);

  // Force a failure after settings were replaced but before the image was installed.
  // The transaction must restore content and activity and remove temporary files.
  const beforeRollback = await readFile(join(root, "content/settings.json"));
  const rollbackSettings = structuredClone(savedSettings.settings);
  rollbackSettings.business.description = "This failed save must be rolled back.";
  rollbackSettings.seo.shareImage = "/images/seo/rollback.png";
  const originalRename = fsPromises.rename;
  const originalError = console.error;
  let injectedFailure = false;
  fsPromises.rename = async (source, destination) => {
    if (!injectedFailure && resolve(destination) === join(root, "public/images/seo/rollback.png")) {
      injectedFailure = true;
      throw Object.assign(new Error("Injected image replacement failure"), { code: "EIO" });
    }
    return originalRename(source, destination);
  };
  console.error = () => {};
  try {
    await expect("/settings", {
      cookie: owner,
      body: { settings: rollbackSettings, baseSha: savedSettings.sha, images: [{ path: "/images/seo/rollback.png", data: png.toString("base64") }] },
    }, 500);
  } finally {
    fsPromises.rename = originalRename;
    console.error = originalError;
  }
  assert.equal(injectedFailure, true);
  assert.deepEqual(await readFile(join(root, "content/settings.json")), beforeRollback);
  assert.deepEqual(await readFile(join(root, "public/images/seo/local-share.png")), png);
  assert.equal(await exists(join(root, "public/images/seo/rollback.png")), false);
  assert.deepEqual((await expect("/activity", { cookie: owner })).activity, activityBeforeNoop);
  assert.equal((await readdir(root, { recursive: true })).some((name) => /^\.jis-.*\.tmp$/.test(basename(name))), false);

  // A new store instance must recover files and activity, and reject stale revision reads.
  store = createLocalContentStore(root);
  assert.equal((await expect("/settings", { cookie: owner })).sha, savedSettings.sha);
  assert.deepEqual((await expect("/activity", { cookie: owner })).activity, activityBeforeNoop);
  assert.equal(await store.readBlob(savedSettings.sha), await readFile(join(root, "content/settings.json"), "utf8"));
  await assert.rejects(() => store.readBlob(initial.sha), (error) => error.status === 404);

  const post = {
    slug: "local-guide",
    title: "Local guide",
    description: "A draft written in an isolated local fixture.",
    date: "2026-12-16",
    image: "/images/blog/local-cover.png",
    tags: ["Guides"],
    related: ["security-guard-services"],
    author: "Test Writer",
    draft: true,
    body: "## Local draft\n\nThis post is stored on disk.",
  };
  const created = await expect("/save", {
    cookie: writer,
    body: { isNew: true, post, images: [{ path: post.image, data: png.toString("base64") }] },
  });
  assert.equal(created.commit, undefined);
  assert.equal(created.slug, post.slug);
  const postFile = join(root, "content/blog/local-guide.md");
  let text = await readFile(postFile, "utf8");
  assert.equal(created.sha, blobSha(text));
  assert.equal(parsePost(post.slug, text).draft, true);
  assert.deepEqual(await readFile(join(root, "public/images/blog/local-cover.png")), png);
  assert.equal((await expect("/posts", { cookie: writer })).posts.find((p) => p.slug === post.slug).draft, true);
  await expect("/save", { cookie: writer, body: { isNew: true, post } }, 409);

  const editedPost = { ...post, title: "Edited local guide", draft: false, body: "## Published locally\n\nUpdated body." };
  const published = await expect("/save", { cookie: writer, body: { isNew: false, post: editedPost, baseSha: created.sha } });
  text = await readFile(postFile, "utf8");
  assert.equal(parsePost(post.slug, text).draft, false);
  assert.equal(parsePost(post.slug, text).title, editedPost.title);
  await expect("/save", { cookie: writer, body: { isNew: false, post, baseSha: created.sha } }, 409);

  // Two editors starting from the same revision must not silently overwrite each other.
  const competing = await Promise.all([
    request("/save", { cookie: writer, body: { isNew: false, post: { ...editedPost, title: "First edit" }, baseSha: published.sha } }),
    request("/save", { cookie: owner, body: { isNew: false, post: { ...editedPost, title: "Second edit" }, baseSha: published.sha } }),
  ]);
  assert.deepEqual(competing.map((r) => r.status).sort(), [200, 409]);

  const beforeRestart = await expect(`/post?slug=${post.slug}`, { cookie: writer });
  const activityBeforeRestart = (await expect("/activity", { cookie: owner })).activity;
  assert.ok(activityBeforeRestart.length >= 4);
  store = createLocalContentStore(root);
  assert.deepEqual(await expect(`/post?slug=${post.slug}`, { cookie: writer }), beforeRestart);
  assert.deepEqual((await expect("/activity", { cookie: owner })).activity, activityBeforeRestart);
  assert.ok(await exists(join(root, ".jis-admin")), "Local activity persists on disk");

  await expect("/post?slug=../outside", { cookie: owner }, 400);
  await expect("/save", { cookie: writer, body: { isNew: true, post: { ...post, slug: "../outside" } } }, 400);
  await expect("/save", { cookie: writer, body: { isNew: false, post: editedPost, baseSha: beforeRestart.sha, images: [{ path: "/images/blog/../../escape.png", data: png.toString("base64") }] } }, 400);
  await expect("/save", { cookie: writer, body: { isNew: false, post: editedPost, baseSha: beforeRestart.sha, images: [{ path: "/images/gallery/shared.png", data: png.toString("base64") }] } }, 400);
  await expect("/save", { cookie: writer, body: { isNew: false, post: editedPost, baseSha: beforeRestart.sha, images: [{ path: post.image, data: Buffer.from("not an image").toString("base64") }] } }, 400);
  await assert.rejects(() => store.getFile("../outside.txt"));
  await assert.rejects(() => store.saveFile({ path: "../outside.txt", text: "unsafe", baseSha: initial.sha, images: [], message: "unsafe" }));

  // Directory junctions work without elevated symlink privileges on Windows.
  const outside = join(fixture, "outside");
  await mkdir(outside);
  await writeFile(join(outside, "sentinel.txt"), "unchanged");
  await symlink(outside, join(root, "public/images/gallery"), process.platform === "win32" ? "junction" : "dir");
  const linkedSettings = structuredClone(savedSettings.settings);
  linkedSettings.gallery.items[0].src = "/images/gallery/escape.png";
  await denied("/settings", { cookie: owner, body: { settings: linkedSettings, baseSha: savedSettings.sha, images: [{ path: "/images/gallery/escape.png", data: png.toString("base64") }] } });
  assert.equal(await exists(join(outside, "escape.png")), false);
  assert.equal((await expect("/settings", { cookie: owner })).sha, savedSettings.sha);
  assert.equal(await readFile(join(outside, "sentinel.txt"), "utf8"), "unchanged");

  await expect("/delete", { cookie: writer, body: { slug: post.slug, baseSha: published.sha } }, 409);
  await expect("/delete", { cookie: writer, body: { slug: post.slug, baseSha: beforeRestart.sha } });
  assert.equal(await exists(postFile), false);
  await expect(`/post?slug=${post.slug}`, { cookie: writer }, 404);
  const finalActivity = (await expect("/activity", { cookie: owner })).activity;
  store = createLocalContentStore(root);
  assert.deepEqual((await expect("/activity", { cookie: owner })).activity, finalActivity);
  assert.equal((await expect("/posts", { cookie: writer })).posts.length, 0);

  // A symlinked blog directory must not expose posts outside the configured store root.
  const linkedRoot = join(fixture, "linked-site");
  await mkdir(join(linkedRoot, "content"), { recursive: true });
  await writeFile(join(outside, "secret.md"), text);
  await symlink(outside, join(linkedRoot, "content/blog"), process.platform === "win32" ? "junction" : "dir");
  store = createLocalContentStore(linkedRoot);
  await denied("/posts", { cookie: owner });
  await denied("/post?slug=secret", { cookie: owner });

  // Exercise the actual Node adapter too: a saved setting survives a full process restart.
  let api = await startApi("development");
  assert.equal((await api.call("/me", owner)).storage, "local");
  const processSettings = await api.call("/settings", owner);
  processSettings.settings.business.tagline = "Saved through the isolated Node API";
  const processSaved = await api.call("/settings", owner, { settings: processSettings.settings, baseSha: processSettings.sha });
  const processActivity = await api.call("/activity", owner);
  await stopApi(api.child);
  api = await startApi("development");
  const restarted = await api.call("/settings", owner);
  assert.equal(restarted.sha, processSaved.sha);
  assert.equal(restarted.settings.business.tagline, "Saved through the isolated Node API");
  assert.deepEqual(await api.call("/activity", owner), processActivity);
  await stopApi(api.child);

  // Even when the local-root flag is present, production must not enable local publishing.
  api = await startApi("production");
  const production = await api.call("/me", owner);
  assert.equal(production.storage, null);
  assert.equal(production.publishing, false);
  await stopApi(api.child);

  console.log("Local admin checks passed: authenticated roles; settings/posts/images/activity persistence; real process restart; production gate; drafts/publishing/deletion; concurrent conflicts; transaction rollback; path/symlink protection. Only isolated files and loopback APIs used; no external calls or workspace content changes.");
} finally {
  globalThis.fetch = originalFetch;
  await Promise.all([...apiChildren].map(stopApi));
  // The only recursive removal is the exact generated fixture directly inside the OS temp folder.
  assert.equal(dirname(resolve(fixture)), resolve(tmpdir()));
  assert.ok(basename(fixture).startsWith("jis-local-admin-"));
  await rm(fixture, { recursive: true, force: true });
}
