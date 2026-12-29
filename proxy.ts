import { NextResponse, type NextRequest } from "next/server";
import { AD_CLICK_COOKIE, AD_CLICK_SECONDS, adClickCookieValue, adClickFromQuery, hasAdClick } from "@/lib/ad-click";
import { getPost } from "@/lib/blog";
import { getIndustry } from "@/lib/industries";
import { getCity } from "@/lib/locations";
import { servicePageAt } from "@/lib/service-catalog";
import { LEAD_COOKIE, THANK_YOU_PATH } from "@/lib/track";

/**
 * The thank-you page is served once per lead: the form sets LEAD_COOKIE just before opening it, and
 * serving the page removes it. Without the cookie (opened directly, reloaded, revisited) the visitor
 * goes to the home page instead, with no thank-you page load to count as a conversion.
 */
function thankYou(request: NextRequest) {
  if (!request.cookies.has(LEAD_COOKIE)) return NextResponse.redirect(new URL(`/${request.nextUrl.search}`, request.url));
  const response = NextResponse.next();
  response.cookies.set(LEAD_COOKIE, "", { path: THANK_YOU_PATH, maxAge: 0 });
  return response;
}

/** Sections whose pages are looked up by name (/services has its own lookup, with city pages). */
const SECTIONS = new Map<string, (slug: string) => unknown>([
  ["locations", getCity],
  ["industries", getIndustry],
  ["blog", getPost],
]);

/** False for an address in these sections that names no service, city, industry or published post. */
function isKnownPage(path: string) {
  const [section, slug, ...rest] = path.split("/").slice(1);
  if (section === "services") return !!servicePageAt(path);
  const find = SECTIONS.get(section);
  return !find || slug === undefined || (!rest.length && !!find(slug));
}

/**
 * Sends addresses that name no service, city, industry or published post to the site's 404 page
 * before any page renders. (A page that calls notFound() while rendering gets a 404 too, but
 * Next.js then sends an empty document and draws the 404 page in the browser.)
 *
 * A page opened from a Google ad also keeps the ad's click IDs in a cookie for 90 days, so a form
 * sent later from any page carries them. The server sets it: Safari removes cookies set by scripts
 * after a few days. A newer click replaces the whole earlier one.
 */
export function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  if (pathname === THANK_YOU_PATH) return thankYou(request);
  // No route serves /_unknown-page, so Next.js answers with the 404 page (app/not-found.tsx) and status.
  const response = isKnownPage(pathname) ? NextResponse.next() : NextResponse.rewrite(new URL("/_unknown-page", request.url));
  const click = adClickFromQuery(searchParams);
  if (hasAdClick(click))
    response.cookies.set(AD_CLICK_COOKIE, adClickCookieValue(click), {
      path: "/",
      maxAge: AD_CLICK_SECONDS,
      sameSite: "lax",
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
    });
  return response;
}

// Next.js reads this at build time, so it holds constants only: the last three are AD_CLICK_KEYS.
export const config = {
  matcher: [
    "/thank-you",
    "/services/:path+",
    "/locations/:path+",
    "/industries/:path+",
    "/blog/:path+",
    { source: "/:path*", has: [{ type: "query", key: "gclid" }] },
    { source: "/:path*", has: [{ type: "query", key: "gbraid" }] },
    { source: "/:path*", has: [{ type: "query", key: "wbraid" }] },
  ],
};
