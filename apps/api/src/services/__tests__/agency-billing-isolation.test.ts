import { describe, it, expect, vi, beforeEach } from 'vitest';

// ====================
// MOCKS
// ====================

const { mockTenants, mockOrgs } = vi.hoisted(() => ({
  mockTenants: {
    findUnique: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
  },
  mockOrgs: {
    findUnique: vi.fn(),
    findMany: vi.fn(),
  },
}));

vi.mock('../../prisma', () => ({
  prisma: {
    tenants: mockTenants,
    organizations_list: mockOrgs,
  },
}));

vi.mock('../../services/subscription/SubscriptionBillingService', () => ({
  getSubscriptionBillingService: () => ({
    chargePaymentMethod: vi.fn().mockResolvedValue({ success: true, transactionId: 'txn-1' }),
    getTierPricing: vi.fn().mockResolvedValue([]),
  }),
}));

vi.mock('../../services/subscription/BillingNotificationService', () => ({
  getBillingNotificationService: () => ({
    sendNotification: vi.fn().mockResolvedValue(undefined),
    createSubscriptionCrmTask: vi.fn().mockResolvedValue(undefined),
  }),
}));

vi.mock('../../services/EffectiveCapabilityResolver', () => ({
  invalidateEffectiveCapabilities: vi.fn(),
}));

vi.mock('../../logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() },
}));

import { isPlatformBilled, filterPlatformBilled } from '../subscription/AgencyBillingIsolation';
import { TrialManagementService } from '../subscription/TrialManagementService';

const AGENCY_ORG = { id: 'org-agency', metadata: { type: 'agency' } };
const CHAIN_ORG = { id: 'org-chain', metadata: { type: 'chain' } };

