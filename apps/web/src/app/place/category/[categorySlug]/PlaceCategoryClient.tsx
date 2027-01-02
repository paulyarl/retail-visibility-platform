'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  MapPin,
  Phone,
  Store,
  ArrowLeft,
  ArrowRight,
  Info,
  Tag,
  ShoppingBasket,
  ShieldCheck,
} from 'lucide-react';
import placesBrowsePublicService, {
  PlaceListing,
  type PlaceCategory,
  type CategoryEnrichmentResponse,
} from '@/services/PlacesBrowsePublicService';
import SuggestBusinessCta from '@/components/directory/SuggestBusinessCta';
import AddBusinessCta from '@/components/directory/AddBusinessCta';
import CategoryBrowseTracker from '@/components/tracking/CategoryBrowseTracker';
import { PoweredByFooter } from '@/components/PoweredByFooter';
import { MarketIntelSurfaceSidebar } from '@/components/place/MarketIntelSurfaceSidebar';
import { MarketIntelBanner } from '@/components/place/MarketIntelBanner';
import type { CategoryMarketIntelTeaser } from '@/services/MarketIntelSurfaceService';
import { reportShelfListingClick } from '@/services/DirectoryPresencePublicService';
import PlaceProductsProofStrip from '@/app/place/PlaceProductsProofStrip';
import type { DirectoryProductItem } from '@/app/directory/products/seo';
import ShelfHero from '@/components/directory/ShelfHero';
import {
  CategoryEnrichmentIntro,
  CategoryEnrichmentBand,
  hasCategoryEnrichmentBand,
} from '@/components/directory/CategoryEnrichmentSections';
import { getPlaceCityShelfUrl } from '@/utils/slug';
import { useStoreStatus } from '@/hooks/useStoreStatus';
import HoursStatusBadge from '@/components/storefront/HoursStatusBadge';
import HoursStatusMessage from '@/components/storefront/HoursStatusMessage';
import { resolveStatusVisual } from '@/lib/store-status';

interface PlaceCategoryClientProps {
  categorySlug: string;
  city?: string;
  state?: string;
  marketIntelTeaser?: CategoryMarketIntelTeaser | null;
  /** Server-rendered first page of the shelf — spec §4.4.1. */
  initialPlaces?: PlaceListing[] | null;
  /** Server-passed enrichment packet (spec R1) — the lede + band are in SSR
      HTML; the client fetch is only a fallback when it's absent. */
  initialEnrichment?: CategoryEnrichmentResponse | null;
  /** Category-scoped live product projection proof — server-fetched. */
  proofProducts?: DirectoryProductItem[];
}

