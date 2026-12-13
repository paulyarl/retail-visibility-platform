import { describe, it, expect, vi, beforeEach } from 'vitest';

// ====================
// MOCKS
// ====================

const { mockOrgs, mockTenants, mockInvoices, mockExecuteRaw, mockQueryRaw } = vi.hoisted(() => ({
  mockOrgs: { findMany: vi.fn(), findUnique: vi.fn() },
  mockTenants: { findMany: vi.fn() },
  mockInvoices: { findMany: vi.fn() },
  mockExecuteRaw: vi.fn(),
  mockQueryRaw: vi.fn(),
}));

vi.mock('../../prisma', () => ({
  prisma: {
    organizations_list: mockOrgs,
    tenants: mockTenants,
    subscription_invoices: mockInvoices,
    $executeRaw: mockExecuteRaw,
    $queryRaw: mockQueryRaw,
  },
}));

vi.mock('../../logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() },
}));

import { PartnerLedgerService, periodRange } from '../partner/PartnerLedgerService';

const AGENCY_ORG = {
  id: 'org-agency',
  name: 'Test Agency',
  created_at: new Date(),
  metadata: { type: 'agency', agencyTier: 'certified' },
};

const PERIOD = '2026-12';

function sqlValues(call: any): any[] {
  // mocked $executeRaw gets raw tagged-template args: (strings, ...values)
  return call.slice(1);
}

function sqlText(call: any): string {
  return Array.isArray(call[0]) ? call[0].join(' ') : String(call[0]);
}

beforeEach(() => {
  vi.clearAllMocks();
  mockExecuteRaw.mockResolvedValue(1);
});

describe('periodRange', () => {
  it('returns UTC month bounds and day count', () => {
    const { start, end, daysInPeriod } = periodRange('2026-12');
    expect(start.toISOString()).toBe('2026-12-01T00:00:00.000Z');
    expect(end.toISOString()).toBe('2027-01-01T00:00:00.000Z');
    expect(daysInPeriod).toBe(31);
  });
});

describe('accrueWholesalePeriod — D1/D3 wholesale lines', () => {
  it('writes a $29 wholesale line for an agency-billed get_seen client', async () => {
    mockOrgs.findMany.mockResolvedValue([AGENCY_ORG]);
    mockTenants.findMany.mockResolvedValue([
      { id: 't-1', metadata: { billingMode: 'agency_billed', packageKey: 'get_seen' } },
    ]);

    const service = new PartnerLedgerService();
    const result = await service.accrueWholesalePeriod(PERIOD);

    expect(result.linesUpserted).toBe(1);
    expect(mockExecuteRaw).toHaveBeenCalledTimes(1);
    const values = sqlValues(mockExecuteRaw.mock.calls[0]);
    // org.id, tenant.id, period, packageKey, cents, 'accrued', meta
    expect(values[0]).toBe('org-agency');
    expect(values[1]).toBe('t-1');
    expect(values[3]).toBe('get_seen');
    expect(values[4]).toBe(2900);
  });

  it('writes a zero-value pilot line (D3) — auditable, never missing', async () => {
    mockOrgs.findMany.mockResolvedValue([AGENCY_ORG]);
    mockTenants.findMany.mockResolvedValue([
      { id: 't-pilot', metadata: { billingMode: 'agency_billed', packageKey: 'get_nearby', pilot: true } },
    ]);

    const service = new PartnerLedgerService();
    await service.accrueWholesalePeriod(PERIOD);

    const values = sqlValues(mockExecuteRaw.mock.calls[0]);
    expect(values[4]).toBe(0);
    expect(values[5]).toContain('"pilot":true');
  });

  it('skips platform-billed members (they belong on the revshare ledger)', async () => {
    mockOrgs.findMany.mockResolvedValue([AGENCY_ORG]);
    mockTenants.findMany.mockResolvedValue([
      { id: 't-pb', metadata: { billingMode: 'platform_billed', packageKey: 'get_seen' } },
      { id: 't-ab', metadata: { billingMode: 'agency_billed', packageKey: 'get_nearby' } },
    ]);

    const service = new PartnerLedgerService();
    const result = await service.accrueWholesalePeriod(PERIOD);

    expect(result.linesUpserted).toBe(1);
    const values = sqlValues(mockExecuteRaw.mock.calls[0]);
    expect(values[1]).toBe('t-ab');
    expect(values[4]).toBe(1900);
  });

  it('prorates a client linked mid-period', async () => {
    mockOrgs.findMany.mockResolvedValue([AGENCY_ORG]);
    mockTenants.findMany.mockResolvedValue([
      { id: 't-mid', metadata: { billingMode: 'agency_billed', packageKey: 'get_seen', linkedAt: '2026-12-16T00:00:00Z' } },
    ]);

    const service = new PartnerLedgerService();
    await service.accrueWholesalePeriod(PERIOD);

    const values = sqlValues(mockExecuteRaw.mock.calls[0]);
    // 16 days remaining of 31 → 2900 * 16/31 ≈ 1497
    expect(values[4]).toBe(Math.round((2900 * 16) / 31));
  });

  it('warns and skips an unknown package_key instead of guessing a price', async () => {
    mockOrgs.findMany.mockResolvedValue([AGENCY_ORG]);
    mockTenants.findMany.mockResolvedValue([
      { id: 't-x', metadata: { billingMode: 'agency_billed', packageKey: 'get_bogus' } },
    ]);

    const service = new PartnerLedgerService();
    const result = await service.accrueWholesalePeriod(PERIOD);

    expect(result.linesUpserted).toBe(0);
    expect(mockExecuteRaw).not.toHaveBeenCalled();
    expect(result.warnings[0]).toContain('get_bogus');
  });

  it('uses whitelabel_flat for a strategic whitelabel org regardless of packageKey', async () => {
    mockOrgs.findMany.mockResolvedValue([
      { ...AGENCY_ORG, metadata: { type: 'agency', agencyTier: 'strategic', whitelabel: true } },
    ]);
    mockTenants.findMany.mockResolvedValue([
      { id: 't-1', metadata: { billingMode: 'agency_billed', packageKey: 'get_scale' } },
    ]);

    const service = new PartnerLedgerService();
    await service.accrueWholesalePeriod(PERIOD);

    const values = sqlValues(mockExecuteRaw.mock.calls[0]);
    expect(values[3]).toBe('whitelabel_flat');
    expect(values[4]).toBe(4900);
  });
});

