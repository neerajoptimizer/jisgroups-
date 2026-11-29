/** Variables and secrets configured on the Cloudflare Pages project. */
export type Env = {
  RECAPTCHA_SITE_KEY?: string;
  RECAPTCHA_SECRET_KEY?: string;
  CAPTCHA_SECRET?: string;
  /** Where enquiries are delivered (defaults to the site's Gmail address). */
  ENQUIRY_TO_EMAIL?: string;
  /** Sender for API-sent emails, e.g. "JIS Group <noreply@jisgroup.in>" (must be verified with the provider). */
  EMAIL_FROM?: string;
  BREVO_API_KEY?: string;
  RESEND_API_KEY?: string;
  FORMSUBMIT_DISABLED?: string;
  ENQUIRY_WEBHOOK_URL?: string;
};

/** The subset of the Pages Functions context these handlers use. */
export type Ctx = { request: Request; env: Env };

export const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", ...headers } });
