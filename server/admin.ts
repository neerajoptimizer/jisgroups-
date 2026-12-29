import { normalizePost, serializePost, SLUG_RE, validatePost } from "../lib/blog-format";
import { checkSettings, SECTIONS, serializeSettings, SETTINGS_PATH, settingsImages, UPLOAD_DIRS } from "../lib/settings-schema";
import { accounts, adminConfigured, clearedCookie, sessionCookie, sessionUser, verifyPassword, verifyTotp, type Role } from "./admin-auth";
import { inScope, StoreError, type AdminStore, type Upload, type UploadScope } from "./admin-store";
import { isAllowedOrigin, json as responseJson, type Env } from "./env";
import { ENQUIRY_STATUSES, EnquiryStoreError, type EnquiryStatus, type EnquiryStore, type EnquiryQuery, type EnquiryReplyInput } from "../lib/enquiries";
import type { AdsFeed } from "./ads-feed";
import { enquiriesCsv } from "./enquiry-csv";
import { Limiter } from "./limiter";
import { PushInputError, type PushService } from "./push";
import { getReplyDelivery, sendEnquiryReply } from "./mail";

const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  responseJson(data, status, { "Cache-Control": "private, no-store", Pragma: "no-cache", ...headers });

/**
 * /api/admin/* — the admin dashboard's API. Every route but login needs a session cookie;
 * settings, service pages and the activity log also need the admin role (editors only manage blog posts).
 * Content is saved to the database the website renders from, so saves are live immediately.
 */

/** Largest request body for an admin route: saves carry compressed images. */
export const adminBodyLimit = (path: string) =>
  path === "/api/admin/save" || path === "/api/admin/settings" || path === "/api/admin/service-page" ? 16 * 1024 * 1024 : path === "/api/admin/enquiry" || path === "/api/admin/enquiry/reply" ? 64 * 1024 : 20_000;

const ROUTES: Record<string, { methods: ("GET" | "POST")[]; role?: Role }> = {
  "/login": { methods: ["POST"] },
  "/logout": { methods: ["POST"] },
  "/me": { methods: ["GET"] },
  "/posts": { methods: ["GET"] },
  "/post": { methods: ["GET"] },
  "/save": { methods: ["POST"] },
  "/delete": { methods: ["POST"] },
  "/settings": { methods: ["GET", "POST"], role: "admin" },
  "/service-pages": { methods: ["GET"], role: "admin" },
  "/service-page": { methods: ["GET", "POST"], role: "admin" },
  "/activity": { methods: ["GET"], role: "admin" },
  "/enquiries": { methods: ["GET"], role: "admin" },
  "/enquiry": { methods: ["GET", "POST"], role: "admin" },
  "/enquiries/export.csv": { methods: ["GET"], role: "admin" },
  "/enquiries/bulk": { methods: ["POST"], role: "admin" },
  "/enquiry/reply": { methods: ["POST"], role: "admin" },
  "/google-ads": { methods: ["GET", "POST"], role: "admin" },
  "/push": { methods: ["GET", "POST"], role: "admin" },
};

const UPLOAD_PATH_RE = new RegExp(`^/images/(?:${UPLOAD_DIRS.join("|")})/[a-z0-9][a-z0-9-]{0,99}\\.(webp|jpg|jpeg|png)$`);
const MAX_IMAGES = 24;
const MAX_IMAGE_BASE64 = 4_200_000; // ≈3 MB decoded
const SHA_RE = /^[0-9a-f]{40}$/;

// Sign-in attempts: 10 per IP, and 10 failures per username (against password guessing spread over many IPs).
const ipAttempts = new Limiter(10, 15 * 60_000);
const userFailures = new Limiter(10, 15 * 60_000);

function ipv4(ip: string): number | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (!m) return null;
  const p = m.slice(1).map(Number);
  return p.some((x) => x > 255) ? null : ((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3];
}

