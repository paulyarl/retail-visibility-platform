-- Migration 405: Register the partner-portal org tabs in the feature registry
--
-- Three new `organization_options` keys for the agency partner portal
-- (AGENCY_ENGAGEMENT_SPEC v2.2 §4.5):
--
--   org_tab_certification  — Certification tab (LMS progress). Every partner
--                            rung, granted by the `get_agency` template.
--   org_tab_co_marketing   — Co-marketing tab. Growth+ only.
--   org_tab_white_label    — White-label config tab. Strategic only.
--
-- This migration registers the keys ONLY (features_list + the
-- organization_options capability link). It deliberately writes NO
-- `tier_features_list` rows:
--
--   Agency orgs all sit on ONE capability bag (the `organization` tier,
--   spec §2.1a). A tier grant would hand `org_tab_white_label` to every
--   agency org — including Certified — which is exactly the gating the
--   spec forbids. Rung gating is per-org: the `get_agency` template grants
--   `org_tab_certification` on apply, and rung changes write/void
--   `tenant_feature_purchases` rows on the org's hero tenant (spec §2.1,
--   §4.5 step 3 is intentionally skipped for these keys).
--
-- Registration order matters: TenantPackageTemplateService.moduleKeyMap()
-- reads capability_features_list from the DB, and an unregistered pick is
-- skipped as `not_applicable` with no error. Apply this BEFORE publishing
-- or applying any template that picks these keys.
--
-- After running:
--   cd apps/api && doppler run --config prd -- node scripts/dump-tier-contract.cjs
--   node apps/api/scripts/sync-fixture-modules.cjs
--   (the fixture's capability_modules is generated from the DB witness — the
--    contract suites fail on drift until both steps run)
--
-- Rollback: see the commented block at the end.

BEGIN;

-- ============================================================
-- 1. Register the feature keys
-- ============================================================

INSERT INTO features_list (key, name, description, category, is_active, sort_order, created_at, updated_at)
VALUES
  ('org_tab_certification', 'Org Tab: Certification', 'Access to the partner certification (LMS) tab',        'organization', true, 15, NOW(), NOW()),
  ('org_tab_co_marketing',  'Org Tab: Co-Marketing',  'Access to the partner co-marketing tab (Growth+)',     'organization', true, 16, NOW(), NOW()),
  ('org_tab_white_label',   'Org Tab: White-Label',   'Access to the partner white-label config tab (Strategic)', 'organization', true, 17, NOW(), NOW())
ON CONFLICT (key) DO UPDATE SET
  name        = EXCLUDED.name,
  description = EXCLUDED.description,
  category    = EXCLUDED.category,
  is_active   = EXCLUDED.is_active,
  updated_at  = NOW();

-- ============================================================
-- 2. Link them to the organization_options capability type
-- ============================================================
-- sort_order 40+ appends after the 049 block (which used 1..19) so existing
-- module ordering is untouched.

DO $$
DECLARE
  v_capability_type_key TEXT := 'organization_options';
  v_capability_type_id  TEXT;
  v_feature_keys        TEXT[] := ARRAY[
    'org_tab_certification',
    'org_tab_co_marketing',
    'org_tab_white_label'
  ];
  v_sort_orders         INT[]  := ARRAY[40, 41, 42];
  v_missing             TEXT[] := ARRAY[]::TEXT[];
  v_feature_id          TEXT;
BEGIN
  SELECT id INTO v_capability_type_id FROM capability_type_list WHERE key = v_capability_type_key;
  IF v_capability_type_id IS NULL THEN
    RAISE EXCEPTION 'Capability type % not found', v_capability_type_key;
  END IF;

  FOR i IN 1 .. array_length(v_feature_keys, 1) LOOP
    SELECT id INTO v_feature_id FROM features_list WHERE key = v_feature_keys[i];
    IF v_feature_id IS NULL THEN
      v_missing := array_append(v_missing, v_feature_keys[i]);
      CONTINUE;
    END IF;

    INSERT INTO capability_features_list (capability_type_id, feature_id, is_active, sort_order, created_at, updated_at)
    VALUES (v_capability_type_id, v_feature_id, true, v_sort_orders[i], NOW(), NOW())
    ON CONFLICT (capability_type_id, feature_id) DO UPDATE SET
      is_active  = true,
      sort_order = EXCLUDED.sort_order,
      updated_at = NOW();
  END LOOP;

  IF array_length(v_missing, 1) > 0 THEN
    RAISE EXCEPTION 'Feature keys missing from features_list: %', v_missing;
  END IF;

  RAISE NOTICE 'Linked % partner org tabs to %', array_length(v_feature_keys, 1), v_capability_type_key;
END $$;

COMMIT;

-- ============================================================
-- Verification (run manually)
-- ============================================================
-- SELECT ctl.key AS capability_type, fl.key AS feature_key, cfl.sort_order
-- FROM capability_features_list cfl
-- JOIN capability_type_list ctl ON ctl.id = cfl.capability_type_id
-- JOIN features_list fl ON fl.id = cfl.feature_id
-- WHERE ctl.key = 'organization_options'
-- ORDER BY cfl.sort_order;
-- Expect 22 rows; the three new keys at 40/41/42.
--
-- SELECT count(*) FROM tier_features_list WHERE feature_key IN
--   ('org_tab_certification','org_tab_co_marketing','org_tab_white_label');
-- Expect 0 — these are template/rung-granted, never tier-granted.

-- ============================================================
-- Rollback
-- ============================================================
-- BEGIN;
--   DELETE FROM capability_features_list cfl
--   USING capability_type_list ctl, features_list fl
--   WHERE cfl.capability_type_id = ctl.id
--     AND cfl.feature_id = fl.id
--     AND ctl.key = 'organization_options'
--     AND fl.key IN ('org_tab_certification','org_tab_co_marketing','org_tab_white_label');
--   DELETE FROM tier_features_list WHERE feature_key IN
--     ('org_tab_certification','org_tab_co_marketing','org_tab_white_label');
--   DELETE FROM features_list WHERE key IN
--     ('org_tab_certification','org_tab_co_marketing','org_tab_white_label');
-- COMMIT;
