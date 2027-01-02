'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Badge } from '@/components/ui/Badge';
import { Card, Group, Text, ActionIcon, Button, Badge as MantineBadge } from '@mantine/core';
import { MapPin, Star, Package, ExternalLink, Heart, Phone, Store, Tag, Lightbulb } from 'lucide-react';
import { useStoreStatus } from "@/hooks/useStoreStatus";
import HoursStatusBadge from '../storefront/HoursStatusBadge';
import HoursStatusMessage from '../storefront/HoursStatusMessage';
import { resolveStatusVisual } from '@/lib/store-status';
import { DirectoryPromotionService } from '@/services/DirectoryPromotionService';
import DemoBadge from '@/components/shared/DemoBadge';
import ListingClaimBadge from '@/components/directory/ListingClaimBadge';
import SuggestionBadge from '@/components/directory/SuggestionBadge';
import { getDirectoryListingUrl } from '@/utils/slug';
import { platformOrigin } from '@/lib/storefront-routing';
import { useIsTenantHost, useTenantStorefrontUrl } from '@/components/storefront/StorefrontUrlContext';
import { reportShelfListingClick } from '@/services/DirectoryPresencePublicService';
import EmojiIcon from '@/components/shared/EmojiIcon';

export interface DirectoryListing {
  id: string;
  tenantId: string;
  businessName: string;
  slug?: string;
  address?: string;
  city?: string;
  state?: string;
  zipCode?: string;
  latitude?: number;
  longitude?: number;
  primaryCategory?: string;
  gbpPrimaryCategoryName?: string;
  category?: {
    name: string;
    slug: string;
    icon?: string | null;
  };
  logoUrl?: string;
  ratingAvg?: number;
  ratingCount?: number;
  productCount?: number | string; // API may return string
  isFeatured?: boolean;
  isPromoted?: boolean;
  promotionTier?: string;
  subscriptionTier?: string;
  /** `directory_seed` marks an unclaimed directory-presence seed — routed to
   *  /place/{slug} rather than /directory/{slug} by getDirectoryListingUrl. */
  listingOrigin?: string | null;
  /** Seed-row provenance — survives the claim flip (public_suggestion pick). */
  communitySuggested?: boolean;
  /** Canonical claim state (tenants.org_standing_mode !== 'directory_seed').
   *  Prefer this over listingOrigin — public_suggestion/owner_submitted
   *  seeds are unclaimed too. */
  isClaimed?: boolean;
  directoryPublished?: boolean;
  businessHours?: any; // Business hours object for status indicator
  reason?: string; // Recommendation reason (e.g., "Same category in Indianapolis")
  isDemo?: boolean;
  demoExpiresAt?: string | null;
  /** Composed listing description — cat-id public_narrative primary (BA
   *  fallback) for campaign-seeded listings. */
  description?: string;
}

interface UnifiedStoreCardProps {
  listing: DirectoryListing;
  viewMode: 'grid' | 'list';
  contextCategory?: string; // For category display prioritization
  linkType?: 'directory' | 'storefront'; // Determines link destination
  showLogo?: boolean; // Whether to display store logos
  className?: string;
  /** Shelf→entry attribution ref appended as `?shelf=` to internal entry links. */
  shelfRef?: string;
  /** Entry SOURCE ref appended as `?source=` (e.g. `related`, `recent`) — for
   *  non-shelf surfaces whose clicks still load an entry page. Recorded as
   *  `context.entry_source` on the entry view (the Entry Sources readout). */
  sourceRef?: string;
  enhancedStats?: {
    totalProducts: number;
    categories: Array<{
      id: string;
      name: string;
      slug: string;
      count: number;
      inStockProducts?: number;
    }>;
    ratingAvg: number;
    ratingCount: number;
    rating3Count: number;
    rating4Count: number;
    rating5Count: number;
    verifiedPurchaseCount: number;
    lastReviewAt: string | null;
    isFeatured: boolean;
  };
}

