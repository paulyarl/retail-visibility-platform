import { describe, it, expect } from 'vitest';
import { buildMapInfoWindowHtml } from './DirectoryMapGoogle';

describe('buildMapInfoWindowHtml', () => {
  it('renders projected products inside the map pin InfoWindow', () => {
    const html = buildMapInfoWindowHtml(
      {
        id: 't1',
        businessName: 'Lagos Market',
        slug: 'lagos-market',
        city: 'Indianapolis',
        state: 'IN',
        ratingAvg: 4.8,
        productCount: 12,
        products: [
          {
            id: 'p1',
            name: 'Cassava Flour 2lb',
            priceCents: 699,
            currency: 'USD',
            inStock: true,
          },
        ],
      },
      '/directory/lagos-market'
    );

    expect(html).toContain('On the shelf');
    expect(html).toContain('Cassava Flour 2lb');
    expect(html).toContain('$6.99');
    expect(html).toContain('In stock');
    expect(html).toContain('View Store');
  });

  it('escapes HTML in store and product names', () => {
    const html = buildMapInfoWindowHtml(
      {
        id: 't2',
        businessName: '<script>alert(1)</script>',
        slug: 'xss-store',
        ratingAvg: 0,
        productCount: 1,
        products: [
          {
            id: 'p2',
            name: '<img src=x onerror=alert(1)>',
            priceCents: 100,
          },
        ],
      },
      '/directory/xss-store'
    );

    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('renders the unclaimed seed callout when isUnclaimedSeed is true and no products exist', () => {
    const html = buildMapInfoWindowHtml(
      {
        id: 's1',
        businessName: 'Neighborhood Spice',
        slug: 'neighborhood-spice',
        ratingAvg: 0,
        productCount: 0,
        isUnclaimedSeed: true,
        claimUrl: '/place/neighborhood-spice',
      },
      '/place/neighborhood-spice'
    );

    expect(html).toContain('Unclaimed listing');
    expect(html).toContain('connect Clover POS or catalog to project products here');
    expect(html).toContain('Claim');
  });
});
