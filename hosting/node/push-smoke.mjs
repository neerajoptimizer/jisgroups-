// Lead alerts: the real handlers with an independent receiver that decrypts as a phone does. Push services are mocked.
import assert from "node:assert/strict";
import { createDecipheriv, createECDH, createPublicKey, hkdfSync, randomBytes, randomUUID, verify } from "node:crypto";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { onRequestPost } from "../../build/node/functions/api/enquiry.js";
import { onAdminRequest } from "../../build/node/server/admin.js";
import { hashPassword } from "../../build/node/server/admin-auth.js";
import { createEnquiryStore } from "../../build/node/server/enquiry-store.js";
import { createPushService } from "../../build/node/server/push.js";

const raw = (text) => Buffer.from(text, "base64url");
function decrypt(body, ecdh, auth) {
  const salt = body.subarray(0, 16), length = body[20], sender = body.subarray(21, 21 + length), data = body.subarray(21 + length);
  const hkdf = (secret, salted, info, size) => Buffer.from(hkdfSync("sha256", secret, salted, info, size));
  const secret = hkdf(ecdh.computeSecret(sender), auth, Buffer.concat([Buffer.from("WebPush: info\0"), ecdh.getPublicKey(), sender]), 32);
  const decipher = createDecipheriv("aes-128-gcm", hkdf(secret, salt, "Content-Encoding: aes128gcm\0", 16), hkdf(secret, salt, "Content-Encoding: nonce\0", 12));
  decipher.setAuthTag(data.subarray(-16));
  const text = Buffer.concat([decipher.update(data.subarray(0, -16)), decipher.final()]);
  assert.equal(text.at(-1), 2);
  return text.subarray(0, -1).toString();
}
// The receiver itself is checked against the example published in RFC 8291, appendix A.
const example = createECDH("prime256v1");
example.setPrivateKey(raw("q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94"));
assert.equal(decrypt(raw("DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN"), example, raw("BTBZMqHH6r4Tts7J_aSIgg")), "When I grow up, I want to be a watermelon");

