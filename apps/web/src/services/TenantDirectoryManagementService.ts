/**
 * Tenant Directory Management Service
 * 
 * Extends TenantApiSingleton to provide authenticated tenant directory listing operations
 * Uses the platform's singleton architecture for automatic caching and tenant context
 * For tenant owners to manage their own directory listings
 */

import { TenantApiSingleton } from '@/providers/base/TenantApiSingleton';
import { RequestTarget } from '@/providers/base/FlexibleApiSingleton';
import { DirectoryListing, directoryListingService } from './DirectoryListingSingletonService';
import { clientLogger } from '@/lib/client-logger';

export interface DirectoryEntrySettings {
  directory_entry_opt_enabled?: boolean;
  directory_entry_layout?: 'classic' | 'editorial' | 'immersive' | 'premium';
  hours_display?: boolean;
  map_display?: boolean;
  location_display?: boolean;
  storefront_social_media?: boolean;
  storefront_contact?: boolean;
  interactive_maps?: boolean;
  enhanced_seo?: boolean;
  external_link_enabled?: boolean;
  gallery_display_mode?: 'carousel' | 'magazine';
  attributes_display?: boolean | null;
  whatsapp_display?: boolean | null;
  whatsapp_number?: string | null;
  cta_display?: boolean | null;
  cta_destination?: 'storefront' | 'website' | null;
  email_display?: boolean | null;
  sections?: import('@/lib/page-sections/types').SectionsConfig | null;
}

export class TenantDirectoryManagementService extends TenantApiSingleton {
  private static instance: TenantDirectoryManagementService;

  /**
   * PILOT: Get all cache patterns for this service
   */
  public getServiceCachePatterns(): string[] {
    return [
      'tenant-directory-management*',
      'directory-listings*',
      'directory-operations*',
      'directory-entry-options*'
    ];
  }

  /**
   * PILOT: Public cache invalidation method for this service
   */
  public async invalidateServiceCaches(tenantId?: string): Promise<void> {
    await this.invalidateCachePattern('tenant-directory-management*');
    await this.invalidateCachePattern('directory-listings*');
    await this.invalidateCachePattern('directory-operations*');
    await this.invalidateCachePattern('directory-entry-options*');
  }

  private constructor() {
    super('tenant-directory-management');
    this.cacheTTL = 10 * 60 * 1000; // 10 minutes for directory listing data
  }

  public static getInstance(): TenantDirectoryManagementService {
    if (!TenantDirectoryManagementService.instance) {
      TenantDirectoryManagementService.instance = new TenantDirectoryManagementService();
    }
    return TenantDirectoryManagementService.instance;
  }

  /**
   * Get directory listing for the current tenant
   */
  async getDirectoryListing(tenantId: string): Promise<DirectoryListing | null> {
    if (!tenantId) {
      throw new Error('Tenant ID is required');
    }

    const result = await this.makeDefaultRequest<DirectoryListing>(
      `/api/tenants/${tenantId}/directory/listing`,
      {},
      `directory-listing-${tenantId}`
    );

    if (!result.success) {
      clientLogger.error('[TenantDirectoryManagement] Failed to get directory listing:', { detail: result.error });
      return null;
    }

    return result.data || null;
  }

  /**
   * Get controlled product-line vocabulary for an arbitrary category set.
   * Used by the settings panel to refresh suggestions live as the merchant
   * edits primary/secondary categories before saving.
   */
  async getProductLineDefinitions(
    tenantId: string,
    categories: string[],
  ): Promise<{
    definitions: Array<{ attributeKey: string; label: string; sortOrder?: number }>;
    featureDefinitions: Array<{ attributeKey: string; label: string; groupKey: string; sortOrder?: number }>;
  }> {
    if (!tenantId) return { definitions: [], featureDefinitions: [] };
    const qs = encodeURIComponent(categories.filter(Boolean).join(','));
    const result = await this.makeDefaultRequest<{
      definitions: Array<{ attributeKey: string; label: string; sortOrder?: number }>;
      featureDefinitions: Array<{ attributeKey: string; label: string; groupKey: string; sortOrder?: number }>;
    }>(
      `/api/tenants/${tenantId}/directory/product-line-definitions?categories=${qs}`,
      { method: 'GET' },
    );
    // Throw rather than resolving empty: callers treat a rejected promise as
    // "keep the current suggestions", while a resolved empty array means the
    // categories genuinely have no vocabulary. Swallowing the error here would
    // blank the merchant's chips whenever the endpoint is unreachable.
    if (!result.success) {
      const message = typeof result.error === 'string'
        ? result.error
        : result.error?.message || 'failed_to_get_product_line_definitions';
      throw new Error(message);
    }
    return {
      definitions: result.data?.definitions || [],
      featureDefinitions: result.data?.featureDefinitions || [],
    };
  }

