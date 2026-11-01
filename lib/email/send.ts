import "server-only";
import { adminDb } from "@/lib/supabase/admin";
import { serverEnv } from "@/lib/env";
import { renderEmail, type EmailContent } from "@/lib/email/templates";

export type SendInput = {
  to: string;
  type: string;
  /** Unique per logical message; a repeated key is never sent twice. Omit for always-send (e.g. login links). */
  dedupeKey?: string;
  userId?: string | null;
  content: EmailContent;
  payload?: Record<string, unknown>;
  /** Mirror into the in-app notification center (account users only). */
  inApp?: boolean;
};

/**
 * Transactional email with idempotency. The log row is written BEFORE sending, so concurrent cron
 * runs can't both send. Provider: Resend (RESEND_API_KEY) or the dev "log" provider.
 */
export async function sendEmail(input: SendInput): Promise<"sent" | "duplicate" | "failed"> {
  const db = adminDb();
  const dedupeKey = input.dedupeKey ?? `${input.type}:${crypto.randomUUID()}`;
  const rendered = renderEmail(input.content);
  const { data: row, error } = await db
    .from("notification_log")
    .insert({
      dedupe_key: dedupeKey,
      user_id: input.userId ?? null,
      to_email: input.to,
      type: input.type,
      channel: "email",
      subject: rendered.subject,
      body_text: rendered.text,
      payload: input.payload ?? {},
      status: "queued",
      attempts: 1,
    })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505") return "duplicate";
    console.error("notification_log insert failed", error);
    return "failed";
  }

  if (input.inApp && input.userId) {
    await db.from("notification_log").insert({
      dedupe_key: `${dedupeKey}:in_app`, user_id: input.userId, type: input.type, channel: "in_app",
      subject: rendered.subject, body_text: input.content.intro, payload: input.payload ?? {}, status: "sent",
      sent_at: new Date().toISOString(),
    });
  }

  try {
    await deliver(input.to, rendered);
    await db.from("notification_log").update({ status: "sent", sent_at: new Date().toISOString() }).eq("id", row.id);
    return "sent";
  } catch (e) {
    await db.from("notification_log").update({ status: "failed", last_error: String(e).slice(0, 500) }).eq("id", row.id);
    return "failed";
  }
}

async function deliver(to: string, m: { subject: string; html: string; text: string }) {
  const key = serverEnv.resendApiKey();
  if (!key) {
    if (serverEnv.isProduction() && process.env.EMAIL_PROVIDER !== "log") {
      throw new Error("RESEND_API_KEY is not configured");
    }
    console.info(`[email:log] to=${to} subject="${m.subject}"\n${m.text}`);
    return;
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ from: serverEnv.emailFrom(), to, subject: m.subject, html: m.html, text: m.text }),
  });
  if (!res.ok) throw new Error(`Resend error ${res.status}: ${await res.text()}`);
}

/** Retry a failed notification (admin action). */
export async function retryNotification(id: number) {
  const db = adminDb();
  const { data } = await db.from("notification_log").select("*").eq("id", id).single();
  if (!data || data.status !== "failed" || !data.to_email) return false;
  try {
    await deliver(data.to_email, { subject: data.subject, text: data.body_text, html: `<pre style="font-family:inherit;white-space:pre-wrap">${escapeHtml(data.body_text ?? "")}</pre>` });
    await db.from("notification_log").update({ status: "sent", sent_at: new Date().toISOString(), attempts: data.attempts + 1 }).eq("id", id);
    return true;
  } catch (e) {
    await db.from("notification_log").update({ attempts: data.attempts + 1, last_error: String(e).slice(0, 500) }).eq("id", id);
    return false;
  }
}

export function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
