import "server-only";
import { adminDb } from "@/lib/supabase/admin";

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const { data } = await adminDb().from("site_settings").select("value").eq("key", key).maybeSingle();
  return (data?.value ?? fallback) as T;
}

export async function getFlag(key: string, fallback = false): Promise<boolean> {
  const { data } = await adminDb().from("feature_flags").select("enabled").eq("key", key).maybeSingle();
  return data ? Boolean(data.enabled) : fallback;
}

export async function getFlags(): Promise<Record<string, boolean>> {
  const { data } = await adminDb().from("feature_flags").select("key, enabled");
  return Object.fromEntries((data ?? []).map((f) => [f.key, Boolean(f.enabled)]));
}
