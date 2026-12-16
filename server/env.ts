/** Variables and secrets configured on the Cloudflare Pages project. */
export type Env = {
  RECAPTCHA_SITE_KEY?: string;
  RECAPTCHA_SECRET_KEY?: string;
  CAPTCHA_SECRET?: string;
  /** Where enquiries are delivered (defaults to the site's Gmail address). */
  ENQUIRY_TO_EMAIL?: string;
  /** Sender for API-sent emails, e.g. "JIS Group <noreply@jisgroup.in>" (must be verified with the provider). */
  EMAIL_FROM?: string;
  /** Business mailbox receiving customers' responses to replies sent by an administrator. */
  ADMIN_REPLY_TO?: string;
  BREVO_API_KEY?: string;
  RESEND_API_KEY?: string;
  FORMSUBMIT_DISABLED?: string;
  ENQUIRY_WEBHOOK_URL?: string;
  /** Days an open enquiry blocks a new one from the same phone number or email (default 30; 0 accepts repeats). */
  ENQUIRY_REPEAT_DAYS?: string;
  /** Admin dashboard accounts: comma-separated `username:role:hash[:2fa-secret]` entries made with `npm run admin:user`. */
  ADMIN_USERS?: string;
  /** Signs admin sessions; at least 32 random characters. Changing it signs everyone out. */
  ADMIN_SESSION_SECRET?: string;
  /** Optional: only these IPs / IPv4 ranges (e.g. "203.0.113.7, 198.51.100.0/24") may use the admin API. */
  ADMIN_ALLOWED_IPS?: string;
  /** Fine-grained GitHub token with "Contents: read and write" on the site repository only. */
  ADMIN_GITHUB_TOKEN?: string;
  /** owner/name of the site repository, e.g. neerajoptimizer/jisgroups- */
  ADMIN_GITHUB_REPO?: string;
  /** Branch that deploys the website (default main). */
  ADMIN_GITHUB_BRANCH?: string;
  /** GitHub REST API base URL (default https://api.github.com); tests point it at a fake. */
  ADMIN_GITHUB_API?: string;
};

/** The subset of the Pages Functions context these handlers use. */
export type Ctx = { request: Request; env: Env };

export const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", ...headers } });

const ALLOWED_HOSTS = new Set(["www.jisgroup.in", "jisgroup.in", "localhost:3000", "localhost:3100", "localhost:8788"]);

/**
 * True for requests sent by this website: production or local dev, plus Cloudflare Pages previews
 * unless `previews` is false (the admin API only accepts the site itself).
 */
export function isAllowedOrigin(origin: string, { previews = true } = {}): boolean {
  let host = "";
  try {
    host = new URL(origin).host;
  } catch {}
  return ALLOWED_HOSTS.has(host) || (previews && host.endsWith(".pages.dev"));
}
