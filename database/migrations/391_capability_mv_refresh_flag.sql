-- =============================================================
-- 391 — event-driven refresh flag for mv_tenant_effective_capabilities
--
-- The MV refreshes every 10 min via pg_cron (migration 339). On the Nano
-- compute tier (work_mem ~2MB) each REFRESH CONCURRENTLY spills ~107MB of
-- temp files — ~15GB/day of disk IO, ~96% of the database's lifetime
-- temp_bytes, and the direct cause of the 2026-12-10 Disk IO Budget
-- depletion warning.
--
-- This migration replaces cadence-driven refresh with event-driven refresh:
--
--   1. mv_refresh_flags — a one-row-per-view dirty-flag table.
--   2. flag_capability_mv_refresh() — a trigger function that marks the
--      flag dirty whenever any MV source table is written.
--   3. Triggers on every table the MV reads:
--      - catalog/feature tables (tenant_feature_purchases,
--        tenant_feature_overrides_list, tier_features_list,
--        capability_features_list, features_list, capability_type_list,
--        subscription_tiers_list): FOR EACH STATEMENT — writes are rare
--        and this also catches the copied-down-tier-bag migrations
--        (e.g. 389) that previously needed a manual refresh note.
--      - tenants / organizations_list: FOR EACH ROW column-guarded
--        (UPDATE OF subscription_tier/subscription_status/organization_id)
--        so routine tenant writes never fire it. INSERT always flags —
--        a new tenant's capability rows must appear.
--   4. The existing pg_cron job drops to hourly as a backstop — the
--      app-side `capability-mv-refresh` job sweeps the flag every 60s,
--      so real changes propagate in about a minute (better than the old
--      10-min cadence) while steady-state IO goes to ~zero.
--
-- The sweep that consumes the flag lives in
-- apps/api/src/jobs/capability-mv-refresh.ts (JobRegistry).
--
-- Idempotent: IF NOT EXISTS / DROP TRIGGER IF EXISTS / guarded cron.
-- Apply: cd apps/api && doppler run --config <env> -- node scripts/apply-sql-file.cjs ../../database/migrations/391_capability_mv_refresh_flag.sql
-- =============================================================

BEGIN;

-- 1. Dirty-flag table --------------------------------------------

CREATE TABLE IF NOT EXISTS mv_refresh_flags (
  view_name          text PRIMARY KEY,
  dirty              boolean NOT NULL DEFAULT false,
  requested_at       timestamptz NOT NULL DEFAULT now(),
  last_refreshed_at  timestamptz
);

INSERT INTO mv_refresh_flags (view_name)
VALUES ('mv_tenant_effective_capabilities')
ON CONFLICT (view_name) DO NOTHING;

-- 2. Flag function ------------------------------------------------
-- Works for both FOR EACH STATEMENT and FOR EACH ROW triggers; ignores
-- OLD/NEW entirely.

CREATE OR REPLACE FUNCTION flag_capability_mv_refresh()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  INSERT INTO mv_refresh_flags (view_name, dirty, requested_at)
  VALUES ('mv_tenant_effective_capabilities', true, now())
  ON CONFLICT (view_name) DO UPDATE
    SET dirty = true, requested_at = now();
  RETURN NULL;
END;
$$;

-- 3a. Catalog/feature tables — statement-level, all write ops ------

DROP TRIGGER IF EXISTS trg_capmv_dirty_tfp ON tenant_feature_purchases;
CREATE TRIGGER trg_capmv_dirty_tfp
  AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON tenant_feature_purchases
  FOR EACH STATEMENT EXECUTE FUNCTION flag_capability_mv_refresh();

DROP TRIGGER IF EXISTS trg_capmv_dirty_tfo ON tenant_feature_overrides_list;
CREATE TRIGGER trg_capmv_dirty_tfo
  AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON tenant_feature_overrides_list
  FOR EACH STATEMENT EXECUTE FUNCTION flag_capability_mv_refresh();

DROP TRIGGER IF EXISTS trg_capmv_dirty_tfl ON tier_features_list;
CREATE TRIGGER trg_capmv_dirty_tfl
  AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON tier_features_list
  FOR EACH STATEMENT EXECUTE FUNCTION flag_capability_mv_refresh();

