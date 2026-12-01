import "server-only";
import path from "node:path";
import { readFile } from "node:fs/promises";
import { requireAdminApi, HttpError } from "@/lib/auth/session";
import { publicEnv } from "@/lib/env";

/** Admin session required (the transitional shared password is not accepted for Studio tools). */
export async function requireStudioAdmin() {
  const actor = await requireAdminApi(null);
  if (!actor.id) throw new HttpError(401, "Sign in with an admin account.");
  return actor;
}

const ALLOWED_IMAGE_HOSTS = [/\.etsystatic\.com$/i];

/** Fetches a catalog preview image for "use the catalog photo" (restricted hosts; no arbitrary URLs). */
export async function fetchCatalogImage(src: string): Promise<Buffer> {
  if (src.startsWith("/")) {
    // Local/dev assets served from /public.
    const root = path.join(process.cwd(), "public");
    const file = path.normalize(path.join(root, src));
    if (!file.startsWith(root + path.sep)) throw new HttpError(400, "Invalid image path.");
    return readFile(file);
  }
  let url: URL;
  try { url = new URL(src); } catch { throw new HttpError(400, "Invalid image URL."); }
  const supabaseHost = new URL(publicEnv.supabaseUrl()).hostname;
  const ok = url.protocol === "https:" && (ALLOWED_IMAGE_HOSTS.some((r) => r.test(url.hostname)) || url.hostname === supabaseHost);
  if (!ok) throw new HttpError(400, "This image host isn’t allowed. Upload the file instead.");
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000), cache: "no-store" });
  if (!res.ok) throw new HttpError(400, `Couldn’t download the catalog image (${res.status}).`);
  const len = Number(res.headers.get("content-length") ?? 0);
  if (len > 50 * 1024 * 1024) throw new HttpError(400, "Image is too large.");
  return Buffer.from(await res.arrayBuffer());
}
