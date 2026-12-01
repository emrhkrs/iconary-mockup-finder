import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { adminDb } from "@/lib/supabase/admin";
import { HttpError } from "@/lib/auth/session";
import { handleApiError } from "@/lib/http";
import { requireStudioAdmin } from "@/lib/studio/admin";

/** Signed direct-to-storage upload (avoids serverless body-size limits for large mockup photos). */
export async function POST(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    await requireStudioAdmin();
    const { id } = await ctx.params;
    const { kind } = z.object({ kind: z.enum(["base", "mask"]) }).parse(await request.json());
    const { data: row } = await adminDb().from("studio_templates").select("id").eq("id", id).maybeSingle();
    if (!row) throw new HttpError(404, "Template not found.");
    const path = `${id}/${kind}-upload`;
    await adminDb().storage.from("templates").remove([path]);
    const { data, error } = await adminDb().storage.from("templates").createSignedUploadUrl(path);
    if (error || !data) throw error ?? new Error("upload url failed");
    return NextResponse.json({ ok: true, path, token: data.token });
  } catch (e) {
    return handleApiError(e);
  }
}
