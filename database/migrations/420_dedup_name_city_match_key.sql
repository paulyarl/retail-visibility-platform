-- Migration 420: name_city dedup match key
-- Spec: docs/LocalBiz/PROVING_GROUND_CAMPAIGN_SPEC.md §4.9
--
-- The cleanup surface gained a third duplicate-group match key —
-- name_city (normalized business_name / name_variants × city) — so a thin
-- twin carrying a placeholder address and no phone still groups with its
-- richer sibling (observed 2026-12-14: Global Grace Grocery seeded twice).
-- The app code shipped before this constraint was widened, so every
-- name_city verdict write — including the name_city inference inside
-- resolveDuplicates on a phone-keyed resolve — died on
-- chk_mpdv_match_key (Postgres 23514).
--
-- Idempotent (DROP IF EXISTS + ADD).

BEGIN;

ALTER TABLE mkt_prospect_dedup_verdicts
  DROP CONSTRAINT IF EXISTS chk_mpdv_match_key;

ALTER TABLE mkt_prospect_dedup_verdicts
  ADD CONSTRAINT chk_mpdv_match_key
  CHECK (match_key IN ('phone', 'address_city', 'name_city'));

COMMIT;
