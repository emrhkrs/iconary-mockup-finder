"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const GROUPS: [string, [string, string][]][] = [
  ["", [["/admin", "Overview"]]],
  ["Customers", [["/admin/claims", "Etsy orders & access"], ["/admin/customers", "Customers"], ["/admin/memberships", "Memberships"]]],
  ["Catalog", [["/admin/manage", "Mockups"], ["/admin/batch-add", "Batch add"], ["/admin/autofill", "Auto fill from Etsy"], ["/admin/bundles", "Bundles"], ["/admin/studio", "Studio templates"], ["/admin/listings", "Etsy listing map"]]],
  ["System", [["/admin/notifications", "Notifications"], ["/admin/settings", "Settings & plans"], ["/admin/audit", "Audit log"]]],
];

export function AdminNav() {
  const path = usePathname();
  return (
    <nav aria-label="Admin" className="space-y-5 text-sm">
      {GROUPS.map(([g, items]) => (
        <div key={g || "root"}>
          {g && <p className="mb-1 px-2 text-xs font-medium uppercase tracking-wide text-ink-4">{g}</p>}
          <ul className="space-y-0.5">
            {items.map(([href, label]) => {
              const on = href === "/admin" ? path === href : path.startsWith(href);
              return <li key={href}><Link href={href} aria-current={on ? "page" : undefined} className={`block rounded-md px-2 py-1.5 ${on ? "bg-ink text-paper" : "text-ink-2 hover:bg-sunken"}`}>{label}</Link></li>;
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
