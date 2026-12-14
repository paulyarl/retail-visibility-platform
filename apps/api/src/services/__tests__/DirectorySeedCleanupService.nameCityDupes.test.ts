/**
 * DirectorySeedCleanupService.getCleanupReport — name_city detection.
 *
 * Duplicate detection keyed only on normalized phone and address+city, so
 * a thin twin whose address is a scan placeholder ("unverified (Southport
 * search)") and whose phone is missing shared NEITHER key with its richer
 * sibling — the pair never surfaced as a duplicate group (observed
 * 2026-12-14: Global Grace Grocery seeded twice across pg batches). The
 * name_city key groups seeds sharing a normalized business name (or any
 * name_variants spelling) in the same city.
 *
 * Also pins the completeness side of the same incident: a live seed
 * carrying a junk/missing address must flag `address_junk`/`address` —
 * the placeholder was invisible behind real chips like sec categories.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockQueryRaw, mockMemberships } = vi.hoisted(() => ({
  mockQueryRaw: vi.fn(),
  mockMemberships: vi.fn(),
}));

vi.mock('../../prisma', () => ({
  prisma: {
    $queryRaw: mockQueryRaw,
    $executeRaw: vi.fn(),
    mkt_audits_list: { findMany: vi.fn() },
  },
}));

vi.mock('../../logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock('../../audit', () => ({ audit: vi.fn() }));

vi.mock('../../lib/id-generator', () => ({
  generateDirectoryFieldProvenanceId: vi.fn(() => 'dfp-test'),
}));

vi.mock('../DirectoryPresenceSeedService', () => ({ default: {} }));
vi.mock('../DirectorySeedCampaignLinkService', () => ({ default: {} }));
vi.mock('../ProvingGroundDedupService', () => ({ default: {} }));
vi.mock('../DirectoryChainService', () => ({
  default: { membershipsForSeeds: mockMemberships },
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
  discoveryProvenanceSameAsUrls: vi.fn(() => []),
}));

import DirectorySeedCleanupService from '../DirectorySeedCleanupService';

const sqlText = (a: any) => (Array.isArray(a) ? a.join('') : String(a));

const SEED_ROW = {
  id: 'seed-a',
  tenant_id: 'ten-a',
  listing_id: 'list-a',
  status: 'published',
  seed_batch: 'pg-mcamp-mdjvk2bu-20261028',
  category: 'African Grocery Store',
  seed_city: 'Indianapolis',
  seed_state: 'IN',
  identity_confidence: 'high',
  seo_enrichment: null,
  owner_email: null,
  owner_phone: null,
  name_variants: null,
  business_name: 'Global Grace Grocery',
  address: 'unverified (Southport search)',
  zip_code: null,
  city: 'Indianapolis',
  state: 'IN',
  phone: null,
  website: null,
  slug: 'global-grace-grocery-2',
  is_published: true,
  description: 'narrative',
  keywords: ['a'],
  same_as: ['https://example.com'],
  secondary_categories: ['x'],
  business_hours: '{}',
  attributes: [{}],
  has_active_claim_token: false,
  primary_campaign_id: null,
  queue_status: null,
};

/** The real pair: a stub twin (junk address, no phone) and the rich record —
 *  they share no phone or address+city key. */
const RICH_TWIN = {
  ...SEED_ROW,
  id: 'seed-b',
  tenant_id: 'ten-b',
  listing_id: 'list-b',
  seed_batch: 'pg-mcamp-wpiaacpb-20261109',
  category: 'Asian Grocery Store',
  address: '1280 W Southport Rd',
  zip_code: '46217',
  phone: '(317) 292-7470',
  slug: 'global-grace-grocery-llc',
};

