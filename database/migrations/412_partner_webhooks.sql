-- Migration 412: partner outbound webhooks — the §9.1 POST /api/partner/webhooks
-- event registration surface. Net-new outbound plumbing (inbound webhook
-- receivers under routes/webhooks/ are unrelated).
--
--   partner_webhook_endpoints  — registered HTTPS endpoints per agency org.
--     signing_secret is stored readable (Stripe-style: dashboards show it and
--     it can be rotated); it signs every delivery body via
--     X-VisibleShelf-Signature: sha256=<hmac>. events[] uses the curated
--     PartnerWebhookService vocabulary plus the '*' wildcard.
--   partner_webhook_deliveries — one row per (endpoint, event). The emit path
--     only inserts 'pending' rows; the partner-webhook-delivery job POSTs
--     them with exponential backoff (1m/5m/15m/1h, 5 attempts) so a burst of
--     client events never blocks the consent/link write paths.

BEGIN;

CREATE TABLE IF NOT EXISTS partner_webhook_endpoints (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id TEXT NOT NULL REFERENCES organizations_list(id) ON DELETE CASCADE,
  url             TEXT NOT NULL,
  signing_secret  TEXT NOT NULL,
  events          TEXT[] NOT NULL,
  status          VARCHAR(16) NOT NULL DEFAULT 'active',   -- active | disabled
  disabled_reason TEXT,
  created_by      VARCHAR(255),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT partner_webhook_endpoints_status_check
    CHECK (status IN ('active', 'disabled')),
  CONSTRAINT partner_webhook_endpoints_url_unique
    UNIQUE (organization_id, url)
);

CREATE INDEX IF NOT EXISTS idx_pwe_org
  ON partner_webhook_endpoints (organization_id);

CREATE TABLE IF NOT EXISTS partner_webhook_deliveries (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  endpoint_id     UUID NOT NULL REFERENCES partner_webhook_endpoints(id) ON DELETE CASCADE,
  organization_id TEXT NOT NULL,
  event_type      VARCHAR(40) NOT NULL,
  payload         JSONB NOT NULL,
  status          VARCHAR(16) NOT NULL DEFAULT 'pending',  -- pending | delivered | failed
  attempts        INTEGER NOT NULL DEFAULT 0,
  response_status INTEGER,
  last_error      TEXT,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  delivered_at    TIMESTAMPTZ,
  CONSTRAINT partner_webhook_deliveries_status_check
    CHECK (status IN ('pending', 'delivered', 'failed'))
);

-- The worker's due-delivery scan.
CREATE INDEX IF NOT EXISTS idx_pwd_due
  ON partner_webhook_deliveries (status, next_attempt_at)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_pwd_endpoint
  ON partner_webhook_deliveries (endpoint_id, created_at DESC);

COMMIT;
