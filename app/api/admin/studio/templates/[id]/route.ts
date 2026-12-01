import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { adminDb } from "@/lib/supabase/admin";
import { HttpError } from "@/lib/auth/session";
import { handleApiError } from "@/lib/http";
import { audit } from "@/lib/audit";
import { requireStudioAdmin } from "@/lib/studio/admin";
import { getTemplate, maskPreviewPathOf, previewPathOf, signTemplateFile } from "@/lib/studio/server";
import { parseSpec } from "@/lib/studio/types";
import { isConvexQuad } from "@/lib/studio/geometry";

export async function GET(_: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    await requireStudioAdmin();
    const found = await getTemplate((await ctx.params).id, null, { allowDraft: true });
    if (!found) throw new HttpError(404, "Template not found.");
    const { data: mockup } = await adminDb().from("mockups").select("preview_image").eq("id", found.template.mockupId).single();
    return NextResponse.json({
      ok: true, template: found.template, catalogImage: mockup?.preview_image ?? null,
      preview: found.basePath ? await signTemplateFile(previewPathOf(found.basePath)) : null,
      maskPreview: found.maskPath ? await signTemplateFile(maskPreviewPathOf(found.maskPath)) : null,
    });
  } catch (e) {
    return handleApiError(e);
  }
}

const patchSchema = z.object({
  spec: z.unknown().optional(),
  status: z.enum(["draft", "published"]).optional(),
  removeMask: z.boolean().optional(),
});

export async function PATCH(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireStudioAdmin();
    const { id } = await ctx.params;
    const body = patchSchema.parse(await request.json());
    const db = adminDb();
    const { data: row } = await db.from("studio_templates").select("id, spec, base_path, mask_path").eq("id", id).maybeSingle();
    if (!row) throw new HttpError(404, "Template not found.");
    const patch: Record<string, unknown> = { updated_by: actor.id };
    if (body.spec !== undefined) {
      const current = parseSpec(row.spec);
      let next;
      try { next = parseSpec(body.spec); } catch (e) { throw new HttpError(400, e instanceof Error ? e.message : "Invalid settings"); }
      if (!isConvexQuad(next.printArea.quad)) throw new HttpError(400, "The print area corners cross over. Drag them into a clean four-sided shape.");
      next.base = current.base; // base size comes from the processed image, never from the client
      next.hasMask = Boolean(row.mask_path) && !body.removeMask;
      patch.spec = next;
      patch.placement_group = next.placementGroup;
    }
    if (body.removeMask) {
      patch.mask_path = null;
      if (body.spec === undefined) patch.spec = { ...parseSpec(row.spec), hasMask: false };
    }
    if (body.status) {
      if (body.status === "published" && !row.base_path) throw new HttpError(400, "Add a base image before publishing.");
      patch.status = body.status;
    }
    const { error } = await db.from("studio_templates").update(patch).eq("id", id);
    if (error) throw error;
    await audit({ actorId: actor.id, actorLabel: actor.label, action: body.status ? `studio_template.${body.status}` : "studio_template.update", targetType: "studio_template", targetId: id });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleApiError(e);
  }
}
