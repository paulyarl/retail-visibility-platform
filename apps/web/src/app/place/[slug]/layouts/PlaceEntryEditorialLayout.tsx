'use client';

import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

import { LocalBusinessStructuredData, BreadcrumbStructuredData } from '@/components/directory/StructuredData';
import StoreViewTracker from '@/components/tracking/StoreViewTracker';
import type { DirectoryEntryOptionsState } from '@/services/CapabilityResolutionService';
import type { MarketIntelTeaserSummary } from '@/services/MarketIntelPublicService';
import type { ReferrerShelf, SecondaryShelf, ShelfSiblings } from '@/lib/place-shelves';

import { PlaceSections, usePlacePageSetup, PLACE_ZONE_SPEC } from './placeSections';

/**
 * PlaceEntryEditorialLayout — editorial-style layout for directory presence
 * seeds (unclaimed listings from public information). Section order/enabled
 * come from the shared page-section registry (sections.entry on the directory
 * options row); place only renders unclaimed seeds, so stored config is always
 * the platform defaults.
 *
 * Zones: hero band (place-header) → top strips → left NAP col + right scan col
 * → full-width claim funnel + GBP content → trailing discovery strips.
 */
export interface PlaceEntryEditorialLayoutProps {
  tenantId: string;
  /** Public listing slug — used for Layer 3 engagement tracking. */
  slug: string;
  listing: any;
  businessHours: any;
  hoursStatus: any;
  tenantInfo: any;
  slugForRelated: string;
  dirEntryOpts: DirectoryEntryOptionsState | null;
  showsHours: boolean;
  showsMap: boolean;
  showsLocation: boolean;
  showsContact: boolean;
  showsQr: boolean;
  showsGallery: boolean;
  currentUrl: string;
  baseUrl: string;
  fullAddress: string;
  claimToken?: string | null;
  publicDisclaimer?: string | null;
  /** Tier-C-safe audit narrative — preferred About-section source (§1.1). */
  publicNarrative?: string | null;
  /** Server-rendered market-intel teaser — feeds the sponsored slot under Contact. */
  marketIntelTeaser?: MarketIntelTeaserSummary | null;
  /** Resolved `?shelf=` referrer — the shelf the shopper clicked through from. */
  referrerShelf?: ReferrerShelf | null;
  /** Secondary categories resolved to live shelves — rendered as "Also on" chips. */
  secondaryShelves?: SecondaryShelf[];
  /** Same-shelf seeds — the "More {shelf} in {city}" onward-navigation rail. */
  shelfSiblings?: ShelfSiblings | null;
}

export default function PlaceEntryEditorialLayout(props: PlaceEntryEditorialLayoutProps) {
  const { tenantId, slug, listing, currentUrl, baseUrl, referrerShelf } = props;
  const { ctx, zones, nav } = usePlacePageSetup(props, 'entry', PLACE_ZONE_SPEC);
  const primaryColor = ctx.primaryColor;
  // The right rail is the secondary scan column: Store Hours first, then
  // the explorable navigation (browse chips → related searches) directly
  // beneath; the attribute wall keeps row 2. `hours` keeps its own gate so
  // the no-hours claim-hook fallback still renders.
  const sidebarOrder = PLACE_ZONE_SPEC.sidebar ?? [];
  const sidebarNavSections = zones.sidebar
    .filter((section) => section.key !== 'attributes')
    .sort((a, b) => {
      const ai = sidebarOrder.indexOf(a.key);
      const bi = sidebarOrder.indexOf(b.key);
      return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi);
    });
  const hoursSections = zones.sidebar.filter((section) => section.key === 'hours');
  const attributeSections = zones.sidebar.filter((section) => section.key === 'attributes');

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
      <StoreViewTracker tenantId={tenantId} storeName={listing.businessName} categories={listing.categories} listingOrigin="directory_seed" surface="place" />

      <div className="min-h-screen bg-white">
        {/* Editorial Hero — seed-adapted. Default palette is the /place violet
            family; a claimed tenant's own primaryColor still wins. */}
        <div
          className={`relative text-white overflow-hidden ${primaryColor ? '' : 'bg-gradient-to-br from-violet-700 via-violet-800 to-indigo-900'}`}
          style={primaryColor ? { background: `linear-gradient(135deg, ${primaryColor} 0%, ${primaryColor}88 50%, ${primaryColor}33 100%)` } : undefined}
        >
          <div className="absolute inset-0 opacity-20">
            <div className="w-full h-full bg-gradient-to-br from-violet-400 to-indigo-600" />
          </div>
          <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-24">
            <div className="flex items-center justify-between gap-4 mb-8">
              <Link
                href={referrerShelf?.href || '/directory'}
                className="inline-flex items-center text-sm text-white/70 hover:text-white transition-colors"
              >
                <ArrowLeft className="w-4 h-4 mr-2" /> Back to {referrerShelf?.label || 'Directory'}
              </Link>
              {/* Sub-page Navigation — enabled pages from the section registry */}
              {nav.length > 1 && (
                <nav className="vs-place-subnav flex items-center gap-2 text-sm font-medium overflow-x-auto" aria-label="Place pages">
                  {nav.map((item) => (
                    <a key={item.href} href={item.href} className="px-3 py-1.5 border border-white/30 text-white/70 hover:text-white hover:border-white/60 transition-colors whitespace-nowrap">
                      {item.label}
                    </a>
                  ))}
                </nav>
              )}
            </div>
            <PlaceSections sections={zones.hero} ctx={ctx} />
          </div>
        </div>

        {/* Top zone (coupons, flyer, unclaimed banner) */}
        <PlaceSections sections={zones.top} ctx={ctx} />

        {/* Shopper utility grid. DOM order is the mobile scan path — detailed
            hours first, then location/contact/about, then the attribute wall.
            Desktop explicit placement keeps the familiar two-column scan. */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            {(sidebarNavSections.length > 0) && (
              <div className="lg:col-span-5 lg:col-start-8 lg:row-start-1 space-y-8">
                <PlaceSections sections={sidebarNavSections} ctx={ctx} />
              </div>
            )}
            <div className="lg:col-span-7 lg:col-start-1 lg:row-start-1 lg:row-span-2 space-y-8">
              <PlaceSections sections={zones.main} ctx={ctx} />
            </div>
            {attributeSections.length > 0 && (
              <div className="lg:col-span-5 lg:col-start-8 lg:row-start-2 space-y-8">
                <PlaceSections sections={attributeSections} ctx={ctx} />
              </div>
            )}
          </div>
        </div>

        {/* Full-width funnel + GBP content */}
        <PlaceSections sections={zones.full} ctx={ctx} />

        {/* Trailing discovery strips */}
        <PlaceSections sections={zones.trailing} ctx={ctx} />
      </div>
    </>
  );
}
