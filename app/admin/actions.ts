"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { adminDb } from "@/lib/supabase/admin";
import { requireAdminPage } from "@/lib/auth/session";
import { audit } from "@/lib/audit";
import { onClaimApproved, storeReceipt } from "@/lib/claims/service";
import { etsyConnected, fetchShopReceipt } from "@/lib/etsy/client";
import { activateMembership } from "@/lib/membership/service";
import { sendEmail, retryNotification } from "@/lib/email/send";
import { extractEtsyListingId, parseReceiptId } from "@/lib/etsy/parse";
import { slugify } from "@/lib/catalog/normalize";
import { publicEnv } from "@/lib/env";
import { getSetting } from "@/lib/settings";
import { formatInZone, zonedLocalToUtc } from "@/lib/format";

async function zoned(local: string) {
  if (!local) return null;
  return zonedLocalToUtc(local, await getSetting<string>("business_timezone", "UTC"));
}

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
function back(path: string, msg: string, tone: "ok" | "err" = "ok"): never {
  redirect(`${path}${path.includes("?") ? "&" : "?"}${tone}=${encodeURIComponent(msg)}`);
}

// ---------------------------------------------------------------- claims
export async function recordReceiptItems(form: FormData) {
  const admin = await requireAdminPage();
  const claimId = str(form, "claim_id");
  const receipt = parseReceiptId(str(form, "receipt_id"));
  const path = `/admin/claims/${claimId}`;
  if (!receipt) back(path, "Invalid receipt number", "err");
  const listings = str(form, "listings").split(/[\s,]+/).map((v) => extractEtsyListingId(v)).filter(Boolean);
  if (!listings.length) back(path, "Enter at least one Etsy listing ID or URL", "err");
  const db = adminDb();
  await db.from("etsy_receipts").upsert({ receipt_id: receipt, source: "manual", status: str(form, "status") || "paid", is_paid: true }, { onConflict: "receipt_id", ignoreDuplicates: true });
  for (const l of listings) {
    await db.from("etsy_receipt_items").upsert({ receipt_id: receipt, listing_id: l, title: null }, { onConflict: "receipt_id,listing_id", ignoreDuplicates: true });
  }
  await audit({ actorId: admin.id, actorLabel: `admin:${admin.email}`, action: "receipt.record_items", targetType: "receipt", targetId: receipt, details: { listings } });
  back(path, `Recorded ${listings.length} line item(s)`);
}

export async function approveClaim(form: FormData) {
  const admin = await requireAdminPage();
  const claimId = str(form, "claim_id");
  const { data, error } = await adminDb().rpc("approve_claim", { p_claim_id: claimId, p_method: "admin_manual", p_actor: admin.id, p_note: str(form, "note") || null });
  if (error) back(`/admin/claims/${claimId}`, error.message, "err");
  if (data.status === "approved") await onClaimApproved(claimId);
  revalidatePath("/admin/claims");
  const extra = data.unmapped?.length ? ` · ${data.unmapped.length} unmapped listing(s) — map them, then re-grant` : "";
  back(`/admin/claims/${claimId}`, data.status === "conflict" ? "Conflict: this order is already approved for another customer" : `Approved · ${data.granted} new entitlement(s)${extra}`, data.status === "conflict" ? "err" : "ok");
}

export async function regrantClaim(form: FormData) {
  const admin = await requireAdminPage();
  const claimId = str(form, "claim_id");
  const { data, error } = await adminDb().rpc("grant_claim_items", { p_claim_id: claimId, p_actor: admin.id });
  if (error) back(`/admin/claims/${claimId}`, error.message, "err");
  back(`/admin/claims/${claimId}`, `Granted ${data.granted} new entitlement(s)`);
}

