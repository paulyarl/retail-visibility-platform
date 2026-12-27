'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Globe, MapPin, ShieldCheck, Tag } from 'lucide-react';

import ShelfSlotsPreview from '@/components/place/ShelfSlotsPreview';
import CouponSpotlight from '@/components/storefront/CouponSpotlight';
import { CuratedPublicReviewsSection } from '@/components/reviews/CuratedPublicReviewsSection';

import { LocalBusinessStructuredData, BreadcrumbStructuredData } from '@/components/directory/StructuredData';
import StoreViewTracker from '@/components/tracking/StoreViewTracker';
import { StorefrontStatusPanel } from '@/components/storefront/StorefrontStatusPanel';
import { PoweredByFooter } from '@/components/PoweredByFooter';
import HoursStatusBadge from '@/components/storefront/HoursStatusBadge';
import DemoBadge from '@/components/shared/DemoBadge';
import SuggestionBadge from '@/components/directory/SuggestionBadge';
import DirectoryActions from '@/components/directory/DirectoryActions';
import StoreRatingsSection from '@/components/directory/StoreRatingsSection';
import { getCategoryUrl, getCityUrl } from '@/utils/slug';

import {
  EntrySections,
  EntrySectionCtx,
  EntryZoneSpec,
  useEntryPageSetup,
} from './entrySections';
import { EDITORIAL_ENTRY_RENDERERS } from './DirectoryEntryEditorialLayout';
import type { DirectoryEntryLayoutProps } from './types';

/**
 * Classic entry layout — adopts the place-entry skeleton so the unclaimed →
 * claimed transition keeps the same frame: gradient hero band (the directory
 * module compresses from-blue-600 heroes into compact title plates), top
 * strips, a 7/5 content grid (gallery/map/contact/inquiry/about left; hours,
 * attributes, qr-share right), then the full-width funnel (products,
 * reviews, faq, keywords) and trailing strips. The seed-only place
 * sections — intel reports, shelf rails, claim panels — are dropped; the
 * claimed listing renders its real sections in their place.
 */
const CLASSIC_ZONE_SPEC: EntryZoneSpec = {
  hero: ['entry-header'],
  top: ['coupons', 'flyer'],
  main: ['gallery', 'map', 'contact', 'inquiry', 'description'],
  sidebar: ['hours', 'attributes', 'qr-share'],
  trailing: ['chain-locations', 'related-stores', 'last-viewed'],
  rest: 'full',
};

/** Left column reads gallery → map → contact → inquiry → about, matching the
    place-entry column; the zone partition keeps stored config order, so the
    layout pins its own sequence here. */
const CLASSIC_MAIN_ORDER = ['gallery', 'map', 'contact', 'inquiry', 'description'];

/**
 * Mirror of placeSections.mapShelfItems (private there): project any
 * evidence-backed shelf items onto the preview card. Claimed listings
 * normally carry none → the illustrative sample renders.
 */
function mapShelfItems(
  shelfItems: Array<{ name: string; evidence?: string | null; observedOn?: string | null }> | null | undefined,
): { name: string; tag: string; evidence?: string | null }[] | undefined {
  if (!Array.isArray(shelfItems) || shelfItems.length === 0) return undefined;
  const tagFor = (it: { observedOn?: string | null }) =>
    it.observedOn === 'reviews' ? 'Shoppers mention' : 'Commonly carried';
  return shelfItems.map((it) => ({ name: it.name, tag: tagFor(it), evidence: it.evidence ?? null }));
}