/** ADMIN_ALLOWED_IPS: exact addresses or IPv4 ranges like 203.0.113.0/24. Empty allows everyone. */
function ipAllowed(env: Env, ip: string) {
  const rules = (env.ADMIN_ALLOWED_IPS || "").split(/[\s,]+/).filter(Boolean);
  if (!rules.length) return true;
  const bare = ip.replace(/^::ffff:/i, "");
  return rules.some((rule) => {
    const [base, bits] = rule.split("/");
    if (bits === undefined) return base === bare || base === ip;
    const a = ipv4(base);
    const b = ipv4(bare);
    const n = Number(bits);
    if (a === null || b === null || !Number.isInteger(n) || n < 0 || n > 32) return false;
    const mask = n === 0 ? 0 : (0xffffffff << (32 - n)) >>> 0;
    return ((a & mask) >>> 0) === ((b & mask) >>> 0);
  });
}

/** Detects the real image type from its first bytes, so a renamed HTML/SVG file cannot be stored. */
function imageType(base64: string): "png" | "jpg" | "webp" | null {
  let head: Uint8Array;
  try {
    head = Uint8Array.from(atob(base64.slice(0, 24)), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
  const ascii = (from: number, to: number) => String.fromCharCode(...head.slice(from, to));
  if (head[0] === 0x89 && ascii(1, 4) === "PNG") return "png";
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return "jpg";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "webp";
  return null;
}

/** New images sent with a save. Blog and service page saves may only write their own folder; existing shared references are unaffected. */
function readImages(raw: unknown, referenced: (path: string) => boolean, scope: UploadScope): Upload[] | string {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > MAX_IMAGES) return `Attach at most ${MAX_IMAGES} new images per save.`;
  const out: Upload[] = [];
  for (const item of raw) {
    const path = typeof item?.path === "string" ? item.path : "";
    const data = typeof item?.data === "string" ? item.data : "";
    if (!inScope(scope, path)) return `These image uploads must use /images/${scope}/.`;
    const ext = UPLOAD_PATH_RE.exec(path)?.[1];
    if (!ext || !data || data.length > MAX_IMAGE_BASE64 || !/^[A-Za-z0-9+/]+=*$/.test(data)) return "An image is too large or invalid (JPG, PNG or WebP up to 3 MB).";
    const type = imageType(data);
    if (!type || (ext === "jpeg" ? "jpg" : ext) !== type) return "An uploaded file is not the image type its name says.";
    if (referenced(path) && !out.some((u) => u.path === path)) out.push({ path, base64: data });
  }
  return out;
}

function storeFailure(e: unknown) {
  if (e instanceof StoreError) return json({ error: e.message, problem: e.problem }, e.status);
  console.error("[admin] Content database request failed", e instanceof Error ? `${e.name}: ${e.message}` : e);
  return json({ error: "Could not read or save website content. Please try again." }, 503);
}

const str = (v: unknown) => (typeof v === "string" ? v : "");

export async function onAdminRequest({ request, env, ip, store: injectedStore, enquiryStore, adsFeed, push, replyPreview = false }: { request: Request; env: Env; ip: string; store?: AdminStore; enquiryStore?: EnquiryStore; adsFeed?: AdsFeed; push?: PushService; replyPreview?: boolean }): Promise<Response> {
  const url = new URL(request.url);
  const route = url.pathname.replace(/^\/api\/admin/, "").replace(/\/$/, "");
  const method = request.method;

  // Session cookies are SameSite=Strict; additionally refuse requests from other sites, including previews.
  const origin = request.headers.get("origin");
  if (origin ? !isAllowedOrigin(origin, { previews: false }) : method !== "GET") return json({ error: "Forbidden." }, 403);
  if (!ipAllowed(env, ip)) return json({ error: "The admin dashboard cannot be used from this network." }, 403);

  const spec = Object.hasOwn(ROUTES, route) ? ROUTES[route] : undefined;
  if (!spec) return json({ error: "Not found." }, 404);
  if (!spec.methods.includes(method as "GET" | "POST")) return json({ error: "Method not allowed." }, 405, { Allow: spec.methods.join(", ") });
  if (!adminConfigured(env)) return json({ error: "The admin dashboard is not set up on this server (ADMIN_USERS, ADMIN_SESSION_SECRET)." }, 503);

  let body: Record<string, unknown> = {};
  if (method === "POST") {
    if (!(request.headers.get("content-type") || "").startsWith("application/json")) return json({ error: "Expected JSON." }, 415);
    const parsed: unknown = await request.json().catch(() => null);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return json({ error: "Invalid request." }, 400);
    body = parsed as Record<string, unknown>;
  }

  if (route === "/login") {
    const tooMany = json({ error: "Too many sign-in attempts. Try again in 15 minutes." }, 429);
    if (ipAttempts.add(ip || "unknown") > 10) return tooMany;
    const username = str(body.username).trim().toLowerCase();
    const password = str(body.password);
    const code = str(body.code).replace(/\s/g, "");
    if (!username || !password || password.length > 200 || username.length > 32) return json({ error: "Enter your username and password." }, 400);
    if (userFailures.over(username)) return tooMany;
    const account = accounts(env).get(username);
    if (!(await verifyPassword(account?.hash, password)) || !account) {
      userFailures.add(username);
      return json({ error: "Wrong username or password." }, 401);
    }
    if (account.totp) {
      if (!code) return json({ error: "Enter the 6-digit code from your authenticator app.", needCode: true }, 401);
      if (!(await verifyTotp(account, code))) {
        userFailures.add(username);
        return json({ error: "That code is wrong or has expired. Enter the current code from your app.", needCode: true }, 401);
      }
    }
    return json({ user: { name: account.name, role: account.role } }, 200, { "Set-Cookie": await sessionCookie(env, account) });
  }
  if (route === "/logout") return json({ ok: true }, 200, { "Set-Cookie": clearedCookie });

  const user = await sessionUser(env, request);
  if (!user) return json({ error: "Your session has ended. Please sign in again." }, 401);
  if (spec.role === "admin" && user.role !== "admin") return json({ error: "Only administrators can do this." }, 403);
  const store = injectedStore ?? null;
  if (route === "/me") return json({ user, publishing: !!store, storage: store?.mode ?? null, enquiries: !!enquiryStore }, 200, { "Cache-Control": "no-store" });

  // New-lead notifications for this admin's phone or browser.
  if (route === "/push") {
    if (!push) return json({ error: "Lead alerts are not available on this server." }, 503);
    try {
      if (method === "GET") return json({ publicKey: await push.publicKey() });
      if (typeof body.remove === "string") await push.unsubscribe(body.remove);
      else await push.subscribe(user.name, body.subscription);
      return json({ ok: true });
    } catch (error) {
      if (error instanceof PushInputError) return json({ error: error.message }, 400);
      console.error("[admin] Lead alert settings could not be read or saved.");
      return json({ error: "Could not change lead alerts. Please try again." }, 503);
    }
  }

  // Leads from Google ads and the file Google Ads imports them from (lib/ads-feed.ts).
  if (route === "/google-ads") {
    if (!adsFeed) return json({ error: "The enquiry inbox is not configured on this server." }, 503);
    if (method === "POST" && typeof body.notQualified !== "boolean") return json({ error: "Invalid setting." }, 400);
    try {
      if (method === "POST") await adsFeed.sendNotQualified(body.notQualified as boolean);
      return json(await adsFeed.overview());
    } catch {
      console.error("[admin] The Google Ads leads or setting could not be read or saved.");
      return json({ error: "Could not read or save the Google Ads details. Please try again." }, 503);
    }
  }

  // Leads are private server data, available independently of website content storage.
  if (route === "/enquiries" || route === "/enquiry" || route === "/enquiries/export.csv" || route === "/enquiries/bulk" || route === "/enquiry/reply") {
    const reply = (data: unknown, status = 200) => json(data, status, { "Cache-Control": "private, no-store", Pragma: "no-cache" });
    if (!enquiryStore) return reply({ error: "The enquiry inbox is not configured on this server." }, 503);
    try {
      if (route === "/enquiries" || route === "/enquiries/export.csv") {
        const value = (key: string) => url.searchParams.get(key) || undefined;
        const query: EnquiryQuery = { q: value("q"), status: value("status") as EnquiryStatus | undefined, service: value("service"),
          from: value("from"), to: value("to"), sort: value("sort") as EnquiryQuery["sort"] };
        if (route === "/enquiries/export.csv") {
          const items = await enquiryStore.exportEnquiries({ ...query, ...(url.searchParams.has("ids") ? { ids: (value("ids") || "").split(",") } : {}) });
          return new Response(enquiriesCsv(items), { headers: {
            "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="jis-enquiries-${new Date().toISOString().slice(0, 10)}.csv"`,
            "Cache-Control": "private, no-store", Pragma: "no-cache", "X-Content-Type-Options": "nosniff",
          } });
        }
        const page = value("page") || "1", size = value("pageSize") || "50";
        if (!/^[1-9]\d*$/.test(page) || !/^(25|50|100)$/.test(size)) return reply({ error: "Invalid page or page size." }, 400);
        return reply(await enquiryStore.list({ ...query, page: Number(page), pageSize: Number(size) as 25 | 50 | 100 }));
      }
      if (route === "/enquiries/bulk") {
        if (!Array.isArray(body.items) || typeof body.status !== "string" || !ENQUIRY_STATUSES.includes(body.status as EnquiryStatus)) return reply({ error: "Invalid bulk update." }, 400);
        return reply(await enquiryStore.bulkUpdate(body.items as { id: string; updatedAt: string }[], body.status as EnquiryStatus));
      }
      const replyDelivery = getReplyDelivery(env, replyPreview);
      if (route === "/enquiry/reply") {
        if (body.action === "send" && replyDelivery.mode !== "email")
          return reply({ error: replyDelivery.mode === "preview" ? "Sending replies is disabled in local preview. Save a draft or use your email app." : "Email replies are not configured. Save a draft or use your email app." }, 409);
        const prepared = await enquiryStore.prepareReply({ id: str(body.id), replyId: str(body.replyId), action: body.action as EnquiryReplyInput["action"],
          channel: body.channel as EnquiryReplyInput["channel"], subject: body.subject as string, message: body.message as string,
          ...(body.updatedAt !== undefined ? { updatedAt: str(body.updatedAt) } : {}), author: user.name });
        if (!prepared.send) return reply({ enquiry: prepared.enquiry, replyDelivery });
        // The durable reservation makes retries safe. Do not hold the filesystem queue over a provider request.
        const delivery = await sendEnquiryReply(env, { to: prepared.reply.to, subject: prepared.reply.subject, message: prepared.reply.message, replyId: prepared.reply.id });
        return reply({ enquiry: await enquiryStore.finishReply(prepared.enquiry.id, prepared.reply.id, delivery), replyDelivery });
      }
      if (method === "GET") return reply({ enquiry: await enquiryStore.get(url.searchParams.get("id") || ""), replyDelivery });
      if (typeof body.notes !== "string" || typeof body.status !== "string" || !ENQUIRY_STATUSES.includes(body.status as EnquiryStatus))
        return reply({ error: "Invalid enquiry update." }, 400);
      return reply({ enquiry: await enquiryStore.update({ id: str(body.id), status: body.status as EnquiryStatus, notes: body.notes, updatedAt: str(body.updatedAt) }) });
    } catch (error) {
      if (error instanceof EnquiryStoreError) return reply({ error: error.message }, error.status);
      console.error("[admin] Private enquiry storage failed.");
      return reply({ error: "Could not read or save enquiries. Please try again." }, 503);
    }
  }
  if (!store) return json({ error: "The content database is not available on this server. Check the API log." }, 503);

  try {
    if (route === "/posts") return json({ posts: await store.listPosts() });

    if (route === "/post") {
      const slug = url.searchParams.get("slug") || "";
      if (!SLUG_RE.test(slug)) return json({ error: "Invalid post." }, 400);
      return json(await store.getPost(slug));
    }

    if (route === "/save") {
      const isNew = body.isNew === true;
      const baseSha = str(body.baseSha);
      if (!isNew && !SHA_RE.test(baseSha)) return json({ error: "Invalid request." }, 400);
      const post = normalizePost((body.post && typeof body.post === "object" ? body.post : {}) as Record<string, unknown>);
      const problem = validatePost(post);
      if (problem) return json({ error: problem }, 400);
      const images = readImages(body.images, (p) => post.image === p || post.body.includes(p), "blog");
      if (typeof images === "string") return json({ error: images }, 400);
      const saved = await store.savePost({ post, text: serializePost(post), isNew, baseSha, images, user: user.name });
      return json({ ...saved, slug: post.slug });
    }

    if (route === "/delete") {
      const slug = str(body.slug);
      const baseSha = str(body.baseSha);
      if (!SLUG_RE.test(slug) || !SHA_RE.test(baseSha)) return json({ error: "Invalid request." }, 400);
      return json(await store.deletePost(slug, baseSha, user.name));
    }

    if (route === "/settings" && method === "GET") {
      const file = await store.getFile(SETTINGS_PATH);
      if (!file) return json({ error: "The site settings are missing from the content database." }, 404);
      let raw: unknown;
      try {
        raw = JSON.parse(file.text);
      } catch {
        return json({ error: "The saved site settings are not valid JSON." }, 500);
      }
      const checked = checkSettings(raw);
      // An invalid file (edited by hand) still loads, with the problem shown so it can be fixed here.
      return json({ settings: "settings" in checked ? checked.settings : raw, sha: file.sha, problem: "problem" in checked ? checked.problem : undefined });
    }

    if (route === "/settings") {
      const baseSha = str(body.baseSha);
      if (!SHA_RE.test(baseSha)) return json({ error: "Invalid request." }, 400);
      const checked = checkSettings(body.settings);
      if ("problem" in checked) return json({ error: checked.problem.message, problem: checked.problem }, 400);
      const settings = checked.settings;
      const used = new Set(settingsImages(settings));
      const images = readImages(body.images, (p) => used.has(p), "settings");
      if (typeof images === "string") return json({ error: images }, 400);

      // Name the changed sections in the activity log, and skip a save that would change nothing.
      const currentSettings = await store.getFile(SETTINGS_PATH);
      if (!currentSettings || currentSettings.sha !== baseSha)
        return json({ error: "Someone else saved these settings after you opened them. Reload to see their changes." }, 409);
      let before: Record<string, unknown> = {};
      try {
        before = JSON.parse(currentSettings.text);
      } catch (e) {
        if (!(e instanceof SyntaxError)) throw e;
      }
      const changed = SECTIONS.filter((s) => JSON.stringify(before[s.id]) !== JSON.stringify(settings[s.id])).map((s) => s.title);
      if (!changed.length && !images.length) return json({ unchanged: true, sha: baseSha, settings });
      const message = `settings: update ${changed.join(", ") || "images"} (${user.name} via admin)`;
      const saved = await store.saveFile({ path: SETTINGS_PATH, text: serializeSettings(settings), baseSha, images, message, user: user.name });
      return json({ ...saved, settings });
    }

    if (route === "/service-pages") return json({ pages: await store.listServicePages() });

    if (route === "/service-page" && method === "GET") return json(await store.getServicePage(url.searchParams.get("path") || ""));

    if (route === "/service-page") {
      const baseSha = str(body.baseSha);
      const record = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
      const content = record(body.content);
      const seo = record(body.seo);
      if (!SHA_RE.test(baseSha) || !content || !seo) return json({ error: "Invalid request." }, 400);
      const texts = JSON.stringify(content);
      const images = readImages(body.images, (p) => texts.includes(JSON.stringify(p)), "services");
      if (typeof images === "string") return json({ error: images }, 400);
      const replaceCitySeo = (["title", "description"] as const).filter((key) => Array.isArray(body.replaceCitySeo) && body.replaceCitySeo.includes(key));
      return json(await store.saveServicePage({ path: str(body.path), content, seo, replaceCitySeo, baseSha, images, user: user.name }));
    }

    // "/activity": recent content changes, newest first.
    return json({ activity: await store.listActivity() });
  } catch (e) {
    return storeFailure(e);
  }
}
