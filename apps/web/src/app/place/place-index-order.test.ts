/**
 * /place home composition — band order is the contract. Regression: the
 * national coverage band rendered above the header, so the page read as copy
 * first and the "Places Directory" title second. The header must lead, the
 * national narrative must follow as page copy, and the counts the header
 * carries come from the server-side category read.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Children, Suspense, type ReactElement, type ReactNode } from 'react';

vi.mock('@/services/PlacesBrowsePublicService', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    default: {
      getLocationEnrichment: vi.fn(),
      getNationalCategoryRoster: vi.fn(),
      getCategories: vi.fn(),
      getAllPlacesResult: vi.fn(),
    },
  };
});

import placesBrowsePublicService from '@/services/PlacesBrowsePublicService';
import { PoweredByFooter } from '@/components/PoweredByFooter';
import PlacesIndexPage from './page';
import PlacesIndexHero from './PlacesIndexHero';
import PlaceNationalPanel from './PlaceNationalPanel';
import PlacesIndexDirectory from './PlacesIndexDirectory';

const nationalPacket = {
  market: { city: '__all__', state: '__all__', locationName: 'United States' },
  effective: { description: 'National coverage copy.' },
  bodyCopy: 'VisibleShelf tracks local businesses across the country.',
  topCategories: [],
  context: null,
} as any;

const shelf = {
  categories: [
    {
      category: 'Grocery Store',
      slug: 'grocery-store',
      placeCount: 2,
      cities: [{ city: 'Indianapolis', state: 'IN', placeCount: 2 }],
    },
  ],
  totalPlaces: 10,
} as any;

async function pageChildren() {
  const page = (await PlacesIndexPage()) as ReactElement<{ children: ReactNode }>;
  return Children.toArray(page.props.children) as ReactElement<any>[];
}

beforeEach(() => {
  vi.mocked(placesBrowsePublicService.getLocationEnrichment).mockResolvedValue(nationalPacket);
  vi.mocked(placesBrowsePublicService.getNationalCategoryRoster).mockResolvedValue([]);
  vi.mocked(placesBrowsePublicService.getCategories).mockResolvedValue(shelf);
  vi.mocked(placesBrowsePublicService.getAllPlacesResult).mockResolvedValue({
    places: [
      { id: 'place-1', businessName: 'Baraka', slug: 'baraka', city: 'Indianapolis', state: 'IN' },
    ] as any,
    total: 1,
  });
});

describe('/place home band order', () => {
  it('leads with the header, then the national coverage band', async () => {
    const children = await pageChildren();
    const types = children.map((child) => child.type);

    expect(types[0]).toBe(PlacesIndexHero);
    expect(types.indexOf(PlaceNationalPanel)).toBeGreaterThan(types.indexOf(PlacesIndexHero));
  });

  it('feeds unique listing coverage, not category-association counts, into the header', async () => {
    const children = await pageChildren();
    const hero = children.find((child) => child.type === PlacesIndexHero);

    expect(hero?.props.totalPlaces).toBe(1);
    expect(hero?.props.categoryCount).toBe(1);
    expect(hero?.props.title).toBe('Local Businesses in Indianapolis, IN');
    expect(hero?.props.description).toContain('1 local business in Indianapolis, IN');
  });

  it('passes the shelf to the grid so it renders without a client fetch', async () => {
    const children = await pageChildren();
    const boundary = children.find((child) => child.type === Suspense);

    expect(boundary?.props.children.props.initialCategories).toEqual(shelf.categories);
  });

  it('omits the national band when no national packet exists', async () => {
    vi.mocked(placesBrowsePublicService.getLocationEnrichment).mockResolvedValue(null);
    const children = await pageChildren();

    expect(children.map((child) => child.type)).not.toContain(PlaceNationalPanel);
    expect(children[0].type).toBe(PlacesIndexHero);
  });

  it('renders the server crawl index after the client grid (spec §4.4.2)', async () => {
    const children = await pageChildren();
    const types = children.map((child) => child.type);
    const index = children.find((child) => child.type === PlacesIndexDirectory);

    expect(types.indexOf(PlacesIndexDirectory)).toBeGreaterThan(types.indexOf(Suspense));
    expect(index?.props.places).toHaveLength(1);
    expect(index?.props.cities).toEqual([
      { label: 'Indianapolis, IN', href: '/place/city/indianapolis-in' },
    ]);
  });

  it('closes the page with the platform footer, after the crawl index', async () => {
    // Regression: the footer used to live inside PlacesIndexClient, so it
    // rendered above the server crawl index — "Browse every place" sat below
    // the footer. The page owns it now and renders it last.
    const children = await pageChildren();
    const types = children.map((child) => child.type);

    expect(types[types.length - 1]).toBe(PoweredByFooter);
    expect(types.indexOf(PoweredByFooter)).toBeGreaterThan(
      types.indexOf(PlacesIndexDirectory),
    );
  });
});
