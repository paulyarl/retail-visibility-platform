-- 457: Decision matrix — package-aware cells + stacked offers (Slice 6.7)
--
-- Spec: docs/HALLMARK_FEATURES_NARRATIVE_RESTRUCTURE_SPEC.md §15.4, Slice 6.7.
--
-- Cells may now bind a catalog package (tenant_package_templates.package_key)
-- — the marketing object; publish resolves package → expected_tier/feature →
-- offer and derives the CTA from public_key. `slot` allows stacked offers in
-- one surface×mode (Get Chain + Get Franchised on scale × assisted).
--
-- Also repairs the prd working set: demoted inactive_legacy tiers (presence,
-- commitment) and sales-assisted 'organization' in subscription mode are
-- rebound to the pivot ladder, package keys are stamped, and the website /
-- chain-free / org-assisted parity cells from buildContractFallback are
-- upserted so a republish does not regress the public page.
--
-- Requires a matrix republish afterwards (admin decision-matrix → publish;
-- publish now refuses inactive_legacy / sales-assisted-in-subscription tiers).

BEGIN;

-- ─── Columns ─────────────────────────────────────────────────────────────
ALTER TABLE decision_matrix_cells
  ADD COLUMN IF NOT EXISTS package_key TEXT,
  ADD COLUMN IF NOT EXISTS slot        INT NOT NULL DEFAULT 0;

COMMENT ON COLUMN decision_matrix_cells.package_key IS
  'Catalog package binding (tenant_package_templates.package_key) — the marketing object the cell sells. No FK: the DB catalog is authoritative but the code maps are the offline fallback, so a manifest-baseline package may exist without a catalog row.';
COMMENT ON COLUMN decision_matrix_cells.slot IS
  'Stack position inside the surface×mode combo — multiple offers share a cell (Get Chain + Get Franchised on scale×assisted).';

-- Package-bound cells carry package_key instead of tier/feature — widen the
-- 393 offer-presence check ('compatible' implies at least one offer path).
ALTER TABLE decision_matrix_cells
  DROP CONSTRAINT IF EXISTS decision_matrix_cells_compat_check;
ALTER TABLE decision_matrix_cells
  ADD CONSTRAINT decision_matrix_cells_compat_check CHECK (
    compatibility <> 'compatible'
    OR tier_key IS NOT NULL OR feature_key IS NOT NULL OR package_key IS NOT NULL
  );

-- Stacked offers: the per-combo unique gains the slot dimension. All
-- existing rows carry slot=0, so the widened constraint cannot violate.
ALTER TABLE decision_matrix_cells
  DROP CONSTRAINT IF EXISTS decision_matrix_cells_surface_mode_unique;
ALTER TABLE decision_matrix_cells
  DROP CONSTRAINT IF EXISTS decision_matrix_cells_surface_mode_slot_unique;
ALTER TABLE decision_matrix_cells
  ADD CONSTRAINT decision_matrix_cells_surface_mode_slot_unique
    UNIQUE (surface_id, mode_id, slot);

-- ─── Get Chain — formalize the fallback's chain-family offer ─────────────
-- The contract fallback advertises 'Get Chain' on scale × assisted as an
-- org-scope family umbrella (rung picked by headcount in the sales
-- conversation). No catalog package existed for it; without this row the
-- published matrix cannot carry the offer — the catalog is authoritative.
INSERT INTO tenant_package_templates
  (id, package_key, display_name, expected_tier_key, scope, public_key, auto_apply, notes, created_by, updated_by)
VALUES
  ('tpt_get_chain', 'get_chain', 'Get Chain', NULL, 'organization', NULL, false,
   'Org-scope chain family umbrella for the decision matrix scale×assisted cell (spec §2.4 + Slice 6.7). Rung picked by headcount in the sales conversation — sales-assisted pricing, never a self-serve checkout or auto-apply template.',
   'migration-457', 'migration-457')
