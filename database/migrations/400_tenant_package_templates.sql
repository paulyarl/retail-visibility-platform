-- =============================================================
-- 400 — Tenant Package Templates (TENANT_PACKAGE_TEMPLATE_SPEC)
--
-- Three pieces:
--   A. product_source enum gains 'TEMPLATE_DEMO' — the provenance stamp for
--      template-seeded sample items (Prisma enum → ALTER TYPE, not CHECK).
--   B. tfp_source_check gains 'template' — the grant write path: template
--      capability grants persist as tenant_feature_purchases rows with
--      source='template' (EffectiveCapabilityResolver already reads tfp;
--      tfp_unique_tenant_feature makes inserts idempotent).
--   C. Template registry + ledger tables.
--
-- Idempotent. Plain DDL. Apply:
--   cd apps/api && doppler run --config <env> -- node scripts/apply-sql-file.cjs ../../database/migrations/400_tenant_package_templates.sql
-- After applying: pnpm prisma db pull && pnpm prisma:generate (product_source enum change)
-- =============================================================

BEGIN;

-- ---------------------------------------------------------------
-- A. product_source enum — sample catalog provenance stamp
-- ---------------------------------------------------------------
ALTER TYPE product_source ADD VALUE IF NOT EXISTS 'TEMPLATE_DEMO';

-- ---------------------------------------------------------------
-- B. tfp_source_check — template grant source value
--    (drop + re-add with the full value set — enum-sync discipline)
-- ---------------------------------------------------------------
-- Live list is migration 115's ('bsaas','promo','addon','comp','tier_overage',
-- 'admin_grant','bsaas_bundle') — must preserve those or existing rows violate.
ALTER TABLE tenant_feature_purchases DROP CONSTRAINT IF EXISTS tfp_source_check;
ALTER TABLE tenant_feature_purchases ADD CONSTRAINT tfp_source_check
  CHECK (source IN ('bsaas','promo','addon','comp','tier_overage','admin_grant','bsaas_bundle','template'));

-- ---------------------------------------------------------------
-- C. Template registry + ledger
--    ids are app-generated at publish/apply time (lib/id-generator
--    convention — e.g. 'tpt_get_nearby', 'tptv_get_nearby_v1',
--    'tapp-<rand>'); no DB-side default function.
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tenant_package_templates (
  id          text PRIMARY KEY,
  package_key text NOT NULL UNIQUE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tenant_package_template_versions (
  id          text PRIMARY KEY,
  template_id text NOT NULL REFERENCES tenant_package_templates(id),
  package_key text NOT NULL,
  version     int  NOT NULL,
  status      text NOT NULL CHECK (status IN ('draft','approved','superseded','retired')),
  content     jsonb NOT NULL,
  sha256      text NOT NULL,
  approved_at timestamptz,
  approved_by text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (package_key, version)
);

-- One approved (current) version per package
CREATE UNIQUE INDEX IF NOT EXISTS uq_tptv_current_approved
  ON tenant_package_template_versions (package_key)
  WHERE status = 'approved';

CREATE TABLE IF NOT EXISTS tenant_template_applications (
  id          text PRIMARY KEY,
  tenant_id   text NOT NULL REFERENCES tenants(id),
  package_key text NOT NULL,
  version     int  NOT NULL,
  source      text NOT NULL CHECK (source IN ('signup','claim','operator','subscription_activation','rung_selection')),
  applied_by  text,
  diff        jsonb NOT NULL DEFAULT '{}',
  applied_at  timestamptz NOT NULL DEFAULT now()
);

-- Once per package per tenant (Paths D/E idempotency — ledger unique-keys it)
CREATE UNIQUE INDEX IF NOT EXISTS uq_tapp_tenant_package
  ON tenant_template_applications (tenant_id, package_key);

CREATE INDEX IF NOT EXISTS idx_tapp_tenant  ON tenant_template_applications (tenant_id);
CREATE INDEX IF NOT EXISTS idx_tapp_package ON tenant_template_applications (package_key);
CREATE INDEX IF NOT EXISTS idx_tapp_source  ON tenant_template_applications (source);
CREATE INDEX IF NOT EXISTS idx_tapp_applied ON tenant_template_applications (applied_at);

-- updated_at triggers (shared function — used across migrations)
DROP TRIGGER IF EXISTS trg_tpt_updated_at ON tenant_package_templates;
CREATE TRIGGER trg_tpt_updated_at BEFORE UPDATE ON tenant_package_templates
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
DROP TRIGGER IF EXISTS trg_tptv_updated_at ON tenant_package_template_versions;
CREATE TRIGGER trg_tptv_updated_at BEFORE UPDATE ON tenant_package_template_versions
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

COMMIT;

-- Verification:
--   SELECT unnest(enum_range(NULL::product_source)) AS src WHERE 'TEMPLATE_DEMO' = ANY(enum_range(NULL::product_source));
--   SELECT conname FROM pg_constraint WHERE conname = 'tfp_source_check';
--   SELECT count(*) FROM tenant_package_template_versions;
