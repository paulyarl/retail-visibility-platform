'use client';

import React from 'react';
import Link from 'next/link';
import { Globe, ArrowLeft, ArrowRight, MapPin, ShieldCheck, Tag } from 'lucide-react';

import ShelfSlotsPreview from '@/components/place/ShelfSlotsPreview';
import { LocalBusinessStructuredData, BreadcrumbStructuredData } from '@/components/directory/StructuredData';
import StoreViewTracker from '@/components/tracking/StoreViewTracker';
import StoreRatingsSection from '@/components/directory/StoreRatingsSection';
import GoogleMapEmbed from '@/components/shared/GoogleMapEmbed';
import BusinessHoursCollapsible from '@/components/storefront/BusinessHoursCollapsible';
import ContactInformationCollapsible from '@/components/directory/ContactInformationCollapsible';
import ListingAttributeSections from '@/components/directory/ListingAttributeSections';
import { fulfillmentFromListing } from '@/lib/attribute-column-facts';
import WhatsAppCtaButton from '@/components/directory/WhatsAppCtaButton';
import DirectoryPhotoGalleryDisplay from '@/components/directory/DirectoryPhotoGalleryDisplay';
import ProductCategoriesCollapsible from '@/components/directory/ProductCategoriesCollapsible';
import SmartProductCard from '@/components/products/SmartProductCard';
import EnhancedProductDisplay from '@/components/storefront/EnhancedProductDisplay';
import { TenantPaymentProvider } from '@/contexts/TenantPaymentContext';
import DirectoryKeywordTags from '@/components/directory/DirectoryKeywordTags';
import { StorefrontStatusPanel } from '@/components/storefront/StorefrontStatusPanel';
import { TenantQRCode } from '@/components/public/TenantQRCode';
import { ClaimedReportCta } from '@/components/directory/ClaimedReportCta';
import FaqStorefrontDisplay from '@/components/faq/FaqStorefrontDisplay';
import PublicInquiryForm from '@/components/crm/PublicInquiryForm';
import { PoweredByFooter } from '@/components/PoweredByFooter';
import HoursStatusBadge from '@/components/storefront/HoursStatusBadge';
import DemoBadge from '@/components/shared/DemoBadge';
import SuggestionBadge from '@/components/directory/SuggestionBadge';
import DirectoryActions from '@/components/directory/DirectoryActions';
import CouponSpotlight from '@/components/storefront/CouponSpotlight';
import { getCategoryUrl, getCityUrl } from '@/utils/slug';

import {
  EntrySections,
  EntrySectionCtx,
  useEntryPageSetup,
  mapShelfItems,
  ENTRY_ZONE_TOP,
  ENTRY_ZONE_SIDEBAR,
  ENTRY_ZONE_TRAILING,
  ENTRY_ZONE_HERO,
} from './entrySections';
import type { DirectoryEntryLayoutProps } from './types';

const IMMERSIVE_ZONE_SPEC = {
  hero: ENTRY_ZONE_HERO,
  top: [...ENTRY_ZONE_TOP, 'keywords'],
  sidebar: ENTRY_ZONE_SIDEBAR,
  trailing: ENTRY_ZONE_TRAILING,
};

