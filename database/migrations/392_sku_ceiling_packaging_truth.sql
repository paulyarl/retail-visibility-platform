-- 392 — SKU ceiling packaging truth (NARRATIVE_COPY_APPROVAL_MATRIX §11
-- verdict 1, operator decision 2026-12-16).
--
-- The approved packaging copy claims product ceilings of
--   presence 200 / discovery 75 / storefront 200.
-- Migration 352 had set discovery to 200 under "SKU parity across the
-- triad"; that predates the packaging decision. This migration aligns DB
-- truth to the decided ceilings. Enforcement is live: max_skus bounds all
-- inventory_items creates via getSkuCapacity (utils/sku-capacity.ts) across
-- POS ingress (pos_ingress_max_skus NULL → inherits max_skus), CSV/NRS,
-- supplier, wizard, adoption, and clone paths.
--
-- Trial tiers need no rows — getTierSKULimit/getTierPosIngressLimit proxy
-- trial_* to their base tier before reading max_skus.
--
-- Idempotent. Apply via:
--   cd apps/api && doppler run --config <env> -- node scripts/apply-sql-file.cjs ../../database/migrations/392_sku_ceiling_packaging_truth.sql

BEGIN;

UPDATE subscription_tiers_list SET max_skus = 200, updated_at = now() WHERE tier_key = 'presence';
UPDATE subscription_tiers_list SET max_skus = 75,  updated_at = now() WHERE tier_key = 'discovery';
UPDATE subscription_tiers_list SET max_skus = 200, updated_at = now() WHERE tier_key = 'storefront';

COMMIT;
