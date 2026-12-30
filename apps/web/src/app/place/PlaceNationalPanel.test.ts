/**
 * PlaceNationalPanel — /place home national narrative band. Renders the
 * national location packet's intro, measured coverage stats, and top-market
 * links into the seed city shelves. Renders nothing when the packet carries
 * neither copy nor coverage (graceful-absent contract).
 */
import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import PlaceNationalPanel from './PlaceNationalPanel';
import { summarizePlaceCoverage } from './place-coverage';

const nationalEnrichment = {
  market: { city: '__all__', state: '__all__', locationName: 'United States' },
  effective: {
    metaTitle: 'Places Nationwide',
    description: 'Fallback description.',
    keywords: [],
    schemaTypeHint: null,
    secondaryCategories: [],
  },
  overridden: { description: false, metaTitle: false, keywords: false },
  enrichedAt: '2026-01-01T00:00:00Z',
  bodyCopy: 'VisibleShelf tracks local businesses across the country.',
  topCategories: [],
  shopperGuide: null,
  faq: null,
  areaBreakdown: null,
  context: {
    national_coverage: {
      totalStates: 3,
      totalCities: 12,
      totalListings: 340,
      states: [],
      topCities: [
        { city: 'Indianapolis', state: 'IN', listingCount: 42 },
        { city: 'Columbus', state: 'OH', listingCount: 30 },
      ],
    },
  },
} as any;

