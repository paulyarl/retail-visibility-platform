import { describe, it, expect, vi, beforeEach } from 'vitest';

// ====================
// MOCKS
// ====================

const { mockOrgs, mockTenants, mockUserOrgs, mockUserTenants, mockTfp, mockExecuteRaw, mockApply, mockAddDomain } = vi.hoisted(() => ({
  mockOrgs: { create: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
  mockTenants: { create: vi.fn(), findFirst: vi.fn(), findMany: vi.fn() },
  mockUserOrgs: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
  mockUserTenants: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
  mockTfp: { createMany: vi.fn() },
  mockExecuteRaw: vi.fn(),
  mockApply: vi.fn(),
  mockAddDomain: vi.fn(),
}));

vi.mock('../../prisma', () => ({
  prisma: {
    organizations_list: mockOrgs,
    tenants: mockTenants,
    user_organizations: mockUserOrgs,
    user_tenants: mockUserTenants,
    tenant_feature_purchases: mockTfp,
    $executeRaw: mockExecuteRaw,
  },
}));

vi.mock('../../audit', () => ({ audit: vi.fn().mockResolvedValue(undefined) }));
vi.mock('../SlugSingletonService', () => ({
  default: { generateSlug: vi.fn().mockResolvedValue('test-agency-abc123') },
}));
vi.mock('../TenantPackageTemplateService', () => ({
  TenantPackageTemplateService: { apply: mockApply },
}));
vi.mock('../CustomDomainService', () => ({
  customDomainService: { addDomain: mockAddDomain },
}));
vi.mock('../../logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() },
}));

import { PartnerProvisioningService } from '../partner/PartnerProvisioningService';

const INPUT = {
  userId: 'user-1',
  businessName: 'Main Street Digital',
  packageKey: 'partner_certified',
};

beforeEach(() => {
  vi.clearAllMocks();
  mockUserOrgs.findFirst.mockResolvedValue(null);
  mockUserTenants.findFirst.mockResolvedValue(null);
  mockOrgs.findUnique.mockResolvedValue(null);
  mockTenants.findMany.mockResolvedValue([]);
  mockOrgs.create.mockImplementation(({ data }: any) => Promise.resolve({ ...data }));
  mockOrgs.update.mockImplementation(({ data }: any) => Promise.resolve({ ...data }));
  mockTenants.create.mockImplementation(({ data }: any) => Promise.resolve({ ...data }));
  mockApply.mockResolvedValue({});
  mockExecuteRaw.mockResolvedValue(1);
  mockTfp.createMany.mockResolvedValue({ count: 0 });
  mockAddDomain.mockResolvedValue({ ok: true });
});

describe('templateKeyForPackage', () => {
  it('maps the partner public key to the org-scope template', () => {
    expect(PartnerProvisioningService.templateKeyForPackage('partner_certified')).toBe('get_agency');
    expect(PartnerProvisioningService.templateKeyForPackage('seen')).toBeNull();
    expect(PartnerProvisioningService.templateKeyForPackage('get_franchised')).toBeNull();
  });
});

