'use client';

import Link from 'next/link';
import { Globe, ArrowLeft } from 'lucide-react';

import { LocalBusinessStructuredData, BreadcrumbStructuredData } from '@/components/directory/StructuredData';
import StoreViewTracker from '@/components/tracking/StoreViewTracker';
import { showsListingPhotoGallery } from '@/lib/place-photo-gallery';
import { StorefrontStatusPanel } from '@/components/storefront/StorefrontStatusPanel';
import { PoweredByFooter } from '@/components/PoweredByFooter';
import HoursStatusBadge from '@/components/storefront/HoursStatusBadge';
import { mergeWithDefaults } from '@/lib/page-sections/defaults';
import { buildDirectoryNav } from '@/lib/page-sections/nav';

import { EntrySections, EntrySectionCtx, partitionEntrySections } from './entrySections';
import type { DirectoryEntryLayoutProps } from './types';
import { useQrScanTracking } from '@/hooks/useQrScanTracking';
import { useDirectoryPresenceTracking } from '@/hooks/useDirectoryPresenceTracking';

export default function DirectoryEntryClassicLayout(props: DirectoryEntryLayoutProps) {
  const {
    tenantId,
    listing,
    tenantInfo,
    slugForRelated,
    showStatusPanel,
    hoursStatus,
    showsHours,
    currentUrl,
    baseUrl,
    actualProductCount,
    storefrontCategories,
    directoryEntryOptions,
    isStorefrontEnabled,
    isDemo,
    demoExpiresAt,
  } = props;

  const canShowLogo = directoryEntryOptions?.logoEnabled ?? directoryEntryOptions?.canShowLogo ?? true;
  const canShowAbout = directoryEntryOptions?.aboutEnabled ?? directoryEntryOptions?.canShowAbout ?? true;
  const canShowGallery = showsListingPhotoGallery(listing, directoryEntryOptions);
  const canShowQr = directoryEntryOptions?.qrEnabled ?? true;
  const canShowSocial = directoryEntryOptions?.socialEnabled ?? true;
  const canShowContact = directoryEntryOptions?.contactEnabled ?? true;
  const whatsappCtaNumber = (directoryEntryOptions?.canShowWhatsapp ?? false)
    ? (directoryEntryOptions?.whatsappCtaNumber ?? null)
    : null;

  // Attribute sections — tier-gated + merchant-gated; the owner-confirmed /
  // reported split lives in the shared component so layouts can't drift.
  const attributesVisible = directoryEntryOptions?.attributesVisible ?? false;

  // Claimed seeds carry the same composed description on the listing and the
  // business profile — render the profile copy only when it adds something.
  const profileDescription =
    props.businessProfile?.business_description || props.businessProfile?.businessDescription || null;
  const showProfileDescription =
    !!profileDescription && profileDescription.trim() !== (listing.description || '').trim();

  // Track QR code scans when visitor arrives via QR code
  useQrScanTracking(tenantId, 'directory');

  // Layer 3 — engagement events for the claimed entry surface.
  const { trackCallClick, trackStorefrontClick } = useDirectoryPresenceTracking({
    slug: listing?.slug || slugForRelated || '',
    active: !!listing?.slug,
  });

  const primaryColor = tenantInfo?.metadata?.primaryColor || tenantInfo?.metadata?.primary_color || null;

  // Page/section registry: entry section order comes from the stored
  // directory_pages config (merchant_preferences.sections on the public
  // directory-entry options state), merged over defaults when absent.
  const storedSections = (directoryEntryOptions?.merchantPreferences?.sections as any) ?? null;
  const entryPageConfig = mergeWithDefaults('directory', 'entry', storedSections?.entry);
  const zones = partitionEntrySections(entryPageConfig.sections || []);
  const nav = buildDirectoryNav(storedSections, slugForRelated || listing.slug);

  const ctx: EntrySectionCtx = {
    ...props,
    canShowLogo,
    canShowAbout,
    canShowGallery,
    canShowQr,
    canShowSocial,
    canShowContact,
    whatsappCtaNumber,
    attributesVisible,
    profileDescription,
    showProfileDescription,
    primaryColor,
    trackCallClick,
    trackStorefrontClick,
  };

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

      <div className="vs-classic min-h-screen bg-gray-50">
        <div className="bg-white border-b">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
            <Link href="/directory" className="inline-flex items-center text-sm text-gray-600 hover:text-gray-900 mb-4">
              <ArrowLeft className="w-4 h-4 mr-2" />
              Back to Directory
            </Link>
            {/* Sub-page Navigation — enabled pages from the section registry */}
            {nav.length > 1 && (
              <nav className="flex items-center gap-5 text-sm font-medium overflow-x-auto mb-4" aria-label="Listing pages">
                {nav.map((item) => (
                  <a key={item.href} href={item.href} className="text-neutral-600 hover:text-primary-600 transition-colors whitespace-nowrap">
                    {item.label}
                  </a>
                ))}
              </nav>
            )}
            {showStatusPanel && tenantInfo ? (
              <div className="mt-4"><StorefrontStatusPanel tenantInfo={tenantInfo} /></div>
            ) : (
              <div
                className="mt-4 overflow-hidden border-2 border-neutral-900"
                style={{ backgroundColor: primaryColor || '#1d4ed8', boxShadow: '6px 6px 0 #d4d4d4' }}
              >
                {isStorefrontEnabled ? (
                  <div className="px-6 py-8 sm:px-8 sm:py-10 text-center">
                    <h2 className="text-2xl sm:text-3xl font-bold text-white mb-3">Shop {listing.businessName}</h2>
                    {(actualProductCount > 0 ? actualProductCount : (listing.productCount ?? 0)) > 0 && (
                      <p className="text-white/90 mb-6 text-sm sm:text-base max-w-2xl mx-auto">
                        Browse {actualProductCount > 0 ? actualProductCount : (listing.productCount ?? 0)} products and shop directly from their online storefront
                      </p>
                    )}
                    <Link href={`${slugForRelated ? `/tenant/${slugForRelated}` : `/tenant/${listing.tenantId}`}`}
                      onClick={trackStorefrontClick}
                      className="inline-flex items-center gap-2 px-8 py-3 bg-white font-semibold text-lg border-2 border-neutral-900 transition-transform active:translate-x-0.5 active:translate-y-0.5"
                      style={{ color: primaryColor || '#1d4ed8', boxShadow: '4px 4px 0 #171717' }}
                    >
                      <Globe className="w-5 h-5" /> Visit Storefront
                    </Link>
                    {storefrontCategories.categories.length > 0 && (
                      <div className="mt-4">
                        <span className="inline-flex items-center px-3 py-1 text-sm font-semibold bg-white/95 text-green-800 border border-neutral-900">
                          <svg aria-hidden="true" className="w-4 h-4 mr-1.5 text-green-700" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                          </svg>
                          {actualProductCount > 0 ? actualProductCount : (listing.productCount || 0)} products available
                        </span>
                      </div>
                    )}
                  </div>
                ) : null}
                <div className="px-4 py-4 lg:px-4 lg:py-4 text-center">
                  {showsHours && (
                    <HoursStatusBadge status={hoursStatus} size="lg" animate={true} />
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Top-zone sections (coupons, flyer) */}
        <EntrySections sections={zones.top} ctx={ctx} />

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="space-y-6">
            <div className="space-y-6">
              {/* Main-zone sections — ordered by the page/section config */}
              <EntrySections sections={zones.main} ctx={ctx} />
            </div>
          </div>
        </div>
      </div>

      {/* Trailing strips share the classic surface language */}
      <div className="vs-classic">
      <EntrySections sections={zones.trailing} ctx={ctx} />

      {/* Footer */}
      <PoweredByFooter />
      </div>
    </>
  );
}
