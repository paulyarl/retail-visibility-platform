import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  mockSignalsFindMany,
  mockMailerGenerate,
  mockLoadBriefSpine,
  mockBsaasFindMany,
  mockCampaignFindUnique,
} = vi.hoisted(() => ({
  mockSignalsFindMany: vi.fn(),
  mockMailerGenerate: vi.fn(),
  mockLoadBriefSpine: vi.fn(),
  mockBsaasFindMany: vi.fn(),
  mockCampaignFindUnique: vi.fn(),
}));

vi.mock('../../../prisma', () => ({
  prisma: {
    seo_query_signals: { findMany: mockSignalsFindMany },
    bsaas_catalog: { findMany: mockBsaasFindMany },
    mkt_campaigns_list: { findUnique: mockCampaignFindUnique },
  },
}));

vi.mock('../../../logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock('../PostalMailerService', () => ({
  default: { getInstance: () => ({ generate: mockMailerGenerate }) },
}));

vi.mock('../../engagement-brief/brief-spine', () => ({
  loadBriefSpine: mockLoadBriefSpine,
  applyArchetypeOverlay: (spine: any) => spine,
  spineBenefits: (spine: any) =>
    Array.isArray(spine?.benefits)
      ? spine.benefits.filter((b: any) => typeof b === 'string' && b.trim())
      : [],
}));

import PostalPacketService from '../PostalPacketService';
import { getCampaignDemandSnapshot, demandPromptBlock } from '../campaign-demand';

const CAMPAIGN_ID = 'mcamp-3lw69y9y';

const signalRow = (overrides: Record<string, unknown> = {}) => ({
  sample_query: 'enson mart',
  impressions_28d: 67,
  impressions_90d: 200,
  clicks_28d: 2,
  position_28d: 4.8,
  top_page: 'https://visibleshelf.com/place/enson-mart',
  ...overrides,
});

const mailerPayload = {
  campaignId: CAMPAIGN_ID,
  businessName: 'Enson Mart',
  addressLines: ['Enson Mart', '123 Main St', 'Indianapolis, IN 46201'],
  headline: 'Your customers are already looking for you',
  body: 'We keep the numbers short — search demand says the rest.',
  ctaLabel: 'Scan to see your free diagnostic',
  qrUrl: 'https://app.example.com/g/SHORT1',
  qrDestination: 'diagnostic_gallery',
  archetype: 'A5',
  token: 'TOK1',
  filename: `postcard-${CAMPAIGN_ID}-a5.pdf`,
};

const spine = () => ({
  pains: [
    {
      business_consequence: 'Shoppers cannot see what is on the shelf.',
      severity: 'high',
      fix: 'Publish the catalog.',
      visibility: 'client_safe',
    },
    {
      business_consequence: 'Operator-only pain that must never print.',
      severity: 'high',
      visibility: 'internal',
    },
  ],
  capability_fits: [
    {
      capability: 'product_catalog',
      why_it_fits: 'Searchers want the inventory.',
      confidence: 'high',
      visibility: 'client_safe',
    },
    {
      capability: 'claim_service',
      why_it_fits: 'Untagged row must not print.',
      confidence: 'low',
    },
    {
      capability: 'internal capability',
      why_it_fits: 'hidden',
      confidence: 'low',
      visibility: 'internal',
    },
  ],
  benefits: ['Free page stays live', 'No card required'],
});

beforeEach(() => {
  vi.clearAllMocks();
  mockSignalsFindMany.mockResolvedValue([
    signalRow(),
    signalRow({
      sample_query: 'enson market indianapolis',
      impressions_28d: 63,
      impressions_90d: 180,
      clicks_28d: 3,
      position_28d: 4.2,
    }),
    signalRow({ sample_query: 'stale query', impressions_28d: 0, impressions_90d: 5, clicks_28d: 0 }),
  ]);
  mockMailerGenerate.mockResolvedValue({ ...mailerPayload });
  mockLoadBriefSpine.mockResolvedValue({ spine: spine(), source: 'persisted', stale: false });
  mockCampaignFindUnique.mockResolvedValue({ gbp_claimed: false, customer_id: null, offer_ladder: null });
  mockBsaasFindMany.mockResolvedValue([
    { feature_key: 'established_storefront', price_cents: 24900, billing_cycle: 'one_time', is_active: true, is_private: false },
    { feature_key: 'established_storefront_annual', price_cents: 9900, billing_cycle: 'annual', is_active: true, is_private: false },
    { feature_key: 'managed_plus', price_cents: 9900, billing_cycle: 'monthly', is_active: true, is_private: false },
    { feature_key: 'launch_pack', price_cents: 29900, billing_cycle: 'one_time', is_active: true, is_private: false },
  ]);
});

