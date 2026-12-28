// Run after build:api. Tests the content database (SQLite) the admin saves to and the website renders
// from: seeding, saves, conflicts, rollback, persistence, a second connection (the website process)
// and the Node API in development and production. All writes stay in a temporary fixture; no network.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { onAdminRequest } from "../../build/node/server/admin.js";
import { hashPassword } from "../../build/node/server/admin-auth.js";
import { ContentDb } from "../../build/node/server/content-db.js";
import { createDbContentStore } from "../../build/node/server/db-content-store.js";
import { parsePost } from "../../build/node/lib/blog-format.js";
import { buildCatalog, catalogService } from "../../build/node/lib/service-catalog.js";

const fixture = await mkdtemp(join(tmpdir(), "jis-content-db-"));
const root = join(fixture, "site");
const dbFile = join(fixture, "content.db");
const originalSettings = await readFile(resolve("content/settings.json"), "utf8");
const originalFetch = globalThis.fetch;
globalThis.fetch = async () => { throw new Error("The content database test unexpectedly attempted a network request."); };
const password = "content-db-smoke-only-password";
const hash = await hashPassword(password);
const env = {
  ADMIN_USERS: `owner:admin:${hash},writer:editor:${hash}`,
  ADMIN_SESSION_SECRET: "content-db-smoke-only-session-secret-32-chars",
};
let db;
let store;
const apiChildren = new Set();
let ip = 0;
const blobSha = (value) => createHash("sha1").update(`blob ${Buffer.byteLength(value)}\0`).update(value).digest("hex");
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j0xkAAAAASUVORK5CYII=", "base64");
const otherPng = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const exists = async (path) => stat(path).then(() => true, (e) => { if (e.code === "ENOENT") return false; throw e; });
const count = (sql, ...params) => db.sqlite.prepare(sql).get(...params).n;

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
  return response.headers.get("set-cookie").split(";")[0];
}

/** Opens the database again, as a restart (or the website's own connection) would. */
function reopen() {
  db?.close();
  db = new ContentDb(dbFile, join(root, "content"));
  store = createDbContentStore(db, "local");
}

