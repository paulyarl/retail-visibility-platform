import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockQueryRaw, mockTenantsFindMany } = vi.hoisted(() => ({
  mockQueryRaw: vi.fn(),
  mockTenantsFindMany: vi.fn(),
}));

vi.mock('../../prisma', () => ({
  prisma: {
    $queryRaw: mockQueryRaw,
    tenants: { findMany: mockTenantsFindMany },
  },
}));

vi.mock('../../logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() },
}));

import { PartnerAnalyticsService } from '../partner/PartnerAnalyticsService';

const svc = new PartnerAnalyticsService();

beforeEach(() => {
  vi.clearAllMocks();
});

describe('PartnerAnalyticsService.resolve', () => {
  it('aggregates clients, consent, funnel and ledger revenue', async () => {
    mockTenantsFindMany.mockResolvedValue([
      { id: 't1', subscription_status: 'active', subscription_tier: 'growth', metadata: { agencyClient: true, pilot: true } },
      { id: 't2', subscription_status: 'active', subscription_tier: 'starter', metadata: { agencyClient: true } },
      { id: 't3', subscription_status: 'trialing', subscription_tier: 'starter', metadata: {} },
    ]);
    mockQueryRaw
      .mockResolvedValueOnce([{ tenant_id: 't1', scope: ['claim', 'billing'] }, { tenant_id: 't2', scope: ['claim'] }]) // authorizations
      .mockResolvedValueOnce([{ status: 'pending' }, { status: 'accepted' }, { status: 'accepted' }, { status: 'expired' }]) // invites
      .mockResolvedValueOnce([{ consumed: true }, { consumed: false }, { consumed: false }]) // claim tokens
      .mockResolvedValueOnce([{ period_cents: 39800n, lifetime_cents: 120000n, periods: 3n }]) // wholesale
      .mockResolvedValueOnce([{ accrued_cents: 9950n, paid_cents: 4000n, periods: 2n }]) // revshare
      .mockResolvedValueOnce([{ source: 'link' }, { source: 'link' }, { source: 'signup' }]); // referrals

    const a = await svc.resolve('org-1', '2026-11');

    expect(a.period).toBe('2026-11');
    expect(a.clients).toMatchObject({ total: 3, linked: 2, pilot: 1 });
    expect(a.clients.byStatus).toEqual({ active: 2, trialing: 1 });
    expect(a.clients.byTier).toEqual({ growth: 1, starter: 2 });
    expect(a.consent).toMatchObject({ authorized: 2, coveragePct: 100, byScope: { claim: 2, billing: 1 } });
    expect(a.funnel).toMatchObject({
      invitesPending: 1, invitesAccepted: 2, invitesExpired: 1,
      claimsPending: 2, claimsConverted: 1,
    });
    expect(a.revenue.wholesale).toEqual({ periodCents: 39800, lifetimeCents: 120000, periods: 3 });
    expect(a.revenue.revshare).toEqual({ accruedCents: 9950, paidCents: 4000, periods: 2 });
    expect(a.referrals).toEqual({ total: 3, bySource: { link: 2, signup: 1 } });
  });

  it('handles an empty org without divide-by-zero', async () => {
    mockTenantsFindMany.mockResolvedValue([]);
    mockQueryRaw
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ period_cents: 0n, lifetime_cents: 0n, periods: 0n }])
      .mockResolvedValueOnce([{ accrued_cents: 0n, paid_cents: 0n, periods: 0n }])
      .mockResolvedValueOnce([]);

    const a = await svc.resolve('org-1');
    expect(a.clients.total).toBe(0);
    expect(a.consent.coveragePct).toBe(0);
    expect(a.revenue.wholesale.lifetimeCents).toBe(0);
    expect(a.period).toMatch(/^\d{4}-\d{2}$/);
  });
});
