"use client";

import { StoreList, StoreData } from '@/components/stores';
import { LinkType } from '../stores/StoreCard';
import ShelfPagination from '@/components/directory/ShelfPagination';
import type { DirectoryShelfIndexEntry } from '@/lib/directory-shelves';


interface DirectoryListing {
  id: string;
  tenantId: string;
  businessName: string;
  slug: string;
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
    icon?: string;
  };
  logoUrl?: string;
  bannerUrl?: string;
  ratingAvg?: number;
  ratingCount?: number;
  productCount?: number | string; // API may return string
  isFeatured?: boolean;
  subscriptionTier?: string;
  directoryPublished?: boolean;
  businessHours?: any;
  isDemo?: boolean;
  demoExpiresAt?: string | null;
  listingOrigin?: string | null;
  /** Community-pick provenance — survives the claim flip and seed dedupe. */
  communitySuggested?: boolean;
  /** Composed listing description — cat-id public_narrative primary (BA
   *  fallback) for seeds created via the campaign path. Rendered as the
   *  card's narrative line on cat surfaces. */
  description?: string;
}

interface Pagination {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
}

interface DirectoryGridProps {
  listings: DirectoryListing[];
  loading?: boolean;
  isLoading?: boolean;
  viewMode?: 'grid' | 'list';
  pagination?: Pagination;
  baseUrl?: string;
  categorySlug?: string;
  /** Shelf→entry attribution ref forwarded to each card (see StoreCard). */
  shelfRef?: string;
  /** Overrides the default responsive grid columns (see StoreList). */
  gridClassName?: string;
  /** Live directory shelf index — card primary categories hot-link to their
   *  shelf when the label resolves (see StoreCard). */
  shelfIndex?: DirectoryShelfIndexEntry[];
}


// Transform directory listing to store data format
function transformListing(listing: DirectoryListing): StoreData {
  // console.log(`transformListing: ${listing.businessName}`, listing);
  return {
    id: listing.id,
    tenantId: listing.tenantId,
    name: listing.businessName,
    slug: listing.slug,
    address: listing.address,
    city: listing.city,
    state: listing.state,
    zipCode: listing.zipCode,
    latitude: listing.latitude,
    longitude: listing.longitude,
    logoUrl: listing.logoUrl,
    bannerUrl: listing.bannerUrl,
    primaryCategory: listing.category?.name || listing.primaryCategory || listing.gbpPrimaryCategoryName,
    categoryIcon: listing.category?.icon || null,
    ratingAvg: listing.ratingAvg,
    ratingCount: listing.ratingCount,
    productCount: Number(listing.productCount) || 0,
    isFeatured: listing.isFeatured,
    subscriptionTier: listing.subscriptionTier,
    businessHours: listing.businessHours,
    isDemo: listing.isDemo,
    demoExpiresAt: listing.demoExpiresAt,
    listingOrigin: listing.listingOrigin,
    communitySuggested: listing.communitySuggested,
    description: listing.description,
  };
}

export default function DirectoryGrid({ 
  listings, 
  loading,
  isLoading = false, 
  viewMode = 'grid', 
  pagination,
  baseUrl = '', 
  categorySlug = '',
  shelfRef,
  gridClassName,
  shelfIndex,
}: DirectoryGridProps) {
  // Transform listings to store data format
  const stores = listings.map(transformListing);
  // console.log(`DirectoryGrid: ${stores.length} stores`, stores);
  
  // Use either loading prop
  const showLoading = loading || isLoading;

  return (
    <>
      <StoreList
        stores={stores}
        viewMode={viewMode}
        linkType={LinkType.Directory}
        showLogo={true}
        showCategories={true}
        maxCategories={3}
        loading={showLoading}
        shelfRef={shelfRef}
        gridClassName={gridClassName}
        shelfIndex={shelfIndex}
      />

      {/* Pagination — the shared compact form (spec R6). */}
      {pagination && (
        <ShelfPagination
          page={pagination.page}
          totalPages={pagination.totalPages}
          hrefForPage={(p) =>
            `${baseUrl}${categorySlug ? `/${categorySlug}` : ''}?page=${p}`
          }
        />
      )}
    </>
  );
}


export { DirectoryGrid };
