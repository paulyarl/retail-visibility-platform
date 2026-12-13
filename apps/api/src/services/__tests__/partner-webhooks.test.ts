import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockExecuteRaw, mockQueryRaw, mockFetch } = vi.hoisted(() => ({
  mockExecuteRaw: vi.fn(),
  mockQueryRaw: vi.fn(),
  mockFetch: vi.fn(),
}));

vi.mock('../../prisma', () => ({
  prisma: { $executeRaw: mockExecuteRaw, $queryRaw: mockQueryRaw },
}));

vi.mock('../../logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() },
}));

vi.stubGlobal('fetch', mockFetch);

import { PartnerWebhookService } from '../partner/PartnerWebhookService';

const svc = new PartnerWebhookService();

function sqlText(call: any): string {
  return call[0].join(' ');
}
function sqlValues(call: any): any[] {
  return call.slice(1);
}

beforeEach(() => {
  vi.clearAllMocks();
  mockExecuteRaw.mockResolvedValue(1);
  mockQueryRaw.mockResolvedValue([]);
});

describe('registerEndpoint', () => {
  it('rejects a non-https url', async () => {
    const res = await svc.registerEndpoint({ organizationId: 'org-1', url: 'http://insecure.example.com/hook', events: ['client.linked'] });
    expect(res).toMatchObject({ ok: false, error: 'https_required' });
  });

  it('rejects an unparseable url and unknown events', async () => {
    expect(await svc.registerEndpoint({ organizationId: 'org-1', url: 'not-a-url', events: ['client.linked'] }))
      .toMatchObject({ ok: false, error: 'invalid_url' });
    expect(await svc.registerEndpoint({ organizationId: 'org-1', url: 'https://ok.example.com', events: ['bogus.event'] }))
      .toMatchObject({ ok: false });
  });

  it('enforces the endpoint cap', async () => {
    mockQueryRaw.mockResolvedValueOnce([{ n: 10n }]);
    const res = await svc.registerEndpoint({ organizationId: 'org-1', url: 'https://ok.example.com', events: ['*'] });
    expect(res).toMatchObject({ ok: false, error: 'endpoint_limit_reached' });
  });

  it('inserts the endpoint and returns the minted secret once', async () => {
    mockQueryRaw
      .mockResolvedValueOnce([{ n: 0n }])
      .mockResolvedValueOnce([{ id: 'ep-1', organization_id: 'org-1', url: 'https://ok.example.com', events: ['*'], status: 'active', disabled_reason: null, created_at: 'x', updated_at: 'x' }]);
    const res = await svc.registerEndpoint({ organizationId: 'org-1', url: 'https://ok.example.com', events: ['*'], createdBy: 'u1' });
    expect(res.ok).toBe(true);
    expect(res.signingSecret).toMatch(/^whsec_[0-9a-f]{48}$/);
    const insert = mockQueryRaw.mock.calls[1];
    expect(sqlValues(insert)).toContain('https://ok.example.com');
  });
});

describe('publish', () => {
  it('inserts a pending delivery per matching active endpoint', async () => {
    mockQueryRaw.mockResolvedValueOnce([{ id: 'ep-1' }, { id: 'ep-2' }]);
    const n = await svc.publish({ organizationId: 'org-1', eventType: 'client.linked', tenantId: 'ten-1', data: { proof: 'portal_acceptance' } });
    expect(n).toBe(2);
    expect(mockExecuteRaw).toHaveBeenCalledTimes(2);
    const payload = JSON.parse(sqlValues(mockExecuteRaw.mock.calls[0])[3]);
    expect(payload).toMatchObject({ type: 'client.linked', organization_id: 'org-1', tenant_id: 'ten-1' });
  });

  it('returns 0 and never throws when no endpoints match', async () => {
    mockQueryRaw.mockResolvedValueOnce([]);
    expect(await svc.publish({ organizationId: 'org-1', eventType: 'features.changed' })).toBe(0);
    expect(mockExecuteRaw).not.toHaveBeenCalled();
  });

  it('swallows DB errors — emit paths must not fail', async () => {
    mockQueryRaw.mockRejectedValueOnce(new Error('db down'));
    expect(await svc.publish({ organizationId: 'org-1', eventType: 'client.claimed' })).toBe(0);
  });
});

describe('deliverDue', () => {
  const delivery = (over: any = {}) => ({
    id: 'd-1', endpoint_id: 'ep-1', attempts: 0,
    payload: { type: 'client.linked' },
    url: 'https://ok.example.com/hook', signing_secret: 'whsec_test',
    ...over,
  });

  it('marks a 2xx delivery delivered with the HMAC signature header', async () => {
    mockQueryRaw.mockResolvedValueOnce([delivery()]);
    mockFetch.mockResolvedValue({ ok: true, status: 200 });

    const res = await svc.deliverDue();
    expect(res).toEqual({ delivered: 1, retried: 0, failed: 0 });

    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe('https://ok.example.com/hook');
    expect(init.headers['X-VisibleShelf-Signature']).toMatch(/^sha256=[0-9a-f]{64}$/);
    expect(init.headers['X-VisibleShelf-Delivery']).toBe('d-1');

    const update = mockExecuteRaw.mock.calls[0];
    expect(sqlText(update)).toContain("'delivered'");
  });

  it('retries a non-2xx delivery with backoff', async () => {
    mockQueryRaw.mockResolvedValueOnce([delivery()]);
    mockFetch.mockResolvedValue({ ok: false, status: 500 });

    const res = await svc.deliverDue();
    expect(res).toEqual({ delivered: 0, retried: 1, failed: 0 });
    const update = mockExecuteRaw.mock.calls[0];
    expect(sqlValues(update)[0]).toBe('pending');
  });

  it('terminally fails after the 5th attempt', async () => {
    mockQueryRaw.mockResolvedValueOnce([delivery({ attempts: 4 })]);
    mockFetch.mockRejectedValue(new Error('socket hangup'));

    const res = await svc.deliverDue();
    expect(res).toEqual({ delivered: 0, retried: 0, failed: 1 });
    const update = mockExecuteRaw.mock.calls[0];
    expect(sqlValues(update)[0]).toBe('failed');
  });
});