ON CONFLICT (package_key) DO NOTHING;

-- ─── Surfaces the parity cells need (defensive — 427/428 may lag an env) ──
INSERT INTO decision_matrix_surfaces (key, label, description, journey_stage, sort_order) VALUES
  ('website',  'Own a website',  'A designed website, set up once — merchant-controlled surface.',        'decision', 25),
  ('deposits', 'Take a deposit', 'Deposits and reservations — pay part now, the rest at pickup.',          'decision', 35)
ON CONFLICT (key) DO UPDATE SET
  label         = EXCLUDED.label,
  description   = EXCLUDED.description,
  journey_stage = EXCLUDED.journey_stage,
  sort_order    = EXCLUDED.sort_order,
  is_active     = true,
  updated_at    = NOW();

-- ─── Working-set parity with buildContractFallback ───────────────────────
-- Upserts the ten published-ladder cells; in place this repairs the demoted
-- bindings (storefront×subscription 'presence' → get_seen/storefront,
-- commerce×subscription 'commitment' → get_sales/omnichannel,
-- scale×subscription 'organization' → get_scale/professional) and stamps the
-- package key on every mappable cell. Operator-entered assisted / one-time
-- service cells on other combos (platform_service_*) are untouched.
INSERT INTO decision_matrix_cells
  (surface_id, mode_id, slot, compatibility, tier_key, feature_key, package_key, cta_label, cta_href, sort_order)
SELECT s.id, m.id, v.slot, 'compatible', v.tier_key, v.feature_key, v.package_key, v.cta_label, v.cta_href, v.sort_order
FROM (VALUES
  ('presence',   'free',         0, 'directory_presence',       NULL,                    'get_found',       'Claim your free listing', '/directory',                       10),
  ('website',    'one_time',     0, NULL,                       'established_storefront','get_established', 'Get a website',           '/auth/signup?package=established', 15),
  ('products',   'subscription', 0, 'discovery',                NULL,                    'get_nearby',      'Start free trial',        '/auth/signup?package=nearby',      20),
  ('storefront', 'subscription', 0, 'storefront',               NULL,                    'get_seen',        'Start free trial',        '/auth/signup?package=seen',        30),
  ('deposits',   'subscription', 0, 'deposits',                 NULL,                    'get_deposits',    'Start free trial',        '/auth/signup?package=deposits',    35),
  ('commerce',   'subscription', 0, 'omnichannel',              NULL,                    'get_sales',       'Start free trial',        '/auth/signup?package=sales',       40),
  ('scale',      'subscription', 0, 'professional',             NULL,                    'get_scale',       'Talk to us',              '/contact?topic=sales',            50),
  ('scale',      'free',         0, 'chain_directory_presence', NULL,                    NULL,              'Talk to us',              '/contact?topic=sales',            55),
  ('scale',      'assisted',     0, NULL,                       NULL,                    'get_chain',       'Talk to us',              '/contact?topic=sales',            60),
  ('scale',      'assisted',     1, NULL,                       NULL,                    'get_franchised',  'Talk to us',              '/contact?topic=sales',            61)
) AS v(surface_key, mode_key, slot, tier_key, feature_key, package_key, cta_label, cta_href, sort_order)
JOIN decision_matrix_surfaces s ON s.key = v.surface_key
JOIN decision_matrix_modes    m ON m.key = v.mode_key
ON CONFLICT ON CONSTRAINT decision_matrix_cells_surface_mode_slot_unique DO UPDATE SET
  compatibility = 'compatible',
  tier_key      = EXCLUDED.tier_key,
  feature_key   = EXCLUDED.feature_key,
  package_key   = EXCLUDED.package_key,
  cta_label     = EXCLUDED.cta_label,
  cta_href      = EXCLUDED.cta_href,
  sort_order    = EXCLUDED.sort_order,
  updated_at    = NOW();

COMMIT;
