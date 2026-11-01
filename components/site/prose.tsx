export function Prose({ title, children, draft }: { title: string; children: React.ReactNode; draft?: boolean }) {
  return (
    <div className="mx-auto max-w-2xl px-4 py-12 sm:py-16">
      {draft && <p className="mb-6 rounded-md bg-warning-soft px-4 py-3 text-sm text-warning">Draft — this page needs review by ICONARY before launch.</p>}
      <h1 className="font-display text-5xl">{title}</h1>
      <div className="mt-8 space-y-5 text-[16px] leading-7 text-ink-2 [&_h2]:mt-10 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-ink [&_a]:text-ink [&_a]:underline [&_a]:underline-offset-4">{children}</div>
    </div>
  );
}
