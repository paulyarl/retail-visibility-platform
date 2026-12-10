-- 388_testimonial_display_feature.sql
-- Seeds the `testimonial_display` feature key so merchants can curate which
-- verbatim third-party reviews render as testimonials on their public
-- surfaces (/place, /directory, /tenant storefront, /shops).
--
-- Lever placement: enabled on every tier today ("all tiers now"); gating
-- later = flip is_enabled per tier in tier_features_list and/or remove the
-- tier row entirely — tenants can still receive it à la carte via
-- tenant_feature_purchases (BSaaS catalog), which the capability resolver
-- merges with most-permissive-wins.
--
-- Idempotent: ON CONFLICT DO UPDATE/NOTHING throughout.

INSERT INTO features_list (key, name, description, category, is_active, sort_order, created_at, updated_at)
VALUES
  ('testimonial_display', 'Curated Testimonials', 'Curate which verbatim public reviews appear as testimonials on your storefront and directory pages', 'social_commerce_options', true, 0, NOW(), NOW())
ON CONFLICT (key) DO UPDATE SET
  name        = EXCLUDED.name,
  description = EXCLUDED.description,
  updated_at  = NOW();

DO $$
DECLARE
  v_cap_id  TEXT;
  v_feat_id TEXT;
BEGIN
  SELECT id INTO v_cap_id FROM capability_type_list WHERE key = 'social_commerce_options';
  SELECT id INTO v_feat_id FROM features_list WHERE key = 'testimonial_display';
  IF v_cap_id IS NOT NULL AND v_feat_id IS NOT NULL THEN
    INSERT INTO capability_features_list (capability_type_id, feature_id)
    VALUES (v_cap_id, v_feat_id)
    ON CONFLICT DO NOTHING;
  END IF;

  -- Enable on every active tier (all tiers now, gated later).
  INSERT INTO tier_features_list (id, tier_id, feature_key, feature_name, capability_type_id, is_enabled, is_inherited, created_at, updated_at)
  SELECT
    gen_random_uuid()::text,
    stl.id,
    'testimonial_display',
    'Curated Testimonials',
    v_cap_id,
    true,
    false,
    NOW(),
    NOW()
  FROM subscription_tiers_list stl
  WHERE v_feat_id IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM tier_features_list tfl
      WHERE tfl.tier_id = stl.id AND tfl.feature_key = 'testimonial_display'
    );
END $$;
