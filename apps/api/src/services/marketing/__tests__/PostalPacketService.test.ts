import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockSignalsFindMany, mockMailerGenerate, mockLoadBriefSpine } = vi.hoisted(() => ({
  mockSignalsFindMany: vi.fn(),
  mockMailerGenerate: vi.fn(),
  mockLoadBriefSpine: vi.fn(),
}));

vi.mock('../../../prisma', () => ({
  prisma: {
    seo_query_signals: { findMany: mockSignalsFindMany },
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
      capability: 'Product catalog',
      why_it_fits: 'Searchers want the inventory.',
      confidence: 'high',
      visibility: 'client_safe',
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
    expect(block).toContain('5 visited');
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
    );
    expect(payload.headline).toBe(mailerPayload.headline);
    expect(payload.qrUrl).toBe(mailerPayload.qrUrl);
    expect(payload.filename).toBe(`packet-${CAMPAIGN_ID}-a5.pdf`);

    expect(payload.demand!.impressions28d).toBe(130);
    expect(payload.brief!.pains).toHaveLength(1);
    expect(payload.brief!.pains[0].consequence).toContain('shelf');
    expect(payload.brief!.capabilityFits).toHaveLength(1);
    expect(payload.brief!.capabilityFits[0].capability).toBe('Product catalog');
    expect(payload.brief!.benefits).toEqual(['Free page stays live', 'No card required']);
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
