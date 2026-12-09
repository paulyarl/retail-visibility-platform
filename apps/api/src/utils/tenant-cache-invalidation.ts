/**
 * Invalidate all tenant-related caches when location status changes
 * This ensures immediate propagation across all three cache layers
 */
import { prisma } from '../prisma';
import { logger } from '../logger';

export async function invalidateAllTenantCaches(tenantId: string) {
  try {
    console.log(`[Cache Invalidation] Starting cache invalidation for tenant ${tenantId}`);

    const { getCacheService } = await import('../services/OverrideCacheService');
    const cacheService = getCacheService();

    // Get tenant info for additional cache keys
    const tenant = await prisma.tenants.findUnique({
      where: { id: tenantId },
      select: { slug: true }
    });

    // Use the built-in tenant invalidation which handles all cache patterns
    await cacheService.invalidateTenant(tenantId);

    // Also invalidate slug-based caches if slug exists
    if (tenant?.slug) {
      await cacheService.invalidateTenant(tenant.slug);
    }

    console.log(`[Cache Invalidation] Cleared cache keys for tenant ${tenantId}`);
    console.log(`[Cache Invalidation] Invalidated keys for slug: ${tenant?.slug || 'no-slug'}`);

  } catch (error) {
    logger.error(`[Cache Invalidation] Error invalidating caches for tenant ${tenantId}:`, undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    // Don't throw - cache invalidation failure shouldn't break the status update
  }
}
