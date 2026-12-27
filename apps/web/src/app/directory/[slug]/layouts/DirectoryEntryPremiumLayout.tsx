'use client';

import React from 'react';
import Link from 'next/link';
import { Globe, ArrowLeft, Crown } from 'lucide-react';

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
import CouponSpotlight from '@/components/storefront/CouponSpotlight';

import {
  EntrySections,
  EntrySectionCtx,
  useEntryPageSetup,
  ENTRY_ZONE_TOP,
  ENTRY_ZONE_SIDEBAR,
  ENTRY_ZONE_TRAILING,
  ENTRY_ZONE_HERO,
} from './entrySections';
import type { DirectoryEntryLayoutProps } from './types';

const PREMIUM_ZONE_SPEC = {
  hero: ENTRY_ZONE_HERO,
  top: [...ENTRY_ZONE_TOP, 'keywords'],
  sidebar: ENTRY_ZONE_SIDEBAR,
  trailing: ENTRY_ZONE_TRAILING,
};

/** Premium (stone/amber) renderers; unlisted keys fall back to the classic renderers. */
export const PREMIUM_ENTRY_RENDERERS: Record<string, (c: EntrySectionCtx, props?: Record<string, unknown>) => React.ReactNode> = {
  'entry-header': (c) => (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-6">
      <div className="flex items-center gap-5">
        {c.listing.logoUrl && c.canShowLogo && (
          <img src={c.listing.logoUrl} alt={c.listing.businessName} className="w-20 h-20 rounded-full object-cover ring-2 ring-amber-500/50" />
        )}
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <Crown className="w-5 h-5 text-amber-400" />
            <h1 className="text-3xl font-light tracking-wide">{c.listing.displayName || c.listing.businessName}</h1>
            <DemoBadge isDemo={c.isDemo} demoExpiresAt={c.demoExpiresAt} size="md" />
            {/* Community pick — suggestion provenance survives claim + dedupe. */}
            <SuggestionBadge listingOrigin={c.listing.listingOrigin} communitySuggested={c.listing.communitySuggested} variant="onDark" />
          </div>
          {c.listing.categories && c.listing.categories.length > 0 && (
            <p className="text-stone-400 mt-1">
              {c.listing.categories.filter((cat: any) => cat.isPrimary).map((cat: any) => cat.name).join(', ')}
            </p>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {c.isStorefrontEnabled && (
          <Link href={`/tenant/${c.slugForRelated || c.listing.tenantId}`}
            onClick={c.trackStorefrontClick}
            className="inline-flex items-center gap-2 px-6 py-2.5 bg-amber-500 text-stone-900 rounded-lg hover:bg-amber-400 transition-colors font-semibold text-sm">
            <Globe className="w-4 h-4" /> Storefront
          </Link>
        )}
        {c.showsHours && (
          <HoursStatusBadge status={c.hoursStatus} size="lg" animate={true} />
        )}
      </div>
    </div>
  ),

  coupons: (c) => (
    <section className="max-w-6xl mx-auto px-6 -mt-6 relative z-20 mb-4">
      <CouponSpotlight tenantId={c.listing.tenantId} variant="banner" />
    </section>
  ),

  keywords: (c) =>
    c.listing.keywords && c.listing.keywords.length > 0 && (
      <div className="max-w-6xl mx-auto px-6 mt-12 mb-8">
        <DirectoryKeywordTags keywords={c.listing.keywords} onKeywordClick={c.trackKeywordClick} />
      </div>
    ),

  description: (c) =>
    c.canShowAbout && (c.listing.description || c.businessProfile?.business_description || c.businessProfile?.businessDescription) && (
      <section className="border-l-2 border-amber-500 pl-6">
        <h2 className="text-sm font-semibold text-stone-500 uppercase tracking-wider mb-3">About</h2>
        {c.listing.description && (
          <p className="text-stone-800 leading-relaxed text-lg mb-3">{c.listing.description}</p>
        )}
        {c.showProfileDescription && (
          <p className="text-stone-800 leading-relaxed text-lg whitespace-pre-wrap">
            {c.businessProfile.business_description || c.businessProfile.businessDescription}
          </p>
        )}
      </section>
    ),

  gallery: (c) =>
    !c.showStatusPanel && c.canShowGallery && (
      <DirectoryPhotoGalleryDisplay listing={c.listing} {...c.businessProfile} isPublished={true} />
    ),

  'active-featured': (c) =>
    !c.showStatusPanel && c.activeFeatured?.hasActive && c.activeFeatured.products.length > 0 && (
      <TenantPaymentProvider tenantId={c.listing.tenantId}>
        <div className="mb-6">
          <h2 className="text-lg font-bold text-neutral-900 dark:text-white mb-3">Featured</h2>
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
        <section>
          <h2 className="text-sm font-semibold text-stone-500 uppercase tracking-wider mb-6">Featured Products</h2>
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
                <SmartProductCard key={`premium-${product.id}`} tenantId={c.listing.tenantId}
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
                        <h3 className="text-sm font-semibold text-stone-600 mb-3">{productTypeLabels[pt]}</h3>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                          {group.map(card)}
                        </div>
                      </div>
                    );
                  })}
                  {otherProducts.length > 0 && (
                    <div>
                      <h3 className="text-sm font-semibold text-stone-600 mb-3">Other Products</h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                        {otherProducts.map(card)}
                      </div>
                    </div>
                  )}
                </>
              );
            })()}
          </div>
          <div className="mt-6 text-right">
            <Link href={`/tenant/${c.slugForRelated || c.listing.tenantId}`} className="text-sm text-amber-700 hover:text-amber-800 font-medium">View All Products →</Link>
          </div>
        </section>
      </TenantPaymentProvider>
    ),

  categories: (c) =>
    !c.showStatusPanel && c.isStorefrontEnabled && c.storefrontCategories.categories.length > 0 && (
      <ProductCategoriesCollapsible categories={c.storefrontCategories.categories} tenantId={c.listing.tenantId} uncategorizedCount={c.storefrontCategories.uncategorizedCount} />
    ),

  reviews: (c) =>
    !c.showStatusPanel && <StoreRatingsSection tenantId={c.listing.tenantId} showWriteReview={true} />,

  faq: (c) =>
    c.faqFlags?.faq_enabled && c.faqFlags?.faq_display_storefront_accordion && c.tenantId && (
      <section className="bg-white rounded-xl p-8 border border-stone-200">
        <FaqStorefrontDisplay tenantId={c.tenantId} enabled={c.faqFlags.faq_enabled && c.faqFlags.faq_display_storefront_accordion}
          feedbackEnabled={c.faqFlags.faq_enabled && c.faqFlags.faq_display_feedback} defaultExpanded={false} />
      </section>
    ),

  contact: (c) =>
    !c.showStatusPanel && (c.canShowContact || c.whatsappCtaNumber) && (
      <div className="bg-white rounded-xl p-6 border border-stone-200">
        <h3 className="text-lg font-semibold text-stone-900 mb-4">Contact</h3>
        {c.canShowContact ? (
          <ContactInformationCollapsible tenant={c.listing} fullAddress={c.showsLocation ? c.fullAddress : ''} initialExpanded={true} isRetailStore={true} whatsappCtaNumber={c.whatsappCtaNumber} websiteUrl={c.contactWebsiteUrl} showEmail={c.showContactEmail} onPhoneClick={c.trackCallClick} onEmailClick={c.trackEmailClick} onWhatsappClick={() => c.trackExternalClick('whatsapp')} onWebsiteClick={() => c.trackExternalClick('website')} />
        ) : (
          c.whatsappCtaNumber && <WhatsAppCtaButton number={c.whatsappCtaNumber} businessName={c.listing.businessName} onTrack={() => c.trackExternalClick('whatsapp')} />
        )}
      </div>
    ),

  hours: (c) =>
    !c.showStatusPanel && c.showsHours && c.businessHours && (
      <div className="bg-white rounded-xl p-6 border border-stone-200">
        <h3 className="text-lg font-semibold text-stone-900 mb-4">Hours</h3>
        <BusinessHoursCollapsible businessHours={c.businessHours} isRetailStore={true} />
      </div>
    ),

  attributes: (c) =>
    !c.showStatusPanel && c.attributesVisible && (
      <ListingAttributeSections attributes={c.listing?.attributes} fulfillment={fulfillmentFromListing(c.listing)} tone="premium" />
    ),

  map: (c) =>
    !c.showStatusPanel && c.showsMap && c.listing.address && (
      <div className="bg-white rounded-xl p-6 border border-stone-200">
        <h3 className="text-lg font-semibold text-stone-900 mb-4">Location</h3>
        <GoogleMapEmbed address={c.fullAddress || c.listing.address} businessName={c.listing.businessName} />
      </div>
    ),

  'qr-share': (c) => (
    <>
      {c.canShowQr && (
        <div className="bg-white rounded-xl p-6 border border-stone-200 flex flex-col items-center">
          <TenantQRCode url={c.currentUrl} tenantId={c.listing.tenantId} label="Scan to Share"
            downloadName={c.listing.businessName?.toLowerCase().replace(/[^a-z0-9]/g, '-')} size={160} showDownload={true} pageType="directory" isPublic />
        </div>
      )}
      {/* Post-claim report CTA — a seedId here means a claimed seed. */}
      {c.canShowQr && c.listing.seedId && (
        <div className="bg-white rounded-xl p-6 border border-stone-200">
          <ClaimedReportCta
            seedId={c.listing.seedId}
            shortCode={c.listing.reportShortCode}
            tenantId={c.listing.tenantId}
            baseUrl={c.baseUrl}
            downloadName={c.listing.businessName?.toLowerCase().replace(/[^a-z0-9]/g, '-')}
          />
        </div>
      )}
    </>
  ),

  inquiry: (c) =>
    c.crmFlags?.crm_enabled && c.crmFlags?.crm_inquiry_directory_enabled && !c.showStatusPanel && c.tenantId && (
      <div className="bg-white rounded-xl p-6 border border-stone-200">
        <h3 className="text-lg font-semibold text-stone-900 mb-4">Inquiry</h3>
        <PublicInquiryForm tenantId={c.tenantId} tenantName={c.listing.businessName || c.listing.name} listingId={c.listing.id} sourceLabel="Directory" intentOptions={['Products & availability', 'Hours & directions', 'Ordering & pickup', 'Claim or correct this listing', 'Other']} />
      </div>
    ),
};

