import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  access, approve, asUser, connect, createBundle, createMockup, createReceipt, createUser, Db,
  guestClaim, mapListing, one, userClaim,
} from "./helpers";

let db: Db;
beforeAll(async () => { db = await connect(); });
afterAll(async () => { await db.end(); });
beforeEach(async () => { await db.query("begin"); });
afterEach(async () => { await db.query("rollback"); });

async function catalog() {
  const a1 = await createMockup(db);
  const a2 = await createMockup(db);
  const b1 = await createMockup(db);
  const solo = await createMockup(db);
  const bundleA = await createBundle(db, `bundle-a-${Date.now()}`, [a1, a2]);
  const bundleB = await createBundle(db, `bundle-b-${Date.now()}`, [b1]);
  await mapListing(db, "1000001", "bundle", { bundleId: bundleA });
  await mapListing(db, "1000002", "bundle", { bundleId: bundleB });
  await mapListing(db, "1000003", "mockup", { mockupId: solo });
  return { a1, a2, b1, solo, bundleA, bundleB };
}

describe("Etsy purchase claims (brief §20 #1–10)", () => {
  it("#1 guest with a valid order for one bundle gets exactly that bundle", async () => {
    const c = await catalog();
    await createReceipt(db, "5550001", [{ listingId: "1000001" }]);
    const claim = await guestClaim(db, "5550001", "buyer@example.com");
    const res = await approve(db, claim);
    expect(res.status).toBe("approved");
    expect(res.granted).toBe(1);
    const grant = res.guest_grant_id as string;
    expect(await access(db, c.a1, null, grant)).toBe("purchased");
    expect(await access(db, c.a2, null, grant)).toBe("purchased");
  });

  it("#2 an order with no recorded receipt cannot be approved and grants nothing", async () => {
    const c = await catalog();
    const claim = await guestClaim(db, "5550099", "someone@example.com");
    await db.query("savepoint s");
    await expect(approve(db, claim)).rejects.toThrow(/no recorded line items/);
    await db.query("rollback to savepoint s");
    const row = await one<{ status: string }>(db, "select status from purchase_claims where id=$1", [claim]);
    expect(row.status).toBe("pending");
    const n = await one<{ n: string }>(db, "select count(*) n from entitlements where claim_id=$1", [claim]);
    expect(Number(n.n)).toBe(0);
    expect(c).toBeTruthy();
  });

  it("#3/#9 a second owner claiming an already-approved order is flagged as a conflict, not transferred", async () => {
    const c = await catalog();
    await createReceipt(db, "5550003", [{ listingId: "1000001" }]);
    const owner = await createUser(db, "owner@example.com");
    const other = await createUser(db, "other@example.com");
    await approve(db, await userClaim(db, "5550003", owner), owner);
    const res = await approve(db, await userClaim(db, "5550003", other), owner);
    expect(res.status).toBe("conflict");
    expect(await access(db, c.a1, owner)).toBe("purchased");
    expect(await access(db, c.a1, other)).toBeNull();
  });

  it("#4 admin manual approval of an old order entered by hand", async () => {
    const c = await catalog();
    const admin = await createUser(db, "admin@example.com");
    const claim = await guestClaim(db, "5550004", "old@example.com");
    await createReceipt(db, "5550004", [{ listingId: "1000003" }]); // admin records the line item
    const res = await approve(db, claim, admin);
    expect(res.status).toBe("approved");
    expect(await access(db, c.solo, null, res.guest_grant_id as string)).toBe("purchased");
    const log = await one<{ n: string }>(db, "select count(*) n from audit_log where action='claim.approve' and actor_id=$1", [admin]);
    expect(Number(log.n)).toBe(1);
  });

  it("#5 a guest cannot access a bundle they did not buy", async () => {
    const c = await catalog();
    await createReceipt(db, "5550005", [{ listingId: "1000001" }]);
    const res = await approve(db, await guestClaim(db, "5550005", "g@example.com"));
    const grant = res.guest_grant_id as string;
    expect(await access(db, c.b1, null, grant)).toBeNull();
    expect(await access(db, c.solo, null, grant)).toBeNull();
  });

  it("guest grants stop working when expired or revoked", async () => {
    const c = await catalog();
    await createReceipt(db, "5550015", [{ listingId: "1000001" }]);
    const grant = (await approve(db, await guestClaim(db, "5550015", "x@example.com"))).guest_grant_id as string;
    await db.query("update guest_access_grants set expires_at = now() - interval '1 second' where id=$1", [grant]);
    expect(await access(db, c.a1, null, grant)).toBeNull();
    await db.query("update guest_access_grants set expires_at = now() + interval '1 day', revoked_at = now() where id=$1", [grant]);
    expect(await access(db, c.a1, null, grant)).toBeNull();
  });

  it("#6 guest registers with the same verified email and the purchase moves to the account", async () => {
    const c = await catalog();
    await createReceipt(db, "5550006", [{ listingId: "1000001" }]);
    const grant = (await approve(db, await guestClaim(db, "5550006", "convert@example.com"))).guest_grant_id as string;
    const user = await createUser(db, "Convert@Example.com");
    const moved = await one<{ n: number }>(db, "select public.attach_guest_grants_for_user($1) n", [user]);
    expect(moved.n).toBe(1);
    expect(await access(db, c.a1, user)).toBe("purchased");
    expect(await access(db, c.a1, null, grant)).toBeNull(); // old guest session no longer valid
    const claim = await one<{ claimant_user_id: string }>(db, "select claimant_user_id from purchase_claims where receipt_id='5550006'");
    expect(claim.claimant_user_id).toBe(user);
  });

  it("#6b an unconfirmed account email does NOT attach guest purchases", async () => {
    await catalog();
    await createReceipt(db, "5550016", [{ listingId: "1000001" }]);
    await approve(db, await guestClaim(db, "5550016", "unconfirmed@example.com"));
    const user = await createUser(db, "unconfirmed@example.com", false);
    const moved = await one<{ n: number }>(db, "select public.attach_guest_grants_for_user($1) n", [user]);
    expect(moved.n).toBe(0);
  });

  it("#7 a registered customer can claim several different orders", async () => {
    const c = await catalog();
    const user = await createUser(db, "multi@example.com");
    await createReceipt(db, "5550071", [{ listingId: "1000001" }]);
    await createReceipt(db, "5550072", [{ listingId: "1000002" }]);
    await approve(db, await userClaim(db, "5550071", user));
    await approve(db, await userClaim(db, "5550072", user));
    expect(await access(db, c.a1, user)).toBe("purchased");
    expect(await access(db, c.b1, user)).toBe("purchased");
    expect(await access(db, c.solo, user)).toBeNull();
  });

  it("#8 duplicate claims by the same customer are idempotent", async () => {
    await catalog();
    const user = await createUser(db, "dup@example.com");
    await createReceipt(db, "5550008", [{ listingId: "1000001" }]);
    const claim = await userClaim(db, "5550008", user);
    await approve(db, claim);
    // A second open claim row for the same (receipt, user) is rejected by a unique index…
    await db.query("savepoint s");
    await expect(userClaim(db, "5550008", user)).rejects.toThrow(/claims_open_per_user/);
    await db.query("rollback to savepoint s");
    // …and approving again changes nothing.
    const again = await approve(db, claim);
    expect(again.idempotent).toBe(true);
    expect(again.granted).toBe(0);
    const n = await one<{ n: string }>(db, "select count(*) n from entitlements where user_id=$1", [user]);
    expect(Number(n.n)).toBe(1);
  });

  it("#10 one order with several line items: bundle + single mockup + unknown + membership + refunded", async () => {
    const c = await catalog();
    const plan = await one<{ id: string }>(db, "select id from membership_plans where slug='monthly'");
    await mapListing(db, "1000009", "membership_plan", { planId: Number(plan.id) });
    await createReceipt(db, "5550010", [
      { listingId: "1000001" },
      { listingId: "1000003" },
      { listingId: "9999999" },
      { listingId: "1000009" },
      { listingId: "1000002", refunded: true },
    ]);
    const user = await createUser(db, "cart@example.com");
    const res = await approve(db, await userClaim(db, "5550010", user));
    expect(res.granted).toBe(2);
    expect(res.unmapped).toEqual([{ listing_id: "9999999", title: "Listing 9999999" }]);
    expect((res.membership_items as unknown[]).length).toBe(1);
    expect((res.refunded as unknown[]).length).toBe(1);
    expect(await access(db, c.a1, user)).toBe("purchased");
    expect(await access(db, c.solo, user)).toBe("purchased");
    expect(await access(db, c.b1, user)).toBeNull(); // refunded line
    // Membership listings are never auto-activated.
    const m = await one<{ n: string }>(db, "select count(*) n from membership_grants where user_id=$1", [user]);
    expect(Number(m.n)).toBe(0);

    // Admin maps the unknown listing later and re-runs granting: only the new item is added.
    const extra = await createMockup(db);
    await mapListing(db, "9999999", "mockup", { mockupId: extra });
    const regrant = await one<{ r: { granted: number; already_owned: number } }>(
      db, "select public.grant_claim_items(id) r from purchase_claims where receipt_id='5550010'");
    expect(regrant.r.granted).toBe(1);
    expect(regrant.r.already_owned).toBe(2);
    expect(await access(db, extra, user)).toBe("purchased");
  });

  it("legacy per-mockup listing IDs on `mockups` still resolve without an etsy_listings row", async () => {
    const m = await createMockup(db, { etsy_listing_id: "4440001" });
    await createReceipt(db, "5550020", [{ listingId: "4440001" }]);
    const user = await createUser(db, "legacy@example.com");
    await approve(db, await userClaim(db, "5550020", user));
    expect(await access(db, m, user)).toBe("purchased");
  });

  it("archiving a purchased mockup keeps it accessible to the buyer", async () => {
    const c = await catalog();
    const user = await createUser(db, "arch@example.com");
    await createReceipt(db, "5550021", [{ listingId: "1000001" }]);
    await approve(db, await userClaim(db, "5550021", user));
    await db.query("update mockups set status='archived' where id=$1", [c.a1]);
    expect(await access(db, c.a1, user)).toBe("purchased");
  });
});

