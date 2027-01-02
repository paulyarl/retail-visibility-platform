'use client';

import Link from 'next/link';
import { ArrowRight, MapPin, Phone, ShoppingBasket } from 'lucide-react';

import type { ShelfSiblings } from '@/lib/place-shelves';
import { shelfHrefFor } from '@/lib/place-shelves';
import { reportShelfListingClick } from '@/services/DirectoryPresencePublicService';
import { getPlaceCityShelfUrl } from '@/utils/slug';
import type { PlaceListing } from '@/services/PlacesBrowsePublicService';
import { useStoreStatus } from '@/hooks/useStoreStatus';
import HoursStatusBadge from '@/components/storefront/HoursStatusBadge';
import HoursStatusMessage from '@/components/storefront/HoursStatusMessage';
import { resolveStatusVisual } from '@/lib/store-status';

/**
 * ShelfSiblingsRail — "More {shelf} in {city}" onward-navigation strip on the
 * place entry page (SHELF_TRAFFIC_GROWTH_SPEC P1). Replaces the legacy
 * RelatedStores rail on /place — that rail queried the claimed-tenant
 * directory (logo-gated) and routed shoppers off the /place shelf graph.
 *
 * Links carry `?shelf=` (preserves the shopper's shelf context + the
 * destination's back link) and `&source=related` (the rail shows up as its own
 * line in Entry Sources). Clicks also report `listing_clicked` on the shelf
 * surface — the shelf owns the browsing session.
 */
export default function ShelfSiblingsRail({
  siblings,
  city,
  state,
}: {
  siblings: ShelfSiblings;
  city?: string | null;
  state?: string | null;
}) {
  const { shelfSlug, shelfLabel, cityScoped, places } = siblings;
  if (!places.length) return null;

  const shelfRef = `place/category/${shelfSlug}`;
  // Claimed siblings live on /directory — the shelf graph links both ways.
  const entryHref = (place: PlaceListing) =>
    `/${place.listingOrigin === 'claimed' ? 'directory' : 'place'}/${place.slug}?shelf=${encodeURIComponent(shelfRef)}&source=related`;
  const shelfHref = shelfHrefFor(shelfSlug, cityScoped ? city ?? undefined : undefined, state ?? undefined);
  const pluralShelfLabel = shelfLabel.endsWith('s')
    ? shelfLabel
    : shelfLabel.endsWith('y')
      ? `${shelfLabel.slice(0, -1)}ies`
      : `${shelfLabel}s`;

  return (
    <div className="bg-white border-t">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <div className="flex items-center justify-between mb-6">
          <h2 className="vs-section-plaque text-sm">
            More {pluralShelfLabel}
            {cityScoped && city ? ` in ${city}` : ''}
          </h2>
          <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-1">
            <Link
              href={shelfHref}
              className="text-sm text-blue-600 hover:text-blue-700 font-medium whitespace-nowrap"
            >
              View the full shelf
            </Link>
            {city && state && (
              <Link
                href={getPlaceCityShelfUrl(city, state)}
                className="text-sm text-blue-600 hover:text-blue-700 font-medium whitespace-nowrap"
              >
                Places in {city}
              </Link>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {places.map((place) => (
            <SiblingCard key={place.slug} place={place} href={entryHref(place)} shelfRef={shelfRef} />
          ))}
        </div>
      </div>
    </div>
  );
}

function SiblingCard({
  place,
  href,
  shelfRef,
}: {
  place: PlaceListing;
  href: string;
  shelfRef: string;
}) {
  const streetAddress = [place.address, place.city, place.state]
    .filter(Boolean)
    .join(', ');
  const fullAddress = place.zipCode
    ? `${streetAddress}${streetAddress ? ' ' : ''}${place.zipCode}`
    : streetAddress;
  const { status: hoursStatus } = useStoreStatus(place.tenantId ?? undefined, true);
  const statusVisible = resolveStatusVisual(hoursStatus) != null;

  return (
    <div className="relative rounded-xl border border-neutral-200 p-5 hover:shadow-md transition-shadow h-full flex flex-col">
      {/* Hours sign — hung from the card's top-right corner. */}
      {statusVisible && (
        <div className="vs-hours-sign-plate absolute top-0 right-4 border border-neutral-800 dark:border-neutral-600 border-t-0 bg-transparent px-2 py-1 shadow-[2px_3px_0_0_rgba(0,0,0,0.14)]">
          <HoursStatusBadge status={hoursStatus} />
        </div>
      )}
      <div className={`flex items-start justify-between gap-2 mb-2 ${statusVisible ? 'pr-14' : ''}`}>
        <Link
          href={href}
          onClick={() => reportShelfListingClick(shelfRef)}
          className="text-base font-semibold text-neutral-900 hover:text-blue-600"
        >
          {place.businessName}
        </Link>
        {place.snapEbtReported && (
          <span className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded-full bg-green-50 text-green-700 font-medium flex-shrink-0">
            <ShoppingBasket className="w-3 h-3" />
            SNAP/EBT
          </span>
        )}
      </div>

      {/* Hours badge hangs as a sign at the card's top-right corner. */}

      <div className="space-y-1.5 text-sm text-neutral-600">
        {fullAddress && (
          <div className="flex items-start gap-2">
            <MapPin className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <span>{fullAddress}</span>
          </div>
        )}
        {place.phone && (
          <div className="flex items-center gap-2">
            <Phone className="w-4 h-4 flex-shrink-0" />
            <a href={`tel:${place.phone}`} className="hover:text-neutral-900">
              {place.phone}
            </a>
          </div>
        )}
      </div>

      {/* Status message — bottom of the card */}
      <HoursStatusMessage status={hoursStatus} className="mt-3" />

      <div className="mt-auto pt-3 border-t border-neutral-100">
        <Link
          href={href}
          onClick={() => reportShelfListingClick(shelfRef)}
          className="inline-flex items-center rounded-none border border-neutral-800 bg-white px-3 py-1.5 text-sm font-medium text-blue-600 shadow-[2px_3px_0_0_rgba(0,0,0,0.14)] hover:bg-neutral-50 transition-colors"
        >
          View details
          <ArrowRight className="w-4 h-4 ml-1" />
        </Link>
      </div>
    </div>
  );
}
