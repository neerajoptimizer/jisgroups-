// Google Ads click IDs, from the enquiry form to the CSV feed Google Ads Data Manager fetches: isolated
// files, fake credentials and loopback only. Run after `npm run build:api`.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { onRequestPost } from "../../build/node/functions/api/enquiry.js";
import { AD_CLICK_COOKIE, AD_CLICK_SECONDS, adClickCookieValue, adClickFromCookies, adClickFromQuery } from "../../build/node/lib/ad-click.js";
import { feedEmail, feedPhone } from "../../build/node/lib/ads-feed.js";
import { createAdsFeed } from "../../build/node/server/ads-feed.js";
import { hashPassword } from "../../build/node/server/admin-auth.js";
import { createEnquiryStore } from "../../build/node/server/enquiry-store.js";

const DAY = 24 * 60 * 60_000;
const HEADER = "gclid,gbraid,wbraid,email,phone,conversion_name,conversion_time,value,currency";
const FEED = "/feeds/google-ads-leads.csv";
const USER = "google-ads-test";
const PASSWORD = "isolated-feed-test-password-0123";
const fixture = await mkdtemp(join(tmpdir(), "jis-ads-feed-"));
const children = new Set();
const basic = (user, password) => `Basic ${Buffer.from(`${user}:${password}`).toString("base64")}`;
const cookieFor = (click) => `other=1; ${AD_CLICK_COOKIE}=${encodeURIComponent(adClickCookieValue(click))}; last=2`;
let people = 0;
/** A different person each time, so the one-open-request rule does not apply between them. */
const person = (data = {}) => ({ name: `Lead ${++people}`, phone: `+91 90000 ${String(people).padStart(5, "0")}`, city: "Noida", source: "contact", page: "/contact", ...data });
/** The feed's rows as objects, after checking its shape. */
function parse(csv) {
  assert.ok(csv.endsWith("\r\n") && !csv.startsWith("\ufeff"));
  const [header, ...lines] = csv.slice(0, -2).split("\r\n");
  assert.equal(header, HEADER);
  return lines.map((line) => {
    const cells = line.split(",");
    assert.equal(cells.length, 9, line);
    return Object.fromEntries(HEADER.split(",").map((name, index) => [name, cells[index]]));
  });
}

async function stop(child) {
  if (child.exitCode !== null) return;
  await new Promise((done) => {
    const timer = setTimeout(() => { child.kill("SIGKILL"); done(); }, 2000);
    child.once("exit", () => { clearTimeout(timer); done(); });
    child.kill("SIGTERM");
  });
}