describe('getCampaignDemandSnapshot', () => {
  it('rolls up 28d totals over live rows only', async () => {
    const d = await getCampaignDemandSnapshot(CAMPAIGN_ID);
    expect(d).not.toBeNull();
    expect(d!.impressions28d).toBe(130);
    expect(d!.clicks28d).toBe(5);
    expect(d!.impressions90d).toBe(380);
    expect(d!.queryCount).toBe(2); // stale zero-row excluded
    expect(d!.topPage).toBe('https://visibleshelf.com/place/enson-mart');
    expect(mockSignalsFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { campaign_id: CAMPAIGN_ID } }),
    );
  });

  it('returns null when no live signal rows exist', async () => {
    mockSignalsFindMany.mockResolvedValue([]);
    expect(await getCampaignDemandSnapshot(CAMPAIGN_ID)).toBeNull();
  });
});

describe('demandPromptBlock', () => {
  it('cites real totals and top queries', async () => {
    const d = (await getCampaignDemandSnapshot(CAMPAIGN_ID))!;
    const block = demandPromptBlock(d);
    expect(block).toContain('130');
    expect(block).toContain('5 visits came from them');
    expect(block).not.toContain('people saw');
    expect(block).toContain('"enson mart"');
    expect(block).toContain('visibleshelf.com/place/enson-mart');
    expect(block).toContain('never invent');
  });
});