async function decide(form: FormData, status: "rejected" | "needs_info") {
  const admin = await requireAdminPage();
  const claimId = str(form, "claim_id");
  const message = str(form, "message").slice(0, 1000);
  const db = adminDb();
  const { data: c } = await db.from("purchase_claims").update({
    status, decided_at: new Date().toISOString(), decided_by: admin.id,
    admin_note: str(form, "note") || null, info_request: status === "needs_info" ? message : null,
  }).eq("id", claimId).neq("status", "approved").select("receipt_id, guest_email, claimant_user_id").single();
  if (!c) back(`/admin/claims/${claimId}`, "Claim not found or already approved", "err");
  await audit({ actorId: admin.id, actorLabel: `admin:${admin.email}`, action: `claim.${status}`, targetType: "claim", targetId: claimId, details: { message } });
  let to = c.guest_email as string | null;
  if (c.claimant_user_id) to = (await db.from("profiles").select("email").eq("id", c.claimant_user_id).single()).data?.email ?? null;
  if (to && form.get("notify") === "on") {
    await sendEmail({
      to, userId: c.claimant_user_id, type: `claim_${status}`, inApp: true,
      content: status === "needs_info" ? {
        subject: `We need a little more information about order #${c.receipt_id}`,
        heading: "One more detail, please", intro: message || "Please reply with more details about your Etsy order.",
        action: { label: "Contact ICONARY", url: `${publicEnv.siteUrl()}/contact` },
      } : {
        subject: `About your ICONARY access request for order #${c.receipt_id}`,
        heading: "We couldn’t verify this order", intro: message || "We weren’t able to match this order to an ICONARY purchase. If you think this is a mistake, please contact us with your order details.",
        action: { label: "Contact ICONARY", url: `${publicEnv.siteUrl()}/contact` },
      },
    });
  }
  revalidatePath("/admin/claims");
  back(`/admin/claims/${claimId}`, status === "rejected" ? "Claim rejected" : "Information requested");
}
export async function rejectClaim(form: FormData) { return decide(form, "rejected"); }
export async function requestClaimInfo(form: FormData) { return decide(form, "needs_info"); }

export async function reopenClaim(form: FormData) {
  const admin = await requireAdminPage();
  const claimId = str(form, "claim_id");
  await adminDb().from("purchase_claims").update({ status: "pending" }).eq("id", claimId).in("status", ["rejected", "needs_info", "conflict"]);
  await audit({ actorId: admin.id, actorLabel: `admin:${admin.email}`, action: "claim.reopen", targetType: "claim", targetId: claimId });
  back(`/admin/claims/${claimId}`, "Claim reopened");
}

export async function recheckEtsy(form: FormData) {
  await requireAdminPage();
  const claimId = str(form, "claim_id");
  const receiptId = str(form, "receipt_id");
  if (!(await etsyConnected())) back(`/admin/claims/${claimId}`, "Etsy is not connected (Settings → Etsy)", "err");
  try {
    const r = await fetchShopReceipt(receiptId);
    if (!r) back(`/admin/claims/${claimId}`, "Etsy did not return this receipt", "err");
    await storeReceipt(r);
  } catch (e) {
    if (e && typeof e === "object" && "digest" in e) throw e; // redirect
    back(`/admin/claims/${claimId}`, "Etsy request failed — try again later", "err");
  }
  back(`/admin/claims/${claimId}`, "Receipt refreshed from Etsy");
}

// ---------------------------------------------------------------- entitlements
export async function grantEntitlement(form: FormData) {
  const admin = await requireAdminPage();
  const userId = str(form, "user_id");
  const scope = z.enum(["bundle", "mockup", "whole_shop_lifetime"]).parse(str(form, "scope"));
  const db = adminDb();
  let bundleId: number | null = null, mockupId: number | null = null;
  const target = str(form, "target");
  if (scope === "bundle") {
    const { data } = await db.from("bundles").select("id").or(`slug.eq.${slugify(target)},id.eq.${Number(target) || -1}`).maybeSingle();
    if (!data) back(`/admin/customers/${userId}`, "Bundle not found (use slug or id)", "err");
    bundleId = data.id;
  } else if (scope === "mockup") {
    const { data } = await db.from("mockups").select("id").or(`file_number.eq.${target.replace(/[,()]/g, "")},id.eq.${Number(target) || -1}`).maybeSingle();
    if (!data) back(`/admin/customers/${userId}`, "Mockup not found (use file number or id)", "err");
    mockupId = data.id;
  }
  const note = str(form, "note");
  if (!note) back(`/admin/customers/${userId}`, "A reason/reference is required for manual grants", "err");
  const { error } = await db.from("entitlements").insert({ user_id: userId, scope, bundle_id: bundleId, mockup_id: mockupId, source: "admin", note, created_by: admin.id });
  if (error) back(`/admin/customers/${userId}`, error.code === "23505" ? "Customer already has this" : error.message, "err");
  await audit({ actorId: admin.id, actorLabel: `admin:${admin.email}`, action: "entitlement.grant", targetType: "user", targetId: userId, details: { scope, bundleId, mockupId, note } });
  back(`/admin/customers/${userId}`, "Access granted");
}

