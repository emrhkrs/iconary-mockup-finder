import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/session";
import { adminDb } from "@/lib/supabase/admin";
import { formatDate } from "@/lib/format";
import { Card, PageHeader } from "@/components/ui/layout";
import { ClaimBadge } from "@/components/ui/badge";
import { Notice } from "@/components/ui/feedback";
import { AccountClaimForm } from "@/components/access/forms";

export const metadata: Metadata = { title: "Purchases", robots: { index: false } };

const RESULT: Record<string, { tone: "success" | "warning"; title: string; body: string }> = {
  approved: { tone: "success", title: "Order verified", body: "The mockups from this order are now in My Library." },
  pending: { tone: "warning", title: "Order received — in review", body: "We couldn’t verify this order automatically, so our team will check it. You’ll get an email when it’s approved, usually within one business day." },
  conflict: { tone: "warning", title: "Order received — in review", body: "This order needs a manual check. We’ll email you when it’s resolved." },
  needs_info: { tone: "warning", title: "More information needed", body: "Our team has asked for more details about this order. Check the note below." },
};

export default async function PurchasesPage({ searchParams }: { searchParams: Promise<{ claim?: string; duplicate?: string; bundle?: string }> }) {
  const user = await requireUser("/account/purchases");
  const { claim, duplicate, bundle } = await searchParams;
  const { data: claims } = await adminDb().from("purchase_claims")
    .select("id, receipt_id, status, info_request, created_at, decided_at").eq("claimant_user_id", user.id).order("created_at", { ascending: false });
  const current = claims?.find((c) => c.id === claim);

  return (
    <div className="space-y-8">
      <PageHeader title="Purchases" description="Add every Etsy order you’ve placed with ICONARY — including old ones. Each verified order is added to your library." />
      {current && RESULT[current.status] && (
        <Notice tone={RESULT[current.status].tone} title={duplicate ? "You’ve already added this order" : RESULT[current.status].title}>{RESULT[current.status].body}</Notice>
      )}
      {!user.emailVerified && <Notice tone="warning">Please confirm your email address before adding orders.</Notice>}
      <div className="grid gap-8 lg:grid-cols-[1fr_1.2fr]">
        <Card className="p-5 sm:p-6">
          <h2 className="text-lg font-semibold">Add Etsy order</h2>
          <p className="mt-1 mb-5 text-sm text-ink-3">Orders placed with {user.email} on Etsy are usually verified instantly.</p>
          <AccountClaimForm bundle={bundle} />
        </Card>
        <section>
          <h2 className="text-lg font-semibold">Your orders</h2>
          {claims?.length ? (
            <ul className="mt-4 divide-y divide-line rounded-[var(--radius-lg)] border border-line bg-surface">
              {claims.map((c) => (
                <li key={c.id} className="px-4 py-3.5">
                  <div className="flex items-center justify-between gap-3">
                    <div><p className="font-mono text-sm">Order #{c.receipt_id}</p><p className="text-xs text-ink-3">Added {formatDate(c.created_at)}</p></div>
                    <ClaimBadge status={c.status} />
                  </div>
                  {c.status === "needs_info" && c.info_request && <p className="mt-2 rounded-md bg-warning-soft px-3 py-2 text-sm text-warning">{c.info_request}</p>}
                </li>
              ))}
            </ul>
          ) : <p className="mt-3 text-sm text-ink-3">No orders yet.</p>}
        </section>
      </div>
    </div>
  );
}
