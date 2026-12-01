import { NextRequest, NextResponse } from "next/server";
import { getViewer } from "@/lib/access/viewer";
import { getTemplate, maskPreviewPathOf, previewPathOf, signTemplateFile } from "@/lib/studio/server";
import { handleApiError } from "@/lib/http";
import { rateLimit } from "@/lib/security/rate-limit";
import { ipHash } from "@/lib/security/request";

/**
 * Signed URLs for a template's images.
 *  res=preview (~1000px): anyone may preview a published template.
 *  res=full: ONLY viewers entitled to the mockup (purchase, lifetime or membership). This is the export gate:
 *  without the full-resolution base, a full-resolution mockup cannot be produced.
 */
export async function GET(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const res = request.nextUrl.searchParams.get("res") === "full" ? "full" : "preview";
    const viewer = await getViewer();
    await rateLimit(`studio-assets:${viewer.user?.id ?? viewer.guest?.id ?? await ipHash()}`, 600, 3600);
    const found = await getTemplate(id, viewer);
    if (!found || !found.basePath) return NextResponse.json({ ok: false, message: "Template not found." }, { status: 404 });
    const { template, basePath, maskPath } = found;
    if (res === "full" && !template.access) {
      return NextResponse.json({ ok: false, message: "Full-resolution export is available for mockups you own or that are included in your membership." }, { status: 403 });
    }
    const [base, mask] = await Promise.all([
      signTemplateFile(res === "full" ? basePath : previewPathOf(basePath), 600),
      maskPath ? signTemplateFile(res === "full" ? maskPath : maskPreviewPathOf(maskPath), 600) : Promise.resolve(null),
    ]);
    return NextResponse.json({ ok: true, res, template, base, mask }, { headers: { "cache-control": "private, no-store" } });
  } catch (e) {
    return handleApiError(e);
  }
}
