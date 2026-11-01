import { Client } from "pg";
import { randomUUID } from "node:crypto";

export const DB_URL =
  process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

export async function connect() {
  const client = new Client({ connectionString: DB_URL });
  await client.connect();
  return client;
}

export type Db = Client;

export async function one<T = Record<string, unknown>>(db: Db, sql: string, params: unknown[] = []) {
  const res = await db.query(sql, params);
  return res.rows[0] as T;
}

export async function createUser(db: Db, email: string, confirmed = true) {
  const id = randomUUID();
  await db.query(
    `insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, created_at, updated_at)
     values ($1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', $2, $3, now(), now())`,
    [id, email, confirmed ? new Date() : null]
  );
  return id;
}

let seq = 0;
export async function createMockup(db: Db, overrides: Record<string, unknown> = {}) {
  seq += 1;
  const row = {
    file_number: `test${Date.now()}${seq}.c1717`,
    title: `Test mockup ${seq}`,
    brand: "Comfort Colors",
    product_type: "T-Shirt",
    color: "Ivory",
    view: "Front View",
    model_type: "Woman",
    drive_link: `https://drive.google.com/file/d/secret-${seq}`,
    preview_image: `https://example.com/p${seq}.jpg`,
    ...overrides,
  };
  const cols = Object.keys(row);
  const vals = Object.values(row);
  const r = await one<{ id: string }>(
    db,
    `insert into public.mockups (${cols.join(",")}) values (${cols.map((_, i) => `$${i + 1}`).join(",")}) returning id`,
    vals
  );
  return Number(r.id);
}

export async function createBundle(db: Db, slug: string, mockupIds: number[], extra: Record<string, unknown> = {}) {
  const b = await one<{ id: string }>(
    db,
    `insert into public.bundles (slug, title, membership_included, auto_rule) values ($1, $2, $3, $4) returning id`,
    [slug, `Bundle ${slug}`, extra.membership_included ?? true, extra.auto_rule ?? null]
  );
  const id = Number(b.id);
  for (const [i, m] of mockupIds.entries()) {
    await db.query(`insert into public.bundle_items (bundle_id, mockup_id, position) values ($1,$2,$3)`, [id, m, i]);
  }
  return id;
}

export async function mapListing(db: Db, listingId: string, kind: string, target: { bundleId?: number; mockupId?: number; planId?: number } = {}) {
  await db.query(
    `insert into public.etsy_listings (listing_id, product_kind, bundle_id, mockup_id, membership_plan_id)
     values ($1,$2,$3,$4,$5)`,
    [listingId, kind, target.bundleId ?? null, target.mockupId ?? null, target.planId ?? null]
  );
}

export async function createReceipt(db: Db, receiptId: string, items: { listingId: string; refunded?: boolean }[], emailHash: string | null = null) {
  await db.query(
    `insert into public.etsy_receipts (receipt_id, source, status, is_paid, buyer_email_hash) values ($1,'manual','paid',true,$2)`,
    [receiptId, emailHash]
  );
  for (const it of items) {
    await db.query(
      `insert into public.etsy_receipt_items (receipt_id, listing_id, title, refunded) values ($1,$2,$3,$4)`,
      [receiptId, it.listingId, `Listing ${it.listingId}`, it.refunded ?? false]
    );
  }
}

export async function guestClaim(db: Db, receiptId: string, email: string) {
  const r = await one<{ id: string }>(
    db,
    `insert into public.purchase_claims (receipt_id, guest_email, status, email_verified_at, submitted_at)
     values ($1, $2, 'pending', now(), now()) returning id`,
    [receiptId, email]
  );
  return r.id;
}

export async function userClaim(db: Db, receiptId: string, userId: string) {
  const r = await one<{ id: string }>(
    db,
    `insert into public.purchase_claims (receipt_id, claimant_user_id, status, email_verified_at, submitted_at)
     values ($1, $2, 'pending', now(), now()) returning id`,
    [receiptId, userId]
  );
  return r.id;
}

export async function approve(db: Db, claimId: string, actor: string | null = null) {
  const r = await one<{ r: Record<string, unknown> }>(
    db,
    `select public.approve_claim($1, $2, $3) as r`,
    [claimId, actor ? "admin_manual" : "etsy_api_email_match", actor]
  );
  return r.r;
}

export async function access(db: Db, mockupId: number, user: string | null, guest: string | null = null) {
  const r = await one<{ reason: string | null }>(db, `select public.mockup_access_reason($1, $2, $3) as reason`, [mockupId, user, guest]);
  return r.reason;
}

export async function planId(db: Db, slug = "monthly") {
  const r = await one<{ id: string }>(db, `select id from public.membership_plans where slug = $1`, [slug]);
  return Number(r.id);
}

/** Run a query as an authenticated end user through RLS (like a browser with the anon key + JWT). */
export async function asUser<T = Record<string, unknown>>(db: Db, userId: string | null, sql: string, params: unknown[] = []) {
  await db.query("savepoint as_user");
  try {
    if (userId) {
      await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: userId, role: "authenticated" })]);
      await db.query("set local role authenticated");
    } else {
      await db.query(`select set_config('request.jwt.claims', '{"role":"anon"}', true)`);
      await db.query("set local role anon");
    }
    const res = await db.query(sql, params);
    return { rows: res.rows as T[], error: null as Error | null };
  } catch (error) {
    return { rows: [] as T[], error: error as Error };
  } finally {
    await db.query("rollback to savepoint as_user");
  }
}
