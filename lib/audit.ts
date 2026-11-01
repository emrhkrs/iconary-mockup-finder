import "server-only";
import { adminDb } from "@/lib/supabase/admin";

export async function audit(entry: {
  actorId?: string | null;
  actorLabel?: string | null;
  action: string;
  targetType?: string;
  targetId?: string | number;
  details?: Record<string, unknown>;
  ipHash?: string;
}) {
  const { error } = await adminDb().from("audit_log").insert({
    actor_id: entry.actorId ?? null,
    actor_label: entry.actorLabel ?? null,
    action: entry.action,
    target_type: entry.targetType ?? null,
    target_id: entry.targetId != null ? String(entry.targetId) : null,
    details: entry.details ?? {},
    ip_hash: entry.ipHash ?? null,
  });
  if (error) console.error("audit log write failed", entry.action, error);
}
