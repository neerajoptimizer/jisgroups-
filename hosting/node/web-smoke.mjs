// Run after `npm run build` and `npm run build:api`. Starts the production website (the Next.js
// standalone server) and the API on one temporary content database, as they run on the server, then
// checks that admin saves are on the website at once, that uploads are served and optimised, that
// pages carry what fast loading (LCP) depends on, that the click ID of a Google ad is kept from any
// page, and that the website stays up without its database. Loopback only: temporary files, no
// messages sent.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { adClickFromCookies } from "../../build/node/lib/ad-click.js";
import { hashPassword } from "../../build/node/server/admin-auth.js";

const standalone = resolve(".next/standalone");
const webEntry = join(standalone, "server.js");
const apiEntry = resolve("build/node/hosting/node/server.js");
for (const file of [webEntry, join(standalone, "content/settings.json"), join(standalone, "public"), join(standalone, ".next/static"), apiEntry]) {
  await stat(file).catch(() => { throw new Error(`${file} is missing: run npm run build and npm run build:api first.`); });
}

const fixture = await mkdtemp(join(tmpdir(), "jis-web-"));
const dbFile = join(fixture, "content.db");
const seedDir = join(standalone, "content");
const seedSettings = JSON.parse(await readFile(join(seedDir, "settings.json"), "utf8"));
const password = "web-smoke-only-password";
const hash = await hashPassword(password);
const children = new Set();
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const escapeHtml = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const freePort = () => new Promise((done, fail) => {
  const probe = createServer();
  probe.once("error", fail);
  probe.listen(0, "127.0.0.1", () => {
    const { port } = probe.address();
    probe.close(() => done(port));
  });
});

