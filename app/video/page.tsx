"use client";
import { useState } from "react";
import "./studio.css";
import { styleEditor } from "./appearance";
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
    <main className="iv">
      <nav>
        <span className="brand">iconary</span>
        <a
          href="https://iconary.etsy.com"
          target="_blank"
          rel="noopener noreferrer"
        >
          Etsy shop ↗
        </a>
      </nav>
      <div className="access">
        <div
          className="cover"
          role="img"
          aria-label="Sample design printed on a white Iced Latte T-shirt"
        >
          <span className="tag">Studio preview</span>
          <div className="bar">
            <b>Iced Latte</b>
            <span>00:08　 /　 01</span>
          </div>
        </div>
        <form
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
              setHtml(styleEditor(await file.text()));
            } catch {
              setMessage("Unable to open your mockup. Please contact Iconary.");
            } finally {
              setBusy(false);
            }
          }}
        >
          <small>Customer access</small>
          <h1>
            Video Mockup
            <br />
            <i>Studio</i>
          </h1>
          <p>
            Enter the private code from your Etsy message to open your video and
            add your artwork.
          </p>
          <label>
            Access code
            <input
              name="code"
              required
              maxLength={64}
              spellCheck={false}
              autoComplete="off"
              placeholder="ICN-…"
            />
          </label>
          <button className="bar" disabled={busy}>
            {busy ? "Opening…" : "Unlock my mockup"}
            <span aria-hidden="true">→</span>
          </button>
          <div role="status">{message}</div>
          <details>
            <summary>Need help with your code?</summary>
            <p>
              Use Chrome on a computer. Each code supports two browser profiles.
              Clearing cookies may require a reset.
            </p>
            <p>For help, reply to your Iconary order message on Etsy.</p>
          </details>
        </form>
      </div>
    </main>
  );
}
