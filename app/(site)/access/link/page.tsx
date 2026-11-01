import type { Metadata } from "next";
import Link from "next/link";
import { RequestLinkForm } from "@/components/access/forms";

export const metadata: Metadata = { title: "Get a new access link", robots: { index: false } };

export default function LinkPage() {
  return (
    <div className="mx-auto max-w-md px-4 py-16 sm:py-24">
      <h1 className="font-display text-4xl">Get a new access link</h1>
      <p className="mt-3 mb-8 text-[15px] text-ink-2">We’ll email a one-time link that opens your verified purchases on this device.</p>
      <RequestLinkForm />
      <p className="mt-8 text-center text-sm text-ink-3">Haven’t verified an order yet? <Link href="/access" className="font-medium text-ink underline underline-offset-4">Start here</Link></p>
    </div>
  );
}
