import { requireAdminPage } from "@/lib/auth/session";
import { adminDb } from "@/lib/supabase/admin";
import { formatInZone } from "@/lib/format";
import { Input } from "@/components/ui/form";
import { AdminPage, Table, td } from "@/components/admin/ui";

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requireAdminPage();
  const { q } = await searchParams;
  let query = adminDb().from("audit_log").select("*").order("created_at", { ascending: false }).limit(200);
  if (q) query = query.or(`action.ilike.%${q.replace(/[%_,()]/g, "")}%,target_id.eq.${q.replace(/[%_,()]/g, "")}`);
  const { data } = await query;
  return (
    <AdminPage title="Audit log" description="Every admin action, entitlement change, download and security event.">
      <form className="max-w-sm"><Input name="q" defaultValue={q} placeholder="Filter by action or target id" /></form>
      <Table head={["When", "Actor", "Action", "Target", "Details"]} empty={!data?.length}>
        {(data ?? []).map((a) => (
          <tr key={a.id}>
            <td className={`${td} whitespace-nowrap text-ink-3`}>{formatInZone(a.created_at)}</td>
            <td className={td}>{a.actor_label ?? a.actor_id?.slice(0, 8) ?? "system"}</td>
            <td className={`${td} font-medium`}>{a.action}</td>
            <td className={`${td} font-mono text-xs`}>{a.target_type} {a.target_id}</td>
            <td className={`${td} max-w-sm truncate font-mono text-xs text-ink-3`}>{JSON.stringify(a.details)}</td>
          </tr>
        ))}
      </Table>
    </AdminPage>
  );
}
