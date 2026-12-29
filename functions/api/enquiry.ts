import { isAllowedOrigin, json, type Ctx, type Env } from "../../server/env";
import { deliverEnquiry, sendEnquiryConfirmation, type Data } from "../../server/mail";
import { ENQUIRY_ID_RE, EnquiryStoreError, type EnquiryData, type EnquiryStore } from "../../lib/enquiries";
import { DEFAULT_REPEAT_DAYS, enquiryContactKeys, repeatEnquiryMessage } from "../../lib/enquiry-contact";
import { adClick, adClickFromCookies, hasAdClick } from "../../lib/ad-click";
import { site } from "../../lib/site";

// Existing short forms and six-field business quote forms share this endpoint.
// No captcha: spam is held off by the origin check, the honeypot and the per-IP rate limit.
const REQUIRED = ["name", "phone", "city"] as const;
const BUSINESS_REQUIRED = ["company", "email", "staffRequired"] as const;
const STAFF_OPTIONS = new Set(["1-5", "6-10", "11-25", "26-50", "51+"]);
const FIELDS = [...REQUIRED, ...BUSINESS_REQUIRED, "service", "message", "source", "page", "formType"] as const;
const DAY_MS = 24 * 60 * 60_000;

const clean = (v: unknown, max = 2000) => (typeof v === "string" ? v.trim().slice(0, max) : "");

// Small per-isolate rate limit (the Cloudflare firewall rate-limits at the edge as well).
const hits = new Map<string, { n: number; t: number }>();
function limited(ip: string) {
  const now = Date.now();
  const h = hits.get(ip);
  if (!h || now - h.t > 10 * 60_000) {
    hits.set(ip, { n: 1, t: now });
    return false;
  }
  return ++h.n > 8;
}

/** One open request per person: ENQUIRY_REPEAT_DAYS days (default 30), or 0 to accept repeats. */
function repeatWindowMs(env: Env) {
  const raw = env.ENQUIRY_REPEAT_DAYS?.trim();
  const days = raw ? Number(raw) : DEFAULT_REPEAT_DAYS;
  return (Number.isFinite(days) && days >= 0 && days <= 365 ? days : DEFAULT_REPEAT_DAYS) * DAY_MS;
}

// Without the private inbox (Cloudflare Pages), people whose requests were delivered are remembered
// in memory for a day instead. Best effort: every instance has its own memory.
const senders = new Map<string, number>();
function knownSender(key: string) {
  const now = Date.now();
  for (const [k, at] of senders) {
    if (now - at < DAY_MS) break; // oldest first
    senders.delete(k);
  }
  return senders.has(key);
}
function rememberSenders(keys: string[]) {
  const now = Date.now();
  for (const key of keys) {
    senders.delete(key); // re-inserted, so the map stays in time order
    senders.set(key, now);
  }
  while (senders.size > 5000) senders.delete(senders.keys().next().value!);
}

const alreadyReceived = () => json({ error: repeatEnquiryMessage(site.phone), duplicate: true }, 409);

