-- 398 — design_layouts_pack BSaaS bundle (decision 2026-12-17 interactive
-- walkthrough, MERCHANT_COMMUNICATION_PIVOT_EXECUTION_PLAN voice-guide section).
--
-- Resolves the Established>Seen layout inversion WITHOUT inflating the
-- storefront bag: Get Seen keeps classic as the included layout; editorial +
-- immersive sell as a $10/mo add-on — same price point as
-- storefront_domains_custom_domain (D9).
--
-- Bundle path (087 pattern): bsaas_bundles row + bsaas_bundle_items grant the
-- two component keys on purchase — no code change. Engagement: storefront
-- tenants hold storefront_layouts_* keys → evalBundleEngagement passes;
-- gateway/dp tenants stay gated (Established gets layouts via service grants,
-- not self-serve purchase — 0.7 fulfillment note).
--
-- Idempotent. Apply via:
--   cd apps/api && doppler run --config <env> -- node scripts/apply-sql-file.cjs ../../database/migrations/398_design_layouts_pack_bundle.sql

BEGIN;

INSERT INTO bsaas_bundles (bundle_key, marketing_name, description, price_cents, billing_cycle, trial_days, is_active, sort_order)
VALUES (
  'design_layouts_pack',
  'Design Pack — Editorial & Immersive Layouts',
  'Upgrade your storefront with the editorial and immersive layout designs — the same layouts included in the Get Established design service.',
  1000,
  'monthly',
  0,
  true,
  210
)
ON CONFLICT (bundle_key) DO UPDATE SET
  marketing_name = EXCLUDED.marketing_name,
  description    = EXCLUDED.description,
  price_cents    = EXCLUDED.price_cents,
  billing_cycle  = EXCLUDED.billing_cycle,
  trial_days     = EXCLUDED.trial_days,
  is_active      = EXCLUDED.is_active,
  sort_order     = EXCLUDED.sort_order,
  updated_at     = NOW();

INSERT INTO bsaas_bundle_items (bundle_id, feature_key, sort_order)
SELECT b.id, f.feature_key, f.sort_order
FROM (VALUES
  ('storefront_layouts_editorial', 1),
  ('storefront_layouts_immersive', 2)
) AS f(feature_key, sort_order)
JOIN bsaas_bundles b ON b.bundle_key = 'design_layouts_pack'
ON CONFLICT (bundle_id, feature_key) DO NOTHING;

COMMIT;
