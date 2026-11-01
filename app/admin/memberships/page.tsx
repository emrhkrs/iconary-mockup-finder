import { isoFromNow } from "@/lib/time";
import Link from "next/link";
import { requireAdminPage } from "@/lib/auth/session";
import { adminDb } from "@/lib/supabase/admin";
import { getSetting } from "@/lib/settings";
import { formatInZone } from "@/lib/format";
import { AdminPage, Table, Tabs, td } from "@/components/admin/ui";

const VIEWS = { active: "Active", expiring: "Expiring (7 days)", expired: "Expired (60 days)", all: "All" } as const;

export default async function MembershipsPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  await requireAdminPage();
  const view = ((await searchParams).view ?? "active") as keyof typeof VIEWS;
  const now = isoFromNow();
  let q = adminDb().from("membership_grants").select("id, user_id, status, starts_at, ends_at, payment_reference, membership_plans(name), profiles:user_id(email)").order("ends_at", { ascending: view !== "expired" }).limit(200);
  if (view === "active") q = q.eq("status", "active").lte("starts_at", now).gt("ends_at", now);
  if (view === "expiring") q = q.eq("status", "active").gt("ends_at", now).lte("ends_at", isoFromNow(7 * 86400_000));
  if (view === "expired") q = q.lte("ends_at", now).gt("ends_at", isoFromNow(-60 * 86400_000));
  const [{ data, error }, tz] = await Promise.all([q, getSetting<string>("business_timezone", "UTC")]);
  if (error) throw error;
  return (
    <AdminPage title="Memberships" description={`To activate a membership, open the customer. Times in ${tz}.`}>
      <Tabs current={`/admin/memberships?view=${view}`} items={Object.entries(VIEWS).map(([k, l]) => [`/admin/memberships?view=${k}`, l])} />
      <Table head={["Customer", "Plan", "Starts", "Ends", "Reference", "Status"]} empty={!data?.length}>
        {(data ?? []).map((g) => (
          <tr key={g.id}>
            <td className={td}><Link href={`/admin/customers/${g.user_id}`} className="underline-offset-4 hover:underline">{(g.profiles as unknown as { email: string })?.email}</Link></td>
            <td className={td}>{(g.membership_plans as unknown as { name: string })?.name}</td>
            <td className={`${td} tabular-nums`}>{formatInZone(g.starts_at, tz)}</td>
            <td className={`${td} tabular-nums`}>{formatInZone(g.ends_at, tz)}</td>
            <td className={td}>{g.payment_reference ?? "—"}</td>
            <td className={td}>{g.status}</td>
          </tr>
        ))}
      </Table>
    </AdminPage>
  );
}