describe('accrueRevsharePeriod — platform-billed accrual', () => {
  it('accrues 20% Year-1 share on a certified agency org', async () => {
    mockOrgs.findMany.mockResolvedValue([AGENCY_ORG]); // created_at = now → year1
    mockTenants.findMany.mockResolvedValue([
      { id: 't-pb', metadata: { billingMode: 'platform_billed' } },
    ]);
    mockInvoices.findMany.mockResolvedValue([
      { id: 'inv-1', tenant_id: 't-pb', amount_cents: 4900 },
    ]);

    const service = new PartnerLedgerService();
    const result = await service.accrueRevsharePeriod(PERIOD);

    expect(result.linesUpserted).toBe(1);
    const values = sqlValues(mockExecuteRaw.mock.calls[0]);
    expect(values[4]).toBe(4900);        // retail_cents
    expect(values[5]).toBe(20);          // share_pct (certified y1)
    expect(values[6]).toBe(980);         // payout_cents = 20% of 4900
  });

  it('uses renewal rate for orgs older than a year', async () => {
    mockOrgs.findMany.mockResolvedValue([
      { ...AGENCY_ORG, created_at: new Date(Date.now() - 400 * 86400000) },
    ]);
    mockTenants.findMany.mockResolvedValue([
      { id: 't-pb', metadata: { billingMode: 'platform_billed' } },
    ]);
    mockInvoices.findMany.mockResolvedValue([
      { id: 'inv-1', tenant_id: 't-pb', amount_cents: 4900 },
    ]);

    const service = new PartnerLedgerService();
    await service.accrueRevsharePeriod(PERIOD);

    const values = sqlValues(mockExecuteRaw.mock.calls[0]);
    expect(values[5]).toBe(15);          // certified renewal
    expect(values[6]).toBe(735);
  });
});

describe('renderWholesaleInvoice — manual collection render (D1)', () => {
  it('aggregates lines and derives invoice status', async () => {
    mockOrgs.findUnique.mockResolvedValue({ id: 'org-agency', name: 'Test Agency', metadata: { agencyTier: 'certified' } });
    mockQueryRaw.mockResolvedValue([
      { id: 'l1', tenant_id: 't-1', tenant_name: 'Shop A', tenant_slug: 'shop-a', package_key: 'get_seen', wholesale_cents: 2900, status: 'accrued', metadata: { pilot: false } },
      { id: 'l2', tenant_id: 't-2', tenant_name: 'Shop B', tenant_slug: 'shop-b', package_key: 'get_nearby', wholesale_cents: 0, status: 'accrued', metadata: { pilot: true } },
    ]);

    const service = new PartnerLedgerService();
    const invoice = await service.renderWholesaleInvoice('org-agency', PERIOD);

    expect(invoice?.status).toBe('accrued');
    expect(invoice?.totalCents).toBe(2900);
    expect(invoice?.lineCount).toBe(2);
    expect(invoice?.lines[1].pilot).toBe(true);
  });
});

describe('status transitions', () => {
  it('markWholesaleStatus only moves accrued → invoiced', async () => {
    mockOrgs.findUnique.mockResolvedValue(null);
    const service = new PartnerLedgerService();
    await service.markWholesaleStatus('org-agency', PERIOD, 'invoiced');

    const sql = sqlText(mockExecuteRaw.mock.calls[0]);
    expect(sql).toContain("partner_wholesale_ledger");
    const values = sqlValues(mockExecuteRaw.mock.calls[0]);
    expect(values[0]).toBe('invoiced');
  });
});
