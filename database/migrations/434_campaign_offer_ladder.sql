-- 434: operator offer-ladder preference on business campaigns.
-- Shape: { priority: string[], excluded: string[], updated_by?: string|null, updated_at?: string }
-- Consumed by offer-registry effectivePriority (postcard + packet generation).
ALTER TABLE mkt_campaigns_list
  ADD COLUMN IF NOT EXISTS offer_ladder jsonb;

COMMENT ON COLUMN mkt_campaigns_list.offer_ladder IS
  'Operator offer-ladder preference: priority order + excluded offer ids for the postcard/packet offer resolver.';
