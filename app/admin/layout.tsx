import Link from "next/link";
import { getSessionUser } from "@/lib/auth/session";
import { AdminNav } from "@/components/admin/nav";
import { Wordmark } from "@/components/site/header";

export const metadata = { title: "Admin", robots: { index: false, follow: false } };

/**
 * Admin shell. New admin pages each call requireAdminPage(). The legacy tools (manage, batch-add,
 * autofill) keep working with the transitional password until an admin account exists.
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  const isAdmin = user?.role === "admin";
  return (
    <div className="min-h-dvh bg-paper">
      <header className="sticky top-0 z-30 flex h-14 items-center gap-4 border-b border-line bg-surface px-4">
        <Link href="/admin" className="flex items-center gap-2"><Wordmark /><span className="text-xs text-ink-3">Admin</span></Link>
        <div className="ml-auto flex items-center gap-3 text-sm">
          {isAdmin ? <span className="hidden text-ink-3 sm:inline">{user.email}</span> : <Link href="/sign-in?next=/admin" className="underline underline-offset-4">Sign in as admin</Link>}
          <Link href="/" className="text-ink-2 hover:text-ink">View site</Link>
        </div>
      </header>
      <div className="mx-auto flex max-w-[1440px] gap-8 px-4 py-6">
        {isAdmin && <aside className="hidden w-52 shrink-0 md:block"><div className="sticky top-20"><AdminNav /></div></aside>}
        <main id="main" className="min-w-0 flex-1">
          {isAdmin && <details className="mb-4 md:hidden"><summary className="cursor-pointer text-sm font-medium">Admin menu</summary><div className="mt-3"><AdminNav /></div></details>}
          {children}
        </main>
      </div>
    </div>
  );
}
