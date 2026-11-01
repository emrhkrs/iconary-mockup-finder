import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/supabase/admin";
import { getViewer, mockupAccess } from "@/lib/access/viewer";
import { audit } from "@/lib/audit";
import { track } from "@/lib/analytics";
import { rateLimit } from "@/lib/security/rate-limit";
import { ipHash } from "@/lib/security/request";
import { handleApiError } from "@/lib/http";

/**
 * The ONLY way to obtain a full-resolution file. Checks entitlements server-side, logs the download,
 * then redirects to a 60-second signed URL (private storage) or, during the Drive migration, the Drive link.
 */
export async function GET(request: NextRequest, ctx: { params: Promise<{ mockupId: string }> }) {
  try {
    const id = Number((await ctx.params).mockupId);
    if (!Number.isSafeInteger(id) || id <= 0) return NextResponse.json({ ok: false, message: "Not found." }, { status: 404 });

    const viewer = await getViewer();
    if (!viewer.user && !viewer.guest) {
      return NextResponse.redirect(new URL(`/sign-in?next=${encodeURIComponent(`/mockups/${id}`)}`, request.url));
    }
    const ownerKey = viewer.user?.id ?? `guest:${viewer.guest!.id}`;
    await rateLimit(`download:${ownerKey}`, 300, 3600);

    const reason = await mockupAccess(viewer, id);
    if (!reason) {
      await audit({ action: "download.denied", actorId: viewer.user?.id, actorLabel: viewer.guest ? `guest:${viewer.guest.id}` : null, targetType: "mockup", targetId: id, ipHash: await ipHash() });
      return NextResponse.json({ ok: false, message: "This file isn't included in your purchases or membership." }, { status: 403 });
    }

    const db = adminDb();
    const { data: m } = await db.from("mockups").select("id, master_path, drive_link").eq("id", id).single();
    let target: string | null = null;
    if (m?.master_path) {
      const { data } = await db.storage.from("masters").createSignedUrl(m.master_path, 60, { download: true });
      target = data?.signedUrl ?? null;
    }
    if (!target && m?.drive_link && /^https:\/\//.test(m.drive_link)) target = m.drive_link;
    if (!target) return NextResponse.json({ ok: false, message: "This file is being prepared. Please contact support." }, { status: 404 });

    await audit({ action: "download", actorId: viewer.user?.id, actorLabel: viewer.guest ? `guest:${viewer.guest.id}` : null, targetType: "mockup", targetId: id, details: { reason } });
    await track("download_started", { reason }, viewer.user?.id);
    return NextResponse.redirect(target, { status: 303, headers: { "cache-control": "no-store", "referrer-policy": "no-referrer" } });
  } catch (error) {
    return handleApiError(error);
  }
}
