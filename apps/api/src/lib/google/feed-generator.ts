/**
 * Google Product Feed Generator
 * Generates product feeds filtered by itemStatus and visibility
 */

import { prisma } from '../../prisma';
import { logger } from '../../logger';

export interface FeedItem {
  id: string;
  sku: string;
  name: string;
  title: string;
  brand: string;
  description?: string;
  price: number;
  currency: string;
  availability: string;
  imageUrl?: string;
  additionalImageLinks?: string[];
  googleProductCategory?: string; // Google category ID from tenant category
  productType?: string; // Tenant category name for product_type field
}

/**
 * Generate product feed for Google Merchant Center
 * Only includes items with itemStatus='active' AND visibility='public'
 */
export async function generateProductFeed(tenant_id: string): Promise<FeedItem[]> {
  try {
    // §4 surface-policy: enforced google-channel flags never reach the feed
    const { surfacePolicyService } = await import('../../services/SurfacePolicyService');
    const policyExcluded = await surfacePolicyService.flaggedItemIdsForChannel(tenant_id, 'google');

    const items = await prisma.inventory_items.findMany({
      where: {
        tenant_id: tenant_id, 
        item_status: 'active',  // Only active items
        visibility: 'public',   // Only public items
        id: { notIn: [...policyExcluded] },
      },
      select: {
        id: true,
        sku: true,
        name: true,
        title: true,
        brand: true,
        description: true,
        price: true,
        currency: true,
        availability: true,
        image_url: true,
        // TODO: Add directoryCategory relationship back when schema supports it
        // directoryCategory: {
        //   select: {
        //     name: true,
        //     googleCategoryId: true,
        //   },
        // },
      },
    });

    return items.map(item => {
      // Use tenant category's Google ID if available
      // TODO: Add directoryCategory relationship back when schema supports it
      const googleProductCategory = undefined;
      const productType = undefined;

      return {
        id: item.id,
        sku: item.sku,
        name: item.name,
        title: item.title,
        brand: item.brand,
        description: item.description || undefined,
        price: Number(item.price),
        currency: item.currency,
        availability: item.availability,
        image_url: item.image_url || undefined,
        additionalImageLinks: undefined,
        googleProductCategory, // Google category ID from tenant category
        productType, // Tenant category name
      } as FeedItem;
    });
  } catch (error) {
    logger.error('[Feed Generator] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    throw error;
  }
}

/**
 * Get feed statistics
 */
export async function getFeedStats(tenant_id: string) {
  const { surfacePolicyService } = await import('../../services/SurfacePolicyService');
  const policyExcluded = await surfacePolicyService.flaggedItemIdsForChannel(tenant_id, 'google');
  const [total, active, inactive, syncing, notSyncing] = await Promise.all([
    prisma.inventory_items.count({ where: { tenant_id: tenant_id } }),
    prisma.inventory_items.count({ where: { tenant_id: tenant_id, item_status: 'active' } }),
    prisma.inventory_items.count({ where: { tenant_id: tenant_id, item_status: 'inactive' } }),
    prisma.inventory_items.count({ 
      where: { tenant_id: tenant_id, item_status: 'active', visibility: 'public' } 
    }),
    prisma.inventory_items.count({ 
      where: { 
        tenant_id: tenant_id,
        OR: [
          { item_status: { not: 'active' } },
          { visibility: { not: 'public' } },
        ]
      } 
    }),
  ]);

  return {
    total,
    active,
    inactive,
    syncing,
    notSyncing,
    excluded_policy: policyExcluded.size,
  };
}
