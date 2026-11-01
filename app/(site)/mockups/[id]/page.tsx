import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { adminDb } from "@/lib/supabase/admin";
import { getMockup, searchMockups } from "@/lib/catalog/queries";
import { getViewer, mockupAccess } from "@/lib/access/viewer";
import { Container } from "@/components/ui/layout";
import { AccessBadge, Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Notice } from "@/components/ui/feedback";
import { Grid, MockupCard } from "@/components/site/cards";
import { MockupImage } from "@/components/site/mockup-image";

type Props = { params: Promise<{ id: string }> };

async function load(idParam: string) {
  const id = Number(idParam);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const m = await getMockup(id);
  return m && m.status === "active" ? m : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const m = await load((await params).id);
  if (!m) return { title: "Mockup not found" };
  return {
    title: m.title ?? m.file_number,
    description: `${m.title} — ${[m.brand, m.product_type, m.color, m.view].filter(Boolean).join(", ")} mockup from ICONARY.`,
    alternates: { canonical: `/mockups/${m.id}` },
    openGraph: { images: m.preview_image && /^https?:/.test(m.preview_image) ? [m.preview_image] : [] },
  };
}

export default async function MockupPage({ params }: Props) {
  const { id } = await params;
  const viewer = await getViewer();
  const m = await load(id);
  // A buyer can still open an archived mockup they own.
  const owned = !m ? await getMockup(Number(id)).then(async (x) => (x && (await mockupAccess(viewer, x.id)) === "purchased" ? x : null)) : null;
  const mockup = m ?? owned;
  if (!mockup) notFound();

  const [access, bundles, related] = await Promise.all([
    mockupAccess(viewer, mockup.id),
    adminDb().from("bundle_items").select("bundles!inner(slug, title, status)").eq("mockup_id", mockup.id).eq("bundles.status", "active").limit(6),
    searchMockups({ filters: { brand: mockup.brand ?? undefined, color: mockup.color ?? undefined }, pageSize: 6 }),
  ]);
  const inBundles = ((bundles.data ?? []) as unknown as { bundles: { slug: string; title: string } }[]).map((r) => r.bundles);
  const etsyUrl = mockup.etsy_listing_id ? `https://www.etsy.com/listing/${mockup.etsy_listing_id}` : null;
  const facts: [string, string | null][] = [
    ["File number", mockup.file_number], ["Garment", [mockup.brand, mockup.product_type].filter(Boolean).join(" ")],
    ["Color", mockup.color], ["View", mockup.view], ["Model", mockup.model_type], ["Season", mockup.season], ["Collection", mockup.collection],
  ];

  return (
    <Container className="py-8 sm:py-12">
      <nav aria-label="Breadcrumb" className="mb-6 text-sm text-ink-3">
        <Link href="/mockups" className="hover:text-ink">Explore</Link> <span aria-hidden>/</span>{" "}
        {mockup.brand && <><Link href={`/mockups?brand=${encodeURIComponent(mockup.brand)}`} className="hover:text-ink">{mockup.brand}</Link> <span aria-hidden>/</span> </>}
        <span className="text-ink-2">{mockup.file_number}</span>
      </nav>
      <div className="grid gap-10 lg:grid-cols-[1.15fr_1fr]">
        <div className="overflow-hidden rounded-[var(--radius-xl)] bg-sunken">
          <MockupImage src={mockup.preview_image} alt={mockup.title ?? mockup.file_number} priority className="aspect-[4/5] w-full" />
        </div>
        <div className="lg:pt-4">
          <div className="flex flex-wrap gap-2">
            <AccessBadge reason={access} />
            {mockup.studio_status === "published" && <Badge>Studio ready</Badge>}
          </div>
          <h1 className="mt-4 font-display text-4xl leading-tight sm:text-5xl">{mockup.title ?? mockup.file_number}</h1>
          <dl className="mt-6 divide-y divide-line border-y border-line">
            {facts.filter(([, v]) => v).map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 py-2.5 text-sm"><dt className="text-ink-3">{k}</dt><dd className="text-right font-medium">{v}</dd></div>
            ))}
          </dl>

          <div className="mt-6 space-y-3">
            {access ? (
              <>
                <ButtonLink href={`/api/download/${mockup.id}`} size="lg" className="w-full" prefetch={false}>Download full resolution</ButtonLink>
                <p className="text-center text-[13px] text-ink-3">
                  {access === "purchased" ? "You own this mockup." : access === "lifetime" ? "Included in your Lifetime Whole Shop access." : "Included while your membership is active."}
                </p>
              </>
            ) : (
              <>
                {etsyUrl && <ButtonLink href={etsyUrl} size="lg" className="w-full">Buy on Etsy</ButtonLink>}
                {mockup.is_membership_eligible && <ButtonLink href="/pricing" variant="secondary" size="lg" className="w-full">Included in Membership</ButtonLink>}
                <Notice>
                  Already bought this on Etsy? <Link href="/access" className="font-medium text-ink underline underline-offset-4">Access your purchase</Link> with your order number.
                </Notice>
              </>
            )}
          </div>

          {inBundles.length > 0 && (
            <div className="mt-8">
              <p className="text-sm font-medium">Included in</p>
              <ul className="mt-2 space-y-1.5">
                {inBundles.map((b) => <li key={b.slug}><Link href={`/bundles/${b.slug}`} className="text-sm text-ink-2 underline-offset-4 hover:underline">{b.title}</Link></li>)}
              </ul>
            </div>
          )}
        </div>
      </div>

      {related.items.filter((r) => r.id !== mockup.id).length > 0 && (
        <section className="mt-20">
          <h2 className="font-display text-3xl">More in {mockup.color}</h2>
          <div className="mt-6"><Grid dense>{related.items.filter((r) => r.id !== mockup.id).slice(0, 5).map((r) => <MockupCard key={r.id} m={r} />)}</Grid></div>
        </section>
      )}
    </Container>
  );
}
