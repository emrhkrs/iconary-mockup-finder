# ICONARY — Phase 0 Repository Audit

Audited: 2026-11-01, branch `main` @ `f41f860` ("Reorder batch add entry fields").

## 1. What exists

| Area | Files | Notes |
|---|---|---|
| Framework | `package.json` | Next.js **16.2.6**, React 19.2, Tailwind v4, TypeScript (strict), `@supabase/supabase-js` only. No test framework. |
| Public site | `app/page.tsx` (509 lines, client component) | "Mockup Finder": downloads **every** mockup row to the browser, filters/sorts client-side, shows a "Open Drive" button per mockup. |
| Public API | `app/api/mockups/route.ts` | `SELECT *` from `mockups` with the **service-role key**, returns all rows incl. `drive_link`. |
| Admin hub | `app/admin/page.tsx` | Links to Auto Fill, Manage, Batch Add. |
| Admin: Auto Fill | `app/admin/autofill/page.tsx` + `app/api/admin/etsy-autofill/route.ts` | Paste an Etsy listing URL → server fetches the public listing page HTML, reads `og:title`/`og:image`, infers brand/color/view/season. |
| Admin: Manage | `app/admin/manage/page.tsx` (1,733 lines) | Quick add with presets, "duplicate last entry", file-number inference, search (server, 300-row cap), edit, hard delete. |
| Admin: Batch Add | `app/admin/batch-add/page.tsx` (1,095 lines) | Fixed batch settings + fast per-entry save. |
| Admin APIs | `app/api/admin/mockups/route.ts`, `app/api/admin/options/route.ts` | CRUD + distinct option lists. Auth = shared `ADMIN_PASSWORD` sent in JSON body / `x-admin-password` header. |
| Diagnostics | `app/api/test-supabase/route.ts` | Public; returns row count. |
| Stray file | `app/api/admin/autofill/page.tsx` | An older copy of the Auto Fill page living under `/api/...`. It renders as a page at `/api/admin/autofill`. Dead code. |
| Supabase clients | `lib/supabaseAdmin.ts`, `lib/supabaseClient.ts` | Anon client is never imported. |

**Not present** (despite being mentioned in the brief): `/admin/bundles`, any bundle table usage, migrations, RLS policies, authentication, customer accounts, Etsy Open API (OAuth) integration, tests, CI.

## 2. Database (inferred — no migrations in repo, no credentials in this environment)

Only one table is referenced: **`mockups`**

| Column | Type (inferred) | Notes |
|---|---|---|
| `id` | bigint / identity | Treated as number in UI |
| `file_number` | text | App-enforced uniqueness. Suffix encodes garment: `.c1717`, `.3001`, `.5000`, `.5000b`; prefix encodes color (e.g. `ivory12.c1717`). |
| `title`, `product_type`, `brand`, `color`, `model_type`, `view`, `season`, `collection`, `style_tags` | text | Normalized by server helpers, but historical rows may differ. |
| `etsy_listing_id` | text | App-enforced uniqueness → **one Etsy listing per individual mockup**. |
| `preview_image` | text | External URL (often Etsy CDN `og:image`). |
| `drive_link` | text | Google Drive link to the full-resolution file. |
| `created_at` | timestamptz | |

The production schema, RLS status and any other tables (e.g. a bundle table created by hand) **must be confirmed** with `supabase db dump --schema-only` before migrations are applied. The new migrations are written defensively (`if not exists`, additive `alter table … add column if not exists`) so they also work if extra columns exist.

## 3. Features worth keeping

- Admin data-entry ergonomics: file-number inference, presets, "duplicate last entry", batch mode. These are fast for daily operations and are **kept in place**; only their auth layer changes.
- Etsy URL → listing ID parser and metadata inference.
- Normalization helpers (brand/product/view/season).
- Search aliases (e.g. "cc" → Comfort Colors).

## 4. Security problems (ranked)

| # | Severity | Problem | Fix in this branch |
|---|---|---|---|
| S1 | **Critical** | `GET /api/mockups` is public and returns `drive_link` for every mockup → the entire paid catalog is downloadable by anyone, without purchase. | Public catalog API no longer returns `drive_link`; downloads go through `/api/download/[id]`, which checks entitlements server-side. |
| S2 | **Critical (unverified)** | If RLS is disabled on `mockups`, the public anon key (shipped to every browser via `NEXT_PUBLIC_SUPABASE_ANON_KEY`) can read `drive_link` straight from Supabase REST. | Migration enables RLS on `mockups`, adds a read-only policy for active rows, and revokes column `drive_link` from `anon`/`authenticated`. Service role (server) is unaffected. |
| S3 | High | Admin auth is a single shared password, compared with `!==` (not constant-time), sent in request bodies, no rate limiting, no audit trail, no per-person accountability. | Supabase Auth + `profiles.role = 'admin'`; every admin API checks the session. The shared password still works during transition (`LEGACY_ADMIN_PASSWORD_ENABLED`), with constant-time comparison and audit logging. |
| S4 | Medium | Admin "delete" is a hard `DELETE`. Deleting a mockup that customers bought would silently remove their purchase. | New default is **archive** (`status = 'archived'`). Archived mockups stay accessible to people who bought them. Hard delete remains possible for admins only when no entitlement references the row. |
| S5 | Medium | `/api/test-supabase` is public and leaks row counts/error messages. | Restricted to admins. |
| S6 | Low | Error responses echo raw Supabase error messages to the client. | New code returns generic messages, logs details server-side. |
| S7 | Low | Etsy autofill fetches arbitrary admin-supplied URLs server-side (SSRF surface, admin-only). | Restricted to `etsy.com` hosts. |
| S8 | Info | Google Drive links are permanent, unrevocable URLs. Anyone a customer forwards a link to has the file forever. | Out of scope for code alone — see migration plan (§7 of ARCHITECTURE): move masters to private Supabase Storage with short-lived signed URLs. Interim: links are only revealed to entitled users at download time. |

## 5. Technical debt

- `app/page.tsx` downloads the full table to every visitor → will not scale to tens of thousands of rows; no server pagination, no image optimization (`<img>` direct from Etsy CDN).
- Duplicated helpers (`normalize`, `inferColor`, `extractEtsyListingId`, `generateTitle`…) copy-pasted across 5 files with slight drift.
- `any` in `mapMockup`; inconsistent error shapes.
- Admin options endpoint scans up to 10,000 rows on every load.
- Metadata says "Generated by create next app"; README is boilerplate.
- No tests, no lint in CI.

## 6. Environment / deployment

- Vercel (inferred). Required env today: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (unused), `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_PASSWORD`.
- No credentials were available in this session; all work was verified against a **local Supabase stack** (Postgres 17 + GoTrue + PostgREST + Storage via `supabase start`), never against production.
