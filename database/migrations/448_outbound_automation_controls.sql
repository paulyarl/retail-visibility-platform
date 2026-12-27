-- 448 — outbound_automation_controls: operator control plane for automated
-- outgoing messages (spec docs/LocalBiz/OUTBOUND_AUTOMATION_CONTROL_SPEC.md).
--
-- One row per registered sender. `enabled` is the operative gate — automated
-- send paths check it before emitting and short-circuit with a suppressed
-- counter bump instead of a send. `approved_at`/`approved_by` is the review
-- stamp: the dashboard badges senders that shipped enabled-but-unreviewed.
-- Missing rows are treated as enabled for already-live senders (no deploy
-- surprises); newly registered senders ship enabled=false in their own
-- migration so automation can't go out dark-unreviewed.
--
-- Idempotent. Apply via:
--   cd apps/api && doppler run --config <env> -- node scripts/apply-sql-file.cjs ../../database/migrations/448_outbound_automation_controls.sql

BEGIN;

CREATE TABLE IF NOT EXISTS outbound_automation_controls (
  sender_key          VARCHAR(80)  PRIMARY KEY,
  enabled             BOOLEAN      NOT NULL DEFAULT true,
  approved_at         TIMESTAMPTZ,
  approved_by         VARCHAR(255),
  review_note         TEXT,
  suppressed_count    INTEGER      NOT NULL DEFAULT 0,
  last_suppressed_at  TIMESTAMPTZ,
  updated_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_by          VARCHAR(255)
);

-- Already-live senders: enabled=true (grandfathered), approved_at NULL so the
-- dashboard flags them as awaiting operator review.
INSERT INTO outbound_automation_controls (sender_key, enabled)
VALUES
  ('seed_owner_invite', true),
  ('seed_group_invite', true),
  ('seed_claim_invite', true)
ON CONFLICT (sender_key) DO NOTHING;

COMMIT;
