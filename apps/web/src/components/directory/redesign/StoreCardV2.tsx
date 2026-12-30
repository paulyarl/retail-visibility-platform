'use client';

/**
 * StoreCardV2 — modern card with banner/logo header, name, category chip,
 * rating, distance badge, open-now HoursStatusBadge, product count,
 * and "Visit Store" button.
 *
 * Reuses useStoreStatus + HoursStatusBadge from existing components.
 * appearance prop toggles card density/size across variants.
 */

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { MapPin, Package, Star, ChevronRight, Navigation } from 'lucide-react';
import { useStoreStatus } from '@/hooks/useStoreStatus';
import { resolveStatusVisual } from '@/lib/store-status';
import HoursStatusBadge from '@/components/storefront/HoursStatusBadge';
import HoursStatusMessage from '@/components/storefront/HoursStatusMessage';
import DemoBadge from '@/components/shared/DemoBadge';
import ListingClaimBadge from '@/components/directory/ListingClaimBadge';
import SuggestionBadge from '@/components/directory/SuggestionBadge';
import { getDirectoryListingUrl } from '@/utils/slug';
import { reportShelfListingClick } from '@/services/DirectoryPresencePublicService';
import type { DirectoryStore } from '@/services/DirectorySingletonService';
import type { DirectoryLayoutKey } from './types';

interface StoreCardV2Props {
  store: DirectoryStore;
  appearance?: DirectoryLayoutKey;
  /** Shelf→entry attribution ref (`<surface>/<type>/<slug>`), e.g.
   *  `directory/home`. Stamps `?shelf=` on internal entry links and
   *  self-reports `listing_clicked`. */
  shelfRef?: string;
}

