import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, MapPin, Info } from 'lucide-react';
import { DirectoryGrid } from '@/components/directory/DirectoryGrid';
import { BreadcrumbStructuredData } from '@/components/directory/StructuredData';
import SuggestBusinessCta from '@/components/directory/SuggestBusinessCta';
import AddBusinessCta from '@/components/directory/AddBusinessCta';
import { PoweredByFooter } from '@/components/PoweredByFooter';
import { MarketIntelSurfaceSidebar } from '@/components/place/MarketIntelSurfaceSidebar';
import { MarketIntelBanner } from '@/components/place/MarketIntelBanner';
import ShelfHero from '@/components/directory/ShelfHero';
import {
  LocationEnrichmentIntro,
  LocationEnrichmentBand,
  hasLocationEnrichmentBand,
} from '@/components/directory/LocationEnrichmentSections';
import { recommendationsService } from '@/services/RecommendationsSingletonService';
import placesBrowsePublicService from '@/services/PlacesBrowsePublicService';
import marketIntelSurfaceService from '@/services/MarketIntelSurfaceService';
import LocationBrowseTracker from '@/components/tracking/LocationBrowseTracker';
import { stripStaleBusinessCount } from '@/lib/strip-stale-business-count';
import { resolveDirectoryShelfForLabel, directoryShelfHrefFor, type DirectoryShelfIndexEntry } from '@/lib/directory-shelves';
import { clientLogger } from '@/lib/client-logger';
import { platformOrigin } from '@/lib/storefront-routing';
import { getPlaceCityShelfUrl } from '@/utils/slug';

interface LocationPageProps {
  params: Promise<{
    location: string; // Format: "city-state" e.g., "brooklyn-ny"
  }>;
  searchParams: Promise<{
    page?: string;
  }>;
}

// Parse location slug into city and state
function parseLocation(locationSlug: string): { city: string; state: string } | null {
  const parts = locationSlug.split('-');
  if (parts.length < 2) return null;
  
  // Last part is state, everything else is city
  const state = parts[parts.length - 1].toUpperCase();
  const city = parts.slice(0, -1).join(' ');
  
  return {
    city: city.split(' ').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' '),
    state,
  };
}

// Format location for display
function formatLocation(city: string, state: string): string {
  return `${city}, ${state}`;
}

async function getLocationListings(city: string, state: string, page: number = 1) {
  const limit = 12;
  
  try {
    return await recommendationsService.searchByLocation(city, state, page, limit);
  } catch (error) {
    clientLogger.error('Error fetching location listings:', { detail: error });
    return null;
  }
}

// Get nearby locations for suggestions
async function getNearbyLocations(currentCity: string, currentState: string) {
  try {
    const data = await recommendationsService.getLocations();
    
    if (!data) return [];
    
    // Filter out current location and limit to 6
    return data.locations
      .filter((loc: any) => 
        loc.city.toLowerCase() !== currentCity.toLowerCase() || 
        loc.state.toLowerCase() !== currentState.toLowerCase()
      )
      .slice(0, 6);
  } catch (error) {
    clientLogger.error('Error fetching nearby locations:', { detail: error });
    return [];
  }
}

export async function generateMetadata({ params }: LocationPageProps): Promise<Metadata> {
  const { location } = await params;
  const parsed = parseLocation(location);

  if (!parsed) {
    return {
      title: 'Location Not Found',
    };
  }

  const locationName = formatLocation(parsed.city, parsed.state);
  const enrichment = await placesBrowsePublicService.getLocationEnrichment(parsed.city, parsed.state);

  // This is the legacy tenant-listings-by-location page; the canonical market
  // shelf lives at /place/city/{city}-{state}. Consolidate there — but only
  // when that shelf is itself indexable (>= 3 listings; below that it emits
  // noindex, and canonicalizing to a noindexed URL loses the consolidation).
  // Otherwise self-canonicalize so variants still fold into one URL.
  const shelfHref = getPlaceCityShelfUrl(parsed.city, parsed.state);
  const shelfSlug = shelfHref.split('/').pop();
  const shelfSummary = shelfSlug
    ? await placesBrowsePublicService.getCityShelfSummary(shelfSlug).catch(() => null)
    : null;
  const canonical = (shelfSummary?.total ?? 0) >= 3
    ? `${platformOrigin()}${shelfHref}`
    : `${platformOrigin()}/directory/location/${location}`;

  // Legacy packets bake a listing count that goes stale ("0 Businesses in …") —
  // normalize so the SERP never carries a count that can't reflect actual.
  const title = stripStaleBusinessCount(enrichment?.effective?.metaTitle)
    || `Local Businesses in ${locationName} - Business Directory`;
  const description = stripStaleBusinessCount(enrichment?.effective?.description)
    || `Discover local businesses, shops, and services in ${locationName}. Find stores, restaurants, and more in your area.`;
  const keywords = enrichment?.effective?.keywords?.join(', ');

  return {
    title,
    description,
    keywords,
    alternates: { canonical },
    openGraph: {
      title,
      description,
      type: 'website',
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
    },
  };
}

