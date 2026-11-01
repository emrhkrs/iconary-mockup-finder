import type { Metadata } from "next";
import { FILTER_KEYS, getFacets, searchMockups, type FilterKey } from "@/lib/catalog/queries";
import { accessMap, getViewer, hasOwner } from "@/lib/access/viewer";
import { Container } from "@/components/ui/layout";
import { EmptyState } from "@/components/ui/feedback";
import { ButtonLink } from "@/components/ui/button";
import { Grid, MockupCard } from "@/components/site/cards";
import { ActiveFilters, CatalogFilters, catalogHref, type CatalogParams } from "@/components/site/catalog-filters";
import { Pagination } from "@/components/site/pagination";
import { SearchForm } from "@/components/site/search-form";

export const metadata: Metadata = {
  title: "Explore apparel mockups",
  description: "Search thousands of Comfort Colors, Gildan and Bella+Canvas mockups by garment, color, view, model and season.",
  alternates: { canonical: "/mockups" },
};

const SORTS = [["newest", "Newest"], ["oldest", "Oldest"], ["az", "A–Z"]] as const;

export default async function ExplorePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string).slice(0, 200) : undefined);
  const params: CatalogParams = { q: one("q"), sort: one("sort"), studio: one("studio"), page: one("page") };
  const filters: Partial<Record<FilterKey, string>> = {};
  for (const k of FILTER_KEYS) { const v = one(k); if (v) { filters[k] = v; params[k] = v; } }

  const sort = params.sort === "oldest" || params.sort === "az" ? params.sort : "newest";
  const page = Math.max(1, Number(params.page) || 1);
  const [result, facets, viewer] = await Promise.all([
    searchMockups({ q: params.q, filters, studio: params.studio === "1", sort, page, pageSize: 30 }),
    getFacets(),
    getViewer(),
  ]);
  const access = hasOwner(viewer) ? await accessMap(viewer, result.items.map((m) => m.id)) : new Map();

  return (
    <Container className="py-8 sm:py-10">
      <div className="flex flex-col gap-5">
        <div>
          <h1 className="font-display text-4xl sm:text-5xl">Explore mockups</h1>
          <p className="mt-2 text-[15px] text-ink-3">{facets.total.toLocaleString("en-US")} mockups · search by file number, Etsy link, color or garment</p>
        </div>
        <div className="max-w-2xl"><SearchForm defaultValue={params.q} hidden={{ ...filters, sort: params.sort, studio: params.studio }} /></div>
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-[260px_1fr]">
        <CatalogFilters facets={facets} params={params} base="/mockups" />
        <section aria-label="Results" className="min-w-0">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-ink-2" aria-live="polite"><span className="font-medium text-ink">{result.total.toLocaleString("en-US")}</span> {result.total === 1 ? "mockup" : "mockups"}{params.q ? <> for “{params.q}”</> : null}</p>
            <div className="flex items-center gap-1 text-sm" role="group" aria-label="Sort">
              {SORTS.map(([v, l]) => (
                <a key={v} href={catalogHref("/mockups", params, { sort: v === "newest" ? "" : v })} aria-current={sort === v ? "true" : undefined}
                   className={`rounded-md px-2.5 py-1.5 ${sort === v ? "bg-sunken font-medium text-ink" : "text-ink-3 hover:text-ink"}`}>{l}</a>
              ))}
            </div>
          </div>
          <div className="mb-5"><ActiveFilters params={params} base="/mockups" /></div>
          {result.items.length === 0 ? (
            <EmptyState title="No mockups match" action={<ButtonLink href="/mockups" variant="secondary">Clear search</ButtonLink>}>
              Try fewer filters, a different color name, or paste the Etsy link of the listing you bought.
            </EmptyState>
          ) : (
            <Grid>
              {result.items.map((m, i) => <MockupCard key={m.id} m={m} access={access.get(m.id)} showAccess={hasOwner(viewer)} priority={i < 4} />)}
            </Grid>
          )}
          <Pagination page={result.page} pageCount={result.pageCount} makeHref={(p) => catalogHref("/mockups", params, { page: p > 1 ? String(p) : "" })} />
        </section>
      </div>
    </Container>
  );
}