function formatCategoryName(slug: string): string {
  return decodeURIComponent(slug)
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

export default function PlaceCategoryClient({
  categorySlug,
  city,
  state,
  marketIntelTeaser,
  initialPlaces,
  initialEnrichment,
  proofProducts,
}: PlaceCategoryClientProps) {
  const [places, setPlaces] = useState<PlaceListing[]>(initialPlaces ?? []);
  const [enrichment, setEnrichment] = useState<CategoryEnrichmentResponse | null>(
    initialEnrichment ?? null,
  );
  const [shelfIndex, setShelfIndex] = useState<PlaceCategory[]>([]);
  const [loading, setLoading] = useState(!initialPlaces);
  const [error, setError] = useState<string | null>(null);

  const categoryName = enrichment?.market?.categoryName ?? formatCategoryName(categorySlug);

  useEffect(() => {
    const fetchData = async () => {
      // The server prefilled the listings — still fetch enrichment + the shelf
      // index (they drive the body copy, JSON-LD, and shelf chips), but skip
      // the places call so the prefilled grid never flashes a spinner.
      const needsPlaces = !initialPlaces;
      try {
        if (needsPlaces) setLoading(true);
        const [placesData, enrichmentData, shelfData] = await Promise.all([
          needsPlaces
            ? placesBrowsePublicService.getPlacesByCategory(categorySlug, city)
            : Promise.resolve(null),
          // No city → national category view; fetch the '__all__' packet —
          // skipped when the server already passed it (initialEnrichment).
          initialEnrichment
            ? Promise.resolve(null)
            : placesBrowsePublicService.getCategoryEnrichment(categorySlug, city ?? '__all__', state),
          // Live shelf index — resolves taxonomy labels to real shelves with
          // canonical slugs + per-market listing counts.
          placesBrowsePublicService.getCategories(),
        ]);
        if (placesData) {
          setPlaces(placesData.places);
        } else if (needsPlaces) {
          setError('Failed to load places.');
        }
        if (enrichmentData) setEnrichment(enrichmentData);
        else if (initialEnrichment) setEnrichment(initialEnrichment);
        setShelfIndex(shelfData?.categories ?? []);
      } catch {
        if (needsPlaces) setError('Failed to load places.');
      } finally {
        if (needsPlaces) setLoading(false);
      }
    };
    fetchData();
  }, [categorySlug, city, state, initialPlaces, initialEnrichment]);

  if (loading) {
    return (
      <div className="min-h-screen bg-neutral-50 dark:bg-neutral-900 flex items-center justify-center">
        <div className="motion-safe:animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-neutral-50 dark:bg-neutral-900 flex items-center justify-center">
        <p className="text-neutral-600 dark:text-neutral-400">{error}</p>
      </div>
    );
  }

  // Group by city for the city filter chips; capture state for disambiguation
  const cityCounts: Record<string, number> = {};
  const cityStateMap: Record<string, string> = {};
  for (const place of places) {
    const key = place.city || 'Unknown';
    cityCounts[key] = (cityCounts[key] || 0) + 1;
    if (place.state && !cityStateMap[key]) {
      cityStateMap[key] = place.state;
    }
  }
  const cities = Object.entries(cityCounts).sort((a, b) => b[1] - a[1]);

  const jsonLd = enrichment
    ? {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: enrichment.effective.metaTitle || categoryName,
        description: enrichment.effective.description,
        url:
          typeof window !== 'undefined'
            ? window.location.href
            : `https://visibleshelf.com/place/category/${categorySlug}`,
      }
    : null;

  return (
    <div className="min-h-screen bg-neutral-50 dark:bg-neutral-900">
      <CategoryBrowseTracker
        categoryId={categorySlug}
        categorySlug={categorySlug}
        categoryName={categoryName}
        pageType="directory_category"
        surface="place"
        city={city}
        state={state}
        filterSignature={city ?? ''}
      />
      {jsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      )}
      {/* Hero — compact band: breadcrumb + H1 + one meta line + clamped
          lede; the city chips + city-shelf hop stay (spec R1/R3). */}
      <ShelfHero
        containerClass="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8"
        breadcrumb={
          <>
            <Link href="/directory" className="hover:text-neutral-700 dark:hover:text-neutral-200">
              Directory
            </Link>
            <span aria-hidden="true">/</span>
            <Link href="/place" className="hover:text-neutral-700 dark:hover:text-neutral-200">
              Places
            </Link>
            <span aria-hidden="true">/</span>
            <span className="text-neutral-900 dark:text-neutral-100 font-medium">
              {categoryName}
            </span>
          </>
        }
        icon={
          <div className="w-10 h-10 rounded-lg bg-blue-50 dark:bg-blue-900/30 flex items-center justify-center flex-shrink-0">
            <Store className="w-5 h-5 text-blue-600 dark:text-blue-400" />
          </div>
        }
        title={categoryName}
        meta={`${places.length} ${places.length === 1 ? 'place' : 'places'} listed${city ? ` in ${city}` : ''}`}
        action={
          <Link
            href="/place"
            className="inline-flex items-center text-sm text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200"
          >
            <ArrowLeft className="w-4 h-4 mr-1" />
            All categories
          </Link>
        }
      >
        <CategoryEnrichmentIntro enrichment={enrichment} className="mt-4" />

        {/* City filter chips — market navigation, stays in the hero (spec R3) */}
        {cities.length > 1 && (
            <div className="mt-6 flex flex-wrap gap-2">
              <Link
                href={`/place/category/${categorySlug}`}
                className={`inline-flex items-center gap-1 text-xs px-3 py-1.5 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 motion-safe:transition-colors ${
                  !city
                    ? 'bg-blue-600 text-white'
                    : 'bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-600'
                }`}
              >
                All cities
              </Link>
              {cities.map(([cityName, count]) => {
                const stateForCity = cityStateMap[cityName];
                const stateQs = stateForCity ? `&state=${encodeURIComponent(stateForCity)}` : '';
                return (
                  <Link
                    key={cityName}
                    href={`/place/category/${categorySlug}?city=${encodeURIComponent(cityName)}${stateQs}`}
                    className={`inline-flex items-center gap-1 text-xs px-3 py-1.5 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:bg-neutral-300 dark:active:bg-neutral-500 motion-safe:transition-colors ${
                      city === cityName
                        ? 'bg-blue-600 text-white'
                        : 'bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-600'
                    }`}
                  >
                    <MapPin className="w-3 h-3" />
                    {cityName}
                    <span className="font-medium">{count}</span>
                  </Link>
                );
              })}
            </div>
          )}

          {/* City-shelf hop — with a city filter active, link to the
              cross-category seed shelf for that market (/place/city). */}
          {city && (
            <div className="mt-3">
              <Link
                href={getPlaceCityShelfUrl(city, cityStateMap[city] ?? state)}
                className="inline-flex items-center gap-1 text-sm text-blue-600 dark:text-blue-400 hover:underline"
              >
                Browse all places in {city}
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          )}
      </ShelfHero>

      {/* Places list + tall-banner rail (spec R5/R8) — the same frame the
          directory category surface runs: listings column left, sticky
          300×600 report slot right at lg+. */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <div className="lg:flex lg:gap-8">
          <div className="min-w-0 flex-1">
            {places.length === 0 ? (
              <div className="text-center py-16">
                <Store className="w-16 h-16 text-neutral-400 mx-auto mb-4" />
                <h2 className="text-xl font-semibold text-neutral-900 dark:text-neutral-100 mb-2">
                  No Places in {categoryName}
                  {city ? ` in ${city}` : ''}
                </h2>
                <p className="text-neutral-600 dark:text-neutral-400 mb-6">
                  We don’t have any published listings in this category yet.
                </p>
                <Link
                  href="/place"
                  className="inline-flex items-center text-blue-600 hover:text-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 font-medium"
                >
                  <ArrowLeft className="w-4 h-4 mr-1" />
                  Browse all categories
                </Link>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                {places.map((place) => (
                  <PlaceCard
                    key={place.id}
                    place={place}
                    categoryName={categoryName}
                    shelfRef={`place/category/${categorySlug}`}
                  />
                ))}
              </div>
            )}

            {/* Category-scoped projection proof — a supplement for prospective
                merchants, ordered after the consumer-facing place cards. */}
            {proofProducts && proofProducts.length > 0 && (
              <div className="mt-10">
                <PlaceProductsProofStrip
                  products={proofProducts}
                  categoryName={categoryName}
                  browseHref={`/directory/products?category=${encodeURIComponent(categoryName)}${city ? `&city=${encodeURIComponent(city)}` : ''}`}
                />
              </div>
            )}
          </div>

          <aside className="hidden shrink-0 lg:mt-0 lg:block lg:w-[336px]">
            <div className="lg:sticky lg:top-6">
              <MarketIntelBanner
                variant="tall"
                surfaceType="category"
                teaser={marketIntelTeaser}
              />
            </div>
          </aside>
        </div>
      </div>

      {/* Guide band — the shared 2-col render path (spec R7). */}
      {hasCategoryEnrichmentBand(enrichment) && (
        <div className="bg-white dark:bg-neutral-900 border-t border-neutral-200 dark:border-neutral-800">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12">
            <CategoryEnrichmentBand
              enrichment={enrichment}
              categoryName={categoryName}
              shelfIndex={shelfIndex}
              shelfMode="place"
              city={city}
              state={state}
            />
          </div>
        </div>
      )}

      {/* Info banner — after the guide band, before the CTAs (spec R9). */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-10">
        <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-xl p-6">
          <div className="flex items-start gap-3">
            <Info className="w-5 h-5 text-blue-600 dark:text-blue-400 flex-shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-semibold text-blue-900 dark:text-blue-200 mb-1">
                About These Listings
              </h3>
              <p className="text-sm text-blue-700 dark:text-blue-300">
                These places are assembled from public information such as address,
                phone, and publicly available business data. They are not claimed profiles.
                If you own one of these businesses, you can claim the listing for free and
                correct the details from your dashboard.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Square banner (300x250) — below the disclosure at <lg only; the
          sticky rail owns the impression on desktop (spec R8). */}
      {places.length > 0 && (
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 flex justify-center lg:hidden">
          <MarketIntelBanner
            variant="square"
            surfaceType="category"
            teaser={marketIntelTeaser}
          />
        </div>
      )}

      {/* Footer CTAs — sit directly above the platform footer. */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 grid grid-cols-1 md:grid-cols-2 gap-6">
        <AddBusinessCta
          category={categoryName}
          source={`/place/category/${categorySlug}`}
        />
        <SuggestBusinessCta
          category={categoryName}
          source={`/place/category/${categorySlug}`}
        />
      </div>

      <PoweredByFooter />

      {/* Market Intel sidebar (§12.3) — server-rendered teaser for SEO.
          showBanner=false: the tall slot lives in the right rail, so the
          panel carries only the intelligence cards (one tall slot/page). */}
      <MarketIntelSurfaceSidebar
        surfaceType="category"
        surfaceKey={categorySlug}
        city={city ?? '__all__'}
        state={state ?? null}
        initialTeaser={marketIntelTeaser}
        showBanner={false}
      />
    </div>
  );
}

// ====================
// PlaceCard — compact card for category browse pages
// ====================

function PlaceCard({
  place,
  categoryName,
  shelfRef,
}: {
  place: PlaceListing;
  categoryName: string;
  shelfRef: string;
}) {
  const fullAddress = [place.address, place.city, place.state, place.zipCode]
    .filter(Boolean)
    .join(', ');
  const { status: hoursStatus } = useStoreStatus(place.tenantId ?? undefined, true);
  const statusVisible = resolveStatusVisual(hoursStatus) != null;

  const claimHref = place.claimToken
    ? `/place/claim/${place.claimToken}`
    : '#claim-inquiry';
  // Claimed listings link to their /directory entry — seeds to /place.
  const entryHref = `/${place.listingOrigin === 'claimed' ? 'directory' : 'place'}/${place.slug}?shelf=${encodeURIComponent(shelfRef)}`;

  return (
    <div className="relative bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 overflow-hidden hover:shadow-md motion-safe:transition-shadow h-full flex flex-col">
      {/* Logo — no empty media slab when the seed has no image. */}
      {place.logoUrl && (
        <div className="h-32 bg-gradient-to-br from-blue-50 to-neutral-100 dark:from-blue-900/20 dark:to-neutral-700 flex items-center justify-center">
          <img
            src={place.logoUrl}
            alt={place.businessName}
            className="h-full w-full object-cover"
          />
        </div>
      )}

      {/* Hours sign — hung from the card's top-right corner; over the logo band
          when the seed has one, over the body's top edge when it doesn't. */}
      {statusVisible && (
        <div className="vs-hours-sign-plate absolute top-0 right-4 border border-neutral-800 dark:border-neutral-600 border-t-0 bg-transparent px-2 py-1 shadow-[2px_3px_0_0_rgba(0,0,0,0.14)]">
          <HoursStatusBadge status={hoursStatus} />
        </div>
      )}

      {/* Body */}
      <div className="p-5 flex-1 flex flex-col">
        <div className={`flex items-start justify-between gap-2 mb-2 ${statusVisible && !place.logoUrl ? 'pr-14' : ''}`}>
          <Link
            href={entryHref}
            onClick={() => reportShelfListingClick(shelfRef)}
            className="text-lg font-semibold text-neutral-900 dark:text-neutral-100 hover:text-blue-600 dark:hover:text-blue-400"
          >
            {place.businessName}
          </Link>
          {place.snapEbtReported && (
            <span className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded-full bg-green-50 dark:bg-green-900/30 text-green-700 dark:text-green-400 font-medium flex-shrink-0">
              <ShoppingBasket className="w-3 h-3" />
              SNAP/EBT
            </span>
          )}
        </div>

        {(place.deliveryOffered || place.pickupOffered) && (
          <div className="flex flex-wrap gap-1 mb-2">
            {place.deliveryOffered && (
              <span className="text-xs px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400">
                Delivery
              </span>
            )}
            {place.pickupOffered && (
              <span className="text-xs px-2 py-0.5 rounded-full bg-purple-50 dark:bg-purple-900/30 text-purple-700 dark:text-purple-400">
                Pickup
              </span>
            )}
          </div>
        )}

        <div className="flex items-center gap-1 text-xs text-neutral-500 dark:text-neutral-400 mb-3">
          <Tag className="w-3 h-3" />
          {categoryName}
        </div>

        {/* Hours badge hangs as a sign at the card's top-right corner. */}

        {place.description && (
          <p className="text-sm text-neutral-600 dark:text-neutral-400 line-clamp-2 mb-3">
            {place.description}
          </p>
        )}

        {/* Location + phone */}
        <div className="space-y-1.5 text-sm text-neutral-600 dark:text-neutral-400">
          {fullAddress && (
            <div className="flex items-start gap-2">
              <MapPin className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>{fullAddress}</span>
            </div>
          )}
          {place.phone && (
            <div className="flex items-center gap-2">
              <Phone className="w-4 h-4 flex-shrink-0" />
              <a
                href={`tel:${place.phone}`}
                className="hover:text-neutral-900 dark:hover:text-neutral-200"
              >
                {place.phone}
              </a>
            </div>
          )}
        </div>

        {/* Status message — bottom of the card, above the actions */}
        <HoursStatusMessage status={hoursStatus} className="mt-4" wrap />

        {/* Actions — mt-auto pins the row to the card bottom so CTAs align
            across the grid row regardless of content above. */}
        <div className="mt-auto pt-4 border-t border-neutral-100 dark:border-neutral-700 flex items-center justify-between">
          <Link
            href={entryHref}
            onClick={() => reportShelfListingClick(shelfRef)}
            className="inline-flex items-center rounded-none border border-neutral-800 dark:border-neutral-600 bg-white dark:bg-neutral-900 px-3 py-1.5 text-sm font-medium text-blue-600 dark:text-blue-400 shadow-[2px_3px_0_0_rgba(0,0,0,0.14)] hover:bg-neutral-50 dark:hover:bg-neutral-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:bg-neutral-100 dark:active:bg-neutral-700 motion-safe:transition-colors"
          >
            View details
            <ArrowRight className="w-4 h-4 ml-1" />
          </Link>
          {place.listingOrigin === 'claimed' ? (
            <span
              title="Verified by the owner"
              className="text-xs font-medium text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Claimed
            </span>
          ) : (
            place.claimToken && (
              <Link
                href={claimHref}
                title="Claim to verify your details and keep the listing current"
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Claim this listing
              </Link>
            )
          )}
        </div>

        {/* Disclaimer */}
        {place.publicDisclaimer && (
          <p className="mt-3 text-xs text-neutral-400 dark:text-neutral-500 italic">
            {place.publicDisclaimer.replace('Listed from public directories / SNAP / news. Not a claimed profile.', 'Assembled from public business information. This listing has not been claimed yet.')}
          </p>
        )}
      </div>
    </div>
  );
}
