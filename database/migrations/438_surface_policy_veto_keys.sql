-- 438 — surface-policy capability veto keys
-- Spec: docs/REGULATED_SURFACE_POLICY_GATING_SPEC.md §2.4
--
-- Registers the two policy-injected veto keys as first-class capability
-- features, linked to the integration_options capability type so the
-- contract machinery (features_list / capability_features_list → witness
-- → fixture.capability_modules) knows them:
--
--   integration_google_disabled  — vetoes every integration_google_* key
--                                  (merchant center, shopping, enabled/on)
--   integration_gmc_disabled     — vetoes integration_gmc_*
--
-- Deliberately prefix-shaped to spare integration_gbp /
-- integration_propagation_gbp — GBP profiles for regulated retailers are
-- allowed; only Google's commerce surfaces are gated. Injected post-merge
-- by EffectiveCapabilityResolver when tenants.surface_policy.regulated —
-- never granted via tiers or purchases (D7: an all-veto module is
-- unsaleable by construction).

INSERT INTO features_list (id, key, name, description, category, is_active, sort_order, created_at, updated_at)
VALUES
  (gen_random_uuid(), 'integration_google_disabled', 'Google Commerce Surfaces Disabled (Policy)',
   'Policy-injected veto — Google merchant/shopping surfaces gated by surface policy (regulated catalog)', 'integration', true, 3, now(), now()),
  (gen_random_uuid(), 'integration_gmc_disabled', 'GMC Sync Disabled (Policy)',
   'Policy-injected veto — GMC product sync gated by surface policy (regulated catalog)', 'integration', true, 26, now(), now())
ON CONFLICT (key) DO NOTHING;

INSERT INTO capability_features_list (id, capability_type_id, feature_id, is_active, sort_order, created_at, updated_at)
SELECT gen_random_uuid(), ct.id, fl.id, true, fl.sort_order, now(), now()
FROM features_list fl
CROSS JOIN capability_type_list ct
WHERE fl.key IN ('integration_google_disabled', 'integration_gmc_disabled')
  AND ct.key = 'integration_options'
  AND NOT EXISTS (
    SELECT 1 FROM capability_features_list cfl WHERE cfl.feature_id = fl.id
  );
