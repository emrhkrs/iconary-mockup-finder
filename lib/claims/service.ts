import "server-only";
import { adminDb } from "@/lib/supabase/admin";
import { publicEnv } from "@/lib/env";
import { hashEmail, maskEmail, normalizeEmail, randomToken, sha256 } from "@/lib/security/tokens";
import { rateLimit } from "@/lib/security/rate-limit";
import { ipHash } from "@/lib/security/request";
import { sendEmail } from "@/lib/email/send";
import { getFlag } from "@/lib/settings";
import { etsyConnected, fetchShopReceipt } from "@/lib/etsy/client";
import { decideAutoVerification, type MappedReceipt } from "@/lib/etsy/parse";
import { createGuestMagicLink } from "@/lib/guest/session";
import { track } from "@/lib/analytics";
import type { SessionUser } from "@/lib/auth/session";

const VERIFY_TTL_MINUTES = 60;

export type ClaimStatus = "awaiting_email" | "pending" | "needs_info" | "approved" | "rejected" | "conflict" | "canceled";

type ClaimRow = {
  id: string;
  receipt_id: string;
  status: ClaimStatus;
  claimant_user_id: string | null;
  guest_email: string | null;
  guest_grant_id: string | null;
  bundle_hint: string | null;
};

// ---------------------------------------------------------------------------
// Scenario A — guest (no account)
// ---------------------------------------------------------------------------

/**
 * Step 1: guest submits order number + Etsy email. Always resolves the same way for the caller
 * ("check your inbox"), so the endpoint reveals nothing about whether an order exists.
 */
export async function startGuestClaim(input: { receiptId: string; email: string; bundleHint?: string | null; note?: string | null }) {
  if (!(await getFlag("guest_access_enabled", true))) throw new Error("Guest access is currently unavailable.");
  const email = normalizeEmail(input.email);
  const ip = await ipHash();
  await rateLimit(`guest-claim:ip:${ip}`, 8, 3600);
  await rateLimit(`guest-claim:receipt:${input.receiptId}`, 5, 3600);
  await rateLimit(`guest-claim:email:${sha256(email)}`, 5, 3600);

  const db = adminDb();
  const { data: existing } = await db
    .from("purchase_claims")
    .select("id, status, guest_grant_id")
    .eq("receipt_id", input.receiptId)
    .eq("guest_email", email)
    .is("claimant_user_id", null)
    .in("status", ["awaiting_email", "pending", "needs_info", "approved", "conflict"])
    .maybeSingle();

  // Already approved for this email → just send a fresh access link.
  if (existing?.status === "approved" && existing.guest_grant_id) {
    await sendGuestAccessLink(existing.guest_grant_id, email, existing.id);
    return;
  }
  // Already submitted and under review → remind them of the status (no new claim).
  if (existing && existing.status !== "awaiting_email") {
    await sendEmail({
      to: email, type: "claim_status", content: {
        subject: "Your ICONARY access request is being reviewed",
        heading: "We're still reviewing your request",
        intro: `Your request for Etsy order #${input.receiptId} is in our review queue. We'll email you as soon as it's approved — usually within one business day.`,
      },
    });
    return;
  }

  const token = randomToken();
  const fields = {
    verify_token_hash: sha256(token),
    verify_expires_at: new Date(Date.now() + VERIFY_TTL_MINUTES * 60_000).toISOString(),
    bundle_hint: input.bundleHint?.slice(0, 80) ?? null,
    customer_note: input.note?.slice(0, 1000) ?? null,
  };
  let claimId = existing?.id as string | undefined;
  if (claimId) {
    await db.from("purchase_claims").update(fields).eq("id", claimId);
  } else {
    const { data, error } = await db
      .from("purchase_claims")
      .insert({ receipt_id: input.receiptId, guest_email: email, status: "awaiting_email", ...fields })
      .select("id")
      .single();
    if (error) throw error;
    claimId = data.id;
  }

  await sendEmail({
    to: email,
    type: "claim_verify_email",
    content: {
      subject: "Confirm your email to access your ICONARY purchase",
      heading: "Confirm it's you",
      intro: `You asked to access the files from Etsy order #${input.receiptId}. Confirm this email address to continue. The link works for ${VERIFY_TTL_MINUTES} minutes.`,
      action: { label: "Confirm my email", url: `${publicEnv.siteUrl()}/access/verify?token=${token}` },
      footnote: "If you didn't request this, you can ignore this email — nothing will happen.",
    },
  });
  await track("purchase_claim_requested", { channel: "guest" });
}

