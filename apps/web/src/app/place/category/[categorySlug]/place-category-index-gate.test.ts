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
