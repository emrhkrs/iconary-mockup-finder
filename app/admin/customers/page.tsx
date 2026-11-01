import { isoFromNow } from "@/lib/time";
import Link from "next/link";
import { requireAdminPage } from "@/lib/auth/session";
import { adminDb } from "@/lib/supabase/admin";
import { parseReceiptId } from "@/lib/etsy/parse";
import { formatDate } from "@/lib/format";
import { Input } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AdminPage, Table, td } from "@/components/admin/ui";

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requireAdminPage();
  const { q = "" } = await searchParams;
  const db = adminDb();
  let ids: string[] | null = null;
  const receipt = parseReceiptId(q);
  if (receipt) {
    const { data } = await db.from("purchase_claims").select("claimant_user_id").eq("receipt_id", receipt).not("claimant_user_id", "is", null);
    ids = (data ?? []).map((r) => r.claimant_user_id as string);
  }
  let query = db.from("profiles").select("id, email, display_name, role, created_at").order("created_at", { ascending: false }).limit(50);
  if (ids) query = query.in("id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
  else if (/^[0-9a-f-]{36}$/.test(q)) query = query.eq("id", q);
  else if (q) query = query.ilike("email", `%${q.replace(/[%_,()]/g, "")}%`);
  const { data: users } = await query;
  const now = isoFromNow();
  const { data: members } = await db.from("membership_grants").select("user_id").eq("status", "active").lte("starts_at", now).gt("ends_at", now).in("user_id", (users ?? []).map((u) => u.id));
  const memberSet = new Set((members ?? []).map((m) => m.user_id));

  return (
    <AdminPage title="Customers" description="Search by email, user ID or Etsy order number.">
      <form className="flex max-w-lg gap-2"><Input name="q" defaultValue={q} placeholder="Email, user ID or order number" /><Button variant="secondary">Search</Button></form>
      <Table head={["Email", "Name", "Role", "Membership", "Joined"]} empty={!users?.length}>
        {(users ?? []).map((u) => (
          <tr key={u.id} className="hover:bg-paper">
            <td className={td}><Link href={`/admin/customers/${u.id}`} className="font-medium underline-offset-4 hover:underline">{u.email}</Link></td>
            <td className={td}>{u.display_name ?? "—"}</td>
            <td className={td}>{u.role === "admin" ? <Badge tone="danger">admin</Badge> : "customer"}</td>
            <td className={td}>{memberSet.has(u.id) ? <Badge tone="accent">active</Badge> : "—"}</td>
            <td className={`${td} text-ink-3`}>{formatDate(u.created_at)}</td>
          </tr>
        ))}
      </Table>
    </AdminPage>
  );
}
