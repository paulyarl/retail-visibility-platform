-- 443_special_hours_occasions.sql
-- Holiday awareness data model (docs/HOLIDAY_SPECIAL_HOURS_SPEC.md §3.1).
--
-- G1: @@unique([tenant_id, date]) made multi-period days impossible — a second
-- period on one date hit P2002 AFTER deleteMany had wiped the set. Rekey to
-- (tenant_id, date, period_index). Occasion columns let preset packs + the UI
-- group dates under a merchant-facing label ("Winter holidays").
--
-- Per repo discipline, verify the live constraint name before applying:
--   SELECT conname FROM pg_constraint WHERE conrelid='business_hours_special_list'::regclass;

ALTER TABLE business_hours_special_list
  ADD COLUMN IF NOT EXISTS period_index int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS holiday_key text NULL,
  ADD COLUMN IF NOT EXISTS occasion_label text NULL,
  ADD COLUMN IF NOT EXISTS recurs_annually boolean NOT NULL DEFAULT false;

ALTER TABLE business_hours_special_list
  DROP CONSTRAINT IF EXISTS business_hours_special_list_tenant_id_date_key;

-- Drop-then-add keeps the file re-runnable across envs where a prior apply
-- already created it (plain ADD CONSTRAINT fails on the second run).
ALTER TABLE business_hours_special_list
  DROP CONSTRAINT IF EXISTS business_hours_special_list_tenant_id_date_period_key;

ALTER TABLE business_hours_special_list
  ADD CONSTRAINT business_hours_special_list_tenant_id_date_period_key
  UNIQUE (tenant_id, date, period_index);
