'use client';

import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

import { PoweredByFooter } from '@/components/PoweredByFooter';
import { computeStoreStatus } from '@/lib/hours-utils';
import { useStoreStatus } from '@/hooks/useStoreStatus';
import { useActiveFeatured } from '@/hooks/useActiveFeatured';
import { usePublicStorefrontCapability } from '@/hooks/tenant-access/usePublicCapabilityAccess';
import { useQrScanTracking } from '@/hooks/useQrScanTracking';
import { useDirectoryPresenceTracking } from '@/hooks/useDirectoryPresenceTracking';
import { showsListingPhotoGallery } from '@/lib/place-photo-gallery';
import { filterFeaturedProductsByMerchantPreferences } from './featuredFilter';
import type { SectionInstance } from '@/lib/page-sections/types';
import type { DirectoryEntryOptionsState } from '@/services/CapabilityResolutionService';
import { EntrySections, EntrySectionCtx } from '../layouts/entrySections';

interface EntrySubPageClientProps {
  identifier: string;
  consolidatedData: any;
  tenantLogo: string | null;
  businessProfile: any;
  businessHours: any;
  relatedProducts: any[];
  storefrontCategories: any;
  actualProductCount: number;
  tenantInfo: any;
  slugForRelated: string;
  featuredOptionsState: any;
  faqFlags: any;
  crmFlags: any;
  directoryEntryOptions: DirectoryEntryOptionsState | null;
  /** Nav derived from enabled directory pages. */
  nav: { label: string; href: string }[];
  /** Merged section list for this sub-page. */
  sections: SectionInstance[];
  /** Page eyebrow label (e.g. 'About', 'Photos'). */
  pageLabel: string;
}

export default function EntrySubPageClient({
  identifier,
  consolidatedData,
  tenantLogo,
  businessProfile,
  businessHours,
  relatedProducts,
  storefrontCategories,
  actualProductCount,
  tenantInfo,
  slugForRelated,
  featuredOptionsState,
  faqFlags,
  crmFlags,
  directoryEntryOptions,
  nav,
  sections,
  pageLabel,
}: EntrySubPageClientProps) {
  const listing = consolidatedData.listing;
  const { status: hoursStatus } = useStoreStatus(listing?.tenantId || '', true);
  const storefrontCap = usePublicStorefrontCapability(listing?.tenantId || null);
  const isStorefrontEnabled = storefrontCap.data?.enabled ?? false;
  const { data: activeFeatured } = useActiveFeatured(listing?.tenantId || null, 'directory_entry', { limit: 6 });
  const isRetailStore = storefrontCap.data?.type === 'retail' || storefrontCap.data?.type === 'flexible';
  const isOnlineStore = storefrontCap.data?.type === 'online' || storefrontCap.data?.type === 'flexible';
  const isServiceStore = storefrontCap.data?.type === 'service' || storefrontCap.data?.type === 'flexible';

  const showsHours = directoryEntryOptions?.hoursEnabled ?? true;
  const showsMap = directoryEntryOptions?.mapEnabled ?? true;
  const showsLocation = directoryEntryOptions?.mapEnabled ?? true;

  const featuredProducts = filterFeaturedProductsByMerchantPreferences(
    consolidatedData.featuredProducts || [],
    featuredOptionsState,
  );
  const paymentGatewayStatus = consolidatedData.paymentGatewayStatus || { hasActiveGateway: false, defaultGatewayType: null };
  const storeStatus = businessHours ? computeStoreStatus(businessHours) : null;
  const fullAddress = [listing.address, listing.city, listing.state, listing.zipCode].filter(Boolean).join(', ');

  const baseUrl = process.env.NEXT_PUBLIC_WEB_URL || process.env.NEXT_PUBLIC_APP_ORIGIN || (typeof window !== 'undefined' ? window.location.origin : process.env.WEB_URL) || 'http://localhost:3000';
  const currentUrl = `${baseUrl}/directory/${identifier}`;

  const canShowLogo = directoryEntryOptions?.logoEnabled ?? (directoryEntryOptions as any)?.canShowLogo ?? true;
  const canShowAbout = directoryEntryOptions?.aboutEnabled ?? (directoryEntryOptions as any)?.canShowAbout ?? true;
  const canShowGallery = showsListingPhotoGallery(listing, directoryEntryOptions);
  const canShowQr = directoryEntryOptions?.qrEnabled ?? true;
  const canShowSocial = directoryEntryOptions?.socialEnabled ?? true;
  const canShowContact = directoryEntryOptions?.contactEnabled ?? true;
  const whatsappCtaNumber = (directoryEntryOptions?.canShowWhatsapp ?? false)
    ? (directoryEntryOptions?.whatsappCtaNumber ?? null)
    : null;
  const attributesVisible = directoryEntryOptions?.attributesVisible ?? false;
  const profileDescription = businessProfile?.business_description || businessProfile?.businessDescription || null;
  const showProfileDescription =
    !!profileDescription && profileDescription.trim() !== (listing.description || '').trim();

  useQrScanTracking(listing.tenantId, 'directory');
  const { trackCallClick, trackStorefrontClick } = useDirectoryPresenceTracking({
    slug: listing?.slug || slugForRelated || '',
    active: !!listing?.slug,
  });

  const ctx: EntrySectionCtx = {
    tenantId: listing.tenantId,
    listing,
    tenantLogo,
    businessProfile,
    businessHours,
    storefrontCategories,
    featuredProducts,
    activeFeatured: activeFeatured ?? undefined,
    relatedProducts,
    tenantInfo,
    slugForRelated,
    showStatusPanel: false,
    hoursStatus,
    isRetailStore,
    isOnlineStore,
    isServiceStore,
    showsHours,
    showsMap,
    showsLocation,
    currentUrl,
    baseUrl,
    faqFlags,
    crmFlags,
    paymentGatewayStatus,
    featuredOptionsState,
    actualProductCount,
    storeStatus,
    fullAddress,
    isDemo: tenantInfo?.isDemo,
    demoExpiresAt: tenantInfo?.demoExpiresAt,
    directoryEntryOptions,
    isStorefrontEnabled,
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
    primaryColor: tenantInfo?.metadata?.primaryColor || tenantInfo?.metadata?.primary_color || null,
    trackCallClick,
    trackStorefrontClick,
  };

  return (
    <>
      <div className="vs-classic min-h-screen bg-gray-50">
        <div className="bg-white border-b">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
            <Link href="/directory" className="inline-flex items-center text-sm text-gray-600 hover:text-gray-900 mb-2">
              <ArrowLeft className="w-4 h-4 mr-2" />
              Back to Directory
            </Link>
            {nav.length > 1 && (
              <nav className="flex items-center gap-5 text-sm font-medium overflow-x-auto" aria-label="Listing pages">
                {nav.map((item) => (
                  <a key={item.href} href={item.href} className="text-neutral-600 hover:text-primary-600 transition-colors whitespace-nowrap">
                    {item.label}
                  </a>
                ))}
              </nav>
            )}
          </div>
        </div>

        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
          <EntrySections sections={sections} ctx={ctx} />
        </div>
      </div>
      <PoweredByFooter />
    </>
  );
}
