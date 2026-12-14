-- 416: partner_certifications — LMS enrollment per agency user
-- (AGENCY_ENGAGEMENT_SPEC §9.4). Self-serve module progress in `progress`
-- ({module_key: {completed_at}}); status advances enrolled → in_progress →
-- completed automatically; 'certified' is the human assessment step
-- (certificate_id minted at that point, never before).
CREATE TABLE IF NOT EXISTS partner_certifications (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id TEXT NOT NULL REFERENCES organizations_list(id) ON DELETE CASCADE,
  user_id         VARCHAR(255) NOT NULL,
  status          TEXT NOT NULL DEFAULT 'enrolled'
                  CHECK (status IN ('enrolled','in_progress','completed','certified','lapsed')),
  progress        JSONB NOT NULL DEFAULT '{}',
  enrolled_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at    TIMESTAMPTZ,
  certified_at    TIMESTAMPTZ,
  certificate_id  TEXT UNIQUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT pc_one_per_user UNIQUE (organization_id, user_id)
);

CREATE INDEX IF NOT EXISTS partner_certifications_org_idx
  ON partner_certifications (organization_id, status);
