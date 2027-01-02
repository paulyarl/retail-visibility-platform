'use client';

import React from 'react';
import Link from 'next/link';

import RelatedStores from '@/components/directory/RelatedStores';
import ChainLocationsStrip from '@/components/directory/ChainLocationsStrip';
import DirectoryActions from '@/components/directory/DirectoryActions';
import { CuratedPublicReviewsSection } from '@/components/reviews/CuratedPublicReviewsSection';
import StoreRatingsSection from '@/components/directory/StoreRatingsSection';
import GoogleMapEmbed from '@/components/shared/GoogleMapEmbed';
import BusinessHoursCollapsible from '@/components/storefront/BusinessHoursCollapsible';
import ListingAttributeSections from '@/components/directory/ListingAttributeSections';
import { fulfillmentFromListing } from '@/lib/attribute-column-facts';
import ContactInformationCollapsible from '@/components/directory/ContactInformationCollapsible';
import WhatsAppCtaButton from '@/components/directory/WhatsAppCtaButton';
import DirectoryPhotoGalleryDisplay from '@/components/directory/DirectoryPhotoGalleryDisplay';
import ProductCategoriesCollapsible from '@/components/directory/ProductCategoriesCollapsible';
import SmartProductCard from '@/components/products/SmartProductCard';
import EnhancedProductDisplay from '@/components/storefront/EnhancedProductDisplay';
import { TenantPaymentProvider } from '@/contexts/TenantPaymentContext';
import DirectoryKeywordTags from '@/components/directory/DirectoryKeywordTags';
import { TenantQRCode } from '@/components/public/TenantQRCode';
import { ClaimedReportCta } from '@/components/directory/ClaimedReportCta';
import FaqStorefrontDisplay from '@/components/faq/FaqStorefrontDisplay';
import PublicInquiryForm from '@/components/crm/PublicInquiryForm';
import LastViewed from '@/components/directory/LastViewed';
import DemoBadge from '@/components/shared/DemoBadge';
import SuggestionBadge from '@/components/directory/SuggestionBadge';
import CouponSpotlight from '@/components/storefront/CouponSpotlight';
import FlyerSection from '@/components/storefront/FlyerSection';
import ShelfSiblingsRail from '@/components/place/ShelfSiblingsRail';
import { MapPin, Tag } from 'lucide-react';
import { getCategoryUrl, getPlaceCityShelfUrl } from '@/utils/slug';
import { primaryCategoryLabel } from '@/lib/shelf-siblings';

import type { SectionInstance } from '@/lib/page-sections/types';
import type { DirectoryEntryLayoutProps } from './types';
import { mergeWithDefaults } from '@/lib/page-sections/defaults';
import { buildDirectoryNav } from '@/lib/page-sections/nav';
import { showsListingPhotoGallery } from '@/lib/place-photo-gallery';
import { useQrScanTracking } from '@/hooks/useQrScanTracking';
import { useDirectoryPresenceTracking } from '@/hooks/useDirectoryPresenceTracking';

/**
 * Entry-surface section context — DirectoryEntryLayoutProps plus the derived
 * flags ClassicLayout computed before render (moved into the ctx builder in
 * the layout file).
 */
export interface EntrySectionCtx extends DirectoryEntryLayoutProps {
  canShowLogo: boolean;
  canShowAbout: boolean;
  canShowGallery: boolean;
  canShowQr: boolean;
  canShowSocial: boolean;
  canShowContact: boolean;
  whatsappCtaNumber: string | null;
  /** email_display pref — per-channel switch inside the contact panel. */
  showContactEmail: boolean;
  /** External-link gate + listing website — the contact panel's website row. */
  contactWebsiteUrl: string | null;
  attributesVisible: boolean;
  profileDescription: string | null;
  showProfileDescription: boolean;
  primaryColor: string | null;
  /** Share-QR target — the /d/{code} short link when the seed carries a
   *  permanent short code (fewer QR modules → bigger dots); the raw
   *  currentUrl for listings with no seed short code. */
  shareQrUrl: string;
  trackCallClick: () => void;
  trackStorefrontClick: () => void;
  trackKeywordClick: (keyword: string) => void;
  trackCategoryClick: (detail: string) => void;
  trackExternalClick: (destination: string) => void;
  trackEmailClick: () => void;
}

