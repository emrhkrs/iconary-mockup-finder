import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdminPage } from "@/lib/auth/session";
import { adminDb } from "@/lib/supabase/admin";
import { getGarmentModels } from "@/lib/catalog/queries";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { AdminPage, Section } from "@/components/admin/ui";
import { MockupImage } from "@/components/site/mockup-image";
import { addBundleItems, removeBundleItem, saveBundle } from "../../actions";

export default async function BundleEdit({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireAdminPage();
  const { id } = await params;
  const flash = await searchParams;
  const isNew = id === "new";
  const db = adminDb();
  const [b, garments] = await Promise.all([
    isNew ? Promise.resolve({ data: null }) : db.from("bundles").select("*, garment_models(code)").eq("id", Number(id)).maybeSingle(),
    getGarmentModels(),
  ]);
  if (!isNew && !b.data) notFound();
  const bundle = b.data;
  const { data: items } = isNew ? { data: [] } : await db.from("bundle_items").select("mockup_id, position, source, mockups(file_number, preview_image, status)").eq("bundle_id", Number(id)).order("position").order("mockup_id").limit(500);
  const { count: owners } = isNew ? { count: 0 } : await db.from("entitlements").select("id", { count: "exact", head: true }).eq("bundle_id", Number(id)).is("revoked_at", null);

  return (
    <AdminPage title={isNew ? "New bundle" : bundle.title} flash={flash} description={<><Link href="/admin/bundles" className="underline">← Bundles</Link>{!isNew && <> · {owners ?? 0} customers own this · <Link href={`/bundles/${bundle.slug}`} className="underline">View on site</Link></>}</>}>
      <Section title="Details">
        <form action={saveBundle} className="grid gap-4 md:grid-cols-2">
          {!isNew && <input type="hidden" name="id" value={bundle.id} />}
          <Field label="Title" htmlFor="title"><Input id="title" name="title" defaultValue={bundle?.title} required /></Field>
          <Field label="URL slug" htmlFor="slug" hint="Used in /bundles/… and in Etsy PDF links. Changing it breaks old links."><Input id="slug" name="slug" defaultValue={bundle?.slug} /></Field>
          <Field label="Garment model" htmlFor="garment"><Select id="garment" name="garment" defaultValue={(bundle?.garment_models as { code: string } | null)?.code ?? ""}><option value="">—</option>{garments.map((g) => <option key={g.code} value={g.code}>{g.name}</option>)}</Select></Field>
          <Field label="Category" htmlFor="category"><Input id="category" name="category" defaultValue={bundle?.category ?? ""} placeholder="Lifestyle, Seasonal, Flat Lay…" /></Field>
          <Field label="Cover image URL" htmlFor="cover_image"><Input id="cover_image" name="cover_image" defaultValue={bundle?.cover_image ?? ""} /></Field>
          <Field label="Item count promised on Etsy" htmlFor="listed_item_count"><Input id="listed_item_count" name="listed_item_count" type="number" defaultValue={bundle?.listed_item_count ?? ""} /></Field>
          <div className="md:col-span-2"><Field label="Description" htmlFor="description"><Textarea id="description" name="description" rows={3} defaultValue={bundle?.description ?? ""} /></Field></div>
          <Field label="Status" htmlFor="status"><Select id="status" name="status" defaultValue={bundle?.status ?? "active"}><option value="active">Active</option><option value="draft">Draft</option><option value="archived">Archived (owners keep access)</option></Select></Field>
          <Field label="Auto rule (JSON, optional)" htmlFor="auto_rule" hint={'Only for growing collections, e.g. {"garment_model":"c1717","season":"Fall"}. Leave empty for fixed Etsy bundles.'}><Input id="auto_rule" name="auto_rule" defaultValue={bundle?.auto_rule ? JSON.stringify(bundle.auto_rule) : ""} /></Field>
          <Field label="SEO title" htmlFor="seo_title"><Input id="seo_title" name="seo_title" defaultValue={bundle?.seo_title ?? ""} /></Field>
          <Field label="SEO description" htmlFor="seo_description"><Input id="seo_description" name="seo_description" defaultValue={bundle?.seo_description ?? ""} /></Field>
          <div className="flex flex-wrap gap-6 text-sm md:col-span-2">
            <label className="flex items-center gap-2"><input type="checkbox" name="membership_included" defaultChecked={bundle?.membership_included ?? true} /> Included in membership</label>
            <label className="flex items-center gap-2"><input type="checkbox" name="studio_compatible" defaultChecked={bundle?.studio_compatible ?? false} /> Studio compatible</label>
          </div>
          <div><Button>Save bundle</Button></div>
        </form>
      </Section>
      {!isNew && (
        <Section title={`Mockups (${items?.length ?? 0})`}>
          <form action={addBundleItems} className="mb-5 space-y-2">
            <input type="hidden" name="bundle_id" value={bundle.id} />
            <Textarea name="file_numbers" rows={2} placeholder="Paste file numbers to add, in order (e.g. ivory1.c1717 pepper2.c1717)" />
            <Button size="sm" variant="secondary">Add mockups</Button>
          </form>
          <ul className="grid grid-cols-3 gap-3 sm:grid-cols-5 lg:grid-cols-8">
            {(items ?? []).map((it) => {
              const m = it.mockups as unknown as { file_number: string; preview_image: string; status: string };
              return (
                <li key={it.mockup_id} className="text-xs">
                  <MockupImage src={m.preview_image} alt={m.file_number} size="sm" className="aspect-[4/5] w-full rounded" />
                  <p className="mt-1 truncate font-mono">{m.file_number}</p>
                  <p className="text-ink-4">{it.source}{m.status === "archived" ? " · archived" : ""}</p>
                  <form action={removeBundleItem} className="mt-1">
                    <input type="hidden" name="bundle_id" value={bundle.id} /><input type="hidden" name="mockup_id" value={it.mockup_id} />
                    {(owners ?? 0) > 0 && <label className="flex items-center gap-1"><input type="checkbox" name="confirm" />confirm</label>}
                    <button className="text-danger hover:underline">Remove</button>
                  </form>
                </li>
              );
            })}
          </ul>
        </Section>
      )}
    </AdminPage>
  );
}
