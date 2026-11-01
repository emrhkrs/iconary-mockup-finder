/* eslint-disable @next/next/no-img-element */
/**
 * Catalog thumbnails. Etsy CDN images are requested at a smaller size variant instead of
 * il_fullxfull, cutting transfer size without running an image proxy.
 */
export function thumbnailUrl(src: string | null | undefined, size: "sm" | "md" = "md") {
  if (!src) return null;
  if (/etsystatic\.com/.test(src)) return src.replace(/il_fullxfull/, size === "sm" ? "il_340x270" : "il_794xN");
  return src;
}

export function MockupImage({ src, alt, size = "md", className = "", priority = false }: { src: string | null | undefined; alt: string; size?: "sm" | "md"; className?: string; priority?: boolean }) {
  const url = thumbnailUrl(src, size);
  if (!url) {
    return <div className={`grid place-items-center bg-sunken text-xs text-ink-4 ${className}`}>Preview coming soon</div>;
  }
  return (
    <img src={url} alt={alt} loading={priority ? "eager" : "lazy"} decoding="async" fetchPriority={priority ? "high" : "auto"}
         className={`bg-sunken object-cover ${className}`} width={800} height={1000} />
  );
}
