/**
 * resharpenSeedsForCampaign — post-audit sharpen.
 *
 * Fires when a real narrative-bearing audit (business_analysis or
 * category_identification) lands on a campaign. Live primary-linked seeds
 * on the campaign AND its derived children are recomposed through the
 * CAMPAIGN packet path (composeCampaignSeoPacket — the same path seeds are
 * born with), upgrading them from the partial/discovery packet to the
 * audit packet. Claimed/suppressed seeds and seeds with an operator
 * override on the rewritten fields are skipped.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockCampaignsList, mockAuditsList, mockQueryRaw, mockExecuteRaw, mockAudit } =
  vi.hoisted(() => ({
    mockCampaignsList: { findUnique: vi.fn() },
    mockAuditsList: { findMany: vi.fn(), findFirst: vi.fn() },
    mockQueryRaw: vi.fn(),
    mockExecuteRaw: vi.fn(),
    mockAudit: vi.fn(),
  }));

vi.mock('../../prisma', () => ({
  prisma: {
    mkt_campaigns_list: mockCampaignsList,
    mkt_audits_list: mockAuditsList,
    $queryRaw: mockQueryRaw,
    $executeRaw: mockExecuteRaw,
  },
}));

vi.mock('../../audit', () => ({ audit: mockAudit }));

vi.mock('../../logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

vi.mock('../../lib/marketing-audits', () => ({
  isStubBusinessAnalysisAudit: () => false,
}));

import DirectoryPresenceSeedService from '../DirectoryPresenceSeedService';

const CAMPAIGN = {
  id: 'camp-1',
  display_id: 'C-1001',
  category: 'Halal Grocery Store',
  secondary_categories: ['Middle Eastern Grocery Store'],
  business_name: 'Zabiha Organic Meat & Grocery',
  address_line1: '123 N Water St',
  address_city: 'Milwaukee',
  address_state: 'WI',
};

const BA_AUDIT = {
  id: 'ba-1',
  audit_data: {
    audit_metadata: { identity_status: 'confirmed' },
    public_narrative: 'A certified halal grocer serving the north side.',
    platforms: { google: { profile_url: 'https://maps.google.com/?cid=zabiha' } },
  },
};

const LIVE_SEEDS = [
  { seed_id: 'seed-1', campaign_id: 'camp-1', listing_id: 'list-1', tenant_id: 'ten-1' },
  { seed_id: 'seed-2', campaign_id: 'camp-1', listing_id: 'list-2', tenant_id: 'ten-2' },
];

// Attribute-bearing audit — the gold_standard_scan shape the shared
// extractor mines (candidates[].platform_evaluations[].platform_config.
// attributes).
const ATTR_AUDIT = {
  id: 'attr-1',
  platform: 'gold_standard_scan',
  audit_data: {
    scan_metadata: { scan_date: '2026-10-01' },
    candidates: [
      {
        platform_evaluations: [
          {
            platform: 'google',
            profile_url: 'https://maps.google.com/?cid=zabiha',
            platform_config: {
              attributes: ['Halal certified', { key: 'women_owned', label: 'Women-owned' }],
            },
          },
        ],
      },
    ],
  },
};

/** BA packet query uses a string platform filter; the attribute corpus
 *  uses a `{ in: [...] }` filter — dispatch the mock on that. */
function wireAttributeAudits() {
  mockAuditsList.findMany.mockImplementation(async ({ where }: any) =>
    typeof where.platform === 'string' ? [BA_AUDIT] : [ATTR_AUDIT],
  );
}

const sqlText = (a: any) => (Array.isArray(a) ? a.join('') : String(a));

/** Dispatcher: dscl query → seed rows; provenance EXISTS → per-test flag. */
function wireQueryRaw(seeds: any[], overridden: boolean) {
  mockQueryRaw.mockImplementation(async (strings: any) => {
    const q = sqlText(strings);
    if (q.includes('directory_field_provenance')) return [{ overridden }];
    if (q.includes('directory_seed_campaign_links')) return seeds;
    return [];
  });
}

const callsMatching = (fragment: string) =>
  mockExecuteRaw.mock.calls.filter((c) => sqlText(c[0]).includes(fragment));

