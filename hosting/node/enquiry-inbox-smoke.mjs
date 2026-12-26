// Real handlers and persistent stores, isolated files, fake credentials and mocked delivery only.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs, { link, mkdir, mkdtemp, readFile, readdir, rm, stat, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { onRequestPost } from "../../build/node/functions/api/enquiry.js";
import { onAdminRequest } from "../../build/node/server/admin.js";
import { hashPassword } from "../../build/node/server/admin-auth.js";
import { createEnquiryStore } from "../../build/node/server/enquiry-store.js";
import { EnquiryStoreError } from "../../build/node/lib/enquiries.js";

const fixture = await mkdtemp(join(tmpdir(), "jis-enquiry-inbox-"));
const directory = join(fixture, "private");
let store = createEnquiryStore(directory);
const password = "isolated-inbox-test-password";
const hash = await hashPassword(password);
const env = {
  ADMIN_USERS: `owner:admin:${hash},writer:editor:${hash}`,
  ADMIN_SESSION_SECRET: "isolated-enquiry-inbox-test-session-secret",
  BREVO_API_KEY: "fake-key",
  ENQUIRY_TO_EMAIL: "owner@example.test",
  EMAIL_FROM: "Inbox Test <sender@example.test>",
};
const originalFetch = globalThis.fetch;
const originalError = console.error;
const deliveries = [];
const logs = [];
let deliveryMode = "success";
globalThis.fetch = async (input, init) => {
  const url = String(input);
  assert.ok(url === "https://api.brevo.com/v3/smtp/email", `Unexpected external request: ${url}`);
  deliveries.push({ url, body: JSON.parse(init.body) });
  return deliveryMode === "success" ? Response.json({ messageId: "mock-only" }) : new Response("Mock provider unavailable", { status: 503 });
};
console.error = (...args) => { logs.push(args.map(String).join(" ")); };
let requestNumber = 0;
const children = new Set();
const short = { name: "Private Buyer", phone: "+91 98765 43210", city: "Noida", message: "Please call tomorrow", source: "contact", page: "/contact" };
const business = { ...short, company: "Example Business", email: "buyer@example.test", staffRequired: "11-25", service: "Security", formType: "business-quote" };
// A different person each time, so the one-open-request-per-person rule does not apply between them.
let people = 0;
const person = (lead) => ({ ...lead, phone: `+91 90000 ${String(++people).padStart(5, "0")}`, ...(lead.email ? { email: `buyer${people}@example.test` } : {}) });

