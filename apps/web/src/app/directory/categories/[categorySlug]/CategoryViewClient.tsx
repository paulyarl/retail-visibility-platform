'use client';

import { useEffect, useState } from 'react';
import { Map, Grid3x3, List, Store } from 'lucide-react';
import Link from 'next/link';
import { DirectoryGrid } from '@/components/directory/DirectoryGrid';
import { DirectoryList } from '@/components/directory/DirectoryList';
import ShelfHero from '@/components/directory/ShelfHero';
import ShelfToolbar from '@/components/directory/ShelfToolbar';
import { useSearchParams } from 'next/navigation';
import { slugsMatch } from '@/utils/slug';
import SuggestBusinessCta from '@/components/directory/SuggestBusinessCta';
import AddBusinessCta from '@/components/directory/AddBusinessCta';
import { usePlatformSettings } from '@/contexts/PlatformSettingsContext';
import dynamic from 'next/dynamic';
import { trackBehaviorClient } from '@/utils/behaviorTracking';
import CategoryBrowseTracker from '@/components/tracking/CategoryBrowseTracker';
import { PoweredByFooter } from '@/components/PoweredByFooter';
import { MarketIntelSurfaceSidebar } from '@/components/place/MarketIntelSurfaceSidebar';
import { MarketIntelBanner } from '@/components/place/MarketIntelBanner';
import type { CategoryMarketIntelTeaser } from '@/services/MarketIntelSurfaceService';
import { recommendationsService } from '@/services/RecommendationsSingletonService';
import placesBrowsePublicService, { CategoryEnrichmentResponse } from '@/services/PlacesBrowsePublicService';
import { type DirectoryShelfIndexEntry } from '@/lib/directory-shelves';
import {
  CategoryEnrichmentIntro,
  CategoryEnrichmentBand,
  hasCategoryEnrichmentBand,
} from '@/components/directory/CategoryEnrichmentSections';
import { clientLogger } from '@/lib/client-logger';
import EmojiIcon from '@/components/shared/EmojiIcon';

// Dynamically import Google Maps to avoid SSR issues
const DirectoryMapGoogle = dynamic(() => import('@/components/directory/DirectoryMapGoogle'), {
  ssr: false,
  loading: () => <div className="w-full h-[600px] bg-gray-100 rounded-lg flex items-center justify-center">Loading map…</div>
});

interface DirectoryListing {
  id: string;
  tenantId: string;
  businessName: string;
  slug: string;
  address?: string;
  city?: string;
  state?: string;
  zipCode?: string;
  phone?: string;
  latitude?: number;
  longitude?: number;
  logoUrl?: string;
  primaryCategory?: string;
  gbpPrimaryCategoryName?: string;
  category?: {
    name: string;
    slug: string;
    icon?: string;
  };
  ratingAvg: number;
  ratingCount: number;
  productCount: number;
  isFeatured: boolean;
  subscriptionTier: string;
  useCustomWebsite: boolean;
  website?: string;
  distance?: number;
  isOpen?: boolean;
  isDemo?: boolean;
  demoExpiresAt?: string | null;
}

interface DirectoryResponse {
  listings: DirectoryListing[];
  pagination: {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
  };
}

interface Category {
  id: string;
  name: string;
  slug: string;
  googleCategoryId: string | null;
  icon?: string | null;
  storeCount: number;
  primaryStoreCount?: number;
  secondaryStoreCount?: number;
  productCount: number;
}

interface CategoryViewClientProps {
  categorySlug: string;
  searchParams: {
    lat?: string;
    lng?: string;
    radius?: string;
    search?: string;
    page?: string;
  };
  /** Server-rendered national category teaser — feeds the report banner +
      Market Intel panel (§12.3). */
  marketIntelTeaser?: CategoryMarketIntelTeaser | null;
  /** Server-passed '__all__' packet (spec R1) — the lede + band are in SSR
      HTML; the client fetch below is only a fallback when it's absent. */
  initialEnrichment?: CategoryEnrichmentResponse | null;
}

