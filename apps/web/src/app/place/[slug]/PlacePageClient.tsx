'use client';

import { useStoreStatus } from '@/hooks/useStoreStatus';
import { showsListingPhotoGallery } from '@/lib/place-photo-gallery';
import type { DirectoryEntryOptionsState } from '@/services/CapabilityResolutionService';
import type { MarketIntelTeaserSummary } from '@/services/MarketIntelPublicService';
import type { ReferrerShelf, SecondaryShelf, ShelfSiblings } from '@/lib/place-shelves';

import PlaceEntryEditorialLayout from './layouts/PlaceEntryEditorialLayout';
import { PoweredByFooter } from '@/components/PoweredByFooter';

interface PlacePageClientProps {
  slug: string;
  listing: any;
  businessHours: any;
  tenantInfo: any;
  dirEntryOpts: DirectoryEntryOptionsState | null;
  slugForRelated: string;
  /** Server-rendered teaser (§11.5 — crawlable DOM content). */
  marketIntelTeaser?: MarketIntelTeaserSummary | null;
  /** Resolved `?shelf=` referrer — which shelf the shopper came from. */
  referrerShelf?: ReferrerShelf | null;
  /** The seed's secondary categories resolved to live shelves. */
  secondaryShelves?: SecondaryShelf[];
  /** Same-shelf seeds — the "More {shelf} in {city}" onward-navigation rail. */
  shelfSiblings?: ShelfSiblings | null;
}

export default function PlacePageClient({
  slug,
  listing,
  businessHours,
  tenantInfo,
  dirEntryOpts,
  slugForRelated,
  marketIntelTeaser,
  referrerShelf,
  secondaryShelves,
  shelfSiblings,
}: PlacePageClientProps) {
  const tenantId = listing?.tenantId || '';
  const { status: hoursStatus } = useStoreStatus(tenantId, true);

  const baseUrl =
    process.env.NEXT_PUBLIC_WEB_URL ||
    process.env.NEXT_PUBLIC_APP_ORIGIN ||
    (typeof window !== 'undefined' ? window.location.origin : process.env.WEB_URL) ||
    'http://localhost:3000';
  const currentUrl = `${baseUrl}/place/${slug}`;

  const streetAddress = [listing.address, listing.city, listing.state]
    .filter(Boolean)
    .join(', ');
  const fullAddress = listing.zipCode
    ? `${streetAddress}${streetAddress ? ' ' : ''}${listing.zipCode}`
    : streetAddress;
  const claimHref = listing.claimShortCode
    ? `/c/${listing.claimShortCode}`
    : listing.activeClaimToken
      ? `/place/claim/${listing.activeClaimToken}`
      : '/place/about';

  const showsHours = dirEntryOpts?.hoursEnabled ?? true;
  const showsMap = dirEntryOpts?.mapEnabled ?? true;
  const showsLocation = dirEntryOpts?.mapEnabled ?? true;
  const showsContact = dirEntryOpts?.contactEnabled ?? true;
  const showsQr = dirEntryOpts?.qrEnabled ?? true;
  // Store photos. Operator-authored on a seed, so the tenant tier gate is
  // bypassed there — see showsListingPhotoGallery for why it has to be.
  const showsGallery = showsListingPhotoGallery(listing, dirEntryOpts);

  return (
    <>
      <PlaceEntryEditorialLayout
        tenantId={tenantId}
        slug={slug}
        listing={listing}
        businessHours={businessHours}
        hoursStatus={hoursStatus}
        tenantInfo={tenantInfo}
        slugForRelated={slugForRelated}
        dirEntryOpts={dirEntryOpts}
        showsHours={showsHours}
        showsMap={showsMap}
        showsLocation={showsLocation}
        showsContact={showsContact}
        showsQr={showsQr}
        showsGallery={showsGallery}
        currentUrl={currentUrl}
        baseUrl={baseUrl}
        fullAddress={fullAddress}
        claimToken={listing.activeClaimToken}
        publicDisclaimer={listing.publicDisclaimer}
        publicNarrative={marketIntelTeaser?.publicNarrative ?? null}
        marketIntelTeaser={marketIntelTeaser}
        referrerShelf={referrerShelf}
        secondaryShelves={secondaryShelves}
        shelfSiblings={shelfSiblings}
      />
      {/* Platform footer — rendered by the page (not the layout) so it is
          always the last element, after the GBP sections above. */}
      <PoweredByFooter
        note={`${listing.businessName} is listed from public information. This is not a claimed profile and may be incomplete.`}
        businessOwnersHref={claimHref}
        businessOwnersLabel={claimHref === '/place/about' ? 'How claiming works' : 'Claim your free listing'}
      />
    </>
  );
}
