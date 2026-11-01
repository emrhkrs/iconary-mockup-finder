import Link from "next/link";
import { getViewer } from "@/lib/access/viewer";
import { buttonClass } from "@/components/ui/button";

const NAV = [
  { href: "/mockups", label: "Explore" },
  { href: "/bundles", label: "Bundles" },
  { href: "/studio", label: "Studio" },
  { href: "/pricing", label: "Membership" },
  { href: "/access", label: "Etsy purchase access" },
];

export function Wordmark({ className = "" }: { className?: string }) {
  // Text wordmark until the original ICONARY logo file is supplied (replace here only).
  return <span className={`text-[15px] font-semibold tracking-[0.28em] ${className}`}>ICONARY</span>;
}

export async function SiteHeader() {
  const { user, guest } = await getViewer();
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-paper/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-6 px-4 sm:px-6 lg:px-8">
        <Link href="/" aria-label="ICONARY home" className="shrink-0"><Wordmark /></Link>
        <nav aria-label="Main" className="hidden items-center gap-1 lg:flex">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="rounded-md px-3 py-2 text-sm text-ink-2 transition-colors hover:bg-sunken hover:text-ink">
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto hidden items-center gap-2 sm:flex">
          {user ? (
            <>
              {user.role === "admin" && <Link href="/admin" className={buttonClass("ghost", "sm")}>Admin</Link>}
              <Link href="/library" className={buttonClass("ghost", "sm")}>My Library</Link>
              <Link href="/account" className={buttonClass("secondary", "sm")}>Account</Link>
            </>
          ) : guest ? (
            <>
              <Link href="/access/library" className={buttonClass("ghost", "sm")}>My purchases</Link>
              <Link href="/sign-up" className={buttonClass("primary", "sm")}>Create free account</Link>
            </>
          ) : (
            <>
              <Link href="/sign-in" className={buttonClass("ghost", "sm")}>Sign in</Link>
              <Link href="/sign-up" className={buttonClass("primary", "sm")}>Create free account</Link>
            </>
          )}
        </div>
        <details className="group relative ml-auto sm:ml-0 lg:hidden">
          <summary className="flex h-10 w-10 cursor-pointer list-none items-center justify-center rounded-md text-ink hover:bg-sunken [&::-webkit-details-marker]:hidden" aria-label="Menu">
            <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M3 6h14M3 10h14M3 14h14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
          </summary>
          <div className="fixed inset-x-0 top-16 border-b border-line bg-paper px-4 pb-6 pt-2 shadow-[var(--shadow-pop)]">
            <nav aria-label="Mobile" className="flex flex-col">
              {NAV.map((n) => (
                <Link key={n.href} href={n.href} className="border-b border-line py-3.5 text-[15px] text-ink">{n.label}</Link>
              ))}
            </nav>
            <div className="mt-4 grid grid-cols-2 gap-2">
              {user ? (
                <>
                  <Link href="/library" className={buttonClass("secondary", "md")}>My Library</Link>
                  <Link href="/account" className={buttonClass("primary", "md")}>Account</Link>
                  {user.role === "admin" && <Link href="/admin" className={buttonClass("ghost", "md", "col-span-2")}>Admin</Link>}
                </>
              ) : (
                <>
                  <Link href={guest ? "/access/library" : "/sign-in"} className={buttonClass("secondary", "md")}>{guest ? "My purchases" : "Sign in"}</Link>
                  <Link href="/sign-up" className={buttonClass("primary", "md")}>Create account</Link>
                </>
              )}
            </div>
          </div>
        </details>
      </div>
    </header>
  );
}
