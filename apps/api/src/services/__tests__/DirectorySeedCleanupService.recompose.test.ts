/**
 * DirectorySeedCleanupService.recomposeEnrichment — the SEO overwrite lane.
 *
 * same_as is a set: the overwrite merges the composed packet's campaign/
 * audit URLs with profile URLs captured on the queue snapshot (verification
 * call / scan emissions) — without the merge a recompose on an unlinked
 * seed dropped captured links the compose lanes can't see.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockQueryRaw, mockExecuteRaw, mockComposed, mockFindAudits } = vi.hoisted(() => ({
  mockQueryRaw: vi.fn(),
  mockExecuteRaw: vi.fn(),
  mockComposed: vi.fn(),
  mockFindAudits: vi.fn(),
}));

vi.mock('../../prisma', () => ({
  prisma: {
    $queryRaw: mockQueryRaw,
    $executeRaw: mockExecuteRaw,
    mkt_audits_list: { findMany: mockFindAudits },
  },
}));

vi.mock('../../logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock('../../audit', () => ({ audit: vi.fn() }));

vi.mock('../../lib/id-generator', () => ({
  generateDirectoryFieldProvenanceId: vi.fn(() => 'dfp-test'),
}));

vi.mock('../DirectoryPresenceSeedService', () => ({
  default: { getComposedEnrichment: mockComposed },
}));

vi.mock('../ProvingGroundDedupService', () => ({ default: {} }));
vi.mock('../DirectoryChainService', () => ({
  default: {},
  computeChainSignals: vi.fn(() => null),
}));
vi.mock('../directory/listingAttributes', () => ({
  normalizeAttributeEntry: vi.fn((a: any) => a),
  extractAttributesFromAudits: vi.fn(() => []),
  ATTRIBUTE_AUDIT_PLATFORMS: ['gold_standard_scan', 'business_analysis', 'intelligence_discovery', 'city_analysis'],
}));
vi.mock('../directory/SeedSeoComposer', () => ({
  buildSeoEnrichmentJson: vi.fn(() => ({})),
  DISCLOSURE_SENTENCE: '',
  discoveryProvenanceSameAsUrls: vi.fn((prov: any[]) =>
    Array.isArray(prov)
      ? prov.map((p: any) => p?.url).filter((u: any) => typeof u === 'string' && /^https?:\/\//i.test(u))
      : []),
}));

import DirectorySeedCleanupService from '../DirectorySeedCleanupService';

const sqlText = (a: any) => (Array.isArray(a) ? a.join('') : String(a));

const SEED_ROW = {
  id: 'seed-1',
  status: 'published',
  listing_id: 'list-1',
  tenant_id: 'ten-1',
};

beforeEach(() => {
  vi.clearAllMocks();
  mockExecuteRaw.mockResolvedValue(1);
  mockFindAudits.mockResolvedValue([]);
  mockComposed.mockResolvedValue({
    packet: {
      description: 'desc',
      keywords: ['kw'],
      sameAs: ['https://maps.google.com/?cid=adom'],
    },
    sourceName: 'campaign_audit',
  });
});

describe('recomposeEnrichment', () => {
  it('merges snapshot profile URLs into the recomposed same_as', async () => {
    mockQueryRaw
      .mockResolvedValueOnce([
        {
          seed_id: 'seed-1',
          business_snapshot: {
            social_profiles: [{ platform: 'facebook', url: 'https://facebook.com/adom' }],
            directory_profiles: [{ platform: 'yelp', url: 'https://yelp.com/biz/adom' }],
          },
        },
      ])
      .mockResolvedValueOnce([SEED_ROW]);

    const out = await DirectorySeedCleanupService.recomposeEnrichment({ seedIds: ['seed-1'] });

    expect(out.recomposed).toBe(1);
    const dlUpdate = mockExecuteRaw.mock.calls.find((c) =>
      sqlText(c[0]).includes('UPDATE directory_listings_list'),
    );
    const sameAsParam = dlUpdate!
      .slice(1)
      .find((v) => Array.isArray(v) && v.some((u) => String(u).includes('facebook.com')));
    expect(sameAsParam).toEqual([
      'https://maps.google.com/?cid=adom',
      'https://facebook.com/adom',
      'https://yelp.com/biz/adom',
    ]);
    // The provenance value records the merged set, not the packet alone.
    const provCall = mockExecuteRaw.mock.calls.find(
      (c) => sqlText(c[0]).includes('directory_field_provenance') && c.slice(1).includes('same_as'),
    );
    expect(
      provCall!.slice(1).some((v) => String(v).includes('yelp.com/biz/adom')),
    ).toBe(true);
  });

  it('writes the packet set verbatim when the seed has no queue snapshot', async () => {
    mockQueryRaw
      .mockResolvedValueOnce([]) // no queue row
      .mockResolvedValueOnce([SEED_ROW]);

    await DirectorySeedCleanupService.recomposeEnrichment({ seedIds: ['seed-1'] });

    const dlUpdate = mockExecuteRaw.mock.calls.find((c) =>
      sqlText(c[0]).includes('UPDATE directory_listings_list'),
    );
    const sameAsParam = dlUpdate!
      .slice(1)
      .find((v) => Array.isArray(v) && v.some((u) => String(u).includes('maps.google.com')));
    expect(sameAsParam).toEqual(['https://maps.google.com/?cid=adom']);
  });

  it('merges scan-candidate profile URLs into the recomposed same_as', async () => {
    mockQueryRaw
      .mockResolvedValueOnce([]) // no queue snapshot
      .mockResolvedValueOnce([
        {
          ...SEED_ROW,
          business_name: 'Adom African Market',
          city: 'Milwaukee',
          linked_campaign_ids: ['mcamp-scan'],
        },
      ]);
    mockFindAudits.mockImplementation(async ({ where }: any) =>
      where?.platform === 'intelligence_discovery'
        ? [
            {
              audit_data: {
                discovered_businesses: [
                  {
                    business_name: 'Adom African Market',
                    city: 'Milwaukee',
                    discovery_provenance: [
                      { url: 'https://o2osell.com/shops/adom', role: 'mainstream_directory' },
                    ],
                    gbp_url: 'https://maps.google.com/?cid=adom-scan',
                  },
                ],
              },
            },
          ]
        : [],
    );

    await DirectorySeedCleanupService.recomposeEnrichment({ seedIds: ['seed-1'] });

    const dlUpdate = mockExecuteRaw.mock.calls.find((c) =>
      sqlText(c[0]).includes('UPDATE directory_listings_list'),
    );
    const sameAsParam = dlUpdate!
      .slice(1)
      .find((v) => Array.isArray(v) && v.some((u) => String(u).includes('o2osell')));
    // Packet first, then the candidate lane — an overwrite that ignored the
    // discovery audit would drop the links the backfill lane writes.
    expect(sameAsParam).toEqual([
      'https://maps.google.com/?cid=adom',
      'https://o2osell.com/shops/adom',
      'https://maps.google.com/?cid=adom-scan',
    ]);
  });

  it('skips seeds outside draft/published', async () => {
    mockQueryRaw
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ ...SEED_ROW, status: 'claimed' }]);

    const out = await DirectorySeedCleanupService.recomposeEnrichment({ seedIds: ['seed-1'] });

    expect(out.skipped).toEqual([{ seedId: 'seed-1', reason: 'status_claimed' }]);
    expect(mockExecuteRaw).not.toHaveBeenCalled();
  });
});
