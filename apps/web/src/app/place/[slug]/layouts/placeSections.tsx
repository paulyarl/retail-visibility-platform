'use client';

import React from 'react';
import Link from 'next/link';
import { Clock, MapPin, Navigation, Phone, ShieldCheck, Tag } from 'lucide-react';
import { getCategoryUrl, getPlaceCityShelfUrl } from '@/utils/slug';

import ShelfSiblingsRail from '@/components/place/ShelfSiblingsRail';
import ChainLocationsStrip from '@/components/directory/ChainLocationsStrip';
import DirectoryPhotoGalleryDisplay from '@/components/directory/DirectoryPhotoGalleryDisplay';
import { showsSeedAuthoredSurface } from '@/lib/place-photo-gallery';
import { isUnclaimedSeedListing } from '@/lib/directory-seed';
import GoogleMapEmbed from '@/components/shared/GoogleMapEmbed';
import BusinessHoursCollapsible from '@/components/storefront/BusinessHoursCollapsible';
import { HoursStatusBadge } from '@/components/storefront/HoursStatusBadge';
import { HoursStatusMessage } from '@/components/storefront/HoursStatusMessage';
import type { HoursStatusData } from '@/lib/store-status';
import ContactInformationCollapsible from '@/components/directory/ContactInformationCollapsible';
import { TenantQRCode } from '@/components/public/TenantQRCode';
import LastViewed from '@/components/directory/LastViewed';
import SuggestBusinessCta from '@/components/directory/SuggestBusinessCta';
import UnclaimedDirectoryBanner from '@/components/directory/UnclaimedDirectoryBanner';
import AddBusinessCta from '@/components/directory/AddBusinessCta';
import ListingAttributeSections from '@/components/directory/ListingAttributeSections';
import { fulfillmentFromListing } from '@/lib/attribute-column-facts';
import SuggestionBadge from '@/components/directory/SuggestionBadge';
import CouponSpotlight from '@/components/storefront/CouponSpotlight';
import FlyerSection from '@/components/storefront/FlyerSection';
import PublicInquiryForm from '@/components/crm/PublicInquiryForm';
import { MarketIntelSidebar } from '@/components/place/MarketIntelSidebar';
import ShelfSlotsPreview from '@/components/place/ShelfSlotsPreview';
import { GbpReviewsSection } from '@/components/gbp/GbpReviewsSection';
import { CuratedPublicReviewsSection } from '@/components/reviews/CuratedPublicReviewsSection';
import { GbpPostsSection } from '@/components/gbp/GbpPostsSection';
import { GbpPhotoGallerySection } from '@/components/gbp/GbpPhotoGallerySection';
import DirectoryKeywordTags from '@/components/directory/DirectoryKeywordTags';

import { mergeWithDefaults } from '@/lib/page-sections/defaults';
import { buildPlaceNav } from '@/lib/page-sections/nav';
import { partitionEntrySections, EntryZoneSpec } from '@/app/directory/[slug]/layouts/entrySections';
import type { SectionInstance } from '@/lib/page-sections/types';
import { useQrScanTracking } from '@/hooks/useQrScanTracking';
import { useDirectoryPresenceTracking } from '@/hooks/useDirectoryPresenceTracking';
import type { PlaceEntryEditorialLayoutProps } from './PlaceEntryEditorialLayout';

/** Place section context — layout props plus derived claim/shelf fields. */
export interface PlaceSectionCtx extends PlaceEntryEditorialLayoutProps {
  claimHref: string;
  hasClaimToken: boolean;
  disclaimer: string;
  displayCategory: string | null;
  primaryColor: string | null;
  trackClaimClick: () => void;
  trackCallClick: () => void;
  trackKeywordClick: (keyword: string) => void;
  trackCategoryClick: (detail: string) => void;
  trackExternalClick: (destination: string) => void;
  trackEmailClick: () => void;
}

