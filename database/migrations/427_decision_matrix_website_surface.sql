-- 427: Decision matrix — 'website' surface for Get Established
--
-- Get Established is a designed website, not a storefront (pivot D5; the
-- /features/website page and contract fallback in DecisionMatrixService now
-- carry the same split). Adds the surface and moves the established cell off
-- 'storefront'. Requires a matrix republish afterwards so the public snapshot
-- picks up the new row (admin decision-matrix cockpit → publish).
BEGIN;

INSERT INTO decision_matrix_surfaces (key, label, description, journey_stage, sort_order) VALUES
  ('website', 'Own a website', 'A designed website, set up once — merchant-controlled surface.', 'decision', 25)
ON CONFLICT (key) DO UPDATE SET
  label = EXCLUDED.label,
  description = EXCLUDED.description,
  journey_stage = EXCLUDED.journey_stage,
  sort_order = EXCLUDED.sort_order;

-- Move the Get Established cell (feature_key 'established_storefront') from
-- storefront × one_time to website × one_time.
UPDATE decision_matrix_cells c
SET surface_id = (SELECT id FROM decision_matrix_surfaces WHERE key = 'website')
WHERE c.feature_key = 'established_storefront'
  AND c.surface_id = (SELECT id FROM decision_matrix_surfaces WHERE key = 'storefront');

COMMIT;
