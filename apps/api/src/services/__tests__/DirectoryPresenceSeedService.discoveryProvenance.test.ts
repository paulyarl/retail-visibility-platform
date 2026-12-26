/**
 * DirectoryPresenceSeedService — discovery provenance field-key collisions
 *
 * (seed_id, field_key) is UNIQUE on directory_field_provenance. A platform
 * can hold two distinct listings for one business (alias listings — the
 * 'Puffers Tobacco / US GAPS SMOKERS' queue entry cites two different
 * shisha.com pages). Both slugify to discovery:shisha_com, and the second
 * plain INSERT rolled the whole createSeed transaction back (23505).
 * Exact repeats collapse; distinct listings keep both evidence rows under
 * a '~N' suffix.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockExecuteRaw, mockQueryRaw, mockAudit, mockLinkCampaign } = vi.hoisted(() => ({
  mockExecuteRaw: vi.fn(),
  mockQueryRaw: vi.fn(),
  mockAudit: vi.fn(),
  mockLinkCampaign: vi.fn(),
}));

vi.mock('../../prisma', () => ({
  prisma: { $executeRaw: mockExecuteRaw, $queryRaw: mockQueryRaw },
}));

vi.mock('../../logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock('../../audit', () => ({ audit: mockAudit }));

vi.mock('../email-service', () => ({
  emailService: { send: vi.fn().mockResolvedValue(undefined) },
}));

vi.mock('../DirectorySeedCampaignLinkService', () => ({
  default: { linkSeedToCampaign: vi.fn(), findPrimaryForCampaign: vi.fn(), linkCampaign: mockLinkCampaign },
}));

vi.mock('../SeedOutreachTriggerService', () => ({
  SeedOutreachTriggerService: { getInstance: () => ({ onSeedCreated: vi.fn() }) },
}));

vi.mock('../../utils/slug', () => ({ isReservedPlaceSlug: vi.fn(() => false) }));

vi.mock('../../lib/id-generator', () => ({
  generateDirectoryListingId: vi.fn(() => 'lst-test'),
  generateDirectoryPresenceSeedId: vi.fn(() => 'seed-test'),
  generateDirectoryFieldProvenanceId: vi.fn(() => 'prov-test'),
  generateDirectoryClaimTokenId: vi.fn(() => 'ct-test'),
  generateDirectoryClaimTokenString: vi.fn(() => 'token-string'),
  generateDirectoryEnrichmentTokenId: vi.fn(() => 'et-test'),
  generateDirectoryEnrichmentTokenString: vi.fn(() => 'enrich-token'),
  generateTenantId: vi.fn(() => 'tnt-test'),
}));

vi.mock('../directory/SeedSeoComposer', () => ({
  buildSeedSeoPacket: vi.fn(() => ({})),
  discoveryProvenanceSameAsUrls: vi.fn(() => []),
  buildSeoEnrichmentJson: vi.fn(() => ({})),
}));

vi.mock('../intelligence/IntelligenceProfileService', () => ({
  default: { getInstance: () => ({}) },
}));

import DirectoryPresenceSeedService from '../DirectoryPresenceSeedService';

/** Capture the seedInput the service hands to createSeed. */
async function captureSeedInput(entry: any) {
  const createSeedSpy = vi
    .spyOn(DirectoryPresenceSeedService, 'createSeed')
    .mockResolvedValue({ id: 'seed-new-1' } as any);
  vi.spyOn(DirectoryPresenceSeedService, 'inviteSeed').mockResolvedValue({
    token: 'tok', expiresAt: new Date(), shortCode: null,
  } as any);

  // 1st $queryRaw: the queue entries. 2nd: the duplicate-seed guard.
  mockQueryRaw.mockResolvedValueOnce([entry]).mockResolvedValueOnce([]);

  await DirectoryPresenceSeedService.createSeedsForProvingGround(['pque-1'], 'pg-batch');

  const input = createSeedSpy.mock.calls[0][0] as any;
  createSeedSpy.mockRestore();
  return input;
}

const baseEntry = (overrides: Partial<any> = {}) => ({
  id: 'pque-1',
  business_name: 'Puffers Tobacco / US GAPS SMOKERS',
  title: 'Puffers Tobacco / US GAPS SMOKERS',
  city: 'Lansing',
  state: 'MI',
  category: 'Smoke Shop',
  seed_id: null,
  source_campaign_id: null,
  proving_ground_id: null,
  seek_batch_id: null,
  identity_confidence: 'medium',
  category_fit: 'verified',
  note: null,
  discovery_provenance: [],
  business_snapshot: {},
  ...overrides,
});