  /**
   * Create or update directory listing for the current tenant
   */
  async updateDirectoryListing(tenantId: string, listingData: any): Promise<DirectoryListing | null> {
    if (!tenantId) {
      throw new Error('Tenant ID is required');
    }

    const result = await this.makeDefaultRequest<any>(
      `/api/tenants/${tenantId}/directory/listing`,
      { 
        method: 'PATCH',
        body: JSON.stringify(listingData)
      },
      `directory-update-${tenantId}`
    );

    if (!result.success) {
      clientLogger.error('[TenantDirectoryManagement] Failed to update directory listing:', { detail: result.error });
      return null;
    }

    // Transform snake_case to camelCase for frontend
    const transformed = result.data ? {
      id: result.data.id,
      tenantId: result.data.tenant_id,
      isPublished: result.data.is_published,
      seoDescription: result.data.seo_description,
      seoKeywords: result.data.seo_keywords,
      primaryCategory: result.data.primary_category,
      secondaryCategories: result.data.secondary_categories,
      slug: result.data.slug,
      createdAt: result.data.created_at,
      updatedAt: result.data.updated_at,
      isFeatured: result.data.is_featured,
      featuredUntil: result.data.featured_until,
      listingOrigin: result.data.listing_origin || null,
      publicDisclaimer: result.data.public_disclaimer || null,
    } : null;

    // Invalidate directory listing cache
    await this.invalidateCache(`directory-listing-${tenantId}`);

    return transformed;
  }

  /**
   * Publish directory listing for the current tenant
   */
  async publishDirectoryListing(tenantId: string): Promise<{ success: boolean; error?: string }> {
    if (!tenantId) {
      return { success: false, error: 'Tenant ID is required' };
    }

    const result = await this.makeDefaultRequest<void>(
      `/api/tenants/${tenantId}/directory/publish`,
      { method: 'POST' },
      `directory-publish-${tenantId}`
    );

    if (!result.success) {
      let errorMessage = 'Failed to publish directory listing';
      
      if (typeof result.error === 'string') {
        errorMessage = result.error;
      } else if (result.error && typeof result.error === 'object' && 'message' in result.error) {
        errorMessage = (result.error as { message: string }).message;
      }
      
      // Return error instead of throwing to treat as validation, not system error
      return { success: false, error: errorMessage };
    }

    // Invalidate directory listing cache
    await this.invalidateCache(`directory-listing-${tenantId}`);

    return { success: true };
  }

  /**
   * Unpublish directory listing for the current tenant
   */
  async unpublishDirectoryListing(tenantId: string): Promise<boolean> {
    if (!tenantId) {
      throw new Error('Tenant ID is required');
    }

    const result = await this.makeDefaultRequest<void>(
      `/api/tenants/${tenantId}/directory/unpublish`,
      { method: 'POST' },
      `directory-unpublish-${tenantId}`
    );

    if (!result.success) {
      clientLogger.error('[TenantDirectoryManagement] Failed to unpublish directory listing:', { detail: result.error });
      return false;
    }

    // Invalidate directory listing cache
    await this.invalidateCache(`directory-listing-${tenantId}`);

    return true;
  }

  /**
   * Sync profile data (logo, business name, etc.) to directory_listings_list
   * Use this when profile is updated and directory needs to reflect changes
   */
  async syncProfileToDirectory(tenantId: string): Promise<{ success: boolean; message?: string; syncedData?: { businessName?: string; logoUrl?: string } }> {
    if (!tenantId) {
      throw new Error('Tenant ID is required');
    }

    const result = await this.makeDefaultRequest<{ success: boolean; message?: string; syncedData?: { businessName?: string; logoUrl?: string } }>(
      `/api/tenants/${tenantId}/directory/sync-profile`,
      { method: 'POST' },
      `directory-sync-profile-${tenantId}`
    );

    if (!result.success) {
      clientLogger.error('[TenantDirectoryManagement] Failed to sync profile to directory:', { detail: result.error });
      return { success: false, message: typeof result.error === 'string' ? result.error : 'Failed to sync profile' };
    }

    // Invalidate directory listing cache
    await this.invalidateCache(`directory-listing-${tenantId}`);

    return result.data || { success: true };
  }

  /**
   * Get photos for tenant directory listing
   */
  async getDirectoryListingPhotos(listingId: string): Promise<any[]> {
    if (!listingId) {
      throw new Error('Listing ID is required');
    }

    const result = await this.makeDefaultRequest<any>(
      `/api/directory/${listingId}/photos`,
      {},
      `directory-photos-${listingId}`,
      this.cacheTTL
    );

    if (!result.success) {
      console.log('[TenantDirectoryManagement] Failed to get directory photos:', result.error);
      return [];
    }
    
    return Array.isArray(result.data) ? result.data : [];
  }

