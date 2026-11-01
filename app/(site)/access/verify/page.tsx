import type { Metadata } from "next";
import Link from "next/link";
import { confirmEmailAction } from "../actions";
import { Button, ButtonLink } from "@/components/ui/button";
import { Notice } from "@/components/ui/feedback";

export const metadata: Metadata = { title: "Confirm your email", robots: { index: false } };

const STATUS: Record<string, { title: string; body: string; tone: "success" | "warning" }> = {
  pending: { title: "Thanks — your email is confirmed", body: "We’re verifying your order with our team. You’ll get an email with your access link as soon as it’s approved, usually within one business day.", tone: "success" },
  conflict: { title: "We need to take a closer look", body: "This order needs a manual check before we can open it. We’ll email you as soon as it’s resolved.", tone: "warning" },
  needs_info: { title: "We need a little more information", body: "Our team will email you with what’s needed.", tone: "warning" },
};

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ token?: string; status?: string; error?: string }> }) {
  const { token, status, error } = await searchParams;
  return (
    <div className="mx-auto max-w-md px-4 py-16 sm:py-24">
      {error ? (
        <>
          <h1 className="font-display text-4xl">This link has expired</h1>
          <Notice tone="warning" className="mt-6">Confirmation links work once and for 60 minutes. Submit your order again and we’ll send a fresh link.</Notice>
          <ButtonLink href="/access" className="mt-6 w-full">Start again</ButtonLink>
        </>
      ) : status ? (
        <>
          <h1 className="font-display text-4xl">{STATUS[status]?.title ?? "Request received"}</h1>
          <Notice tone={STATUS[status]?.tone ?? "success"} className="mt-6">{STATUS[status]?.body ?? "We’ll be in touch by email."}</Notice>
          <p className="mt-8 text-sm text-ink-3">While you wait: <Link href="/sign-up" className="font-medium text-ink underline underline-offset-4">create a free account</Link> with the same email and approved purchases will appear in your library automatically.</p>
        </>
      ) : token ? (
        <>
          <h1 className="font-display text-4xl">Confirm your email</h1>
          <p className="mt-3 text-[15px] text-ink-2">Continue to confirm this email address and check your Etsy order.</p>
          <form action={confirmEmailAction} className="mt-8">
            <input type="hidden" name="token" value={token} />
            <Button type="submit" size="lg" className="w-full">Continue to my purchase</Button>
          </form>
        </>
      ) : (
        <ButtonLink href="/access">Access a purchase</ButtonLink>
      )}
    </div>
  );
}
