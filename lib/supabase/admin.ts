import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { publicEnv, serverEnv } from "@/lib/env";

let client: SupabaseClient | null = null;

/** Service-role client. Bypasses RLS — use only after an explicit server-side authorization check. */
export function adminDb(): SupabaseClient {
  if (!client) {
    client = createClient(publicEnv.supabaseUrl(), serverEnv.serviceRoleKey(), {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  }
  return client;
}
