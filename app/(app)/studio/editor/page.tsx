import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { allowances, getViewer } from "@/lib/access/viewer";
import { getFlag } from "@/lib/settings";
import { track } from "@/lib/analytics";
import { StudioEditor, type StudioTier } from "@/components/studio/editor";

export const metadata: Metadata = { title: "Studio editor", robots: { index: false } };

export default async function EditorPage({ searchParams }: { searchParams: Promise<{ template?: string; project?: string; mode?: string }> }) {
  if (!(await getFlag("studio_enabled", true))) notFound();
  const sp = await searchParams;
  const viewer = await getViewer();
  const [a, bulk] = await Promise.all([allowances(viewer), getFlag("studio_bulk_enabled", true)]);
  await track("studio_started", { tier: a.tier, mode: sp.mode === "grid" ? "grid" : "single" }, viewer.user?.id);
  const uuid = /^[0-9a-f-]{36}$/;
  return (
    <StudioEditor
      tier={a.tier as StudioTier}
      signedIn={Boolean(viewer.user)}
      studioPro={Boolean(a.studio_pro)}
      maxBatch={a.max_batch ?? null}
      bulkEnabled={bulk}
      initialTemplateId={sp.template && uuid.test(sp.template) ? sp.template : null}
      initialProjectId={sp.project && uuid.test(sp.project) && viewer.user ? sp.project : null}
      initialMode={sp.mode === "grid" ? "grid" : "single"}
    />
  );
}
