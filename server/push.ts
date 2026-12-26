import { createCipheriv, createECDH, createPrivateKey, ECDH, generateKeyPairSync, hkdfSync, randomBytes, sign } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";

/**
 * New-lead notifications for the admin's phones and browsers: standard Web Push (RFC 8030, 8291, 8292)
 * with Node's own crypto, because a release ships the API without node_modules. The server's key and
 * the devices are kept in one private file, created on first use.
 */
export type PushMessage = { title: string; body: string; url: string; tag: string };
export interface PushService {
  publicKey(): Promise<string>;
  subscribe(user: string, input: unknown): Promise<void>;
  unsubscribe(endpoint: string): Promise<void>;
  notify(message: PushMessage): Promise<void>;
}
export class PushInputError extends Error {}

type Device = { endpoint: string; p256dh: string; auth: string; user: string };
type State = { key: JsonWebKey; devices: Device[] };

const MAX_DEVICES = 50;
// Only the browsers' own push services: a signed-in admin must not make the server call other addresses.
const PUSH_HOST = /^(fcm\.googleapis\.com|jmt17\.google\.com|([a-z0-9-]+\.)*(push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com))$/;
const b64 = (value: Buffer | string) => Buffer.from(value).toString("base64url");
const raw = (value: string) => Buffer.from(value, "base64url");
const rawPublicKey = (key: JsonWebKey) => Buffer.concat([Buffer.from([4]), raw(key.x!), raw(key.y!)]);

function deviceOf(user: string, input: unknown): Device {
  const { endpoint, keys } = (input ?? {}) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  try {
    if (typeof endpoint !== "string" || endpoint.length > 1000 || typeof keys?.p256dh !== "string" || typeof keys.auth !== "string") throw 0;
    const url = new URL(endpoint);
    if (url.protocol !== "https:" || url.port || url.username || !PUSH_HOST.test(url.hostname)) throw 0;
    if (raw(keys.p256dh).length !== 65 || raw(keys.auth).length !== 16) throw 0;
    ECDH.convertKey(raw(keys.p256dh), "prime256v1"); // throws unless it is a point on the curve
    return { endpoint: url.href, p256dh: keys.p256dh, auth: keys.auth, user };
  } catch {
    throw new PushInputError("This browser's notification details are not valid.");
  }
}

/** Encrypts for one device (RFC 8291, aes128gcm): the push service cannot read the message. */
function encrypt(device: Device, text: string) {
  const ecdh = createECDH("prime256v1");
  const ours = ecdh.generateKeys(), theirs = raw(device.p256dh), salt = randomBytes(16);
  const derive = (secret: Buffer, salted: Buffer, info: Buffer | string, length: number) => Buffer.from(hkdfSync("sha256", secret, salted, info, length));
  const secret = derive(ecdh.computeSecret(theirs), raw(device.auth), Buffer.concat([Buffer.from("WebPush: info\0"), theirs, ours]), 32);
  const cipher = createCipheriv("aes-128-gcm", derive(secret, salt, "Content-Encoding: aes128gcm\0", 16), derive(secret, salt, "Content-Encoding: nonce\0", 12));
  const header = Buffer.from([0, 0, 16, 0, ours.length]); // record size 4096, then the key's length
  return Buffer.concat([salt, header, ours, cipher.update(text), cipher.update(Buffer.from([2])), cipher.final(), cipher.getAuthTag()]);
}

function authorization(key: JsonWebKey, endpoint: string, subject: string) {
  const claims = { aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60, sub: subject };
  const token = `${b64(JSON.stringify({ typ: "JWT", alg: "ES256" }))}.${b64(JSON.stringify(claims))}`;
  const signature = sign("sha256", Buffer.from(token), { key: createPrivateKey({ key, format: "jwk" }), dsaEncoding: "ieee-p1363" });
  return `vapid t=${token}.${b64(signature)}, k=${b64(rawPublicKey(key))}`;
}

/** `allowed`: whether a device's account may still see leads (checked at every send). */
export function createPushService(file: string, subject: string, allowed: (user: string) => boolean, retryMs = [5_000, 15_000]): PushService {
  let queue: Promise<unknown> = Promise.resolve();
  const serial = <T>(action: () => Promise<T>): Promise<T> => {
    const next = queue.then(action);
    queue = next.catch(() => undefined);
    return next;
  };

  async function save(state: State) {
    const temporary = `${file}.${randomBytes(6).toString("hex")}.tmp`;
    await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
    await fs.writeFile(temporary, JSON.stringify(state), { mode: 0o600, flag: "wx" });
    await fs.rename(temporary, file);
  }
  async function load(): Promise<State> {
    try {
      return JSON.parse(await fs.readFile(file, "utf8")) as State;
    } catch (error) {
      // Any other problem must not replace the key: every device would stop receiving notifications.
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    const state: State = { key: generateKeyPairSync("ec", { namedCurve: "prime256v1" }).privateKey.export({ format: "jwk" }), devices: [] };
    await save(state);
    return state;
  }
  const remove = (gone: string[]) => serial(async () => {
    const state = await load();
    await save({ ...state, devices: state.devices.filter((device) => !gone.includes(device.endpoint)) });
  });

  async function send(key: JsonWebKey, devices: Device[], message: PushMessage) {
    const gone: string[] = [];
    await Promise.all(devices.map(async (device) => {
      let problem = "";
      // Google sometimes answers 410 for a device it registered moments ago, then accepts the same message.
      for (const wait of [0, ...retryMs]) {
        if (wait) await new Promise((done) => setTimeout(done, wait));
        try {
          const response = await fetch(device.endpoint, {
            method: "POST",
            redirect: "error",
            headers: { Authorization: authorization(key, device.endpoint, subject), "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "86400", Urgency: "high" },
            body: encrypt(device, JSON.stringify(message)),
          });
          if (response.ok) return;
          problem = String(response.status);
        } catch {
          problem = "no answer";
        }
      }
      if (problem === "404" || problem === "410") gone.push(device.endpoint);
      else console.error(`[push] A notification could not be sent (${problem}).`);
    }));
    if (gone.length) await remove(gone);
  }

  return {
    publicKey: () => serial(async () => b64(rawPublicKey((await load()).key))),
    async subscribe(user, input) {
      const device = deviceOf(user, input);
      const { key, known } = await serial(async () => {
        const state = await load();
        const others = state.devices.filter((item) => item.endpoint !== device.endpoint);
        await save({ ...state, devices: [...others, device].slice(-MAX_DEVICES) });
        return { key: state.key, known: others.length < state.devices.length };
      });
      // In the background: retries must not keep the admin waiting.
      if (!known) send(key, [device], { title: "Lead alerts are on", body: "New enquiries will appear here.", url: "/admin#/enquiries", tag: "alerts-on" }).catch(() => console.error("[push] A device could not be updated."));
    },
    unsubscribe: (endpoint) => remove([endpoint]),
    async notify(message) {
      const state = await serial(load);
      await send(state.key, state.devices.filter((device) => allowed(device.user)), message);
    },
  };
}
