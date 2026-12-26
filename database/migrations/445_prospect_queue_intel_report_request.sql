-- Migration 445: mkt_prospect_queue source_kind — + 'intel_report_request',
-- repair 'search_batch' drift.
--
-- 'intel_report_request' — the any-business intel report request ledger
-- (ANY_BUSINESS_INTEL_REPORT_SPEC §4/G1): a queue row IS "this business
-- asked for / was nominated for the free business intel report".
-- business_snapshot carries identity (+ tenant_id for tenant subjects);
-- seed_id pre-links seed subjects; POST /prospect-queue/:id/create-campaign
-- is the promote-to-triad action.
--
-- 'search_batch' — constraint repair: seo-demand-admin.ts
-- (POST /api/admin/seo-demand/signals/queue) and the zod add-schema have
-- carried this source since before 424, but no migration ever added it to
-- the CHECK — seo-demand queue clicks currently 500 on it (enum-drift
-- discipline: diff the live constraint).
--
-- Notable events are best handled as attribute edits on the queue row
-- (verification JSON, note) — the source_kind itself stays the marker of
-- what the row is FOR.

BEGIN;

ALTER TABLE mkt_prospect_queue
  DROP CONSTRAINT IF EXISTS chk_prospect_queue_source_kind;
ALTER TABLE mkt_prospect_queue
  ADD CONSTRAINT chk_prospect_queue_source_kind
  CHECK (source_kind IN (
    'category_analysis', 'city_category_audit', 'scan_unmatched', 'manual',
    'intelligence_seek', 'directory_lead_gen', 'category_identification',
    'public_suggestion', 'gold_standard_candidate', 'owner_submission',
    'partner_referral', 'search_batch', 'intel_report_request'
  ));

COMMIT;
