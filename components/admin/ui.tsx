import Link from "next/link";
import type { ReactNode } from "react";
import { Notice } from "@/components/ui/feedback";

export function AdminPage({ title, description, actions, children, flash }: { title: string; description?: ReactNode; actions?: ReactNode; children: ReactNode; flash?: { ok?: string; err?: string } }) {
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div><h1 className="text-2xl font-semibold tracking-tight">{title}</h1>{description && <p className="mt-1 text-sm text-ink-3">{description}</p>}</div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      {flash?.ok && <Notice tone="success">{flash.ok}</Notice>}
      {flash?.err && <Notice tone="danger">{flash.err}</Notice>}
      {children}
    </div>
  );
}

export function Table({ head, children, empty }: { head: string[]; children: ReactNode; empty?: boolean }) {
  return (
    <div className="overflow-x-auto rounded-[var(--radius-lg)] border border-line bg-surface">
      <table className="w-full min-w-[640px] text-sm">
        <thead className="border-b border-line bg-paper text-left text-xs uppercase tracking-wide text-ink-3">
          <tr>{head.map((h) => <th key={h} scope="col" className="px-3 py-2.5 font-medium">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
      {empty && <p className="px-4 py-10 text-center text-sm text-ink-3">Nothing here.</p>}
    </div>
  );
}

export const td = "px-3 py-2.5 align-top";

export function Section({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="rounded-[var(--radius-lg)] border border-line bg-surface p-4 sm:p-5">
      <div className="mb-4 flex items-center justify-between gap-2"><h2 className="font-semibold">{title}</h2>{aside}</div>
      {children}
    </section>
  );
}

export function Tabs({ items, current }: { items: [string, string, number?][]; current: string }) {
  return (
    <div className="scroll-row flex gap-1 overflow-x-auto">
      {items.map(([href, label, n]) => (
        <Link key={href} href={href} aria-current={current === href ? "page" : undefined}
          className={`shrink-0 rounded-md px-3 py-1.5 text-sm ${current === href ? "bg-ink text-paper" : "text-ink-2 hover:bg-sunken"}`}>
          {label}{n != null && <span className="ml-1.5 opacity-60">{n}</span>}
        </Link>
      ))}
    </div>
  );
}

export type Flash = { ok?: string; err?: string };