export default function DirectoryEntryPremiumLayout(props: DirectoryEntryLayoutProps) {
  const { tenantId, listing, tenantInfo, showStatusPanel, currentUrl, baseUrl } = props;

  const { ctx, zones, nav } = useEntryPageSetup(props, PREMIUM_ZONE_SPEC);
  const primaryColor = ctx.primaryColor;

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

      <div className="min-h-screen bg-stone-50">
        {/* Premium Header Band — 'entry-header' section rendered inside */}
        <div
          className={`text-stone-100 ${primaryColor ? '' : 'bg-stone-900'}`}
          style={primaryColor ? { background: `linear-gradient(135deg, ${primaryColor} 0%, ${primaryColor}88 50%, ${primaryColor}33 100%)` } : undefined}
        >
          <div className="max-w-6xl mx-auto px-6 py-6">
            <div className="flex items-center justify-between gap-4 mb-4">
              <Link href="/directory" className="inline-flex items-center text-sm text-stone-400 hover:text-white transition-colors">
                <ArrowLeft className="w-4 h-4 mr-2" /> Directory
              </Link>
              {/* Sub-page Navigation — enabled pages from the section registry */}
              {nav.length > 1 && (
                <nav className="flex items-center gap-5 text-sm font-medium overflow-x-auto" aria-label="Listing pages">
                  {nav.map((item) => (
                    <a key={item.href} href={item.href} className="text-stone-400 hover:text-white transition-colors whitespace-nowrap">
                      {item.label}
                    </a>
                  ))}
                </nav>
              )}
            </div>
            {showStatusPanel && tenantInfo ? (
              <StorefrontStatusPanel tenantInfo={tenantInfo} />
            ) : (
              <EntrySections sections={zones.hero} ctx={ctx} renderers={PREMIUM_ENTRY_RENDERERS} />
            )}
          </div>
        </div>

        {/* Hero Image Band */}
        {listing.coverImageUrl && (
          <div className="w-full h-64 sm:h-80">
            <img src={listing.coverImageUrl} alt="" className="w-full h-full object-cover" />
          </div>
        )}

        {/* Top zone (coupons, flyer, keywords strip) */}
        <EntrySections sections={zones.top} ctx={ctx} renderers={PREMIUM_ENTRY_RENDERERS} />

        {/* Content grid — main + sidebar zones */}
        <div className="max-w-6xl mx-auto px-6 pb-12">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-12">
            <div className="lg:col-span-2 space-y-12">
              <EntrySections sections={zones.main} ctx={ctx} renderers={PREMIUM_ENTRY_RENDERERS} />
            </div>
            <div className="space-y-6">
              <EntrySections sections={zones.sidebar} ctx={ctx} renderers={PREMIUM_ENTRY_RENDERERS} />
            </div>
          </div>
        </div>

        {/* Trailing zone + footer */}
        <EntrySections sections={zones.trailing} ctx={ctx} renderers={PREMIUM_ENTRY_RENDERERS} />
        <PoweredByFooter tenantId={tenantId} />
      </div>
    </>
  );
}
