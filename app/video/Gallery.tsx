"use client";
import { useEffect, useState, useRef } from "react";
type Item = {
  slug: string;
  title: string;
  url: string;
  listing: string | null;
};
const first: Item = {
  slug: "V001",
  title: "White Oversized T-Shirt",
  url: "/V001-preview.mp4",
  listing: null,
};
export default function Gallery() {
  const [items, setItems] = useState<Item[]>([first]),
    [selected, choose] = useState(0),
    [paused, pause] = useState(true),
    [failed, fail] = useState(false);
  const player = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    let active = true;
    fetch("/api/video/gallery", { cache: "no-store" })
      .then((r) => r.json())
      .then((rows) => {
        if (active && Array.isArray(rows) && rows.length) setItems(rows);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  const item = items[selected] || first;
  useEffect(() => {
    const v = player.current;
    if (!v) return;
    v.muted = true;
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches)
      v.play().catch(() => pause(true));
  }, [item.url]);
  return (
    <section className="showcase" aria-label="Video previews">
      <div className="reel">
        <video
          key={item.url}
          controlsList="nodownload"
          disablePictureInPicture
          aria-label={item.title}
          ref={player}
          muted
          loop
          playsInline
          poster={item.slug === "V001" ? "/welcome716584.webp" : undefined}
          src={item.url}
          onPlay={() => pause(false)}
          onPause={() => pause(true)}
          onError={() => fail(true)}
          onLoadedData={() => fail(false)}
        />
        <span className="tag">Studio preview</span>
        <button
          type="button"
          aria-label={paused ? "Play preview" : "Pause preview"}
          onClick={() => {
            const v = player.current;
            if (v?.paused) v.play().catch(() => fail(true));
            else v?.pause();
          }}
        >
          {paused ? "▶" : "Ⅱ"}
        </button>
        <div className="caption">
          <b>{item.title}</b>
          <span>{failed ? "Preview unavailable" : item.slug}</span>
        </div>
      </div>
      {item.listing && (
        <a
          className="buy"
          href={"https://www.etsy.com/listing/" + item.listing}
          target="_blank"
          rel="noopener noreferrer"
        >
          Shop {item.title} on Etsy ↗
        </a>
      )}
      {items.length > 1 && (
        <div className="choices" aria-label="Choose a mockup">
          {items.map((v, i) => (
            <button
              key={v.slug}
              type="button"
              aria-pressed={i === selected}
              onClick={() => choose(i)}
            >
              {v.title}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
