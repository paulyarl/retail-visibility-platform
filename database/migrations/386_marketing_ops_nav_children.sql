-- Migration 386: Marketing Ops sidebar children in the navigation control panel.
--
-- The admin sidebar is database-first: once any injected rows exist, the
-- hardcoded fallback in AdminNavContent.tsx is ignored entirely. The
-- 'marketing-ops' parent row existed with zero children, so the module was
-- invisible in the sidebar and command palette beyond its parent link.
-- These rows mirror the module's NAV_ITEMS (marketing-ops-owned pages only —
-- the directory cross-links live under the Directory section) and make every
-- sub-page, including Signal Inventory, discoverable in the sidebar and the
-- Cmd+K palette (both read this table).
--
-- Idempotent: stable ids + ON CONFLICT DO NOTHING. Operators can still edit
-- or reorder rows in the Navigation Control Panel afterwards.

INSERT INTO navigation_links (id, label, href, icon, targets, sort_order, metadata) VALUES
  ('mktops-nav-coverage',             'Coverage',              '/settings/admin/marketing-ops/coverage',             '', '{admin}', 5001, '{"parentKey":"marketing-ops","hasChildren":false,"childrenKeys":[],"nestingLevel":1,"dynamicTemplate":"none"}'),
  ('mktops-nav-queue',                'Queue',                 '/settings/admin/marketing-ops/queue',                '', '{admin}', 5002, '{"parentKey":"marketing-ops","hasChildren":false,"childrenKeys":[],"nestingLevel":1,"dynamicTemplate":"none"}'),
  ('mktops-nav-search-demand',        'Search Demand',         '/settings/admin/marketing-ops/search-demand',        '', '{admin}', 5003, '{"parentKey":"marketing-ops","hasChildren":false,"childrenKeys":[],"nestingLevel":1,"dynamicTemplate":"none"}'),
  ('mktops-nav-communications',       'Communications',        '/settings/admin/marketing-ops/communications',       '', '{admin}', 5004, '{"parentKey":"marketing-ops","hasChildren":false,"childrenKeys":[],"nestingLevel":1,"dynamicTemplate":"none"}'),
  ('mktops-nav-proving-grounds',      'Proving Grounds',       '/settings/admin/marketing-ops/proving-grounds',      '', '{admin}', 5005, '{"parentKey":"marketing-ops","hasChildren":false,"childrenKeys":[],"nestingLevel":1,"dynamicTemplate":"none"}'),
  ('mktops-nav-campaigns',            'Campaigns',             '/settings/admin/marketing-ops/campaigns',            '', '{admin}', 5006, '{"parentKey":"marketing-ops","hasChildren":false,"childrenKeys":[],"nestingLevel":1,"dynamicTemplate":"none"}'),
  ('mktops-nav-recovery',             'Recovery',              '/settings/admin/marketing-ops/recovery',             '', '{admin}', 5007, '{"parentKey":"marketing-ops","hasChildren":false,"childrenKeys":[],"nestingLevel":1,"dynamicTemplate":"none"}'),
  ('mktops-nav-playbooks',            'Playbooks',             '/settings/admin/marketing-ops/playbooks',            '', '{admin}', 5008, '{"parentKey":"marketing-ops","hasChildren":false,"childrenKeys":[],"nestingLevel":1,"dynamicTemplate":"none"}'),
  ('mktops-nav-signals',              'Signal Inventory',      '/settings/admin/marketing-ops/signals',              '', '{admin}', 5009, '{"parentKey":"marketing-ops","hasChildren":false,"childrenKeys":[],"nestingLevel":1,"dynamicTemplate":"none"}'),
  ('mktops-nav-prompts',              'Prompts',               '/settings/admin/marketing-ops/prompts',              '', '{admin}', 5010, '{"parentKey":"marketing-ops","hasChildren":false,"childrenKeys":[],"nestingLevel":1,"dynamicTemplate":"none"}'),
  ('mktops-nav-intelligence-profiles','Intelligence Profiles', '/settings/admin/marketing-ops/intelligence-profiles','', '{admin}', 5011, '{"parentKey":"marketing-ops","hasChildren":false,"childrenKeys":[],"nestingLevel":1,"dynamicTemplate":"none"}'),
  ('mktops-nav-bronze-catalog',       'Bronze Catalog',        '/settings/admin/marketing-ops/bronze-catalog',       '', '{admin}', 5012, '{"parentKey":"marketing-ops","hasChildren":false,"childrenKeys":[],"nestingLevel":1,"dynamicTemplate":"none"}'),
  ('mktops-nav-openers',              'Openers',               '/settings/admin/marketing-ops/openers',              '', '{admin}', 5013, '{"parentKey":"marketing-ops","hasChildren":false,"childrenKeys":[],"nestingLevel":1,"dynamicTemplate":"none"}'),
  ('mktops-nav-follow-ups',           'Follow-Ups',            '/settings/admin/marketing-ops/follow-ups',           '', '{admin}', 5014, '{"parentKey":"marketing-ops","hasChildren":false,"childrenKeys":[],"nestingLevel":1,"dynamicTemplate":"none"}'),
  ('mktops-nav-split-tests',          'Split Tests',           '/settings/admin/marketing-ops/split-tests',          '', '{admin}', 5015, '{"parentKey":"marketing-ops","hasChildren":false,"childrenKeys":[],"nestingLevel":1,"dynamicTemplate":"none"}'),
  ('mktops-nav-deliverable-templates','Deliverable Templates', '/settings/admin/marketing-ops/deliverable-templates','', '{admin}', 5016, '{"parentKey":"marketing-ops","hasChildren":false,"childrenKeys":[],"nestingLevel":1,"dynamicTemplate":"none"}'),
  ('mktops-nav-branding',             'Branding',              '/settings/admin/marketing-ops/branding',             '', '{admin}', 5017, '{"parentKey":"marketing-ops","hasChildren":false,"childrenKeys":[],"nestingLevel":1,"dynamicTemplate":"none"}'),
  ('mktops-nav-filter-review',        'Filter Review',         '/settings/admin/marketing-ops/filter-review',        '', '{admin}', 5018, '{"parentKey":"marketing-ops","hasChildren":false,"childrenKeys":[],"nestingLevel":1,"dynamicTemplate":"none"}'),
  ('mktops-nav-scorecards',           'Scorecards',            '/settings/admin/marketing-ops/scorecards',           '', '{admin}', 5019, '{"parentKey":"marketing-ops","hasChildren":false,"childrenKeys":[],"nestingLevel":1,"dynamicTemplate":"none"}'),
  ('mktops-nav-gbp',                  'GBP Monitor',           '/settings/admin/marketing-ops/gbp',                  '', '{admin}', 5020, '{"parentKey":"marketing-ops","hasChildren":false,"childrenKeys":[],"nestingLevel":1,"dynamicTemplate":"none"}')
ON CONFLICT (id) DO NOTHING;

-- Mark the parent as having children so the control panel renders the expander.
UPDATE navigation_links
SET metadata = jsonb_set(coalesce(metadata, '{}'::jsonb), '{hasChildren}', 'true'::jsonb),
    updated_at = now()
WHERE id = 'marketing-ops';
