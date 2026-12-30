'use client';

import Link from 'next/link';
import { ArrowRight, MapPin, Phone, ShoppingBasket } from 'lucide-react';

import type { ShelfSiblings } from '@/lib/place-shelves';
import { shelfHrefFor } from '@/lib/place-shelves';
import { reportShelfListingClick } from '@/services/DirectoryPresencePublicService';
import type { PlaceListing } from '@/services/PlacesBrowsePublicService';
import { useStoreStatus } from '@/hooks/useStoreStatus';
import HoursStatusBadge from '@/components/storefront/HoursStatusBadge';
import HoursStatusMessage from '@/components/storefront/HoursStatusMessage';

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

  return (
    <div className="bg-white border-t">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <div className="flex items-center justify-between mb-6">
          <h2 className="vs-section-plaque text-sm">
            More {shelfLabel}
            {cityScoped && city ? ` in ${city}` : ''}
          </h2>
          <Link
            href={shelfHref}
            className="text-sm text-blue-600 hover:text-blue-700 font-medium whitespace-nowrap"
          >
            View the full shelf →
          </Link>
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
  const fullAddress = [place.address, place.city, place.state, place.zipCode]
    .filter(Boolean)
    .join(', ');
  const { status: hoursStatus } = useStoreStatus(place.tenantId ?? undefined, true);

  return (
    <div className="rounded-xl border border-neutral-200 p-5 hover:shadow-md transition-shadow">
      <div className="flex items-start justify-between gap-2 mb-2">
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

      {/* Hours Badge - Status */}
      <div className="mb-2">
        <HoursStatusBadge status={hoursStatus} />
      </div>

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

      <div className="mt-4 pt-3 border-t border-neutral-100">
        <Link
          href={href}
          onClick={() => reportShelfListingClick(shelfRef)}
          className="text-sm font-medium text-blue-600 hover:text-blue-700 inline-flex items-center"
        >
          View details
          <ArrowRight className="w-4 h-4 ml-1" />
        </Link>
      </div>
    </div>
  );
}
