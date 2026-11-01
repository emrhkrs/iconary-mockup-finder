import type { Metadata } from "next";
import Link from "next/link";
import { getGarmentModels, listBundles } from "@/lib/catalog/queries";
import { Container, PageHeader } from "@/components/ui/layout";
import { EmptyState } from "@/components/ui/feedback";
import { BundleCard } from "@/components/site/cards";
import { Pagination } from "@/components/site/pagination";

export const metadata: Metadata = {
  title: "Mockup bundles",
  description: "ICONARY mockup bundles for Comfort Colors C1717, Gildan and Bella+Canvas — sold on Etsy, accessible in your ICONARY library.",
  alternates: { canonical: "/bundles" },
};

export default async function BundlesPage({ searchParams }: { searchParams: Promise<{ garment?: string; page?: string }> }) {
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const [bundles, garments] = await Promise.all([listBundles({ garment: sp.garment, page, pageSize: 24 }), getGarmentModels()]);
  const href = (g?: string, p?: number) => { const q = new URLSearchParams(); if (g) q.set("garment", g); if (p && p > 1) q.set("page", String(p)); const s = q.toString(); return s ? `/bundles?${s}` : "/bundles"; };

  return (
    <Container className="py-10">
      <PageHeader eyebrow="Collections" title="Mockup bundles" description="Curated sets of matching mockups. Buy a bundle on Etsy and open it here anytime — or explore every eligible bundle with Membership." />
      <div className="scroll-row mt-6 flex gap-2 overflow-x-auto pb-1">
        <Link href={href()} aria-current={!sp.garment ? "true" : undefined} className={`shrink-0 rounded-full border px-3.5 py-1.5 text-sm ${!sp.garment ? "border-ink bg-ink text-paper" : "border-line bg-surface text-ink-2 hover:border-ink-3"}`}>All</Link>
        {garments.map((g) => (
          <Link key={g.code} href={href(g.code)} aria-current={sp.garment === g.code ? "true" : undefined}
            className={`shrink-0 rounded-full border px-3.5 py-1.5 text-sm ${sp.garment === g.code ? "border-ink bg-ink text-paper" : "border-line bg-surface text-ink-2 hover:border-ink-3"}`}>{g.name}</Link>
        ))}
      </div>
      <div className="mt-8">
        {bundles.items.length === 0 ? (
          <EmptyState title="No bundles here yet">New collections are added regularly.</EmptyState>
        ) : (
          <div className="grid grid-cols-1 gap-x-4 gap-y-10 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {bundles.items.map((b) => <BundleCard key={b.id} b={b} />)}
          </div>
        )}
      </div>
      <Pagination page={bundles.page} pageCount={bundles.pageCount} makeHref={(p) => href(sp.garment, p)} />
    </Container>
  );
}