describe('resharpenSeedsForCampaign', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCampaignsList.findUnique.mockResolvedValue(CAMPAIGN);
    mockAuditsList.findMany.mockResolvedValue([BA_AUDIT]);
    mockAuditsList.findFirst.mockResolvedValue(null); // no cat-id audit
    mockExecuteRaw.mockResolvedValue(1);
  });

  it('recomposes every live primary-linked seed with the audit packet', async () => {
    wireQueryRaw(LIVE_SEEDS, false);

    const res = await DirectoryPresenceSeedService.resharpenSeedsForCampaign('camp-1', {
      actorType: 'system',
    });

    expect(res.sharpened).toEqual(['seed-1', 'seed-2']);
    expect(res.skipped).toEqual([]);

    // Each seed gets a listing write + a seed write + 3 provenance upserts.
    expect(callsMatching('UPDATE directory_listings_list')).toHaveLength(2);
    expect(callsMatching('UPDATE directory_presence_seeds')).toHaveLength(2);
    expect(callsMatching('INSERT INTO directory_field_provenance')).toHaveLength(6);

    // The full-lane packet lands: BA public_narrative → description.
    const listingUpdate = callsMatching('UPDATE directory_listings_list')[0];
    expect(listingUpdate.slice(1).some((v) => String(v).includes('certified halal grocer'))).toBe(
      true,
    );

    expect(mockAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'directory_presence_seed.resharpen' }),
    );
  });

  it('stamps description provenance with the resolved narrative source', async () => {
    wireQueryRaw(LIVE_SEEDS, false);

    await DirectoryPresenceSeedService.resharpenSeedsForCampaign('camp-1');

    // The narrative override names the lane the copy actually came from
    // ('business_analysis' here) — not the blanket 'business_analysis_audit'
    // / 'linked_campaign' stamp that sweeps enriched seeds into the
    // templated-descriptions worklist.
    const provCalls = callsMatching('INSERT INTO directory_field_provenance');
    expect(
      provCalls.some(
        (c) => c.includes('description') && c.includes('business_analysis'),
      ),
    ).toBe(true);
    expect(provCalls.some((c) => c.includes('linked_campaign'))).toBe(false);
  });

  it('skips a seed whose rewritten fields carry an operator override', async () => {
    wireQueryRaw(LIVE_SEEDS, true);

    const res = await DirectoryPresenceSeedService.resharpenSeedsForCampaign('camp-1');

    expect(res.sharpened).toEqual([]);
    expect(res.skipped).toEqual(['seed-1', 'seed-2']);
    expect(callsMatching('UPDATE directory_listings_list')).toHaveLength(0);
  });

  it('fills missing attributes from the campaign audit corpus', async () => {
    wireQueryRaw(LIVE_SEEDS, false);
    wireAttributeAudits();

    await DirectoryPresenceSeedService.resharpenSeedsForCampaign('camp-1');

    // Both seeds' listings carry the mined chips (halal_certified slug).
    const attrUpdates = callsMatching('UPDATE directory_listings_list').filter((c) =>
      c.slice(1).some((v) => String(v).includes('halal_certified')),
    );
    expect(attrUpdates).toHaveLength(2);
    // Provenance row: field_key 'attributes', value 'sourced', the chip's
    // own source platform.
    const provCalls = callsMatching('INSERT INTO directory_field_provenance');
    const attrProv = provCalls.filter((c) => sqlText(c[0]).includes("'attributes'"));
    expect(attrProv).toHaveLength(2);
    expect(attrProv[0].includes('google')).toBe(true);
  });

  it('never overwrites a listing that already has attributes', async () => {
    const withAttrs = LIVE_SEEDS.map((s) => ({
      ...s,
      attributes: [{ key: 'halal', label: 'Halal' }],
    }));
    wireQueryRaw(withAttrs, false);
    wireAttributeAudits();

    await DirectoryPresenceSeedService.resharpenSeedsForCampaign('camp-1');

    const attrUpdates = callsMatching('UPDATE directory_listings_list').filter((c) =>
      c.slice(1).some((v) => String(v).includes('halal_certified')),
    );
    expect(attrUpdates).toHaveLength(0);
    expect(
      callsMatching('INSERT INTO directory_field_provenance').filter((c) =>
        sqlText(c[0]).includes("'attributes'"),
      ),
    ).toHaveLength(0);
  });

  it('still fills attributes when the SEO fields are operator-overridden', async () => {
    wireQueryRaw([LIVE_SEEDS[0]], true);
    wireAttributeAudits();

    const res = await DirectoryPresenceSeedService.resharpenSeedsForCampaign('camp-1');

    // SEO writes are gated, attributes are not — the only listing write is
    // the chips update.
    expect(res.skipped).toEqual(['seed-1']);
    const dlUpdates = callsMatching('UPDATE directory_listings_list');
    expect(dlUpdates).toHaveLength(1);
    expect(dlUpdates[0].slice(1).some((v) => String(v).includes('halal_certified'))).toBe(true);
  });

  it('no-ops when the campaign has no live primary-linked seeds', async () => {
    wireQueryRaw([], false);

    const res = await DirectoryPresenceSeedService.resharpenSeedsForCampaign('camp-1');

    expect(res).toEqual({ sharpened: [], skipped: [] });
    expect(mockExecuteRaw).not.toHaveBeenCalled();
    expect(mockAudit).not.toHaveBeenCalled();
  });
});