/** Sections rendered above the main column (between hero band and container). */
export const ENTRY_ZONE_TOP = ['coupons', 'flyer'];
/** Sections rendered after the main surface closes (trailing strips). */
export const ENTRY_ZONE_TRAILING = ['chain-locations', 'related-stores', 'shelf-siblings', 'last-viewed'];
/** Sections grid layouts (editorial/immersive/premium) place in the sidebar column.
 *  Explorables (browse chips, search keywords) are secondary post-content
 *  navigation — they sit in the right rail directly under Store Hours,
 *  never in the hero. */
export const ENTRY_ZONE_SIDEBAR = ['contact', 'hours', 'browse-places', 'keywords', 'attributes', 'map', 'inquiry', 'qr-share'];
/** Sections consumed by the layout's own hero chrome rather than the section stream. */
export const ENTRY_ZONE_HERO = ['entry-header'];

/**
 * Mirror of placeSections.mapShelfItems (private there): project any
 * evidence-backed shelf items onto the preview card. Claimed listings
 * normally carry none → the illustrative sample renders. Shared by the
 * entry layouts that adopt the classic free-slot filler.
 */
export function mapShelfItems(
  shelfItems: Array<{ name: string; evidence?: string | null; observedOn?: string | null }> | null | undefined,
): { name: string; tag: string; evidence?: string | null }[] | undefined {
  if (!Array.isArray(shelfItems) || shelfItems.length === 0) return undefined;
  const tagFor = (it: { observedOn?: string | null }) =>
    it.observedOn === 'reviews' ? 'Shoppers mention' : 'Commonly carried';
  return shelfItems.map((it) => ({ name: it.name, tag: tagFor(it), evidence: it.evidence ?? null }));
}

export interface EntryZoneSpec {
  hero?: string[];
  top?: string[];
  sidebar?: string[];
  /** Explicit main-column keys; when omitted, main receives all unassigned keys. */
  main?: string[];
  /** Full-width sections rendered between the grid and trailing strips. */
  full?: string[];
  trailing?: string[];
  /** Where enabled keys not claimed by an explicit list land (default 'main'). */
  rest?: 'main' | 'full';
}

export function partitionEntrySections(sections: SectionInstance[], spec: EntryZoneSpec = {}) {
  const enabled = sections.filter((s) => s.enabled !== false);
  const hero = spec.hero ?? [];
  const top = spec.top ?? ENTRY_ZONE_TOP;
  const sidebar = spec.sidebar ?? [];
  const trailing = spec.trailing ?? ENTRY_ZONE_TRAILING;
  const full = spec.full ?? [];
  const restZone = spec.rest ?? 'main';

  const explicitlyAssigned = new Set([...hero, ...top, ...sidebar, ...trailing, ...full, ...(spec.main ?? [])]);
  const restKeys = enabled.filter((s) => !explicitlyAssigned.has(s.key)).map((s) => s.key);
  const mainKeys = spec.main ?? (restZone === 'main' ? restKeys : []);
  const fullKeys = [...full, ...(restZone === 'full' ? restKeys : [])];

  const pick = (keys: string[]) => enabled.filter((s) => keys.includes(s.key));
  return {
    hero: pick(hero),
    top: pick(top),
    sidebar: pick(sidebar),
    main: pick(mainKeys),
    full: pick(fullKeys),
    trailing: pick(trailing),
  };
}

export function sortSectionsByKeys(sections: SectionInstance[], keys: string[]): SectionInstance[] {
  return [...sections].sort((a, b) => {
    const ai = keys.indexOf(a.key);
    const bi = keys.indexOf(b.key);
    return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi);
  });
}

