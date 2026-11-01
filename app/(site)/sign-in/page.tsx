import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { AuthForm } from "@/components/auth/auth-form";
import { Notice } from "@/components/ui/feedback";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next = "/account", error } = await searchParams;
  if (await getSessionUser()) redirect(next.startsWith("/") ? next : "/account");
  return (
    <div className="mx-auto max-w-md px-4 py-16 sm:py-24">
      <h1 className="font-display text-4xl">Sign in</h1>
      <p className="mt-2 text-[15px] text-ink-3">Welcome back. Your purchases and projects are waiting.</p>
      {error && <Notice tone="danger" className="mt-6">That sign-in link is invalid or has expired. Request a new one below.</Notice>}
      <div className="mt-8"><AuthForm mode="sign-in" next={next} /></div>
      <p className="mt-8 text-center text-sm text-ink-3">New to ICONARY? <Link href={`/sign-up?next=${encodeURIComponent(next)}`} className="font-medium text-ink underline underline-offset-4">Create a free account</Link></p>
      <p className="mt-3 text-center text-sm text-ink-3">Bought on Etsy and don’t want an account? <Link href="/access" className="font-medium text-ink underline underline-offset-4">Access your purchase</Link></p>
    </div>
  );
}
