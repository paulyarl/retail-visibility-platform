-- 449: chain_directory_presence — free org rung for claimed directory chains
--
-- Root cause: claimed "Get Found" chain seeds materialize an org in
-- DirectoryClaimService.resolveChainGroupOrg with no explicit tier, so
-- organizations_list.subscription_tier's column default ('chain_starter' —
-- a paid Get Chain Bronze metal) silently applied. The effective-capability
-- resolver merges the org tier bag into every member tenant, so the org
-- leaked Bronze's directory_entry_flexible → all four layouts offered to a
-- free-claim tenant while the intended floor is directory_presence.
--
-- This migration creates the org-scope mirror of directory_presence:
--
--   1. subscription_tiers_list row — tier_type 'organization', free
--      (billing_type 'none', price 0), sort_order 6 (below the chain metals
--      at 7/8/9), is_active so claimed orgs land on a live rung.
--
--   2. trial_chain_directory_presence pseudo row — canonical trial_<base>
--      convention (shared/tier-contract.json → trial_map); never sellable,
--      is_active = false.
--
--   3. tier_features_list — copies tier_directory_presence's rows wholesale
--      (the chain tier IS the org mirror; features resolve per-member anyway)
--      plus the two org-shell keys a claimed chain needs to function as an
--      org: hero_location + organization_dashboard. franchise_management and
--      the propagation/shared-pool keys stay paid differentiators.
--
--   4. Repoint org-SBKDS-l89aa8 (the only claimed-chain org in prod —
--      "Kloudz Smoke") onto the new rung with 'active' status. Paid/demo
--      orgs (chain_starter, organization) are untouched.
--
--   5. organizations_list column defaults → the free rung + 'active', so a
--      forgotten create path can never again silently grant a paid metal.
--
-- Idempotent (WHERE NOT EXISTS / ON CONFLICT guards) — safe to re-run.
--
-- After running:
--   cd apps/api && doppler run --config <env> -- node scripts/dump-tier-contract.cjs
--   node apps/api/scripts/sync-fixture-modules.cjs
--   node apps/api/scripts/gen-tier-doc-blocks.cjs --write

BEGIN;

-- =============================================================
-- 1. The tier rows
-- =============================================================
INSERT INTO subscription_tiers_list (
  id,
  tier_key,
  name,
  display_name,
  description,
  price_monthly,
  max_skus,
  max_locations,
  tier_type,
  is_active,
  sort_order,
  billing_type,
  metadata,
  max_users
)
SELECT
  'tier_chain_directory_presence',
  'chain_directory_presence',
  'Get Found Chain',
  'Get Found Chain',
  'Free organization rung for claimed directory chains — org-scope mirror of directory_presence. Directory listings only; Get Chain metals carry the org differentiators.',
  0.00,
  5,
  5,
  'organization',
  true,
  6,   -- below chain_starter (7)
  'none',
  '{"invite_only": true, "upgrade_path": ["chain_starter"]}'::jsonb,
  3
WHERE NOT EXISTS (
  SELECT 1 FROM subscription_tiers_list WHERE tier_key = 'chain_directory_presence'
);

-- Canonical pseudo-tier wrapper (trial_map convention); never sellable.
INSERT INTO subscription_tiers_list (
  id,
  tier_key,
  name,
  display_name,
  description,
  price_monthly,
  max_skus,
  max_locations,
  tier_type,
  is_active,
  sort_order,
  billing_type,
  metadata,
  max_users
)
SELECT
  'tier_trial_chain_directory_presence',
  'trial_chain_directory_presence',
  'Trial: Get Found Chain',
  'Trial: Get Found Chain',
  'Trial wrapper for the free claimed-chain org rung — pseudo tier, never sold.',
  0.00,
  5,
  5,
  'organization',
  false,
  116,
  'none',
  '{}'::jsonb,
  3
WHERE NOT EXISTS (
  SELECT 1 FROM subscription_tiers_list WHERE tier_key = 'trial_chain_directory_presence'
);

-- =============================================================
-- 2. Feature bag — wholesale mirror of directory_presence
-- =============================================================
INSERT INTO tier_features_list (id, tier_id, feature_key, feature_name, is_enabled, is_inherited, capability_type_id, created_at, updated_at)
SELECT
  'tf_chaindp_' || tfl.feature_key,
  t.id,
  tfl.feature_key,
  tfl.feature_name,
  tfl.is_enabled,
  tfl.is_inherited,
  tfl.capability_type_id,
  NOW(),
  NOW()
FROM tier_features_list tfl
JOIN subscription_tiers_list src ON src.id = tfl.tier_id AND src.tier_key = 'directory_presence'
CROSS JOIN subscription_tiers_list t
WHERE t.tier_key = 'chain_directory_presence'
  AND NOT EXISTS (
    SELECT 1 FROM tier_features_list x
    WHERE x.tier_id = t.id AND x.feature_key = tfl.feature_key
  );

-- =============================================================
-- 3. Org-shell keys — the claimed chain still needs to function
--    as an org (member dashboard + hero designation).
-- =============================================================
INSERT INTO tier_features_list (id, tier_id, feature_key, feature_name, is_enabled, is_inherited, capability_type_id, created_at, updated_at)
SELECT
  'tf_chaindp_' || tfl.feature_key,
  t.id,
  tfl.feature_key,
  tfl.feature_name,
  true,
  false,
  tfl.capability_type_id,
  NOW(),
  NOW()
FROM tier_features_list tfl
JOIN subscription_tiers_list src ON src.id = tfl.tier_id AND src.tier_key = 'chain_starter'
CROSS JOIN subscription_tiers_list t
WHERE t.tier_key = 'chain_directory_presence'
  AND tfl.feature_key IN ('hero_location', 'organization_dashboard')
  AND NOT EXISTS (
    SELECT 1 FROM tier_features_list x
    WHERE x.tier_id = t.id AND x.feature_key = tfl.feature_key
  );

-- =============================================================
-- 4. Repoint the claimed-chain org in prod
-- =============================================================
UPDATE organizations_list
SET subscription_tier = 'chain_directory_presence',
    subscription_status = 'active',
    updated_at = NOW()
WHERE id = 'org-SBKDS-l89aa8';

-- =============================================================
-- 5. Column defaults — least privilege, never a paid metal
-- =============================================================
ALTER TABLE organizations_list
  ALTER COLUMN subscription_tier SET DEFAULT 'chain_directory_presence';
ALTER TABLE organizations_list
  ALTER COLUMN subscription_status SET DEFAULT 'active';

COMMIT;

-- =============================================================
-- Verification queries (run manually after applying)
-- =============================================================
-- SELECT tier_key, display_name, tier_type, price_monthly, billing_type, is_active, sort_order
-- FROM subscription_tiers_list
-- WHERE tier_key IN ('chain_directory_presence','trial_chain_directory_presence','chain_starter')
-- ORDER BY sort_order;
--
-- SELECT tfl.feature_key, tfl.is_enabled
-- FROM tier_features_list tfl
-- JOIN subscription_tiers_list stl ON stl.id = tfl.tier_id
-- WHERE stl.tier_key = 'chain_directory_presence'
-- ORDER BY tfl.feature_key;
--
-- SELECT id, name, subscription_tier, subscription_status
-- FROM organizations_list WHERE id = 'org-SBKDS-l89aa8';
