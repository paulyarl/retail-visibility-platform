'use client';

import React from 'react';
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
import { EDITORIAL_ENTRY_RENDERERS } from '../layouts/DirectoryEntryEditorialLayout';
import { IMMERSIVE_ENTRY_RENDERERS } from '../layouts/DirectoryEntryImmersiveLayout';
import { PREMIUM_ENTRY_RENDERERS } from '../layouts/DirectoryEntryPremiumLayout';
import type { DirectoryEntryLayoutKey } from '@/services/CapabilityResolutionService';

/** Per-variant chrome for sub-pages — the entry layout governs sub-page design. */
const SUBPAGE_CHROME: Record<DirectoryEntryLayoutKey, { page: string; header: string; backLink: string; navLink: string; container: string }> = {
  classic: {
    page: 'vs-classic min-h-screen bg-gray-50',
    header: 'bg-white border-b',
    backLink: 'text-gray-600 hover:text-gray-900',
    navLink: 'text-neutral-600 hover:text-primary-600',
    container: 'max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6',
  },
  editorial: {
    page: 'min-h-screen bg-white',
    header: 'bg-white border-b border-neutral-100',
    backLink: 'text-neutral-500 hover:text-neutral-900',
    navLink: 'text-neutral-600 hover:text-neutral-900',
    container: 'max-w-6xl mx-auto px-6 py-12 space-y-10',
  },
  immersive: {
    page: 'min-h-screen bg-gray-950 text-white',
    header: 'bg-gray-900/60 border-b border-gray-800',
    backLink: 'text-white/60 hover:text-white',
    navLink: 'text-white/70 hover:text-white',
    container: 'max-w-7xl mx-auto px-6 py-12 space-y-10',
  },
  premium: {
    page: 'min-h-screen bg-stone-50',
    header: 'bg-white border-b border-stone-200',
    backLink: 'text-stone-500 hover:text-stone-900',
    navLink: 'text-stone-600 hover:text-stone-900',
    container: 'max-w-6xl mx-auto px-6 py-12 space-y-12',
  },
};

const SUBPAGE_RENDERERS: Record<DirectoryEntryLayoutKey, Record<string, (c: EntrySectionCtx, props?: Record<string, unknown>) => React.ReactNode> | undefined> = {
  classic: undefined,
  editorial: EDITORIAL_ENTRY_RENDERERS,
  immersive: IMMERSIVE_ENTRY_RENDERERS,
  premium: PREMIUM_ENTRY_RENDERERS,
};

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
  const showContactEmail = directoryEntryOptions?.merchantPreferences?.email_display !== false;
  const contactWebsiteUrl = directoryEntryOptions?.externalLinkEnabled
    ? (listing?.website ?? null)
    : null;
  const profileDescription = businessProfile?.business_description || businessProfile?.businessDescription || null;
  const showProfileDescription =
    !!profileDescription && profileDescription.trim() !== (listing.description || '').trim();

  useQrScanTracking(listing.tenantId, 'directory');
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

  // Sub-pages inherit the merchant's active entry layout (design only).
  const layout: DirectoryEntryLayoutKey = directoryEntryOptions?.effectiveLayout ?? 'classic';
  const chrome = SUBPAGE_CHROME[layout];
  const renderers = SUBPAGE_RENDERERS[layout];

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
    showContactEmail,
    contactWebsiteUrl,
    attributesVisible,
    profileDescription,
    showProfileDescription,
    primaryColor: tenantInfo?.metadata?.primaryColor || tenantInfo?.metadata?.primary_color || null,
    shareQrUrl: listing?.reportShortCode ? `${baseUrl}/d/${listing.reportShortCode}` : currentUrl,
    trackCallClick,
    trackStorefrontClick,
    trackKeywordClick,
    trackCategoryClick,
    trackExternalClick,
    trackEmailClick,
  };

  return (
    <>
      <div className={chrome.page}>
        <div className={chrome.header}>
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
            <Link href="/directory" className={`inline-flex items-center text-sm mb-2 ${chrome.backLink}`}>
              <ArrowLeft className="w-4 h-4 mr-2" />
              Back to Directory
            </Link>
            {nav.length > 1 && (
              <nav className="flex items-center gap-5 text-sm font-medium overflow-x-auto" aria-label="Listing pages">
                {nav.map((item) => (
                  <a key={item.href} href={item.href} className={`${chrome.navLink} transition-colors whitespace-nowrap`}>
                    {item.label}
                  </a>
                ))}
              </nav>
            )}
          </div>
        </div>

        <div className={chrome.container}>
          <EntrySections sections={sections} ctx={ctx} renderers={renderers} />
        </div>
      </div>
      <PoweredByFooter />
    </>
  );
}
