-- 397 — remove storefront_opt_disabled from directory_presence leaf bag (D5
-- fulfillment prerequisite, MERCHANT_COMMUNICATION_PIVOT_EXECUTION_PLAN §0.9).
--
-- WHY: storefront_opt_disabled in dp's leaf bag vetoes the decoupled
-- storefront_layouts / storefront_gallery / storefront_hours / storefront_maps
-- modules — every resolver reads it via fallbackFeatures
-- (StorefrontLayoutResolver.ts:22 + siblings; web CapabilityResolutionService.ts:2443).
-- tenant_feature_overrides_list is add-only (granted=false rows are ignored in
-- effectiveCapabilityMerge.ts), so NO grant set can activate those modules on a
-- dp tenant while this row exists — Get Established's design grants dead-end.
--
-- VERIFIED ZERO-BEHAVIORAL-CHANGE for plain dp tenants:
--   * directory_presence is the ONLY tier carrying storefront_opt_disabled and
--     carries ZERO positive storefront_opt_* / storefront_layouts_* /
--     storefront_gallery_* / storefront_hours_* / storefront_maps_* keys —
--     removing the veto leaves all four modules off anyway (no keys → off).
--   * checkCapabilityEngagement still blocks storefront-module purchases on dp
--     (zero engagement keys, isOpenMarketTier=false for gateway tiers) — the
--     commercial boundary holds; only the grant path unlocks.
--
-- After this lands, Get Established fulfillment = ~4
-- tenant_feature_overrides_list granted=true rows (e.g.
-- storefront_layouts_flexible — flexibles auto-expand to all keys in the cap
-- type via overrideFlexibleExpansion).
--
-- Idempotent. Apply via:
--   cd apps/api && doppler run --config <env> -- node scripts/apply-sql-file.cjs ../../database/migrations/397_remove_dp_storefront_opt_disabled.sql

BEGIN;

-- Pre-flight: assert the zero-behavioral-change precondition still holds
-- (dp has no positive keys in the modules vetoed via the opt_disabled
-- fallback — layouts/gallery/hours/maps/qr/opt). *_disabled rows are vetoes,
-- not positive keys, and are excluded. If any positive keys exist, STOP —
-- the removal is no longer behavior-neutral.
-- NOTE: prd carries only storefront_opt_disabled as an active veto; local
-- dev bags may carry stale active _disabled rows — this guard counts only
-- POSITIVE keys, so stale veto rows do not false-trip it.
DO $$
DECLARE
  positive_count int;
BEGIN
  SELECT count(*) INTO positive_count
  FROM tier_features_list tfl
  JOIN subscription_tiers_list stl ON stl.id = tfl.tier_id
  WHERE stl.tier_key = 'directory_presence'
    AND tfl.is_enabled = true
    AND tfl.feature_key ~ '^storefront_(layouts|gallery|hours|maps|opt|qr)_'
    AND tfl.feature_key !~ '_disabled$';

  IF positive_count > 0 THEN
    RAISE EXCEPTION
      '397 precondition failed: directory_presence carries % positive storefront_* keys — veto removal is no longer behavior-neutral',
      positive_count;
  END IF;
END $$;

DELETE FROM tier_features_list tfl
USING subscription_tiers_list stl
WHERE stl.id = tfl.tier_id
  AND stl.tier_key = 'directory_presence'
  AND tfl.feature_key = 'storefront_opt_disabled'
  AND tfl.is_enabled = true;

COMMIT;
