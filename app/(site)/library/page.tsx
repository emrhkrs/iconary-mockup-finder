import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { getViewer } from "@/lib/access/viewer";
import { getLibrary } from "@/lib/library";
import { formatInZone } from "@/lib/format";
import { getSetting } from "@/lib/settings";
import { Container, PageHeader } from "@/components/ui/layout";
import { ButtonLink } from "@/components/ui/button";
import { Notice } from "@/components/ui/feedback";
import { AccountNav } from "@/components/library/account-nav";
import { OwnedLibrary } from "@/components/library/owned";

export const metadata: Metadata = { title: "My Library", robots: { index: false } };

export default async function LibraryPage({ searchParams }: { searchParams: Promise<{ page?: string; attached?: string }> }) {
  await requireUser("/library");
  const { page, attached } = await searchParams;
  const viewer = await getViewer();
  const [lib, tz] = await Promise.all([getLibrary(viewer), getSetting<string>("business_timezone", "UTC")]);

  return (
    <Container className="py-8 sm:py-10">
      <AccountNav />
      <div className="mt-8">
        <PageHeader title="My Library" description="Everything you’ve bought, plus everything included in your access."
          actions={<ButtonLink href="/account/purchases" variant="secondary">Add Etsy order</ButtonLink>} />
        {attached && <Notice tone="success" className="mt-6" title="Purchases added">Your verified guest purchases are now in your account.</Notice>}

        {lib.membership.active ? (
          <div className="mt-6 flex flex-col gap-3 rounded-[var(--radius-lg)] border border-accent/20 bg-accent-soft px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-medium text-accent">Membership collection</p>
              <p className="mt-0.5 text-sm text-ink-2">Every eligible collection is open to you until {formatInZone(lib.membership.endsAt!, tz)}.</p>
            </div>
            <ButtonLink href="/mockups" variant="accent" className="shrink-0">Browse all collections</ButtonLink>
          </div>
        ) : lib.membership.lastEndedAt ? (
          <Notice className="mt-6" title="Your membership has ended">
            Membership-only mockups are locked, but everything you purchased stays below. <Link href="/pricing" className="font-medium text-ink underline underline-offset-4">Renew membership</Link>
          </Notice>
        ) : null}

        <div className="mt-10">
          <OwnedLibrary viewer={viewer} page={Math.max(1, Number(page) || 1)} basePath="/library"
            emptyAction={<><ButtonLink href="/account/purchases">Add an Etsy order</ButtonLink><ButtonLink href="/mockups" variant="secondary">Explore mockups</ButtonLink></>} />
        </div>
      </div>
    </Container>
  );
}
