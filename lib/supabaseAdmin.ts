// Backwards-compatible export used by the original admin API routes.
import { adminDb } from "@/lib/supabase/admin";

export const supabaseAdmin = new Proxy({} as ReturnType<typeof adminDb>, {
  get: (_target, prop) => Reflect.get(adminDb(), prop),
});
