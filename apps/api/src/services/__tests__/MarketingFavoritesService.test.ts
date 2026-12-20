import { describe, it, expect, vi, beforeEach } from 'vitest';

// ─── Hoisted mocks ────────────────────────────────────────────────────────
// Prisma is mocked at the model level — mkt_favorites carries the shared
// shortlist rows; directory_presence_seeds + mkt_campaigns_list are mocked
// for live entity resolution (labels, missing flags, cross-links).

const { mockFavorites, mockSeeds, mockCampaigns } = vi.hoisted(() => ({
  mockFavorites: {
    findMany: vi.fn(),
    findUnique: vi.fn(),
    upsert: vi.fn(),
    deleteMany: vi.fn(),
  },
  mockSeeds: {
    findUnique: vi.fn(),
    findMany: vi.fn(),
  },
  mockCampaigns: {
    findUnique: vi.fn(),
    findMany: vi.fn(),
  },
}));

vi.mock('../../prisma', () => ({
  prisma: {
    mkt_favorites: mockFavorites,
    directory_presence_seeds: mockSeeds,
    mkt_campaigns_list: mockCampaigns,
  },
}));

vi.mock('../../logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() },
}));

import MarketingFavoritesService from '../MarketingFavoritesService';
import { NotFoundError, ValidationError } from '../../middleware/errorHandler';

const SEED_ROW = {
  id: 'seed-1',
  category: 'plumber',
  city: 'Austin',
  state: 'TX',
  status: 'new',
  tenant_id: null,
  directory_listings_list: { business_name: 'Ace Plumbing', slug: 'ace-plumbing' },
};

const CAMPAIGN_ROW = {
  id: 'cmp-1',
  title: 'Ace Plumbing outreach',
  business_name: 'Ace Plumbing',
  stage: 'created',
  scope: 'business',
  display_id: 'CMP-001',
  campaign_category: 'plumber',
  city: 'Austin',
  state: 'TX',
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('list', () => {
  it('resolves live labels + meta for seeds and campaigns', async () => {
    mockFavorites.findMany.mockResolvedValue([
      { id: 'fav-1', entity_type: 'seed', entity_id: 'seed-1', label: 'stale label', created_by: 'op-1', created_at: new Date('2026-01-02') },
      { id: 'fav-2', entity_type: 'campaign', entity_id: 'cmp-1', label: null, created_by: 'op-1', created_at: new Date('2026-01-01') },
    ]);
    mockSeeds.findMany.mockResolvedValue([SEED_ROW]);
    mockCampaigns.findMany.mockResolvedValue([CAMPAIGN_ROW]);

    const rows = await MarketingFavoritesService.list();

    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      id: 'fav-1',
      entity_type: 'seed',
      entity_id: 'seed-1',
      label: 'Ace Plumbing',
      missing: false,
      meta: { status: 'new', category: 'plumber', city: 'Austin', state: 'TX' },
    });
    expect(rows[1]).toMatchObject({
      entity_type: 'campaign',
      label: 'Ace Plumbing outreach',
      missing: false,
      meta: { stage: 'created', scope: 'business', display_id: 'CMP-001' },
    });
  });

  it('flags deleted entities as missing and falls back to the stored label', async () => {
    mockFavorites.findMany.mockResolvedValue([
      { id: 'fav-1', entity_type: 'seed', entity_id: 'seed-gone', label: 'Old Seed', created_by: null, created_at: new Date() },
    ]);
    mockSeeds.findMany.mockResolvedValue([]);
    mockCampaigns.findMany.mockResolvedValue([]);

    const rows = await MarketingFavoritesService.list();

    expect(rows[0]).toMatchObject({ label: 'Old Seed', missing: true, meta: null });
  });

  it('skips the entity lookups entirely when nothing is starred', async () => {
    mockFavorites.findMany.mockResolvedValue([]);
    const rows = await MarketingFavoritesService.list();
    expect(rows).toEqual([]);
    expect(mockSeeds.findMany).not.toHaveBeenCalled();
    expect(mockCampaigns.findMany).not.toHaveBeenCalled();
  });
});

