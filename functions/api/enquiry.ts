import { isAllowedOrigin, json, type Ctx } from "../../server/env";
import { deliverEnquiry, type Data } from "../../server/mail";

// Existing short forms and six-field business quote forms share this endpoint.
// No captcha: spam is held off by the origin check, the honeypot and the per-IP rate limit.
const REQUIRED = ["name", "phone", "city"] as const;
const BUSINESS_REQUIRED = ["company", "email", "staffRequired"] as const;
const STAFF_OPTIONS = new Set(["1-5", "6-10", "11-25", "26-50", "51+"]);
const FIELDS = [...REQUIRED, ...BUSINESS_REQUIRED, "service", "message", "source", "page", "formType"] as const;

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

export const onRequestPost = async ({ request, env }: Ctx) => {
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

  const results = await Promise.allSettled(deliveries);
  const delivered = results.some((r) => r.status === "fulfilled" && r.value !== false);
  if (!delivered) {
    console.error("[enquiry] delivery failed", results);
    return json({ error: "We couldn't send your enquiry. Please call +91 72101 06050." }, 502);
  }

  return json({ ok: true });
};
