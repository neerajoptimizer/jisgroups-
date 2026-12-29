/**
 * The Google Ads click a visitor arrived with: gclid, or gbraid / wbraid for some clicks on iPhones.
 * Dependency-free: proxy.ts, the enquiry form, the API and the private inbox all use it.
 */
export const AD_CLICK_KEYS = ["gclid", "gbraid", "wbraid"] as const;
export type AdClickKey = (typeof AD_CLICK_KEYS)[number];
export type AdClick = Partial<Record<AdClickKey, string>>;

/** Set by proxy.ts when a page is opened from an ad; the API reads it when any form is sent. */
export const AD_CLICK_COOKIE = "jis_click";
/** Google accepts a conversion up to 90 days after the click. */
export const AD_CLICK_SECONDS = 90 * 24 * 60 * 60;

/** Click IDs are case-sensitive and use only characters that need no escaping in an address. */
const CLICK_ID = /^[\w.~-]{1,512}$/;

/** The well-formed click IDs among what `read` returns; anything else is left out, as if not sent. */
export function adClick(read: (key: AdClickKey) => unknown): AdClick {
  const click: AdClick = {};
  for (const key of AD_CLICK_KEYS) {
    const value = read(key);
    if (typeof value === "string" && CLICK_ID.test(value)) click[key] = value;
  }
  return click;
}

export const hasAdClick = (click: AdClick) => AD_CLICK_KEYS.some((key) => click[key]);

/** From a page address's query, such as "?gclid=…&utm_source=google". */
export function adClickFromQuery(query: string | URLSearchParams): AdClick {
  const params = new URLSearchParams(query);
  return adClick((key) => params.get(key));
}

/** The cookie's value: the click IDs as a query, so one cookie always holds one click. */
export const adClickCookieValue = (click: AdClick) => new URLSearchParams(click).toString();

/** From a request's Cookie header. */
export function adClickFromCookies(header: string | null): AdClick {
  const cookie = (header || "").split(";").find((part) => part.trim().startsWith(`${AD_CLICK_COOKIE}=`));
  if (!cookie) return {};
  try {
    return adClickFromQuery(decodeURIComponent(cookie.slice(cookie.indexOf("=") + 1)));
  } catch {
    return {}; // not written by this site
  }
}

/** Where a lead came from, as the inbox shows it. */
export type LeadSource = "Google Ads" | "Other";
export const leadSource = (click: AdClick): LeadSource => (hasAdClick(click) ? "Google Ads" : "Other");
