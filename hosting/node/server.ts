import { existsSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { isIP } from "node:net";
import { join } from "node:path";
import { onRequestGet } from "../../functions/api/captcha";
import { onRequestPost } from "../../functions/api/enquiry";
import { ADS_FEED_PATH } from "../../lib/ads-feed";
import { adminBodyLimit, onAdminRequest } from "../../server/admin";
import type { AdminStore } from "../../server/admin-store";
import { ContentDb, contentDb, contentDbPath } from "../../server/content-db";
import { createAdsFeed } from "../../server/ads-feed";
import { createDbContentStore } from "../../server/db-content-store";
import { createEnquiryStore } from "../../server/enquiry-store";
import { accounts } from "../../server/admin-auth";
import { createPushService } from "../../server/push";
import { site } from "../../lib/site";
import { json, type Env } from "../../server/env";

const MAX_BODY_BYTES = 20_000;
const port = Number(process.env.PORT || "3410");
if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error("Invalid PORT.");
if ((process.env.CAPTCHA_SECRET || "").length < 32) {
  throw new Error("CAPTCHA_SECRET must contain at least 32 characters.");
}

const names = [
  "RECAPTCHA_SITE_KEY", "RECAPTCHA_SECRET_KEY", "CAPTCHA_SECRET", "ENQUIRY_TO_EMAIL",
  "EMAIL_FROM", "ADMIN_REPLY_TO", "BREVO_API_KEY", "RESEND_API_KEY", "ENQUIRY_WEBHOOK_URL", "ENQUIRY_REPEAT_DAYS",
  "GOOGLE_ADS_FEED_USER", "GOOGLE_ADS_FEED_PASSWORD",
  "ADMIN_USERS", "ADMIN_SESSION_SECRET", "ADMIN_ALLOWED_IPS",
] as const;
const env: Env = Object.fromEntries(names.map((name) => [name, process.env[name]]));
// The development launcher marks a local workspace: its own content database and enquiry inbox,
// with notifications disabled. Production ignores this development-only flag.
const localRoot = process.env.NODE_ENV === "development" ? process.env.JIS_ADMIN_LOCAL_ROOT || "" : "";
if (localRoot && !process.env.CONTENT_DB_PATH) process.env.CONTENT_DB_PATH = join(localRoot, ".jis-admin", "content.db");
if (localRoot && !process.env.CONTENT_SEED_DIR) process.env.CONTENT_SEED_DIR = join(localRoot, "content");
// In a release the API runs from build/node/hosting/node/, and an empty database is filled from the
// website's copy of content/ (web/content), the same folder the website server uses.
const releaseSeed = join(__dirname, "../../../../web/content");
if (!localRoot && !process.env.CONTENT_SEED_DIR && existsSync(releaseSeed)) process.env.CONTENT_SEED_DIR = releaseSeed;

// Website content lives in the database the Next.js server renders from. Without it, enquiries
// still work and the dashboard reports that website editing is unavailable.
let store: AdminStore | undefined;
try {
  const db: ContentDb = contentDb();
  store = createDbContentStore(db, localRoot ? "local" : "database");
  console.log(`[api] Content database: ${db.file}`);
} catch (error) {
  console.error(`[api] The content database ${contentDbPath()} could not be opened, so website editing is unavailable:`, error instanceof Error ? error.message : error);
}
// Leads are private server data, independent of the website content and its releases.
const enquiryDirectory = localRoot
  ? join(localRoot, ".jis-admin", "enquiries")
  : process.env.ENQUIRY_DATA_DIR || (process.platform === "win32"
    ? join(process.env.ProgramData || "C:\\ProgramData", "JISGroup", "enquiries")
    : "/var/lib/jis-group/enquiries");
const enquiryStore = createEnquiryStore(enquiryDirectory);
// Both beside the leads: the inbox reads only files named by an enquiry ID.
const adsFeed = createAdsFeed(join(enquiryDirectory, "google-ads-feed.json"), enquiryStore, env);
const push = createPushService(join(enquiryDirectory, "push-devices.json"), site.url, (user) => accounts(env).get(user)?.role === "admin");
/** Runs in the background: a visitor never waits for it, and a failure never affects the saved lead. */
function onNewLead(id: string, data: { name?: string; city?: string; service?: string }) {
  push.notify({ title: `New lead: ${data.name}`, body: [data.service, data.city].filter(Boolean).join(" · "), url: `/admin#/enquiries/${id}`, tag: id })
    .catch(() => console.error("[push] Lead alerts could not be sent."));
}

// Existing shared handlers use fetch. Bound each external request without changing them.
const nativeFetch = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const suppliedSignal = init?.signal || (input instanceof Request ? input.signal : undefined);
  const deadline = AbortSignal.timeout(10_000);
  return nativeFetch(input, {
    ...init,
    signal: suppliedSignal ? AbortSignal.any([suppliedSignal, deadline]) : deadline,
  });
};

