import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  access, approve, connect, createBundle, createMockup, createReceipt, createUser, Db,
  mapListing, one, planId, userClaim,
} from "./helpers";

let db: Db;
beforeAll(async () => { db = await connect(); });
afterAll(async () => { await db.end(); });
beforeEach(async () => { await db.query("begin"); });
afterEach(async () => { await db.query("rollback"); });

const iso = (v: unknown) => new Date(v as string).toISOString();

async function periodEnd(start: string, unit: string, count: number, tz: string) {
  const r = await one<{ e: Date }>(db, "select public.membership_period_end($1::timestamptz, $2, $3, $4) e", [start, unit, count, tz]);
  return r.e.toISOString();
}

async function activate(user: string, admin: string, opts: { mode?: string; start?: string | null; plan?: string } = {}) {
  const r = await one<{ g: Record<string, unknown> }>(
    db,
    `select public.activate_membership($1, $2, $3, $4, $5::timestamptz, 'etsy', 'ORDER-1', null, null, null) g`,
    [user, await planId(db, opts.plan ?? "monthly"), admin, opts.mode ?? "activate", opts.start ?? null]
  );
  return r.g;
}

describe("membership period math", () => {
  it("brief example: Nov 10 2026 + 1 calendar month = Dec 10 2026, same time", async () => {
    expect(await periodEnd("2026-11-10T14:00:00Z", "month", 1, "UTC")).toBe("2026-12-10T14:00:00.000Z");
  });
  it("clamps to month end (Jan 31 → Feb 28, leap year → Feb 29)", async () => {
    expect(await periodEnd("2027-01-31T09:00:00Z", "month", 1, "UTC")).toBe("2027-02-28T09:00:00.000Z");
    expect(await periodEnd("2028-01-31T09:00:00Z", "month", 1, "UTC")).toBe("2028-02-29T09:00:00.000Z");
  });
  it("keeps local wall-clock time across a DST change in the business timezone", async () => {
    // 10:00 New York on Oct 15 (EDT, UTC-4) + 1 month = 10:00 on Nov 15 (EST, UTC-5)
    expect(await periodEnd("2026-10-15T14:00:00Z", "month", 1, "America/New_York")).toBe("2026-11-15T15:00:00.000Z");
  });
  it("supports days and years", async () => {
    expect(await periodEnd("2026-03-01T00:00:00Z", "day", 30, "UTC")).toBe("2026-03-31T00:00:00.000Z");
    expect(await periodEnd("2028-02-29T00:00:00Z", "year", 1, "UTC")).toBe("2029-02-28T00:00:00.000Z");
  });
});

