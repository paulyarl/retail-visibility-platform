import { describe, it, expect, vi, beforeEach } from 'vitest';
import crypto from 'crypto';

const { mockExecuteRaw, mockQueryRaw } = vi.hoisted(() => ({
  mockExecuteRaw: vi.fn(),
  mockQueryRaw: vi.fn(),
}));

vi.mock('../../prisma', () => ({
  prisma: { $executeRaw: mockExecuteRaw, $queryRaw: mockQueryRaw },
}));

import { PartnerApiKeyService } from '../partner/PartnerApiKeyService';

const sqlValues = (call: any[]) => call.slice(1);

describe('PartnerApiKeyService', () => {
  let svc: PartnerApiKeyService;

  beforeEach(() => {
    vi.clearAllMocks();
    mockExecuteRaw.mockResolvedValue(1);
    mockQueryRaw.mockResolvedValue([]);
    svc = new PartnerApiKeyService();
  });

  describe('mint', () => {
    it('returns a vsa_ key once and stores only the sha256 hash', async () => {
      mockQueryRaw
        .mockResolvedValueOnce([{ n: 0 }]) // active count
        .mockResolvedValueOnce([{ id: 'key-1', prefix: 'vsa_abc', status: 'active' }]); // insert
      const result = await svc.mint({ organizationId: 'org-1', label: 'prod', createdBy: 'u-1' });
      expect(result.ok).toBe(true);
      expect(result.key).toMatch(/^vsa_[0-9a-f]{48}$/);

      const insertCall = mockQueryRaw.mock.calls[1];
      const values = sqlValues(insertCall);
      expect(values[0]).toBe('org-1');
      expect(values[2]).toBe(crypto.createHash('sha256').update(result.key!).digest('hex'));
      // plaintext never reaches the DB
      expect(JSON.stringify(mockQueryRaw.mock.calls)).not.toContain(result.key!.slice(4));
    });

    it('refuses at the 10-key cap', async () => {
      mockQueryRaw.mockResolvedValueOnce([{ n: 10 }]);
      const result = await svc.mint({ organizationId: 'org-1', createdBy: 'u-1' });
      expect(result.ok).toBe(false);
      expect(result.error).toBe('key_limit_reached');
      expect(mockQueryRaw).toHaveBeenCalledTimes(1);
    });
  });

  describe('resolve', () => {
    it('returns the org for a known active key on an agency org', async () => {
      const key = 'vsa_' + 'a'.repeat(48);
      mockQueryRaw.mockResolvedValue([{ id: 'key-1', organization_id: 'org-1' }]);
      const resolved = await svc.resolve(key);
      expect(resolved).toEqual({ organizationId: 'org-1', keyId: 'key-1' });
      expect(sqlValues(mockQueryRaw.mock.calls[0])[0]).toBe(
        crypto.createHash('sha256').update(key).digest('hex'),
      );
    });

    it('returns null for malformed, unknown, or non-agency keys', async () => {
      expect(await svc.resolve('bad')).toBeNull();
      expect(await svc.resolve('')).toBeNull();
      mockQueryRaw.mockResolvedValue([]); // join+status filter found nothing
      expect(await svc.resolve('vsa_' + 'b'.repeat(48))).toBeNull();
    });
  });

  describe('revoke', () => {
    it('marks the key revoked for the owning org only', async () => {
      const ok = await svc.revoke('org-1', 'key-1');
      expect(ok).toBe(true);
      const values = sqlValues(mockExecuteRaw.mock.calls[0]);
      expect(values[0]).toBe('key-1');
      expect(values[1]).toBe('org-1');
    });
  });
});
