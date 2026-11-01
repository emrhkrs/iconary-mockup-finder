# ICONARY 2.0 — Architecture

## 1. Principles

1. **Entitlements are data, not flags.** Access = union of grants, each with a source, a scope, a validity window, and an audit trail. No `isPremium` boolean.
2. **One authority.** Access decisions run in Postgres functions (`can_access_mockup`, `has_active_membership`, …), called by the server via the service role. RLS protects user-owned rows from direct client access. The browser never decides.
3. **Additive migrations only.** Nothing is dropped or rewritten. Existing `mockups.id`, `file_number`, `etsy_listing_id`, `drive_link` stay as-is.
4. **Purchases outlive memberships.** Membership grants expire; purchase and lifetime entitlements do not, and archiving a mockup never removes it from people who bought it.

## 2. Stack decisions

| Concern | Choice | Why |
|---|---|---|
| App | Next.js 16 App Router (existing) | Keep. `proxy.ts` refreshes Supabase sessions. |
| Auth | Supabase Auth, email magic link + optional password | Already in the stack; no new vendor. `@supabase/ssr` for cookie sessions. |
| DB | Supabase Postgres + RLS | Existing. |
| Files | Supabase Storage, private buckets (`designs`, `templates`, `masters`) with signed URLs | Replaces permanent Drive links over time. |
| Email | `EmailProvider` interface → Resend (HTTP) in prod, `log` provider in dev (writes to `notification_log`) | One small dependency-free fetch call. |
| Scheduled jobs | Vercel Cron → `GET /api/cron/memberships` (bearer `CRON_SECRET`) | No extra infrastructure. Idempotent via unique `dedupe_key`. |
| Rendering | Pure-TypeScript CPU renderer (homography + displacement + luminance shading + occlusion mask) | Same code runs in a browser Web Worker and in Node. Deterministic → unit-testable. No GPU or native dependency. |
| Tests | Vitest (unit + DB integration against local Supabase), Playwright (E2E) | |

## 3. Data model

```
auth.users ─1:1─ profiles(role: customer|admin)
mockups (existing) ── garment_models ── garment_colors
   │  + status(active|archived), is_membership_eligible, is_lifetime_eligible,
   │    studio_status(none|draft|published|download_only), scene_type, orientation
bundles ──< bundle_items >── mockups        (manual items + rule-based auto items)
etsy_listings(listing_id → bundle | mockup | whole_shop_lifetime | membership_plan)
etsy_receipts ──< etsy_receipt_items
purchase_claims (receipt, claimant user | guest email, status, decision audit)
   └─< purchase_claim_items (line item → mapped product, grant status)
guest_access_grants (token_hash, verified email, expiry, converted_user_id)
entitlements (owner: user | guest grant; scope: bundle | mockup | whole_shop_lifetime;
              source: etsy_claim | admin | migration; starts_at, ends_at?, revoked_at)
membership_plans ──< membership_grants (user, period start/end, status, payment ref)
membership_events, notification_log(dedupe_key unique), audit_log
studio_templates(mockup_id, spec jsonb v1, status), template_presets
designs, studio_projects, studio_exports, favorites
feature_flags, site_settings, integration_credentials, rate_limits, analytics_events
```

Migrations live in `supabase/migrations/` and are applied in order. See each file header.

### Rule bundles
A bundle has optional `auto_rule` (e.g. `{"garment_model":"c1717","collection":"Fall"}`). A trigger on `mockups` inserts/updates adds matching mockups to `bundle_items` with `source='rule'`. Manual items (`source='manual'`) are never removed by rules. **Etsy bundles that were sold as a fixed set should not have an `auto_rule`** — the buyer bought what was listed.

## 4. Effective access (single definition)

`can_access_mockup(user, mockup)` is true when **any** holds:

| Grant | Condition | Survives archive? | Survives membership expiry? |
|---|---|---|---|
| Mockup purchase | active `entitlements` row, scope `mockup` | yes | yes |
| Bundle purchase | active `entitlements` row, scope `bundle`, mockup ∈ bundle | yes | yes |
| Lifetime Whole Shop | active `whole_shop_lifetime` entitlement AND `mockup.is_lifetime_eligible` AND mockup active | no (catalog right) | yes |
| Membership | `membership_grants` row with `starts_at ≤ now < ends_at`, status active, AND `mockup.is_membership_eligible` AND mockup active | no | **no** |

