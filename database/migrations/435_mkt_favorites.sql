-- 435: mkt_favorites — shared operator shortlist of seeds + business campaigns.
--
-- Operators star a directory_presence_seeds row or a business-scope
-- mkt_campaigns_list row; the Favorites selector on the marketing-ops
-- Filter Review page loads the favorited record with open-seed /
-- open-campaign actions. One shared list (not per-operator) — created_by
-- records who starred it for audit only.
--
-- label is a denormalized display snapshot taken at favorite time so the
-- selector still renders something readable if the entity is later deleted
-- (list resolution falls back to it when the live row is gone).
--
-- Idempotent (CREATE TABLE IF NOT EXISTS / CREATE INDEX IF NOT EXISTS).

BEGIN;

CREATE TABLE IF NOT EXISTS mkt_favorites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type VARCHAR(20) NOT NULL
    CHECK (entity_type IN ('seed','campaign')),
  entity_id VARCHAR(255) NOT NULL,
  label VARCHAR(255),
  created_by VARCHAR(255),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_mkt_favorites_entity ON mkt_favorites (entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_mkt_favorites_type ON mkt_favorites (entity_type);

COMMIT;
