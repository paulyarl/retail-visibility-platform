import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockExecuteRaw, mockQueryRaw } = vi.hoisted(() => ({
  mockExecuteRaw: vi.fn(),
  mockQueryRaw: vi.fn(),
}));

vi.mock('../../prisma', () => ({
  prisma: { $executeRaw: mockExecuteRaw, $queryRaw: mockQueryRaw },
}));

import { PartnerProgramService } from '../partner/PartnerProgramService';

// mocked $executeRaw/$queryRaw get raw tagged-template args: (strings, ...values)
const sqlValues = (call: any[]) => call.slice(1);

describe('PartnerProgramService', () => {
  let svc: PartnerProgramService;

  beforeEach(() => {
    vi.clearAllMocks();
    mockExecuteRaw.mockResolvedValue(1);
    mockQueryRaw.mockResolvedValue([]);
    svc = new PartnerProgramService();
  });

  describe('hasOrgTab', () => {
    it('returns true when an org member holds an active org_tab grant', async () => {
      mockQueryRaw.mockResolvedValue([{ hit: 1 }]);
      expect(await svc.hasOrgTab('org-1', 'org_tab_white_label')).toBe(true);
      const call = mockQueryRaw.mock.calls[0];
      expect(call[0].join(' ')).toContain('tenant_feature_purchases');
      expect(sqlValues(call)).toContain('org-1');
      expect(sqlValues(call)).toContain('org_tab_white_label');
    });

    it('returns false with no grant', async () => {
      mockQueryRaw.mockResolvedValue([]);
      expect(await svc.hasOrgTab('org-1', 'org_tab_co_marketing')).toBe(false);
    });
  });

  describe('updateWhiteLabel', () => {
    it('merges validated fields into organizations_list.metadata.whiteLabel', async () => {
      const result = await svc.updateWhiteLabel('org-1', {
        brandName: 'Acme Platform',
        logoUrl: 'https://cdn.acme.com/logo.svg',
        primaryColor: '#1a56db',
        supportEmail: 'support@acme.com',
        storefrontDomain: 'shop.acme.com',
      });
      expect(result.ok).toBe(true);
      const call = mockExecuteRaw.mock.calls[0];
      expect(call[0].join(' ')).toContain('organizations_list');
      const merged = JSON.parse(sqlValues(call)[0]);
      expect(merged.whiteLabel.brandName).toBe('Acme Platform');
      expect(merged.whiteLabel.primaryColor).toBe('#1a56db');
      expect(sqlValues(call)[1]).toBe('org-1');
    });

    it('rejects non-https logo URLs and bad colors/domains before writing', async () => {
      expect((await svc.updateWhiteLabel('org-1', { logoUrl: 'http://insecure.example.com/x.png' })).ok).toBe(false);
      expect((await svc.updateWhiteLabel('org-1', { primaryColor: 'blue' })).ok).toBe(false);
      expect((await svc.updateWhiteLabel('org-1', { storefrontDomain: 'not a domain' })).ok).toBe(false);
      expect((await svc.updateWhiteLabel('org-1', { supportEmail: 'nope' })).ok).toBe(false);
      expect(mockExecuteRaw).not.toHaveBeenCalled();
    });
  });

  describe('createCoMarketingRequest', () => {
    it('inserts a submitted request and returns the row', async () => {
      mockQueryRaw.mockResolvedValue([{ id: 'req-1', type: 'webinar', status: 'submitted' }]);
      const result = await svc.createCoMarketingRequest({
        organizationId: 'org-1',
        type: 'webinar',
        title: 'How local shops get found',
        quarter: '2027-Q1',
        createdBy: 'user-1',
      });
      expect(result.ok).toBe(true);
      expect(result.request!.status).toBe('submitted');
      const values = sqlValues(mockQueryRaw.mock.calls[0]);
      expect(values[0]).toBe('org-1');
      expect(values[1]).toBe('webinar');
      expect(values[4]).toBe('2027-Q1');
      expect(values[5]).toBe('user-1');
    });

    it('validates type, title and quarter before touching the DB', async () => {
      expect((await svc.createCoMarketingRequest({ organizationId: 'o', type: 'hack', title: 'x' })).ok).toBe(false);
      expect((await svc.createCoMarketingRequest({ organizationId: 'o', type: 'webinar', title: '  ' })).ok).toBe(false);
      expect((await svc.createCoMarketingRequest({ organizationId: 'o', type: 'webinar', title: 'x', quarter: 'Q1-2027' })).ok).toBe(false);
      expect(mockQueryRaw).not.toHaveBeenCalled();
    });
  });
});
