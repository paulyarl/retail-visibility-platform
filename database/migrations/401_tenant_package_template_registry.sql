-- =============================================================
-- 401 — Tenant Package Template Registry (platform-native lifecycle)
-- Spec: docs/TENANT_PACKAGE_TEMPLATE_PLATFORM_REGISTRY_SPEC.md §4
--
-- Makes the DB registry authoritative for serving. On top of 400:
--   A. Version columns — category (§7.3 variants), authorship/provenance,
--      review fields; status CHECK gains 'in_review'
--   B. Uniques widened to (package_key, category, *) — the 400
--      (package_key, version) constraint must drop or variant v1s collide
--   C. Serving-pointer tables — 'current' decoupled from version rows
--      (+ append-only pointer history)
--   D. Seed initial pointers from existing approved versions
--
-- Idempotent. Plain DDL. Apply:
--   cd apps/api && doppler run --config <env> -- node scripts/apply-sql-file.cjs ../../database/migrations/401_tenant_package_template_registry.sql
-- Registry tables stay raw-SQL (not in schema.prisma — same discipline as
-- tenant_template_applications).
-- =============================================================

BEGIN;

-- ---------------------------------------------------------------
-- 401A — Version columns for lifecycle + variants
-- ---------------------------------------------------------------
ALTER TABLE tenant_package_template_versions
  ADD COLUMN IF NOT EXISTS category       text NOT NULL DEFAULT '',  -- §7.3 variant ('' = base)
  ADD COLUMN IF NOT EXISTS created_by     text,
  ADD COLUMN IF NOT EXISTS source         text NOT NULL DEFAULT 'authored',  -- 'authored' | 'captured'
  ADD COLUMN IF NOT EXISTS source_tenant  text,
  ADD COLUMN IF NOT EXISTS submitted_by   text,
  ADD COLUMN IF NOT EXISTS submitted_at   timestamptz,
  ADD COLUMN IF NOT EXISTS rejection_note text;

-- Widen status CHECK to include 'in_review'
ALTER TABLE tenant_package_template_versions
  DROP CONSTRAINT IF EXISTS tenant_package_template_versions_status_check;
ALTER TABLE tenant_package_template_versions
  ADD CONSTRAINT tenant_package_template_versions_status_check
    CHECK (status IN ('draft','in_review','approved','superseded','retired'));

-- ---------------------------------------------------------------
-- 401B — Unique constraints widened for category variants
--        (the 400 UNIQUE (package_key, version) would collide base
--        and variant v1s)
-- ---------------------------------------------------------------
ALTER TABLE tenant_package_template_versions
  DROP CONSTRAINT IF EXISTS tenant_package_template_versions_package_key_version_key;
DROP INDEX IF EXISTS uq_tptv_current_approved;
CREATE UNIQUE INDEX IF NOT EXISTS uq_tptv_pkg_cat_ver
  ON tenant_package_template_versions (package_key, category, version);
CREATE UNIQUE INDEX IF NOT EXISTS uq_tptv_current_approved
  ON tenant_package_template_versions (package_key, category)
  WHERE status = 'approved';

-- ---------------------------------------------------------------
-- 401C — Serving pointer + append-only history
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tenant_package_template_current (
  package_key text NOT NULL,
  category    text NOT NULL DEFAULT '',
  version_id  text NOT NULL REFERENCES tenant_package_template_versions(id),
  set_by      text NOT NULL,
  set_at      timestamptz NOT NULL DEFAULT now(),
  reason      text,                       -- 'publish' | 'rollback:<note>' | 'initial_seed'
  PRIMARY KEY (package_key, category)
);

CREATE TABLE IF NOT EXISTS tenant_package_template_current_history (
  id          text PRIMARY KEY,           -- app-generated (nanoid convention)
  package_key text NOT NULL,
  category    text NOT NULL DEFAULT '',
  version_id  text NOT NULL REFERENCES tenant_package_template_versions(id),
  set_by      text NOT NULL,
  set_at      timestamptz NOT NULL DEFAULT now(),
  reason      text,
  action      text NOT NULL               -- 'publish' | 'rollback' | 'initial_seed'
);

CREATE INDEX IF NOT EXISTS idx_tptc_history_pkg
  ON tenant_package_template_current_history (package_key, category, set_at DESC);

-- ---------------------------------------------------------------
-- 401D — Seed initial pointers from approved versions
--        (one approved per (package_key, category) guaranteed by index)
-- ---------------------------------------------------------------
INSERT INTO tenant_package_template_current (package_key, category, version_id, set_by, reason)
SELECT v.package_key, v.category, v.id, 'migration_401', 'initial_seed'
FROM tenant_package_template_versions v
WHERE v.status = 'approved'
ON CONFLICT (package_key, category) DO NOTHING;

INSERT INTO tenant_package_template_current_history (id, package_key, category, version_id, set_by, reason, action)
SELECT 'tptrh-' || replace(gen_random_uuid()::text, '-', ''),
       v.package_key, v.category, v.id, 'migration_401', 'initial_seed', 'initial_seed'
FROM tenant_package_template_versions v
WHERE v.status = 'approved'
  AND NOT EXISTS (SELECT 1 FROM tenant_package_template_current_history h WHERE h.version_id = v.id);

COMMIT;

-- Verification:
--   SELECT package_key, category, version, status FROM tenant_package_template_versions;
--   SELECT package_key, category, reason FROM tenant_package_template_current;
--   SELECT conname FROM pg_constraint WHERE conname LIKE '%tptv%' OR conrelid = 'tenant_package_template_versions'::regclass;
