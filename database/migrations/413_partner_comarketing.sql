-- 413: partner_comarketing_requests — Growth-tier co-marketing intake queue
-- (AGENCY_ENGAGEMENT_SPEC §6 co-marketing budget / joint activities). Partner
-- submits webinar / case-study / joint-campaign requests; Partner Ops works the
-- queue server-side. No admin UI yet — status transitions are operator-driven.
CREATE TABLE IF NOT EXISTS partner_comarketing_requests (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id TEXT NOT NULL REFERENCES organizations_list(id) ON DELETE CASCADE,
  type            TEXT NOT NULL CHECK (type IN ('webinar','case_study','joint_campaign','event','other')),
  title           TEXT NOT NULL,
  description     TEXT,
  quarter         TEXT,          -- 'YYYY-Qn' of the requested activity window
  status          TEXT NOT NULL DEFAULT 'submitted'
                  CHECK (status IN ('submitted','in_review','approved','declined','completed')),
  created_by      TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS partner_comarketing_requests_org_idx
  ON partner_comarketing_requests (organization_id, created_at DESC);
