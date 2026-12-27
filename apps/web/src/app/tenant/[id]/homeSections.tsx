'use client';

import React from 'react';
import LastViewed from '@/components/directory/LastViewed';
import ListingAttributeSections from '@/components/directory/ListingAttributeSections';
import { fulfillmentFromListing, hasColumnFacts } from '@/lib/attribute-column-facts';
import CollapsibleCatalogSidebar from '@/components/storefront/CollapsibleCatalogSidebar';
import CouponSpotlight from '@/components/storefront/CouponSpotlight';
import { CuratedPublicReviewsSection } from '@/components/reviews/CuratedPublicReviewsSection';
import { DigitalSection } from '@/components/storefront/sections/DigitalSection';
import { FAQSection } from '@/components/storefront/sections/FAQSection';
import { HybridSection } from '@/components/storefront/sections/HybridSection';
import { InquirySection } from '@/components/storefront/sections/InquirySection';
import { ProductSection } from '@/components/storefront/sections/ProductSection';
import { ReviewsSection } from '@/components/storefront/sections/ReviewsSection';
import { ServiceSection } from '@/components/storefront/sections/ServiceSection';
import { SocialProofSection } from '@/components/storefront/sections/SocialProofSection';
import { StoreAboutSection, StoreInfoSection } from '@/components/storefront/sections/StoreInfoSection';
import { SectionInstance } from '@/lib/page-sections/types';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import ShelfSlotsPreview from '@/components/place/ShelfSlotsPreview';
import { StorefrontRecommendations } from './StorefrontClient';

/**
 * Home-surface section context — everything the extracted blocks below read
 * from StorefrontClientWrapper's scope. Kept `any`-heavy to match the
 * wrapper's existing prop types rather than re-typing them here.
 */
export interface HomeSectionCtx {
  tenantId: string;
  tenant: any;
  businessName: string;
  logoUrl: string | null;
  storefrontStatus: any;
  isRetailStore: boolean;
  isServiceStore: boolean;
  isSocialStore: boolean;
  isProductsOnly: boolean;
  isFullWidth: boolean;
  businessHours: any;
  mapLocation: any;
  contactInfo: any;
  hoursStatus: any;
  primaryGBPCategory: any;
  tenantSlug: string;
  totalItems: number;
  currentPage: number;
  totalPages: number;
  search?: string;
  category?: string;
  featured?: string;
  view?: string;
  products: any[];
  physicalProducts: any[];
  serviceProducts: any[];
  digitalProducts: any[];
  hybridProducts: any[];
  categories: any[];
  productCategories: any[];
  storeCategories: any[];
  showServices: boolean;
  showDigital: boolean;
  showHybrid: boolean;
  showSocialProof: boolean;
  faqEnabled: boolean;
  faqFeedbackEnabled: boolean;
  crmInquiryStorefrontEnabled: boolean;
  featuredData: any;
  activeFeatured: any;
  featuredCounts: Record<string, number>;
  allowedFeaturedTypes: string[];
  storefrontOptionFlags: any;
  socialCommerceFlags: any;
  currentUrl: string;
  getFeaturedTypeName: (type: string) => string;
  getCategoryUrl: (category: any, basePath: string) => string;
  // storefront option visibility flags
  showsHours: boolean;
  showsHoursStatus: boolean;
  showsAnimatedHours: boolean;
  showsMap: boolean;
  showsLocation: boolean;
  showsContact: boolean;
  showsSocialMedia: boolean;
  showsFulfillment: boolean;
  showsInteractiveMaps: boolean;
  showsReviews: boolean;
  showsGallery: boolean;
  showsVariants: boolean;
  showsCategoryProduct: boolean;
  showsQRCodes: boolean;
  showsRecommendStore: boolean;
  showsRecentlyViewed: boolean;
}