/** Place entry zones — left content col, right NAP col, full-width funnel, trailing strips. */
export const PLACE_ZONE_SPEC: EntryZoneSpec = {
  hero: ['place-header'],
  top: ['coupons', 'flyer', 'unclaimed-banner'],
  main: ['map', 'contact', 'provenance', 'gallery'],
  // Onward shelf navigation lives in the right rail directly under Store
  // Hours — the category/location pattern (explore stacked right) applied
  // to the entry surface: browse chips first, related searches beneath.
  sidebar: ['hours', 'browse-places', 'keywords', 'attributes'],
  full: ['shelf-siblings', 'claim-card', 'shelf-slots', 'market-intel', 'claim-inquiry', 'gbp-reviews', 'curated-reviews', 'gbp-posts', 'gbp-photos'],
  trailing: ['chain-locations', 'last-viewed', 'suggest-add'],
  rest: 'full',
};

/**
 * Map the listing's public `shelfItems` (sanitized projection of the seed's
 * observed_assets — emitted by GET /api/directory/:slug) into preview items.
 * The tag is honest framing ("Shoppers mention"/"Commonly carried") derived
 * from where the item was observed — never a stock/price claim.
 */
function mapShelfItems(
  shelfItems: Array<{ name: string; evidence?: string | null; observedOn?: string | null; confidence?: string | null }> | null | undefined,
): { name: string; tag: string; evidence?: string | null }[] | undefined {
  if (!Array.isArray(shelfItems) || shelfItems.length === 0) return undefined;
  const tagFor = (it: { observedOn?: string | null }) =>
    it.observedOn === 'reviews' ? 'Shoppers mention' : 'Commonly carried';
  return shelfItems.map((it) => ({
    name: it.name,
    tag: tagFor(it),
    evidence: it.evidence ?? null,
  }));
}

/**
 * Status shown in the Store Status slot before `useStoreStatus` resolves —
 * a seed with no hours anywhere renders this from first paint, matching the
 * card's "NO HOURS / Hours not listed yet" state.
 */
const UNLISTED_HOURS_STATUS: HoursStatusData = { status: 'unlisted', label: 'Hours not listed yet' };

/**
 * Short platform redirect rendered by the Directions links — the route
 * handler resolves the address + records directions_clicked server-side
 * and 307s to Google, so the status bar shows a short visibleshelf URL.
 */
function directionsHref(slug: string): string {
  return `/place/${encodeURIComponent(slug)}/directions`;
}

