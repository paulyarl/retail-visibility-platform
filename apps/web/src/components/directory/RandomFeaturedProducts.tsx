'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Package, ExternalLink, Grid3x3, List, MapPin } from 'lucide-react';
import SmartProductCard from '@/components/products/SmartProductCard';
import { useRandomFeaturedProducts, useProductSingleton } from '@/providers/data/ProductSingleton';
import type { PublicProduct } from '@/providers/data/ProductSingleton';
import { distanceUtils } from '@/lib/utils';
import { usePlatformUrl } from '@/components/storefront/StorefrontUrlContext';

export default function RandomFeaturedProducts() {
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [isClient, setIsClient] = useState(false);
  const [userLocation, setUserLocation] = useState<{ lat: number, lng: number } | null>(null);

  // "Near you" is a real radius (~50 mi), not a closest-first sort of the
  // world. Geo denied/unavailable → the honest global feed.
  const NEARBY_RADIUS_KM = 80;
  const { products: nearbyProducts, loading, error, refetch } = useRandomFeaturedProducts(userLocation || undefined, 20, NEARBY_RADIUS_KM);
  // console.log(`RandomFeaturedProducts products:`, products);
  const { actions } = useProductSingleton();
  const platformUrl = usePlatformUrl();
  const [globalProducts, setGlobalProducts] = useState<PublicProduct[] | null>(null);

  // Get user location on component mount
  useEffect(() => {
    if (typeof window !== 'undefined' && 'geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          setUserLocation({
            lat: position.coords.latitude,
            lng: position.coords.longitude
          });
        },
        // Denied → keep no location; the global feed renders under an honest label.
        () => {}
      );
    }
  }, []);

  // Geo resolved but nothing within the radius — fall back once to the
  // global featured feed rather than an empty section.
  useEffect(() => {
    if (userLocation && !loading && !error && nearbyProducts.length === 0 && globalProducts === null) {
      actions.fetchRandomFeaturedProducts(undefined, 20)
        .then(setGlobalProducts)
        .catch(() => setGlobalProducts([]));
    }
  }, [userLocation, loading, error, nearbyProducts.length, globalProducts, actions]);

  const products = nearbyProducts.length > 0 ? nearbyProducts : (globalProducts ?? []);
  // !loading closes the flash window where userLocation has resolved but
  // nearbyProducts still holds the pre-geo unscoped fetch — those results
  // aren't nearby and must never wear the "near you" label.
  const showingNearby = !!userLocation && !loading && nearbyProducts.length > 0;
  const heading = showingNearby ? 'Products near you' : 'Featured products';
  const subheading = showingNearby
    ? 'Browse products local stores have chosen to feature.'
    : 'Featured products from stores across the platform.';

  // Handle client-side localStorage
  useEffect(() => {
    setIsClient(true);
    const savedView = localStorage.getItem('random-featured-view-mode');
    if (savedView && ['grid', 'list'].includes(savedView)) {
      setViewMode(savedView as 'grid' | 'list');
    }
  }, []);

  // Save view mode to localStorage when it changes
  const handleViewModeChange = (mode: 'grid' | 'list') => {
    setViewMode(mode);
    localStorage.setItem('random-featured-view-mode', mode);
  };

  let randomListPrice = null;
  let randomSalesPrice = null;
  // console.log(`RandomFeaturedProducts: randomListPrice: ${randomListPrice}, randomSalesPrice: ${randomSalesPrice}`);

  // Nearby returned empty and the global fallback is still in flight — keep
  // the loading state rather than flashing the empty state.
  const waitingOnFallback = !!userLocation && !loading && nearbyProducts.length === 0 && globalProducts === null;

  if (loading || waitingOnFallback) {
    return (
      <section className="py-12 bg-gray-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-8">
            <h2 className="text-3xl font-bold text-gray-900 mb-2">{heading}</h2>
            <p className="text-gray-600">{subheading}</p>
            <div className="flex items-center justify-center gap-2 mt-2">
              <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-600"></div>
              <p className="text-sm text-gray-500">
                {userLocation ? 'Finding nearby products...' : 'Getting your location...'}
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {[...Array(12)].map((_, i) => (
              <div key={i} className="bg-white rounded-lg shadow-sm overflow-hidden animate-pulse">
                <div className="aspect-square bg-gray-200"></div>
                <div className="p-4">
                  <div className="h-4 bg-gray-200 rounded mb-2"></div>
                  <div className="h-3 bg-gray-200 rounded w-3/4 mb-2"></div>
                  <div className="h-3 bg-gray-200 rounded w-1/2"></div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    );
  }

  if (error || products.length === 0) {
    return (
      <section className="py-12 bg-gray-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-8">
            <h2 className="text-3xl font-bold text-gray-900 mb-2">{heading}</h2>
            <p className="text-gray-600">{subheading}</p>
            <p className="text-sm text-gray-500 mt-1">
              {error || 'No featured products are available in your area yet'}
            </p>
          </div>
          <div className="bg-white rounded-lg shadow-sm p-8 text-center">
            <p className="text-gray-500">
              {error || 'No featured products are available right now.'}
            </p>
            <p className="text-sm text-gray-500 mt-2">
              {error ? 'Please try again later.' : 'Check back soon as more local stores add products.'}
            </p>
            {error && (
              <button
                onClick={() => refetch()}
                className="mt-4 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
              >
                Try Again
              </button>
            )}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="py-12 bg-gray-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="text-center mb-8">
          <h2 className="text-3xl font-bold text-gray-900 mb-2">{heading}</h2>
          <p className="text-gray-600">{subheading}</p>
          <div className="flex items-center justify-center gap-4 mt-2 text-sm text-gray-500">
            {showingNearby && (
              <span className="flex items-center gap-1">
                <MapPin className="w-4 h-4" />
                Location-aware recommendations
              </span>
            )}
            <span className="flex items-center gap-1">
              Updated automatically
            </span>
            <span className="text-xs">
              {products.length} products loaded
            </span>
          </div>
        </div>

        {/* Product type grouping */}
        {(() => {
          const productTypeOrder = ['physical', 'digital', 'service', 'hybrid'] as const;
          const productTypeLabels: Record<string, string> = {
            physical: 'Physical Products',
            digital: 'Digital Products',
            service: 'Service Products',
            hybrid: 'Hybrid Products',
          };
          const groupedProducts = productTypeOrder.reduce((acc, pt) => {
            acc[pt] = products.filter(p => (p.productType || 'physical') === pt);
            return acc;
          }, {} as Record<string, PublicProduct[]>);
          const otherProducts = products.filter(p => {
            const pt = p.productType || 'physical';
            return !productTypeOrder.includes(pt as any);
          });

          return (
            <>
        {/* View Toggle */}
        {isClient && (
          <div className="flex justify-center mb-8">
            <div className="flex items-center gap-2 bg-white rounded-lg p-1 border border-gray-200 shadow-sm">
              <button
                onClick={() => handleViewModeChange('grid')}
                className={`flex items-center gap-2 px-4 py-2 rounded-md transition-colors ${viewMode === 'grid'
                  ? 'bg-blue-600 text-white'
                  : 'text-gray-600 hover:bg-gray-100'
                  }`}
              >
                <Grid3x3 className="w-4 h-4" />
                <span className="hidden sm:inline">Grid</span>
              </button>
              <button
                onClick={() => handleViewModeChange('list')}
                className={`flex items-center gap-2 px-4 py-2 rounded-md transition-colors ${viewMode === 'list'
                  ? 'bg-blue-600 text-white'
                  : 'text-gray-600 hover:bg-gray-100'
                  }`}
              >
                <List className="w-4 h-4" />
                <span className="hidden sm:inline">List</span>
              </button>
            </div>
          </div>
        )}

        {/* Products Display — grouped by product type */}
        <div className="space-y-8">
          {productTypeOrder.map(pt => {
            const group = groupedProducts[pt];
            if (!group || group.length === 0) return null;
            return (
              <div key={pt}>
                <h3 className="text-lg font-semibold text-gray-900 mb-4">{productTypeLabels[pt]}</h3>
                {viewMode === 'grid' ? (
                  /* Grid View */
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                    {group.map((product: PublicProduct, index: number) => (
                      <SmartProductCard
                        key={`${product.id}-${product.tenantId}-${index}`}
                        tenantId={product.tenantId}
                        product={{
                          id: product.id,
                          sku: product.sku,
                          name: product.name,
                          title: product.title || product.name,
                          brand: product.brand || '',
                          description: product.distanceKm !== null
                            ? `${product.description || ''} ${distanceUtils.formatDistance(product.distanceKm || 0)}`.trim()
                            : product.description || '',
                          priceCents: product.priceCents,
                          salePriceCents: product.salePriceCents,
                          isOnSale: !!(product?.salePriceCents && product?.salePriceCents > 0 && product?.salePriceCents < product?.priceCents),
                          discountPercentage: (product?.salePriceCents && product?.salePriceCents > 0 && product?.salePriceCents < product?.priceCents)
                            ? String(Math.round(((product?.priceCents - product?.salePriceCents) / product?.priceCents) * 100))
                            : undefined,
                          stock: product.stock,
                          imageUrl: product.imageUrl,
                          tenantId: product.tenantId,
                          availability: (product.availability as 'in_stock' | 'out_of_stock' | 'preorder') || 'in_stock',
                          has_variants: product.hasVariants || false,
                          featuredType: product.featuredType,
                          featuredTypes: product.featuredTypes || (product.featuredType ? [product.featuredType] : []),
                          featuredPriority: product.featuredPriority,
                          featuredAt: product.featuredAt,
                          featuredExpiresAt: product.featuredExpiresAt,
                          metadata: product.metadata,
                          hasGallery: product.hasGallery,
                          hasDescription: product.hasDescription,
                          hasBrand: product.hasBrand,
                          hasPrice: product.hasPrice,
                          has_active_payment_gateway: product.hasActivePaymentGateway,
                          payment_gateway_type: product.defaultGatewayType,
                          categoryName: product.category?.name,
                          categorySlug: product.category?.slug,
                          productCategory: product.category?.name,
                          productCategorySlug: product.category?.slug,
                          productType: product.productType || 'physical',
                        }}
                        variant="featured"
                        showCategory={true}
                        showDescription={true}
                        hasActivePaymentGateway={product.hasActivePaymentGateway}
                        defaultGatewayType={product.defaultGatewayType || undefined}
                        tenantName={product.storeName}
                        tenantLogo={product.storeLogo}
                        tenantCity={product.storeCity}
                        tenantState={product.storeState}
                        tenantSlug={product.storeSlug}
                        distanceKm={product.distanceKm}
                        buttonLayout="stacked"
                      />
                    ))}
                  </div>
                ) : (
                  /* List View */
                  <div className="space-y-4">
                    {group.map((product: PublicProduct, index: number) => (
                      <SmartProductCard
                        key={`${product.id}-${product.tenantId}-${index}`}
                        tenantId={product.tenantId}
                        product={{
                          id: product.id,
                          sku: product.sku,
                          name: product.name,
                          title: product.title || product.name,
                          brand: product.brand || '',
                          description: product.distanceKm !== null
                            ? `${product.description || ''} ${distanceUtils.formatDistance(product.distanceKm || 0)}`.trim()
                            : product.description || '',
                          priceCents: product.priceCents,
                          salePriceCents: product.salePriceCents,
                          isOnSale: !!(product.salePriceCents && product.salePriceCents > 0 && product.salePriceCents < product.priceCents),
                          discountPercentage: (product.salePriceCents && product.salePriceCents > 0 && product.salePriceCents < product.priceCents)
                            ? String(Math.round(((product.priceCents - product.salePriceCents) / product.priceCents) * 100))
                            : undefined,
                          stock: product.stock,
                          imageUrl: product.imageUrl,
                          tenantId: product.tenantId,
                          availability: (product.availability as 'in_stock' | 'out_of_stock' | 'preorder') || 'in_stock',
                          has_variants: product.hasVariants || false,
                          featuredType: product.featuredType,
                          featuredTypes: product.featuredTypes || (product.featuredType ? [product.featuredType] : []),
                          featuredPriority: product.featuredPriority,
                          featuredAt: product.featuredAt,
                          featuredExpiresAt: product.featuredExpiresAt,
                          metadata: product.metadata,
                          hasGallery: product.hasGallery,
                          hasDescription: product.hasDescription,
                          hasBrand: product.hasBrand,
                          hasPrice: product.hasPrice,
                          has_active_payment_gateway: product.hasActivePaymentGateway,
                          payment_gateway_type: product.defaultGatewayType,
                          categoryName: product.category?.name,
                          categorySlug: product.category?.slug,
                          productCategory: product.category?.name,
                          productCategorySlug: product.category?.slug,
                          productType: product.productType || 'physical',
                        }}
                        variant="featured"
                        showCategory={true}
                        showDescription={true}
                        hasActivePaymentGateway={product.hasActivePaymentGateway}
                        defaultGatewayType={product.defaultGatewayType || undefined}
                        tenantName={product.storeName}
                        tenantLogo={product.storeLogo}
                        tenantCity={product.storeCity}
                        tenantState={product.storeState}
                        tenantSlug={product.storeSlug}
                        distanceKm={product.distanceKm}
                        buttonLayout="stacked"
                      />
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          {otherProducts.length > 0 && (
            <div>
              <h3 className="text-lg font-semibold text-gray-900 mb-4">Other Products</h3>
              {viewMode === 'grid' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                  {otherProducts.map((product: PublicProduct, index: number) => (
                    <SmartProductCard
                      key={`${product.id}-${product.tenantId}-${index}`}
                      tenantId={product.tenantId}
                      product={{
                        id: product.id, sku: product.sku, name: product.name,
                        title: product.title || product.name, brand: product.brand || '',
                        description: product.description || '',
                        priceCents: product.priceCents, salePriceCents: product.salePriceCents,
                        stock: product.stock, imageUrl: product.imageUrl, tenantId: product.tenantId,
                        availability: (product.availability as 'in_stock' | 'out_of_stock' | 'preorder') || 'in_stock',
                        has_variants: product.hasVariants || false,
                        featuredType: product.featuredType,
                        featuredTypes: product.featuredTypes || (product.featuredType ? [product.featuredType] : []),
                        productType: product.productType || 'physical',
                      }}
                      variant="featured" showCategory={true} showDescription={true}
                      hasActivePaymentGateway={product.hasActivePaymentGateway}
                      defaultGatewayType={product.defaultGatewayType || undefined}
                      tenantName={product.storeName} tenantLogo={product.storeLogo}
                      tenantSlug={product.storeSlug} distanceKm={product.distanceKm}
                      buttonLayout="stacked"
                    />
                  ))}
                </div>
              ) : (
                <div className="space-y-4">
                  {otherProducts.map((product: PublicProduct, index: number) => (
                    <SmartProductCard
                      key={`${product.id}-${product.tenantId}-${index}`}
                      tenantId={product.tenantId}
                      product={{
                        id: product.id, sku: product.sku, name: product.name,
                        title: product.title || product.name, brand: product.brand || '',
                        description: product.description || '',
                        priceCents: product.priceCents, salePriceCents: product.salePriceCents,
                        stock: product.stock, imageUrl: product.imageUrl, tenantId: product.tenantId,
                        availability: (product.availability as 'in_stock' | 'out_of_stock' | 'preorder') || 'in_stock',
                        has_variants: product.hasVariants || false,
                        featuredType: product.featuredType,
                        featuredTypes: product.featuredTypes || (product.featuredType ? [product.featuredType] : []),
                        productType: product.productType || 'physical',
                      }}
                      variant="featured" showCategory={true} showDescription={true}
                      hasActivePaymentGateway={product.hasActivePaymentGateway}
                      defaultGatewayType={product.defaultGatewayType || undefined}
                      tenantName={product.storeName} tenantLogo={product.storeLogo}
                      tenantSlug={product.storeSlug} distanceKm={product.distanceKm}
                      buttonLayout="stacked"
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
            </>
          );
        })()}

        {/* Gradient border line */}
        <div className="flex w-full h-0.5 bg-gradient-to-r from-transparent via-blue-500 to-transparent" />
        {/* Store Attribution Section */}
        <div className="mt-8 bg-white rounded-lg shadow-sm p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Stores in this selection</h3>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {Array.from(new Set(products.map(p => p.storeName))).filter(Boolean).map((storeName, index) => {
              const product = products.find(p => p.storeName === storeName);
              const storeSlug = product?.storeSlug;
              const storeLogo = product?.storeLogo;
              const storeCity = product?.storeCity;
              const storeState = product?.storeState;
              return (
                <Link
                  key={`${storeSlug}-${index}`}
                  href={storeSlug ? `/shops/${storeSlug}` : '#'}
                  className="flex items-center space-x-3 p-3 rounded-lg border border-gray-200 hover:border-gray-300 hover:bg-gray-50 transition-colors"
                >
                  {storeLogo ? (
                    <Image
                      src={storeLogo}
                      alt={storeName || ''}
                      width={32}
                      height={32}
                      className="w-8 h-8 rounded-full object-cover"
                      sizes="(max-width: 768px) 16px, 32px"
                    />
                  ) : (
                    <div className="w-8 h-8 bg-gray-200 rounded-full flex items-center justify-center">
                      <Package className="w-4 h-4 text-gray-400" />
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900 truncate">{storeName}</p>
                    {(storeCity || storeState) && (
                      <p className="text-xs text-gray-500">
                        {storeCity && storeState
                          ? `${storeCity}, ${storeState}`
                          : storeCity || storeState
                        }
                      </p>
                    )}
                  </div>
                </Link>
              );
            })}
          </div>
        </div>

        {/* View More Link */}
        <div className="text-center mt-8">
          <Link
            href={platformUrl('/directory')}
            className="inline-flex items-center px-6 py-3 bg-blue-600 text-white font-medium rounded-lg hover:bg-blue-700 transition-colors"
          >
            Browse All Stores
            <ExternalLink className="w-4 h-4 ml-2" />
          </Link>
        </div>
      </div>
    </section>
  );
}
