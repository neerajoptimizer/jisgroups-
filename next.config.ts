import type { NextConfig } from "next";

// Static export for Cloudflare Pages: every page is pre-rendered to plain HTML and served from
// Cloudflare's CDN (unlimited requests/bandwidth on the free plan). The form and captcha APIs live
// in /functions (Cloudflare Pages Functions). Redirects and security headers are in
// public/_redirects and public/_headers. Images are pre-sized files, so no on-the-fly optimisation.
const nextConfig: NextConfig = {
  output: "export",
  poweredByHeader: false,
  images: { unoptimized: true },
};

export default nextConfig;
