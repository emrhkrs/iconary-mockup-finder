import Link from "next/link";
import { requireAdminPage } from "@/lib/auth/session";
import { adminDb } from "@/lib/supabase/admin";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/form";
import { Badge } from "@/components/ui/badge";
import { AdminPage, Section, Table, td } from "@/components/admin/ui";
import { saveListing } from "../actions";

export default async function ListingsPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; listing?: string; kind?: string }> }) {
  await requireAdminPage();
  const sp = await searchParams;
  const db = adminDb();
  let q = db.from("etsy_listings").select("listing_id, title, product_kind, active, bundles(slug, title), mockups(file_number), membership_plans(slug)").order("updated_at", { ascending: false }).limit(100);
  q = sp.kind ? q.eq("product_kind", sp.kind) : q.neq("product_kind", "mockup");
  const { data } = await q;
  return (
    <AdminPage title="Etsy listing map" flash={sp} description="Tells the system what each Etsy listing unlocks. Claims use this to grant access automatically.">
      <Section title="Map a listing">
        <form action={saveListing} className="grid gap-3 md:grid-cols-[1fr_180px_1fr_1fr_auto] md:items-end">
          <Field label="Etsy listing ID or URL" htmlFor="listing"><Input id="listing" name="listing" defaultValue={sp.listing} required /></Field>
          <Field label="Unlocks" htmlFor="kind"><Select id="kind" name="kind"><option value="bundle">Bundle</option><option value="mockup">Single mockup</option><option value="whole_shop_lifetime">Lifetime Whole Shop</option><option value="membership_plan">Membership package</option><option value="ignore">Nothing (ignore)</option></Select></Field>
          <Field label="Bundle slug / file number / plan slug" htmlFor="target"><Input id="target" name="target" /></Field>
          <Field label="Title (optional)" htmlFor="title"><Input id="title" name="title" /></Field>
          <Button>Save</Button>
        </form>
        <p className="mt-3 text-xs text-ink-3">Membership-package listings never activate membership automatically — they flag the order for manual activation.</p>
      </Section>
      <div className="flex gap-2 text-sm">
        <Link href="/admin/listings" className="underline">Bundles, lifetime & membership</Link> · <Link href="/admin/listings?kind=mockup" className="underline">Single mockups</Link>
      </div>
      <Table head={["Listing", "Title", "Unlocks", "Status"]} empty={!data?.length}>
        {(data ?? []).map((l) => (
          <tr key={l.listing_id}>
            <td className={`${td} font-mono`}><a href={`https://www.etsy.com/listing/${l.listing_id}`} target="_blank" rel="noopener noreferrer" className="underline-offset-4 hover:underline">{l.listing_id}</a></td>
            <td className={td}>{l.title ?? "—"}</td>
            <td className={td}>{l.product_kind === "bundle" ? `Bundle · ${(l.bundles as unknown as { title: string })?.title}` : l.product_kind === "mockup" ? `Mockup · ${(l.mockups as unknown as { file_number: string })?.file_number}` : l.product_kind === "membership_plan" ? `Membership · ${(l.membership_plans as unknown as { slug: string })?.slug}` : l.product_kind.replace(/_/g, " ")}</td>
            <td className={td}>{l.active ? <Badge tone="success">active</Badge> : <Badge>inactive</Badge>}</td>
          </tr>
        ))}
      </Table>
    </AdminPage>
  );
}
