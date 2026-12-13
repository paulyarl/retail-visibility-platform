import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockQueryRaw, mockOrgsFindUnique, mockTenantsFindMany } = vi.hoisted(() => ({
  mockQueryRaw: vi.fn(),
  mockOrgsFindUnique: vi.fn(),
  mockTenantsFindMany: vi.fn(),
}));

vi.mock('../../prisma', () => ({
  prisma: {
    $queryRaw: mockQueryRaw,
    organizations_list: { findUnique: mockOrgsFindUnique },
    tenants: { findMany: mockTenantsFindMany },
  },
}));

import { PartnerContextService } from '../partner/PartnerContextService';

const svc = new PartnerContextService();

beforeEach(() => {
  vi.clearAllMocks();
  mockQueryRaw.mockResolvedValue([{ n: 0 }]);
});

describe('PartnerContextService.resolve', () => {
  it('resolves org identity, roster, and consent coverage', async () => {
    mockOrgsFindUnique.mockResolvedValue({
      id: 'org-1', name: 'Acme Agency',
      metadata: { type: 'agency', agencyTier: 'growth', billingMode: 'agency_billed', verticals: ['restaurant'] },
    });
    mockTenantsFindMany.mockResolvedValue([
      { id: 'hero-1', name: 'Acme HQ', metadata: { isHeroLocation: true } },
      { id: 'ten-1', name: 'Corner Shop', metadata: {} },
      { id: 'ten-2', name: 'Second Shop', metadata: {} },
    ]);
    mockQueryRaw
      .mockResolvedValueOnce([{ n: 2 }])  // consenting
      .mockResolvedValueOnce([{ n: 1 }]); // pending invites

    const ctx = await svc.resolve('org-1');
    expect(ctx).toMatchObject({
      agency_org_id: 'org-1',
      agency_name: 'Acme Agency',
      agency_tier: 'growth',
      billing_mode: 'agency_billed',
      whitelabel: false,
      hero_tenant_id: 'hero-1',
      client_count: 2,
      sample_client: 'Corner Shop',
      consenting_client_count: 2,
      pending_invite_count: 1,
      vertical: 'restaurant',
      certification_progress: null,
      pm_name: null,
    });
  });

  it('returns an empty bag for a missing org', async () => {
    mockOrgsFindUnique.mockResolvedValue(null);
    const ctx = await svc.resolve('org-nope');
    expect(ctx).toMatchObject({ agency_org_id: null, client_count: 0, whitelabel: false });
  });

  it('excludes the hero tenant from client counts', async () => {
    mockOrgsFindUnique.mockResolvedValue({ id: 'org-1', name: 'A', metadata: { type: 'agency' } });
    mockTenantsFindMany.mockResolvedValue([{ id: 'hero-1', name: 'HQ', metadata: { isHeroLocation: true } }]);
    const ctx = await svc.resolve('org-1');
    expect(ctx.client_count).toBe(0);
    expect(ctx.sample_client).toBeNull();
  });
});
