-- 399 — composite merchant_proof_list rows as templated fill-in until the
-- founding cohort lands (operator override of D6's no-composites rule,
-- 2026-12-17).
--
-- These are GENERAL SUCCESS SIGNALS, not invented merchants: no names, no
-- photos, no star ratings, no metrics — every row is marked is_composite=true
-- and carries a visible disclosure. MerchantProofSection drops them the
-- moment a real (non-composite) published row exists, so no cleanup is
-- required when the cohort lands — though archiving is still polite.
--
-- High display_order keeps real proof ahead of composites. consent_note
-- records why no merchant consent exists.
--
-- Idempotent via the created_by marker. Apply via:
--   cd apps/api && doppler run --config <env> -- node scripts/apply-sql-file.cjs ../../database/migrations/399_composite_merchant_proof_fillin.sql

BEGIN;

DELETE FROM merchant_proof_list WHERE created_by = 'migration-399-composite-fillin';

INSERT INTO merchant_proof_list
  (merchant_name, business_name, business_slug, photo_url, rating, quote,
   proof_type, outcome_metric,
   is_composite, incentive_disclosed, founding_merchant, disclosure_text,
   consented_at, consent_note, status, display_order, created_by)
VALUES
  ('Early-access merchant', 'Independent retail store', NULL, NULL, NULL,
   'Claim to live listing in minutes — hours, story, photos and directions, all editable.',
   'metric', NULL,
   true, false, false,
   'Composite preview — real merchant stories publish here as our founding cohort goes live.',
   NULL, 'composite row — no merchant depicted',
   'published', 900, 'migration-399-composite-fillin'),

  ('Early-access merchant', 'Neighborhood shop', NULL, NULL, NULL,
   'Your real products on Google Search, Shopping and Maps — shoppers see what you actually stock.',
   'metric', NULL,
   true, false, false,
   'Composite preview — real merchant stories publish here as our founding cohort goes live.',
   NULL, 'composite row — no merchant depicted',
   'published', 901, 'migration-399-composite-fillin'),

  ('Early-access merchant', 'Specialty store', NULL, NULL, NULL,
   'A designed storefront with pickup checkout — no developer, no enterprise budget.',
   'metric', NULL,
   true, false, false,
   'Composite preview — real merchant stories publish here as our founding cohort goes live.',
   NULL, 'composite row — no merchant depicted',
   'published', 902, 'migration-399-composite-fillin');

COMMIT;
