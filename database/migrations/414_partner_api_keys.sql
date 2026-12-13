-- 414: partner_api_keys — Agency API v1 credentials (AGENCY_ENGAGEMENT_SPEC
-- §9.1 "Build Agency API v1"). Bearer-token auth for the machine-facing
-- /api/v1/agency/* surface. Keys mint via the partner portal (session auth),
-- are shown once in plaintext, and are stored as sha256 hashes — the same
-- convention as partner webhook signing secrets (migration 412).
CREATE TABLE IF NOT EXISTS partner_api_keys (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id TEXT NOT NULL REFERENCES organizations_list(id) ON DELETE CASCADE,
  prefix          TEXT NOT NULL,                 -- 'vsa_' + 8 chars — display/lookup hint only
  key_hash        TEXT NOT NULL UNIQUE,          -- sha256 hex of the full key
  label           TEXT,
  status          TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','revoked')),
  last_used_at    TIMESTAMPTZ,
  created_by      TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at      TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS partner_api_keys_org_idx
  ON partner_api_keys (organization_id, created_at DESC);
