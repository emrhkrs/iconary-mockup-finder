import "server-only";
import { z } from "zod";
import { adminDb } from "@/lib/supabase/admin";
import { HttpError, type SessionUser } from "@/lib/auth/session";
import { allowances } from "@/lib/access/viewer";
import { parsePlacement } from "@/lib/studio/types";

export const projectInput = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  templateId: z.string().uuid().nullable().optional(),
  designId: z.string().uuid().nullable().optional(),
  placement: z.unknown().optional(),
  settings: z.record(z.string(), z.unknown()).optional(),
});

export async function assertDesignOwned(userId: string, designId: string | null | undefined) {
  if (!designId) return;
  const { data } = await adminDb().from("designs").select("id").eq("id", designId).eq("owner_user_id", userId).is("deleted_at", null).maybeSingle();
  if (!data) throw new HttpError(400, "Design not found.");
}

export async function assertProjectQuota(user: SessionUser) {
  const a = await allowances({ user, guest: null });
  if (a.max_projects == null) return; // unlimited
  const { count } = await adminDb().from("studio_projects").select("id", { count: "exact", head: true }).eq("owner_user_id", user.id).is("deleted_at", null);
  if ((count ?? 0) >= a.max_projects) {
    throw new HttpError(402, `Your plan saves up to ${a.max_projects} projects. Delete one, or upgrade to Membership for more.`);
  }
}

export function cleanSettings(s: Record<string, unknown> | undefined) {
  if (!s) return {};
  const json = JSON.stringify(s);
  if (json.length > 4000) throw new HttpError(400, "Project settings are too large.");
  return s;
}

export const placementOf = parsePlacement;
