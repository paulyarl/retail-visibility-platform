-- Migration 418: eligibility gates on the migration-417 partner nav rows.
--
-- Sidebar/tile gates follow the platform convention "platform admin sees
-- everything, then eligible users": the nav RBAC columns are sync (role
-- groups), but agency membership lives in user_organizations and
-- managed-by-agency lives on the tenant — both need an async resolution the
-- sync fields can't express. The gate flags therefore travel in metadata and
-- are enforced client-side:
--
--   metadata.requiredPartnerOrg        — UniversalNavContent drops the item
--                                        unless isPlatformAdmin || the user
--                                        resolves via GET /api/partner/me
--                                        (usePartnerEligibility). Applied to
--                                        the {all} "Partner Portal" link.
--   metadata.requiredManagedByAgency   — DynamicTenantSidebar drops the item
--                                        unless isPlatformAdmin || the tenant
--                                        resolves managed:true via
--                                        GET /api/partner/managed-badge/:id
--                                        (useManagedByAgency). Applied to the
--                                        {tenant} "Agency" link.
--
-- The /settings hub tile enforces the same gate through
-- accessOptions.requirePartnerOrg on CachedProtectedCard (not a nav row).
--
-- Idempotent: jsonb merge is a no-op on re-apply.

UPDATE navigation_links
SET metadata = COALESCE(metadata, '{}'::jsonb) || '{"requiredPartnerOrg": true}'::jsonb,
    updated_at = now()
WHERE id = 'nav-partner-portal'
  AND NOT COALESCE(metadata->>'requiredPartnerOrg', 'false')::boolean;

UPDATE navigation_links
SET metadata = COALESCE(metadata, '{}'::jsonb) || '{"requiredManagedByAgency": true}'::jsonb,
    updated_at = now()
WHERE id = 'nav-tenant-agency'
  AND NOT COALESCE(metadata->>'requiredManagedByAgency', 'false')::boolean;
