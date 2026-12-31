/**
 * Directory Singleton Service
 * 
 * Comprehensive directory service for all directory-related operations.
 * Directory is a platform pillar alongside storefront, shops, and other core services.
 * 
 * Features:
 * - Directory browsing and search
 * - Store and category management
 * - Location-based directory operations
 * - Consolidated directory data
 * - Related stores and recommendations
 * - Automatic caching with appropriate TTLs
 * - Error handling and logging
 */

import { PublicApiSingleton } from '../providers/base/PublicApiSingleton';
import { RequestType, RequestTarget, ApiResult } from '../providers/base/FlexibleApiSingleton';
import { clientTenantContextManager } from '../lib/clientTenantContext';
import { AppContext, CacheIsolation } from '../utils/contextCacheManager';
import { clientLogger } from '@/lib/client-logger';

export interface DirectoryStore {
  id: string;
  tenantId: string;
  businessName: string;
  slug: string;
  description?: string;
  address?: string;
  city?: string;
  state?: string;
  zipCode?: string;
  phone?: string;
  email?: string;
  website?: string;
  logo?: string;
  logoUrl?: string; // Alias for logo
  coverImage?: string;
  bannerUrl?: string; // Alias for coverImage
  rating?: number;
  ratingAvg: number; // Average rating (required)
  reviewCount?: number;
  ratingCount?: number; // Alias for reviewCount
  productCount: number | string; // Number of products (API may return string or number)
  categories?: string[];
  primaryCategory?: string; // Primary category name
  isVerified?: boolean;
  isFeatured?: boolean;
  isPromoted?: boolean;
  promotionTier?: string;
  subscriptionTier?: string;
  coordinates?: {
    lat: number;
    lng: number;
  };
  latitude?: number; // Flattened coordinate
  longitude?: number; // Flattened coordinate
  businessHours?: any;
  /** Server-computed open-now status from `businessHours` (null when unknown). */
  isOpen?: boolean | null;
  distance?: number;
  canUseExternalLink?: boolean;
  /** `directory_seed` marks an unclaimed seed — routed to /place/{slug}. */
  listingOrigin?: string | null;
  /** Community-pick provenance — survives the claim flip that rewrites
   *  listing_origin, and seed dedupe (suggestion link follows the keeper). */
  communitySuggested?: boolean;
  /** Canonical claim state (tenants.org_standing_mode !== 'directory_seed'). */
  isClaimed?: boolean;
  isDemo?: boolean;
  demoExpiresAt?: string | null;
}

export interface DirectoryCategory {
  id: string;
  name: string;
  slug: string;
  googleCategoryId: string | null;
  storeCount: number;
  productCount: number;
  description?: string;
  icon?: string;
  parentCategory?: string;
  subcategories?: DirectoryCategory[];
  // Enhanced fields from new API
  totalProducts?: number;
  totalInStock?: number;
  avgPriceCents?: number;
}

export interface DirectoryLocation {
  city: string;
  state: string;
  country?: string;
  storeCount: number;
  coordinates?: {
    lat: number;
    lng: number;
  };
}

export interface DirectorySearchResult {
  listings: DirectoryStore[]; // API returns 'listings', not 'stores'
  categories?: DirectoryCategory[];
  locations?: DirectoryLocation[];
  /** Open-now listings across the whole filtered set (not just this page). */
  openNowCount?: number;
  pagination: {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
    hasNext?: boolean;
    hasPrev?: boolean;
  };
}

