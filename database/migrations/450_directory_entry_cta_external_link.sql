-- 450: Directory entry — optional storefront CTA + relaxed external-link gate
--
-- Two changes, one feature: the hero "Visit Storefront" CTA on claimed
-- directory entries becomes a merchant-controlled option, and the
-- directory_entry_external_link capability moves into the
-- directory_presence gateway bag so every tier can aim the CTA (and the
-- existing card/link surfaces) at the merchant's own website.
--
--   1. tenant_directory_entry_settings — two columns:
--        cta_display      — hero CTA on/off (default ON: current behavior)
--        cta_destination  — 'storefront' (default) | 'website'
--      Resolved in DirectoryEntryOptionsResolver: 'website' only takes when
--      the tier allows external links AND the merchant picked it.
--
--   2. tier_features_list — directory_entry_external_link is_enabled = true
--      on every tier row that carries it. The whatsapp precedent (D5): the
--      flip lands on directory_presence's bag and every tier inherits via
--      the one-hop closure — flipping all rows keeps own-row readers and
--      chain_directory_presence's mirror copy in lockstep.
--
-- Idempotent — safe to re-run.
--
-- After running:
--   cd apps/api && doppler run --config <env> -- node scripts/dump-tier-contract.cjs
--   node apps/api/scripts/sync-fixture-modules.cjs

BEGIN;

-- =============================================================
-- 1. Merchant preference columns
-- =============================================================
ALTER TABLE tenant_directory_entry_settings
  ADD COLUMN IF NOT EXISTS cta_display BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS cta_destination VARCHAR(20) DEFAULT 'storefront';

-- =============================================================
-- 2. Relax the external-link tier gate (gateway chrome)
-- =============================================================
UPDATE tier_features_list tfl
SET is_enabled = true, updated_at = NOW()
FROM subscription_tiers_list st
WHERE tfl.tier_id = st.id
  AND tfl.feature_key = 'directory_entry_external_link'
  AND tfl.is_enabled IS DISTINCT FROM true;

COMMIT;
