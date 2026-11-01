import { isoFromNow } from "@/lib/time";
import { requireAdminPage } from "@/lib/auth/session";
import { adminDb } from "@/lib/supabase/admin";
import { formatInZone } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AdminPage, Section, Table, Tabs, td } from "@/components/admin/ui";
import { retryNotificationAction } from "../actions";

export default async function NotificationsAdmin({ searchParams }: { searchParams: Promise<{ status?: string; ok?: string; err?: string }> }) {
  await requireAdminPage();
  const sp = await searchParams;
  const db = adminDb();
  let q = db.from("notification_log").select("id, to_email, type, subject, status, attempts, last_error, created_at, sent_at").eq("channel", "email").order("created_at", { ascending: false }).limit(150);
  if (sp.status) q = q.eq("status", sp.status);
  const [{ data }, { data: upcoming }] = await Promise.all([q, db.rpc("due_membership_notifications", { p_now: isoFromNow(7 * 86400_000) })]);
  return (
    <AdminPage title="Notifications" flash={sp} description="Transactional email history. Each message has a unique key and is never sent twice.">
      <Section title="Membership reminders due in the next 7 days">
        {upcoming?.length ? <ul className="text-sm">{(upcoming as { dedupe_key: string; type: string; ends_at: string }[]).map((u) => <li key={u.dedupe_key} className="py-1">{u.type.replace(/_/g, " ")} · ends {formatInZone(u.ends_at)}</li>)}</ul> : <p className="text-sm text-ink-3">None.</p>}
      </Section>
      <Tabs current={`/admin/notifications${sp.status ? `?status=${sp.status}` : ""}`} items={[["/admin/notifications", "All"], ["/admin/notifications?status=failed", "Failed"], ["/admin/notifications?status=sent", "Sent"]]} />
      <Table head={["When", "To", "Type", "Subject", "Status", ""]} empty={!data?.length}>
        {(data ?? []).map((n) => (
          <tr key={n.id}>
            <td className={`${td} whitespace-nowrap text-ink-3`}>{formatInZone(n.created_at)}</td>
            <td className={td}>{n.to_email}</td>
            <td className={td}>{n.type}</td>
            <td className={td}>{n.subject}</td>
            <td className={td}><Badge tone={n.status === "sent" ? "success" : n.status === "failed" ? "danger" : "neutral"}>{n.status}</Badge>{n.last_error && <p className="mt-1 max-w-xs truncate text-xs text-danger">{n.last_error}</p>}</td>
            <td className={td}>{n.status === "failed" && <form action={retryNotificationAction}><input type="hidden" name="id" value={n.id} /><Button size="sm" variant="secondary">Retry</Button></form>}</td>
          </tr>
        ))}
      </Table>
    </AdminPage>
  );
}