describe('add', () => {
  it('upserts a seed favorite with a snapshot label', async () => {
    mockSeeds.findUnique.mockResolvedValue(SEED_ROW);
    mockFavorites.upsert.mockResolvedValue({ id: 'fav-1', entity_type: 'seed', entity_id: 'seed-1' });

    const result = await MarketingFavoritesService.add('seed', 'seed-1', 'op-1');

    expect(result.entity_id).toBe('seed-1');
    expect(mockFavorites.upsert).toHaveBeenCalledWith({
      where: { entity_type_entity_id: { entity_type: 'seed', entity_id: 'seed-1' } },
      create: { entity_type: 'seed', entity_id: 'seed-1', label: 'Ace Plumbing', created_by: 'op-1' },
      update: { label: 'Ace Plumbing' },
    });
  });

  it('accepts business-scope campaigns', async () => {
    mockCampaigns.findUnique.mockResolvedValue(CAMPAIGN_ROW);
    mockFavorites.upsert.mockResolvedValue({ id: 'fav-2' });

    await expect(MarketingFavoritesService.add('campaign', 'cmp-1', 'op-1')).resolves.toMatchObject({ id: 'fav-2' });
  });

  it('rejects non-business campaigns', async () => {
    mockCampaigns.findUnique.mockResolvedValue({ ...CAMPAIGN_ROW, scope: 'category' });
    await expect(MarketingFavoritesService.add('campaign', 'cmp-1', 'op-1')).rejects.toBeInstanceOf(ValidationError);
    expect(mockFavorites.upsert).not.toHaveBeenCalled();
  });

  it('404s when the entity does not exist', async () => {
    mockSeeds.findUnique.mockResolvedValue(null);
    await expect(MarketingFavoritesService.add('seed', 'seed-gone')).rejects.toBeInstanceOf(NotFoundError);
    mockCampaigns.findUnique.mockResolvedValue(null);
    await expect(MarketingFavoritesService.add('campaign', 'cmp-gone')).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('remove', () => {
  it('deletes by composite key and reports the count', async () => {
    mockFavorites.deleteMany.mockResolvedValue({ count: 1 });
    const result = await MarketingFavoritesService.remove('campaign', 'cmp-1');
    expect(result).toEqual({ removed: 1 });
    expect(mockFavorites.deleteMany).toHaveBeenCalledWith({
      where: { entity_type: 'campaign', entity_id: 'cmp-1' },
    });
  });
});

describe('detail', () => {
  it('returns the seed entity plus its linked campaigns', async () => {
    mockFavorites.findUnique.mockResolvedValue({ id: 'fav-1', entity_type: 'seed', entity_id: 'seed-1', label: 'Ace Plumbing' });
    mockSeeds.findUnique.mockResolvedValue({
      ...SEED_ROW,
      outreach_state: 'contacted',
      contact_status: 'verified',
      claimed_at: null,
      directory_listings_list: { business_name: 'Ace Plumbing', slug: 'ace-plumbing', phone: '555-0100', website: 'https://ace.example' },
      directory_seed_campaign_links: [{ mkt_campaigns_list: CAMPAIGN_ROW }],
    });

    const detail = await MarketingFavoritesService.detail('seed', 'seed-1');

    expect(detail.favorite.id).toBe('fav-1');
    expect(detail.entity).toMatchObject({ kind: 'seed', id: 'seed-1', label: 'Ace Plumbing', phone: '555-0100' });
    expect(detail.related.campaigns).toHaveLength(1);
    expect(detail.related.campaigns[0].id).toBe('cmp-1');
    expect(detail.related.seeds).toEqual([]);
  });

  it('returns the campaign entity plus its linked seeds', async () => {
    mockFavorites.findUnique.mockResolvedValue({ id: 'fav-2', entity_type: 'campaign', entity_id: 'cmp-1' });
    mockCampaigns.findUnique.mockResolvedValue({
      ...CAMPAIGN_ROW,
      category: 'plumber',
      business_prospect_id: null,
      tenant_id: null,
      directory_seed_campaign_links: [{ directory_presence_seeds: SEED_ROW }],
    });

    const detail = await MarketingFavoritesService.detail('campaign', 'cmp-1');

    expect(detail.entity).toMatchObject({ kind: 'campaign', id: 'cmp-1', label: 'Ace Plumbing outreach', stage: 'created' });
    expect(detail.related.seeds).toHaveLength(1);
    expect(detail.related.seeds[0]).toMatchObject({ id: 'seed-1', business_name: 'Ace Plumbing' });
    expect(detail.related.campaigns).toEqual([]);
  });

  it('404s when the entity is gone even if the favorite row remains', async () => {
    mockFavorites.findUnique.mockResolvedValue({ id: 'fav-1', entity_type: 'seed', entity_id: 'seed-gone', label: 'Old Seed' });
    mockSeeds.findUnique.mockResolvedValue(null);
    await expect(MarketingFavoritesService.detail('seed', 'seed-gone')).rejects.toBeInstanceOf(NotFoundError);
  });
});
