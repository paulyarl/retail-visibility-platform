-- 393 — Decision matrix control plane schema (HALLMARK_FEATURES_NARRATIVE_RESTRUCTURE_SPEC §15.4 / Slice 6.3).
--
-- Model (operator decision 2026-12-16, spec §4.3/§6.0):
--   surface = what the merchant wants (visibility priority)
--   mode    = how they obtain/pay for it (free | one_time | subscription | assisted)
--
-- Publishing model: working tables (surfaces/modes/cells) are the draft;
-- `decision_matrix_releases` stores immutable published snapshots (JSONB).
-- Publish = validate working set → write snapshot → mark prior published
-- release 'superseded'. Rollback = republish an older snapshot. Public reads
-- only the latest 'published' release; absent one, the API falls back to a
-- contract-derived matrix (shared/tier-contract.json) — no hardcoded offers.
--
-- Offer references on cells are validated at publish time against truth
-- sources (6.4): tier_key → subscription_tiers_list, feature_key →
-- bsaas_catalog/tenant_feature_purchases, service fulfillment → CRM linkage.
-- Prices are NEVER stored on cells — render resolves them from the referenced
-- source so the matrix cannot drift from billing truth.
--
-- Idempotent. Apply via:
--   cd apps/api && doppler run --config <env> -- node scripts/apply-sql-file.cjs ../../database/migrations/393_decision_matrix.sql

BEGIN;

-- ─── Surfaces: what the merchant wants (visibility priorities) ────────────
CREATE TABLE IF NOT EXISTS decision_matrix_surfaces (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  key          TEXT        NOT NULL,
  label        TEXT        NOT NULL,
  description  TEXT,
  journey_stage TEXT,               -- awareness | consideration | decision | retention (informational)
  sort_order   INTEGER     NOT NULL DEFAULT 0,
  is_active    BOOLEAN     NOT NULL DEFAULT true,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT decision_matrix_surfaces_key_unique UNIQUE (key)
);

-- ─── Modes: how the merchant obtains/pays (buying modes) ──────────────────
CREATE TABLE IF NOT EXISTS decision_matrix_modes (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  key             TEXT        NOT NULL,
  label           TEXT        NOT NULL,
  description     TEXT,
  is_operational  BOOLEAN     NOT NULL DEFAULT false,  -- publish gate: only operationally-real modes may carry compatible cells
  fulfillment_kind TEXT,         -- 'self_serve' | 'human_crm' | 'platform_ops' | NULL — assisted modes declare how delivery is recorded
  sort_order      INTEGER     NOT NULL DEFAULT 0,
  is_active       BOOLEAN     NOT NULL DEFAULT true,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT decision_matrix_modes_key_unique UNIQUE (key)
);

-- ─── Cells: surface × mode combinations ───────────────────────────────────
CREATE TABLE IF NOT EXISTS decision_matrix_cells (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  surface_id    UUID        NOT NULL REFERENCES decision_matrix_surfaces(id) ON DELETE CASCADE,
  mode_id       UUID        NOT NULL REFERENCES decision_matrix_modes(id) ON DELETE CASCADE,
  -- compatibility: 'compatible' renders an offer; 'unsupported' renders an
  -- honest gap; 'hidden' renders nothing. Never invent symmetrical offers.
  compatibility TEXT        NOT NULL DEFAULT 'hidden'
                CHECK (compatibility IN ('compatible','unsupported','hidden')),
  -- Offer references — at least one required when compatibility='compatible'.
  -- Exactly one primary path per cell; publish validation enforces truth.
  tier_key      TEXT,                 -- → subscription_tiers_list.tier_key (free/subscription)
  feature_key   TEXT,                 -- → bsaas_catalog.feature_key / tenant_feature_purchases (one_time/assisted)
  cta_label     TEXT,
  cta_href      TEXT,
  -- Evidence links/artifacts shown on the cell (docs, live surfaces, audits).
  evidence      JSONB       NOT NULL DEFAULT '[]'::jsonb,
  -- Publish-time validation results (written by the publish job, not by hand).
  validation    JSONB       NOT NULL DEFAULT '{}'::jsonb,
  notes         TEXT,
  sort_order    INTEGER     NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT decision_matrix_cells_surface_mode_unique UNIQUE (surface_id, mode_id),
  CONSTRAINT decision_matrix_cells_compat_check CHECK (
    compatibility <> 'compatible' OR tier_key IS NOT NULL OR feature_key IS NOT NULL
  )
);

