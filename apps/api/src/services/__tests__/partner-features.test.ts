import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockFeaturesFindMany, mockPurchasesFindMany, mockPurchasesCreate, mockPurchasesUpdateMany } = vi.hoisted(() => ({
  mockFeaturesFindMany: vi.fn(),
  mockPurchasesFindMany: vi.fn(),
  mockPurchasesCreate: vi.fn(),
  mockPurchasesUpdateMany: vi.fn(),
}));

vi.mock('../../prisma', () => ({
  prisma: {
    features_list: { findMany: mockFeaturesFindMany },
    tenant_feature_purchases: {
      findMany: mockPurchasesFindMany,
      create: mockPurchasesCreate,
      updateMany: mockPurchasesUpdateMany,
    },
  },
}));

vi.mock('../../logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() },
}));

import { PartnerFeatureService } from '../partner/PartnerFeatureService';

const svc = new PartnerFeatureService();

beforeEach(() => {
  vi.clearAllMocks();
  mockPurchasesUpdateMany.mockResolvedValue({ count: 1 });
  mockPurchasesCreate.mockResolvedValue({});
});

describe('setFeatures', () => {
  it('inserts new grants with source=agency_grant and grantor metadata', async () => {
    mockFeaturesFindMany.mockResolvedValue([{ key: 'integration_clover' }, { key: 'gbp_ai_response' }]);
    mockPurchasesFindMany.mockResolvedValue([]);

    const r = await svc.setFeatures({
      organizationId: 'org-1', tenantId: 'ten-1',
      grants: ['integration_clover', 'gbp_ai_response'],
      grantedBy: 'agency-user-1', reason: 'client request',
    });

    expect(r.granted).toEqual(['integration_clover', 'gbp_ai_response']);
    expect(mockPurchasesCreate).toHaveBeenCalledTimes(2);
    const data = mockPurchasesCreate.mock.calls[0][0].data;
    expect(data.source).toBe('agency_grant');
    expect(data.status).toBe('active');
    expect(data.metadata).toMatchObject({ grantedBy: 'agency-user-1', organizationId: 'org-1' });
  });

  it('reactivates a cancelled row instead of inserting a duplicate', async () => {
    mockFeaturesFindMany.mockResolvedValue([{ key: 'integration_clover' }]);
    mockPurchasesFindMany.mockResolvedValue([{ feature_key: 'integration_clover', status: 'cancelled' }]);

    const r = await svc.setFeatures({
      organizationId: 'org-1', tenantId: 'ten-1', grants: ['integration_clover'], grantedBy: 'u',
    });

    expect(r.reactivated).toEqual(['integration_clover']);
    expect(mockPurchasesCreate).not.toHaveBeenCalled();
    const upd = mockPurchasesUpdateMany.mock.calls[0][0];
    expect(upd.data.status).toBe('active');
    expect(upd.data.expires_at).toBeNull();
  });

  it('skips already-active grants', async () => {
    mockFeaturesFindMany.mockResolvedValue([{ key: 'integration_clover' }]);
    mockPurchasesFindMany.mockResolvedValue([{ feature_key: 'integration_clover', status: 'active' }]);
    const r = await svc.setFeatures({ organizationId: 'o', tenantId: 't', grants: ['integration_clover'] });
    expect(r.alreadyExists).toEqual(['integration_clover']);
    expect(mockPurchasesCreate).not.toHaveBeenCalled();
    expect(mockPurchasesUpdateMany).not.toHaveBeenCalled();
  });

  it('revocation sets status=cancelled on live rows only', async () => {
    mockFeaturesFindMany.mockResolvedValue([{ key: 'gbp_ai_response' }, { key: 'integration_clover' }]);
    mockPurchasesFindMany.mockResolvedValue([
      { feature_key: 'gbp_ai_response', status: 'active' },
      { feature_key: 'integration_clover', status: 'cancelled' },
    ]);
    const r = await svc.setFeatures({
      organizationId: 'o', tenantId: 't',
      revocations: ['gbp_ai_response', 'integration_clover'], grantedBy: 'u', reason: 'churn',
    });
    expect(r.revoked).toEqual(['gbp_ai_response']);
    expect(mockPurchasesUpdateMany).toHaveBeenCalledTimes(1);
    expect(mockPurchasesUpdateMany.mock.calls[0][0].data.status).toBe('cancelled');
  });

  it('reports keys that are not in features_list and skips them', async () => {
    mockFeaturesFindMany.mockResolvedValue([{ key: 'integration_clover' }]);
    mockPurchasesFindMany.mockResolvedValue([]);
    const r = await svc.setFeatures({
      organizationId: 'o', tenantId: 't', grants: ['integration_clover', 'integration_nrs'],
    });
    expect(r.invalid).toEqual(['integration_nrs']);
    expect(r.granted).toEqual(['integration_clover']);
  });
});
