import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Tests for MarketingHotProspectService.syncFromCategoryIdentificationAudit —
 * the external-import NAP enrichment path for category_identification audits.
 *
 * Regression coverage for the Western Tobacco case (mcamp-oc6xun83): the
 * campaign's address_line1 held the scan-intake sentinel "Address not
 * available" while the audit emitted a real street at MEDIUM confidence.
 * The sentinel satisfied the fill-null gate, so the address block was
 * skipped entirely and city/state/zip never landed.
 */

const {
  mockAuditsList,
  mockCampaignsList,
} = vi.hoisted(() => ({
  mockAuditsList: { findUnique: vi.fn() },
  mockCampaignsList: { findUnique: vi.fn(), update: vi.fn() },
}));

vi.mock('../../prisma', () => ({
  prisma: {
    mkt_audits_list: mockAuditsList,
    mkt_campaigns_list: mockCampaignsList,
  },
}));

vi.mock('../../logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock('../../config/unifiedConfig', () => ({
  unifiedConfig: {
    marketingOpsHotProspectSkipMismatchedIdentity: true,
    marketingOpsHotProspectConfidenceThreshold: 'medium',
    marketingOpsHotProspectThreshold: 7,
  },
}));

vi.mock('../CampaignTriageService', () => ({
  default: { evaluateTriageForCampaign: vi.fn() },
}));

import { MarketingHotProspectService } from '../MarketingHotProspectService';

const AUDIT_ID = 'maud-testcatid';
const CAMPAIGN_ID = 'mcamp-testcatid';

function buildAuditData(overrides: any = {}): any {
  return {
    audit_metadata: {
      audit_date: '2026-12-25',
      requested_business: {
        business_name: 'Western Tobacco',
        city: 'Westland',
        state: 'MI',
        address: '7349 Middlebelt Rd, Westland, MI 48185',
        phone: '(734) 266-3677',
      },
    },
    business_name: 'Western Tobacco',
    business_type: 'product',
    candidate_categories: [
      { category: 'Smoke Shop', confidence: 'high', is_known_category: true, reasoning: 'x' },
    ],
    primary_category: 'Smoke Shop',
    primary_category_confidence: 'high',
    reasoning: 'x',
    public_narrative: 'Western Tobacco is a smoke shop on Middlebelt Road in Westland.',
    digital_footprint: { website_url: 'http://westerntobacco.com' },
    nap: {
      canonical_name: 'Western Tobacco',
      address_line1: '7349 Middlebelt Rd',
      address_line2: null,
      city: 'Westland',
      state: 'MI',
      postal_code: '48185',
      country_code: 'US',
      phone: '(734) 266-3677',
      website: 'http://westerntobacco.com',
      field_confidence: [
        { field: 'business_name', confidence: 'high', source: 'dirs' },
        { field: 'address_line1', confidence: 'medium', source: 'address discrepancy' },
        { field: 'city', confidence: 'high', source: 'consistent' },
        { field: 'state', confidence: 'high', source: 'consistent' },
        { field: 'postal_code', confidence: 'high', source: 'consistent' },
        { field: 'country_code', confidence: 'high', source: 'US' },
        { field: 'phone', confidence: 'high', source: 'consistent' },
        { field: 'website', confidence: 'medium', source: 'suspended page' },
      ],
      provenance: 'test',
    },
    ...overrides,
  };
}

function buildCampaign(overrides: any = {}): any {
  return {
    id: CAMPAIGN_ID,
    business_name: 'Western Tobacco',
    phone: null,
    website_url: null,
    has_website: null,
    address_line1: null,
    address_line2: null,
    address_city: null,
    address_state: null,
    address_zip: null,
    address_country: null,
    ...overrides,
  };
}

function mockAuditAndCampaign(auditData: any, campaign: any) {
  mockAuditsList.findUnique.mockResolvedValue({
    id: AUDIT_ID,
    platform: 'category_identification',
    audit_data: auditData,
    mkt_campaigns_list: campaign,
  });
  mockCampaignsList.update.mockResolvedValue({});
}

