// Export and reply workflows use isolated private records and mocked provider requests only.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fs, { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { onAdminRequest } from "../../build/node/server/admin.js";
import { hashPassword } from "../../build/node/server/admin-auth.js";
import { createEnquiryStore } from "../../build/node/server/enquiry-store.js";

const fixture = await mkdtemp(join(tmpdir(), "jis-enquiry-workflow-"));
const directory = join(fixture, "records");
let store = createEnquiryStore(directory);
const password = "isolated-workflow-test-password";
const hash = await hashPassword(password);
const env = {
  ADMIN_USERS: `owner:admin:${hash},writer:editor:${hash}`,
  ADMIN_SESSION_SECRET: "isolated-workflow-test-session-secret-at-least-32-characters",
  BREVO_API_KEY: "fake-brevo-key", EMAIL_FROM: "JIS Test <sender@example.test>",
  ENQUIRY_TO_EMAIL: "owner@example.test", ADMIN_REPLY_TO: "responses@example.test", FORMSUBMIT_DISABLED: "1",
};
const originalFetch = globalThis.fetch;
const originalError = console.error;
const deliveries = [];
const logs = [];
let deliveryMode = "success";
let holdDelivery;
let releaseDelivery;
globalThis.fetch = async (input, init) => {
  const url = String(input);
  assert.ok(["https://api.brevo.com/v3/smtp/email", "https://api.resend.com/emails"].includes(url), `Unexpected outgoing request: ${url}`);
  deliveries.push({ url, headers: new Headers(init.headers), body: JSON.parse(init.body) });
  if (holdDelivery) await holdDelivery;
  if (deliveryMode === "network") throw new TypeError("Simulated lost provider response");
  if (deliveryMode === "rejected") return Response.json({ message: "Mock rejection" }, { status: 400 });
  if (deliveryMode === "unavailable") return Response.json({ message: "Mock unavailable" }, { status: 503 });
  if (deliveryMode === "missing-id") return Response.json({ accepted: true });
  if (deliveryMode === "duplicate-key") return Response.json({ code: "duplicate_parameter" }, { status: 400 });
  return Response.json(url.includes("brevo") ? { messageId: "mock-brevo-message" } : { id: "mock-resend-message" });
};
console.error = (...args) => logs.push(args.map(String).join(" "));
let requestNumber = 0;

