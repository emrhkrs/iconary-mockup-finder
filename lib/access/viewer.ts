import "server-only";
import { cache } from "react";
import { getSessionUser, type SessionUser } from "@/lib/auth/session";
import { getGuestGrant, type GuestGrant } from "@/lib/guest/session";
import { adminDb } from "@/lib/supabase/admin";

export type AccessReason = "purchased" | "lifetime" | "membership";

export type Viewer = {
  user: SessionUser | null;
  /** Only set when nobody is signed in: signed-in users act as themselves. */
  guest: GuestGrant | null;
};

export const getViewer = cache(async (): Promise<Viewer> => {
  const user = await getSessionUser();
  if (user) return { user, guest: null };
  return { user: null, guest: await getGuestGrant() };
});

function owner(v: Viewer) {
  return { p_user: v.user?.id ?? null, p_guest: v.guest?.id ?? null };
}

export function hasOwner(v: Viewer) {
  return Boolean(v.user || v.guest);
}

/** Server-side source of truth for a single mockup. */
export async function mockupAccess(v: Viewer, mockupId: number): Promise<AccessReason | null> {
  if (!hasOwner(v)) return null;
  const { data, error } = await adminDb().rpc("mockup_access_reason", { p_mockup: mockupId, ...owner(v) });
  if (error) throw error;
  return (data as AccessReason | null) ?? null;
}

export async function bundleAccess(v: Viewer, bundleId: number): Promise<AccessReason | null> {
  if (!hasOwner(v)) return null;
  const { data, error } = await adminDb().rpc("bundle_access_reason", { p_bundle: bundleId, ...owner(v) });
  if (error) throw error;
  return (data as AccessReason | null) ?? null;
}

/** Access reasons for a page of mockups (one round trip). */
export async function accessMap(v: Viewer, mockupIds: number[]): Promise<Map<number, AccessReason>> {
  const map = new Map<number, AccessReason>();
  if (!hasOwner(v) || mockupIds.length === 0) return map;
  const { data, error } = await adminDb().rpc("mockup_access_reasons", { p_ids: mockupIds, ...owner(v) });
  if (error) throw error;
  for (const row of (data ?? []) as { mockup_id: number; reason: AccessReason | null }[]) {
    if (row.reason) map.set(Number(row.mockup_id), row.reason);
  }
  return map;
}

export type Allowances = { tier: "visitor" | "guest" | "free" | "lifetime" | "member"; studio_pro?: boolean; max_projects?: number | null; max_batch?: number | null };

export async function allowances(v: Viewer): Promise<Allowances> {
  const { data, error } = await adminDb().rpc("feature_allowances", owner(v));
  if (error) throw error;
  return data as Allowances;
}
