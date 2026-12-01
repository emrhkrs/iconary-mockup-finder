import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { adminDb } from "@/lib/supabase/admin";
import { HttpError } from "@/lib/auth/session";
import { handleApiError } from "@/lib/http";
import { requireStudioAdmin } from "@/lib/studio/admin";
import { parseSpec } from "@/lib/studio/types";

/** Reusable settings (print area, shading, displacement) for related mockups. */
export async function GET() {
  try {
    await requireStudioAdmin();
    const { data } = await adminDb().from("template_presets").select("id, name, spec").order("name");
    return NextResponse.json({ ok: true, presets: data ?? [] });
  } catch (e) {
    return handleApiError(e);
  }
}

export async function POST(request: NextRequest) {
  try {
    await requireStudioAdmin();
    const body = z.object({ name: z.string().trim().min(1).max(80), spec: z.unknown() }).parse(await request.json());
    let spec;
    try { spec = parseSpec(body.spec); } catch { throw new HttpError(400, "Invalid settings."); }
    const { error } = await adminDb().from("template_presets").upsert({ name: body.name, spec }, { onConflict: "name" });
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleApiError(e);
  }
}
