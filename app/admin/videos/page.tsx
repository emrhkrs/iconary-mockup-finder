"use client";
import { useState } from "react";
import "../../video/studio.css";
import Preview from "./Preview";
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
  const [search, filter] = useState("");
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
  const recent = rows.filter((r) =>
    [
      r.order_number,
      r.code_last_four,
      videos.find((v) => v.id === r.video_id)?.video_id,
    ]
      .join(" ")
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );
  return (
    <main className="iv">
      <nav>
        <span className="brand">iconary</span>
        <a href="/admin">← Admin panel</a>
      </nav>
      <div
        className="desk"
        style={ready ? {} : { maxWidth: 460, paddingTop: "10vh" }}
      >
        <small>Store management</small>
        <h1>
          Video <i>Studio</i>
        </h1>
        <div role="status">{busy ? "Working…" : msg}</div>
        {!ready ? (
          <form
            className="card"
            onSubmit={(e) => {
              e.preventDefault();
              run("list");
            }}
          >
            <h2>Admin sign in</h2>
            <label>
              Password
              <input
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => pw(e.target.value)}
              />
            </label>
            <button disabled={busy}>Continue →</button>
          </form>
        ) : (
          <>
            <div className="bar">
              <p>
                {videos.length} active videos · {rows.length} recent codes
              </p>
              <button onClick={() => location.reload()}>Sign out</button>
            </div>
            <div className="cards">
              <form
                className="card"
                onSubmit={(e) => {
                  e.preventDefault();
                  run(
                    "issue",
                    Object.fromEntries(new FormData(e.currentTarget)),
                  );
                }}
              >
                <h2>Issue access</h2>
                <label>
                  Video mockup
                  <select name="video" required>
                    {!videos.length && (
                      <option value="">Register a video first</option>
                    )}
                    {videos.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.video_id} · {v.title}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Etsy order number
                  <input
                    required
                    name="order"
                    pattern="[0-9]{1,30}"
                    placeholder="Order number"
                  />
                </label>
                <button disabled={busy || !videos.length}>
                  Generate code →
                </button>
              </form>
              <form
                className="card"
                onSubmit={(e) => {
                  e.preventDefault();
                  run(
                    "register",
                    Object.fromEntries(new FormData(e.currentTarget)),
                  );
                }}
              >
                <h2>Register video</h2>
                <label>
                  Video ID
                  <input name="slug" required placeholder="V001" />
                </label>
                <label>
                  Title
                  <input name="title" required placeholder="White Oversized T-Shirt" />
                </label>
                <button disabled={busy}>Add to library ＋</button>
                <p style={{ fontSize: 12 }}>
                  Upload to video-mockups/V001/editor.html first. Replace V001
                  with your video ID.
                </p>
              </form>
            </div>
            <Preview
              busy={busy}
              videos={videos}
              save={(fields) => run("preview", fields)}
            />
            {copy && (
              <div className="card">
                <h2>Customer message</h2>
                <p>Copy now. The full code cannot be recovered later.</p>
                <textarea aria-label="Customer message" readOnly value={copy} />
                <button
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(copy);
                      status("Copied");
                    } catch {
                      status("Select and copy manually.");
                    }
                  }}
                >
                  Copy customer message
                </button>
              </div>
            )}
            <div className="card">
              <div className="bar">
                <h2>Recent access codes</h2>
                <input
                  style={{ maxWidth: 320, marginBottom: 16 }}
                  placeholder="Search last 100 by order, video or suffix"
                  aria-label="Search codes"
                  value={search}
                  onChange={(e) => filter(e.target.value)}
                />
              </div>
              {!recent.length && (
                <p>
                  {rows.length
                    ? "No matching codes."
                    : "Your first access code will appear here."}
                </p>
              )}
              {recent.map((r) => (
                <div key={r.id} className="code">
                  <b>#{r.order_number}</b>
                  <span>
                    {videos.find((v) => v.id === r.video_id)?.video_id} · …
                    {r.code_last_four}
                  </span>
                  <span>
                    {r.video_devices[0]?.count}/2 browsers · {r.usage_count}{" "}
                    opens
                  </span>
                  <em
                    style={
                      r.is_active
                        ? {}
                        : { color: "#76293a", background: "#f8eeee" }
                    }
                  >
                    {r.is_active
                      ? r.usage_count
                        ? "Active"
                        : "Unused"
                      : "Revoked"}
                  </em>
                  {r.is_active &&
                    ["reset", "revoke"].map((a) => (
                      <button
                        disabled={busy}
                        key={a}
                        onClick={() => {
                          if (
                            confirm(
                              (a === "reset"
                                ? "Reset browsers"
                                : "Revoke access") +
                                " for order " +
                                r.order_number +
                                "?",
                            )
                          )
                            run(a, { id: r.id });
                        }}
                      >
                        {a === "reset" ? "Reset browsers" : "Revoke"}
                      </button>
                    ))}
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </main>
  );
}
