import { NextRequest, NextResponse } from "next/server";
import { userDb } from "@/lib/supabase/server";
import { endGuestSession } from "@/lib/guest/session";

export async function POST(request: NextRequest) {
  const supabase = await userDb();
  await supabase.auth.signOut();
  await endGuestSession();
  return NextResponse.redirect(new URL("/", request.url), { status: 303 });
}
