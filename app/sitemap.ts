import type { MetadataRoute } from "next";
import { adminDb } from "@/lib/supabase/admin";
import { publicEnv } from "@/lib/env";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = publicEnv.siteUrl();
  const db = adminDb();
  const [{ data: bundles }, { data: mockups }] = await Promise.all([
    db.from("bundles").select("slug, updated_at").eq("status", "active").limit(5000),
    db.from("mockups").select("id, updated_at").eq("status", "active").order("id", { ascending: false }).limit(40000),
  ]);
  const statics = ["", "/mockups", "/bundles", "/pricing", "/studio", "/how-it-works", "/help", "/access"].map((p) => ({ url: `${base}${p}`, changeFrequency: "weekly" as const, priority: p === "" ? 1 : 0.7 }));
  return [
    ...statics,
    ...(bundles ?? []).map((b) => ({ url: `${base}/bundles/${b.slug}`, lastModified: b.updated_at, priority: 0.8 })),
    ...(mockups ?? []).map((m) => ({ url: `${base}/mockups/${m.id}`, lastModified: m.updated_at, priority: 0.5 })),
  ];
}
