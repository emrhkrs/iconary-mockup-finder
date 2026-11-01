import type { Metadata } from "next";
import Link from "next/link";
import { adminDb } from "@/lib/supabase/admin";
import { getViewer } from "@/lib/access/viewer";
import { getLibrary } from "@/lib/library";
import { getFlag, getSetting } from "@/lib/settings";
import { formatInZone } from "@/lib/format";
import { track } from "@/lib/analytics";
import { Container } from "@/components/ui/layout";
import { ButtonLink } from "@/components/ui/button";
import { Notice } from "@/components/ui/feedback";

export const metadata: Metadata = {
  title: "Membership",
  description: "ICONARY Membership: every eligible mockup collection and Studio Pro tools for a fixed period. Purchases stay yours.",
  alternates: { canonical: "/pricing" },
};

type Plan = { id: number; slug: string; name: string; description: string | null; price_display: string | null; highlights: string[]; external_checkout_url: string | null; checkout_enabled: boolean; duration_unit: string; duration_count: number };

export default async function PricingPage() {
  const viewer = await getViewer();
  const [{ data }, etsyCheckout, lib, tz] = await Promise.all([
    adminDb().from("membership_plans").select("id, slug, name, description, price_display, highlights, external_checkout_url, checkout_enabled, duration_unit, duration_count").eq("active", true).order("sort_order"),
    getFlag("etsy_membership_checkout"), getLibrary(viewer), getSetting<string>("business_timezone", "UTC"),
  ]);
  await track("membership_page_visited", { tier: viewer.user ? (lib.membership.active ? "member" : "free") : viewer.guest ? "guest" : "visitor" }, viewer.user?.id);
  const plans = (data ?? []) as Plan[];

  return (
    <Container className="py-12 sm:py-16">
      <div className="mx-auto max-w-3xl text-center">
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-ink-3">ICONARY Membership</p>
        <h1 className="mt-3 font-display text-5xl leading-tight sm:text-6xl">The whole eligible library, for as long as you need it.</h1>
        <p className="mt-5 text-[17px] leading-7 text-ink-2">Membership opens every collection marked as included, new collections added while you’re a member, and Studio Pro tools. It’s a fixed period — it never renews or charges you automatically.</p>
      </div>
      {lib.membership.active && (
        <Notice tone="success" className="mx-auto mt-10 max-w-3xl" title="You’re a member">Active until {formatInZone(lib.membership.endsAt!, tz)}.</Notice>
      )}
      <div className="mx-auto mt-12 grid max-w-5xl gap-4 md:grid-cols-3">
        {plans.map((p, i) => {
          const checkout = p.checkout_enabled && etsyCheckout && p.external_checkout_url ? p.external_checkout_url : null;
          return (
            <div key={p.id} className={`flex flex-col rounded-[var(--radius-xl)] border bg-surface p-6 ${i === 1 ? "border-ink shadow-[var(--shadow-pop)]" : "border-line"}`}>
              <h2 className="text-lg font-semibold">{p.name}</h2>
              {p.price_display ? <p className="mt-3 text-3xl font-semibold tabular-nums">{p.price_display}</p> : <p className="mt-3 text-sm text-ink-3">Pricing announced soon</p>}
              {p.description && <p className="mt-2 text-sm leading-6 text-ink-3">{p.description}</p>}
              <ul className="mt-5 flex-1 space-y-2 text-sm text-ink-2">
                {p.highlights.map((h) => <li key={h} className="flex gap-2"><span aria-hidden className="text-success">✓</span>{h}</li>)}
              </ul>
              <div className="mt-6">
                {checkout ? (
                  <ButtonLink href={checkout} className="w-full" variant={i === 1 ? "primary" : "secondary"}>Get {p.name.replace(/^Membership — /, "")}</ButtonLink>
                ) : (
                  <ButtonLink href="/contact?topic=membership" className="w-full" variant={i === 1 ? "primary" : "secondary"}>Request membership</ButtonLink>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div className="mx-auto mt-16 grid max-w-4xl gap-8 text-[15px] leading-7 text-ink-2 md:grid-cols-2">
        <div><h3 className="font-semibold text-ink">What happens when it ends?</h3><p className="mt-1">Membership-only mockups lock again. Anything you bought individually or as a bundle stays in your library, and your saved projects are kept.</p></div>
        <div><h3 className="font-semibold text-ink">I have Lifetime Whole Shop access</h3><p className="mt-1">Your lifetime rights are separate and permanent. You don’t need a membership for the library — see <Link href="/help" className="underline underline-offset-4">Help</Link> for details.</p></div>
      </div>
    </Container>
  );
}