// Business hours utility functions
function parseTimeToMinutes(time: string): number | null {
  if (!time) return null;
  const parts = time.split(':');
  if (parts.length !== 2) return null;
  const h = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10);
  if (isNaN(h) || isNaN(m)) return null;
  return h * 60 + m;
}

export function UnifiedStoreCard({
  listing,
  viewMode,
  contextCategory,
  linkType = 'directory',
  showLogo = true,
  className = '',
  enhancedStats,
  shelfRef,
  sourceRef
}: UnifiedStoreCardProps) {
  // Use centralized status hook instead of complex local logic
  const { status: hoursStatus } = useStoreStatus(listing.tenantId, true); // Public scope
  const statusVisible = resolveStatusVisual(hoursStatus) != null;
  const impressionFired = useRef(false);
  // console.log(`UnifiedStoreCard - hoursStatus:`, hoursStatus);
  // console.log(`UnifiedStoreCard - listing:`, listing);
  
  // Use enhanced stats if available, otherwise fall back to basic listing data
  // console.log(`UnifiedStoreCard - contextCategory:`, contextCategory);
  // console.log(`UnifiedStoreCard - listing:`, listing);
  // console.log(`UnifiedStoreCard - enhancedStats:`, enhancedStats);
  const ratingAvg = enhancedStats?.ratingAvg || (typeof listing.ratingAvg === 'number' ? listing.ratingAvg : parseFloat(listing.ratingAvg || '0')) || 0;
  const ratingCount = enhancedStats?.ratingCount || (typeof listing.ratingCount === 'number' ? listing.ratingCount : parseInt(listing.ratingCount || '0')) || 0;
  const categories = enhancedStats?.categories || [];
  const totalProducts = enhancedStats?.totalProducts || Number(listing.productCount) || 0;
  const isFeatured = enhancedStats?.isFeatured || listing.isFeatured || false;
  const isPromoted = listing.isPromoted || false;
  const promotionTier = listing.promotionTier || null;

  useEffect(() => {
    if (isPromoted && !impressionFired.current) {
      impressionFired.current = true;
      DirectoryPromotionService.trackImpression(listing.tenantId);
    }
  }, [isPromoted, listing.tenantId]);

  // Determine link destination based on linkType — the destination surface
  // follows the journey's origin surface:
  //  - 'storefront' (cards on storefront/products surfaces): the tenant's
  //    storefront on its canonical host — custom domain → subdomain →
  //    platform /tenant/{slug}, resolved by useTenantStorefrontUrl.
  //  - 'directory' (cards on directory surfaces): the directory entry, which
  //    is always the platform host — host-relative on the platform app,
  //    platform-origin absolute on a tenant host.
  const onTenantHost = useIsTenantHost();
  const storefrontUrl = useTenantStorefrontUrl(
    linkType === 'storefront' ? listing.slug || listing.tenantId : undefined
  );
  const directoryPath = getDirectoryListingUrl(listing);
  const linkHref = linkType === 'storefront'
    ? storefrontUrl
    : onTenantHost
      ? `${platformOrigin()}${directoryPath}`
      : directoryPath;

  // Shelf→entry attribution — stamp the referring shelf onto internal entry links.
  // `sourceRef` stamps the entry SOURCE instead (non-shelf surfaces that still
  // load an entry page, e.g. related stores / recently viewed).
  const entryHref = (() => {
    if (linkType === 'storefront') return linkHref;
    let href = linkHref;
    const append = (qs: string) => {
      href = `${href}${href.includes('?') ? '&' : '?'}${qs}`;
    };
    if (shelfRef) append(`shelf=${encodeURIComponent(shelfRef)}`);
    if (sourceRef) append(`source=${encodeURIComponent(sourceRef)}`);
    return href;
  })();

  // Shelf → entry click-through — self-reported from the ref this card carries.
  const handleEntryClick = () => {
    if (isPromoted) DirectoryPromotionService.trackClick(listing.tenantId);
    reportShelfListingClick(shelfRef);
  };

  // Prioritize category display: enhancedStats → contextCategory → gbpPrimaryCategoryName → primaryCategory → category.name
  // const displayCategory = categories.length > 0 
  //   ? categories[0].name  // Use first category from enhanced stats
  //   : listing.primaryCategory ||
  //     listing.gbpPrimaryCategoryName ||
  //     contextCategory ||
  //     listing.category?.name ||
  //     'General Store';
  const primaryCategory = listing.primaryCategory;
  // console.log(`UnifiedStoreCard - primaryCategory:`, primaryCategory);
  const displayCategory =contextCategory
    ? contextCategory
    : listing.gbpPrimaryCategoryName ||
    primaryCategory ||
    listing.category?.name ||
    'General Store';
  // console.log(`UnifiedStoreCard - displayCategory:`, displayCategory);
  // Format category name (handle snake_case and underscores)
  const formattedCategory = displayCategory
    .replace(/_/g, ' ')
    .split(' ')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
  // console.log(`UnifiedStoreCard - formattedCategory:`, formattedCategory);

  // Format address
  const formattedAddress = [
    listing.address,
    listing.city,
    listing.state,
    listing.zipCode
  ].filter(Boolean).join(', ');
  // console.log(`UnifiedStoreCard - formattedAddress:`, formattedAddress);

  if (viewMode === 'list') {
    return (
       
        <Card withBorder padding="md" radius="md" className="vs-store-card hover:shadow-md transition-shadow dark:bg-gray-800 dark:border-gray-700">
          {/* Hours sign — hung from the card's top-right corner (list view has
              no media band to host it). */}
          {statusVisible && (
            <div className="vs-hours-sign-plate absolute top-0 right-4 border border-neutral-800 dark:border-neutral-600 border-t-0 bg-transparent px-2 py-1 shadow-[2px_3px_0_0_rgba(0,0,0,0.14)]">
              <HoursStatusBadge status={hoursStatus} />
            </div>
          )}
          <div className="flex items-center space-x-4">
              {/* Logo - conditionally shown */}
              {showLogo && (
                <div className="flex-shrink-0">
                  {listing.logoUrl ? (
                    <Image
                      src={listing.logoUrl}
                      alt={listing.businessName}
                      width={48}
                      height={48}
                      className="rounded-lg object-cover"
                    />
                  ) : (
                    <div className="w-12 h-12 bg-gray-200 dark:bg-gray-700 rounded-lg flex items-center justify-center">
                      {listing.category?.icon ? (
                        <EmojiIcon emoji={listing.category.icon} alt={listing.category.name} className="w-5 h-5" />
                      ) : (
                        <Package className="w-6 h-6 text-gray-400" />
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Content */}
              <div className="flex-1 min-w-0">
                <div className="flex items-start justify-between">
                  <div className="flex-1 min-w-0">
                    <Link href={entryHref} className={`block ${className}`} onClick={handleEntryClick}>
                      <h3 className="text-lg font-semibold text-gray-900 dark:!text-white truncate flex items-center gap-1.5">
                        {listing.businessName}
                        {listing.isDemo && <DemoBadge isDemo={listing.isDemo} demoExpiresAt={listing.demoExpiresAt} size="sm" />}
                      </h3>
                    </Link>

                    <div className="flex items-center flex-wrap gap-x-4 gap-y-1 mt-1 text-sm text-gray-600 dark:text-gray-400">
                      <span className="flex items-center min-w-0">
                        <MapPin className="w-4 h-4 mr-1 shrink-0" />
                        {formattedAddress || 'Address not available'}
                      </span>
                      {ratingAvg > 0 && (
                        <div className="flex items-center gap-1">
                          <Star className="w-4 h-4 text-yellow-500 fill-yellow-500" />
                          <span className="font-semibold text-neutral-900 dark:text-neutral-100">
                            {ratingAvg.toFixed(1)}
                          </span>
                          {ratingCount > 0 && (
                            <span className="text-neutral-500 dark:text-neutral-400">
                              ({ratingCount})
                            </span>
                          )}
                        </div>
                      )}

                      {/* Hours status — the badge hangs from the card's corner;
                          the descriptive line stays in the meta flow. */}
                      <HoursStatusMessage status={hoursStatus} />

                      {/* Popular Categories - from enhanced stats */}
                      {categories.length > 0 && (
                        <div className="flex items-center flex-wrap gap-1 mt-2 min-w-0">
                          <span className="text-xs text-neutral-500 dark:text-neutral-400">Popular:</span>
                          {categories.slice(0, 2).map((category) => (
                            <button
                              key={category.id}
                              onClick={(e) => {
                                e.stopPropagation();
                                window.location.href = `${storefrontUrl}?category=${category.slug}`;
                              }}
                              className="text-xs hover:bg-blue-100 cursor-pointer transition-colors px-2 py-1 rounded bg-blue-50 text-blue-700 border border-blue-200"
                            >
                              {category.name} ({category.count})
                            </button>
                          ))}
                          {categories.length > 2 && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                window.location.href = `${storefrontUrl}?featured=false`;
                              }}
                              className="text-xs text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 transition-colors"
                            >
                              +{categories.length - 2} more
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {listing.description && (
                      <p className="mt-2 text-sm text-gray-600 dark:text-gray-400 line-clamp-2">
                        {listing.description}
                      </p>
                    )}

                    <div className="flex items-center justify-between flex-wrap gap-y-1 mt-2">
                      <div className="flex items-center gap-2 flex-wrap min-w-0">
                        <button
                          onClick={(e) => {
                            // Stop propagation to prevent card click
                            e.stopPropagation();
                            // Navigate to category page
                            window.location.href = `/directory?category=${encodeURIComponent(displayCategory.toLowerCase().replace(/\s+/g, '-'))}`;
                          }}
                          className="text-xs hover:bg-blue-100 cursor-pointer transition-colors px-2 py-1 rounded bg-blue-50 text-blue-700 border border-blue-200"
                        >
                          {formattedCategory}
                        </button>
                        <ListingClaimBadge listingOrigin={listing.listingOrigin} isClaimed={listing.isClaimed} />
                        <SuggestionBadge listingOrigin={listing.listingOrigin} communitySuggested={listing.communitySuggested} />
                        {isPromoted && (
                          <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-white text-xs font-bold rounded-full shadow-lg ${
                            promotionTier === 'featured' ? 'bg-blue-700' :
                            promotionTier === 'premium' ? 'bg-blue-600' :
                            'bg-amber-600'
                          }`}>
                            <Star className="w-3 h-3 fill-current" aria-hidden="true" />
                            Sponsored
                          </span>
                        )}
                        {isFeatured && !isPromoted && (
                          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-600 text-white text-xs font-bold rounded-full shadow-lg">
                            <svg aria-hidden="true" className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20">
                              <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                            </svg>
                            Featured
                          </span>
                        )}
                        {listing.reason && (
                          <MantineBadge variant="default" className="text-xs bg-green-50 dark:bg-green-900/20 text-green-600 border-green-200">
                            {listing.reason}
                          </MantineBadge>
                        )}
                      </div>

                      <div className="flex items-center space-x-3 text-sm text-gray-500 dark:text-gray-400">
                        {totalProducts > 0 && (
                          <span>{totalProducts} products</span>
                        )}
                        {categories.length > 0 && (
                          <span>{categories.length} categories</span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </Card>
     
      );
    }

  // Grid view
  return (
   
      <Card withBorder radius="md" p="md" className="vs-store-card h-full hover:shadow-md transition-shadow dark:bg-gray-800 dark:border-gray-700">
        {/* Logo Section */}
        {showLogo && (
          <Card.Section>
            <div className="h-32 bg-blue-50 dark:bg-gray-700 flex items-center justify-center relative overflow-hidden">
              {listing.logoUrl ? (
                <Link href={entryHref} className={`block ${className}`} onClick={handleEntryClick}>
                <Image
                  src={listing.logoUrl}
                  alt={listing.businessName}
                  width={80}
                  height={80}
                  className="rounded-lg object-cover shadow-lg"
                /></Link>
              ) : (
                <div className="w-20 h-20 bg-white dark:bg-gray-800 rounded-lg flex items-center justify-center shadow-lg">
                  {listing.category?.icon ? (
                    <EmojiIcon emoji={listing.category.icon} alt={listing.category.name} className="w-9 h-9" />
                  ) : (
                    <Store className="w-10 h-10 text-blue-600 dark:text-blue-400" />
                  )}
                </div>
              )}
              {/* Hours sign — a small tag hung in the window's top-left corner,
                  kept inside the band since the card clips overflow. */}
              {statusVisible && (
                <div className="vs-hours-sign-plate absolute top-0 left-4 border border-neutral-800 dark:border-neutral-600 border-t-0 bg-transparent px-2 py-1 shadow-[2px_3px_0_0_rgba(0,0,0,0.14)]">
                  <HoursStatusBadge status={hoursStatus} />
                </div>
              )}
              {isPromoted && (
                <div className="absolute top-3 right-3">
                  <MantineBadge variant="default" className={`text-xs ${
                    promotionTier === 'featured' ? 'bg-purple-100 text-purple-800 border-purple-200' :
                    promotionTier === 'premium' ? 'bg-blue-100 text-blue-800 border-blue-200' :
                    'bg-amber-100 text-amber-800 border-amber-200'
                  }`}>
                    <Star className="w-3 h-3 fill-current" aria-hidden="true" /> Sponsored
                  </MantineBadge>
                </div>
              )}
              {isFeatured && !isPromoted && (
                <div className="absolute top-3 right-3">
                  <MantineBadge variant="default" className="bg-yellow-100 text-yellow-800 border-yellow-200 text-xs">
                    <Star className="w-3 h-3 fill-current" aria-hidden="true" /> Featured
                  </MantineBadge>
                </div>
              )}
            </div>
          </Card.Section>
        )}

        {/* Title and Basic Info - Enhanced */}
        <Card.Section className="p-4">
          <Group justify="space-between" mb="xs" align="start">
            <div className="flex-1">
               <Link href={entryHref} className={`block ${className}`} onClick={handleEntryClick}>
              <Text 
                fw={600} 
                size="lg" 
                lineClamp={1} 
                className="text-gray-900 dark:text-white hover:text-blue-600 transition-colors"
              >
                {listing.businessName}
                {listing.isDemo && <DemoBadge isDemo={listing.isDemo} demoExpiresAt={listing.demoExpiresAt} size="sm" />}
              </Text></Link>
              <Group gap={4} mt={1} wrap="nowrap">
                <MapPin size={14} className="text-gray-500 shrink-0" />
                <Text size="sm" c="dimmed" lineClamp={1} className="flex-1 min-w-0">
                  {formattedAddress || 'Location not available'}
                </Text>
              </Group>
              <Group gap={6} mt={1} align="center" wrap="nowrap">
                {!showLogo && <HoursStatusBadge status={hoursStatus} className="shrink-0" />}
                <HoursStatusMessage status={hoursStatus} className="min-w-0 flex-1" />
              </Group>
            </div>
            {!showLogo && isPromoted && (
              <MantineBadge
                color={promotionTier === 'featured' ? 'grape' : promotionTier === 'premium' ? 'blue' : 'yellow'}
                variant="light"
                size="xs"
                className="shrink-0"
              >
                <Star className="w-3 h-3 fill-current" aria-hidden="true" /> Sponsored
              </MantineBadge>
            )}
            {!showLogo && isFeatured && !isPromoted && (
              <MantineBadge 
                color="yellow"
                variant="light"
                size="xs"
                className="shrink-0"
              >
                <Star className="w-3 h-3 fill-current" aria-hidden="true" /> Featured
              </MantineBadge>
            )}
          </Group>

          {/* Rating Display */}
          {ratingAvg > 0 && (
            <Group gap={6} mt={2}>
              <Group gap={2}>
                {[...Array(5)].map((_, i) => (
                  <Star 
                    key={i} 
                    size={14} 
                    className={i < Math.floor(ratingAvg) ? 'fill-yellow-400 text-yellow-400' : 'text-gray-300'}
                  />
                ))}
              </Group>
              <Text size="sm" fw={500} c="dimmed">
                {ratingAvg.toFixed(1)}
                {ratingCount && (
                  <Text size="xs" c="dimmed" span>
                    ({ratingCount})
                  </Text>
                )}
              </Text>
            </Group>
          )}

          {listing.description && (
            <Text size="sm" c="dimmed" lineClamp={2} mt="xs">
              {listing.description}
            </Text>
          )}
        </Card.Section>

        {/* Features Section - Enhanced Badge Card Pattern */}
        <Card.Section mb="md" className="mt-auto">
          <Text mb="xs" size="sm" fw={500} c="dimmed">
            Store Highlights
          </Text>
          <Group gap={6}>
            {/* Category Badge - Primary */}
            <MantineBadge 
              className="vs-store-highlight-chip"
              color="blue"
              variant="light"
              size="xs"
            >
              <Tag className="w-3 h-3" aria-hidden="true" /> {formattedCategory}
            </MantineBadge>

            {/* Claim state — "Claimed" (check) for tenants, "Unclaimed" for seeds */}
            <ListingClaimBadge listingOrigin={listing.listingOrigin} isClaimed={listing.isClaimed} />
                        <SuggestionBadge listingOrigin={listing.listingOrigin} communitySuggested={listing.communitySuggested} />

            {/* Rating Badge - Highlight */}
            {ratingAvg >= 4.5 && (
              <MantineBadge 
                className="vs-store-highlight-chip"
                color="yellow"
                variant="light"
                size="xs"
              >
                <Star className="w-3 h-3 fill-current" aria-hidden="true" /> {ratingAvg.toFixed(1)} rated
              </MantineBadge>
            )}
            
          

            {/* Products Badge - Info */}
            {totalProducts > 10 && (
              <MantineBadge 
                className="vs-store-highlight-chip"
                color="purple"
                variant="light"
                size="xs"
              >
                <Package className="w-3 h-3" aria-hidden="true" /> {totalProducts}+ items
              </MantineBadge>
            )}

            {/* Recommendation Badge - Special */}
            {listing.reason && (
              <MantineBadge 
                className="vs-store-highlight-chip"
                color="green"
                variant="light"
                size="xs"
              >
                <Lightbulb className="w-3 h-3" aria-hidden="true" /> {listing.reason}
              </MantineBadge>
            )}

          </Group>
        </Card.Section>

        {/* Enhanced Action Buttons */}
        <Card.Section className="pt-3">
          <Group gap={8}>
            <Link href={entryHref} className="flex-1" onClick={handleEntryClick}>
              <Button 
                radius="md" 
                size="sm" 
                variant="filled"
                fullWidth
                className="bg-blue-600 hover:bg-blue-700 text-white font-medium"
              >
                Visit Store
              </Button>
            </Link>
            <ActionIcon 
              variant="outline" 
              radius="md" 
              size={36} 
              className="border-gray-300 hover:border-blue-500 hover:bg-blue-50 transition-colors"
              aria-label="Save to favorites"
            >
              <Heart size={16} className="text-gray-600 hover:text-red-500 transition-colors" />
            </ActionIcon>
            {listing.businessHours && (
              <ActionIcon 
                variant="outline" 
                radius="md" 
                size={36} 
                className="border-gray-300 hover:border-green-500 hover:bg-green-50 transition-colors"
                aria-label="Call store"
              >
                <Phone size={16} className="text-gray-600 hover:text-green-600 transition-colors" />
              </ActionIcon>
            )}
          </Group>
        </Card.Section>
      </Card>
  );
}
