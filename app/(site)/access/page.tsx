import type { Metadata } from "next";
import Link from "next/link";
import { getBundleBySlug } from "@/lib/catalog/queries";
import { getViewer } from "@/lib/access/viewer";
import { getFlag } from "@/lib/settings";
import { Container } from "@/components/ui/layout";
import { ButtonLink } from "@/components/ui/button";
import { Notice } from "@/components/ui/feedback";
import { MockupImage } from "@/components/site/mockup-image";
import { AccountClaimForm, GuestClaimForm } from "@/components/access/forms";

export const metadata: Metadata = {
  title: "Access your Etsy purchase",
  description: "Bought ICONARY mockups on Etsy? Verify your order to open your files — with or without an account.",
};

export default async function AccessPage({ searchParams }: { searchParams: Promise<{ bundle?: string }> }) {
  const { bundle: slug } = await searchParams;
  const safeSlug = slug && /^[a-z0-9-]{1,80}$/.test(slug) ? slug : undefined;
  const [viewer, bundle, guestEnabled] = await Promise.all([getViewer(), safeSlug ? getBundleBySlug(safeSlug) : null, getFlag("guest_access_enabled", true)]);

  return (
    <Container className="py-10 sm:py-16">
      <div className="mx-auto grid max-w-5xl gap-10 lg:grid-cols-[1fr_1.1fr] lg:gap-16">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.18em] text-ink-3">Etsy purchase access</p>
          <h1 className="mt-2 font-display text-4xl leading-tight sm:text-5xl">Open the mockups you bought on Etsy.</h1>
          <p className="mt-4 text-[16px] leading-7 text-ink-2">Enter your Etsy order number and we’ll unlock exactly what you purchased. You don’t need an account — but a free one keeps all your orders together.</p>
          {bundle && (
            <div className="mt-8 flex items-center gap-4 rounded-[var(--radius-lg)] border border-line bg-surface p-3">
              <MockupImage src={bundle.cover_image} alt="" size="sm" className="h-20 w-16 shrink-0 rounded-[var(--radius-md)]" />
              <div className="min-w-0">
                <p className="text-[13px] text-ink-3">You’re opening</p>
                <p className="font-medium leading-snug">{bundle.title}</p>
                <p className="text-[13px] text-ink-3">{bundle.item_count} mockups</p>
              </div>
            </div>
          )}
          <ol className="mt-8 space-y-4 text-[15px] text-ink-2">
            {["Enter your order number and the email you used on Etsy.", "Confirm your email with the link we send.", "Open and download your files. Most orders are verified instantly; others within one business day."].map((t, i) => (
              <li key={t} className="flex gap-3"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sunken text-xs font-medium">{i + 1}</span>{t}</li>
            ))}
          </ol>
        </div>

        <div className="rounded-[var(--radius-xl)] border border-line bg-surface p-5 shadow-[var(--shadow-card)] sm:p-8">
          {viewer.user ? (
            <>
              <h2 className="text-xl font-semibold">Add an Etsy order to your library</h2>
              <p className="mt-1 mb-6 text-sm text-ink-3">Signed in as {viewer.user.email}.</p>
              <AccountClaimForm bundle={safeSlug} />
            </>
          ) : (
            <>
              {viewer.guest && (
                <Notice tone="success" className="mb-6" title="You already have verified purchases">
                  <Link href="/access/library" className="font-medium underline underline-offset-4">Open my purchases</Link> — or add another order below.
                </Notice>
              )}
              <h2 className="text-xl font-semibold">Access my purchase</h2>
              <p className="mt-1 mb-6 text-sm text-ink-3">No account needed.</p>
              {guestEnabled ? <GuestClaimForm bundle={safeSlug} /> : <Notice tone="warning">Guest access is temporarily unavailable. Please sign in or create a free account.</Notice>}
              <div className="mt-8 grid gap-2 border-t border-line pt-6 sm:grid-cols-2">
                <ButtonLink href={`/sign-up?next=${encodeURIComponent(`/access${safeSlug ? `?bundle=${safeSlug}` : ""}`)}`} variant="secondary">Create a free account</ButtonLink>
                <ButtonLink href="/pricing" variant="ghost">Explore Membership</ButtonLink>
              </div>
              <p className="mt-4 text-center text-[13px] text-ink-3">Lost your access link? <Link href="/access/link" className="underline underline-offset-4">Get a new one</Link></p>
            </>
          )}
        </div>
      </div>
    </Container>
  );
}
