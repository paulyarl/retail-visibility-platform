/**
 * ReportSubjectService — any-business intel report triad resolution (M1)
 *
 * Tests subject→campaign resolution per lane:
 *   - seed → linked campaign reuse / spawn on miss
 *   - queue → createCampaignFromQueue (+ tenant stamp when snapshot carries it)
 *   - tenant → existing tenant-linked campaign / mint + 'upsell' origin
 *   - business → queue dedupe (campaign_exists) / enqueue + promote
 *   - recordRequest / resolveRequest — the request-ledger worklist
 *
 * Spec: docs/LocalBiz/ANY_BUSINESS_INTEL_REPORT_SPEC.md §3/M1
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  mockQueue, mockCampaigns, mockSeedLinks, mockTenants, mockProfiles, mockAudits,
  mockQueryRaw,
  mockAddToQueue, mockCreateCampaignFromQueue,
  mockResolveProspectId, mockListChapters,
  mockCreateFromSeed, mockCreateFromCampaign, mockCampaignService,
} = vi.hoisted(() => ({
  mockQueue: { findUnique: vi.fn(), update: vi.fn() },
  mockCampaigns: { findFirst: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
  mockSeedLinks: { findMany: vi.fn() },
  mockTenants: { findUnique: vi.fn() },
  mockProfiles: { findUnique: vi.fn() },
  mockAudits: { findFirst: vi.fn() },
  mockQueryRaw: vi.fn(),
  mockAddToQueue: vi.fn(),
  mockCreateCampaignFromQueue: vi.fn(),
  mockResolveProspectId: vi.fn(),
  mockListChapters: vi.fn(),
  mockCreateFromSeed: vi.fn(),
  mockCreateFromCampaign: vi.fn(),
  mockCampaignService: { createCampaign: vi.fn(), updateCampaign: vi.fn() },
}));

vi.mock('../../prisma', () => ({
  prisma: {
    mkt_prospect_queue: mockQueue,
    mkt_campaigns_list: mockCampaigns,
    directory_seed_campaign_links: mockSeedLinks,
    tenants: mockTenants,
    tenant_business_profiles_list: mockProfiles,
    mkt_audits_list: mockAudits,
    $queryRaw: mockQueryRaw,
  },
}));

vi.mock('../../logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock('../MarketingProspectQueueService', () => ({
  default: {
    addToQueue: mockAddToQueue,
    createCampaignFromQueue: mockCreateCampaignFromQueue,
  },
}));

vi.mock('../ProspectReportService', () => ({
  default: {
    resolveProspectIdForCampaign: mockResolveProspectId,
    listAvailableChapters: mockListChapters,
  },
}));

vi.mock('../DirectoryPresenceSeedService', () => ({
  default: { createCampaignFromSeed: mockCreateFromSeed, createFromCampaign: mockCreateFromCampaign },
}));

vi.mock('../MarketingCampaignService', () => ({
  default: mockCampaignService,
}));

import ReportSubjectService from '../ReportSubjectService';

const BUSINESS = {
  business_name: 'Homer Hills Fleet Services',
  category: 'auto repair',
  city: 'Livonia',
  state: 'MI',
};

let chainRows: { campaign_id: string; scope: string | null; parent_campaign_id: string | null }[];
let linkedSeedRows: { seed_id: string }[];
let identityRows: any[];

beforeEach(() => {
  vi.clearAllMocks();
  mockResolveProspectId.mockResolvedValue('bp-resolved');
  mockListChapters.mockResolvedValue(['drift', 'reviews']);
  chainRows = [];
  linkedSeedRows = [];
  identityRows = [];
  // Dispatch on the tagged-template SQL: resolveSeedAuditChain reads the
  // link family, linkedSeedId the family→seed probe, describeSubjectIdentity
  // the seed business snapshot. A test that needs one raw answer for every
  // call can still override with mockResolvedValue.
  mockQueryRaw.mockImplementation((strings: TemplateStringsArray) => {
    const sql = strings.join(' ');
    if (sql.includes('FROM directory_seed_campaign_links l')) return Promise.resolve(chainRows);
    if (sql.includes('dscl.seed_id')) return Promise.resolve(linkedSeedRows);
    if (sql.includes('directory_presence_seeds dps')) return Promise.resolve(identityRows);
    return Promise.resolve([]);
  });
});

describe('recordRequest', () => {
  it('enqueues an intel_report_request with the business snapshot', async () => {
    mockAddToQueue.mockResolvedValue({ kind: 'created', entry: { id: 'mpq-1' }, created: true });

    const result = await ReportSubjectService.recordRequest({ business: BUSINESS, note: 'asked at signup' });

    expect(mockAddToQueue).toHaveBeenCalledWith(
      expect.objectContaining({
        business_name: BUSINESS.business_name,
        title: BUSINESS.business_name,
        source_kind: 'intel_report_request',
        scope: 'business',
        business_snapshot: expect.objectContaining({ request_kind: 'intel_report', business_name: BUSINESS.business_name }),
      }),
      undefined,
    );
    expect(result.kind).toBe('created');
  });

  it('carries tenant_id in the snapshot for tenant subjects', async () => {
    mockAddToQueue.mockResolvedValue({ kind: 'created', entry: { id: 'mpq-2' }, created: true });
    await ReportSubjectService.recordRequest({ tenantId: 't-9', business: BUSINESS });
    expect(mockAddToQueue).toHaveBeenCalledWith(
      expect.objectContaining({
        business_snapshot: expect.objectContaining({ tenant_id: 't-9' }),
      }),
      undefined,
    );
  });

  it('resolves business identity from the seed when business is omitted', async () => {
    mockQueryRaw.mockResolvedValue([{ business_name: 'Seed Biz', city: 'Livonia', state: 'MI', phone: null, website: null, category: 'bakery' }]);
    mockAddToQueue.mockResolvedValue({ kind: 'created', entry: { id: 'mpq-3' }, created: true });

    await ReportSubjectService.recordRequest({ seedId: 'dps-1' });
    expect(mockAddToQueue).toHaveBeenCalledWith(
      expect.objectContaining({ business_name: 'Seed Biz', seed_id: 'dps-1' }),
      undefined,
    );
  });

  it('throws when no business identity resolves', async () => {
    await expect(ReportSubjectService.recordRequest({})).rejects.toThrow('business.business_name is required');
  });
});

describe('resolveSubject — seed lane', () => {
  it('reuses the family anchor — first business-scope link, link order', async () => {
    mockSeedLinks.findMany.mockResolvedValue([
      { campaign_id: 'c-sib', link_role: 'sibling' },
      { campaign_id: 'c-primary', link_role: 'primary' },
    ]);
    // Chain order is link_role order — primary before sibling.
    chainRows = [
      { campaign_id: 'c-primary', scope: 'business', parent_campaign_id: null },
      { campaign_id: 'c-sib', scope: 'business', parent_campaign_id: null },
    ];
    const result = await ReportSubjectService.resolveSubject({ kind: 'seed', seedId: 'dps-1' });
    expect(result).toMatchObject({ campaignId: 'c-primary', prospectId: 'bp-resolved', campaignCreated: false, source: 'seed' });
    expect(mockCreateFromSeed).not.toHaveBeenCalled();
  });

  it('a business-scope sibling anchors over a city-scope primary — tier-1 policy', async () => {
    mockSeedLinks.findMany.mockResolvedValue([
      { campaign_id: 'c-scan', link_role: 'primary' },
      { campaign_id: 'c-biz', link_role: 'sibling' },
    ]);
    chainRows = [
      { campaign_id: 'c-scan', scope: 'city', parent_campaign_id: null },
      { campaign_id: 'c-biz', scope: 'business', parent_campaign_id: null },
    ];
    const result = await ReportSubjectService.resolveSubject({ kind: 'seed', seedId: 'dps-1' });
    expect(result.campaignId).toBe('c-biz');
  });

  it('spawns a campaign when the seed has no links', async () => {
    mockSeedLinks.findMany.mockResolvedValue([]);
    mockCreateFromSeed.mockResolvedValue({ campaign: { id: 'c-spawned' }, link: {}, autoProjected: false, napMatch: null });
    const result = await ReportSubjectService.resolveSubject({ kind: 'seed', seedId: 'dps-1' });
    expect(result).toMatchObject({ campaignId: 'c-spawned', campaignCreated: true });
    expect(mockCreateFromSeed).toHaveBeenCalledWith('dps-1', {}, expect.objectContaining({ actorType: 'user' }));
  });
});

describe('resolveSubject — queue lane', () => {
  it('promotes via createCampaignFromQueue and stamps tenant link when present', async () => {
    mockCreateCampaignFromQueue.mockResolvedValue({
      campaign: { id: 'c-q' }, created: true, queueEntry: { business_snapshot: { tenant_id: 't-7' } },
    });
    const result = await ReportSubjectService.resolveSubject({ kind: 'queue', queueEntryId: 'mpq-1' });
    expect(result).toMatchObject({ campaignId: 'c-q', source: 'queue', queueEntryId: 'mpq-1' });
    expect(mockCampaigns.update).toHaveBeenCalledWith({ where: { id: 'c-q' }, data: { tenant_id: 't-7' } });
    expect(mockCampaignService.updateCampaign).toHaveBeenCalledWith('c-q', { campaignOrigin: 'upsell' }, undefined);
  });
});

describe('resolveSubject — tenant lane', () => {
  it('reuses an existing tenant-linked business campaign', async () => {
    mockCampaigns.findFirst.mockResolvedValue({ id: 'c-existing' });
    const result = await ReportSubjectService.resolveSubject({ kind: 'tenant', tenantId: 't-1' });
    expect(result).toMatchObject({ campaignId: 'c-existing', campaignCreated: false, source: 'tenant' });
    expect(mockCampaignService.createCampaign).not.toHaveBeenCalled();
  });

  it('mints a service campaign with upsell origin when none exists', async () => {
    mockCampaigns.findFirst.mockResolvedValue(null);
    mockTenants.findUnique.mockResolvedValue({ name: 'Tenant Biz' });
    mockProfiles.findUnique.mockResolvedValue({ business_name: 'Tenant Biz', city: 'Livonia', state: 'MI', gbp_category_name: 'bakery', phone_number: '3135551234', website: 'https://x.test' });
    mockCampaignService.createCampaign.mockResolvedValue({ id: 'c-new' });

    const result = await ReportSubjectService.resolveSubject({ kind: 'tenant', tenantId: 't-1' });
    expect(result).toMatchObject({ campaignId: 'c-new', campaignCreated: true });
    expect(mockCampaignService.createCampaign).toHaveBeenCalledWith(
      expect.objectContaining({ scope: 'business', tenantId: 't-1', businessName: 'Tenant Biz', city: 'Livonia' }),
      undefined,
    );
    expect(mockCampaignService.updateCampaign).toHaveBeenCalledWith('c-new', { campaignOrigin: 'upsell' }, undefined);
  });

  it('throws NotFoundError for an unknown tenant', async () => {
    mockCampaigns.findFirst.mockResolvedValue(null);
    mockTenants.findUnique.mockResolvedValue(null);
    await expect(ReportSubjectService.resolveSubject({ kind: 'tenant', tenantId: 't-nope' })).rejects.toThrow('Tenant t-nope not found');
  });
});

describe('resolveSubject — business lane', () => {
  it('short-circuits to the existing campaign on queue dedupe', async () => {
    mockAddToQueue.mockResolvedValue({ kind: 'campaign_exists', campaignId: 'c-dup' });
    const result = await ReportSubjectService.resolveSubject({ kind: 'business', business: BUSINESS });
    expect(result).toMatchObject({ campaignId: 'c-dup', campaignCreated: false, source: 'business' });
    expect(mockCreateCampaignFromQueue).not.toHaveBeenCalled();
  });

  it('enqueues and promotes a fresh business', async () => {
    mockAddToQueue.mockResolvedValue({ kind: 'created', entry: { id: 'mpq-9' }, created: true });
    mockCreateCampaignFromQueue.mockResolvedValue({ campaign: { id: 'c-newq' }, created: true, queueEntry: { business_snapshot: {} } });
    const result = await ReportSubjectService.resolveSubject({ kind: 'business', business: BUSINESS });
    expect(result).toMatchObject({ campaignId: 'c-newq', campaignCreated: true, queueEntryId: 'mpq-9' });
  });
});

describe('resolveRequest', () => {
  it('rejects non-request queue rows', async () => {
    mockQueue.findUnique.mockResolvedValue({ id: 'mpq-x', source_kind: 'manual' });
    await expect(ReportSubjectService.resolveRequest('mpq-x')).rejects.toThrow('not an intel report request');
  });

  it('promotes a request row and reports readiness', async () => {
    mockQueue.findUnique.mockResolvedValue({ id: 'mpq-r', source_kind: 'intel_report_request', seed_id: null });
    mockCreateCampaignFromQueue.mockResolvedValue({ campaign: { id: 'c-r' }, created: true, queueEntry: { business_snapshot: {} } });
    mockAudits.findFirst.mockResolvedValue({ created_at: new Date('2026-12-01T00:00:00Z') });

    const result = await ReportSubjectService.resolveRequest('mpq-r');
    expect(result).toMatchObject({
      campaignId: 'c-r', prospectId: 'bp-resolved',
      availableChapters: ['drift', 'reviews'], reportReady: true,
      latestAuditAt: '2026-12-01T00:00:00.000Z',
    });
  });

  it('resolves seed-linked requests through the seed family and stamps the row', async () => {
    mockQueue.findUnique.mockResolvedValue({ id: 'mpq-s', source_kind: 'intel_report_request', seed_id: 'dps-9', processed_campaign_id: null });
    mockSeedLinks.findMany.mockResolvedValue([{ campaign_id: 'c-seed', link_role: 'primary' }]);
    chainRows = [{ campaign_id: 'c-seed', scope: 'business', parent_campaign_id: null }];
    mockAudits.findFirst.mockResolvedValue(null);

    const result = await ReportSubjectService.resolveRequest('mpq-s');
    expect(result).toMatchObject({ campaignId: 'c-seed', source: 'seed', reportReady: true });
    expect(mockCreateCampaignFromQueue).not.toHaveBeenCalled();
    expect(mockQueue.update).toHaveBeenCalledWith({
      where: { id: 'mpq-s' },
      data: expect.objectContaining({ processed_campaign_id: 'c-seed', status: 'campaign_created' }),
    });
  });

  it('stamps tenant_id on the seed-family campaign for tenant-originated requests', async () => {
    mockQueue.findUnique.mockResolvedValue({
      id: 'mpq-ts', source_kind: 'intel_report_request', seed_id: 'dps-9',
      processed_campaign_id: null, business_snapshot: { tenant_id: 't-5' },
    });
    mockSeedLinks.findMany.mockResolvedValue([{ campaign_id: 'c-seed', link_role: 'primary' }]);
    chainRows = [{ campaign_id: 'c-seed', scope: 'business', parent_campaign_id: null }];
    mockAudits.findFirst.mockResolvedValue(null);

    await ReportSubjectService.resolveRequest('mpq-ts');
    expect(mockCampaigns.update).toHaveBeenCalledWith({
      where: { id: 'c-seed' }, data: { tenant_id: 't-5' },
    });
  });
});

describe('seedSubject — "Seed this business" (M3)', () => {
  it('returns the existing family seed without minting', async () => {
    mockQueryRaw.mockResolvedValue([{ seed_id: 'dps-existing' }]);
    const result = await ReportSubjectService.seedSubject({ campaignId: 'c-1' });
    expect(result).toEqual({ created: false, seedId: 'dps-existing' });
    expect(mockCreateFromCampaign).not.toHaveBeenCalled();
  });

  it('mints via createFromCampaign and stamps seed_id on the request row', async () => {
    mockCreateFromCampaign.mockResolvedValue({
      seedId: 'dps-new', slug: 'homer-hills', publicUrl: '/place/homer-hills', created: true,
    });
    const result = await ReportSubjectService.seedSubject(
      { campaignId: 'c-1', queueEntryId: 'mpq-1', publish: true },
    );
    expect(mockCreateFromCampaign).toHaveBeenCalledWith(
      'c-1', { publish: true }, expect.objectContaining({ actorType: 'user' }),
    );
    expect(result).toMatchObject({ created: true, seedId: 'dps-new', slug: 'homer-hills' });
    expect(mockQueue.update).toHaveBeenCalledWith({
      where: { id: 'mpq-1' }, data: { seed_id: 'dps-new' },
    });
  });

  it('reports seedId on resolved subjects so the action shows only when seedless', async () => {
    mockQueue.findUnique.mockResolvedValue({ id: 'mpq-r', source_kind: 'intel_report_request', seed_id: null });
    mockCreateCampaignFromQueue.mockResolvedValue({ campaign: { id: 'c-r' }, created: true, queueEntry: { business_snapshot: {} } });
    mockQueryRaw.mockResolvedValue([]);
    const seedless = await ReportSubjectService.resolveRequest('mpq-r');
    expect(seedless.seedId).toBeNull();

    mockQueryRaw.mockResolvedValue([{ seed_id: 'dps-9' }]);
    mockQueue.findUnique.mockResolvedValue({ id: 'mpq-s', source_kind: 'intel_report_request', seed_id: 'dps-9', processed_campaign_id: null });
    mockSeedLinks.findMany.mockResolvedValue([{ campaign_id: 'c-seed', link_role: 'primary' }]);
    const seeded = await ReportSubjectService.resolveRequest('mpq-s');
    expect(seeded.seedId).toBe('dps-9');
  });
});
