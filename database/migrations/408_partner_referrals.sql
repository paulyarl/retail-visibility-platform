-- Migration 408: Partner referral attribution (AGENCY_ENGAGEMENT_SPEC §9.4/§9.5.1)
--
--   partner_referrals — durable referral attribution beyond `?ref=` analytics.
--     One row per (org, tenant) link event: the agency org that sourced the
--     tenant, the ref code that carried the click, and when it was attributed.
--     Written by the agency-signup path (§9.5.3) and the §9.5.1 client-link
--     path; `?ref=` alone is analytics-only and must never be the source of
--     truth for partner-sourced revenue.

BEGIN;

CREATE TABLE IF NOT EXISTS partner_referrals (
  id              TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  organization_id TEXT NOT NULL REFERENCES organizations_list(id) ON DELETE CASCADE,
  tenant_id       TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  ref_code        VARCHAR(128),                    -- 'partner_{id}' | utm ref | NULL for admin-assisted links
  source          VARCHAR(32) NOT NULL DEFAULT 'link',  -- 'signup' (agency's own signup ref) | 'link' (§9.5.1 client link)
  attributed_at   TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  metadata        JSONB,                           -- { utm_*, package_key, linked_by }
  created_at      TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT partner_referrals_link_unique
    UNIQUE (organization_id, tenant_id)
);

CREATE INDEX IF NOT EXISTS idx_pref_org
  ON partner_referrals (organization_id);
CREATE INDEX IF NOT EXISTS idx_pref_ref_code
  ON partner_referrals (ref_code);

COMMIT;
