"use client";

import type { PostFile, PostMeta } from "@/lib/blog-format";
import { slugify } from "@/lib/blog-format";
import type { Problem, Settings, UploadDir } from "@/lib/settings-schema";

export type Role = "admin" | "editor";
export type StorageMode = "local" | "github" | null;
export type User = { name: string; role: Role };
export type ListedPost = Omit<PostMeta, "related"> & { sha: string };
export type SaveResult = { commit?: string; sha: string; slug: string };
export type SettingsFile = { settings: Settings; sha: string; problem?: Problem };
export type SettingsSaved = { settings: Settings; sha: string; commit?: string; unchanged?: boolean };
export type Activity = { sha: string; message: string; date: string; author: string; url: string };

export class ApiError extends Error {
  status: number;
  /** The field a settings save failed on. */
  problem?: Problem;
  /** Sign-in: the account needs its authenticator code. */
  needCode: boolean;
  constructor(status: number, message: string, data: { problem?: Problem; needCode?: boolean } = {}) {
    super(message);
    this.status = status;
    this.problem = data.problem;
    this.needCode = data.needCode === true;
  }
}

/** Calls the admin API (/api/admin/*) with the session cookie. */
export async function api<T>(path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/admin${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: "same-origin",
      cache: "no-store",
    });
  } catch {
    throw new ApiError(0, "No connection to the server. Check your internet and try again.");
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string; problem?: Problem; needCode?: boolean };
  if (!res.ok)
    throw new ApiError(
      res.status,
      data.error ||
        (res.status === 404 || res.status === 405
          ? "The admin API is not available on this server."
          : res.status === 413
            ? "The images are too large to save at once. Save with fewer new images."
            : "Something went wrong. Please try again."),
      data,
    );
  return data as T;
}

export const loadPost = (slug: string) => api<{ post: PostFile; sha: string }>(`/post?slug=${encodeURIComponent(slug)}`);

/** The commit the live website was built from (written by the build into /deployment.json). */
export async function liveCommit(): Promise<string | null> {
  try {
    const res = await fetch("/deployment.json", { cache: "no-store" });
    const sha = res.ok ? ((await res.json()) as { sha?: unknown }).sha : undefined;
    return typeof sha === "string" && /^[0-9a-f]{40}$/.test(sha) ? sha : null;
  } catch {
    return null;
  }
}

// ---- Images: resized and compressed in the browser, stored together with the save ----

export type PendingImage = { path: string; blob: Blob; url: string };

/** Browser previews for uploaded images, available before the saved asset is served by the website. */
const previews = new Map<string, string>();
export const imageSrc = (path: string) => previews.get(path) ?? path;

const MAX_BYTES = 3 * 1024 * 1024;

const toBlob = (canvas: HTMLCanvasElement, type: string, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

export async function prepareImage(file: File, { dir, name, maxWidth = 1600 }: { dir: UploadDir; name: string; maxWidth?: number }): Promise<PendingImage> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error("Choose a JPG, PNG or WebP image.");
  if (file.size > 30 * 1024 * 1024) throw new Error("This image is too large (over 30 MB).");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("This image could not be read. Try another file.");
  }
  const scale = Math.min(1, maxWidth / bitmap.width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  let ext = "webp";
  let blob = await toBlob(canvas, "image/webp", 0.82);
  if (!blob || blob.type !== "image/webp") {
    // Browsers without WebP encoding: JPEG on white (JPEG has no transparency).
    ctx.globalCompositeOperation = "destination-over";
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    blob = await toBlob(canvas, "image/jpeg", 0.85);
    ext = "jpg";
  }
  if (!blob) throw new Error("This image could not be processed.");
  if (blob.size > MAX_BYTES) throw new Error("This image is still over 3 MB after compression. Try a smaller one.");

  const base = slugify(name).slice(0, 60).replace(/-+$/, "") || dir;
  const id = Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(16).padStart(2, "0")).join("");
  const path = `/images/${dir}/${base}-${id}.${ext}`;
  const url = URL.createObjectURL(blob);
  previews.set(path, url);
  return { path, blob, url };
}

export const blobToBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] || "");
    r.onerror = () => reject(new Error("Could not read an image."));
    r.readAsDataURL(blob);
  });

/** The uploads a save needs: only images the saved content still uses. */
export const encodeImages = (pending: Map<string, PendingImage>, used: (path: string) => boolean) =>
  Promise.all([...pending.values()].filter((i) => used(i.path)).map(async (i) => ({ path: i.path, data: await blobToBase64(i.blob) })));

/** Opens the file picker for one image. */
export function pickImage(onFile: (file: File) => void) {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "image/jpeg,image/png,image/webp";
  input.onchange = () => input.files?.[0] && onFile(input.files[0]);
  input.click();
}

export const altFromFile = (file: File) =>
  file.name
    .replace(/\.[^.]+$/, "")
    .replace(/[-_]+/g, " ")
    .replace(/[[\]()]/g, "")
    .trim() || "image";

export const displayName = (user: string) =>
  user
    .split(/[._-]+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(" ");

export const formatDate = (d: string) =>
  d ? new Date(d.length === 10 ? `${d}T00:00:00` : d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—";

export function timeAgo(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (!Number.isFinite(s)) return "";
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} d ago`;
  return formatDate(iso);
}
