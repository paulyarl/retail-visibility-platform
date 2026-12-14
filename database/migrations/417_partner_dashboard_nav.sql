-- Migration 417: Partner-program navigation wiring across all three secured
-- dashboards (AGENCY_ENGAGEMENT_SPEC Phase 2 surface parity).
--
--   {admin}  /settings/admin sidebar → "Partner Program" group with scoped
--            children under /settings/admin/partner — the operator cockpit
--            for the previously API-only /api/admin/partner-* surfaces:
--            Agencies | AI Review | Co-Marketing | Certifications | Machine.
--   {all}    /settings sidebar       → "Partner Portal" → /partner/app
--            (ungated link — the portal shell renders the eligibility pitch
--            for non-agency accounts, which is the certification funnel).
--   {tenant} /t/{tenantId}/settings  → "Agency" child under "My Settings" →
--            /t/{tenantId}/settings/agency (managed-by-agency surface —
--            the page existed with no nav row anywhere).
--
-- Idempotent: stable ids + ON CONFLICT / NOT EXISTS guards. The tenant parent
-- is resolved by label ('My Settings') because custom-* ids differ between
-- environments (migration 076 precedent). Operators can still edit or reorder
-- rows in the Navigation Control Panel afterwards.

INSERT INTO navigation_links (id, label, href, icon, targets, sort_order, is_enabled, created_by, metadata) VALUES
  ('nav-partner-program',       'Partner Program',  '',                                   'building', '{admin}', 108,    true, 'agent',
   '{"hasChildren":true,"childrenKeys":["nav-partner-agencies","nav-partner-review","nav-partner-comarketing","nav-partner-certifications","nav-partner-machine"],"nestingLevel":0,"dynamicTemplate":"none"}'),
  ('nav-partner-agencies',      'Agencies',         '/settings/admin/partner',            '',         '{admin}', 108001, true, 'agent',
   '{"parentKey":"nav-partner-program","hasChildren":false,"childrenKeys":[],"nestingLevel":1,"dynamicTemplate":"none"}'),
  ('nav-partner-review',        'AI Review Queue',  '/settings/admin/partner?tab=review',        '',  '{admin}', 108002, true, 'agent',
   '{"parentKey":"nav-partner-program","hasChildren":false,"childrenKeys":[],"nestingLevel":1,"dynamicTemplate":"none"}'),
  ('nav-partner-comarketing',   'Co-Marketing',     '/settings/admin/partner?tab=comarketing',   '',  '{admin}', 108003, true, 'agent',
   '{"parentKey":"nav-partner-program","hasChildren":false,"childrenKeys":[],"nestingLevel":1,"dynamicTemplate":"none"}'),
  ('nav-partner-certifications','Certifications',   '/settings/admin/partner?tab=certifications','',  '{admin}', 108004, true, 'agent',
   '{"parentKey":"nav-partner-program","hasChildren":false,"childrenKeys":[],"nestingLevel":1,"dynamicTemplate":"none"}'),
  ('nav-partner-machine',       'Machine Surface',  '/settings/admin/partner?tab=machine',       '',  '{admin}', 108005, true, 'agent',
   '{"parentKey":"nav-partner-program","hasChildren":false,"childrenKeys":[],"nestingLevel":1,"dynamicTemplate":"none"}'),
  ('nav-partner-portal',        'Partner Portal',   '/partner/app',                            'team', '{all}',   70,     true, 'agent',
   '{"hasChildren":false,"childrenKeys":[],"nestingLevel":0,"dynamicTemplate":"none"}')
ON CONFLICT (id) DO NOTHING;

-- Tenant child under "My Settings" (parent resolved dynamically).
INSERT INTO navigation_links (id, label, href, icon, targets, sort_order, is_enabled, created_by, metadata)
SELECT
  'nav-tenant-agency',
  'Agency',
  '/t/{tenantId}/settings/agency',
  'building',
  '{tenant}',
  8060,
  true,
  'agent',
  jsonb_build_object(
    'parentKey', p.id,
    'hasChildren', false,
    'childrenKeys', '[]'::jsonb,
    'nestingLevel', 1,
    'dynamicTemplate', 'none'
  )
FROM navigation_links p
WHERE p.label = 'My Settings'
  AND 'tenant' = ANY(p.targets)
  AND p.metadata->>'parentKey' IS NULL
  AND NOT EXISTS (SELECT 1 FROM navigation_links WHERE id = 'nav-tenant-agency');

-- Register the child in the parent's childrenKeys + hasChildren flag.
UPDATE navigation_links p
SET metadata = jsonb_set(
      jsonb_set(COALESCE(p.metadata, '{}'::jsonb), '{hasChildren}', 'true'::jsonb),
      '{childrenKeys}',
      COALESCE(p.metadata->'childrenKeys', '[]'::jsonb) || to_jsonb('nav-tenant-agency'::text)
    ),
    updated_at = now()
WHERE p.label = 'My Settings'
  AND 'tenant' = ANY(p.targets)
  AND p.metadata->>'parentKey' IS NULL
  AND NOT (COALESCE(p.metadata->'childrenKeys', '[]'::jsonb) ? 'nav-tenant-agency');
