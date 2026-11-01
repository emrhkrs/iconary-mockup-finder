import Link from "next/link";
import { requireAdminPage } from "@/lib/auth/session";
import { adminDb } from "@/lib/supabase/admin";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { AdminPage, Table, td } from "@/components/admin/ui";
import { MockupImage } from "@/components/site/mockup-image";

export default async function AdminBundles({ searchParams }: { searchParams: Promise<{ q?: string; ok?: string; err?: string }> }) {
  await requireAdminPage();
  const sp = await searchParams;
  let q = adminDb().from("bundles").select("id, slug, title, status, cover_image, membership_included, auto_rule, listed_item_count, bundle_items(count), etsy_listings(listing_id)").order("sort_order").order("id", { ascending: false }).limit(200);
  if (sp.q) q = q.ilike("title", `%${sp.q.replace(/[%_,()]/g, "")}%`);
  const { data } = await q;
  return (
    <AdminPage title="Bundles" flash={sp} actions={<ButtonLink href="/admin/bundles/new">New bundle</ButtonLink>}>
      <form className="max-w-sm"><Input name="q" defaultValue={sp.q} placeholder="Search bundles" /></form>
      <Table head={["", "Bundle", "Items", "Etsy", "Membership", "Status"]} empty={!data?.length}>
        {(data ?? []).map((b) => {
          const n = (b.bundle_items as unknown as { count: number }[])[0]?.count ?? 0;
          return (
            <tr key={b.id} className="hover:bg-paper">
              <td className={`${td} w-14`}><MockupImage src={b.cover_image} alt="" size="sm" className="h-14 w-11 rounded" /></td>
              <td className={td}><Link href={`/admin/bundles/${b.id}`} className="font-medium underline-offset-4 hover:underline">{b.title}</Link><p className="text-xs text-ink-3">{b.slug}{b.auto_rule ? " · rule-based" : ""}</p></td>
              <td className={td}>{n}{b.listed_item_count && b.listed_item_count !== n ? <span className="text-xs text-warning"> (listed {b.listed_item_count})</span> : null}</td>
              <td className={td}>{(b.etsy_listings as unknown as unknown[]).length ? <Badge tone="success">mapped</Badge> : <Badge tone="warning">no listing</Badge>}</td>
              <td className={td}>{b.membership_included ? "included" : "—"}</td>
              <td className={td}>{b.status}</td>
            </tr>
          );
        })}
      </Table>
    </AdminPage>
  );
}
