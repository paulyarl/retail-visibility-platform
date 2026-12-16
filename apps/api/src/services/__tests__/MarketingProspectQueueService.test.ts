import { describe, it, expect, vi, beforeEach } from 'vitest';

// ─── Hoisted mocks ────────────────────────────────────────────────────────
// Prisma is mocked at the model level — mkt_prospect_queue gets the methods
// the service calls (findUnique, findFirst, findMany, create, update, count).
// mkt_campaigns_list is mocked for the parent-campaign lookup + the
// campaign-exists (AC84) check + the create-campaign ownership carry-forward
// update. The two derive services are mocked at the module level.

const {
  mockQueue,
  mockCampaigns,
  mockAudits,
  mockChecklistProgress,
  mockOutreachLog,
  mockSeedTouches,
  mockQueryRaw,
  mockExecuteRaw,
} = vi.hoisted(() => ({
  mockQueue: {
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    findMany: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    count: vi.fn(),
    groupBy: vi.fn(),
  },
  mockCampaigns: {
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
  },
  mockAudits: {
    findMany: vi.fn(),
  },
  mockChecklistProgress: {
    groupBy: vi.fn(),
  },
  // Contacted-signal lookups (communications panel grouping) — batched
  // groupBy over the campaign outreach log and the seed touch table.
  mockOutreachLog: { groupBy: vi.fn() },
  mockSeedTouches: { groupBy: vi.fn() },
  // The audit-coverage decoration runs a raw query (it filters out
  // queue-promotion placeholder audits in SQL), so $queryRaw is mocked at
  // the client level rather than mkt_audits_list.findMany.
  mockQueryRaw: vi.fn(),
  // The linked-suggestion sync (Migration 310) writes via $executeRaw.
  mockExecuteRaw: vi.fn(),
}));

vi.mock('../../prisma', () => ({
  prisma: {
    mkt_prospect_queue: mockQueue,
    mkt_campaigns_list: mockCampaigns,
    mkt_audits_list: mockAudits,
    mkt_campaign_checklist_progress: mockChecklistProgress,
    mkt_outreach_log: mockOutreachLog,
    directory_seed_outreach_touches: mockSeedTouches,
    $queryRaw: mockQueryRaw,
    $executeRaw: mockExecuteRaw,
  },
}));

vi.mock('../../logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock('../../lib/id-generator', () => ({
  generateProspectQueueId: () => 'pque-test-001',
}));

// Mock the two derive services the create-campaign path replays through.
// MarketingCampaignService is a default-export singleton instance; the
// INACTIVE_STAGES named export is imported for the campaign-exists filter.
vi.mock('../MarketingCampaignService', () => ({
  default: {
    deriveBusinessCampaign: vi.fn(),
    createCampaign: vi.fn(),
    transitionStage: vi.fn(),
    graduateCampaignForPreflightSeed: vi.fn().mockResolvedValue({ advanced: true }),
  },
  INACTIVE_STAGES: new Set(['lost', 'dead', 'closed', 'resolved_and_closed']),
}));

// The preflight-seed link heals through a dynamic import in
// ensureCampaignSeedLink — mock the module so the test asserts the call
// instead of running the real NAP-match/link write.
vi.mock('../DirectorySeedCampaignLinkService', () => ({
  default: { linkCampaign: vi.fn().mockResolvedValue({ link: null, autoProjected: false, napMatch: null }) },
}));

// MarketingHotProspectService is a named-export class with getInstance().
// The mock must return a STABLE singleton from getInstance() so the test's
// .mockResolvedValue is set on the same vi.fn() the service calls.
const hotProspectMock = {
  deriveBusinessCampaignFromScanBusiness: vi.fn(),
};
vi.mock('../MarketingHotProspectService', () => ({
  MarketingHotProspectService: {
    getInstance: () => hotProspectMock,
  },
}));

import MarketingProspectQueueService from '../MarketingProspectQueueService';
import MarketingCampaignService from '../MarketingCampaignService';
import DirectorySeedCampaignLinkService from '../DirectorySeedCampaignLinkService';
import { MarketingHotProspectService } from '../MarketingHotProspectService';

// ─── Fixtures ─────────────────────────────────────────────────────────────

const PARENT_CAMPAIGN_ID = 'mcamp-parent-001';
const ACTING_USER_ID = 'uid-admin-001';

const parentCampaign = (overrides: Partial<any> = {}) => ({
  id: PARENT_CAMPAIGN_ID,
  scope: 'city',
  category: 'restaurant',
  city: 'Austin',
  state: 'TX',
  ...overrides,
});

const scanSnapshot = (overrides: Partial<any> = {}) => ({
  business_name: 'Joe Pizza',
  category: 'restaurant',
  detected_signals: ['RA_BBB_GRADE_SUPPRESSION', 'RA_UNANSWERED_COMPLAINTS'],
  platforms: { google: { rating: 4.2, total_reviews: 87 } },
  combined_review_metrics: { observable_total_reviews: 87 },
  ...overrides,
});

const thinSnapshot = (overrides: Partial<any> = {}) => ({
  business_name: 'Sushi Bar',
  rating: 4.5,
  review_count: 120,
  location: 'Downtown Austin',
  detected_signals: ['RA_NO_WEBSITE'],
  ...overrides,
});

const queueRow = (overrides: Partial<any> = {}) => ({
  id: 'pque-test-001',
  business_name: 'Joe Pizza',
  title: 'Joe Pizza — Review Recovery',
  category: 'restaurant',
  city: 'Austin',
  state: 'TX',
  source_kind: 'scan_unmatched',
  source_scope: 'city',
  source_campaign_id: PARENT_CAMPAIGN_ID,
  source_audit_id: 'maud-001',
  source_execution_id: 'mexec-001',
  audit_date: new Date('2026-07-28'),
  business_snapshot: scanSnapshot(),
  detected_signals: ['RA_BBB_GRADE_SUPPRESSION', 'RA_UNANSWERED_COMPLAINTS'],
  signal_count: 2,
  rating: 4.2,
  review_count: 87,
  status: 'queued',
  priority: 'normal',
  note: null,
  queued_by: ACTING_USER_ID,
  assigned_to: null,
  assigned_at: null,
  processed_campaign_id: null,
  processed_at: null,
  dismissed_reason: null,
  created_at: new Date('2026-08-03'),
  updated_at: new Date('2026-08-03'),
  ...overrides,
});

// ─── Tests ─────────────────────────────────────────────────────────────────

