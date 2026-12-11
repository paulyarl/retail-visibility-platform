-- 396 — merchant_proof_list: real-merchant testimonial CMS (D6 + ruling 0.5.7,
-- MERCHANT_COMMUNICATION_PIVOT_EXECUTION_PLAN).
--
-- Feeds components/merchant/MerchantProofStrip (Phase 2) and /customers/[slug]
-- case studies (Phase 5). Composites are eliminated per D6: `is_composite`
-- stays in the schema for forward-compat but every row ships false.
--
-- Disclosure model (D6): incentive attaches to participation, never to
-- positive sentiment. `incentive_disclosed` marks rows whose merchant
-- received complimentary setup/service (Founding Merchant cohort); the strip
-- renders the badge + footnote from these flags — copy never hand-typed.
--
-- Provenance: `consented_at` + `consent_note` record permission-to-publish —
-- no row publishes without it.
--
-- Idempotent. Apply via:
--   cd apps/api && doppler run --config <env> -- node scripts/apply-sql-file.cjs ../../database/migrations/396_merchant_proof.sql

BEGIN;

CREATE TABLE IF NOT EXISTS merchant_proof_list (
  id                  UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           VARCHAR(255) REFERENCES tenants(id) ON DELETE SET NULL,

  -- Display payload (what MerchantProofStrip renders)
  merchant_name       VARCHAR(255) NOT NULL,
  business_name       VARCHAR(255) NOT NULL,
  business_slug       VARCHAR(255),                    -- /tenant/<slug> or /customers/<slug> link target
  photo_url           TEXT,
  rating              NUMERIC(2,1) CHECK (rating IS NULL OR (rating >= 0 AND rating <= 5)),
  quote               TEXT         NOT NULL,
  proof_type          VARCHAR(50)  NOT NULL DEFAULT 'testimonial'
                      CHECK (proof_type IN ('testimonial','metric','case_study')),
  outcome_metric      JSONB,                           -- {"label":"profiles corrected","value":"47"} — sourced numbers only

  -- Disclosure + badges (D6)
  is_composite        BOOLEAN      NOT NULL DEFAULT false,  -- schema keeps it; all rows ship false
  incentive_disclosed BOOLEAN      NOT NULL DEFAULT false,  -- merchant received complimentary setup/service
  founding_merchant   BOOLEAN      NOT NULL DEFAULT false,  -- renders "Founding Merchant" badge
  disclosure_text     TEXT,                               -- footnote override; default copy when NULL

  -- Consent provenance — a row must never publish without it
  consented_at        TIMESTAMPTZ,
  consent_note        TEXT,                             -- who gave permission, where captured

  -- Publishing lifecycle
  status              VARCHAR(20)  NOT NULL DEFAULT 'draft'
                      CHECK (status IN ('draft','published','archived')),
  display_order       INTEGER      NOT NULL DEFAULT 0,

  created_by          VARCHAR(255),
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ  NOT NULL DEFAULT now()
);

COMMENT ON TABLE merchant_proof_list IS
  'Real-merchant testimonial CMS for MerchantProofStrip + /customers case studies (D6/0.5.7). '
  'Composites eliminated — is_composite kept for forward-compat, always false. '
  'incentive_disclosed + founding_merchant drive badge/footnote rendering.';
COMMENT ON COLUMN merchant_proof_list.incentive_disclosed IS
  'D6: merchant received complimentary setup/service (e.g. Founding Merchant waived Launch Pack). Renders disclosure footnote.';
COMMENT ON COLUMN merchant_proof_list.consented_at IS
  'Permission-to-publish timestamp. Rows must not reach status=published without it.';

CREATE INDEX IF NOT EXISTS idx_merchant_proof_status_order
  ON merchant_proof_list (status, display_order);
CREATE INDEX IF NOT EXISTS idx_merchant_proof_tenant
  ON merchant_proof_list (tenant_id) WHERE tenant_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_merchant_proof_founding
  ON merchant_proof_list (founding_merchant) WHERE founding_merchant;

COMMIT;
