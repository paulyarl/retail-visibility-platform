-- P5: page/section config for the directory-entry surface (spec
-- docs/SURFACE_PAGE_SECTION_REGISTRY_SPEC.md §2.5). Same convention as
-- storefront: `sections` is a page-keyed SectionsConfig map; null → defaults.
-- The `place` surface piggybacks this row (same entity, own page set).

ALTER TABLE tenant_directory_entry_settings
  ADD COLUMN IF NOT EXISTS sections jsonb;
