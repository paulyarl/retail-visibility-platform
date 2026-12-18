-- 428: Get Deposits — the $99 deposit-only commerce tier
--
-- Fills the $49→$149 price gap with the deposit-only commerce path the
-- platform already implements (commerce_deposit_only + Stripe gateway —
-- the same four keys the demoted `presence` tier carried, receipts and
-- all). Native ladder tier between storefront ($49) and omnichannel ($149).
--
-- Fixture first: shared/tier-contract.json carries `deposits` in
-- tier_order (between ecommerce and omnichannel), tier_classes.active,
-- pricing 99, display_names 'Get Deposits', tier_layers.commerce,
-- inheritance closure (deposits ⊃ storefront; ⊂ omnichannel+), and
-- trial_map canonical. This file is the DB leg — witness re-dump
-- (scripts/dump-tier-contract.cjs) after apply picks it up.
--
-- Decision matrix: 'Take a deposit' surface (sort 35, between storefront
-- and commerce — commerce × subscription already belongs to Get Sales)
-- with the deposits subscription cell. Republish the matrix after apply
-- so the public snapshot picks it up.
--
-- MV: recreated verbatim from 332 with ('trial_deposits','deposits') added
-- to the trial_map CTE — mv-shape-lint auto-follows this file as the
-- newest MV-defining migration.
--
-- Idempotent: every insert guards on NOT EXISTS / ON CONFLICT DO NOTHING.
BEGIN;

-- ─── 1. Tier rows ────────────────────────────────────────────────────────
INSERT INTO subscription_tiers_list (
  id, tier_key, name, display_name, description,
  price_monthly, max_skus, max_locations, gmc_egress_max_skus,
  tier_type, is_active, sort_order, billing_type,
  featured_store_selection, featured_new_arrival, featured_seasonal,
  featured_sale, featured_staff_pick, featured_bestseller,
  featured_clearance, featured_trending, featured_featured, featured_recommended,
  max_users, metadata, created_at, updated_at
)
SELECT
  gen_random_uuid()::text, 'deposits', 'Get Deposits', 'Get Deposits',
  'Deposit checkout on the storefront surface — shoppers reserve with a deposit, pay the rest at pickup. Full payments and QR ordering stay on Get Sales.',
  99.00, 200, 1, 100,
  'individual', true, 35, 'subscription',
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  NULL, NULL, NOW(), NOW()
WHERE NOT EXISTS (
  SELECT 1 FROM subscription_tiers_list WHERE tier_key = 'deposits'
);

INSERT INTO subscription_tiers_list (
  id, tier_key, name, display_name, description,
  price_monthly, max_skus, max_locations,
  tier_type, is_active, sort_order, billing_type,
  featured_store_selection, featured_new_arrival, featured_seasonal,
  featured_sale, featured_staff_pick, featured_bestseller,
  featured_clearance, featured_trending, featured_featured, featured_recommended,
  max_users, metadata, created_at, updated_at
)
SELECT
  gen_random_uuid()::text, 'trial_deposits', 'Trial: Get Deposits', 'Trial: Get Deposits',
  '14-day trial wrapper for Get Deposits — proxies to deposits via trial_map.',
  0.00, NULL, 1,
  'individual', true, 113, 'subscription',
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  NULL, NULL, NOW(), NOW()
WHERE NOT EXISTS (
  SELECT 1 FROM subscription_tiers_list WHERE tier_key = 'trial_deposits'
);

-- ─── 2. Deposit commerce grants (the presence-era four-key set) ─────────
DO $$
DECLARE
  v_feature_key TEXT;
  v_feature_name TEXT;
  v_cap_type_id TEXT;
