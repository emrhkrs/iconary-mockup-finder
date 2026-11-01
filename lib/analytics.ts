import "server-only";
import { adminDb } from "@/lib/supabase/admin";

export const ANALYTICS_EVENTS = [
  "bundle_viewed", "studio_started", "design_uploaded", "mockup_exported", "purchase_claim_requested",
  "purchase_claim_approved", "account_created", "membership_page_visited", "upgrade_clicked",
  "membership_activated", "membership_expired", "membership_renewed", "download_started",
] as const;
export type AnalyticsEvent = (typeof ANALYTICS_EVENTS)[number];

/** Records a product event. Props must never contain emails, names, order numbers or IPs. */
export async function track(name: AnalyticsEvent, props: Record<string, string | number | boolean | null> = {}, userId?: string | null, anonId?: string | null, path?: string) {
  const { error } = await adminDb().from("analytics_events").insert({
    name, props, user_id: userId ?? null, anon_id: anonId ?? null, path: path ?? null,
  });
  if (error) console.error("analytics insert failed", name, error.message);
}