export default function CategoryViewClient({
  categorySlug,
  searchParams,
  marketIntelTeaser,
  initialEnrichment,
}: CategoryViewClientProps) {
  const { settings } = usePlatformSettings();
  const [data, setData] = useState<DirectoryResponse | null>(null);
  // console.log(`CategoryViewClient: ${categorySlug}`, data);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState<Category | null>(null);
  // National ('__all__') category enrichment packet — written by a
  // directory_enrichment campaign; renders as the page description when present.
  const [enrichment, setEnrichment] = useState<CategoryEnrichmentResponse | null>(
    initialEnrichment ?? null,
  );
  // Live directory shelf index (MV-backed: only categories holding published
  // listings) — resolves enrichment taxonomy labels to hot shelf links.
  const [shelfIndex, setShelfIndex] = useState<DirectoryShelfIndexEntry[]>([]);
  
  const urlSearchParams = useSearchParams();
  const page = Math.max(1, parseInt(urlSearchParams.get('page') || '1', 10) || 1);

  // Persist view mode in localStorage - start with default to avoid hydration mismatch
  const [viewMode, setViewMode] = useState<'grid' | 'list' | 'map'>('grid');

  // Load saved view mode after hydration
  useEffect(() => {
    const saved = localStorage.getItem('directory-view-mode');
    if (saved && ['grid', 'list', 'map'].includes(saved)) {
      setViewMode(saved as 'grid' | 'list' | 'map');
    }
  }, []);

  // Save view mode to localStorage when it changes
  const handleViewModeChange = (mode: 'grid' | 'list' | 'map') => {
    setViewMode(mode);
    localStorage.setItem('directory-view-mode', mode);
  };
  
  // Helper to format slug into readable name
  const formatCategoryName = (slug: string) => {
    return decodeURIComponent(slug)
      .split('-')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
  };

  // Fetch category info and stores
  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      setError(null);

      try {
        const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL || '';
        
        // Decode URL-encoded slug (e.g., health-%26-beauty -> health-&-beauty)
        const decodedSlug = decodeURIComponent(categorySlug);

        // 1. Fetch category info from directory categories API (+ the
        //    MV-backed shelf index for related-category hot links)
        const [catData, mvCatData] = await Promise.all([
          recommendationsService.getDirectoryCategories(),
          recommendationsService.getDirectoryMVCategories(),
        ]);
        setShelfIndex(mvCatData?.categories ?? []);
        if (catData) {
          // Use centralized slug matching for reliable comparison
          const currentCat = catData.categories?.find((c: any) => 
            slugsMatch(c.slug, decodedSlug)
          );
          if (currentCat) {
            setCategory({
              id: currentCat.id,
              name: currentCat.name,
              slug: currentCat.slug,
              googleCategoryId: currentCat.google_category_id,
              storeCount: currentCat.store_count,
              primaryStoreCount: currentCat.primary_store_count || 0,
              secondaryStoreCount: currentCat.secondary_store_count || 0,
              productCount: currentCat.total_products,
            });
          }
        }

        // 2. Fetch stores in this category using directory categories API
        //    (+ the national enrichment packet in parallel — best-effort;
        //    skipped when the server already passed it as initialEnrichment)
        const [storesData, enrichmentData] = await Promise.all([
          recommendationsService.getStoresByCategory(decodedSlug, page),
          initialEnrichment
            ? Promise.resolve(null)
            : placesBrowsePublicService.getCategoryEnrichment(decodedSlug, '__all__'),
        ]);
        if (enrichmentData) setEnrichment(enrichmentData);
        else if (initialEnrichment) setEnrichment(initialEnrichment);

        // Category icon — the stores endpoint returns the resolved category
        // (incl. icon_emoji); the MV shelf index carries `icon` per row too.
        const categoryIcon =
          storesData?.category?.icon ??
          mvCatData?.categories?.find((s: any) => slugsMatch(s.slug, decodedSlug))?.icon ??
          null;
        if (categoryIcon) {
          setCategory((prev) => (prev ? { ...prev, icon: categoryIcon } : prev));
        }

        if (!storesData) {
          throw new Error('Failed to fetch stores');
        }

        // 3. Transform to DirectoryResponse format (categories API returns stores directly)
        setData({
          listings: storesData.stores || [],
          pagination: storesData.pagination || {
            page: 1,
            limit: 12,
            totalItems: 0,
            totalPages: 1,
          },
        });
      } catch (err) {
        clientLogger.error('Error fetching category data:', { detail: err });
        setError('Failed to load category. Please try again.');
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [categorySlug, page, searchParams.lat, searchParams.lng, searchParams.radius, initialEnrichment]);

  const totalItems = data?.pagination.totalItems || 0;

  return (
    <div className="min-h-screen bg-neutral-50 dark:bg-neutral-900">
      {/* Client-side category tracking */}
      <CategoryBrowseTracker
        categoryId={category?.id || categorySlug}
        categorySlug={categorySlug}
        categoryName={category?.name}
        pageType="directory_category"
        surface="directory"
        filterSignature={searchParams.toString()}
      />

      {/* Hero — compact: breadcrumb + H1 + one meta line + clamped lede
          (spec R1/R2). The count reads once; the products count only shows
          when it's real. */}
      <ShelfHero
        breadcrumb={
          <>
            <Link href="/directory" className="hover:text-blue-600 dark:hover:text-blue-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600">
              Directory
            </Link>
            <span aria-hidden="true">›</span>
            <span className="font-semibold text-neutral-900 dark:text-white">{category?.name || formatCategoryName(categorySlug)}</span>
          </>
        }
        icon={
          <div className="w-10 h-10 rounded-lg bg-blue-50 dark:bg-blue-900/30 flex items-center justify-center flex-shrink-0">
            {category?.icon ? (
              <EmojiIcon emoji={category.icon} alt={category.name} className="w-6 h-6" />
            ) : (
              <Store className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            )}
          </div>
        }
        title={category?.name || formatCategoryName(categorySlug)}
        meta={`${totalItems} ${totalItems === 1 ? 'store' : 'stores'}${(category?.productCount ?? 0) > 0 ? `, ${category!.productCount} products` : ''}`}
      >
        <CategoryEnrichmentIntro enrichment={enrichment} className="mt-4" />
      </ShelfHero>

      {/* Toolbar — Phase 1: view toggle only (spec R3). Search/city/sort
          stay unmounted until the shelf-scoped API params ship (§6). */}
      <ShelfToolbar>
        <div className="ml-auto flex gap-2">
          {(['grid', 'list', 'map'] as const).map((mode) => {
            const Icon = mode === 'grid' ? Grid3x3 : mode === 'list' ? List : Map;
            return (
              <button
                key={mode}
                onClick={() => handleViewModeChange(mode)}
                aria-pressed={viewMode === mode}
                className={`flex min-h-11 items-center gap-2 px-4 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:opacity-80 motion-safe:transition-colors ${
                  viewMode === mode
                    ? 'bg-blue-600 text-white'
                    : 'bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700 border border-neutral-200 dark:border-neutral-700'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="hidden sm:inline capitalize">{mode}</span>
              </button>
            );
          })}
        </div>
      </ShelfToolbar>

      {/* Main Content */}
      <div className="container mx-auto px-4 py-8">
        {/* Error State */}
        {error && (
          <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg p-4 mb-6">
            <p className="text-red-800 dark:text-red-200">{error}</p>
          </div>
        )}

        {/* Listings + tall-banner rail. The rail holds the 300x600 report
            slot (sticky on desktop) fed by the category teaser; the
            collapsible Market Intel panel below then shows cards only. */}
        <div className="lg:flex lg:gap-8">
          <div className="min-w-0 flex-1">
        {/* Views - REUSE EXACT COMPONENTS */}
        {viewMode === 'grid' && (
          <DirectoryGrid
            listings={data?.listings || []}
            loading={loading}
            pagination={data?.pagination}
            baseUrl="/directory/categories"
            categorySlug={categorySlug}
            shelfRef={`directory/category/${categorySlug}`}
            gridClassName="grid-cols-1 sm:grid-cols-2"
            shelfIndex={shelfIndex}
          />
        )}

        {viewMode === 'list' && (
          <DirectoryList
            listings={data?.listings || []}
            loading={loading}
            shelfRef={`directory/category/${categorySlug}`}
          />
        )}

        {viewMode === 'map' && (
          <>
            {/* {console.log('[CategoryViewClient] Map listings:', data?.listings?.slice(0, 3)?.map(l => ({ id: l.id, businessName: l.businessName, logoUrl: l.logoUrl })))} */}
            <DirectoryMapGoogle
              listings={data?.listings || []} // Use the already-filtered listings
              useMapEndpoint={false} // Don't use the endpoint to avoid data sync issues
              filters={{}}
              shelfRef={`directory/category/${categorySlug}`}
            />
          </>
        )}
          </div>

          <aside className="hidden shrink-0 lg:mt-0 lg:block lg:w-[336px]">
            <div className="lg:sticky lg:top-20">
              <MarketIntelBanner
                variant="tall"
                surfaceType="category"
                teaser={marketIntelTeaser}
              />
            </div>
          </aside>
        </div>
      </div>

      {/* Guide band — the packet's full prose + explore rail, once (spec R7). */}
      {hasCategoryEnrichmentBand(enrichment) && (
        <div className="bg-white dark:bg-neutral-900 border-t border-neutral-200 dark:border-neutral-800">
          <div className="container mx-auto px-4 py-10 sm:py-12">
            <CategoryEnrichmentBand
              enrichment={enrichment}
              categoryName={category?.name}
              shelfIndex={shelfIndex}
            />
          </div>
        </div>
      )}

      {/* Square banner slot (300x250) — below the guide band at <lg only;
          the sticky rail owns the impression on desktop (spec R8). */}
      {totalItems > 0 && (
        <div className="container mx-auto px-4 pt-10 flex justify-center lg:hidden">
          <MarketIntelBanner
            variant="square"
            surfaceType="category"
            teaser={marketIntelTeaser}
          />
        </div>
      )}

      {/* Add / Suggest CTAs — footer material, directly above the platform footer. */}
      <div className="container mx-auto px-4 py-12 grid grid-cols-1 md:grid-cols-2 gap-6">
        <AddBusinessCta
          category={category?.name || categorySlug}
          source={`/directory/categories/${categorySlug}`}
        />
        <SuggestBusinessCta
          category={category?.name || categorySlug}
          source={`/directory/categories/${categorySlug}`}
        />
      </div>

                  {/* Platform Branding Footer */}
                  <PoweredByFooter />

      {/* Market Intel sidebar (§12.3) — national category teaser cards.
          showBanner=false: the tall slot already lives in the right rail, so
          the panel carries only the intelligence cards (one tall slot/page). */}
      <MarketIntelSurfaceSidebar
        surfaceType="category"
        surfaceKey={categorySlug}
        city="__all__"
        state={null}
        initialTeaser={marketIntelTeaser}
        showBanner={false}
      />
    </div>
  );
}
