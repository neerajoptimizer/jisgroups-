import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

// Static export for Cloudflare Pages: every page is pre-rendered to plain HTML and served from
// Cloudflare's CDN (unlimited requests/bandwidth on the free plan). The form and captcha APIs live
// in /functions (Cloudflare Pages Functions). Redirects and security headers are in
// public/_redirects and public/_headers. Images are pre-sized files, so no on-the-fly optimisation.
export default function nextConfig(phase: string): NextConfig {
  const shared: NextConfig = {
    poweredByHeader: false,
    images: { unoptimized: true },
  };
  if (phase !== PHASE_DEVELOPMENT_SERVER) return { ...shared, output: "export" };

  // `npm run dev` starts the existing Node API and supplies its loopback port.
  // These proxies are never included in a production static export.
  const port = process.env.JIS_DEV_API_PORT;
  if (!port) return shared;
  if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) throw new Error("Invalid JIS_DEV_API_PORT.");
  const api = `http://127.0.0.1:${port}`;
  return {
    ...shared,
    experimental: { proxyTimeout: 90_000, proxyClientMaxBodySize: "16mb" },
    async rewrites() {
      return [
        { source: "/api/admin/:path*", destination: `${api}/api/admin/:path*` },
        { source: "/api/captcha", destination: `${api}/api/captcha` },
        { source: "/api/enquiry", destination: `${api}/api/enquiry` },
      ];
    },
  };
}
