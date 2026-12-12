-- 403: Persist who last changed platform_settings_list
-- The settings UI's "Last updated … by" line previously echoed the
-- requester's email — it now records the acting user's id on PUT and
-- reads it back on GET.

ALTER TABLE platform_settings_list
  ADD COLUMN IF NOT EXISTS updated_by varchar(255);
