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
  assert.equal((await post({ name: "Original Short Form", phone: "9876543210", city: "Delhi" })).status, 200);
  assert.equal(requests.length, 2, "Original short forms still deliver");
  assert.equal((await post({ name: "Short Form", phone: "9876543210", city: "Delhi", email: "invalid" })).status, 400);
  assert.equal((await post({ name: "Short Form", phone: "9876543210", city: "Delhi", staffRequired: "invalid" })).status, 400);

  const originalError = console.error;
  console.error = () => {};
  try {
    assert.equal((await post(lead, { env: { FORMSUBMIT_DISABLED: "1" } })).status, 502, "No delivery must not be reported as success");
  } finally {
    console.error = originalError;
  }
  console.log("Enquiry checks passed: six required fields, validation, email/webhook content, spam controls, short-form compatibility and failed delivery. All requests mocked; no messages sent.");
} finally {
  globalThis.fetch = originalFetch;
}