describe('syncFromCategoryIdentificationAudit — address handling', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('medium-confidence street overwrites the "Address not available" sentinel and lands the full address', async () => {
    const campaign = buildCampaign({
      address_line1: 'Address not available',
      address_city: 'Westland',
      address_state: 'MI',
      address_country: 'US',
    });
    mockAuditAndCampaign(buildAuditData(), campaign);

    const report = await MarketingHotProspectService.getInstance().syncFromCategoryIdentificationAudit(AUDIT_ID);

    expect(mockCampaignsList.update).toHaveBeenCalledTimes(1);
    const update = mockCampaignsList.update.mock.calls[0][0].data;
    expect(update.address_line1).toBe('7349 Middlebelt Rd');
    expect(update.address_city).toBe('Westland');
    expect(update.address_state).toBe('MI');
    expect(update.address_zip).toBe('48185');
    expect(update.address_country).toBe('US');
    expect(report.contactsSynced).toContain('address');
  });

  it('medium-confidence street does NOT overwrite a real existing address, but fills missing components', async () => {
    const campaign = buildCampaign({
      address_line1: '31234 Warren Rd',
      address_city: 'Westland',
      address_state: null,
      address_zip: null,
      address_country: 'US',
    });
    mockAuditAndCampaign(buildAuditData(), campaign);

    await MarketingHotProspectService.getInstance().syncFromCategoryIdentificationAudit(AUDIT_ID);

    const update = mockCampaignsList.update.mock.calls[0][0].data;
    expect(update.address_line1).toBeUndefined();
    expect(update.address_state).toBe('MI');
    expect(update.address_zip).toBe('48185');
    expect(update.address_city).toBeUndefined(); // already set — fill-null only
  });

  it('high-confidence street overwrites a real existing address', async () => {
    const data = buildAuditData();
    data.nap.field_confidence = data.nap.field_confidence.map((fc: any) =>
      fc.field === 'address_line1' ? { ...fc, confidence: 'high' } : fc,
    );
    const campaign = buildCampaign({ address_line1: '31234 Warren Rd' });
    mockAuditAndCampaign(data, campaign);

    await MarketingHotProspectService.getInstance().syncFromCategoryIdentificationAudit(AUDIT_ID);

    const update = mockCampaignsList.update.mock.calls[0][0].data;
    expect(update.address_line1).toBe('7349 Middlebelt Rd');
  });

  it('audit with city/state/zip but no street still fills empty campaign components', async () => {
    const data = buildAuditData();
    data.nap.address_line1 = null;
    const campaign = buildCampaign({
      address_line1: '31234 Warren Rd',
      address_city: null,
      address_state: null,
      address_zip: null,
    });
    mockAuditAndCampaign(data, campaign);

    await MarketingHotProspectService.getInstance().syncFromCategoryIdentificationAudit(AUDIT_ID);

    const update = mockCampaignsList.update.mock.calls[0][0].data;
    expect(update.address_line1).toBeUndefined();
    expect(update.address_city).toBe('Westland');
    expect(update.address_state).toBe('MI');
    expect(update.address_zip).toBe('48185');
  });

  it('placeholder audit street is treated as absent — falls through to component fill', async () => {
    const data = buildAuditData();
    data.nap.address_line1 = 'Address not available';
    const campaign = buildCampaign({ address_line1: null });
    mockAuditAndCampaign(data, campaign);

    await MarketingHotProspectService.getInstance().syncFromCategoryIdentificationAudit(AUDIT_ID);

    const update = mockCampaignsList.update.mock.calls[0][0].data;
    expect(update.address_line1).toBeUndefined();
    expect(update.address_city).toBe('Westland');
    expect(update.address_zip).toBe('48185');
  });

  it('still syncs non-address contact fields alongside the address', async () => {
    const campaign = buildCampaign({
      business_name: 'Western Tobacco Co',
      address_line1: 'Address not available',
      phone: '(555) 000-0000',
      website_url: null,
    });
    mockAuditAndCampaign(buildAuditData(), campaign);

    const report = await MarketingHotProspectService.getInstance().syncFromCategoryIdentificationAudit(AUDIT_ID);

    const update = mockCampaignsList.update.mock.calls[0][0].data;
    expect(update.business_name).toBe('Western Tobacco');
    expect(update.phone).toBe('(734) 266-3677'); // high confidence overwrites
    expect(update.website_url).toBe('http://westerntobacco.com'); // fills null
    expect(report.contactsSynced).toEqual(
      expect.arrayContaining(['business_name', 'phone', 'website_url', 'address']),
    );
  });
});
