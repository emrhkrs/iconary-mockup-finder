import Link from "next/link";
import { requireAdminPage } from "@/lib/auth/session";
import { adminDb } from "@/lib/supabase/admin";
import { parseReceiptId } from "@/lib/etsy/parse";
import { formatDate } from "@/lib/format";
import { ClaimBadge } from "@/components/ui/badge";
import { Input } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { AdminPage, Table, Tabs, td } from "@/components/admin/ui";

const STATUSES = ["pending", "needs_info", "conflict", "approved", "rejected", "awaiting_email"] as const;

export default async function ClaimsPage({ searchParams }: { searchParams: Promise<{ status?: string; q?: string }> }) {
  await requireAdminPage();
  const sp = await searchParams;
  const status = STATUSES.includes(sp.status as never) ? sp.status! : "pending";
  const db = adminDb();
  let q = db.from("purchase_claims").select("id, receipt_id, status, guest_email, claimant_user_id, bundle_hint, verification_detail, created_at, submitted_at, profiles:claimant_user_id(email)").order("created_at", { ascending: status !== "approved" && status !== "rejected" }).limit(100);
  const receipt = parseReceiptId(sp.q ?? "");
  if (receipt) q = q.eq("receipt_id", receipt);
  else if (sp.q) q = q.ilike("guest_email", `%${sp.q.replace(/[%_,()]/g, "")}%`);
  else q = q.eq("status", status);
  const [{ data, error }, ...counts] = await Promise.all([q, ...STATUSES.map((s) => db.from("purchase_claims").select("id", { count: "exact", head: true }).eq("status", s))]);

  if (error) throw error;
  return (
    <AdminPage title="Etsy orders & access requests" description="Verify ownership before granting access. An order number alone is never proof.">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Tabs current={sp.q ? "" : `/admin/claims?status=${status}`} items={STATUSES.map((s, i) => [`/admin/claims?status=${s}`, s.replace("_", " "), counts[i].count ?? 0])} />
        <form className="flex gap-2"><Input name="q" defaultValue={sp.q} placeholder="Order number or email" className="h-9 w-56" /><Button size="sm" variant="secondary">Search</Button></form>
      </div>
      <Table head={["Order", "Customer", "Status", "Auto-check", "Hint", "Submitted"]} empty={!data?.length}>
        {(data ?? []).map((c) => (
          <tr key={c.id} className="hover:bg-paper">
            <td className={td}><Link href={`/admin/claims/${c.id}`} className="font-mono font-medium underline-offset-4 hover:underline">#{c.receipt_id}</Link></td>
            <td className={td}>{(c.profiles as unknown as { email: string } | null)?.email ?? c.guest_email}<span className="ml-1 text-xs text-ink-4">{c.claimant_user_id ? "account" : "guest"}</span></td>
            <td className={td}><ClaimBadge status={c.status} admin /></td>
            <td className={`${td} text-ink-3`}>{(c.verification_detail as { decision?: string })?.decision?.replace(/_/g, " ") ?? "—"}</td>
            <td className={`${td} text-ink-3`}>{c.bundle_hint ?? "—"}</td>
            <td className={`${td} text-ink-3`}>{formatDate(c.submitted_at ?? c.created_at)}</td>
          </tr>
        ))}
      </Table>
    </AdminPage>
  );
}
