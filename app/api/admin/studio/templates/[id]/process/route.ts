import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { adminDb } from "@/lib/supabase/admin";
import { HttpError } from "@/lib/auth/session";
import { handleApiError } from "@/lib/http";
import { audit } from "@/lib/audit";
import { fetchCatalogImage, requireStudioAdmin } from "@/lib/studio/admin";
import { ImageRejected, processBaseImage, processMask } from "@/lib/studio/server";
import { parseSpec } from "@/lib/studio/types";
import sharp from "sharp";

const schema = z.object({ kind: z.enum(["base", "mask"]), source: z.enum(["upload", "catalog"]) });

/** Turns an uploaded (or catalog) photo into the template's base + preview, or processes a mask. */
export async function POST(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireStudioAdmin();
    const { id } = await ctx.params;
    const { kind, source } = schema.parse(await request.json());
    const db = adminDb();
    const { data: row } = await db.from("studio_templates").select("id, spec, base_path, mockup_id, mockups(preview_image)").eq("id", id).maybeSingle();
    if (!row) throw new HttpError(404, "Template not found.");
    const bucket = db.storage.from("templates");

    let input: Buffer;
    if (source === "catalog") {
      const src = (row.mockups as unknown as { preview_image: string | null } | null)?.preview_image;
      if (!src) throw new HttpError(400, "This mockup has no catalog image.");
      input = await fetchCatalogImage(src);
    } else {
      const { data: blob, error } = await bucket.download(`${id}/${kind}-upload`);
      if (error || !blob) throw new HttpError(400, "Upload not found. Please try again.");
      input = Buffer.from(await blob.arrayBuffer());
    }

    try {
      const spec = parseSpec(row.spec);
      if (kind === "base") {
        const img = await processBaseImage(input);
        await bucket.upload(`${id}/base.jpg`, img.full, { contentType: "image/jpeg", upsert: true });
        await bucket.upload(`${id}/preview.jpg`, img.preview, { contentType: "image/jpeg", upsert: true });
        // Changing the photo invalidates an existing mask.
        await db.from("studio_templates").update({
          base_path: `${id}/base.jpg`, preview_path: `${id}/preview.jpg`, mask_path: null,
          spec: { ...spec, base: { width: img.width, height: img.height }, hasMask: false }, updated_by: actor.id,
        }).eq("id", id);
        await audit({ actorId: actor.id, actorLabel: actor.label, action: "studio_template.base", targetType: "studio_template", targetId: id, details: { source, width: img.width, height: img.height } });
        return NextResponse.json({ ok: true, width: img.width, height: img.height });
      }
      if (!row.base_path) throw new HttpError(400, "Add the base image first.");
      const { data: prevBlob } = await bucket.download(`${id}/preview.jpg`);
      const pm = await sharp(Buffer.from(await prevBlob!.arrayBuffer())).metadata();
      const mask = await processMask(input, spec.base.width, spec.base.height, pm.width!, pm.height!);
      await bucket.upload(`${id}/mask.png`, mask.full, { contentType: "image/png", upsert: true });
      await bucket.upload(`${id}/mask-preview.png`, mask.preview, { contentType: "image/png", upsert: true });
      await db.from("studio_templates").update({ mask_path: `${id}/mask.png`, spec: { ...spec, hasMask: true }, updated_by: actor.id }).eq("id", id);
      return NextResponse.json({ ok: true });
    } catch (e) {
      if (e instanceof ImageRejected) throw new HttpError(422, e.message);
      throw e;
    } finally {
      if (source === "upload") await bucket.remove([`${id}/${kind}-upload`]);
    }
  } catch (e) {
    return handleApiError(e);
  }
}
