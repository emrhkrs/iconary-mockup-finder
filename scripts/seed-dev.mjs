// LOCAL DEVELOPMENT ONLY. Seeds a realistic catalog + test accounts into the local Supabase stack.
// Refuses to run against anything that isn't localhost.
//   node scripts/seed-dev.mjs
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import pg from "pg";
import sharp from "sharp";

const env = Object.fromEntries(
  readFileSync(new URL("../.env.local", import.meta.url), "utf8")
    .split("\n").filter((l) => l && !l.startsWith("#") && l.includes("="))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)])
);
const url = env.NEXT_PUBLIC_SUPABASE_URL;
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(url)) throw new Error("seed-dev only runs against local Supabase");
const DB_URL = process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

const COLORS = {
  c1717: [["Ivory", "#EDE6D3"], ["Pepper", "#4C4A47"], ["Moss", "#6F7151"], ["Espresso", "#4B3A31"], ["Blue Jean", "#6B7D93"],
          ["Orchid", "#C9B6CF"], ["Butter", "#F1DFA2"], ["Bay", "#B7C2B1"], ["Crimson", "#8E3B3F"], ["White", "#F5F4F0"]],
  "3001": [["White", "#F6F6F4"], ["Black", "#1F1F1F"], ["Heather Dust", "#E6DCCD"], ["Athletic Heather", "#B9B9B7"], ["Natural", "#EFE8DA"]],
  "18000": [["Sand", "#D9C9AE"], ["Black", "#222222"], ["Sport Grey", "#A9A9A9"], ["Light Pink", "#EFC9CF"], ["Forest", "#2F4A3A"]],
  "5000b": [["White", "#F7F7F5"], ["Light Pink", "#F1CBD1"], ["Light Blue", "#BCD3E6"]],
};
const PRODUCT = { c1717: "T-Shirt", "3001": "T-Shirt", "18000": "Sweatshirt", "5000b": "Baby Tee" };
const BRAND = { c1717: "Comfort Colors", "3001": "Bella Canvas", "18000": "Gildan", "5000b": "Gildan" };
const VIEWS = ["Front View", "Back View", "Flat Lay", "Front View", "Close Up"];
const MODELS = ["Woman", "Man", "Woman", "No Model", "Couple"];
const SEASONS = ["All Season", "Fall", "Summer", "Christmas", "Spring", "All Season"];
const SCENES = { "Flat Lay": "flat_lay", "Front View": "lifestyle", "Back View": "lifestyle", "Close Up": "lifestyle" };
const BACKDROPS = [["#EDE7DD", "#D8CFC1"], ["#E4E7E1", "#C9CFC4"], ["#EFE4DA", "#D9C3B3"], ["#E6E2DC", "#CFC8BD"]];

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const c = (s) => Math.max(0, Math.min(255, Math.round(((n >> s) & 255) * f)));
  return `#${[16, 8, 0].map((s) => c(s).toString(16).padStart(2, "0")).join("")}`;
}

