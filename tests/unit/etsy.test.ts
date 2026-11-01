import { describe, expect, it } from "vitest";
import { decideAutoVerification, extractEtsyListingId, mapEtsyReceipt, parseReceiptId } from "@/lib/etsy/parse";
import { hashEmail } from "@/lib/security/tokens";

describe("parseReceiptId", () => {
  it.each([
    ["3456789012", "3456789012"],
    ["#3456789012", "3456789012"],
    ["Order 3456789012", "3456789012"],
    ["3456 789 012", "3456789012"],
    ["https://www.etsy.com/your/purchases/receipt/3456789012", "3456789012"],
    ["https://www.etsy.com/your/orders/sold?receipt_id=3456789012", "3456789012"],
  ])("%s → %s", (input, expected) => expect(parseReceiptId(input)).toBe(expected));

  it.each(["", "abc", "12", "' or 1=1 --", "3456789012345678901"])("rejects %j", (input) => {
    expect(parseReceiptId(input)).toBeNull();
  });
});

describe("extractEtsyListingId", () => {
  it("reads listing URLs and bare ids", () => {
    expect(extractEtsyListingId("https://www.etsy.com/listing/1234567890/comfort-colors-mockup")).toBe("1234567890");
    expect(extractEtsyListingId("1234567890")).toBe("1234567890");
    expect(extractEtsyListingId("not a link")).toBe("");
  });
});

const apiReceipt = {
  receipt_id: 3456789012, status: "Completed", is_paid: true, buyer_email: " Buyer@Example.com ",
  create_timestamp: 1767225600,
  transactions: [
    { transaction_id: 1, listing_id: 111, title: "C1717 Bundle 209", quantity: 1 },
    { transaction_id: 2, listing_id: 222, title: "Single mockup" },
  ],
};

describe("mapEtsyReceipt", () => {
  it("maps the official v3 receipt shape", () => {
    const r = mapEtsyReceipt(apiReceipt);
    expect(r).toEqual({
      receiptId: "3456789012", status: "completed", isPaid: true, buyerEmail: "buyer@example.com",
      purchasedAt: "2026-01-01T00:00:00.000Z",
      items: [
        { transactionId: "1", listingId: "111", title: "C1717 Bundle 209", quantity: 1 },
        { transactionId: "2", listingId: "222", title: "Single mockup", quantity: 1 },
      ],
    });
  });
  it("handles missing buyer email and refunds", () => {
    const r = mapEtsyReceipt({ ...apiReceipt, buyer_email: null, status: "Fully Refunded" });
    expect(r.buyerEmail).toBeNull();
    expect(r.status).toBe("refunded");
  });
});

describe("decideAutoVerification — order number alone never approves", () => {
  const receipt = mapEtsyReceipt(apiReceipt);
  const mine = hashEmail("buyer@example.com");
  const base = { apiAvailable: true, receipt, verifiedEmailHash: mine, buyerEmailHash: mine };

  it("approves only on a verified email match with a paid receipt", () => {
    expect(decideAutoVerification(base)).toEqual({ action: "approve", reason: "email_match" });
  });
  it("someone else's order number (email mismatch) goes to manual review", () => {
    expect(decideAutoVerification({ ...base, verifiedEmailHash: hashEmail("thief@example.com") }).action).toBe("manual");
  });
  it("missing buyer email → manual", () => {
    expect(decideAutoVerification({ ...base, buyerEmailHash: null })).toEqual({ action: "manual", reason: "email_unavailable" });
  });
  it("unknown receipt → manual (not rejected)", () => {
    expect(decideAutoVerification({ ...base, receipt: null })).toEqual({ action: "manual", reason: "receipt_not_found" });
  });
  it("API not connected → manual", () => {
    expect(decideAutoVerification({ ...base, apiAvailable: false }).reason).toBe("api_unavailable");
  });
  it("refunded or unpaid → manual", () => {
    expect(decideAutoVerification({ ...base, receipt: { ...receipt, status: "refunded" } }).reason).toBe("refunded_or_canceled");
    expect(decideAutoVerification({ ...base, receipt: { ...receipt, isPaid: false } }).reason).toBe("not_paid");
  });
});