export interface DirectoryConsolidated {
  listing: {
    id: string;
    tenantId: string;
    businessName: string;
    business_name: string; // For StructuredData compatibility
    /** Chain members only — "Name — City, ST" so sibling listings produce
     *  distinct H1s/title tags. Falls back to businessName when absent. */
    displayName?: string;
    /** Set when the tenant belongs to a multi-location organization. */
    organizationId?: string | null;
    slug: string;
    description?: string;
    address?: string;
    city?: string;
    state?: string;
    zipCode?: string;
    phone?: string;
    email?: string;
    website?: string;
    logo?: string;
    logoUrl?: string; // For image references
    coverImage?: string;
    rating?: number;
    reviewCount?: number;
    productCount?: number; // For product count display
    categories?: any[];
    keywords?: string[]; // For keyword tags
    sameAs?: string[]; // SEO sameAs URLs (spec §5.3)
    metaTitle?: string | null; // Seed-scoped meta title (spec §5.3)
    schemaTypeHint?: string | null; // Composer-inferred schema.org type
    isVerified?: boolean;
    isFeatured?: boolean;
    coordinates?: {
      lat: number;
      lng: number;
    };
    businessHours?: any;
    primaryCategory?: string;
    listingOrigin?: string | null;
    /** Community-pick provenance — survives the claim flip that rewrites
     *  listing_origin, and seed dedupe (suggestion link follows the keeper). */
    communitySuggested?: boolean;
    publicDisclaimer?: string | null;
    /** Seed lifecycle status — `suppressed` must not render publicly. */
    seedStatus?: string | null;
    /** §4.8 — false means the page stays live but is not indexable. */
    seedPublishable?: boolean;
    activeClaimToken?: string | null;
    claimShortCode?: string | null;
    /** Latest claim-token short code for the seed regardless of token state
     *  (claimShortCode is null once consumed) — the claimed report CTA's
     *  /rc/{code} short URL. */
    reportShortCode?: string | null;
    /** Operator-authored banner QR design (PersistedQrStyle, camelCase
     *  projection of tenant_storefront_qr_settings). */
    qrStyle?: import('@/lib/qr-engine').PersistedQrStyle | null;
    seedId?: string | null;
    /** First-class column facts (migrations 337/207) — the card badges;
     *  merged into the attribute display by ListingAttributeSections. */
    deliveryOffered?: boolean;
    pickupOffered?: boolean;
    fulfillmentAsOf?: string | null;
    fulfillmentSource?: string | null;
    fulfillmentSourceName?: string | null;
    snapEbtReported?: boolean;
    snapEbtAsOf?: string | null;
    snapEbtSource?: string | null;
    snapEbtSourceName?: string | null;
  };
  storeTypes: any[];
  categoryCounts: any[];
  recommendations: any[];
  featuredProducts: any[]; // For featured products
  paymentGatewayStatus: {
    hasActiveGateway: boolean;
    defaultGatewayType?: string;
  };
}

class DirectorySingletonService extends PublicApiSingleton {
  private static instance: DirectorySingletonService;

  // Override base class defaults for directory operations
  protected defaultContext: AppContext = AppContext.DIRECTORY;
  protected defaultIsolation: CacheIsolation = CacheIsolation.DIRECTORY;

  // Cache TTL constants for different data types
  protected defaultRequestType: RequestType = RequestType.PUBLIC;
  protected defaultRequestTarget: RequestTarget = RequestTarget.API; // Use API backend (port 4000)
  protected cacheTTL: number = 15 * 60 * 1000; // 15 minutes for public data
  //private readonly CACHE_TTL_SHORT = 2 * 60 * 1000; // 2 minutes
  private readonly CACHE_TTL_MEDIUM = 15 * 60 * 1000; // 15 minutes
  //private readonly CACHE_TTL_LONG = 60 * 60 * 1000; // 1 hour

  private constructor() {
    super('directory-singleton');
  }

  public static getInstance(): DirectorySingletonService {
    if (!DirectorySingletonService.instance) {
      DirectorySingletonService.instance = new DirectorySingletonService();
    }
    return DirectorySingletonService.instance;
  }

  /**
   * Get tenant-aware cache key
   * Uses centralized tenant context utility
   */
  private getTenantAwareCacheKey(baseKey: string, tenantId?: string): string {
    // Check if we're on the client side before accessing clientTenantContextManager
    if (typeof window !== 'undefined' && clientTenantContextManager) {
      return clientTenantContextManager.getTenantAwareCacheKey(baseKey, tenantId);
    }
    
    // Fallback for server side or when context manager is not available
    return tenantId ? `${baseKey}:${tenantId}` : baseKey;
  }

  /**
   * Get consolidated directory data for a slug
   * Main endpoint for directory pages
   */
  async getDirectoryConsolidated(slug: string): Promise<DirectoryConsolidated | null> {
    try {
      if (!slug) {
        throw new Error('Slug is required');
      }

      const response = await super.makeDefaultRequest<any>(
        `/api/directory/consolidated/${slug}`,
        {},
        `directory-consolidated-${slug}`,
        this.CACHE_TTL_MEDIUM
      );

      return response?.data?.data || response?.data || response;
    } catch (error) {
      clientLogger.error('[DirectorySingleton] Failed to get directory consolidated:', { detail: error });
      return null;
    }
  }

