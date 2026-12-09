import { describe, it, expect } from 'vitest';
import { buildDirectoryProductsSeo, buildProductsItemListJsonLd } from './seo';

describe('/directory/products SEO helpers', () => {
  it('builds dynamic title, description, and canonical URL for filtered queries', () => {
    const seo = buildDirectoryProductsSeo({
      q: 'cassava flour',
      city: 'Indianapolis',
    });

    expect(seo.title).toContain('"cassava flour"');
    expect(seo.title).toContain('in Indianapolis');
    expect(seo.description).toContain('cassava flour');
    expect(seo.canonicalUrl).toMatch(/\/directory\/products$/);
  });

  it('builds valid schema.org ItemList JSON-LD for product projections', () => {
    const jsonLd = buildProductsItemListJsonLd(
      [
        {
          id: 'item-1',
          name: 'Cassava Flour 2lb',
          brand: 'TropiWay',
          priceCents: 699,
          currency: 'USD',
          inStock: true,
          tenantId: 't1',
          businessName: 'Lagos Market',
        },
      ],
      'https://visibleshelf.com'
    );

    expect(jsonLd['@type']).toBe('ItemList');
    expect(jsonLd.numberOfItems).toBe(1);
    expect(jsonLd.itemListElement[0].url).toBe('https://visibleshelf.com/products/item-1');
    expect(jsonLd.itemListElement[0].item.offers.price).toBe('6.99');
    expect(jsonLd.itemListElement[0].item.offers.availability).toBe('https://schema.org/InStock');
  });
});
