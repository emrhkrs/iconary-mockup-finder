import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { getGuestGrant } from "@/lib/guest/session";
import { AuthForm } from "@/components/auth/auth-form";
import { Notice } from "@/components/ui/feedback";

export const metadata: Metadata = { title: "Create a free account", robots: { index: false } };

export default async function SignUpPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next = "/library" } = await searchParams;
  if (await getSessionUser()) redirect("/account");
  const guest = await getGuestGrant();
  return (
    <div className="mx-auto grid max-w-5xl gap-12 px-4 py-16 sm:py-24 md:grid-cols-2">
      <div>
        <h1 className="font-display text-4xl sm:text-5xl">Keep all your purchases in one library.</h1>
        <ul className="mt-6 space-y-3 text-[15px] leading-6 text-ink-2">
          {["Add every Etsy order you’ve made — old ones too", "Search and download your mockups anytime", "Save Studio projects and favorites", "Free. Membership is optional."].map((t) => (
            <li key={t} className="flex gap-3"><span aria-hidden className="mt-1 text-success">✓</span>{t}</li>
          ))}
        </ul>
      </div>
      <div>
        {guest && (
          <Notice tone="success" className="mb-6" title="Your verified purchases come with you">
            Sign up with <strong>{guest.email}</strong> and the purchases you’ve already opened will appear in your library automatically.
          </Notice>
        )}
        <AuthForm mode="sign-up" next={next} />
        <p className="mt-6 text-center text-sm text-ink-3">Already have an account? <Link href="/sign-in" className="font-medium text-ink underline underline-offset-4">Sign in</Link></p>
      </div>
    </div>
  );
}
