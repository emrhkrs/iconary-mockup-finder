import "server-only";
import { adminDb } from "@/lib/supabase/admin";
import { searchTerms } from "@/lib/catalog/normalize";
import { extractEtsyListingId } from "@/lib/etsy/parse";

/** Columns safe to send to any client. NEVER add drive_link / master_path here. */
export const PUBLIC_MOCKUP_COLUMNS =
  "id, file_number, title, product_type, brand, color, model_type, view, season, collection, style_tags, etsy_listing_id, preview_image, scene_type, orientation, studio_status, is_membership_eligible, garment_model_id, created_at";

export type PublicMockup = {
  id: number;
  file_number: string;
  title: string | null;
  product_type: string | null;
  brand: string | null;
  color: string | null;
  model_type: string | null;
  view: string | null;
  season: string | null;
  collection: string | null;
  style_tags: string | null;
  etsy_listing_id: string | null;
  preview_image: string | null;
  scene_type: string | null;
  orientation: string | null;
  studio_status: string;
  is_membership_eligible: boolean;
  garment_model_id: number | null;
  created_at: string;
};

export const FILTER_KEYS = ["garment", "brand", "product_type", "color", "model_type", "view", "season", "scene_type"] as const;
export type FilterKey = (typeof FILTER_KEYS)[number];

export type CatalogQuery = {
  q?: string;
  filters?: Partial<Record<FilterKey, string>>;
  studio?: boolean;
  bundleId?: number;
  /** Restrict to these ids (e.g. a customer's library). */
  ids?: number[];
  sort?: "newest" | "oldest" | "az";
  page?: number;
  pageSize?: number;
};

export type Page<T> = { items: T[]; total: number; page: number; pageSize: number; pageCount: number };

const MAX_PAGE_SIZE = 60;

function likeEscape(term: string) {
  return term.replace(/[\\%_,()]/g, " ").trim();
}

export async function searchMockups(query: CatalogQuery): Promise<Page<PublicMockup>> {
  const db = adminDb();
  const pageSize = Math.min(Math.max(query.pageSize ?? 24, 1), MAX_PAGE_SIZE);
  const page = Math.max(query.page ?? 1, 1);

  let garmentId: number | null = null;
  if (query.filters?.garment) {
    const { data } = await db.from("garment_models").select("id").eq("code", query.filters.garment).maybeSingle();
    if (!data) return { items: [], total: 0, page, pageSize, pageCount: 0 };
    garmentId = data.id;
  }

  let req = query.bundleId
    ? db.from("mockups").select(`${PUBLIC_MOCKUP_COLUMNS}, bundle_items!inner(bundle_id, position)`, { count: "exact" })
        .eq("bundle_items.bundle_id", query.bundleId)
    : db.from("mockups").select(PUBLIC_MOCKUP_COLUMNS, { count: "exact" });

  if (!query.ids) req = req.eq("status", "active");
  if (query.ids) req = req.in("id", query.ids.length ? query.ids : [-1]);
  if (garmentId) req = req.eq("garment_model_id", garmentId);
  for (const key of FILTER_KEYS) {
    const v = query.filters?.[key];
    if (v && key !== "garment") req = req.eq(key, v);
  }
  if (query.studio) req = req.eq("studio_status", "published");

  const raw = (query.q ?? "").trim();
  const listingId = extractEtsyListingId(raw);
  if (listingId && /\/listing\/|^\d{6,}$/.test(raw)) {
    req = req.or(`etsy_listing_id.eq.${listingId},file_number.ilike.%${listingId}%`);
  } else {
    for (const term of searchTerms(raw)) {
      const t = likeEscape(term);
      if (t) req = req.ilike("search_text", `%${t}%`);
    }
  }

  if (query.sort === "oldest") req = req.order("id", { ascending: true });
  else if (query.sort === "az") req = req.order("title", { ascending: true }).order("id");
  else req = req.order("id", { ascending: false });

  const from = (page - 1) * pageSize;
  const { data, count, error } = await req.range(from, from + pageSize - 1);
  if (error) throw error;
  const items = (data ?? []).map((row) => {
    const { bundle_items: _omit, ...rest } = row as PublicMockup & { bundle_items?: unknown };
    void _omit;
    return rest as PublicMockup;
  });
  const total = count ?? 0;
  return { items, total, page, pageSize, pageCount: Math.ceil(total / pageSize) };
}

