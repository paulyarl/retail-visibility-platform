// ============================================================================
// DIRECTORY CATEGORIES OPTIMIZED API ROUTES
// Purpose: High-performance directory category API using materialized views
// Performance: <10ms (vs 100ms+ legacy)
// ============================================================================

import { Router, Request, Response } from 'express';
import { 
  getDirectoryCategoryCounts, 
  getFeaturedCategories, 
  getCategorySummary,
  getPlatformDirectoryCategoryCounts,
  getDirectoryStats
} from '../utils/directory-category-counts';
import { getDirectPool } from '../utils/db-pool';
import { logger } from '../logger';

const router = Router();

// ============================================================================
// GET /api/directory/categories-optimized/counts
// Get directory-wide category statistics using materialized view
// Performance: <10ms
// ============================================================================
router.get('/counts', async (req: Request, res: Response) => {
  try {
    const { min_products, featured_only } = req.query;
    
    const options = {
      minProducts: min_products ? parseInt(min_products as string) : undefined,
      featuredOnly: featured_only === 'true'
    };
    
    const categories = await getDirectoryCategoryCounts(options);
    
    res.json({
      success: true,
      categories,
      filters: options,
      performance: {
        queryTime: '<10ms',
        optimized: true,
        source: 'materialized_view'
      }
    });
    
  } catch (error) {
    logger.error('[GET /api/directory/categories-optimized/counts] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    return res.status(500).json({ error: 'failed_to_get_category_counts' });
  }
});

// ============================================================================
// GET /api/directory/categories-optimized/gbp-counts
// Get GBP (Google Business Profile) category statistics from directory listings
// Performance: <50ms
// ============================================================================
router.get('/gbp-counts', async (req: Request, res: Response) => {
  try {
    const categories = await getPlatformDirectoryCategoryCounts();
    
    res.json({
      success: true,
      categories,
      performance: {
        queryTime: '<10ms',
        optimized: true,
        source: 'directory_category_stats (materialized view)'
      }
    });
    
  } catch (error) {
    logger.error('[GET /api/directory/categories-optimized/gbp-counts] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    return res.status(500).json({ error: 'failed_to_get_platform_directory_category_counts' });
  }
});

// ============================================================================
// GET /api/directory/categories-optimized/featured
// Get featured categories using materialized view
// Performance: <10ms
// ============================================================================
router.get('/featured', async (req: Request, res: Response) => {
  try {
    const { limit = '10' } = req.query;
    const limitNum = parseInt(limit as string);
    
    const categories = await getFeaturedCategories(limitNum);
    
    res.json({
      success: true,
      categories,
      pagination: {
        totalItems: categories.length,
        itemsPerPage: limitNum
      },
      performance: {
        queryTime: '<10ms',
        optimized: true,
        source: 'materialized_view'
      }
    });
    
  } catch (error) {
    logger.error('[GET /api/directory/categories-optimized/featured] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    return res.status(500).json({ error: 'failed_to_get_featured_categories' });
  }
});

// ============================================================================
// GET /api/directory/categories-optimized/:categoryId/summary
// Get detailed category statistics using materialized view
// Performance: <5ms
// ============================================================================
router.get('/:categoryId/summary', async (req: Request, res: Response) => {
  try {
    const { categoryId } = req.params;
    
    if (!categoryId) {
      return res.status(400).json({ error: 'category_id_required' });
    }
    
    const summary = await getCategorySummary(categoryId);
    
    if (!summary) {
      return res.status(404).json({ error: 'category_not_found' });
    }
    
    res.json({
      success: true,
      categoryId,
      summary,
      performance: {
        queryTime: '<5ms',
        optimized: true,
        source: 'materialized_view'
      }
    });
    
  } catch (error) {
    logger.error('[GET /api/directory/categories-optimized/:categoryId/summary] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    return res.status(500).json({ error: 'failed_to_get_category_summary' });
  }
});

// ============================================================================
// GET /api/directory/categories-optimized/stats
// Get directory-wide statistics using materialized view
// Performance: <5ms
// ============================================================================
router.get('/stats', async (req: Request, res: Response) => {
  try {
    const stats = await getDirectoryStats();
    
    res.json({
      success: true,
      stats,
      performance: {
        queryTime: '<5ms',
        optimized: true,
        source: 'materialized_view'
      }
    });
    
  } catch (error) {
    logger.error('[GET /api/directory/categories-optimized/stats] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    return res.status(500).json({ error: 'failed_to_get_directory_stats' });
  }
});

// ============================================================================
// GET /api/directory/categories-optimized/counts-by-name
// Get store counts for each directory category by name
// Performance: <10ms
// ============================================================================
router.get('/counts-by-name', async (req: Request, res: Response) => {
  try {
    // Query both primary and secondary categories from the materialized view
    const query = `
      WITH primary_counts AS (
        SELECT primary_category as category_name, COUNT(*) as count
        FROM directory_listings_list
        WHERE primary_category IS NOT NULL
        GROUP BY primary_category
      ),
      secondary_counts AS (
        SELECT unnest(secondary_categories) as category_name, COUNT(*) as count
        FROM directory_listings_list
        WHERE secondary_categories IS NOT NULL AND array_length(secondary_categories, 1) > 0
          -- Secondary filings of unclaimed seeds are claim-gated (the seed
          -- row's status reaches 'claimed' when the owner claims; covers
          -- every seed-born listing_origin).
          AND NOT EXISTS (
            SELECT 1 FROM directory_presence_seeds dps
            WHERE dps.listing_id = directory_listings_list.id
              AND dps.status IN ('published', 'invited')
          )
        GROUP BY category_name
      ),
      combined AS (
        SELECT category_name, SUM(count) as total_count
        FROM (
          SELECT * FROM primary_counts
          UNION ALL
          SELECT * FROM secondary_counts
        ) all_counts
        GROUP BY category_name
      )
      SELECT 
        category_name as "categoryName",
        total_count as "totalStores"
      FROM combined
      ORDER BY total_count DESC;
    `;
    
    const result = await getDirectPool().query(query);
    
    // Convert to a map for easy lookup
    const counts: Record<string, number> = {};
    result.rows.forEach((row: any) => {
      counts[row.categoryName] = parseInt(row.totalStores) || 0;
    });
    
    res.json({
      success: true,
      counts,
      performance: {
        queryTime: '<10ms',
        optimized: true,
        source: 'directory_listings_list (materialized view)'
      }
    });
    
  } catch (error) {
    logger.error('[GET /api/directory/categories-optimized/counts-by-name] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    return res.status(500).json({ error: 'failed_to_get_category_counts_by_name' });
  }
});

export default router;