function request(path, { cookie, body, settings = env, inbox = store, ...context } = {}) {
  return onAdminRequest({
    request: new Request(`https://jisgroup.in/api/admin${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { Origin: "https://jisgroup.in", ...(cookie ? { Cookie: cookie } : {}), ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    env: settings, ip: `workflow-${++requestNumber}`, enquiryStore: inbox, ...context,
  });
}

async function expect(response, status = 200) {
  const result = await response;
  assert.equal(result.status, status, await result.clone().text());
  assert.match(result.headers.get("cache-control"), /no-store/);
  return result.json();
}

async function login(username) {
  const response = await request("/login", { body: { username, password } });
  await expect(response);
  return response.headers.get("set-cookie").split(";")[0];
}

// Parse quoted CSV independently, including embedded commas, quotes and line breaks.
function parseCsv(csv) {
  const rows = [];
  let row = [], field = "", quoted = false;
  const text = csv.replace(/^\uFEFF/, "");
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (char === '"') {
      if (quoted && text[index + 1] === '"') { field += '"'; index++; }
      else quoted = !quoted;
    } else if (char === "," && !quoted) { row.push(field); field = ""; }
    else if ((char === "\r" || char === "\n") && !quoted) {
      if (char === "\r" && text[index + 1] === "\n") index++;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += char;
  }
  assert.equal(quoted, false, "CSV quotes must balance");
  if (row.length || field) { row.push(field); rows.push(row); }
  return rows;
}

const lead = { name: "Workflow Buyer", phone: "+91 98765 43210", city: "Noida", company: "Example Company", email: "buyer@example.test", service: "Security", message: "Please share a proposal" };

async function createLead(data = lead, receivedAt) {
  const enquiry = (await store.receive(data, randomUUID(), "disabled")).enquiry;
  if (receivedAt) {
    enquiry.receivedAt = receivedAt;
    enquiry.updatedAt = receivedAt;
    await writeFile(join(directory, `${enquiry.id}.json`), JSON.stringify(enquiry), { mode: 0o600 });
  }
  return enquiry;
}

async function csv(path, cookie) {
  const response = await request(`/enquiries/export.csv${path}`, { cookie });
  assert.equal(response.status, 200, await response.clone().text());
  assert.match(response.headers.get("cache-control"), /no-store/);
  assert.match(response.headers.get("content-type"), /text\/csv.*utf-8/i);
  assert.match(response.headers.get("content-disposition"), /attachment/);
  const rows = parseCsv(await response.text());
  const [headers, ...values] = rows;
  assert.ok(values.every((row) => row.length === headers.length));
  return { headers, values };
}

const replyFrom = (payload, replyId) => {
  const reply = payload.enquiry.replies.find((item) => item.id === replyId);
  assert.ok(reply, `Missing reply ${replyId}`);
  return reply;
};

try {
  const owner = await login("owner");
  const writer = await login("writer");
  const records = [];
  for (let index = 0; index < 55; index++) records.push(await createLead({ ...lead, company: `Export company ${index}` }, "2026-12-16T10:00:00.000Z"));
  const beforeDay = await createLead({ ...lead, service: "Boundary" }, "2026-12-15T18:29:59.999Z");
  const startDay = await createLead({ ...lead, service: "Boundary" }, "2026-12-15T18:30:00.000Z");
  const endDay = await createLead({ ...lead, service: "Boundary" }, "2026-12-16T18:29:59.999Z");
  const afterDay = await createLead({ ...lead, service: "Boundary" }, "2026-12-16T18:30:00.000Z");
  const quoted = await createLead({ ...lead, company: 'नमस्ते, "客户"', message: 'First line\nSecond "quoted" line, with comma' });
  const formula = await createLead({ ...lead, name: "=1+1", company: "+SUM(1,2)", city: "-2+3", service: "@SUM(1)", message: "\t=HYPERLINK(\"https://example.test\")" });
  store = createEnquiryStore(directory);

  // Every new action is private and admin-only, before any file mutation or provider request.
  const mutations = [
    ["/enquiries/bulk", { items: [{ id: records[0].id, updatedAt: records[0].updatedAt }], status: "closed" }],
    ["/enquiry/reply", { id: records[0].id, replyId: randomUUID(), action: "draft", channel: "email", subject: "Hello", message: "A draft" }],
  ];
  for (const path of ["/enquiries/export.csv", `/enquiry?id=${records[0].id}`]) {
    await expect(request(path), 401);
    await expect(request(path, { cookie: writer }), 403);
  }
  for (const [path, body] of mutations) {
    await expect(request(path, { body }), 401);
    await expect(request(path, { cookie: writer, body }), 403);
  }
  assert.equal(deliveries.length, 0);

  const exportAll = await csv("?q=Export%20company&page=2", owner);
  assert.equal(exportAll.values.length, 55, "Export includes matches beyond the current page");
  assert.ok(exportAll.values.some((row) => row.includes("Export company 54")));
  const selected = await csv(`?ids=${records[1].id},${quoted.id}`, owner);
  assert.equal(selected.values.length, 2);
  assert.ok(selected.values.some((row) => row.includes('नमस्ते, "客户"') && row.includes('First line\nSecond "quoted" line, with comma')));
  const protectedCsv = await csv(`?ids=${formula.id}`, owner);
  for (const dangerous of ["=1+1", "+SUM(1,2)", "-2+3", "@SUM(1)", '=HYPERLINK("https://example.test")', lead.phone]) {
    assert.ok(protectedCsv.values[0].includes(`'${dangerous}`), `Formula prefix must be neutralized: ${dangerous}`);
  }
  const dayExport = await csv("?service=Boundary&from=2026-12-16&to=2026-12-16", owner);
  assert.equal(dayExport.values.length, 2);
  assert.ok(dayExport.values.some((row) => row.includes(startDay.id)));
  assert.ok(dayExport.values.some((row) => row.includes(endDay.id)));
  assert.ok(dayExport.values.every((row) => !row.includes(beforeDay.id) && !row.includes(afterDay.id)));
  const listing25 = await expect(request("/enquiries?q=Export%20company&pageSize=25", { cookie: owner }));
  const listing100 = await expect(request("/enquiries?q=Export%20company&pageSize=100", { cookie: owner }));
  assert.equal(listing25.items.length, 25);
  assert.equal(listing100.items.length, 55);
  assert.ok(listing100.services.includes("Boundary") && listing100.services.includes("Security"));
  const oldest = await expect(request("/enquiries?service=Boundary&sort=oldest", { cookie: owner }));
  const newest = await expect(request("/enquiries?service=Boundary&sort=newest", { cookie: owner }));
  assert.equal(oldest.items[0].id, beforeDay.id);
  assert.equal(newest.items[0].id, afterDay.id);
  for (const query of ["?ids=../outside", `?ids=${Array.from({ length: 101 }, () => randomUUID()).join(",")}`, "?from=2026-02-30", "?from=2026-12-17&to=2026-12-16", "?sort=invalid", "?status=invalid"]) {
    await expect(request(`/enquiries/export.csv${query}`, { cookie: owner }), 400);
  }
  await expect(request("/enquiries?pageSize=75", { cookie: owner }), 400);

  const stale = records[1];
  await store.update({ id: stale.id, status: "contacted", notes: "Newer note", updatedAt: stale.updatedAt });
  const missingId = randomUUID();
  const bulk = await expect(request("/enquiries/bulk", { cookie: owner, body: {
    items: [records[0], stale, { id: missingId, updatedAt: stale.updatedAt }].map(({ id, updatedAt }) => ({ id, updatedAt })), status: "closed",
  } }));
  assert.equal(bulk.updated.length, 1);
  assert.equal(bulk.updated[0].id, records[0].id);
  assert.deepEqual(bulk.errors.map((item) => item.status).sort(), [404, 409]);
  assert.equal((await store.get(records[0].id)).status, "closed");
  assert.equal((await store.get(stale.id)).notes, "Newer note");
  assert.equal((await csv("?q=Export%20company&status=closed", owner)).values.length, 1);

  // Pre-feature records have no replies property, but remain readable and editable.
  const legacy = await createLead();
  const legacyFile = join(directory, `${legacy.id}.json`);
  const legacyJson = JSON.parse(await readFile(legacyFile, "utf8"));
  delete legacyJson.replies;
  await writeFile(legacyFile, JSON.stringify(legacyJson));
  store = createEnquiryStore(directory);
  const legacyDetail = await expect(request(`/enquiry?id=${legacy.id}`, { cookie: owner }));
  assert.deepEqual(legacyDetail.enquiry.replies, []);
  assert.equal(legacyDetail.replyDelivery.mode, "email");
  await expect(request("/enquiry", { cookie: owner, body: { id: legacy.id, status: "new", notes: "Legacy record edited", updatedAt: legacyDetail.enquiry.updatedAt } }));

  const draftId = randomUUID();
  const draftBody = { id: legacy.id, replyId: draftId, action: "draft", channel: "email", subject: "Your security proposal", message: "Hello 客户,\nThank you for your enquiry.", to: "intruder@example.test", author: "intruder" };
  let payload = await expect(request("/enquiry/reply", { cookie: owner, body: draftBody }));
  let draft = replyFrom(payload, draftId);
  assert.equal(draft.status, "draft");
  assert.equal(draft.to, lead.email);
  assert.equal(draft.author, "owner");
  assert.equal(deliveries.length, 0);
  const savedVersion = draft.updatedAt;
  // Internal-note changes do not invalidate the independent draft version.
  await expect(request("/enquiry", { cookie: owner, body: { id: legacy.id, status: "new", notes: "Internal follow-up note", updatedAt: payload.enquiry.updatedAt } }));
  payload = await expect(request("/enquiry/reply", { cookie: owner, body: { ...draftBody, message: "Updated proposal draft", updatedAt: savedVersion } }));
  draft = replyFrom(payload, draftId);
  await expect(request("/enquiry/reply", { cookie: owner, body: { ...draftBody, message: "Stale draft change", updatedAt: savedVersion } }), 409);
  assert.equal(payload.enquiry.notes, "Internal follow-up note");
  store = createEnquiryStore(directory);
  assert.equal((await store.get(legacy.id)).replies[0].message, "Updated proposal draft");
  const summary = (await expect(request(`/enquiries?q=${legacy.id}`, { cookie: owner }))).items[0];
  assert.equal(summary.replies, undefined);
  assert.equal(typeof summary.replyCount, "number");
  assert.ok(!JSON.stringify(summary).includes("Updated proposal draft"));

  // Local preview and missing provider configuration permit drafts but never send or mutate a send attempt.
  const beforePreview = await store.get(legacy.id);
  const sendDraft = { ...draftBody, message: draft.message, action: "send", updatedAt: draft.updatedAt };
  payload = await expect(request(`/enquiry?id=${legacy.id}`, { cookie: owner, replyPreview: true }));
  assert.equal(payload.replyDelivery.mode, "preview");
  await expect(request("/enquiry/reply", { cookie: owner, replyPreview: true, body: sendDraft }), 409);
  assert.deepEqual(await store.get(legacy.id), beforePreview);
  const unconfigured = { ...env, BREVO_API_KEY: "", RESEND_API_KEY: "" };
  payload = await expect(request(`/enquiry?id=${legacy.id}`, { cookie: owner, settings: unconfigured }));
  assert.equal(payload.replyDelivery.mode, "unconfigured");
  await expect(request("/enquiry/reply", { cookie: owner, settings: unconfigured, body: sendDraft }), 409);
  assert.equal(deliveries.length, 0);

  // Hold the provider response so duplicate requests truly overlap an in-flight attempt.
  holdDelivery = new Promise((resolveDelivery) => { releaseDelivery = resolveDelivery; });
  const sending = request("/enquiry/reply", { cookie: owner, body: sendDraft });
  const waitForDelivery = async () => {
    for (let tries = 0; tries < 100 && deliveries.length === 0; tries++) await new Promise((done) => setTimeout(done, 5));
    assert.equal(deliveries.length, 1);
  };
  await waitForDelivery();
  const duringSend = await store.get(legacy.id);
  assert.equal(duringSend.replies.find((item) => item.id === draftId).status, "sending");
  const duplicate = await expect(request("/enquiry/reply", { cookie: owner, body: sendDraft }));
  assert.ok(["sending", "sent"].includes(replyFrom(duplicate, draftId).status));
  assert.equal(deliveries.length, 1);
  releaseDelivery(); holdDelivery = undefined;
  payload = await expect(sending);
  const sent = replyFrom(payload, draftId);
  assert.equal(sent.status, "sent");
  assert.equal(payload.enquiry.status, "contacted");
  assert.equal(deliveries[0].body.to[0].email, lead.email);
  assert.equal(deliveries[0].body.subject, draft.subject);
  assert.equal(deliveries[0].body.replyTo.email, "responses@example.test");
  assert.equal(deliveries[0].body.headers.idempotencyKey, draftId);
  assert.ok(JSON.stringify(deliveries[0].body).includes("Updated proposal draft"));
  await expect(request("/enquiry/reply", { cookie: owner, body: sendDraft }));
  assert.equal(deliveries.length, 1);
  await expect(request("/enquiry/reply", { cookie: owner, body: { ...sendDraft, message: "Different sent content" } }), 409);

  // A saved external draft is recorded only by an explicit action, with no provider request.
  const externalId = randomUUID();
  const externalBody = { id: records[0].id, replyId: externalId, channel: "whatsapp", subject: "Follow-up", message: "Please review your proposal" };
  await expect(request("/enquiry/reply", { cookie: owner, replyPreview: true, body: { ...externalBody, action: "record" } }), 409);
  payload = await expect(request("/enquiry/reply", { cookie: owner, replyPreview: true, body: { ...externalBody, action: "draft" } }));
  const externalDraft = replyFrom(payload, externalId);
  assert.equal(externalDraft.status, "draft");
  payload = await expect(request("/enquiry/reply", { cookie: owner, replyPreview: true, body: { ...externalBody, action: "record", updatedAt: externalDraft.updatedAt } }));
  assert.equal(replyFrom(payload, externalId).status, "recorded");
  assert.equal(payload.enquiry.status, "closed", "Reply must not reopen a closed enquiry");
  assert.equal(deliveries.length, 1);

  // Definite rejection and ambiguous delivery both persist, and retrying an attempt never resends it.
  for (const [mode, expectedStatus] of [["rejected", "failed"], ["network", "unknown"], ["unavailable", "unknown"], ["missing-id", "unknown"], ["duplicate-key", "unknown"]]) {
    deliveryMode = mode;
    const replyId = randomUUID();
    const body = { id: legacy.id, replyId, action: "send", channel: "email", subject: `Test ${mode}`, message: "Only a mock message" };
    const before = deliveries.length;
    payload = await expect(request("/enquiry/reply", { cookie: owner, body }));
    assert.equal(replyFrom(payload, replyId).status, expectedStatus);
    await expect(request("/enquiry/reply", { cookie: owner, body }));
    assert.equal(deliveries.length, before + 1);
  }

  // The alternate provider uses the same reserved attempt and escapes HTML without changing plain text.
  deliveryMode = "success";
  const resendId = randomUUID();
  const resendText = 'Hello <script>alert("test")</script> & 客户';
  payload = await expect(request("/enquiry/reply", { cookie: owner, settings: { ...env, BREVO_API_KEY: "", RESEND_API_KEY: "fake-resend-key" }, body: {
    id: legacy.id, replyId: resendId, action: "send", channel: "email", subject: "Resend fixture", message: resendText,
  } }));
  assert.equal(replyFrom(payload, resendId).status, "sent");
  const resend = deliveries.at(-1);
  assert.equal(resend.url, "https://api.resend.com/emails");
  assert.equal(resend.headers.get("idempotency-key"), resendId);
  assert.deepEqual(resend.body.to, [lead.email]);
  assert.equal(resend.body.reply_to, "responses@example.test");
  assert.equal(resend.body.text, resendText);
  assert.ok(!resend.body.html.includes('<script>alert("test")</script>'));
  assert.ok(resend.body.html.includes("&#60;script&#62;"));

  const noEmail = await createLead({ name: "Phone only", phone: lead.phone, city: "Noida" });
  const beforeInvalid = deliveries.length;
  for (const invalid of [
    { id: noEmail.id }, { subject: "Bad\r\nBcc: other@example.test" }, { message: "x".repeat(5001) },
    { subject: "x".repeat(161) }, { replyId: "../unsafe" }, { channel: "whatsapp", action: "send" },
  ]) {
    await expect(request("/enquiry/reply", { cookie: owner, body: {
      id: legacy.id, replyId: randomUUID(), action: "send", channel: "email", subject: "Valid subject", message: "Valid message", ...invalid,
    } }), 400);
  }
  assert.equal(deliveries.length, beforeInvalid);

  // Saving the reservation must succeed before sending; uncertain finalization cannot cause a second send.
  const originalRename = fs.rename;
  const blockedId = randomUUID();
  let failWrite = true;
  fs.rename = async (...args) => {
    if (failWrite && String(args[1]) === legacyFile) { failWrite = false; throw Object.assign(new Error("Injected reservation failure"), { code: "EIO" }); }
    return originalRename(...args);
  };
  try { await expect(request("/enquiry/reply", { cookie: owner, body: { id: legacy.id, replyId: blockedId, action: "send", channel: "email", subject: "Blocked", message: "Must not send" } }), 503); }
  finally { fs.rename = originalRename; }
  assert.equal(deliveries.length, beforeInvalid);
  assert.ok(!(await store.get(legacy.id)).replies.some((item) => item.id === blockedId));

  const uncertainId = randomUUID();
  const uncertainBody = { id: legacy.id, replyId: uncertainId, action: "send", channel: "email", subject: "Uncertain save", message: "Provider accepts but result write fails" };
  let writes = 0;
  fs.rename = async (...args) => {
    if (String(args[1]) === legacyFile && ++writes === 2) throw Object.assign(new Error("Injected finalization failure"), { code: "EIO" });
    return originalRename(...args);
  };
  try { await expect(request("/enquiry/reply", { cookie: owner, body: uncertainBody }), 503); }
  finally { fs.rename = originalRename; }
  assert.equal(deliveries.length, beforeInvalid + 1);
  store = createEnquiryStore(directory);
  payload = await expect(request("/enquiry/reply", { cookie: owner, body: uncertainBody }));
  assert.ok(["sending", "unknown"].includes(replyFrom(payload, uncertainId).status));
  assert.equal(deliveries.length, beforeInvalid + 1);

  // Cached lists must still observe external edits/deletions and refuse linked files.
  await store.list();
  const externalFile = join(directory, `${quoted.id}.json`);
  const externalRecord = JSON.parse(await readFile(externalFile, "utf8"));
  externalRecord.data.company = "Edited outside the API with a new value";
  await writeFile(externalFile, JSON.stringify(externalRecord));
  assert.equal((await store.list({ q: "Edited outside the API" })).total, 1);
  await fs.unlink(externalFile);
  assert.equal((await store.list({ q: quoted.id })).total, 0);
  const cachedFile = join(directory, `${formula.id}.json`);
  await store.get(formula.id);
  await fs.link(cachedFile, join(fixture, "linked-record.json"));
  await assert.rejects(store.get(formula.id), (error) => error.status === 503);
  await assert.rejects(store.list(), (error) => error.status === 503);
  await fs.unlink(join(fixture, "linked-record.json"));

  const history = (await store.get(legacy.id)).replies;
  store = createEnquiryStore(directory);
  assert.deepEqual((await store.get(legacy.id)).replies, history);
  assert.ok(logs.every((line) => !line.includes(lead.email) && !line.includes(lead.phone) && !line.includes(draft.message)));

  console.log("Enquiry workflow checks passed: private filtered/selected CSV, spreadsheet safety, date/page filters, bulk conflicts, legacy records, persisted drafts/history, server-owned recipients, local send blocking, concurrent/idempotent sending and provider outcomes. Only temporary files and mocked providers used.");
} finally {
  releaseDelivery?.();
  globalThis.fetch = originalFetch;
  console.error = originalError;
  assert.equal(dirname(resolve(fixture)), resolve(tmpdir()));
  assert.ok(basename(fixture).startsWith("jis-enquiry-workflow-"));
  await rm(fixture, { recursive: true, force: true });
}