  /**
   * Get tenant slug by tenant ID
   * Utility function to resolve tenant ID to slug
   */
  async getTenantSlug(tenantId: string): Promise<string | null> {
    try {
      if (!tenantId) {
        throw new Error('Tenant ID is required');
      }

      const response = await super.makeDefaultRequest<any>(
        `/api/public/tenant/${tenantId}/slug`,
        {},
        `tenant-slug-${tenantId}`,
        this.CACHE_TTL_LONG
      );
      

      return response?.data?.slug || response?.data?.slug || null;
    } catch (error) {
      clientLogger.error('[DirectorySingleton] Failed to get tenant slug:', { detail: error });
      return null;
    }
  }

  /**
   * Get tenant ID by slug
   * Utility function to resolve slug to tenant ID
   */
  async getTenantId(slug: string): Promise<string | null> {
    try {
      if (!slug) {
        throw new Error('Slug is required');
      }

      const response = await super.makeDefaultRequest<any>(
        `/api/public/slug/${slug}/tenant`,
        {},
        `slug-tenant-${slug}`,
        this.CACHE_TTL_LONG
      );

      return response?.data?.tenantId || response?.data?.tenantId || null;
    } catch (error) {
      clientLogger.error('[DirectorySingleton] Failed to get tenant ID:', { detail: error });
      return null;
    }
  }

  /**
   * Get directory categories for MV (Most Valuable)
   * Optimized for category browsing
   * Now tenant-aware to prevent cross-tenant contamination
   */
  async getDirectoryMVCategories(tenantId?: string): Promise<DirectoryCategory[] | null> {
    // Automatically include tenant context in cache key
    const cacheKey = this.getTenantAwareCacheKey('directory-mv-categories', tenantId);
    
    const response = await super.makeDefaultRequest<any>(
      '/api/directory/mv/categories',
      {},
      cacheKey,
      this.CACHE_TTL_LONG
    );

    if (!response.success) {
      clientLogger.error('[DirectorySingleton] Failed to get directory MV categories:', { detail: response.error });
      return null;
    }

    return response.data?.categories || response.data;
  }

  /**
   * Get all directory categories with full hierarchy
   * Now tenant-aware to prevent cross-tenant contamination
   */
  async getDirectoryCategories(tenantId?: string): Promise<DirectoryCategory[] | null> {
    // Automatically include tenant context in cache key
    const cacheKey = this.getTenantAwareCacheKey('directory-categories', tenantId);
    
    const response = await super.makeDefaultRequest<any>(
      '/api/directory/mv/categories',
      {},
      cacheKey,
      this.CACHE_TTL_LONG
    );

    if (!response.success) {
      clientLogger.error('[DirectorySingleton] Failed to get directory categories:', { detail: response.error });
      return null;
    }

    return response.data?.categories || response.data;
  }

  /**
   * Get stores by category slug
   */
  async getStoresByCategory(categorySlug: string): Promise<DirectoryStore[] | null> {
    if (!categorySlug) {
      throw new Error('Category slug is required');
    }

    const response = await super.makeDefaultRequest<any>(
      `/api/directory/mv/categories/${categorySlug}`,
      {},
      `stores-by-category-${categorySlug}`,
      this.CACHE_TTL_MEDIUM
    );

    if (!response.success) {
      clientLogger.error('[DirectorySingleton] Failed to get stores by category:', { detail: response.error });
      return null;
    }

    return response.data?.stores || response.data;
  }

  /**
   * Search directory by category
   */
  async searchByCategory(category: string, page: number = 1, limit: number = 20): Promise<DirectorySearchResult | null> {
    if (!category) {
      throw new Error('Category is required');
    }

    const response = await super.makeDefaultRequest<DirectorySearchResult>(
      `/api/directory/search?category=${encodeURIComponent(category)}&page=${page}&limit=${limit}`,
      {},
      `search-by-category-${category}-${page}-${limit}`,
      this.CACHE_TTL_SHORT
    );

    if (!response.success) {
      clientLogger.error('[DirectorySingleton] Failed to search by category:', { detail: response.error });
      return null;
    }

    return response.data || null;
  }

