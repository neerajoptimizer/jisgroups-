import { contentDb, UPLOAD_PATH, type StoredUpload } from "@/server/content-db";

/**
 * Images uploaded in /admin, stored in the content database. The site's own files in public/images
 * are served before this route is reached (by nginx in production, by Next.js in development).
 * An uploaded path never changes its contents (a different image needs a new name), so browsers may
 * keep it for a year.
 */
export async function GET(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const imagePath = `/images/${(await params).path.join("/")}`;
  const text = { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" };
  let upload: StoredUpload | null = null;
  try {
    if (UPLOAD_PATH.test(imagePath)) upload = contentDb().upload(imagePath);
  } catch (error) {
    console.error(`[images] Could not read ${imagePath} from the content database:`, error instanceof Error ? error.message : error);
    return new Response("Temporarily unavailable", { status: 503, headers: { ...text, "Retry-After": "30" } });
  }
  if (!upload) return new Response("Not found", { status: 404, headers: text });

  const headers = {
    "Cache-Control": "public, max-age=31536000, immutable",
    ETag: `"${upload.sha}"`,
    "X-Content-Type-Options": "nosniff",
  };
  if (request.headers.get("if-none-match")?.split(/\s*,\s*/).includes(headers.ETag)) return new Response(null, { status: 304, headers });
  return new Response(upload.bytes, { headers: { ...headers, "Content-Type": upload.type, "Content-Length": String(upload.bytes.byteLength) } });
}
