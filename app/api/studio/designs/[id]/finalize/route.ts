import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/supabase/admin";
import { getSessionUser, HttpError } from "@/lib/auth/session";
import { handleApiError } from "@/lib/http";
import { ImageRejected, normalizeArtwork } from "@/lib/studio/server";
import { track } from "@/lib/analytics";

/** Step 2: validate the uploaded file server-side, re-encode it, store the clean PNG and record it. */
export async function POST(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await getSessionUser();
    if (!user) throw new HttpError(401, "Please sign in.");
    const { id } = await ctx.params;
    if (!/^[0-9a-f-]{36}$/.test(id)) throw new HttpError(400, "Invalid design.");
    const name = String((await request.json().catch(() => ({})))?.name ?? "").slice(0, 200) || null;
    const db = adminDb();
    const uploadPath = `${user.id}/${id}/upload`; // derived from the session, never from the client
    const { data: blob, error } = await db.storage.from("designs").download(uploadPath);
    if (error || !blob) throw new HttpError(400, "Upload not found. Please try again.");
    const input = Buffer.from(await blob.arrayBuffer());
    try {
      const art = await normalizeArtwork(input);
      const finalPath = `${user.id}/${id}.png`;
      const up = await db.storage.from("designs").upload(finalPath, art.buffer, { contentType: "image/png", upsert: true });
      if (up.error) throw up.error;
      const { error: insErr } = await db.from("designs").insert({
        id, owner_user_id: user.id, storage_path: finalPath, original_name: name, mime: "image/png",
        width: art.width, height: art.height, bytes: art.buffer.length, has_alpha: art.hasAlpha,
      });
      if (insErr) throw insErr;
      const { data: signed } = await db.storage.from("designs").createSignedUrl(finalPath, 1800);
      await track("design_uploaded", { alpha: art.hasAlpha }, user.id);
      return NextResponse.json({ ok: true, design: { id, name, width: art.width, height: art.height, hasAlpha: art.hasAlpha, url: signed?.signedUrl ?? null } });
    } catch (e) {
      if (e instanceof ImageRejected) throw new HttpError(422, e.message);
      throw e;
    } finally {
      await db.storage.from("designs").remove([uploadPath]);
    }
  } catch (e) {
    return handleApiError(e);
  }
}
