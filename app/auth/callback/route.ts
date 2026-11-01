import { NextRequest, NextResponse } from "next/server";
import { userDb } from "@/lib/supabase/server";
import { adminDb } from "@/lib/supabase/admin";
import { getGuestGrant, endGuestSession } from "@/lib/guest/session";
import { track } from "@/lib/analytics";

/**
 * Completes email-link sign-in (PKCE code) and then attaches guest purchases:
 *  - grants whose verified email equals the confirmed account email (automatic), and
 *  - the grant in this browser's guest cookie (the cookie proves the visitor already verified it).
 */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const nextParam = url.searchParams.get("next") ?? "/account";
  const next = nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/account";
  const supabase = await userDb();

  const code = url.searchParams.get("code");
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return NextResponse.redirect(new URL("/sign-in?error=link", url));
  }
  const { data } = await supabase.auth.getUser();
  if (!data.user) return NextResponse.redirect(new URL("/sign-in?error=link", url));

  const db = adminDb();
  const { data: attached } = await db.rpc("attach_guest_grants_for_user", { p_user_id: data.user.id });
  const guest = await getGuestGrant();
  if (guest) {
    await db.rpc("attach_guest_grant", { p_grant_id: guest.id, p_user_id: data.user.id });
    await endGuestSession();
  }
  const isNew = Date.now() - new Date(data.user.created_at).getTime() < 10 * 60_000;
  if (isNew) await track("account_created", { from_guest: Boolean(guest || attached) }, data.user.id);
  const dest = new URL(next, url);
  if (guest || (typeof attached === "number" && attached > 0)) dest.searchParams.set("attached", "1");
  return NextResponse.redirect(dest);
}