  /**
   * Search directory by location
   */
  async searchByLocation(city: string, state: string, page: number = 1, limit: number = 20): Promise<DirectorySearchResult | null> {
    if (!city || !state) {
      throw new Error('City and state are required');
    }

    const response = await super.makeDefaultRequest<DirectorySearchResult>(
      `/api/directory/search?city=${encodeURIComponent(city)}&state=${encodeURIComponent(state)}&page=${page}&limit=${limit}`,
      {},
      `search-by-location-${city}-${state}-${page}-${limit}`,
      this.CACHE_TTL_SHORT
    );

    if (!response.success) {
      clientLogger.error('[DirectorySingleton] Failed to search by location:', { detail: response.error });
      return null;
    }

    return response.data || null;
  }

  /**
   * Get public shops with rich data
   * Uses /api/shops/directory for complete shop information including logos, addresses, etc.
   * Used for shops page and public shop listings
   * Now tenant-aware to prevent cross-tenant contamination
   */
  async getPublicShops(tenantId?: string): Promise<any[]> {
    // Automatically include tenant context in cache key
    const cacheKey = this.getTenantAwareCacheKey('public-shops', tenantId);
    
    const response = await this.makeDefaultRequest<{
      success: boolean;
      data: any[];
    }>(
      '/api/shops/directory',
      {},
      cacheKey,
      this.CACHE_TTL_MEDIUM,
      {
        context: AppContext.SHOP,
        isolation: CacheIsolation.SHOP
      }
    );

    if (!response.success) {
      clientLogger.error('[DirectorySingletonService] Failed to get public shops:', { detail: response.error });
      return [];
    }

    // Handle doubly nested response structure
    let shopsData = response.data;
    // console.log(`[DirectorySingletonService] shopsData:`, shopsData);
    // If response.data is an object with a 'data' property, extract the inner data
    if (shopsData && typeof shopsData === 'object' && 'data' in shopsData) {
      shopsData = (shopsData as any).data;
    }

    // Check if shopsData is an array
    if (!Array.isArray(shopsData)) {
      // console.error('[DirectorySingletonService] shopsData is not an array:', typeof shopsData);
      return [];
    }

    // Transform data to match expected format
    const shops = shopsData;
    return shops.map((shop: any) => ({
      id: shop.tenantId,
      name: shop.name,
      slug: shop.slug || '',
      business_name: shop.name,
      logo_url: shop.imageUrl || null,
      address: shop.address || null,
      city: shop.city || null,
      state: shop.state || null,
      zip_code: shop.zip_code || null,
      phone: shop.phone || null,
      website: shop.website || null,
      product_count: parseInt(shop.productCount) || 0,
      is_published: shop.is_published || true,
      primary_category: shop.primary_category || null,
      rating: shop.rating,
      review_count: shop.reviewCount,
      is_featured: shop.is_featured || false,
      categories: shop.primary_category ? [shop.primary_category] : []
    }));
  }

  /**
   * Get promoted stores for carousel display
   * Fetches directory stores and filters for promoted ones
   */
  async getPromotedStores(limit: number = 12): Promise<any[]> {
    const response = await this.makeDefaultRequest<{
      listings?: any[];
    }>(
      `/api/directory/mv/search?limit=100&sort=recent`,
      {},
      `directory-promoted-stores`,
      this.CACHE_TTL_MEDIUM,
      {
        context: this.defaultContext,
        isolation: this.defaultIsolation,
      }
    );

    if (!response.success) {
      clientLogger.error('[DirectorySingletonService] Failed to get promoted stores:', { detail: response.error });
      return [];
    }

    const data = response.data;
    const listings = data?.listings || [];
    const promoted = listings.filter(
      (s: any) => s.isPromoted && s.promotionTier,
    );
    return promoted.slice(0, limit);
  }

  /**
   * Get directory map locations
   * Used for map display with coordinates
   */
  async getDirectoryMapLocations(filters: {
    category?: string;
    storeType?: string;
    city?: string;
    state?: string;
    q?: string;
    limit?: number;
  } = {}): Promise<{
    listings: any[];
    total: number;
  }> {
    const params = new URLSearchParams();
    if (filters.category) params.append('category', filters.category);
    if (filters.storeType) params.append('storeType', filters.storeType);
    if (filters.city) params.append('city', filters.city);
    if (filters.state) params.append('state', filters.state);
    if (filters.q) params.append('q', filters.q);
    params.append('limit', (filters.limit || 100).toString());

    const response = await super.makeDefaultRequest<{
      data: {
        listings: any[];
      };
    }>(
      `/api/directory/map/locations?${params.toString()}`,
      {},
      `directory-map-locations-${params.toString()}`,
      this.CACHE_TTL_MEDIUM
    );

    if (!response.success) {
      clientLogger.error('[DirectorySingletonService] Failed to get map locations:', { detail: response.error });
      return {
        listings: [],
        total: 0
      };
    }

    return {
      listings: response.data?.data?.listings || [],
      total: response.data?.data?.listings?.length || 0
    };
  }

