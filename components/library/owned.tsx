import Link from "next/link";
import type { Viewer } from "@/lib/access/viewer";
import { accessMap } from "@/lib/access/viewer";
import { getLibrary, ownedMockups } from "@/lib/library";
import { BundleCard, Grid, MockupCard } from "@/components/site/cards";
import { EmptyState } from "@/components/ui/feedback";
import { ButtonLink } from "@/components/ui/button";
import { Pagination } from "@/components/site/pagination";

/** Purchased bundles + every purchased mockup, for both guests and account holders. */
export async function OwnedLibrary({ viewer, page, basePath, emptyAction }: { viewer: Viewer; page: number; basePath: string; emptyAction: React.ReactNode }) {
  const [lib, mockups] = await Promise.all([getLibrary(viewer), ownedMockups(viewer, page, 24)]);
  const access = await accessMap(viewer, mockups.items.map((m) => m.id));
  const nothing = lib.bundles.length === 0 && mockups.total === 0 && !lib.lifetime;

  if (nothing) {
    return <EmptyState title="No purchases yet" action={emptyAction}>Add an Etsy order and its mockups will appear here.</EmptyState>;
  }
  return (
    <div className="space-y-14">
      {lib.lifetime && (
        <div className="rounded-[var(--radius-lg)] border border-gold/25 bg-gold-soft px-5 py-4">
          <p className="font-medium text-gold">Lifetime Whole Shop access</p>
          <p className="mt-1 text-sm text-ink-2">Every eligible ICONARY mockup — including new releases — is yours. <Link href="/mockups" className="font-medium underline underline-offset-4">Browse the full library</Link></p>
        </div>
      )}
      {lib.bundles.length > 0 && (
        <section>
          <h2 className="text-lg font-semibold">Purchased bundles <span className="font-normal text-ink-3">· {lib.bundles.length}</span></h2>
          <div className="mt-5 grid grid-cols-1 gap-x-4 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
            {lib.bundles.map((b) => <BundleCard key={b.id} b={b} access="purchased" showAccess />)}
          </div>
        </section>
      )}
      {mockups.total > 0 && (
        <section id="all">
          <div className="flex items-end justify-between">
            <h2 className="text-lg font-semibold">All purchased mockups <span className="font-normal text-ink-3">· {mockups.total}</span></h2>
          </div>
          <div className="mt-5"><Grid dense>{mockups.items.map((m) => <MockupCard key={m.id} m={m} access={access.get(m.id)} showAccess />)}</Grid></div>
          <Pagination page={mockups.page} pageCount={mockups.pageCount} makeHref={(p) => `${basePath}?page=${p}#all`} />
        </section>
      )}
    </div>
  );
}

export function ConversionBanner() {
  return (
    <div className="flex flex-col gap-4 rounded-[var(--radius-lg)] border border-line bg-surface p-5 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p className="font-medium">Keep all your Etsy purchases in one personal library.</p>
        <p className="mt-1 text-sm text-ink-3">Optional and free. Your current access keeps working either way.</p>
      </div>
      <ButtonLink href="/sign-up?next=/library" variant="secondary" className="shrink-0">Create free account</ButtonLink>
    </div>
  );
}