/** Place-mannered hero + reviews anchor; the rest inherits editorial surfaces. */
const CLASSIC_ENTRY_RENDERERS: Record<string, (c: EntrySectionCtx, props?: Record<string, unknown>) => React.ReactNode> = {
  ...EDITORIAL_ENTRY_RENDERERS,

  // Editorial's coupons strip is max-w-6xl — classic rides the page's
  // max-w-7xl rail so every zone's edges line up.
  coupons: (c) => (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 -mt-6 relative z-20 mb-8">
      <CouponSpotlight tenantId={c.listing.tenantId} variant="banner" />
    </section>
  ),

  'entry-header': (c) => {
    const cats = [...(c.listing.categories || [])].sort((a: any, b: any) => {
      if (a.isPrimary && !b.isPrimary) return -1;
      if (!a.isPrimary && b.isPrimary) return 1;
      return (a.name || '').localeCompare(b.name || '');
    });
    const primary = cats.find((x: any) => x.isPrimary)?.name || cats[0]?.name;
    const productCount = c.actualProductCount > 0 ? c.actualProductCount : (c.listing.productCount ?? 0);
    // Hero CTA — merchant-gated display (default on). Destination 'website'
    // resolves only when the tier allows external links, the merchant picked
    // it, AND the listing carries a website; otherwise storefront.
    const ctaEnabled = c.directoryEntryOptions?.ctaEnabled ?? true;
    const ctaWebsite =
      c.directoryEntryOptions?.ctaDestination === 'website' && !!c.listing.website;
    return (
      <>
        <div className="-mt-4 space-y-6">
          <div className="flex items-center gap-4">
            {c.listing.logoUrl && c.canShowLogo && (
              <img src={c.listing.logoUrl} alt={c.listing.businessName}
                className="w-20 h-20 rounded-xl object-cover border-2 border-white/20" />
            )}
            <div>
              <h1 className="text-4xl sm:text-5xl font-bold tracking-tight flex items-center gap-2 flex-wrap">
                {c.listing.displayName || c.listing.businessName}
                <DemoBadge isDemo={c.isDemo} demoExpiresAt={c.demoExpiresAt} size="md" />
              </h1>
              <div className="mt-2 flex flex-wrap items-center gap-3">
                {primary && <p className="text-white/80 text-lg">{primary}</p>}
                {/* "Claimed" marks the seed→claimed handoff — ordinary
                    tenants carry isClaimed:false, only a claimed seed flips true. */}
                {c.listing.isClaimed === true && (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-green-500/20 border border-green-500/40 text-sm font-medium text-green-300">
                    <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                    Claimed
                  </span>
                )}
                {/* Community pick — suggestion provenance survives the
                    listing_origin → 'claimed' flip and seed dedupe. */}
                <SuggestionBadge listingOrigin={c.listing.listingOrigin} communitySuggested={c.listing.communitySuggested} variant="onDark" />
              </div>
            </div>
          </div>
          {c.isStorefrontEnabled && productCount > 0 && (
            <p className="text-white/80 text-lg max-w-2xl leading-relaxed">
              Browse {productCount} products and shop directly from their online storefront.
            </p>
          )}
          <div className="flex flex-wrap items-center gap-4">
            {ctaEnabled && ctaWebsite && (
              <a href={c.listing.website} target="_blank" rel="noopener noreferrer"
                onClick={() => c.trackExternalClick('website')}
                className="inline-flex items-center gap-2 px-6 py-3 bg-white text-neutral-900 rounded-lg hover:bg-neutral-100 transition-colors font-semibold">
                <Globe className="w-5 h-5" /> Visit Website
              </a>
            )}
            {ctaEnabled && !ctaWebsite && c.isStorefrontEnabled && (
              <Link href={`/tenant/${c.slugForRelated || c.listing.tenantId}`}
                onClick={c.trackStorefrontClick}
                className="inline-flex items-center gap-2 px-6 py-3 bg-white text-neutral-900 rounded-lg hover:bg-neutral-100 transition-colors font-semibold">
                <Globe className="w-5 h-5" /> Visit Storefront
              </Link>
            )}
            {c.showsHours && (
              <HoursStatusBadge status={c.hoursStatus} size="lg" animate={true} />
            )}
            <DirectoryActions
              listing={{ business_name: c.listing.businessName, slug: c.listing.slug, tenantId: c.listing.tenantId, id: c.listing.id }}
              currentUrl={c.currentUrl} />
          </div>
        </div>
        {(cats.length > 0 || (c.listing.city && c.listing.state)) && (
          <div className="mt-8 text-sm">
            <span className="text-white/60">Browse:</span>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              {cats.map((cat: any, i: number) => (
                <Link key={cat.id || i} href={getCategoryUrl(cat)}
                  onClick={() => c.trackCategoryClick(`category:${cat.slug || cat.name}`)}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 hover:bg-white/20 font-medium text-white/90 hover:text-white transition-colors">
                  <Tag className="w-4 h-4" />
                  {cat.name}
                </Link>
              ))}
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
      </>
    );
  },

  // About renders inside the left column — same panel surface as its neighbors.
  description: (c) =>
    !c.showStatusPanel && c.canShowAbout && (c.listing.description || c.profileDescription) && (
      <div className="bg-neutral-50 rounded-xl p-6">
        <h3 className="text-lg font-semibold text-neutral-900 mb-4">About {c.listing.businessName}</h3>
        {c.listing.description && (
          <p className="text-neutral-700 leading-relaxed">{c.listing.description}</p>
        )}
        {c.showProfileDescription && (
          <p className="text-neutral-600 leading-relaxed mt-3 whitespace-pre-wrap">
            {c.profileDescription}
          </p>
        )}
      </div>
    ),

  // Keep the #reviews-section anchor — DirectoryActions scrolls to it.
  reviews: (c) =>
    !c.showStatusPanel && (
      <div id="reviews-section" className="w-full">
        <StoreRatingsSection tenantId={c.listing.tenantId} showWriteReview={true} />
      </div>
    ),
};

export default function DirectoryEntryClassicLayout(props: DirectoryEntryLayoutProps) {
  const { tenantId, listing, tenantInfo, showStatusPanel, currentUrl, baseUrl } = props;

  const { ctx, zones, nav } = useEntryPageSetup(props, CLASSIC_ZONE_SPEC);
  const primaryColor = ctx.primaryColor;
  const main = [...zones.main].sort(
    (a, b) => CLASSIC_MAIN_ORDER.indexOf(a.key) - CLASSIC_MAIN_ORDER.indexOf(b.key),
  );

  return (
    <>
      <LocalBusinessStructuredData
        listing={{
          ...listing,
          description: listing.description,
          sameAs: listing.sameAs,
          schemaType: listing.schemaTypeHint,
        }}
        url={currentUrl}
      />
      <BreadcrumbStructuredData
        items={[
          { name: 'Home', url: baseUrl },
          { name: 'Directory', url: `${baseUrl}/directory` },
          { name: listing.businessName, url: currentUrl },
        ]}
      />
      <StoreViewTracker tenantId={tenantId} storeName={listing.businessName} categories={listing.categories} listingOrigin="claimed" surface="directory" />

      <div className="vs-classic min-h-screen bg-white">
        {/* Hero band — place-entry shape in cool directory colors; the
            module compresses the from-blue-600 band into a title plate. */}
        <div
          className="relative text-white overflow-hidden bg-gradient-to-br from-blue-600 via-blue-700 to-indigo-800"
          style={primaryColor ? { background: `linear-gradient(135deg, ${primaryColor} 0%, ${primaryColor}88 50%, ${primaryColor}33 100%)` } : undefined}
        >
          <div className="absolute inset-0 opacity-20">
            <div className="w-full h-full bg-gradient-to-br from-blue-400 to-indigo-600" />
          </div>
          <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-24">
            <div className="flex items-center justify-between gap-4 mb-8">
              <Link href="/directory" className="inline-flex items-center text-sm text-white/70 hover:text-white transition-colors">
                <ArrowLeft className="w-4 h-4 mr-2" /> Back to Directory
              </Link>
              {/* Sub-page Navigation — enabled pages from the section registry */}
              {nav.length > 1 && (
                <nav className="flex items-center gap-2 text-sm font-medium overflow-x-auto" aria-label="Listing pages">
                  {nav.map((item) => (
                    <a key={item.href} href={item.href} className="px-3 py-1.5 border border-white/30 text-white/70 hover:text-white hover:border-white/60 transition-colors whitespace-nowrap">
                      {item.label}
                    </a>
                  ))}
                </nav>
              )}
            </div>
            {showStatusPanel && tenantInfo ? (
              <StorefrontStatusPanel tenantInfo={tenantInfo} />
            ) : (
              <EntrySections sections={zones.hero} ctx={ctx} renderers={CLASSIC_ENTRY_RENDERERS} />
            )}
          </div>
        </div>

        {/* Top-zone strips (coupons, flyer) */}
        <EntrySections sections={zones.top} ctx={ctx} renderers={CLASSIC_ENTRY_RENDERERS} />

        {/* Content grid — left gallery/map/contact/inquiry + right
            hours/attributes/qr, mirroring the place-entry column split */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-7 space-y-8">
              <EntrySections sections={main} ctx={ctx} renderers={CLASSIC_ENTRY_RENDERERS} />
              {/* External curated reviews — fills the column when present,
                  returns null when the source has none. */}
              <CuratedPublicReviewsSection
                slug={ctx.listing.slug || ctx.slugForRelated}
                surface="directory"
                businessName={ctx.listing.businessName}
              />
              {/* Free-slot filler (from the place entry): nudge a claimed
                  merchant whose shelf is still empty. Real products replace
                  it — hidden once any product exists. */}
              {ctx.actualProductCount <= 0 && ctx.featuredProducts.length === 0 && (
                <div className="bg-blue-50 rounded-xl p-6 border border-blue-100">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
                    <div>
                      <h3 className="text-lg font-bold text-neutral-900 mb-2">
                        Your five free product slots are still open.
                      </h3>
                      <p className="text-sm text-neutral-600 leading-relaxed">
                        Pick the 5 signature products customers constantly call to ask about —
                        the specialty items chain supermarkets never stock. They go on the
                        public product map, and when nearby shoppers search for them, your
                        store appears with actual prices and an{' '}
                        <strong>&quot;In-Stock at Store&quot;</strong> badge, pointing them
                        straight to your register.
                      </p>
                      <Link href={`/t/${ctx.listing.tenantId}/items/create`}
                        className="inline-flex items-center gap-1 text-sm text-blue-600 hover:text-blue-700 underline mt-3">
                        Add your first product <ArrowRight className="w-3 h-3" />
                      </Link>
                    </div>
                    <div className="flex justify-center">
                      <ShelfSlotsPreview
                        className="w-full max-w-sm"
                        items={mapShelfItems(ctx.listing.shelfItems)}
                        framing={{ heading: 'Example shelf — fill it to make it yours', badge: 'Illustrative preview' }}
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
            <div className="lg:col-span-5 space-y-8">
              <EntrySections sections={zones.sidebar} ctx={ctx} renderers={CLASSIC_ENTRY_RENDERERS} />
            </div>
          </div>
        </div>

        {/* Full-width funnel — about, products, reviews, faq, keywords */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-12 space-y-10">
          <EntrySections sections={zones.full} ctx={ctx} renderers={CLASSIC_ENTRY_RENDERERS} />
        </div>

        {/* Trailing strips + footer */}
        <EntrySections sections={zones.trailing} ctx={ctx} renderers={CLASSIC_ENTRY_RENDERERS} />
        <PoweredByFooter tenantId={tenantId} />
      </div>
    </>
  );
}
