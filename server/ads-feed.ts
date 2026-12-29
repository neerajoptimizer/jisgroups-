import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { promises as fs } from "node:fs";
import { adsFeedCsv, leadConversions, type AdsFeedOverview } from "../lib/ads-feed";
import type { EnquiryStore } from "../lib/enquiries";
import type { Env } from "./env";
import { Limiter } from "./limiter";

/**
 * The CSV feed of ad leads that Google Ads Data Manager fetches every day. Data Manager cannot use the
 * admin sign-in, so the feed has its own username and password in the server configuration.
 */
export interface AdsFeed {
  /** Answers GET and HEAD requests for the file. */
  respond(request: Request, ip: string): Promise<Response>;
  overview(): Promise<AdsFeedOverview>;
  sendNotQualified(on: boolean): Promise<void>;
}

type State = Pick<AdsFeedOverview, "notQualified" | "lastFetch">;

const MIN_PASSWORD = 24;
const digest = (value: string | Buffer) => createHash("sha256").update(value).digest();
const answer = (body: string, status = 200, headers: Record<string, string> = {}) =>
  new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow", ...headers } });

/** `file`: where the setting and the last fetch are kept, beside the leads. */
export function createAdsFeed(file: string, store: EnquiryStore, env: Env): AdsFeed {
  const user = env.GOOGLE_ADS_FEED_USER?.trim() ?? "";
  const password = env.GOOGLE_ADS_FEED_PASSWORD?.trim() ?? "";
  const configured = !!user && password.length >= MIN_PASSWORD;
  const expected = digest(`${user}:${password}`);
  const failures = new Limiter(20, 15 * 60_000);

  function signedIn(authorization: string | null) {
    const sent = /^Basic +([A-Za-z0-9+/]+=*)$/i.exec(authorization ?? "");
    return !!sent && timingSafeEqual(digest(Buffer.from(sent[1], "base64")), expected);
  }

  /** Without the file, or with a damaged one, the defaults apply: Not Qualified leads are not sent. */
  async function load(): Promise<State> {
    try {
      const saved = JSON.parse(await fs.readFile(file, "utf8")) as Partial<State> | null;
      return { notQualified: saved?.notQualified === true, lastFetch: saved?.lastFetch ?? null };
    } catch (error) {
      const { code } = error as NodeJS.ErrnoException;
      if (code && code !== "ENOENT") throw error; // a passing disk problem must not reset the setting
      return { notQualified: false, lastFetch: null };
    }
  }

  // One change at a time, each in a single rename.
  let queue: Promise<unknown> = Promise.resolve();
  function change(changes: Partial<State>) {
    const next = queue.then(async () => {
      const temporary = `${file}.${randomBytes(6).toString("hex")}.tmp`;
      await fs.writeFile(temporary, JSON.stringify({ ...(await load()), ...changes }), { mode: 0o600, flag: "wx" });
      await fs.rename(temporary, file);
    });
    queue = next.catch(() => undefined);
    return next;
  }

  return {
    async respond(request, ip) {
      if (!configured) return answer("The Google Ads feed is not set up on this server.\n", 503);
      if (failures.over(ip)) return answer("Too many attempts with a wrong username or password. Try again in 15 minutes.\n", 429, { "Retry-After": "900" });
      const authorization = request.headers.get("authorization");
      if (!signedIn(authorization)) {
        // A first request without credentials is normal: many programs send them only when asked.
        if (authorization) failures.add(ip);
        return answer("Enter the feed's username and password.\n", 401, { "WWW-Authenticate": 'Basic realm="Google Ads feed", charset="UTF-8"' });
      }
      const { csv, rows } = adsFeedCsv(await store.adLeads(), (await load()).notQualified);
      if (request.method === "GET") {
        const agent = (request.headers.get("user-agent") || "Unknown program").slice(0, 200);
        await change({ lastFetch: { at: new Date().toISOString(), rows, agent } }).catch(() => console.error("[ads-feed] The time of this fetch could not be saved."));
      }
      return answer(csv, 200, { "Content-Type": "text/csv; charset=utf-8" });
    },
    async overview() {
      const [leads, state] = await Promise.all([store.adLeads(), load()]);
      return {
        configured,
        ...state,
        leads: leads.map((lead) => ({
          id: lead.id, name: lead.data.name, company: lead.data.company, status: lead.status, receivedAt: lead.receivedAt,
          gclid: lead.gclid, gbraid: lead.gbraid, wbraid: lead.wbraid, conversions: leadConversions(lead, state.notQualified),
        })),
      };
    },
    sendNotQualified: (on) => change({ notQualified: on }),
  };
}
