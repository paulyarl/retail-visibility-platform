/**
 * syncFromCampaign / buildDiff — name, address, and hours projections.
 *
 * The campaign is the operator-validated identity record (Verify Record /
 * resolveCampaignVerification writes business_name, address_line1/2,
 * address_city/state/zip, business_hours). These projections carry the
 * verified values onto the seed listing — including the sibling surfaces
 * (tenants.name, tenant_business_profiles_list, name_variants, and
 * business_hours_list) the listing alone doesn't cover.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  mockQueryRaw,
  mockExecuteRaw,
  mockExecuteRawUnsafe,
  mockFindProvenance,
  mockFindAudits,
  mockHoursUpsert,
} = vi.hoisted(() => ({
  mockQueryRaw: vi.fn(),
  mockExecuteRaw: vi.fn(),
  mockExecuteRawUnsafe: vi.fn(),
  mockFindProvenance: vi.fn(),
  mockFindAudits: vi.fn(),
  mockHoursUpsert: vi.fn(),
}));

vi.mock('../../prisma', () => ({
  prisma: {
    $queryRaw: mockQueryRaw,
    $executeRaw: mockExecuteRaw,
    $executeRawUnsafe: mockExecuteRawUnsafe,
    directory_field_provenance: { findMany: mockFindProvenance },
    mkt_audits_list: { findMany: mockFindAudits },
    business_hours_list: { upsert: mockHoursUpsert },
  },
}));

vi.mock('../../logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock('../../audit', () => ({
  audit: vi.fn(),
}));

vi.mock('../../utils/business-hours-utils', () => ({
  updateBusinessProfileHours: vi.fn(),
  syncDirectoryListingHours: vi.fn(),
  invalidateBusinessHoursCaches: vi.fn(),
}));

import DirectorySeedCampaignLinkService from '../DirectorySeedCampaignLinkService';

const sqlText = (a: any) => (Array.isArray(a) ? a.join('') : String(a));

const SYNC_ROW = {
  tenant_id: 'ten-1',
  listing_id: 'list-1',
  keywords: [],
  business_name: 'Old Name',
  camp_phone: '555-000-1111',
  camp_whatsapp: '555-000-2222',
  camp_website: null,
  camp_business_name: 'Verified Name LLC',
  camp_address_line1: '2605 Independence Ave',
  camp_address_line2: null,
  camp_address_zip: '64124',
  camp_hours: {
    monday: { open: '09:00', close: '17:00', closed: false },
    sunday: { open: null, close: null, closed: true },
    timezone: 'America/Chicago',
  },
  camp_category: 'Grocery Store',
  camp_secondary_categories: [],
  camp_neighborhood: null,
  camp_city: 'Kansas City',
  camp_state: 'MO',
  intelligence_focus: null,
  business_origin_country: null,
  business_origin_region: null,
  directory_profiles: null,
  camp_notes: null,
};

const DIFF_ROW = {
  phone: '555-000-1111',
  whatsapp_number: '555-000-3333',
  website: null,
  primary_category: 'Grocery Store',
  secondary_categories: [],
  description: null,
  keywords: [],
  seed_business_name: 'Old Name',
  seed_address: '100 Old St',
  seed_city: 'Kansas City',
  seed_state: 'MO',
  seed_zip: '64101',
  seed_hours: null,
  ...Object.fromEntries(
    Object.entries(SYNC_ROW).filter(([k]) => k.startsWith('camp_') || k.startsWith('business_origin') || k === 'directory_profiles'),
  ),
};

beforeEach(() => {
  vi.clearAllMocks();
  mockExecuteRaw.mockResolvedValue(1);
  mockExecuteRawUnsafe.mockResolvedValue(1);
  mockFindProvenance.mockResolvedValue([]);
  mockFindAudits.mockResolvedValue([]);
  mockHoursUpsert.mockResolvedValue({});
});

describe('buildDiff — name/address/hours', () => {
  it('flags verified campaign name, address, and hours as changed', async () => {
    mockQueryRaw.mockResolvedValue([DIFF_ROW]);

    const diff = await DirectorySeedCampaignLinkService.buildDiff('seed-1', 'camp-1');
    const byField = Object.fromEntries(diff.map((d) => [d.field, d]));

    expect(byField.name.campaignValue).toBe('Verified Name LLC');
    expect(byField.name.seedValue).toBe('Old Name');
    expect(byField.name.changed).toBe(true);

    expect(byField.address.campaignValue).toContain('2605 Independence Ave');
    expect(byField.address.campaignValue).toContain('64124');
    expect(byField.address.changed).toBe(true);

    expect(byField.hours.campaignValue).toContain('Mon 09:00–17:00');
    expect(byField.hours.campaignValue).toContain('Sun closed');
    expect(byField.hours.seedValue).toBeNull();
    expect(byField.hours.changed).toBe(true);
  });

  it('marks fields unchanged when campaign values match the seed', async () => {
    mockQueryRaw.mockResolvedValue([
      {
        ...DIFF_ROW,
        seed_business_name: 'Verified Name LLC',
        seed_address: '2605 Independence Ave',
        seed_zip: '64124',
        seed_hours: DIFF_ROW.camp_hours,
      },
    ]);

    const diff = await DirectorySeedCampaignLinkService.buildDiff('seed-1', 'camp-1');
    const byField = Object.fromEntries(diff.map((d) => [d.field, d]));

    expect(byField.name.changed).toBe(false);
    expect(byField.address.changed).toBe(false);
    expect(byField.hours.changed).toBe(false);
  });
});

describe('WhatsApp projection', () => {
  it('buildDiff reports the campaign vs seed WhatsApp number', async () => {
    mockQueryRaw.mockResolvedValue([DIFF_ROW]);
    const diff = await DirectorySeedCampaignLinkService.buildDiff('seed-1', 'camp-1');
    const whatsapp = diff.find((d) => d.field === 'whatsapp')!;
    expect(whatsapp.campaignValue).toBe('555-000-2222');
    expect(whatsapp.seedValue).toBe('555-000-3333');
    expect(whatsapp.changed).toBe(true);
  });

  it('syncFromCampaign projects WhatsApp to the listing and provenance', async () => {
    mockQueryRaw.mockResolvedValue([SYNC_ROW]);
    const res = await DirectorySeedCampaignLinkService.syncFromCampaign('seed-1', 'camp-1', ['whatsapp']);
    expect(res.projected).toEqual(['whatsapp']);
    expect(res.skipped).toEqual([]);

    const listingUpdate = mockExecuteRawUnsafe.mock.calls.find((c) =>
      sqlText(c[0]).includes('UPDATE directory_listings_list'),
    );
    expect(listingUpdate).toBeTruthy();
    expect(sqlText(listingUpdate![0])).toContain('whatsapp_number = $');
    expect(listingUpdate!.slice(1)).toContain('555-000-2222');

    const provInsert = mockExecuteRaw.mock.calls.find((c) =>
      sqlText(c[0]).includes('INSERT INTO directory_field_provenance'),
    );
    expect(provInsert).toBeTruthy();
    expect(provInsert!.slice(1)).toContain('whatsapp');
    expect(provInsert!.slice(1)).toContain('555-000-2222');
  });
});

describe('description projection — real descriptions only', () => {
  const SPAWN_NOTE =
    'Spawned from directory presence seed dps-1 (batch: pg-mcamp-123-20261023). Listing: redias-african-market.';

  it('does not present an auto-generated spawn note as a description', async () => {
    mockQueryRaw.mockResolvedValue([{ ...DIFF_ROW, camp_notes: SPAWN_NOTE }]);
    const diff = await DirectorySeedCampaignLinkService.buildDiff('seed-1', 'camp-1');
    const description = diff.find((d) => d.field === 'description')!;
    expect(description.campaignValue).toBeNull();
    expect(description.changed).toBe(false);
  });

  it('skips description sync when the campaign only has a spawn note', async () => {
    mockQueryRaw.mockResolvedValue([{ ...SYNC_ROW, camp_notes: SPAWN_NOTE }]);
    const res = await DirectorySeedCampaignLinkService.syncFromCampaign('seed-1', 'camp-1', ['description']);
    expect(res.projected).toEqual([]);
    expect(res.skipped).toEqual(['description']);
    expect(mockExecuteRawUnsafe).not.toHaveBeenCalled();
  });

  it('projects a real campaign description with the public disclosure sentence', async () => {
    const realDescription =
      'Redias African Market is a Black-owned African grocery store on US Highway 36 in Avon, Indiana.';
    mockQueryRaw.mockResolvedValue([
      { ...DIFF_ROW, camp_notes: realDescription, description: null },
    ]);
    const diff = await DirectorySeedCampaignLinkService.buildDiff('seed-1', 'camp-1');
    const description = diff.find((d) => d.field === 'description')!;
    expect(description.campaignValue).toBe(realDescription);
    expect(description.changed).toBe(true);

    mockQueryRaw.mockResolvedValue([{ ...SYNC_ROW, camp_notes: realDescription }]);
    const res = await DirectorySeedCampaignLinkService.syncFromCampaign('seed-1', 'camp-1', ['description']);
    expect(res.projected).toEqual(['description']);
    expect(res.skipped).toEqual([]);
    const listingUpdate = mockExecuteRawUnsafe.mock.calls.find((c) =>
      sqlText(c[0]).includes('UPDATE directory_listings_list'),
    );
    expect(listingUpdate).toBeTruthy();
    expect(sqlText(listingUpdate![0])).toContain('description = $');
    const values = listingUpdate!.slice(1).filter((v) => typeof v === 'string');
    expect(values.some((v: string) => v.startsWith(realDescription))).toBe(true);
    expect(values.some((v: string) => v.includes('Listed on VisibleShelf from public information'))).toBe(true);
  });
});

describe('syncFromCampaign — name/address/hours projection', () => {
  it('projects all three fields and mirrors the sibling surfaces', async () => {
    mockQueryRaw.mockResolvedValue([SYNC_ROW]);

    const res = await DirectorySeedCampaignLinkService.syncFromCampaign(
      'seed-1',
      'camp-1',
      ['name', 'address', 'hours'],
    );

    expect(res.projected).toEqual(['name', 'address', 'hours']);
    expect(res.skipped).toEqual([]);

    // Listing UPDATE carries every projected column.
    const listingUpdate = mockExecuteRawUnsafe.mock.calls.find((c) =>
      sqlText(c[0]).includes('UPDATE directory_listings_list'),
    );
    expect(listingUpdate).toBeTruthy();
    const listingSql = sqlText(listingUpdate![0]);
    expect(listingSql).toContain('business_name = $');
    expect(listingSql).toContain('address = $');
    expect(listingSql).toContain('city = $');
    expect(listingSql).toContain('state = $');
    expect(listingSql).toContain('zip_code = $');
    expect(listingSql).toContain('business_hours = $');
    expect(listingSql).toContain('::jsonb');
    expect(listingUpdate!.slice(1)).toContain('Verified Name LLC');
    expect(listingUpdate!.slice(1)).toContain('2605 Independence Ave');

    // Name mirrors: tenants + business profile + name_variants prepend.
    const rawSql = mockExecuteRaw.mock.calls.map((c) => sqlText(c[0]));
    expect(rawSql.some((q) => q.includes('UPDATE tenants SET name'))).toBe(true);
    expect(rawSql.some((q) => q.includes('array_prepend') && q.includes('name_variants'))).toBe(true);
    expect(
      rawSql.some(
        (q) => q.includes('UPDATE tenant_business_profiles_list') && q.includes('business_name'),
      ),
    ).toBe(true);
    const profileUpdate = mockExecuteRawUnsafe.mock.calls.find((c) =>
      sqlText(c[0]).includes('UPDATE tenant_business_profiles_list'),
    );
    expect(profileUpdate).toBeTruthy();
    expect(sqlText(profileUpdate![0])).toContain('address_line1 = $');

    // Address mirror: seed city/state.
    expect(
      rawSql.some(
        (q) => q.includes('UPDATE directory_presence_seeds') && q.includes('COALESCE'),
      ),
    ).toBe(true);

    // Hours mirror: canonical business_hours_list upsert.
    expect(mockHoursUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenant_id: 'ten-1' },
        create: expect.objectContaining({
          timezone: 'America/Chicago',
          periods: [{ day: 'MONDAY', open: '09:00', close: '17:00' }],
        }),
      }),
    );

    // Provenance rows for each projected field.
    const provInserts = mockExecuteRaw.mock.calls.filter((c) =>
      sqlText(c[0]).includes('INSERT INTO directory_field_provenance'),
    );
    expect(provInserts).toHaveLength(3);
  });

  it('skips fields the campaign has no value for', async () => {
    mockQueryRaw.mockResolvedValue([
      {
        ...SYNC_ROW,
        camp_business_name: null,
        camp_address_line1: null,
        camp_address_zip: null,
        camp_city: null,
        camp_state: null,
        camp_hours: null,
      },
    ]);

    const res = await DirectorySeedCampaignLinkService.syncFromCampaign(
      'seed-1',
      'camp-1',
      ['name', 'address', 'hours'],
    );

    expect(res.projected).toEqual([]);
    expect(res.skipped).toEqual(['name', 'address', 'hours']);
    expect(mockExecuteRawUnsafe).not.toHaveBeenCalled();
    expect(mockHoursUpsert).not.toHaveBeenCalled();
  });
});

// Scan-born seeds are linked to the discovery scan campaign, which never
// carries `business_hours` — the scan records hours per candidate inside its
// audit. Before the fallback, the seed's "Business hours" diff row rendered
// blank and its checkbox was disabled, so there was no way to re-sync hours
// from the scan output.
describe('hours fallback — campaign audits when the campaign column is empty', () => {
  const BA_GRID = {
    monday: { open: '10:00', close: '18:00', closed: false },
    timezone: 'America/Chicago',
  };
  const CANDIDATE_GRID = {
    monday: { open: '11:00', close: '19:00', closed: false },
    timezone: 'America/Chicago',
  };
  const OTHER_CITY_GRID = {
    monday: { open: '08:00', close: '16:00', closed: false },
  };

  const auditRowsByPlatform = (rows: Record<string, any[]>) =>
    mockFindAudits.mockImplementation(async ({ where }: any) => rows[where?.platform] ?? []);

  it('buildDiff falls back to the business_analysis audit grid', async () => {
    mockQueryRaw.mockResolvedValue([{ ...DIFF_ROW, camp_hours: null }]);
    auditRowsByPlatform({
      business_analysis: [{ audit_data: { business_hours: BA_GRID } }],
    });

    const diff = await DirectorySeedCampaignLinkService.buildDiff('seed-1', 'camp-1');
    const hours = diff.find((d) => d.field === 'hours')!;

    expect(hours.campaignValue).toContain('Mon 10:00–18:00');
    expect(hours.changed).toBe(true);
  });

  it('buildDiff reads the scan candidate hours, preferring the seed city', async () => {
    mockQueryRaw.mockResolvedValue([{ ...DIFF_ROW, camp_hours: null }]);
    auditRowsByPlatform({
      intelligence_discovery: [
        {
          audit_data: {
            discovered_businesses: [
              { business_name: 'Old Name', city: 'Milwaukee', hours: OTHER_CITY_GRID },
              { business_name: 'Old Name', city: 'Kansas City', hours: CANDIDATE_GRID },
            ],
          },
        },
      ],
    });

    const diff = await DirectorySeedCampaignLinkService.buildDiff('seed-1', 'camp-1');
    const hours = diff.find((d) => d.field === 'hours')!;

    expect(hours.campaignValue).toContain('Mon 11:00–19:00');
    expect(hours.campaignValue).not.toContain('08:00');
    expect(hours.changed).toBe(true);
  });

  it('buildDiff leaves hours empty when no audit carries a grid', async () => {
    mockQueryRaw.mockResolvedValue([{ ...DIFF_ROW, camp_hours: null }]);
    auditRowsByPlatform({});

    const diff = await DirectorySeedCampaignLinkService.buildDiff('seed-1', 'camp-1');
    const hours = diff.find((d) => d.field === 'hours')!;

    expect(hours.campaignValue).toBeNull();
    expect(hours.changed).toBe(false);
  });

  it('syncFromCampaign projects hours resolved from the scan candidate record', async () => {
    mockQueryRaw.mockResolvedValue([
      { ...SYNC_ROW, camp_hours: null, seed_city: 'Kansas City' },
    ]);
    auditRowsByPlatform({
      intelligence_discovery: [
        { audit_data: { discovered_businesses: [{ business_name: 'Old Name', city: 'Kansas City', hours: CANDIDATE_GRID }] } },
      ],
    });

    const res = await DirectorySeedCampaignLinkService.syncFromCampaign('seed-1', 'camp-1', ['hours']);

    expect(res.projected).toEqual(['hours']);
    expect(res.skipped).toEqual([]);
    const listingUpdate = mockExecuteRawUnsafe.mock.calls.find((c) =>
      sqlText(c[0]).includes('UPDATE directory_listings_list'),
    );
    expect(sqlText(listingUpdate![0])).toContain('business_hours = $');
    expect(mockHoursUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          periods: [{ day: 'MONDAY', open: '11:00', close: '19:00' }],
        }),
      }),
    );
  });
});

// The scan records WHERE each business was found inside its own audit row
// (discovered_businesses[].discovery_provenance[].url + gbp_url) — keyed per
// business, so campaign-level sameAs composition can never reach them. The
// resolver digs the seed's own candidate record the same way the hours
// fallback does: normalized name match, city-preferred.
describe('resolveCampaignSameAs — scan candidate profile URLs', () => {
  it('collects provenance URLs + gbp_url from the city-matched candidate', async () => {
    mockFindAudits.mockImplementation(async ({ where }: any) =>
      where?.platform === 'intelligence_discovery'
        ? [
            {
              audit_data: {
                discovered_businesses: [
                  {
                    business_name: 'Old Name',
                    city: 'Milwaukee',
                    discovery_provenance: [
                      { url: 'https://mke.example.com/listing/old-name', role: 'mainstream_directory' },
                    ],
                  },
                  {
                    business_name: 'Old Name',
                    city: 'Kansas City',
                    discovery_provenance: [
                      { url: 'https://o2osell.com/shops/old-name', role: 'mainstream_directory' },
                      { url: 'https://news.example.com/story/old-name', role: 'news_article' },
                      { url: 'https://linkedin.com/in/their-accountant', role: 'identity_corroboration' },
                    ],
                    gbp_url: 'https://maps.google.com/?cid=old-name',
                  },
                  {
                    business_name: 'Different Store',
                    city: 'Kansas City',
                    discovery_provenance: [
                      { url: 'https://o2osell.com/shops/different', role: 'mainstream_directory' },
                    ],
                  },
                ],
              },
            },
          ]
        : [],
    );

    const urls = await DirectorySeedCampaignLinkService.resolveCampaignSameAs('camp-1', {
      businessName: 'Old Name',
      city: 'Kansas City',
    });

    expect(urls).toContain('https://o2osell.com/shops/old-name');
    expect(urls).toContain('https://maps.google.com/?cid=old-name');
    // City preference — the Milwaukee namesake's URL must not leak in.
    expect(urls).not.toContain('https://mke.example.com/listing/old-name');
    // Entity filter — articles and person records are not sameAs links.
    expect(urls).not.toContain('https://news.example.com/story/old-name');
    expect(urls).not.toContain('https://linkedin.com/in/their-accountant');
    expect(urls).not.toContain('https://o2osell.com/shops/different');
  });

  it('reads qualifying_businesses and falls back to the first name match', async () => {
    mockFindAudits.mockImplementation(async ({ where }: any) =>
      where?.platform === 'intelligence_discovery'
        ? [
            {
              audit_data: {
                qualifying_businesses: [
                  {
                    business_name: 'Old Name',
                    discovery_provenance: [
                      { url: 'https://vertical.example.org/old-name', role: 'vertical_directory' },
                    ],
                  },
                ],
              },
            },
          ]
        : [],
    );

    const urls = await DirectorySeedCampaignLinkService.resolveCampaignSameAs('camp-1', {
      businessName: 'old name ',
      city: 'Nowhere',
    });

    expect(urls).toEqual(['https://vertical.example.org/old-name']);
  });

  it('returns [] when no candidate matches the seed name', async () => {
    mockFindAudits.mockImplementation(async ({ where }: any) =>
      where?.platform === 'intelligence_discovery'
        ? [
            {
              audit_data: {
                discovered_businesses: [
                  {
                    business_name: 'Someone Else',
                    discovery_provenance: [{ url: 'https://x.example.com', role: 'mainstream_directory' }],
                  },
                ],
              },
            },
          ]
        : [],
    );

    const urls = await DirectorySeedCampaignLinkService.resolveCampaignSameAs('camp-1', {
      businessName: 'Old Name',
      city: 'Kansas City',
    });

    expect(urls).toEqual([]);
  });
});

// A description projection stamps the provenance row with the lane the copy
// actually came from — never the flat 'linked_campaign' template stamp, which
// sweeps audit-enriched seeds onto the templated-descriptions worklist.
describe('description projection — honest provenance stamp', () => {
  const NARRATIVE = 'Old Name is a smoke shop on Main Street in Kansas City, MO.';

  const descriptionProvCall = () =>
    mockExecuteRaw.mock.calls.find(
      (c) => sqlText(c[0]).includes('INSERT INTO directory_field_provenance') && c[4] === 'description',
    );

  const auditsByPlatform = (rows: Record<string, any[]>) =>
    mockFindAudits.mockImplementation(async ({ where }: any) => rows[where?.platform] ?? []);

  it('stamps campaign_notes when operator notes supply the copy', async () => {
    mockQueryRaw.mockResolvedValue([{ ...SYNC_ROW, camp_notes: NARRATIVE }]);
    const res = await DirectorySeedCampaignLinkService.syncFromCampaign('seed-1', 'camp-1', ['description']);
    expect(res.projected).toEqual(['description']);
    expect(descriptionProvCall()![6]).toBe('campaign_notes');
  });

  it('stamps business_analysis for the audit public_narrative', async () => {
    mockQueryRaw.mockResolvedValue([SYNC_ROW]);
    auditsByPlatform({
      business_analysis: [{ id: 'audit-1', audit_data: { public_narrative: NARRATIVE } }],
    });
    const res = await DirectorySeedCampaignLinkService.syncFromCampaign('seed-1', 'camp-1', ['description']);
    expect(res.projected).toEqual(['description']);
    expect(descriptionProvCall()![6]).toBe('business_analysis');
  });

  it('stamps category_identification for the cat-id narrative', async () => {
    mockQueryRaw.mockResolvedValue([SYNC_ROW]);
    auditsByPlatform({
      category_identification: [{ audit_data: { public_narrative: NARRATIVE } }],
    });
    const res = await DirectorySeedCampaignLinkService.syncFromCampaign('seed-1', 'camp-1', ['description']);
    expect(res.projected).toEqual(['description']);
    expect(descriptionProvCall()![6]).toBe('category_identification');
  });

  it('stamps discovery_scan for the scan candidate description', async () => {
    mockQueryRaw.mockResolvedValue([{ ...SYNC_ROW, business_name: 'Old Name', seed_city: 'Kansas City' }]);
    auditsByPlatform({
      intelligence_discovery: [
        {
          audit_data: {
            discovered_businesses: [
              { business_name: 'Old Name', city: 'Kansas City', description: NARRATIVE },
            ],
          },
        },
      ],
    });
    const res = await DirectorySeedCampaignLinkService.syncFromCampaign('seed-1', 'camp-1', ['description']);
    expect(res.projected).toEqual(['description']);
    expect(descriptionProvCall()![6]).toBe('discovery_scan');
  });

  it('stamps business_analysis_audit for the audit-backed composer fallback', async () => {
    mockQueryRaw.mockResolvedValue([SYNC_ROW]);
    auditsByPlatform({
      business_analysis: [
        { id: 'audit-1', audit_data: { audit_metadata: { source: 'internal_run' } } },
      ],
    });
    const res = await DirectorySeedCampaignLinkService.syncFromCampaign('seed-1', 'camp-1', ['description']);
    expect(res.projected).toEqual(['description']);
    expect(descriptionProvCall()![6]).toBe('business_analysis_audit');
  });

  it('treats the templated-worklist spawn note as bookkeeping, not copy', async () => {
    mockQueryRaw.mockResolvedValue([
      {
        ...SYNC_ROW,
        camp_notes:
          'Spawned from the templated-descriptions worklist to run a business_analysis audit and enrich the listing copy.',
      },
    ]);
    const res = await DirectorySeedCampaignLinkService.syncFromCampaign('seed-1', 'camp-1', ['description']);
    expect(res.projected).toEqual([]);
    expect(res.skipped).toEqual(['description']);
  });
});

// Post-sync convergence — a projected field must not keep flagging "changed".
// Hours: syncDirectoryListingHours rewrites the listing blob from
// business_hours_list.periods, which stores open intervals only, so a stored
// closed day reads as a missing day — the diff canon must treat them alike.
// Directory profile: the value lands only on the `directory_profile`
// provenance row, so the diff must read that row back.
describe('buildDiff — post-sync convergence', () => {
  const routeQueries = (row: any, provValue: string | null) =>
    mockQueryRaw.mockImplementation(async (...args: any[]) => {
      const sql = sqlText(args[0]);
      if (sql.includes('FROM directory_field_provenance')) {
        return provValue === null ? [] : [{ value: provValue }];
      }
      if (sql.includes('FROM curated_public_reviews')) {
        return [{ campaign_n: 0, seed_n: 0 }];
      }
      return [row];
    });

  it('treats a stored open-days-only blob as equal to a campaign grid with closed days', async () => {
    const CAMP_GRID = {
      monday: { open: '08:00', close: '20:00', closed: false },
      tuesday: { open: '08:00', close: '20:00', closed: false },
      thursday: { open: '09:00', close: '18:00', closed: true },
      sunday: { open: '09:00', close: '18:00', closed: true },
    };
    const SEED_BLOB = {
      monday: { open: '08:00', close: '20:00' },
      tuesday: { open: '08:00', close: '20:00' },
      timezone: 'America/New_York',
      periods: [{ day: 'MONDAY', open: '08:00', close: '20:00' }],
    };
    routeQueries({ ...DIFF_ROW, camp_hours: CAMP_GRID, seed_hours: SEED_BLOB }, null);

    const diff = await DirectorySeedCampaignLinkService.buildDiff('seed-1', 'camp-1');
    const hours = diff.find((d) => d.field === 'hours')!;

    expect(hours.changed).toBe(false);
  });

  it('still flags hours when an open interval actually differs', async () => {
    const CAMP_GRID = { monday: { open: '08:00', close: '20:00', closed: false } };
    const SEED_BLOB = { monday: { open: '09:00', close: '20:00' } };
    routeQueries({ ...DIFF_ROW, camp_hours: CAMP_GRID, seed_hours: SEED_BLOB }, null);

    const diff = await DirectorySeedCampaignLinkService.buildDiff('seed-1', 'camp-1');
    expect(diff.find((d) => d.field === 'hours')!.changed).toBe(true);
  });

  it('flags directoryProfile while unprojected, clears once the provenance row carries the profiles', async () => {
    const PROFILES = [
      { platform: 'Google', url: 'https://share.google/abc', claim_status: 'unknown' },
    ];
    const row = { ...DIFF_ROW, directory_profiles: PROFILES };

    routeQueries(row, null);
    let diff = await DirectorySeedCampaignLinkService.buildDiff('seed-1', 'camp-1');
    let entry = diff.find((d) => d.field === 'directoryProfile')!;
    expect(entry.campaignValue).toEqual(PROFILES);
    expect(entry.seedValue).toBeNull();
    expect(entry.changed).toBe(true);

    routeQueries(row, JSON.stringify(PROFILES));
    diff = await DirectorySeedCampaignLinkService.buildDiff('seed-1', 'camp-1');
    entry = diff.find((d) => d.field === 'directoryProfile')!;
    expect(entry.seedValue).toEqual(PROFILES);
    expect(entry.changed).toBe(false);
  });
});

describe('hours timezone — location-derived, not a blanket Eastern default', () => {
  it('resolves the upsert timezone from the seed state when the grid carries none', async () => {
    mockQueryRaw.mockResolvedValue([
      {
        ...SYNC_ROW,
        camp_hours: { monday: { open: '08:00', close: '20:00', closed: false } },
        seed_state: 'WA',
      },
    ]);

    const res = await DirectorySeedCampaignLinkService.syncFromCampaign('seed-1', 'camp-1', ['hours']);

    expect(res.projected).toEqual(['hours']);
    expect(mockHoursUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ timezone: 'America/Los_Angeles' }),
      }),
    );
  });

  it('keeps an explicit grid timezone ahead of state inference', async () => {
    mockQueryRaw.mockResolvedValue([{ ...SYNC_ROW, seed_state: 'WA' }]);

    const res = await DirectorySeedCampaignLinkService.syncFromCampaign('seed-1', 'camp-1', ['hours']);

    expect(res.projected).toEqual(['hours']);
    expect(mockHoursUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ timezone: 'America/Chicago' }),
      }),
    );
  });
});
