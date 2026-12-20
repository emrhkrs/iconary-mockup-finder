"use client";
import { useState } from "react";
type Product = {
  id: string;
  video_id: string;
  title: string;
  settings?: { listing?: string; previewPath?: string };
};
export default function Preview({
  videos,
  save,
  busy,
}: {
  videos: Product[];
  save: (fields: Record<string, unknown>) => Promise<void>;
  busy: boolean;
}) {
  const [id, setId] = useState(""),
    [error, warn] = useState(""),
    [reading, setReading] = useState(false);
  const chosen = videos.find((v) => v.id === id) || videos[0];
  if (!chosen) return null;
  return (
    <form
      className="card"
      onSubmit={async (e) => {
        e.preventDefault();
        warn("");
        const form = e.currentTarget;
        const data = new FormData(form),
          file = data.get("preview") as File;
        if (file.size > 3000000 || (file.size && file.type !== "video/mp4")) {
          warn("Choose a preview MP4 under 3 MB.");
          return;
        }
        setReading(true);
        try {
          let preview = "";
          if (file.size) {
            const reader = new FileReader();
            preview = await new Promise<string>((resolve, reject) => {
              reader.onload = () =>
                resolve(String(reader.result).split(",")[1]);
              reader.onerror = reject;
              reader.readAsDataURL(file);
            });
          }
          await save({
            video: chosen.id,
            listing: data.get("listing"),
            preview,
          });
        } catch {
          warn("Cannot read file.");
        } finally {
          setReading(false);
        }
      }}
    >
      <h2>Studio previews</h2>
      <p>
        Publish a short, printed sample only. Never upload a blank master here.
        Leave the Etsy field empty to hide the shopping link.
      </p>
      <label>
        Video
        <select
          value={chosen.id}
          onChange={(e) => {
            setId(e.target.value);
            warn("");
          }}
        >
          {videos.map((v) => (
            <option key={v.id} value={v.id}>
              {v.video_id} · {v.title}
            </option>
          ))}
        </select>
      </label>
      <div key={chosen.id + (chosen.settings?.previewPath || "")}>
        <label>
          Etsy listing URL or ID
          <input
            name="listing"
            defaultValue={chosen.settings?.listing || ""}
            placeholder="https://www.etsy.com/listing/…"
          />
        </label>
        <label>
          Public preview · MP4 up to 3 MB
          <input
            type="file"
            name="preview"
            accept="video/mp4"
            required={
              !chosen.settings?.previewPath && chosen.video_id !== "V001"
            }
          />
        </label>
        <p>
          {chosen.settings?.previewPath || chosen.video_id === "V001"
            ? "A preview is available. Leave the file empty to keep it."
            : "Upload a preview to show this video in the gallery."}
        </p>
      </div>
      <p role="alert">{error}</p>
      <button disabled={busy || reading}>Save preview and Etsy link</button>
    </form>
  );
}
