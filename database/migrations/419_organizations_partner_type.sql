-- Migration 419: organizations_list.partner_type — partner kind as a real
-- column (AGENCY_ENGAGEMENT_SPEC §2.1a), promoted out of metadata->>'type'.
--
-- NULL           — a plain organization (multi-location chain)
-- 'agency'       — agency partner (manages client merchants; consent model)
-- 'white_label'  — white-label partner (resells the platform under their own
--                  brand — separate goal from agency, both external)
--
-- metadata.type stays written as a mirror during the transition; the column
-- is authoritative and readers use COALESCE(partner_type, metadata->>'type').

ALTER TABLE organizations_list
  ADD COLUMN IF NOT EXISTS partner_type TEXT;

UPDATE organizations_list
SET partner_type = metadata->>'type'
WHERE partner_type IS NULL
  AND metadata->>'type' IN ('agency', 'white_label');

ALTER TABLE organizations_list
  ADD CONSTRAINT organizations_list_partner_type_check
  CHECK (partner_type IS NULL OR partner_type IN ('agency', 'white_label'));

CREATE INDEX IF NOT EXISTS idx_organizations_list_partner_type
  ON organizations_list (partner_type)
  WHERE partner_type IS NOT NULL;
