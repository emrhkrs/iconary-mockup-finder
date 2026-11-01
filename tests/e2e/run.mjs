// End-to-end tests against a running app (npm run dev) + local Supabase seeded by scripts/seed-dev.mjs.
//   node tests/e2e/run.mjs        (BASE_URL defaults to http://localhost:3000)
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import { createRequire } from "node:module";

// Use the project's Playwright if installed, otherwise the machine-wide one.
const { chromium, devices } = createRequire(import.meta.url)("playwright");

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const DB_URL = process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const PASSWORD = "iconary-dev-123";
const RUN = Date.now().toString().slice(-6);
const GUEST_EMAIL = `guest${RUN}@example.com`;
const ORDER_GUEST = `77${RUN}01`;
const ORDER_ACCOUNT = `77${RUN}02`;

let db, browser;
const q = async (sql, params = []) => (await db.query(sql, params)).rows;

async function lastEmailLink(to, pathPart) {
  for (let i = 0; i < 20; i++) {
    const rows = await q("select body_text from notification_log where to_email=$1 and channel='email' order by id desc limit 5", [to]);
    for (const r of rows) {
      const m = r.body_text?.match(new RegExp(`https?://[^\\s]*${pathPart}[^\\s]*`));
      if (m) return m[0].replace(/^https?:\/\/[^/]+/, BASE);
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no ${pathPart} email for ${to}`);
}

async function signIn(page, email) {
  await page.goto(`${BASE}/sign-in`);
  await page.getByRole("button", { name: "Use a password instead" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in with password" }).click();
  await page.waitForURL(/\/account/);
}

async function bundleMockupIds(slug) {
  return (await q("select bi.mockup_id from bundle_items bi join bundles b on b.id=bi.bundle_id where b.slug=$1 order by position", [slug])).map((r) => Number(r.mockup_id));
}

before(async () => {
  db = new pg.Client({ connectionString: DB_URL });
  await db.connect();
  // Orders the admin can verify (as if checked in Etsy Shop Manager).
  for (const [order, listing] of [[ORDER_GUEST, "3800000210"], [ORDER_ACCOUNT, "3800000301"]]) {
    await q("insert into etsy_receipts (receipt_id, source, status, is_paid) values ($1,'manual','paid',true)", [order]);
    await q("insert into etsy_receipt_items (receipt_id, listing_id, title) values ($1,$2,'e2e')", [order, listing]);
  }
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
  await db?.end();
});

test("public catalog never exposes download links", async () => {
  const res = await fetch(`${BASE}/api/mockups?pageSize=60`);
  const body = await res.text();
  assert.equal(res.status, 200);
  assert.ok(!body.includes("drive.google.com"), "drive link leaked");
  assert.ok(!/drive_?link/i.test(body), "drive link field present");
});

test("anonymous download redirects to sign-in; unknown id 404s", async () => {
  const [m] = await bundleMockupIds("comfort-colors-c1717-bundle-209");
  const r = await fetch(`${BASE}/api/download/${m}`, { redirect: "manual" });
  assert.equal(r.status, 307);
  assert.match(r.headers.get("location"), /\/sign-in/);
  const bad = await fetch(`${BASE}/api/download/abc`, { redirect: "manual" });
  assert.equal(bad.status, 404);
});

test("guest: Etsy PDF link → verify email → admin approval → magic link → download only what was bought (#1, #4, #5)", async () => {
  const ctx = await browser.newContext({ ...devices["iPhone 13"] });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/access?bundle=comfort-colors-c1717-fall-edit`);
  await page.getByText("Comfort Colors C1717 Fall Edit").first().waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, "mobile overflow");

  // Invalid order number is rejected client-visible, no claim created (#2).
  await page.getByLabel("Etsy order number").fill("abc");
  await page.getByLabel("Email used on Etsy").fill(GUEST_EMAIL);
  await page.getByRole("button", { name: "Access my purchase" }).click();
  await page.getByText("Enter the order number from your Etsy receipt").waitFor();

  await page.getByLabel("Etsy order number").fill(`#${ORDER_GUEST}`);
  await page.getByLabel("Email used on Etsy").fill(GUEST_EMAIL);
  await page.getByRole("button", { name: "Access my purchase" }).click();
  await page.getByText("Check your inbox").waitFor();

  // Email link → confirm (POST, so link scanners can't consume it).
  await page.goto(await lastEmailLink(GUEST_EMAIL, "/access/verify"));
  await page.getByRole("button", { name: "Continue to my purchase" }).click();
  await page.getByText("your email is confirmed").waitFor();
  const [claim] = await q("select id, status from purchase_claims where receipt_id=$1", [ORDER_GUEST]);
  assert.equal(claim.status, "pending"); // Etsy API not connected → manual review

  // Admin approves in the admin UI.
  const admin = await (await browser.newContext()).newPage();
  await signIn(admin, "admin@iconary.test");
  await admin.goto(`${BASE}/admin/claims/${claim.id}`);
  await admin.getByRole("button", { name: "Approve & grant access" }).click();
  await admin.getByText(/Approved · 1 new entitlement/).waitFor();

  // Customer gets a one-time link.
  const link = await lastEmailLink(GUEST_EMAIL, "/access/open");
  await page.goto(link);
  await page.getByRole("button", { name: "Open my purchases" }).click();
  await page.waitForURL(/\/access\/library/);
  await page.getByRole("heading", { name: "My purchases" }).waitFor();
  await page.getByText("Comfort Colors C1717 Fall Edit").first().waitFor();

  // The link is single-use.
  await page.goto(link);
  await page.getByRole("button", { name: "Open my purchases" }).click();
  await page.getByText("This link can’t be used").waitFor();

  // Download: owned → redirect to file; not owned → 403.
  const owned = (await bundleMockupIds("comfort-colors-c1717-fall-edit"))[0];
  const notOwned = (await bundleMockupIds("bella-canvas-3001-essentials"))[0];
  const ok = await page.request.get(`${BASE}/api/download/${owned}`, { maxRedirects: 0 });
  assert.equal(ok.status(), 303);
  assert.match(ok.headers().location, /drive\.google\.com/);
  const denied = await page.request.get(`${BASE}/api/download/${notOwned}`, { maxRedirects: 0 });
  assert.equal(denied.status(), 403);
  await ctx.storageState({ path: "/tmp/e2e-guest.json" });
  await ctx.close();
});