/** The real API process, on its own folder. */
async function startApi(extra = {}) {
  await writeFile(join(fixture, "no-content"), "a file, so no content database can be created under it");
  const child = spawn(process.execPath, [resolve("build/node/hosting/node/server.js")], {
    cwd: fixture,
    env: {
      ...process.env, NODE_ENV: "production", PORT: "0", JIS_ADMIN_LOCAL_ROOT: "", ADMIN_REPLY_SEND_IN_PREVIEW: "", ADMIN_ALLOWED_IPS: "",
      ENQUIRY_DATA_DIR: join(fixture, "process"), CONTENT_DB_PATH: join(fixture, "no-content", "content.db"), CONTENT_SEED_DIR: resolve("content"),
      CAPTCHA_SECRET: "isolated-ads-feed-test-captcha-secret", RECAPTCHA_SITE_KEY: "", RECAPTCHA_SECRET_KEY: "",
      BREVO_API_KEY: "", RESEND_API_KEY: "", ENQUIRY_WEBHOOK_URL: "", ENQUIRY_REPEAT_DAYS: "",
      ADMIN_USERS: `owner:admin:${hash},writer:editor:${hash}`, ADMIN_SESSION_SECRET: "isolated-ads-feed-test-session-secret-32",
      GOOGLE_ADS_FEED_USER: USER, GOOGLE_ADS_FEED_PASSWORD: PASSWORD, ...extra,
    },
    stdio: ["ignore", "pipe", "pipe"], windowsHide: true,
  });
  children.add(child);
  child.once("exit", () => children.delete(child));
  let output = "";
  const base = await new Promise((ready, reject) => {
    const timer = setTimeout(() => reject(new Error(`API startup timed out: ${output}`)), 10_000);
    child.stderr.on("data", (chunk) => { output += chunk; });
    child.stdout.on("data", (chunk) => {
      output += chunk;
      const match = output.match(/listening on 127\.0\.0\.1:(\d+)/);
      if (match) { clearTimeout(timer); ready(`http://127.0.0.1:${match[1]}`); }
    });
    child.once("exit", (code) => { clearTimeout(timer); reject(new Error(`API exited ${code}: ${output}`)); });
  });
  let ip = 0;
  const call = (path, { method, headers = {}, body } = {}) => fetch(base + path, {
    method: method ?? (body === undefined ? "GET" : "POST"),
    headers: { Origin: "https://jisgroup.in", "X-Forwarded-For": `203.0.113.${++ip % 250}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(5000),
  });
  return { child, call, output: () => output };
}

const hash = await hashPassword(PASSWORD);
try {
  // ---- Click IDs: read as they are, from an address or this site's cookie; anything malformed is left out ----
  assert.equal(AD_CLICK_SECONDS, 90 * 24 * 60 * 60);
  assert.deepEqual(adClickFromQuery("?utm_source=google&gclid=TeSter-123&GCLID=x"), { gclid: "TeSter-123" }, "case is kept");
  assert.deepEqual(adClickFromQuery("gbraid=0AAA_b-c&wbraid=Cj8.K~q"), { gbraid: "0AAA_b-c", wbraid: "Cj8.K~q" });
  for (const bad of ["", "a b", "a,b", "a%0Ab", "%3Cscript%3E", "=1+1", "x".repeat(513)]) assert.deepEqual(adClickFromQuery(`gclid=${bad}`), {}, bad.slice(0, 20));
  const all = { gclid: "Aa-1", gbraid: "Bb_2", wbraid: "Cc.3" };
  assert.deepEqual(adClickFromCookies(cookieFor(all)), all);
  for (const header of [null, "", "jis_clicks=gclid%3DAa", `${AD_CLICK_COOKIE}=%E0%A4%A`, `x${AD_CLICK_COOKIE}=gclid%3DAa`]) assert.deepEqual(adClickFromCookies(header), {});

  // ---- Contact details in the format Google expects, or none ----
  for (const typed of ["+91 98765 43210", "9876543210", "098765 43210", "919876543210", "0091-98765-43210", "+91 098765 43210", "(+91) 98765 43210"]) assert.equal(feedPhone(typed), "+919876543210", typed);
  assert.equal(feedPhone("0120-4216290"), "+911204216290", "a landline with its area code");
  assert.equal(feedPhone("9198765432"), "+919198765432", "a mobile number that starts with 91");
  assert.equal(feedPhone("+65 9123 4567"), "+6591234567");
  assert.equal(feedPhone("00971 50 123 4567"), "+971501234567");
  for (const unclear of ["4216290", "+91 12345", "98765432101", "+1 555", ""]) assert.equal(feedPhone(unclear), "", unclear);
  assert.equal(feedEmail(" Buyer.One+Ads@Example.COM "), "buyer.one+ads@example.com");
  for (const bad of [undefined, "", "buyer", "a,b@example.com", '"a"@example.com', "=cmd@example.com", "+a@example.com", "a@b", "a@example.com\n"]) assert.equal(feedEmail(bad), bad === "a@example.com\n" ? "a@example.com" : "", String(bad));

  // ---- Leads: click IDs and source are saved with the lead, apart from the submitted fields ----
  const directory = join(fixture, "store");
  const store = createEnquiryStore(directory);
  const file = (id) => join(directory, `${id}.json`);
  const saved = async (id) => JSON.parse(await readFile(file(id), "utf8"));
  const submit = async (data, headers = {}) => {
    const submissionId = randomUUID();
    const response = await onRequestPost({
      request: new Request("https://jisgroup.in/api/enquiry", { method: "POST", headers: { Origin: "https://jisgroup.in", "cf-connecting-ip": submissionId, ...headers }, body: JSON.stringify({ ...data, submissionId }) }),
      env: {}, enquiryStore: store, storageOnly: true,
    });
    assert.deepEqual([response.status, await response.json()], [200, { ok: true }]);
    return submissionId;
  };
  const fromForm = await saved(await submit({ ...person(), gclid: "From-Form", wbraid: "bad value" }, { Cookie: cookieFor({ gclid: "From-Cookie", gbraid: "Old" }) }));
  assert.deepEqual([fromForm.source, fromForm.gclid, fromForm.gbraid, fromForm.wbraid], ["Google Ads", "From-Form", undefined, undefined], "the page's own click wins, whole; malformed IDs are left out");
  assert.equal(fromForm.data.source, "contact", "the form's name stays with the submitted fields");
  assert.ok(!JSON.stringify(fromForm.data).includes("From-Form"));
  for (const formType of [{}, { formType: "business-quote", company: "Example", email: `Buyer${people}@Example.test`, staffRequired: "11-25" }]) {
    const lead = await saved(await submit(person(formType), { Cookie: cookieFor({ gbraid: "Kept-In-Cookie" }) }));
    assert.deepEqual([lead.source, lead.gbraid], ["Google Ads", "Kept-In-Cookie"], "both kinds of form carry the click from the cookie");
  }
  const organic = await saved(await submit(person()));
  assert.equal(organic.source, "Other");
  assert.ok(!("gclid" in organic || "gbraid" in organic || "wbraid" in organic || "qualified_at" in organic));

  // ---- Status times: the first one is saved once, in UTC ----
  const set = async (id, status) => {
    const { updatedAt, notes } = await store.get(id);
    await new Promise((done) => setTimeout(done, 3));
    return store.update({ id, status, notes, updatedAt });
  };
  const click = (gclid) => ({ click: { gclid } });
  const lead = (await store.receive(person({ email: "Stage@Example.test" }), undefined, "disabled", click("Stages"))).enquiry;
  assert.equal((await set(lead.id, "contacted")).qualified_at, undefined);
  const qualified = await set(lead.id, "qualified");
  assert.match(qualified.qualified_at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  assert.equal(qualified.qualified_at, qualified.updatedAt);
  assert.equal(qualified.converted_at, undefined);
  const later = await set(lead.id, "negotiation");
  assert.equal(later.qualified_at, qualified.qualified_at, "a later step keeps the first time");
  const won = await set(lead.id, "won");
  assert.deepEqual([won.qualified_at, won.converted_at], [qualified.qualified_at, won.updatedAt]);
  await set(lead.id, "contacted");
  assert.deepEqual((({ qualified_at, converted_at }) => [qualified_at, converted_at])(await set(lead.id, "won")), [won.qualified_at, won.converted_at], "coming back to a status keeps the first time");
  assert.equal((await store.update({ id: lead.id, status: "won", notes: "Only a remark", updatedAt: (await store.get(lead.id)).updatedAt })).converted_at, won.converted_at);
  const direct = (await store.receive(person(), undefined, "disabled", click("Direct"))).enquiry;
  const bulk = await store.bulkUpdate([{ id: direct.id, updatedAt: direct.updatedAt }], "won");
  assert.equal(bulk.updated[0].qualified_at, bulk.updated[0].converted_at, "won directly, also from the list, counts as qualified at that moment");
  assert.ok(bulk.updated[0].converted_at);
  assert.ok((await set((await store.receive(person(), undefined, "disabled", click("Rejected"))).enquiry.id, "not-qualified")).not_qualified_at);

  // ---- Leads from before this feature: readable, unchanged until edited, never given a guessed time ----
  const oldId = randomUUID();
  const old = { id: oldId, receivedAt: "2026-01-05T05:00:00.000Z", updatedAt: "2026-01-06T05:00:00.000Z", status: "qualified", notes: "Old", data: person({ message: "नमस्ते" }), notification: "sent", replies: [] };
  await writeFile(file(oldId), JSON.stringify(old));
  assert.deepEqual(await store.get(oldId), { ...old, source: "Other" });
  await store.list();
  assert.deepEqual(await saved(oldId), old, "reading does not rewrite the file");
  const oldWon = await set(oldId, "won");
  assert.deepEqual([oldWon.qualified_at, oldWon.converted_at], [undefined, oldWon.updatedAt], "it was already qualified, at an unknown time");
  assert.deepEqual((({ notes, data, receivedAt, replies }) => ({ notes, data, receivedAt, replies }))(oldWon), (({ notes, data, receivedAt, replies }) => ({ notes, data, receivedAt, replies }))(old));

  // ---- The feed's rows ----
  const env = { GOOGLE_ADS_FEED_USER: USER, GOOGLE_ADS_FEED_PASSWORD: PASSWORD };
  const rowsStore = createEnquiryStore(join(fixture, "rows"));
  const feed = createAdsFeed(join(fixture, "rows", "google-ads-feed.json"), rowsStore, env);
  const request = (authorization, method = "GET", agent = "Feed-Test/1.0") => new Request(`https://jisgroup.in${FEED}`, { method, headers: { ...(authorization ? { Authorization: authorization } : {}), "User-Agent": agent } });
  const fetchFeed = async () => {
    const response = await feed.respond(request(basic(USER, PASSWORD)), "192.0.2.1");
    assert.equal(response.status, 200);
    return parse(await response.text());
  };
  assert.deepEqual(await fetchFeed(), [], "no leads: the header only");
  /** A lead whose status changed `daysAgo` days ago, written as the store would have. */
  async function put(name, status, times = {}, extra = {}) {
    const { enquiry } = await rowsStore.receive(person({ name, email: `${name}@Example.TEST`, ...extra.data }), undefined, "disabled", { click: extra.click ?? { gclid: `${name}-ID` } });
    const at = Object.fromEntries(Object.entries(times).map(([key, daysAgo]) => [key, typeof daysAgo === "string" ? daysAgo : new Date(Date.now() - daysAgo * DAY).toISOString()]));
    await writeFile(join(fixture, "rows", `${enquiry.id}.json`), JSON.stringify({ ...enquiry, status, ...at }));
    return enquiry;
  }
  await put("qualified", "qualified", { qualified_at: 1 }, { data: { phone: "098765 43210" } });
  await put("negotiation", "negotiation", { qualified_at: 2 }, { click: { gbraid: "G-Braid", wbraid: "W-Braid" }, data: { email: "", phone: "4216290" } });
  await put("won", "won", { qualified_at: 30, converted_at: 1 });
  await put("won-late", "won", { qualified_at: 61, converted_at: 59.9 });
  await put("organic", "qualified", { qualified_at: 1 }, { click: {} });
  await put("rejected", "not-qualified", { qualified_at: 3, not_qualified_at: 1 });
  await put("expired", "qualified", { qualified_at: 60.1 });
  for (const status of ["new", "not-contacted", "contacted", "lost", "closed"]) await put(status, status, { qualified_at: 1, converted_at: 1 });
  await writeFile(join(fixture, "rows", `${randomUUID()}.json`), "{damaged");
  const rows = await fetchFeed();
  const named = (name) => rows.filter((row) => row.gclid === `${name}-ID`).map((row) => row.conversion_name);
  assert.deepEqual(named("qualified"), ["Qualified Lead - CRM"], "a qualified lead is there once");
  assert.deepEqual(named("won"), ["Qualified Lead - CRM", "Converted Lead - CRM"], "a won lead keeps its qualified row");
  assert.deepEqual(named("won-late"), ["Converted Lead - CRM"], "each row is there for 60 days from its own date");
  assert.equal(rows.length, 5, "nothing else: no other status, no lead without a click ID, none after 60 days; a damaged file hides only itself");
  const braid = rows.find((row) => row.gbraid);
  assert.deepEqual([braid.gclid, braid.gbraid, braid.wbraid, braid.email, braid.phone, braid.conversion_name], ["", "G-Braid", "W-Braid", "", "", "Qualified Lead - CRM"]);
  const row = rows.find((item) => item.gclid === "qualified-ID");
  assert.deepEqual([row.email, row.phone, row.value, row.currency], ["qualified@example.test", "+919876543210", "1", "INR"]);
  for (const { conversion_time } of rows) assert.match(conversion_time, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\+05:30$/);

  // India time, across midnight and the year's end.
  const timed = await put("midnight", "qualified", { qualified_at: "2026-12-31T18:30:00.999Z" });
  const [timedRow] = (await fetchFeed()).filter((item) => item.gclid === "midnight-ID");
  if (Date.now() < Date.parse("2027-03-01")) assert.equal(timedRow.conversion_time, "2027-01-01 00:00:00+05:30");
  await rm(join(fixture, "rows", `${timed.id}.json`));

  // ---- Not Qualified leads: only while the setting is on ----
  assert.equal((await feed.overview()).notQualified, false, "off by default");
  await feed.sendNotQualified(true);
  assert.deepEqual((await fetchFeed()).filter((item) => item.gclid === "rejected-ID").map((item) => item.conversion_name), ["Not Qualified - CRM"]);
  assert.equal((await feed.overview()).notQualified, true, "a fetch keeps the setting");
  await feed.sendNotQualified(false);
  assert.equal((await fetchFeed()).length, 5);

  // ---- Sign-in: its own username and password, attempts limited per address ----
  const denied = async (authorization, status = 401, ip = "192.0.2.2", service = feed) => {
    const response = await service.respond(request(authorization), ip);
    const text = await response.text();
    assert.equal(response.status, status, text);
    assert.ok(!text.includes("gclid"));
    assert.match(response.headers.get("x-robots-tag"), /noindex/);
    assert.match(response.headers.get("cache-control"), /no-store/);
    return response;
  };
  assert.match((await denied()).headers.get("www-authenticate"), /^Basic realm=/);
  for (const wrong of [basic(USER, "wrong"), basic("owner", PASSWORD), basic("", ""), basic(USER, `${PASSWORD} `), "Basic", "Basic !!!", `Bearer ${PASSWORD}`, basic(USER, PASSWORD).toUpperCase()]) await denied(wrong);
  for (let attempt = 0; attempt < 30; attempt++) await denied(undefined, 401, "192.0.2.3");
  assert.equal((await feed.respond(request(basic(USER, PASSWORD)), "192.0.2.3")).status, 200, "asking without a password first is not a failed attempt");
  for (let attempt = 0; attempt < 20; attempt++) await denied(basic(USER, `guess-${attempt}`), 401, "192.0.2.4");
  await denied(basic(USER, PASSWORD), 429, "192.0.2.4");
  assert.equal((await feed.respond(request(basic(USER, PASSWORD)), "192.0.2.5")).status, 200, "other addresses are not blocked");
  for (const incomplete of [{}, { GOOGLE_ADS_FEED_USER: USER }, { GOOGLE_ADS_FEED_PASSWORD: PASSWORD }, { ...env, GOOGLE_ADS_FEED_PASSWORD: "only-23-characters-long" }]) {
    const service = createAdsFeed(join(fixture, "unused.json"), rowsStore, incomplete);
    await denied(basic(incomplete.GOOGLE_ADS_FEED_USER ?? "", incomplete.GOOGLE_ADS_FEED_PASSWORD ?? ""), 503, "192.0.2.6", service);
    assert.equal((await service.overview()).configured, false);
  }

  // ---- The last fetch is remembered; a HEAD request or a refused one does not count ----
  await feed.respond(request(basic(USER, PASSWORD), "GET", "Real-Fetch/2"), "192.0.2.7");
  const { lastFetch, leads, configured } = await feed.overview();
  assert.deepEqual([lastFetch.rows, lastFetch.agent, configured], [5, "Real-Fetch/2", true]);
  assert.ok(Date.now() - Date.parse(lastFetch.at) < 5000);
  await feed.respond(request(basic(USER, PASSWORD), "HEAD", "Head/1"), "192.0.2.7");
  await denied(basic(USER, "wrong"));
  assert.deepEqual((await feed.overview()).lastFetch, lastFetch);
  assert.ok(leads.every((item) => item.gclid || item.gbraid) && !leads.some((item) => item.name === "organic"));
  assert.equal(leads.reduce((sum, item) => sum + item.conversions.length, 0), 5, "the admin page counts the same rows");
  await writeFile(join(fixture, "rows", "google-ads-feed.json"), "{damaged");
  assert.deepEqual((({ notQualified, lastFetch }) => ({ notQualified, lastFetch }))(await feed.overview()), { notQualified: false, lastFetch: null });
  assert.equal((await fetchFeed()).length, 5, "a damaged settings file does not stop the feed");
  if (process.platform !== "win32") assert.equal((await stat(join(fixture, "rows", "google-ads-feed.json"))).mode & 0o777, 0o600);
  assert.ok(!(await readdir(join(fixture, "rows"))).some((name) => name.endsWith(".tmp")));

  // ---- The real API: form, admin and feed over HTTP, and after a restart ----
  let api = await startApi();
  const json = async (response, status = 200) => { const result = await response; assert.equal(result.status, status, await result.clone().text()); return result.json(); };
  const login = async (username) => (await api.call("/api/admin/login", { body: { username, password: PASSWORD } })).headers.get("set-cookie").split(";")[0];
  await json(api.call("/api/enquiry", { body: person({ name: "Ad visitor", email: "Ad@Example.test" }), headers: { Cookie: cookieFor({ gclid: "Over-HTTP" }) } }));
  await json(api.call("/api/enquiry", { body: person({ name: "Organic visitor" }) }));
  const owner = { Cookie: await login("owner") };
  const { items } = await json(api.call("/api/admin/enquiries", { headers: owner }));
  assert.deepEqual(items.map((item) => [item.data.name, item.source]).sort(), [["Ad visitor", "Google Ads"], ["Organic visitor", "Other"]]);
  for (const item of items) await json(api.call("/api/admin/enquiry", { headers: owner, body: { id: item.id, status: "won", notes: "", updatedAt: item.updatedAt } }));
  await json(api.call("/api/admin/google-ads"), 401);
  await json(api.call("/api/admin/google-ads", { headers: { Cookie: await login("writer") } }), 403);
  await json(api.call("/api/admin/google-ads", { headers: owner, body: { notQualified: "yes" } }), 400);
  const page = await json(api.call("/api/admin/google-ads", { headers: owner, body: { notQualified: true } }));
  assert.deepEqual([page.configured, page.notQualified, page.lastFetch, page.leads.length], [true, true, null, 1]);
  assert.deepEqual(page.leads[0].conversions.map((item) => item.name), ["Qualified Lead - CRM", "Converted Lead - CRM"]);
  assert.ok(!JSON.stringify(page).includes(PASSWORD));

  assert.equal((await api.call(FEED)).status, 401);
  assert.equal((await api.call(FEED, { headers: owner })).status, 401, "an admin session does not open the feed");
  assert.equal((await api.call(FEED, { headers: { Authorization: basic(USER, "wrong-password-of-24-chars") } })).status, 401);
  assert.equal((await api.call(FEED, { method: "POST", headers: { Authorization: basic(USER, PASSWORD) } })).status, 405);
  const download = await api.call(FEED, { headers: { Authorization: basic(USER, PASSWORD), "User-Agent": "Data-Manager-Test" } });
  assert.equal(download.status, 200);
  assert.match(download.headers.get("content-type"), /^text\/csv; charset=utf-8$/);
  assert.match(download.headers.get("cache-control"), /no-store/);
  assert.match(download.headers.get("x-robots-tag"), /noindex/);
  const sent = parse(await download.text());
  assert.deepEqual(sent.map((item) => [item.gclid, item.email, item.conversion_name]), [["Over-HTTP", "ad@example.test", "Qualified Lead - CRM"], ["Over-HTTP", "ad@example.test", "Converted Lead - CRM"]]);
  const head = await api.call(FEED, { method: "HEAD", headers: { Authorization: basic(USER, PASSWORD) } });
  assert.deepEqual([head.status, await head.text()], [200, ""]);
  const exported = await (await api.call("/api/admin/enquiries/export.csv", { headers: owner })).text();
  assert.ok(exported.split("\r\n")[0].endsWith('"Source","gclid","gbraid","wbraid","Qualified at (UTC)","Converted at (UTC)","Not qualified at (UTC)"'));
  assert.ok(exported.includes('"Google Ads","Over-HTTP","",""'));
  await stop(api.child);
  api = await startApi();
  const after = await json(api.call("/api/admin/google-ads", { headers: owner }));
  assert.deepEqual([after.notQualified, after.lastFetch.rows, after.lastFetch.agent], [true, 2, "Data-Manager-Test"], "the setting and the last fetch survive a restart");
  assert.ok(!api.output().includes(PASSWORD));
  await stop(api.child);
  api = await startApi({ GOOGLE_ADS_FEED_PASSWORD: "" });
  assert.equal((await api.call(FEED, { headers: { Authorization: basic(USER, "") } })).status, 503, "without a password in the configuration the feed is off");
  await stop(api.child);

  console.log("Google Ads feed checks passed: click IDs from forms and the cookie, source, first status times in UTC, leads from before, feed rows and formats, 60 days, the Not Qualified setting, its own sign-in with limited attempts, last fetch, admin-only page, export and a real API restart. Temporary files only.");
} finally {
  await Promise.all([...children].map(stop));
  assert.equal(dirname(resolve(fixture)), resolve(tmpdir()));
  assert.ok(basename(fixture).startsWith("jis-ads-feed-"));
  await rm(fixture, { recursive: true, force: true });
}