export async function revokeEntitlement(form: FormData) {
  const admin = await requireAdminPage();
  const userId = str(form, "user_id");
  const reason = str(form, "reason");
  if (form.get("confirm") !== "on" || !reason) back(`/admin/customers/${userId}`, "Tick confirm and give a reason to revoke", "err");
  await adminDb().from("entitlements").update({ revoked_at: new Date().toISOString(), revoked_by: admin.id, revoke_reason: reason }).eq("id", str(form, "entitlement_id")).is("revoked_at", null);
  await audit({ actorId: admin.id, actorLabel: `admin:${admin.email}`, action: "entitlement.revoke", targetType: "entitlement", targetId: str(form, "entitlement_id"), details: { reason, userId } });
  back(`/admin/customers/${userId}`, "Access revoked");
}

// ---------------------------------------------------------------- membership
export async function activateMembershipAction(form: FormData) {
  const admin = await requireAdminPage();
  const userId = str(form, "user_id");
  if (form.get("email_confirmed") !== "on") back(`/admin/customers/${userId}`, "Confirm you verified the customer’s email", "err");
  try {
    const g = await activateMembership({
      userId, planId: Number(str(form, "plan_id")), actorId: admin.id, mode: str(form, "mode") === "renew" ? "renew" : "activate",
      startAt: (await zoned(str(form, "start_at")))?.toISOString() ?? null,
      paymentProvider: (str(form, "provider") || "etsy") as "etsy" | "manual" | "other",
      paymentReference: str(form, "reference") || null,
      purchasedAt: (await zoned(str(form, "purchased_at")))?.toISOString() ?? null,
      notes: str(form, "notes") || null,
      durationCount: Number(str(form, "duration")) || null,
    });
    back(`/admin/customers/${userId}`, `Membership active until ${formatInZone(g.ends_at, g.timezone)}`);
  } catch (e) {
    if (e && typeof e === "object" && "digest" in e) throw e;
    back(`/admin/customers/${userId}`, e instanceof Error ? e.message : "Activation failed", "err");
  }
}

export async function setMembershipStatus(form: FormData) {
  const admin = await requireAdminPage();
  const userId = str(form, "user_id");
  const grantId = str(form, "grant_id");
  const status = z.enum(["active", "suspended", "revoked"]).parse(str(form, "status"));
  const reason = str(form, "reason");
  if (!reason) back(`/admin/customers/${userId}`, "A reason is required", "err");
  await adminDb().from("membership_grants").update({ status }).eq("id", grantId).eq("user_id", userId);
  await adminDb().from("membership_events").insert({ user_id: userId, grant_id: grantId, type: status === "active" ? "resumed" : status, actor_id: admin.id, details: { reason } });
  await audit({ actorId: admin.id, actorLabel: `admin:${admin.email}`, action: `membership.${status}`, targetType: "membership_grant", targetId: grantId, details: { reason } });
  back(`/admin/customers/${userId}`, `Membership ${status}`);
}

export async function correctMembershipEnd(form: FormData) {
  const admin = await requireAdminPage();
  const userId = str(form, "user_id");
  const grantId = str(form, "grant_id");
  const ends = (await zoned(str(form, "ends_at"))) ?? new Date(NaN);
  const reason = str(form, "reason");
  if (Number.isNaN(ends.getTime()) || !reason) back(`/admin/customers/${userId}`, "Valid end date and reason required", "err");
  const db = adminDb();
  const { data: before } = await db.from("membership_grants").select("ends_at").eq("id", grantId).single();
  const { error } = await db.from("membership_grants").update({ ends_at: ends.toISOString() }).eq("id", grantId).eq("user_id", userId);
  if (error) back(`/admin/customers/${userId}`, error.message, "err");
  await db.from("membership_events").insert({ user_id: userId, grant_id: grantId, type: "corrected", actor_id: admin.id, details: { reason, from: before?.ends_at, to: ends.toISOString() } });
  await audit({ actorId: admin.id, actorLabel: `admin:${admin.email}`, action: "membership.correct_end", targetType: "membership_grant", targetId: grantId, details: { reason, from: before?.ends_at, to: ends.toISOString() } });
  back(`/admin/customers/${userId}`, "Expiration corrected");
}