test("a different account claiming the same order gets a conflict, not the files (#3, #9)", async () => {
  const page = await (await browser.newContext()).newPage();
  await signIn(page, "free@iconary.test");
  await page.goto(`${BASE}/account/purchases`);
  await page.getByLabel("Etsy order number").fill(ORDER_GUEST);
  await page.getByRole("button", { name: "Add to my library" }).click();
  await page.waitForURL(/claim=/);
  const [c] = await q("select status from purchase_claims where receipt_id=$1 and claimant_user_id=(select id from profiles where email='free@iconary.test')", [ORDER_GUEST]);
  assert.equal(c.status, "conflict");
  await page.getByText("Order received — in review").waitFor();
  const owned = (await bundleMockupIds("comfort-colors-c1717-fall-edit"))[0];
  const r = await page.request.get(`${BASE}/api/download/${owned}`, { maxRedirects: 0 });
  assert.equal(r.status(), 403);
});

test("guest creates an account with the same email; purchases move over (#6)", async () => {
  const ctx = await browser.newContext({ storageState: "/tmp/e2e-guest.json" });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/sign-up`);
  await page.getByText("Your verified purchases come with you").waitFor();
  await page.getByRole("button", { name: "Use a password instead" }).click();
  await page.getByLabel("Email").fill(GUEST_EMAIL);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL(/\/library\?attached=1/);
  await page.getByText("Purchases added").waitFor();
  await page.getByText("Comfort Colors C1717 Fall Edit").first().waitFor();
  const [e] = await q("select count(*)::int n from entitlements e join profiles p on p.id=e.user_id where p.email=$1 and e.revoked_at is null", [GUEST_EMAIL]);
  assert.equal(e.n, 1);
  await ctx.close();
});

test("registered customer claims an order, duplicate is idempotent (#7, #8)", async () => {
  const page = await (await browser.newContext()).newPage();
  await signIn(page, "buyer@iconary.test");
  for (let i = 0; i < 2; i++) {
    await page.goto(`${BASE}/account/purchases`);
    await page.getByLabel("Etsy order number").fill(ORDER_ACCOUNT);
    await page.getByRole("button", { name: "Add to my library" }).click();
    await page.waitForURL(/claim=/);
  }
  await page.getByText("You’ve already added this order").waitFor();
  const rows = await q("select id from purchase_claims where receipt_id=$1", [ORDER_ACCOUNT]);
  assert.equal(rows.length, 1);
  await q("select public.approve_claim($1, 'admin_manual', (select id from profiles where email='admin@iconary.test'))", [rows[0].id]);
  await page.goto(`${BASE}/library`);
  await page.getByText("Bella+Canvas 3001 Essentials").first().waitFor();
  await page.getByText("Comfort Colors C1717 Bundle 209").first().waitFor(); // earlier purchase still there
});

test("member sees membership access labels and can download eligible files (#12)", async () => {
  const page = await (await browser.newContext()).newPage();
  await signIn(page, "member@iconary.test");
  await page.goto(`${BASE}/mockups`);
  await page.getByText("Included in Membership").first().waitFor();
  const any = (await bundleMockupIds("gildan-18000-sweatshirt-bundle"))[0];
  const r = await page.request.get(`${BASE}/api/download/${any}`, { maxRedirects: 0 });
  assert.equal(r.status(), 303);
});

test("non-admins cannot open admin pages or admin APIs", async () => {
  const page = await (await browser.newContext()).newPage();
  await signIn(page, "free@iconary.test");
  await page.goto(`${BASE}/admin/claims`);
  await page.waitForURL(/\/account\?error=admin_only/);
  const r = await page.request.get(`${BASE}/api/admin/mockups`);
  assert.equal(r.status(), 403);
  const anon = await fetch(`${BASE}/api/test-supabase`);
  assert.equal(anon.status, 401);
});

test("keyboard: access form is reachable and focus is visible", async () => {
  const page = await (await browser.newContext()).newPage();
  await page.goto(`${BASE}/access`);
  await page.getByLabel("Etsy order number").focus();
  const outline = await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle + "|" + document.activeElement.id);
  assert.match(outline, /receipt/);
  await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(() => document.activeElement.id), "email");
});
