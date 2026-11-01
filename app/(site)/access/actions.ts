"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { parseReceiptId } from "@/lib/etsy/parse";
import { requestGuestAccessLink, startGuestClaim, submitAccountClaim, verifyGuestClaimEmail } from "@/lib/claims/service";
import { consumeGuestMagicLink, startGuestSession } from "@/lib/guest/session";
import { getSessionUser } from "@/lib/auth/session";
import { RateLimitError } from "@/lib/security/rate-limit";

export type FormState = { ok: boolean; message?: string; fieldErrors?: Record<string, string> } | null;

const guestSchema = z.object({
  receipt: z.string().transform((v, ctx) => {
    const id = parseReceiptId(v);
    if (!id) { ctx.addIssue({ code: "custom", message: "Enter the order number from your Etsy receipt (digits only)." }); return z.NEVER; }
    return id;
  }),
  email: z.email("Enter the email address you used on Etsy.").max(254),
  bundle: z.string().max(80).regex(/^[a-z0-9-]*$/).optional().or(z.literal("")),
  note: z.string().max(1000).optional(),
});

function fail(error: unknown): FormState {
  if (error instanceof z.ZodError) {
    const fieldErrors: Record<string, string> = {};
    for (const i of error.issues) fieldErrors[String(i.path[0])] ??= i.message;
    return { ok: false, fieldErrors };
  }
  if (error instanceof RateLimitError) return { ok: false, message: error.message };
  console.error(error);
  return { ok: false, message: "Something went wrong on our side. Please try again in a moment." };
}

export async function guestClaimAction(_: FormState, form: FormData): Promise<FormState> {
  try {
    const input = guestSchema.parse(Object.fromEntries(form));
    await startGuestClaim({ receiptId: input.receipt, email: input.email, bundleHint: input.bundle || null, note: input.note || null });
    return { ok: true };
  } catch (e) { return fail(e); }
}

export async function accountClaimAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await getSessionUser();
  if (!user) redirect("/sign-in?next=/account/purchases");
  let result;
  try {
    const receipt = parseReceiptId(String(form.get("receipt") ?? ""));
    if (!receipt) return { ok: false, fieldErrors: { receipt: "Enter the order number from your Etsy receipt (digits only)." } };
    result = await submitAccountClaim(user, { receiptId: receipt, note: String(form.get("note") ?? "") || null, bundleHint: String(form.get("bundle") ?? "") || null });
  } catch (e) { return fail(e); }
  redirect(`/account/purchases?claim=${result.claimId}${result.duplicate ? "&duplicate=1" : ""}`);
}

export async function confirmEmailAction(form: FormData) {
  const token = String(form.get("token") ?? "");
  const res = await verifyGuestClaimEmail(token);
  if (!res.ok) redirect("/access/verify?error=invalid");
  if (res.status === "approved" && res.guestGrantId) {
    await startGuestSession(res.guestGrantId);
    redirect("/access/library?welcome=1");
  }
  redirect(`/access/verify?status=${res.status}`);
}

export async function openMagicLinkAction(form: FormData) {
  const grantId = await consumeGuestMagicLink(String(form.get("token") ?? ""));
  if (!grantId) redirect("/access/open?error=invalid");
  await startGuestSession(grantId);
  redirect("/access/library");
}

export async function requestLinkAction(_: FormState, form: FormData): Promise<FormState> {
  try {
    const email = z.email("Enter a valid email address.").parse(String(form.get("email") ?? "").trim());
    await requestGuestAccessLink(email);
    return { ok: true };
  } catch (e) {
    if (e instanceof z.ZodError) return { ok: false, fieldErrors: { email: e.issues[0].message } };
    return fail(e);
  }
}
