-- 452: Directory entry — per-channel email display switch
--
-- The Contact Us panel on a claimed directory entry renders address, phone,
-- email and WhatsApp under the master storefront_contact switch — but every
-- channel except email already had its own display lever (address rides
-- map/location display, WhatsApp has whatsapp_display, the external website
-- rides external_link_enabled). Email is the highest-abuse channel (a plain
-- mailto: is trivially scraped), so it gets its own pref:
--
--   tenant_directory_entry_settings.email_display
--     NULL  → show the email row (existing behavior — default on)
--     false → hide the email row inside the contact panel
--
-- Display chrome only — no tier feature key (same pattern as cta_display).
-- Resolved in DirectoryEntryOptionsResolver as
-- merchant_preferences.email_display !== false.
--
-- Idempotent — safe to re-run.

BEGIN;

ALTER TABLE tenant_directory_entry_settings
  ADD COLUMN IF NOT EXISTS email_display BOOLEAN;

COMMIT;
