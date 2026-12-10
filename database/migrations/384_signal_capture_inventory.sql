-- Migration 384: signal capture inventory.
--
-- Running inventory of detected signals captured automatically at audit
-- import time. One row per (campaign_id, signal_code): first/last-seen
-- timestamps, occurrence count, evidence payload (authored narrative or
-- mechanical extraction), and operator action workflow (acted checkbox +
-- optional note + filterable action category).
--
-- Spec: docs/LocalBiz/SIGNAL_CAPTURE_INVENTORY_SPRINT_PLAN.md
--
-- status is system-managed lifecycle only: 'open' (currently detected) vs
-- 'stale' (absent from the latest signal-bearing audit on the campaign).
-- Operator action is orthogonal: acted_at/acted_by/action_category/action_note.
-- VARCHAR + app-level constants throughout — no CHECK enums (drift hazard).

CREATE TABLE IF NOT EXISTS mkt_signal_captures (
  id                    VARCHAR(255) PRIMARY KEY,
  signal_code           VARCHAR(120) NOT NULL,
  campaign_id           VARCHAR(255) NOT NULL REFERENCES mkt_campaigns_list(id) ON DELETE CASCADE,
  audit_id              VARCHAR(255) REFERENCES mkt_audits_list(id),
  business_prospect_id  VARCHAR(255),
  source                VARCHAR(20)  NOT NULL,
  subject_url           TEXT,
  evidence              JSONB,
  context_quality       VARCHAR(20)  NOT NULL DEFAULT 'bare',
  first_seen_at         TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  last_seen_at          TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  last_audit_id         VARCHAR(255) REFERENCES mkt_audits_list(id),
  audit_count           INTEGER NOT NULL DEFAULT 1,
  status                VARCHAR(20)  NOT NULL DEFAULT 'open',
  acted_at              TIMESTAMPTZ(6),
  acted_by              VARCHAR(255),
  action_category       VARCHAR(40),
  action_note           TEXT,
  created_at            TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT uq_signal_capture_campaign_code UNIQUE (campaign_id, signal_code)
);

CREATE INDEX IF NOT EXISTS idx_signal_captures_prospect    ON mkt_signal_captures(business_prospect_id);
CREATE INDEX IF NOT EXISTS idx_signal_captures_code_status ON mkt_signal_captures(signal_code, status);
CREATE INDEX IF NOT EXISTS idx_signal_captures_status_seen ON mkt_signal_captures(status, last_seen_at);
CREATE INDEX IF NOT EXISTS idx_signal_captures_action_cat  ON mkt_signal_captures(action_category) WHERE action_category IS NOT NULL;

COMMENT ON TABLE mkt_signal_captures IS
  'Running inventory of detected audit signals. Captured automatically at audit import; operator action workflow via acted_at/action_category/action_note. Spec: docs/LocalBiz/SIGNAL_CAPTURE_INVENTORY_SPRINT_PLAN.md';

COMMENT ON COLUMN mkt_signal_captures.source IS
  'model_emitted = analyst declared the code in detected_signals[]; derived = mechanical extraction gap-fill (capture-only union lane, triage unchanged)';
COMMENT ON COLUMN mkt_signal_captures.subject_url IS
  'The actual URL that triggered the signal, tracking-params stripped (raw preserved in evidence). Null for non-URL-bound signals.';
COMMENT ON COLUMN mkt_signal_captures.context_quality IS
  'authored = model wrote narrative+evidence; mechanical = collector extraction only; bare = code only';
COMMENT ON COLUMN mkt_signal_captures.status IS
  'System lifecycle: open = detected in latest audit; stale = absent from latest signal-bearing audit. Never operator-set.';
COMMENT ON COLUMN mkt_signal_captures.action_category IS
  'Operator action taxonomy (filterable): outreach_sent | pitch_material | fix_in_progress | fix_verified | monitoring | not_actionable | other';