export default function StoreCardV2({
  store,
  appearance = 'discovery',
  shelfRef,
}: StoreCardV2Props) {
  const router = useRouter();
  const { status: hoursStatus } = useStoreStatus(store.tenantId, true);
  // A resolvable status counts as banner content — the OPEN/CLOSED sign hangs
  // from the band's top edge, so the slim strip must stay even with no media.
  const statusVisible = resolveStatusVisual(hoursStatus) != null;

  const isImmersive = appearance === 'immersive';
  const isEditorial = appearance === 'editorial';

  // Directory cards always land on the entry page (directory for claimed
  // tenants, place for unclaimed seeds) — never the store's external website,
  // so a listing with a website can't leak shoppers off-platform.
  const baseEntryUrl = getDirectoryListingUrl(store);
  const entryUrl = shelfRef
    ? `${baseEntryUrl}${baseEntryUrl.includes('?') ? '&' : '?'}shelf=${encodeURIComponent(shelfRef)}`
    : baseEntryUrl;

  // Shelf → entry click-through — self-reported from the ref this card carries.
  const handleEntryClick = () => reportShelfListingClick(shelfRef);

  const formatRating = (rating: number) =>
    rating > 0 ? rating.toFixed(1) : 'New';

  const logoUrl = store.logoUrl || store.logo;
  const bannerUrl = store.bannerUrl || store.coverImage;

  const formattedAddress = [store.address, store.city, store.state, store.zipCode]
    .filter(Boolean)
    .join(', ');

  const handleDirectoryClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    reportShelfListingClick(shelfRef);
    router.push(entryUrl);
  };

  // Compact layout for immersive — always links to directory entry page
  if (isImmersive) {
    return (
      <Link
        href={entryUrl}
        onClick={handleEntryClick}
        className="block group focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 dark:focus:ring-offset-neutral-950 rounded-xl"
      >
        <div className="flex items-start gap-3 p-3 bg-white dark:bg-neutral-900 rounded-xl border border-neutral-200 dark:border-neutral-800 hover:shadow-md transition-shadow duration-200">
          {/* Logo */}
          <div className="w-14 h-14 shrink-0 rounded-lg overflow-hidden bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center">
            {logoUrl ? (
              <img
                src={logoUrl}
                alt={store.businessName}
                className="w-full h-full object-cover"
                loading="lazy"
              />
            ) : (
              <Package className="w-6 h-6 text-neutral-300 dark:text-neutral-600" />
            )}
          </div>

          {/* Content */}
          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 truncate flex items-center gap-1.5">
                {store.businessName}
                {store.isDemo && <DemoBadge isDemo={store.isDemo} demoExpiresAt={store.demoExpiresAt} size="sm" />}
              </h3>
              {store.distance != null && (
                <span className="text-xs text-blue-600 dark:text-blue-400 font-medium shrink-0">
                  {store.distance.toFixed(1)} mi away
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {store.primaryCategory && (
                <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                  {store.primaryCategory}
                </p>
              )}
              <ListingClaimBadge listingOrigin={store.listingOrigin} isClaimed={store.isClaimed} />
              <SuggestionBadge listingOrigin={store.listingOrigin} communitySuggested={store.communitySuggested} />
            </div>
            <div className="flex items-center gap-2 mt-1">
              {store.ratingAvg > 0 && (
                <span className="flex items-center gap-0.5 text-xs">
                  <Star className="w-3 h-3 text-amber-400 fill-amber-400" />
                  <span className="font-medium text-neutral-700 dark:text-neutral-300">
                    {formatRating(store.ratingAvg)}
                  </span>
                </span>
              )}
              <HoursStatusBadge status={hoursStatus} size="xs" />
            </div>
            <HoursStatusMessage status={hoursStatus} className="mt-1" />
          </div>
        </div>
      </Link>
    );
  }

  // Standard grid/editorial card
  const cardSize = isEditorial ? 'sm:col-span-1' : '';

  return (
    <Link
      href={entryUrl}
      onClick={handleEntryClick}
      className={`block group focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 dark:focus:ring-offset-neutral-950 rounded-2xl ${cardSize}`}
    >
      <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 overflow-hidden shadow-sm hover:shadow-lg hover:-translate-y-0.5 transition-shadow duration-200 h-full flex flex-col">
        {/* Banner / Logo header */}
        <div
          className={`relative ${
            isEditorial ? 'aspect-[16/10]' : 'aspect-video'
          } bg-neutral-100 dark:bg-neutral-800 overflow-hidden ${
            !bannerUrl && !logoUrl
              ? (store.isPromoted || store.isFeatured || statusVisible)
                ? 'vs-store-card-no-media'
                : 'vs-store-card-no-media-plain'
              : ''
          }`}
        >
          {bannerUrl ? (
            <img
              src={bannerUrl}
              alt={store.businessName}
              className="w-full h-full object-cover"
              loading="lazy"
            />
          ) : logoUrl ? (
            <div className="w-full h-full flex items-center justify-center p-6">
              <img
                src={logoUrl}
                alt={store.businessName}
                className="max-w-full max-h-full object-contain"
                loading="lazy"
              />
            </div>
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <Package className="w-12 h-12 text-neutral-300 dark:text-neutral-600" />
            </div>
          )}

          {/* Hours sign — hung centered from the band's top edge; the corners
              belong to Sponsored/Featured (left) and distance (right). Must
              stay AFTER the media nodes — .vs-store-card-no-media > div:first-child
              hides the package placeholder, and first position steals that rule. */}
          {statusVisible && (
            <div className="vs-hours-sign-plate absolute top-0 left-1/2 -translate-x-1/2 border border-neutral-800 dark:border-neutral-600 border-t-0 bg-transparent px-2 py-1 shadow-[2px_3px_0_0_rgba(0,0,0,0.14)]">
              <HoursStatusBadge status={hoursStatus} />
            </div>
          )}

          {/* Promoted badge */}
          {store.isPromoted && (
            <span className={`absolute top-3 left-3 inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-semibold text-white shadow-sm ${
              store.promotionTier === 'featured' ? 'bg-blue-700' :
              store.promotionTier === 'premium' ? 'bg-blue-600' :
              'bg-amber-500'
            }`}>
              <Star className="w-3 h-3 fill-white" />
              Sponsored
            </span>
          )}

          {/* Featured badge */}
          {store.isFeatured && !store.isPromoted && (
            <span className="absolute top-3 left-3 inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-semibold bg-amber-500 text-white shadow-sm">
              <Star className="w-3 h-3 fill-white" />
              Featured
            </span>
          )}

        </div>

        {/* Content — flex column + gap (space-y would override mt-auto on the
            CTA row, so the spacing utility is gap instead). */}
        <div className="p-4 flex-1 flex flex-col gap-2">
          {/* Name + Rating */}
          <div className="flex items-start justify-between gap-2">
            <h3
              className={`font-semibold text-neutral-900 dark:text-neutral-100 line-clamp-2 flex-1 flex items-center gap-1.5 ${
                isEditorial ? 'text-lg tracking-tight' : 'text-base'
              }`}
            >
              {store.businessName}
              {store.isDemo && <DemoBadge isDemo={store.isDemo} demoExpiresAt={store.demoExpiresAt} size="sm" />}
            </h3>
            {store.ratingAvg > 0 && (
              <div className="flex items-center gap-1 shrink-0">
                <Star className="w-4 h-4 text-amber-400 fill-amber-400" />
                <span className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                  {formatRating(store.ratingAvg)}
                </span>
                {(store.reviewCount || store.ratingCount) && (
                  <span className="text-xs text-neutral-400">
                    ({store.reviewCount || store.ratingCount})
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Category chip + claim state */}
          <div className="flex items-center gap-2 flex-wrap">
            {store.primaryCategory && (
              <span className="inline-block px-2 py-0.5 rounded-full text-xs font-medium bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300">
                {store.primaryCategory}
              </span>
            )}
            <ListingClaimBadge listingOrigin={store.listingOrigin} isClaimed={store.isClaimed} />
              <SuggestionBadge listingOrigin={store.listingOrigin} communitySuggested={store.communitySuggested} />
          </div>

          {/* Location + Hours — full street line, ellipsis past the distance */}
          <div className="flex items-center gap-2 flex-nowrap">
            <span className="flex items-center gap-1 min-w-0 flex-1 text-sm text-neutral-500 dark:text-neutral-400">
              <MapPin className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {formattedAddress || 'Location not available'}
              </span>
            </span>
            {store.distance != null && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-300 shrink-0">
                <Navigation className="w-3 h-3" />
                {store.distance.toFixed(1)} mi away
              </span>
            )}
          </div>
          <HoursStatusMessage status={hoursStatus} />

          {/* Product count + CTA — hide the stat when the store has no products;
              mt-auto pins the row to the card bottom so CTAs align across a
              grid row no matter how much content sits above. */}
          <div className="flex items-center justify-between pt-2 mt-auto">
            {Number(store.productCount) > 0 && (
              <span className="flex items-center gap-1 text-sm text-neutral-500 dark:text-neutral-400">
                <Package className="w-3.5 h-3.5" />
                {store.productCount}{' '}
                {Number(store.productCount) === 1 ? 'product' : 'products'}
              </span>
            )}
            <button
              onClick={handleDirectoryClick}
              className="ml-auto inline-flex items-center gap-1 rounded-none border border-neutral-800 dark:border-neutral-600 bg-white dark:bg-neutral-900 px-3 py-1.5 text-sm font-medium text-blue-600 dark:text-blue-400 shadow-[2px_3px_0_0_rgba(0,0,0,0.14)] hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors"
            >
              Visit Store
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </Link>
  );
}
