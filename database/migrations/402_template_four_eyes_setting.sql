-- 402: Four-eyes approval control for the package template registry
-- Backs the admin UI switch at /settings/admin/platform ("Package Template
-- Governance"). TemplateRegistryService.approve reads this column; NOT NULL
-- DEFAULT true keeps the control strict out of the box — an operator relaxes
-- it deliberately via the UI during implementation/testing phases.

ALTER TABLE platform_settings_list
  ADD COLUMN IF NOT EXISTS template_four_eyes_required boolean NOT NULL DEFAULT true;
