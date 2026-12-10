-- =============================================================
-- 389 — WhatsApp CTA tier propagation (WHATSAPP_PUBLIC_CTA_SPEC)
--
-- Migration 286 granted directory_entry_whatsapp_on only to presence +
-- directory_presence. That was harmless while the CTA was consent-gated
-- (revised D5, 2026-12-08: key never checked). The public-CTA spec makes the
-- key a POSITIVE capability gate — and the platform's tier-propagation
-- convention is copied-down rows per tier bag (the MV does not walk
-- tier_inheritance_edges), so without this grant the gate would silently
-- contract the feature off every tier except the two seeded ones.
--
-- Fix: grant directory_entry_whatsapp_on (+ legacy _enabled alias for OR-alias
-- parity) to every tier that already carries directory_entry_contact_on —
-- exactly the population migration 286's header describes. Tiers that should
-- NOT have the CTA are controlled by the directory_entry_whatsapp_disabled
-- veto (migration 381), not by withholding the positive key.
--
-- Idempotent via WHERE NOT EXISTS. Plain DDL, no DO blocks.
-- Apply: cd apps/api && doppler run --config <env> -- node scripts/apply-sql-file.cjs ../../database/migrations/389_whatsapp_cta_tier_propagation.sql
-- =============================================================

BEGIN;

INSERT INTO tier_features_list (id, tier_id, feature_key, feature_name, is_enabled, is_inherited, capability_type_id)
SELECT
  'tf_de_whatsapp_' || t.tier_key || '_' || fl.key,
  t.id,
  fl.key,
  fl.name,
  true,
  false, -- copied-down rows use is_inherited=false per existing tier-bag convention
  ct.id
FROM subscription_tiers_list t
CROSS JOIN features_list fl
LEFT JOIN capability_type_list ct ON ct.key = 'directory_entry'
WHERE fl.key IN ('directory_entry_whatsapp_on', 'directory_entry_whatsapp_enabled')
  -- Every tier whose bag carries directory_entry_contact_on, except the ones
  -- migration 286 already granted explicitly (idempotency covers them too,
  -- but the NOT EXISTS below is per-tier+key so no harm either way).
  AND EXISTS (
    SELECT 1 FROM tier_features_list existing
    WHERE existing.tier_id = t.id
      AND existing.feature_key = 'directory_entry_contact_on'
      AND existing.is_enabled = true
  )
  AND NOT EXISTS (
    SELECT 1 FROM tier_features_list tfl
    WHERE tfl.tier_id = t.id AND tfl.feature_key = fl.key
  );

COMMIT;

-- NOTE: the MV (mv_tenant_effective_capabilities) is refreshed on cron
-- (migration 339); refresh manually after applying if immediate effect needed:
--   REFRESH MATERIALIZED VIEW CONCURRENTLY mv_tenant_effective_capabilities;
--
-- Verification:
-- SELECT stl.tier_key, tfl.feature_key FROM tier_features_list tfl
--   JOIN subscription_tiers_list stl ON stl.id = tfl.tier_id
--   WHERE tfl.feature_key = 'directory_entry_whatsapp_on' ORDER BY 1;
