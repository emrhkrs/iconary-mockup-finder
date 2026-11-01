import type { Metadata } from "next";
import { openMagicLinkAction } from "../actions";
import { Button, ButtonLink } from "@/components/ui/button";
import { Notice } from "@/components/ui/feedback";

export const metadata: Metadata = { title: "Open your purchases", robots: { index: false } };

export default async function OpenPage({ searchParams }: { searchParams: Promise<{ token?: string; error?: string }> }) {
  const { token, error } = await searchParams;
  return (
    <div className="mx-auto max-w-md px-4 py-16 sm:py-24">
      {error || !token ? (
        <>
          <h1 className="font-display text-4xl">This link can’t be used</h1>
          <Notice tone="warning" className="mt-6">Access links work once and expire after 24 hours. Request a new one with the email you used for your purchase.</Notice>
          <ButtonLink href="/access/link" className="mt-6 w-full">Get a new link</ButtonLink>
        </>
      ) : (
        <>
          <h1 className="font-display text-4xl">Your purchases are ready</h1>
          <p className="mt-3 text-[15px] text-ink-2">Continue to open your ICONARY purchase library on this device.</p>
          <form action={openMagicLinkAction} className="mt-8">
            <input type="hidden" name="token" value={token} />
            <Button type="submit" size="lg" className="w-full">Open my purchases</Button>
          </form>
        </>
      )}
    </div>
  );
}