function shirtSvg(color, view, product, i) {
  const [bg1, bg2] = BACKDROPS[i % BACKDROPS.length];
  const sleeve = product === "Sweatshirt"
    ? "M250 260 L120 330 L95 690 L165 700 L210 420"
    : "M250 260 L130 330 L105 470 L190 490 L215 400";
  const sleeveR = product === "Sweatshirt"
    ? "M550 260 L680 330 L705 690 L635 700 L590 420"
    : "M550 260 L670 330 L695 470 L610 490 L585 400";
  const neck = view === "Back View" ? "M335 238 Q400 262 465 238" : "M330 236 Q400 300 470 236";
  const flat = view === "Flat Lay";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 1000" width="800" height="1000">
<defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${bg1}"/><stop offset="1" stop-color="${bg2}"/></linearGradient>
<linearGradient id="fab" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${shade(color, 1.06)}"/><stop offset=".55" stop-color="${color}"/><stop offset="1" stop-color="${shade(color, 0.86)}"/></linearGradient>
<radialGradient id="sh" cx=".5" cy=".95" r=".6"><stop offset="0" stop-color="#000" stop-opacity=".18"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient></defs>
<rect width="800" height="1000" fill="url(#bg)"/>
${flat ? "" : `<ellipse cx="400" cy="900" rx="300" ry="40" fill="url(#sh)"/>`}
<g transform="${flat ? "rotate(-4 400 500)" : ""}">
<path d="${sleeve} Z" fill="url(#fab)" stroke="${shade(color, 0.8)}" stroke-width="2"/>
<path d="${sleeveR} Z" fill="url(#fab)" stroke="${shade(color, 0.8)}" stroke-width="2"/>
<path d="M250 260 L330 232 Q400 270 470 232 L550 260 L585 400 L585 ${product === "Sweatshirt" ? 820 : 840} Q400 860 215 ${product === "Sweatshirt" ? 820 : 840} L215 400 Z" fill="url(#fab)" stroke="${shade(color, 0.8)}" stroke-width="2"/>
<path d="${neck}" fill="none" stroke="${shade(color, 0.78)}" stroke-width="10" stroke-linecap="round"/>
<path d="M300 560 Q340 600 330 700" stroke="${shade(color, 0.9)}" stroke-width="6" fill="none" opacity=".5"/>
<path d="M500 520 Q470 620 495 720" stroke="${shade(color, 0.9)}" stroke-width="6" fill="none" opacity=".45"/>
</g></svg>`;
}

async function main() {
  const admin = createClient(url, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const db = new pg.Client({ connectionString: DB_URL });
  await db.connect();
  mkdirSync(new URL("../public/dev-seed/", import.meta.url), { recursive: true });

  await db.query("truncate public.studio_exports, public.studio_projects, public.designs, public.studio_templates restart identity cascade");
  await db.query("truncate public.bundle_items, public.etsy_listings, public.entitlements, public.purchase_claims, public.etsy_receipt_items, public.etsy_receipts, public.guest_magic_links, public.guest_access_grants, public.membership_grants, public.membership_events, public.notification_log, public.analytics_events, public.audit_log restart identity cascade");
  await db.query("delete from public.bundles");
  await db.query("delete from public.mockups");

  let i = 0;
  const ids = {};
  for (const [code, colors] of Object.entries(COLORS)) {
    ids[code] = [];
    for (const [cname, hex] of colors) {
      for (let v = 0; v < 4; v++) {
        i++;
        const view = VIEWS[(i + v) % VIEWS.length];
        const product = PRODUCT[code];
        const season = SEASONS[(i * 7 + v) % SEASONS.length];
        const model = view === "Flat Lay" ? "No Model" : MODELS[(i + v) % MODELS.length];
        const fileNumber = `${cname.toLowerCase().replace(/\s+/g, "")}${v + 1}.${code}`;
        const file = `${fileNumber.replace(/\./g, "-")}.svg`;
        writeFileSync(new URL(`../public/dev-seed/${file}`, import.meta.url), shirtSvg(hex, view, product, i));
        const title = [BRAND[code], cname, model !== "No Model" ? model : "", season !== "All Season" ? season : "", view, product, "Mockup"].filter(Boolean).join(" ");
        const r = await db.query(
          `insert into public.mockups (file_number, title, product_type, brand, color, model_type, view, season, collection, style_tags,
             etsy_listing_id, preview_image, drive_link, scene_type, orientation)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'portrait') returning id`,
          [fileNumber, title, product, BRAND[code], cname, model, view, season, `${BRAND[code]} ${code.toUpperCase()}`,
           [product, BRAND[code], cname, view, season].join(", ").toLowerCase(),
           String(4100000000 + i), `/dev-seed/${file}`, `https://drive.google.com/file/d/DEV-${fileNumber}/view`, SCENES[view] ?? "lifestyle"]
        );
        ids[code].push(Number(r.rows[0].id));
      }
    }
  }

  const bundles = [
    ["comfort-colors-c1717-bundle-209", "Comfort Colors C1717 Bundle 209", "c1717", ids.c1717.slice(0, 12), "Lifestyle", "3800000209"],
    ["comfort-colors-c1717-fall-edit", "Comfort Colors C1717 Fall Edit", "c1717", ids.c1717.slice(12, 24), "Seasonal", "3800000210"],
    ["bella-canvas-3001-essentials", "Bella+Canvas 3001 Essentials", "3001", ids["3001"].slice(0, 10), "Lifestyle", "3800000301"],
    ["gildan-18000-sweatshirt-bundle", "Gildan 18000 Sweatshirt Bundle", "18000", ids["18000"].slice(0, 10), "Seasonal", "3800000180"],
    ["gildan-5000b-baby-tee-bundle", "Gildan 5000B Baby Tee Bundle", "5000b", ids["5000b"], "Kids", "3800000500"],
  ];
  const bundleIds = {};
  for (const [slug, title, code, items, category, listing] of bundles) {
    const r = await db.query(
      `insert into public.bundles (slug, title, description, cover_image, garment_model_id, category, listed_item_count, studio_compatible)
       values ($1,$2,$3,$4,(select id from garment_models where code=$5),$6,$7,false) returning id`,
      [slug, title, `${items.length} ${title.replace(/ Bundle.*| Essentials| Fall Edit/, "")} mockups: front, back and flat lay views across popular colors.`,
       (await db.query("select preview_image from mockups where id=$1", [items[0]])).rows[0].preview_image, code, category, items.length]
    );
    const bid = Number(r.rows[0].id);
    bundleIds[slug] = bid;
    for (const [pos, m] of items.entries()) await db.query("insert into bundle_items (bundle_id, mockup_id, position) values ($1,$2,$3)", [bid, m, pos]);
    await db.query("insert into etsy_listings (listing_id, title, url, product_kind, bundle_id) values ($1,$2,$3,'bundle',$4)",
      [listing, title, `https://www.etsy.com/listing/${listing}`, bid]);
  }
  await db.query("insert into etsy_listings (listing_id, title, product_kind) values ('3899999999', 'Lifetime Whole Shop Access', 'whole_shop_lifetime')");
  await db.query(`insert into public.etsy_listings (listing_id, title, url, product_kind, mockup_id)
                  select etsy_listing_id, title, 'https://www.etsy.com/listing/' || etsy_listing_id, 'mockup', id from mockups on conflict do nothing`);
  await db.query(`update site_settings set value = $1 where key = 'public.featured_bundle_slugs'`,
    [JSON.stringify(bundles.slice(0, 4).map((b) => b[0]))]);

  // Test accounts (password: iconary-dev-123)
  const { data: list } = await admin.auth.admin.listUsers();
  for (const u of list.users) await admin.auth.admin.deleteUser(u.id);
  const mk = async (email) => (await admin.auth.admin.createUser({ email, password: "iconary-dev-123", email_confirm: true })).data.user.id;
  const adminId = await mk("admin@iconary.test");
  await db.query("update profiles set role='admin', display_name='ICONARY Admin' where id=$1", [adminId]);
  const buyer = await mk("buyer@iconary.test");
  const member = await mk("member@iconary.test");
  await mk("free@iconary.test");

  // buyer owns bundle 209 via an approved Etsy claim
  await db.query("insert into etsy_receipts (receipt_id, source, status, is_paid) values ('3456789012','manual','paid',true)");
  await db.query("insert into etsy_receipt_items (receipt_id, listing_id, title) values ('3456789012','3800000209','Comfort Colors C1717 Bundle 209')");
  const c = await db.query("insert into purchase_claims (receipt_id, claimant_user_id, status, email_verified_at, submitted_at) values ('3456789012',$1,'pending',now(),now()) returning id", [buyer]);
  await db.query("select public.approve_claim($1,'admin_manual',$2)", [c.rows[0].id, adminId]);
  // a pending guest claim for the admin queue
  await db.query("insert into purchase_claims (receipt_id, guest_email, status, email_verified_at, submitted_at, bundle_hint, verification_detail) values ('3456789099','guest@example.com','pending',now(),now(),'comfort-colors-c1717-fall-edit','{\"decision\":\"api_unavailable\"}')");
  // member has an active monthly membership
  await db.query("select public.activate_membership($1, (select id from membership_plans where slug='monthly'), $2, 'activate', now() - interval '3 days', 'etsy', 'ETSY-ORDER-1001')", [member, adminId]);

  // Studio templates: rasterize the seed photos and define a chest print area (rotated for flat lays).
  const { data: tm } = await admin.from("mockups").select("id, file_number, view, preview_image").or("file_number.like.%.c1717,file_number.like.%.3001,file_number.like.%.18000").in("view", ["Front View", "Back View", "Flat Lay"]);
  let templates = 0;
  for (const m of tm ?? []) {
    const svg = readFileSync(new URL(`../public${m.preview_image}`, import.meta.url));
    const full = await sharp(svg, { density: 288 }).resize(1600, 2000).flatten({ background: "#ffffff" }).jpeg({ quality: 90 }).toBuffer();
    const preview = await sharp(full).resize(1000).jpeg({ quality: 86 }).toBuffer();
    const sweat = m.file_number.endsWith(".18000");
    let quad = [[290, 330], [510, 330], [510, sweat ? 580 : 600], [290, sweat ? 580 : 600]];
    if (m.view === "Flat Lay") {
      const a = (-4 * Math.PI) / 180, cx = 400, cy = 500;
      quad = quad.map(([x, y]) => [cx + (x - cx) * Math.cos(a) - (y - cy) * Math.sin(a), cy + (x - cx) * Math.sin(a) + (y - cy) * Math.cos(a)]);
    }
    const code = m.file_number.split(".").pop();
    const group = `${code}-${m.view === "Back View" ? "back" : "front"}`;
    const spec = { version: 1, base: { width: 1600, height: 2000 }, printArea: { quad: quad.map(([x, y]) => [x / 800, y / 1000]) },
      shading: { strength: 0.9, highlights: 0.35 }, displacement: { strength: 5 }, inkOpacity: 0.96, placementGroup: group, hasMask: false };
    const r = await db.query("insert into studio_templates (mockup_id, status, spec, placement_group) values ($1,'draft',$2,$3) returning id", [m.id, spec, group]);
    const id = r.rows[0].id;
    await admin.storage.from("templates").upload(`${id}/base.jpg`, full, { contentType: "image/jpeg", upsert: true });
    await admin.storage.from("templates").upload(`${id}/preview.jpg`, preview, { contentType: "image/jpeg", upsert: true });
    await db.query("update studio_templates set base_path=$2, preview_path=$3, status='published' where id=$1", [id, `${id}/base.jpg`, `${id}/preview.jpg`]);
    templates++;
  }

  console.log(`Seeded ${templates} Studio templates.`);
  console.log(`Seeded ${i} mockups, ${bundles.length} bundles. Accounts: admin@ buyer@ member@ free@iconary.test / iconary-dev-123`);
  await db.end();
}

main().catch((e) => { console.error(e); process.exit(1); });
