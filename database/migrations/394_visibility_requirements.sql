-- 394 — Tenant visibility requirements engine + artifact visibility classes
-- (HALLMARK_FEATURES_NARRATIVE_RESTRUCTURE_SPEC §15.4 / Slice 6.7, decisions
-- recorded in §21 items 14–17, walkthrough 2026-12-16).
--
-- Requirements engine (operator decision: full engine, separate tables per
-- kind, full goal tracking):
--   tenant_surface_goals      — what visibility the merchant wants, with
--                               target dates, progress, parent/child
--                               hierarchy, and milestone links.
--   tenant_goal_milestones    — ordered milestones under a surface goal.
--   tenant_constraints        — facts about the merchant that bound the fit
--                               (existing website, POS system, budget
--                               posture, subscription aversion).
--   tenant_mode_preferences   — buying-mode affinity, per-surface or global.
--
-- Provenance rule (spec §1443): every row carries `source`
--   ('merchant_declared' | 'operator_entered' | 'observed') + `provenance`
--   JSONB (actor, note, observed_at, evidence ref). Inferred state must never
--   be presented as merchant intent — 'observed' rows are evidence, not goals.
--
-- Artifact visibility (operator decision: explicit column, not read-path
-- derivation): mkt_deliverables_list.visibility_class
--   ('customer' | 'internal' | 'restricted'), fail-closed default 'internal',
--   backfilled from delivery_status/sent_method/preview-token presence.
--   'restricted' is operator-set only — never auto-assigned.
--
-- Idempotent. Apply via:
--   cd apps/api && doppler run --config <env> -- node scripts/apply-sql-file.cjs ../../database/migrations/394_visibility_requirements.sql

BEGIN;

-- ─── Surface goals: what visibility the merchant wants ────────────────────
CREATE TABLE IF NOT EXISTS tenant_surface_goals (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    VARCHAR(255) NOT NULL,
  surface_key  TEXT        NOT NULL,           -- validated vs decision_matrix_surfaces.key at write time
  title        TEXT,
  status       TEXT        NOT NULL DEFAULT 'declared'
               CHECK (status IN ('declared','in_progress','satisfied','waived','archived')),
  progress     INTEGER     NOT NULL DEFAULT 0
               CHECK (progress >= 0 AND progress <= 100),
  weight       INTEGER     NOT NULL DEFAULT 1 CHECK (weight >= 1 AND weight <= 10),
  target_date  DATE,
  parent_id    UUID        REFERENCES tenant_surface_goals(id) ON DELETE SET NULL,
  source       TEXT        NOT NULL
               CHECK (source IN ('merchant_declared','operator_entered','observed')),
  provenance   JSONB       NOT NULL DEFAULT '{}'::jsonb,
  declared_by  TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tsg_tenant_status ON tenant_surface_goals (tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_tsg_parent ON tenant_surface_goals (parent_id) WHERE parent_id IS NOT NULL;

-- ─── Goal milestones: ordered steps under a surface goal ──────────────────
CREATE TABLE IF NOT EXISTS tenant_goal_milestones (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  goal_id      UUID        NOT NULL REFERENCES tenant_surface_goals(id) ON DELETE CASCADE,
  title        TEXT        NOT NULL,
  status       TEXT        NOT NULL DEFAULT 'pending'
               CHECK (status IN ('pending','in_progress','done','skipped')),
  target_date  DATE,
  sort_order   INTEGER     NOT NULL DEFAULT 0,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tgm_goal ON tenant_goal_milestones (goal_id, sort_order);

-- ─── Constraints: facts that bound the fit ────────────────────────────────
CREATE TABLE IF NOT EXISTS tenant_constraints (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       VARCHAR(255) NOT NULL,
  constraint_key  TEXT        NOT NULL,       -- existing_website | pos_system | budget_posture | subscription_aversion | other
  constraint_value TEXT,                      -- e.g. 'square', 'clover', 'low', 'yes'; free-text for 'other'
  note            TEXT,
  status          TEXT        NOT NULL DEFAULT 'active'
                  CHECK (status IN ('active','archived')),
  source          TEXT        NOT NULL
                  CHECK (source IN ('merchant_declared','operator_entered','observed')),
  provenance      JSONB       NOT NULL DEFAULT '{}'::jsonb,
  declared_by     TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tc_tenant ON tenant_constraints (tenant_id, status);

-- ─── Mode preferences: buying-mode affinity (per-surface or global) ───────
CREATE TABLE IF NOT EXISTS tenant_mode_preferences (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    VARCHAR(255) NOT NULL,
  surface_key  TEXT,                          -- NULL = applies to all surfaces
  mode_key     TEXT        NOT NULL,          -- validated vs decision_matrix_modes.key at write time
  strength     TEXT        NOT NULL DEFAULT 'preferred'
               CHECK (strength IN ('preferred','acceptable','avoid')),
  note         TEXT,
  status       TEXT        NOT NULL DEFAULT 'active'
               CHECK (status IN ('active','archived')),
  source       TEXT        NOT NULL
               CHECK (source IN ('merchant_declared','operator_entered','observed')),
  provenance   JSONB       NOT NULL DEFAULT '{}'::jsonb,
  declared_by  TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tmp_tenant ON tenant_mode_preferences (tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_tmp_surface ON tenant_mode_preferences (surface_key) WHERE surface_key IS NOT NULL;

-- ─── Artifact visibility classes ──────────────────────────────────────────
ALTER TABLE mkt_deliverables_list
  ADD COLUMN IF NOT EXISTS visibility_class TEXT NOT NULL DEFAULT 'internal';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'mkt_deliverables_visibility_class_check'
  ) THEN
    ALTER TABLE mkt_deliverables_list
      ADD CONSTRAINT mkt_deliverables_visibility_class_check
      CHECK (visibility_class IN ('customer','internal','restricted'));
  END IF;
END $$;

-- Backfill: customer-visible = delivered, explicitly sent, or reachable via a
-- live deliverable preview/gallery token. Everything else stays 'internal'
-- (fail-closed). 'restricted' is never auto-assigned.
UPDATE mkt_deliverables_list d
SET visibility_class = 'customer'
WHERE d.visibility_class = 'internal'
  AND (
    d.delivery_status = 'delivered'
    OR d.sent_method IS NOT NULL
    OR EXISTS (
      SELECT 1 FROM mkt_deliverable_preview_tokens t
      WHERE t.deliverable_id = d.id
    )
  );

CREATE INDEX IF NOT EXISTS idx_mkt_deliverables_visibility
  ON mkt_deliverables_list (visibility_class);

COMMIT;