  /**
   * Get paginated, filterable, searchable public product projections
   */
  async getDirectoryProducts(filters: {
    q?: string;
    category?: string;
    city?: string;
    state?: string;
    inStock?: boolean;
    sort?: 'featured' | 'price_asc' | 'price_desc' | 'newest';
    page?: number;
    limit?: number;
  } = {}): Promise<{
    products: any[];
    pagination: { page: number; limit: number; totalItems: number; totalPages: number };
  }> {
    const params = new URLSearchParams();
    if (filters.q) params.append('q', filters.q);
    if (filters.category) params.append('category', filters.category);
    if (filters.city) params.append('city', filters.city);
    if (filters.state) params.append('state', filters.state);
    if (filters.inStock) params.append('inStock', 'true');
    if (filters.sort) params.append('sort', filters.sort);
    if (filters.page) params.append('page', String(filters.page));
    params.append('limit', String(filters.limit || 24));

    const response = await super.makeDefaultRequest<any>(
      `/api/directory/products?${params.toString()}`,
      {},
      undefined,
      0
    );

    if (!response.success) {
      clientLogger.error('[DirectorySingletonService] Failed to get directory products:', { detail: response.error });
      return {
        products: [],
        pagination: { page: 1, limit: filters.limit || 24, totalItems: 0, totalPages: 1 },
      };
    }

    const payload = response.data?.data ?? response.data ?? {};
    return {
      products: payload.products || [],
      pagination: payload.pagination || { page: 1, limit: filters.limit || 24, totalItems: 0, totalPages: 1 },
    };
  }

  /**
   * Shelf Boost lane — active paid placements projected onto a public surface.
   * Scoped by the same category/city predicates as getDirectoryProducts so a
   * boosted item only lands on shelves it legitimately belongs to.
   */
  async getBoostedProducts(filters: {
    category?: string;
    city?: string;
    state?: string;
    limit?: number;
    surfaceKey?: string;
  } = {}): Promise<any[]> {
    const params = new URLSearchParams();
    if (filters.category) params.append('category', filters.category);
    if (filters.city) params.append('city', filters.city);
    if (filters.state) params.append('state', filters.state);
    params.append('limit', String(filters.limit || 6));
    if (filters.surfaceKey) params.append('surface_key', filters.surfaceKey);

    const response = await super.makeDefaultRequest<any>(
      `/api/directory/products/boosted?${params.toString()}`,
      {},
      undefined,
      0
    );

    if (!response.success) return [];
    const payload = response.data?.data ?? response.data ?? {};
    return payload.products || [];
  }

  /**
   * Get all available locations
   * Now tenant-aware to prevent cross-tenant contamination
   */
  async getLocations(tenantId?: string): Promise<DirectoryLocation[] | null> {
    // Automatically include tenant context in cache key
    const cacheKey = this.getTenantAwareCacheKey('directory-locations', tenantId);
    
    const response = await super.makeDefaultRequest<any>(
      '/api/directory/locations',
      {},
      cacheKey,
      this.CACHE_TTL_LONG
    );

    if (!response.success) {
      clientLogger.error('[DirectorySingleton] Failed to get directory locations:', { detail: response.error });
      return null;
    }

    return response.data?.locations || response.data;
  }

  /**
   * Get directory store types
   * Now tenant-aware to prevent cross-tenant contamination
   */
  async getDirectoryStoreTypes(tenantId?: string): Promise<any[] | null> {
    try {
      // Automatically include tenant context in cache key
      const cacheKey = this.getTenantAwareCacheKey('directory-store-types', tenantId);
      
      const response = await super.makeDefaultRequest<any>(
        '/api/directory/store-types',
        {},
        cacheKey,
        this.CACHE_TTL_LONG
      );
      if (!response.success) {
        clientLogger.error('[DirectorySingleton] Failed to get directory store types:', { detail: response.error });
        return null;
      }
      
      // API returns: { success: true, data: { storeTypes: [...] } }
      // makeDefaultRequest wraps this, so we need response.data.data.storeTypes
      return response.data?.data?.storeTypes || [];
    } catch (error) {
      clientLogger.error('[DirectorySingleton] Failed to get directory store types:', { detail: error });
      return null;
    }
  }

