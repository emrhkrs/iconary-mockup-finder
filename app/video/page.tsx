"use client";
import { useState } from "react";
export default function Video() {
  const [html, setHtml] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  if (html)
    return (
      <iframe
        className="fixed inset-0 w-full h-dvh border-none"
        title="Iconary Video Studio"
        sandbox="allow-scripts allow-downloads"
        srcDoc={html}
      />
    );
  return (
    <main className="min-h-screen grid place-items-center bg-[#f6f4ee] p-5 text-stone-900">
      <form
        className="bg-white rounded-3xl p-9 shadow-sm max-w-md w-full space-y-6"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          const code = new FormData(e.currentTarget).get("code");
          setBusy(true);
          setMessage("Opening your mockup…");
          try {
            const response = await fetch("/api/video", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action: "unlock", code }),
            });
            const result = await response.json();
            if (!response.ok) {
              setMessage(result.error);
              return;
            }
            const file = await fetch(result.url, {
              cache: "no-store",
              credentials: "omit",
            });
            if (!file.ok) throw Error();
            setHtml(await file.text());
          } catch {
            setMessage("Unable to open your mockup. Please contact Iconary.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <strong className="text-3xl font-serif">iconary</strong>
        <h1 className="text-3xl tracking-tight">Video Mockup Studio</h1>
        <label className="block">
          Your access code
          <input
            name="code"
            autoComplete="off"
            required
            maxLength={64}
            placeholder="ICN-…"
            className="block mt-2 w-full rounded-xl border p-3"
          />
        </label>
        <button
          disabled={busy}
          className="bg-[#214d39] text-white w-full p-3 rounded-xl"
        >
          Unlock my mockup
        </button>
        <p role="status">{message}</p>
        <p className="text-sm text-stone-600">
          Use desktop Chrome. Each code supports two browser profiles. Clearing
          cookies may require a reset. For help, contact Iconary on Etsy.
        </p>
      </form>
    </main>
  );
}
