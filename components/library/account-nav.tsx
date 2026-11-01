"use client";
import { usePathname } from "next/navigation";
import Link from "next/link";

const ITEMS = [
  ["/account", "Overview"], ["/library", "My Library"], ["/account/purchases", "Purchases"],
  ["/account/membership", "Membership"], ["/account/notifications", "Notifications"], ["/account/settings", "Settings"],
] as const;

export function AccountNav() {
  const path = usePathname();
  return (
    <nav aria-label="Account" className="scroll-row -mx-4 flex gap-1 overflow-x-auto border-b border-line px-4 sm:mx-0 sm:px-0">
      {ITEMS.map(([href, label]) => (
        <Link key={href} href={href} aria-current={path === href ? "page" : undefined} className="shrink-0 border-b-2 border-transparent px-3 pb-3 pt-1 text-sm text-ink-3 hover:text-ink aria-[current=page]:border-ink aria-[current=page]:text-ink">{label}</Link>
      ))}
    </nav>
  );
}
