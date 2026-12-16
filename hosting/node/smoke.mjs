import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import http from "node:http";
import { resolve } from "node:path";

// Every case stops before mail delivery; credentials and optional delivery channels are cleared.
const child = spawn(process.execPath, [resolve("build/node/hosting/node/server.js")], {
  env: {
    ...process.env,
    PORT: "0",
    CAPTCHA_SECRET: "jis-node-adapter-local-smoke-test-secret",
    RECAPTCHA_SITE_KEY: "",
    RECAPTCHA_SECRET_KEY: "",
    BREVO_API_KEY: "",
    RESEND_API_KEY: "",
    ENQUIRY_WEBHOOK_URL: "",
    FORMSUBMIT_DISABLED: "1",
  },
  stdio: ["ignore", "pipe", "pipe"],
});
let output = "";
child.stderr.on("data", (data) => { output = (output + data).slice(-4000); });
const deadline = setTimeout(() => {
  child.kill("SIGKILL");
  console.error("API smoke test timed out.");
  process.exitCode = 1;
}, 25_000);

try {
  const port = await new Promise((resolvePort, reject) => {
    let stdout = "";
    child.stdout.on("data", (data) => {
      stdout += data;
      const match = stdout.match(/listening on 127\.0\.0\.1:(\d+)/);
      if (match) resolvePort(Number(match[1]));
    });
    child.once("error", reject);
    child.once("exit", (code) => reject(new Error(`API exited (${code}): ${output}`)));
  });
  const origin = `http://127.0.0.1:${port}`;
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
  // The form needs no captcha: name + phone + city passes validation and reaches delivery, which is
  // disabled here (502), so nothing is sent. A missing field is still rejected.
  const lead = { name: "Smoke Test", phone: "+91 98765 43210", city: "Noida" };
  assert.equal((await post(lead)).status, 502);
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
  console.log("API smoke checks passed: health, routing, captcha, validation, origin, honeypot, and body limits. No messages sent.");
} finally {
  clearTimeout(deadline);
  child.kill("SIGTERM");
  if (child.exitCode === null) {
    await new Promise((done) => {
      const kill = setTimeout(() => { child.kill("SIGKILL"); done(); }, 2000);
      child.once("exit", () => { clearTimeout(kill); done(); });
    });
  }
}
