-- =============================================================
-- 456 — Directory entry: paid-gated "hide shelf siblings" capability
--
-- Claimed directory entries now render the same "More {shelf} in {city}"
-- seed-siblings rail that /place entries carry (SHELF_TRAFFIC_GROWTH_SPEC P1,
-- adopted for the directory surface 2026-12-27). Every claimed page gets the
-- rail — it feeds shoppers back into the seed shelf graph — but a free-rider
-- listing should not be able to wall its page off from the rivals it was
-- seeded alongside. So removal is a PAID capability:
--
--   directory_entry_shelf_siblings_hide
--     Positive key in the directory_entry module. Resolved as
--     can_hide_shelf_siblings = mainOn && (flexible || key):
--       - directory_entry_flexible carriers (the paid flexible bags) pick it
--         up automatically — hiding a module rail IS a module pick.
--       - paid non-flexible bags get explicit rows below.
--       - free bags (directory_presence, chain_directory_presence,
--         seed_preview, google_only, starter) carry neither → the rail is
--         pinned on and the editor shows it as locked-on, not removable.
--     Trial bags resolve through trial_map to their paid base, so a trial
--     sees the same option the paid tier would have.
--
-- NOT a _disabled veto: a veto key would also block admin/manual grants
-- (capability-module-cheatsheet). The hide permission is a normal positive
-- feature, checked at option-resolution time.
--
-- Grant population: every paid tier that lacks directory_entry_flexible —
-- presence ($29 legacy), discovery ($29), storefront ($49), deposits ($99),
-- chain_enterprise (mirrors enterprise but its own bag is empty), custom
-- (negotiated; the row also seeds its first directory_entry bag entry).
-- The flexible carriers need no rows — the resolver's flexible-OR covers
-- them, same as every other can_* flag in this module.
--
-- Plain DDL only — idempotent via WHERE NOT EXISTS guards.
--
-- After running:
--   cd apps/api && doppler run --config prd -- node scripts/dump-tier-contract.cjs
--   node apps/api/scripts/sync-fixture-modules.cjs
-- =============================================================

BEGIN;

-- 1. Feature key
INSERT INTO features_list (id, key, name, description, category, is_active, sort_order, created_at, updated_at)
SELECT
  'feat_' || key,
  key,
  name,
  description,
  'directory_entry',
  true,
  sort_order,
  NOW(),
  NOW()
FROM (VALUES
  ('directory_entry_shelf_siblings_hide', 'Directory Entry Shelf Siblings Hide', 'Merchant may remove or disable the seed-shelf siblings rail on the claimed directory entry — paid tiers only', 57)
) AS t(key, name, description, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM features_list WHERE key = t.key);

-- 2. Link to the directory_entry capability type
INSERT INTO capability_features_list (capability_type_id, feature_id, is_active, sort_order)
SELECT ct.id, fl.id, true, fl.sort_order
FROM features_list fl
CROSS JOIN capability_type_list ct
WHERE ct.key = 'directory_entry'
  AND fl.key = 'directory_entry_shelf_siblings_hide'
  AND NOT EXISTS (
    SELECT 1 FROM capability_features_list cfl
    WHERE cfl.capability_type_id = ct.id AND cfl.feature_id = fl.id
  );

-- 3. Tier grants — paid bags without directory_entry_flexible.
--    (flexible carriers resolve via the resolver's flexible-OR; copied-down
--    rows there would be redundant.)
INSERT INTO tier_features_list (id, tier_id, feature_key, feature_name, is_enabled, is_inherited, capability_type_id)
SELECT
  'tf_de_shelf_siblings_hide_' || t.tier_key || '_' || fl.key,
  t.id,
  fl.key,
  fl.name,
  true,
  false,
  ct.id
FROM subscription_tiers_list t
CROSS JOIN features_list fl
LEFT JOIN capability_type_list ct ON ct.key = 'directory_entry'
WHERE t.tier_key IN ('presence', 'discovery', 'storefront', 'deposits', 'chain_enterprise', 'custom')
  AND fl.key = 'directory_entry_shelf_siblings_hide'
  AND NOT EXISTS (
    SELECT 1 FROM tier_features_list tfl
    WHERE tfl.tier_id = t.id AND tfl.feature_key = fl.key
  );

COMMIT;

-- NOTE: mv_tenant_effective_capabilities is refreshed on cron (migration 339);
-- refresh manually for immediate effect:
--   REFRESH MATERIALIZED VIEW CONCURRENTLY mv_tenant_effective_capabilities;
--
-- Verification:
-- SELECT stl.tier_key, tfl.feature_key FROM tier_features_list tfl
--   JOIN subscription_tiers_list stl ON stl.id = tfl.tier_id
--   WHERE tfl.feature_key = 'directory_entry_shelf_siblings_hide' ORDER BY 1;
