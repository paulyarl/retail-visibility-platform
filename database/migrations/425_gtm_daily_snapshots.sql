-- 425: mkt_gtm_daily_snapshots — daily GTM prospect funnel snapshot.
--
-- Written by the gtm-daily-snapshot job (daily at 02:00 UTC) via
-- GtmDashboardService.snapshotDaily(). Backs the trend charts on the GTM
-- Prospect Dashboard (docs/LocalBiz/GTM_PROSPECT_DASHBOARD_SPEC.md §6).
-- snapshot_date is the UTC date (now() AT TIME ZONE 'UTC')::date.
--
-- Idempotent (CREATE TABLE IF NOT EXISTS / CREATE INDEX IF NOT EXISTS).

BEGIN;

CREATE TABLE IF NOT EXISTS mkt_gtm_daily_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  snapshot_date DATE NOT NULL UNIQUE,
  total_prospects INT NOT NULL,
  by_status JSONB NOT NULL,
  by_source_kind JSONB NOT NULL,
  outbound_touches INT NOT NULL,
  inbound_touches INT NOT NULL,
  claims_pending INT NOT NULL,
  claims_approved INT NOT NULL,
  claims_rejected INT NOT NULL,
  claims_withdrawn INT NOT NULL,
  claim_cohort JSONB,
  total_views BIGINT NOT NULL,
  unique_sessions INT NOT NULL,
  ctr_percent NUMERIC(5,2),
  qr_scans INT NOT NULL,
  active_campaigns INT NOT NULL,
  paid_subscriptions INT NOT NULL,
  mrr_cents BIGINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mgds_snapshot_date ON mkt_gtm_daily_snapshots (snapshot_date DESC);

COMMIT;