export const onRequestPost = async ({ request, env, enquiryStore, storageOnly = false, onNewLead }: Ctx & { enquiryStore?: EnquiryStore; onNewLead?: (id: string, data: Data) => void; storageOnly?: boolean }) => {
  // Only accept submissions made from this website, and reject oversized payloads.
  const origin = request.headers.get("origin");
  if (origin && !isAllowedOrigin(origin)) return json({ error: "Forbidden." }, 403);
  if (Number(request.headers.get("content-length") || 0) > 20_000) return json({ error: "Request too large." }, 413);

  let body: Record<string, unknown>;
  try {
    body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "Invalid request." }, 400);
  } catch {
    return json({ error: "Invalid request." }, 400);
  }

  // Honeypot — silently accept bot submissions without delivering them.
  if (clean(body.website)) return json({ ok: true });

  const ip = request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "";
  if (limited(ip || "unknown")) return json({ error: "Too many requests. Please call us directly." }, 429);

  const data: Data = {};
  for (const f of FIELDS) data[f] = clean(body[f], f === "message" ? 2000 : 200);

  if (REQUIRED.some((f) => !data[f])) return json({ error: "Please fill in all required fields." }, 400);
  if (data.formType === "business-quote" && BUSINESS_REQUIRED.some((f) => !data[f]))
    return json({ error: "Please fill in all required fields." }, 400);
  if (!/^[0-9+\-\s()]{8,16}$/.test(data.phone || "")) return json({ error: "Please enter a valid phone number." }, 400);
  if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email))
    return json({ error: "Please enter a valid work email." }, 400);
  if (data.staffRequired && !STAFF_OPTIONS.has(data.staffRequired))
    return json({ error: "Please select the number of staff required." }, 400);

  const submissionId = body.submissionId;
  if (submissionId !== undefined && (typeof submissionId !== "string" || !ENQUIRY_ID_RE.test(submissionId)))
    return json({ error: "Invalid submission ID. Please reload the form and try again." }, 400);

  // The same person (phone number or email) cannot open a second request while one is open.
  const repeatMs = repeatWindowMs(env);
  const contacts = repeatMs ? enquiryContactKeys(data) : [];
  if (!enquiryStore && contacts.length) {
    // A retry of a request this instance has already delivered succeeds again, without a second email.
    if (submissionId && knownSender(`id:${submissionId}`)) return json({ ok: true });
    if (contacts.some((key) => knownSender(key))) return alreadyReceived();
  }

  // The ad click that brought this person: the form sends it from the page the ad opened; on later
  // pages, and for any form that does not send it, it comes from the cookie set there (proxy.ts).
  const sentClick = adClick((key) => body[key]);
  const click = hasAdClick(sentClick) ? sentClick : adClickFromCookies(request.headers.get("cookie"));

  // A successful response means the lead is durably received, even if a notification provider is unavailable.
  let storedId: string | undefined;
  if (enquiryStore) {
    try {
      const saved = await enquiryStore.receive(data as EnquiryData, submissionId, storageOnly ? "disabled" : "pending", { repeatWindowMs: repeatMs, click });
      if (saved.duplicate) return alreadyReceived();
      storedId = saved.enquiry.id;
      if (!saved.created) return json({ ok: true });
      onNewLead?.(storedId, data);
    } catch (error) {
      if (error instanceof EnquiryStoreError && (error.status === 400 || error.status === 409)) return json({ error: error.message }, error.status);
      console.error("[enquiry] Private storage failed.");
      return json({ error: `We couldn't save your enquiry. Please try again or call ${site.phone}.` }, 503);
    }
  }
  if (storageOnly) return storedId ? json({ ok: true }) : json({ error: "Enquiry storage is unavailable. Please try again later." }, 503);

  const deliveries: Promise<unknown>[] = [deliverEnquiry(env, data)];
  // Optional extra channel: forward the enquiry as JSON (Google Sheets, Zapier, CRM).
  if (env.ENQUIRY_WEBHOOK_URL)
    deliveries.push(
      fetch(env.ENQUIRY_WEBHOOK_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...data, receivedAt: new Date().toISOString() }),
      }).then((r) => {
        if (!r.ok) throw new Error(`webhook ${r.status}`);
      }),
    );

  // The visitor's thank-you email goes only once the enquiry is accepted: saved in the inbox, or
  // (without one) delivered to the business. It never decides the response.
  const confirmation = storedId ? sendEnquiryConfirmation(env, data) : null;

  const results = await Promise.allSettled(deliveries);
  const delivered = results.some((r) => r.status === "fulfilled" && r.value !== false);
  if (enquiryStore && storedId) {
    try { await enquiryStore.setNotification(storedId, delivered ? "sent" : "failed"); }
    catch { console.error("[enquiry] Notification status could not be saved."); }
    await confirmation;
    return json({ ok: true });
  }
  if (!delivered) {
    console.error("[enquiry] Delivery failed.");
    return json({ error: `We couldn't send your enquiry. Please call ${site.phone}.` }, 502);
  }

  // Remembered only once delivered, so a failed attempt never blocks the person from trying again.
  if (contacts.length) rememberSenders(submissionId ? [...contacts, `id:${submissionId}`] : contacts);
  await sendEnquiryConfirmation(env, data);
  return json({ ok: true });
};
