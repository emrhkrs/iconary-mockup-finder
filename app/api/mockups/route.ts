import { NextRequest, NextResponse } from "next/server";
import { FILTER_KEYS, searchMockups, type FilterKey } from "@/lib/catalog/queries";
import { handleApiError } from "@/lib/http";

/**
 * Public catalog search. Server-side filtering and pagination.
 * SECURITY: never returns download links — files are only served by /api/download/[id]
 * after an entitlement check.
 */
export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const filters: Partial<Record<FilterKey, string>> = {};
    for (const k of FILTER_KEYS) {
      const v = sp.get(k);
      if (v) filters[k] = v.slice(0, 80);
    }
    const sort = sp.get("sort");
    const result = await searchMockups({
      q: sp.get("q")?.slice(0, 200) ?? "",
      filters,
      studio: sp.get("studio") === "1",
      sort: sort === "oldest" || sort === "az" ? sort : "newest",
      page: Number(sp.get("page")) || 1,
      pageSize: Number(sp.get("pageSize")) || 24,
    });
    const { items, ...meta } = result;
    return NextResponse.json(
      {
        ok: true,
        ...meta,
        mockups: items.map((m) => ({
          id: m.id,
          fileNumber: m.file_number,
          title: m.title,
          productType: m.product_type,
          brand: m.brand,
          color: m.color,
          modelType: m.model_type,
          view: m.view,
          styleTags: m.style_tags ?? "",
          season: m.season ?? "All Season",
          collection: m.collection ?? "",
          etsyListingId: m.etsy_listing_id ?? "",
          previewImage: m.preview_image,
          studioReady: m.studio_status === "published",
          createdAt: m.created_at,
        })),
      },
      { headers: { "cache-control": "public, s-maxage=60, stale-while-revalidate=300" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
