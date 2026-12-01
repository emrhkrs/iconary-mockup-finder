import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { adminDb } from "@/lib/supabase/admin";
import { allowances, getViewer, accessMap } from "@/lib/access/viewer";
import { HttpError } from "@/lib/auth/session";
import { handleApiError } from "@/lib/http";
import { rateLimit } from "@/lib/security/rate-limit";
import { track } from "@/lib/analytics";

const schema = z.object({
  templateIds: z.array(z.string().uuid()).min(1).max(200),
  format: z.enum(["jpg", "png"]),
});

/**
 * Called before an export starts: checks entitlement for every template and the plan's batch size,
 * then records the export. (Full-resolution images themselves are only issued to entitled viewers.)
 */
export async function POST(request: NextRequest) {
  try {
    const viewer = await getViewer();
    if (!viewer.user && !viewer.guest) throw new HttpError(401, "Sign in or open your Etsy purchase to export.");
    const body = schema.parse(await request.json());
    const ids = [...new Set(body.templateIds)];
    await rateLimit(`studio-export:${viewer.user?.id ?? viewer.guest!.id}`, 120, 3600);

    const a = await allowances(viewer);
    if (ids.length > 1) {
      const max = a.max_batch ?? Infinity;
      if (!a.studio_pro && ids.length > Math.max(1, max)) {
        throw new HttpError(402, "Exporting several mockups at once is part of Studio Pro (Membership). You can still export them one by one.");
      }
      if (ids.length > max) throw new HttpError(402, `Your plan exports up to ${max} mockups at once.`);
    }

    const db = adminDb();
    const { data: rows } = await db.from("studio_templates").select("id, mockup_id").in("id", ids).eq("status", "published");
    if ((rows ?? []).length !== ids.length) throw new HttpError(404, "Some templates are not available.");
    const access = await accessMap(viewer, rows!.map((r) => Number(r.mockup_id)));
    const locked = rows!.filter((r) => !access.get(Number(r.mockup_id)));
    if (locked.length) throw new HttpError(403, `${locked.length} selected mockup(s) aren’t included in your purchases or membership.`);

    await db.from("studio_exports").insert(rows!.map((r) => ({
      user_id: viewer.user?.id ?? null, guest_grant_id: viewer.guest?.id ?? null, template_id: r.id,
      kind: ids.length > 1 ? "batch" : "single", item_count: ids.length, format: body.format,
    })));
    await track("mockup_exported", { count: ids.length, format: body.format, tier: a.tier }, viewer.user?.id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleApiError(e);
  }
}
