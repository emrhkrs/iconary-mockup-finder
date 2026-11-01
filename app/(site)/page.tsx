import Link from "next/link";
import { getFacets, getGarmentModels, listBundles, searchMockups } from "@/lib/catalog/queries";
import { getSetting } from "@/lib/settings";
import { Container } from "@/components/ui/layout";
import { ButtonLink } from "@/components/ui/button";
import { BundleCard, Grid, MockupCard } from "@/components/site/cards";
import { MockupImage } from "@/components/site/mockup-image";
import { SearchForm } from "@/components/site/search-form";

export const revalidate = 300;

export default async function HomePage() {
  const [facets, garments, featuredSlugs, latest, bundles] = await Promise.all([
    getFacets(), getGarmentModels(), getSetting<string[]>("public.featured_bundle_slugs", []),
    searchMockups({ pageSize: 10 }), listBundles({ pageSize: 12 }),
  ]);
  const featured = featuredSlugs.length
    ? featuredSlugs.map((s) => bundles.items.find((b) => b.slug === s)).filter((b): b is NonNullable<typeof b> => Boolean(b))
    : bundles.items.slice(0, 4);
  const garmentCounts = new Map(facets.garment.map((g) => [g.value, g.count]));
  const hero = latest.items.slice(0, 3);

  return (
    <>
      <section className="border-b border-line">
        <Container className="grid gap-10 py-12 sm:py-16 lg:grid-cols-[1.05fr_1fr] lg:items-center lg:py-20">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.2em] text-ink-3">Apparel mockups · real photography</p>
            <h1 className="mt-4 font-display text-5xl leading-[1.02] sm:text-6xl lg:text-7xl">Real apparel mockups, organized for the way you sell.</h1>
            <p className="mt-5 max-w-xl text-[17px] leading-7 text-ink-2">
              {facets.total.toLocaleString("en-US")} mockups for Comfort Colors, Gildan and Bella+Canvas — organized by garment, color and view. Find the right one in seconds, then keep every purchase in one library.
            </p>
            <div className="mt-8 max-w-xl"><SearchForm size="lg" /></div>
            <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-ink-3">
              <span>Popular:</span>
              {[["Comfort Colors Ivory", "/mockups?q=comfort+colors+ivory"], ["Back view", "/mockups?view=Back+View"], ["Flat lay", "/mockups?scene_type=flat_lay"], ["Sweatshirts", "/mockups?product_type=Sweatshirt"]].map(([l, h]) => (
                <Link key={h} href={h} className="text-ink-2 underline decoration-line-strong underline-offset-4 hover:decoration-ink">{l}</Link>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3" aria-hidden>
            {hero.map((m, i) => (
              <div key={m.id} className={`overflow-hidden rounded-[var(--radius-lg)] ${i === 1 ? "translate-y-6" : ""}`}>
                <MockupImage src={m.preview_image} alt="" priority className="aspect-[4/5] w-full" />
              </div>
            ))}
          </div>
        </Container>
      </section>

      <section className="border-b border-line bg-surface">
        <Container className="grid gap-6 py-8 md:grid-cols-[1fr_auto] md:items-center">
          <div>
            <p className="font-medium">Bought ICONARY mockups on Etsy?</p>
            <p className="mt-1 text-sm text-ink-3">Use the link in your download PDF, or enter your order number to open your files. No account needed.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <ButtonLink href="/access">Access my purchase</ButtonLink>
            <ButtonLink href="/sign-up" variant="secondary">Create a free library</ButtonLink>
          </div>
        </Container>
      </section>

      <Container className="py-16">
        <div className="flex items-end justify-between gap-4">
          <h2 className="font-display text-3xl sm:text-4xl">Shop by blank</h2>
          <Link href="/mockups" className="text-sm text-ink-2 underline-offset-4 hover:underline">All mockups →</Link>
        </div>
        <ul className="scroll-row mt-6 flex gap-3 overflow-x-auto pb-1 sm:grid sm:grid-cols-3 sm:overflow-visible lg:grid-cols-4">
          {garments.filter((g) => garmentCounts.get(g.code)).map((g) => (
            <li key={g.code} className="min-w-[70%] sm:min-w-0">
              <Link href={`/mockups?garment=${g.code}`} className="flex h-full flex-col justify-between rounded-[var(--radius-lg)] border border-line bg-surface p-5 transition-colors hover:border-ink">
                <span className="text-xs uppercase tracking-[0.14em] text-ink-3">{g.brand}</span>
                <span className="mt-6 text-lg font-medium">{g.name.replace(`${g.brand} `, "")}</span>
                <span className="mt-1 text-sm text-ink-3">{g.product_type} · {garmentCounts.get(g.code)?.toLocaleString("en-US")} mockups</span>
              </Link>
            </li>
          ))}
        </ul>
      </Container>

      {featured.length > 0 && (
        <Container className="pb-16">
          <div className="flex items-end justify-between gap-4">
            <h2 className="font-display text-3xl sm:text-4xl">Featured bundles</h2>
            <Link href="/bundles" className="text-sm text-ink-2 underline-offset-4 hover:underline">All bundles →</Link>
          </div>
          <div className="mt-6 grid grid-cols-1 gap-x-4 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
            {featured.map((b) => <BundleCard key={b.id} b={b} />)}
          </div>
        </Container>
      )}

      <section className="border-y border-line bg-surface">
        <Container className="py-16">
          <h2 className="font-display text-3xl sm:text-4xl">How ICONARY works</h2>
          <ol className="mt-8 grid gap-8 md:grid-cols-3">
            {[
              ["Buy on Etsy", "Purchase individual mockups or bundles in the ICONARY Etsy shop, exactly as before."],
              ["Open your library", "Your download PDF links here. Verify your order once and your files are always one click away."],
              ["Create listing images", "Use ICONARY Studio to place your design on Studio-ready mockups — no Photoshop needed."],
            ].map(([t, d], i) => (
              <li key={t}>
                <span className="font-display text-4xl text-ink-4">0{i + 1}</span>
                <h3 className="mt-2 text-lg font-medium">{t}</h3>
                <p className="mt-1.5 text-[15px] leading-6 text-ink-3">{d}</p>
              </li>
            ))}
          </ol>
        </Container>
      </section>

      <Container className="py-16">
        <div className="flex items-end justify-between gap-4">
          <h2 className="font-display text-3xl sm:text-4xl">New in the library</h2>
          <Link href="/mockups?sort=newest" className="text-sm text-ink-2 underline-offset-4 hover:underline">See more →</Link>
        </div>
        <div className="mt-6"><Grid dense>{latest.items.map((m) => <MockupCard key={m.id} m={m} />)}</Grid></div>
      </Container>

      <Container>
        <div className="grid gap-8 rounded-[var(--radius-xl)] bg-accent px-6 py-12 text-white sm:px-12 lg:grid-cols-[1.2fr_1fr] lg:items-center">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-white/60">ICONARY Membership</p>
            <h2 className="mt-3 font-display text-4xl leading-tight sm:text-5xl">Every eligible collection, while your membership is active.</h2>
          </div>
          <div>
            <p className="text-[15px] leading-7 text-white/80">Members open the full eligible library, new collections as they’re added, and Studio Pro tools. Mockups you bought stay yours either way.</p>
            <div className="mt-6"><ButtonLink href="/pricing" variant="secondary" className="border-white bg-white text-ink hover:bg-white/90">See membership</ButtonLink></div>
          </div>
        </div>
      </Container>
    </>
  );
}