export default async function LocationPage({ params, searchParams }: LocationPageProps) {
  const { location } = await params;
  const sp = await searchParams;
  const page = Number(sp.page) || 1;
  
  const parsed = parseLocation(location);

  if (!parsed) {
    notFound();
  }

  const { city, state } = parsed;
  const locationName = formatLocation(city, state);

  const [data, nearbyLocations, enrichment, marketIntelTeaser, mvCategories] = await Promise.all([
    getLocationListings(city, state, page),
    getNearbyLocations(city, state),
    placesBrowsePublicService.getLocationEnrichment(city, state),
    // City teaser takes the "{city}-{state}" slug — same format as this route.
    marketIntelSurfaceService.getCityTeaser(location).catch(() => null),
    // MV shelf index — resolves packet top_categories / strong_categories
    // labels to hot directory shelves (only shelves holding listings qualify).
    recommendationsService.getDirectoryMVCategories().catch(() => null),
  ]);
  const shelfIndex: DirectoryShelfIndexEntry[] = mvCategories?.categories ?? [];

  const topCategories = enrichment?.topCategories || [];

  const hasEnrichmentContent = hasLocationEnrichmentBand(enrichment, nearbyLocations);

  if (!data) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <p className="text-gray-600">Failed to load location listings</p>
          <Link href="/directory" className="text-blue-600 hover:text-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 mt-4 inline-block">
            Return to Directory
          </Link>
        </div>
      </div>
    );
  }

  const baseUrl = process.env.NEXT_PUBLIC_WEB_URL || process.env.WEB_URL || 'http://localhost:3000';
  const currentUrl = `${baseUrl}/directory/location/${location}`;

  return (
    <>
      {/* Structured Data */}
      <BreadcrumbStructuredData
        items={[
          { name: 'Home', url: baseUrl },
          { name: 'Directory', url: `${baseUrl}/directory` },
          { name: locationName, url: currentUrl },
        ]}
      />

      <div className="min-h-screen bg-neutral-50">
        <LocationBrowseTracker
          location={location}
          city={city}
          state={state}
          locationName={locationName}
          surface="directory"
        />

        {/* Hero — the shared compact header (spec R1): breadcrumb + H1 +
            one meta line + the packet narrative as a clamped lede + the
            top-category chips. Mirrors the place city shelf hero. */}
        <ShelfHero
          containerClass="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8"
          breadcrumb={
            <>
              <Link href="/directory" className="hover:text-neutral-700 dark:hover:text-neutral-200">Directory</Link>
              <span aria-hidden="true">/</span>
              <span className="text-neutral-900 dark:text-neutral-100 font-medium">{locationName}</span>
            </>
          }
          icon={
            <div className="w-10 h-10 rounded-lg bg-blue-50 dark:bg-blue-900/30 flex items-center justify-center flex-shrink-0">
              <MapPin className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            </div>
          }
          title={`Businesses in ${locationName}`}
          meta={
            data.pagination.totalItems > 0
              ? `${data.pagination.totalItems} local ${data.pagination.totalItems === 1 ? 'business' : 'businesses'} listed from public information`
              : undefined
          }
          action={
            <Link
              href="/directory"
              className="inline-flex items-center text-sm text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200 flex-shrink-0"
            >
              <ArrowLeft className="w-4 h-4 mr-1" />
              All locations
            </Link>
          }
        >
          <LocationEnrichmentIntro
            enrichment={enrichment}
            city={city}
            state={state}
            className="mt-4"
          />

          {topCategories.length > 0 && (
            <div className="mt-6">
              <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-2">Top categories in {locationName}</p>
              <div className="flex flex-wrap gap-2 max-w-3xl">
                {topCategories.slice(0, 8).map((category: string) => {
                  const shelf = resolveDirectoryShelfForLabel(category, shelfIndex);
                  if (!shelf) {
                    return (
                      <span
                        key={category}
                        className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300"
                      >
                        {category}
                      </span>
                    );
                  }
                  return (
                    <Link
                      key={category}
                      href={directoryShelfHrefFor(shelf.slug)}
                      className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:bg-blue-100 dark:active:bg-blue-900/50 motion-safe:transition-colors"
                    >
                      {category}
                      <span className="text-blue-400 dark:text-blue-500">{shelf.count}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}
        </ShelfHero>

        {/* Listings */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
          {/* Listings + tall-banner rail. The rail holds the 300x600 report
              slot (sticky on desktop) fed by the city teaser; the collapsible
              Market Intel panel below then shows cards only. */}
          <div className="lg:flex lg:gap-8">
            <div className="min-w-0 flex-1">
          {data.listings.length === 0 ? (
            <div className="text-center py-12">
              <MapPin className="w-16 h-16 text-neutral-400 mx-auto mb-4" />
              <h3 className="text-lg font-medium text-neutral-900 mb-2">
                No businesses found in {locationName}
              </h3>
              <p className="text-neutral-600 mb-6">
                Check back soon as new businesses join our directory.
              </p>
              <Link
                href="/directory"
                className="inline-flex items-center px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:bg-blue-800 motion-safe:transition-colors"
              >
                Browse All Locations
              </Link>
            </div>
          ) : (
            <DirectoryGrid
              listings={data.listings}
              pagination={data.pagination}
              baseUrl="/directory/location"
              categorySlug={location}
              shelfRef={`directory/location/${location}`}
              // The market-intel rail shrinks the grid to ~850px; capping at 2
              // columns keeps cards roughly square instead of 4 narrow columns.
              gridClassName="grid-cols-1 sm:grid-cols-2"
              shelfIndex={shelfIndex}
            />
          )}
            </div>

            <aside className="hidden shrink-0 lg:mt-0 lg:block lg:w-[336px]">
              <div className="lg:sticky lg:top-6">
                <MarketIntelBanner
                  variant="tall"
                  surfaceType="city"
                  teaser={marketIntelTeaser}
                />
              </div>
            </aside>
          </div>
        </div>

        {/* Guide band — the packet's prose + the "Explore markets" rail,
            once (spec R7b). Rendered whenever the packet (or the rail)
            carries content — not gated on the listing count, so a thin
            market still gets its SEO narrative. */}
        {hasEnrichmentContent && (
          <div className="bg-white dark:bg-neutral-900 border-t border-neutral-200 dark:border-neutral-800">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12">
              <LocationEnrichmentBand
                enrichment={enrichment}
                city={city}
                state={state}
                shelfIndex={shelfIndex}
                shelfMode="directory"
                nearby={nearbyLocations}
              />
            </div>
          </div>
        )}

        {/* Listings disclosure — after the guide band, before the banner
            slot and CTAs (spec R9). */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10">
          <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-xl p-6">
            <div className="flex items-start gap-3">
              <Info className="w-5 h-5 text-blue-600 dark:text-blue-400 flex-shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-semibold text-blue-900 dark:text-blue-200 mb-1">
                  About These Listings
                </h3>
                <p className="text-sm text-blue-700 dark:text-blue-300">
                  Businesses listed here are sourced from public information (address, phone,
                  and publicly available data). They are not claimed profiles. If you own one of
                  these businesses, claim it free to fix your details, add photos, pick your
                  own web address, and put up to 5 top sellers on the map from your own dashboard.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Square banner slot (300x250) — below the guide band at <lg only;
            the sticky rail owns the impression on desktop (spec R8). */}
        {data.listings.length > 0 && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 flex justify-center lg:hidden">
            <MarketIntelBanner
              variant="square"
              surfaceType="city"
              teaser={marketIntelTeaser}
            />
          </div>
        )}

        {/* Add / Suggest CTAs — footer material, directly above the platform
            footer (spec R9). */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 grid grid-cols-1 md:grid-cols-2 gap-6">
          <AddBusinessCta
            city={city}
            state={state}
            source={`/directory/location/${location}`}
          />
          <SuggestBusinessCta
            city={city}
            state={state}
            source={`/directory/location/${location}`}
          />
        </div>

        <PoweredByFooter />

        {/* Market Intel sidebar (§12.3) — city teaser cards. showBanner=false:
            the tall slot already lives in the right rail, so the panel carries
            only the intelligence cards (one tall slot per page). The citySlug
            is the "{city}-{state}" slug the teaser route parses. */}
        <MarketIntelSurfaceSidebar
          surfaceType="city"
          surfaceKey={location}
          initialTeaser={marketIntelTeaser}
          showBanner={false}
        />
      </div>
    </>
  );
}
