/** Pure helpers for Etsy identifiers and API payloads (no I/O). */

export function extractEtsyListingId(value: string | null | undefined) {
  const text = String(value ?? "").trim();
  if (!text) return "";
  const direct = text.match(/^\d{6,}$/);
  if (direct) return direct[0];
  const listing = text.match(/\/listing\/(\d+)/i);
  if (listing?.[1]) return listing[1];
  const fallback = text.match(/listing[^\d]*(\d{6,})/i);
  if (fallback?.[1]) return fallback[1];
  return "";
}

/**
 * Normalizes what a customer types as an Etsy order number.
 * Accepts "#3456789012", "Order 3456789012", "3 456 789 012", and Etsy receipt URLs.
 */
export function parseReceiptId(value: string | null | undefined) {
  const text = String(value ?? "").trim();
  const fromUrl = text.match(/receipt(?:_id)?[=/](\d{5,})/i);
  if (fromUrl) return fromUrl[1];
  const digits = text.replace(/[#\s-]/g, "").replace(/^order/i, "");
  return /^\d{5,15}$/.test(digits) ? digits : null;
}

export type EtsyApiReceipt = {
  receipt_id: number;
  status?: string;
  is_paid?: boolean;
  buyer_email?: string | null;
  create_timestamp?: number;
  created_timestamp?: number;
  transactions?: { transaction_id: number; listing_id: number; title?: string; quantity?: number }[];
  refunds?: { amount?: unknown; created_timestamp?: number }[];
};

export type MappedReceipt = {
  receiptId: string;
  status: "paid" | "completed" | "refunded" | "partially_refunded" | "canceled" | "unknown";
  isPaid: boolean;
  buyerEmail: string | null;
  purchasedAt: string | null;
  items: { transactionId: string; listingId: string; title: string; quantity: number }[];
};

export function mapEtsyStatus(status: string | undefined): MappedReceipt["status"] {
  const s = String(status ?? "").toLowerCase();
  if (s === "paid") return "paid";
  if (s === "completed") return "completed";
  if (s.includes("fully refunded") || s === "refunded") return "refunded";
  if (s.includes("partially refunded")) return "partially_refunded";
  if (s.includes("cancel")) return "canceled";
  return "unknown";
}

export function mapEtsyReceipt(r: EtsyApiReceipt): MappedReceipt {
  const ts = r.create_timestamp ?? r.created_timestamp;
  return {
    receiptId: String(r.receipt_id),
    status: mapEtsyStatus(r.status),
    isPaid: Boolean(r.is_paid),
    buyerEmail: r.buyer_email ? r.buyer_email.trim().toLowerCase() : null,
    purchasedAt: ts ? new Date(ts * 1000).toISOString() : null,
    items: (r.transactions ?? []).map((t) => ({
      transactionId: String(t.transaction_id),
      listingId: String(t.listing_id),
      title: t.title ?? "",
      quantity: t.quantity ?? 1,
    })),
  };
}

export type AutoDecision =
  | { action: "approve"; reason: "email_match" }
  | { action: "manual"; reason: "receipt_not_found" | "not_paid" | "refunded_or_canceled" | "email_unavailable" | "email_mismatch" | "api_unavailable" };

/**
 * Decides whether a claim can be approved without a human.
 * Only an exact match between the verified claimant email and the Etsy buyer email auto-approves.
 * Everything else goes to manual review — never auto-reject (old orders, gift purchases, changed emails).
 */
export function decideAutoVerification(input: {
  apiAvailable: boolean;
  receipt: MappedReceipt | null;
  verifiedEmailHash: string;
  buyerEmailHash: string | null;
}): AutoDecision {
  if (!input.apiAvailable) return { action: "manual", reason: "api_unavailable" };
  if (!input.receipt) return { action: "manual", reason: "receipt_not_found" };
  if (input.receipt.status === "refunded" || input.receipt.status === "canceled") {
    return { action: "manual", reason: "refunded_or_canceled" };
  }
  if (!input.receipt.isPaid) return { action: "manual", reason: "not_paid" };
  if (!input.buyerEmailHash) return { action: "manual", reason: "email_unavailable" };
  if (input.buyerEmailHash !== input.verifiedEmailHash) return { action: "manual", reason: "email_mismatch" };
  return { action: "approve", reason: "email_match" };
}

export const MANUAL_REASON_LABELS: Record<string, string> = {
  api_unavailable: "Automatic Etsy verification is not connected.",
  receipt_not_found: "Etsy did not return this order (it may be old, from another shop, or mistyped).",
  not_paid: "Etsy reports this order as not paid.",
  refunded_or_canceled: "Etsy reports this order as refunded or canceled.",
  email_unavailable: "Etsy did not provide the buyer's email for this order.",
  email_mismatch: "The verified email does not match the Etsy buyer email.",
};
