import "server-only";
import { cookies } from "next/headers";
import { adminDb } from "@/lib/supabase/admin";
import { randomToken, sha256 } from "@/lib/security/tokens";
import { serverEnv } from "@/lib/env";
import { getSetting } from "@/lib/settings";

export const GUEST_COOKIE = "iconary_guest";
const MAGIC_LINK_TTL_MINUTES = 24 * 60;

export type GuestGrant = { id: string; email: string; expiresAt: string };

/** Resolves the guest grant from the httpOnly cookie. The cookie holds a random token; only its hash is stored. */
export async function getGuestGrant(): Promise<GuestGrant | null> {
  const token = (await cookies()).get(GUEST_COOKIE)?.value;
  if (!token || token.length < 20) return null;
  const { data } = await adminDb()
    .from("guest_access_grants")
    .select("id, email, expires_at, revoked_at, converted_user_id")
    .eq("token_hash", sha256(token))
    .maybeSingle();
  if (!data || data.revoked_at || data.converted_user_id || new Date(data.expires_at) <= new Date()) return null;
  return { id: data.id, email: data.email, expiresAt: data.expires_at };
}

/** Rotates the grant's session token, extends its validity and sets the cookie. */
export async function startGuestSession(grantId: string) {
  const token = randomToken();
  const days = await getSetting<number>("guest_grant_days", 30);
  const expiresAt = new Date(Date.now() + days * 86400_000);
  const { error } = await adminDb()
    .from("guest_access_grants")
    .update({ token_hash: sha256(token), expires_at: expiresAt.toISOString(), last_used_at: new Date().toISOString() })
    .eq("id", grantId)
    .is("revoked_at", null)
    .is("converted_user_id", null);
  if (error) throw error;
  (await cookies()).set(GUEST_COOKIE, token, {
    httpOnly: true,
    secure: serverEnv.isProduction(),
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export async function endGuestSession() {
  (await cookies()).delete(GUEST_COOKIE);
}

/** Creates a single-use email link that opens a guest session. Returns the raw token (email it, never log it). */
export async function createGuestMagicLink(grantId: string) {
  const token = randomToken();
  const { error } = await adminDb().from("guest_magic_links").insert({
    token_hash: sha256(token),
    grant_id: grantId,
    expires_at: new Date(Date.now() + MAGIC_LINK_TTL_MINUTES * 60_000).toISOString(),
  });
  if (error) throw error;
  return token;
}

/** Consumes a magic link. Returns the grant id or null if invalid/expired/used. */
export async function consumeGuestMagicLink(token: string) {
  const db = adminDb();
  const { data } = await db
    .from("guest_magic_links")
    .update({ used_at: new Date().toISOString() })
    .eq("token_hash", sha256(token))
    .is("used_at", null)
    .gt("expires_at", new Date().toISOString())
    .select("grant_id")
    .maybeSingle();
  if (!data) return null;
  const { data: grant } = await db
    .from("guest_access_grants").select("id, revoked_at, converted_user_id").eq("id", data.grant_id).maybeSingle();
  if (!grant || grant.revoked_at || grant.converted_user_id) return null;
  return grant.id as string;
}