export const PLACE_SECTION_RENDERERS: Record<string, (c: PlaceSectionCtx, props?: Record<string, unknown>) => React.ReactNode> = {
  'place-header': (c) => (
    <>
      <div className="-mt-4 space-y-6">
        <div className="flex items-center gap-4">
          {c.listing.logoUrl && showsSeedAuthoredSurface(c.listing, c.dirEntryOpts?.canShowLogo) && (
            <img src={c.listing.logoUrl} alt={c.listing.businessName} className="w-20 h-20 rounded-xl object-cover border-2 border-white/20" />
          )}
          <div>
            <h1 className="text-4xl sm:text-5xl font-bold tracking-tight">{c.listing.displayName || c.listing.businessName}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              {c.displayCategory && (
                <p className="text-white/80 text-lg">{c.displayCategory}</p>
              )}
              {c.listing.isClaimed ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-green-500/20 border border-green-500/40 text-sm font-medium text-green-300">
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  Claimed
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-yellow-500/20 border border-yellow-500/40 text-sm font-medium text-yellow-300">
                  <span className="w-2 h-2 rounded-full bg-yellow-400" aria-hidden="true" />
                  Unclaimed listing
                </span>
              )}
              <SuggestionBadge listingOrigin={c.listing.listingOrigin} communitySuggested={c.listing.communitySuggested} variant="onDark" />
            </div>
          </div>
        </div>
      </div>
      {(c.showsHours || c.listing.phone || c.listing.address) && (
        <div className="mt-5 flex flex-wrap items-center gap-2">
          {c.showsHours && (
            <HoursStatusBadge status={c.hoursStatus ?? UNLISTED_HOURS_STATUS} animate={false} />
          )}
          {c.listing.phone && (
            <a
              href={`tel:${c.listing.phone}`}
              onClick={c.trackCallClick}
              className="inline-flex min-h-11 items-center gap-1.5 px-3 py-2 rounded-full bg-white/10 hover:bg-white/20 border border-white/30 font-medium text-white/90 hover:text-white transition-colors"
            >
              <Phone className="w-4 h-4" />
              Call
            </a>
          )}
          {(c.fullAddress || c.listing.address) && (
            <a
              href={directionsHref(c.slug)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => c.trackExternalClick('directions')}
              className="inline-flex min-h-11 items-center gap-1.5 px-3 py-2 rounded-full bg-white/10 hover:bg-white/20 border border-white/30 font-medium text-white/90 hover:text-white transition-colors"
            >
              <Navigation className="w-4 h-4" />
              Directions
            </a>
          )}
          {c.showsHours && (
            // Button, not an anchor — the section scroll is JS anyway (same
            // pattern as the directory entry Hours pill), and an href would
            // echo the full current URL + #store-hours in the status bar.
            // replaceState keeps the deep-link affordance.
            <button
              type="button"
              onClick={() => {
                document.getElementById('store-hours')?.scrollIntoView({ behavior: 'smooth' });
                history.replaceState(null, '', '#store-hours');
              }}
              className="inline-flex min-h-11 items-center gap-1.5 px-3 py-2 rounded-full bg-white/10 hover:bg-white/20 border border-white/30 font-medium text-white/90 hover:text-white transition-colors"
            >
              <Clock className="w-4 h-4" />
              Hours
            </button>
          )}
        </div>
      )}
    </>
  ),

  coupons: (c) => (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 -mt-4 relative z-20 mb-4">
      <CouponSpotlight tenantId={c.tenantId} variant="banner" />
    </section>
  ),

  flyer: (c) => (
    <FlyerSection tenantSlug={c.tenantId} tenantId={c.tenantId} surface="place" />
  ),

  'unclaimed-banner': (c) =>
    !c.listing.isClaimed && (
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-20 mb-4">
        <UnclaimedDirectoryBanner businessName={c.listing.businessName} claimHref={c.claimHref} onClaimClick={c.trackClaimClick} />
      </section>
    ),

  gallery: (c) =>
    c.showsGallery && (
      <DirectoryPhotoGalleryDisplay
        listing={{ id: c.slug, business_name: c.listing.businessName, is_directory_published: true }}
        isPublished={true}
      />
    ),

  map: (c) =>
    c.showsMap && c.listing.address && (
      <div id="location" className="bg-white rounded-xl p-6 border border-neutral-200 shadow-sm scroll-mt-24">
        <h3 className="vs-section-plaque text-sm mb-4">Location</h3>
        <GoogleMapEmbed
          address={c.fullAddress || c.listing.address}
          businessName={c.listing.businessName}
          directionsHref={directionsHref(c.slug)}
        />
      </div>
    ),

  contact: (c) => {
    if (!c.showsContact) return null;
    const whatsappCtaNumber =
      // WHATSAPP_PUBLIC_CTA_SPEC: place surfaces emit the CTA only for
      // claimed/owner-controlled listings. /place redirects claimed
      // listings to /directory — latent by design.
      !isUnclaimedSeedListing(c.listing) && c.dirEntryOpts?.whatsappEnabled
        ? (c.dirEntryOpts?.whatsappCtaNumber ?? null)
        : null;
    // P1-6: the address lives in the Location/map card — the Contact card
    // carries contact methods only. When the map is hidden the address moves
    // here instead of vanishing; when neither exists the card doesn't render
    // at all rather than repeating the map or framing an empty card.
    const addressHere = c.showsLocation ? '' : c.fullAddress;
    const hasMethods = !!(c.listing.phone || c.listing.email || whatsappCtaNumber);
    if (!hasMethods && !addressHere) return null;
    return (
      <div id="contact" className="scroll-mt-24">
        <ContactInformationCollapsible
          tenant={c.listing}
          fullAddress={addressHere}
          initialExpanded={true}
          isRetailStore={true}
          onPhoneClick={c.trackCallClick}
          onEmailClick={c.trackEmailClick}
          onWhatsappClick={() => c.trackExternalClick('whatsapp')}
          whatsappCtaNumber={whatsappCtaNumber}
        />
      </div>
    );
  },

  // The free-report square is folded into the consolidated Market Intel
  // module below the shopper content; it no longer interrupts the utility
  // column between contact and hours.
  'market-intel-square': () => null,

  hours: (c) =>
    c.showsHours && (
      <div id="store-hours" className="scroll-mt-24">
        {c.businessHours ? (
          <BusinessHoursCollapsible businessHours={c.businessHours} isRetailStore={true} compact status={c.hoursStatus} defaultExpanded={false} />
        ) : (
          // No hours anywhere in the chain — keep the slot and turn it into
          // the claim hook instead of dropping the section (matches the
          // card's explicit "unlisted" state).
          <div className="bg-white rounded-lg border border-neutral-200 p-4">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <h2 className="text-lg font-semibold text-neutral-900">Store Hours</h2>
              <HoursStatusBadge status={c.hoursStatus ?? UNLISTED_HOURS_STATUS} animate={false} />
            </div>
            <HoursStatusMessage status={c.hoursStatus ?? UNLISTED_HOURS_STATUS} className="mt-1" />
            {!c.listing.isClaimed && (
              <p className="mt-3 text-xs text-neutral-600 leading-relaxed">
                Is this your store?{' '}
                <a href={c.claimHref} onClick={c.trackClaimClick}
                  className="text-blue-600 hover:underline font-medium">
                  Claim your free listing
                </a>{' '}
                to add your hours. Open, closed, and holiday hours then show here and on every card where shoppers browse.
              </p>
            )}
          </div>
        )}
      </div>
    ),

  attributes: (c) => (
    <ListingAttributeSections attributes={c.listing.attributes} fulfillment={fulfillmentFromListing(c.listing)} tone="editorial" claimUrl={c.claimHref} collapsedAfter={8} />
  ),

  provenance: (c) => {
    // Narrative source resolution (migration 383): owner-chosen copy outranks
    // the audit-composed narrative; 'auto' keeps the richer audit narrative
    // first, falling back to the listing text. When no narrative exists the
    // compact unclaimed strip above already carries the provenance disclosure,
    // so this section renders nothing rather than repeating it.
    const ownerWins = c.listing.descriptionSource === 'owner' && !!c.listing.description;
    const narrative = ownerWins
      ? c.listing.description
      : c.publicNarrative || c.listing.description || null;
    if (!narrative) return null;
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <section className="bg-white rounded-xl p-6 border border-neutral-200 shadow-sm">
          <h2 className="vs-section-plaque text-sm mb-3">About this listing</h2>
          <p className="text-neutral-700 leading-relaxed whitespace-pre-line">{narrative}</p>
        </section>
      </div>
    );
  },

  // The listing's composed keyword vocabulary (campaign/intelligence-profile
  // projection — same source the /directory keyword chips read). `key:value`
  // annotations (neighborhood:, origin_country:) strip to their value like the
  // meta tag does. Unclaimed seeds get the "claim to tune" hook.
  keywords: (c) =>
    Array.isArray(c.listing.keywords) && c.listing.keywords.length > 0 && (
      <section className="bg-white rounded-lg border border-neutral-200 p-4">
        <h2 className="vs-section-plaque text-sm mb-3">Related searches</h2>
        <DirectoryKeywordTags
          keywords={c.listing.keywords.map((kw: string) =>
            kw.includes(':') ? kw.split(':').slice(1).join(':') : kw,
          )}
          onKeywordClick={c.trackKeywordClick}
        />
      </section>
    ),

  // Owner claim CTA + share QR — the page's one consolidated owner block.
  // The product-slot example is collapsed inside the block instead of taking
  // a second full-width promotional band.
  'claim-card': (c) =>
    (!c.listing.isClaimed || c.showsQr) && (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mb-6">
        <section className="bg-white rounded-xl p-6 border border-neutral-200 shadow-sm">
          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6">
            <div className="max-w-xl">
              <h2 className="vs-section-plaque text-sm mb-3">
                {c.listing.isClaimed ? 'Share this listing' : 'Own this business?'}
              </h2>
              {!c.listing.isClaimed && (
                <>
                  <p className="text-neutral-600 leading-relaxed">
                    Claiming is free. Verify the details, update hours, add a photo,
                    pick your own web address, and put up to 5 products on the map
                    where shoppers browse.
                  </p>
                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    <a href={c.claimHref} onClick={c.trackClaimClick}
                      className="inline-flex min-h-11 items-center gap-2 px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors font-semibold justify-center">
                      <ShieldCheck className="w-5 h-5" /> Claim your free listing
                    </a>
                    <Link href="/place/about" className="inline-flex min-h-11 items-center text-sm text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 font-medium">
                      See what claiming includes
                    </Link>
                  </div>
                  <details className="mt-5 group">
                    <summary className="cursor-pointer list-none select-none inline-flex min-h-11 items-center text-sm font-medium text-blue-600 hover:text-blue-700">
                      See example product slots
                    </summary>
                    <div className="mt-3">
                      <ShelfSlotsPreview
                        className="w-full max-w-sm"
                        items={mapShelfItems(c.listing.shelfItems)}
                      />
                    </div>
                  </details>
                </>
              )}
            </div>
            {c.showsQr && (
              <div className="flex flex-col items-center lg:pl-6 lg:border-l lg:border-neutral-200">
                <TenantQRCode
                  url={c.currentUrl}
                  tenantId={c.listing.tenantId}
                  label="Share this listing"
                  downloadName={c.listing.businessName?.toLowerCase().replace(/[^a-z0-9]/g, '-')}
                  size={120}
                  showDownload={true}
                  pageType="directory"
                  isPublic
                  hideBadges
                />
              </div>
            )}
          </div>
        </section>
      </div>
    ),

  // Folded into the consolidated owner block above.
  'shelf-slots': () => null,

  'market-intel': (c) =>
    isUnclaimedSeedListing(c.listing) && !c.listing.isClaimed && (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mb-6">
        <MarketIntelSidebar
          slug={c.slug}
          initialTeaser={c.marketIntelTeaser}
          activeClaimToken={c.claimToken}
          seedId={c.listing.seedId}
          reportShortCode={c.listing.claimShortCode}
          qrStyle={c.listing.qrStyle}
          logoUrl={c.listing.logoUrl}
        />
      </div>
    ),

  'claim-inquiry': (c) =>
    !c.hasClaimToken && !c.listing.isClaimed && (
      <div id="claim-inquiry" className="max-w-3xl mx-auto px-6 py-12 scroll-mt-8">
        <div className="bg-white rounded-xl p-8 border border-neutral-200 shadow-sm">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-lg bg-blue-100 flex items-center justify-center flex-shrink-0">
              <ShieldCheck className="w-5 h-5 text-blue-600" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-neutral-900">Are you the business owner?</h2>
              <p className="text-sm text-neutral-500">
                Send us a message and we&apos;ll help you claim this listing for free.
              </p>
            </div>
          </div>
          <PublicInquiryForm
            tenantId="platform"
            tenantName="VisibleShelf"
            sourceLabel="Place Claim Request"
            sourceTag="place_claim_request"
            listingId={c.listing.id}
            defaultSubject={`Claim request — ${c.listing.businessName}`}
            collapsedTitle="Request claim access"
            collapsedSubtitle="Tell us who you are and whether you want to claim this listing or have it removed."
            requestFields
            showFaqs={false}
          />
        </div>
      </div>
    ),

  'gbp-reviews': (c) => (
    <div className="max-w-5xl mx-auto px-4 py-4">
      <GbpReviewsSection slug={c.slug} />
    </div>
  ),

  'curated-reviews': (c) => (
    <div className="max-w-5xl mx-auto px-4 py-4">
      <CuratedPublicReviewsSection slug={c.slug} surface="place" businessName={c.listing.businessName} />
    </div>
  ),

  'gbp-posts': (c) => (
    <div className="max-w-5xl mx-auto px-4 py-4">
      <GbpPostsSection slug={c.slug} />
    </div>
  ),

  'gbp-photos': (c) => (
    <div className="max-w-5xl mx-auto px-4 py-4">
      <GbpPhotoGallerySection slug={c.slug} />
    </div>
  ),

  // Onward shelf navigation — the entry-surface form of the shelf pages'
  // explore rail: a compact card in the right column directly under Store
  // Hours. Explorables are secondary post-content navigation, never hero
  // material — this carries the category + city chips and the secondary
  // shelf ("Also on") chips the hero used to hold.
  'browse-places': (c) =>
    (c.listing.primaryCategory || (c.listing.city && c.listing.state) || (c.secondaryShelves?.length ?? 0) > 0) && (
      <section className="bg-white rounded-lg border border-neutral-200 p-4">
        <h2 className="vs-section-plaque text-sm mb-3">Browse</h2>
        <div className="flex flex-wrap items-center gap-2">
          {c.listing.primaryCategory && (
            <Link href={getCategoryUrl({ name: c.listing.primaryCategory }, '/place/category')}
              onClick={() => c.trackCategoryClick(`category:${c.listing.primaryCategory}`)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-neutral-300 text-neutral-700 hover:bg-neutral-100 font-medium text-xs transition-colors">
              <Tag className="w-3.5 h-3.5" />
              {c.listing.primaryCategory}
            </Link>
          )}
          {c.listing.city && c.listing.state && (
            <Link href={getPlaceCityShelfUrl(c.listing.city, c.listing.state)}
              onClick={() => c.trackCategoryClick(`city:${c.listing.city}, ${c.listing.state}`)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-neutral-300 text-neutral-700 hover:bg-neutral-100 font-medium text-xs transition-colors">
              <MapPin className="w-3.5 h-3.5" />
              {c.listing.city}, {c.listing.state}
            </Link>
          )}
        </div>
        {(c.secondaryShelves?.length ?? 0) > 0 && (
          <>
            <p className="mt-3 text-xs text-neutral-500">Also on</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              {c.secondaryShelves!.map((shelf) =>
                shelf.href ? (
                  <Link key={shelf.label} href={shelf.href}
                    onClick={() => c.trackCategoryClick(`shelf:${shelf.label}`)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-neutral-300 text-neutral-700 hover:bg-neutral-100 font-medium text-xs transition-colors">
                    <Tag className="w-3.5 h-3.5" />
                    {shelf.label}
                  </Link>
                ) : (
                  <span key={shelf.label}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-neutral-200 text-neutral-400 text-xs">
                    <Tag className="w-3.5 h-3.5" />
                    {shelf.label}
                  </span>
                ),
              )}
            </div>
          </>
        )}
      </section>
    ),

  'chain-locations': (c) => <ChainLocationsStrip locations={c.listing.chainLocations ?? []} />,

  'shelf-siblings': (c) =>
    (c.shelfSiblings?.places.length ?? 0) > 0 && (
      <ShelfSiblingsRail siblings={c.shelfSiblings!} city={c.listing.city} state={c.listing.state} />
    ),

  'last-viewed': () => <LastViewed title="Recently viewed" showEmptyState={false} hideWhileLoading />,

  'suggest-add': (c) => (
    <div className={`container mx-auto px-4 py-8 grid grid-cols-1 gap-6 ${c.listing.isClaimed ? 'md:grid-cols-2' : 'md:grid-cols-1 max-w-3xl'}`}>
      {c.listing.isClaimed && (
        <AddBusinessCta
          category={c.listing.primaryCategory || c.listing.category}
          city={c.listing.city}
          state={c.listing.state}
          source={c.currentUrl}
        />
      )}
      <SuggestBusinessCta
        category={c.listing.primaryCategory || c.listing.category}
        city={c.listing.city}
        state={c.listing.state}
        source={c.currentUrl}
      />
    </div>
  ),
};

/** Renders a section list; skips unknown keys. */
export function PlaceSections({ sections, ctx }: { sections: SectionInstance[]; ctx: PlaceSectionCtx }) {
  return (
    <>
      {sections.map((inst, i) => {
        const render = PLACE_SECTION_RENDERERS[inst.key];
        return render ? <React.Fragment key={`${inst.key}-${i}`}>{render(ctx, inst.props)}</React.Fragment> : null;
      })}
    </>
  );
}

/**
 * Shared place page setup — tracking hooks, claim/shelf derivations, stored
 * sections config → merged page config + zones + nav.
 */
export function usePlacePageSetup(props: PlaceEntryEditorialLayoutProps, pageKey = 'entry', spec?: EntryZoneSpec) {
  const { tenantId, slug, listing, tenantInfo, slugForRelated, dirEntryOpts, publicDisclaimer, referrerShelf } = props;

  useQrScanTracking(tenantId, 'directory');

  // Layer 3 — engagement events. Only track genuine seed listings (the /place
  // surface is seed-only; this gate mirrors the client-side listingOrigin gate).
  const {
    trackClaimClick,
    trackCallClick,
    trackKeywordClick,
    trackCategoryClick,
    trackExternalClick,
    trackEmailClick,
  } = useDirectoryPresenceTracking({
    slug,
    active: isUnclaimedSeedListing(listing),
  });

  const primaryColor = tenantInfo?.metadata?.primaryColor || tenantInfo?.metadata?.primary_color || null;
  const hasClaimToken = !!props.claimToken;
  // Prefer the /c/{code} short path — it resolves to the seed's live token,
  // so the link survives token reissue; raw token URL is the fallback.
  const claimHref = listing.claimShortCode
    ? `/c/${listing.claimShortCode}`
    : hasClaimToken
      ? `/place/claim/${props.claimToken}`
      : '#claim-inquiry';
  const disclaimer = publicDisclaimer?.replace('Listed from public directories / SNAP / news. Not a claimed profile.', 'Assembled from public business information. This listing has not been claimed yet.') ||
    `${listing.businessName} is listed from public information and has not been claimed yet. Details may be incomplete.`;
  const displayCategory = listing.primaryCategory || referrerShelf?.categoryLabel;

  const storedSections = ((dirEntryOpts as any)?.merchantPreferences?.sections as any) ?? null;
  const pageConfig = mergeWithDefaults('place', pageKey, storedSections?.[pageKey]);
  const zones = partitionEntrySections(pageConfig.sections || [], spec ?? PLACE_ZONE_SPEC);
  // slugForRelated is the resolved tenantId (resolveBySlug → tenant resolve),
  // not a slug — nav must use the listing's canonical slug or tid- links leak
  // into the header and every click pays a 308 hop.
  const shelfQs = referrerShelf?.shelfRef
    ? `?shelf=${encodeURIComponent(referrerShelf.shelfRef)}`
    : '';
  const nav = buildPlaceNav(storedSections, listing.slug || slug)
    // Photos tab is data-aware (spec S6): a seed with no store photos gets
    // no dead-end tab. `undefined` means the API didn't report a count —
    // fail open and keep the tab.
    .filter((item) => !(item.href.endsWith('/photos') && (listing as any).photoCount === 0))
    .map((item) => ({
      ...item,
      href: `${item.href}${shelfQs}`,
    }));

  const ctx: PlaceSectionCtx = {
    ...props,
    claimHref,
    hasClaimToken,
    disclaimer,
    displayCategory,
    primaryColor,
    trackClaimClick,
    trackCallClick,
    trackKeywordClick,
    trackCategoryClick,
    trackExternalClick,
    trackEmailClick,
  };

  return { ctx, zones, nav, pageConfig };
}
