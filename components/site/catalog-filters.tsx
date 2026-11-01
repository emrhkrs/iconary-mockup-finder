import Link from "next/link";
import type { Facets, FilterKey } from "@/lib/catalog/queries";

const GROUPS: { key: FilterKey; label: string }[] = [
  { key: "garment", label: "Garment model" },
  { key: "product_type", label: "Product" },
  { key: "color", label: "Color" },
  { key: "view", label: "View" },
  { key: "model_type", label: "Model" },
  { key: "scene_type", label: "Scene" },
  { key: "season", label: "Season" },
];

const SCENE_LABELS: Record<string, string> = { lifestyle: "Lifestyle", flat_lay: "Flat lay", folded: "Folded", hanging: "Hanging" };

export type CatalogParams = Partial<Record<FilterKey | "q" | "sort" | "studio" | "page", string>>;

export function catalogHref(base: string, params: CatalogParams, change: CatalogParams) {
  const next = { ...params, ...change };
  if (!("page" in change)) delete next.page;
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(next)) if (v) sp.set(k, v);
  const s = sp.toString();
  return s ? `${base}?${s}` : base;
}

function FilterGroups({ facets, params, base }: { facets: Facets; params: CatalogParams; base: string }) {
  return (
    <div className="space-y-7">
      <div>
        <Link href={catalogHref(base, params, { studio: params.studio ? "" : "1" })}
          className="flex items-center justify-between rounded-md border border-line bg-surface px-3 py-2.5 text-sm hover:border-ink" aria-pressed={Boolean(params.studio)}>
          <span>Studio-ready only</span>
          <span className={`h-5 w-9 rounded-full p-0.5 transition-colors ${params.studio ? "bg-ink" : "bg-line-strong"}`}>
            <span className={`block h-4 w-4 rounded-full bg-white transition-transform ${params.studio ? "translate-x-4" : ""}`} />
          </span>
        </Link>
      </div>
      {GROUPS.map((g) => {
        const options = facets[g.key] ?? [];
        if (!options.length) return null;
        const active = params[g.key];
        return (
          <fieldset key={g.key}>
            <legend className="mb-2 text-xs font-medium uppercase tracking-[0.14em] text-ink-3">{g.label}</legend>
            <ul className="flex flex-wrap gap-1.5">
              {options.slice(0, 24).map((o) => {
                const on = active === o.value;
                return (
                  <li key={o.value}>
                    <Link href={catalogHref(base, params, { [g.key]: on ? "" : o.value })} aria-pressed={on}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] transition-colors ${on ? "border-ink bg-ink text-paper" : "border-line bg-surface text-ink-2 hover:border-ink-3"}`}>
                      {g.key === "scene_type" ? SCENE_LABELS[o.value] ?? o.value : o.label ?? o.value}
                      <span className={on ? "text-paper/60" : "text-ink-4"}>{o.count}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </fieldset>
        );
      })}
    </div>
  );
}

export function CatalogFilters({ facets, params, base }: { facets: Facets; params: CatalogParams; base: string }) {
  const activeCount = GROUPS.filter((g) => params[g.key]).length + (params.studio ? 1 : 0);
  return (
    <>
      {/* Mobile: collapsible sheet; Desktop: sidebar */}
      <details className="rounded-[var(--radius-lg)] border border-line bg-surface lg:hidden">
        <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
          <span>Filters{activeCount ? ` (${activeCount})` : ""}</span>
          <span aria-hidden className="text-ink-3">＋</span>
        </summary>
        <div className="border-t border-line p-4"><FilterGroups facets={facets} params={params} base={base} /></div>
      </details>
      <aside className="hidden lg:block" aria-label="Filters"><FilterGroups facets={facets} params={params} base={base} /></aside>
    </>
  );
}

export function ActiveFilters({ params, base }: { params: CatalogParams; base: string }) {
  const chips = GROUPS.filter((g) => params[g.key]).map((g) => ({ key: g.key, label: params[g.key]! }));
  if (params.studio) chips.push({ key: "studio" as FilterKey, label: "Studio-ready" });
  if (!chips.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {chips.map((c) => (
        <Link key={c.key} href={catalogHref(base, params, { [c.key]: "" })} className="inline-flex items-center gap-1.5 rounded-full bg-sunken px-3 py-1 text-[13px] text-ink-2 hover:bg-line">
          {c.label} <span aria-label="Remove filter">×</span>
        </Link>
      ))}
      <Link href={params.q ? `${base}?q=${encodeURIComponent(params.q)}` : base} className="text-[13px] text-ink-3 underline-offset-4 hover:underline">Clear all</Link>
    </div>
  );
}