class BodyTooLarge extends Error {}

function clientIp(req: IncomingMessage): string {
  const peer = req.socket.remoteAddress || "";
  // nginx must overwrite X-Forwarded-For with $remote_addr. Never trust a caller's CF header.
  if (peer === "127.0.0.1" || peer === "::1" || peer === "::ffff:127.0.0.1") {
    const forwarded = req.headers["x-forwarded-for"];
    const last = (Array.isArray(forwarded) ? forwarded.at(-1) : forwarded)?.split(",").at(-1)?.trim();
    if (last && isIP(last)) return last;
  }
  return peer;
}

async function readBody(req: IncomingMessage, limit: number): Promise<string> {
  if (Number(req.headers["content-length"] || 0) > limit) throw new BodyTooLarge();
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > limit) {
        chunks.length = 0;
        reject(new BodyTooLarge());
      } else {
        chunks.push(chunk);
      }
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
    req.on("aborted", () => reject(new Error("Request aborted.")));
  });
}

async function send(res: ServerResponse, response: Response) {
  const body = Buffer.from(await response.arrayBuffer());
  if (res.destroyed || res.writableEnded) return;
  res.statusCode = response.status;
  response.headers.forEach((value, key) => res.setHeader(key, value));
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (!response.headers.has("cache-control")) res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Length", body.length);
  res.end(body);
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    const path = url.pathname.replace(/\/$/, "");
    const method = req.method || "GET";
    // Admin dashboard API: its handler checks routes and methods itself. Saves may carry large images.
    const admin = path.startsWith("/api/admin/");
    if (admin) req.setTimeout(90_000);
    if (path === ADS_FEED_PATH && (method === "GET" || method === "HEAD")) {
      req.resume();
      const headers = { authorization: req.headers.authorization ?? "", "user-agent": req.headers["user-agent"] ?? "" };
      await send(res, await adsFeed.respond(new Request(`http://127.0.0.1${path}`, { method, headers }), clientIp(req)));
      return;
    }
    if (!admin && !["/healthz", "/api/captcha", "/api/enquiry", ADS_FEED_PATH].includes(path)) {
      req.resume();
      await send(res, json({ error: "Not found." }, 404));
      return;
    }
    const expectedMethod = path === "/api/enquiry" ? "POST" : "GET";
    if (!admin && method !== expectedMethod) {
      req.resume();
      await send(res, json({ error: "Method not allowed." }, 405, { Allow: expectedMethod }));
      return;
    }
    if (path === "/healthz") {
      req.resume();
      await send(res, json({ ok: true }));
      return;
    }
    const headers = new Headers();
    // The enquiry form's cookies include the ad click that brought the visitor (lib/ad-click.ts).
    for (const name of ["origin", "content-type", "cookie"]) {
      const value = req.headers[name];
      if (typeof value === "string") headers.set(name, value);
    }
    headers.set("cf-connecting-ip", clientIp(req));
    const body = method === "POST" ? await readBody(req, admin ? adminBodyLimit(path) : MAX_BODY_BYTES) : undefined;
    if (body !== undefined) {
      try {
        const value: unknown = JSON.parse(body);
        if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid JSON object.");
      } catch {
        await send(res, json({ error: "Invalid request." }, 400));
        return;
      }
    }
    if (method !== "POST") req.resume();
    const request = new Request(`http://127.0.0.1${path}${admin ? url.search : ""}`, { method, headers, body });
    const response = admin
      ? await onAdminRequest({ request, env, ip: clientIp(req), store, enquiryStore, adsFeed, push,
        replyPreview: !!localRoot && process.env.ADMIN_REPLY_SEND_IN_PREVIEW !== "1" })
      : path === "/api/captcha"
        ? await onRequestGet({ request, env })
        : await onRequestPost({ request, env, enquiryStore, storageOnly: !!localRoot, onNewLead });
    await send(res, response);
  } catch (error) {
    if (error instanceof BodyTooLarge) {
      // Close after responding, so an unbounded chunked body cannot keep the worker occupied.
      res.setHeader("Connection", "close");
      await send(res, json({ error: "Request too large." }, 413));
      req.resume();
    } else {
      console.error("[api] request failed", error instanceof Error ? error.name : "UnknownError");
      await send(res, json({ error: "Unable to process the request." }, 500));
    }
  }
});

server.requestTimeout = 15_000;
server.headersTimeout = 10_000;
server.keepAliveTimeout = 5_000;
server.setTimeout(35_000, (socket) => socket.destroy());
server.listen(port, "127.0.0.1", () => {
  const address = server.address();
  console.log(`JIS enquiry API listening on 127.0.0.1:${typeof address === "object" && address ? address.port : port}`);
});

for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 10_000).unref();
  });
}
