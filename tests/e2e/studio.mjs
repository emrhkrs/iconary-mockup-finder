// ICONARY Studio end-to-end tests (brief §20 #19–29 + Template Manager).
// Needs: npm run dev + local Supabase seeded with scripts/seed-dev.mjs.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";
import sharp from "sharp";
import JSZip from "jszip";
import { createRequire } from "node:module";

const { chromium, devices } = createRequire(import.meta.url)("playwright");
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const DB_URL = process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const PASSWORD = "iconary-dev-123";

let db, browser, dir;
const q = async (sql, params = []) => (await db.query(sql, params)).rows;

async function makePng(file, { w = 2400, h = 2400, color = "#c2410c", text = "Wild & Free" } = {}) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><circle cx="${w / 2}" cy="${h / 2}" r="${w * 0.42}" fill="${color}"/><text x="${w / 2}" y="${h / 2}" font-size="${w / 8}" font-family="DejaVu Serif" fill="#fff" text-anchor="middle">${text.replace(/&/g, "&amp;")}</text></svg>`;
  await sharp(Buffer.from(svg)).png().toFile(file);
  return file;
}

async function signIn(page, email) {
  await page.goto(`${BASE}/sign-in`);
  await page.getByRole("button", { name: "Use a password instead" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in with password" }).click();
  await page.waitForURL(/\/account/);
}

/** Pixel (RGBA) of the stage canvas at a fraction of its size. */
async function stagePixel(page, fx, fy) {
  return page.evaluate(([fx, fy]) => {
    const c = document.querySelector('[role="application"] canvas');
    const x = Math.floor(c.width * fx), y = Math.floor(c.height * fy);
    return Array.from(c.getContext("2d").getImageData(x, y, 1, 1).data);
  }, [fx, fy]);
}

/** Checksum of the central region of the stage canvas (detects any re-render). */
async function stageChecksum(page) {
  return page.evaluate(() => {
    const c = document.querySelector('[role="application"] canvas');
    const d = c.getContext("2d").getImageData(Math.floor(c.width * 0.25), Math.floor(c.height * 0.2), Math.floor(c.width * 0.5), Math.floor(c.height * 0.5)).data;
    let h = 0;
    for (let i = 0; i < d.length; i += 7) h = (h * 31 + d[i]) >>> 0;
    return h;
  });
}

/** Center of the print area in canvas fractions, from the first template in the editor. */
async function printCenter(page) {
  return page.evaluate(() => {
    const poly = document.querySelector('[role="application"] svg polygon');
    const svg = poly.ownerSVGElement.viewBox.baseVal;
    const pts = poly.getAttribute("points").split(" ").map((p) => p.split(",").map(Number));
    const cx = pts.reduce((s, p) => s + p[0], 0) / 4, cy = pts.reduce((s, p) => s + p[1], 0) / 4;
    return [cx / svg.width, cy / svg.height];
  });
}

async function openEditor(page, email, { upload = true } = {}) {
  if (email) await signIn(page, email);
  await page.goto(`${BASE}/studio/editor`);
  await page.locator('[role="application"] canvas').waitFor({ timeout: 20000 });
  if (upload) {
    await page.locator('input[type=file][aria-label="Upload design"]').setInputFiles(await makePng(path.join(dir, "design.png")));
    await page.waitForFunction(() => document.querySelector('[role="application"] svg [data-handle="rotate"]'), null, { timeout: 20000 });
    await page.waitForTimeout(600);
  }
}

before(async () => {
  db = new pg.Client({ connectionString: DB_URL });
  await db.connect();
  browser = await chromium.launch();
  dir = await mkdtemp(path.join(tmpdir(), "iconary-studio-"));
});
after(async () => { await browser?.close(); await db?.end(); });

test("#19 #23 upload a transparent PNG; it is saved privately and rendered on the fabric", async () => {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await signIn(page, "buyer@iconary.test");
  await page.goto(`${BASE}/studio/editor`);
  await page.locator('[role="application"] canvas').waitFor({ timeout: 20000 });
  await page.waitForTimeout(800);
  const [cx, cy] = await printCenter(page);
  const before = await stagePixel(page, cx, cy);
  await page.locator('input[type=file][aria-label="Upload design"]').setInputFiles(await makePng(path.join(dir, "design.png")));
  await page.getByText("Saved", { exact: true }).waitFor({ timeout: 20000 });
  await page.waitForTimeout(800);
  const after = await stagePixel(page, cx, cy);
  assert.notDeepEqual(after, before, "artwork should change the photo inside the print area");
  // Orange artwork (#c2410c) shows through with fabric light: red channel clearly dominant.
  assert.ok(after[0] > after[2] + 60, `expected orange-ish pixel, got ${after}`);
  const [d] = await q("select has_alpha, storage_path from designs where owner_user_id=(select id from profiles where email='buyer@iconary.test') order by created_at desc limit 1");
  assert.equal(d.has_alpha, true);
  assert.match(d.storage_path, /\.png$/);
  assert.deepEqual(errors, []);
});

test("#20 drag moves the artwork; scale handle resizes; undo restores", async () => {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await openEditor(page, "buyer@iconary.test");
  const stage = page.locator('[role="application"]');
  const box = await stage.boundingBox();
  const [cx, cy] = await printCenter(page);
  const startSize = await page.locator("#scale").inputValue();
  // Drag the artwork 40px to the right: the outline (rotate handle) and the rendered pixels follow.
  const handleX = async () => Number(await page.locator('[data-handle="rotate"]').getAttribute("cx"));
  const x0 = await handleX();
  const sumBefore = await stageChecksum(page);
  await page.mouse.move(box.x + box.width * cx, box.y + box.height * cy);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * cx + 40, box.y + box.height * cy, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(600);
  const x1 = await handleX();
  const svgW = await page.evaluate(() => document.querySelector('[role="application"] svg').viewBox.baseVal.width);
  const movedScreenPx = ((x1 - x0) / svgW) * box.width;
  assert.ok(Math.abs(movedScreenPx - 40) < 4, `artwork should move ~40px, moved ${movedScreenPx}`);
  assert.notEqual(await stageChecksum(page), sumBefore, "render should update after the drag");
  // Resize with a corner handle.
  const handle = page.locator('[data-handle="scale"]').nth(2);
  const hb = await handle.boundingBox();
  await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
  await page.mouse.down();
  await page.mouse.move(hb.x + 60, hb.y + 60, { steps: 6 });
  await page.mouse.up();
  const bigger = Number(await page.locator("#scale").inputValue());
  assert.ok(bigger > Number(startSize), `size should grow (${startSize} → ${bigger})`);
  await page.getByRole("button", { name: "Undo" }).click();
  assert.equal(await page.locator("#scale").inputValue(), startSize);
});

test("#21 replace artwork; #29 invalid files fail gracefully", async () => {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await openEditor(page, "buyer@iconary.test");
  await page.locator('input[type=file][aria-label="Upload design"]').setInputFiles(await makePng(path.join(dir, "second.png"), { color: "#1d4ed8", text: "Second" }));
  await page.getByText(/^second/).waitFor();
  // A non-image file with an image extension.
  const fake = path.join(dir, "fake.png");
  await (await import("node:fs/promises")).writeFile(fake, "not really an image");
  await page.locator('input[type=file][aria-label="Upload design"]').setInputFiles({ name: "fake.png", mimeType: "image/png", buffer: await readFile(fake) });
  await page.getByText("couldn’t be read as an image").waitFor();
  // Server-side validation rejects tiny images even if the browser accepted them.
  const tiny = await sharp({ create: { width: 100, height: 100, channels: 4, background: "#ff0000" } }).png().toBuffer();
  await page.locator('input[type=file][aria-label="Upload design"]').setInputFiles({ name: "tiny.png", mimeType: "image/png", buffer: tiny });
  await page.getByText(/Saved on this device only: .*too small/).waitFor({ timeout: 15000 });
});

test("#24 #25 save a project and reopen it with the same design and position", async () => {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await openEditor(page, "buyer@iconary.test");
  await page.getByText("Saved", { exact: true }).waitFor({ timeout: 20000 });
  await page.locator("#scale").fill("63");
  await page.locator("#scale").dispatchEvent("pointerup");
  await page.getByLabel("Project name").fill("E2E project");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByText("Project saved").waitFor();
  await page.waitForURL(/project=/);
  const id = new URL(page.url()).searchParams.get("project");
  const [p] = await q("select name, placement, design_id from studio_projects where id=$1", [id]);
  assert.equal(p.name, "E2E project");
  assert.equal(Math.round(p.placement.scale * 100), 63);
  assert.ok(p.design_id);
  const page2 = await page.context().newPage();
  await page2.goto(`${BASE}/studio/editor?project=${id}`);
  await page2.waitForFunction(() => document.querySelector('[role="application"] svg [data-handle="rotate"]'), null, { timeout: 20000 });
  assert.equal(await page2.locator("#scale").inputValue(), "63");
  assert.equal(await page2.getByLabel("Project name").inputValue(), "E2E project");
});

test("#26 export an owned mockup at full resolution (JPG)", async () => {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })).newPage();
  await openEditor(page, "buyer@iconary.test");
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 60000 }), page.getByRole("button", { name: "Download JPG" }).click()]);
  const file = await dl.path();
  const meta = await sharp(file).metadata();
  assert.equal(meta.format, "jpeg");
  assert.equal(meta.width, 1600);
  assert.equal(meta.height, 2000);
  assert.match(dl.suggestedFilename(), /\.jpg$/);
  const [{ n }] = await q("select count(*)::int n from studio_exports where user_id=(select id from profiles where email='buyer@iconary.test')");
  assert.ok(n >= 1);
});

test("#27 full-resolution files and exports are refused for mockups the customer doesn’t own", async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await signIn(page, "free@iconary.test");
  const list = await (await page.request.get(`${BASE}/api/studio/templates`)).json();
  const locked = list.templates.find((t) => !t.access);
  assert.ok(locked, "free user should see locked templates");
  const full = await page.request.get(`${BASE}/api/studio/templates/${locked.id}/assets?res=full`);
  assert.equal(full.status(), 403);
  const prev = await page.request.get(`${BASE}/api/studio/templates/${locked.id}/assets?res=preview`);
  assert.equal(prev.status(), 200);
  const exp = await page.request.post(`${BASE}/api/studio/exports`, { data: { templateIds: [locked.id], format: "jpg" } });
  assert.equal(exp.status(), 403);
  // Anonymous visitors can preview but not fetch full resolution.
  const anon = await fetch(`${BASE}/api/studio/templates/${locked.id}/assets?res=full`);
  assert.equal(anon.status, 403);
  // UI: preview only, with a purchase path instead of a download button.
  await page.goto(`${BASE}/studio/editor?template=${locked.id}`);
  await page.locator('input[type=file][aria-label="Upload design"]').setInputFiles(await makePng(path.join(dir, "free.png")));
  await page.getByText("Preview only").first().waitFor();
  assert.equal(await page.getByRole("button", { name: "Download JPG" }).count(), 0);
});

test("#22 #28 preview everywhere and download a batch ZIP (member); free accounts can’t batch", async () => {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })).newPage();
  await openEditor(page, "member@iconary.test");
  await page.getByRole("tab", { name: /All mockups/ }).first().click();
  await page.waitForFunction(() => document.querySelectorAll('main img[alt$="with your design"]').length >= 6, null, { timeout: 90000 });
  const boxes = page.getByRole("checkbox", { name: /^Select / });
  for (let i = 0; i < 3; i++) await boxes.nth(i).check();
  await page.getByText("3 selected").waitFor();
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 120000 }), page.getByRole("button", { name: "Download ZIP" }).click()]);
  const zip = await JSZip.loadAsync(await readFile(await dl.path()));
  const names = Object.keys(zip.files);
  assert.equal(names.length, 3);
  assert.ok(names.every((n) => /^\d\d-.+\.jpg$/.test(n)), names.join(","));

  const free = await (await browser.newContext()).newPage();
  await signIn(free, "buyer@iconary.test");
  const owned = (await (await free.request.get(`${BASE}/api/studio/templates?mine=1`)).json()).templates.slice(0, 2).map((t) => t.id);
  assert.equal(owned.length, 2);
  const r = await free.request.post(`${BASE}/api/studio/exports`, { data: { templateIds: owned, format: "jpg" } });
  assert.equal(r.status(), 402);
});

test("mobile: editor fits the screen and the bottom sheet opens", async () => {
  const page = await (await browser.newContext({ ...devices["iPhone 13"] })).newPage();
  await openEditor(page, "buyer@iconary.test");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);
  await page.getByRole("button", { name: "Position" }).click();
  await page.getByRole("dialog").getByText("Center horizontally").waitFor();
});

test("admin: create a template from a catalog mockup, set the print area and publish", async () => {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
  await signIn(page, "admin@iconary.test");
  const [m] = await q("select m.file_number from mockups m left join studio_templates t on t.mockup_id=m.id where t.id is null and m.file_number like '%.5000b' limit 1");
  await page.goto(`${BASE}/admin/studio`);
  await page.getByLabel("Mockup file number").fill(m.file_number);
  await page.getByRole("button", { name: "Create template" }).click();
  await page.waitForURL(/\/admin\/studio\/[0-9a-f-]{36}$/);
  const id = page.url().split("/").pop();
  await page.getByRole("button", { name: "Use catalog image" }).click();
  await page.getByText(/Photo ready \(\d+×\d+px\)/).waitFor({ timeout: 30000 });
  // Drag the top-left corner of the print area.
  const corner = page.locator('[data-handle="corner-0"]');
  await corner.waitFor();
  const cb = await corner.boundingBox();
  await page.mouse.move(cb.x + cb.width / 2, cb.y + cb.height / 2);
  await page.mouse.down();
  await page.mouse.move(cb.x - 30, cb.y - 20, { steps: 5 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Save & publish" }).click();
  await page.getByText("Published — customers can use this template now").waitFor();
  const [t] = await q("select status, spec, base_path from studio_templates where id=$1", [id]);
  assert.equal(t.status, "published");
  assert.ok(t.base_path);
  assert.ok(t.spec.printArea.quad[0][0] < 0.36, `corner moved: ${JSON.stringify(t.spec.printArea.quad[0])}`);
  const audit = await q("select action from audit_log where target_id=$1", [id]);
  assert.ok(audit.some((a) => a.action === "studio_template.published"));
});
