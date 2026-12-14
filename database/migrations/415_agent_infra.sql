-- 415: partner agent infrastructure (AGENCY_ENGAGEMENT_SPEC §AI-3.1)
-- ai_generation_log = audit/eval record of every generation
-- review_queue     = human-approval gate for generated comms

CREATE TABLE IF NOT EXISTS ai_generation_log (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent            TEXT NOT NULL,              -- partner_onboarding | partner_content | ...
  organization_id  TEXT REFERENCES organizations_list(id) ON DELETE SET NULL,
  prompt_key       TEXT NOT NULL,              -- registry key, e.g. 'partner_content/asset'
  prompt_version   TEXT NOT NULL,              -- registry version, e.g. 'v1'
  input_hash       TEXT NOT NULL,              -- sha256 of the rendered input (context stripped)
  model            TEXT,
  output           TEXT,
  attempts         INT NOT NULL DEFAULT 1,
  review_status    TEXT NOT NULL DEFAULT 'pending'
                   CHECK (review_status IN ('pending','approved','rejected','skipped','fallback')),
  review_queue_id  UUID,
  scores_json      JSONB,                      -- eval scores (tone etc.) — monthly eval writes here
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ai_generation_log_agent_idx
  ON ai_generation_log (agent, created_at DESC);
CREATE INDEX IF NOT EXISTS ai_generation_log_org_idx
  ON ai_generation_log (organization_id, created_at DESC);

CREATE TABLE IF NOT EXISTS review_queue (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  item_type       TEXT NOT NULL,             -- 'partner_comms' today; generic shape for future gates
  agent           TEXT NOT NULL,
  organization_id TEXT REFERENCES organizations_list(id) ON DELETE SET NULL,
  payload_json    JSONB NOT NULL,            -- { promptKey, output, context_snapshot }
  status          TEXT NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending','approved','rejected')),
  reviewed_by     TEXT,
  reviewed_at     TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS review_queue_status_idx
  ON review_queue (status, created_at DESC);
CREATE INDEX IF NOT EXISTS review_queue_org_idx
  ON review_queue (organization_id, created_at DESC);
