import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockQueryRaw, mockClaimKitMeta, mockReportKitMeta } = vi.hoisted(() => ({
  mockQueryRaw: vi.fn(),
  mockClaimKitMeta: vi.fn(),
  mockReportKitMeta: vi.fn(),
}));

vi.mock('../../../prisma', () => ({
  prisma: { $queryRaw: mockQueryRaw },
}));

vi.mock('../../ClaimInviteQrKitService', () => ({
  getClaimInviteKitMeta: mockClaimKitMeta,
}));

vi.mock('../../intelligence/SeedReportDeliveryService', () => ({
  default: { getReportKitMeta: mockReportKitMeta },
}));

import { getCampaignSeedArtifacts } from '../seed-artifacts';

const CAMPAIGN_ID = 'mcamp-3lw69y9y';
const SEED_ID = 'dps-PUU5-vwah6yea';

// The service issues two raw queries: the campaign→seed link lookup
// (directory_seed_campaign_links, inside resolveCampaignSeedId) then the
// seed+listing row (directory_presence_seeds). Route by SQL content.
function queueRaw(linkRows: unknown[] | null, seedRows: unknown[] | null) {
  mockQueryRaw.mockImplementation((strings: TemplateStringsArray) => {
    const sql = Array.from(strings).join('?');
    if (sql.includes('directory_seed_campaign_links')) {
      return Promise.resolve(linkRows ?? [{ seed_id: SEED_ID }]);
    }
    if (sql.includes('directory_presence_seeds')) {
      return Promise.resolve(
        seedRows ?? [{ status: 'published', business_name: 'Enson Mart', slug: 'enson-mart' }],
      );
    }
    return Promise.resolve([]);
  });
}

const claimKitMeta = {
  seedId: SEED_ID,
  token: 'TOK1',
  shortCode: 'SHORT1',
  qrUrl: 'https://app.example.com/q/SHORT1',
  qrUrlWalkin: 'https://app.example.com/qw/SHORT1',
  qrUrlSocial: 'https://app.example.com/qs/SHORT1',
  qrUrlEmail: 'https://app.example.com/qe/SHORT1',
  claimUrl: 'https://app.example.com/place/claim/TOK1',
  shortClaimUrl: 'https://app.example.com/c/SHORT1',
  businessName: 'Enson Mart',
  addressLines: [],
  expiresAt: new Date('2027-01-15'),
};

const reportKitMeta = {
  seedId: SEED_ID,
  reportVersion: 3,
  reportStatus: 'published',
  token: 'TOK1',
  shortCode: 'SHORT1',
  qrUrlPhone: 'https://app.example.com/rp/SHORT1',
  qrUrlEmail: 'https://app.example.com/re/SHORT1',
  qrUrlSocial: 'https://app.example.com/rs/SHORT1',
  qrUrlInPerson: 'https://app.example.com/r/SHORT1',
  qrUrlText: 'https://app.example.com/rt/SHORT1',
  reportPreviewUrl: 'https://app.example.com/seed-report/dps-PUU5-vwah6yea',
  claimUrl: 'https://app.example.com/place/claim/TOK1',
  businessName: 'Enson Mart',
  expiresAt: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  queueRaw(null, null);
  mockClaimKitMeta.mockResolvedValue(claimKitMeta);
  mockReportKitMeta.mockResolvedValue(reportKitMeta);
});

describe('getCampaignSeedArtifacts', () => {
  it('returns null when no seed is linked to the campaign', async () => {
    queueRaw([], null);
    expect(await getCampaignSeedArtifacts(CAMPAIGN_ID)).toBeNull();
    expect(mockClaimKitMeta).not.toHaveBeenCalled();
  });

  it('assembles seed info + both kits with all variants/channels', async () => {
    const summary = (await getCampaignSeedArtifacts(CAMPAIGN_ID))!;
    expect(summary.seedId).toBe(SEED_ID);
    expect(summary.businessName).toBe('Enson Mart');
    expect(summary.placeSlug).toBe('enson-mart');
    expect(summary.claimKit!.claimUrl).toContain('/place/claim/TOK1');
    expect(summary.claimKit!.variants).toHaveLength(4);
    expect(summary.claimKit!.variants.map((v) => v.variant)).toEqual([
      'mail',
      'walkin',
      'social',
      'email',
    ]);
    expect(summary.claimKit!.expiresAt).toBe('2027-01-15T00:00:00.000Z');
    expect(summary.reportKit!.reportVersion).toBe(3);
    expect(summary.reportKit!.channels).toHaveLength(5);
    expect(summary.reportKit!.channels.map((c) => c.channel)).toEqual([
      'in_person',
      'phone',
      'email',
      'social',
      'text',
    ]);
  });

  it('degrades each kit independently when its gate fails', async () => {
    mockClaimKitMeta.mockResolvedValue(null);
    mockReportKitMeta.mockRejectedValue(new Error('no_published_report'));

    const summary = (await getCampaignSeedArtifacts(CAMPAIGN_ID))!;
    expect(summary.claimKit).toBeNull();
    expect(summary.reportKit).toBeNull();
    expect(summary.businessName).toBe('Enson Mart');
  });

  it('returns null when the linked seed row is gone', async () => {
    queueRaw(null, []);
    expect(await getCampaignSeedArtifacts(CAMPAIGN_ID)).toBeNull();
  });
});
