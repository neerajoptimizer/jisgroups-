import { site } from "../lib/site";
import type { Env } from "./env";

/**
 * Enquiry emails over HTTP APIs (Cloudflare Workers cannot use SMTP libraries).
 * Provider order: Brevo (BREVO_API_KEY) → Resend (RESEND_API_KEY) → FormSubmit (no account needed;
 * one-time "Activate Form" click in the inbox).
 */
export type Data = Partial<Record<string, string>>;

export const ownerInbox = (env: Env) =>
  env.ENQUIRY_TO_EMAIL || site.emails.find((e) => e.endsWith("@gmail.com")) || site.emails[0];

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const LABELS: Record<string, string> = {
  company: "Company name",
  name: "Name",
  phone: "Phone",
  email: "Work email",
  city: "City / Location",
  staffRequired: "Staff required",
  service: "Service",
  message: "Message",
  source: "Form source",
  page: "Submitted from",
};

const subjectOf = (d: Data) => `New enquiry${d.service ? `: ${d.service}` : ""} — ${d.name} (${d.city})`;

function layout(title: string, body: string) {
  return `<!doctype html><html><body style="margin:0;background:#f6f6f7;font-family:Arial,Helvetica,sans-serif;color:#33333a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f6f7;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden">
<tr><td style="background:#16161a;padding:20px 28px">
<img src="${site.url}/images/logo.png" width="44" height="44" alt="JIS" style="vertical-align:middle;border-radius:8px;background:#fff">
<span style="color:#fff;font-size:20px;font-weight:bold;vertical-align:middle;margin-left:10px">${esc(site.name)}</span></td></tr>
<tr><td style="height:4px;background:#d91414"></td></tr>
<tr><td style="padding:28px">
<h1 style="margin:0 0 16px;font-size:22px;color:#16161a">${esc(title)}</h1>
${body}
</td></tr>
<tr><td style="background:#f6f6f7;padding:18px 28px;font-size:12px;color:#6b6b74;line-height:1.6">
<strong style="color:#33333a">${esc(site.legalName)}</strong><br>${esc(site.address.full)}<br>
Call / WhatsApp: <a href="${site.phoneHref}" style="color:#d91414">${site.phone}</a> · Head Office: <a href="${site.officePhoneHref}" style="color:#d91414">${site.officePhone}</a> · <a href="${site.url}" style="color:#d91414">${site.url.replace(/^https?:\/\//, "")}</a>
</td></tr></table></td></tr></table></body></html>`;
}

function table(rows: [string, string][]) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:14px">${rows
    .map(
      ([k, v]) =>
        `<tr><td style="padding:9px 12px;border:1px solid #ececee;background:#fafafa;width:38%;font-weight:bold;vertical-align:top">${esc(
          k,
        )}</td><td style="padding:9px 12px;border:1px solid #ececee;white-space:pre-wrap">${esc(v)}</td></tr>`,
    )
    .join("")}</table>`;
}

const rowsOf = (d: Data) => Object.entries(LABELS).filter(([k]) => d[k]).map(([k, label]) => [label, d[k]!] as [string, string]);


function ownerEmail(d: Data) {
  const subject = subjectOf(d);
  const heading = "New business enquiry";
  const html = layout(
    heading,
    `<p style="margin:0 0 16px;font-size:14px">Received ${new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST via the website.</p>
${table(rowsOf(d))}
<p style="margin:20px 0 0">
<a href="tel:${esc((d.phone || "").replace(/[^0-9+]/g, ""))}" style="display:inline-block;background:#d91414;color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:bold">Call ${esc(d.name || "")}</a>
</p>`,
  );
  return { subject, html, text: `${heading}\n\n${rowsOf(d).map(([k, v]) => `${k}: ${v}`).join("\n")}` };
}

type Mail = { to: string; subject: string; html: string; text: string; replyTo?: string };

function parseFrom(env: Env) {
  const raw = env.EMAIL_FROM || `${site.name} <${ownerInbox(env)}>`;
  const m = raw.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  return m ? { name: m[1].trim() || site.name, email: m[2].trim() } : { name: site.name, email: raw.trim() };
}

async function sendBrevo(env: Env, m: Mail) {
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": env.BREVO_API_KEY!, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      sender: parseFrom(env),
      to: [{ email: m.to }],
      replyTo: m.replyTo ? { email: m.replyTo } : undefined,
      subject: m.subject,
      htmlContent: m.html,
      textContent: m.text,
    }),
  });
  if (!res.ok) throw new Error(`Brevo ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

async function sendResend(env: Env, m: Mail) {
  const f = parseFrom(env);
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: `${f.name} <${f.email}>`, to: [m.to], reply_to: m.replyTo, subject: m.subject, html: m.html, text: m.text }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

const apiProvider = (env: Env) => (env.BREVO_API_KEY ? sendBrevo : env.RESEND_API_KEY ? sendResend : null);

async function sendViaFormSubmit(env: Env, d: Data) {
  const payload: Record<string, string> = {
    _subject: subjectOf(d),
    _template: "table",
    _captcha: "false",
  };
  for (const [k, label] of Object.entries(LABELS)) if (d[k]) payload[label] = d[k]!;
  const res = await fetch(`https://formsubmit.co/ajax/${encodeURIComponent(ownerInbox(env))}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json", Origin: site.url, Referer: `${site.url}${d.page || "/"}` },
    body: JSON.stringify(payload),
  });
  const j = (await res.json().catch(() => ({}))) as { success?: string | boolean; message?: string };
  if (!res.ok || String(j.success) !== "true") throw new Error(`FormSubmit: ${j.message || res.status}`);
}

/** Deliver an enquiry to the business inbox. Returns false only when no channel is configured. */
export async function deliverEnquiry(env: Env, d: Data): Promise<boolean> {
  const send = apiProvider(env);
  if (send) {
    await send(env, { to: ownerInbox(env), ...ownerEmail(d) });
    return true;
  }
  if (env.FORMSUBMIT_DISABLED) return false;
  await sendViaFormSubmit(env, d).catch((err: Error) => {
    // Before the one-time activation click, don't show customers an error — log it instead.
    if (/activat/i.test(err.message)) return console.error("[enquiry] FormSubmit not activated yet", d);
    throw err;
  });
  return true;
}