function mockReport(seeds: any[], orphans: any[] = []) {
  mockQueryRaw.mockImplementation(async (strings: any) => {
    const sql = sqlText(strings);
    if (sql.includes('GROUP BY seed_batch')) return [];
    if (sql.includes('mkt_prospect_dedup_verdicts')) return [];
    if (sql.includes('directory_field_provenance')) return [];
    // The orphan query's NOT EXISTS subquery also mentions
    // directory_presence_seeds — match the tenants table first.
    if (sql.includes('FROM tenants')) return orphans;
    if (sql.includes('FROM directory_presence_seeds')) return seeds;
    return [];
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mockMemberships.mockResolvedValue(new Map());
});

describe('getCleanupReport name_city duplicate detection', () => {
  it('groups seeds that share name + city but neither phone nor address', async () => {
    mockReport([SEED_ROW, RICH_TWIN]);

    const report = await DirectorySeedCleanupService.getCleanupReport();

    const group = report.duplicateGroups.find((g) => g.matchKey === 'name_city');
    expect(group).toBeDefined();
    expect(group!.seedIds).toEqual(['seed-a', 'seed-b']);
  });

  it('groups on an absorbed name_variants spelling that leads with the same token', async () => {
    mockReport([
      { ...SEED_ROW, name_variants: ['Global Grace Foods'], business_name: 'Global Grace Grocery' },
      { ...RICH_TWIN, business_name: 'Global Grace Foods' },
    ]);

    const report = await DirectorySeedCleanupService.getCleanupReport();

    const group = report.duplicateGroups.find((g) => g.matchKey === 'name_city');
    expect(group).toBeDefined();
    expect(group!.seedIds).toEqual(['seed-a', 'seed-b']);
  });

  it('does not group on a variant that leads with a different token (middle-of-name hit)', async () => {
    // The observed false positive: "Shams Halal market & Afghan Kitchen"
    // carried the scraped variant "Halal Market (Halalmarket Indiana)" —
    // identical to a variant on a different storefront's seed. Shared
    // parenthesized variants are real signal only when they lead the same
    // way the seed's own name does.
    mockReport([
      {
        ...SEED_ROW,
        business_name: 'Shams Halal market & Afghan Kitchen',
        name_variants: ['Shams Halal market & Afghan Kitchen', 'Halal Market (Halalmarket Indiana)'],
      },
      {
        ...RICH_TWIN,
        business_name: 'Halal Market',
        name_variants: ['Halal Market', 'Halal Market (Halalmarket Indiana)'],
      },
    ]);

    const report = await DirectorySeedCleanupService.getCleanupReport();

    expect(report.duplicateGroups.filter((g) => g.matchKey === 'name_city')).toHaveLength(0);
  });

  it('emits one card when the pair surfaces under several name keys', async () => {
    mockReport([
      { ...SEED_ROW, name_variants: ['Global Grace Foods', 'Global Grace'] },
      { ...RICH_TWIN, business_name: 'Global Grace Foods', name_variants: ['Global Grace Grocery'] },
    ]);

    const report = await DirectorySeedCleanupService.getCleanupReport();

    const groups = report.duplicateGroups.filter((g) => g.matchKey === 'name_city');
    expect(groups).toHaveLength(1);
  });

  it('does not group same-name seeds in different cities', async () => {
    mockReport([SEED_ROW, { ...RICH_TWIN, city: 'Carmel', seed_city: 'Carmel' }]);

    const report = await DirectorySeedCleanupService.getCleanupReport();

    expect(report.duplicateGroups.filter((g) => g.matchKey === 'name_city')).toHaveLength(0);
  });

  it('excludes suppressed members from the candidate set', async () => {
    mockReport([SEED_ROW, { ...RICH_TWIN, status: 'suppressed' }]);

    const report = await DirectorySeedCleanupService.getCleanupReport();

    expect(report.duplicateGroups.filter((g) => g.matchKey === 'name_city')).toHaveLength(0);
  });
});

describe('getCleanupReport completeness — address flags', () => {
  it('flags a placeholder address as address_junk', async () => {
    mockReport([SEED_ROW]);

    const report = await DirectorySeedCleanupService.getCleanupReport();

    const thin = report.completeness.thinSeeds.find((t) => t.seedId === 'seed-a');
    expect(thin?.missing).toContain('address_junk');
    expect(thin?.missing).not.toContain('address');
    expect(report.completeness.summary.address_junk).toBe(1);
  });

  it('flags a missing address as address', async () => {
    mockReport([{ ...SEED_ROW, address: null }]);

    const report = await DirectorySeedCleanupService.getCleanupReport();

    const thin = report.completeness.thinSeeds.find((t) => t.seedId === 'seed-a');
    expect(thin?.missing).toContain('address');
    expect(report.completeness.summary.address).toBe(1);
  });

  it('does not flag a real street address', async () => {
    mockReport([RICH_TWIN]);

    const report = await DirectorySeedCleanupService.getCleanupReport();

    const thin = report.completeness.thinSeeds.find((t) => t.seedId === 'seed-b');
    expect(thin?.missing ?? []).not.toContain('address_junk');
    expect(thin?.missing ?? []).not.toContain('address');
  });
});

describe('getCleanupReport — orphaned seed tenants', () => {
  it('surfaces seed-tier tenants with no seed row', async () => {
    mockReport([], [
      {
        id: 'tid-orphan',
        name: 'Ghost Grocer',
        org_standing_mode: 'directory_seed',
        created_at: '2026-10-24T00:00:00Z',
        listing_id: 'dll-x',
        slug: 'ghost-grocer',
        is_published: false,
      },
    ]);

    const report = await DirectorySeedCleanupService.getCleanupReport();

    expect(report.orphanSeedTenants).toEqual([
      {
        tenantId: 'tid-orphan',
        name: 'Ghost Grocer',
        orgStandingMode: 'directory_seed',
        createdAt: expect.any(String),
        listingId: 'dll-x',
        slug: 'ghost-grocer',
        isPublished: false,
      },
    ]);
  });

  it('reports an empty list when every seed-tier tenant has its seed', async () => {
    mockReport([SEED_ROW]);

    const report = await DirectorySeedCleanupService.getCleanupReport();

    expect(report.orphanSeedTenants).toEqual([]);
  });
});
