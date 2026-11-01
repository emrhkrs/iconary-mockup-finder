import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { getViewer } from "@/lib/access/viewer";
import { adminDb } from "@/lib/supabase/admin";
import { getLibrary } from "@/lib/library";
import { formatInZone, daysUntil } from "@/lib/format";
import { getSetting } from "@/lib/settings";
import { Card, PageHeader, Stat } from "@/components/ui/layout";
import { ButtonLink } from "@/components/ui/button";
import { ClaimBadge } from "@/components/ui/badge";
import { Notice } from "@/components/ui/feedback";

export const metadata: Metadata = { title: "Account", robots: { index: false } };

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ attached?: string; error?: string }> }) {
  const user = await requireUser();
  const { attached, error } = await searchParams;
  const viewer = await getViewer();
  const [lib, tz, claims] = await Promise.all([
    getLibrary(viewer), getSetting<string>("business_timezone", "UTC"),
    adminDb().from("purchase_claims").select("id, receipt_id, status, created_at").eq("claimant_user_id", user.id).order("created_at", { ascending: false }).limit(5),
  ]);
  const m = lib.membership;

  return (
    <div className="space-y-8">
      <PageHeader title={`Hello${user.displayName ? `, ${user.displayName}` : ""}`} description={user.email} />
      {attached && <Notice tone="success" title="Purchases added">Your verified guest purchases are now part of your account.</Notice>}
      {error === "admin_only" && <Notice tone="warning">That area is for ICONARY administrators.</Notice>}
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Purchased bundles" value={lib.bundles.length} />
        <Stat label="Lifetime access" value={lib.lifetime ? "Yes" : "No"} />
        <Stat label="Membership" value={m.active ? "Active" : m.lastEndedAt ? "Ended" : "None"}
          hint={m.active ? `${daysUntil(m.endsAt!)} days left` : undefined} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="font-semibold">Membership</h2>
          {m.active ? (
            <p className="mt-2 text-sm leading-6 text-ink-2">{m.plan} — active until <strong>{formatInZone(m.endsAt!, tz)}</strong>. Membership does not renew automatically.</p>
          ) : (
            <p className="mt-2 text-sm leading-6 text-ink-2">Open every eligible collection and Studio Pro tools. Your purchases stay yours either way.</p>
          )}
          <div className="mt-4"><ButtonLink href={m.active ? "/account/membership" : "/pricing"} variant="secondary" size="sm">{m.active ? "View details" : "See membership"}</ButtonLink></div>
        </Card>
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">Recent Etsy orders</h2>
            <Link href="/account/purchases" className="text-sm text-ink-3 hover:text-ink">All →</Link>
          </div>
          {claims.data?.length ? (
            <ul className="mt-3 divide-y divide-line">
              {claims.data.map((c) => (
                <li key={c.id} className="flex items-center justify-between py-2.5 text-sm"><span className="font-mono">#{c.receipt_id}</span><ClaimBadge status={c.status} /></li>
              ))}
            </ul>
          ) : <p className="mt-2 text-sm text-ink-3">No orders added yet.</p>}
          <div className="mt-4"><ButtonLink href="/account/purchases" size="sm">Add Etsy order</ButtonLink></div>
        </Card>
      </div>
    </div>
  );
}