describe("membership lifecycle (brief §20 #11–18)", () => {
  async function setup() {
    const admin = await createUser(db, `admin${Date.now()}@example.com`);
    const user = await createUser(db, `member${Date.now()}@example.com`);
    const owned = await createMockup(db);
    const memberOnly = await createMockup(db);
    const notEligible = await createMockup(db, { is_membership_eligible: false });
    const bundle = await createBundle(db, `owned-${Date.now()}`, [owned]);
    await mapListing(db, "2000001", "bundle", { bundleId: bundle });
    await createReceipt(db, "6660001", [{ listingId: "2000001" }]);
    await approve(db, await userClaim(db, "6660001", user));
    return { admin, user, owned, memberOnly, notEligible };
  }

  it("#11/#12 admin activation unlocks eligible mockups only, and records who did it", async () => {
    const s = await setup();
    expect(await access(db, s.memberOnly, s.user)).toBeNull();
    const g = await activate(s.user, s.admin);
    expect(g.timezone).toBe("UTC");
    expect(await access(db, s.memberOnly, s.user)).toBe("membership");
    expect(await access(db, s.notEligible, s.user)).toBeNull();
    expect(await access(db, s.owned, s.user)).toBe("purchased"); // purchase label wins
    const ev = await one<{ type: string; actor_id: string }>(db, "select type, actor_id from membership_events where user_id=$1", [s.user]);
    expect(ev).toEqual({ type: "activated", actor_id: s.admin });
  });

  it("refuses activation for accounts without a verified email", async () => {
    const admin = await createUser(db, "a2@example.com");
    const unverified = await createUser(db, "unverified2@example.com", false);
    await expect(activate(unverified, admin)).rejects.toThrow(/verified email/);
  });

  it("#13–#15 expiry locks membership-only content but keeps purchases and saved projects", async () => {
    const s = await setup();
    await activate(s.user, s.admin, { start: "2020-01-01T00:00:00Z" }); // expired long ago
    await db.query(`insert into studio_projects (owner_user_id, name) values ($1, 'My project')`, [s.user]);
    expect(await access(db, s.memberOnly, s.user)).toBeNull();
    expect(await access(db, s.owned, s.user)).toBe("purchased");
    const p = await one<{ n: string }>(db, "select count(*) n from studio_projects where owner_user_id=$1 and deleted_at is null", [s.user]);
    expect(Number(p.n)).toBe(1);
    const f = await one<{ f: { tier: string } }>(db, "select public.feature_allowances($1) f", [s.user]);
    expect(f.f.tier).toBe("free");
  });

  it("#16 renewal restores access; extend_from_current_end loses no days", async () => {
    const s = await setup();
    const first = await activate(s.user, s.admin);
    const renewal = await activate(s.user, s.admin, { mode: "renew" });
    expect(iso(renewal.starts_at)).toBe(iso(first.ends_at));
    expect(renewal.renewal_of).toBe(first.id);

    // Renewing after expiry starts from now.
    const s2user = await createUser(db, "late@example.com");
    await activate(s2user, s.admin, { start: "2020-01-01T00:00:00Z" });
    expect(await access(db, s.memberOnly, s2user)).toBeNull();
    const late = await activate(s2user, s.admin, { mode: "renew" });
    expect(new Date(late.starts_at as string).getTime()).toBeGreaterThan(Date.parse("2025-01-01"));
    expect(await access(db, s.memberOnly, s2user)).toBe("membership");
  });

  it("suspension removes access immediately", async () => {
    const s = await setup();
    const g = await activate(s.user, s.admin);
    await db.query("update membership_grants set status='suspended' where id=$1", [g.id]);
    expect(await access(db, s.memberOnly, s.user)).toBeNull();
  });

  it("#17 Lifetime Whole Shop is perpetual, covers new mockups, and is not a membership", async () => {
    const s = await setup();
    await mapListing(db, "2000099", "whole_shop_lifetime");
    await createReceipt(db, "6660099", [{ listingId: "2000099" }]);
    const lifer = await createUser(db, "lifer@example.com");
    await approve(db, await userClaim(db, "6660099", lifer));
    const later = await createMockup(db); // added after purchase
    expect(await access(db, later, lifer)).toBe("lifetime");
    expect(await access(db, s.memberOnly, lifer)).toBe("lifetime");
    const m = await one<{ n: string }>(db, "select count(*) n from membership_grants where user_id=$1", [lifer]);
    expect(Number(m.n)).toBe(0);
    // An expired membership on top doesn't remove lifetime rights.
    await activate(lifer, s.admin, { start: "2020-01-01T00:00:00Z" });
    expect(await access(db, later, lifer)).toBe("lifetime");
    // Lifetime excludes items the admin marked as not lifetime-eligible.
    const excluded = await createMockup(db, { is_lifetime_eligible: false });
    expect(await access(db, excluded, lifer)).toBeNull();
  });

  it("#18 expiry reminders are computed once and never duplicated", async () => {
    const s = await setup();
    // Grant that ends in ~2.5 days → only the 3-day reminder is due (not 7-day, not 1-day).
    const g = await one<{ id: string }>(db,
      `insert into membership_grants (user_id, plan_id, starts_at, ends_at)
       values ($1, $2, now() - interval '20 days', now() + interval '60 hours') returning id`,
      [s.user, await planId(db)]);
    const due1 = await db.query("select * from public.due_membership_notifications()");
    const mine = due1.rows.filter((r) => r.grant_id === g.id);
    expect(mine.map((r) => r.dedupe_key)).toEqual([`membership:${g.id}:expiring_3d`]);

    // The sender records the dedupe key; a second insert is a no-op.
    for (let i = 0; i < 2; i++) {
      await db.query(
        `insert into notification_log (dedupe_key, user_id, type) values ($1,$2,'membership_expiring') on conflict (dedupe_key) do nothing`,
        [mine[0].dedupe_key, s.user]);
    }
    const n = await one<{ n: string }>(db, "select count(*) n from notification_log where user_id=$1", [s.user]);
    expect(Number(n.n)).toBe(1);
    const due2 = await db.query("select * from public.due_membership_notifications()");
    expect(due2.rows.filter((r) => r.grant_id === g.id)).toEqual([]);
  });

  it("a renewal suppresses reminders for the period being replaced", async () => {
    const s = await setup();
    const plan = await planId(db);
    await db.query(`insert into membership_grants (user_id, plan_id, starts_at, ends_at)
                    values ($1,$2, now() - interval '25 days', now() + interval '2 days')`, [s.user, plan]);
    await db.query(`insert into membership_grants (user_id, plan_id, starts_at, ends_at)
                    values ($1,$2, now() + interval '2 days', now() + interval '32 days')`, [s.user, plan]);
    const due = await db.query("select * from public.due_membership_notifications() where user_id=$1", [s.user]);
    expect(due.rows).toEqual([]);
  });

  it("expired notification is due once after the period ends", async () => {
    const s = await setup();
    const g = await one<{ id: string }>(db,
      `insert into membership_grants (user_id, plan_id, starts_at, ends_at)
       values ($1, $2, now() - interval '31 days', now() - interval '1 hour') returning id`,
      [s.user, await planId(db)]);
    const due = await db.query("select * from public.due_membership_notifications() where grant_id=$1", [g.id]);
    expect(due.rows.map((r) => r.type)).toEqual(["membership_expired"]);
  });
});
