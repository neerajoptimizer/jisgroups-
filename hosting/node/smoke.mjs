import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash, createHmac } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import http from "node:http";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { verifyTotp } from "../../build/node/server/admin-auth.js";

// Admin dashboard: accounts made by the real `npm run admin:user` script, and a temporary content database.
const PASSWORD = "correct-horse-battery";
function makeUser(name, ...flags) {
  const made = spawnSync(process.execPath, [resolve("hosting/node/admin-user.mjs"), name, ...flags], { input: `${PASSWORD}\n`, encoding: "utf8" });
  assert.equal(made.status, 0, made.stderr);
  return made.stdout.trim();
}
const writerLine = makeUser("writer", "--role", "editor"); // blog posts only
assert.match(writerLine, /^writer:editor:pbkdf2_sha256\.600000\.[\w-]{22}\.[\w-]{43}$/);
const ownerLine = makeUser("owner"); // administrator
assert.match(ownerLine, /^owner:admin:pbkdf2_sha256\./);
const secureLine = makeUser("secure", "--2fa"); // administrator with two-step sign-in
const SECRET = secureLine.split(":")[3];
assert.match(SECRET, /^[A-Z2-7]{32}$/);

// Authenticator-app codes (RFC 6238), computed independently of the server's implementation.
const base32 = (s) => Buffer.from([...s].map((c) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0")).join("").match(/.{8}/g).map((b) => parseInt(b, 2)));
function totp(secret, step = Math.floor(Date.now() / 30_000)) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(step));
  const h = createHmac("sha1", base32(secret)).update(msg).digest();
  return String((h.readUInt32BE(h[19] & 15) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

const EXISTING = `---
title: "Existing post"
description: "An existing article."
date: "2026-01-02"
image: "/images/gallery/jis-team.jpg"
tags: ["Security"]
related: []
author: "JIS Group"
draft: false
---

Hello.
`;
const SETTINGS = readFileSync(resolve("content/settings.json"), "utf8");
// The API fills an empty database from this content/ folder on start, as on a new server.
const contentFixture = mkdtempSync(join(tmpdir(), "jis-api-content-"));
mkdirSync(join(contentFixture, "content/blog"), { recursive: true });
writeFileSync(join(contentFixture, "content/settings.json"), SETTINGS);
writeFileSync(join(contentFixture, "content/blog/existing-post.md"), EXISTING);
writeFileSync(join(contentFixture, "content/blog/same-content.md"), EXISTING);
const contentDbFile = join(contentFixture, "content.db");
// The test reads the database the way the website process does: through its own connection.
let contentDb;
const row = (sql, ...params) => (contentDb ??= new DatabaseSync(contentDbFile)).prepare(sql).get(...params);
const postRow = (slug) => row("SELECT text, sha FROM posts WHERE slug = ?", slug);
const uploadRow = (path) => row("SELECT type, sha FROM uploads WHERE path = ?", path);
const latestActivity = () => row("SELECT message FROM activity ORDER BY id DESC LIMIT 1").message;
const counts = () => ({ ...row("SELECT (SELECT count(*) FROM uploads) AS uploads, (SELECT count(*) FROM activity) AS activity, (SELECT count(*) FROM revisions) AS revisions, (SELECT count(*) FROM posts) AS posts, (SELECT count(*) FROM pages) AS pages, (SELECT count(*) FROM page_revisions) AS pageRevisions") });
const pageChanges = (path) => JSON.parse(row("SELECT text FROM pages WHERE path = ?", path)?.text ?? "null");

const enquiryFixture = mkdtempSync(join(tmpdir(), "jis-api-enquiries-"));
// Accepted leads persist only in a temporary folder. Every delivery channel is disabled.
function startApi(extraEnv = {}) {
  const child = spawn(process.execPath, [resolve("build/node/hosting/node/server.js")], {
    env: {
      ...process.env,
      NODE_ENV: "production",
      JIS_ADMIN_LOCAL_ROOT: "",
      ADMIN_REPLY_SEND_IN_PREVIEW: "",
      ENQUIRY_DATA_DIR: enquiryFixture,
      PORT: "0",
      ADMIN_USERS: [writerLine, ownerLine, secureLine].join(","),
      ADMIN_SESSION_SECRET: "jis-node-adapter-local-smoke-admin-secret",
      ADMIN_ALLOWED_IPS: "",
      CONTENT_DB_PATH: contentDbFile,
      CONTENT_SEED_DIR: join(contentFixture, "content"),
      CAPTCHA_SECRET: "jis-node-adapter-local-smoke-test-secret",
      RECAPTCHA_SITE_KEY: "",
      RECAPTCHA_SECRET_KEY: "",
      BREVO_API_KEY: "",
      RESEND_API_KEY: "",
      ENQUIRY_WEBHOOK_URL: "",
      ...extraEnv,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  child.stderr.on("data", (data) => { output = (output + data).slice(-4000); });
  const ready = new Promise((resolvePort, reject) => {
    let stdout = "";
    child.stdout.on("data", (data) => {
      stdout += data;
      const match = stdout.match(/listening on 127\.0\.0\.1:(\d+)/);
      if (match) resolvePort(`http://127.0.0.1:${match[1]}`);
    });
    child.once("error", reject);
    child.once("exit", (code) => reject(new Error(`API exited (${code}): ${output}`)));
  });
  const stop = async () => {
    child.kill("SIGTERM");
    if (child.exitCode !== null) return;
    await new Promise((done) => {
      const kill = setTimeout(() => { child.kill("SIGKILL"); done(); }, 2000);
      child.once("exit", () => { clearTimeout(kill); done(); });
    });
  };
  return { child, ready, stop };
}

const api = startApi();
let restricted;
const deadline = setTimeout(() => {
  api.child.kill("SIGKILL");
  restricted?.child.kill("SIGKILL");
  console.error("API smoke test timed out.");
  process.exitCode = 1;
}, 120_000);

try {
  const origin = await api.ready;
  const get = (path, options) => fetch(`${origin}${path}`, { ...options, signal: AbortSignal.timeout(5000) });
  const post = (body, headers = {}) => get("/api/enquiry", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "https://www.jisgroup.in", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

  let response = await get("/healthz");
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
  assert.equal((await get("/unknown")).status, 404);
  response = await get("/api/enquiry");
  assert.equal(response.status, 405);
  assert.equal(response.headers.get("allow"), "POST");
  assert.equal((await get("/api/captcha", { method: "POST" })).status, 405);

  response = await get("/api/captcha");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const challenge = await response.json();
  assert.equal(challenge.provider, "math");
  assert.equal(typeof challenge.token, "string");
  // The form needs no captcha: a valid lead is durably received even with notifications disabled.
  const lead = { name: "Smoke Test", phone: "+91 98765 43210", city: "Noida" };
  assert.equal((await post(lead)).status, 200);
  // One open request per person: the same number in another format is refused, not stored twice.
  response = await post({ ...lead, phone: "098765 43210" });
  assert.equal(response.status, 409);
  assert.equal((await response.json()).duplicate, true);
  assert.equal((await post({ ...lead, city: "" })).status, 400);
  assert.equal((await post("{")).status, 400);
  assert.equal((await post("null")).status, 400);
  assert.equal((await post("[]")).status, 400);
  assert.equal((await post({})).status, 400);
  assert.equal((await post({}, { Origin: "https://invalid.example" })).status, 403);

  response = await post({ website: "automated-honeypot-check" });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
  assert.equal((await post("x".repeat(20_001))).status, 413);

  // No Content-Length: verify the limit applies to streamed bytes too.
  const chunkedStatus = await new Promise((resolveStatus, reject) => {
    const req = http.request(`${origin}/api/enquiry`, {
      method: "POST",
      headers: { "Transfer-Encoding": "chunked", "Content-Type": "application/json" },
      timeout: 5000,
    }, (res) => {
      res.resume();
      res.on("end", () => resolveStatus(res.statusCode));
    });
    req.on("error", reject);
    req.on("timeout", () => req.destroy(new Error("Chunked request timed out.")));
    req.write("x".repeat(10_000));
    req.write("x".repeat(10_001));
    req.end();
  });
  assert.equal(chunkedStatus, 413);
  // A caller cannot evade the IP limiter by supplying its own Cloudflare header.
  for (let attempt = 1; attempt <= 9; attempt++) {
    response = await post({}, {
      "X-Forwarded-For": "192.0.2.11",
      "CF-Connecting-IP": `198.51.100.${attempt}`,
    });
    assert.equal(response.status, attempt === 9 ? 429 : 400);
  }

  // ---- Admin dashboard ----
  const admin = (path, { body, cookie, from = "https://jisgroup.in", headers = {}, base = origin } = {}) =>
    fetch(`${base}/api/admin${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        ...(from ? { Origin: from } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
  const gitSha = (text) => createHash("sha1").update(`blob ${Buffer.byteLength(text)}\0`).update(text).digest("hex");
  const cookieOf = (res) => res.headers.get("set-cookie").split(";")[0];

  assert.equal((await admin("/me")).status, 401);
  assert.equal((await admin("/unknown")).status, 404);
  assert.equal((await admin("/constructor")).status, 404);
  assert.equal((await admin("/posts", { body: {} })).status, 405);
  assert.equal((await admin("/login", { body: { username: "writer", password: PASSWORD }, from: null })).status, 403);
  assert.equal((await admin("/login", { body: { username: "writer", password: PASSWORD }, from: "https://evil.example" })).status, 403);
  // Cloudflare Pages previews may send enquiries, but not use the admin API.
  assert.equal((await admin("/login", { body: { username: "writer", password: PASSWORD }, from: "https://preview.jis.pages.dev" })).status, 403);
  assert.equal((await admin("/login", { body: { username: "writer", password: "wrong-password" } })).status, 401);
  assert.equal((await admin("/login", { body: { username: "nobody", password: PASSWORD } })).status, 401);
  response = await admin("/login", { body: { username: "Writer", password: PASSWORD } });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { user: { name: "writer", role: "editor" } });
  const setCookie = response.headers.get("set-cookie");
  assert.match(setCookie, /^jis_admin=[\w-]+\.[\w-]+; Path=\/api\/admin; HttpOnly; Secure; SameSite=Strict; Max-Age=43200$/);
  const cookie = setCookie.split(";")[0];
  assert.deepEqual(await (await admin("/me", { cookie })).json(), { user: { name: "writer", role: "editor" }, publishing: true, storage: "database", enquiries: true });
  // Change significant signature bits, not the unused padding bits of its final base64 character.
  const forged = cookie.replace(/\.([A-Za-z0-9_-])/, (_, c) => `.${c === "A" ? "B" : "A"}`);
  assert.equal((await admin("/me", { cookie: forged })).status, 401);

  // Editors manage blog posts only.
  assert.equal((await admin("/settings", { cookie })).status, 403);
  assert.equal((await admin("/settings", { cookie, body: {} })).status, 403);
  assert.equal((await admin("/activity", { cookie })).status, 403);
  assert.equal((await admin("/service-pages", { cookie })).status, 403);
  assert.equal((await admin("/service-page?path=/services", { cookie })).status, 403);
  assert.equal((await admin("/service-page", { cookie, body: {} })).status, 403);
  assert.equal((await admin("/service-pages")).status, 401);

  // Identical file contents have the same blob SHA, but cold and cached lists keep both slugs.
  for (let listing = 0; listing < 2; listing++) {
    response = await admin("/posts", { cookie });
    assert.equal(response.status, 200);
    const listed = (await response.json()).posts;
    assert.deepEqual(listed.map((post) => post.slug).sort(), ["existing-post", "same-content"]);
    assert.ok(listed.every((post) => post.sha === gitSha(EXISTING)));
  }

  const webp = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBPVP8 "), Buffer.alloc(64)]).toString("base64");
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]).toString("base64");
  const draft = {
    slug: "new-guide",
    title: "A new guide",
    description: "What the guide covers.",
    date: "2026-12-16",
    image: "/images/gallery/shared.webp",
    tags: ["Guides"],
    related: ["security-guard-services"],
    author: "Writer",
    draft: false,
    body: "## First\n\n![client](/images/clients/shared.webp)\n\n![cover](/images/blog/new-guide-aa11bb22.webp)\n\n![photo](/images/blog/new-guide-cc33dd44.webp)",
  };
  const images = [
    { path: "/images/blog/new-guide-aa11bb22.webp", data: webp },
    { path: "/images/blog/new-guide-cc33dd44.webp", data: webp },
    { path: "/images/blog/new-guide-unused00.webp", data: webp },
  ];
  assert.equal((await admin("/save", { cookie: "", body: { isNew: true, post: draft } })).status, 401);
  assert.equal((await admin("/save", { cookie, body: { isNew: true, post: { ...draft, slug: "Bad Slug" } } })).status, 400);
  assert.equal((await admin("/save", { cookie, body: { isNew: true, post: { ...draft, description: "" } } })).status, 400);
  assert.equal((await admin("/save", { cookie, body: { isNew: true, post: draft, images: [{ ...images[0], data: png }] } })).status, 400);
  assert.equal((await admin("/save", { cookie, body: { isNew: true, post: { ...draft, image: "javascript:alert(1)" } } })).status, 400);

  // Blog saves cannot store site-wide images, even when the post references the upload.
  const rejectSharedUploads = async (signedInCookie) => {
    const before = counts();
    for (const dir of ["clients", "gallery", "banners", "testimonials", "seo", "services", "brand"]) {
      const path = `/images/${dir}/shared.webp`;
      const response = await admin("/save", {
        cookie: signedInCookie,
        body: { isNew: true, post: { ...draft, image: path }, images: [{ path, data: webp }] },
      });
      assert.equal(response.status, 400);
      assert.match((await response.json()).error, /must use \/images\/blog\//);
    }
    assert.deepEqual(counts(), before, "Rejected uploads must not write anything");
  };
  await rejectSharedUploads(cookie);

  // A large save (well over the 20 KB enquiry limit) is accepted on /save.
  const bigBody = `${draft.body}\n\n${"Long paragraph. ".repeat(4000)}`;
  response = await admin("/save", { cookie, body: { isNew: true, post: { ...draft, body: bigBody }, images } });
  assert.equal(response.status, 200, await response.clone().text());
  let saved = await response.json();
  const stored = postRow("new-guide");
  assert.ok(stored);
  assert.equal(saved.sha, stored.sha);
  assert.equal(saved.commit, undefined, "Saves go to the database; there is no commit to wait for");
  assert.match(latestActivity(), /^blog: add "A new guide" \(writer via admin\)$/);
  assert.ok(stored.text.startsWith('---\ntitle: "A new guide"\n'));
  assert.equal(uploadRow("/images/blog/new-guide-aa11bb22.webp").type, "image/webp");
  assert.ok(uploadRow("/images/blog/new-guide-cc33dd44.webp"));
  assert.equal(uploadRow("/images/blog/new-guide-unused00.webp"), undefined);
  // Existing shared cover/body image references remain valid without re-uploading their files.
  assert.match(stored.text, /image: "\/images\/gallery\/shared.webp"/);
  assert.ok(stored.text.includes("/images/clients/shared.webp"));

  assert.equal((await admin("/save", { cookie, body: { isNew: true, post: draft } })).status, 409);
  assert.equal((await admin("/save", { cookie, body: { isNew: false, baseSha: "0".repeat(40), post: draft } })).status, 409);
  response = await admin("/save", { cookie, body: { isNew: false, baseSha: saved.sha, post: { ...draft, title: "A better guide" } } });
  assert.equal(response.status, 200);
  saved = await response.json();
  assert.equal(saved.sha, postRow("new-guide").sha);
  assert.match(postRow("new-guide").text, /title: "A better guide"/);

  response = await admin(`/post?slug=new-guide`, { cookie });
  assert.equal(response.status, 200);
  const loaded = await response.json();
  assert.equal(loaded.post.title, "A better guide");
  assert.equal(loaded.sha, saved.sha);
  assert.equal((await admin(`/post?slug=missing`, { cookie })).status, 404);

  // Saves are live at once, so the old deployment-status route is gone.
  assert.equal((await admin(`/deployed?commit=${"a".repeat(40)}&live=${"b".repeat(40)}`, { cookie })).status, 404);

  assert.equal((await admin("/delete", { cookie, body: { slug: "new-guide", baseSha: "1".repeat(40) } })).status, 409);
  response = await admin("/delete", { cookie, body: { slug: "new-guide", baseSha: saved.sha } });
  assert.equal(response.status, 200);
  assert.equal(postRow("new-guide"), undefined);

  response = await admin("/logout", { cookie, body: {} });
  assert.match(response.headers.get("set-cookie"), /^jis_admin=; .*Max-Age=0$/);

  // ---- Site settings (administrators) ----
  response = await admin("/login", { body: { username: "owner", password: PASSWORD }, headers: { "X-Forwarded-For": "192.0.2.60" } });
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).user, { name: "owner", role: "admin" });
  const ownerCookie = cookieOf(response);
  await rejectSharedUploads(ownerCookie);
  response = await admin("/settings", { cookie: ownerCookie });
  assert.equal(response.status, 200);
  const current = await response.json();
  assert.equal(current.sha, gitSha(SETTINGS));
  assert.deepEqual(current.settings, JSON.parse(SETTINGS));
  assert.equal(current.problem, undefined);

  const put = (settings, extra = {}) => admin("/settings", { cookie: ownerCookie, body: { settings, baseSha: current.sha, ...extra } });
  // Values that end up in scripts, iframes, links or image tags are checked strictly.
  for (const [mutate, section] of [
    [(s) => (s.seo.gtmId = "GTM-1');alert(1);//"), "seo"],
    [(s) => (s.contact.mapEmbed = "https://evil.example/maps?output=embed"), "contact"],
    [(s) => (s.clients.items[0].logo = "https://evil.example/logo.png"), "clients"],
    [(s) => (s.gallery.items[0].src = "/images/../../etc/passwd.png"), "gallery"],
    [(s) => (s.social.facebook = "javascript:alert(1)"), "social"],
    [(s) => (s.contact.emails = []), "contact"],
    [(s) => (s.contact.closes = "08:00"), "contact"],
    [(s) => (s.highlights.stats = []), "highlights"],
  ]) {
    const bad = structuredClone(current.settings);
    mutate(bad);
    response = await put(bad);
    assert.equal(response.status, 400);
    assert.equal((await response.json()).problem.section, section);
  }
  assert.equal((await admin("/settings", { cookie: ownerCookie, body: { settings: current.settings } })).status, 400);
  // Saving unchanged settings writes nothing.
  const countsBefore = counts();
  response = await put(current.settings);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).unchanged, true);
  assert.deepEqual(counts(), countsBefore);

  // A change with a new client logo is one save; uploads the settings do not use are dropped.
  const changed = structuredClone(current.settings);
  changed.contact.phone = "+91 98100 00000";
  changed.clients.items.push({ name: "New Client", logo: "/images/clients/new-client-ab12cd34.webp" });
  assert.equal((await put(changed, { images: [{ path: "/images/clients/../new-client.webp", data: webp }] })).status, 400);
  assert.equal((await put(changed, { images: [{ path: "/images/private/new-client-ab12cd34.webp", data: webp }] })).status, 400);
  response = await put(changed, {
    images: [
      { path: "/images/clients/new-client-ab12cd34.webp", data: webp },
      { path: "/images/gallery/unused-00000000.webp", data: webp },
    ],
  });
  assert.equal(response.status, 200, await response.clone().text());
  const savedSettings = await response.json();
  const storedSettings = row("SELECT text, sha FROM settings WHERE id = 1");
  assert.equal(savedSettings.sha, storedSettings.sha);
  assert.equal(savedSettings.commit, undefined);
  assert.equal(JSON.parse(storedSettings.text).contact.phone, "+91 98100 00000");
  assert.ok(storedSettings.text.endsWith("}\n"));
  assert.match(latestActivity(), /^settings: update Contact & location, Clients \(owner via admin\)$/);
  assert.ok(uploadRow("/images/clients/new-client-ab12cd34.webp"));
  assert.equal(uploadRow("/images/gallery/unused-00000000.webp"), undefined);
  // A tab still holding the old version cannot overwrite the newer save.
  response = await put({ ...changed, business: { ...changed.business, tagline: "From a stale tab" } });
  assert.equal(response.status, 409);

  // ---- Service pages (administrators) ----
  const service = "/services/security-guard-services";
  const listPages = async () => {
    const response = await admin("/service-pages", { cookie: ownerCookie });
    assert.equal(response.status, 200);
    return (await response.json()).pages;
  };
  const openPage = async (path) => {
    const response = await admin(`/service-page?path=${encodeURIComponent(path)}`, { cookie: ownerCookie });
    assert.equal(response.status, 200, await response.clone().text());
    return response.json();
  };
  const savePage = (page, change) => admin("/service-page", { cookie: ownerCookie, body: { path: page.path, content: {}, seo: page.seo, baseSha: page.sha, ...change } });
  const savedPage = async (page, change) => {
    const response = await savePage(page, change);
    assert.equal(response.status, 200, await response.clone().text());
    return response.json();
  };
  const ownSeo = (path) => JSON.parse(row("SELECT text FROM settings WHERE id = 1").text).pages.items.find((item) => item.path === path);

  const listedPages = await listPages();
  assert.equal(listedPages[0].path, "/services");
  for (const path of [service, `${service}/noida`, "/services/payroll-services"]) assert.ok(listedPages.some((p) => p.path === path), `${path} can be edited`);
  assert.ok(!listedPages.some((p) => p.path.startsWith("/services/payroll-services/")), "The payroll service has no city pages");
  assert.ok(listedPages.every((p) => p.name && p.title && Array.isArray(p.suggestions) && p.edited === false && !p.updatedAt));
  for (const path of ["", "/", "/about", "/services/", "/services/not-a-service", `${service}/not-a-city`, "/services/payroll-services/noida", `${service}/noida/more`])
    assert.equal((await admin(`/service-page?path=${encodeURIComponent(path)}`, { cookie: ownerCookie })).status, 404, `"${path}" is not a service page`);

  let servicePage = await openPage(service);
  assert.equal(servicePage.name, "Security Guard Services");
  assert.deepEqual(servicePage.content, servicePage.builtIn, "Before any change a page has its built-in text");
  // Each mistake is named with its field, and saves nothing.
  const beforeMistakes = counts();
  for (const [change, path] of [
    [{ content: { name: "x".repeat(61) } }, ["name"]],
    [{ content: { faqs: [{ q: "A question without an answer?", a: " " }] } }, ["faqs", 0, "a"]],
    [{ content: { roles: [] } }, ["roles"]],
    [{ content: { image: "https://evil.example/photo.jpg" } }, ["image"]],
    [{ content: { cityIntro: ["Guards in {city}.", "Guards in {town}."] } }, ["cityIntro", 1]],
    [{ content: { citySeoTitle: "The same title for every city" } }, ["citySeoTitle"]],
    [{ seo: { title: "", description: "x".repeat(2000) } }, ["seo", "description"]],
  ]) {
    response = await savePage(servicePage, change);
    assert.equal(response.status, 400, JSON.stringify(change));
    const { error, problem } = await response.json();
    assert.deepEqual(problem?.path, path, error);
    assert.equal(problem.message, error);
  }
  for (const body of [{}, { path: service, content: [], seo: {}, baseSha: servicePage.sha }, { path: service, content: {}, seo: {} }]) {
    assert.equal((await admin("/service-page", { cookie: ownerCookie, body })).status, 400);
  }
  assert.equal((await savePage({ ...servicePage, path: "/about" })).status, 404);
  response = await savePage(servicePage, { content: { image: "/images/gallery/new-ab12cd34.webp" }, images: [{ path: "/images/gallery/new-ab12cd34.webp", data: webp }] });
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /must use \/images\/services\//);
  // Neither unchanged text nor fields that only the code sets are a change.
  assert.equal((await savedPage(servicePage, { content: { summary: servicePage.builtIn.summary, slug: "other", layout: "payroll", cityPages: false, order: 9 } })).unchanged, true);
  assert.deepEqual(counts(), beforeMistakes);

  // Only the changed fields are stored; the Google text goes where Page titles keeps it.
  const photo = "/images/services/guards-ab12cd34.webp";
  const saved1 = await savedPage(servicePage, {
    content: { summary: "  Guards for every gate.  ", image: photo, heroPoints: ["First point", " ", "Second point"], roles: servicePage.builtIn.roles },
    seo: { title: "Security Guard Company in India", description: "" },
    images: [
      { path: photo, data: webp },
      { path: "/images/services/unused-ab12cd34.webp", data: webp },
    ],
  });
  assert.deepEqual(pageChanges(service), { summary: "Guards for every gate.", image: photo, heroPoints: ["First point", "Second point"] });
  assert.equal(ownSeo(service).title, "Security Guard Company in India");
  assert.equal(saved1.content.summary, "Guards for every gate.");
  assert.equal(saved1.updatedBy, "owner");
  assert.ok(uploadRow(photo));
  assert.equal(uploadRow("/images/services/unused-ab12cd34.webp"), undefined);
  assert.equal(latestActivity(), 'services: update "Security Guard Services" (owner via admin)');
  const listedPage = (await listPages()).find((p) => p.path === service);
  assert.equal(listedPage.edited, true);
  assert.equal(listedPage.title, "Security Guard Company in India | JIS Group");
  // A tab that still has the older text cannot overwrite it, also when only the Google text is newer.
  assert.equal((await savePage(servicePage, { content: { summary: "From a stale tab" } })).status, 409);
  const latest = await (await admin("/settings", { cookie: ownerCookie })).json();
  latest.settings.pages.items.find((item) => item.path === service).title = "Changed under Page titles";
  assert.equal((await admin("/settings", { cookie: ownerCookie, body: { settings: latest.settings, baseSha: latest.sha } })).status, 200);
  assert.equal((await savePage(saved1, { content: { summary: "From a stale tab" } })).status, 409);

  // Without its change, or with only spaces in it, a text is the built-in one again. So is a Google title that says the same.
  servicePage = await openPage(service);
  assert.equal(servicePage.seo.title, "Changed under Page titles");
  await savedPage(servicePage, { content: { heroTitle: "  " }, seo: { title: "Security Guard Services in India", description: "" } });
  assert.deepEqual(pageChanges(service), {});
  assert.equal(ownSeo(service), undefined, "The page follows the built-in Google text again");
  assert.equal((await listPages()).find((p) => p.path === service).edited, false);

  // Text for all city pages: a city keeps its own Google title until the admin replaces it.
  servicePage = await openPage(service);
  assert.ok(servicePage.citySeo.title > 1, "The fixture has city pages with their own titles");
  const noida = await openPage(`${service}/noida`);
  const forCities = { cityHeroTitle: "Guards in {city}, {state}", citySeoTitle: "Security Guard Services in {city} – 24×7" };
  servicePage = await savedPage(servicePage, { content: forCities });
  assert.equal((await openPage(`${service}/noida`)).content.heroTitle, "Guards in Noida, Uttar Pradesh");
  assert.equal(ownSeo(`${service}/noida`).title, noida.seo.title);
  const housekeepingTitle = ownSeo("/services/housekeeping-services/noida").title;
  servicePage = await savedPage(servicePage, { content: forCities, replaceCitySeo: ["title"] });
  assert.equal(servicePage.citySeo.title, 0);
  assert.ok(!ownSeo(`${service}/noida`)?.title, "The city's own title was replaced");
  assert.equal(ownSeo("/services/housekeeping-services/noida").title, housekeepingTitle, "Other services keep theirs");
  assert.equal((await listPages()).find((p) => p.path === `${service}/pune`).title, "Security Guard Services in Pune – 24×7 | JIS Group");
  // One city's page: its own text wins, the rest follows the service.
  const noidaNow = await openPage(`${service}/noida`);
  await savedPage(noidaNow, { content: { heroTitle: "Guards in Noida Sector 62" } });
  assert.deepEqual(pageChanges(`${service}/noida`), { heroTitle: "Guards in Noida Sector 62" });
  await savedPage(servicePage, { content: { ...forCities, cityHeroTitle: "{city} guards" } });
  assert.equal((await openPage(`${service}/noida`)).content.heroTitle, "Guards in Noida Sector 62");
  assert.equal((await openPage(`${service}/pune`)).content.heroTitle, "Pune guards");

  // Activity: saves that changed site content, newest first.
  response = await admin("/activity", { cookie: ownerCookie });
  assert.equal(response.status, 200);
  const { activity } = await response.json();
  assert.match(activity[0].message, /^services: update "Security Guard Services"/);
  assert.ok(activity.some((a) => a.message.startsWith("settings: update Contact & location, Clients")));
  assert.ok(activity.some((a) => a.message === "blog: delete new-guide (writer via admin)"));
  assert.ok(activity.every((a) => /^[0-9a-f]{40}$/.test(a.sha) && a.date));

  // ---- Two-step sign-in ----
  const fromSecure = { "X-Forwarded-For": "192.0.2.70" };
  response = await admin("/login", { body: { username: "secure", password: PASSWORD }, headers: fromSecure });
  assert.equal(response.status, 401);
  assert.equal((await response.json()).needCode, true);
  assert.equal(response.headers.get("set-cookie"), null);
  const valid = new Set([-1, 0, 1].map((d) => totp(SECRET, Math.floor(Date.now() / 30_000) + d)));
  let wrongCode = 0;
  while (valid.has(String(wrongCode).padStart(6, "0"))) wrongCode++;
  response = await admin("/login", { body: { username: "secure", password: PASSWORD, code: String(wrongCode).padStart(6, "0") }, headers: fromSecure });
  assert.equal(response.status, 401);
  const code = totp(SECRET);
  response = await admin("/login", { body: { username: "secure", password: "wrong-password", code }, headers: fromSecure });
  assert.equal(response.status, 401);
  assert.equal((await response.json()).needCode, undefined);
  response = await admin("/login", { body: { username: "secure", password: PASSWORD, code }, headers: fromSecure });
  assert.equal(response.status, 200);
  assert.ok(cookieOf(response).startsWith("jis_admin="));
  // A code works once.
  assert.equal((await admin("/login", { body: { username: "secure", password: PASSWORD, code }, headers: fromSecure })).status, 401);

  // Simultaneous checks must consume a time step once, even while their HMACs run concurrently.
  const concurrentAccount = { name: "concurrent-test", role: "admin", hash: "", totp: base32(SECRET) };
  const concurrentCode = totp(SECRET);
  const accepted = await Promise.all(Array.from({ length: 8 }, () => verifyTotp(concurrentAccount, concurrentCode)));
  assert.equal(accepted.filter(Boolean).length, 1);
  assert.equal(await verifyTotp(concurrentAccount, concurrentCode), false);

  // ---- Sign-in throttles ----
  // 10 attempts per IP per 15 minutes, whatever the username.
  for (let attempt = 1; attempt <= 11; attempt++) {
    response = await admin("/login", { body: { username: `guess${attempt}`, password: "wrong-password" }, headers: { "X-Forwarded-For": "192.0.2.50" } });
    assert.equal(response.status, attempt === 11 ? 429 : 401);
  }
  // 10 failures for one username, from any number of IPs, pause that account's sign-in.
  for (let attempt = 1; attempt <= 10; attempt++) {
    response = await admin("/login", { body: { username: "owner", password: "wrong-password" }, headers: { "X-Forwarded-For": `198.51.100.${attempt}` } });
    assert.equal(response.status, 401);
  }
  response = await admin("/login", { body: { username: "owner", password: PASSWORD }, headers: { "X-Forwarded-For": "198.51.100.99" } });
  assert.equal(response.status, 429);

  // ---- IP allowlist: a second server that only accepts the office network ----
  restricted = startApi({ ADMIN_ALLOWED_IPS: "203.0.113.5, 198.51.100.0/24" });
  const restrictedOrigin = await restricted.ready;
  const fromIp = (ip) => admin("/me", { base: restrictedOrigin, headers: { "X-Forwarded-For": ip } });
  assert.equal((await fromIp("192.0.2.1")).status, 403);
  assert.equal((await fromIp("203.0.113.6")).status, 403);
  assert.equal((await fromIp("203.0.113.5")).status, 401);
  assert.equal((await fromIp("198.51.100.200")).status, 401);
  assert.equal((await admin("/login", { base: restrictedOrigin, body: { username: "owner", password: PASSWORD }, headers: { "X-Forwarded-For": "192.0.2.1" } })).status, 403);

  console.log("API smoke checks passed: health, routing, captcha, validation, origin, honeypot, body limits, and the admin dashboard (roles, two-step sign-in, throttles, IP allowlist, posts, settings, service pages, activity, content database saves, conflicts, images). No messages sent.");
} finally {
  clearTimeout(deadline);
  contentDb?.close();
  await api.stop();
  await restricted?.stop();
  assert.equal(dirname(resolve(contentFixture)), resolve(tmpdir()));
  assert.ok(basename(contentFixture).startsWith("jis-api-content-"));
  await rm(contentFixture, { recursive: true, force: true });
  assert.equal(dirname(resolve(enquiryFixture)), resolve(tmpdir()));
  assert.ok(basename(enquiryFixture).startsWith("jis-api-enquiries-"));
  await rm(enquiryFixture, { recursive: true, force: true });
}
