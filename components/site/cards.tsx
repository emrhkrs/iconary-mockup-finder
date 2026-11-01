import Link from "next/link";
import type { AccessReason } from "@/lib/access/viewer";
import type { BundleSummary, PublicMockup } from "@/lib/catalog/queries";
import { AccessBadge, Badge } from "@/components/ui/badge";
import { MockupImage } from "@/components/site/mockup-image";

export function MockupCard({ m, access, showAccess = false, priority = false }: { m: PublicMockup; access?: AccessReason | null; showAccess?: boolean; priority?: boolean }) {
  return (
    <article className="group relative">
      <Link href={`/mockups/${m.id}`} className="block overflow-hidden rounded-[var(--radius-lg)] focus-visible:outline-offset-4">
        <div className="relative aspect-[4/5] overflow-hidden rounded-[var(--radius-lg)] bg-sunken">
          <MockupImage src={m.preview_image} alt={m.title ?? m.file_number} priority={priority}
            className="h-full w-full transition-transform duration-500 group-hover:scale-[1.03]" />
          <div className="pointer-events-none absolute inset-x-2 top-2 flex flex-wrap gap-1">
            {showAccess && <AccessBadge reason={access} className="shadow-sm" />}
            {m.studio_status === "published" && <Badge tone="neutral" className="bg-surface/90 shadow-sm">Studio ready</Badge>}
          </div>
        </div>
        <div className="mt-2.5 px-0.5">
          <h3 className="line-clamp-1 text-sm font-medium text-ink">{m.title ?? m.file_number}</h3>
          <p className="mt-0.5 line-clamp-1 text-[13px] text-ink-3">
            {[m.color, m.view, m.brand].filter(Boolean).join(" · ")}
          </p>
        </div>
      </Link>
    </article>
  );
}

export function BundleCard({ b, access, showAccess = false }: { b: BundleSummary; access?: AccessReason | null; showAccess?: boolean }) {
  const count = b.item_count || b.listed_item_count || 0;
  return (
    <article className="group">
      <Link href={`/bundles/${b.slug}`} className="block">
        <div className="relative aspect-[4/3] overflow-hidden rounded-[var(--radius-lg)] bg-sunken">
          <MockupImage src={b.cover_image} alt={b.title} className="h-full w-full transition-transform duration-500 group-hover:scale-[1.03]" />
          <div className="pointer-events-none absolute inset-x-2 top-2 flex flex-wrap gap-1">
            {showAccess && <AccessBadge reason={access} className="shadow-sm" />}
          </div>
        </div>
        <div className="mt-3 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="line-clamp-2 text-[15px] font-medium leading-snug">{b.title}</h3>
            <p className="mt-1 text-[13px] text-ink-3">
              {[b.garment?.name, count ? `${count} mockups` : null, b.category].filter(Boolean).join(" · ")}
            </p>
          </div>
          <span aria-hidden className="mt-0.5 text-ink-4 transition-transform group-hover:translate-x-0.5">→</span>
        </div>
      </Link>
    </article>
  );
}

export function Grid({ children, dense = false }: { children: React.ReactNode; dense?: boolean }) {
  return (
    <div className={`grid gap-x-4 gap-y-8 ${dense ? "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5" : "grid-cols-2 md:grid-cols-3 lg:grid-cols-4"}`}>
      {children}
    </div>
  );
}