describe('provision — §2.1a contract', () => {
  it('creates the org on the organization bag, agency_comped, Certified ceilings', async () => {
    const svc = new PartnerProvisioningService();
    await svc.provision(INPUT);

    const orgData = mockOrgs.create.mock.calls[0][0].data;
    expect(orgData.subscription_tier).toBe('organization');
    expect(orgData.subscription_status).toBe('agency_comped');
    expect(orgData.max_locations).toBe(10);
    expect(orgData.max_total_skus).toBe(5000);
    expect(orgData.metadata).toMatchObject({ type: 'agency', agencyTier: 'certified' });
  });

  it('creates a hero tenant on trial_organization flagged isHeroLocation', async () => {
    const svc = new PartnerProvisioningService();
    const result = await svc.provision(INPUT);

    const tenantData = mockTenants.create.mock.calls[0][0].data;
    expect(tenantData.subscription_tier).toBe('trial_organization');
    expect(tenantData.subscription_status).toBe('trial');
    expect(tenantData.organization_id).toBe(result.organization.id);
    expect(tenantData.metadata).toMatchObject({ isHeroLocation: true });
  });

  it('links the user as ORG_OWNER + tenant OWNER', async () => {
    const svc = new PartnerProvisioningService();
    await svc.provision(INPUT);

    expect(mockUserOrgs.create.mock.calls[0][0].data.role).toBe('ORG_OWNER');
    expect(mockUserTenants.create.mock.calls[0][0].data.role).toBe('OWNER');
  });

  it('applies get_agency on the hero tenant', async () => {
    const svc = new PartnerProvisioningService();
    const result = await svc.provision(INPUT);

    expect(mockApply).toHaveBeenCalledWith(result.tenant.id, 'get_agency', expect.objectContaining({ source: 'signup' }));
    expect(result.templateApplied).toBe(true);
  });

  it('writes a partner_referrals row when a ref arrives (§9.4 durable attribution)', async () => {
    const svc = new PartnerProvisioningService();
    await svc.provision({ ...INPUT, referral: 'partner_xyz' });

    expect(mockExecuteRaw).toHaveBeenCalledTimes(1);
    const call = mockExecuteRaw.mock.calls[0];
    const values = call.slice(1); // 'signup' is a SQL literal, not a parameter
    expect(values[2]).toBe('partner_xyz');                    // ref_code
    expect(values[3]).toContain('"package_key":"partner_certified"'); // metadata
  });

  it('skips the referral row when no attribution arrives', async () => {
    const svc = new PartnerProvisioningService();
    await svc.provision(INPUT);
    expect(mockExecuteRaw).not.toHaveBeenCalled();
  });

  it('survives a template-apply failure — org still provisioned, error surfaced', async () => {
    mockApply.mockRejectedValue(new Error('draft templates refuse prd apply'));
    const svc = new PartnerProvisioningService();
    const result = await svc.provision(INPUT);

    expect(result.organization.id).toBeTruthy();
    expect(result.templateApplied).toBe(false);
    expect(result.templateError).toContain('draft templates refuse prd apply');
  });

  it('is idempotent — an existing agency membership returns the org, no re-create', async () => {
    mockUserOrgs.findFirst.mockResolvedValue({
      organization_id: 'org-existing',
      organizations_list: { id: 'org-existing', name: 'Main Street Digital', metadata: { type: 'agency', agencyTier: 'certified' } },
    });
    mockTenants.findFirst.mockResolvedValue({ id: 't-hero', name: 'Main Street Digital', metadata: { isHeroLocation: true } });

    const svc = new PartnerProvisioningService();
    const result = await svc.provision(INPUT);

    expect(result.alreadyProvisioned).toBe(true);
    expect(result.organization.id).toBe('org-existing');
    expect(mockOrgs.create).not.toHaveBeenCalled();
    expect(mockApply).not.toHaveBeenCalled();
  });

  it('rejects a non-partner package key', async () => {
    const svc = new PartnerProvisioningService();
    await expect(svc.provision({ ...INPUT, packageKey: 'seen' })).rejects.toThrow('not a partner org-scope package');
  });
});

describe('provisionShell — admin/BD path', () => {
  it('provisions the same org+hero contract stamped admin_console, owner unassigned', async () => {
    const svc = new PartnerProvisioningService();
    const result = await svc.provisionShell({ creatorUserId: 'admin-1', businessName: 'BD Agency' });

    const orgData = mockOrgs.create.mock.calls[0][0].data;
    expect(orgData.subscription_status).toBe('agency_comped');
    expect(orgData.metadata).toMatchObject({ type: 'agency', agencyTier: 'certified', provisionedVia: 'admin_console', ownerPending: true });
    // The admin holds owner_id until assignPartnerOwner hands it off
    expect(orgData.owner_id).toBe('admin-1');
    expect(result.ownerAssigned).toBe(false);
    expect(result.tenant.id).toBeTruthy();
  });

  it('grants memberships to the resolved owner and skips ownerPending when supplied', async () => {
    const svc = new PartnerProvisioningService();
    const result = await svc.provisionShell({ creatorUserId: 'admin-1', businessName: 'BD Agency', ownerUserId: 'user-9' });

    expect(mockUserOrgs.create.mock.calls[0][0].data.user_id).toBe('user-9');
    expect(mockUserTenants.create.mock.calls[0][0].data.user_id).toBe('user-9');
    expect(result.ownerAssigned).toBe(true);
    expect(mockOrgs.create.mock.calls[0][0].data.metadata.ownerPending).toBeUndefined();
    expect(mockApply).toHaveBeenCalledWith(result.tenant.id, 'get_agency', expect.objectContaining({ source: 'operator' }));
  });

  it('is not idempotent across calls — operators may need multiple shells', async () => {
    const svc = new PartnerProvisioningService();
    await svc.provisionShell({ creatorUserId: 'admin-1', businessName: 'A' });
    await svc.provisionShell({ creatorUserId: 'admin-1', businessName: 'B' });
    expect(mockOrgs.create).toHaveBeenCalledTimes(2);
  });

  it('places an agency shell at the chosen rung — ceilings, agencyTier, rung tabs', async () => {
    const svc = new PartnerProvisioningService();
    const result = await svc.provisionShell({ creatorUserId: 'admin-1', businessName: 'BD Agency', rung: 'growth' });

    const orgData = mockOrgs.create.mock.calls[0][0].data;
    expect(orgData.partner_type).toBe('agency');
    expect(orgData.max_locations).toBe(25);
    expect(orgData.max_total_skus).toBe(15000);
    expect(orgData.metadata).toMatchObject({ type: 'agency', agencyTier: 'growth' });
    expect(result.rung).toBe('growth');

    const grants = mockTfp.createMany.mock.calls[0][0].data;
    expect(grants.map((g: any) => g.feature_key)).toEqual(['org_tab_co_marketing']);
    expect(grants[0].source).toBe('admin_grant');
  });

  it('certified shells write no rung-tab grants', async () => {
    const svc = new PartnerProvisioningService();
    await svc.provisionShell({ creatorUserId: 'admin-1', businessName: 'BD Agency' });
    expect(mockTfp.createMany).not.toHaveBeenCalled();
  });
});

