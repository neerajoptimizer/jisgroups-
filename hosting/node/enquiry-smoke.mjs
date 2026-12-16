// Run after `npm run build:api`. Every outgoing request is mocked: no messages are sent.
import assert from "node:assert/strict";
import { onRequestPost } from "../../build/node/functions/api/enquiry.js";

const requests = [];
const originalFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  assert.ok(["https://api.brevo.com/v3/smtp/email", "https://crm.example.test/leads"].includes(String(url)), "Unexpected outgoing request");
  requests.push({ url: String(url), body: JSON.parse(init.body) });
  return Response.json({ messageId: "mock-message" });
};

const env = {
  BREVO_API_KEY: "test-key",
  ENQUIRY_TO_EMAIL: "business@example.test",
  EMAIL_FROM: "JIS Test <sender@example.test>",
  ENQUIRY_WEBHOOK_URL: "https://crm.example.test/leads",
  FORMSUBMIT_DISABLED: "1",
};
let ip = 0;
const post = (body, options = {}) => onRequestPost({
  request: new Request("https://jisgroup.in/api/enquiry", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "https://jisgroup.in", "cf-connecting-ip": `192.0.2.${++ip}`, ...options.headers },
    body: JSON.stringify(body),
  }),
  env: options.env || env,
});

const lead = {
  formType: "business-quote",
  company: "Example & Partners",
  name: "Test Buyer",
  phone: "+91 98765 43210",
  email: "buyer@example.test",
  city: "Noida",
  staffRequired: "11-25",
  service: "Security Guard Services",
  source: "security-hero",
  page: "/services/security-guard-services",
};

try {
  for (const field of ["company", "name", "phone", "email", "city", "staffRequired"]) {
    assert.equal((await post({ ...lead, [field]: " " })).status, 400, `Missing ${field} must be rejected`);
  }
  assert.equal((await post({ ...lead, email: "invalid-address" })).status, 400);
  assert.equal((await post({ ...lead, phone: "abcdefghij" })).status, 400);
  assert.equal((await post({ ...lead, staffRequired: "unexpected" })).status, 400);
  assert.equal((await post(null)).status, 400);
  assert.equal((await post([])).status, 400);
  assert.equal((await post(lead, { headers: { Origin: "https://untrusted.example.test" } })).status, 403);
  assert.deepEqual(await (await post({ ...lead, website: "bot" })).json(), { ok: true });
  assert.equal(requests.length, 0, "Invalid and honeypot submissions must not trigger delivery");

  const response = await post(lead);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
  assert.equal(requests.length, 2);
  const email = requests.find((r) => r.url.includes("brevo.com")).body;
  const webhook = requests.find((r) => r.url.includes("crm.example.test")).body;
  assert.deepEqual(email.to, [{ email: "business@example.test" }]);
  for (const field of ["company", "name", "phone", "email", "city", "staffRequired", "service", "source", "page"]) {
    assert.ok(email.textContent.includes(lead[field]), `Email should retain ${field}`);
    assert.equal(webhook[field], lead[field], `Webhook should retain ${field}`);
  }
  assert.ok(email.htmlContent.includes("Example &#38; Partners"), "Company text should be HTML escaped");
  assert.equal(webhook.formType, "business-quote");

  requests.length = 0;
  assert.equal((await post({ name: "Original Short Form", phone: "9876501234", city: "Delhi" })).status, 200);
  assert.equal(requests.length, 2, "Original short forms still deliver");
  assert.equal((await post({ name: "Short Form", phone: "9876501234", city: "Delhi", email: "invalid" })).status, 400);
  assert.equal((await post({ name: "Short Form", phone: "9876501234", city: "Delhi", staffRequired: "invalid" })).status, 400);

  // Without the inbox, people whose requests were delivered are remembered for a day: a repeat from the
  // same phone number (any format) or email is refused and not delivered again.
  requests.length = 0;
  for (const repeat of [
    { ...lead, phone: "098765 43210" },
    { ...lead, formType: "", email: "", phone: "+91-98765-43210" },
    { name: "Same Email", phone: "+91 90000 00001", city: "Pune", email: "BUYER@example.test" },
    { name: "Original Short Form", phone: "+91 98765 01234", city: "Delhi" },
  ]) {
    const refused = await post(repeat);
    assert.equal(refused.status, 409);
    const body = await refused.json();
    assert.equal(body.duplicate, true);
    assert.match(body.error, /already received your request/);
  }
  assert.equal(requests.length, 0, "Repeats must not be delivered");
  const retryId = crypto.randomUUID();
  const newcomer = { name: "Retry Buyer", phone: "+91 97000 00002", city: "Noida", submissionId: retryId };
  assert.equal((await post(newcomer)).status, 200);
  assert.deepEqual(await (await post(newcomer)).json(), { ok: true }, "A retried submission still succeeds");
  assert.equal((await post({ ...newcomer, submissionId: crypto.randomUUID() })).status, 409);
  assert.equal(requests.length, 2, "A retry is not delivered twice");
  assert.equal((await post(newcomer, { env: { ...env, ENQUIRY_REPEAT_DAYS: "0" } })).status, 200, "ENQUIRY_REPEAT_DAYS=0 accepts repeats");

  const originalError = console.error;
  console.error = () => {};
  try {
    const undelivered = { ...lead, phone: "+91 91234 56789", email: "undelivered@example.test" };
    assert.equal((await post(undelivered, { env: { FORMSUBMIT_DISABLED: "1" } })).status, 502, "No delivery must not be reported as success");
    assert.equal((await post(undelivered)).status, 200, "A failed attempt must not block trying again");
  } finally {
    console.error = originalError;
  }
  console.log("Enquiry checks passed: six required fields, validation, one request per person, email/webhook content, spam controls, short-form compatibility and failed delivery. All requests mocked; no messages sent.");
} finally {
  globalThis.fetch = originalFetch;
}
