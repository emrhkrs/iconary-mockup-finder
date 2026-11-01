import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/supabase/admin";
import { requireAdminApi } from "@/lib/auth/session";
import { handleApiError } from "@/lib/http";

/** Admin-only health check (was public). */
export async function GET(request: NextRequest) {
  try {
    await requireAdminApi(request.headers.get("x-admin-password"));
    const { count, error } = await adminDb().from("mockups").select("id", { count: "exact", head: true });
    if (error) throw error;
    return NextResponse.json({ ok: true, message: "Supabase connection works", mockupCount: count ?? 0 });
  } catch (error) {
    return handleApiError(error);
  }
}