  /**
   * Upload photo to directory listing
   */
  async uploadListingPhoto(listingId: string, photoData: { dataUrl: string; contentType?: string }): Promise<any> {
    if (!listingId) {
      throw new Error('Listing ID is required');
    }

    const result = await this.makeDefaultRequest<any>(
      `/api/directory/${listingId}/photos`,
      {
        method: 'POST',
        body: JSON.stringify(photoData)
      },
      `directory-upload-photo-${listingId}`
    );
    if (!result.success) {
      clientLogger.error('[TenantDirectoryManagement] Failed to upload directory photo:', { detail: result.error });
      return null;
    }

    // Invalidate photos cache after successful upload
    await this.invalidateCache(`directory-photos-${listingId}`);
    // The line above only sweeps this service's own TENANT namespace. The
    // public place listing reads the DIRECTORY namespace, so clear that too —
    // otherwise an uploaded photo does not appear until the entry expires.
    await directoryListingService.invalidateDirectoryPhotosCache();

    return result.data;
  }

  /**
   * Update photo in directory listing
   */
  async updateListingPhoto(listingId: string, photoId: string, photoData: any): Promise<any> {
    if (!listingId || !photoId) {
      throw new Error('Listing ID and Photo ID are required');
    }

    const result = await this.makeDefaultRequest<any>(
      `/api/directory/${listingId}/photos/${photoId}`,
      {
        method: 'PUT',
        body: JSON.stringify(photoData)
      },
      `directory-update-photo-${listingId}-${photoId}`
    );
    if (!result.success) {
      clientLogger.error('[TenantDirectoryManagement] Failed to update directory photo:', { detail: result.error });
      return null;
    }

    // Caption/alt/position edits are visible on the public listing, so the
    // DIRECTORY-context photo cache must be cleared here as well.
    await directoryListingService.invalidateDirectoryPhotosCache();

    return result.data;
  }

  /**
   * Delete photo from directory listing
   */
  async deleteListingPhoto(listingId: string, photoId: string): Promise<any> {
    if (!listingId || !photoId) {
      throw new Error('Listing ID and Photo ID are required');
    }

    const result = await this.makeDefaultRequest<any>(
      `/api/directory/${listingId}/photos/${photoId}`,
      {
        method: 'DELETE'
      },
      `directory-delete-photo-${listingId}-${photoId}`
    );
    
    // DELETE returns 204 No Content, so we handle it specially
    if (result.success || (result.status === 204)) {
      // Invalidate photos cache after successful delete
      await this.invalidateCache(`directory-photos-${listingId}`);
      // …and the DIRECTORY-context copy the public place listing reads.
      await directoryListingService.invalidateDirectoryPhotosCache();
      return true;
    }
    
    clientLogger.error('[TenantDirectoryManagement] Failed to delete directory photo:', { detail: result.error });
    return null;
  }

  /**
   * Get directory entry options settings (raw merchant toggles + layout)
   */
  async getDirectoryEntryOptions(tenantId: string): Promise<DirectoryEntrySettings | null> {
    if (!tenantId) {
      throw new Error('Tenant ID is required');
    }

    const result = await this.makeDefaultRequest<any>(
      `/api/tenants/${tenantId}/directory-entry-options`,
      {},
      `directory-entry-options-${tenantId}`,
      this.cacheTTL
    );

    if (!result.success) {
      clientLogger.error('[TenantDirectoryManagement] Failed to get directory entry options:', { detail: result.error });
      return null;
    }

    return result.data?.settings || null;
  }

  /**
   * Update directory entry options settings (layout, section toggles)
   */
  async updateDirectoryEntryOptions(tenantId: string, options: Partial<DirectoryEntrySettings>): Promise<any> {
    if (!tenantId) {
      throw new Error('Tenant ID is required');
    }

    const result = await this.makeDefaultRequest<any>(
      `/api/tenants/${tenantId}/directory-entry-options`,
      {
        method: 'PUT',
        body: JSON.stringify(options),
      },
      `directory-entry-options-update-${tenantId}`
    );

    if (!result.success) {
      clientLogger.error('[TenantDirectoryManagement] Failed to update directory entry options:', { detail: result.error });
      const message = typeof result.error === 'string'
        ? result.error
        : result.error?.message || 'Failed to update directory entry options';
      throw new Error(message);
    }

    return result.data;
  }
}

// Export singleton instance
export const tenantDirectoryManagementService = TenantDirectoryManagementService.getInstance();