describe('MarketingProspectQueueService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Default: no existing queue entry, no existing campaign, parent exists.
    mockQueue.findFirst.mockResolvedValue(null);
    mockCampaigns.findFirst.mockResolvedValue(null);
    mockCampaigns.findUnique.mockResolvedValue(parentCampaign());
    mockQueue.count.mockResolvedValue(0);
    mockQueue.groupBy.mockResolvedValue([]);
    mockCampaigns.findMany.mockResolvedValue([]);
    mockQueryRaw.mockResolvedValue([]);
    mockChecklistProgress.groupBy.mockResolvedValue([]);
    mockOutreachLog.groupBy.mockResolvedValue([]);
    mockSeedTouches.groupBy.mockResolvedValue([]);
  });

  // ─── addToQueue ────────────────────────────────────────────────────────

  describe('addToQueue', () => {
    it('creates a queue entry and denormalizes signals/rating from the snapshot', async () => {
      mockQueue.create.mockImplementation(({ data }: any) =>
        Promise.resolve(queueRow({ ...data, id: 'pque-test-001' })),
      );

      const result = await MarketingProspectQueueService.addToQueue({
        business_name: 'Joe Pizza',
        title: 'Joe Pizza — Review Recovery',
        source_kind: 'scan_unmatched',
        source_campaign_id: PARENT_CAMPAIGN_ID,
        business_snapshot: scanSnapshot(),
        queuedBy: ACTING_USER_ID,
      });

      expect(result.kind).toBe('created');
      expect(result.created).toBe(true);
      expect(mockQueue.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            id: 'pque-test-001',
            business_name: 'Joe Pizza',
            title: 'Joe Pizza — Review Recovery',
            source_scope: 'city',
            detected_signals: ['RA_BBB_GRADE_SUPPRESSION', 'RA_UNANSWERED_COMPLAINTS'],
            signal_count: 2,
            rating: 4.2,
            review_count: 87,
            status: 'queued',
            priority: 'normal',
            queued_by: ACTING_USER_ID,
          }),
        }),
      );
    });

    it('returns the existing entry (created: false) when a queued row already exists for the triple', async () => {
      const existing = queueRow({ id: 'pque-existing-001' });
      mockQueue.findFirst.mockResolvedValue(existing);

      const result = await MarketingProspectQueueService.addToQueue({
        business_name: 'Joe Pizza',
        title: 'Joe Pizza — Review Recovery',
        source_kind: 'scan_unmatched',
        source_campaign_id: PARENT_CAMPAIGN_ID,
        business_snapshot: scanSnapshot(),
      });

      expect(result.kind).toBe('already_queued');
      expect(result.created).toBe(false);
      expect(mockQueue.create).not.toHaveBeenCalled();
    });

    it('returns campaign_exists when a campaign already exists with the same title + city + state (AC84)', async () => {
      mockCampaigns.findFirst.mockResolvedValue({ id: 'mcamp-existing-001' });

      const result = await MarketingProspectQueueService.addToQueue({
        business_name: 'Joe Pizza',
        title: 'Joe Pizza — Review Recovery',
        source_kind: 'scan_unmatched',
        source_campaign_id: PARENT_CAMPAIGN_ID,
        business_snapshot: scanSnapshot(),
      });

      expect(result.kind).toBe('campaign_exists');
      expect((result as any).campaignId).toBe('mcamp-existing-001');
      expect(mockQueue.create).not.toHaveBeenCalled();
      // Verify the dedup key uses title + city + state (not scope + category).
      // Title and business_name are alternative keys inside OR (derived
      // campaigns carry business_name with title=null).
      const findFirstArg = mockCampaigns.findFirst.mock.calls[0][0];
      expect(findFirstArg.where.OR[0].title).toEqual({
        equals: 'Joe Pizza — Review Recovery',
        mode: 'insensitive',
      });
      expect(findFirstArg.where.OR[1].business_name).toEqual({
        equals: 'Joe Pizza',
        mode: 'insensitive',
      });
      expect(findFirstArg.where.city).toEqual({ equals: 'Austin', mode: 'insensitive' });
      expect(findFirstArg.where.state).toEqual({ equals: 'TX', mode: 'insensitive' });
      expect(findFirstArg.where.scope).toBeUndefined();
      expect(findFirstArg.where.category).toBeUndefined();
    });

    it('returns campaign_exists when the only existing queue row already graduated (campaign_created)', async () => {
      // Regression: the queue dedup only covered queued/verify_then_outreach,
      // so a prospect that graduated to a campaign could be queued again as a
      // second row — the PG promote panel then rendered the same business
      // twice and could promote both into duplicate listings.
      mockQueue.findFirst.mockResolvedValue(
        queueRow({ id: 'pque-graduated-001', status: 'campaign_created', processed_campaign_id: 'mcamp-grad-001' }),
      );

      const result = await MarketingProspectQueueService.addToQueue({
        business_name: 'Istanbul Super Market',
        title: 'Istanbul Super Market',
        source_kind: 'intelligence_seek',
        source_campaign_id: PARENT_CAMPAIGN_ID,
        business_snapshot: scanSnapshot({ business_name: 'Istanbul Super Market' }),
      });

      expect(result.kind).toBe('campaign_exists');
      expect((result as any).campaignId).toBe('mcamp-grad-001');
      expect(mockQueue.create).not.toHaveBeenCalled();
      // The dedup lookup must consider every live status, not just queued.
      const dedupArg = mockQueue.findFirst.mock.calls[0][0];
      expect(dedupArg.where.status).toEqual({
        in: ['intake', 'queued', 'verify_then_outreach', 'hold', 'in_thread', 'campaign_created'],
      });
    });

    it('does NOT return campaign_exists when the only matching campaign is the source/parent campaign (e.g. a city_category_audit that discovered the prospect)', async () => {
      // The campaign-exists lookup must exclude source_campaign_id — otherwise
      // a prospect discovered from a city/category-scope audit would falsely
      // match the audit campaign itself and never get queued.
      mockCampaigns.findFirst.mockResolvedValue(null);
      mockQueue.create.mockImplementation(({ data }: any) =>
        Promise.resolve(queueRow({ ...data, id: 'pque-test-001' })),
      );

      const result = await MarketingProspectQueueService.addToQueue({
        business_name: 'Homer Hills Fleet Services',
        title: 'Homer Hills Fleet Services — Review Recovery',
        source_kind: 'city_category_audit',
        source_campaign_id: PARENT_CAMPAIGN_ID,
        source_audit_id: 'maud-6zjloaux',
        business_snapshot: scanSnapshot({ business_name: 'Homer Hills Fleet Services' }),
      });

      // The findFirst where-clause must include id: { not: PARENT_CAMPAIGN_ID }
      // and dedup on title + city + state (not scope + category).
      const findFirstArg = mockCampaigns.findFirst.mock.calls[0][0];
      expect(findFirstArg.where.id).toEqual({ not: PARENT_CAMPAIGN_ID });
      expect(findFirstArg.where.OR[0].title).toEqual({
        equals: 'Homer Hills Fleet Services — Review Recovery',
        mode: 'insensitive',
      });
      expect(findFirstArg.where.scope).toBeUndefined();
      expect(findFirstArg.where.category).toBeUndefined();
      expect(result.kind).toBe('created');
      expect(result.created).toBe(true);
    });

    it('does NOT return campaign_exists for a different business in the same city + category (title differs)', async () => {
      // The title-based dedup prevents false positives where different
      // businesses in the same city+category would match each other.
      mockCampaigns.findFirst.mockResolvedValue(null);
      mockQueue.create.mockImplementation(({ data }: any) =>
        Promise.resolve(queueRow({ ...data, id: 'pque-test-001' })),
      );

      const result = await MarketingProspectQueueService.addToQueue({
        business_name: 'Jane Pizza',
        title: 'Jane Pizza — Review Recovery',
        source_kind: 'scan_unmatched',
        source_campaign_id: PARENT_CAMPAIGN_ID,
        business_snapshot: scanSnapshot({ business_name: 'Jane Pizza' }),
      });

      // Even though city + category match the parent, the title differs from
      // any existing campaign for "Joe Pizza" — so no false positive.
      expect(result.kind).toBe('created');
      expect(result.created).toBe(true);
    });

    it('throws NotFoundError when the source campaign does not exist', async () => {
      mockCampaigns.findUnique.mockResolvedValue(null);

      await expect(
        MarketingProspectQueueService.addToQueue({
          business_name: 'Joe Pizza',
          title: 'Joe Pizza — Review Recovery',
          source_kind: 'scan_unmatched',
          source_campaign_id: 'mcamp-missing',
          business_snapshot: scanSnapshot(),
        }),
      ).rejects.toThrow(/not found/i);
    });

    it('inherits category/city/state from the parent when not supplied', async () => {
      mockQueue.create.mockImplementation(({ data }: any) =>
        Promise.resolve(queueRow({ ...data })),
      );

      await MarketingProspectQueueService.addToQueue({
        business_name: 'Joe Pizza',
        title: 'Joe Pizza — Review Recovery',
        source_kind: 'scan_unmatched',
        source_campaign_id: PARENT_CAMPAIGN_ID,
        business_snapshot: scanSnapshot(),
      });

      expect(mockQueue.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            category: 'restaurant',
            city: 'Austin',
            state: 'TX',
            source_scope: 'city',
          }),
        }),
      );
    });

    it('creates a verify_then_outreach entry directly when initial_status=verify_then_outreach', async () => {
      mockQueue.create.mockImplementation(({ data }: any) =>
        Promise.resolve(queueRow({ ...data })),
      );

      const result = await MarketingProspectQueueService.addToQueue({
        business_name: 'Unverified Biz',
        title: 'Unverified Biz',
        source_kind: 'scan_unmatched',
        source_campaign_id: PARENT_CAMPAIGN_ID,
        business_snapshot: { business_name: 'Unverified Biz' },
        initial_status: 'verify_then_outreach',
      });

      expect(result.kind).toBe('created');
      expect(mockQueue.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'verify_then_outreach',
            verification: expect.objectContaining({
              requested_at: expect.any(String),
              requested_by: null,
            }),
          }),
        }),
      );
    });

    it('dedups against existing verify_then_outreach rows when initial_status=verify_then_outreach', async () => {
      // An existing verify_then_outreach row for the same business should be
      // returned as already_queued rather than creating a duplicate.
      mockQueue.findFirst.mockResolvedValue(
        queueRow({ status: 'verify_then_outreach', business_name: 'Unverified Biz' }),
      );

      const result = await MarketingProspectQueueService.addToQueue({
        business_name: 'Unverified Biz',
        title: 'Unverified Biz',
        source_kind: 'scan_unmatched',
        source_campaign_id: PARENT_CAMPAIGN_ID,
        business_snapshot: { business_name: 'Unverified Biz' },
        initial_status: 'verify_then_outreach',
      });

      expect(result.kind).toBe('already_queued');
      expect(mockQueue.create).not.toHaveBeenCalled();
    });

    // ─── Dual-lane attribution merge (spec §8) ───────────────────────────
    // A prospect found in both discovery lanes accumulates attribution on
    // the existing queue entry rather than last-write-winning.

    it('dual-lane merge: second-lane queue action unions attribution into the existing snapshot', async () => {
      const existing = queueRow({
        id: 'pque-existing-001',
        business_snapshot: {
          ...scanSnapshot(),
          bronze_attribution: [{ reason_key: 'trade_manifest_only', basis: 'customs sweep' }],
        },
        discovery_provenance: [{ source: 'Google', role: 'primary' }],
      });
      mockQueue.findFirst.mockResolvedValue(existing);
      mockQueue.update.mockImplementation(({ data }: any) => Promise.resolve({ ...existing, ...data }));

      const result = await MarketingProspectQueueService.addToQueue({
        business_name: 'Joe Pizza',
        title: 'Joe Pizza — Review Recovery',
        source_kind: 'intelligence_seek',
        source_campaign_id: PARENT_CAMPAIGN_ID,
        business_snapshot: {
          competitive_weaknesses: [{ weakness_key: 'review_response_absent', basis: '312 reviews, no responses' }],
        },
        discovery_provenance: [{ source: 'Yelp', role: 'corroboration' }],
      });

      expect(result.kind).toBe('already_queued');
      expect(mockQueue.create).not.toHaveBeenCalled();
      expect(mockQueue.update).toHaveBeenCalledWith({
        where: { id: 'pque-existing-001' },
        data: expect.objectContaining({
          business_snapshot: expect.objectContaining({
            bronze_attribution: [{ reason_key: 'trade_manifest_only', basis: 'customs sweep' }],
            competitive_weaknesses: [{ weakness_key: 'review_response_absent', basis: '312 reviews, no responses' }],
          }),
          discovery_provenance: [
            { source: 'Google', role: 'primary' },
            { source: 'Yelp', role: 'corroboration' },
          ],
        }),
      });
    });

    it('re-promotable row: fills an empty description and follows the newer source scan', async () => {
      const existing = queueRow({
        id: 'pque-repromote-001',
        seed_id: null,
        source_campaign_id: 'mcamp-old-twin',
        source_audit_id: 'maud-old',
        business_snapshot: { ...scanSnapshot(), description: '' },
      });
      mockQueue.findFirst.mockResolvedValue(existing);
      mockQueue.update.mockImplementation(({ data }: any) => Promise.resolve({ ...existing, ...data }));

      await MarketingProspectQueueService.addToQueue({
        business_name: 'Joe Pizza',
        title: 'Joe Pizza — Review Recovery',
        source_kind: 'intelligence_seek',
        source_campaign_id: 'mcamp-new-twin',
        source_audit_id: 'maud-new',
        business_snapshot: {
          description: 'The corner pizzeria on East 6th, open 11am–10pm daily.',
        },
      });

      const data = mockQueue.update.mock.calls[0][0].data;
      expect(data.business_snapshot.description).toBe(
        'The corner pizzeria on East 6th, open 11am–10pm daily.',
      );
      expect(data.source_campaign_id).toBe('mcamp-new-twin');
      expect(data.source_audit_id).toBe('maud-new');
    });

    it('seeded row: never rewrites its copy or producing campaign', async () => {
      const existing = queueRow({
        id: 'pque-seeded-001',
        seed_id: 'dps-live-seed',
        source_campaign_id: 'mcamp-old-twin',
        business_snapshot: { ...scanSnapshot(), description: 'Original good copy.' },
      });
      mockQueue.findFirst.mockResolvedValue(existing);

      await MarketingProspectQueueService.addToQueue({
        business_name: 'Joe Pizza',
        title: 'Joe Pizza — Review Recovery',
        source_kind: 'intelligence_seek',
        source_campaign_id: 'mcamp-new-twin',
        business_snapshot: { description: 'A newer scan description.' },
      });

      expect(mockQueue.update).not.toHaveBeenCalled();
    });

    it('re-promotable row: fill-missing never overwrites existing copy', async () => {
      const existing = queueRow({
        id: 'pque-repromote-002',
        seed_id: null,
        business_snapshot: { ...scanSnapshot(), description: 'Operator-written copy.' },
      });
      mockQueue.findFirst.mockResolvedValue(existing);

      await MarketingProspectQueueService.addToQueue({
        business_name: 'Joe Pizza',
        title: 'Joe Pizza — Review Recovery',
        source_kind: 'intelligence_seek',
        source_campaign_id: PARENT_CAMPAIGN_ID,
        business_snapshot: { description: 'A newer scan description.' },
      });

      expect(mockQueue.update).not.toHaveBeenCalled();
    });

    it('dual-lane merge: duplicate keys dedupe and a basis upgrade wins', async () => {
      const existing = queueRow({
        id: 'pque-existing-001',
        business_snapshot: {
          ...scanSnapshot(),
          competitive_weaknesses: [
            { weakness_key: 'website_gap' },                          // no basis
            { weakness_key: 'nap_drift', basis: 'old Yelp address' }, // has basis
          ],
        },
      });
      mockQueue.findFirst.mockResolvedValue(existing);
      mockQueue.update.mockImplementation(({ data }: any) => Promise.resolve({ ...existing, ...data }));

      await MarketingProspectQueueService.addToQueue({
        business_name: 'Joe Pizza',
        title: 'Joe Pizza — Review Recovery',
        source_kind: 'intelligence_seek',
        source_campaign_id: PARENT_CAMPAIGN_ID,
        business_snapshot: {
          competitive_weaknesses: [
            { weakness_key: 'website_gap', basis: 'no site on GBP' }, // same key, better basis
            { weakness_key: 'nap_drift', basis: 'worse' },            // same key, existing basis kept
          ],
        },
      });

      const updateArg = mockQueue.update.mock.calls[0][0];
      expect(updateArg.data.business_snapshot.competitive_weaknesses).toEqual([
        { weakness_key: 'website_gap', basis: 'no site on GBP' },
        { weakness_key: 'nap_drift', basis: 'old Yelp address' },
      ]);
    });

    it('dual-lane merge: no attribution in the incoming payload → no write', async () => {
      const existing = queueRow({ id: 'pque-existing-001' });
      mockQueue.findFirst.mockResolvedValue(existing);

      const result = await MarketingProspectQueueService.addToQueue({
        business_name: 'Joe Pizza',
        title: 'Joe Pizza — Review Recovery',
        source_kind: 'scan_unmatched',
        source_campaign_id: PARENT_CAMPAIGN_ID,
        business_snapshot: scanSnapshot(),
      });

      expect(result.kind).toBe('already_queued');
      expect(mockQueue.update).not.toHaveBeenCalled();
    });
  });

  // ─── list ──────────────────────────────────────────────────────────────

  describe('list', () => {
    it('returns entries ordered by status, priority, signal_count, created_at and includes queuedCount', async () => {
      const rows = [queueRow({ id: 'pque-1' }), queueRow({ id: 'pque-2', priority: 'high' })];
      mockQueue.findMany.mockResolvedValue(rows);
      mockQueue.groupBy.mockResolvedValue([
        { status: 'queued', _count: { _all: 2 } },
        { status: 'intake', _count: { _all: 1 } },
      ]);

      const result = await MarketingProspectQueueService.list({});

      expect(result.entries).toHaveLength(2);
      expect(result.queuedCount).toBe(2);
      expect(result.intakeCount).toBe(1);
      expect(result.statusCounts).toEqual({ queued: 2, intake: 1 });
      expect(mockQueue.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          orderBy: [
            { status: 'asc' },
            { priority: 'desc' },
            { signal_count: 'desc' },
            { created_at: 'asc' },
          ],
          take: 100,
        }),
      );
    });

    it('queuedCount reflects only status=queued regardless of the status filter', async () => {
      mockQueue.findMany.mockResolvedValue([]);
      mockQueue.groupBy.mockResolvedValue([
        { status: 'queued', _count: { _all: 5 } },
      ]);

      const result = await MarketingProspectQueueService.list({ status: ['campaign_created'] });

      expect(result.queuedCount).toBe(5);
      expect(mockQueue.groupBy).toHaveBeenCalledWith(
        expect.objectContaining({
          by: ['status'],
          where: expect.objectContaining({ AND: expect.any(Array) }),
        }),
      );
    });

    it('excludes queue rows whose linked seed is suppressed', async () => {
      mockQueue.findMany.mockResolvedValue([]);

      await MarketingProspectQueueService.list({});

      expect(mockQueue.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            AND: expect.arrayContaining([
              {
                OR: [
                  { seed_id: null },
                  { directory_presence_seeds: { is: { status: { not: 'suppressed' } } } },
                ],
              },
            ]),
          }),
        }),
      );
    });

    it('statusCounts tallies every status under the non-status filters', async () => {
      mockQueue.findMany.mockResolvedValue([]);
      mockQueue.groupBy.mockResolvedValue([
        { status: 'queued', _count: { _all: 5 } },
        { status: 'intake', _count: { _all: 3 } },
        { status: 'in_thread', _count: { _all: 2 } },
      ]);

      const result = await MarketingProspectQueueService.list({ status: ['dismissed'], city: 'Indianapolis' });

      expect(result.queuedCount).toBe(5);
      expect(result.intakeCount).toBe(3);
      expect(result.statusCounts).toEqual({ queued: 5, intake: 3, in_thread: 2 });
      // The status filter is excluded from the tally so each tab reports its
      // own count, but the other filters still scope it (faceted counts).
      expect(mockQueue.groupBy).toHaveBeenCalledWith(
        expect.objectContaining({
          by: ['status'],
          where: expect.objectContaining({ city: { equals: 'Indianapolis', mode: 'insensitive' } }),
        }),
      );
    });

    it('passes includeCampaigns through to the Prisma include when set', async () => {
      mockQueue.findMany.mockResolvedValue([]);

      await MarketingProspectQueueService.list({ includeCampaigns: true });

      expect(mockQueue.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          include: {
            mkt_campaigns_list_mkt_prospect_queue_processed_campaign_idTomkt_campaigns_list: {
              select: {
                id: true,
                stage: true,
                category: true,
                secondary_categories: true,
                city: true,
                state: true,
                repair_track: true,
                is_hot_prospect: true,
                stage_entered_at: true,
                // Contact channels — the comms surfaces render the campaign's
                // verified phone/email/website/social without a per-row fetch.
                phone: true,
                email: true,
                website_url: true,
                social_profiles: true,
              },
            },
          },
        }),
      );
    });

    it('resolves assigned_to=unassigned to a null filter', async () => {
      mockQueue.findMany.mockResolvedValue([]);

      await MarketingProspectQueueService.list({ assigned_to: 'unassigned' });

      expect(mockQueue.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ assigned_to: null }) }),
      );
    });

    it('decorates entries with campaign_has_business_audit + business_audit_at when includeCampaigns is set', async () => {
      const campaignId = 'mcamp-camp-001';
      mockQueue.findMany.mockResolvedValue([
        queueRow({ id: 'pque-audit-001', processed_campaign_id: campaignId }),
      ]);
      mockQueue.groupBy.mockResolvedValue([{ status: 'queued', _count: { _all: 1 } }]);
      mockQueryRaw.mockResolvedValue([
        { campaign_id: campaignId, created_at: new Date('2026-09-01T10:00:00Z') },
      ]);

      const result = await MarketingProspectQueueService.list({ includeCampaigns: true });

      // The audit query is raw SQL (it excludes queue-promotion placeholder
      // audits) — assert the template carried the campaign id.
      expect(mockQueryRaw).toHaveBeenCalled();
      expect(result.entries[0].campaign_has_business_audit).toBe(true);
      expect(result.entries[0].business_audit_at).toEqual(new Date('2026-09-01T10:00:00Z'));
    });

    it('flags campaign_has_business_audit false when the processed campaign has no business audit', async () => {
      const campaignId = 'mcamp-noaudit-001';
      mockQueue.findMany.mockResolvedValue([
        queueRow({ id: 'pque-noaudit-001', processed_campaign_id: campaignId }),
      ]);
      mockQueue.groupBy.mockResolvedValue([{ status: 'queued', _count: { _all: 1 } }]);
      mockQueryRaw.mockResolvedValue([]);

      const result = await MarketingProspectQueueService.list({ includeCampaigns: true });

      expect(result.entries[0].campaign_has_business_audit).toBe(false);
      expect(result.entries[0].business_audit_at).toBeNull();
    });

    it('decorates entries with checklist_completed from the batched progress groupBy', async () => {
      const campaignId = 'mcamp-checklist-001';
      mockQueue.findMany.mockResolvedValue([
        queueRow({ id: 'pque-cl-001', processed_campaign_id: campaignId }),
      ]);
      mockQueue.groupBy.mockResolvedValue([{ status: 'queued', _count: { _all: 1 } }]);
      mockQueryRaw.mockResolvedValue([]);
      mockChecklistProgress.groupBy.mockResolvedValue([
        { campaign_id: campaignId, _count: { step_id: 4 } },
      ]);

      const result = await MarketingProspectQueueService.list({ includeCampaigns: true });

      expect(mockChecklistProgress.groupBy).toHaveBeenCalledWith(
        expect.objectContaining({
          by: ['campaign_id'],
          where: { campaign_id: { in: [campaignId] }, completed_at: { not: null } },
        }),
      );
      expect(result.entries[0].checklist_completed).toBe(4);
    });

    it('leaves audit decoration null for entries without a processed campaign', async () => {
      mockQueue.findMany.mockResolvedValue([queueRow({ id: 'pque-nocamp-001' })]);
      mockQueue.groupBy.mockResolvedValue([{ status: 'queued', _count: { _all: 1 } }]);

      const result = await MarketingProspectQueueService.list({ includeCampaigns: true });

      expect(result.entries[0].campaign_has_business_audit).toBeNull();
      expect(result.entries[0].business_audit_at).toBeNull();
    });

    // ─── Contacted signal (communications panel grouping) ────────────────

    it('marks an entry contacted from the campaign outreach log (source: log)', async () => {
      const campaignId = 'mcamp-contacted-001';
      mockQueue.findMany.mockResolvedValue([
        queueRow({ id: 'pque-contacted-001', processed_campaign_id: campaignId }),
      ]);
      mockOutreachLog.groupBy.mockResolvedValue([
        { campaign_id: campaignId, _max: { created_at: new Date('2026-10-05T15:00:00Z') } },
      ]);

      const result = await MarketingProspectQueueService.list({});

      expect(mockOutreachLog.groupBy).toHaveBeenCalledWith(
        expect.objectContaining({
          by: ['campaign_id'],
          where: { campaign_id: { in: [campaignId] }, delivery_status: { not: 'pending' } },
        }),
      );
      expect(result.entries[0].contacted).toBe(true);
      expect(result.entries[0].contact_source).toBe('log');
      expect(result.entries[0].last_contact_at).toBe('2026-10-05T15:00:00.000Z');
    });

    it('marks an entry contacted from a seed outreach touch', async () => {
      mockQueue.findMany.mockResolvedValue([
        queueRow({ id: 'pque-touch-001', seed_id: 'dps-seed-001' }),
      ]);
      mockSeedTouches.groupBy.mockResolvedValue([
        { seed_id: 'dps-seed-001', _max: { occurred_at: new Date('2026-10-04T09:00:00Z') } },
      ]);

      const result = await MarketingProspectQueueService.list({});

      expect(mockSeedTouches.groupBy).toHaveBeenCalledWith(
        expect.objectContaining({ by: ['seed_id'], where: { seed_id: { in: ['dps-seed-001'] } } }),
      );
      expect(result.entries[0].contacted).toBe(true);
      expect(result.entries[0].contact_source).toBe('log');
      expect(result.entries[0].last_contact_at).toBe('2026-10-04T09:00:00.000Z');
    });

    it('marks an entry contacted from the manual snapshot flag (source: manual)', async () => {
      mockQueue.findMany.mockResolvedValue([
        queueRow({
          id: 'pque-manual-001',
          business_snapshot: scanSnapshot({ manually_contacted_at: '2026-10-06T12:00:00.000Z' }),
        }),
      ]);

      const result = await MarketingProspectQueueService.list({});

      expect(result.entries[0].contacted).toBe(true);
      expect(result.entries[0].contact_source).toBe('manual');
      expect(result.entries[0].last_contact_at).toBe('2026-10-06T12:00:00.000Z');
    });

    it('leaves contacted false when no log or manual flag exists', async () => {
      mockQueue.findMany.mockResolvedValue([queueRow({ id: 'pque-clean-001' })]);

      const result = await MarketingProspectQueueService.list({});

      expect(result.entries[0].contacted).toBe(false);
      expect(result.entries[0].contact_source).toBeNull();
      expect(result.entries[0].last_contact_at).toBeNull();
    });

    it('marks an entry contacted from a completed verification call (source: verify)', async () => {
      mockQueue.findMany.mockResolvedValue([
        queueRow({
          id: 'pque-verified-001',
          verification: { requested_at: '2026-10-01T00:00:00Z', resolved_at: '2026-10-03T14:00:00Z', outcome: 'operational' },
        }),
      ]);

      const result = await MarketingProspectQueueService.list({});

      expect(result.entries[0].contacted).toBe(true);
      expect(result.entries[0].contact_source).toBe('verify');
      expect(result.entries[0].last_contact_at).toBe('2026-10-03T14:00:00.000Z');
    });

    it('marks an entry contacted from a campaign-scoped verification stamp', async () => {
      mockQueue.findMany.mockResolvedValue([
        queueRow({
          id: 'pque-campver-001',
          processed_campaign_id: 'mcamp-ver-001',
          business_snapshot: scanSnapshot({ campaign_verified_at: '2026-10-06T10:00:00.000Z' }),
        }),
      ]);

      const result = await MarketingProspectQueueService.list({});

      expect(result.entries[0].contacted).toBe(true);
      expect(result.entries[0].contact_source).toBe('verify');
      expect(result.entries[0].last_contact_at).toBe('2026-10-06T10:00:00.000Z');
    });

    it('prefers source log over a stale manual flag when both exist', async () => {
      const campaignId = 'mcamp-both-001';
      mockQueue.findMany.mockResolvedValue([
        queueRow({
          id: 'pque-both-001',
          processed_campaign_id: campaignId,
          business_snapshot: scanSnapshot({ manually_contacted_at: '2026-10-01T00:00:00.000Z' }),
        }),
      ]);
      mockOutreachLog.groupBy.mockResolvedValue([
        { campaign_id: campaignId, _max: { created_at: new Date('2026-10-05T00:00:00Z') } },
      ]);

      const result = await MarketingProspectQueueService.list({});

      expect(result.entries[0].contact_source).toBe('log');
      expect(result.entries[0].last_contact_at).toBe('2026-10-05T00:00:00.000Z');
    });

    // Migration 282 — direct PG membership column, OR'd with the legacy
    // source_campaign_id linkage. Tree-aware: the PG's children fold into
    // the source clause server-side.
    it('filters by proving_ground_id alone (queue-list-initiated PGs)', async () => {
      mockQueue.findMany.mockResolvedValue([]);
      mockCampaigns.findMany.mockResolvedValue([]); // no children

      await MarketingProspectQueueService.list({ proving_ground_id: 'mkt-pg-001' });

      expect(mockQueue.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            AND: expect.arrayContaining([{
              OR: [
                { source_campaign_id: { in: ['mkt-pg-001'] } },
                { proving_ground_id: 'mkt-pg-001' },
              ],
            }]),
          }),
        }),
      );
    });

    it('expands the PG tree — children campaigns fold into the source_campaign_id clause', async () => {
      mockQueue.findMany.mockResolvedValue([]);
      mockCampaigns.findMany.mockResolvedValue([{ id: 'mkt-intel-001' }, { id: 'mkt-intel-002' }]);

      await MarketingProspectQueueService.list({ proving_ground_id: 'mkt-pg-001' });

      // Child lookup runs against the campaigns table.
      expect(mockCampaigns.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { parent_campaign_id: 'mkt-pg-001' } }),
      );
      expect(mockQueue.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            AND: expect.arrayContaining([{
              OR: [
                { source_campaign_id: { in: expect.arrayContaining(['mkt-pg-001', 'mkt-intel-001', 'mkt-intel-002']) } },
                { proving_ground_id: 'mkt-pg-001' },
              ],
            }]),
          }),
        }),
      );
    });

    it('ORs proving_ground_id with source_campaign_ids when both are given', async () => {
      mockQueue.findMany.mockResolvedValue([]);
      mockCampaigns.findMany.mockResolvedValue([]); // no children

      await MarketingProspectQueueService.list({
        proving_ground_id: 'mkt-pg-001',
        source_campaign_ids: ['mkt-pg-001', 'mkt-intel-002'],
      });

      expect(mockQueue.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            AND: expect.arrayContaining([{
              OR: [
                { source_campaign_id: { in: ['mkt-pg-001', 'mkt-intel-002'] } },
                { proving_ground_id: 'mkt-pg-001' },
              ],
            }]),
          }),
        }),
      );
    });

    it('pg_membership=any keeps only rows affiliated with a PG tree', async () => {
      mockQueue.findMany.mockResolvedValue([]);
      mockCampaigns.findMany
        .mockResolvedValueOnce([{ id: 'mkt-pg-001' }]) // all PGs
        .mockResolvedValueOnce([{ id: 'mkt-intel-001' }]); // children of PGs

      await MarketingProspectQueueService.list({ pg_membership: 'any' });

      expect(mockQueue.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            AND: expect.arrayContaining([{
              OR: [
                { source_campaign_id: { in: ['mkt-pg-001', 'mkt-intel-001'] } },
                { proving_ground_id: { in: ['mkt-pg-001'] } },
              ],
            }]),
          }),
        }),
      );
    });

    it('pg_membership=none keeps only ungrouped rows', async () => {
      mockQueue.findMany.mockResolvedValue([]);
      mockCampaigns.findMany
        .mockResolvedValueOnce([{ id: 'mkt-pg-001' }]) // all PGs
        .mockResolvedValueOnce([{ id: 'mkt-intel-001' }]); // children

      await MarketingProspectQueueService.list({ pg_membership: 'none' });

      expect(mockQueue.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            AND: expect.arrayContaining([{
              NOT: {
                OR: [
                  { source_campaign_id: { in: ['mkt-pg-001', 'mkt-intel-001'] } },
                  { proving_ground_id: { in: ['mkt-pg-001'] } },
                ],
              },
            }]),
          }),
        }),
      );
    });

    // PG badge decoration — resolves each row's proving ground from either
    // linkage so every queue surface can show "which PG owns this prospect".
    it('decorates entries with the proving ground from a direct proving_ground_id stamp', async () => {
      mockQueue.findMany.mockResolvedValue([
        queueRow({ id: 'pque-pg-001', proving_ground_id: 'mkt-pg-001' }),
      ]);
      mockQueue.groupBy.mockResolvedValue([{ status: 'queued', _count: { _all: 1 } }]);
      mockCampaigns.findMany.mockResolvedValue([
        {
          id: 'mkt-pg-001', title: 'Austin Plumbers PG', category: 'plumber',
          city: 'Austin', campaign_category: 'proving_ground', parent_campaign_id: null,
        },
        {
          id: PARENT_CAMPAIGN_ID, title: 'City audit', category: 'restaurant',
          city: 'Austin', campaign_category: 'review_management', parent_campaign_id: null,
        },
      ]);

      const result = await MarketingProspectQueueService.list({});

      expect(result.entries[0].proving_ground).toEqual({
        id: 'mkt-pg-001', title: 'Austin Plumbers PG', category: 'plumber', city: 'Austin',
      });
    });

    it('decorates entries with the proving ground via the source campaign\'s PG parent', async () => {
      mockQueue.findMany.mockResolvedValue([
        queueRow({ id: 'pque-pg-002', source_campaign_id: 'mkt-intel-001', proving_ground_id: null }),
      ]);
      mockQueue.groupBy.mockResolvedValue([{ status: 'queued', _count: { _all: 1 } }]);
      mockCampaigns.findMany
        // First call: linked ids (source campaign) → the intel child.
        .mockResolvedValueOnce([{
          id: 'mkt-intel-001', title: 'Intel child', category: 'plumber',
          city: 'Austin', campaign_category: 'directory_enrichment', parent_campaign_id: 'mkt-pg-001',
        }])
        // Second call: parents that are proving grounds.
        .mockResolvedValueOnce([{
          id: 'mkt-pg-001', title: 'Austin Plumbers PG', category: 'plumber',
          city: 'Austin', campaign_category: 'proving_ground',
        }]);

      const result = await MarketingProspectQueueService.list({});

      expect(result.entries[0].proving_ground).toEqual({
        id: 'mkt-pg-001', title: 'Austin Plumbers PG', category: 'plumber', city: 'Austin',
      });
    });

    it('leaves proving_ground null when no linkage resolves to a PG', async () => {
      mockQueue.findMany.mockResolvedValue([queueRow({ id: 'pque-nopg-001' })]);
      mockQueue.groupBy.mockResolvedValue([{ status: 'queued', _count: { _all: 1 } }]);
      // Linked campaigns exist but none are proving grounds.
      mockCampaigns.findMany.mockResolvedValue([{
        id: PARENT_CAMPAIGN_ID, title: 'City audit', category: 'restaurant',
        city: 'Austin', campaign_category: 'review_management', parent_campaign_id: null,
      }]);

      const result = await MarketingProspectQueueService.list({});

      expect(result.entries[0].proving_ground).toBeNull();
    });
  });

  // ─── update ────────────────────────────────────────────────────────────

  describe('update', () => {
    it('patches priority, note, and assigned_to on a queued entry', async () => {
      mockQueue.findUnique.mockResolvedValue(queueRow());
      mockQueue.update.mockImplementation(({ where, data }: any) =>
        Promise.resolve(queueRow({ ...data, id: where.id })),
      );

      const updated = await MarketingProspectQueueService.update('pque-test-001', {
        priority: 'high',
        note: 'call after Tuesday',
        assigned_to: ACTING_USER_ID,
      });

      expect(updated.priority).toBe('high');
      expect(updated.note).toBe('call after Tuesday');
      expect(mockQueue.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'pque-test-001' },
          data: expect.objectContaining({
            priority: 'high',
            note: 'call after Tuesday',
            assigned_to: ACTING_USER_ID,
            assigned_at: expect.any(Date),
          }),
        }),
      );
    });

    it('clears assigned_to and assigned_at when assigned_to is null', async () => {
      mockQueue.findUnique.mockResolvedValue(queueRow({ assigned_to: ACTING_USER_ID }));
      mockQueue.update.mockResolvedValue(queueRow({ assigned_to: null }));

      await MarketingProspectQueueService.update('pque-test-001', { assigned_to: null });

      expect(mockQueue.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ assigned_to: null, assigned_at: null }),
        }),
      );
    });

    it('throws ConflictError when the entry is not in queued status', async () => {
      mockQueue.findUnique.mockResolvedValue(queueRow({ status: 'campaign_created' }));

      await expect(
        MarketingProspectQueueService.update('pque-test-001', { priority: 'high' }),
      ).rejects.toThrow(/not editable/i);
    });

    it('throws NotFoundError when the entry does not exist', async () => {
      mockQueue.findUnique.mockResolvedValue(null);

      await expect(
        MarketingProspectQueueService.update('pque-missing', { priority: 'high' }),
      ).rejects.toThrow(/not found/i);
    });

    // Migration 296 — opening hours are identity enrichment on the snapshot.
    describe('opening hours', () => {
      const hours = {
        monday: { open: '09:00', close: '17:00', closed: false },
        sunday: { open: '09:00', close: '18:00', closed: true },
      };

      it('merges hours into the snapshot, keeping verified_nap.hours in sync', async () => {
        mockQueue.findUnique.mockResolvedValue(queueRow({
          status: 'queued',
          business_snapshot: { address: '1 Main St', verified_nap: { phone: '512-555-0100' } },
        }));
        mockQueue.update.mockResolvedValue(queueRow());

        await MarketingProspectQueueService.update('pque-test-001', { hours });

        expect(mockQueue.update).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({
              business_snapshot: expect.objectContaining({
                address: '1 Main St',
                hours,
                verified_nap: expect.objectContaining({ phone: '512-555-0100', hours }),
              }),
            }),
          }),
        );
      });

      it('clears hours from both snapshot keys when null', async () => {
        mockQueue.findUnique.mockResolvedValue(queueRow({
          status: 'queued',
          business_snapshot: { hours, verified_nap: { hours, phone: '512-555-0100' } },
        }));
        mockQueue.update.mockResolvedValue(queueRow());

        await MarketingProspectQueueService.update('pque-test-001', { hours: null });

        const snapshot = (mockQueue.update.mock.calls[0][0] as any).data.business_snapshot;
        expect(snapshot.hours).toBeUndefined();
        expect(snapshot.verified_nap.hours).toBeUndefined();
        // Other verified fields survive.
        expect(snapshot.verified_nap.phone).toBe('512-555-0100');
      });

      it('is editable on hold / in_thread rows (identity, not cadence)', async () => {
        mockQueue.findUnique.mockResolvedValue(queueRow({ status: 'hold' }));
        mockQueue.update.mockResolvedValue(queueRow({ status: 'hold' }));

        await MarketingProspectQueueService.update('pque-test-001', { hours });

        expect(mockQueue.update).toHaveBeenCalled();
      });

      it('is not editable once the prospect graduated to a campaign', async () => {
        mockQueue.findUnique.mockResolvedValue(queueRow({ status: 'campaign_created' }));

        await expect(
          MarketingProspectQueueService.update('pque-test-001', { hours }),
        ).rejects.toThrow(/not editable/i);
      });
    });
  });

  // ─── createCampaignFromQueue ───────────────────────────────────────────

  describe('createCampaignFromQueue', () => {
    it('replays a scan_unmatched entry through deriveBusinessCampaignFromScanBusiness and marks it processed', async () => {
      const entry = queueRow({ source_kind: 'scan_unmatched', assigned_to: ACTING_USER_ID });
      mockQueue.findUnique.mockResolvedValue(entry);
      const newCampaign = { id: 'mcamp-child-001', assigned_to: null };
      (MarketingHotProspectService as any).getInstance().deriveBusinessCampaignFromScanBusiness.mockResolvedValue({
        campaign: newCampaign,
        created: true,
      });
      mockQueue.update.mockImplementation(({ where, data }: any) =>
        Promise.resolve({ ...entry, ...data, id: where.id }),
      );

      const result = await MarketingProspectQueueService.createCampaignFromQueue({
        queueEntryId: 'pque-test-001',
        actingUserId: ACTING_USER_ID,
      });

      expect(result.created).toBe(true);
      expect(result.campaign.id).toBe('mcamp-child-001');
      // Ownership carried forward: entry had an assignee → campaign updated.
      expect(mockCampaigns.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'mcamp-child-001' },
          data: { assigned_to: ACTING_USER_ID },
        }),
      );
      // Entry marked processed.
      expect(mockQueue.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'pque-test-001' },
          data: expect.objectContaining({
            status: 'campaign_created',
            processed_campaign_id: 'mcamp-child-001',
            processed_at: expect.any(Date),
          }),
        }),
      );
    });

    it('overlays verified NAP onto the scan snapshot when replaying scan_unmatched entries', async () => {
      const entry = queueRow({
        source_kind: 'scan_unmatched',
        status: 'queued',
        business_snapshot: scanSnapshot({
          business_phone: '512-555-0000',
          website: { status: 'none' },
          verified_nap: {
            name: 'Joe Pizza Verified',
            phone: '512-555-0100',
            website: 'https://joepizza.example.com',
            city: 'Dallas',
            state: 'TX',
          },
        }),
      });
      mockQueue.findUnique.mockResolvedValue(entry);
      const newCampaign = { id: 'mcamp-scan-001', city: 'Austin', state: 'TX', assigned_to: null };
      (MarketingHotProspectService as any).getInstance().deriveBusinessCampaignFromScanBusiness.mockResolvedValue({
        campaign: newCampaign,
        created: true,
      });
      mockQueue.update.mockImplementation(({ data }: any) =>
        Promise.resolve({ ...entry, ...data }),
      );
      mockCampaigns.update.mockResolvedValue({ ...newCampaign, city: 'Dallas' });

      await MarketingProspectQueueService.createCampaignFromQueue({
        queueEntryId: 'pque-test-001',
        actingUserId: ACTING_USER_ID,
      });

      // Snapshot passed to the scan derive carries the verified contact fields.
      const passedBusiness = (MarketingHotProspectService as any).getInstance()
        .deriveBusinessCampaignFromScanBusiness.mock.calls[0][1];
      expect(passedBusiness.business_name).toBe('Joe Pizza Verified');
      expect(passedBusiness.business_phone).toBe('512-555-0100');
      expect(passedBusiness.website).toEqual(expect.objectContaining({ url: 'https://joepizza.example.com' }));
      expect(passedBusiness.category).toBe('restaurant');
      // Verified city differs from the parent-derived city → patched onto the
      // top-level geo columns AND the structured address columns.
      expect(mockCampaigns.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'mcamp-scan-001' },
          data: expect.objectContaining({
            city: 'Dallas',
            address_city: 'Dallas',
            address_state: 'TX',
          }),
        }),
      );
    });

    it('replays a category_analysis entry through deriveBusinessCampaign (thin path)', async () => {
      const entry = queueRow({
        business_name: 'Sushi Bar',
        source_kind: 'category_analysis',
        business_snapshot: thinSnapshot(),
        detected_signals: ['RA_NO_WEBSITE'],
        signal_count: 1,
        rating: 4.5,
        review_count: 120,
        assigned_to: null,
      });
      mockQueue.findUnique.mockResolvedValue(entry);
      const newCampaign = { id: 'mcamp-child-002', assigned_to: ACTING_USER_ID };
      (MarketingCampaignService as any).deriveBusinessCampaign.mockResolvedValue(newCampaign);
      mockQueue.update.mockResolvedValue({ ...entry, status: 'campaign_created', processed_campaign_id: 'mcamp-child-002' });

      const result = await MarketingProspectQueueService.createCampaignFromQueue({
        queueEntryId: 'pque-test-001',
        actingUserId: ACTING_USER_ID,
      });

      expect(result.campaign.id).toBe('mcamp-child-002');
      expect(MarketingCampaignService.deriveBusinessCampaign).toHaveBeenCalledWith(
        expect.objectContaining({
          parentId: PARENT_CAMPAIGN_ID,
          businessName: 'Sushi Bar',
          rating: 4.5,
          reviewCount: 120,
          detectedSignals: ['RA_NO_WEBSITE'],
          assignedTo: ACTING_USER_ID, // entry unassigned → falls back to acting user
        }),
        undefined,
      );
    });

    it('prefers verified_nap over the raw snapshot on the thin path (phone/website/owner/category)', async () => {
      const entry = queueRow({
        business_name: 'Sushi Bar',
        source_kind: 'category_analysis',
        business_snapshot: thinSnapshot({
          phone: '512-555-0000',
          website: 'https://stale.example.com',
          verified_nap: {
            name: 'Sushi Bar Verified',
            phone: '512-555-0100',
            website: 'https://verified.example.com',
            category: 'Japanese Grocery',
            owner_name: 'Kenji Sato',
          },
        }),
        detected_signals: ['RA_NO_WEBSITE'],
        signal_count: 1,
        rating: 4.5,
        review_count: 120,
        assigned_to: null,
      });
      mockQueue.findUnique.mockResolvedValue(entry);
      const newCampaign = { id: 'mcamp-child-003', assigned_to: ACTING_USER_ID };
      (MarketingCampaignService as any).deriveBusinessCampaign.mockResolvedValue(newCampaign);
      mockQueue.update.mockResolvedValue({ ...entry, status: 'campaign_created', processed_campaign_id: 'mcamp-child-003' });

      await MarketingProspectQueueService.createCampaignFromQueue({
        queueEntryId: 'pque-test-001',
        actingUserId: ACTING_USER_ID,
      });

      expect(MarketingCampaignService.deriveBusinessCampaign).toHaveBeenCalledWith(
        expect.objectContaining({
          phone: '512-555-0100',
          websiteUrl: 'https://verified.example.com',
          ownerNames: ['Kenji Sato'],
          categoryOverride: 'Japanese Grocery',
        }),
        undefined,
      );
    });

    // Migration 296 — verified hours ride onto the derived campaign.
    it('passes verified hours through to deriveBusinessCampaign on the thin path', async () => {
      const hours = {
        monday: { open: '09:00', close: '17:00', closed: false },
        sunday: { open: '09:00', close: '18:00', closed: true },
      };
      const entry = queueRow({
        business_name: 'Sushi Bar',
        source_kind: 'category_analysis',
        business_snapshot: thinSnapshot({ verified_nap: { hours } }),
        detected_signals: ['RA_NO_WEBSITE'],
        signal_count: 1,
        assigned_to: null,
      });
      mockQueue.findUnique.mockResolvedValue(entry);
      (MarketingCampaignService as any).deriveBusinessCampaign.mockResolvedValue({ id: 'mcamp-child-004' });
      mockQueue.update.mockResolvedValue({ ...entry, status: 'campaign_created', processed_campaign_id: 'mcamp-child-004' });

      await MarketingProspectQueueService.createCampaignFromQueue({
        queueEntryId: 'pque-test-001',
        actingUserId: ACTING_USER_ID,
      });

      expect(MarketingCampaignService.deriveBusinessCampaign).toHaveBeenCalledWith(
        expect.objectContaining({ businessHours: hours }),
        undefined,
      );
    });

    it('prefers verified_nap.hours over a stale flat snapshot hours when both exist', async () => {
      const flatHours = { monday: { open: '08:00', close: '16:00', closed: false } };
      const napHours = { monday: { open: '09:00', close: '17:00', closed: false } };
      const entry = queueRow({
        business_name: 'Sushi Bar',
        source_kind: 'category_analysis',
        business_snapshot: thinSnapshot({ hours: flatHours, verified_nap: { hours: napHours } }),
        detected_signals: ['RA_NO_WEBSITE'],
        signal_count: 1,
        assigned_to: null,
      });
      mockQueue.findUnique.mockResolvedValue(entry);
      (MarketingCampaignService as any).deriveBusinessCampaign.mockResolvedValue({ id: 'mcamp-child-005' });
      mockQueue.update.mockResolvedValue({ ...entry, status: 'campaign_created', processed_campaign_id: 'mcamp-child-005' });

      await MarketingProspectQueueService.createCampaignFromQueue({
        queueEntryId: 'pque-test-001',
        actingUserId: ACTING_USER_ID,
      });

      expect(MarketingCampaignService.deriveBusinessCampaign).toHaveBeenCalledWith(
        expect.objectContaining({ businessHours: napHours }),
        undefined,
      );
    });

    it('is idempotent — returns the existing campaign on repeat calls', async () => {
      const entry = queueRow({
        status: 'campaign_created',
        processed_campaign_id: 'mcamp-child-001',
      });
      mockQueue.findUnique.mockResolvedValue(entry);
      mockCampaigns.findUnique.mockResolvedValue({ id: 'mcamp-child-001', stage: 'seek' });

      const result = await MarketingProspectQueueService.createCampaignFromQueue({
        queueEntryId: 'pque-test-001',
        actingUserId: ACTING_USER_ID,
      });

      expect(result.created).toBe(false);
      expect(result.campaign.id).toBe('mcamp-child-001');
      // No derive service called, no update.
      expect((MarketingHotProspectService as any).getInstance().deriveBusinessCampaignFromScanBusiness).not.toHaveBeenCalled();
      expect(mockQueue.update).not.toHaveBeenCalled();
    });

    it('idempotent path heals the seed link and graduates a still-seek campaign', async () => {
      // Campaign graduated BEFORE the proving-ground preflight minted the
      // seed — a re-run of create-campaign must link the seed ('sibling')
      // and run the same seek→seed graduation the fresh-create path does.
      const entry = queueRow({
        status: 'campaign_created',
        processed_campaign_id: 'mcamp-preseed-001',
        seed_id: 'dps-preseed-001',
      });
      mockQueue.findUnique.mockResolvedValue(entry);
      mockCampaigns.findUnique.mockResolvedValue({ id: 'mcamp-preseed-001', stage: 'seek' });

      const result = await MarketingProspectQueueService.createCampaignFromQueue({
        queueEntryId: 'pque-test-001',
        actingUserId: ACTING_USER_ID,
      });

      expect(result.created).toBe(false);
      expect(DirectorySeedCampaignLinkService.linkCampaign).toHaveBeenCalledWith(
        'dps-preseed-001',
        'mcamp-preseed-001',
        'sibling',
        expect.objectContaining({ actorId: ACTING_USER_ID }),
      );
      expect(MarketingCampaignService.graduateCampaignForPreflightSeed).toHaveBeenCalledWith(
        'mcamp-preseed-001',
        'dps-preseed-001',
        undefined,
      );
    });

    it('fresh create auto-advances seek → seed when the queue entry carries seed_id', async () => {
      const entry = queueRow({ source_kind: 'scan_unmatched', seed_id: 'dps-preflight-001' });
      mockQueue.findUnique.mockResolvedValue(entry);
      (MarketingHotProspectService as any).getInstance().deriveBusinessCampaignFromScanBusiness.mockResolvedValue({
        campaign: { id: 'mcamp-new-001', stage: 'seek' },
        created: true,
      });
      mockQueue.update.mockImplementation(({ where, data }: any) =>
        Promise.resolve({ ...entry, ...data, id: where.id }),
      );

      const result = await MarketingProspectQueueService.createCampaignFromQueue({
        queueEntryId: 'pque-test-001',
        actingUserId: ACTING_USER_ID,
      });

      expect(DirectorySeedCampaignLinkService.linkCampaign).toHaveBeenCalledWith(
        'dps-preflight-001',
        'mcamp-new-001',
        'sibling',
        expect.objectContaining({ actorId: ACTING_USER_ID }),
      );
      expect(MarketingCampaignService.graduateCampaignForPreflightSeed).toHaveBeenCalledWith(
        'mcamp-new-001',
        'dps-preflight-001',
        undefined,
      );
      expect(result.campaign.stage).toBe('seed');
    });

    it('still marks the entry processed when the derive service returns created:false (AC84 collision)', async () => {
      const entry = queueRow({ source_kind: 'scan_unmatched', assigned_to: null });
      mockQueue.findUnique.mockResolvedValue(entry);
      const existingCampaign = { id: 'mcamp-preexisting-001', assigned_to: null };
      (MarketingHotProspectService as any).getInstance().deriveBusinessCampaignFromScanBusiness.mockResolvedValue({
        campaign: existingCampaign,
        created: false,
      });
      mockQueue.update.mockResolvedValue({ ...entry, status: 'campaign_created', processed_campaign_id: 'mcamp-preexisting-001' });

      const result = await MarketingProspectQueueService.createCampaignFromQueue({
        queueEntryId: 'pque-test-001',
        actingUserId: ACTING_USER_ID,
      });

      expect(result.created).toBe(false);
      expect(result.campaign.id).toBe('mcamp-preexisting-001');
      expect(mockQueue.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'campaign_created',
            processed_campaign_id: 'mcamp-preexisting-001',
          }),
        }),
      );
    });

    it('treats source_campaign_id=null as a manual entry (no parent) and creates a business-scope campaign', async () => {
      // The manual path intentionally handles null source_campaign_id — there
      // is no parent to derive from, so the campaign is seeded from the queue
      // entry's own fields. This is the "manually queued prospect" flow.
      const entry = queueRow({
        source_kind: 'manual',
        source_campaign_id: null,
        source_scope: null,
        detected_signals: [],
        signal_count: 0,
        note: null,
      });
      mockQueue.findUnique.mockResolvedValue(entry);
      const newCampaign = { id: 'mcamp-manual-003' };
      (MarketingCampaignService as any).createCampaign.mockResolvedValue(newCampaign);
      mockQueue.update.mockImplementation(({ where, data }: any) =>
        Promise.resolve({ ...entry, ...data, id: where.id }),
      );

      const result = await MarketingProspectQueueService.createCampaignFromQueue({
        queueEntryId: 'pque-test-001',
        actingUserId: ACTING_USER_ID,
      });

      expect(result.created).toBe(true);
      expect(result.campaign.id).toBe('mcamp-manual-003');
      expect(MarketingCampaignService.createCampaign).toHaveBeenCalledWith(
        expect.objectContaining({ scope: 'business', businessName: 'Joe Pizza' }),
        undefined,
      );
    });

    // ─── operator note carryover ────────────────────────────────────────
    // The queue entry's `note` field (operator-entered at queue time) must
    // be carried forward into the campaign's `notes` on every spawn path.

    it('carries the operator note into the campaign on the manual path (no parent)', async () => {
      const entry = queueRow({
        source_kind: 'manual',
        source_campaign_id: null,
        source_scope: null,
        city: 'Indianapolis',
        category: 'African Grocery Store',
        detected_signals: [],
        signal_count: 0,
        note: 'Owner mentioned they are closing soon.',
      });
      mockQueue.findUnique.mockResolvedValue(entry);
      const newCampaign = { id: 'mcamp-manual-001', notes: '' };
      (MarketingCampaignService as any).createCampaign.mockResolvedValue(newCampaign);
      mockQueue.update.mockImplementation(({ where, data }: any) =>
        Promise.resolve({ ...entry, ...data, id: where.id }),
      );

      await MarketingProspectQueueService.createCampaignFromQueue({
        queueEntryId: 'pque-test-001',
        actingUserId: ACTING_USER_ID,
      });

      expect(MarketingCampaignService.createCampaign).toHaveBeenCalledWith(
        expect.objectContaining({
          scope: 'business',
          businessName: 'Joe Pizza',
          notes: expect.stringContaining('Operator note: Owner mentioned they are closing soon.'),
        }),
        undefined,
      );
    });

    it('does not add an operator note line on the manual path when note is null', async () => {
      const entry = queueRow({
        source_kind: 'manual',
        source_campaign_id: null,
        source_scope: null,
        detected_signals: [],
        signal_count: 0,
        note: null,
      });
      mockQueue.findUnique.mockResolvedValue(entry);
      (MarketingCampaignService as any).createCampaign.mockResolvedValue({ id: 'mcamp-manual-002' });
      mockQueue.update.mockImplementation(({ where, data }: any) =>
        Promise.resolve({ ...entry, ...data, id: where.id }),
      );

      await MarketingProspectQueueService.createCampaignFromQueue({
        queueEntryId: 'pque-test-001',
        actingUserId: ACTING_USER_ID,
      });

      const callArgs = (MarketingCampaignService as any).createCampaign.mock.calls[0][0];
      expect(callArgs.notes).not.toContain('Operator note');
    });

    it('passes the operator note through to deriveBusinessCampaign on the thin path', async () => {
      const entry = queueRow({
        business_name: 'Sushi Bar',
        source_kind: 'category_analysis',
        business_snapshot: thinSnapshot(),
        detected_signals: ['RA_NO_WEBSITE'],
        signal_count: 1,
        note: 'Prefers email contact.',
      });
      mockQueue.findUnique.mockResolvedValue(entry);
      (MarketingCampaignService as any).deriveBusinessCampaign.mockResolvedValue({ id: 'mcamp-thin-001' });
      mockQueue.update.mockResolvedValue({ ...entry, status: 'campaign_created', processed_campaign_id: 'mcamp-thin-001' });

      await MarketingProspectQueueService.createCampaignFromQueue({
        queueEntryId: 'pque-test-001',
        actingUserId: ACTING_USER_ID,
      });

      expect(MarketingCampaignService.deriveBusinessCampaign).toHaveBeenCalledWith(
        expect.objectContaining({
          parentId: PARENT_CAMPAIGN_ID,
          businessName: 'Sushi Bar',
          note: 'Prefers email contact.',
        }),
        undefined,
      );
    });

    it('passes the operator note through to deriveBusinessCampaignFromScanBusiness on the scan path', async () => {
      const entry = queueRow({
        source_kind: 'scan_unmatched',
        note: 'High-intent — requested callback.',
      });
      mockQueue.findUnique.mockResolvedValue(entry);
      (MarketingHotProspectService as any).getInstance().deriveBusinessCampaignFromScanBusiness.mockResolvedValue({
        campaign: { id: 'mcamp-scan-001', assigned_to: null },
        created: true,
      });
      mockQueue.update.mockImplementation(({ where, data }: any) =>
        Promise.resolve({ ...entry, ...data, id: where.id }),
      );

      await MarketingProspectQueueService.createCampaignFromQueue({
        queueEntryId: 'pque-test-001',
        actingUserId: ACTING_USER_ID,
      });

      expect((MarketingHotProspectService as any).getInstance().deriveBusinessCampaignFromScanBusiness).toHaveBeenCalledWith(
        PARENT_CAMPAIGN_ID,
        scanSnapshot(),
        undefined,
        { note: 'High-intent — requested callback.' },
      );
    });
  });

  // ─── dismiss ───────────────────────────────────────────────────────────

  describe('dismiss', () => {
    it('sets status dismissed with a reason and processed_at', async () => {
      mockQueue.findUnique.mockResolvedValue(queueRow());
      mockQueue.update.mockImplementation(({ where, data }: any) =>
        Promise.resolve(queueRow({ ...data, id: where.id })),
      );

      const result = await MarketingProspectQueueService.dismiss({
        queueEntryId: 'pque-test-001',
        reason: 'bad_fit',
      });

      expect(result.status).toBe('dismissed');
      expect(result.dismissed_reason).toBe('bad_fit');
      expect(mockQueue.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'pque-test-001' },
          data: expect.objectContaining({
            status: 'dismissed',
            dismissed_reason: 'bad_fit',
            processed_at: expect.any(Date),
          }),
        }),
      );
    });

    it('is idempotent — dismissing an already-dismissed entry just updates the reason', async () => {
      mockQueue.findUnique.mockResolvedValue(queueRow({ status: 'dismissed', dismissed_reason: 'bad_fit' }));
      mockQueue.update.mockResolvedValue(queueRow({ status: 'dismissed', dismissed_reason: 'duplicate' }));

      const result = await MarketingProspectQueueService.dismiss({
        queueEntryId: 'pque-test-001',
        reason: 'duplicate',
      });

      expect(result.dismissed_reason).toBe('duplicate');
    });

    it('throws NotFoundError when the entry does not exist', async () => {
      mockQueue.findUnique.mockResolvedValue(null);

      await expect(
        MarketingProspectQueueService.dismiss({ queueEntryId: 'pque-missing' }),
      ).rejects.toThrow(/not found/i);
    });

    it('rejects the linked public suggestion when a suggestion-sourced entry is dismissed (Migration 310)', async () => {
      mockQueue.findUnique.mockResolvedValue(
        queueRow({ status: 'intake', business_snapshot: { suggestion_id: 'dsug-001' } }),
      );
      mockQueue.update.mockImplementation(({ where, data }: any) =>
        Promise.resolve(queueRow({ ...data, id: where.id })),
      );

      await MarketingProspectQueueService.dismiss({ queueEntryId: 'pque-test-001', reason: 'bad_fit' });

      // syncLinkedSuggestion issues two raw writes: the suggestion status
      // flip and the intake-ticket resolve.
      expect(mockExecuteRaw).toHaveBeenCalledTimes(2);
    });
  });

  // ─── graduate (Migration 310) ──────────────────────────────────────────

  describe('graduate', () => {
    it('graduates an intake entry to queued without stamping verification', async () => {
      mockQueue.findUnique.mockResolvedValue(queueRow({ status: 'intake' }));
      mockQueue.update.mockImplementation(({ data }: any) =>
        Promise.resolve(queueRow({ ...data, status: 'queued' })),
      );

      const result = await MarketingProspectQueueService.graduate({
        queueEntryId: 'pque-test-001',
        target: 'queued',
        actingUserId: ACTING_USER_ID,
      });

      expect(result.status).toBe('queued');
      expect(mockQueue.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'pque-test-001' },
          data: expect.objectContaining({ status: 'queued' }),
        }),
      );
      const updateData = mockQueue.update.mock.calls[0][0].data;
      expect(updateData.verification).toBeUndefined();
    });

    it('graduates an intake entry to verify_then_outreach and stamps verification.requested_at', async () => {
      mockQueue.findUnique.mockResolvedValue(queueRow({ status: 'intake' }));
      mockQueue.update.mockImplementation(({ data }: any) =>
        Promise.resolve(queueRow({ ...data, status: 'verify_then_outreach' })),
      );

      const result = await MarketingProspectQueueService.graduate({
        queueEntryId: 'pque-test-001',
        target: 'verify_then_outreach',
        actingUserId: ACTING_USER_ID,
      });

      expect(result.status).toBe('verify_then_outreach');
      expect(mockQueue.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'verify_then_outreach',
            verification: expect.objectContaining({
              requested_by: ACTING_USER_ID,
              requested_at: expect.any(String),
            }),
          }),
        }),
      );
    });

    it('flips the linked suggestion to under_review on graduation', async () => {
      mockQueue.findUnique.mockResolvedValue(
        queueRow({ status: 'intake', business_snapshot: { suggestion_id: 'dsug-001' } }),
      );
      mockQueue.update.mockImplementation(({ data }: any) =>
        Promise.resolve(queueRow({ ...data, status: 'queued' })),
      );

      await MarketingProspectQueueService.graduate({
        queueEntryId: 'pque-test-001',
        target: 'queued',
      });

      expect(mockExecuteRaw).toHaveBeenCalledTimes(2);
    });

    it('throws ConflictError when the entry is not intake', async () => {
      mockQueue.findUnique.mockResolvedValue(queueRow({ status: 'queued' }));

      await expect(
        MarketingProspectQueueService.graduate({ queueEntryId: 'pque-test-001', target: 'queued' }),
      ).rejects.toThrow(/cannot be graduated/i);
    });

    it('throws NotFoundError when the entry does not exist', async () => {
      mockQueue.findUnique.mockResolvedValue(null);

      await expect(
        MarketingProspectQueueService.graduate({ queueEntryId: 'pque-missing', target: 'queued' }),
      ).rejects.toThrow(/not found/i);
    });
  });

  // ─── requestVerification (Migration 255) ──────────────────────────────

  describe('requestVerification', () => {
    it('moves a queued entry to verify_then_outreach and stamps verification.requested_at', async () => {
      mockQueue.findUnique.mockResolvedValue(queueRow({ status: 'queued' }));
      mockQueue.update.mockImplementation(({ data }: any) =>
        Promise.resolve(queueRow({ ...data, status: 'verify_then_outreach' })),
      );

      const result = await MarketingProspectQueueService.requestVerification({
        queueEntryId: 'pque-test-001',
        actingUserId: ACTING_USER_ID,
      });

      expect(result.status).toBe('verify_then_outreach');
      expect(mockQueue.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'pque-test-001' },
          data: expect.objectContaining({
            status: 'verify_then_outreach',
            verification: expect.objectContaining({
              requested_by: ACTING_USER_ID,
            }),
          }),
        }),
      );
    });

    it('throws ConflictError when the entry is already in verify_then_outreach (no double-request)', async () => {
      mockQueue.findUnique.mockResolvedValue(queueRow({ status: 'verify_then_outreach' }));

      await expect(
        MarketingProspectQueueService.requestVerification({ queueEntryId: 'pque-test-001' }),
      ).rejects.toThrow(/cannot be moved to verify/i);
    });

    it('throws ConflictError when the entry is campaign_created', async () => {
      mockQueue.findUnique.mockResolvedValue(queueRow({ status: 'campaign_created' }));

      await expect(
        MarketingProspectQueueService.requestVerification({ queueEntryId: 'pque-test-001' }),
      ).rejects.toThrow(/cannot be moved to verify/i);
    });

    it('throws ConflictError when the entry is dismissed', async () => {
      mockQueue.findUnique.mockResolvedValue(queueRow({ status: 'dismissed' }));

      await expect(
        MarketingProspectQueueService.requestVerification({ queueEntryId: 'pque-test-001' }),
      ).rejects.toThrow(/cannot be moved to verify/i);
    });

    it('throws NotFoundError when the entry does not exist', async () => {
      mockQueue.findUnique.mockResolvedValue(null);

      await expect(
        MarketingProspectQueueService.requestVerification({ queueEntryId: 'pque-missing' }),
      ).rejects.toThrow(/not found/i);
    });
  });

  // ─── resolveVerification (Migration 255) ───────────────────────────────

  describe('resolveVerification', () => {
    it('re-queues with verified NAP when nextAction=requeue', async () => {
      const verifyRow = queueRow({
        status: 'verify_then_outreach',
        verification: { requested_at: '2026-09-01T00:00:00Z', requested_by: ACTING_USER_ID },
      });
      mockQueue.findUnique.mockResolvedValue(verifyRow);
      mockQueue.update.mockImplementation(({ data }: any) =>
        Promise.resolve({ ...verifyRow, ...data, status: 'queued' }),
      );

      const result = await MarketingProspectQueueService.resolveVerification({
        queueEntryId: 'pque-test-001',
        outcome: 'operational',
        verifiedName: 'Daree Salam African Market',
        verifiedPhone: '412-555-0100',
        verifiedAddress: '123 Main St',
        verifiedCity: 'Pittsburgh',
        verifiedState: 'PA',
        ownerReceptivity: 'neutral',
        callNotes: 'Owner confirmed open; no website.',
        nextAction: 'requeue',
        actingUserId: ACTING_USER_ID,
      });

      expect(result.queueEntry.status).toBe('queued');
      expect(result.campaign).toBeNull();
      // NAP fields written to top-level columns
      expect(mockQueue.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'queued',
            business_name: 'Daree Salam African Market',
            city: 'Pittsburgh',
            state: 'PA',
            business_snapshot: expect.objectContaining({
              verified_nap: expect.objectContaining({
                phone: '412-555-0100',
                address: '123 Main St',
              }),
            }),
          }),
        }),
      );
    });

    it('splits a combined verifiedAddress into street + city/state/zip at the write boundary', async () => {
      const verifyRow = queueRow({
        status: 'verify_then_outreach',
        verification: { requested_at: '2026-09-01T00:00:00Z', requested_by: ACTING_USER_ID },
      });
      mockQueue.findUnique.mockResolvedValue(verifyRow);
      mockQueue.update.mockImplementation(({ data }: any) =>
        Promise.resolve({ ...verifyRow, ...data, status: 'queued' }),
      );

      await MarketingProspectQueueService.resolveVerification({
        queueEntryId: 'pque-test-001',
        outcome: 'operational',
        verifiedAddress: '2605 Independence Avenue, Kansas City, MO 64124',
        nextAction: 'requeue',
        actingUserId: ACTING_USER_ID,
      });

      expect(mockQueue.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            city: 'Kansas City',
            state: 'MO',
            business_snapshot: expect.objectContaining({
              address: '2605 Independence Avenue',
              address_city: 'Kansas City',
              address_state: 'MO',
              address_zip: '64124',
              verified_nap: expect.objectContaining({
                address: '2605 Independence Avenue',
                city: 'Kansas City',
                state: 'MO',
                zip: '64124',
              }),
            }),
          }),
        }),
      );
    });

    // Migration 296 — opening hours captured on the verification call.
    it('writes verified opening hours onto the snapshot (verified_nap.hours + flat hours)', async () => {
      const verifyRow = queueRow({
        status: 'verify_then_outreach',
        verification: { requested_at: '2026-09-01T00:00:00Z', requested_by: ACTING_USER_ID },
      });
      mockQueue.findUnique.mockResolvedValue(verifyRow);
      mockQueue.update.mockImplementation(({ data }: any) =>
        Promise.resolve({ ...verifyRow, ...data, status: 'queued' }),
      );

      const hours = {
        monday: { open: '09:00', close: '17:00', closed: false },
        sunday: { open: '09:00', close: '18:00', closed: true },
      };

      await MarketingProspectQueueService.resolveVerification({
        queueEntryId: 'pque-test-001',
        outcome: 'operational',
        verifiedHours: hours,
        nextAction: 'requeue',
        actingUserId: ACTING_USER_ID,
      });

      expect(mockQueue.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            business_snapshot: expect.objectContaining({
              hours,
              verified_nap: expect.objectContaining({ hours }),
            }),
          }),
        }),
      );
    });

    it('omits hours from the snapshot when none were captured', async () => {
      const verifyRow = queueRow({
        status: 'verify_then_outreach',
        verification: { requested_at: '2026-09-01T00:00:00Z', requested_by: ACTING_USER_ID },
      });
      mockQueue.findUnique.mockResolvedValue(verifyRow);
      mockQueue.update.mockImplementation(({ data }: any) =>
        Promise.resolve({ ...verifyRow, ...data, status: 'queued' }),
      );

      await MarketingProspectQueueService.resolveVerification({
        queueEntryId: 'pque-test-001',
        outcome: 'operational',
        verifiedName: 'Joe Pizza',
        verifiedHours: {},
        nextAction: 'requeue',
        actingUserId: ACTING_USER_ID,
      });

      const snapshot = (mockQueue.update.mock.calls[0][0] as any).data.business_snapshot;
      expect(snapshot.hours).toBeUndefined();
      expect(snapshot.verified_nap.hours).toBeUndefined();
    });

    it('writes verified enrichment (website/email/category/owner) onto the entry when nextAction=requeue', async () => {      const verifyRow = queueRow({
        status: 'verify_then_outreach',
        business_snapshot: { website: 'https://stale.example.com', email: 'old@example.com' },
        verification: { requested_at: '2026-09-01T00:00:00Z', requested_by: ACTING_USER_ID },
      });
      mockQueue.findUnique.mockResolvedValue(verifyRow);
      mockQueue.update.mockImplementation(({ data }: any) =>
        Promise.resolve({ ...verifyRow, ...data, status: 'queued' }),
      );

      const result = await MarketingProspectQueueService.resolveVerification({
        queueEntryId: 'pque-test-001',
        outcome: 'operational',
        verifiedName: 'Daree Salam African Market',
        verifiedPhone: '412-555-0100',
        verifiedWebsite: 'https://dareesalam.example.com',
        verifiedEmail: 'owner@dareesalam.example.com',
        verifiedCategory: 'African Grocery',
        verifiedOwnerName: 'Maria Daree',
        nextAction: 'requeue',
        actingUserId: ACTING_USER_ID,
      });

      expect(result.queueEntry.status).toBe('queued');
      expect(mockQueue.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'queued',
            // Enrichment fields land on the row + snapshot + verification record.
            category: 'African Grocery',
            business_snapshot: expect.objectContaining({
              website: 'https://dareesalam.example.com',
              email: 'owner@dareesalam.example.com',
              owner_name: 'Maria Daree',
              verified_nap: expect.objectContaining({
                website: 'https://dareesalam.example.com',
                email: 'owner@dareesalam.example.com',
                owner_name: 'Maria Daree',
              }),
            }),
            verification: expect.objectContaining({
              verified_website: 'https://dareesalam.example.com',
              verified_email: 'owner@dareesalam.example.com',
              verified_category: 'African Grocery',
              verified_owner_name: 'Maria Daree',
            }),
          }),
        }),
      );
    });

    it('dismisses with reason=unverified_closed when nextAction=dismiss', async () => {
      mockQueue.findUnique.mockResolvedValue(queueRow({
        status: 'verify_then_outreach',
        verification: { requested_at: '2026-09-01T00:00:00Z', requested_by: ACTING_USER_ID },
      }));
      mockQueue.update.mockImplementation(({ data }: any) =>
        Promise.resolve(queueRow({ ...data, status: 'dismissed' })),
      );

      const result = await MarketingProspectQueueService.resolveVerification({
        queueEntryId: 'pque-test-001',
        outcome: 'closed',
        nextAction: 'dismiss',
        actingUserId: ACTING_USER_ID,
      });

      expect(result.queueEntry.status).toBe('dismissed');
      expect(mockQueue.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'dismissed',
            dismissed_reason: 'unverified_closed',
          }),
        }),
      );
    });

    it('creates a campaign when nextAction=create_campaign (flips to queued first)', async () => {
      const verifyRow = queueRow({
        status: 'verify_then_outreach',
        source_kind: 'category_analysis',
        verification: { requested_at: '2026-09-01T00:00:00Z', requested_by: ACTING_USER_ID },
      });
      // First findUnique: resolveVerification sees the verify row.
      // Second findUnique: createCampaignFromQueue (called internally after
      // the flip update) must see status='queued' so its guard passes.
      const queuedRow = { ...verifyRow, status: 'queued' };
      mockQueue.findUnique
        .mockResolvedValueOnce(verifyRow)
        .mockResolvedValueOnce(queuedRow);
      // First update: flip to queued + stamp verification. Second update
      // (inside createCampaignFromQueue): mark campaign_created.
      mockQueue.update.mockImplementation(({ data }: any) =>
        Promise.resolve({ ...verifyRow, ...data }),
      );
      const mockCampaign = { id: 'mcamp-new-001', title: 'Joe Pizza — Review Recovery' };
      (MarketingCampaignService.deriveBusinessCampaign as any).mockResolvedValue(mockCampaign);

      const result = await MarketingProspectQueueService.resolveVerification({
        queueEntryId: 'pque-test-001',
        outcome: 'operational',
        verifiedName: 'Joe Pizza',
        ownerReceptivity: 'interested',
        nextAction: 'create_campaign',
        actingUserId: ACTING_USER_ID,
      });

      expect(result.campaign).toEqual(mockCampaign);
      expect(result.created).toBe(true);
      // The first update should flip status to 'queued'
      const firstCall = mockQueue.update.mock.calls[0][0];
      expect(firstCall.data.status).toBe('queued');
    });

    it('throws ConflictError when the entry is not in verify_then_outreach', async () => {
      mockQueue.findUnique.mockResolvedValue(queueRow({ status: 'queued' }));

      await expect(
        MarketingProspectQueueService.resolveVerification({
          queueEntryId: 'pque-test-001',
          outcome: 'operational',
          nextAction: 'requeue',
        }),
      ).rejects.toThrow(/not pending verification/i);
    });

    it('throws NotFoundError when the entry does not exist', async () => {
      mockQueue.findUnique.mockResolvedValue(null);

      await expect(
        MarketingProspectQueueService.resolveVerification({
          queueEntryId: 'pque-missing',
          outcome: 'operational',
          nextAction: 'requeue',
        }),
      ).rejects.toThrow(/not found/i);
    });

    it('writes verified social + directory profiles into the snapshot and verification record', async () => {
      const verifyRow = queueRow({
        status: 'verify_then_outreach',
        verification: { requested_at: '2026-09-01T00:00:00Z', requested_by: ACTING_USER_ID },
      });
      mockQueue.findUnique.mockResolvedValue(verifyRow);
      mockQueue.update.mockImplementation(({ data }: any) =>
        Promise.resolve({ ...verifyRow, ...data, status: 'queued' }),
      );

      await MarketingProspectQueueService.resolveVerification({
        queueEntryId: 'pque-test-001',
        outcome: 'operational',
        verifiedSocialProfiles: [{ platform: 'facebook', url: 'https://facebook.com/daree' }],
        verifiedDirectoryProfiles: [{ platform: 'google', url: 'https://g.page/daree' }],
        nextAction: 'requeue',
        actingUserId: ACTING_USER_ID,
      });

      expect(mockQueue.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            business_snapshot: expect.objectContaining({
              social_profiles: [{ platform: 'facebook', url: 'https://facebook.com/daree' }],
              directory_profiles: [
                expect.objectContaining({ platform: 'google', url: 'https://g.page/daree', claim_status: 'unknown' }),
              ],
            }),
            verification: expect.objectContaining({
              verified_social_profiles: [{ platform: 'facebook', url: 'https://facebook.com/daree' }],
              verified_directory_profiles: [expect.objectContaining({ platform: 'google' })],
            }),
          }),
        }),
      );
    });

    it('drops incomplete social/directory rows rather than persisting blanks', async () => {
      const verifyRow = queueRow({
        status: 'verify_then_outreach',
        verification: { requested_at: '2026-09-01T00:00:00Z', requested_by: ACTING_USER_ID },
      });
      mockQueue.findUnique.mockResolvedValue(verifyRow);
      mockQueue.update.mockImplementation(({ data }: any) =>
        Promise.resolve({ ...verifyRow, ...data, status: 'queued' }),
      );

      await MarketingProspectQueueService.resolveVerification({
        queueEntryId: 'pque-test-001',
        outcome: 'operational',
        verifiedSocialProfiles: [{ platform: 'facebook', url: '  ' }, { platform: '', url: 'https://x.example.com' }],
        nextAction: 'requeue',
        actingUserId: ACTING_USER_ID,
      });

      const updateData = mockQueue.update.mock.calls[0][0].data;
      expect(updateData.business_snapshot?.social_profiles).toBeUndefined();
      expect(updateData.verification?.verified_social_profiles).toBeUndefined();
    });

    it('rejects nextAction=create_campaign for a non-operational outcome (closed temporarily)', async () => {
      mockQueue.findUnique.mockResolvedValue(queueRow({
        status: 'verify_then_outreach',
        verification: { requested_at: '2026-09-01T00:00:00Z', requested_by: ACTING_USER_ID },
      }));

      await expect(
        MarketingProspectQueueService.resolveVerification({
          queueEntryId: 'pque-test-001',
          outcome: 'closed_temporarily',
          nextAction: 'create_campaign',
        }),
      ).rejects.toThrow(/cannot create a campaign/i);
    });
  });

  // ─── update editability + createCampaign guard (Migration 255) ────────

  describe('update — contacted flag', () => {
    it('writes manually_contacted_at into the snapshot when contacted=true', async () => {
      mockQueue.findUnique.mockResolvedValue(queueRow({ status: 'queued' }));
      mockQueue.update.mockImplementation(({ where, data }: any) =>
        Promise.resolve(queueRow({ ...data, id: where.id })),
      );

      await MarketingProspectQueueService.update('pque-test-001', { contacted: true });

      const data = mockQueue.update.mock.calls[0][0].data;
      expect(typeof data.business_snapshot.manually_contacted_at).toBe('string');
      // Existing snapshot keys are preserved by the merge.
      expect(data.business_snapshot.business_name).toBe('Joe Pizza');
    });

    it('clears manually_contacted_at when contacted=false', async () => {
      mockQueue.findUnique.mockResolvedValue(queueRow({
        status: 'queued',
        business_snapshot: scanSnapshot({ manually_contacted_at: '2026-10-06T00:00:00.000Z' }),
      }));
      mockQueue.update.mockImplementation(({ where, data }: any) =>
        Promise.resolve(queueRow({ ...data, id: where.id })),
      );

      await MarketingProspectQueueService.update('pque-test-001', { contacted: false });

      const data = mockQueue.update.mock.calls[0][0].data;
      expect(data.business_snapshot.manually_contacted_at).toBeUndefined();
    });

    it('allows the contacted flag on a hold entry (enrichment patch)', async () => {
      mockQueue.findUnique.mockResolvedValue(queueRow({ status: 'hold' }));
      mockQueue.update.mockImplementation(({ where, data }: any) =>
        Promise.resolve(queueRow({ ...data, id: where.id })),
      );

      await MarketingProspectQueueService.update('pque-test-001', { contacted: true });

      expect(mockQueue.update).toHaveBeenCalled();
    });

    it('rejects a contacted+priority patch on a hold entry (cadence fields stay gated)', async () => {
      mockQueue.findUnique.mockResolvedValue(queueRow({ status: 'hold' }));

      await expect(
        MarketingProspectQueueService.update('pque-test-001', { contacted: true, priority: 'high' }),
      ).rejects.toThrow(/not editable/i);
    });

    it('allows a contact-only patch on a campaign_created entry (pre-first-log mark)', async () => {
      mockQueue.findUnique.mockResolvedValue(queueRow({ status: 'campaign_created' }));
      mockQueue.update.mockImplementation(({ where, data }: any) =>
        Promise.resolve(queueRow({ ...data, id: where.id })),
      );

      await MarketingProspectQueueService.update('pque-test-001', { contacted: true });

      const data = mockQueue.update.mock.calls[0][0].data;
      expect(typeof data.business_snapshot.manually_contacted_at).toBe('string');
    });
  });

  describe('update — verify_then_outreach editability', () => {
    it('allows updating priority on a verify_then_outreach entry', async () => {
      mockQueue.findUnique.mockResolvedValue(queueRow({ status: 'verify_then_outreach' }));
      mockQueue.update.mockResolvedValue(queueRow({ status: 'verify_then_outreach', priority: 'high' }));

      const result = await MarketingProspectQueueService.update('pque-test-001', { priority: 'high' });

      expect(result.priority).toBe('high');
    });

    it('throws ConflictError when updating a campaign_created entry', async () => {
      mockQueue.findUnique.mockResolvedValue(queueRow({ status: 'campaign_created' }));

      await expect(
        MarketingProspectQueueService.update('pque-test-001', { priority: 'high' }),
      ).rejects.toThrow(/not editable/i);
    });
  });

  describe('createCampaignFromQueue — verify_then_outreach guard', () => {
    it('throws ConflictError when the entry is in verify_then_outreach', async () => {
      mockQueue.findUnique.mockResolvedValue(queueRow({ status: 'verify_then_outreach' }));

      await expect(
        MarketingProspectQueueService.createCampaignFromQueue({ queueEntryId: 'pque-test-001' }),
      ).rejects.toThrow(/pending verification/i);
    });
  });

  describe('createCampaignFromQueue — verification filter (non-operational outcomes)', () => {
    it('blocks a requeued entry whose outcome was temporarily closed', async () => {
      mockQueue.findUnique.mockResolvedValue(queueRow({
        status: 'queued',
        verification: { requested_at: '2026-09-01T00:00:00Z', outcome: 'closed_temporarily' },
      }));

      await expect(
        MarketingProspectQueueService.createCampaignFromQueue({ queueEntryId: 'pque-test-001' }),
      ).rejects.toThrow(/failed verification/i);
    });

    it('blocks a requeued entry whose outcome was permanently closed', async () => {
      mockQueue.findUnique.mockResolvedValue(queueRow({
        status: 'queued',
        verification: { requested_at: '2026-09-01T00:00:00Z', outcome: 'closed' },
      }));

      await expect(
        MarketingProspectQueueService.createCampaignFromQueue({ queueEntryId: 'pque-test-001' }),
      ).rejects.toThrow(/failed verification/i);
    });

    it('blocks a requeued entry whose outcome was unreachable', async () => {
      mockQueue.findUnique.mockResolvedValue(queueRow({
        status: 'queued',
        verification: { requested_at: '2026-09-01T00:00:00Z', outcome: 'unreachable' },
      }));

      await expect(
        MarketingProspectQueueService.createCampaignFromQueue({ queueEntryId: 'pque-test-001' }),
      ).rejects.toThrow(/failed verification/i);
    });
  });
});
