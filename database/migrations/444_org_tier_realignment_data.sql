-- 444: Org tier realignment — tier data
--
-- Spec: docs/ORG_PACKAGE_REALIGNMENT_SPEC.md (§3a/§3b) + docs/SPRINT_HOLIDAY_ORG.md (C2/C3)
--
-- Three data fixes that make the graded chain ladder real:
--
--   1. chain_enterprise is_active = true — it was seeded inactive_legacy, which
--      made "Get Chain Gold" unreachable in every is_active-filtered path
--      (validateOrganizationLimits' `?? Infinity`, requirePropagationTier's
--      feature lookup, admin org tier pickers). Activation is the rung going
--      live; grandfathering note: existing orgs keep their current caps.
--
--   2. Metal caps are pure data — subscription_tiers_list.max_locations is the
--      single source (copy stays number-free; spec §3a "numbers are data").
--      Bronze 5 / Silver 10 / Gold 25 per the sprint call; `organization`
--      stays NULL = unlimited-by-override (franchise deals negotiated per org,
--      organizations_list.max_locations carries the per-row cap).
--
--   3. `organization` (Get Franchised) feature fixes — the franchise tier was
--      missing the franchise flag (G3) and had its GBP propagation channel and
--      org propagation tab disabled:
--        - franchise_management            INSERT (chain_* carry it already)
--        - integration_propagation_gbp     enable (row exists, is_enabled=false)
--        - org_tab_propagation             enable (row exists, is_enabled=false)
--
-- Idempotent: feature upserts are ON CONFLICT (tier_id, feature_key);
-- franchise_management's feature_name is copied from an existing chain row.
--
-- After running:
--   cd apps/api && doppler run --config <env> -- node scripts/dump-tier-contract.cjs
--   node apps/api/scripts/sync-fixture-modules.cjs
--   (the fixture is the contract source of truth — C3 updates
--    shared/tier-contract.json to match this witness change)

BEGIN;

-- 1. Gold rung goes live
UPDATE subscription_tiers_list
SET is_active = true, updated_at = NOW()
WHERE tier_key = 'chain_enterprise';

-- 2. Metal caps (numbers live here and nowhere else)
UPDATE subscription_tiers_list SET max_locations = 5,  updated_at = NOW() WHERE tier_key IN ('chain_starter', 'trial_chain_starter');
UPDATE subscription_tiers_list SET max_locations = 10, updated_at = NOW() WHERE tier_key = 'chain_professional';
UPDATE subscription_tiers_list SET max_locations = 25, updated_at = NOW() WHERE tier_key = 'chain_enterprise';

-- 3. organization tier channel fixes
UPDATE tier_features_list tfl
SET is_enabled = true, updated_at = NOW()
FROM subscription_tiers_list stl
WHERE tfl.tier_id = stl.id
  AND stl.tier_key = 'organization'
  AND tfl.feature_key IN ('integration_propagation_gbp', 'org_tab_propagation');

INSERT INTO tier_features_list (id, tier_id, feature_key, feature_name, is_enabled, is_inherited, created_at, updated_at)
SELECT
  gen_random_uuid()::text,
  stl.id,
  'franchise_management',
  COALESCE(
    (SELECT tfl2.feature_name FROM tier_features_list tfl2 WHERE tfl2.feature_key = 'franchise_management' LIMIT 1),
    'Franchise Management'
  ),
  true, false, NOW(), NOW()
FROM subscription_tiers_list stl
WHERE stl.tier_key = 'organization'
ON CONFLICT (tier_id, feature_key) DO UPDATE SET
  is_enabled = true,
  updated_at = NOW();

COMMIT;