Guests use the same function keyed by `guest_access_grants.id`, restricted to entitlements on that grant (never lifetime/membership).

Feature allowances (Studio Pro, batch size, project limits) come from `membership_plans.features` jsonb of the active grant, and from `site_settings.free_tier_limits` otherwise. Lifetime customers get Studio *basic* plus whatever `site_settings.lifetime_features` defines (configurable, because the lifetime promise was about the library).

## 5. Access matrix

| Capability | Visitor | Etsy guest | Free account | Member | Lifetime | Admin |
|---|---|---|---|---|---|---|
| Browse catalog, previews, bundle pages | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Download purchased files | – | own grant only | own | own | own | all |
| Download membership-eligible files | – | – | – | ✓ while active | ✓ (lifetime-eligible) | all |
| Studio basic (single editor) | demo template only, watermarked | purchased templates | purchased templates | eligible templates | lifetime-eligible templates | all |
| Studio Pro (bulk, large batches) | – | – | – | ✓ | per `lifetime_features` | ✓ |
| Saved projects | – | – | limit (setting) | plan limit | per setting | – |
| Claim Etsy order | ✓ (as guest) | ✓ | ✓ | ✓ | ✓ | – |
| Admin area | – | – | – | – | – | ✓ |

## 6. Etsy purchase verification

**Order number alone never grants access.** Ownership requires *proof of control of the buyer's email* plus a *receipt that matches it*, or an admin decision.

```
Guest:  /access?bundle=<slug>
  1. Enter Etsy order number + the email used on Etsy.
  2. Always respond "Check your inbox" (no enumeration signal). Rate-limited per IP + per order.
  3. Email contains a one-time verification link (token hashed in DB, 30-min expiry).
  4. Click → email verified → claim submitted:
       a. Etsy API configured? fetch receipt (transactions_r).
          paid ∧ not refunded ∧ buyer_email == verified email → APPROVED automatically
          receipt found but email missing/mismatch → PENDING (manual review)
          receipt not found → PENDING (old orders, manual)
       b. API not configured → PENDING
  5. Approved → entitlements created for each mapped line item on a guest grant;
     httpOnly cookie holds a random 256-bit token (only its SHA-256 is stored). 30-day expiry,
     revocable, renewable by re-verifying email.

Account: Dashboard → My purchases → Add Etsy order
  Same, but email = account email (already verified by Supabase Auth).
  If the Etsy email differs, the claim goes to manual review with a note.

Conflicts: an order already approved for another owner → status CONFLICT, admin decides.
           Same owner, same order → idempotent (returns existing claim).
Line items: each item maps via etsy_listings. Unknown listing → item "unmapped",
            claim waits for admin mapping; approved items are granted immediately.
Membership-package listings never auto-activate; admin activates (feature flag
            `etsy_membership_checkout` gates even showing such links).
Guest → account: on sign-in, grants whose verified email equals the account email
            attach automatically; a guest cookie can also attach its grant explicitly.
```

Etsy Open API v3: OAuth 2 (PKCE) by the shop owner once in Admin → Settings → Etsy, scope `transactions_r listings_r`; refresh token stored in `integration_credentials` (service-role only). Calls: `getShopReceipt`. `buyer_email` is **not assumed** to be present.

## 7. Asset delivery and the Google Drive migration

Interim (this branch): `/api/download/[mockupId]` checks `can_access_mockup` server-side then redirects to the Drive link; the catalog API never exposes `drive_link`. Every download is logged.

Target: move masters into a private `masters` bucket keyed by `file_number`; the download route issues a 60-second signed URL. Migration is incremental (`mockups.master_path` filled as files are uploaded; route prefers it, falls back to Drive). Then restrict Drive folder sharing.

## 8. Membership

