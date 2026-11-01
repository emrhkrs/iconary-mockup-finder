import { NextRequest, NextResponse } from "next/server";
import { serverEnv } from "@/lib/env";
import { safeEqual } from "@/lib/security/tokens";
import { runMembershipNotifications } from "@/lib/membership/service";

/** Vercel Cron (see vercel.json). Idempotent: safe to run repeatedly or concurrently. */
export async function GET(request: NextRequest) {
  const secret = serverEnv.cronSecret();
  const auth = request.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!secret || !safeEqual(auth, secret)) return NextResponse.json({ ok: false }, { status: 401 });
  const results = await runMembershipNotifications();
  return NextResponse.json({ ok: true, ...results });
}
