import "server-only";
import { adminDb } from "@/lib/supabase/admin";

export class RateLimitError extends Error {
  constructor() {
    super("Too many attempts. Please wait a few minutes and try again.");
  }
}

/** Fixed-window limiter backed by Postgres. Throws RateLimitError when exceeded. */
export async function rateLimit(key: string, max: number, windowSeconds: number) {
  const { data, error } = await adminDb().rpc("rate_limit_hit", {
    p_key: key, p_max: max, p_window_seconds: windowSeconds,
  });
  if (error) {
    console.error("rate limit check failed", error);
    return; // fail open on infrastructure errors, but log
  }
  if (data === false) throw new RateLimitError();
}
