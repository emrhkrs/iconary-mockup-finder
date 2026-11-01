import Link from "next/link";
import { Wordmark } from "@/components/site/header";

const COLS = [
  { title: "Library", links: [["Explore mockups", "/mockups"], ["Bundles", "/bundles"], ["Comfort Colors C1717", "/mockups?garment=c1717"], ["Gildan 18000", "/mockups?garment=18000"]] },
  { title: "Product", links: [["ICONARY Studio", "/studio"], ["Membership", "/pricing"], ["How it works", "/how-it-works"]] },
  { title: "Customers", links: [["Etsy purchase access", "/access"], ["My Library", "/library"], ["Help & FAQ", "/help"], ["Contact", "/contact"]] },
  { title: "Legal", links: [["License", "/license"], ["Terms", "/terms"], ["Privacy", "/privacy"]] },
] as const;

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-line bg-surface">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.4fr_repeat(4,1fr)] lg:px-8">
        <div>
          <Wordmark />
          <p className="mt-3 max-w-xs text-sm leading-6 text-ink-3">Real-photography apparel mockups for Etsy and print-on-demand sellers.</p>
          <div className="mt-4 flex gap-4 text-sm">
            <a href="https://iconary.etsy.com/" target="_blank" rel="noopener noreferrer" className="text-ink-2 underline-offset-4 hover:underline">Etsy shop</a>
            <a href="https://www.instagram.com/iconarymockup/" target="_blank" rel="noopener noreferrer" className="text-ink-2 underline-offset-4 hover:underline">Instagram</a>
          </div>
        </div>
        {COLS.map((c) => (
          <div key={c.title}>
            <p className="text-sm font-medium">{c.title}</p>
            <ul className="mt-3 space-y-2">
              {c.links.map(([label, href]) => (
                <li key={href}><Link href={href} className="text-sm text-ink-3 hover:text-ink">{label}</Link></li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-line">
        <p className="mx-auto max-w-7xl px-4 py-5 text-xs text-ink-4 sm:px-6 lg:px-8">© {new Date().getFullYear()} ICONARY. Etsy is a trademark of Etsy, Inc. ICONARY is not affiliated with Etsy.</p>
      </div>
    </footer>
  );
}