  /**
   * Get tenant directory slug
   * Delegates to TenantDirectorySingletonService for a single canonical implementation.
   */
  async getTenantDirectorySlug(tenantId: string): Promise<string | null> {
    const { tenantDirectoryService } = await import('./TenantDirectorySingletonService');
    const slug = await tenantDirectoryService.getTenantSlug(tenantId);
    return slug ?? null;
  }

  /**
   * Search categories with query
   */
  async searchCategories(query: string): Promise<any> {
    if (!query) {
      throw new Error('Query is required');
    }

    const response = await super.makeDefaultRequest<any>(
      `/api/directory/categories/search?q=${encodeURIComponent(query)}`,
      {},
      `search-categories-${query}`,
      this.CACHE_TTL_SHORT
    );

    if (!response.success) {
      clientLogger.error('[DirectorySingleton] Failed to search categories:', { detail: response.error });
      return null;
    }

    return response.data || null;
  }

  /**
   * Comprehensive directory search with filters
   */
  async searchDirectoryStores(params: {
    search?: string;
    category?: string;
    city?: string;
    state?: string;
    minRating?: string;
    openNow?: boolean;
    claim?: string;
    lat?: number;
    lng?: number;
    sort?: string;
    page?: number;
    limit?: number;
  }): Promise<DirectorySearchResult | null> {
    const searchParams = new URLSearchParams();
    if (params.search) searchParams.append('search', params.search);
    if (params.category) searchParams.append('category', params.category);
    if (params.city) searchParams.append('city', params.city);
    if (params.state) searchParams.append('state', params.state);
    if (params.minRating) searchParams.append('minRating', params.minRating);
    if (params.openNow) searchParams.append('openNow', 'true');
    if (params.claim) searchParams.append('claim', params.claim);
    if (params.lat && params.lng) {
      searchParams.append('lat', params.lat.toString());
      searchParams.append('lng', params.lng.toString());
    }
    if (params.sort) searchParams.append('sort', params.sort);
    searchParams.append('page', (params.page || 1).toString());
    searchParams.append('limit', (params.limit || 20).toString());

    const response = await super.makeDefaultRequest<DirectorySearchResult>(
      `/api/directory/mv/search?${searchParams.toString()}`,
      {},
      this.getTenantAwareCacheKey(`search-directory-stores-${searchParams.toString()}`),
      this.CACHE_TTL_SHORT
    );

    if (!response.success) {
      clientLogger.error('[DirectorySingleton] Failed to search directory stores:', { detail: response.error });
      return null;
    }

    return response.data || null;
  }

  /**
   * Get featured stores with location filtering
   */
  async getFeaturedStores(params: {
    limit?: number;
    location?: {
      lat: number;
      lng: number;
    };
  }): Promise<DirectoryStore[] | null> {
    const searchParams = new URLSearchParams();
    searchParams.append('limit', (params.limit || 10).toString());
    
    if (params.location) {
      searchParams.append('lat', params.location.lat.toString());
      searchParams.append('lng', params.location.lng.toString());
      searchParams.append('maxDistance', '50'); // 50km radius
    }

    const response = await super.makeDefaultRequest<any>(
      `/api/directory/featured-stores?${searchParams.toString()}`,
      {},
      this.getTenantAwareCacheKey(`featured-stores-${searchParams.toString()}`),
      this.CACHE_TTL_MEDIUM
    );

    if (!response.success) {
      clientLogger.error('[DirectorySingleton] Failed to get featured stores:', { detail: response.error });
      return null;
    }

    return response.data?.stores || response.data;
  }

  /**
   * Get related stores for a given store
   */
  async getRelatedStores(slug: string, limit: number = 5): Promise<DirectoryStore[]> {
    if (!slug) {
      throw new Error('Slug is required');
    }

    const response = await super.makeDefaultRequest<any>(
      `/api/directory/${slug}/related?limit=${limit}`,
      {},
      `related-stores-${slug}-${limit}`,
      this.CACHE_TTL_MEDIUM
    );

    if (!response.success) {
      clientLogger.error('[DirectorySingleton] Failed to get related stores:', { detail: response.error });
      return [];
    }

    // The API returns { related: [...], count: ..., method: ... }
    return response.data?.related || response.data?.stores || response.data || [];
  }