function tenantRow(overrides: Record<string, any> = {}) {
  return { id: 'tid-1', organization_id: null, metadata: null, ...overrides };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('isPlatformBilled — §9.6/D2 predicate', () => {
  it('returns true for a tenant with no organization', async () => {
    mockTenants.findUnique.mockResolvedValue(tenantRow());
    expect(await isPlatformBilled('tid-1')).toBe(true);
    expect(mockOrgs.findUnique).not.toHaveBeenCalled();
  });

  it('returns true when the tenant row is missing', async () => {
    mockTenants.findUnique.mockResolvedValue(null);
    expect(await isPlatformBilled('tid-missing')).toBe(true);
  });

  it('returns true for a member of a non-agency (chain) org even if stamped agency_billed', async () => {
    mockTenants.findUnique.mockResolvedValue(
      tenantRow({ organization_id: 'org-chain', metadata: { billingMode: 'agency_billed' } })
    );
    mockOrgs.findUnique.mockResolvedValue(CHAIN_ORG);
    expect(await isPlatformBilled('tid-1')).toBe(true);
  });

  it('returns false for an agency org member stamped agency_billed', async () => {
    mockTenants.findUnique.mockResolvedValue(
      tenantRow({ organization_id: 'org-agency', metadata: { billingMode: 'agency_billed' } })
    );
    mockOrgs.findUnique.mockResolvedValue(AGENCY_ORG);
    expect(await isPlatformBilled('tid-1')).toBe(false);
  });

  it('returns true for an agency org member stamped platform_billed (per-client override)', async () => {
    mockTenants.findUnique.mockResolvedValue(
      tenantRow({ organization_id: 'org-agency', metadata: { billingMode: 'platform_billed' } })
    );
    mockOrgs.findUnique.mockResolvedValue(AGENCY_ORG);
    expect(await isPlatformBilled('tid-1')).toBe(true);
  });

  it('fails open to platform billing when billingMode is absent (never silently unbills)', async () => {
    mockTenants.findUnique.mockResolvedValue(
      tenantRow({ organization_id: 'org-agency', metadata: { managedByAgency: true } })
    );
    mockOrgs.findUnique.mockResolvedValue(AGENCY_ORG);
    expect(await isPlatformBilled('tid-1')).toBe(true);
  });

  it('fails open when the org row cannot be loaded', async () => {
    mockTenants.findUnique.mockResolvedValue(
      tenantRow({ organization_id: 'org-gone', metadata: { billingMode: 'agency_billed' } })
    );
    mockOrgs.findUnique.mockResolvedValue(null);
    expect(await isPlatformBilled('tid-1')).toBe(true);
  });
});

describe('filterPlatformBilled — batch sweep filter', () => {
  it('returns the input unchanged when no tenant is org-linked', async () => {
    mockTenants.findMany.mockResolvedValue([]);
    expect(await filterPlatformBilled(['a', 'b', 'c'])).toEqual(['a', 'b', 'c']);
    expect(mockOrgs.findMany).not.toHaveBeenCalled();
  });

  it('drops only agency-billed members, keeps platform-billed siblings in the same org', async () => {
    mockTenants.findMany.mockResolvedValue([
      { id: 'agency-billed-1', organization_id: 'org-agency', metadata: { billingMode: 'agency_billed' } },
      { id: 'platform-billed-1', organization_id: 'org-agency', metadata: { billingMode: 'platform_billed' } },
      { id: 'no-mode', organization_id: 'org-agency', metadata: null },
      { id: 'chain-member', organization_id: 'org-chain', metadata: { billingMode: 'agency_billed' } },
    ]);
    mockOrgs.findMany.mockResolvedValue([AGENCY_ORG, CHAIN_ORG]);

    const result = await filterPlatformBilled([
      'agency-billed-1', 'platform-billed-1', 'no-mode', 'chain-member', 'unlinked',
    ]);
    expect(result).toEqual(['platform-billed-1', 'no-mode', 'chain-member', 'unlinked']);
  });
});

describe('TrialManagementService — agency-billed exclusions', () => {
  it('processTrialEnd keeps an agency-billed tenant in trial and never charges', async () => {
    mockTenants.findUnique.mockResolvedValue({
      subscription_tier: 'trial_discovery',
      subscription_status: 'trial',
      trial_ends_at: new Date(),
      trial_selected_tier: 'discovery',
      grace_ends_at: null,
      billing_payment_method_id: 'pm-1',
      trial_payment_retry_count: 0,
      manual_subscription_control: false,
      manual_subscription_expires_at: null,
      organization_id: 'org-agency',
      metadata: { billingMode: 'agency_billed' },
    });
    mockOrgs.findUnique.mockResolvedValue(AGENCY_ORG);

    const service = new TrialManagementService();
    const result = await service.processTrialEnd('tid-1');

    expect(result).toEqual({ success: true, charged: false, newStatus: 'trial' });
    expect(mockTenants.update).not.toHaveBeenCalled();
  });

  it('downgradeToExpired refuses to strip an agency-billed tenant', async () => {
    mockTenants.findUnique.mockResolvedValue({
      manual_subscription_control: false,
      manual_subscription_expires_at: null,
      organization_id: 'org-agency',
      metadata: { billingMode: 'agency_billed' },
    });
    mockOrgs.findUnique.mockResolvedValue(AGENCY_ORG);

    const service = new TrialManagementService();
    await service.downgradeToExpired('tid-1');

    expect(mockTenants.update).not.toHaveBeenCalled();
  });

  it('downgradeToExpired still runs for a platform-billed tenant in the same agency org', async () => {
    mockTenants.findUnique.mockResolvedValue({
      manual_subscription_control: false,
      manual_subscription_expires_at: null,
      organization_id: 'org-agency',
      metadata: { billingMode: 'platform_billed' },
    });
    mockOrgs.findUnique.mockResolvedValue(AGENCY_ORG);

    const service = new TrialManagementService();
    await service.downgradeToExpired('tid-1');

    expect(mockTenants.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ subscription_tier: 'directory_presence' }),
      })
    );
  });

  it('getTrialsEndingToday excludes agency-billed tenants from the sweep', async () => {
    mockTenants.findMany
      .mockResolvedValueOnce([{ id: 'normal' }, { id: 'agency-billed-1' }]) // trial query
      .mockResolvedValueOnce([{ id: 'agency-billed-1', organization_id: 'org-agency', metadata: { billingMode: 'agency_billed' } }]); // filter join
    mockOrgs.findMany.mockResolvedValue([AGENCY_ORG]);

    const service = new TrialManagementService();
    const ids = await service.getTrialsEndingToday();
    expect(ids).toEqual(['normal']);
  });
});