DROP TRIGGER IF EXISTS trg_capmv_dirty_cfl ON capability_features_list;
CREATE TRIGGER trg_capmv_dirty_cfl
  AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON capability_features_list
  FOR EACH STATEMENT EXECUTE FUNCTION flag_capability_mv_refresh();

DROP TRIGGER IF EXISTS trg_capmv_dirty_fl ON features_list;
CREATE TRIGGER trg_capmv_dirty_fl
  AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON features_list
  FOR EACH STATEMENT EXECUTE FUNCTION flag_capability_mv_refresh();

DROP TRIGGER IF EXISTS trg_capmv_dirty_ctl ON capability_type_list;
CREATE TRIGGER trg_capmv_dirty_ctl
  AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON capability_type_list
  FOR EACH STATEMENT EXECUTE FUNCTION flag_capability_mv_refresh();

DROP TRIGGER IF EXISTS trg_capmv_dirty_stl ON subscription_tiers_list;
CREATE TRIGGER trg_capmv_dirty_stl
  AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON subscription_tiers_list
  FOR EACH STATEMENT EXECUTE FUNCTION flag_capability_mv_refresh();

-- 3b. tenants / organizations_list — row-level, column-guarded -----
-- UPDATE OF fires only when a capability-relevant column is in the SET
-- list, so routine tenant writes (names, settings, timestamps) never flag.

DROP TRIGGER IF EXISTS trg_capmv_dirty_tenants_i ON tenants;
CREATE TRIGGER trg_capmv_dirty_tenants_i
  AFTER INSERT ON tenants
  FOR EACH ROW EXECUTE FUNCTION flag_capability_mv_refresh();

DROP TRIGGER IF EXISTS trg_capmv_dirty_tenants_u ON tenants;
CREATE TRIGGER trg_capmv_dirty_tenants_u
  AFTER UPDATE OF subscription_tier, subscription_status, organization_id, trial_ends_at ON tenants
  FOR EACH ROW EXECUTE FUNCTION flag_capability_mv_refresh();

DROP TRIGGER IF EXISTS trg_capmv_dirty_tenants_t ON tenants;
CREATE TRIGGER trg_capmv_dirty_tenants_t
  AFTER TRUNCATE ON tenants
  FOR EACH STATEMENT EXECUTE FUNCTION flag_capability_mv_refresh();

DROP TRIGGER IF EXISTS trg_capmv_dirty_orgs_i ON organizations_list;
CREATE TRIGGER trg_capmv_dirty_orgs_i
  AFTER INSERT ON organizations_list
  FOR EACH ROW EXECUTE FUNCTION flag_capability_mv_refresh();

DROP TRIGGER IF EXISTS trg_capmv_dirty_orgs_u ON organizations_list;
CREATE TRIGGER trg_capmv_dirty_orgs_u
  AFTER UPDATE OF subscription_tier, subscription_status ON organizations_list
  FOR EACH ROW EXECUTE FUNCTION flag_capability_mv_refresh();

DROP TRIGGER IF EXISTS trg_capmv_dirty_orgs_t ON organizations_list;
CREATE TRIGGER trg_capmv_dirty_orgs_t
  AFTER TRUNCATE ON organizations_list
  FOR EACH STATEMENT EXECUTE FUNCTION flag_capability_mv_refresh();

-- 4. Backstop cron: */10 -> hourly ---------------------------------
-- The app's capability-mv-refresh job (60s sweep) provides real-time
-- propagation; pg_cron stays as the safety net when the app is down.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.alter_job(job_id := jobid, schedule := '7 * * * *')
    FROM cron.job
    WHERE jobname = 'refresh-mv_tenant_effective_capabilities';
  END IF;
END $$;

COMMIT;

-- Verification:
--   SELECT tgname, tgrelid::regclass FROM pg_trigger WHERE tgname LIKE 'trg_capmv%' ORDER BY 2, 1;
--   SELECT * FROM mv_refresh_flags;
--   SELECT jobid, schedule FROM cron.job WHERE jobname = 'refresh-mv_tenant_effective_capabilities';
-- Trigger smoke test (fires the statement trigger, sets flag dirty):
--   UPDATE tier_features_list SET is_enabled = is_enabled;
--   SELECT dirty FROM mv_refresh_flags WHERE view_name = 'mv_tenant_effective_capabilities';  -- expect t