/** Step 2: the email link. Marks the email as verified and runs automatic verification. */
export async function verifyGuestClaimEmail(token: string): Promise<
  { ok: false; reason: "invalid" } | { ok: true; claimId: string; status: ClaimStatus; guestGrantId: string | null }
> {
  const db = adminDb();
  const { data: claim } = await db
    .from("purchase_claims")
    .select("id, receipt_id, status, claimant_user_id, guest_email, guest_grant_id, bundle_hint, verify_expires_at")
    .eq("verify_token_hash", sha256(token))
    .maybeSingle();
  if (!claim || claim.status !== "awaiting_email" || new Date(claim.verify_expires_at) < new Date()) {
    return { ok: false, reason: "invalid" };
  }
  await db.from("purchase_claims").update({
    status: "pending", email_verified_at: new Date().toISOString(), submitted_at: new Date().toISOString(),
    verify_token_hash: null, verify_expires_at: null,
  }).eq("id", claim.id);

  const result = await autoVerify({ ...(claim as ClaimRow), status: "pending" }, claim.guest_email!);
  return { ok: true, claimId: claim.id, status: result.status, guestGrantId: result.guestGrantId };
}

export async function sendGuestAccessLink(grantId: string, email: string, claimId?: string) {
  const token = await createGuestMagicLink(grantId);
  await sendEmail({
    to: email,
    type: "guest_access_link",
    payload: claimId ? { claim_id: claimId } : {},
    content: {
      subject: "Your ICONARY purchase is ready",
      heading: "Your files are ready",
      intro: "Open your ICONARY purchase library with the button below. The link works once and expires in 24 hours — you can always request a new one.",
      action: { label: "Open my purchases", url: `${publicEnv.siteUrl()}/access/open?token=${token}` },
      footnote: "Tip: create a free ICONARY account with this email to keep every Etsy purchase in one library.",
    },
  });
}

/** "Send me a new access link" — responds identically whether or not the email has access. */
export async function requestGuestAccessLink(email: string) {
  const e = normalizeEmail(email);
  await rateLimit(`guest-link:ip:${await ipHash()}`, 10, 3600);
  await rateLimit(`guest-link:email:${sha256(e)}`, 3, 3600);
  const { data: grant } = await adminDb()
    .from("guest_access_grants").select("id").eq("email", e)
    .is("revoked_at", null).is("converted_user_id", null).maybeSingle();
  if (grant) await sendGuestAccessLink(grant.id, e);
}

// ---------------------------------------------------------------------------
// Scenario B — signed-in customer
// ---------------------------------------------------------------------------

export async function submitAccountClaim(user: SessionUser, input: { receiptId: string; note?: string | null; bundleHint?: string | null }) {
  if (!user.emailVerified) throw new Error("Please verify your email address first.");
  await rateLimit(`account-claim:user:${user.id}`, 20, 3600);
  const db = adminDb();

  // Scenario C: bring any guest purchases made with this verified email into the account first.
  await db.rpc("attach_guest_grants_for_user", { p_user_id: user.id });

  const { data: existing } = await db
    .from("purchase_claims")
    .select("id, receipt_id, status, claimant_user_id, guest_email, guest_grant_id, bundle_hint")
    .eq("receipt_id", input.receiptId)
    .eq("claimant_user_id", user.id)
    .in("status", ["pending", "needs_info", "approved", "conflict"])
    .maybeSingle();
  if (existing) return { claimId: existing.id as string, status: existing.status as ClaimStatus, duplicate: true };

  const { data: claim, error } = await db
    .from("purchase_claims")
    .insert({
      receipt_id: input.receiptId, claimant_user_id: user.id, status: "pending",
      email_verified_at: new Date().toISOString(), submitted_at: new Date().toISOString(),
      customer_note: input.note?.slice(0, 1000) ?? null, bundle_hint: input.bundleHint ?? null,
    })
    .select("id, receipt_id, status, claimant_user_id, guest_email, guest_grant_id, bundle_hint")
    .single();
  if (error) throw error;
  await track("purchase_claim_requested", { channel: "account" }, user.id);

  const result = await autoVerify(claim as ClaimRow, user.email);
  return { claimId: claim.id as string, status: result.status, duplicate: false };
}

// ---------------------------------------------------------------------------
// Automatic verification (Etsy API) — shared
// ---------------------------------------------------------------------------

