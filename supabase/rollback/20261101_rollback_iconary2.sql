-- ROLLBACK for ICONARY 2.0 migrations 20261101000100 … 20261101000500.
-- Removes ONLY objects those migrations created. Existing `mockups` columns and rows are untouched.
-- New columns added to `mockups` are kept by default (harmless, nullable/defaulted); uncomment the
-- block at the end to remove them too.
-- WARNING: this deletes data created in the new tables (claims, entitlements, memberships, projects).
-- Export them first:  supabase db dump --data-only -t 'public.entitlements' ... > backup.sql
begin;

-- Restore pre-migration access to mockups (RLS off, default grants).
drop policy if exists mockups_public_read on public.mockups;
alter table public.mockups disable row level security;
grant select, insert, update, delete on public.mockups to anon, authenticated;

drop trigger if exists mockups_bundle_rules on public.mockups;
drop trigger if exists mockups_infer_garment on public.mockups;
drop trigger if exists mockups_touch on public.mockups;
drop trigger if exists on_auth_user_created on auth.users;

drop table if exists
  public.studio_render_jobs, public.studio_exports, public.studio_projects, public.designs,
  public.studio_templates, public.template_presets,
  public.notification_log, public.membership_events, public.membership_grants,
  public.entitlements, public.guest_magic_links, public.purchase_claims, public.guest_access_grants,
  public.etsy_receipt_items, public.etsy_receipts, public.etsy_listings, public.membership_plans,
  public.favorites, public.bundle_items, public.bundles,
  public.analytics_events, public.rate_limits, public.integration_credentials,
  public.site_settings, public.feature_flags, public.audit_log, public.profiles
  cascade;

drop function if exists
  public.my_feature_allowances(), public.my_mockup_access(bigint),
  public.feature_allowances(uuid, uuid), public.mockup_access_reasons(bigint[], uuid, uuid),
  public.accessible_mockup_ids(uuid, uuid),
  public.bundle_access_reason(bigint, uuid, uuid), public.can_access_mockup(bigint, uuid, uuid),
  public.mockup_access_reason(bigint, uuid, uuid), public.has_lifetime(uuid, uuid),
  public.sync_studio_status(), public.due_membership_notifications(timestamptz),
  public.activate_membership(uuid, bigint, uuid, text, timestamptz, text, text, timestamptz, text, int),
  public.membership_current_end(uuid), public.has_active_membership(uuid, timestamptz),
  public.business_timezone(), public.membership_period_end(timestamptz, text, int, text),
  public.attach_guest_grants_for_user(uuid), public.attach_guest_grant(uuid, uuid),
  public.approve_claim(uuid, text, uuid, text), public.ensure_guest_grant(text, int),
  public.grant_claim_items(uuid, uuid), public.rate_limit_hit(text, int, int),
  public.mockups_apply_bundle_rules(), public.refresh_rule_bundle(bigint),
  public.mockup_matches_rule(public.mockups, jsonb), public.mockups_infer_garment(),
  public.touch_updated_at(), public.catalog_facets(), public.is_admin(uuid), public.handle_new_user()
  cascade;

-- Storage buckets ('designs', 'templates', 'masters') are NOT removed here: Supabase forbids direct
-- deletion from storage tables. Empty and delete them in the dashboard (Storage) if desired.

-- Optional: remove the new mockups columns (keeps all original columns/data).
-- alter table public.mockups
--   drop column if exists garment_model_id, drop column if exists status,
--   drop column if exists is_membership_eligible, drop column if exists is_lifetime_eligible,
--   drop column if exists studio_status, drop column if exists scene_type,
--   drop column if exists orientation, drop column if exists search_text, drop column if exists master_path, drop column if exists updated_at;
-- drop table if exists public.garment_colors, public.garment_models cascade;

commit;
