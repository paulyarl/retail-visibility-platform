-- Migration 410: agency_client_invitations — the §9.5.2 consent-handshake
-- pending link.
--
-- Step 1 of the handshake: the agency triggers "Onboard client" and the
-- platform emails the merchant a consent link. The pending state lives HERE —
-- not on the tenant (organization_id is NOT yet set) and not in
-- agency_client_authorizations (which only carries actual consents).
-- On acceptance the row resolves to 'accepted', the authorization is written
-- (migration 409), and the tenant link activates per §9.5.1.
--
--   token_hash    — sha256 of the emailed consent token; the raw token only
--                   ever exists in the email/link
--   scope[]       — requested scopes, same vocabulary as authorizations
--   package_key / retail_price_cents — agency's intended package + retail
--                   price for the client (§9.5.1 metadata stamp on activation)
--   otp_*         — intake_verification proof: bcrypt-hashed 6-digit code,
--                   10-min expiry, attempts-capped (the claim-OTP pattern)
--
-- Statuses: pending → accepted | declined | cancelled | expired
-- ('expired' is resolved lazily — a pending row past expires_at reads as
-- expired and settles on first touch.)

BEGIN;

CREATE TABLE IF NOT EXISTS agency_client_invitations (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id     TEXT NOT NULL REFERENCES organizations_list(id) ON DELETE CASCADE,
  tenant_id           VARCHAR(255) NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,

  merchant_email      VARCHAR(255) NOT NULL,
  scope               TEXT[] NOT NULL,
  package_key         VARCHAR(64),
  retail_price_cents  INTEGER,

  token_hash          TEXT NOT NULL,
  status              VARCHAR(16) NOT NULL DEFAULT 'pending',

  invited_by          VARCHAR(255),
  invited_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at          TIMESTAMPTZ NOT NULL,
  resolved_at         TIMESTAMPTZ,

  otp_hash            TEXT,
  otp_expires_at      TIMESTAMPTZ,
  otp_attempts        INTEGER NOT NULL DEFAULT 0,

  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT aci_scope_valid CHECK (cardinality(scope) > 0 AND scope <@ ARRAY['claim','pos','billing','gbp']::text[]),
  CONSTRAINT aci_status_valid CHECK (status IN ('pending','accepted','declined','cancelled','expired')),
  CONSTRAINT aci_retail_nonnegative CHECK (retail_price_cents IS NULL OR retail_price_cents >= 0)
);

-- One live pending invite per (org, tenant) — re-inviting requires the
-- previous invite to resolve first (resend rotates the token in place).
CREATE UNIQUE INDEX IF NOT EXISTS aci_one_pending_per_pair
  ON agency_client_invitations (organization_id, tenant_id)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS aci_token_idx ON agency_client_invitations (token_hash) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS aci_tenant_idx ON agency_client_invitations (tenant_id) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS aci_org_idx ON agency_client_invitations (organization_id, status, invited_at);

COMMENT ON TABLE agency_client_invitations IS 'Pending agency→merchant consent links (AGENCY_ENGAGEMENT_SPEC §9.5.2 step 1). The emailed token + OTP carry the proof; acceptance writes agency_client_authorizations and activates tenant.organization_id.';

COMMIT;
