import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { userDb } from "@/lib/supabase/server";
import { adminDb } from "@/lib/supabase/admin";
import { serverEnv } from "@/lib/env";
import { safeEqual } from "@/lib/security/tokens";
import { audit } from "@/lib/audit";

export type SessionUser = {
  id: string;
  email: string;
  emailVerified: boolean;
  role: "customer" | "admin";
  displayName: string | null;
};

/** The signed-in user (validated with the auth server, not just the cookie), or null. */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const supabase = await userDb();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  const { data: profile, error: profileError } = await adminDb()
    .from("profiles").select("role, display_name").eq("id", data.user.id).maybeSingle();
  if (profileError) throw profileError;
  return {
    id: data.user.id,
    email: data.user.email ?? "",
    emailVerified: Boolean(data.user.email_confirmed_at),
    role: profile?.role === "admin" ? "admin" : "customer",
    displayName: profile?.display_name ?? null,
  };
});

export async function requireUser(next = "/account") {
  const user = await getSessionUser();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(next)}`);
  return user;
}

export async function requireAdminPage() {
  const user = await requireUser("/admin");
  if (user.role !== "admin") redirect("/account?error=admin_only");
  return user;
}

export type AdminActor = { id: string | null; label: string };

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/**
 * Admin authorization for API routes.
 * Preferred: a signed-in user with role 'admin'.
 * Transitional: the legacy shared ADMIN_PASSWORD (constant-time compare, audited) unless
 * LEGACY_ADMIN_PASSWORD_ENABLED=false.
 */
export async function requireAdminApi(legacyPassword?: string | null): Promise<AdminActor> {
  const user = await getSessionUser();
  if (user?.role === "admin") return { id: user.id, label: `admin:${user.email}` };

  const legacy = serverEnv.legacyAdminPassword();
  if (legacy && legacyPassword && safeEqual(legacyPassword, legacy)) {
    return { id: null, label: "legacy-password" };
  }
  if (legacyPassword) {
    await audit({ action: "admin.auth_failed", actorLabel: "legacy-password", details: {} });
  }
  throw new HttpError(user ? 403 : 401, user ? "Admin access required." : "Please sign in as an administrator.");
}
