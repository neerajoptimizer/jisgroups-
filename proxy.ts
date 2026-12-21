import { NextResponse, type NextRequest } from "next/server";
import { getPost } from "@/lib/blog";
import { getIndustry } from "@/lib/industries";
import { getCity } from "@/lib/locations";
import { getCityService, getService } from "@/lib/services";

/**
 * Sends addresses that name no service, city, industry or published post to the site's 404 page
 * before any page renders. (A page that calls notFound() while rendering gets a 404 too, but
 * Next.js then sends an empty document and draws the 404 page in the browser.)
 */
export function proxy(request: NextRequest) {
  const [section, slug, sub, extra] = request.nextUrl.pathname.split("/").slice(1);
  const known =
    extra === undefined &&
    (section === "services"
      ? (sub === undefined ? !!getService(slug) : !!getCityService(slug) && !!getCity(sub))
      : sub === undefined &&
        (section === "locations" ? !!getCity(slug) : section === "industries" ? !!getIndustry(slug) : section === "blog" ? !!getPost(slug) : true));
  // No route serves this path, so Next.js answers with the 404 page (app/not-found.tsx) and status.
  return known ? NextResponse.next() : NextResponse.rewrite(new URL("/_unknown-page", request.url));
}

export const config = {
  matcher: ["/services/:path+", "/locations/:path+", "/industries/:path+", "/blog/:path+"],
};
