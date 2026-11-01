import "server-only";
import { adminDb } from "@/lib/supabase/admin";
import { listBundles, searchMockups, type BundleSummary, type Page, type PublicMockup } from "@/lib/catalog/queries";
import type { Viewer } from "@/lib/access/viewer";

export type MembershipState = {
  active: boolean;
  plan: string | null;
  startsAt: string | null;
  endsAt: string | null;
  lastEndedAt: string | null;
};

export type Library = {
  bundles: BundleSummary[];
  mockupIds: number[];
  lifetime: boolean;
  membership: MembershipState;
};

/** What the viewer owns (purchases + lifetime) and their membership state. Server-side only. */
export async function getLibrary(v: Viewer): Promise<Library> {
  const db = adminDb();
  const emptyMembership: MembershipState = { active: false, plan: null, startsAt: null, endsAt: null, lastEndedAt: null };
  if (!v.user && !v.guest) return { bundles: [], mockupIds: [], lifetime: false, membership: emptyMembership };

  let q = db.from("entitlements").select("scope, bundle_id, mockup_id, starts_at, ends_at").is("revoked_at", null);
  q = v.user ? q.eq("user_id", v.user.id) : q.eq("guest_grant_id", v.guest!.id);
  const { data: ents } = await q;
  const now = Date.now();
  const active = (ents ?? []).filter((e) => new Date(e.starts_at).getTime() <= now && (!e.ends_at || new Date(e.ends_at).getTime() > now));
  const bundleIds = active.filter((e) => e.scope === "bundle").map((e) => Number(e.bundle_id));
  const mockupIds = active.filter((e) => e.scope === "mockup").map((e) => Number(e.mockup_id));
  const lifetime = active.some((e) => e.scope === "whole_shop_lifetime");

  let bundles: BundleSummary[] = [];
  if (bundleIds.length) {
    // Purchased bundles are shown even if archived later.
    bundles = await listBundlesIncludingArchived(bundleIds);
  }

  let membership = emptyMembership;
  if (v.user) {
    const { data: grants } = await db.from("membership_grants")
      .select("starts_at, ends_at, status, membership_plans(name)").eq("user_id", v.user.id).eq("status", "active")
      .order("ends_at", { ascending: false }).limit(5);
    const current = (grants ?? []).find((g) => new Date(g.starts_at).getTime() <= now && new Date(g.ends_at).getTime() > now);
    const latest = grants?.[0];
    membership = {
      active: Boolean(current),
      plan: (current?.membership_plans as unknown as { name: string } | null)?.name ?? null,
      startsAt: current?.starts_at ?? null,
      endsAt: current ? (latest?.ends_at ?? current.ends_at) : null,
      lastEndedAt: !current && latest ? latest.ends_at : null,
    };
  }
  return { bundles, mockupIds, lifetime, membership };
}

async function listBundlesIncludingArchived(ids: number[]): Promise<BundleSummary[]> {
  const active = await listBundles({ ids, pageSize: 60 });
  const found = new Set(active.items.map((b) => b.id));
  const missing = ids.filter((id) => !found.has(id));
  if (!missing.length) return active.items;
  const { data } = await adminDb().from("bundles").select("id, slug, title, description, cover_image, category, membership_included, studio_compatible, listed_item_count, garment_model_id, status").in("id", missing);
  return [...active.items, ...(data ?? []).map((b) => ({ ...b, item_count: 0, etsy_url: null, garment: null }) as BundleSummary)];
}

/** Every individually purchased mockup + every mockup inside purchased bundles (paged). */
export async function ownedMockups(v: Viewer, page = 1, pageSize = 24): Promise<Page<PublicMockup>> {
  const db = adminDb();
  const { data } = await db.rpc("accessible_mockup_ids", { p_user: v.user?.id ?? null, p_guest: v.guest?.id ?? null });
  const ids = ((data ?? []) as { mockup_id: number; reason: string }[]).filter((r) => r.reason === "purchased").map((r) => Number(r.mockup_id));
  return searchMockups({ ids, page, pageSize, sort: "newest" });
}
