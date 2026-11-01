import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { requireAdminApi } from "@/lib/auth/session";
import { publicEnv, serverEnv } from "@/lib/env";
import { exchangeToken, saveTokens } from "@/lib/etsy/client";
import { safeEqual } from "@/lib/security/tokens";
import { audit } from "@/lib/audit";

export async function GET(request: NextRequest) {
  const back = (msg: string, tone = "err") => NextResponse.redirect(new URL(`/admin/settings?${tone}=${encodeURIComponent(msg)}`, request.url));
  try {
    const actor = await requireAdminApi(null);
    const jar = await cookies();
    const state = request.nextUrl.searchParams.get("state");
    const code = request.nextUrl.searchParams.get("code");
    const verifier = jar.get("etsy_pkce")?.value;
    if (!code || !verifier || !safeEqual(state, jar.get("etsy_state")?.value)) return back("Etsy connection failed (state mismatch). Try again.");
    const tokens = await exchangeToken({ grant_type: "authorization_code", redirect_uri: `${publicEnv.siteUrl()}/api/admin/etsy/callback`, code, code_verifier: verifier });
    await saveTokens({ ...tokens, shop_id: serverEnv.etsy().shopId });
    jar.delete("etsy_pkce");
    jar.delete("etsy_state");
    await audit({ actorId: actor.id, actorLabel: actor.label, action: "etsy.connect" });
    return back("Etsy shop connected", "ok");
  } catch (e) {
    console.error(e);
    return back("Etsy connection failed");
  }
}
