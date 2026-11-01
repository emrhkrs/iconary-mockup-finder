import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/session";
import { userDb } from "@/lib/supabase/server";
import { formatDate } from "@/lib/format";
import { PageHeader } from "@/components/ui/layout";
import { EmptyState } from "@/components/ui/feedback";

export const metadata: Metadata = { title: "Notifications", robots: { index: false } };

export default async function NotificationsPage() {
  await requireUser("/account/notifications");
  const db = await userDb(); // RLS: only this user's in-app notifications
  const { data } = await db.from("notification_log").select("id, subject, body_text, read_at, created_at").order("created_at", { ascending: false }).limit(50);
  const unread = (data ?? []).filter((n) => !n.read_at).map((n) => n.id);
  if (unread.length) await db.from("notification_log").update({ read_at: new Date().toISOString() }).in("id", unread);
  return (
    <div className="space-y-8">
      <PageHeader title="Notifications" />
      {data?.length ? (
        <ul className="divide-y divide-line rounded-[var(--radius-lg)] border border-line bg-surface">
          {data.map((n) => (
            <li key={n.id} className="flex gap-3 px-4 py-4">
              <span aria-hidden className={`mt-2 h-2 w-2 shrink-0 rounded-full ${n.read_at ? "bg-transparent" : "bg-accent"}`} />
              <div><p className="text-sm font-medium">{n.subject}</p><p className="mt-0.5 text-sm text-ink-3">{n.body_text}</p><p className="mt-1 text-xs text-ink-4">{formatDate(n.created_at)}</p></div>
            </li>
          ))}
        </ul>
      ) : <EmptyState title="You’re all caught up">Order approvals and membership updates will appear here.</EmptyState>}
    </div>
  );
}
