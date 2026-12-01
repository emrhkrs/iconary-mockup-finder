import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/supabase/admin";
import { getSessionUser, HttpError } from "@/lib/auth/session";
import { handleApiError } from "@/lib/http";
import { assertDesignOwned, cleanSettings, placementOf, projectInput } from "@/lib/studio/projects";

async function ctxUser(ctx: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) throw new HttpError(401, "Please sign in.");
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new HttpError(404, "Project not found.");
  return { user, id };
}

/** Projects stay readable even after a membership ends (never deleted for that reason). */
export async function GET(_: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { user, id } = await ctxUser(ctx);
    const { data } = await adminDb().from("studio_projects").select("id, name, template_id, design_id, placement, settings, updated_at")
      .eq("id", id).eq("owner_user_id", user.id).is("deleted_at", null).maybeSingle();
    if (!data) throw new HttpError(404, "Project not found.");
    return NextResponse.json({ ok: true, project: data });
  } catch (e) {
    return handleApiError(e);
  }
}

export async function PATCH(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { user, id } = await ctxUser(ctx);
    const body = projectInput.parse(await request.json());
    await assertDesignOwned(user.id, body.designId);
    const patch: Record<string, unknown> = {};
    if (body.name !== undefined) patch.name = body.name;
    if (body.templateId !== undefined) patch.template_id = body.templateId;
    if (body.designId !== undefined) patch.design_id = body.designId;
    if (body.placement !== undefined) patch.placement = placementOf(body.placement);
    if (body.settings !== undefined) patch.settings = cleanSettings(body.settings);
    const { data, error } = await adminDb().from("studio_projects").update(patch).eq("id", id).eq("owner_user_id", user.id).is("deleted_at", null).select("id").maybeSingle();
    if (error) throw error;
    if (!data) throw new HttpError(404, "Project not found.");
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleApiError(e);
  }
}

export async function DELETE(_: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { user, id } = await ctxUser(ctx);
    await adminDb().from("studio_projects").update({ deleted_at: new Date().toISOString() }).eq("id", id).eq("owner_user_id", user.id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleApiError(e);
  }
}
