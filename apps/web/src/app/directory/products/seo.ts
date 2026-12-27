import { platformOrigin } from '@/lib/storefront-routing';

export interface DirectoryProductItem {
  id: string;
  name: string;
  brand?: string | null;
  description?: string | null;
  priceCents: number;
  salePriceCents?: number | null;
  currency?: string;
  imageUrl?: string | null;
  availability?: string;
  inStock?: boolean;
  productSlug?: string | null;
  tenantId: string;
  businessName: string;
  storeSlug?: string | null;
  city?: string | null;
  state?: string | null;
  primaryCategory?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  /** Shelf Boost placement — renders the Promoted chip on public surfaces. */
  boosted?: boolean;
}

export interface DirectoryProductsFilterParams {
  q?: string;
  category?: string;
  city?: string;
  state?: string;
  inStock?: string;
  sort?: string;
  page?: string;
}

export function buildDirectoryProductsSeo(filters: DirectoryProductsFilterParams) {
  const parts: string[] = [];
  if (filters.q) parts.push(`"${filters.q}"`);
  if (filters.category) parts.push(filters.category);
  if (filters.city) parts.push(`in ${filters.city}`);

  const title = parts.length > 0
    ? `${parts.join(' ')} — Local Products on the Map`
    : 'Local Products on the Map — Browse Nearby Store Inventory';

  const description = parts.length > 0
    ? `Browse in-stock ${parts.join(' ')} from independent local retailers near you. Real shelf inventory synced from store POS systems for local pickup.`
    : 'Search and filter real products stocked on local retail shelves near you. Synced from Clover POS and store catalogs—find in-stock items on the map and pick up at the counter.';

  const canonicalUrl = `${platformOrigin()}/directory/products`;

  return { title, description, canonicalUrl };
}

export function buildProductsItemListJsonLd(products: DirectoryProductItem[], baseOrigin = platformOrigin()) {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'Local Retail Products',
    numberOfItems: products.length,
    itemListElement: products.slice(0, 24).map((product, index) => {
      const effectiveCents =
        product.salePriceCents != null && product.salePriceCents > 0
          ? product.salePriceCents
          : product.priceCents;
      return {
        '@type': 'ListItem',
        position: index + 1,
        url: `${baseOrigin}/products/${product.id}`,
        name: product.name,
        item: {
          '@type': 'Product',
          name: product.name,
          ...(product.brand ? { brand: { '@type': 'Brand', name: product.brand } } : {}),
          ...(product.imageUrl ? { image: product.imageUrl } : {}),
          offers: {
            '@type': 'Offer',
            price: ((effectiveCents || 0) / 100).toFixed(2),
            priceCurrency: (product.currency || 'USD').trim() || 'USD',
            availability: product.inStock
              ? 'https://schema.org/InStock'
              : 'https://schema.org/OutOfStock',
            seller: {
              '@type': 'LocalBusiness',
              name: product.businessName,
            },
          },
        },
      };
    }),
  };
}
