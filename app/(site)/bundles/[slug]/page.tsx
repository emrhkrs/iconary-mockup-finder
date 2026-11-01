import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getBundleBySlug, searchMockups } from "@/lib/catalog/queries";
import { accessMap, bundleAccess, getViewer, hasOwner } from "@/lib/access/viewer";
import { track } from "@/lib/analytics";
import { Container } from "@/components/ui/layout";
import { AccessBadge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Notice } from "@/components/ui/feedback";
import { Grid, MockupCard } from "@/components/site/cards";
import { Pagination } from "@/components/site/pagination";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ page?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const b = await getBundleBySlug((await params).slug);
  if (!b || b.status !== "active") return { title: "Bundle not found" };
  return {
    title: b.seo_title || b.title,
    description: b.seo_description || b.description || `${b.title} — ICONARY mockup bundle.`,
    alternates: { canonical: `/bundles/${b.slug}` },
    openGraph: { images: b.cover_image && /^https?:/.test(b.cover_image) ? [b.cover_image] : [] },
  };
}

export default async function BundlePage({ params, searchParams }: Props) {
  const { slug } = await params;
  const page = Math.max(1, Number((await searchParams).page) || 1);
  const viewer = await getViewer();
  const b = await getBundleBySlug(slug);
  if (!b) notFound();
  const access = await bundleAccess(viewer, b.id);
  if (b.status !== "active" && access !== "purchased") notFound();

  const items = await searchMockups({ bundleId: b.id, ids: undefined, page, pageSize: 24, sort: "oldest" });
  const itemAccess = hasOwner(viewer) ? await accessMap(viewer, items.items.map((m) => m.id)) : new Map();
  await track("bundle_viewed", { bundle: b.slug, access: access ?? "none" }, viewer.user?.id);

  const jsonLd = {
    "@context": "https://schema.org", "@type": "Product", name: b.title, description: b.description ?? undefined,
    image: b.cover_image && /^https?:/.test(b.cover_image) ? b.cover_image : undefined, brand: { "@type": "Brand", name: "ICONARY" },
    ...(b.etsy_url ? { offers: { "@type": "Offer", url: b.etsy_url, availability: "https://schema.org/InStock" } } : {}),
  };

  return (
    <Container className="py-8 sm:py-12">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <nav aria-label="Breadcrumb" className="mb-6 text-sm text-ink-3">
        <Link href="/bundles" className="hover:text-ink">Bundles</Link> <span aria-hidden>/</span> <span className="text-ink-2">{b.title}</span>
      </nav>
      <div className="grid gap-8 border-b border-line pb-10 lg:grid-cols-[1.4fr_1fr] lg:items-end">
        <div>
          <div className="flex flex-wrap gap-2"><AccessBadge reason={access} />{b.garment && <span className="text-sm text-ink-3">{b.garment.name}</span>}</div>
          <h1 className="mt-3 font-display text-4xl leading-tight sm:text-6xl">{b.title}</h1>
          {b.description && <p className="mt-4 max-w-2xl text-[16px] leading-7 text-ink-2">{b.description}</p>}
          <p className="mt-3 text-sm text-ink-3">{b.item_count} mockups{b.category ? ` · ${b.category}` : ""}</p>
        </div>
        <div className="space-y-3">
          {access ? (
            <Notice tone="success" title={access === "purchased" ? "This bundle is in your library" : access === "lifetime" ? "Included in your Lifetime access" : "Included in your membership"}>
              Open any mockup below to download it.
            </Notice>
          ) : (
            <>
              {b.etsy_url && <ButtonLink href={b.etsy_url} size="lg" className="w-full">Buy on Etsy</ButtonLink>}
              <ButtonLink href={`/access?bundle=${b.slug}`} variant="secondary" size="lg" className="w-full">I bought this on Etsy</ButtonLink>
              {b.membership_included && <p className="text-center text-[13px] text-ink-3">Also included in <Link href="/pricing" className="underline underline-offset-4">ICONARY Membership</Link>.</p>}
            </>
          )}
        </div>
      </div>
      <div className="mt-10">
        <Grid>{items.items.map((m, i) => <MockupCard key={m.id} m={m} access={itemAccess.get(m.id)} showAccess={Boolean(access)} priority={i < 4} />)}</Grid>
      </div>
      <Pagination page={items.page} pageCount={items.pageCount} makeHref={(p) => (p > 1 ? `/bundles/${b.slug}?page=${p}` : `/bundles/${b.slug}`)} />
    </Container>
  );
}