CREATE INDEX IF NOT EXISTS idx_dmc_surface ON decision_matrix_cells (surface_id);
CREATE INDEX IF NOT EXISTS idx_dmc_mode ON decision_matrix_cells (mode_id);

-- ─── Releases: immutable published snapshots ──────────────────────────────
CREATE TABLE IF NOT EXISTS decision_matrix_releases (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  version       INTEGER     NOT NULL,
  status        TEXT        NOT NULL DEFAULT 'draft'
                CHECK (status IN ('draft','published','superseded','rolled_back')),
  snapshot      JSONB,                 -- full resolved matrix at publish time (surfaces+modes+cells+resolved offers)
  validation    JSONB       NOT NULL DEFAULT '{}'::jsonb,  -- publish-gate results
  published_by  TEXT,
  published_at  TIMESTAMPTZ,
  notes         TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT decision_matrix_releases_version_unique UNIQUE (version)
);

CREATE INDEX IF NOT EXISTS idx_dmr_status ON decision_matrix_releases (status, version DESC);

-- ─── Audit: admin draft/edit/publish/rollback trail ───────────────────────
CREATE TABLE IF NOT EXISTS decision_matrix_audit (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  actor       TEXT,
  action      TEXT        NOT NULL,    -- 'surface.upsert' | 'mode.upsert' | 'cell.upsert' | 'release.publish' | 'release.rollback' | 'release.supersede'
  entity_key  TEXT,                    -- surface/mode key or release version
  detail      JSONB       NOT NULL DEFAULT '{}'::jsonb,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_dma_created ON decision_matrix_audit (created_at DESC);

-- ─── Seed: surfaces (spec §806-808 visibility priorities) ─────────────────
INSERT INTO decision_matrix_surfaces (key, label, description, journey_stage, sort_order) VALUES
  ('presence',       'Be findable & correct',  'Claimed listing / place page — functional and operational presence.', 'awareness',     10),
  ('products',       'Make products visible',  'Google visibility, directory discovery, product surfaces — merchandise visibility.', 'consideration', 20),
  ('storefront',     'Own a storefront',       'Platform storefront, subdomain, custom domain — merchant-controlled surface.', 'decision',      30),
  ('commerce',       'Sell, reserve, pickup',  'Commerce and pickup capabilities — transactional surface.', 'decision',           40),
  ('scale',          'Scale locations',        'Multi-location organization controls — scale layer.', 'retention',               50)
ON CONFLICT (key) DO NOTHING;

-- ─── Seed: modes (spec §808; is_operational per §6.0 audit) ───────────────
INSERT INTO decision_matrix_modes (key, label, description, is_operational, fulfillment_kind, sort_order) VALUES
  ('free',         'Free',                    'Claim and correct the record at no cost — the directory_presence gateway.', true,  NULL,            10),
  ('one_time',     'One-time setup',          'Bounded deliverables billed once — catalog import, listing optimization, QR setup, storefront configuration.', true,  'self_serve',    20),
  ('subscription', 'Subscription / maintained','Recurring payment for continuously maintained surfaces — hosting, sync, freshness, measurement, support.', true, NULL,          30),
  ('assisted',     'Assisted / done-for-you',  'Human-delivered setup and optimization — platform services SKUs, human fulfillment via CRM.', true,  'human_crm',     40)
ON CONFLICT (key) DO NOTHING;

COMMIT;
