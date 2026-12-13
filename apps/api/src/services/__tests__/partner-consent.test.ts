import { describe, it, expect, vi, beforeEach } from 'vitest';

// ====================
// MOCKS
// ====================

const { mockExecuteRaw, mockQueryRaw } = vi.hoisted(() => ({
  mockExecuteRaw: vi.fn(),
  mockQueryRaw: vi.fn(),
}));

vi.mock('../../prisma', () => ({
  prisma: {
    $executeRaw: mockExecuteRaw,
    $queryRaw: mockQueryRaw,
  },
}));

vi.mock('../../logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() },
}));

import { PartnerConsentService } from '../partner/PartnerConsentService';

const svc = new PartnerConsentService();

function sqlValues(call: any): any[] {
  // mocked $executeRaw/$queryRaw get raw tagged-template args: (strings, ...values)
  return call.slice(1);
}

beforeEach(() => {
  vi.clearAllMocks();
  mockExecuteRaw.mockResolvedValue(1);
  mockQueryRaw.mockResolvedValue([]);
});

describe('hasScope', () => {
  it('returns true when an active row covers the scope', async () => {
    mockQueryRaw.mockResolvedValue([{ n: 1 }]);
    await expect(svc.hasScope('org-1', 'ten-1', 'billing')).resolves.toBe(true);
  });

  it('returns false with no active row', async () => {
    await expect(svc.hasScope('org-1', 'ten-1', 'pos')).resolves.toBe(false);
  });

  it('filters on revoked_at IS NULL and the requested scope', async () => {
    mockQueryRaw.mockResolvedValue([]);
    await svc.hasScope('org-1', 'ten-1', 'gbp');
    const call = mockQueryRaw.mock.calls[0];
    const text = call[0].join(' ');
    expect(text).toContain('revoked_at IS NULL');
    expect(sqlValues(call)).toContain('gbp');
  });
});

describe('recordAuthorization', () => {
  const input = {
    organizationId: 'org-1',
    tenantId: 'ten-1',
    scope: ['claim', 'gbp'] as ('claim' | 'gbp')[],
    consentedBy: 'merchant-user-1',
    consentProof: { kind: 'signed_form' as const, ref: 'agreement-v1.pdf' },
    legalVersions: { terms: '2026-01', privacy: '2026-01' },
  };

  it('inserts the canonical record with scope + proof + legal versions', async () => {
    mockQueryRaw
      .mockResolvedValueOnce([{ id: 'aca-1', ...input }]) // insert returning
      .mockResolvedValueOnce([]); // seed lookup (no seed → no mirror)
    const row = await svc.recordAuthorization(input);
    expect(row.id).toBe('aca-1');

    const insertCall = mockQueryRaw.mock.calls[0];
    const values = sqlValues(insertCall);
    expect(values[0]).toBe('org-1');
    expect(values[1]).toBe('ten-1');
    expect(values[2]).toEqual(['claim', 'gbp']);
    expect(values[3]).toBe('merchant-user-1');
    expect(JSON.parse(values[4])).toEqual({ kind: 'signed_form', ref: 'agreement-v1.pdf' });
    expect(JSON.parse(values[5])).toEqual({ terms: '2026-01', privacy: '2026-01' });
  });

  it('rejects empty and invalid scopes before touching the DB', async () => {
    await expect(svc.recordAuthorization({ ...input, scope: [] as any })).rejects.toThrow('non-empty');
    await expect(svc.recordAuthorization({ ...input, scope: ['hack'] as any })).rejects.toThrow('invalid scope');
    expect(mockQueryRaw).not.toHaveBeenCalled();
  });

  it('stamps the managedByAgency display cache and mirrors to claim_activity when the tenant has a seed', async () => {
    mockQueryRaw
      .mockResolvedValueOnce([{ id: 'aca-1' }]) // insert returning
      .mockResolvedValueOnce([{ id: 'seed-9' }]); // seed lookup
    await svc.recordAuthorization(input);
    expect(mockExecuteRaw).toHaveBeenCalledTimes(2);

    // First write: tenant.metadata display cache (§9.5.1)
    const stampCall = mockExecuteRaw.mock.calls[0];
    expect(JSON.parse(sqlValues(stampCall)[0])).toEqual({ managedByAgency: true, agencyOrgId: 'org-1' });
    expect(sqlValues(stampCall)[1]).toBe('ten-1');

    // Second write: claim_activity mirror
    const mirrorCall = mockExecuteRaw.mock.calls[1];
    const json = JSON.parse(sqlValues(mirrorCall)[0])[0];
    expect(json.event).toBe('agency_authorization.accepted');
    expect(json.details.agencyOrgId).toBe('org-1');
    expect(sqlValues(mirrorCall)[1]).toBe('seed-9');
  });

  it('still stamps the display cache when the tenant has no seed row', async () => {
    mockQueryRaw
      .mockResolvedValueOnce([{ id: 'aca-1' }])
      .mockResolvedValueOnce([]);
    await svc.recordAuthorization(input);
    expect(mockExecuteRaw).toHaveBeenCalledTimes(1); // metadata stamp only — no seed to mirror to
    expect(JSON.parse(sqlValues(mockExecuteRaw.mock.calls[0])[0]).managedByAgency).toBe(true);
  });
});

describe('revokeAuthorization', () => {
  it('sets revoked_at, clears the display cache, and mirrors the revocation event', async () => {
    // seed lookup returns the seed; the webhook endpoint scan returns none.
    mockQueryRaw.mockImplementation((...args: any[]) =>
      args[0].join(' ').includes('partner_webhook_endpoints') ? [] : [{ id: 'seed-9' }]);
    const n = await svc.revokeAuthorization({
      organizationId: 'org-1',
      tenantId: 'ten-1',
      revokedBy: 'merchant-user-1',
      reason: 'direct transfer',
      linkDisposition: 'cleared',
    });
    expect(n).toBe(1);
    expect(mockExecuteRaw).toHaveBeenCalledTimes(3);

    const updateCall = mockExecuteRaw.mock.calls[0];
    expect(sqlValues(updateCall)[0]).toBe('merchant-user-1');
    expect(JSON.parse(sqlValues(updateCall)[1])).toEqual({ reason: 'direct transfer', link_disposition: 'cleared' });

    const clearCall = mockExecuteRaw.mock.calls[1];
    expect(JSON.parse(sqlValues(clearCall)[0])).toEqual({ managedByAgency: false });
    expect(sqlValues(clearCall)[1]).toBe('ten-1');

    const mirrorCall = mockExecuteRaw.mock.calls[2];
    const json = JSON.parse(sqlValues(mirrorCall)[0])[0];
    expect(json.event).toBe('agency_authorization.revoked');
  });

  it('retained_read_only disposition keeps the display cache', async () => {
    mockQueryRaw.mockResolvedValue([]);
    await svc.revokeAuthorization({ organizationId: 'org-1', tenantId: 'ten-1', linkDisposition: 'retained_read_only' });
    expect(mockExecuteRaw).toHaveBeenCalledTimes(1); // authorization update only — no metadata clear, no mirror (no seed)
    expect(JSON.stringify(sqlValues(mockExecuteRaw.mock.calls[0])[1])).toContain('retained_read_only');
  });

  it('writes no mirror when nothing was revoked', async () => {
    mockExecuteRaw.mockResolvedValue(0);
    mockQueryRaw.mockResolvedValue([{ id: 'seed-9' }]);
    await svc.revokeAuthorization({ organizationId: 'org-1', tenantId: 'ten-1' });
    expect(mockExecuteRaw).toHaveBeenCalledTimes(1); // update only
  });
});
