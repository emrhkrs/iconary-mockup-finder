# Phase report — Phases 0–3 (+ membership core of Phase 4, preview-everywhere/ZIP of Phase 5)

Branch: `claude/iconary-2-platform`. Nothing has been deployed or applied to production.

## Status by phase

| Phase | Status |
|---|---|
| 0 Audit & architecture | **Done** — `01-AUDIT`, `02-COMPETITOR-RESEARCH` (with verification limits), `03-ARCHITECTURE` |
| 1 Website | **Done** — homepage, Explore (server-side search/filters/pagination), mockup & bundle pages, pricing, help, auth, account |
| 2 Etsy purchase access | **Done** — guest + account claims, admin review, mapping, entitlements, libraries, guest→account |
| 3 Studio MVP | **Done** — see "Studio" below. |
| 4 Membership | **Core done** — plans (admin-editable), manual activation/renewal/suspend/correct, calendar-month math, access rules, expiry reminders (cron, idempotent), feature-flagged external checkout. Not done: payment-provider integration (only the interface is documented). |
| 5 Bulk generator | **Partly done** — upload once → preview on every template → select → ZIP (browser-rendered, sequential, cancelable, plan limits). Not done: server-side render queue for very large batches, multi-design batches, color-variant matrix. |
| 6 Advanced | Not started |

## Studio (Phase 3)

- **Renderer** (`lib/studio/render.ts`): pure TypeScript, runs in a Web Worker. Perspective (homography) into the print area, fold displacement from the photo's luminance, fabric shading/highlights, ink opacity, optional occlusion mask. On a flat, evenly lit surface the output equals the artwork pixel-for-pixel (unit-tested), so text and colors are never altered.
- **Customer editor** (`/studio/editor`): upload (drag-and-drop or file picker), drag / corner-resize / rotate handle / pinch on touch, center, fit, straighten, reset, undo/redo, keyboard nudges, print-area guide, JPG/PNG at full resolution or 2000px, save/reopen projects, "My designs". Position is normalized to the print area and shared by templates in the same placement group, with per-mockup overrides.
- **All mockups view**: the same design rendered on every Studio-ready template; select results; ZIP download (Studio Pro) with ordered filenames.
- **Access**: anyone can preview published templates at ~1000px; full-resolution base images are only issued (10-minute signed URLs) to viewers entitled to that mockup — this is the export gate. Batch size and project limits come from plan features. Designs are uploaded straight to private storage, then decoded and re-encoded server-side (PNG/JPG/WebP, 200–8000px, 25 MB).
- **Template Manager** (`/admin/studio`): create a template from a file number, upload the original photo (direct-to-storage) or import the catalog image, drag the four print-area corners, tune shading/highlights/folds/ink with a live sample, optional mask upload, placement group, presets, publish/unpublish (audited).
- Known limits: masks are made outside the app (no brush tool yet); SVG artwork isn't accepted yet; very large batches run in the browser one by one (on low-memory devices exports are capped at 2000px).

## Verified behavior

| Suite | Result | Covers |
|---|---|---|
| DB integration (`npm run test:db`) | 32/32 | Brief §20 #1–18 against real SQL + RLS: claims, conflicts, idempotency, multi-item orders, refunds, unmapped listings, guest attach, membership activation/expiry/renewal/suspension, lifetime, reminder dedupe, period math (month-end, leap year, DST), RLS denials |
| Unit (`npm test`) | 41/41 | Etsy parsing + auto-verification policy, tokens, search aliases, timezone conversion, Studio geometry/renderer (artwork fidelity, clipping, masks, shading) |
| E2E Studio (`tests/e2e/studio.mjs`) | 9/9 | Brief §20 #19–29: PNG upload saved privately, realistic render, drag/resize/undo, replace, invalid files, save/reopen project, full-res JPG export (1600×2000), locked templates refused (403) for free users and visitors, preview-everywhere + 3-file ZIP for members, batch refused for free accounts (402), mobile layout, admin template create/publish. Also passed against the production build. |
| E2E browser (`tests/e2e/run.mjs`) | 9/9 | Guest PDF-link flow end-to-end incl. admin approval in UI and single-use links, conflict, guest→account, account claims, member access, admin protection, keyboard focus, mobile overflow |
| Mutation check | Breaking membership expiry in SQL fails 3 tests | Tests are meaningful |
| `next build` | Passes | 55 routes |
| Migrations | Apply cleanly, re-run idempotently, rollback tested (keeps original `mockups` data) | |

Not covered here (manual QA on staging): Safari/WebKit and Edge, real iOS/Android devices, slow-network throttling, screen reader pass. 

## Required environment (Vercel)

`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SITE_URL`, `APP_SECRET` (`openssl rand -hex 32`), `CRON_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM`; transitional `ADMIN_PASSWORD` + `LEGACY_ADMIN_PASSWORD_ENABLED=true`; optional `ETSY_API_KEYSTRING`, `ETSY_SHARED_SECRET`, `ETSY_SHOP_ID`. See `.env.example`.

Supabase dashboard: Auth → URL configuration: site URL + `https://iconarymockup.com/auth/callback`; Auth → SMTP: Resend (production email for sign-in links).

## Deployment checklist (needs owner go-ahead)

1. `supabase db dump --schema-only` of production → confirm `mockups` columns match `20261101000000_baseline`.
2. Create a staging Supabase project with a data copy; `supabase db push`; run `npm run test:db` against it.
3. Vercel preview → staging; walk through the E2E flows.
4. Apply migrations to production (additive). Note: enables RLS on `mockups` and hides `drive_link` from the public anon key.
5. Deploy. Sign up with your email, then run: `update profiles set role='admin' where email='you@…';`
6. Map Etsy bundle listings in Admin → Etsy listing map (single-mockup listings were backfilled automatically from `mockups.etsy_listing_id`), and create bundles.
7. Update Etsy PDFs to link `https://iconarymockup.com/access?bundle=<slug>`.
8. Set `LEGACY_ADMIN_PASSWORD_ENABLED=false` once admins use accounts.

## Known gaps / decisions for the owner

- **Etsy policy:** `etsy_membership_checkout` flag is OFF. Only enable after confirming Etsy allows time-limited access listings.
- **Google Drive links** still deliver files (now only after an entitlement check, logged). Anyone a customer forwards a link to keeps it. Recommended next: upload masters to the private `masters` bucket (`mockups.master_path`); the download route already prefers it.
- **Legal pages** (Terms, Privacy, License) are placeholders marked "Draft" — text must come from you.
- **Logo:** a text wordmark is used until the original logo file is supplied (`components/site/header.tsx`).
- **Prices** are not shown until set in Admin → Settings & plans.
- **Lifetime feature allowances** default to library rights + basic Studio; adjust `lifetime_features` to match the original promise.
- **Legacy tech debt:** `app/admin/manage/page.tsx` has 13 pre-existing lint errors (components created during render); left untouched to preserve the working tool.
- **Competitor research:** five of six sites were unreachable from the sandbox; see the verification table.

## Next (recommended order)

1. Staging deployment + owner walkthrough of claims/admin.
2. Create the first real Studio templates from original (clean) mockup photos in Admin → Studio templates; start with one garment/view group, then use presets.
3. Masters migration from Drive to private storage.
4. Phase 5 bulk generator; payment-provider integration when a compliant processor is chosen.
