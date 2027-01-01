/**
 * /place/category/{slug}?city=X metadata — thin-market index gate
 * (SHELF_TRAFFIC_GROWTH_SPEC P2).
 *
 * A city-scoped shelf below 3 listings stays live for shoppers but noindexes —
 * same floor as /place/city/{slug} (`total >= 3`). The national shelf has no
 * gate: it's the vocabulary anchor.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockGetCategoryEnrichment, mockGetPlacesByCategory } = vi.hoisted(() => ({
  mockGetCategoryEnrichment: vi.fn(),
  mockGetPlacesByCategory: vi.fn(),
}));

vi.mock('@/services/PlacesBrowsePublicService', () => ({
  default: {
    getCategoryEnrichment: mockGetCategoryEnrichment,
    getPlacesByCategory: mockGetPlacesByCategory,
  },
}));

import { generateMetadata } from './page';

const params = Promise.resolve({ categorySlug: 'burmese-grocery-store' });
const scopedParams = Promise.resolve({ city: 'Indianapolis', state: 'IN' });
const nationalParams = Promise.resolve({});

describe('category metadata index gate', () => {
  beforeEach(() => {
    mockGetCategoryEnrichment.mockReset().mockResolvedValue(null);
    mockGetPlacesByCategory.mockReset();
  });

  it('noindexes a thin city-scoped shelf', async () => {
    mockGetPlacesByCategory.mockResolvedValue({ categorySlug: 'burmese-grocery-store', places: [{}, {}], count: 2 });

    const metadata = await generateMetadata({ params, searchParams: scopedParams });

    expect(metadata.robots).toEqual({ index: false, follow: true });
  });

  it('lets a filled-out scoped shelf index', async () => {
    mockGetPlacesByCategory.mockResolvedValue({ categorySlug: 'burmese-grocery-store', places: [{}, {}, {}], count: 3 });

    const metadata = await generateMetadata({ params, searchParams: scopedParams });

    expect(metadata.robots).toBeUndefined();
  });

  it('noindexes when the scoped fetch fails — thin is the honest default', async () => {
    mockGetPlacesByCategory.mockResolvedValue(null);

    const metadata = await generateMetadata({ params, searchParams: scopedParams });

    expect(metadata.robots).toEqual({ index: false, follow: true });
  });

  it('never gates the national shelf — and does not fetch for it', async () => {
    const metadata = await generateMetadata({ params, searchParams: nationalParams });

    expect(metadata.robots).toBeUndefined();
    expect(mockGetPlacesByCategory).not.toHaveBeenCalled();
  });
});

describe('whole-shelf canonical collapse', () => {
  const ORIGIN = 'https://visibleshelf.com';
  const scoped = { categorySlug: 'burmese-grocery-store', places: [{}, {}, {}], count: 3 };
  const national = { categorySlug: 'burmese-grocery-store', places: [{}, {}, {}, {}], count: 4 };

  beforeEach(() => {
    mockGetCategoryEnrichment.mockReset().mockResolvedValue(null);
    mockGetPlacesByCategory.mockReset();
  });

  it('canonicalizes to the national shelf when the market IS the shelf', async () => {
    // Every listing is in Indianapolis — the scoped page is the national page
    // verbatim, so it consolidates rather than competing as a duplicate.
    mockGetPlacesByCategory.mockImplementation((_slug: string, city?: string) =>
      Promise.resolve(city ? scoped : scoped),
    );

    const metadata = await generateMetadata({ params, searchParams: scopedParams });

    expect(metadata.alternates?.canonical).toBe(`${ORIGIN}/place/category/burmese-grocery-store`);
    expect(metadata.robots).toBeUndefined();
  });

  it('self-canonicalizes the parameterized URL on a strict subset', async () => {
    mockGetPlacesByCategory.mockImplementation((_slug: string, city?: string) =>
      Promise.resolve(city ? scoped : national),
    );

    const metadata = await generateMetadata({ params, searchParams: scopedParams });

    expect(metadata.alternates?.canonical).toBe(
      `${ORIGIN}/place/category/burmese-grocery-store?city=Indianapolis&state=IN`,
    );
  });

  it('keeps the self-canonical when the national count is unknown', async () => {
    mockGetPlacesByCategory.mockImplementation((_slug: string, city?: string) =>
      Promise.resolve(city ? scoped : null),
    );

    const metadata = await generateMetadata({ params, searchParams: scopedParams });

    expect(metadata.alternates?.canonical).toBe(
      `${ORIGIN}/place/category/burmese-grocery-store?city=Indianapolis&state=IN`,
    );
  });

  it('normalizes canonical params to the enrichment market spelling', async () => {
    mockGetPlacesByCategory.mockImplementation((_slug: string, city?: string) =>
      Promise.resolve(city ? scoped : national),
    );
    mockGetCategoryEnrichment.mockResolvedValue({
      market: { categoryName: 'Burmese Grocery Store', city: 'Indianapolis', state: 'IN' },
      effective: { metaTitle: 'Burmese Grocery Stores in Indianapolis', description: 'd', keywords: [] },
      overridden: { description: false, metaTitle: false, keywords: false },
      enrichedAt: '2026-12-01T00:00:00Z',
      bodyCopy: null,
      shopperGuide: null,
      faq: null,
      context: null,
    });

    const metadata = await generateMetadata({
      params,
      searchParams: Promise.resolve({ city: 'indianapolis', state: 'indiana' }),
    });

    expect(metadata.alternates?.canonical).toBe(
      `${ORIGIN}/place/category/burmese-grocery-store?city=Indianapolis&state=IN`,
    );
  });

  it('retries the packet without state when the pair misses', async () => {
    mockGetPlacesByCategory.mockImplementation((_slug: string, city?: string) =>
      Promise.resolve(city ? scoped : national),
    );
    const packet = {
      market: { categoryName: 'Burmese Grocery Store', city: 'Indianapolis', state: 'IN' },
      effective: { metaTitle: 't', description: 'd', keywords: [] },
      overridden: { description: false, metaTitle: false, keywords: false },
      enrichedAt: '2026-12-01T00:00:00Z',
      bodyCopy: null,
      shopperGuide: null,
      faq: null,
      context: null,
    };
    mockGetCategoryEnrichment
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(packet);

    const metadata = await generateMetadata({
      params,
      searchParams: Promise.resolve({ city: 'Indianapolis', state: 'OH' }),
    });

    expect(mockGetCategoryEnrichment).toHaveBeenNthCalledWith(1, 'burmese-grocery-store', 'Indianapolis', 'OH');
    expect(mockGetCategoryEnrichment).toHaveBeenNthCalledWith(2, 'burmese-grocery-store', 'Indianapolis');
    expect(metadata.alternates?.canonical).toBe(
      `${ORIGIN}/place/category/burmese-grocery-store?city=Indianapolis&state=IN`,
    );
  });
});
