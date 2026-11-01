import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getViewer } from "@/lib/access/viewer";
import { formatDate } from "@/lib/format";
import { Container, PageHeader } from "@/components/ui/layout";
import { ButtonLink } from "@/components/ui/button";
import { Notice } from "@/components/ui/feedback";
import { ConversionBanner, OwnedLibrary } from "@/components/library/owned";

export const metadata: Metadata = { title: "My purchases", robots: { index: false } };

export default async function GuestLibraryPage({ searchParams }: { searchParams: Promise<{ page?: string; welcome?: string }> }) {
  const { page, welcome } = await searchParams;
  const viewer = await getViewer();
  if (viewer.user) redirect("/library");
  if (!viewer.guest) redirect("/access/link");

  return (
    <Container className="py-10">
      <PageHeader eyebrow="Guest access" title="My purchases"
        description={<>Verified for {viewer.guest.email}. This device stays signed in until {formatDate(viewer.guest.expiresAt)}.</>}
        actions={<ButtonLink href="/access" variant="secondary">Add another order</ButtonLink>} />
      {welcome && <Notice tone="success" className="mt-6" title="Your order is verified">Your files are ready below.</Notice>}
      <div className="mt-6"><ConversionBanner /></div>
      <div className="mt-10">
        <OwnedLibrary viewer={viewer} page={Math.max(1, Number(page) || 1)} basePath="/access/library" emptyAction={<ButtonLink href="/access">Add an order</ButtonLink>} />
      </div>
      <div className="mt-16 rounded-[var(--radius-lg)] bg-sunken px-5 py-5 text-sm text-ink-2">
        Want more than you bought? <a href="/pricing" className="font-medium text-ink underline underline-offset-4">Explore every ICONARY collection with Membership.</a>
      </div>
    </Container>
  );
}