export const HOME_SECTION_RENDERERS: Record<string, (c: HomeSectionCtx) => React.ReactNode> = {
  'about-strip': (c) =>
    !c.storefrontStatus.shouldShowPanel && (
      <StoreAboutSection
        tenantId={c.tenantId}
        tenant={c.tenant}
        businessName={c.businessName}
        logoUrl={c.logoUrl}
        layoutVariant="classic"
        storefrontStatus={c.storefrontStatus}
        isRetailStore={c.isRetailStore}
        businessHours={c.businessHours}
        mapLocation={c.mapLocation}
        contactInfo={c.contactInfo}
        hoursStatus={c.hoursStatus}
        primaryGBPCategory={c.primaryGBPCategory}
        totalItems={c.totalItems}
        showsHours={c.showsHours}
        showsHoursStatus={c.showsHoursStatus}
        showsAnimatedHours={c.showsAnimatedHours}
        showsMap={c.showsMap}
        showsLocation={c.showsLocation}
        showsContact={c.showsContact}
        showsSocialMedia={c.showsSocialMedia}
        showsFulfillment={c.showsFulfillment}
        showsInteractiveMaps={c.showsInteractiveMaps}
        showsReviews={c.showsReviews}
      />
    ),

  'coupons': (c) =>
    !c.storefrontStatus.shouldShowPanel && (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mb-6">
        <CouponSpotlight tenantId={c.tenantId} variant="card" />
      </div>
    ),

  'products': (c) =>
    c.totalItems <= 0 && c.physicalProducts.length === 0 && !c.storefrontStatus.shouldShowPanel ? (
      /* Claimed store with an empty catalog — the place-entry slot filler:
         nudge the merchant to fill the five free product slots. Real
         products replace it. */
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mb-6">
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
              <Link href={`/t/${c.tenantId}/items/create`}
                className="inline-flex items-center gap-1 text-sm text-blue-600 hover:text-blue-700 underline mt-3">
                Add your first product <ArrowRight className="w-3 h-3" />
              </Link>
            </div>
            <div className="flex justify-center">
              <ShelfSlotsPreview
                className="w-full max-w-sm"
                framing={{ heading: 'Example shelf — fill it to make it yours', badge: 'Illustrative preview' }}
              />
            </div>
          </div>
        </div>
      </div>
    ) : (
    <ProductSection
      tenantId={c.tenantId}
      tenant={c.tenant}
      businessName={c.businessName}
      tenantSlug={c.tenantSlug}
      products={c.physicalProducts}
      categories={c.categories}
      productCategories={c.productCategories}
      search={c.search}
      category={c.category}
      featured={c.featured}
      view={c.view}
      currentPage={c.currentPage}
      totalPages={c.totalPages}
      totalItems={c.totalItems}
      isProductsOnly={c.isProductsOnly}
      isFullWidth={c.isFullWidth}
      storefrontStatus={c.storefrontStatus}
      showsCategoryProduct={c.showsCategoryProduct}
      showsQRCodes={c.showsQRCodes}
      showsGallery={c.showsGallery}
      showsVariants={c.showsVariants}
      allowedFeaturedTypes={c.allowedFeaturedTypes}
      featuredData={c.featuredData}
      activeFeatured={c.activeFeatured ?? undefined}
      featuredCounts={c.featuredCounts}
      hasActivePaymentGateway={c.tenant.metadata?.hasActivePaymentGateway}
      defaultGatewayType={c.tenant.metadata?.defaultGatewayType}
      layoutVariant="classic"
      currentUrl={c.currentUrl}
      storefrontOptionFlags={c.storefrontOptionFlags}
      getFeaturedTypeName={c.getFeaturedTypeName}
      getCategoryUrl={c.getCategoryUrl}
      isSocialStore={c.isSocialStore}
      socialCommerceFlags={c.socialCommerceFlags}
    />
    ),

  'services': (c) =>
    c.showServices && c.serviceProducts.length > 0 && !c.storefrontStatus.shouldShowPanel && (
      <ServiceSection
        tenantId={c.tenantId}
        tenant={c.tenant}
        businessName={c.businessName}
        services={c.serviceProducts}
        layoutVariant="classic"
        isServiceStore={c.isServiceStore}
        hasActivePaymentGateway={c.tenant.metadata?.hasActivePaymentGateway}
        isSocialStore={c.isSocialStore}
        socialCommerceFlags={c.socialCommerceFlags}
        currentUrl={c.currentUrl}
      />
    ),

  'digital': (c) =>
    c.showDigital && c.digitalProducts.length > 0 && !c.storefrontStatus.shouldShowPanel && (
      <DigitalSection
        tenantId={c.tenantId}
        tenant={c.tenant}
        businessName={c.businessName}
        digitalProducts={c.digitalProducts}
        layoutVariant="classic"
        hasActivePaymentGateway={c.tenant.metadata?.hasActivePaymentGateway}
        isSocialStore={c.isSocialStore}
        socialCommerceFlags={c.socialCommerceFlags}
        currentUrl={c.currentUrl}
      />
    ),

  'hybrid': (c) =>
    c.showHybrid && c.hybridProducts.length > 0 && !c.storefrontStatus.shouldShowPanel && (
      <HybridSection
        tenantId={c.tenantId}
        tenant={c.tenant}
        businessName={c.businessName}
        hybridProducts={c.hybridProducts}
        layoutVariant="classic"
        hasActivePaymentGateway={c.tenant.metadata?.hasActivePaymentGateway}
        isSocialStore={c.isSocialStore}
        socialCommerceFlags={c.socialCommerceFlags}
        currentUrl={c.currentUrl}
      />
    ),

  'social-proof': (c) =>
    c.showSocialProof && !c.storefrontStatus.shouldShowPanel && (
      <SocialProofSection
        tenantId={c.tenantId}
        tenant={c.tenant}
        businessName={c.businessName}
        layoutVariant="classic"
        isSocialStore={c.isSocialStore}
        socialCommerceFlags={c.socialCommerceFlags}
      />
    ),

  'store-info': (c) =>
    !c.storefrontStatus.shouldShowPanel && (
      <StoreInfoSection
        tenantId={c.tenantId}
        tenant={c.tenant}
        businessName={c.businessName}
        logoUrl={c.logoUrl}
        layoutVariant="classic"
        storefrontStatus={c.storefrontStatus}
        isRetailStore={c.isRetailStore}
        isProductsOnly={c.isProductsOnly}
        businessHours={c.businessHours}
        mapLocation={c.mapLocation}
        contactInfo={c.contactInfo}
        hoursStatus={c.hoursStatus}
        primaryGBPCategory={c.primaryGBPCategory}
        totalItems={c.totalItems}
        showsHours={c.showsHours}
        showsHoursStatus={c.showsHoursStatus}
        showsAnimatedHours={c.showsAnimatedHours}
        showsMap={c.showsMap}
        showsLocation={c.showsLocation}
        showsContact={c.showsContact}
        showsSocialMedia={c.showsSocialMedia}
        showsFulfillment={c.showsFulfillment}
        showsInteractiveMaps={c.showsInteractiveMaps}
        showsReviews={c.showsReviews}
      />
    ),

  // Directory listing attribute chips (migration 267) — owner-confirmed +
  // reported facts on the merchant's owned surface; rendered chips double as
  // machine-readable signal for audit scans.
  'attributes': (c) =>
    !c.storefrontStatus.shouldShowPanel &&
    ((Array.isArray(c.tenant?.listingAttributes) && c.tenant.listingAttributes.length > 0) ||
      hasColumnFacts(fulfillmentFromListing(c.tenant?.listingFulfillment))) && (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <ListingAttributeSections
          attributes={c.tenant.listingAttributes}
          fulfillment={fulfillmentFromListing(c.tenant?.listingFulfillment)}
          tone="classic"
        />
      </div>
    ),

  'catalog-sidebar': (c) =>
    !c.storefrontStatus.shouldShowPanel &&
    c.showsCategoryProduct &&
    (c.categories.length > 0 || c.productCategories.length > 0 || c.storeCategories.length > 0) &&
    c.isRetailStore && (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <CollapsibleCatalogSidebar
          tenantId={c.tenantId}
          categories={c.categories}
          totalProducts={c.totalItems || 0}
          productsLength={c.products.length}
          tenantSlug={c.tenant.slug}
          tenantLogo={c.tenant.metadata?.logo_url}
          totalPages={c.totalPages || 1}
          currentPage={c.currentPage || 1}
          search={c.search}
          currentCategory={c.category}
          featured={c.featured}
          view={c.view}
          featuredCounts={c.featuredCounts}
        />
      </div>
    ),

  'faq': (c) =>
    !c.storefrontStatus.shouldShowPanel && (
      <FAQSection
        tenantId={c.tenantId}
        faqEnabled={c.faqEnabled}
        faqFeedbackEnabled={c.faqFeedbackEnabled}
        layoutVariant="classic"
      />
    ),

  'inquiry': (c) =>
    c.crmInquiryStorefrontEnabled && !c.storefrontStatus.shouldShowPanel && c.tenantId && (
      <InquirySection
        tenantId={c.tenantId}
        businessName={c.businessName}
        layoutVariant="classic"
      />
    ),

  'reviews': (c) =>
    !c.storefrontStatus.shouldShowPanel && c.showsReviews && (
      <ReviewsSection tenantId={c.tenantId} layoutVariant="classic" />
    ),

  'curated-reviews': (c) =>
    !c.storefrontStatus.shouldShowPanel && c.tenantId && (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <CuratedPublicReviewsSection
          slug={c.tenantId}
          surface="storefront"
          businessName={c.businessName}
        />
      </div>
    ),

  'recommendations': (c) =>
    !c.storefrontStatus.shouldShowPanel && c.isRetailStore && c.showsRecommendStore && (
      <StorefrontRecommendations tenantId={c.tenantId} />
    ),

  'last-viewed': (c) =>
    !c.storefrontStatus.shouldShowPanel && c.showsRecentlyViewed && <LastViewed showEmptyState={false} />,
};

/** Renders the merged home section list; skips disabled + unknown keys. */
export function HomeSections({ sections, ctx }: { sections: SectionInstance[]; ctx: HomeSectionCtx }) {
  return (
    <>
      {sections.map((inst, i) => {
        if (inst.enabled === false) return null;
        const render = HOME_SECTION_RENDERERS[inst.key];
        return render ? <React.Fragment key={`${inst.key}-${i}`}>{render(ctx)}</React.Fragment> : null;
      })}
    </>
  );
}
