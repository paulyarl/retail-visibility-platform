-- 423: mkt_inbound_touches — manual inbound-touch capture for GTM prospects.
--
-- mkt_outreach_log.campaign_id is NOT NULL, so pre-campaign inbound replies
-- (email/SMS/form responses logged by an operator) cannot live there. This
-- table is queue-anchored (prospect_id -> mkt_prospect_queue.id) and covers
-- both pre- and post-campaign inbound. External webhook ingestion is out of
-- scope; rows are created via POST /api/admin/marketing-ops/prospects/:id/inbound-touches.
--
-- See docs/LocalBiz/GTM_PROSPECT_DASHBOARD_SPEC.md §2.3.
-- Idempotent (CREATE TABLE IF NOT EXISTS / CREATE INDEX IF NOT EXISTS).

BEGIN;

CREATE TABLE IF NOT EXISTS mkt_inbound_touches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  prospect_id VARCHAR(255) NOT NULL REFERENCES mkt_prospect_queue(id) ON DELETE CASCADE,
  seed_id VARCHAR(60),
  campaign_id VARCHAR(255),
  channel VARCHAR(20) NOT NULL
    CHECK (channel IN ('phone','email','sms','form','website','social','whatsapp','messenger','other')),
  outcome VARCHAR(40) NOT NULL
    CHECK (outcome IN ('interested','not_interested','question','callback_requested','opt_out','spam','other')),
  contact_name VARCHAR(200),
  contact_email VARCHAR(255),
  contact_phone VARCHAR(40),
  message TEXT,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  logged_by VARCHAR(255) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mit_prospect_occurred ON mkt_inbound_touches (prospect_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_mit_occurred ON mkt_inbound_touches (occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_mit_seed ON mkt_inbound_touches (seed_id);

COMMIT;
