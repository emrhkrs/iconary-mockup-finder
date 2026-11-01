import { isoFromNow } from "@/lib/time";
import Link from "next/link";
import { getSessionUser } from "@/lib/auth/session";
import { adminDb } from "@/lib/supabase/admin";
import { formatDate } from "@/lib/format";
import { Stat } from "@/components/ui/layout";
import { ButtonLink } from "@/components/ui/button";
import { Notice } from "@/components/ui/feedback";
import { AdminPage, Section } from "@/components/admin/ui";

async function count(table: string, f?: (q: any) => any) { // eslint-disable-line @typescript-eslint/no-explicit-any
  let q = adminDb().from(table).select("*", { count: "exact", head: true });
  if (f) q = f(q);
  return (await q).count ?? 0;
}

export default async function AdminOverview() {
  const user = await getSessionUser();
  if (user?.role !== "admin") {
    return (
      <div className="mx-auto max-w-xl space-y-6 py-10">
        <h1 className="text-2xl font-semibold">ICONARY Admin</h1>
        <Notice title="Sign in with an admin account">Customer, order and membership tools require an ICONARY admin account. <Link href="/sign-in?next=/admin" className="underline">Sign in</Link></Notice>
        <Section title="Catalog tools (transitional password access)">
          <div className="flex flex-wrap gap-2"><ButtonLink href="/admin/manage" variant="secondary">Manage mockups</ButtonLink><ButtonLink href="/admin/batch-add" variant="secondary">Batch add</ButtonLink><ButtonLink href="/admin/autofill" variant="secondary">Auto fill</ButtonLink></div>
        </Section>
      </div>
    );
  }
  const now = isoFromNow();
  const in7 = isoFromNow(7 * 86400_000);
  const ago30 = isoFromNow(-30 * 86400_000);
  const db = adminDb();
  const [users, pending, conflicts, activeM, expiring, expired, bundles, mockups, studio, failed, recentAudit, recentClaims] = await Promise.all([
    count("profiles"),
    count("purchase_claims", (q) => q.in("status", ["pending", "needs_info"])),
    count("purchase_claims", (q) => q.eq("status", "conflict")),
    count("membership_grants", (q) => q.eq("status", "active").lte("starts_at", now).gt("ends_at", now)),
    count("membership_grants", (q) => q.eq("status", "active").gt("ends_at", now).lte("ends_at", in7)),
    count("membership_grants", (q) => q.eq("status", "active").lte("ends_at", now).gt("ends_at", ago30)),
    count("bundles", (q) => q.eq("status", "active")),
    count("mockups", (q) => q.eq("status", "active")),
    count("mockups", (q) => q.eq("studio_status", "published")),
    count("notification_log", (q) => q.eq("status", "failed")),
    db.from("audit_log").select("id, action, actor_label, target_type, target_id, created_at").order("created_at", { ascending: false }).limit(8),
    db.from("purchase_claims").select("id, receipt_id, status, created_at").in("status", ["pending", "conflict", "needs_info"]).order("created_at").limit(6),
  ]);

  return (
    <AdminPage title="Overview" description="Today’s operational picture.">
      {(pending > 0 || conflicts > 0 || failed > 0) && (
        <Notice tone="warning" title="Needs attention">
          {pending > 0 && <><Link href="/admin/claims" className="underline">{pending} order claim(s) waiting for review</Link>. </>}
          {conflicts > 0 && <><Link href="/admin/claims?status=conflict" className="underline">{conflicts} ownership conflict(s)</Link>. </>}
          {failed > 0 && <Link href="/admin/notifications?status=failed" className="underline">{failed} email(s) failed to send.</Link>}
        </Notice>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Registered users" value={users} />
        <Stat label="Pending claims" value={pending} hint={conflicts ? `${conflicts} conflicts` : undefined} />
        <Stat label="Active members" value={activeM} />
        <Stat label="Expiring in 7 days" value={expiring} />
        <Stat label="Expired (30 days)" value={expired} />
        <Stat label="Active bundles" value={bundles} />
        <Stat label="Active mockups" value={mockups} />
        <Stat label="Studio templates" value={studio} />
        <Stat label="Failed emails" value={failed} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Oldest open claims" aside={<Link href="/admin/claims" className="text-sm text-ink-3 hover:text-ink">Queue →</Link>}>
          {recentClaims.data?.length ? (
            <ul className="divide-y divide-line text-sm">{recentClaims.data.map((c) => (
              <li key={c.id} className="flex justify-between py-2"><Link href={`/admin/claims/${c.id}`} className="font-mono hover:underline">#{c.receipt_id}</Link><span className="text-ink-3">{c.status} · {formatDate(c.created_at)}</span></li>
            ))}</ul>
          ) : <p className="text-sm text-ink-3">Queue is empty.</p>}
        </Section>
        <Section title="Recent activity" aside={<Link href="/admin/audit" className="text-sm text-ink-3 hover:text-ink">Audit log →</Link>}>
          <ul className="divide-y divide-line text-sm">{(recentAudit.data ?? []).map((a) => (
            <li key={a.id} className="flex justify-between gap-3 py-2"><span><span className="font-medium">{a.action}</span> <span className="text-ink-3">{a.target_type} {a.target_id?.slice(0, 12)}</span></span><span className="shrink-0 text-ink-3">{formatDate(a.created_at)}</span></li>
          ))}</ul>
        </Section>
      </div>
    </AdminPage>
  );
}
