/**
 * CuratedPublicReviewsService — spec §9 unit tests.
 *
 * Covers:
 *  - reviewContentHash: stable dedupe key, normalization, platform aliases
 *  - listCandidates: review_intake + audit aggregation, dedupe, exclusions
 *    (theme summaries / unanswered_negative_review_examples never surface),
 *    already-persisted flags, best-first sort
 *  - persist: ConflictError without a linked target, dedupe via
 *    createMany(skipDuplicates), provenance fields
 *  - persistFromSelection: validated curated_review_selection output maps
 *    to persist() with execution lineage
 *  - listPublic: surface membership + GBP dedupe (google suppressed when
 *    live GBP reviews render), internal IDs stripped
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  mockCampaigns,
  mockExecutions,
  mockAudits,
  mockCurated,
  mockQueryRaw,
  mockAudit,
  mockResolveSeedId,
  mockListSeeds,
} = vi.hoisted(() => ({
  mockCampaigns: { findUnique: vi.fn() },
  mockExecutions: { findFirst: vi.fn() },
  mockAudits: { findMany: vi.fn() },
  mockCurated: { findMany: vi.fn(), createMany: vi.fn() },
  mockQueryRaw: vi.fn(),
  mockAudit: vi.fn(),
  mockResolveSeedId: vi.fn(),
  mockListSeeds: vi.fn(),
}));

vi.mock('../../prisma', () => ({
  prisma: {
    mkt_campaigns_list: mockCampaigns,
    mkt_prompt_executions_list: mockExecutions,
    mkt_audits_list: mockAudits,
    curated_public_reviews: mockCurated,
    $queryRaw: mockQueryRaw,
  },
}));

vi.mock('../../audit', () => ({ audit: mockAudit }));
vi.mock('../../logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('../../lib/marketing-audits', () => ({
  isStubBusinessAnalysisAudit: () => false,
}));
vi.mock('../DirectorySeedCampaignLinkService', () => ({
  __esModule: true,
  default: {
    resolveSeedIdForCampaign: mockResolveSeedId,
    listSeedsForCampaign: mockListSeeds,
  },
}));

import service, { reviewContentHash } from '../CuratedPublicReviewsService';

const CTX = { userId: 'analyst-1' };

beforeEach(() => {
  vi.clearAllMocks();
  mockCampaigns.findUnique.mockResolvedValue({ id: 'mcamp-1', tenant_id: 'tenant-1' });
  mockExecutions.findFirst.mockResolvedValue(null);
  mockAudits.findMany.mockResolvedValue([]);
  mockCurated.findMany.mockResolvedValue([]);
  mockCurated.createMany.mockResolvedValue({ count: 1 });
  mockQueryRaw.mockResolvedValue([]);
  mockResolveSeedId.mockResolvedValue(null);
  mockListSeeds.mockResolvedValue([]);
});

describe('reviewContentHash', () => {
  it('is stable for identical platform + text', () => {
    expect(reviewContentHash('google', 'Great place')).toBe(reviewContentHash('google', 'Great place'));
  });

  it('normalizes whitespace and case before hashing', () => {
    expect(reviewContentHash('google', '  Great   place ')).toBe(reviewContentHash('google', 'great place'));
  });

  it('collapses platform aliases (gbp → google)', () => {
    expect(reviewContentHash('gbp', 'Same text')).toBe(reviewContentHash('google', 'Same text'));
  });

  it('differs across platforms for identical text', () => {
    expect(reviewContentHash('google', 'Same text')).not.toBe(reviewContentHash('yelp', 'Same text'));
  });

  it('differs for different text on the same platform', () => {
    expect(reviewContentHash('yelp', 'A')).not.toBe(reviewContentHash('yelp', 'B'));
  });
});

describe('listCandidates', () => {
  const intakeOutput = JSON.stringify({
    reviews: [
      { platform: 'google', author: 'Ana', rating: 5, text: 'Amazing empanadas', date: '2026-01-10', sentiment: 'positive' },
      { platform: 'yelp', author: 'Bob', rating: 1, text: 'Terrible wait', date: '2026-01-11', sentiment: 'negative' },
      { platform: 'google', author: 'Ana', rating: 5, text: 'Amazing   empanadas', date: '2026-01-10', sentiment: 'positive' },
    ],
    testimonials: [
      { quote: 'Best bakery in town', author: 'Cora', platform: 'facebook', rating: 5, date: '2026-01-12' },
    ],
  });

  it('aggregates reviews[] + testimonials[] from the latest review_intake execution', async () => {
    mockExecutions.findFirst.mockResolvedValue({
      id: 'mxexec-1',
      raw_output: intakeOutput,
      executed_at: new Date('2026-01-15'),
    });

    const { candidates } = await service.listCandidates('mcamp-1', CTX as any);

    // 3 distinct texts — the duplicate google review dedupes on hash.
    expect(candidates).toHaveLength(3);
    expect(candidates.every((c) => c.sourceKind === 'review_intake')).toBe(true);
    expect(candidates.every((c) => c.sourceExecutionId === 'mxexec-1')).toBe(true);
    // Best-first sort: 5★ reviews before the 1★.
    expect(candidates.at(-1)?.rating).toBe(1);
    const texts = candidates.map((c) => c.reviewText);
    expect(texts).toContain('Amazing empanadas');
    expect(texts).toContain('Best bakery in town');
    expect(texts).toContain('Terrible wait');
  });

  it('strips markdown fences on raw_output before parsing', async () => {
    mockExecutions.findFirst.mockResolvedValue({
      id: 'mxexec-2',
      raw_output: '```json\n' + intakeOutput + '\n```',
      executed_at: new Date('2026-01-15'),
    });
    const { candidates } = await service.listCandidates('mcamp-1', CTX as any);
    expect(candidates.length).toBeGreaterThan(0);
  });

  it('includes verbatim platforms.{p}.reviews[] from the business_analysis audit', async () => {
    mockAudits.findMany.mockResolvedValue([{
      id: 'maud-1',
      created_at: new Date('2026-01-14'),
      audit_data: {
        platforms: {
          yelp: {
            profile_url: 'https://yelp.com/biz/x',
            reviews: [
              { author_name: 'Dee', rating: 4, text: 'Solid pupusas', date: '2025-12-01' },
              // Theme summary shaped rows carry no verbatim text — dropped.
              { summary: 'wait times' },
            ],
          },
        },
      },
    }]);

    const { candidates } = await service.listCandidates('mcamp-1', CTX as any);
    expect(candidates).toHaveLength(1);
    expect(candidates[0]).toMatchObject({
      platform: 'yelp',
      reviewText: 'Solid pupusas',
      sourceKind: 'audit_payload',
      sourceAuditId: 'maud-1',
      sourceUrl: 'https://yelp.com/biz/x',
    });
  });

  it('flags already-persisted candidates by content hash', async () => {
    mockExecutions.findFirst.mockResolvedValue({
      id: 'mxexec-1',
      raw_output: intakeOutput,
      executed_at: new Date('2026-01-15'),
    });
    mockCurated.findMany.mockResolvedValue([
      { content_hash: reviewContentHash('google', 'Amazing empanadas') },
    ]);

    const { candidates, persistedCount } = await service.listCandidates('mcamp-1', CTX as any);
    expect(persistedCount).toBe(1);
    const persisted = candidates.filter((c) => c.alreadyPersisted);
    expect(persisted).toHaveLength(1);
    expect(persisted[0].reviewText).toBe('Amazing empanadas');
  });

  it('resolves linked seed status when a campaign link exists', async () => {
    mockResolveSeedId.mockResolvedValue('dseed-9');
    mockListSeeds.mockResolvedValue([{
      seedId: 'dseed-9', tenantId: 'tenant-9', slug: 'bakery-1',
      publicUrl: '/place/bakery-1', status: 'published', isPublished: true,
    }]);
    const { linkedSeed } = await service.listCandidates('mcamp-1', CTX as any);
    expect(linkedSeed).toMatchObject({ seedId: 'dseed-9', isPublished: true, publicUrl: '/place/bakery-1' });
  });
});

describe('persist', () => {
  it('throws ConflictError when no linked target exists', async () => {
    mockCampaigns.findUnique.mockResolvedValue({ id: 'mcamp-2', tenant_id: null });
    await expect(
      service.persist('mcamp-2', {
        reviews: [{ platform: 'google', reviewText: 'x', sourceKind: 'analyst_entry' }],
      }, CTX as any),
    ).rejects.toThrow('no_linked_target');
  });

  it('writes provenance fields and skips empty text', async () => {
    await service.persist('mcamp-1', {
      reviews: [
        {
          platform: 'GBP', authorName: 'Ana', rating: 5,
          reviewText: 'Loved it', sourceKind: 'review_intake',
          sourceExecutionId: 'mxexec-1', displayOrder: 0,
        },
        { platform: 'yelp', reviewText: '   ', sourceKind: 'analyst_entry' },
      ],
      surfaces: ['place'],
    }, CTX as any);

    expect(mockCurated.createMany).toHaveBeenCalledTimes(1);
    const data = mockCurated.createMany.mock.calls[0][0].data[0];
    expect(data).toMatchObject({
      tenant_id: 'tenant-1',
      campaign_id: 'mcamp-1',
      platform: 'google', // alias normalized
      rating: 5,
      source_kind: 'review_intake',
      source_execution_id: 'mxexec-1',
      show_on_public: true,
      surfaces: ['place'],
      curated_by: 'analyst-1',
    });
    expect(data.content_hash).toBe(reviewContentHash('google', 'Loved it'));
    // skipDuplicates:true guards the re-selection no-op.
    expect(mockCurated.createMany.mock.calls[0][0].skipDuplicates).toBe(true);
  });

  it('counts skipped rows when createMany reports no insert', async () => {
    mockCurated.createMany.mockResolvedValue({ count: 0 });
    const result = await service.persist('mcamp-1', {
      reviews: [{ platform: 'google', reviewText: 'dup', sourceKind: 'analyst_entry' }],
    }, CTX as any);
    expect(result).toMatchObject({ inserted: 0, skipped: 1 });
  });
});

describe('persistFromSelection', () => {
  it('is a no-op for empty selected_reviews', async () => {
    const result = await service.persistFromSelection('mcamp-1', { selected_reviews: [] }, 'mxexec-9', CTX as any);
    expect(result).toEqual({ inserted: 0, skipped: 0 });
    expect(mockCurated.createMany).not.toHaveBeenCalled();
  });

  it('maps the validated selection with execution lineage', async () => {
    const persistSpy = vi.spyOn(service, 'persist');
    await service.persistFromSelection('mcamp-1', {
      selected_reviews: [
        { platform: 'google', author: 'Ana', rating: 5, text: 'Amazing', date: '2026-01-10', selection_reason: 'specific' },
      ],
      surfaces: ['place', 'directory'],
    }, 'mxexec-9', CTX as any);

    expect(persistSpy).toHaveBeenCalledWith('mcamp-1', {
      surfaces: ['place', 'directory'],
      reviews: [expect.objectContaining({
        platform: 'google',
        authorName: 'Ana',
        reviewText: 'Amazing',
        sourceKind: 'review_intake',
        sourceExecutionId: 'mxexec-9',
        displayOrder: 0,
      })],
    }, CTX);
  });
});

describe('listPublic', () => {
  const rawRow = {
    id: 'cprev-1', tenant_id: 'tenant-1', seed_id: 'dseed-1', campaign_id: 'mcamp-1',
    platform: 'yelp', author_name: 'Ana', rating: 5, review_text: 'Great',
    review_date: new Date('2026-01-10'), owner_response: 'Thanks!',
    source_kind: 'review_intake', source_url: 'https://yelp.com/biz/x',
    source_execution_id: 'mxexec-1', source_audit_id: null,
    accessed_at: new Date('2026-01-15'), content_hash: 'h', display_order: 0,
    show_on_public: true, surfaces: ['place', 'directory', 'storefront'],
    curated_by: 'analyst-1', curated_at: new Date('2026-01-15'), created_at: new Date(),
  };

  it('strips internal lineage fields from the public payload', async () => {
    mockQueryRaw.mockResolvedValue([rawRow]);
    const rows = await service.listPublic('tenant-1', 'place');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toEqual({
      id: 'cprev-1',
      platform: 'yelp',
      authorName: 'Ana',
      rating: 5,
      reviewText: 'Great',
      reviewDate: '2026-01-10',
      reviewDateLabel: null,
      ownerResponse: 'Thanks!',
      sourceUrl: 'https://yelp.com/biz/x',
      accessedAt: '2026-01-15',
    });
    // No internal IDs leak (§6.2): campaign_id, curated_by, execution lineage.
    expect(JSON.stringify(rows[0])).not.toContain('mcamp-1');
    expect(JSON.stringify(rows[0])).not.toContain('analyst-1');
    expect(JSON.stringify(rows[0])).not.toContain('mxexec-1');
  });

  it('suppresses the google subset when excludeGoogle is set (GBP coexistence)', async () => {
    mockQueryRaw.mockResolvedValue([]);
    await service.listPublic('tenant-1', 'directory', { excludeGoogle: true });
    const strings = mockQueryRaw.mock.calls[0][0] as readonly string[];
    expect(strings.join(' ')).toContain("platform <> 'google'");
  });

  it('does not suppress google when excludeGoogle is unset', async () => {
    mockQueryRaw.mockResolvedValue([]);
    await service.listPublic('tenant-1', 'storefront');
    const strings = mockQueryRaw.mock.calls[0][0] as readonly string[];
    expect(strings.join(' ')).not.toContain("platform <> 'google'");
  });
});