const discoveryRows = (input: any) =>
  (input.provenance as any[]).filter((p) => p.fieldKey.startsWith('discovery:'));

beforeEach(() => {
  vi.clearAllMocks();
  mockExecuteRaw.mockResolvedValue(undefined);
  mockAudit.mockResolvedValue(undefined);
  mockLinkCampaign.mockResolvedValue(undefined);
});

describe('createSeedsForProvingGround — same-platform discovery provenance', () => {
  // The pque-m2hr716s failure: two shisha.com listings, one per business
  // alias, both slugifying to discovery:shisha_com.
  it('keeps both alias listings under suffixed field keys', async () => {
    const input = await captureSeedInput(baseEntry({
      discovery_provenance: [
        { source: 'Google Business Profile / exa places', role: 'primary_listing', url: 'https://exa.ai/library/place/874nhfqxzpt', accessed_at: '2026-12-26', evidence_types: ['category', 'reviews'] },
        { source: 'shisha.com', role: 'community_directory', url: 'https://www.shisha.com/listing/michigan/lansing/us-gaps-smokers/', accessed_at: '2026-12-26', evidence_types: ['alternate_name', 'reviews', 'hours'] },
        { source: 'shisha.com', role: 'community_directory', url: 'https://www.shisha.com/listing/michigan/lansing/puffers-tobacco/', accessed_at: '2026-12-26', evidence_types: ['primary_name', 'reviews'] },
      ],
    }));

    const rows = discoveryRows(input);
    expect(rows.map((r) => r.fieldKey)).toEqual([
      'discovery:google_business_profile_exa_places',
      'discovery:shisha_com',
      'discovery:shisha_com~2',
    ]);
    expect(rows[1]).toMatchObject({
      sourceName: 'shisha.com',
      sourceUrl: 'https://www.shisha.com/listing/michigan/lansing/us-gaps-smokers/',
    });
    expect(rows[2]).toMatchObject({
      sourceName: 'shisha.com',
      sourceUrl: 'https://www.shisha.com/listing/michigan/lansing/puffers-tobacco/',
    });
  });

  it('collapses an exact repeat (same source + same URL) to one row', async () => {
    const input = await captureSeedInput(baseEntry({
      discovery_provenance: [
        { source: 'Yelp', role: 'directory', url: 'https://yelp.example/biz/1' },
        { source: 'yelp', role: 'directory', url: 'https://yelp.example/biz/1' },
      ],
    }));

    const rows = discoveryRows(input);
    expect(rows).toHaveLength(1);
    expect(rows[0].fieldKey).toBe('discovery:yelp');
  });

  it('keeps same-source rows without URLs distinct (no URL to dedupe on)', async () => {
    const input = await captureSeedInput(baseEntry({
      discovery_provenance: [
        { source: 'Google', role: 'primary' },
        { source: 'Google', role: 'corroboration' },
      ],
    }));

    const rows = discoveryRows(input);
    expect(rows.map((r) => r.fieldKey)).toEqual(['discovery:google', 'discovery:google~2']);
    expect(rows[1].value).toBe('corroboration');
  });

  it('suffixed keys still fit field_key varchar(50) on truncated slugs', async () => {
    const longSource = 'a'.repeat(60);
    const input = await captureSeedInput(baseEntry({
      discovery_provenance: [
        { source: longSource, url: 'https://x.example/1' },
        { source: longSource, url: 'https://x.example/2' },
      ],
    }));

    const rows = discoveryRows(input);
    expect(rows.map((r) => r.fieldKey)).toEqual([
      `discovery:${'a'.repeat(40)}`,
      `discovery:${'a'.repeat(38)}~2`,
    ]);
    for (const r of rows) expect(r.fieldKey.length).toBeLessThanOrEqual(50);
  });

  it('emits unique field keys across the whole provenance array', async () => {
    const input = await captureSeedInput(baseEntry({
      business_snapshot: { address: '1 Main St', hours: { monday: { open: '09:00', close: '17:00' } } },
      discovery_provenance: [
        { source: 'shisha.com', url: 'https://www.shisha.com/a', evidence_types: ['hours'] },
        { source: 'shisha.com', url: 'https://www.shisha.com/b' },
      ],
    }));

    const keys = (input.provenance as any[]).map((p) => p.fieldKey);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