describe('syncLinkedSeedNames', () => {
  const NAME_SEEDS = [
    {
      seed_id: 'seed-n1',
      listing_id: 'list-n1',
      tenant_id: 'ten-n1',
      seed_name: "Smoker's Choice",
      campaign_name: 'Smoker Friendly',
      link_role: 'primary',
      campaign_scope: 'business',
      has_real_ba_audit: false,
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    mockExecuteRaw.mockResolvedValue(1);
  });

  it('rewrites the listing name, preserves the old spelling in name_variants, and stamps provenance', async () => {
    wireQueryRaw(NAME_SEEDS, false);

    const res = await DirectoryPresenceSeedService.syncLinkedSeedNames('camp-1', {
      actorType: 'system',
    });

    expect(res.renamed).toEqual(['seed-n1']);
    expect(res.skipped).toEqual([]);

    const listingUpdates = callsMatching('UPDATE directory_listings_list');
    expect(listingUpdates).toHaveLength(1);
    expect(listingUpdates[0].slice(1)).toContain('Smoker Friendly');

    const variantUpdates = callsMatching('UPDATE directory_presence_seeds');
    expect(variantUpdates).toHaveLength(1);
    expect(variantUpdates[0].slice(1)).toContain("Smoker's Choice");

    const provInserts = callsMatching('INSERT INTO directory_field_provenance');
    expect(provInserts).toHaveLength(1);
    expect(sqlText(provInserts[0][0])).toContain("'business_name'");
    expect(sqlText(provInserts[0][0])).toContain("'linked_campaign'");
    expect(provInserts[0].slice(1)).toContain('Smoker Friendly');
  });

  it('skips seeds whose listing name already matches (case-insensitive)', async () => {
    wireQueryRaw(
      [{ ...NAME_SEEDS[0], seed_name: 'smoker friendly' }],
      false,
    );

    const res = await DirectoryPresenceSeedService.syncLinkedSeedNames('camp-1');

    expect(res).toEqual({ renamed: [], skipped: ['seed-n1'] });
    expect(mockExecuteRaw).not.toHaveBeenCalled();
  });

  it('never clobbers an operator-overridden business_name provenance row', async () => {
    wireQueryRaw(NAME_SEEDS, true);

    const res = await DirectoryPresenceSeedService.syncLinkedSeedNames('camp-1');

    expect(res).toEqual({ renamed: [], skipped: ['seed-n1'] });
    expect(callsMatching('UPDATE directory_listings_list')).toHaveLength(0);
  });

  it('lets a sibling-role audited business campaign own the name over a nameless primary (Smoker\'s Choice topology)', async () => {
    // The seed's primary link is an intelligence-scope campaign with
    // business_name NULL; the business-scope campaign carrying the real
    // audit is attached as 'sibling'. The audited campaign still owns
    // the seed's facts lane — its corrected name must propagate.
    wireQueryRaw(
      [
        {
          seed_id: 'seed-n1',
          listing_id: 'list-n1',
          tenant_id: 'ten-n1',
          seed_name: "Smoker's Choice",
          campaign_name: null,
          link_role: 'primary',
          campaign_scope: 'intelligence',
          has_real_ba_audit: false,
        },
        {
          seed_id: 'seed-n1',
          listing_id: 'list-n1',
          tenant_id: 'ten-n1',
          seed_name: "Smoker's Choice",
          campaign_name: 'Smoker Friendly',
          link_role: 'sibling',
          campaign_scope: 'business',
          has_real_ba_audit: true,
        },
      ],
      false,
    );

    const res = await DirectoryPresenceSeedService.syncLinkedSeedNames('camp-1');

    expect(res.renamed).toEqual(['seed-n1']);
    const listingUpdates = callsMatching('UPDATE directory_listings_list');
    expect(listingUpdates).toHaveLength(1);
    expect(listingUpdates[0].slice(1)).toContain('Smoker Friendly');
  });

  it('no-ops when no primary-linked seeds exist', async () => {
    wireQueryRaw([], false);

    const res = await DirectoryPresenceSeedService.syncLinkedSeedNames('camp-1');

    expect(res).toEqual({ renamed: [], skipped: [] });
    expect(mockExecuteRaw).not.toHaveBeenCalled();
    expect(mockAudit).not.toHaveBeenCalled();
  });
});
