import type { Env } from "./env";

/**
 * Form captcha. Uses Google reCAPTCHA v2 ("I'm not a robot" checkbox) when RECAPTCHA_SITE_KEY and
 * RECAPTCHA_SECRET_KEY are set; otherwise a self-hosted arithmetic challenge whose answer never reaches
 * the browser — only an HMAC-signed, expiring token (CAPTCHA_SECRET). Uses Web Crypto only.
 */
export const recaptchaSiteKey = (env: Env) => (env.RECAPTCHA_SECRET_KEY && env.RECAPTCHA_SITE_KEY) || "";

const TTL_MS = 15 * 60_000;
const enc = new TextEncoder();

async function sign(env: Env, s: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(env.CAPTCHA_SECRET || "jis-group-captcha-fallback-secret"),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(s)));
  return btoa(String.fromCharCode(...mac)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const randomId = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(8)))).replace(/[+/=]/g, "");

export async function createCaptcha(env: Env) {
  const siteKey = recaptchaSiteKey(env);
  if (siteKey) return { provider: "recaptcha" as const, siteKey };
  const a = 2 + Math.floor(Math.random() * 9);
  const b = 1 + Math.floor(Math.random() * 9);
  const plus = Math.random() < 0.7 || a <= b;
  const answer = plus ? a + b : a - b;
  const payload = `${Date.now() + TTL_MS}.${randomId()}`;
  return { provider: "math" as const, question: `What is ${a} ${plus ? "+" : "−"} ${b}?`, token: `${payload}.${await sign(env, `${answer}.${payload}`)}` };
}

async function verifyMath(env: Env, token: unknown, answer: unknown) {
  if (typeof token !== "string" || (typeof answer !== "string" && typeof answer !== "number")) return false;
  const parts = token.split(".");
  if (parts.length !== 3 || Number(parts[0]) < Date.now()) return false;
  const given = String(answer).trim();
  if (!/^-?\d{1,3}$/.test(given)) return false;
  return (await sign(env, `${Number(given)}.${parts[0]}.${parts[1]}`)) === parts[2];
}

async function verifyRecaptcha(env: Env, token: unknown, ip: string) {
  if (typeof token !== "string" || !token || token.length > 4000) return false;
  const params = new URLSearchParams({ secret: env.RECAPTCHA_SECRET_KEY!, response: token });
  if (ip) params.set("remoteip", ip);
  try {
    const res = await fetch("https://www.google.com/recaptcha/api/siteverify", { method: "POST", body: params });
    const j = (await res.json()) as { success?: boolean; "error-codes"?: string[] };
    if (!j.success) console.warn("[captcha] reCAPTCHA rejected", j["error-codes"]);
    return j.success === true;
  } catch (err) {
    console.error("[captcha] reCAPTCHA verification failed", err);
    return false;
  }
}

export function verifyCaptcha(env: Env, token: unknown, answer: unknown, ip: string) {
  return recaptchaSiteKey(env) ? verifyRecaptcha(env, token, ip) : verifyMath(env, token, answer);
}
