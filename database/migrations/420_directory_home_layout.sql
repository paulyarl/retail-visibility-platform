-- 420: Persist the directory home layout variant
-- The appearance picker at /settings/admin/directory/appearance posted
-- features.directoryHomeLayout to /api/platform-settings, but no column or
-- features mapping existed — the save returned 200 and silently dropped the
-- value, leaving every visitor on the default 'discovery' variant.

ALTER TABLE platform_settings_list
  ADD COLUMN IF NOT EXISTS directory_home_layout varchar(20) NOT NULL DEFAULT 'discovery';