describe('PlaceNationalPanel', () => {
  it('renders the intro, coverage stats, and top-market shelf links', () => {
    const html = renderToStaticMarkup(
      createElement(PlaceNationalPanel, { enrichment: nationalEnrichment }),
    );

    expect(html).toContain('VisibleShelf tracks local businesses');
    expect(html).toContain('340 places listed');
    expect(html).toContain('12 markets');
    expect(html).toContain('3 states covered');
    // Top markets link into the seed city shelves (canonical {city}-{state}).
    expect(html).toContain('/place/city/indianapolis-in');
    expect(html).toContain('/place/city/columbus-oh');
  });

  it('overrides packet copy, stats, and market ordering with live coverage', () => {
    const enrichment = {
      ...nationalEnrichment,
      context: {
        national_coverage: {
          totalStates: 3,
          totalCities: 12,
          totalListings: 340,
          topCities: [
            { city: 'Indianapolis', state: 'IN', listingCount: 1 },
            { city: 'Columbus', state: 'OH', listingCount: 30 },
            { city: 'Ghostburg', state: 'IN', listingCount: 9 },
          ],
        },
      },
    } as any;
    const liveCoverage = summarizePlaceCoverage([
      ...Array.from({ length: 46 }, (_, index) => ({
        id: `indy-${index}`,
        businessName: `Indy ${index}`,
        slug: `indy-${index}`,
        city: 'Indianapolis',
        state: 'IN',
      })),
      {
        id: 'columbus-1',
        businessName: 'Columbus',
        slug: 'columbus-1',
        city: 'Columbus',
        state: 'OH',
      },
    ] as any, 2);
    const html = renderToStaticMarkup(
      createElement(PlaceNationalPanel, { enrichment, liveCoverage }),
    );

    expect(html).toContain('47 places listed');
    expect(html).toContain('2 markets');
    expect(html).toContain('2 states covered');
    expect(html).toContain('47 local businesses across 2 markets in 2 states');
    expect(html).not.toContain('VisibleShelf tracks local businesses across the country.');
    // Indianapolis sorts first on the live count, not the stale packet order.
    expect(html.indexOf('/place/city/indianapolis-in')).toBeLessThan(
      html.indexOf('/place/city/columbus-oh'),
    );
    expect(html).toContain('46');
    // Embrace and extend: a packet-stamped market the live shelf doesn't
    // carry still renders — the union never hides a stamped entry.
    expect(html).toContain('Ghostburg');
  });

  it('keeps a live category the stamped packet list forgot (smoke-shop regression)', async () => {
    // Packet leads (operator flip) but its stamped topCategories predates the
    // smoke-shop shelf — under the old replace contract the category would
    // drop off the band entirely.
    const enrichment = {
      ...nationalEnrichment,
      context: {
        panel_copy_mode: 'packet',
        national_coverage: {
          totalStates: 3,
          totalCities: 12,
          totalListings: 340,
          topCities: [{ city: 'Indianapolis', state: 'IN', listingCount: 42 }],
          topCategories: [{ category: 'African Grocery', listingCount: 37 }],
        },
      },
    } as any;
    const liveCoverage = summarizePlaceCoverage(
      [
        { id: 's1', businessName: 'S1', slug: 's1', city: 'Indianapolis', state: 'IN', category: 'Smoke Shop', categorySlug: 'smoke-shop' },
        { id: 's2', businessName: 'S2', slug: 's2', city: 'Lansing', state: 'MI', category: 'Smoke Shop', categorySlug: 'smoke-shop' },
        { id: 'a1', businessName: 'A1', slug: 'a1', city: 'Indianapolis', state: 'IN', category: 'African Grocery', categorySlug: 'african-grocery' },
      ] as any,
      3,
    );
    const html = renderToStaticMarkup(
      createElement(PlaceNationalPanel, { enrichment, liveCoverage }),
    );

    // Smoke Shop survives the packet lead — union chips, live count first.
    expect(html).toContain('Smoke Shop');
    expect(html).toContain('/place/category/smoke-shop');
    expect(html.indexOf('smoke-shop')).toBeLessThan(html.indexOf('african-grocery'));
    // Packet prose still leads — merge only touches the shelf chips.
    expect(html).toContain('VisibleShelf tracks local businesses across the country.');
  });

  it('lets the packet lead when panel_copy_mode is packet', () => {
    const enrichment = {
      ...nationalEnrichment,
      context: {
        ...nationalEnrichment.context,
        panel_copy_mode: 'packet',
      },
    } as any;
    const liveCoverage = summarizePlaceCoverage([
      {
        id: 'indy-1',
        businessName: 'Indy',
        slug: 'indy-1',
        city: 'Indianapolis',
        state: 'IN',
      },
    ] as any, 1);
    const html = renderToStaticMarkup(
      createElement(PlaceNationalPanel, { enrichment, liveCoverage }),
    );

    // Packet prose + measured coverage lead; live single-market framing is masked.
    expect(html).toContain('VisibleShelf tracks local businesses across the country.');
    expect(html).toContain('National coverage');
    expect(html).toContain('340 places listed');
    expect(html).toContain('12 markets');
    expect(html).toContain('3 states covered');
    expect(html).not.toContain('Indiana coverage');
    expect(html).not.toContain('1 state covered');
  });

  it('renders leading categories from the packet fact layer as shelf links', () => {
    const enrichment = {
      ...nationalEnrichment,
      context: {
        national_coverage: {
          ...nationalEnrichment.context.national_coverage,
          topCategories: [
            { category: 'Smoke Shop', listingCount: 49 },
            { category: 'African Grocery', listingCount: 37 },
          ],
        },
      },
    } as any;
    const html = renderToStaticMarkup(
      createElement(PlaceNationalPanel, { enrichment }),
    );

    expect(html).toContain('Leading categories');
    expect(html).toContain('Smoke Shop');
    expect(html).toContain('49');
    expect(html).toContain('/place/category/smoke-shop');
    expect(html).toContain('/place/category/african-grocery');
    expect(html.indexOf('smoke-shop')).toBeLessThan(html.indexOf('african-grocery'));
  });

  it('renders leading categories from live coverage', () => {
    const liveCoverage = summarizePlaceCoverage(
      [
        { id: 's1', businessName: 'S1', slug: 's1', city: 'Indianapolis', state: 'IN', category: 'Smoke Shop', categorySlug: 'smoke-shop' },
        { id: 's2', businessName: 'S2', slug: 's2', city: 'Lansing', state: 'MI', category: 'Smoke Shop', categorySlug: 'smoke-shop' },
        { id: 'a1', businessName: 'A1', slug: 'a1', city: 'Indianapolis', state: 'IN', category: 'African Grocery', categorySlug: 'african-grocery' },
      ] as any,
      3,
    );
    const html = renderToStaticMarkup(
      createElement(PlaceNationalPanel, { enrichment: nationalEnrichment, liveCoverage }),
    );

    expect(html).toContain('Leading categories');
    expect(html).toContain('/place/category/smoke-shop');
    expect(html.indexOf('smoke-shop')).toBeLessThan(html.indexOf('african-grocery'));
  });

  it('uses live single-market copy and singular coverage labels', () => {
    const liveCoverage = summarizePlaceCoverage([
      {
        id: 'indy-1',
        businessName: 'Indy',
        slug: 'indy-1',
        city: 'Indianapolis',
        state: 'IN',
      },
    ] as any, 1);
    const html = renderToStaticMarkup(
      createElement(PlaceNationalPanel, { enrichment: nationalEnrichment, liveCoverage }),
    );

    expect(html).toContain('Indiana coverage');
    expect(html).toContain('1 place listed');
    expect(html).toContain('1 market');
    expect(html).toContain('1 state covered');
  });

  it('falls back to effective.description when bodyCopy is absent', () => {
    const html = renderToStaticMarkup(
      createElement(PlaceNationalPanel, {
        enrichment: { ...nationalEnrichment, bodyCopy: null },
      }),
    );
    expect(html).toContain('Fallback description.');
  });

  it('renders nothing when the packet carries no copy and no coverage', () => {
    const html = renderToStaticMarkup(
      createElement(PlaceNationalPanel, {
        enrichment: {
          ...nationalEnrichment,
          bodyCopy: null,
          effective: { ...nationalEnrichment.effective, description: '' },
          context: null,
        },
      }),
    );
    expect(html).toBe('');
  });
});