  /**
   * Get directory sitemap data
   * Now tenant-aware to prevent cross-tenant contamination
   */
  async getDirectorySitemap(limit: number = 1000, tenantId?: string): Promise<any> {
    // Automatically include tenant context in cache key
    const cacheKey = this.getTenantAwareCacheKey(`directory-sitemap-${limit}`, tenantId);
    
    const response = await super.makeDefaultRequest<any>(
      `/api/directory/search?limit=${limit}`,
      {},
      cacheKey,
      this.CACHE_TTL_LONG
    );

    if (!response.success) {
      clientLogger.error('[DirectorySingleton] Failed to get directory sitemap:', { detail: response.error });
      return null;
    }

    return response.data || null;
  }

  /**
   * Get storefront categories for a tenant
   * Used in directory context for store category display
   */
  async getStorefrontCategories(tenantId: string): Promise<any> {
    if (!tenantId) {
      throw new Error('Tenant ID is required');
    }

    const response = await super.makeDefaultRequest<any>(
      `/api/storefront/${tenantId}/categories`,
      {},
      `storefront-categories-${tenantId}`,
      this.CACHE_TTL_MEDIUM
    );

    if (!response.success) {
      clientLogger.error('[DirectorySingleton] Failed to get storefront categories:', { detail: response.error });
      return { categories: [], uncategorizedCount: 0 };
    }

    return {
      categories: response.data?.categories || [],
      uncategorizedCount: response.data?.uncategorizedCount || 0,
    };
  }

  /**
   * Get storefront product count for a tenant
   * Used in directory context for product count display
   */
  async getStorefrontProductCount(tenantId: string): Promise<number> {
    if (!tenantId) {
      throw new Error('Tenant ID is required');
    }

    const response = await super.makeDefaultRequest<any>(
      `/api/storefront/${tenantId}/products?limit=1`,
      {},
      `storefront-product-count-${tenantId}`,
      this.CACHE_TTL_MEDIUM
    );

    if (!response.success) {
      clientLogger.error('[DirectorySingleton] Failed to get storefront product count:', { detail: response.error });
      return 0;
    }

    return response.data?.pagination?.totalItems || 0;
  }

  /**
   * Get business profile for a tenant
   * Used in directory context for store information display
   */
  async getBusinessProfile(tenantId: string): Promise<any> {
    if (!tenantId) {
      throw new Error('Tenant ID is required');
    }

    const response = await super.makeDefaultRequest<any>(
      `/api/public/tenant/${tenantId}/profile`,
      {},
      `business-profile-${tenantId}`,
      this.CACHE_TTL_MEDIUM
    );

    if (!response.success) {
      clientLogger.error('[DirectorySingleton] Failed to get business profile:', { detail: response.error });
      return null;
    }

    return response.data || null;
  }

  /**
   * Get business hours for a tenant
   * Used in directory context for store hours display
   */
  async getBusinessHours(tenantId: string): Promise<any> {
    if (!tenantId) {
      throw new Error('Tenant ID is required');
    }
    const response = await super.makeDefaultRequest<any>(
      `/api/public/tenants/${tenantId}/business-hours`,
      {},
      `business-hours-v2-${tenantId}`, // v2 for timezone enhancement
      60 * 1000, // 60s — hours must reflect a merchant's save promptly on SSR
      {
        context: AppContext.SHOP,
        isolation: CacheIsolation.SHOP
      }
    );

    if (!response.success) {
      clientLogger.error('[DirectorySingleton] Failed to get business hours:', { detail: response.error });
      return null;
    }

    return response.data || null;
  }