async function startApi(mode, extraEnv = {}) {
  const child = spawn(process.execPath, [resolve("build/node/hosting/node/server.js")], {
    cwd: root,
    env: {
      ...process.env,
      ...env,
      NODE_ENV: mode,
      PORT: "0",
      JIS_ADMIN_LOCAL_ROOT: root,
      CONTENT_DB_PATH: "",
      CONTENT_SEED_DIR: "",
      ADMIN_REPLY_SEND_IN_PREVIEW: "",
      ENQUIRY_DATA_DIR: join(fixture, "production-enquiries"),
      ADMIN_ALLOWED_IPS: "",
      CAPTCHA_SECRET: "isolated-content-db-test-captcha-secret",
      RECAPTCHA_SITE_KEY: "",
      RECAPTCHA_SECRET_KEY: "",
      BREVO_API_KEY: "",
      RESEND_API_KEY: "",
      ENQUIRY_WEBHOOK_URL: "",
      ...extraEnv,
    },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  apiChildren.add(child);
  child.once("exit", () => apiChildren.delete(child));
  let errors = "";
  child.stderr.on("data", (chunk) => { errors = (errors + chunk).slice(-2000); });
  const base = await new Promise((resolveBase, reject) => {
    const timer = setTimeout(() => { child.kill(); reject(new Error(`API startup timed out: ${errors}`)); }, 10_000);
    let output = "";
    child.stdout.on("data", (chunk) => {
      output += chunk;
      const match = output.match(/listening on 127\.0\.0\.1:(\d+)/);
      if (match) { clearTimeout(timer); resolveBase(`http://127.0.0.1:${match[1]}`); }
    });
    child.once("error", (error) => { clearTimeout(timer); reject(error); });
    child.once("exit", (code) => { clearTimeout(timer); reject(new Error(`API exited (${code}): ${errors}`)); });
  });
  return {
    child,
    call: async (path, cookie, body) => {
      // This bypasses the no-network stub only for this freshly started loopback API.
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
  await writeFile(join(root, "content/settings.json"), originalSettings);
  const seededPost = `---\ntitle: "Seeded post"\ndescription: "Filled from content/blog on first start."\ndate: "2026-01-02"\nimage: "/images/gallery/jis-team.jpg"\ntags: ["Security"]\nrelated: []\nauthor: "JIS Group"\ndraft: false\n---\n\nHello.\n`;
  await writeFile(join(root, "content/blog/seeded-post.md"), seededPost);

  // ---- Seeding: invalid seed content stops startup with a clear message and leaves nothing half-filled ----
  const badSeed = join(fixture, "bad-seed");
  await mkdir(join(badSeed, "blog"), { recursive: true });
  await writeFile(join(badSeed, "settings.json"), "{ not json");
  assert.throws(() => new ContentDb(join(fixture, "bad.db"), badSeed), /settings\.json is not valid JSON/);
  await writeFile(join(badSeed, "settings.json"), originalSettings);
  await writeFile(join(badSeed, "blog/broken.md"), "---\ntitle: \"\"\n---\n");
  assert.throws(() => new ContentDb(join(fixture, "bad.db"), badSeed), /broken\.md/);
  await rm(join(badSeed, "blog/broken.md"));
  const filled = new ContentDb(join(fixture, "bad.db"), badSeed);
  assert.equal(filled.settings().text, originalSettings, "A failed seed is retried on the next start");
  filled.close();

  reopen();
  assert.equal(db.settings().sha, blobSha(originalSettings));
  assert.deepEqual(db.posts().map((p) => p.slug), ["seeded-post"]);
  assert.match(db.activity(5)[0].message, /^content: imported site settings and 1 blog post from content\/$/);
  // The seed is used once: later edits to content/ do not replace saved content.
  await writeFile(join(root, "content/settings.json"), originalSettings.replace(/"name": "[^"]*"/, '"name": "Changed In Files"'));
  reopen();
  assert.equal(db.settings().text, originalSettings);
  await writeFile(join(root, "content/settings.json"), originalSettings);

  // ---- Roles and sign-in ----
  await expect("/settings", {}, 401);
  await expect("/login", { body: { username: "owner", password: "wrong" } }, 401);
  await expect("/login", { body: { username: "owner", password }, origin: "https://untrusted.example" }, 403);
  const owner = await signIn("owner");
  const writer = await signIn("writer");
  const me = await expect("/me", { cookie: owner });
  assert.equal(me.publishing, true);
  assert.equal(me.storage, "local");
  await expect("/settings", { cookie: writer }, 403);
  await expect("/activity", { cookie: writer }, 403);
  await expect("/deployed?commit=x", { cookie: owner }, 404);

  // ---- Settings ----
  const initial = await expect("/settings", { cookie: owner });
  assert.equal(initial.sha, blobSha(originalSettings));
  const settings = structuredClone(initial.settings);
  settings.business.description = "Settings saved by the content database test.";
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
  assert.equal(savedSettings.commit, undefined);
  assert.notEqual(savedSettings.sha, initial.sha);
  assert.equal(db.settings().sha, savedSettings.sha);
  assert.deepEqual(JSON.parse(db.settings().text), savedSettings.settings);
  assert.ok(db.settings().text.endsWith("}\n"));
  assert.deepEqual(Buffer.from(db.upload("/images/seo/local-share.png").bytes), png);
  assert.equal(db.upload("/images/seo/local-share.png").type, "image/png");
  assert.equal(db.upload("/images/seo/unused.png"), null, "Images the saved content does not use are dropped");
  assert.deepEqual(db.uploadPaths("seo"), ["/images/seo/local-share.png"]);
  await expect("/settings", { cookie: owner, body: { settings: initial.settings, baseSha: initial.sha } }, 409);

  const activityBeforeNoop = (await expect("/activity", { cookie: owner })).activity;
  assert.match(activityBeforeNoop[0].message, /^settings: update .* \(owner via admin\)$/);
  const revisionsBeforeNoop = count("SELECT count(*) AS n FROM revisions");
  const noop = await expect("/settings", { cookie: owner, body: { settings: savedSettings.settings, baseSha: savedSettings.sha } });
  assert.equal(noop.unchanged, true);
  assert.deepEqual((await expect("/activity", { cookie: owner })).activity, activityBeforeNoop);
  assert.equal(count("SELECT count(*) AS n FROM revisions"), revisionsBeforeNoop);

  // A failure inside the save (here: storing its image) rolls back the whole save.
  const rollbackSettings = structuredClone(savedSettings.settings);
  rollbackSettings.business.description = "This failed save must be rolled back.";
  rollbackSettings.seo.shareImage = "/images/seo/rollback.png";
  db.sqlite.exec("CREATE TEMP TRIGGER fail_rollback_image BEFORE INSERT ON uploads WHEN NEW.path = '/images/seo/rollback.png' BEGIN SELECT RAISE(ABORT, 'injected failure'); END");
  const originalError = console.error;
  console.error = () => {};
  try {
    const failed = await expect("/settings", {
      cookie: owner,
      body: { settings: rollbackSettings, baseSha: savedSettings.sha, images: [{ path: "/images/seo/rollback.png", data: png.toString("base64") }] },
    }, 503);
    assert.match(failed.error, /Could not read or save website content/);
  } finally {
    console.error = originalError;
    db.sqlite.exec("DROP TRIGGER fail_rollback_image");
  }
  assert.equal(db.settings().sha, savedSettings.sha);
  assert.equal(db.upload("/images/seo/rollback.png"), null);
  assert.deepEqual((await expect("/activity", { cookie: owner })).activity, activityBeforeNoop);
  assert.equal(count("SELECT count(*) AS n FROM revisions"), revisionsBeforeNoop);

  // A restart reads back exactly what was saved.
  reopen();
  assert.equal((await expect("/settings", { cookie: owner })).sha, savedSettings.sha);
  assert.deepEqual((await expect("/activity", { cookie: owner })).activity, activityBeforeNoop);
  // Each save kept the version it replaced.
  assert.deepEqual(
    db.sqlite.prepare("SELECT sha FROM revisions WHERE kind = 'settings' ORDER BY id").all().map((r) => r.sha),
    [initial.sha, savedSettings.sha],
  );

  // ---- Posts ----
  const post = {
    slug: "local-guide",
    title: "Local guide",
    description: "A draft written in the content database test.",
    date: "2026-12-16",
    image: "/images/blog/local-cover.png",
    tags: ["Guides"],
    related: ["security-guard-services"],
    author: "Test Writer",
    draft: true,
    body: "## Local draft\n\nThis post is stored in the database.",
  };
  const created = await expect("/save", { cookie: writer, body: { isNew: true, post, images: [{ path: post.image, data: png.toString("base64") }] } });
  assert.equal(created.commit, undefined);
  assert.equal(created.slug, post.slug);
  let text = db.post(post.slug).text;
  assert.equal(created.sha, blobSha(text));
  assert.equal(parsePost(post.slug, text).draft, true);
  assert.deepEqual(Buffer.from(db.upload(post.image).bytes), png);
  assert.equal((await expect("/posts", { cookie: writer })).posts.find((p) => p.slug === post.slug).draft, true);
  await expect("/save", { cookie: writer, body: { isNew: true, post } }, 409);

  const editedPost = { ...post, title: "Edited local guide", draft: false, body: `## Published\n\n![cover](${post.image})\n\nUpdated body.` };
  // Re-sending the same image under its name is harmless; a different image under a used name is refused.
  await expect("/save", { cookie: writer, body: { isNew: false, post: editedPost, baseSha: created.sha, images: [{ path: post.image, data: otherPng.toString("base64") }] } }, 409);
  const published = await expect("/save", { cookie: writer, body: { isNew: false, post: editedPost, baseSha: created.sha, images: [{ path: post.image, data: png.toString("base64") }] } });
  text = db.post(post.slug).text;
  assert.equal(parsePost(post.slug, text).draft, false);
  assert.equal(parsePost(post.slug, text).title, editedPost.title);
  assert.deepEqual(Buffer.from(db.upload(post.image).bytes), png);
  await expect("/save", { cookie: writer, body: { isNew: false, post, baseSha: created.sha } }, 409);
  assert.match((await expect("/activity", { cookie: owner })).activity[0].message, /^blog: update "Edited local guide" \(writer via admin\)$/);

  // The website's process has its own connection: it sees every save at once.
  const site = new ContentDb(dbFile, join(root, "content"));
  const versionBefore = site.version();
  assert.equal(site.post(post.slug).sha, published.sha);

  // Two editors starting from the same version must not silently overwrite each other.
  const competing = await Promise.all([
    request("/save", { cookie: writer, body: { isNew: false, post: { ...editedPost, title: "First edit" }, baseSha: published.sha } }),
    request("/save", { cookie: owner, body: { isNew: false, post: { ...editedPost, title: "Second edit" }, baseSha: published.sha } }),
  ]);
  assert.deepEqual(competing.map((r) => r.status).sort(), [200, 409]);
  assert.notEqual(site.version(), versionBefore, "Another connection notices the change");
  assert.match(parsePost(post.slug, site.post(post.slug).text).title, /^(First|Second) edit$/);
  site.close();

  const beforeRestart = await expect(`/post?slug=${post.slug}`, { cookie: writer });
  const activityBeforeRestart = (await expect("/activity", { cookie: owner })).activity;
  assert.ok(activityBeforeRestart.length >= 5);
  reopen();
  assert.deepEqual(await expect(`/post?slug=${post.slug}`, { cookie: writer }), beforeRestart);
  assert.deepEqual((await expect("/activity", { cookie: owner })).activity, activityBeforeRestart);

  // Unsafe names and uploads are refused.
  await expect("/post?slug=../outside", { cookie: owner }, 400);
  await expect("/save", { cookie: writer, body: { isNew: true, post: { ...post, slug: "../outside" } } }, 400);
  await expect("/save", { cookie: writer, body: { isNew: false, post: editedPost, baseSha: beforeRestart.sha, images: [{ path: "/images/blog/../../escape.png", data: png.toString("base64") }] } }, 400);
  await expect("/save", { cookie: writer, body: { isNew: false, post: editedPost, baseSha: beforeRestart.sha, images: [{ path: "/images/gallery/shared.png", data: png.toString("base64") }] } }, 400);
  await expect("/save", { cookie: writer, body: { isNew: false, post: editedPost, baseSha: beforeRestart.sha, images: [{ path: post.image, data: Buffer.from("not an image").toString("base64") }] } }, 400);
  await assert.rejects(() => store.getFile("../outside.txt"), (error) => error.status === 400);
  await assert.rejects(() => store.saveFile({ path: "../outside.txt", text: "unsafe", baseSha: initial.sha, images: [], message: "unsafe", user: "owner" }), (error) => error.status === 400);

  await expect("/delete", { cookie: writer, body: { slug: post.slug, baseSha: published.sha } }, 409);
  await expect("/delete", { cookie: writer, body: { slug: post.slug, baseSha: beforeRestart.sha } });
  assert.equal(db.post(post.slug), null);
  await expect(`/post?slug=${post.slug}`, { cookie: writer }, 404);
  assert.equal(db.sqlite.prepare("SELECT sha FROM revisions WHERE kind = 'post' AND key = ? ORDER BY id DESC LIMIT 1").get(post.slug).sha, null, "The deletion is kept in the version history");
  const finalActivity = (await expect("/activity", { cookie: owner })).activity;
  assert.match(finalActivity[0].message, /^blog: delete local-guide \(writer via admin\)$/);
  reopen();
  assert.deepEqual((await expect("/activity", { cookie: owner })).activity, finalActivity);
  assert.deepEqual((await expect("/posts", { cookie: writer })).posts.map((p) => p.slug), ["seeded-post"]);

  // ---- Service pages ----
  // Without titles written by an admin, the built-in text passes the SEO checks (a page may only want more questions).
  const { pages: listed } = await expect("/service-pages", { cookie: owner });
  assert.deepEqual(listed.flatMap((p) => p.suggestions.filter((s) => !s.startsWith("Add questions")).map((s) => `${p.path}: ${s}`)), []);
  const servicePath = "/services/housekeeping-services";
  const pageSave = (from, content, extra = {}) => ({ cookie: owner, body: { path: servicePath, content, seo: from.seo, baseSha: from.sha, ...extra } });
  const serviceIn = (database) => catalogService(buildCatalog(database.pages()), "housekeeping-services");
  const openedPage = await expect(`/service-page?path=${servicePath}`, { cookie: owner });
  const website = new ContentDb(dbFile, join(root, "content"));
  const websiteVersion = website.version();
  const firstPage = await expect("/service-page", pageSave(openedPage, { summary: "First summary." }));
  assert.notEqual(website.version(), websiteVersion);
  assert.equal(serviceIn(website).summary, "First summary.", "The website's connection has the new text at once");
  assert.equal(serviceIn(website).name, "Housekeeping Services", "Fields that were not changed keep the built-in text");
  // Two administrators starting from the same version must not silently overwrite each other.
  const pageRace = await Promise.all(["Second summary.", "Other summary."].map((summary) => request("/service-page", pageSave(firstPage, { summary }))));
  assert.deepEqual(pageRace.map((r) => r.status).sort(), [200, 409]);
  const winner = await pageRace.find((r) => r.status === 200).json();
  assert.equal(serviceIn(website).summary, winner.content.summary);
  website.close();

  // A failure inside the save rolls back the text, the Google title, the image and the log entry together.
  const beforeFailure = { page: db.pages(), settings: db.settings().sha, activity: db.activity(50), revisions: count("SELECT count(*) AS n FROM page_revisions") };
  db.sqlite.exec("CREATE TEMP TRIGGER fail_page_log BEFORE INSERT ON activity WHEN NEW.message LIKE 'services:%' BEGIN SELECT RAISE(ABORT, 'injected failure'); END");
  console.error = () => {};
  try {
    const photo = "/images/services/rollback.png";
    await expect("/service-page", pageSave(winner, { summary: "Not kept.", image: photo }, { seo: { title: "Not kept", description: "" }, images: [{ path: photo, data: png.toString("base64") }] }), 503);
    assert.equal(db.upload(photo), null);
  } finally {
    console.error = originalError;
    db.sqlite.exec("DROP TRIGGER fail_page_log");
  }
  assert.deepEqual({ page: db.pages(), settings: db.settings().sha, activity: db.activity(50), revisions: count("SELECT count(*) AS n FROM page_revisions") }, beforeFailure);

  // Every version is kept, and a restart reads back what was saved.
  await expect("/service-page", pageSave(winner, {}));
  assert.deepEqual(
    db.sqlite.prepare("SELECT text FROM page_revisions WHERE path = ? ORDER BY id").all(servicePath).map((r) => JSON.parse(r.text)),
    [{ summary: "First summary." }, { summary: winner.content.summary }, {}],
  );
  reopen();
  const restored = await expect(`/service-page?path=${servicePath}`, { cookie: owner });
  assert.deepEqual(restored.content, openedPage.content, "Without changes the page has its built-in text again");

  // Text damaged outside the dashboard never takes a page down: what is not valid keeps the built-in text.
  console.error = () => {};
  try {
    const damage = db.sqlite.prepare("UPDATE pages SET text = ? WHERE path = ?");
    damage.run(JSON.stringify({ summary: 5, name: "", faqs: [{ q: "No answer" }], finalTitle: "Still valid" }), servicePath);
    const { summary, name, faqs, finalTitle } = serviceIn(db);
    assert.deepEqual({ summary, name, faqs }, { summary: openedPage.content.summary, name: openedPage.content.name, faqs: openedPage.content.faqs });
    assert.equal(finalTitle, "Still valid");
    damage.run("{ not json", servicePath);
    assert.equal(serviceIn(db).summary, openedPage.content.summary);
    await expect("/service-pages", { cookie: owner });
  } finally {
    console.error = originalError;
  }

  // A database from before service pages could be edited gets their tables, at the version that release can still open.
  db.sqlite.exec("DROP TABLE pages; DROP TABLE page_revisions");
  reopen();
  assert.deepEqual(db.pages(), []);
  assert.equal(db.sqlite.prepare("PRAGMA user_version").get().user_version, 1);
  await expect("/service-page", pageSave(await expect(`/service-page?path=${servicePath}`, { cookie: owner }), { summary: "Saved after the update." }));
  assert.equal(serviceIn(db).summary, "Saved after the update.");
  db.close();
  db = undefined;

  // ---- The Node API in development: a local database under the checkout, kept across restarts ----
  let api = await startApi("development");
  assert.equal((await api.call("/me", owner)).storage, "local");
  assert.ok(await exists(join(root, ".jis-admin/content.db")), "npm run dev keeps its database in .jis-admin/");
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

  // ---- Production ignores the local-root flag and uses its own database ----
  const productionDb = join(fixture, "production", "content.db");
  api = await startApi("production", { CONTENT_DB_PATH: productionDb, CONTENT_SEED_DIR: join(root, "content") });
  const production = await api.call("/me", owner);
  assert.equal(production.storage, "database");
  assert.equal(production.publishing, true);
  assert.ok(await exists(productionDb));
  assert.notEqual((await api.call("/settings", owner)).settings.business.tagline, "Saved through the isolated Node API");
  await stopApi(api.child);

  console.log("Content database checks passed: seeding (once, validated), roles, settings/posts/service pages/images, SEO checks of the built-in text, version history, activity, no-op saves, rollback, conflicts, upload names, a second connection, restarts, unsafe input, development and production API storage. Only temporary files and loopback APIs used.");
} finally {
  globalThis.fetch = originalFetch;
  db?.close();
  await Promise.all([...apiChildren].map(stopApi));
  // The only recursive removal is the exact generated fixture directly inside the OS temp folder.
  assert.equal(dirname(resolve(fixture)), resolve(tmpdir()));
  assert.ok(basename(fixture).startsWith("jis-content-db-"));
  await rm(fixture, { recursive: true, force: true });
}