export const ENTRY_SECTION_RENDERERS: Record<string, (c: EntrySectionCtx, props?: Record<string, unknown>) => React.ReactNode> = {
  coupons: (c) => (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 -mt-4 relative z-20 mb-4">
      <CouponSpotlight tenantId={c.listing.tenantId} variant="card" />
    </section>
  ),

  flyer: (c) => (
    <FlyerSection tenantSlug={c.listing.tenantId} tenantId={c.listing.tenantId} surface="directory" />
  ),

  'entry-header': (c) =>
    c.listing.businessName && (
      <div className="bg-white rounded-lg shadow-sm p-6">
        <div className="flex items-start gap-6">
          {c.listing.logoUrl && c.canShowLogo && (
            <img src={c.listing.logoUrl} alt={c.listing.businessName} className="w-16 h-16 rounded-lg object-cover flex-shrink-0" />
          )}
          <div className="flex-1">
            <h1 className="text-3xl font-bold text-gray-900 flex items-center gap-2 flex-wrap">
              {c.listing.displayName || c.listing.businessName}
              <DemoBadge isDemo={c.isDemo} demoExpiresAt={c.demoExpiresAt} size="md" />
            </h1>
            {(c.listing.listingOrigin === 'public_suggestion' || c.listing.communitySuggested ||
              (c.tenantInfo && c.listing.categories && c.listing.categories.length > 0)) && (
              <div className="flex flex-wrap items-center gap-2 mt-3">
                {/* Community pick — suggestion provenance survives the
                    listing_origin → 'claimed' flip and seed dedupe. */}
                <SuggestionBadge listingOrigin={c.listing.listingOrigin} communitySuggested={c.listing.communitySuggested} />
                {c.tenantInfo && c.listing.categories && c.listing.categories.length > 0 && (
                  c.listing.categories.sort((a: any, b: any) => {
                    if (a.isPrimary && !b.isPrimary) return -1;
                    if (!a.isPrimary && b.isPrimary) return 1;
                    return a.name.localeCompare(b.name);
                  }).map((category: any, index: number) => (
                    <Link key={category.id || index} href={`/directory/categories/${category.slug}`}
                      onClick={() => c.trackCategoryClick(`category:${category.slug || category.name}`)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${category.isPrimary ? 'bg-purple-100 text-purple-700 border border-purple-300 hover:bg-purple-200' : 'bg-gray-100 text-gray-700 border border-gray-300 hover:bg-gray-200'}`}
                      title={`Browse all ${category.name} stores`}>
                      <span>{category.name}</span>
                    </Link>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
        {!c.showStatusPanel && (c.showsHours || c.isStorefrontEnabled) && (
          <div className="mt-4 pt-4 border-t border-gray-200 flex items-center justify-between">
            {c.isStorefrontEnabled && (
              <a href={`/tenant/${c.slugForRelated || c.listing.tenantId}`}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium bg-green-100 text-green-700 border border-green-300 hover:bg-green-200 transition-colors whitespace-nowrap"
                title="View Store Products">
                <svg aria-hidden="true" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" /></svg>
                <span className="hidden lg:inline">Products</span>
              </a>
            )}
            {c.isStorefrontEnabled && (
              <a href={`/shops/${c.slugForRelated || c.listing.tenantId}`}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium bg-green-100 text-green-700 border border-green-300 hover:bg-green-200 transition-colors whitespace-nowrap"
                title="View Store in Shops">
                <svg aria-hidden="true" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 110-4 2 2 0 000 4zm0 0v10a2 2 0 002 2h2a1 1 0 011 1v5m-4 0h4z" /></svg>
                <span className="hidden lg:inline">Shop</span>
              </a>
            )}
            {c.showsHours && (
              <a onClick={() => { const el = document.getElementById('hours-section'); if (el) el.scrollIntoView({ behavior: 'smooth' }); }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium bg-purple-100 text-purple-700 border border-purple-300 hover:bg-purple-200 transition-colors whitespace-nowrap"
                title="View Store Hours">
                <svg aria-hidden="true" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                <span className="hidden lg:inline">Hours</span>
              </a>
            )}
            <DirectoryActions listing={{ business_name: c.listing.businessName, slug: c.listing.slug, tenantId: c.listing.tenantId, id: c.listing.id }} currentUrl={c.currentUrl} />
          </div>
        )}
      </div>
    ),

  contact: (c) =>
    !c.showStatusPanel && (c.canShowContact || c.whatsappCtaNumber) && (
      <div className="bg-white rounded-lg shadow-sm p-6">
        <h2 className="vs-section-plaque text-sm mb-4">Contact</h2>
        {c.canShowContact ? (
          <ContactInformationCollapsible tenant={c.listing} fullAddress={c.showsLocation ? c.fullAddress : ''} initialExpanded={true} isRetailStore={true} whatsappCtaNumber={c.whatsappCtaNumber} websiteUrl={c.contactWebsiteUrl} showEmail={c.showContactEmail} onPhoneClick={c.trackCallClick} onEmailClick={c.trackEmailClick} onWhatsappClick={() => c.trackExternalClick('whatsapp')} onWebsiteClick={() => c.trackExternalClick('website')} />
        ) : (
          c.whatsappCtaNumber && <WhatsAppCtaButton number={c.whatsappCtaNumber} businessName={c.listing.businessName} onTrack={() => c.trackExternalClick('whatsapp')} />
        )}
        <div id="contact-section" className="flex w-full h-0.5 bg-gradient-to-r from-transparent via-orange-500 to-transparent" />
        {/* Social Links */}
        {c.canShowSocial && (c.businessProfile?.social_links || c.businessProfile?.socialLinks) && Object.keys(c.businessProfile.social_links || c.businessProfile.socialLinks).length > 0 && (
          <div className="pt-3 border-t border-neutral-200 mt-3">
            <h2 className="text-lg font-semibold text-neutral-500 mb-3">Follow Us</h2>
            <div className="flex flex-wrap gap-4">
              {(c.businessProfile.social_links?.facebook || c.businessProfile.socialLinks?.facebook) && (
                <a href={c.businessProfile.social_links?.facebook || c.businessProfile.socialLinks?.facebook} target="_blank" rel="noopener noreferrer"
                  onClick={() => c.trackExternalClick('facebook')}
                  className="text-blue-600 hover:text-blue-700" title="Facebook">Facebook</a>
              )}
              {(c.businessProfile.social_links?.instagram || c.businessProfile.socialLinks?.instagram) && (
                <a href={c.businessProfile.social_links?.instagram || c.businessProfile.socialLinks?.instagram} target="_blank" rel="noopener noreferrer"
                  onClick={() => c.trackExternalClick('instagram')}
                  className="text-pink-600 hover:text-pink-700" title="Instagram">Instagram</a>
              )}
              {(c.businessProfile.social_links?.twitter || c.businessProfile.socialLinks?.twitter) && (
                <a href={c.businessProfile.social_links?.twitter || c.businessProfile.socialLinks?.twitter} target="_blank" rel="noopener noreferrer"
                  onClick={() => c.trackExternalClick('twitter')}
                  className="text-blue-400 hover:text-blue-500" title="Twitter/X">Twitter/X</a>
              )}
              {(c.businessProfile.social_links?.linkedin || c.businessProfile.socialLinks?.linkedin) && (
                <a href={c.businessProfile.social_links?.linkedin || c.businessProfile.socialLinks?.linkedin} target="_blank" rel="noopener noreferrer"
                  onClick={() => c.trackExternalClick('linkedin')}
                  className="text-blue-700 hover:text-blue-800" title="LinkedIn">LinkedIn</a>
              )}
              {(c.businessProfile.social_links?.youtube || c.businessProfile.socialLinks?.youtube) && (
                <a href={c.businessProfile.social_links?.youtube || c.businessProfile.socialLinks?.youtube} target="_blank" rel="noopener noreferrer"
                  onClick={() => c.trackExternalClick('youtube')}
                  className="text-red-600 hover:text-red-700" title="YouTube">YouTube</a>
              )}
              {(c.businessProfile.social_links?.tiktok || c.businessProfile.socialLinks?.tiktok) && (
                <a href={c.businessProfile.social_links?.tiktok || c.businessProfile.socialLinks?.tiktok} target="_blank" rel="noopener noreferrer"
                  onClick={() => c.trackExternalClick('tiktok')}
                  className="text-gray-700 hover:text-gray-800" title="TikTok">TikTok</a>
              )}
            </div>
          </div>
        )}
      </div>
    ),

  hours: (c) =>
    !c.showStatusPanel && c.showsHours && c.businessHours && (
      <>
        <BusinessHoursCollapsible businessHours={c.businessHours} isRetailStore={true} status={c.hoursStatus} />
        <div id="hours-section" className="flex w-full h-0.5 bg-gradient-to-r from-transparent via-blue-500 to-transparent" />
      </>
    ),

  attributes: (c) =>
    !c.showStatusPanel && c.attributesVisible && (
      <ListingAttributeSections attributes={c.listing?.attributes} fulfillment={fulfillmentFromListing(c.listing)} tone="classic" />
    ),

  map: (c) =>
    !c.showStatusPanel && c.showsMap && c.listing.address && (
      <div className="bg-white rounded-lg shadow-sm p-6">
        <div id="map-section" className="flex w-full h-0.5 bg-gradient-to-r from-transparent via-blue-500 to-transparent" />
        <h2 className="vs-section-plaque text-sm mb-4">Our Location</h2>
        <GoogleMapEmbed address={c.fullAddress || c.listing.address} businessName={c.listing.businessName} directionsHref={`/directory/${encodeURIComponent(c.listing.slug || c.slugForRelated)}/directions`} />
      </div>
    ),

  inquiry: (c) =>
    c.crmFlags?.crm_enabled && c.crmFlags?.crm_inquiry_directory_enabled && !c.showStatusPanel && c.tenantId && (
      <div className="bg-white rounded-lg shadow-sm p-6">
        <div className="flex items-center gap-2 mb-3">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center shadow-sm">
            <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5">
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
            </svg>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-gray-900">Send an Inquiry</h3>
            <p className="text-xs text-neutral-500">Ask {c.listing.businessName || c.listing.name || 'this store'} a question</p>
          </div>
        </div>
        <PublicInquiryForm tenantId={c.tenantId} tenantName={c.listing.businessName || c.listing.name} listingId={c.listing.id} sourceLabel="Directory" intentOptions={['Products & availability', 'Hours & directions', 'Ordering & pickup', 'Claim or correct this listing', 'Other']} />
      </div>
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
        <div id="products-section" className="flex w-full h-0.5 bg-gradient-to-r from-transparent via-green-500 to-transparent" />
        <div className="bg-white rounded-lg shadow-sm p-6">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-2xl font-bold text-gray-900">Featured products</h2>
            <Link href={`/tenant/${c.slugForRelated || c.listing.tenantId}`} className="text-sm text-blue-600 hover:text-blue-700 font-medium">View all products</Link>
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
              const cardFor = (product: any) => (
                <SmartProductCard
                  key={`directory-featured-${product.id}`}
                  tenantId={c.listing.tenantId}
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
                  tenantName={c.listing.businessName}
                  tenantLogo={c.tenantLogo?.toString() || c.listing.logoUrl}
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
                        <h3 className="text-sm font-semibold text-gray-700 mb-3">{productTypeLabels[pt]}</h3>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                          {group.map(cardFor)}
                        </div>
                      </div>
                    );
                  })}

                  {otherProducts.length > 0 && (
                    <div>
                      <h3 className="text-sm font-semibold text-gray-700 mb-3">Other Products</h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                        {otherProducts.map(cardFor)}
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

  description: (c) =>
    (!c.showStatusPanel && c.canShowAbout && (c.listing.description || c.profileDescription)) && (
      <div className="bg-white rounded-lg shadow-sm p-6">
        <h2 className="vs-section-plaque text-sm mb-4">About {c.listing.businessName}</h2>
        <div className="prose prose-gray max-w-none">
          {c.listing.description && (
            <p className="text-gray-800 leading-relaxed text-base mb-3">
              {c.listing.description}
            </p>
          )}
          {c.showProfileDescription && (
            <p className="text-gray-700 leading-relaxed text-base whitespace-pre-wrap">
              {(c.profileDescription!.length || 0) > 200
                ? `${c.profileDescription!.substring(0, 200)}...`
                : c.profileDescription}
            </p>
          )}
        </div>
      </div>
    ),

  gallery: (c) =>
    !c.showStatusPanel && c.canShowGallery && (
      <DirectoryPhotoGalleryDisplay listing={c.listing} {...c.businessProfile} isPublished={true} />
    ),

  categories: (c) =>
    !c.showStatusPanel && c.isStorefrontEnabled && c.storefrontCategories.categories.length > 0 && (
      <div className="space-y-4">
        <ProductCategoriesCollapsible categories={c.storefrontCategories.categories} tenantId={c.listing.tenantId} uncategorizedCount={c.storefrontCategories.uncategorizedCount} />
      </div>
    ),

  reviews: (c) =>
    !c.showStatusPanel && (
      <div id="reviews-section" className="flex w-full"><StoreRatingsSection tenantId={c.listing.tenantId} showWriteReview={true} /></div>
    ),

  // Analyst-curated verbatim public reviews (spec CURATED_PUBLIC_REVIEWS_PROJECTION_SPEC).
  // On the entry page this renders in StoreDetailClient's trailing chrome; the
  // section key exists so the Reviews sub-page can carry it too. Self-hides
  // when the endpoint reports no rows.
  'curated-reviews': (c) =>
    !c.showStatusPanel && (
      <CuratedPublicReviewsSection slug={c.listing.slug} surface="directory" businessName={c.listing.businessName} />
    ),

  faq: (c) =>
    c.faqFlags?.faq_enabled && c.faqFlags?.faq_display_storefront_accordion && c.tenantId && (
      <div className="bg-white rounded-lg shadow-sm p-6">
        <FaqStorefrontDisplay tenantId={c.tenantId}
          enabled={c.faqFlags.faq_enabled && c.faqFlags.faq_display_storefront_accordion}
          feedbackEnabled={c.faqFlags.faq_enabled && c.faqFlags.faq_display_feedback}
          defaultExpanded={false} />
      </div>
    ),

  keywords: (c) =>
    c.listing.keywords && c.listing.keywords.length > 0 && (
      <div className="bg-white rounded-lg shadow-sm p-6">
        <h2 className="vs-section-plaque text-sm mb-4">Search keywords</h2>
        <DirectoryKeywordTags keywords={c.listing.keywords} onKeywordClick={c.trackKeywordClick} />
      </div>
    ),

  'qr-share': (c) => (
    <>
      {!c.showStatusPanel && c.canShowQr && (
        <TenantQRCode url={c.shareQrUrl} tenantId={c.listing.tenantId} label="Scan to Share"
          downloadName={c.listing.businessName?.toLowerCase().replace(/[^a-z0-9]/g, '-')}
          size={200} showDownload={true} className="mt-4" pageType="directory" isPublic />
      )}
      {/* Post-claim report CTA — a seedId means the listing came from a claimed seed. */}
      {!c.showStatusPanel && c.canShowQr && c.listing.seedId && (
        <div className="bg-white rounded-lg shadow-sm p-4 mt-4">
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

  'chain-locations': (c) =>
    !c.showStatusPanel && <ChainLocationsStrip locations={c.listing.chainLocations ?? []} />,

  'related-stores': (c) =>
    !c.showStatusPanel && <RelatedStores currentSlug={c.slugForRelated} limit={3} title="Similar Stores" />,

  // Seed-shelf siblings rail (SHELF_TRAFFIC_GROWTH_SPEC P1) — claimed entries
  // adopt the place-page pattern so they link back into the seed shelf graph.
  'shelf-siblings': (c) =>
    !c.showStatusPanel && c.shelfSiblings && (
      <ShelfSiblingsRail siblings={c.shelfSiblings} city={c.listing.city} state={c.listing.state} />
    ),

  // "Browse more places" chips — same strip the /place entry renders so the
  // claimed page hands shoppers back to the shelf graph by primary shelf,
  // secondary shelves (the claim-status projection), and city.
  'browse-places': (c) => {
    const primaryLabel = primaryCategoryLabel(c.listing);
    return !c.showStatusPanel &&
      (primaryLabel || (c.secondaryShelves?.length ?? 0) > 0 || (c.listing.city && c.listing.state)) && (
      <section className="bg-white rounded-lg shadow-sm p-4">
        <h2 className="vs-section-plaque text-sm mb-3">Browse</h2>
        <div className="flex flex-wrap items-center gap-2">
          {primaryLabel && (
            <Link href={getCategoryUrl({ name: primaryLabel }, '/place/category')}
              onClick={() => c.trackCategoryClick(`category:${primaryLabel}`)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-neutral-300 text-neutral-700 hover:bg-neutral-100 font-medium text-xs transition-colors">
              <Tag className="w-3.5 h-3.5" />
              {primaryLabel}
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
    );
  },

  'last-viewed': () => <LastViewed />,
};

/** Renders a zone's section list; skips unknown keys. `renderers` overrides per-key (layout variants). */
export function EntrySections({ sections, ctx, renderers }: { sections: SectionInstance[]; ctx: EntrySectionCtx; renderers?: Record<string, (c: EntrySectionCtx, props?: Record<string, unknown>) => React.ReactNode> }) {
  return (
    <>
      {sections.map((inst, i) => {
        const render = renderers?.[inst.key] ?? ENTRY_SECTION_RENDERERS[inst.key];
        return render ? <React.Fragment key={`${inst.key}-${i}`}>{render(ctx, inst.props)}</React.Fragment> : null;
      })}
    </>
  );
}

/**
 * Shared page setup for all entry layouts — tracking hooks, derived capability
 * flags, stored sections config → merged entry page config + nav. Keeps the
 * four layouts from drifting on flag semantics.
 */
export function useEntryPageSetup(props: DirectoryEntryLayoutProps, spec?: EntryZoneSpec) {
  const { tenantId, listing, tenantInfo, slugForRelated, directoryEntryOptions } = props;

  useQrScanTracking(tenantId, 'directory');
  const {
    trackCallClick,
    trackStorefrontClick,
    trackKeywordClick,
    trackCategoryClick,
    trackExternalClick,
    trackEmailClick,
  } = useDirectoryPresenceTracking({
    slug: listing?.slug || slugForRelated || '',
    active: !!listing?.slug,
  });

  const canShowLogo = directoryEntryOptions?.logoEnabled ?? directoryEntryOptions?.canShowLogo ?? true;
  const canShowAbout = directoryEntryOptions?.aboutEnabled ?? directoryEntryOptions?.canShowAbout ?? true;
  const canShowGallery = showsListingPhotoGallery(listing, directoryEntryOptions);
  const canShowQr = directoryEntryOptions?.qrEnabled ?? true;
  const canShowSocial = directoryEntryOptions?.socialEnabled ?? true;
  const canShowContact = directoryEntryOptions?.contactEnabled ?? true;
  const whatsappCtaNumber = (directoryEntryOptions?.canShowWhatsapp ?? false)
    ? (directoryEntryOptions?.whatsappCtaNumber ?? null)
    : null;
  const attributesVisible = directoryEntryOptions?.attributesVisible ?? false;
  // Per-channel contact rows — email_display is the merchant's switch
  // (default on); the website row needs the effective external-link gate
  // (tier + merchant pref) AND a website on the listing.
  const showContactEmail = directoryEntryOptions?.merchantPreferences?.email_display !== false;
  const contactWebsiteUrl = directoryEntryOptions?.externalLinkEnabled
    ? (listing?.website ?? null)
    : null;

  const profileDescription =
    props.businessProfile?.business_description || props.businessProfile?.businessDescription || null;
  const showProfileDescription =
    !!profileDescription && profileDescription.trim() !== (listing.description || '').trim();

  const primaryColor = tenantInfo?.metadata?.primaryColor || tenantInfo?.metadata?.primary_color || null;

  // Share QR encodes the /d/{code} short link when the seed has a permanent
  // short code (the same code→seed mapping the report CTA's /rc/{code} uses —
  // no expiry/consumption filter) — a shorter payload means a sparser QR.
  const shareQrUrl = listing?.reportShortCode
    ? `${props.baseUrl}/d/${listing.reportShortCode}`
    : props.currentUrl;

  const storedSections = (directoryEntryOptions?.merchantPreferences?.sections as any) ?? null;
  const entryPageConfig = mergeWithDefaults('directory', 'entry', storedSections?.entry);
  // Shelf-siblings rail is pinned on for tiers without the paid hide capability
  // (migration 456) — a stored sections config can't remove or disable it.
  if (directoryEntryOptions?.canHideShelfSiblings !== true) {
    const sections = [...(entryPageConfig.sections || [])];
    const idx = sections.findIndex((s) => s.key === 'shelf-siblings');
    if (idx === -1) {
      const tail = sections.findIndex((s) => s.key === 'last-viewed');
      sections.splice(tail === -1 ? sections.length : tail, 0, { key: 'shelf-siblings' });
    } else if (sections[idx].enabled === false) {
      sections[idx] = { ...sections[idx], enabled: true };
    }
    entryPageConfig.sections = sections;
  }
  const zones = partitionEntrySections(entryPageConfig.sections || [], spec);
  // slugForRelated is the resolved tenantId, not a slug — nav uses the
  // canonical listing slug so header links don't round-trip through tid-
  // resolution.
  const nav = buildDirectoryNav(storedSections, listing.slug || slugForRelated);

  const ctx: EntrySectionCtx = {
    ...props,
    canShowLogo,
    canShowAbout,
    canShowGallery,
    canShowQr,
    canShowSocial,
    canShowContact,
    whatsappCtaNumber,
    showContactEmail,
    contactWebsiteUrl,
    attributesVisible,
    profileDescription,
    showProfileDescription,
    primaryColor,
    shareQrUrl,
    trackCallClick,
    trackStorefrontClick,
    trackKeywordClick,
    trackCategoryClick,
    trackExternalClick,
    trackEmailClick,
  };

  return { ctx, zones, nav, storedSections };
}
