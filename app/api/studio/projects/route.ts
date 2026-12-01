import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/supabase/admin";
import { getSessionUser, HttpError } from "@/lib/auth/session";
import { handleApiError } from "@/lib/http";
import { assertDesignOwned, assertProjectQuota, cleanSettings, placementOf, projectInput } from "@/lib/studio/projects";

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) throw new HttpError(401, "Please sign in.");
    const { data, error } = await adminDb().from("studio_projects")
      .select("id, name, template_id, design_id, placement, updated_at, studio_templates(mockups(title, preview_image))")
      .eq("owner_user_id", user.id).is("deleted_at", null).order("updated_at", { ascending: false }).limit(100);
    if (error) throw error;
    return NextResponse.json({ ok: true, projects: data });
  } catch (e) {
    return handleApiError(e);
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) throw new HttpError(401, "Create a free account to save projects.");
    const body = projectInput.parse(await request.json());
    await assertProjectQuota(user);
    await assertDesignOwned(user.id, body.designId);
    const { data, error } = await adminDb().from("studio_projects").insert({
      owner_user_id: user.id, name: body.name ?? "Untitled project", template_id: body.templateId ?? null,
      design_id: body.designId ?? null, placement: placementOf(body.placement), settings: cleanSettings(body.settings),
    }).select("id").single();
    if (error) throw error;
    return NextResponse.json({ ok: true, id: data.id });
  } catch (e) {
    return handleApiError(e);
  }
}
