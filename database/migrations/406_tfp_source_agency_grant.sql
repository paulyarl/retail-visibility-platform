-- Migration 406: tenant_feature_purchases.source gains 'agency_grant'
--
-- AGENCY_ENGAGEMENT_SPEC v2.2 §4.2: an agency controls a client's features by
-- writing tenant_feature_purchases rows on the MEMBER tenant with
-- source='agency_grant'. The live constraint (verified 2026-12-13, prd) is:
--
--   bsaas | promo | addon | comp | tier_overage | admin_grant | bsaas_bundle | template
--
-- Enum-drift discipline (cf. migration 400's 'template'): this migration is a
-- full re-statement of the list, not an append, so it must be diffed against
-- the live constraint before applying. If the live list has grown since the
-- check above, add the missing values here rather than dropping them —
-- dropping a value that rows still use fails the ADD CONSTRAINT.
--
-- Pre-flight (run first):
--   SELECT pg_get_constraintdef(oid) FROM pg_constraint
--   WHERE conrelid = 'tenant_feature_purchases'::regclass
--     AND conname  = 'tfp_source_check';
--
-- Not widened here (deliberate):
--   * tfp_status_check — 'agency_grant' rows use the existing 'active' /
--     'cancelled' values. There is no 'voided'; revocation is a status change.
--   * tenant_template_applications_source_check — partner-portal applies
--     reuse source='operator' (spec §9.4). Widen only if the portal needs its
--     own provenance value.
--
-- After running: no Prisma regeneration needed (source is a String, the CHECK
-- is DB-side only).

BEGIN;

ALTER TABLE tenant_feature_purchases DROP CONSTRAINT IF EXISTS tfp_source_check;

ALTER TABLE tenant_feature_purchases ADD CONSTRAINT tfp_source_check
  CHECK (source IN (
    'bsaas',
    'promo',
    'addon',
    'comp',
    'tier_overage',
    'admin_grant',
    'bsaas_bundle',
    'template',
    'agency_grant'
  ));

COMMIT;

-- ============================================================
-- Verification (run manually)
-- ============================================================
-- SELECT pg_get_constraintdef(oid) FROM pg_constraint
-- WHERE conrelid = 'tenant_feature_purchases'::regclass
--   AND conname  = 'tfp_source_check';
-- Expect the nine-value list above, 'agency_grant' last.
--
-- SELECT source, count(*) FROM tenant_feature_purchases GROUP BY 1 ORDER BY 1;
-- Expect zero 'agency_grant' rows until the partner portal writes them.

-- ============================================================
-- Rollback
-- ============================================================
-- BEGIN;
--   -- Only safe while no rows use the value.
--   DELETE FROM tenant_feature_purchases WHERE source = 'agency_grant';
--   ALTER TABLE tenant_feature_purchases DROP CONSTRAINT IF EXISTS tfp_source_check;
--   ALTER TABLE tenant_feature_purchases ADD CONSTRAINT tfp_source_check
--     CHECK (source IN ('bsaas','promo','addon','comp','tier_overage',
--                       'admin_grant','bsaas_bundle','template'));
-- COMMIT;
