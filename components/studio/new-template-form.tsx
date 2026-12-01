"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export function NewTemplateForm() {
  const router = useRouter();
  const [fileNumber, setFileNumber] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form className="flex flex-col gap-2 sm:flex-row" onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true); setErr(null);
      const j = await (await fetch("/api/admin/studio/templates", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ fileNumber }) })).json();
      setBusy(false);
      if (!j.ok) return setErr(j.message);
      router.push(`/admin/studio/${j.id}`);
    }}>
      <input value={fileNumber} onChange={(e) => setFileNumber(e.target.value)} required placeholder="Mockup file number, e.g. ivory12.c1717" aria-label="Mockup file number"
        className="h-10 flex-1 rounded-md border border-line-strong px-3 text-sm" />
      <button disabled={busy} className="h-10 rounded-md bg-ink px-4 text-sm text-paper disabled:opacity-50">{busy ? "Creating…" : "Create template"}</button>
      {err && <p className="text-sm text-danger sm:self-center">{err}</p>}
    </form>
  );
}