describe('provisionShell — white_label kind', () => {
  it('provisions the white-label shell: column, ceilings, grants, domain', async () => {
    const svc = new PartnerProvisioningService();
    const result = await svc.provisionShell({
      creatorUserId: 'admin-1',
      businessName: 'Acme Commerce Co',
      partnerType: 'white_label',
      customDomain: 'Shop.AcmeBrand.com',
    });

    const orgData = mockOrgs.create.mock.calls[0][0].data;
    expect(orgData.partner_type).toBe('white_label');
    expect(orgData.max_locations).toBe(100);
    expect(orgData.max_total_skus).toBe(50000);
    expect(orgData.metadata.type).toBe('white_label');
    expect(orgData.metadata.agencyTier).toBeUndefined();
    expect(orgData.metadata.whiteLabel).toEqual({ storefrontDomain: 'shop.acmebrand.com' });
    expect(result.partnerType).toBe('white_label');
    expect(result.rung).toBeNull();

    // white_label tab + branding + domain capability — written directly so a
    // template-apply failure can't strand the domain requirement
    const grants = mockTfp.createMany.mock.calls[0][0].data;
    expect(grants.map((g: any) => g.feature_key)).toEqual(
      expect.arrayContaining(['org_tab_white_label', 'org_branding_control', 'storefront_domains_flexible']),
    );

    // required domain registered on the hero, pending verification
    expect(mockAddDomain).toHaveBeenCalledWith(result.tenant.id, 'shop.acmebrand.com');
    expect(result.domain).toEqual({ domain: 'shop.acmebrand.com', status: 'pending_verification' });
  });

  it('rejects a white-label shell with no usable domain', async () => {
    const svc = new PartnerProvisioningService();
    await expect(svc.provisionShell({
      creatorUserId: 'admin-1',
      businessName: 'Acme Commerce Co',
      partnerType: 'white_label',
    })).rejects.toThrow('invalid_domain');
    expect(mockOrgs.create).not.toHaveBeenCalled();
  });

  it('surfaces a domain-attach failure without failing the shell', async () => {
    mockAddDomain.mockResolvedValue({ ok: false, code: 'vercel_error', message: 'attach failed' });
    const svc = new PartnerProvisioningService();
    const result = await svc.provisionShell({
      creatorUserId: 'admin-1',
      businessName: 'Acme Commerce Co',
      partnerType: 'white_label',
      customDomain: 'shop.acmebrand.com',
    });
    expect(result.domain).toBeNull();
    expect(result.domainError).toBe('attach failed');
    expect(mockOrgs.create).toHaveBeenCalled();
  });
});

describe('assignPartnerOwner — assign later', () => {
  it('grants ORG_OWNER + hero OWNER and moves owner_id, clearing ownerPending', async () => {
    mockOrgs.findUnique.mockResolvedValue({ id: 'org-1', name: 'BD Agency', metadata: { type: 'agency', ownerPending: true }, owner_id: 'admin-1' });
    mockTenants.findMany.mockResolvedValue([{ id: 't-hero', metadata: { isHeroLocation: true } }]);

    const svc = new PartnerProvisioningService();
    const result = await svc.assignPartnerOwner('org-1', 'user-9', 'admin-1');

    expect(result.previousOwnerId).toBe('admin-1');
    expect(mockUserOrgs.create.mock.calls[0][0].data.role).toBe('ORG_OWNER');
    expect(mockUserTenants.create.mock.calls[0][0].data.role).toBe('OWNER');
    const update = mockOrgs.update.mock.calls[0][0].data;
    expect(update.owner_id).toBe('user-9');
    expect(update.metadata.ownerPending).toBe(false);
  });

  it('rejects a non-partner org', async () => {
    mockOrgs.findUnique.mockResolvedValue({ id: 'org-2', name: 'Chain', metadata: null, owner_id: 'x' });
    const svc = new PartnerProvisioningService();
    await expect(svc.assignPartnerOwner('org-2', 'user-9', 'admin-1')).rejects.toThrow('not_a_partner_org');
  });

  it('rejects a missing org', async () => {
    const svc = new PartnerProvisioningService();
    await expect(svc.assignPartnerOwner('org-gone', 'user-9', 'admin-1')).rejects.toThrow('partner_not_found');
  });
});