// ---------------------------------------------------------------- listings & bundles
export async function saveListing(form: FormData) {
  const admin = await requireAdminPage();
  const listingId = extractEtsyListingId(str(form, "listing"));
  if (!listingId) back("/admin/listings", "Invalid Etsy listing ID or URL", "err");
  const kind = z.enum(["bundle", "mockup", "whole_shop_lifetime", "membership_plan", "ignore"]).parse(str(form, "kind"));
  const db = adminDb();
  const target = str(form, "target");
  const row: Record<string, unknown> = { listing_id: listingId, product_kind: kind, title: str(form, "title") || null, url: `https://www.etsy.com/listing/${listingId}`, bundle_id: null, mockup_id: null, membership_plan_id: null, active: true };
  if (kind === "bundle") row.bundle_id = (await db.from("bundles").select("id").eq("slug", slugify(target)).maybeSingle()).data?.id;
  if (kind === "mockup") row.mockup_id = (await db.from("mockups").select("id").eq("file_number", target).maybeSingle()).data?.id;
  if (kind === "membership_plan") row.membership_plan_id = (await db.from("membership_plans").select("id").eq("slug", target).maybeSingle()).data?.id;
  if ((kind === "bundle" && !row.bundle_id) || (kind === "mockup" && !row.mockup_id) || (kind === "membership_plan" && !row.membership_plan_id)) back("/admin/listings", "Target not found", "err");
  const { error } = await db.from("etsy_listings").upsert(row);
  if (error) back("/admin/listings", error.message, "err");
  await audit({ actorId: admin.id, actorLabel: `admin:${admin.email}`, action: "listing.save", targetType: "etsy_listing", targetId: listingId, details: row });
  back("/admin/listings", `Listing ${listingId} mapped`);
}

export async function saveBundle(form: FormData) {
  const admin = await requireAdminPage();
  const id = Number(str(form, "id")) || null;
  const title = str(form, "title");
  if (!title) back(id ? `/admin/bundles/${id}` : "/admin/bundles", "Title is required", "err");
  const db = adminDb();
  const garment = str(form, "garment");
  const rule = str(form, "auto_rule");
  let autoRule: unknown = null;
  if (rule) { try { autoRule = JSON.parse(rule); } catch { back(id ? `/admin/bundles/${id}` : "/admin/bundles", "Auto rule must be valid JSON", "err"); } }
  const row = {
    title, slug: slugify(str(form, "slug") || title), description: str(form, "description") || null, cover_image: str(form, "cover_image") || null,
    category: str(form, "category") || null, status: str(form, "status") || "active",
    membership_included: form.get("membership_included") === "on", studio_compatible: form.get("studio_compatible") === "on",
    listed_item_count: Number(str(form, "listed_item_count")) || null, auto_rule: autoRule,
    garment_model_id: garment ? (await db.from("garment_models").select("id").eq("code", garment).maybeSingle()).data?.id ?? null : null,
    seo_title: str(form, "seo_title") || null, seo_description: str(form, "seo_description") || null,
  };
  const res = id ? await db.from("bundles").update(row).eq("id", id).select("id").single() : await db.from("bundles").insert(row).select("id").single();
  if (res.error) back(id ? `/admin/bundles/${id}` : "/admin/bundles", res.error.code === "23505" ? "Slug already used" : res.error.message, "err");
  if (autoRule) await db.rpc("refresh_rule_bundle", { p_bundle_id: res.data.id });
  await audit({ actorId: admin.id, actorLabel: `admin:${admin.email}`, action: id ? "bundle.update" : "bundle.create", targetType: "bundle", targetId: res.data.id });
  revalidatePath("/bundles");
  back(`/admin/bundles/${res.data.id}`, "Bundle saved");
}

export async function addBundleItems(form: FormData) {
  const admin = await requireAdminPage();
  const bundleId = Number(str(form, "bundle_id"));
  const tokens = str(form, "file_numbers").split(/[\s,]+/).filter(Boolean).slice(0, 500);
  const db = adminDb();
  const { data: found } = await db.from("mockups").select("id, file_number").in("file_number", tokens);
  const foundSet = new Set((found ?? []).map((m) => m.file_number));
  const { data: maxPos } = await db.from("bundle_items").select("position").eq("bundle_id", bundleId).eq("source", "manual").order("position", { ascending: false }).limit(1).maybeSingle();
  let pos = (maxPos?.position ?? -1) + 1;
  const ordered = tokens.map((t) => found?.find((m) => m.file_number === t)).filter((m): m is { id: number; file_number: string } => Boolean(m));
  for (const m of ordered) await db.from("bundle_items").upsert({ bundle_id: bundleId, mockup_id: m.id, position: pos++, source: "manual" }, { onConflict: "bundle_id,mockup_id", ignoreDuplicates: true });
  await audit({ actorId: admin.id, actorLabel: `admin:${admin.email}`, action: "bundle.add_items", targetType: "bundle", targetId: bundleId, details: { count: ordered.length } });
  const missing = tokens.filter((t) => !foundSet.has(t));
  back(`/admin/bundles/${bundleId}`, `Added ${ordered.length} mockup(s)${missing.length ? ` · not found: ${missing.slice(0, 10).join(", ")}` : ""}`, missing.length ? "err" : "ok");
}

