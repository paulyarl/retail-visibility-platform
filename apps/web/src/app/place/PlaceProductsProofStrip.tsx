import Link from 'next/link';
import { ArrowRight, MapPin, Package, Store } from 'lucide-react';
import type { DirectoryProductItem } from '@/app/directory/products/seo';

function formatPrice(cents: number, currency = 'USD'): string {
  const amount = (cents || 0) / 100;
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency.trim() || 'USD',
    }).format(amount);
  } catch {
    return `$${amount.toFixed(2)}`;
  }
}

/**
 * Server-rendered proof strip for the /place home: real products already
 * projected onto the directory map by claimed, published stores. Prospective
 * merchants scrolling the seed catalog see the capability live — not just a
 * promise — with a path into /directory/products. Renders nothing when the
 * shelf is empty or unreachable, so the page degrades cleanly.
 */
export default function PlaceProductsProofStrip({
  products,
  categoryName,
  locationName,
  browseHref = '/directory/products',
}: {
  products: DirectoryProductItem[];
  /** When set, the strip reads as the category-scoped variant. */
  categoryName?: string;
  /** When set, the strip reads as the market-scoped (city) variant. */
  locationName?: string;
  /** Where the strip-level "browse all" action lands. */
  browseHref?: string;
}) {
  if (!products || products.length === 0) return null;

  const heading = categoryName
    ? `Real ${categoryName} inventory, already projecting`
    : locationName
      ? `Real inventory on ${locationName} shelves, already projecting`
      : 'Real shelf inventory, already projecting';
  const subcopy = categoryName
    ? `These ${categoryName.toLowerCase()} products are live on VisibleShelf's public directory map right now, synced from the stores' POS and catalogs. Claim your listing free — the 5 product slots that come with it put your items on this map, and connecting your inventory syncs the whole shelf — and on Google Maps, Search, and Shopping.`
    : locationName
      ? `These products from ${locationName} stores are live on VisibleShelf's public directory map right now, synced from the stores' POS and catalogs. Claim your listing free — the 5 product slots that come with it put your items on this map, and connecting your inventory syncs the whole shelf — and on Google Maps, Search, and Shopping.`
      : "These products are live on VisibleShelf's public directory map right now, synced from the stores' POS and catalogs. Claim your listing free — the 5 product slots that come with it put your items on this map, and connecting your inventory syncs the whole shelf — and on Google Maps, Search, and Shopping.";
  const browseLabel = categoryName
    ? `Browse all ${categoryName.toLowerCase()} products`
    : locationName
      ? `Browse all products in ${locationName}`
      : 'Browse all products';

  return (
    <section
      className="bg-white dark:bg-neutral-900 border-y border-violet-100 dark:border-violet-900/50"
      aria-label="Products on the map"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <div className="flex items-end justify-between gap-4 mb-6">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-violet-600 dark:text-violet-400 mb-2">
              <MapPin className="w-3.5 h-3.5" />
              Products on the map — literally
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-neutral-900 dark:text-neutral-100">
              {heading}
            </h2>
            <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-1 max-w-2xl">
              {subcopy}
            </p>
          </div>
          <Link
            href={browseHref}
            className="hidden sm:inline-flex items-center gap-1.5 text-sm font-medium text-violet-600 hover:text-violet-700 dark:text-violet-400 dark:hover:text-violet-300 whitespace-nowrap"
          >
            {browseLabel}
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
          {products.slice(0, 8).map((product) => {
            const effectiveCents =
              product.salePriceCents != null && product.salePriceCents > 0
                ? product.salePriceCents
                : product.priceCents;
            return (
              <div
                key={product.id}
                className="bg-neutral-50 dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 overflow-hidden hover:shadow-md hover:border-violet-300 dark:hover:border-violet-600 transition-shadow"
              >
                <Link
                  href={`/products/${product.id}${product.boosted ? '?ref=boost' : ''}`}
                  className="block aspect-[4/3] bg-neutral-100 dark:bg-neutral-700 relative overflow-hidden"
                >
                  {product.imageUrl ? (
                    <img
                      src={product.imageUrl}
                      alt={product.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-neutral-400">
                      <Package className="w-7 h-7" />
                    </div>
                  )}
                  {product.inStock && (
                    <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-600 text-white">
                      In stock
                    </span>
                  )}
                  {product.boosted && (
                    <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-slate-700/90 text-white">
                      Promoted
                    </span>
                  )}
                </Link>
                <div className="p-3">
                  <Link
                    href={`/products/${product.id}`}
                    className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 hover:text-violet-600 dark:hover:text-violet-400 line-clamp-2 block"
                  >
                    {product.name}
                  </Link>
                  <p className="text-sm font-bold text-neutral-900 dark:text-neutral-100 mt-1">
                    {formatPrice(effectiveCents, product.currency)}
                  </p>
                  {(() => {
                    const storeHref = product.storeSlug
                      ? `/directory/${product.storeSlug}`
                      : `/tenant/${product.tenantId}`;
                    return (
                      <Link
                        href={storeHref}
                        className="text-xs text-neutral-500 dark:text-neutral-400 mt-1.5 flex items-center gap-1 hover:text-violet-600 dark:hover:text-violet-400"
                        title={`Visit ${product.businessName}`}
                      >
                        <Store className="w-3 h-3 flex-shrink-0" />
                        <span className="truncate">
                          {product.businessName}
                          {product.city ? ` · ${product.city}` : ''}
                        </span>
                      </Link>
                    );
                  })()}
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-5 sm:hidden">
          <Link
            href={browseHref}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-violet-600 hover:text-violet-700 dark:text-violet-400"
          >
            {browseLabel}
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>
    </section>
  );
}
