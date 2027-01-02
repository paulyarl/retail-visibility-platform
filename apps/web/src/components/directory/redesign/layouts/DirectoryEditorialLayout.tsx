'use client';

/**
 * DirectoryEditorialLayout — Variant B
 *
 * Magazine-style curation. Full-bleed hero, curated rows above the grid,
 * 2-up large cards, filters as top chip row instead of left rail.
 *
 * Does NOT fetch — consumes data from useDirectoryData() via props.
 */

import { useState } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { SlidersHorizontal, X } from 'lucide-react';
import { Drawer } from '@mantine/core';
import DirectoryHero from '../DirectoryHero';
import DirectoryContextBar from '../DirectoryContextBar';
import DirectoryFilterRail from '../DirectoryFilterRail';
import StoreResults from '../StoreResults';
import { Pagination } from '@/components/ui';
import { PoweredByFooter } from '@/components/PoweredByFooter';
import { MarketIntelBanner } from '@/components/place/MarketIntelBanner';
import DirectoryCategoryBrowser from '@/components/directory/DirectoryCategoryBrowser';
import DirectoryMerchantCtaBand from '@/components/directory/DirectoryMerchantCtaBand';
import RandomFeaturedProducts from '@/components/directory/RandomFeaturedProducts';
import { ActiveFeaturedSection } from '../ActiveFeaturedSection';
import FeaturedStoresList from '@/components/directory/FeaturedStoresList';
import PromotedStoresCarousel from '@/components/directory/PromotedStoresCarousel';
import LastViewed from '@/components/directory/LastViewed';
import { ProductSingletonProvider } from '@/providers/data/ProductSingleton';
import { StoreSingletonProvider } from '@/providers/data/StoreSingleton';
import {
  CategoryEnrichmentIntro,
  CategoryEnrichmentBand,
  hasCategoryEnrichmentBand,
} from '@/components/directory/CategoryEnrichmentSections';
import {
  LocationEnrichmentIntro,
  LocationEnrichmentBand,
  hasLocationEnrichmentBand,
} from '@/components/directory/LocationEnrichmentSections';
import {
  CategoryCityChips,
  MarketCategoryChips,
} from '@/components/directory/redesign/DirectoryShelfChips';
import type { DirectoryLayoutProps } from '../types';

