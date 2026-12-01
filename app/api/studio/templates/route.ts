import { NextRequest, NextResponse } from "next/server";
import { getViewer } from "@/lib/access/viewer";
import { listTemplates } from "@/lib/studio/server";
import { handleApiError } from "@/lib/http";

/** Published Studio templates with the viewer's access for each (server-decided). */
export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const viewer = await getViewer();
    const templates = await listTemplates(viewer, {
      garment: sp.get("garment")?.slice(0, 20) || undefined,
      group: sp.get("group")?.slice(0, 60) || undefined,
      q: sp.get("q")?.slice(0, 80) || undefined,
      accessibleOnly: sp.get("mine") === "1",
    });
    return NextResponse.json({ ok: true, templates }, { headers: { "cache-control": "private, no-store" } });
  } catch (e) {
    return handleApiError(e);
  }
}
