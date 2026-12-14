import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockExecuteRaw, mockQueryRaw } = vi.hoisted(() => ({
  mockExecuteRaw: vi.fn(),
  mockQueryRaw: vi.fn(),
}));

vi.mock('../../prisma', () => ({
  prisma: { $executeRaw: mockExecuteRaw, $queryRaw: mockQueryRaw },
}));

import { AdminPartnerProgramService } from '../partner/AdminPartnerProgramService';

// mocked $executeRaw/$queryRaw get raw tagged-template args: (strings, ...values)
const sqlValues = (call: any[]) => call.slice(1);

describe('AdminPartnerProgramService', () => {
  let svc: AdminPartnerProgramService;

  beforeEach(() => {
    vi.clearAllMocks();
    mockExecuteRaw.mockResolvedValue(1);
    mockQueryRaw.mockResolvedValue([]);
    svc = new AdminPartnerProgramService();
  });

  describe('listAgencies', () => {
    it('scopes the list to metadata.type=agency and joins the four counts', async () => {
      await svc.listAgencies();
      const call = mockQueryRaw.mock.calls[0];
      const sql = call[0].join(' ');
      expect(sql).toContain("COALESCE(o.partner_type, o.metadata->>'type') = 'agency'");
      expect(sql).toContain('agency_client_authorizations');
      expect(sql).toContain('agency_client_invitations');
      expect(sql).toContain("t.metadata->>'agencyOrgId'");
    });
  });

  describe('listCoMarketing', () => {
    it('filters on status when given one', async () => {
      await svc.listCoMarketing('submitted');
      const call = mockQueryRaw.mock.calls[0];
      expect(call[0].join(' ')).toContain('r.status =');
      expect(sqlValues(call)).toContain('submitted');
    });

    it('lists unfiltered without a status', async () => {
      await svc.listCoMarketing(null);
      const sql = mockQueryRaw.mock.calls[0][0].join(' ');
      expect(sql).not.toContain('r.status =');
    });
  });

  describe('updateCoMarketingStatus', () => {
    it('writes a valid status and returns the touched count', async () => {
      expect(await svc.updateCoMarketingStatus('req-1', 'approved')).toBe(1);
      const call = mockExecuteRaw.mock.calls[0];
      expect(sqlValues(call)).toContain('approved');
      expect(sqlValues(call)).toContain('req-1');
    });

    it('refuses a status outside the admin vocabulary (-1 sentinel)', async () => {
      expect(await svc.updateCoMarketingStatus('req-1', 'submitted')).toBe(-1);
      expect(await svc.updateCoMarketingStatus('req-1', 'garbage')).toBe(-1);
      expect(mockExecuteRaw).not.toHaveBeenCalled();
    });
  });

  describe('machineSurface', () => {
    it('returns endpoints + deliveries + apiKeys without secrets', async () => {
      const surface = await svc.machineSurface();
      expect(surface).toEqual({ endpoints: [], deliveries: [], apiKeys: [] });
      const keySql = mockQueryRaw.mock.calls[2][0].join(' ');
      expect(keySql).toContain('partner_api_keys');
      expect(keySql).toContain('k.prefix');
      expect(keySql).not.toContain('key_hash');
      const deliverySql = mockQueryRaw.mock.calls[1][0].join(' ');
      expect(deliverySql).toContain('partner_webhook_deliveries');
      expect(deliverySql).not.toContain('d.payload');
    });
  });
});
