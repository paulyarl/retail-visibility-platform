'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

import { PoweredByFooter } from '@/components/PoweredByFooter';
import { LocalBusinessStructuredData, BreadcrumbStructuredData } from '@/components/directory/StructuredData';
import StoreViewTracker from '@/components/tracking/StoreViewTracker';
import { useStoreStatus } from '@/hooks/useStoreStatus';
import { showsListingPhotoGallery } from '@/lib/place-photo-gallery';
import type { SectionInstance } from '@/lib/page-sections/types';
import type { DirectoryEntryOptionsState } from '@/services/CapabilityResolutionService';
import type { MarketIntelTeaserSummary } from '@/services/MarketIntelPublicService';
import type { ReferrerShelf, SecondaryShelf } from '@/lib/place-shelves';

import { PlaceSections, usePlacePageSetup } from '../layouts/placeSections';
import type { PlaceEntryEditorialLayoutProps } from '../layouts/PlaceEntryEditorialLayout';

interface PlaceSubPageClientProps {
  slug: string;
  listing: any;
  businessHours: any;
  tenantInfo: any;
  dirEntryOpts: DirectoryEntryOptionsState | null;
  slugForRelated: string;
  marketIntelTeaser?: MarketIntelTeaserSummary | null;
  referrerShelf?: ReferrerShelf | null;
  secondaryShelves?: SecondaryShelf[];
  /** Merged section list for this sub-page (place-header is hoisted into the hero). */
  sections: SectionInstance[];
  /** Page key — 'about' | 'photos'. */
  pageKey: string;
  /** Nav derived from enabled place pages. */
  nav: { label: string; href: string }[];
  /** Page label for breadcrumbs + eyebrow. */
  pageLabel: string;
}

export default function PlaceSubPageClient({
  slug,
  listing,
  businessHours,
  tenantInfo,
  dirEntryOpts,
  slugForRelated,
  marketIntelTeaser,
  referrerShelf,
  secondaryShelves,
  sections,
  pageKey,
  nav,
  pageLabel,
}: PlaceSubPageClientProps) {
  const tenantId = listing?.tenantId || '';
  const { status: hoursStatus } = useStoreStatus(tenantId, true);

  const baseUrl =
    process.env.NEXT_PUBLIC_WEB_URL ||
    process.env.NEXT_PUBLIC_APP_ORIGIN ||
    (typeof window !== 'undefined' ? window.location.origin : process.env.WEB_URL) ||
    'http://localhost:3000';
  const currentUrl = `${baseUrl}/place/${slug}`;

  const streetAddress = [listing.address, listing.city, listing.state].filter(Boolean).join(', ');
  const fullAddress = listing.zipCode
    ? `${streetAddress}${streetAddress ? ' ' : ''}${listing.zipCode}`
    : streetAddress;
  const entryHref = `/place/${slug}${referrerShelf?.shelfRef ? `?shelf=${encodeURIComponent(referrerShelf.shelfRef)}` : ''}`;

  const props: PlaceEntryEditorialLayoutProps = {
    tenantId,
    slug,
    listing,
    businessHours,
    hoursStatus,
    tenantInfo,
    slugForRelated,
    dirEntryOpts,
    showsHours: dirEntryOpts?.hoursEnabled ?? true,
    showsMap: dirEntryOpts?.mapEnabled ?? true,
    showsLocation: dirEntryOpts?.mapEnabled ?? true,
    showsContact: dirEntryOpts?.contactEnabled ?? true,
    showsQr: dirEntryOpts?.qrEnabled ?? true,
    showsGallery: showsListingPhotoGallery(listing, dirEntryOpts),
    currentUrl,
    baseUrl,
    fullAddress,
    claimToken: listing.activeClaimToken,
    publicDisclaimer: listing.publicDisclaimer,
    publicNarrative: marketIntelTeaser?.publicNarrative ?? null,
    marketIntelTeaser,
    referrerShelf,
    secondaryShelves,
  };

  const { ctx } = usePlacePageSetup(props, pageKey, { rest: 'full' });
  const primaryColor = ctx.primaryColor;

  const heroSections = sections.filter((s) => s.key === 'place-header' && s.enabled !== false);
  const bodySections = sections.filter((s) => s.key !== 'place-header' && s.enabled !== false);

  return (
    <>
      <LocalBusinessStructuredData
        listing={{
          ...listing,
          description: listing.description,
          sameAs: listing.sameAs,
          schemaType: listing.schemaTypeHint,
        }}
        url={`${currentUrl}/${pageKey}`}
      />
      <BreadcrumbStructuredData items={[
        { name: 'Home', url: baseUrl },
        { name: 'Directory', url: `${baseUrl}/directory` },
        { name: listing.businessName, url: currentUrl },
        { name: pageLabel, url: `${currentUrl}/${pageKey}` },
      ]} />
      <StoreViewTracker tenantId={tenantId} storeName={listing.businessName} categories={listing.categories} listingOrigin="directory_seed" surface="place" />

      <div className="min-h-screen bg-white">
        {/* Hero band — compact variant of the entry hero */}
        <div
          className={`relative text-white overflow-hidden ${primaryColor ? '' : 'bg-gradient-to-br from-violet-700 via-violet-800 to-indigo-900'}`}
          style={primaryColor ? { background: `linear-gradient(135deg, ${primaryColor} 0%, ${primaryColor}88 50%, ${primaryColor}33 100%)` } : undefined}
        >
          <div className="absolute inset-0 opacity-20">
            <div className="w-full h-full bg-gradient-to-br from-violet-400 to-indigo-600" />
          </div>
          <div className="relative max-w-5xl mx-auto px-6 py-12 sm:py-16">
            <div className="flex items-center justify-between gap-4 mb-8">
              <Link href={entryHref} className="inline-flex items-center text-sm text-white/70 hover:text-white transition-colors">
                <ArrowLeft className="w-4 h-4 mr-2" /> {listing.businessName}
              </Link>
              {nav.length > 1 && (
                <nav className="flex items-center gap-5 text-sm font-medium overflow-x-auto" aria-label="Place pages">
                  {nav.map((item) => (
                    <a key={item.href} href={item.href} className="text-white/70 hover:text-white transition-colors whitespace-nowrap">
                      {item.label}
                    </a>
                  ))}
                </nav>
              )}
            </div>
            <PlaceSections sections={heroSections} ctx={ctx} />
          </div>
        </div>

        <div className="max-w-5xl mx-auto px-6 py-12 space-y-10">
          <PlaceSections sections={bodySections} ctx={ctx} />
        </div>
      </div>

      <PoweredByFooter
        note={`${listing.businessName} is listed from public information. This is not a claimed profile and may be incomplete.`}
      />
    </>
  );
}
