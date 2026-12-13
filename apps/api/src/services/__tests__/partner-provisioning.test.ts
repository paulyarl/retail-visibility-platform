import { describe, it, expect, vi, beforeEach } from 'vitest';

// ====================
// MOCKS
// ====================

const { mockOrgs, mockTenants, mockUserOrgs, mockUserTenants, mockExecuteRaw, mockApply } = vi.hoisted(() => ({
  mockOrgs: { create: vi.fn() },
  mockTenants: { create: vi.fn(), findFirst: vi.fn() },
  mockUserOrgs: { findFirst: vi.fn(), create: vi.fn() },
  mockUserTenants: { create: vi.fn() },
  mockExecuteRaw: vi.fn(),
  mockApply: vi.fn(),
}));

vi.mock('../../prisma', () => ({
  prisma: {
    organizations_list: mockOrgs,
    tenants: mockTenants,
    user_organizations: mockUserOrgs,
    user_tenants: mockUserTenants,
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
  mockOrgs.create.mockImplementation(({ data }: any) => Promise.resolve({ ...data }));
  mockTenants.create.mockImplementation(({ data }: any) => Promise.resolve({ ...data }));
  mockApply.mockResolvedValue({});
  mockExecuteRaw.mockResolvedValue(1);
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
