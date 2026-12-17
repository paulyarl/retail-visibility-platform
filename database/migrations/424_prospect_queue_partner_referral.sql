-- 424: add 'partner_referral' to mkt_prospect_queue.source_kind CHECK.
--
-- Partner attribution (GTM Prospect Dashboard spec §10 decision #9). Keeps the
-- CHECK in sync with the app-layer enum (MarketingProspectQueueService
-- .ProspectSourceKind + web ProspectSourceKind + prospectQueueAddSchema).
--
-- See docs/LocalBiz/GTM_PROSPECT_DASHBOARD_SPEC.md §2.3 / §12.
-- Idempotent (DROP CONSTRAINT IF EXISTS before ADD).

BEGIN;

ALTER TABLE mkt_prospect_queue
  DROP CONSTRAINT IF EXISTS chk_prospect_queue_source_kind;
ALTER TABLE mkt_prospect_queue
  ADD CONSTRAINT chk_prospect_queue_source_kind
  CHECK (source_kind IN (
    'category_analysis', 'city_category_audit', 'scan_unmatched', 'manual',
    'intelligence_seek', 'directory_lead_gen', 'category_identification',
    'public_suggestion', 'gold_standard_candidate', 'owner_submission',
    'partner_referral'
  ));

COMMIT;
