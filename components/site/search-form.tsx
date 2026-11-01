export function SearchForm({ defaultValue = "", action = "/mockups", size = "md", autoFocus = false, hidden }: { defaultValue?: string; action?: string; size?: "md" | "lg"; autoFocus?: boolean; hidden?: Record<string, string | undefined> }) {
  return (
    <form action={action} method="get" role="search" className="relative w-full">
      <label htmlFor={`search-${size}`} className="sr-only">Search mockups</label>
      <svg aria-hidden className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-3" width="18" height="18" viewBox="0 0 20 20"><circle cx="9" cy="9" r="6" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="m14 14 4 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
      <input id={`search-${size}`} name="q" type="search" defaultValue={defaultValue} autoFocus={autoFocus} enterKeyHint="search"
        placeholder="Search “Comfort Colors ivory”, a file number or an Etsy link"
        className={`w-full rounded-[var(--radius-lg)] border border-line-strong bg-surface pl-11 pr-24 text-[15px] shadow-[var(--shadow-card)] placeholder:text-ink-4 focus:border-ink focus:outline-none focus:ring-2 focus:ring-ink/10 ${size === "lg" ? "h-14" : "h-12"}`} />
      {Object.entries(hidden ?? {}).map(([k, v]) => v ? <input key={k} type="hidden" name={k} value={v} /> : null)}
      <button type="submit" className={`absolute right-1.5 top-1/2 -translate-y-1/2 rounded-[var(--radius-md)] bg-ink px-4 text-sm font-medium text-paper hover:bg-ink-2 ${size === "lg" ? "h-11" : "h-9"}`}>Search</button>
    </form>
  );
}