describe("security policies", () => {
  it("anonymous clients cannot read drive_link even with the public anon key", async () => {
    await createMockup(db);
    const denied = await asUser(db, null, "select drive_link from public.mockups limit 1");
    expect(denied.error?.message).toMatch(/permission denied/);
    const allowed = await asUser(db, null, "select id, title, preview_image from public.mockups limit 1");
    expect(allowed.error).toBeNull();
    expect(allowed.rows.length).toBe(1);
  });

  it("anonymous clients do not see archived mockups", async () => {
    const m = await createMockup(db, { status: "archived" });
    const r = await asUser(db, null, "select id from public.mockups where id=$1", [m]);
    expect(r.rows.length).toBe(0);
  });

  it("users only see their own entitlements and claims", async () => {
    await catalog();
    const a = await createUser(db, "a@example.com");
    const b = await createUser(db, "b@example.com");
    await createReceipt(db, "5550030", [{ listingId: "1000001" }]);
    await approve(db, await userClaim(db, "5550030", a));
    const asA = await asUser(db, a, "select id from public.entitlements");
    const asB = await asUser(db, b, "select id from public.entitlements");
    expect(asA.rows.length).toBe(1);
    expect(asB.rows.length).toBe(0);
    const claimsB = await asUser(db, b, "select id from public.purchase_claims");
    expect(claimsB.rows.length).toBe(0);
  });

  it("users cannot grant themselves entitlements or admin role", async () => {
    const a = await createUser(db, "sneaky@example.com");
    const ins = await asUser(db, a, `insert into public.entitlements (user_id, scope, source) values ($1,'whole_shop_lifetime','admin')`, [a]);
    expect(ins.error?.message).toMatch(/permission denied/);
    const role = await asUser(db, a, `update public.profiles set role='admin' where id=$1`, [a]);
    expect(role.error?.message).toMatch(/permission denied/);
    const fn = await asUser(db, a, `select public.approve_claim(gen_random_uuid(), 'admin_manual', null)`);
    expect(fn.error?.message).toMatch(/permission denied/);
  });

  it("users cannot read guest grants, receipts or integration credentials", async () => {
    const a = await createUser(db, "nosy@example.com");
    for (const t of ["guest_access_grants", "etsy_receipts", "integration_credentials", "audit_log"]) {
      const r = await asUser(db, a, `select * from public.${t} limit 1`);
      expect(r.error !== null || r.rows.length === 0, t).toBe(true);
    }
  });
});

describe("rule bundles", () => {
  it("new mockups that match a bundle rule join it automatically; fixed bundles don't grow", async () => {
    const ruleBundle = await createBundle(db, `fall-c1717-${Date.now()}`, [], {
      auto_rule: { garment_model: "c1717", season: "Fall" },
    });
    const fixed = await createBundle(db, `fixed-${Date.now()}`, []);
    const fall = await createMockup(db, { season: "Fall" }); // file number ends in .c1717
    await createMockup(db, { season: "Summer" });
    await createMockup(db, { season: "Fall", file_number: `x${Date.now()}.3001` });
    const g = await one<{ code: string }>(db, "select g.code from mockups m join garment_models g on g.id=m.garment_model_id where m.id=$1", [fall]);
    expect(g.code).toBe("c1717");
    const items = await db.query("select mockup_id, source from bundle_items where bundle_id=$1", [ruleBundle]);
    expect(items.rows.map((r) => Number(r.mockup_id))).toEqual([fall]);
    expect(items.rows[0].source).toBe("rule");
    const fixedItems = await db.query("select 1 from bundle_items where bundle_id=$1", [fixed]);
    expect(fixedItems.rows.length).toBe(0);
  });
});
