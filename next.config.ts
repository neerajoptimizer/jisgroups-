import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

// A Node.js server (the standalone output, see hosting/node/README.md) renders every page when it is
// requested, from the content database, so changes saved in /admin are live at once. In production,
// nginx serves /_next/static and public files itself and sends the API routes to the Node API.
export default function nextConfig(phase: string): NextConfig {
  const shared: NextConfig = {
    output: "standalone",
    // A safety net: never copy local or unrelated files into the server, even if some code reads
    // files by a run-time path again. (public/ and content/ are copied by scripts/assemble-standalone.mjs.)
    outputFileTracingExcludes: {
      "/**": [".env*", "**/*.local.*", "admin-login*", ".jis-admin/**", ".git/**", "out/**", "build/**", "docs/**", "hosting/**", "public/**", "content/**", "scripts/**", "*.md", "*.tsbuildinfo", "package-lock.json", "wrangler.toml"],
    },
    // The image optimizer's native libraries (sharp's libvips), which the build's file tracing can miss:
    // without them every image would be sent at full size.
    outputFileTracingIncludes: { "/**": ["./node_modules/@img/**/*"] },
    poweredByHeader: false,
    // nginx compresses responses (faster than doing it in Node.js); see hosting/node/nginx.conf.
    compress: false,
    images: {
      // Photos are resized and re-encoded per screen size, AVIF first (smallest), then WebP.
      formats: ["image/avif", "image/webp"],
      // Hero photos sit behind a dark overlay and use 50; other images the default 75.
      qualities: [50, 75],
      // The photos are at most about 2000px wide: larger variants would only repeat the same image.
      deviceSizes: [640, 750, 828, 1080, 1200, 1920],
      localPatterns: [{ pathname: "/images/**", search: "" }],
      // Resized copies are kept on disk (shared by releases) and checked again after a week.
      minimumCacheTTL: 7 * 24 * 60 * 60,
      maximumDiskCacheSize: 500_000_000,
    },
  };
  if (phase !== PHASE_DEVELOPMENT_SERVER) return shared;

  // `npm run dev` starts the existing Node API and supplies its loopback port.
  // In production nginx sends these routes to the API service instead.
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
        { source: "/feeds/google-ads-leads.csv", destination: `${api}/feeds/google-ads-leads.csv` },
      ];
    },
  };
}
