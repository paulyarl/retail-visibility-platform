-- Migration 407: Partner billing ledgers (AGENCY_ENGAGEMENT_SPEC §9.4, D1/D3)
--
--   partner_wholesale_ledger — wholesale invoice line items: the billing TRUTH
--     for agency-billed clients (tenant.metadata.retailPrice is only a display
--     cache). One line per (org, tenant, period, package_key). Pilot clients
--     write a ZERO-value line with metadata.pilot=true (D3) — auditable,
--     never a missing row. Collection is out-of-band for pilot (D1): the job
--     accrues, an admin marks invoiced, payment is manual/Stripe invoice.
--
--   partner_revshare_ledger — platform-billed accrual: each paid
--     subscription_invoices row on a platform_billed member tenant accrues a
--     rev-share line owed TO the agency (retail_cents * share_pct). Payouts
--     stay manual for the first cycle (D4); status walks accrued→payable→paid.
--
-- wholesale_cents is captured at accrual time from the §4.1 map (provisional
-- per D10 — the repricing pass changes the map, never the ledger history).

BEGIN;

CREATE TABLE IF NOT EXISTS partner_wholesale_ledger (
  id              TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  organization_id TEXT NOT NULL REFERENCES organizations_list(id) ON DELETE CASCADE,
  tenant_id       TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  period          VARCHAR(7) NOT NULL,             -- 'YYYY-MM'
  package_key     VARCHAR(64) NOT NULL,            -- 'get_nearby' | 'whitelabel_flat' | bsaas key
  wholesale_cents INTEGER NOT NULL,                -- 0 = pilot comp line (D3)
  status          VARCHAR(20) NOT NULL DEFAULT 'accrued',
  metadata        JSONB,                           -- { pilot, retail_cents, prorate_days, rung }
  accrued_at      TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  invoiced_at     TIMESTAMPTZ(6),
  paid_at         TIMESTAMPTZ(6),
  created_at      TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT partner_wholesale_ledger_status_check
    CHECK (status IN ('accrued', 'invoiced', 'paid', 'void')),
  CONSTRAINT partner_wholesale_ledger_line_unique
    UNIQUE (organization_id, tenant_id, period, package_key)
);

CREATE INDEX IF NOT EXISTS idx_pwl_org_period
  ON partner_wholesale_ledger (organization_id, period);
CREATE INDEX IF NOT EXISTS idx_pwl_status
  ON partner_wholesale_ledger (status);
CREATE INDEX IF NOT EXISTS idx_pwl_tenant
  ON partner_wholesale_ledger (tenant_id);

CREATE TABLE IF NOT EXISTS partner_revshare_ledger (
  id              TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  organization_id TEXT NOT NULL REFERENCES organizations_list(id) ON DELETE CASCADE,
  tenant_id       TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  period          VARCHAR(7) NOT NULL,             -- 'YYYY-MM'
  invoice_id      TEXT NOT NULL REFERENCES subscription_invoices(id) ON DELETE CASCADE,
  retail_cents    INTEGER NOT NULL,                -- what the platform actually billed
  share_pct       NUMERIC(5,2) NOT NULL,           -- 20.00 | 25.00 | 30.00 (Y1); 15/20/25 renewal
  payout_cents    INTEGER NOT NULL,
  status          VARCHAR(20) NOT NULL DEFAULT 'accrued',
  metadata        JSONB,                           -- { rung, invoice_status }
  paid_at         TIMESTAMPTZ(6),
  created_at      TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT partner_revshare_ledger_status_check
    CHECK (status IN ('accrued', 'payable', 'paid', 'void')),
  CONSTRAINT partner_revshare_ledger_line_unique
    UNIQUE (organization_id, tenant_id, period, invoice_id)
);

CREATE INDEX IF NOT EXISTS idx_prl_org_period
  ON partner_revshare_ledger (organization_id, period);
CREATE INDEX IF NOT EXISTS idx_prl_status
  ON partner_revshare_ledger (status);
CREATE INDEX IF NOT EXISTS idx_prl_tenant
  ON partner_revshare_ledger (tenant_id);

COMMIT;

-- ============================================================
-- Verification (run manually)
-- ============================================================
-- SELECT * FROM partner_wholesale_ledger ORDER BY period DESC LIMIT 10;
-- SELECT organization_id, period, count(*), sum(wholesale_cents)
--   FROM partner_wholesale_ledger GROUP BY 1, 2;
--
-- Rollback:
-- BEGIN;
--   DROP TABLE IF EXISTS partner_revshare_ledger;
--   DROP TABLE IF EXISTS partner_wholesale_ledger;
-- COMMIT;