function post(body, options = {}) {
  return onRequestPost({
    request: new Request("https://jisgroup.in/api/enquiry", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "https://jisgroup.in", "cf-connecting-ip": `test-${++requestNumber}`, ...options.headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
    env: options.env ?? env,
    enquiryStore: options.store === undefined ? store : options.store,
    storageOnly: options.storageOnly ?? false,
  });
}

function admin(path, { cookie, body, origin = "https://jisgroup.in", inbox = store } = {}) {
  return onAdminRequest({
    request: new Request(`https://jisgroup.in/api/admin${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { Origin: origin, ...(cookie ? { Cookie: cookie } : {}), ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    env,
    ip: `admin-test-${++requestNumber}`,
    enquiryStore: inbox,
  });
}

async function expect(response, status = 200) {
  const result = await response;
  assert.equal(result.status, status, await result.clone().text());
  return result.json();
}

async function expectAdmin(path, options, status = 200) {
  const response = await admin(path, options);
  assert.match(response.headers.get("cache-control"), /no-store/);
  return expect(response, status);
}

async function login(username) {
  const response = await admin("/login", { body: { username, password } });
  await expect(response);
  return response.headers.get("set-cookie").split(";")[0];
}

async function stop(child) {
  if (child.exitCode !== null) return;
  await new Promise((done) => {
    const timer = setTimeout(() => { child.kill("SIGKILL"); done(); }, 2000);
    child.once("exit", () => { clearTimeout(timer); done(); });
    child.kill("SIGTERM");
  });
}

async function startApi() {
  await fs.writeFile(join(fixture, "content-unavailable"), "a file, so no database can be created under it");
  const child = spawn(process.execPath, [resolve("build/node/hosting/node/server.js")], {
    cwd: fixture,
    env: {
      ...process.env, ...env, NODE_ENV: "production", PORT: "0", JIS_ADMIN_LOCAL_ROOT: "",
      ADMIN_REPLY_SEND_IN_PREVIEW: "",
      ENQUIRY_DATA_DIR: join(fixture, "process-private"),
      CAPTCHA_SECRET: "isolated-inbox-process-test-captcha-secret",
      ADMIN_ALLOWED_IPS: "",
      // The inbox must work even when website content cannot be edited: this database path is unusable.
      CONTENT_DB_PATH: join(fixture, "content-unavailable", "content.db"), CONTENT_SEED_DIR: resolve("content"),
      BREVO_API_KEY: "", RESEND_API_KEY: "", ENQUIRY_WEBHOOK_URL: "",
      RECAPTCHA_SITE_KEY: "", RECAPTCHA_SECRET_KEY: "",
    },
    stdio: ["ignore", "pipe", "pipe"], windowsHide: true,
  });
  children.add(child);
  child.once("exit", () => children.delete(child));
  let errors = "";
  child.stderr.on("data", (chunk) => { errors += chunk; });
  const base = await new Promise((ready, reject) => {
    const timer = setTimeout(() => { child.kill(); reject(new Error(`API startup timed out: ${errors}`)); }, 10_000);
    let output = "";
    child.stdout.on("data", (chunk) => {
      output += chunk;
      const match = output.match(/listening on 127\.0\.0\.1:(\d+)/);
      if (match) { clearTimeout(timer); ready(`http://127.0.0.1:${match[1]}`); }
    });
    child.once("error", (error) => { clearTimeout(timer); reject(error); });
    child.once("exit", (code) => { clearTimeout(timer); reject(new Error(`API exited ${code}: ${errors}`)); });
  });
  return {
    child,
    request: (path, { body, cookie } = {}) => originalFetch(`${base}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { Origin: "https://jisgroup.in", ...(cookie ? { Cookie: cookie } : {}), ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(5000),
    }),
  };
}

try {
  // Rejected requests and honeypots never reach storage or any delivery provider.
  for (const invalid of ["{", "null", "[]", {}, { ...short, city: "" }, { ...short, phone: "not-a-phone" },
    { ...business, company: "" }, { ...business, email: "invalid" }, { ...business, staffRequired: "999" }, { ...short, submissionId: "../private" }]) {
    await expect(post(invalid), 400);
  }
  await expect(post(short, { headers: { Origin: "https://evil.example" } }), 403);
  await expect(post(short, { headers: { "content-length": "20001" } }), 413);
  assert.deepEqual(await expect(post({ website: "bot", ...short })), { ok: true });
  assert.equal((await store.list()).total, 0);
  assert.equal(deliveries.length, 0);

  const shortId = randomUUID();
  assert.deepEqual(await expect(post({ ...short, submissionId: shortId }, { storageOnly: true })), { ok: true });
  assert.deepEqual((await store.get(shortId)).data, short);
  assert.equal((await store.get(shortId)).notification, "disabled");
  assert.equal(deliveries.length, 0);
  await expect(post(short, { store: null, storageOnly: true }), 503);

  // Durable receipt survives provider failure and does not reveal private data to the public caller.
  deliveryMode = "failure";
  const failedId = randomUUID();
  const failedLead = person(business);
  assert.deepEqual(await expect(post({ ...failedLead, submissionId: failedId })), { ok: true });
  assert.deepEqual((await store.get(failedId)).data, failedLead);
  assert.equal((await store.get(failedId)).notification, "failed");
  // One business notification and one thank-you email were tried; neither failure fails the request.
  assert.deepEqual(deliveries.map((d) => d.body.to[0].email).sort(), [failedLead.email, "owner@example.test"].sort());
  assert.ok(logs.includes("[enquiry] Confirmation email failed."));

  // Concurrent/retried requests with the same ID create one record and send one notification and one thank-you email.
  deliveryMode = "success";
  const duplicateId = randomUUID();
  const retried = person(business);
  const beforeDuplicate = deliveries.length;
  const replies = await Promise.all(Array.from({ length: 6 }, () => post({ ...retried, submissionId: duplicateId })));
  for (const reply of replies) assert.deepEqual(await expect(reply), { ok: true });
  assert.deepEqual(deliveries.slice(beforeDuplicate).map((d) => d.body.to[0].email).sort(), [retried.email, "owner@example.test"].sort());
  await expect(post({ ...retried, submissionId: duplicateId }));
  assert.equal(deliveries.length, beforeDuplicate + 2);
  await expect(post({ ...retried, company: "Changed company", submissionId: duplicateId }), 409);
  assert.equal((await store.get(duplicateId)).notification, "sent");
  assert.equal((await store.list()).total, 3);

  // With no email provider the enquiry is still saved, nothing is sent out, and the notification is marked failed.
  // Logs must never contain submitted personal information.
  const unconfiguredId = randomUUID();
  const beforeUnconfigured = deliveries.length;
  assert.deepEqual(await expect(post({ ...person(short), submissionId: unconfiguredId }, { env: { ...env, BREVO_API_KEY: "" } })), { ok: true });
  assert.equal((await store.get(unconfiguredId)).notification, "failed");
  assert.equal(deliveries.length, beforeUnconfigured);
  assert.ok(logs.every((line) => !line.includes(short.name) && !line.includes(short.phone) && !line.includes(business.email)));

  // A real atomic-write failure leaves no record or temporary file and sends nothing.
  const originalRename = fs.rename;
  const failingId = randomUUID();
  const beforeFailure = deliveries.length;
  fs.rename = async (...args) => {
    if (String(args[1]) === join(directory, `${failingId}.json`)) throw Object.assign(new Error("Injected write failure"), { code: "EIO" });
    return originalRename(...args);
  };
  try { await expect(post({ ...person(short), submissionId: failingId }), 503); }
  finally { fs.rename = originalRename; }
  assert.equal(deliveries.length, beforeFailure);
  await assert.rejects(store.get(failingId), (error) => error instanceof EnquiryStoreError && error.status === 404);
  assert.ok((await readdir(directory)).every((file) => !file.endsWith(".tmp")));

  const rateBefore = (await store.list()).total;
  for (let attempt = 1; attempt <= 9; attempt++) {
    await expect(post({ ...person(short), submissionId: randomUUID() }, { storageOnly: true, headers: { "cf-connecting-ip": "rate-test" } }), attempt === 9 ? 429 : 200);
  }
  assert.equal((await store.list()).total, rateBefore + 8);

  // One open request per person: a repeat from the same phone number (in any format) or email is
  // refused without a record or notification, until the earlier request is closed or old enough.
  const repeatDir = join(fixture, "repeats");
  const repeatStore = createEnquiryStore(repeatDir);
  const repeatPost = (body, options = {}) => post({ submissionId: randomUUID(), ...body }, { store: repeatStore, ...options });
  const age = async (enquiry, days) => {
    const at = new Date(Date.now() - days * 24 * 60 * 60_000).toISOString();
    await fs.writeFile(join(repeatDir, `${enquiry.id}.json`), JSON.stringify({ ...enquiry, receivedAt: at, updatedAt: at }), { mode: 0o600 });
  };
  const first = { ...business, phone: "+91 98111 22233", email: "first.buyer@example.test" };
  const firstId = randomUUID();
  const beforeRepeats = deliveries.length;
  assert.deepEqual(await expect(repeatPost({ ...first, submissionId: firstId })), { ok: true });
  for (const repeat of [
    { ...first, phone: "098111 22233" },
    { ...first, phone: "(+91)98111-22233", company: "Another company", service: "Housekeeping" },
    { ...short, phone: "0091 98111 22233" },
    { ...short, phone: "+91 90000 99999", email: "First.Buyer@Example.test" },
  ]) {
    const refused = await expect(repeatPost(repeat), 409);
    assert.equal(refused.duplicate, true);
    assert.match(refused.error, /already received your request.*call \+91/);
  }
  assert.deepEqual(await expect(repeatPost({ ...first, submissionId: firstId })), { ok: true }, "A retried submission still succeeds");
  assert.equal((await repeatStore.list()).total, 1);
  assert.equal(deliveries.length, beforeRepeats + 2, "Repeats must not notify the business or email the visitor again");
  const newcomer = { ...short, name: "Simultaneous Buyer", phone: "+91 97000 00001" };
  const together = await Promise.all(Array.from({ length: 5 }, () => repeatPost(newcomer)));
  assert.deepEqual(together.map((response) => response.status).sort(), [200, 409, 409, 409, 409]);
  assert.equal((await repeatStore.list({ q: "Simultaneous" })).total, 1);
  const firstSaved = await repeatStore.get(firstId);
  await repeatStore.update({ id: firstId, status: "closed", notes: firstSaved.notes, updatedAt: firstSaved.updatedAt });
  await expect(repeatPost({ ...first, phone: "098111 22233" }), 200);
  // Every status can be saved and counted; only finished ones let the same person send a new request.
  for (const [index, status] of ["new", "not-contacted", "contacted", "qualified", "negotiation", "not-qualified", "won", "lost", "closed"].entries()) {
    const lead = { ...short, name: `Status ${status}`, phone: `+91 94000 0000${index}` };
    const { enquiry: saved } = await repeatStore.receive(lead, randomUUID(), "disabled");
    await repeatStore.update({ id: saved.id, status, notes: "Remark", updatedAt: saved.updatedAt });
    const listed = await repeatStore.list({ q: lead.name, status });
    assert.equal(listed.items.find((item) => item.id === saved.id)?.notes, "Remark");
    assert.ok(listed.counts[status] >= 1);
    await expect(repeatPost(lead), index < 5 ? 409 : 200);
  }
  const lastMonth = { ...short, name: "Last Month", phone: "+91 96000 00001" };
  await age((await repeatStore.receive(lastMonth, randomUUID(), "disabled")).enquiry, 31);
  await expect(repeatPost(lastMonth), 200);
  const lastWeek = { ...short, name: "Last Week", phone: "+91 96000 00002" };
  await age((await repeatStore.receive(lastWeek, randomUUID(), "disabled")).enquiry, 10);
  await expect(repeatPost(lastWeek), 409);
  await expect(repeatPost(lastWeek, { env: { ...env, ENQUIRY_REPEAT_DAYS: "7" } }), 200);
  await expect(repeatPost(lastWeek, { env: { ...env, ENQUIRY_REPEAT_DAYS: "0" } }), 200);
  const unreadable = join(repeatDir, `${randomUUID()}.json`);
  await fs.writeFile(unreadable, "not json", { mode: 0o600 });
  await expect(repeatPost({ ...short, name: "After Damage", phone: "+91 95000 00001" }), 200);
  await rm(unreadable);
  assert.equal((await repeatStore.list({ q: "After Damage" })).total, 1, "An unreadable old record must never block a new lead");

  const owner = await login("owner");
  const writer = await login("writer");
  const paths = ["/enquiries", `/enquiry?id=${shortId}`];
  for (const path of paths) {
    await expectAdmin(path, {}, 401);
    await expectAdmin(path, { cookie: writer }, 403);
  }
  await expectAdmin("/enquiry", { body: {} }, 401);
  await expectAdmin("/enquiry", { cookie: writer, body: {} }, 403);
  assert.deepEqual(await expectAdmin("/me", { cookie: owner }), { user: { name: "owner", role: "admin" }, publishing: false, storage: null, enquiries: true });
  await expectAdmin("/enquiries", { cookie: owner, inbox: null }, 503);
  await expectAdmin("/enquiries", { cookie: owner, origin: "https://evil.example" }, 403);

  let enquiry = (await expectAdmin(`/enquiry?id=${shortId}`, { cookie: owner })).enquiry;
  enquiry = (await expectAdmin("/enquiry", { cookie: owner, body: { id: shortId, status: "contacted", notes: "Callback requested after lunch", updatedAt: enquiry.updatedAt } })).enquiry;
  assert.equal(enquiry.status, "contacted");
  assert.equal(enquiry.notes, "Callback requested after lunch");
  const competing = await Promise.all(["First", "Second"].map((notes) => admin("/enquiry", { cookie: owner, body: { id: shortId, status: "closed", notes, updatedAt: enquiry.updatedAt } })));
  assert.deepEqual(competing.map((response) => response.status).sort(), [200, 409]);
  for (const path of ["/enquiries?status=invalid", "/enquiries?page=0", "/enquiries?page=1.5", `/enquiries?q=${"x".repeat(201)}`, "/enquiry?id=../outside"]) {
    await expectAdmin(path, { cookie: owner }, 400);
  }
  await expectAdmin(`/enquiry?id=${randomUUID()}`, { cookie: owner }, 404);
  for (const changes of [{ status: "unknown" }, { notes: "x".repeat(5001) }, { updatedAt: "yesterday" }]) {
    await expectAdmin("/enquiry", { cookie: owner, body: { id: shortId, status: "new", notes: "", updatedAt: enquiry.updatedAt, ...changes } }, 400);
  }

  // Escaped control characters exercise the persisted byte bound; Unicode remains intact on restart.
  const longData = { ...business, message: `नमस्ते${"\u0001".repeat(1994)}` };
  const long = (await store.receive(longData, randomUUID(), "disabled")).enquiry;
  const longNotes = `你好${"\u0002".repeat(4998)}`;
  await store.update({ id: long.id, status: "contacted", notes: longNotes, updatedAt: long.updatedAt });
  store = createEnquiryStore(directory);
  assert.equal((await store.get(long.id)).notes, longNotes);
  assert.deepEqual((await store.get(long.id)).data, longData);
  assert.equal((await store.get(shortId)).status, "closed");

  // Pagination has no overlap; totals are filtered and status counts describe the full inbox.
  for (let index = 0; index < 55; index++) await store.receive({ ...short, company: `Paging Company ${index}` }, randomUUID(), "disabled");
  const page1 = await expectAdmin("/enquiries?q=pAgInG%20cOmPaNy", { cookie: owner });
  const page2 = await expectAdmin("/enquiries?q=Paging%20Company&page=2", { cookie: owner });
  assert.equal(page1.total, 55);
  assert.equal(page1.pageSize, 50);
  assert.equal(page1.items.length, 50);
  assert.equal(page2.items.length, 5);
  assert.equal(new Set([...page1.items, ...page2.items].map((item) => item.id)).size, 55);
  const filtered = await expectAdmin("/enquiries?status=contacted", { cookie: owner });
  assert.equal(filtered.total, 1);
  assert.equal(filtered.counts.closed, 1);
  assert.equal(filtered.counts.total, (await store.list()).total);
  assert.equal((await expectAdmin("/enquiries?q=First", { cookie: owner })).total + (await expectAdmin("/enquiries?q=Second", { cookie: owner })).total, 1);

  // Storage rejects traversal, hardlinked records and linked directories, including links introduced later.
  assert.throws(() => createEnquiryStore("relative"), EnquiryStoreError);
  await assert.rejects(store.get("../../private"), EnquiryStoreError);
  const protectedDir = join(fixture, "hardlinks");
  const protectedStore = createEnquiryStore(protectedDir);
  const protectedLead = (await protectedStore.receive(short)).enquiry;
  await link(join(protectedDir, `${protectedLead.id}.json`), join(fixture, "outside-copy.json"));
  await assert.rejects(protectedStore.get(protectedLead.id), (error) => error.status === 503);
  const outside = join(fixture, "outside");
  await mkdir(outside);
  await symlink(outside, join(fixture, "linked"), process.platform === "win32" ? "junction" : "dir");
  assert.throws(() => createEnquiryStore(join(fixture, "linked", "records")), EnquiryStoreError);
  const movedDir = join(fixture, "changed-root");
  const movedStore = createEnquiryStore(movedDir);
  await fs.rename(movedDir, join(fixture, "former-root"));
  await symlink(outside, movedDir, process.platform === "win32" ? "junction" : "dir");
  await assert.rejects(movedStore.receive(short), (error) => error.status === 503);
  assert.deepEqual(await readdir(outside), []);
  if (process.platform !== "win32") {
    assert.equal((await stat(directory)).mode & 0o777, 0o700);
    assert.equal((await stat(join(directory, `${shortId}.json`))).mode & 0o777, 0o600);
  }

  // Full Node process restart: inbox works without GitHub, outside any public/release directory.
  let api = await startApi();
  const processId = randomUUID();
  assert.deepEqual(await expect(api.request("/api/enquiry", { body: { ...business, submissionId: processId } })), { ok: true });
  await expect(api.request("/api/admin/enquiries"), 401);
  let listed = await expect(api.request("/api/admin/enquiries", { cookie: owner }));
  assert.equal(listed.total, 1);
  assert.equal(listed.items[0].notification, "failed");
  const processNotes = `API${"\u0003".repeat(4997)}`;
  const processUpdate = { id: processId, status: "contacted", notes: processNotes, updatedAt: listed.items[0].updatedAt };
  assert.ok(Buffer.byteLength(JSON.stringify(processUpdate)) > 20_000);
  const processUpdated = (await expect(api.request("/api/admin/enquiry", { cookie: owner, body: processUpdate }))).enquiry;
  assert.equal(processUpdated.notes, processNotes);
  const oversized = { ...processUpdate, updatedAt: processUpdated.updatedAt, padding: "x".repeat(65_537) };
  await expect(api.request("/api/admin/enquiry", { cookie: owner, body: oversized }), 413);
  assert.deepEqual((await expect(api.request(`/api/admin/enquiry?id=${processId}`, { cookie: owner }))).enquiry, processUpdated);
  const processDraftId = randomUUID();
  const processWithDraft = (await expect(api.request("/api/admin/enquiry/reply", { cookie: owner, body: {
    id: processId, replyId: processDraftId, action: "draft", channel: "email", subject: "Persistent draft", message: "Saved before a full Node process restart",
  } }))).enquiry;
  assert.equal(processWithDraft.replies.find((item) => item.id === processDraftId).status, "draft");
  await stop(api.child);
  api = await startApi();
  assert.deepEqual((await expect(api.request(`/api/admin/enquiry?id=${processId}`, { cookie: owner }))).enquiry, processWithDraft);
  await expect(api.request("/api/enquiry", { body: { ...business, submissionId: processId } }));
  assert.equal((await expect(api.request("/api/enquiry", { body: { ...business, phone: "098765 43210", submissionId: randomUUID() } }), 409)).duplicate, true);
  listed = await expect(api.request("/api/admin/enquiries", { cookie: owner }));
  assert.equal(listed.total, 1);
  await expect(api.request(`/process-private/${processId}.json`), 404);
  assert.equal((await expect(api.request("/api/admin/me", { cookie: owner }))).publishing, false);
  assert.deepEqual(JSON.parse(await readFile(join(fixture, "process-private", `${processId}.json`), "utf8")), processWithDraft);
  await stop(api.child);

  console.log("Enquiry inbox checks passed: validated forms, durable receipt, concurrent deduplication, one open request per person, failed or unconfigured notification, atomic-save failure, rate limit, admin-only access, search/paging/status/notes, conflicts, Unicode limits, private paths and real process restart. Temporary files and mocked delivery only.");
} finally {
  globalThis.fetch = originalFetch;
  console.error = originalError;
  await Promise.all([...children].map(stop));
  assert.equal(dirname(resolve(fixture)), resolve(tmpdir()));
  assert.ok(basename(fixture).startsWith("jis-enquiry-inbox-"));
  await rm(fixture, { recursive: true, force: true });
}
