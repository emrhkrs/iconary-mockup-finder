import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { adminDb } from "@/lib/supabase/admin";
import { getSessionUser, HttpError } from "@/lib/auth/session";
import { handleApiError } from "@/lib/http";
import { rateLimit } from "@/lib/security/rate-limit";

const MAX_BYTES = 25 * 1024 * 1024;

/** List the signed-in user's designs (private; short-lived signed URLs). */
export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) throw new HttpError(401, "Sign in to see your designs.");
    const db = adminDb();
    const { data, error } = await db.from("designs").select("id, storage_path, original_name, width, height, has_alpha, created_at")
      .eq("owner_user_id", user.id).is("deleted_at", null).order("created_at", { ascending: false }).limit(60);
    if (error) throw error;
    const paths = (data ?? []).map((d) => d.storage_path);
    const signed = paths.length ? (await db.storage.from("designs").createSignedUrls(paths, 1800)).data ?? [] : [];
    const urlOf = new Map(signed.map((s) => [s.path, s.signedUrl]));
    return NextResponse.json({ ok: true, designs: (data ?? []).map((d) => ({
      id: d.id, name: d.original_name, width: d.width, height: d.height, hasAlpha: d.has_alpha, createdAt: d.created_at, url: urlOf.get(d.storage_path) ?? null,
    })) });
  } catch (e) {
    return handleApiError(e);
  }
}

const startSchema = z.object({
  name: z.string().max(200).optional(),
  mime: z.enum(["image/png", "image/jpeg", "image/webp"], { message: "Use a PNG, JPG or WebP file." }),
  bytes: z.number().int().positive().max(MAX_BYTES, { message: "Files can be up to 25 MB." }),
});

/** Step 1 of an upload: returns a one-time signed URL so the file goes straight to private storage. */
export async function POST(request: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) throw new HttpError(401, "Create a free account to save designs.");
    await rateLimit(`design-upload:${user.id}`, 60, 3600);
    startSchema.parse(await request.json());
    const designId = randomUUID();
    const path = `${user.id}/${designId}/upload`;
    const { data, error } = await adminDb().storage.from("designs").createSignedUploadUrl(path);
    if (error || !data) throw error ?? new Error("upload url failed");
    return NextResponse.json({ ok: true, designId, path, token: data.token, signedUrl: data.signedUrl });
  } catch (e) {
    return handleApiError(e);
  }
}