export async function storeReceipt(r: MappedReceipt) {
  const db = adminDb();
  const { error } = await db.from("etsy_receipts").upsert({
    receipt_id: r.receiptId, source: "etsy_api", status: r.status, is_paid: r.isPaid,
    buyer_email_hash: r.buyerEmail ? hashEmail(r.buyerEmail) : null,
    buyer_email_hint: r.buyerEmail ? maskEmail(r.buyerEmail) : null,
    purchased_at: r.purchasedAt, fetched_at: new Date().toISOString(),
  });
  if (error) throw error;
  for (const it of r.items) {
    await db.from("etsy_receipt_items").upsert(
      { receipt_id: r.receiptId, transaction_id: it.transactionId, listing_id: it.listingId, title: it.title, quantity: it.quantity },
      { onConflict: "transaction_id" }
    );
  }
  // Mark refunded lines when the whole receipt was refunded.
  if (r.status === "refunded") {
    await db.from("etsy_receipt_items").update({ refunded: true }).eq("receipt_id", r.receiptId);
  }
}

async function autoVerify(claim: ClaimRow, verifiedEmail: string): Promise<{ status: ClaimStatus; guestGrantId: string | null }> {
  const db = adminDb();
  const apiAvailable = (await getFlag("etsy_api_verification")) && (await etsyConnected());
  let receipt: MappedReceipt | null = null;
  let apiError: string | null = null;

  if (apiAvailable) {
    try {
      receipt = await fetchShopReceipt(claim.receipt_id);
      if (receipt) await storeReceipt(receipt);
    } catch (e) {
      apiError = e instanceof Error ? e.message : String(e);
      console.error("Etsy verification failed", apiError);
    }
  }

  const { data: stored } = await db.from("etsy_receipts").select("buyer_email_hash").eq("receipt_id", claim.receipt_id).maybeSingle();
  const decision = decideAutoVerification({
    apiAvailable: apiAvailable && !apiError,
    receipt,
    verifiedEmailHash: hashEmail(verifiedEmail),
    buyerEmailHash: stored?.buyer_email_hash ?? null,
  });

  await db.from("purchase_claims").update({
    verification_detail: { decision: decision.reason, receipt_found: Boolean(receipt), api_error: apiError ? "unavailable" : null, checked_at: new Date().toISOString() },
  }).eq("id", claim.id);

  if (decision.action !== "approve") {
    // Flag likely conflicts early for the admin.
    const { data: approvedOther } = await db.from("purchase_claims").select("id")
      .eq("receipt_id", claim.receipt_id).eq("status", "approved").neq("id", claim.id).maybeSingle();
    if (approvedOther) {
      await db.from("purchase_claims").update({ status: "conflict" }).eq("id", claim.id);
      return { status: "conflict", guestGrantId: null };
    }
    return { status: claim.status, guestGrantId: null };
  }

  const { data: res, error } = await db.rpc("approve_claim", { p_claim_id: claim.id, p_method: "etsy_api_email_match", p_actor: null, p_note: null });
  if (error) throw error;
  const status = res.status as ClaimStatus;
  if (status === "approved") await onClaimApproved(claim.id);
  return { status, guestGrantId: (res.guest_grant_id as string) ?? null };
}

/** Notifies the customer once a claim is approved (auto or by an admin). */
export async function onClaimApproved(claimId: string) {
  const db = adminDb();
  const { data: c } = await db.from("purchase_claims")
    .select("id, receipt_id, claimant_user_id, guest_email, guest_grant_id").eq("id", claimId).single();
  if (!c) return;
  await track("purchase_claim_approved", {}, c.claimant_user_id);
  if (c.claimant_user_id) {
    const { data: u } = await db.from("profiles").select("email").eq("id", c.claimant_user_id).single();
    if (u?.email) {
      await sendEmail({
        to: u.email, userId: c.claimant_user_id, type: "claim_approved", dedupeKey: `claim:${c.id}:approved`, inApp: true,
        content: {
          subject: "Your Etsy purchase was added to your ICONARY library",
          heading: "Purchase added to your library",
          intro: `Etsy order #${c.receipt_id} is verified. Your mockups are now in My Library.`,
          action: { label: "Open My Library", url: `${publicEnv.siteUrl()}/library` },
        },
      });
    }
  } else if (c.guest_grant_id && c.guest_email) {
    await sendGuestAccessLink(c.guest_grant_id, c.guest_email, c.id);
  }
}
