import { notFound } from "next/navigation";
import { requireAdminPage } from "@/lib/auth/session";
import { TemplateEditor } from "@/components/studio/template-editor";

export default async function TemplateEditPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPage();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  return <TemplateEditor id={id} />;
}
