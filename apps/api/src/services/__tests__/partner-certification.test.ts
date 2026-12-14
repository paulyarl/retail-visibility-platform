import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockExecuteRaw, mockQueryRaw } = vi.hoisted(() => ({
  mockExecuteRaw: vi.fn(),
  mockQueryRaw: vi.fn(),
}));

vi.mock('../../prisma', () => ({
  prisma: { $executeRaw: mockExecuteRaw, $queryRaw: mockQueryRaw },
}));

import { PartnerCertificationService, CERTIFICATION_MODULES } from '../partner/PartnerCertificationService';

const sqlValues = (call: any[]) => call.slice(1);
const REQUIRED = CERTIFICATION_MODULES.filter((m) => m.required).map((m) => m.key);

describe('PartnerCertificationService', () => {
  let svc: PartnerCertificationService;

  beforeEach(() => {
    vi.clearAllMocks();
    mockExecuteRaw.mockResolvedValue(1);
    mockQueryRaw.mockResolvedValue([]);
    svc = new PartnerCertificationService();
  });

  it('enroll upserts a row per (org, user)', async () => {
    mockQueryRaw.mockResolvedValue([{ id: 'e-1', status: 'enrolled' }]);
    const r = await svc.enroll('org-1', 'u-1');
    expect(r.ok).toBe(true);
    expect(sqlValues(mockQueryRaw.mock.calls[0]).slice(0, 2)).toEqual(['org-1', 'u-1']);
  });

  it('getStatus returns null when not enrolled and progress detail when enrolled', async () => {
    expect(await svc.getStatus('org-1', 'u-1')).toBeNull();
    mockQueryRaw.mockResolvedValue([{
      id: 'e-1', status: 'in_progress',
      progress: { platform_fundamentals: { completed_at: '2026-12-01T00:00:00Z' } },
    }]);
    const s = await svc.getStatus('org-1', 'u-1');
    expect(s.required_completed).toBe(1);
    expect(s.required_total).toBe(REQUIRED.length);
    expect(s.percent).toBe(25);
    expect(s.modules.find((m: any) => m.key === 'platform_fundamentals').completed_at).toBeTruthy();
  });

  it('completeModule rejects unknown modules and non-enrolled users before writing', async () => {
    expect((await svc.completeModule('o', 'u', 'nope')).error).toBe('unknown_module');
    mockQueryRaw.mockResolvedValue([]);
    expect((await svc.completeModule('o', 'u', 'platform_fundamentals')).error).toBe('not_enrolled');
    expect(mockExecuteRaw).not.toHaveBeenCalled();
  });

  it('first module moves enrolled → in_progress; last required module → completed', async () => {
    // in_progress path
    mockQueryRaw.mockResolvedValue([{ status: 'enrolled', progress: {} }]);
    const r1 = await svc.completeModule('o', 'u', 'platform_fundamentals');
    expect(r1.ok && r1.status).toBe('in_progress');
    let progress = JSON.parse(sqlValues(mockExecuteRaw.mock.calls[0])[0]);
    expect(progress.platform_fundamentals.completed_at).toBeTruthy();

    // completed path — all but one required done
    mockQueryRaw.mockResolvedValue([{
      status: 'in_progress',
      progress: Object.fromEntries(REQUIRED.slice(1).map((k) => [k, { completed_at: '2026-12-10T00:00:00Z' }])),
    }]);
    const r2 = await svc.completeModule('o', 'u', REQUIRED[0]);
    expect(r2.ok && r2.status).toBe('completed');
  });

  it('bonus module does not gate completion but records', async () => {
    mockQueryRaw.mockResolvedValue([{
      status: 'in_progress',
      progress: Object.fromEntries(REQUIRED.map((k) => [k, { completed_at: 'x' }])),
    }]);
    const r = await svc.completeModule('o', 'u', 'advanced_swis');
    expect(r.ok && r.status).toBe('completed'); // already done — stays completed
  });

  it('certify only issues from completed and mints a certificate_id', async () => {
    mockQueryRaw.mockResolvedValue([{ status: 'in_progress' }]);
    expect((await svc.certify('o', 'u', 'admin')).error).toBe('status_in_progress');

    mockQueryRaw.mockResolvedValue([{ status: 'completed' }]);
    const r = await svc.certify('o', 'u', 'admin');
    expect(r.ok && r.certificate_id).toMatch(/^VSC-\d{4}-[A-Z0-9]{6}$/);
    const values = sqlValues(mockExecuteRaw.mock.calls[0]);
    expect(values[0]).toBe(r.certificate_id);
  });
});
