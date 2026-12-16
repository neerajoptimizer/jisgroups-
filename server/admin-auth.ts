import type { Env } from "./env";

/**
 * Admin dashboard sign-in. Accounts are listed in ADMIN_USERS as `username:role:hash[:secret]`
 * entries made with `npm run admin:user`:
 *   - role is `admin` (everything) or `editor` (blog posts only);
 *   - hash is a PBKDF2-SHA256 password hash;
 *   - secret (optional) is a base32 authenticator-app key that turns on two-step sign-in.
 * A signed-in user holds a stateless HMAC-signed session cookie that is checked against ADMIN_USERS
 * on every request: removing a user, changing their role, password or 2FA key ends their sessions,
 * and changing ADMIN_SESSION_SECRET ends everyone's. Uses Web Crypto only.
 */

export const HASH_PREFIX = "pbkdf2_sha256";
export const HASH_ITERATIONS = 600_000;
const SESSION_TTL = 12 * 60 * 60; // seconds
const COOKIE = "jis_admin";
const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{0,31}$/;

export type Role = "admin" | "editor";
export type Account = { name: string; role: Role; hash: string; totp: Uint8Array | null };
export type SessionUser = { name: string; role: Role };

const enc = new TextEncoder();

export const b64url = (bytes: Uint8Array) => {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

function fromB64url(s: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) return null;
  try {
    const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

function sameBytes(a: Uint8Array, b: Uint8Array) {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Decode(text: string): Uint8Array | null {
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const c of text.toUpperCase().replace(/=+$/, "")) {
    const i = BASE32.indexOf(c);
    if (i < 0) return null;
    value = ((value << 5) | i) & 0xffff;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

/** username → account, from ADMIN_USERS. Malformed entries are ignored (an unreadable 2FA key disables the account). */
export function accounts(env: Env): Map<string, Account> {
  const map = new Map<string, Account>();
  for (const entry of (env.ADMIN_USERS || "").split(/[\s,]+/)) {
    const [name, role, hash, secret, ...rest] = entry.split(":");
    if (rest.length || !USERNAME_RE.test(name || "") || (role !== "admin" && role !== "editor") || !hash?.startsWith(`${HASH_PREFIX}.`)) continue;
    const totp = secret ? base32Decode(secret) : null;
    if (secret && (!totp || totp.length < 10)) continue;
    map.set(name, { name, role, hash, totp });
  }
  return map;
}

export const adminConfigured = (env: Env) => accounts(env).size > 0 && (env.ADMIN_SESSION_SECRET || "").length >= 32;

async function pbkdf2(password: string, salt: Uint8Array, iterations: number) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations }, key, 256));
}

export async function hashPassword(password: string, iterations = HASH_ITERATIONS) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `${HASH_PREFIX}.${iterations}.${b64url(salt)}.${b64url(await pbkdf2(password, salt, iterations))}`;
}

/** Fixed decoy so unknown usernames cost the same time as wrong passwords. */
const DECOY = { salt: new Uint8Array(16), hash: new Uint8Array(32), iterations: HASH_ITERATIONS };

export async function verifyPassword(stored: string | undefined, password: string): Promise<boolean> {
  const [prefix, iter, salt, hash] = (stored || "").split(".");
  const iterations = Number(iter);
  const s = fromB64url(salt || "");
  const h = fromB64url(hash || "");
  const ok = prefix === HASH_PREFIX && Number.isInteger(iterations) && iterations >= 100_000 && iterations <= 5_000_000 && s?.length && h?.length === 32;
  const derived = await pbkdf2(password, ok ? s! : DECOY.salt, ok ? iterations : DECOY.iterations);
  return sameBytes(derived, ok ? h! : DECOY.hash) && !!ok;
}

// ---- Two-step sign-in: time-based one-time codes (RFC 6238, as in Google Authenticator) ----

async function totpCode(secret: Uint8Array, step: number) {
  const msg = new Uint8Array(8);
  for (let i = 7, x = step; i >= 0; i--, x = Math.floor(x / 256)) msg[i] = x & 0xff;
  const key = await crypto.subtle.importKey("raw", secret as BufferSource, { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const h = new Uint8Array(await crypto.subtle.sign("HMAC", key, msg));
  const o = h[19] & 0x0f;
  const n = (((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1_000_000;
  return String(n).padStart(6, "0");
}

// The last accepted time step per user: a code cannot be used twice.
const usedSteps = new Map<string, number>();

/** Accepts the current code or its neighbours (±30 s of clock drift), each at most once. */
export async function verifyTotp(account: Account, code: string): Promise<boolean> {
  if (!account.totp || !/^\d{6}$/.test(code)) return false;
  const now = Math.floor(Date.now() / 30_000);
  for (const step of [now - 1, now, now + 1]) {
    if (step <= (usedSteps.get(account.name) ?? -1)) continue;
    if (sameBytes(enc.encode(await totpCode(account.totp, step)), enc.encode(code))) {
      // Another verification may have consumed this step while the HMAC was pending.
      // Recheck and consume together, without an await between them.
      if (step <= (usedSteps.get(account.name) ?? -1)) return false;
      usedSteps.set(account.name, step);
      return true;
    }
  }
  return false;
}

// ---- Sessions ----

async function hmac(env: Env, data: string) {
  const key = await crypto.subtle.importKey("raw", enc.encode(env.ADMIN_SESSION_SECRET!), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}

/** Changes whenever the account's role, password or 2FA key changes, ending its older sessions. */
const accountVersion = async (env: Env, a: Account) => b64url((await hmac(env, `v1|${a.name}|${a.role}|${a.hash}|${a.totp ? b64url(a.totp) : ""}`)).slice(0, 12));

export async function sessionCookie(env: Env, account: Account) {
  const payload = b64url(enc.encode(JSON.stringify({ u: account.name, v: await accountVersion(env, account), e: Math.floor(Date.now() / 1000) + SESSION_TTL })));
  const token = `${payload}.${b64url(await hmac(env, payload))}`;
  return `${COOKIE}=${token}; Path=/api/admin; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_TTL}`;
}

export const clearedCookie = `${COOKIE}=; Path=/api/admin; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;

/** The signed-in user, or null. */
export async function sessionUser(env: Env, request: Request): Promise<SessionUser | null> {
  if (!adminConfigured(env)) return null;
  const cookie = (request.headers.get("cookie") || "").split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`));
  const [payload, mac] = (cookie?.slice(COOKIE.length + 1) || "").split(".");
  const given = fromB64url(mac || "");
  if (!payload || !given || !sameBytes(given, await hmac(env, payload))) return null;
  try {
    const { u, v, e } = JSON.parse(new TextDecoder().decode(fromB64url(payload)!)) as { u?: unknown; v?: unknown; e?: unknown };
    if (typeof u !== "string" || typeof e !== "number" || e < Date.now() / 1000) return null;
    const account = accounts(env).get(u);
    if (!account || v !== (await accountVersion(env, account))) return null;
    return { name: account.name, role: account.role };
  } catch {
    return null;
  }
}
