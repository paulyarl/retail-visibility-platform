-- 431: Package catalog — package authoring becomes a platform operation
--
-- Spec: docs/TENANT_PACKAGE_CATALOG_SPEC.md
--
-- tenant_package_templates was a lazy {id, package_key} shell stamped by
-- createDraft. It becomes the authoritative package catalog: the
-- package→tier binding (S1), scope, public vocab key, and Path-D
-- auto-apply flag move here from the four code maps
-- (PACKAGE_EXPECTED_TIER / TIER_TO_PACKAGE / PUBLIC_TO_TEMPLATE /
-- PKG_TO_PUBLIC). The code maps remain the committed baseline + offline
-- fallback — dual-read convention, same as resolveCurrent/contractData.
--
-- Seeds mirror the code maps exactly; baseline fidelity is pinned by the
-- smoke suite. Idempotent: column adds are IF NOT EXISTS, seeds are
-- INSERT ON CONFLICT DO UPDATE (existing lazy shells gain metadata).
BEGIN;

ALTER TABLE tenant_package_templates
  ADD COLUMN IF NOT EXISTS display_name      text,
  ADD COLUMN IF NOT EXISTS expected_tier_key text,
  ADD COLUMN IF NOT EXISTS scope             text NOT NULL DEFAULT 'tenant'
    CHECK (scope IN ('tenant','organization')),
  ADD COLUMN IF NOT EXISTS public_key        text,
  ADD COLUMN IF NOT EXISTS auto_apply        boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS notes             text,
  ADD COLUMN IF NOT EXISTS created_by        text,
  ADD COLUMN IF NOT EXISTS updated_by        text;

-- One public vocab key per package — resolveTemplatePackageKey's reverse lookup
CREATE UNIQUE INDEX IF NOT EXISTS uq_tpt_public_key
  ON tenant_package_templates (public_key) WHERE public_key IS NOT NULL;

-- Seed: the ten published/sales packages, mirroring the code maps.
-- auto_apply = the six TIER_TO_PACKAGE rungs (Path D).
INSERT INTO tenant_package_templates
  (id, package_key, display_name, expected_tier_key, scope, public_key, auto_apply, created_by)
VALUES
  ('tpt_get_found',       'get_found',       'Get Found',       'directory_presence', 'tenant',       'found',             true,  'migration-431'),
  ('tpt_get_established', 'get_established', 'Get Established', NULL,                 'tenant',       'established',       false, 'migration-431'),
  ('tpt_get_nearby',      'get_nearby',      'Get Nearby',      'discovery',          'tenant',       'nearby',            true,  'migration-431'),
  ('tpt_get_seen',        'get_seen',        'Get Seen',        'storefront',         'tenant',       'seen',              true,  'migration-431'),
  ('tpt_get_deposits',    'get_deposits',    'Get Deposits',    'deposits',           'tenant',       'deposits',          true,  'migration-431'),
  ('tpt_get_sales',       'get_sales',       'Get Sales',       'omnichannel',        'tenant',       'sales',             true,  'migration-431'),
  ('tpt_get_scale',       'get_scale',       'Get Scale',       'professional',       'tenant',       'scale',             true,  'migration-431'),
  ('tpt_get_franchised',  'get_franchised',  'Get Franchised',  NULL,                 'organization', 'franchised',        false, 'migration-431'),
  ('tpt_get_agency',      'get_agency',      'Get Agency',      NULL,                 'tenant',       'partner_certified', false, 'migration-431'),
  ('tpt_talk_to_us',      'talk_to_us',      'Talk to Us',      NULL,                 'organization', 'talk_to_us',        false, 'migration-431')
ON CONFLICT (package_key) DO UPDATE SET
  display_name      = EXCLUDED.display_name,
  expected_tier_key = EXCLUDED.expected_tier_key,
  scope             = EXCLUDED.scope,
  public_key        = EXCLUDED.public_key,
  auto_apply        = EXCLUDED.auto_apply;

COMMIT;
