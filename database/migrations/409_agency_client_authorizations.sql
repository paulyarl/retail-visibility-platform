-- Migration 409: agency_client_authorizations — the consent-of-record store
-- (AGENCY_ENGAGEMENT_SPEC §9.4/§9.5.0)
--
-- Canonical record that a merchant authorized an agency to act on their
-- behalf (claim a listing, connect POS, manage billing, manage GBP). This is
-- the store — directory_presence_seeds.claim_activity is only a mirror
-- (appended when the tenant has a seed); the authorization never depends on
-- one, because tenants created via signup/POS import/admin may have no seed.
--
--   scope[]          — what the merchant consented to: claim | pos | billing | gbp
--   consent_proof    — { kind: 'claim_activity' | 'intake_verification' |
--                      'signed_form' | 'portal_acceptance', ref }
--                      'signed_form' is the D6 pilot path (paper authorization
--                      inside the agency agreement, recorded by an admin)
--   legal_versions   — { terms, privacy } — CLAIM_LEGAL_DOCUMENTS versions the
--                      merchant accepted (portal/intake flows)
--   revoked_*        — merchant-initiated revocation (§9.5.2 step 5):
--                      revocation.link_disposition = 'cleared' | 'retained_read_only'

CREATE TABLE IF NOT EXISTS agency_client_authorizations (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  TEXT NOT NULL REFERENCES organizations_list(id) ON DELETE CASCADE,
  tenant_id        VARCHAR(255) NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,

  scope            TEXT[] NOT NULL,
  consented_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  consented_by     VARCHAR(255),
  consent_proof    JSONB NOT NULL,
  legal_versions   JSONB,

  revoked_at       TIMESTAMPTZ,
  revoked_by       VARCHAR(255),
  revocation       JSONB,

  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT aca_scope_valid CHECK (cardinality(scope) > 0 AND scope <@ ARRAY['claim','pos','billing','gbp']::text[]),
  CONSTRAINT aca_revocation_shape CHECK (revoked_at IS NULL OR revocation IS NULL OR revocation ? 'link_disposition')
);

-- One live authorization per (org, tenant) pair — a new consent record
-- requires revoking the previous one (scope changes = revoke + re-record).
CREATE UNIQUE INDEX IF NOT EXISTS aca_one_active_per_pair
  ON agency_client_authorizations (organization_id, tenant_id)
  WHERE revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS aca_tenant_idx ON agency_client_authorizations (tenant_id) WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS aca_org_idx ON agency_client_authorizations (organization_id, revoked_at);

COMMENT ON TABLE agency_client_authorizations IS 'Consent-of-record for agency → merchant authority (claim/pos/billing/gbp). Every mutating agency action checks an active row covering the scope. claim_activity on the seed is a display mirror, not the store (AGENCY_ENGAGEMENT_SPEC §9.5.0).';