export async function removeBundleItem(form: FormData) {
  const admin = await requireAdminPage();
  const bundleId = Number(str(form, "bundle_id"));
  const mockupId = Number(str(form, "mockup_id"));
  const { count } = await adminDb().from("entitlements").select("id", { count: "exact", head: true }).eq("bundle_id", bundleId).is("revoked_at", null);
  if ((count ?? 0) > 0 && form.get("confirm") !== "on") back(`/admin/bundles/${bundleId}`, `${count} customer(s) own this bundle — removing an item takes it away from them. Tick confirm to proceed.`, "err");
  await adminDb().from("bundle_items").delete().eq("bundle_id", bundleId).eq("mockup_id", mockupId);
  await audit({ actorId: admin.id, actorLabel: `admin:${admin.email}`, action: "bundle.remove_item", targetType: "bundle", targetId: bundleId, details: { mockupId, owners: count } });
  back(`/admin/bundles/${bundleId}`, "Item removed");
}

// ---------------------------------------------------------------- settings & notifications
export async function toggleFlag(form: FormData) {
  const admin = await requireAdminPage();
  const key = str(form, "key");
  const enabled = str(form, "enabled") === "true";
  await adminDb().from("feature_flags").update({ enabled, updated_by: admin.id, updated_at: new Date().toISOString() }).eq("key", key);
  await audit({ actorId: admin.id, actorLabel: `admin:${admin.email}`, action: "flag.set", targetType: "feature_flag", targetId: key, details: { enabled } });
  back("/admin/settings", `${key} ${enabled ? "enabled" : "disabled"}`);
}

export async function saveSetting(form: FormData) {
  const admin = await requireAdminPage();
  const key = str(form, "key");
  let value: unknown;
  try { value = JSON.parse(str(form, "value")); } catch { back("/admin/settings", `${key}: value must be valid JSON (strings need quotes)`, "err"); }
  if (key === "business_timezone") {
    try { new Intl.DateTimeFormat("en-US", { timeZone: String(value) }); } catch { back("/admin/settings", "Unknown timezone", "err"); }
  }
  await adminDb().from("site_settings").update({ value, updated_by: admin.id, updated_at: new Date().toISOString() }).eq("key", key);
  await audit({ actorId: admin.id, actorLabel: `admin:${admin.email}`, action: "setting.set", targetType: "site_setting", targetId: key, details: { value } });
  revalidatePath("/", "layout");
  back("/admin/settings", `${key} saved`);
}

export async function savePlan(form: FormData) {
  const admin = await requireAdminPage();
  const id = Number(str(form, "id"));
  let features: unknown;
  try { features = JSON.parse(str(form, "features")); } catch { back("/admin/settings", "Plan features must be valid JSON", "err"); }
  const url = str(form, "external_checkout_url");
  if (url && !/^https:\/\//.test(url)) back("/admin/settings", "Checkout URL must start with https://", "err");
  await adminDb().from("membership_plans").update({
    name: str(form, "name"), description: str(form, "description") || null, price_display: str(form, "price_display") || null,
    duration_unit: str(form, "duration_unit"), duration_count: Number(str(form, "duration_count")) || 1,
    highlights: str(form, "highlights").split("\n").map((s) => s.trim()).filter(Boolean), features,
    external_checkout_url: url || null, checkout_enabled: form.get("checkout_enabled") === "on", active: form.get("active") === "on",
  }).eq("id", id);
  await audit({ actorId: admin.id, actorLabel: `admin:${admin.email}`, action: "plan.update", targetType: "membership_plan", targetId: id });
  back("/admin/settings", "Plan saved");
}

export async function retryNotificationAction(form: FormData) {
  await requireAdminPage();
  const ok = await retryNotification(Number(str(form, "id")));
  back("/admin/notifications", ok ? "Sent" : "Retry failed", ok ? "ok" : "err");
}
