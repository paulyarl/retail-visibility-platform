'use client';

import Link from 'next/link';
import {
  ArrowRight,
  MapPin,
  Phone,
  ShieldCheck,
  ShoppingBasket,
  Tag,
} from 'lucide-react';

import { reportShelfListingClick } from '@/services/DirectoryPresencePublicService';
import { useStoreStatus } from '@/hooks/useStoreStatus';
import HoursStatusBadge from '@/components/storefront/HoursStatusBadge';
import HoursStatusMessage from '@/components/storefront/HoursStatusMessage';
import EmojiIcon from '@/components/shared/EmojiIcon';
import { resolveStatusVisual } from '@/lib/store-status';

export interface ShelfPlaceCardListing {
  tenantId?: string | null;
  businessName: string;
  slug: string;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  zipCode?: string | null;
  phone?: string | null;
  logoUrl?: string | null;
  /** platform_categories.icon_emoji — a seed with no logo adopts its
   *  category's icon as the card's avatar. */
  iconEmoji?: string | null;
  description?: string | null;
  snapEbtReported?: boolean;
  deliveryOffered?: boolean;
  pickupOffered?: boolean;
  publicDisclaimer?: string | null;
  listingOrigin?: string | null;
  claimToken?: string | null;
}

export interface ShelfPlaceCardProps {
  place: ShelfPlaceCardListing;
  /** Attribution ref for the shelf that rendered the card. */
  shelfRef: string;
  /** Shelf/context line — category shelves pass their category label; grouped
   *  city shelves omit it because the surrounding section already names it. */
  contextLabel?: string | null;
  className?: string;
}

/**
 * ShelfPlaceCard — the shared business-card contract for /place category and
 * city shelves. The card is not one giant link: the name and primary action
 * enter the listing, the phone number is a direct tel: action, and claim state
 * is a secondary affordance. Keeping that grammar in one component prevents
 * the two shelf types from training different mobile interactions.
 */
export default function ShelfPlaceCard({
  place,
  shelfRef,
  contextLabel,
  className = '',
}: ShelfPlaceCardProps) {
  const streetAddress = [place.address, place.city, place.state]
    .filter(Boolean)
    .join(', ');
  const fullAddress = place.zipCode
    ? `${streetAddress}${streetAddress ? ' ' : ''}${place.zipCode}`
    : streetAddress;
  const { status: hoursStatus } = useStoreStatus(place.tenantId ?? undefined, true);
  const statusVisible = resolveStatusVisual(hoursStatus) != null;

  const claimHref = place.claimToken ? `/place/claim/${place.claimToken}` : '#claim-inquiry';
  // Claimed listings link to their /directory entry — seeds to /place.
  const entryHref = `/${place.listingOrigin === 'claimed' ? 'directory' : 'place'}/${place.slug}?shelf=${encodeURIComponent(shelfRef)}`;

  return (
    <div className={`relative bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 overflow-hidden hover:shadow-md motion-safe:transition-shadow h-full flex flex-col ${className}`}>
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

      <div className="p-5 flex-1 flex flex-col">
        <div className={`flex items-start justify-between gap-2 mb-2 ${statusVisible && !place.logoUrl ? 'pr-14' : ''}`}>
          <div className="flex items-start gap-2.5 min-w-0">
            {!place.logoUrl && place.iconEmoji && (
              <div className="w-9 h-9 rounded-lg bg-neutral-100 dark:bg-neutral-700 flex items-center justify-center flex-shrink-0 text-lg">
                <EmojiIcon emoji={place.iconEmoji} alt={contextLabel || 'category'} className="w-5 h-5" />
              </div>
            )}
            <Link
              href={entryHref}
              onClick={() => reportShelfListingClick(shelfRef)}
              className="text-lg font-semibold text-neutral-900 dark:text-neutral-100 hover:text-blue-600 dark:hover:text-blue-400"
            >
              {place.businessName}
            </Link>
          </div>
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

        {contextLabel && (
          <div className="flex items-center gap-1 text-xs text-neutral-500 dark:text-neutral-400 mb-3">
            <Tag className="w-3 h-3" />
            {contextLabel}
          </div>
        )}

        {place.description && (
          <p className="text-sm text-neutral-600 dark:text-neutral-400 line-clamp-2 mb-3">
            {place.description}
          </p>
        )}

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
                className="inline-flex min-h-11 items-center hover:text-neutral-900 dark:hover:text-neutral-200"
              >
                {place.phone}
              </a>
            </div>
          )}
        </div>

        <HoursStatusMessage status={hoursStatus} className="mt-4" wrap />

        {/* Actions — mt-auto pins the row to the card bottom so CTAs align
            across the grid row regardless of content above. */}
        <div className="mt-auto pt-4 border-t border-neutral-100 dark:border-neutral-700 flex items-center justify-between gap-3">
          <Link
            href={entryHref}
            onClick={() => reportShelfListingClick(shelfRef)}
            className="inline-flex min-h-11 items-center rounded-none border border-neutral-800 dark:border-neutral-600 bg-white dark:bg-neutral-900 px-3 py-1.5 text-sm font-medium text-blue-600 dark:text-blue-400 shadow-[2px_3px_0_0_rgba(0,0,0,0.14)] hover:bg-neutral-50 dark:hover:bg-neutral-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:bg-neutral-100 dark:active:bg-neutral-700 motion-safe:transition-colors"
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
                className="inline-flex min-h-11 items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Claim this listing
              </Link>
            )
          )}
        </div>

        {place.publicDisclaimer && (
          <p className="mt-3 text-xs text-neutral-400 dark:text-neutral-500 italic">
            {place.publicDisclaimer.replace('Listed from public directories / SNAP / news. Not a claimed profile.', 'Assembled from public business information. This listing has not been claimed yet.')}
          </p>
        )}
      </div>
    </div>
  );
}
