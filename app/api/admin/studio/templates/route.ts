import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { adminDb } from "@/lib/supabase/admin";
import { HttpError } from "@/lib/auth/session";
import { handleApiError } from "@/lib/http";
import { audit } from "@/lib/audit";
import { requireStudioAdmin } from "@/lib/studio/admin";
import { defaultSpec } from "@/lib/studio/types";
import { garmentCodeFromFileNumber } from "@/lib/catalog/normalize";

/** Create a draft Studio template for a catalog mockup (one template per mockup). */
export async function POST(request: NextRequest) {
  try {
    const actor = await requireStudioAdmin();
    const { fileNumber } = z.object({ fileNumber: z.string().trim().min(1).max(120) }).parse(await request.json());
    const db = adminDb();
    const { data: m } = await db.from("mockups").select("id, file_number, view").eq("file_number", fileNumber).maybeSingle();
    if (!m) throw new HttpError(404, "No mockup with that file number.");
    const { data: existing } = await db.from("studio_templates").select("id").eq("mockup_id", m.id).maybeSingle();
    if (existing) return NextResponse.json({ ok: true, id: existing.id, existing: true });
    const view = String(m.view ?? "").toLowerCase().includes("back") ? "back" : "front";
    const group = `${garmentCodeFromFileNumber(m.file_number) || "general"}-${view}`;
    const { data, error } = await db.from("studio_templates")
      .insert({ mockup_id: m.id, status: "draft", spec: { ...defaultSpec(1000, 1250), placementGroup: group }, placement_group: group, updated_by: actor.id })
      .select("id").single();
    if (error) throw error;
    await audit({ actorId: actor.id, actorLabel: actor.label, action: "studio_template.create", targetType: "studio_template", targetId: data.id, details: { fileNumber } });
    return NextResponse.json({ ok: true, id: data.id });
  } catch (e) {
    return handleApiError(e);
  }
}
