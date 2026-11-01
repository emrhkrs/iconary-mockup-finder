import { requestNow } from "@/lib/time";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/session";
import { adminDb } from "@/lib/supabase/admin";
import { getSetting } from "@/lib/settings";
import { formatInZone } from "@/lib/format";
import { Card, PageHeader } from "@/components/ui/layout";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/feedback";

export const metadata: Metadata = { title: "Membership", robots: { index: false } };

export default async function MembershipPage() {
  const user = await requireUser("/account/membership");
  const [tz, { data: grants }] = await Promise.all([
    getSetting<string>("business_timezone", "UTC"),
    adminDb().from("membership_grants").select("id, status, starts_at, ends_at, payment_provider, membership_plans(name)").eq("user_id", user.id).order("starts_at", { ascending: false }),
  ]);
  const now = requestNow();
  const state = (g: { status: string; starts_at: string; ends_at: string }) =>
    g.status !== "active" ? g.status : new Date(g.ends_at).getTime() <= now ? "expired" : new Date(g.starts_at).getTime() > now ? "scheduled" : "active";

  return (
    <div className="space-y-8">
      <PageHeader title="Membership" description="Membership periods are fixed and do not renew automatically. Times are shown in the timezone used for your membership."
        actions={<ButtonLink href="/pricing" variant="secondary">Membership options</ButtonLink>} />
      {grants?.length ? (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="border-b border-line text-left text-ink-3"><tr><th className="px-4 py-3 font-medium">Plan</th><th className="px-4 py-3 font-medium">Starts</th><th className="px-4 py-3 font-medium">Ends</th><th className="px-4 py-3 font-medium">Status</th></tr></thead>
            <tbody className="divide-y divide-line">
              {grants.map((g) => {
                const s = state(g);
                return (
                  <tr key={g.id}>
                    <td className="px-4 py-3">{(g.membership_plans as unknown as { name: string } | null)?.name}</td>
                    <td className="px-4 py-3 tabular-nums">{formatInZone(g.starts_at, tz)}</td>
                    <td className="px-4 py-3 tabular-nums">{formatInZone(g.ends_at, tz)}</td>
                    <td className="px-4 py-3"><Badge tone={s === "active" ? "accent" : s === "scheduled" ? "neutral" : s === "expired" ? "neutral" : "danger"}>{s[0].toUpperCase() + s.slice(1)}</Badge></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      ) : (
        <EmptyState title="No membership yet" action={<ButtonLink href="/pricing">See membership</ButtonLink>}>Membership opens every eligible collection and Studio Pro tools for a fixed period.</EmptyState>
      )}
    </div>
  );
}
