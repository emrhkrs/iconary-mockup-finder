import { supabaseAdmin as db } from "@/lib/supabaseAdmin";
export const dynamic = "force-dynamic";
export async function GET() {
  const { data, error } = await db
    .from("video_mockups")
    .select("video_id,title,settings")
    .eq("is_active", true)
    .order("video_id");
  if (error) return Response.json([], { status: 503 });
  const urls = (data || [])
    .map((v) => v.settings?.previewPath)
    .filter(
      (p): p is string =>
        typeof p === "string" &&
        /^gallery\/V\d{3,8}-[a-f0-9]{24}\.mp4$/.test(p),
    );
  const signed = urls.length
    ? (await db.storage.from("video-mockups").createSignedUrls(urls, 3600)).data
    : [];
  const items = data
    .map((v) => {
      const id = v.settings?.listing;
      const url =
        signed?.find((f) => f.path === v.settings?.previewPath)?.signedUrl ||
        (v.video_id === "V001" ? "/V001-preview.mp4" : null);
      return {
        slug: v.video_id,
        title: v.video_id === "V001" ? "White Oversized T-Shirt" : v.title,
        url,
        listing: typeof id === "string" && /^\d{5,15}$/.test(id) ? id : null,
      };
    })
    .filter((v) => v.url);
  return Response.json(items, { headers: { "Cache-Control": "no-store" } });
}