describe('PostalPacketService', () => {
  it('assembles mailer fields + demand + client-safe brief sections', async () => {
    const payload = await PostalPacketService.getInstance().generate(CAMPAIGN_ID);

    expect(mockMailerGenerate).toHaveBeenCalledWith(
      CAMPAIGN_ID,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    );
    expect(payload.headline).toBe(mailerPayload.headline);
    expect(payload.qrUrl).toBe(mailerPayload.qrUrl);
    expect(payload.filename).toBe(`packet-${CAMPAIGN_ID}-a5.pdf`);

    expect(payload.demand!.impressions28d).toBe(130);
    expect(payload.brief!.pains).toHaveLength(1);
    expect(payload.brief!.pains[0].consequence).toContain('shelf');
    expect(payload.brief!.capabilityFits).toHaveLength(1);
    expect(payload.brief!.capabilityFits[0].capability).toBe('Your products, browsable');
    expect(payload.brief!.benefits).toEqual(['Free page stays live', 'No card required']);
    expect(payload.offerLadder.tiers).toHaveLength(4);
    expect(payload.offers.map((o) => o.id)).toEqual(['get_found_claim', 'get_nearby']);
    expect(payload.offers.some((o) => o.id === 'get_established')).toBe(false);
  });

  it('includes the Get Established offer when the brief confirms a website need', async () => {
    mockLoadBriefSpine.mockResolvedValue({
      spine: {
        pains: [
          {
            business_consequence: 'Your website does not load.',
            severity: 'high',
            confidence: 'verified_on_surface',
            visibility: 'client_safe',
            domain: 'website',
          },
        ],
        capability_fits: [],
        benefits: [],
      },
      source: 'persisted',
      stale: false,
    });

    const payload = await PostalPacketService.getInstance().generate(CAMPAIGN_ID);
    const established = payload.offers.find((o) => o.id === 'get_established');
    expect(established).toBeTruthy();
    expect(established!.name).toBe('Get Established');
    expect(established!.priceLabel).toBe('$249 once');
    expect(established!.siteCareLabel).toBe('$99/yr');
    expect(established!.blurb).toContain('No catalog, no checkout, no subscription.');
  });

  it('omits the offer on inferred website pain, no need, or operator opt-out', async () => {
    mockLoadBriefSpine.mockResolvedValue({
      spine: {
        pains: [
          {
            business_consequence: 'Your website may be missing.',
            severity: 'medium',
            confidence: 'verify_with_owner',
            visibility: 'client_safe',
            domain: 'website',
          },
        ],
        capability_fits: [],
        benefits: [],
      },
      source: 'persisted',
      stale: false,
    });
    const inferred = await PostalPacketService.getInstance().generate(CAMPAIGN_ID);
    expect(inferred.offers.some((o) => o.id === 'get_established')).toBe(false);
    const inferredEstablished = inferred.offerLadder.offers.find((o) => o.id === 'get_established');
    expect(inferredEstablished?.eligible).toBe(false);
    expect(inferredEstablished?.blockedReason).toBe('no_verified_signal');

    mockLoadBriefSpine.mockResolvedValue({
      spine: {
        pains: [
          {
            business_consequence: 'Your website does not load.',
            severity: 'high',
            confidence: 'verified_on_surface',
            visibility: 'client_safe',
            domain: 'website',
          },
        ],
        capability_fits: [],
        benefits: [],
      },
      source: 'persisted',
      stale: false,
    });
    mockCampaignFindUnique.mockResolvedValue({
      gbp_claimed: false,
      customer_id: null,
      offer_ladder: { priority: [], excluded: ['get_established'] },
    });
    const optedOut = await PostalPacketService.getInstance().generate(CAMPAIGN_ID);
    expect(optedOut.offers.some((o) => o.id === 'get_established')).toBe(false);
    expect(optedOut.offerLadder.effectivePriority).not.toContain('get_established');

    mockCampaignFindUnique.mockResolvedValue({
      gbp_claimed: false,
      customer_id: null,
      offer_ladder: { priority: ['get_established'], excluded: [] },
    });
    const prioritized = await PostalPacketService.getInstance().generate(CAMPAIGN_ID);
    expect(prioritized.offers[0].id).toBe('get_established');
    expect(prioritized.offerLadder.recommendedOfferId).toBe('get_established');
    const preview = await PostalPacketService.getInstance().preview(CAMPAIGN_ID);
    expect(preview.offerLadder.recommendedOfferId).toBe('get_established');
  });

  it('cleans legacy operator-voice jargon in printed brief lines', async () => {
    mockLoadBriefSpine.mockResolvedValue({
      spine: {
        pains: [
          {
            business_consequence:
              'The website link on your Google profile leads to a dead end — ensonmarket.com has no HTTPS and returns no content.',
            severity: 'high',
            visibility: 'client_safe',
          },
        ],
        capability_fits: [
          {
            capability: 'directory_listing',
            why_it_fits: 'A seeded directory listing gives the lobster counter a category-driven home the GBP lacks.',
            confidence: 'medium',
            visibility: 'client_safe',
          },
        ],
        benefits: [],
      },
      source: 'persisted',
      stale: false,
    });

    const payload = await PostalPacketService.getInstance().generate(CAMPAIGN_ID);
    expect(payload.brief!.pains[0].consequence).toContain("doesn't load");
    expect(payload.brief!.pains[0].consequence).not.toContain('HTTPS');
    expect(payload.brief!.capabilityFits[0].capability).toBe('A listing in the directory');
    expect(payload.brief!.capabilityFits[0].whyItFits).toContain('Google listing');
    expect(payload.brief!.capabilityFits[0].whyItFits).not.toContain('GBP');
  });

  it('still builds when demand and brief are absent', async () => {
    mockSignalsFindMany.mockResolvedValue([]);
    mockLoadBriefSpine.mockResolvedValue(null);

    const payload = await PostalPacketService.getInstance().generate(CAMPAIGN_ID);
    expect(payload.demand).toBeNull();
    expect(payload.brief).toBeNull();
    expect(payload.headline).toBe(mailerPayload.headline);
  });

  it('preview returns sections without touching the mailer', async () => {
    const sections = await PostalPacketService.getInstance().preview(CAMPAIGN_ID);
    expect(mockMailerGenerate).not.toHaveBeenCalled();
    expect(sections.demand!.queryCount).toBe(2);
    expect(sections.brief!.pains).toHaveLength(1);
  });
});