BEGIN
  FOR v_feature_key, v_feature_name IN
    SELECT * FROM (VALUES
      ('commerce_enabled',        'Commerce Enabled'),
      ('commerce_deposit_only',   'Deposit Only Commerce'),
      ('payment_gateway_enabled', 'Enable Payment Gateway'),
      ('payment_gateway_stripe',  'Stripe Payment Gateway')
    ) t(f, n)
  LOOP
    -- capability_type_id resolved per-feature from capability_features_list
    -- (same mapping as 321 — the MV's flexible joins read it).
    SELECT cfl.capability_type_id INTO v_cap_type_id
    FROM capability_features_list cfl
    JOIN features_list fl ON fl.id = cfl.feature_id
    WHERE fl.key = v_feature_key AND fl.is_active = true
    LIMIT 1;

    INSERT INTO tier_features_list (id, tier_id, feature_key, feature_name, is_enabled, is_inherited, capability_type_id, created_at, updated_at)
    SELECT gen_random_uuid()::text, stl.id, v_feature_key, v_feature_name, true, false, v_cap_type_id, NOW(), NOW()
    FROM subscription_tiers_list stl
    WHERE stl.tier_key IN ('deposits', 'trial_deposits')
      AND NOT EXISTS (
        SELECT 1 FROM tier_features_list tfl
        WHERE tfl.tier_id = stl.id AND tfl.feature_key = v_feature_key
      );
  END LOOP;
END $$;

-- ─── 3. Inheritance closure ─────────────────────────────────────────────
-- deposits ⊃ storefront closure; every tier above omnichannel gains the
-- deposits edge so Sales/Scale stay supersets.
DO $$
DECLARE
  v_edge RECORD;
BEGIN
  FOR v_edge IN
    SELECT * FROM (VALUES
      ('deposits',            'storefront'),
      ('deposits',            'discovery'),
      ('deposits',            'google_only'),
      ('deposits',            'directory_presence'),
      ('omnichannel',         'deposits'),
      ('professional',        'deposits'),
      ('enterprise',          'deposits'),
      ('organization',        'deposits'),
      ('chain_professional',  'deposits'),
      ('chain_enterprise',    'deposits')
    ) t(child_key, parent_key)
  LOOP
    INSERT INTO tier_inheritance_edges (id, child_tier_key, parent_tier_key, created_at)
    SELECT gen_random_uuid(), v_edge.child_key, v_edge.parent_key, NOW()
    WHERE NOT EXISTS (
      SELECT 1 FROM tier_inheritance_edges e
      WHERE e.child_tier_key = v_edge.child_key AND e.parent_tier_key = v_edge.parent_key
    );
  END LOOP;
END $$;

-- ─── 4. Decision matrix — 'Take a deposit' surface + subscription cell ──
INSERT INTO decision_matrix_surfaces (key, label, description, journey_stage, sort_order) VALUES
  ('deposits', 'Take a deposit', 'Deposits and reservations — pay part now, the rest at pickup.', 'decision', 35)
ON CONFLICT (key) DO UPDATE SET
  label = EXCLUDED.label,
  description = EXCLUDED.description,
  journey_stage = EXCLUDED.journey_stage,
  sort_order = EXCLUDED.sort_order;

INSERT INTO decision_matrix_cells (
  surface_id, mode_id, compatibility, tier_key, feature_key,
  cta_label, cta_href, sort_order
)
SELECT s.id, m.id, 'compatible', 'deposits', NULL,
  'Start free trial', '/auth/signup?package=deposits', 35
FROM decision_matrix_surfaces s, decision_matrix_modes m
WHERE s.key = 'deposits' AND m.key = 'subscription'
ON CONFLICT ON CONSTRAINT decision_matrix_cells_surface_mode_unique
DO UPDATE SET
  compatibility = EXCLUDED.compatibility,
  tier_key = EXCLUDED.tier_key,
  cta_label = EXCLUDED.cta_label,
  cta_href = EXCLUDED.cta_href,
  sort_order = EXCLUDED.sort_order;

COMMIT;

-- ─── 5. MV recreate (332 verbatim + trial_deposits) ─────────────────────
DROP MATERIALIZED VIEW IF EXISTS mv_tenant_effective_capabilities;

CREATE MATERIALIZED VIEW mv_tenant_effective_capabilities AS
WITH trial_map AS (
  SELECT t.trial_key, t.base_key
  FROM ( VALUES
    ('trial_google_only','google_only'),
    ('trial_discovery','discovery'),
    ('trial_starter','starter'),
    ('trial_storefront','storefront'),
    ('trial_commitment','commitment'),
    ('trial_professional','professional'),
    ('trial_ecommerce','ecommerce'),
    ('trial_deposits','deposits'),
    ('trial_omnichannel','omnichannel'),
    ('trial_enterprise','enterprise'),
    ('trial_chain_starter','chain_starter'),
    ('trial_chain_professional','chain_professional'),
    ('trial_chain_enterprise','chain_enterprise')
  ) t(trial_key, base_key)
),
tenant_tiers AS (
  SELECT t.id AS tenant_id,
    COALESCE(tm.base_key, t.subscription_tier) AS effective_tenant_tier,
    CASE WHEN o.subscription_tier IS NOT NULL THEN COALESCE(om.base_key, o.subscription_tier) ELSE NULL END AS effective_org_tier
  FROM tenants t
  LEFT JOIN organizations_list o ON t.organization_id = o.id
  LEFT JOIN trial_map tm ON tm.trial_key = t.subscription_tier
  LEFT JOIN trial_map om ON om.trial_key = o.subscription_tier
),
tier_ids AS (
  SELECT tt.tenant_id, stl.id AS tier_id
  FROM tenant_tiers tt
  LEFT JOIN subscription_tiers_list stl ON stl.tier_key = tt.effective_tenant_tier
  UNION
  SELECT tt.tenant_id, stl.id AS tier_id
  FROM tenant_tiers tt
  LEFT JOIN subscription_tiers_list stl ON stl.tier_key = tt.effective_org_tier
  WHERE stl.id IS NOT NULL
),
flexible_key_map AS (
  SELECT ctl.id AS capability_type_id, fl.key AS flexible_feature_key
  FROM capability_type_list ctl
  JOIN capability_features_list cfl ON cfl.capability_type_id = ctl.id AND cfl.is_active = true
  JOIN features_list fl ON fl.id = cfl.feature_id AND fl.is_active = true AND fl.key LIKE '%_flexible'
),
type_gate_map AS (
  SELECT ctl.id AS capability_type_id, ctl.key AS capability_key,
    fl_disabled.key AS disabled_key, fl_enabled.key AS enabled_key
  FROM capability_type_list ctl
  LEFT JOIN capability_features_list cfl_disabled ON cfl_disabled.capability_type_id = ctl.id AND cfl_disabled.is_active = true
  LEFT JOIN features_list fl_disabled ON fl_disabled.id = cfl_disabled.feature_id AND fl_disabled.is_active = true AND fl_disabled.key = ctl.key || '_disabled'
  LEFT JOIN capability_features_list cfl_enabled ON cfl_enabled.capability_type_id = ctl.id AND cfl_enabled.is_active = true
  LEFT JOIN features_list fl_enabled ON fl_enabled.id = cfl_enabled.feature_id AND fl_enabled.is_active = true AND fl_enabled.key = ctl.key || '_enabled'
),
tenant_type_gates AS (
  SELECT ti.tenant_id, tgm.capability_type_id, tgm.disabled_key, tgm.enabled_key,
    CASE
      WHEN tfl_disabled.feature_key IS NOT NULL THEN 'disabled'
      WHEN tfl_enabled.feature_key IS NOT NULL THEN 'enabled'
      ELSE NULL
    END AS gate_status
  FROM tier_ids ti
  CROSS JOIN type_gate_map tgm
  LEFT JOIN tier_features_list tfl_disabled ON tfl_disabled.tier_id = ti.tier_id AND tfl_disabled.feature_key = tgm.disabled_key AND tfl_disabled.is_enabled = true
  LEFT JOIN tier_features_list tfl_enabled ON tfl_enabled.tier_id = ti.tier_id AND tfl_enabled.feature_key = tgm.enabled_key AND tfl_enabled.is_enabled = true
),
tier_features AS (
  SELECT ti.tenant_id, tfl.feature_key
  FROM tier_ids ti
  JOIN tier_features_list tfl ON tfl.tier_id = ti.tier_id AND tfl.is_enabled = true
),
flexible_tier_features AS (
  SELECT ti.tenant_id, fl.key AS feature_key
  FROM tier_ids ti
  JOIN tier_features_list tfl ON tfl.tier_id = ti.tier_id AND tfl.is_enabled = true
  JOIN flexible_key_map fkm ON fkm.capability_type_id = tfl.capability_type_id
  JOIN capability_type_list ctl ON ctl.id = tfl.capability_type_id
  JOIN capability_features_list cfl ON cfl.capability_type_id = ctl.id AND cfl.is_active = true
  JOIN features_list fl ON fl.id = cfl.feature_id AND fl.is_active = true
  WHERE tfl.feature_key = fkm.flexible_feature_key
  AND fl.key NOT LIKE '%\_disabled'
  AND fl.key NOT LIKE '%\_off'
  AND NOT EXISTS (
    SELECT 1 FROM tenant_type_gates ttg
    WHERE ttg.tenant_id = ti.tenant_id
      AND ttg.capability_type_id = tfl.capability_type_id
      AND ttg.gate_status = 'disabled'
  )
),
purchase_features AS (
  SELECT tenant_id, feature_key
  FROM tenant_feature_purchases
  WHERE status IN ('active', 'past_due', 'trial')
  AND (expires_at IS NULL OR expires_at > now())
),
flexible_purchase_features AS (
  SELECT pf.tenant_id, fl.key AS feature_key
  FROM purchase_features pf
  JOIN features_list pfl ON pfl.key = pf.feature_key AND pfl.is_active = true
  JOIN capability_features_list cfl ON cfl.feature_id = pfl.id AND cfl.is_active = true
  JOIN flexible_key_map fkm ON fkm.capability_type_id = cfl.capability_type_id
  JOIN capability_type_list ctl ON ctl.id = cfl.capability_type_id
  JOIN capability_features_list all_cfl ON all_cfl.capability_type_id = ctl.id AND all_cfl.is_active = true
  JOIN features_list fl ON fl.id = all_cfl.feature_id AND fl.is_active = true
  WHERE pf.feature_key = fkm.flexible_feature_key
  AND fl.key NOT LIKE '%\_disabled'
  AND fl.key NOT LIKE '%\_off'
  AND NOT EXISTS (
    SELECT 1 FROM tenant_type_gates ttg
    WHERE ttg.tenant_id = pf.tenant_id
      AND ttg.capability_type_id = cfl.capability_type_id
      AND ttg.gate_status = 'disabled'
  )
),
override_features AS (
  SELECT tenant_id, feature AS feature_key
  FROM tenant_feature_overrides_list
  WHERE granted = true AND (expires_at IS NULL OR expires_at > now())
),
flexible_override_features AS (
  SELECT of.tenant_id, fl.key AS feature_key
  FROM override_features of
  JOIN features_list ofl ON ofl.key = of.feature_key AND ofl.is_active = true
  JOIN capability_features_list cfl ON cfl.feature_id = ofl.id AND cfl.is_active = true
  JOIN flexible_key_map fkm ON fkm.capability_type_id = cfl.capability_type_id
  JOIN capability_type_list ctl ON ctl.id = cfl.capability_type_id
  JOIN capability_features_list all_cfl ON all_cfl.capability_type_id = ctl.id AND all_cfl.is_active = true
  JOIN features_list fl ON fl.id = all_cfl.feature_id AND fl.is_active = true
  WHERE of.feature_key = fkm.flexible_feature_key
  AND fl.key NOT LIKE '%\_disabled'
  AND fl.key NOT LIKE '%\_off'
  AND NOT EXISTS (
    SELECT 1 FROM tenant_type_gates ttg
    WHERE ttg.tenant_id = of.tenant_id
      AND ttg.capability_type_id = cfl.capability_type_id
      AND ttg.gate_status = 'disabled'
  )
)
SELECT tenant_id, feature_key, true AS is_enabled
FROM (
  SELECT tenant_id, feature_key FROM tier_features
  UNION
  SELECT tenant_id, feature_key FROM flexible_tier_features
  UNION
  SELECT tenant_id, feature_key FROM purchase_features
  UNION
  SELECT tenant_id, feature_key FROM flexible_purchase_features
  UNION
  SELECT tenant_id, feature_key FROM override_features
  UNION
  SELECT tenant_id, feature_key FROM flexible_override_features
) merged;

CREATE INDEX idx_mv_tenant_effective_capabilities_tenant_id ON mv_tenant_effective_capabilities (tenant_id);
CREATE INDEX idx_mv_tenant_effective_capabilities_feature_key ON mv_tenant_effective_capabilities (feature_key);
CREATE UNIQUE INDEX idx_mv_tenant_effective_capabilities_unique ON mv_tenant_effective_capabilities (tenant_id, feature_key);

GRANT SELECT ON mv_tenant_effective_capabilities TO postgres;
GRANT SELECT ON mv_tenant_effective_capabilities TO anon;
GRANT SELECT ON mv_tenant_effective_capabilities TO authenticated;
GRANT SELECT ON mv_tenant_effective_capabilities TO service_role;

COMMENT ON MATERIALIZED VIEW mv_tenant_effective_capabilities IS 'Pre-resolved tenant effective capabilities including tier features (trial→base proxy), flexible expansion (non-negative keys only — 332), purchases, overrides, and gate keys flowing to resolvers. 428: trial_deposits added to trial_map.';