export default function DirectoryEditorialLayout({ data }: DirectoryLayoutProps) {
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const searchParams = useSearchParams();
  const router = useRouter();

  const currentPage = data.pagination?.page ?? 1;
  const totalPages = data.pagination?.totalPages ?? 1;
  const totalItems = data.pagination?.totalItems ?? 0;

  const showDiscoverySections = !data.hasActiveQuery;

  // Active filter chips for the top chip row
  const activeChips: { label: string; param: string }[] = [];
  if (data.searchQuery) activeChips.push({ label: `"${data.searchQuery}"`, param: 'q' });
  if (data.activeCategory) activeChips.push({ label: data.activeCategory, param: 'category' });
  const storeType = searchParams.get('storeType');
  if (storeType) activeChips.push({ label: storeType, param: 'storeType' });

  const removeChip = (param: string) => {
    const params = new URLSearchParams(searchParams);
    params.delete(param);
    params.delete('page');
    router.push(`/directory?${params.toString()}`);
  };

  return (
    <div className="min-h-screen bg-neutral-50 dark:bg-neutral-950">
      {/* Full-bleed hero */}
      <DirectoryHero
        totalStores={data.counts.totalStores}
        totalCategories={data.counts.totalCategories}
        openNowCount={data.counts.openNowCount}
        appearance="editorial"
      />

      {/* Context bar */}
      <DirectoryContextBar
        viewMode={data.viewMode}
        onViewModeChange={data.setViewMode}
        currentPage={currentPage}
        pageSize={data.pageSize}
        totalItems={totalItems}
        userLocationLabel={
          data.userLocation
            ? `${data.userLocation.city}, ${data.userLocation.state}`
            : null
        }
      />

      {/* Main content */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Error state */}
        {data.error && (
          <div className="mb-6 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl p-4">
            <p className="text-red-800 dark:text-red-200">{data.error}</p>
          </div>
        )}

        {/* Filter chip row + mobile filter button */}
        <div className="flex items-center gap-2 mb-6 flex-wrap">
          <button
            onClick={() => setMobileFiltersOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-full text-sm font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors"
          >
            <SlidersHorizontal className="w-4 h-4" />
            Filters
          </button>

          {activeChips.map((chip) => (
            <span
              key={chip.param}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300 text-sm font-medium"
            >
              {chip.label}
              <button
                onClick={() => removeChip(chip.param)}
                className="hover:text-blue-900 dark:hover:text-blue-100"
                aria-label={`Remove ${chip.label} filter`}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </span>
          ))}
        </div>

        {/* Curated rows — only when no active query */}
        {showDiscoverySections && (
          <div className="mb-12 space-y-12">
            {/* Featured stores — horizontal scroll */}
            <StoreSingletonProvider>
              <section>
                <h2 className="text-2xl font-bold tracking-tight text-neutral-900 dark:text-neutral-100 mb-6">
                  Featured Near You
                </h2>
                <FeaturedStoresList
                  limit={6}
                  showLocation={true}
                  showRating={true}
                  showProductCount={true}
                  viewMode="grid"
                  userLocation={
                    data.userLocation
                      ? {
                          lat: data.userLocation.latitude,
                          lng: data.userLocation.longitude,
                        }
                      : undefined
                  }
                />
              </section>
            </StoreSingletonProvider>

            {/* Trending categories — large tiles */}
            <section>
              <h2 className="text-2xl font-bold tracking-tight text-neutral-900 dark:text-neutral-100 mb-6">
                Browse Categories
              </h2>
              <DirectoryCategoryBrowser
                categories={data.categories}
                className=""
              />
            </section>
          </div>
        )}

        {/* Category packet intro — the filtered view IS the category shelf,
            so it emits the same enrichment copy as the category page. */}
        {data.activeCategory && (
          <CategoryEnrichmentIntro
            enrichment={data.categoryEnrichment}
            className="mb-6"
          />
        )}

        {/* Top-cities chips — place category hero parity. */}
        {data.activeCategory && (
          <div className="mb-6">
            <CategoryCityChips
              cities={data.categoryCities}
              category={data.activeCategory}
              activeCity={data.activeCity}
              activeState={data.activeState}
            />
          </div>
        )}

        {/* Location packet intro — the city-filtered view IS the market
            shelf, so it emits the same enrichment copy as /place/city. */}
        {!data.activeCategory && data.marketCity && (
          <LocationEnrichmentIntro
            enrichment={data.locationEnrichment}
            city={data.marketCity}
            state={data.marketState}
            className="mb-6"
          />
        )}

        {/* Top-categories chips — place city hero parity. */}
        {!data.activeCategory && data.marketCity && (data.locationEnrichment?.topCategories?.length ?? 0) > 0 && (
          <div className="mb-6">
            <MarketCategoryChips
              categories={data.locationEnrichment!.topCategories}
              city={data.marketCity}
              state={data.marketState}
            />
          </div>
        )}

        {/* Results grid — 2-up large cards */}
        <section>
          <h2 className="text-2xl font-bold tracking-tight text-neutral-900 dark:text-neutral-100 mb-6">
            {data.hasActiveQuery ? 'Results' : 'All Stores'}
          </h2>
          <StoreResults
            stores={data.stores}
            loading={data.loading}
            viewMode={data.viewMode}
            appearance="editorial"
            shelfRef="directory/home"
          />

          {/* Square banner slot (300x250) — in-feed, after the results grid. */}
          {totalItems > 0 && (
            <div className="mt-10 flex justify-center">
              <MarketIntelBanner variant="square" surfaceType="directory" />
            </div>
          )}

          {/* Pagination */}
          {!data.loading && totalItems > 0 && totalPages > 1 && (
            <div className="mt-12 flex justify-center">
              <Pagination
                currentPage={currentPage}
                totalItems={totalItems}
                pageSize={data.pageSize}
                onPageChange={data.handlePageChange}
                onPageSizeChange={data.setPageSize}
                pageSizeOptions={[12, 24, 48, 96]}
              />
            </div>
          )}
        </section>

        {/* Category packet band — About / Shopper Guide / FAQ / taxonomy. */}
        {data.activeCategory && hasCategoryEnrichmentBand(data.categoryEnrichment) && (
          <div className="mt-12 border-t border-neutral-200 dark:border-neutral-800 pt-10">
            <CategoryEnrichmentBand
              enrichment={data.categoryEnrichment}
              categoryName={data.categoryEnrichment?.market?.categoryName}
              shelfIndex={data.categoryShelfIndex}
            />
          </div>
        )}

        {/* Location packet band — Shopping / Browse by Area / Metro / FAQ /
            Explore shelves rail. City parity with /place/city/[citySlug]. */}
        {!data.activeCategory && data.marketCity && hasLocationEnrichmentBand(data.locationEnrichment, data.nearbyMarkets) && (
          <div className="mt-12 border-t border-neutral-200 dark:border-neutral-800 pt-10">
            <LocationEnrichmentBand
              enrichment={data.locationEnrichment}
              city={data.marketCity}
              state={data.marketState}
              shelfIndex={data.locationShelfIndex}
              shelfMode="directory"
              nearby={data.nearbyMarkets}
            />
          </div>
        )}

        {/* More discovery sections */}
        {showDiscoverySections && (
          <div className="mt-12 space-y-12">
            <ActiveFeaturedSection activeFeatured={data.activeFeatured} />
            <PromotedStoresCarousel />
            <ProductSingletonProvider>
              <RandomFeaturedProducts />
            </ProductSingletonProvider>

            <LastViewed />
          </div>
        )}

        {/* Tall banner slot (300x600) — in-flow, before the CTA band. No
            teaser on the home surface → house creative fallback. */}
        {!data.loading && (
          <div className="mt-12 flex justify-center">
            <MarketIntelBanner variant="tall" surfaceType="directory" />
          </div>
        )}

        {/* CTAs */}
        {!data.loading && <DirectoryMerchantCtaBand source="/directory" />}
      </div>

      {/* Mobile filter drawer */}
      <Drawer
        opened={mobileFiltersOpen}
        onClose={() => setMobileFiltersOpen(false)}
        title="Filters"
        position="right"
        size="sm"
        classNames={{ content: 'bg-white dark:bg-neutral-900' }}
      >
        <DirectoryFilterRail
          categories={data.categories}
          storeTypes={data.storeTypes}
          locations={data.locations}
          mobileOpen={mobileFiltersOpen}
          onMobileClose={() => setMobileFiltersOpen(false)}
        />
      </Drawer>

      <PoweredByFooter />
    </div>
  );
}