const directory = await mkdtemp(join(tmpdir(), "jis-push-"));
const originalFetch = globalThis.fetch, originalError = console.error;
const sent = [], logs = [];
let status = () => 201;
globalThis.fetch = async (url, init) => { sent.push({ url: String(url), init }); return new Response(null, { status: status(String(url)) }); };
console.error = (...args) => logs.push(args.join(" "));
try {
  const file = join(directory, "push-devices.json");
  const password = "isolated-push-test-password", hash = await hashPassword(password);
  const env = { ADMIN_USERS: `owner:admin:${hash},writer:editor:${hash}`, ADMIN_SESSION_SECRET: "isolated-push-test-session-secret-0123" };
  let admins = ["owner"];
  const push = createPushService(file, "https://jisgroup.in", (user) => admins.includes(user), [1, 1]);
  const store = createEnquiryStore(directory);
  const request = (path, { cookie, body, service = push } = {}) => onAdminRequest({ env, ip: "203.0.113.5", enquiryStore: store, push: service,
    request: new Request(`https://jisgroup.in/api/admin${path}`, { method: body ? "POST" : "GET", headers: { Origin: "https://jisgroup.in", "Content-Type": "application/json", ...(cookie ? { cookie } : {}) }, body: body && JSON.stringify(body) }) });
  const login = async (username) => (await request("/login", { body: { username, password } })).headers.get("set-cookie").split(";")[0];
  const owner = await login("owner"), writer = await login("writer");
  const expect = async (response, code = 200) => { const got = await response; assert.equal(got.status, code); return got.json(); };
  const device = (endpoint) => {
    const ecdh = createECDH("prime256v1"), auth = randomBytes(16);
    ecdh.generateKeys();
    return { ecdh, auth, endpoint, subscription: { endpoint, keys: { p256dh: ecdh.getPublicKey("base64url"), auth: auth.toString("base64url") } } };
  };

  await expect(request("/push"), 401);
  await expect(request("/push", { cookie: writer }), 403);
  await expect(request("/push", { cookie: owner, service: null }), 503);
  const { publicKey } = await expect(request("/push", { cookie: owner }));
  assert.equal(raw(publicKey).length, 65);
  assert.equal((await stat(file)).mode & 0o777, 0o600, "The key file is private");

  const phone = device("https://fcm.googleapis.com/fcm/send/phone"), laptop = device("https://updates.push.services.mozilla.com/wpush/v2/laptop");
  for (const endpoint of ["http://fcm.googleapis.com/x", "https://127.0.0.1/x", "https://evil.example/x", "https://fcm.googleapis.com.evil.example/x", "https://fcm.googleapis.com:8443/x", "https://evilpush.apple.com/x", "https://mail.google.com/x"])
    await expect(request("/push", { cookie: owner, body: { subscription: { ...phone.subscription, endpoint } } }), 400);
  await expect(request("/push", { cookie: owner, body: { subscription: { ...phone.subscription, keys: { p256dh: Buffer.alloc(65, 4).toString("base64url"), auth: phone.subscription.keys.auth } } } }), 400);
  await expect(request("/push", { cookie: owner, body: {} }), 400);
  assert.equal(sent.length, 0);

  for (const item of [phone, laptop, phone]) await expect(request("/push", { cookie: owner, body: { subscription: item.subscription } }));
  for (let tries = 0; tries < 100 && sent.length < 2; tries++) await new Promise((done) => setTimeout(done, 5));
  assert.equal(sent.length, 2, "Each device gets one confirmation, not one per visit");
  sent.length = 0;

  // One new lead: every device is told once, with a signature the push service can verify.
  let running = [];
  const onNewLead = (id, data) => running.push(push.notify({ title: `New lead: ${data.name}`, body: data.city, url: `/admin#/enquiries/${id}`, tag: id }));
  let ip = 0;
  const submit = (body) => onRequestPost({ env, enquiryStore: store, storageOnly: true, onNewLead, request: new Request("https://jisgroup.in/api/enquiry", { method: "POST", headers: { Origin: "https://jisgroup.in", "cf-connecting-ip": `t${++ip}` }, body: JSON.stringify(body) }) });
  const lead = { name: "सुनीता Buyer", phone: "+91 98765 43210", city: "Delhi", submissionId: randomUUID() };
  await expect(submit(lead));
  await expect(submit(lead)); // a retry
  await expect(submit({ ...lead, submissionId: randomUUID() }), 409); // a repeat
  await Promise.all(running);
  assert.deepEqual(sent.map((item) => item.url).sort(), [phone.endpoint, laptop.endpoint].sort());
  const { init } = sent.find((item) => item.url === phone.endpoint);
  assert.deepEqual(JSON.parse(decrypt(Buffer.from(init.body), phone.ecdh, phone.auth)), { title: `New lead: ${lead.name}`, body: "Delhi", url: `/admin#/enquiries/${lead.submissionId}`, tag: lead.submissionId });
  const [, token, key] = /^vapid t=(\S+), k=(\S+)$/.exec(init.headers.Authorization);
  assert.equal(key, publicKey);
  const [head, claims, signature] = token.split(".");
  const point = raw(key);
  const verifier = createPublicKey({ format: "jwk", key: { kty: "EC", crv: "P-256", x: point.subarray(1, 33).toString("base64url"), y: point.subarray(33).toString("base64url") } });
  assert.ok(verify("sha256", Buffer.from(`${head}.${claims}`), { key: verifier, dsaEncoding: "ieee-p1363" }, raw(signature)));
  assert.equal(JSON.parse(raw(claims)).aud, "https://fcm.googleapis.com");
  assert.equal((await store.list()).total, 1, "The device file is not mistaken for a lead");

  // A device that is only briefly reported as gone still gets the message and stays registered.
  const answers = [410, 201];
  status = (url) => url === phone.endpoint ? answers.shift() ?? 201 : 201;
  sent.length = 0;
  await push.notify({ title: "t", body: "b", url: "/admin", tag: "x" });
  await push.notify({ title: "t", body: "b", url: "/admin", tag: "x" });
  assert.equal(sent.filter((item) => item.url === phone.endpoint).length, 3);

  // A push outage keeps the lead; uninstalled devices are forgotten; removed admins and signed-out devices get nothing.
  running = []; status = (url) => url === laptop.endpoint ? 410 : 500;
  await expect(submit({ ...lead, phone: "+91 98765 43211", submissionId: randomUUID() }));
  await Promise.all(running);
  assert.equal((await store.list()).total, 2);
  status = () => 201; sent.length = 0;
  await push.notify({ title: "t", body: "b", url: "/admin", tag: "x" });
  assert.deepEqual(sent.map((item) => item.url), [phone.endpoint]);
  admins = []; sent.length = 0;
  await push.notify({ title: "t", body: "b", url: "/admin", tag: "x" });
  assert.equal(sent.length, 0);
  admins = ["owner"];
  await expect(request("/push", { cookie: owner, body: { remove: phone.endpoint } }));
  await push.notify({ title: "t", body: "b", url: "/admin", tag: "x" });
  assert.equal(sent.length, 0);
  assert.equal(await createPushService(file, "https://jisgroup.in", () => true).publicKey(), publicKey, "The key survives a restart");
  await writeFile(file, "damaged");
  await expect(request("/push", { cookie: owner }), 503);
  assert.equal(await readFile(file, "utf8"), "damaged", "A damaged file is never replaced silently");
  assert.ok(!logs.join().includes("Buyer") && !logs.join().includes(phone.endpoint), "Logs hold no lead or device details");
  console.log("Lead alert checks passed: encryption (RFC 8291), signature, admin-only access, push hosts, one alert per new lead, outages, removed devices and restarts. Push services mocked; nothing sent.");
} finally {
  globalThis.fetch = originalFetch; console.error = originalError;
  await rm(directory, { recursive: true, force: true });
}
