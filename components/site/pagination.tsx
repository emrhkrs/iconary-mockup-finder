import Link from "next/link";

export function Pagination({ page, pageCount, makeHref }: { page: number; pageCount: number; makeHref: (page: number) => string }) {
  if (pageCount <= 1) return null;
  const pages = new Set([1, pageCount, page - 1, page, page + 1].filter((p) => p >= 1 && p <= pageCount));
  const sorted = [...pages].sort((a, b) => a - b);
  const item = "flex h-10 min-w-10 items-center justify-center rounded-md px-3 text-sm";
  return (
    <nav aria-label="Pagination" className="mt-12 flex flex-wrap items-center justify-center gap-1">
      {page > 1 ? <Link href={makeHref(page - 1)} className={`${item} text-ink-2 hover:bg-sunken`} rel="prev">← Previous</Link> : null}
      {sorted.map((p, i) => (
        <span key={p} className="flex items-center">
          {i > 0 && sorted[i - 1] !== p - 1 && <span className="px-1 text-ink-4">…</span>}
          {p === page
            ? <span aria-current="page" className={`${item} bg-ink text-paper`}>{p}</span>
            : <Link href={makeHref(p)} className={`${item} text-ink-2 hover:bg-sunken`}>{p}</Link>}
        </span>
      ))}
      {page < pageCount ? <Link href={makeHref(page + 1)} className={`${item} text-ink-2 hover:bg-sunken`} rel="next">Next →</Link> : null}
    </nav>
  );
}
