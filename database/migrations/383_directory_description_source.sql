-- Migration 383: merchant control over the About-this-listing narrative source.
--
-- The public place page composes its About section from two independent
-- inputs: the audit-composed public narrative (Tier-C-safe, generated from
-- business audits) and the merchant-editable seo_description. Previously the
-- audit narrative always won when present, so a merchant editing their
-- description in /t/:id/settings/directory never saw it on the public page —
-- a silent dead control.
--
-- description_source = 'auto'  → audit/seed-composed narrative wins (default,
--                                 preserves current behavior for every row)
-- description_source = 'owner' → the merchant's own seo_description wins
--
-- Read-time resolution lives in the public consolidated endpoint; nothing is
-- backfilled or rewritten.

ALTER TABLE directory_settings_list
  ADD COLUMN IF NOT EXISTS description_source TEXT NOT NULL DEFAULT 'auto';

COMMENT ON COLUMN directory_settings_list.description_source IS
  'auto = audit/seed-composed narrative; owner = merchant seo_description wins on public place page';