- Plans (`membership_plans`): name, description, `duration_unit` (month|day|year), `duration_count`, display price, `features` jsonb, `external_checkout_url`, `checkout_enabled`. All editable in admin; the frontend reads them.
- **Period math** in Postgres: `membership_period_end(start, unit, count, tz)` = `((start at time zone tz) + count*unit) at time zone tz`. Postgres clamps month ends (Jan 31 + 1 month → Feb 28/29) and keeps the wall-clock time across DST. Business timezone in `site_settings.business_timezone` (default `UTC`). Example: activation 2026-11-10 14:00 UTC + 1 month → 2026-12-10 14:00 UTC.
- **Renewal policy** (`site_settings.renewal_policy`): `extend_from_current_end` (default; new grant starts at the later of now and the current end — no lost days) or `start_now`.
- Each activation/renewal is a new `membership_grants` row + `membership_events` entry with the actor.
- Notifications: cron computes due reminders (`7,3,1` days before, configurable) and on-expiry; `dedupe_key = 'membership:<grant>:<type>'` is unique → never sent twice. No auto-renew wording anywhere.
- Payment provider abstraction (`lib/payments/provider.ts`): `createCheckout`, `handleWebhook`, `cancel` — only a `manual` provider exists; no fake confirmations.

## 9. Studio rendering

Template spec v1 (`studio_templates.spec`):
```json
{ "version": 1,
  "base": { "width": 3000, "height": 3750 },
  "printArea": { "quad": [[x,y],[x,y],[x,y],[x,y]] },     // normalized 0..1, TL TR BR BL
  "shading": { "strength": 0.85, "highlights": 0.35 },   // luminance-based fabric light
  "displacement": { "strength": 6 },                     // px at full res, from fabric luminance
  "maskPath": "templates/<id>/mask.png",                 // optional occlusion (hands, hair)
  "placementGroup": "c1717-front" }                      // shared placement across templates
```
Pipeline (per output pixel inside the quad): inverse homography → displacement offset from blurred base luminance gradient → bilinear sample of artwork → multiply by fabric shading factor (base luminance relative to the garment's mean, clamped) → add highlights → multiply alpha by mask → composite over base. Artwork pixels are never redrawn; only light/geometry are applied.

Design placement is stored **normalized to the print area** (`{x, y, scale, rotation}`), so the same placement re-applies across templates in the same `placementGroup`.

Live preview renders at ~900 px in a Web Worker; export renders at full resolution. Full-resolution base images are only issued (signed URL) to users entitled to that template — the export restriction is enforced at asset delivery. Batches > `site_settings.client_batch_limit` render sequentially with one canvas reused; ZIP is streamed.

Templates that can't be rendered convincingly stay `download_only`.

## 10. Security controls

- Admin: `profiles.role='admin'` checked in `requireAdmin()` on every admin route + RLS `is_admin()`; legacy shared password accepted only while `LEGACY_ADMIN_PASSWORD_ENABLED=true`, compared in constant time, audited.
- Rate limits (`rate_limit_hit(key, max, window)`) on claim, guest verification, login-adjacent endpoints.
- Audit log for every admin mutation and every entitlement change.
- Uploads: PNG/JPEG/WebP only, magic-byte check, max 25 MB, max 8000 px edge, re-encoded server-side never trusted; SVG disabled until sanitization is added.
- Secrets server-only; `NEXT_PUBLIC_*` limited to Supabase URL + anon key.

## 11. Migration plan & rollback

| Step | Action | Rollback |
|---|---|---|
| 0 | `supabase db dump` production schema + data backup; confirm `mockups` columns | — |
| 1 | Apply migrations to a **staging** Supabase project with a data copy; run `npm run test:db` | Drop staging |
| 2 | Deploy app to a Vercel preview pointed at staging; run E2E | — |
| 3 | Apply migrations to production (all additive) | `supabase/rollback/*.sql` drops only **new** objects and restores `mockups` grants/RLS; existing columns and rows untouched |
| 4 | Promote to production with `LEGACY_ADMIN_PASSWORD_ENABLED=true` | Redeploy previous Vercel build (instant) |
| 5 | Create admin user, set role, then disable the legacy password | Re-enable flag |

The only behavior-changing step for existing data is enabling RLS on `mockups` + revoking `drive_link` from anon. Rollback restores both.

## 12. Testing strategy

- **Unit** (Vitest): renderer math, homography, placement normalization, Etsy parsing, token hashing, entitlement labels.
- **DB integration** (Vitest against local Supabase): every scenario in brief §20 #1–18 run against real SQL functions and RLS, with real auth users.
- **E2E** (Playwright): guest claim → approval → download; account claim; membership lock/unlock; Studio upload/position/export; Chromium desktop + mobile emulation (iPhone/Pixel), keyboard navigation.
- WebKit/Edge/real-device runs are listed as manual QA for staging (not available in this sandbox).
