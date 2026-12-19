import { contentDb } from "@/server/content-db";

// Checked on every request, never at build time.
export const dynamic = "force-dynamic";

/** Readiness for deployments and monitoring: the website can open and read its content database. */
export function GET() {
  const headers = { "Content-Type": "application/json", "Cache-Control": "no-store" };
  try {
    contentDb().version();
    return new Response(JSON.stringify({ ok: true }), { headers });
  } catch (error) {
    console.error("[healthz] The content database is unavailable:", error instanceof Error ? error.message : error);
    return new Response(JSON.stringify({ ok: false, error: "The content database is unavailable." }), { status: 503, headers });
  }
}