  /**
   * Get featured products across all shops with filtering
   * EnhancedFlexibleApi compliant with shop context and isolation
   * Used for the featured products page
   */
  async getAllFeaturedProducts(filters: {
    category?: string;
    location?: string;
    rating?: string;
    priceRange?: string;
    trending?: boolean;
    inStock?: boolean;
    sortBy?: string;
    limit?: number;
    shopId?: string; // For shop context isolation
  } = {}): Promise<{
    totalCount: number;
    buckets: Record<string, any[]>;
    bucketCounts: Record<string, number>;
    shops: Array<{
      id: string;
      name: string;
      slug: string;
      logo?: string;
      tier: string;
    }>;
  }> {
    try {
      const queryParams = new URLSearchParams();
      
      if (filters.category) queryParams.append('category', filters.category);
      if (filters.location) queryParams.append('location', filters.location);
      if (filters.rating) queryParams.append('minRating', filters.rating);
      if (filters.priceRange) {
        const [min, max] = filters.priceRange.split('-');
        if (min) queryParams.append('minPrice', min);
        if (max) queryParams.append('maxPrice', max);
      }
      if (filters.trending) queryParams.append('trending', 'true');
      if (filters.inStock) queryParams.append('inStock', 'true');
      if (filters.sortBy) queryParams.append('sortBy', filters.sortBy);
      if (filters.limit) queryParams.append('limit', filters.limit.toString());
      if (filters.shopId) queryParams.append('shopId', filters.shopId);

      const endpoint = `/api/directory/featured-products?${queryParams.toString()}`;
      
      // EnhancedFlexibleApi compliant cache options with shop context
      const cacheKey = `featured-products-all-${queryParams.toString()}`;
      
      // Use makePublicRequest with standard cache options
      // Note: Full EnhancedFlexibleApi features (context/isolation) would require
      // extending the inheritance chain or using makeEnhancedDefaultRequest
      const response = await this.makeDefaultRequest<{
        success: boolean;
        data: {
          totalCount: number;
          buckets: Record<string, any[]>;
          bucketCounts: Record<string, number>;
          shops: Array<{
            id: string;
            name: string;
            slug: string;
            logo?: string;
            tier: string;
          }>;
        };
      }>(endpoint, undefined, cacheKey, this.CACHE_TTL_MEDIUM);

      const actualData = response.data?.data; // Extract nested data

      if (!response.success) {
        clientLogger.error('[DirectorySingleton] Failed to get all featured products:', { detail: response.error });
        return {
          totalCount: 0,
          buckets: {},
          bucketCounts: {},
          shops: []
        };
      }

      const result = actualData || {
        totalCount: 0,
        buckets: {},
        bucketCounts: {},
        shops: []
      };
      
      return result;
    } catch (error) {
      clientLogger.error('[DirectorySingleton] Error fetching all featured products:', { detail: error });
      return {
        totalCount: 0,
        buckets: {},
        bucketCounts: {},
        shops: []
      };
    }
  }

  /**
   * Get featured products for a tenant (store_selection type)
   * Used in directory context for product showcase
   */
  async getFeaturedProducts(tenantId: string, limit: number = 6): Promise<any[]> {
    if (!tenantId) {
      throw new Error('Tenant ID is required');
    }

    const response = await super.makeDefaultRequest<any>(
      `/api/storefront/${tenantId}/featured-products?type=store_selection&limit=${limit}`,
      {},
      `featured-products-${tenantId}-${limit}`,
      this.CACHE_TTL_MEDIUM
    );

    if (!response.success) {
      clientLogger.error('[DirectorySingleton] Failed to get featured products:', { detail: response.error });
      return [];
    }

    return response.data?.items || [];
  }

  /**
   * Get stores by category for related products
   * Used in directory context for finding related stores
   */
  async getStoresByCategoryForProducts(categorySlug: string, limit: number = 10): Promise<any> {
    if (!categorySlug) {
      throw new Error('Category slug is required');
    }

    const response = await super.makeDefaultRequest<any>(
      `/api/directory/mv/search?category=${categorySlug}&limit=${limit}`,
      {},
      `stores-by-category-products-${categorySlug}-${limit}`,
      this.CACHE_TTL_MEDIUM
    );

    if (!response.success) {
      clientLogger.error('[DirectorySingleton] Failed to get stores by category for products:', { detail: response.error });
      return [];
    }

    return response.data?.listings || [];
  }

  /**
   * Get storefront products for a tenant
   * Used in directory context for product display
   */
  async getStorefrontProducts(tenantId: string, limit: number = 2): Promise<any[]> {
    if (!tenantId) {
      throw new Error('Tenant ID is required');
    }

    const response = await super.makeDefaultRequest<any>(
      `/api/storefront/${tenantId}/products?limit=${limit}`,
      {},
      `storefront-products-${tenantId}-${limit}`,
      this.CACHE_TTL_MEDIUM
    );

    if (!response.success) {
      clientLogger.error('[DirectorySingleton] Failed to get storefront products:', { detail: response.error });
      return [];
    }

    return response.data?.items || [];
  }
}

// Export singleton instance
export const directorySingletonService = DirectorySingletonService.getInstance();
export const directoryService = DirectorySingletonService.getInstance();
