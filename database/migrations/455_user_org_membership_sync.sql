-- 455 — automatic org membership from tenant membership
--
-- A user_tenants row on an org-member tenant should mean a user_organizations
-- row — chain owners (e.g. approved-as-chain claimants) were getting per-tenant
-- ownership but never landed in user_organizations, so org-scoped features
-- couldn't see them. Manual grants (organization-users.ts) and partner
-- provisioning covered their own paths; every other write path (claim accept,
-- invitation accept, onboarding, admin assignment, direct SQL) left the gap.
--
-- Two triggers close both directions:
--   1. user_tenants insert / tenant_id move  → grant membership for that tenant's org
--   2. tenants.organization_id attach        → grant membership to all existing members
--
-- Role maps 1:1 (OWNER→ORG_OWNER, ADMIN→ORG_ADMIN, VIEWER→ORG_VIEWER,
-- anything else→ORG_MEMBER), matching PartnerProvisioningService's
-- tenant-OWNER + ORG_OWNER convention. ON CONFLICT DO NOTHING — auto-grants
-- never clobber an explicit role, and per-tenant role differences resolve to
-- whichever link fired first (the backfill picks the strongest deterministically).
--
-- Deliberate asymmetry: no delete/revoke sync. Removing the last store link
-- can't distinguish an auto-granted row from a manually granted one, so org
-- membership outlives individual store removal — revoke explicitly via
-- DELETE /api/organizations/:orgId/users/:userId.
--
-- After running: cd apps/api && doppler run --config local -- npx prisma db pull && npx prisma generate

CREATE OR REPLACE FUNCTION sync_user_tenant_org_membership()
RETURNS trigger AS $$
DECLARE
  v_org_id varchar;
  v_org_role varchar;
BEGIN
  SELECT organization_id INTO v_org_id
  FROM tenants
  WHERE id = NEW.tenant_id;

  IF v_org_id IS NULL THEN
    RETURN NEW;
  END IF;

  v_org_role := CASE NEW.role
    WHEN 'OWNER' THEN 'ORG_OWNER'
    WHEN 'ADMIN' THEN 'ORG_ADMIN'
    WHEN 'VIEWER' THEN 'ORG_VIEWER'
    ELSE 'ORG_MEMBER'
  END;

  INSERT INTO user_organizations (id, user_id, organization_id, role)
  VALUES (
    'uorg-' || upper(substr(md5(v_org_id), 1, 3)) || '-' ||
      lower(substr(md5(NEW.user_id || v_org_id || random()::text || clock_timestamp()::text), 1, 8)),
    NEW.user_id,
    v_org_id,
    v_org_role
  )
  ON CONFLICT (user_id, organization_id) DO NOTHING;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS user_tenants_org_membership_sync ON user_tenants;
CREATE TRIGGER user_tenants_org_membership_sync
  AFTER INSERT OR UPDATE OF tenant_id ON user_tenants
  FOR EACH ROW EXECUTE FUNCTION sync_user_tenant_org_membership();

CREATE OR REPLACE FUNCTION sync_tenant_members_to_org()
RETURNS trigger AS $$
BEGIN
  IF NEW.organization_id IS NULL OR NEW.organization_id = OLD.organization_id THEN
    RETURN NEW;
  END IF;

  INSERT INTO user_organizations (id, user_id, organization_id, role)
  SELECT
    'uorg-' || upper(substr(md5(NEW.organization_id), 1, 3)) || '-' ||
      lower(substr(md5(ut.user_id || NEW.organization_id || random()::text || clock_timestamp()::text), 1, 8)),
    ut.user_id,
    NEW.organization_id,
    CASE ut.role
      WHEN 'OWNER' THEN 'ORG_OWNER'
      WHEN 'ADMIN' THEN 'ORG_ADMIN'
      WHEN 'VIEWER' THEN 'ORG_VIEWER'
      ELSE 'ORG_MEMBER'
    END
  FROM user_tenants ut
  WHERE ut.tenant_id = NEW.id
  ON CONFLICT (user_id, organization_id) DO NOTHING;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS tenants_org_membership_sync ON tenants;
CREATE TRIGGER tenants_org_membership_sync
  AFTER UPDATE OF organization_id ON tenants
  FOR EACH ROW EXECUTE FUNCTION sync_tenant_members_to_org();

-- Backfill — every existing user_tenants row on an org-member tenant.
-- DISTINCT ON picks the strongest role when a user holds different roles on
-- different tenants of the same org (OWNER outranks ADMIN outranks the rest).
INSERT INTO user_organizations (id, user_id, organization_id, role)
SELECT DISTINCT ON (ut.user_id, t.organization_id)
  'uorg-' || upper(substr(md5(t.organization_id), 1, 3)) || '-' ||
    lower(substr(md5(ut.user_id || t.organization_id || random()::text || clock_timestamp()::text), 1, 8)),
  ut.user_id,
  t.organization_id,
  CASE ut.role
    WHEN 'OWNER' THEN 'ORG_OWNER'
    WHEN 'ADMIN' THEN 'ORG_ADMIN'
    WHEN 'VIEWER' THEN 'ORG_VIEWER'
    ELSE 'ORG_MEMBER'
  END
FROM user_tenants ut
JOIN tenants t ON t.id = ut.tenant_id
WHERE t.organization_id IS NOT NULL
ORDER BY ut.user_id, t.organization_id,
  CASE ut.role WHEN 'OWNER' THEN 0 WHEN 'ADMIN' THEN 1 ELSE 2 END
ON CONFLICT (user_id, organization_id) DO NOTHING;
