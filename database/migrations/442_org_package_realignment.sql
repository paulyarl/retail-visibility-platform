-- 442_org_package_realignment.sql
-- Org package realignment (docs/ORG_PACKAGE_REALIGNMENT_SPEC.md):
--   get_franchised        → organization tier   ("Get Franchised" — franchisor umbrella)
--   get_chain_bronze      → chain_starter       ("Get Chain Bronze")
--   get_chain_silver      → chain_professional  ("Get Chain Silver")
--   get_chain_gold        → chain_enterprise    ("Get Chain Gold")
--
-- expected_tier_key on an org-scope package asserts the ORGANIZATION's tier
-- (organizations_list.subscription_tier), not tier.tier_key — see the S1
-- amendment in TemplateValidationService.validate.

BEGIN;

-- Rebind get_franchised to the organization tier; display_name stays
-- 'Get Franchised' (defensive — idempotent whether or not the interim
-- 'Get Chain' rename ever applied).
UPDATE tenant_package_templates
SET display_name = 'Get Franchised',
    expected_tier_key = 'organization',
    updated_by = 'migration-442'
WHERE package_key = 'get_franchised';

-- Three chain packages — one bound package per chain_* rung (S1-enforceable).
INSERT INTO tenant_package_templates
  (id, package_key, display_name, expected_tier_key, scope, public_key, auto_apply, notes, created_by)
VALUES
  ('tpt_get_chain_bronze', 'get_chain_bronze', 'Get Chain Bronze', 'chain_starter',      'organization', 'chain_bronze', false, 'migration-442', 'migration-442'),
  ('tpt_get_chain_silver', 'get_chain_silver', 'Get Chain Silver', 'chain_professional', 'organization', 'chain_silver', false, 'migration-442', 'migration-442'),
  ('tpt_get_chain_gold',   'get_chain_gold',   'Get Chain Gold',   'chain_enterprise',   'organization', 'chain_gold',   false, 'migration-442', 'migration-442')
ON CONFLICT (package_key) DO UPDATE SET
  display_name      = EXCLUDED.display_name,
  expected_tier_key = EXCLUDED.expected_tier_key,
  scope             = EXCLUDED.scope,
  public_key        = EXCLUDED.public_key;

COMMIT;
