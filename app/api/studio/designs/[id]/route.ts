import { NextResponse } from "next/server";
import { adminDb } from "@/lib/supabase/admin";
import { getSessionUser, HttpError } from "@/lib/auth/session";
import { handleApiError } from "@/lib/http";

async function own(id: string) {
  const user = await getSessionUser();
  if (!user) throw new HttpError(401, "Please sign in.");
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new HttpError(404, "Not found.");
  const { data } = await adminDb().from("designs").select("id, storage_path, original_name, width, height, has_alpha")
    .eq("id", id).eq("owner_user_id", user.id).is("deleted_at", null).maybeSingle();
  if (!data) throw new HttpError(404, "Design not found.");
  return data;
}

export async function GET(_: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const d = await own((await ctx.params).id);
    const { data } = await adminDb().storage.from("designs").createSignedUrl(d.storage_path, 1800);
    return NextResponse.json({ ok: true, design: { id: d.id, name: d.original_name, width: d.width, height: d.height, hasAlpha: d.has_alpha, url: data?.signedUrl ?? null } });
  } catch (e) {
    return handleApiError(e);
  }
}

/** Soft delete: projects that used the design keep their metadata. */
export async function DELETE(_: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const d = await own((await ctx.params).id);
    await adminDb().from("designs").update({ deleted_at: new Date().toISOString() }).eq("id", d.id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleApiError(e);
  }
}
