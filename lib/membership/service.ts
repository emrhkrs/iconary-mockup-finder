import "server-only";
import { adminDb } from "@/lib/supabase/admin";
import { publicEnv } from "@/lib/env";
import { sendEmail } from "@/lib/email/send";
import { getFlag, getSetting } from "@/lib/settings";
import { track } from "@/lib/analytics";
import { formatInZone } from "@/lib/format";

export type ActivateInput = {
  userId: string;
  planId: number;
  actorId: string | null;
  mode: "activate" | "renew";
  startAt?: string | null;
  paymentProvider?: "manual" | "etsy" | "other";
  paymentReference?: string | null;
  purchasedAt?: string | null;
  notes?: string | null;
  durationCount?: number | null;
};

export async function activateMembership(input: ActivateInput) {
  const db = adminDb();
  const { data, error } = await db.rpc("activate_membership", {
    p_user: input.userId, p_plan: input.planId, p_actor: input.actorId, p_mode: input.mode,
    p_start: input.startAt ?? null, p_payment_provider: input.paymentProvider ?? "manual",
    p_payment_reference: input.paymentReference ?? null, p_purchased_at: input.purchasedAt ?? null,
    p_notes: input.notes ?? null, p_duration_count: input.durationCount ?? null,
  });
  if (error) throw new Error(error.message);
  const grant = data as { id: string; starts_at: string; ends_at: string; timezone: string };

  const renew = input.mode === "renew";
  await track(renew ? "membership_renewed" : "membership_activated", {}, input.userId);
  if (await getFlag(renew ? "notify_membership_renewed" : "notify_membership_activated", true)) {
    const { data: profile } = await db.from("profiles").select("email").eq("id", input.userId).single();
    if (profile?.email) {
      await sendEmail({
        to: profile.email, userId: input.userId, inApp: true,
        type: renew ? "membership_renewed" : "membership_activated",
        dedupeKey: `membership:${grant.id}:${renew ? "renewed" : "activated"}`,
        content: {
          subject: renew ? "Your ICONARY membership was renewed" : "Your ICONARY membership is active",
          heading: renew ? "Membership renewed" : "Welcome to ICONARY Membership",
          intro: `Your membership is active from ${formatInZone(grant.starts_at, grant.timezone)} until ${formatInZone(grant.ends_at, grant.timezone)}.`,
          details: ["Access every collection included in membership", "Use Studio Pro and the Bulk Generator",
                    "Your purchased mockups stay yours, with or without membership"],
          action: { label: "Explore the library", url: `${publicEnv.siteUrl()}/library` },
          footnote: "Membership does not renew automatically. We'll remind you before it ends.",
        },
      });
    }
  }
  return grant;
}

/** Cron job: sends due expiry reminders/expiry notices exactly once each. */
export async function runMembershipNotifications(now = new Date()) {
  const db = adminDb();
  const { data: due, error } = await db.rpc("due_membership_notifications", { p_now: now.toISOString() });
  if (error) throw error;
  const tz = await getSetting<string>("business_timezone", "UTC");
  const results = { sent: 0, duplicate: 0, failed: 0, skipped: 0 };

  for (const n of (due ?? []) as { dedupe_key: string; user_id: string; type: string; days_before: number; ends_at: string }[]) {
    const flag = n.type === "membership_expired" ? "notify_membership_expired" : "notify_membership_expiring";
    if (!(await getFlag(flag, true))) { results.skipped++; continue; }
    const { data: profile } = await db.from("profiles").select("email").eq("id", n.user_id).single();
    if (!profile?.email) { results.skipped++; continue; }
    const expired = n.type === "membership_expired";
    if (expired) await track("membership_expired", {}, n.user_id);
    const outcome = await sendEmail({
      to: profile.email, userId: n.user_id, type: n.type, dedupeKey: n.dedupe_key, inApp: true,
      payload: { days_before: n.days_before, ends_at: n.ends_at },
      content: expired ? {
        subject: "Your ICONARY membership has ended",
        heading: "Your membership has ended",
        intro: `Your membership ended on ${formatInZone(n.ends_at, tz)}. Your purchased mockups and saved projects are still in your account.`,
        action: { label: "See membership options", url: `${publicEnv.siteUrl()}/pricing` },
      } : {
        subject: `Your ICONARY membership ends in ${n.days_before} day${n.days_before === 1 ? "" : "s"}`,
        heading: `${n.days_before} day${n.days_before === 1 ? "" : "s"} of membership left`,
        intro: `Your membership ends on ${formatInZone(n.ends_at, tz)}. It does not renew automatically. Purchased mockups always stay in your library.`,
        action: { label: "Renew membership", url: `${publicEnv.siteUrl()}/pricing` },
      },
    });
    results[outcome]++;
  }
  return results;
}
