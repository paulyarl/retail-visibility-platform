-- 441 — suggestion chain tag
-- An operator-set pointer from a pending suggestion to an existing seed.
-- Consumed at approve time: the new seed gets a 'distinct_chain' verdict
-- against the target and joins its chain group via linkFromVerdict — the
-- same gesture the seed-detail "Attach to chain" flow performs, applied
-- before the invite ever fires.
ALTER TABLE directory_presence_suggestions
  ADD COLUMN IF NOT EXISTS link_to_seed_id TEXT;

CREATE INDEX IF NOT EXISTS idx_directory_presence_suggestions_link_to_seed
  ON directory_presence_suggestions (link_to_seed_id)
  WHERE link_to_seed_id IS NOT NULL;