export async function getMockup(id: number) {
  const { data } = await adminDb().from("mockups").select(`${PUBLIC_MOCKUP_COLUMNS}, status`).eq("id", id).maybeSingle();
  return data as (PublicMockup & { status: string }) | null;
}

export type Facet = { value: string; label?: string; count: number };
export type Facets = Record<FilterKey, Facet[]> & { total: number };

export async function getFacets(): Promise<Facets> {
  const { data, error } = await adminDb().rpc("catalog_facets");
  if (error) throw error;
  return data as Facets;
}

// ---------------------------------------------------------------------------
// Bundles
// ---------------------------------------------------------------------------

export type BundleSummary = {
  id: number;
  slug: string;
  title: string;
  description: string | null;
  cover_image: string | null;
  category: string | null;
  membership_included: boolean;
  studio_compatible: boolean;
  listed_item_count: number | null;
  garment_model_id: number | null;
  status: string;
  item_count: number;
  etsy_url: string | null;
  garment: { code: string; name: string } | null;
};

const BUNDLE_COLUMNS =
  "id, slug, title, description, cover_image, category, membership_included, studio_compatible, listed_item_count, garment_model_id, status, seo_title, seo_description, bundle_items(count), etsy_listings(listing_id, url, active, product_kind), garment_models(code, name)";

type BundleRow = Omit<BundleSummary, "item_count" | "etsy_url" | "garment"> & {
  bundle_items: { count: number }[];
  etsy_listings: { listing_id: string; url: string | null; active: boolean; product_kind: string }[];
  garment_models: { code: string; name: string } | null;
};

function mapBundle(row: BundleRow): BundleSummary {
  const listing = row.etsy_listings?.find((l) => l.active && l.product_kind === "bundle");
  const { bundle_items, etsy_listings, garment_models, ...rest } = row;
  void etsy_listings;
  return {
    ...rest,
    item_count: bundle_items?.[0]?.count ?? 0,
    etsy_url: listing ? listing.url || `https://www.etsy.com/listing/${listing.listing_id}` : null,
    garment: garment_models,
  };
}

export async function listBundles(opts: { garment?: string; q?: string; page?: number; pageSize?: number; ids?: number[] } = {}): Promise<Page<BundleSummary>> {
  const db = adminDb();
  const pageSize = Math.min(opts.pageSize ?? 24, MAX_PAGE_SIZE);
  const page = Math.max(opts.page ?? 1, 1);
  let req = db.from("bundles").select(BUNDLE_COLUMNS, { count: "exact" }).eq("status", "active");
  if (opts.ids) req = req.in("id", opts.ids.length ? opts.ids : [-1]);
  if (opts.garment) {
    const { data } = await db.from("garment_models").select("id").eq("code", opts.garment).maybeSingle();
    req = req.eq("garment_model_id", data?.id ?? -1);
  }
  for (const term of searchTerms(opts.q ?? "")) {
    const t = likeEscape(term);
    if (t) req = req.ilike("title", `%${t}%`);
  }
  const from = (page - 1) * pageSize;
  const { data, count, error } = await req.order("sort_order").order("id", { ascending: false }).range(from, from + pageSize - 1);
  if (error) throw error;
  const total = count ?? 0;
  return { items: ((data ?? []) as unknown as BundleRow[]).map(mapBundle), total, page, pageSize, pageCount: Math.ceil(total / pageSize) };
}

export async function getBundleBySlug(slug: string) {
  const { data } = await adminDb().from("bundles").select(BUNDLE_COLUMNS).eq("slug", slug).maybeSingle();
  return data ? (mapBundle(data as unknown as BundleRow) as BundleSummary & { seo_title?: string; seo_description?: string }) : null;
}

export async function getGarmentModels() {
  const { data } = await adminDb().from("garment_models").select("id, code, brand, name, product_type").order("sort_order");
  return data ?? [];
}
