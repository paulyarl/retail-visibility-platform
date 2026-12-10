-- 390: Storefront sub-page/section config (surface page registry, spec
-- docs/SURFACE_PAGE_SECTION_REGISTRY_SPEC.md §2.5).
-- Sections live on the existing layouts settings row — same row as the
-- merchant's layout choice, edited together in one editor.
ALTER TABLE tenant_storefront_layouts_settings
  ADD COLUMN IF NOT EXISTS sections jsonb;
