"use client";
import { useState } from "react";
type Video = { id: string; video_id: string; title: string };
type Row = {
  id: string;
  video_id: string;
  code_last_four: string;
  order_number: string;
  usage_count: number;
  is_active: boolean;
  video_devices: { count: number }[];
};
export default function Videos() {
  const [password, pw] = useState(""),
    [videos, setVideos] = useState<Video[]>([]),
    [rows, setRows] = useState<Row[]>([]),
    [ready, setReady] = useState(false),
    [busy, setBusy] = useState(false),
    [msg, status] = useState(""),
    [copy, setCopy] = useState("");
  async function run(action: string, extra: Record<string, unknown> = {}) {
    if (busy) return;
    setBusy(true);
    status("");
    async function api(action: string, fields: Record<string, unknown> = {}) {
      const r = await fetch("/api/video", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password, action, ...fields }),
      });
      const data = await r.json();
      if (!r.ok) throw Error(data.error);
      return data;
    }
    try {
      if (action !== "list") {
        const result = await api(action, extra);
        if (result.code)
          setCopy(
            "Hi! Thank you for your purchase. Open https://www.iconarymockup.com/video in desktop Chrome and enter your private access code: " +
              result.code +
              "\nUpload your artwork, adjust the placement and click Download MP4. Please keep this code private. It works in up to two browser profiles.\n— Iconary",
          );
        if (action === "revoke") setCopy("");
        status("Saved");
      }
      const data = await api("list");
      setVideos(data.videos);
      setRows(data.rows);
      setReady(true);
    } catch (e) {
      status(e instanceof Error ? e.message : "Request failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="min-h-screen bg-stone-100 text-stone-900 p-6">
      <div className="max-w-4xl mx-auto space-y-5 [&_input]:border [&_select]:border [&_button]:bg-stone-800 [&_button]:text-white [&_button]:rounded-lg [&_button]:p-3 [&_input]:p-3 [&_select]:p-3 [&_form]:flex [&_form]:flex-wrap [&_form]:gap-3">
        <h1 className="text-3xl font-bold">Iconary · Video Studio</h1>
        <p role="status">{busy ? "Working…" : msg}</p>
        {!ready ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              run("list");
            }}
          >
            <input
              type="password"
              required
              placeholder="Admin password"
              value={password}
              onChange={(e) => pw(e.target.value)}
            />
            <button>Sign in</button>
          </form>
        ) : (
          <>
            <h2>
              Register a private template · video-mockups/V001/editor.html
            </h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                run(
                  "register",
                  Object.fromEntries(new FormData(e.currentTarget)),
                );
              }}
            >
              <input required name="slug" placeholder="V001" />
              <input required name="title" placeholder="Iced Latte" />
              <button>Register video</button>
            </form>
            <h2>Issue a personal code</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                run("issue", Object.fromEntries(new FormData(e.currentTarget)));
              }}
            >
              <select name="video" required>
                {videos.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.video_id} · {v.title}
                  </option>
                ))}
              </select>
              <input name="order" required placeholder="Etsy order number" />
              <button disabled={busy || !videos.length}>Generate code</button>
            </form>
            {copy && (
              <div className="bg-white p-5 space-y-3">
                <p>Copy now. The full code cannot be retrieved later.</p>
                <textarea readOnly value={copy} className="w-full h-36" />
                <button
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(copy);
                      status("Copied");
                    } catch {
                      status("Select and copy the message manually.");
                    }
                  }}
                >
                  Copy customer message
                </button>
              </div>
            )}
            <h2>Latest 100 codes</h2>
            {rows.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center gap-3 bg-white p-3"
              >
                <span>
                  #{r.order_number} ·{" "}
                  {videos.find((v) => v.id === r.video_id)?.video_id} · …
                  {r.code_last_four} · {r.video_devices[0]?.count}/2 browsers ·{" "}
                  {r.usage_count} opens
                </span>
                {r.is_active
                  ? ["reset", "revoke"].map((a) => (
                      <button
                        key={a}
                        onClick={() => {
                          if (confirm(a + " for order " + r.order_number + "?"))
                            run(a, { id: r.id });
                        }}
                      >
                        {a === "reset" ? "Reset browsers" : "Revoke"}
                      </button>
                    ))
                  : "Revoked"}
              </div>
            ))}
          </>
        )}
      </div>
    </main>
  );
}
