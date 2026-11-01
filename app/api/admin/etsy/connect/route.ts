import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createHash } from "node:crypto";
import { requireAdminApi } from "@/lib/auth/session";
import { handleApiError } from "@/lib/http";
import { publicEnv, serverEnv } from "@/lib/env";
import { randomToken } from "@/lib/security/tokens";

/** Starts Etsy OAuth 2.0 (PKCE). Admin session required (legacy password not accepted here). */
export async function GET() {
  try {
    const actor = await requireAdminApi(null);
    if (!actor.id) throw new Error("admin session required");
    const keystring = serverEnv.etsy().keystring;
    if (!keystring) return NextResponse.json({ ok: false, message: "ETSY_API_KEYSTRING is not set." }, { status: 400 });
    const verifier = randomToken(48);
    const state = randomToken(16);
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    const jar = await cookies();
    const opts = { httpOnly: true, secure: serverEnv.isProduction(), sameSite: "lax" as const, path: "/api/admin/etsy", maxAge: 600 };
    jar.set("etsy_pkce", verifier, opts);
    jar.set("etsy_state", state, opts);
    const url = new URL("https://www.etsy.com/oauth/connect");
    url.search = new URLSearchParams({
      response_type: "code", client_id: keystring, redirect_uri: `${publicEnv.siteUrl()}/api/admin/etsy/callback`,
      scope: "transactions_r listings_r", state, code_challenge: challenge, code_challenge_method: "S256",
    }).toString();
    return NextResponse.redirect(url);
  } catch (e) {
    return handleApiError(e);
  }
}
