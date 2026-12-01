import Link from "next/link";
import { requireAdminPage } from "@/lib/auth/session";
import { adminDb } from "@/lib/supabase/admin";
import { Badge } from "@/components/ui/badge";
import { AdminPage, Section, Table, td } from "@/components/admin/ui";
import { MockupImage } from "@/components/site/mockup-image";
import { NewTemplateForm } from "@/components/studio/new-template-form";

export default async function StudioTemplatesAdmin({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requireAdminPage();
  const { status } = await searchParams;
  let q = adminDb().from("studio_templates").select("id, status, placement_group, base_path, mask_path, updated_at, mockups(file_number, title, preview_image)").order("updated_at", { ascending: false }).limit(300);
  if (status === "draft" || status === "published") q = q.eq("status", status);
  const { data, error } = await q;
  if (error) throw error;
  return (
    <AdminPage title="Studio templates" description="Turn catalog mockups into Studio-ready templates: add the photo, set the print area, tune the fabric look, publish.">
      <Section title="New template"><NewTemplateForm /></Section>
      <div className="flex gap-3 text-sm"><Link href="/admin/studio" className="underline">All</Link><Link href="/admin/studio?status=published" className="underline">Published</Link><Link href="/admin/studio?status=draft" className="underline">Drafts</Link></div>
      <Table head={["", "Mockup", "Group", "Photo", "Mask", "Status"]} empty={!data?.length}>
        {(data ?? []).map((t) => {
          const m = t.mockups as unknown as { file_number: string; title: string; preview_image: string } | null;
          return (
            <tr key={t.id} className="hover:bg-paper">
              <td className={`${td} w-14`}><MockupImage src={m?.preview_image} alt="" size="sm" className="h-14 w-11 rounded" /></td>
              <td className={td}><Link href={`/admin/studio/${t.id}`} className="font-medium underline-offset-4 hover:underline">{m?.title ?? m?.file_number}</Link><p className="font-mono text-xs text-ink-3">{m?.file_number}</p></td>
              <td className={td}>{t.placement_group ?? "—"}</td>
              <td className={td}>{t.base_path ? <Badge tone="success">ready</Badge> : <Badge tone="warning">missing</Badge>}</td>
              <td className={td}>{t.mask_path ? "yes" : "—"}</td>
              <td className={td}><Badge tone={t.status === "published" ? "accent" : "neutral"}>{t.status}</Badge></td>
            </tr>
          );
        })}
      </Table>
    </AdminPage>
  );
}
