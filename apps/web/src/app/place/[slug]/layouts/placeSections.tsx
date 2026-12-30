'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight, Info, MapPin, ShieldCheck, Tag } from 'lucide-react';
import { getCategoryUrl, getCityUrl, getPlaceCityShelfUrl } from '@/utils/slug';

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
import { MarketIntelBanner } from '@/components/place/MarketIntelBanner';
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
  main: ['gallery', 'map', 'contact', 'market-intel-square'],
  sidebar: ['hours', 'attributes'],
  // browse-places sits in `full` directly after shelf-siblings — the two
  // shelf-graph strips (siblings rail → browse chips) stay adjacent rather
  // than separated by the market-intel / GBP funnel sections.
  full: ['provenance', 'keywords', 'shelf-siblings', 'browse-places', 'claim-card', 'shelf-slots', 'market-intel', 'claim-inquiry', 'gbp-reviews', 'curated-reviews', 'gbp-posts', 'gbp-photos'],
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
      {(c.listing.primaryCategory || (c.listing.city && c.listing.state)) && (
        <div className="mt-8 text-sm">
          <span className="text-white/60">Browse:</span>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            {c.listing.primaryCategory && (
              <Link href={getCategoryUrl({ name: c.listing.primaryCategory })}
                onClick={() => c.trackCategoryClick(`category:${c.listing.primaryCategory}`)}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 hover:bg-white/20 font-medium text-white/90 hover:text-white transition-colors">
                <Tag className="w-4 h-4" />
                {c.listing.primaryCategory}
              </Link>
            )}
            {c.listing.city && c.listing.state && (
              <Link href={getCityUrl(c.listing.city, c.listing.state)}
                onClick={() => c.trackCategoryClick(`city:${c.listing.city}, ${c.listing.state}`)}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 hover:bg-white/20 font-medium text-white/90 hover:text-white transition-colors">
                <MapPin className="w-4 h-4" />
                {c.listing.city}, {c.listing.state}
              </Link>
            )}
          </div>
        </div>
      )}
      {(c.secondaryShelves?.length ?? 0) > 0 && (
        <div className="mt-4 text-sm">
          <span className="text-white/60">Also on:</span>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            {c.secondaryShelves!.map((shelf) =>
              shelf.href ? (
                <Link key={shelf.label} href={shelf.href}
                  onClick={() => c.trackCategoryClick(`shelf:${shelf.label}`)}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 hover:bg-white/20 text-white/90 hover:text-white transition-colors">
                  <Tag className="w-4 h-4" />
                  {shelf.label}
                </Link>
              ) : (
                <span key={shelf.label}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/5 text-white/50">
                  <Tag className="w-4 h-4" />
                  {shelf.label}
                </span>
              ),
            )}
          </div>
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
        <UnclaimedDirectoryBanner businessName={c.listing.businessName} />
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
      <div className="bg-neutral-50 rounded-xl p-6">
        <h3 className="vs-section-plaque text-sm mb-4">Location</h3>
        <GoogleMapEmbed
          address={c.fullAddress || c.listing.address}
          businessName={c.listing.businessName}
        />
        {isUnclaimedSeedListing(c.listing) && (
          <p className="mt-3 text-xs text-neutral-600 leading-relaxed">
            Today this map pin only shows your store location. Claim your listing free — its 5 product slots put your items on the map right away — and connect Clover POS or your catalog to put your full catalog on{' '}
            <Link href="/directory/products" className="text-blue-600 hover:underline font-medium">
              VisibleShelf&apos;s directory map
            </Link>{' '}
            and Google Maps, Search, and Shopping.
          </p>
        )}
      </div>
    ),

  contact: (c) =>
    c.showsContact && (
      <div className="bg-neutral-50 rounded-xl p-6">
        <h3 className="vs-section-plaque text-sm mb-4">Contact</h3>
        <ContactInformationCollapsible
          tenant={c.listing}
          fullAddress={c.showsLocation ? c.fullAddress : ''}
          initialExpanded={true}
          isRetailStore={true}
          onPhoneClick={c.trackCallClick}
          onEmailClick={c.trackEmailClick}
          onWhatsappClick={() => c.trackExternalClick('whatsapp')}
          whatsappCtaNumber={
            // WHATSAPP_PUBLIC_CTA_SPEC: place surfaces emit the CTA only for
            // claimed/owner-controlled listings. /place redirects claimed
            // listings to /directory — latent by design.
            !isUnclaimedSeedListing(c.listing) && c.dirEntryOpts?.whatsappEnabled
              ? (c.dirEntryOpts?.whatsappCtaNumber ?? null)
              : null
          }
        />
      </div>
    ),

  'market-intel-square': (c) =>
    isUnclaimedSeedListing(c.listing) && (
      <div className="flex justify-center">
        <MarketIntelBanner
          variant="square"
          surfaceType="seed"
          teaser={c.marketIntelTeaser}
          seedId={c.listing.seedId}
          reportShortCode={c.listing.claimShortCode}
          qrStyle={c.listing.qrStyle}
          logoUrl={c.listing.logoUrl}
        />
      </div>
    ),

  hours: (c) =>
    c.showsHours && (
      <div className="bg-neutral-50 rounded-xl p-6">
        <h3 className="vs-section-plaque text-sm mb-4">Store Status</h3>
        {c.businessHours ? (
          <BusinessHoursCollapsible businessHours={c.businessHours} isRetailStore={true} compact status={c.hoursStatus} />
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
                  Claim it free
                </a>{' '}
                to add your hours — open, closed, and holiday hours then show here and on every card where shoppers browse.
              </p>
            )}
          </div>
        )}
      </div>
    ),

  attributes: (c) => (
    <ListingAttributeSections attributes={c.listing.attributes} fulfillment={fulfillmentFromListing(c.listing)} tone="editorial" claimUrl={c.claimHref} />
  ),

  provenance: (c) => (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 -mt-8 relative z-20">
      <section className="bg-white rounded-xl p-6 border border-neutral-200 shadow-sm">
        <h2 className="vs-section-plaque text-sm mb-3">About this listing</h2>
        {/* Narrative source resolution (migration 383): owner-chosen copy
            outranks the audit-composed narrative; 'auto' keeps the richer
            audit narrative first, falling back to the listing text. */}
        {(() => {
          const ownerWins = c.listing.descriptionSource === 'owner' && !!c.listing.description;
          const narrative = ownerWins
            ? c.listing.description
            : c.publicNarrative || c.listing.description || null;
          if (narrative) {
            return (
              <p className="text-neutral-700 leading-relaxed whitespace-pre-line">{narrative}</p>
            );
          }
          if (!c.listing.isClaimed) {
            return (
              <p className="text-neutral-600 leading-relaxed">{c.disclaimer}</p>
            );
          }
          return null;
        })()}
      </section>
    </div>
  ),

  // The listing's composed keyword vocabulary (campaign/intelligence-profile
  // projection — same source the /directory keyword chips read). `key:value`
  // annotations (neighborhood:, origin_country:) strip to their value like the
  // meta tag does. Unclaimed seeds get the "claim to tune" hook.
  keywords: (c) =>
    Array.isArray(c.listing.keywords) && c.listing.keywords.length > 0 && (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mb-6">
        <section className="bg-white rounded-xl p-6 border border-neutral-200 shadow-sm">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
            <h2 className="vs-section-plaque text-sm">Filed under these searches</h2>
            {!c.listing.isClaimed && (
              <a href={c.claimHref} onClick={c.trackClaimClick}
                className="text-sm text-blue-600 hover:text-blue-700 font-medium">
                Claim this listing to tune them
              </a>
            )}
          </div>
          <DirectoryKeywordTags
            keywords={c.listing.keywords.map((kw: string) =>
              kw.includes(':') ? kw.split(':').slice(1).join(':') : kw,
            )}
            onKeywordClick={c.trackKeywordClick}
          />
        </section>
      </div>
    ),

  // Owner claim CTA + share QR — its own section so it can sit after the
  // shopper-facing shelf-siblings rail (SHELF_TRAFFIC_GROWTH_SPEC P1).
  'claim-card': (c) =>
    (!c.listing.isClaimed || c.showsQr) && (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mb-6">
        <section className="bg-white rounded-xl p-6 border border-neutral-200 shadow-sm">
          <h2 className="vs-section-plaque text-sm mb-4">Claim &amp; share</h2>
          <div className="flex flex-col sm:flex-row items-center justify-between gap-6">
            <div className="flex flex-col items-center sm:items-start gap-3">
              {!c.listing.isClaimed && (
                <p className="text-neutral-500 leading-relaxed max-w-md">
                  Claiming is free. Verify the details, update hours, add a photo,
                  and tune the search terms shoppers use to find your store.
                </p>
              )}
              {c.listing.isClaimed ? null : c.hasClaimToken ? (
                <a href={c.claimHref} onClick={c.trackClaimClick}
                  className="inline-flex items-center gap-2 px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors font-semibold w-full lg:w-auto justify-center">
                  <ShieldCheck className="w-5 h-5" /> Claim this listing
                </a>
              ) : (
                <a href={c.claimHref} onClick={c.trackClaimClick}
                  className="inline-flex items-center gap-2 px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors font-semibold w-full lg:w-auto justify-center">
                  <Info className="w-5 h-5" /> Are you the owner?
                </a>
              )}
              <Link href="/place/about" className="text-sm text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 underline mt-1">
                Learn what VisibleShelf offers
              </Link>
            </div>
            {c.showsQr && (
              <div className="flex flex-col items-center">
                <TenantQRCode
                  url={c.currentUrl}
                  tenantId={c.listing.tenantId}
                  label="Scan to Share"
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

  'shelf-slots': (c) => (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mb-6">
      <div className="bg-blue-50 dark:bg-blue-950/30 rounded-xl p-8 border border-blue-100 dark:border-blue-900/30">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
          <div>
            <h3 className="text-xl font-bold text-neutral-900 dark:text-white mb-2">
              Add your five most-requested items free.
            </h3>
            <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
              Once you claim your listing, pick the 5 signature products customers constantly call to ask about — the
              specialty items chain supermarkets never stock. They go on the public product map,
              and when nearby shoppers search
              for them, your store appears with actual prices and an{' '}
              <strong>&quot;In-Stock at Store&quot;</strong> badge, pointing them straight
              to your register.
            </p>
            <Link href="/place/about"
              className="inline-flex items-center gap-1 text-sm text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 underline mt-3">
              See how your shelf gets found <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
          <div className="flex justify-center">
            <ShelfSlotsPreview
              className="w-full max-w-sm"
              items={mapShelfItems(c.listing.shelfItems)}
            />
          </div>
        </div>
      </div>
    </div>
  ),

  'market-intel': (c) =>
    isUnclaimedSeedListing(c.listing) && !c.listing.isClaimed && (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mb-6">
        <h2 className="vs-section-plaque text-sm mb-3">Market Intel</h2>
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

  'browse-places': (c) =>
    (c.listing.primaryCategory || (c.listing.city && c.listing.state)) && (
      <div className="bg-white border-t">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 text-center">
          <h2 className="vs-section-plaque text-sm mb-3">Browse more places</h2>
          <p className="text-neutral-600 mb-8">
            Browse more local businesses by category or city.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            {c.listing.primaryCategory && (
              <Link href={getCategoryUrl({ name: c.listing.primaryCategory }, '/place/category')}
                onClick={() => c.trackCategoryClick(`category:${c.listing.primaryCategory}`)}
                className="vs-shelf-block inline-flex items-center gap-2 px-5 py-2.5 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-full text-sm font-medium text-blue-700 transition-colors">
                <Tag className="w-4 h-4" />
                {c.listing.primaryCategory}
              </Link>
            )}
            {c.secondaryShelves?.map(
              (shelf) =>
                shelf.href && (
                  <Link key={shelf.label} href={shelf.href}
                    onClick={() => c.trackCategoryClick(`shelf:${shelf.label}`)}
                    className="vs-shelf-block inline-flex items-center gap-2 px-5 py-2.5 bg-neutral-50 hover:bg-neutral-100 border border-neutral-200 rounded-full text-sm font-medium text-neutral-700 transition-colors">
                    <Tag className="w-4 h-4" />
                    {shelf.label}
                  </Link>
                ),
            )}
            {c.listing.city && c.listing.state && (
              <Link href={getPlaceCityShelfUrl(c.listing.city, c.listing.state)}
                onClick={() => c.trackCategoryClick(`city:${c.listing.city}, ${c.listing.state}`)}
                className="vs-shelf-block inline-flex items-center gap-2 px-5 py-2.5 bg-green-50 hover:bg-green-100 border border-green-200 rounded-full text-sm font-medium text-green-700 transition-colors">
                <MapPin className="w-4 h-4" />
                Places in {c.listing.city}
              </Link>
            )}
          </div>
        </div>
      </div>
    ),

  'chain-locations': (c) => <ChainLocationsStrip locations={c.listing.chainLocations ?? []} />,

  'shelf-siblings': (c) =>
    (c.shelfSiblings?.places.length ?? 0) > 0 && (
      <ShelfSiblingsRail siblings={c.shelfSiblings!} city={c.listing.city} state={c.listing.state} />
    ),

  'last-viewed': () => <LastViewed />,

  'suggest-add': (c) => (
    <div className="container mx-auto px-4 py-8 grid grid-cols-1 md:grid-cols-2 gap-6">
      <AddBusinessCta
        category={c.listing.primaryCategory || c.listing.category}
        city={c.listing.city}
        state={c.listing.state}
        source={c.currentUrl}
      />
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
  const displayCategory = referrerShelf?.categoryLabel || listing.primaryCategory;

  const storedSections = ((dirEntryOpts as any)?.merchantPreferences?.sections as any) ?? null;
  const pageConfig = mergeWithDefaults('place', pageKey, storedSections?.[pageKey]);
  const zones = partitionEntrySections(pageConfig.sections || [], spec ?? PLACE_ZONE_SPEC);
  // slugForRelated is the resolved tenantId (resolveBySlug → tenant resolve),
  // not a slug — nav must use the listing's canonical slug or tid- links leak
  // into the header and every click pays a 308 hop.
  const nav = buildPlaceNav(storedSections, listing.slug || slug);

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