/** Immersive (dark) renderers; unlisted keys fall back to the classic renderers. */
export const IMMERSIVE_ENTRY_RENDERERS: Record<string, (c: EntrySectionCtx, props?: Record<string, unknown>) => React.ReactNode> = {
  'entry-header': (c) => {
    const cats = [...(c.listing.categories || [])].sort((a: any, b: any) => {
      if (a.isPrimary && !b.isPrimary) return -1;
      if (!a.isPrimary && b.isPrimary) return 1;
      return (a.name || '').localeCompare(b.name || '');
    });
    const productCount = c.actualProductCount > 0 ? c.actualProductCount : (c.listing.productCount ?? 0);
    // Hero CTA — same merchant gates as classic: ctaEnabled default-on;
    // 'website' destination needs the tier link + a website on the listing.
    const ctaEnabled = c.directoryEntryOptions?.ctaEnabled ?? true;
    const ctaWebsite =
      c.directoryEntryOptions?.ctaDestination === 'website' && !!c.listing.website;
    return (
      <div className="space-y-4">
        <div className="flex items-end gap-6">
          {c.listing.logoUrl && c.canShowLogo && (
            <img src={c.listing.logoUrl} alt="" className="w-24 h-24 rounded-2xl object-cover border-4 border-white/20 shadow-2xl hidden sm:block" />
          )}
          <div className="pb-2">
            <h1 className="text-4xl sm:text-6xl font-bold flex items-center gap-2 flex-wrap">
              {c.listing.displayName || c.listing.businessName}
              <DemoBadge isDemo={c.isDemo} demoExpiresAt={c.demoExpiresAt} size="lg" />
              {c.listing.isClaimed === true && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 border border-green-500/40 bg-green-500/20 text-sm font-medium text-green-300">
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  Claimed
                </span>
              )}
            </h1>
            {((cats.length > 0) || (c.listing.city && c.listing.state) ||
              c.listing.listingOrigin === 'public_suggestion' || c.listing.communitySuggested) && (
              <div className="flex flex-wrap gap-2 mt-3">
                {/* Immersive's title-row chips ARE its browse row — they carry
                    the category/city links + tracking classic renders below
                    the hero (recompose, not a second row). */}
                {cats.map((cat: any, i: number) => (
                  <Link key={cat.id || i} href={getCategoryUrl(cat)}
                    onClick={() => c.trackCategoryClick(`category:${cat.slug || cat.name}`)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 border text-sm font-medium transition-colors ${cat.isPrimary ? 'border-white/50 bg-white/15 text-white hover:bg-white/25' : 'border-white/25 bg-white/5 text-white/80 hover:bg-white/15 hover:text-white'}`}>
                    <Tag className="w-3.5 h-3.5" />
                    {cat.name}
                  </Link>
                ))}
                {c.listing.city && c.listing.state && (
                  <Link href={getCityUrl(c.listing.city, c.listing.state)}
                    onClick={() => c.trackCategoryClick(`city:${c.listing.city}, ${c.listing.state}`)}
                    className="inline-flex items-center gap-1.5 px-3 py-1 border border-white/25 bg-white/5 text-sm font-medium text-white/80 hover:bg-white/15 hover:text-white transition-colors">
                    <MapPin className="w-3.5 h-3.5" />
                    {c.listing.city}, {c.listing.state}
                  </Link>
                )}
                {/* Community pick — suggestion provenance survives claim + dedupe. */}
                <SuggestionBadge listingOrigin={c.listing.listingOrigin} communitySuggested={c.listing.communitySuggested} variant="onDark" />
              </div>
            )}
          </div>
        </div>
        {c.isStorefrontEnabled && productCount > 0 && (
          <p className="text-white/70 text-lg max-w-2xl leading-relaxed">
            Browse {productCount} products and shop directly from their online storefront.
          </p>
        )}
        <div className="flex flex-wrap items-center gap-4">
          {ctaEnabled && ctaWebsite && (
            <a href={c.listing.website} target="_blank" rel="noopener noreferrer"
              onClick={() => c.trackExternalClick('website')}
              className="inline-flex items-center gap-2 px-8 py-3 bg-white text-gray-900 hover:bg-gray-100 transition-colors font-bold text-lg">
              <Globe className="w-5 h-5" /> Visit Website
            </a>
          )}
          {ctaEnabled && !ctaWebsite && c.isStorefrontEnabled && (
            <Link href={`/tenant/${c.slugForRelated || c.listing.tenantId}`}
              onClick={c.trackStorefrontClick}
              className="inline-flex items-center gap-2 px-8 py-3 bg-white text-gray-900 hover:bg-gray-100 transition-colors font-bold text-lg">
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
    );
  },

  coupons: (c) => (
    <section className="max-w-7xl mx-auto px-6 -mt-4 relative z-20 mb-4">
      <CouponSpotlight tenantId={c.listing.tenantId} variant="strip" />
    </section>
  ),

  keywords: (c) =>
    c.listing.keywords && c.listing.keywords.length > 0 && (
      <div className="max-w-7xl mx-auto px-6 mt-12 mb-8">
        <DirectoryKeywordTags keywords={c.listing.keywords} onKeywordClick={c.trackKeywordClick} />
      </div>
    ),

  description: (c) =>
    !c.showStatusPanel && c.canShowAbout && (c.listing.description || c.profileDescription) && (
      <div className="bg-gray-900/50 rounded-2xl p-8 border border-gray-800">
        <h2 className="text-2xl font-bold mb-4">About</h2>
        {c.listing.description && (
          <p className="text-gray-200 leading-relaxed text-lg mb-3">{c.listing.description}</p>
        )}
        {c.showProfileDescription && (
          <p className="text-gray-300 leading-relaxed text-lg whitespace-pre-wrap">{c.profileDescription}</p>
        )}
      </div>
    ),

  gallery: (c) =>
    !c.showStatusPanel && c.canShowGallery && (
      <DirectoryPhotoGalleryDisplay listing={c.listing} {...c.businessProfile} isPublished={true} />
    ),

  'active-featured': (c) =>
    !c.showStatusPanel && c.activeFeatured?.hasActive && c.activeFeatured.products.length > 0 && (
      <TenantPaymentProvider tenantId={c.listing.tenantId}>
        <div className="mb-6">
          <h2 className="text-lg font-bold text-white mb-3">Featured</h2>
          <EnhancedProductDisplay
            products={c.activeFeatured.products as any}
            tenantId={c.listing.tenantId}
            displayMode="carousel"
            carouselItemsVisible={4}
            variant="grid"
          />
        </div>
      </TenantPaymentProvider>
    ),

  'featured-products': (c) =>
    !c.showStatusPanel && c.featuredProducts.length > 0 && (
      <TenantPaymentProvider tenantId={c.listing.tenantId}>
        <div id="products-section">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-2xl font-bold">Featured Products</h2>
            <Link href={`/tenant/${c.slugForRelated || c.listing.tenantId}`} className="text-blue-400 hover:text-blue-300 font-medium">View All →</Link>
          </div>
          <div className="space-y-6">
            {(() => {
              const productTypeOrder = ['physical', 'digital', 'service', 'hybrid'] as const;
              const productTypeLabels: Record<string, string> = {
                physical: 'Physical Products',
                digital: 'Digital Products',
                service: 'Service Products',
                hybrid: 'Hybrid Products',
              };
              const grouped = productTypeOrder.reduce((acc, pt) => {
                acc[pt] = c.featuredProducts.filter((p: any) => (p.productType || 'physical') === pt);
                return acc;
              }, {} as Record<string, any[]>);
              const otherProducts = c.featuredProducts.filter((p: any) => {
                const pt = p.productType || 'physical';
                return !productTypeOrder.includes(pt as any);
              });

              const card = (product: any) => (
                <SmartProductCard key={`immersive-${product.id}`} tenantId={c.listing.tenantId}
                  product={{
                    id: product.id, sku: product.sku || product.id,
                    name: product.name || product.title, title: product.title || product.name,
                    brand: product.brand, description: product.description,
                    priceCents: product.priceCents || Math.round((product.price || 0) * 100),
                    salePriceCents: product.salePriceCents, stock: product.stock || 999,
                    imageUrl: product.imageUrl || product.image_url, tenantId: c.listing.tenantId,
                    availability: product.availability || 'in_stock',
                    tenantCategory: product.tenantCategory, productCategory: product.category_name,
                    has_variants: product.has_variants,
                    payment_gateway_type: c.paymentGatewayStatus.defaultGatewayType,
                    featuredType: product.featuredType,
                    featuredTypes: product.featuredTypes || (product.featuredType ? [product.featuredType] : []),
                    productType: product.productType || 'physical',
                  }}
                  tenantName={c.listing.businessName} tenantLogo={c.tenantLogo?.toString() || c.listing.logoUrl}
                  defaultGatewayType={c.paymentGatewayStatus.defaultGatewayType || undefined}
                  variant="featured" showCategory={true} showDescription={true}
                />
              );

              return (
                <>
                  {productTypeOrder.map(pt => {
                    const group = grouped[pt];
                    if (!group || group.length === 0) return null;
                    return (
                      <div key={pt}>
                        <h3 className="text-sm font-semibold text-neutral-400 mb-3">{productTypeLabels[pt]}</h3>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                          {group.map(card)}
                        </div>
                      </div>
                    );
                  })}
                  {otherProducts.length > 0 && (
                    <div>
                      <h3 className="text-sm font-semibold text-neutral-400 mb-3">Other Products</h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                        {otherProducts.map(card)}
                      </div>
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        </div>
      </TenantPaymentProvider>
    ),

  categories: (c) =>
    !c.showStatusPanel && c.isStorefrontEnabled && c.storefrontCategories.categories.length > 0 && (
      <ProductCategoriesCollapsible categories={c.storefrontCategories.categories} tenantId={c.listing.tenantId} uncategorizedCount={c.storefrontCategories.uncategorizedCount} />
    ),

  reviews: (c) =>
    !c.showStatusPanel && (
      <div id="reviews-section" className="w-full">
        <StoreRatingsSection tenantId={c.listing.tenantId} showWriteReview={true} />
      </div>
    ),

  faq: (c) =>
    c.faqFlags?.faq_enabled && c.faqFlags?.faq_display_storefront_accordion && c.tenantId && (
      <div className="bg-gray-900/50 rounded-2xl p-8 border border-gray-800">
        <FaqStorefrontDisplay tenantId={c.tenantId} enabled={c.faqFlags.faq_enabled && c.faqFlags.faq_display_storefront_accordion}
          feedbackEnabled={c.faqFlags.faq_enabled && c.faqFlags.faq_display_feedback} defaultExpanded={false} />
      </div>
    ),

  contact: (c) =>
    !c.showStatusPanel && (c.canShowContact || c.whatsappCtaNumber) && (
      <div id="contact-section" className="bg-gray-900/50 rounded-2xl p-6 border border-gray-800">
        <h3 className="text-lg font-semibold mb-4">Contact</h3>
        {c.canShowContact ? (
          <ContactInformationCollapsible tenant={c.listing} fullAddress={c.showsLocation ? c.fullAddress : ''} initialExpanded={true} isRetailStore={true} whatsappCtaNumber={c.whatsappCtaNumber} websiteUrl={c.contactWebsiteUrl} showEmail={c.showContactEmail} onPhoneClick={c.trackCallClick} onEmailClick={c.trackEmailClick} onWhatsappClick={() => c.trackExternalClick('whatsapp')} onWebsiteClick={() => c.trackExternalClick('website')} />
        ) : (
          c.whatsappCtaNumber && <WhatsAppCtaButton number={c.whatsappCtaNumber} businessName={c.listing.businessName} onTrack={() => c.trackExternalClick('whatsapp')} />
        )}
      </div>
    ),

  hours: (c) =>
    !c.showStatusPanel && c.showsHours && c.businessHours && (
      <div id="hours-section" className="bg-gray-900/50 rounded-2xl p-6 border border-gray-800">
        <h3 className="text-lg font-semibold mb-4">Hours</h3>
        <BusinessHoursCollapsible businessHours={c.businessHours} isRetailStore={true} compact={true} status={c.hoursStatus} />
      </div>
    ),

  attributes: (c) =>
    !c.showStatusPanel && c.attributesVisible && (
      <ListingAttributeSections attributes={c.listing?.attributes} fulfillment={fulfillmentFromListing(c.listing)} tone="immersive" />
    ),

  map: (c) =>
    !c.showStatusPanel && c.showsMap && c.listing.address && (
      <div id="map-section" className="bg-gray-900/50 rounded-2xl p-6 border border-gray-800">
        <h3 className="text-lg font-semibold mb-4">Location</h3>
        <GoogleMapEmbed address={c.fullAddress || c.listing.address} businessName={c.listing.businessName} />
      </div>
    ),

  'qr-share': (c) => (
    <>
      {c.canShowQr && (
        <div className="bg-gray-900/50 rounded-2xl p-6 border border-gray-800 flex flex-col items-center">
          <TenantQRCode url={c.currentUrl} tenantId={c.listing.tenantId} label="Share"
            downloadName={c.listing.businessName?.toLowerCase().replace(/[^a-z0-9]/g, '-')} size={160} showDownload={true} pageType="directory" isPublic />
        </div>
      )}
      {/* Post-claim report CTA — a seedId here means a claimed seed. */}
      {c.canShowQr && c.listing.seedId && (
        <div className="bg-gray-900/50 rounded-2xl p-6 border border-gray-800">
          <ClaimedReportCta
            seedId={c.listing.seedId}
            shortCode={c.listing.reportShortCode}
            tenantId={c.listing.tenantId}
            baseUrl={c.baseUrl}
            downloadName={c.listing.businessName?.toLowerCase().replace(/[^a-z0-9]/g, '-')}
            dark
          />
        </div>
      )}
    </>
  ),

  inquiry: (c) =>
    c.crmFlags?.crm_enabled && c.crmFlags?.crm_inquiry_directory_enabled && !c.showStatusPanel && c.tenantId && (
      <div className="bg-gray-900/50 rounded-2xl p-6 border border-gray-800">
        <h3 className="text-lg font-semibold mb-4">Inquiry</h3>
        <PublicInquiryForm tenantId={c.tenantId} tenantName={c.listing.businessName || c.listing.name} listingId={c.listing.id} sourceLabel="Directory" intentOptions={['Products & availability', 'Hours & directions', 'Ordering & pickup', 'Claim or correct this listing', 'Other']} />
      </div>
    ),
};

export default function DirectoryEntryImmersiveLayout(props: DirectoryEntryLayoutProps) {
  const { tenantId, listing, tenantInfo, showStatusPanel, currentUrl, baseUrl } = props;

  const { ctx, zones, nav } = useEntryPageSetup(props, IMMERSIVE_ZONE_SPEC);
  const primaryColor = ctx.primaryColor;
  const coverImage = listing.coverImageUrl || listing.bannerImageUrl || listing.logoUrl;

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
      <BreadcrumbStructuredData items={[
        { name: 'Home', url: baseUrl },
        { name: 'Directory', url: `${baseUrl}/directory` },
        { name: listing.businessName, url: currentUrl },
      ]} />
      <StoreViewTracker tenantId={tenantId} storeName={listing.businessName} categories={listing.categories} listingOrigin="claimed" surface="directory" />

      <div className="vs-entry-immersive min-h-screen bg-gray-950 text-white">
        {/* Immersive Full-Bleed Hero — 'entry-header' section rendered inside */}
        <div className="relative h-[60vh] min-h-[400px]">
          {coverImage ? (
            <img src={coverImage} alt={listing.businessName} className="w-full h-full object-cover" />
          ) : (
            <div
              className="w-full h-full"
              style={primaryColor
                ? { backgroundColor: primaryColor }
                : { backgroundColor: '#171717' }
              }
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-gray-950 via-gray-950/60 to-transparent" />
          <div className="absolute top-0 left-0 right-0 p-6 sm:p-10">
            <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
              <Link href="/directory" className="inline-flex items-center text-sm text-white/70 hover:text-white transition-colors">
                <ArrowLeft className="w-4 h-4 mr-2" /> Back to Directory
              </Link>
              {/* Sub-page Navigation — enabled pages from the section registry */}
              {nav.length > 1 && (
                <nav className="flex items-center gap-5 text-sm font-medium overflow-x-auto" aria-label="Listing pages">
                  {nav.map((item) => (
                    <a key={item.href} href={item.href} className="text-white/70 hover:text-white transition-colors whitespace-nowrap">
                      {item.label}
                    </a>
                  ))}
                </nav>
              )}
            </div>
          </div>
          <div className="absolute bottom-0 left-0 right-0 p-6 sm:p-10">
            <div className="max-w-7xl mx-auto">
              {showStatusPanel && tenantInfo ? (
                <StorefrontStatusPanel tenantInfo={tenantInfo} />
              ) : (
                <EntrySections sections={zones.hero} ctx={ctx} renderers={IMMERSIVE_ENTRY_RENDERERS} />
              )}
            </div>
          </div>
        </div>

        {/* Top zone (coupons, flyer, keywords strip) */}
        <EntrySections sections={zones.top} ctx={ctx} renderers={IMMERSIVE_ENTRY_RENDERERS} />

        {/* Content grid — main + sidebar zones */}
        <div className="max-w-7xl mx-auto px-6 pb-12">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-10">
            <div className="lg:col-span-2 space-y-10">
              <EntrySections sections={zones.main} ctx={ctx} renderers={IMMERSIVE_ENTRY_RENDERERS} />
              {/* Free-slot filler (classic parity): nudge a claimed merchant
                  whose shelf is still empty — hidden once any product exists.
                  The preview card keeps its light panel — a placed
                  illustration inside the dark plate. */}
              {ctx.actualProductCount <= 0 && ctx.featuredProducts.length === 0 && (
                <div className="bg-gray-900 border border-gray-700 p-6">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
                    <div>
                      <h3 className="text-lg font-bold text-white mb-2">
                        Your five free product slots are still open.
                      </h3>
                      <p className="text-sm text-gray-300 leading-relaxed">
                        Pick the 5 signature products customers constantly call to ask about —
                        the specialty items chain supermarkets never stock. They go on the
                        public product map, and when nearby shoppers search for them, your
                        store appears with actual prices and an{' '}
                        <strong>&quot;In-Stock at Store&quot;</strong> badge, pointing them
                        straight to your register.
                      </p>
                      <Link href={`/t/${ctx.listing.tenantId}/items/create`}
                        className="inline-flex items-center gap-1 text-sm text-blue-400 hover:text-blue-300 underline mt-3">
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
            <div className="space-y-6">
              <EntrySections sections={zones.sidebar} ctx={ctx} renderers={IMMERSIVE_ENTRY_RENDERERS} />
            </div>
          </div>
        </div>

        {/* Trailing zone + footer */}
        <EntrySections sections={zones.trailing} ctx={ctx} renderers={IMMERSIVE_ENTRY_RENDERERS} />
        <PoweredByFooter tenantId={tenantId} />
      </div>
    </>
  );
}