/** Starts a process and returns its recent output, for failure messages. */
function start(args, options) {
  const child = spawn(process.execPath, args, { ...options, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  children.add(child);
  child.once("exit", () => children.delete(child));
  let output = "";
  const keep = (chunk) => { output = (output + chunk).slice(-4000); };
  child.stdout.on("data", keep);
  child.stderr.on("data", keep);
  return { child, output: () => output };
}

async function stop(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  await new Promise((done) => {
    const timer = setTimeout(() => { child.kill("SIGKILL"); done(); }, 3000);
    child.once("exit", () => { clearTimeout(timer); done(); });
    child.kill("SIGTERM");
  });
}

const serverEnv = (extra) => ({
  ...process.env,
  NODE_ENV: "production",
  NODE_OPTIONS: "--disable-warning=ExperimentalWarning",
  NEXT_TELEMETRY_DISABLED: "1",
  CONTENT_SEED_DIR: seedDir,
  JIS_ADMIN_LOCAL_ROOT: "",
  ...extra,
});

/** The website, as systemd runs it: `node server.js` in the release's web/ folder. */
async function startWeb(contentDbPath) {
  const port = await freePort();
  const web = start([webEntry], { cwd: standalone, env: serverEnv({ PORT: String(port), HOSTNAME: "127.0.0.1", CONTENT_DB_PATH: contentDbPath }) });
  const base = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 30_000;
  for (;;) {
    if (web.child.exitCode !== null) throw new Error(`The website exited (${web.child.exitCode}): ${web.output()}`);
    try {
      const response = await fetch(`${base}/healthz`, { signal: AbortSignal.timeout(2000) });
      await response.text();
      return { ...web, base };
    } catch {}
    if (Date.now() > deadline) throw new Error(`The website did not start: ${web.output()}`);
    await sleep(100);
  }
}

async function startApi() {
  const api = start([apiEntry], {
    cwd: fixture,
    env: serverEnv({
      PORT: "0",
      CONTENT_DB_PATH: dbFile,
      ENQUIRY_DATA_DIR: join(fixture, "enquiries"),
      ADMIN_USERS: `owner:admin:${hash}`,
      ADMIN_SESSION_SECRET: "web-smoke-only-session-secret-with-32-chars",
      ADMIN_ALLOWED_IPS: "",
      ADMIN_REPLY_SEND_IN_PREVIEW: "",
      CAPTCHA_SECRET: "isolated-web-test-captcha-secret",
      RECAPTCHA_SITE_KEY: "",
      RECAPTCHA_SECRET_KEY: "",
      BREVO_API_KEY: "",
      RESEND_API_KEY: "",
      ENQUIRY_WEBHOOK_URL: "",
    }),
  });
  const deadline = Date.now() + 15_000;
  for (;;) {
    const match = api.output().match(/listening on 127\.0\.0\.1:(\d+)/);
    if (match) return { ...api, base: `http://127.0.0.1:${match[1]}` };
    if (api.child.exitCode !== null) throw new Error(`The API exited (${api.child.exitCode}): ${api.output()}`);
    if (Date.now() > deadline) throw new Error(`The API did not start: ${api.output()}`);
    await sleep(50);
  }
}

async function get(base, path, status = 200, headers = {}) {
  const response = await fetch(base + path, { headers, redirect: "manual", signal: AbortSignal.timeout(20_000) });
  const body = Buffer.from(await response.arrayBuffer());
  assert.equal(response.status, status, `GET ${path} returned ${response.status}: ${body.toString("utf8", 0, 300)}`);
  return { response, body, html: body.toString("utf8") };
}

try {
  // Both processes start on an empty database at once: whichever is first fills it from content/.
  const [web, api] = await Promise.all([startWeb(dbFile), startApi()]);
  let cookie = "";
  const admin = async (path, body, status = 200) => {
    const response = await fetch(`${api.base}/api/admin${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { Origin: "http://localhost:3000", ...(cookie ? { Cookie: cookie } : {}), ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
    assert.equal(response.status, status, `${path}: ${await response.clone().text()}`);
    return response;
  };
  cookie = (await admin("/login", { username: "owner", password })).headers.get("set-cookie").split(";")[0];
  const me = await (await admin("/me")).json();
  assert.equal(me.storage, "database");
  assert.equal(me.publishing, true);
  assert.deepEqual(JSON.parse((await get(web.base, "/healthz")).html), { ok: true });

  // ---- Pages render from the seeded database, with what fast loading depends on ----
  const home = await get(web.base, "/");
  assert.ok(home.html.includes(escapeHtml(seedSettings.contact.phone)), "The home page shows the phone number from the settings");
  assert.equal(home.response.headers.get("x-powered-by"), null);
  assert.match(home.response.headers.get("cache-control") || "", /no-store/, "Pages are never cached stale after a save");
  const preloads = home.html.match(/<link[^>]+rel="preload"[^>]*>/g) || [];
  // React also preloads small images high on the page (the logo) at the browser's normal, low priority.
  const urgentImages = preloads.filter((tag) => /as="image"/.test(tag) && /fetchpriority="high"/i.test(tag));
  assert.equal(urgentImages.length, 1, `One image, the hero, is fetched first: ${urgentImages.join(" ")}`);
  assert.match(urgentImages[0], /\/_next\/image\?url=%2Fimages%2Fgallery%2Fjis-team\.jpg&amp;w=640&amp;q=50 640w/, "The hero image is resized for the screen");
  const fontPreloads = preloads.filter((tag) => /as="font"/.test(tag));
  assert.ok(fontPreloads.length <= 2, `At most two fonts are preloaded: ${fontPreloads.join(" ")}`);
  assert.ok(!/<script[^>]+src="https:\/\/www\.googletagmanager\.com/.test(home.html), "Tag Manager does not load with the page (it loads once the page is idle)");
  const cssLinks = home.html.match(/<link[^>]+rel="stylesheet"[^>]*>/g) || [];
  assert.ok(cssLinks.length >= 1);
  const asset = home.html.match(/\/_next\/static\/[^"'\s)]+\.(?:css|js)/)[0];
  const assetResponse = await get(web.base, asset);
  assert.match(assetResponse.response.headers.get("cache-control"), /immutable/, "Built files are cached for good");
  for (const path of ["/about", "/services", "/services/payroll-services", "/contact", "/blog", "/gallery", "/clients", "/faq", "/get-a-quote", "/locations", "/industries", "/sitemap.xml", "/robots.txt", "/manifest.webmanifest"]) {
    await get(web.base, path);
  }
  const optimisedLogo = await get(web.base, `/_next/image?url=${encodeURIComponent("/images/logo.png")}&w=640&q=75`, 200, { Accept: "image/avif,image/webp,*/*" });
  assert.equal(optimisedLogo.response.headers.get("content-type"), "image/avif", "Images are converted to AVIF (sharp is in the build)");
  const logoFile = await stat(join(standalone, "public/images/logo.png"));
  assert.ok(optimisedLogo.body.length < logoFile.size / 4, `The optimised logo (${optimisedLogo.body.length} bytes) is far smaller than logo.png (${logoFile.size} bytes)`);
  await get(web.base, `/_next/image?url=${encodeURIComponent("/images/logo.png")}&w=640&q=90`, 400);

  // ---- Unknown addresses get the full 404 page from the server ----
  for (const path of ["/services/not-a-service", "/services/security-guard-services/not-a-city", "/services/payroll-services/noida", "/locations/not-a-city", "/blog/not-a-post", "/not-a-page"]) {
    const missing = await get(web.base, path, 404);
    assert.ok(missing.html.includes("<header"), `${path}: the 404 page is rendered on the server with the site header`);
  }

  // ---- The thank-you page is served once per lead, never when opened directly ----
  // Behind Nginx (the host and https come in headers), home must still be this site's address.
  for (const headers of [{}, { Host: "jisgroup.in", "X-Forwarded-Proto": "https", "X-Forwarded-For": "203.0.113.9" }]) {
    const origin = headers.Host ? "https://jisgroup.in" : web.base;
    const direct = await get(web.base, "/thank-you?gclid=test-click&utm_source=google", 307, headers);
    const home = new URL(direct.response.headers.get("location"), `${origin}/thank-you`);
    assert.equal(home.href, `${origin}/?gclid=test-click&utm_source=google`, "Opened directly, the thank-you page sends the visitor home, keeping ad parameters");
  }
  const thanks = await get(web.base, "/thank-you?gclid=test-click", 200, { Cookie: "jis_lead=1" });
  assert.ok(thanks.html.includes("received your enquiry"), "After a lead, the thank-you page is served");
  assert.ok(thanks.html.includes(`gtm.js?id=`) && thanks.html.includes(JSON.stringify(seedSettings.seo.gtmId)), "Tag Manager loads on the thank-you page");
  assert.match(thanks.response.headers.get("set-cookie") || "", /^jis_lead=;.*Path=\/thank-you.*(Max-Age=0|Expires=Thu, 01 Jan 1970)/i, "Serving it removes the lead cookie, so a reload counts no second conversion");
  assert.match(thanks.response.headers.get("cache-control") || "", /no-store/);

  // ---- Any page opened from a Google ad keeps its click ID for 90 days, for the forms sent later ----
  const clickCookies = async (path, status, headers) =>
    (await get(web.base, path, status, headers)).response.headers.getSetCookie().filter((line) => line.startsWith("jis_click="));
  const adPages = ["/", "/about", "/services", "/services/payroll-services", "/services/security-guard-services/noida", "/locations", "/locations/noida", "/industries", "/blog", "/clients", "/faq", "/contact", "/get-a-quote"];
  for (const path of [...adPages, "/not-a-page", "/services/not-a-service"]) {
    const status = path.includes("/not-a-") ? 404 : 200;
    for (const key of ["gclid", "gbraid", "wbraid"]) {
      const [line, ...others] = await clickCookies(`${path}?utm_source=google&${key}=Web-Smoke_${key}`, status);
      assert.ok(line && !others.length, `${path} keeps ${key} in one cookie`);
      const [cookie, ...attributes] = line.split("; ");
      assert.deepEqual(adClickFromCookies(cookie), { [key]: `Web-Smoke_${key}` }, "The API reads the ID back exactly as the ad sent it");
      const sent = attributes.map((attribute) => attribute.toLowerCase());
      for (const attribute of ["path=/", "max-age=7776000", "secure", "httponly", "samesite=lax"]) assert.ok(sent.includes(attribute), `${path}: ${attribute} in ${line}`);
    }
  }
  const [allThree] = await clickCookies("/contact?gclid=A.1&gbraid=B~2&wbraid=C-3");
  assert.deepEqual(adClickFromCookies(allThree.split("; ")[0]), { gclid: "A.1", gbraid: "B~2", wbraid: "C-3" });
  // Without a usable ID nothing is set, so a cookie from an earlier ad stays as it is.
  for (const query of ["", "?utm_source=google", "?gclid=", "?gclid=%3Cscript%3E", "?gclid=a%0D%0Ab", `?gclid=${"x".repeat(513)}`]) {
    for (const path of ["/", "/services/payroll-services"]) assert.deepEqual(await clickCookies(path + query), [], `${path}${query.slice(0, 40)} sets no click cookie`);
  }
  assert.deepEqual(await clickCookies("/thank-you?gclid=test-click", 200, { Cookie: "jis_lead=1" }), []);

  // ---- A settings save is on the website with the next request ----
  const current = await (await admin("/settings")).json();
  const settings = structuredClone(current.settings);
  settings.contact.phone = "+91 99999 01234";
  settings.contact.whatsapp = "+91 99999 01234";
  settings.business.tagline = "Saved in the web test and shown at once";
  settings.pages.items = [{ path: "/about", title: "About JIS Group, from the web test", description: "" }];
  settings.highlights.steps = [1, 2, 3, 4, 5, 6].map((n) => ({ title: `Step ${n} from the web test`, text: "More steps than the design has icons." }));
  const savedAt = Date.now();
  await admin("/settings", { settings, baseSha: current.sha });
  const contact = await get(web.base, "/contact");
  const liveIn = Date.now() - savedAt;
  assert.ok(contact.html.includes("+91 99999 01234"), "The new phone number is on the contact page at once");
  assert.ok(contact.html.includes("tel:+919999901234"));
  assert.ok(!contact.html.includes(escapeHtml(seedSettings.contact.phone)), "The old phone number is gone");
  assert.ok((await get(web.base, "/")).html.includes("+91 99999 01234"), "and in the header of every page");
  assert.equal(JSON.parse((await get(web.base, "/manifest.webmanifest")).html).description, "Saved in the web test and shown at once");
  assert.match((await get(web.base, "/about")).html, /<title>About JIS Group, from the web test \| JIS Group<\/title>/, "A page title edit is live at once");

  for (const path of ["/", "/services"]) assert.ok((await get(web.base, path)).html.includes("Step 6 from the web test"), `${path} shows every step the settings allow`);

  // ---- A post with an uploaded image: live, listed, in the sitemap, image served and optimised ----
  const cover = await readFile(join(standalone, "public/images/gallery/jis-team.jpg"));
  const post = {
    slug: "web-smoke-guide",
    title: "Web smoke guide",
    description: "Published in the website test, straight from the content database.",
    date: "2026-12-18",
    image: "/images/blog/web-smoke-cover.jpg",
    tags: ["Guides"],
    related: [],
    author: "Test Writer",
    draft: false,
    body: "## Live at once\n\nSaved in the database and rendered by Next.js on the next request.",
  };
  const saved = await (await admin("/save", { isNew: true, post, images: [{ path: post.image, data: cover.toString("base64") }] })).json();
  const article = await get(web.base, `/blog/${post.slug}`);
  assert.ok(article.html.includes(post.title), "A new post is live at once");
  assert.ok((await get(web.base, "/blog")).html.includes(post.title), "and listed on the blog");
  assert.ok((await get(web.base, "/sitemap.xml")).html.includes(`/blog/${post.slug}</loc>`), "and in the sitemap");
  const image = await get(web.base, post.image);
  assert.equal(image.response.headers.get("content-type"), "image/jpeg");
  assert.match(image.response.headers.get("cache-control"), /max-age=31536000.*immutable/);
  assert.deepEqual(image.body, cover, "The uploaded image is served from the database unchanged");
  await get(web.base, post.image, 304, { "If-None-Match": image.response.headers.get("etag") });
  const optimisedCover = await get(web.base, `/_next/image?url=${encodeURIComponent(post.image)}&w=640&q=75`, 200, { Accept: "image/avif,image/webp,*/*" });
  assert.equal(optimisedCover.response.headers.get("content-type"), "image/avif");
  assert.ok(optimisedCover.body.length < cover.length / 3, `The optimised upload (${optimisedCover.body.length} bytes) is far smaller than the original (${cover.length} bytes)`);
  await get(web.base, "/images/blog/not-uploaded.jpg", 404);

  // ---- Drafts stay hidden; deleting a post takes it off at once ----
  const draft = { ...post, slug: "web-smoke-draft", title: "Web smoke draft", draft: true, image: "/images/blog/web-smoke-cover.jpg" };
  await admin("/save", { isNew: true, post: draft });
  await get(web.base, `/blog/${draft.slug}`, 404);
  assert.ok(!(await get(web.base, "/blog")).html.includes(draft.title), "Drafts are not listed");
  assert.ok(!(await get(web.base, "/sitemap.xml")).html.includes(draft.slug), "Drafts are not in the sitemap");
  await admin("/delete", { slug: post.slug, baseSha: saved.sha });
  await get(web.base, `/blog/${post.slug}`, 404);
  assert.ok(!(await get(web.base, "/sitemap.xml")).html.includes(`/blog/${post.slug}<`), "A deleted post leaves the sitemap");

  // ---- A service page save: on the page, in the menu and on every page about the service at once ----
  const service = "/services/security-guard-services";
  const tag = (html, name) => html.match(new RegExp(`<${name}[^>]*>(.*?)</${name}>`, "s"))?.[1].replace(/<!-- -->/g, "");
  const sitemapEntry = async (path) => (await get(web.base, "/sitemap.xml")).html.split("<url>").find((entry) => entry.includes(`${path}</loc>`));
  const builtInPage = await get(web.base, service);
  assert.equal(tag(builtInPage.html, "title"), "Security Guard Services in India | JIS Group");
  assert.ok(!(await sitemapEntry(service)).includes("<lastmod>"), "The sitemap names no date for text that was never edited");
  const openedPage = await (await admin(`/service-page?path=${service}`)).json();
  const photo = "/images/services/web-smoke-guards.jpg";
  const question = { q: "Is this question from the web test?", a: "Yes, saved in the dashboard and shown at once." };
  const shared = { q: "Is this one on the FAQs page and city pages?", a: "Yes, from the service's second list." };
  const content = {
    name: "Security Guards from the Web Test",
    summary: "A summary from the web test.",
    image: photo,
    heroTitle: "A heading from the web test",
    faqs: [question],
    sharedFaqs: [shared],
    cityHeroTitle: "Web test guards in {city}",
  };
  const savedPage = await (
    await admin("/service-page", { path: service, content, seo: { title: "Guards from the web test | JIS Group", description: "A description from the web test." }, baseSha: openedPage.sha, images: [{ path: photo, data: cover.toString("base64") }] })
  ).json();
  const servicePage = await get(web.base, service);
  assert.equal(tag(servicePage.html, "title"), "Guards from the web test | JIS Group", "The business name is in the title once");
  assert.ok(servicePage.html.includes('<meta name="description" content="A description from the web test."/>'));
  assert.equal(tag(servicePage.html, "h1"), content.heroTitle);
  assert.ok(servicePage.html.includes(`"name":${JSON.stringify(question.q)}`), "The question is in the FAQ data for search engines");
  assert.match(servicePage.html, new RegExp(`<meta property="og:image" content="[^"]*${photo}"`), "Link previews show the new photo");
  assert.equal((await get(web.base, photo)).response.headers.get("content-type"), "image/jpeg");
  for (const path of ["/", "/services", "/contact"]) {
    const { html } = await get(web.base, path);
    assert.ok(html.includes(content.name) && !html.includes(">Security Guard Services<"), `${path} has the new name in its menu`);
  }
  assert.ok((await get(web.base, "/services")).html.includes(content.summary), "/services has the new summary");
  assert.ok((await get(web.base, "/faq")).html.includes(shared.q), "/faq has the question shared by all pages about the service");
  const cityPage = await get(web.base, `${service}/noida`);
  assert.equal(tag(cityPage.html, "h1"), "Web test guards in Noida");
  assert.equal(tag(cityPage.html, "title"), `${content.name} in Noida | JIS Group`);
  assert.ok(cityPage.html.includes(shared.q));
  const today = new Date().toISOString().slice(0, 10);
  for (const path of [service, `${service}/noida`]) assert.ok((await sitemapEntry(path)).includes(`<lastmod>${today}`), `The sitemap has the date of the change of ${path}`);
  assert.ok(!(await sitemapEntry("/services/housekeeping-services")).includes("<lastmod>"));
  await admin("/service-page", { path: service, content: {}, seo: { title: "", description: "" }, baseSha: savedPage.sha });
  const restoredPage = await get(web.base, service);
  for (const name of ["title", "main"]) assert.equal(tag(restoredPage.html, name), tag(builtInPage.html, name), "Without the changes the page is as it was");

  // ---- The admin dashboard page is served and kept out of search ----
  const dashboard = await get(web.base, "/admin");
  assert.match(dashboard.html, /<meta name="robots" content="noindex, nofollow/);

  // ---- The website keeps working while its database cannot be opened ----
  await writeFile(join(fixture, "blocked"), "a file where the database folder should be");
  const fallback = await startWeb(join(fixture, "blocked", "content.db"));
  assert.equal((await get(fallback.base, "/healthz", 503)).response.headers.get("cache-control"), "no-store");
  assert.ok((await get(fallback.base, "/contact")).html.includes(escapeHtml(seedSettings.contact.phone)), "Without the database, pages show this release's content/");
  await get(fallback.base, "/blog");
  assert.equal(tag((await get(fallback.base, service)).html, "h1"), tag(builtInPage.html, "h1"), "and the service pages their built-in text");
  await get(fallback.base, "/images/blog/web-smoke-cover.jpg", 503);
  await stop(fallback.child);

  await Promise.all([stop(web.child), stop(api.child)]);
  console.log(`Website checks passed: the Next.js server and the API on one content database, saves live with the next request (${liveIn} ms), page titles, service and city pages, posts, drafts, deletes, the sitemap, uploaded images (served, cached, optimised to AVIF), ad click IDs kept from every kind of page, full server-rendered 404 pages, hero preload and idle Tag Manager, and pages kept up without the database. Temporary files and loopback servers only.`);
} finally {
  await Promise.all([...children].map(stop));
  // The only recursive removal is the exact generated fixture directly inside the OS temp folder.
  assert.equal(dirname(resolve(fixture)), resolve(tmpdir()));
  assert.ok(basename(fixture).startsWith("jis-web-"));
  await rm(fixture, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
