import type { Metadata } from "next";
import Link from "next/link";
import { getViewer, allowances } from "@/lib/access/viewer";
import { adminDb } from "@/lib/supabase/admin";
import { listTemplates } from "@/lib/studio/server";
import { formatDate } from "@/lib/format";
import { Container } from "@/components/ui/layout";
import { ButtonLink } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { MockupImage } from "@/components/site/mockup-image";

export const metadata: Metadata = {
  title: "ICONARY Studio",
  description: "Place your design on real ICONARY apparel photography — upload once, preview on every mockup, export listing-ready images.",
};

export default async function StudioHome() {
  const viewer = await getViewer();
  const [templates, a] = await Promise.all([listTemplates(viewer), allowances(viewer)]);
  const mine = templates.filter((t) => t.access);
  const projects = viewer.user
    ? (await adminDb().from("studio_projects").select("id, name, updated_at, studio_templates(mockups(preview_image))").eq("owner_user_id", viewer.user.id).is("deleted_at", null).order("updated_at", { ascending: false }).limit(6)).data ?? []
    : [];

  return (
    <Container className="py-10 sm:py-14">
      <div className="grid gap-10 lg:grid-cols-[1.1fr_1fr] lg:items-center">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-ink-3">ICONARY Studio</p>
          <h1 className="mt-3 font-display text-5xl leading-[1.05] sm:text-6xl">Your design, on real shirts, in seconds.</h1>
          <p className="mt-5 max-w-xl text-[17px] leading-7 text-ink-2">Upload a transparent PNG and see it on ICONARY’s real apparel photography — with the fabric’s light and folds, and your artwork exactly as you made it. No Photoshop needed.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <ButtonLink href="/studio/editor" size="lg">Open Studio</ButtonLink>
            <ButtonLink href="/studio/editor?mode=grid" size="lg" variant="secondary">Upload once, preview everywhere</ButtonLink>
          </div>
          <p className="mt-4 text-sm text-ink-3">
            {viewer.user || viewer.guest
              ? <>{mine.length} of {templates.length} Studio-ready mockups can be exported with your {a.tier === "member" ? "membership" : a.tier === "lifetime" ? "Lifetime access" : "purchases"}.</>
              : <>Try any Studio-ready mockup free. Export the ones you own, or every eligible one with Membership.</>}
          </p>
        </div>
        <div className="grid grid-cols-3 gap-3" aria-hidden>
          {templates.slice(0, 3).map((t, i) => (
            <div key={t.id} className={`overflow-hidden rounded-[var(--radius-lg)] ${i === 1 ? "translate-y-6" : ""}`}>
              <MockupImage src={t.previewImage} alt="" className="aspect-[4/5] w-full" />
            </div>
          ))}
        </div>
      </div>

      {projects.length > 0 && (
        <section className="mt-16">
          <div className="flex items-end justify-between"><h2 className="font-display text-3xl">Continue editing</h2></div>
          <ul className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            {projects.map((p) => (
              <li key={p.id}>
                <Link href={`/studio/editor?project=${p.id}`} className="block">
                  <MockupImage src={(p.studio_templates as unknown as { mockups: { preview_image: string } } | null)?.mockups?.preview_image} alt="" size="sm" className="aspect-[4/5] w-full rounded-[var(--radius-md)]" />
                  <p className="mt-2 truncate text-sm font-medium">{p.name}</p>
                  <p className="text-xs text-ink-3">{formatDate(p.updated_at)}</p>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-16 grid gap-8 border-t border-line pt-12 md:grid-cols-4">
        {[["Choose", "Pick a mockup, or open every Studio-ready mockup at once."], ["Upload", "Drop in a transparent PNG. It stays private to your account."], ["Position", "Drag, resize and rotate inside the print area. The position carries over to matching mockups."], ["Export", "Download a JPG or PNG — or several at once as a ZIP with Studio Pro."]].map(([t, d], i) => (
          <div key={t}><span className="font-display text-3xl text-ink-4">0{i + 1}</span><h2 className="mt-1 font-medium">{t}</h2><p className="mt-1 text-sm leading-6 text-ink-3">{d}</p></div>
        ))}
      </section>

      <section className="mt-12 rounded-[var(--radius-xl)] border border-line bg-surface p-6 sm:p-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2"><h2 className="text-lg font-semibold">Studio Pro</h2><Badge tone="accent">Membership</Badge></div>
            <p className="mt-1 max-w-xl text-sm text-ink-3">Export many mockups at once as an organized ZIP, save unlimited projects, and use every eligible mockup in the library.</p>
          </div>
          <ButtonLink href="/pricing" variant="secondary">See Membership</ButtonLink>
        </div>
      </section>
    </Container>
  );
}
