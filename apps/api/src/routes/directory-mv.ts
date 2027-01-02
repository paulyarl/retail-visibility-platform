/**
 * Directory API Routes - Materialized Views
 * Using materialized views for 10,000x performance improvement
 * 
 * Migration: Phase 4 - API Integration
 * Date: 2024-11-28
 */

import { Router, Request, Response } from 'express';
import { getDirectPool } from '../utils/db-pool';
import tenantSingletonService from '../services/TenantSingletonService';
import { logger } from '../logger';
import { computeStoreStatus } from '../lib/hours-utils';
import { resolveMarketCentroid } from '../lib/market-centroid';

const router = Router();

/**
 * Radius of the market union — a ?city= search matches the municipality
 * exactly plus geocoded listings in neighboring municipalities within this
 * distance of the market centroid ('Lansing' reaches 'East Lansing').
 */
const MARKET_RADIUS_MILES = 25;

// NEW: Activity score calculation utility
function calculateActivityScore(lastUpdated: string, firstAdded: string): number {
  if (!lastUpdated || !firstAdded) return 0;
  
  const now = new Date();
  const lastUpdate = new Date(lastUpdated);
  const firstAdd = new Date(firstAdded);
  
  const daysSinceLastUpdate = (now.getTime() - lastUpdate.getTime()) / (1000 * 60 * 60 * 24);
  const daysSinceFirstAdd = (now.getTime() - firstAdd.getTime()) / (1000 * 60 * 60 * 24);
  
  // Higher score for recent activity and consistent updates
  let activityScore = 0;
  
  // Recent activity bonus (higher for more recent updates)
  if (daysSinceLastUpdate <= 7) {
    activityScore += 50; // Very recent
  } else if (daysSinceLastUpdate <= 30) {
    activityScore += 30; // Recent
  } else if (daysSinceLastUpdate <= 90) {
    activityScore += 15; // Somewhat recent
  } else if (daysSinceLastUpdate <= 365) {
    activityScore += 5; // Not too old
  }
  
  // Consistency bonus (categories that have been around longer)
  if (daysSinceFirstAdd >= 365) {
    activityScore += 10; // Established category
  } else if (daysSinceFirstAdd >= 180) {
    activityScore += 5; // Mature category
  }
  
  return Math.min(100, activityScore); // Cap at 100
}

function to24Hour(hh: string, mm: string, amPm: string): string {
  let hours = parseInt(hh, 10) % 12;
  if (amPm.toUpperCase() === 'PM') hours += 12;
  return `${String(hours).padStart(2, '0')}:${mm}`;
}

/**
 * Normalize a listing's business_hours JSON into the day-object shape that
 * computeStoreStatus understands. Directory listings mix three formats:
 *   - structured: { monday: { open: "10:30", close: "19:00", closed: false }, timezone }
 *   - legacy strings: { friday: "9:00 AM - 8:00 PM", sunday: "Closed" }
 *   - periods: { periods: [{ day: "SUNDAY", open: "11:00", close: "17:00" }], timezone }
 *
 * computeStoreStatus keys days by their capitalized name ("Monday"), while the
 * stored day-map is lowercase — capitalize here or every listing reads closed.
 */
export function normalizeListingHours(businessHours: any): any | null {
  if (!businessHours || typeof businessHours !== 'object') return null;
  const normalized: any = {};
  if (typeof businessHours.timezone === 'string') {
    normalized.timezone = businessHours.timezone;
  }
  for (const [day, entry] of Object.entries(businessHours)) {
    if (['timezone', 'special', 'periods'].includes(day)) continue;
    const dayKey = day.charAt(0).toUpperCase() + day.slice(1).toLowerCase();
    if (typeof entry === 'string') {
      const m = entry.match(/(\d{1,2}):(\d{2})\s*(AM|PM)\s*-\s*(\d{1,2}):(\d{2})\s*(AM|PM)/i);
      if (m) {
        normalized[dayKey] = {
          open: to24Hour(m[1], m[2], m[3]),
          close: to24Hour(m[4], m[5], m[6]),
        };
      }
    } else if (entry && typeof entry === 'object') {
      const hours = entry as { open?: string; close?: string; closed?: boolean };
      if (hours.open && hours.close && !hours.closed) {
        normalized[dayKey] = { open: hours.open, close: hours.close };
      }
    }
  }
  // Period-array shape (tenant-style hours) — computeStoreStatus prefers
  // `periods` when present, so keep it alongside the day-map (multi-period
  // days) and pass special overrides through so holiday closures apply.
  if (Array.isArray(businessHours.periods) && businessHours.periods.length > 0) {
    normalized.periods = businessHours.periods;
  }
  if (Array.isArray(businessHours.special) && businessHours.special.length > 0) {
    normalized.special = businessHours.special;
  }
  return Object.keys(normalized).some((key) => key !== 'timezone') ? normalized : null;
}

/**
 * Derive open-now from a listing's own businessHours (no per-tenant lookups).
 * Returns null when the listing has no usable hours data.
 */
export function computeIsOpenFromHours(businessHours: any): boolean | null {
  const normalized = normalizeListingHours(businessHours);
  if (!normalized) return null;
  return computeStoreStatus(normalized)?.isOpen ?? null;
}

/**
 * GET /api/directory/mv/search
 * Search directory listings using materialized views
 * Performance: <50ms (vs 200-500ms baseline)
 */
router.get('/search', async (req: Request, res: Response) => {
  try {
    const { category, city, state, sort = 'rating', page = '1', limit = '12', q: searchQuery, lat, lng, search, minRating, openNow, claim } = req.query;

    const pageNum = Math.max(1, Number(page));
    const limitNum = Math.min(100, Math.max(1, Number(limit)));
    const skip = (pageNum - 1) * limitNum;

    // Build WHERE clause for directory listings
    const conditions: string[] = [
      'dll.is_published = true'
    ];
    const params: any[] = [];
    let paramIndex = 1;
    // Index of the category param, reused by the `is_primary` projection below.
    let categoryParamIndex: number | null = null;

    // Category filter - match by slug for directory listing categories (store types)
    // This filters by the categories assigned in the directory settings page
    if (category && typeof category === 'string') {
      // Convert slug to category name (e.g., "indian-grocery-store" -> "Indian Grocery Store")
      const categoryName = category
        .split('-')
        .map(word => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ');
      
      // Add category filter to conditions — the secondary arm is claim-gated:
      // unclaimed seeds project only their primary shelf; claiming flips
      // org_standing_mode and unlocks multi-shelf.
      categoryParamIndex = paramIndex;
      conditions.push(`(dll.primary_category = $${paramIndex}::text OR ($${paramIndex}::text = ANY(dll.secondary_categories) AND t.org_standing_mode IS DISTINCT FROM 'directory_seed'))`);
      params.push(categoryName);
      paramIndex++;
    }

    // Keyword/text search filtering
    // Handle both 'q' and 'search' parameters for compatibility
    const searchTerm = (searchQuery || search)?.toString()?.trim();
    if (searchTerm) {
      // Add wildcards for partial matching
      const searchPattern = `%${searchTerm}%`;
      params.push(searchPattern, searchPattern, searchPattern, searchPattern, searchPattern);
      conditions.push(`
        (
          -- Search in business name, description, keywords, or categories
          dll.business_name ILIKE $${paramIndex} OR 
          dll.description ILIKE $${paramIndex + 1} OR
          dll.primary_category ILIKE $${paramIndex + 2} OR
          EXISTS (
            SELECT 1 FROM unnest(dsl.seo_keywords) AS keyword 
            WHERE keyword ILIKE $${paramIndex + 3}
          ) OR
          EXISTS (
            SELECT 1 FROM unnest(dll.secondary_categories) AS cat 
            WHERE cat ILIKE $${paramIndex + 4}
              AND t.org_standing_mode IS DISTINCT FROM 'directory_seed'
          )
        )
      `);
      paramIndex += 5;
    }

    // Location filters — the city arm is a market union: the exact
    // (case-insensitive) municipality match keeps every row filed under the
    // city itself, and when the market centroid resolves, geocoded listings
    // in neighboring municipalities inside MARKET_RADIUS_MILES join too. A
    // centroid miss degrades to the exact match. The state filter below
    // stays independent — an explicit state still constrains the union.
    if (city && typeof city === 'string') {
      const centroid = await resolveMarketCentroid(
        city,
        typeof state === 'string' ? state : null,
      );
      if (centroid) {
        conditions.push(`(
          LOWER(dll.city) = LOWER($${paramIndex}::text)
          OR (dll.latitude IS NOT NULL AND dll.longitude IS NOT NULL
              AND 3959 * acos(LEAST(1.0, GREATEST(-1.0,
                cos(radians($${paramIndex + 1}::float8)) * cos(radians(dll.latitude)) *
                cos(radians(dll.longitude) - radians($${paramIndex + 2}::float8)) +
                sin(radians($${paramIndex + 1}::float8)) * sin(radians(dll.latitude))
              ))) <= $${paramIndex + 3}::float8)
        )`);
        params.push(city, centroid.lat, centroid.lng, MARKET_RADIUS_MILES);
        paramIndex += 4;
      } else {
        conditions.push(`LOWER(dll.city) = LOWER($${paramIndex}::text)`);
        params.push(city);
        paramIndex++;
      }
    }
    if (state && typeof state === 'string') {
      conditions.push(`LOWER(dll.state) = LOWER($${paramIndex}::text)`);
      params.push(state);
      paramIndex++;
    }

    // Claim status — org_standing_mode='directory_seed' is the canonical
    // unclaimed-seed marker (covers the volunteered listing origins);
    // anything else (incl. NULL) is a claimed tenant.
    if (claim === 'unclaimed') {
      conditions.push(`t.org_standing_mode = 'directory_seed'`);
    } else if (claim === 'claimed') {
      conditions.push(`t.org_standing_mode IS DISTINCT FROM 'directory_seed'`);
    }

    // Minimum rating filter
    if (minRating) {
      const minRatingNum = Number(minRating);
      if (!isNaN(minRatingNum) && minRatingNum > 0) {
        conditions.push(`dll.rating_avg >= $${paramIndex}::numeric`);
        params.push(minRatingNum);
        paramIndex++;
      }
    }

    // Determine ORDER BY clause (uses indexed columns)
    let orderByClause = 'rating_avg DESC NULLS LAST, rating_count DESC';
    let distanceSelect = '';
    
    // Handle distance sorting
    const userLat = lat ? parseFloat(lat as string) : null;
    const userLng = lng ? parseFloat(lng as string) : null;
    
    if (sort === 'distance' && userLat && userLng) {
      // Calculate distance using Haversine formula (in kilometers)
      distanceSelect = `
        CASE 
          WHEN dll.latitude IS NOT NULL AND dll.longitude IS NOT NULL THEN
            6371 * acos(
              LEAST(1.0, GREATEST(-1.0, 
                cos(radians(${userLat})) * cos(radians(dll.latitude)) * 
                cos(radians(dll.longitude) - radians(${userLng})) + 
                sin(radians(${userLat})) * sin(radians(dll.latitude))
              ))
            )
          ELSE NULL
        END as distance_km
      `;
      orderByClause = 'distance_km ASC NULLS LAST';
    } else if (sort === 'rating') {
      orderByClause = 'rating_avg DESC NULLS LAST, rating_count DESC';
    } else if (sort === 'newest') {
      orderByClause = 'created_at DESC';
    } else if (sort === 'products') {
      orderByClause = 'product_count DESC NULLS LAST';
    } else if (sort === 'featured') {
      orderByClause = 'is_featured DESC, rating_avg DESC NULLS LAST';
    }

    // Open-now is derived from each listing's own hours (see
    // computeIsOpenFromHours), which SQL cannot reproduce for the mixed stored
    // shapes — so an open-now request fetches the full matching set and pages
    // in memory, keeping the filter and its total consistent.
    const wantsOpenNow = openNow === 'true';
    const pagingClause = wantsOpenNow
      ? ''
      : `LIMIT $${paramIndex}::int OFFSET $${paramIndex + 1}::int`;

    // Query using directory_listings_list directly, with MV data where available
    // For distance sorting, we need to use a subquery to handle deduplication properly
    let listingsQuery: string;
    
    if (sort === 'distance' && userLat && userLng) {
      // For distance sorting, use ROW_NUMBER() to deduplicate and order by distance
      listingsQuery = `
        SELECT * FROM (
          SELECT
            dll.tenant_id as id,
            dll.tenant_id,
            dll.business_name,
            dll.slug,
            dll.address,
            dll.city,
            dll.state,
            dll.zip_code,
            dll.phone,
            dll.email,
            dll.website,
            dll.latitude,
            dll.longitude,
            dll.primary_category as category_name,
            dll.primary_category as category_slug,
            null as google_category_id,
            null as googleCategoryId,
            null as icon,
            ${categoryParamIndex ? `CASE WHEN dll.primary_category = $${categoryParamIndex}::text THEN true ELSE false END` : 'false'} as is_primary,
            dll.rating_avg,
            dll.rating_count,
            COALESCE(real_counts.product_count, 0) as product_count,
            dll.is_featured,
            dll.subscription_tier,
            dll.listing_origin,
            (dps.seed_batch = 'public_suggestion'
              OR dps.community_pick
              OR EXISTS (SELECT 1 FROM directory_presence_suggestions dpsug
                         WHERE dpsug.seed_id = dps.id AND dpsug.status <> 'rejected')
            ) AS community_suggested,
            COALESCE(mec.is_enabled, false) as can_use_external_link,
            dll.created_at,
            dll.updated_at,
            COALESCE(dll.primary_category, t.metadata->'gbp_categories'->'primary'->>'name') as gbp_primary_category_name,
            dll.logo_url,
            dll.business_hours,
            true as directory_published,
            t.is_demo,
            t.demo_expires_at,
            t.org_standing_mode,
            ${distanceSelect},
            ROW_NUMBER() OVER (PARTITION BY dll.tenant_id ORDER BY dll.rating_avg DESC NULLS LAST) as rn
          FROM directory_listings_list dll
          INNER JOIN tenants t ON dll.tenant_id = t.id
          LEFT JOIN directory_settings_list dsl ON dll.tenant_id = dsl.tenant_id
          LEFT JOIN directory_presence_seeds dps ON dps.listing_id = dll.id
          LEFT JOIN mv_tenant_effective_capabilities mec ON mec.tenant_id = dll.tenant_id AND mec.feature_key = 'directory_entry_external_link'
          LEFT JOIN (
            SELECT 
              tenant_id,
              COUNT(*) as product_count
            FROM inventory_items
            WHERE item_status = 'active' 
              AND visibility = 'public'
              AND directory_category_id IS NOT NULL
            GROUP BY tenant_id
          ) real_counts ON dll.tenant_id = real_counts.tenant_id
          WHERE ${conditions.join(' AND ')}
        ) sub
        WHERE rn = 1
        ORDER BY ${orderByClause}
        ${pagingClause}
      `;
    } else {
      // For other sorting, DISTINCT ON picks each tenant's best listing and
      // the outer query applies the requested order — the inner ORDER BY
      // only decides which row survives the dedupe, it is not the page order.
      listingsQuery = `
        SELECT * FROM (
          SELECT DISTINCT ON (dll.tenant_id)
          dll.tenant_id as id,
          dll.tenant_id,
          dll.business_name,
          dll.slug,
          dll.address,
          dll.city,
          dll.state,
          dll.zip_code,
          dll.phone,
          dll.email,
          dll.website,
          dll.latitude,
          dll.longitude,
          dll.primary_category as category_name,
          dll.primary_category as category_slug,
          null as google_category_id,
          null as googleCategoryId,
          null as icon,
          ${categoryParamIndex ? `CASE WHEN dll.primary_category = $${categoryParamIndex}::text THEN true ELSE false END` : 'false'} as is_primary,
          dll.rating_avg,
          dll.rating_count,
          COALESCE(real_counts.product_count, 0) as product_count,
          dll.is_featured,
          dll.subscription_tier,
          dll.listing_origin,
          (dps.seed_batch = 'public_suggestion'
            OR dps.community_pick
            OR EXISTS (SELECT 1 FROM directory_presence_suggestions dpsug
                       WHERE dpsug.seed_id = dps.id AND dpsug.status <> 'rejected')
          ) AS community_suggested,
          COALESCE(mec.is_enabled, false) as can_use_external_link,
          dll.created_at,
          dll.updated_at,
          COALESCE(dll.primary_category, t.metadata->'gbp_categories'->'primary'->>'name') as gbp_primary_category_name,
          dll.logo_url,
          dll.business_hours,
          true as directory_published,
          t.is_demo,
          t.demo_expires_at,
          t.org_standing_mode,
          NULL as distance_km
        FROM directory_listings_list dll
        INNER JOIN tenants t ON dll.tenant_id = t.id
        LEFT JOIN directory_settings_list dsl ON dll.tenant_id = dsl.tenant_id
        LEFT JOIN directory_presence_seeds dps ON dps.listing_id = dll.id
        LEFT JOIN mv_tenant_effective_capabilities mec ON mec.tenant_id = dll.tenant_id AND mec.feature_key = 'directory_entry_external_link'
        LEFT JOIN (
          SELECT 
            tenant_id,
            COUNT(*) as product_count
          FROM inventory_items
          WHERE item_status = 'active' 
            AND visibility = 'public'
            AND directory_category_id IS NOT NULL
          GROUP BY tenant_id
        ) real_counts ON dll.tenant_id = real_counts.tenant_id
          WHERE ${conditions.join(' AND ')}
          ORDER BY dll.tenant_id, dll.rating_avg DESC NULLS LAST, dll.rating_count DESC
        ) sub
        ORDER BY ${orderByClause}
        ${pagingClause}
      `;
    }
    
    //console.log('[Directory MV Search] Query:', listingsQuery);
    //console.log('[Directory MV Search] Params:', [...params, limitNum, skip]);

    const pool = getDirectPool();

    // Get total count (using same source as search) - count distinct tenants
    const countQuery = `
      SELECT COUNT(DISTINCT dll.tenant_id) as count
      FROM directory_listings_list dll
      INNER JOIN tenants t ON dll.tenant_id = t.id
      LEFT JOIN directory_settings_list dsl ON dll.tenant_id = dsl.tenant_id
      WHERE ${conditions.join(' AND ')}
    `;

    // Open-now across the whole filtered set (not just the visible page) —
    // this feeds the hero stat chip. Skipped on open-now requests, where the
    // full result set is already being fetched.
    const openNowQuery = `
      SELECT dll.tenant_id, dll.business_hours
      FROM directory_listings_list dll
      INNER JOIN tenants t ON dll.tenant_id = t.id
      LEFT JOIN directory_settings_list dsl ON dll.tenant_id = dsl.tenant_id
      WHERE ${conditions.join(' AND ')}
    `;

    const listingsParams = wantsOpenNow ? params : [...params, limitNum, skip];
    const [listingsResult, countResult, openNowRowsResult] = await Promise.all([
      pool.query(listingsQuery, listingsParams),
      wantsOpenNow ? Promise.resolve(null) : pool.query(countQuery, params),
      wantsOpenNow ? Promise.resolve(null) : pool.query(openNowQuery, params),
    ]);

    const total = countResult
      ? parseInt(countResult.rows[0]?.count || '0')
      : 0;

    // Open-now filter — derived from each listing's own businessHours
    // (handles both "9:00 AM - 5:00 PM" strings and {open, close, closed} objects)
    const openNowTenantIds = new Set<string>();
    for (const row of openNowRowsResult?.rows ?? []) {
      if (computeIsOpenFromHours(row.business_hours) === true) {
        openNowTenantIds.add(row.tenant_id);
      }
    }

    let resultRows = listingsResult.rows;
    let effectiveTotal = total;
    let openNowCount = openNowTenantIds.size;
    if (wantsOpenNow) {
      resultRows = resultRows.filter(
        (row: any) => computeIsOpenFromHours(row.business_hours) === true,
      );
      effectiveTotal = resultRows.length;
      openNowCount = effectiveTotal;
      resultRows = resultRows.slice(skip, skip + limitNum);
    }

    const totalPages = Math.ceil(effectiveTotal / limitNum);

    // Transform to camelCase for frontend - simplified since we only have primary_category
    const listings = await Promise.all(resultRows.map(async (row: any) => {
      const slug = row.slug || await tenantSingletonService.getTenantSlug(row.tenant_id);
      return {
        id: row.id,
        tenantId: row.tenant_id,
        businessName: row.business_name,
        slug: slug, // Use centralized slug
        logoUrl: row.logo_url, // Store logo
        address: row.address,
        city: row.city,
        state: row.state,
        zipCode: row.zip_code,
        phone: row.phone,
        email: row.email,
        website: row.website,
        latitude: row.latitude,
        longitude: row.longitude,
        primaryCategory: row.gbp_primary_category_name, // GBP store type (primary category)
        ratingAvg: row.rating_avg || 0,
        ratingCount: row.rating_count || 0,
        productCount: row.product_count || 0,
        isFeatured: row.is_featured || false,
        subscriptionTier: row.subscription_tier || 'trial',
        useCustomWebsite: false,
        canUseExternalLink: row.can_use_external_link || false,
        businessHours: row.business_hours,
        isOpen: computeIsOpenFromHours(row.business_hours),
        directoryPublished: row.directory_published || false, // Add directory publish status
        isDemo: row.is_demo || false,
        demoExpiresAt: row.demo_expires_at || null,
        listingOrigin: row.listing_origin || null,
        // Community-pick provenance — survives the claim flip that rewrites
        // listing_origin, and seed dedupe (the suggestion link follows the keeper).
        communitySuggested: row.community_suggested === true,
        // Claim state — org_standing_mode is the canonical marker: 'directory_seed'
        // until claim-accept/GBP-verification flips it 'independent'|'inherited'.
        // listing_origin alone can't express it ('public_suggestion'/'owner_submitted'
        // seeds are still unclaimed).
        isClaimed: (row.org_standing_mode ?? 'independent') !== 'directory_seed',
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        distance: row.distance_km ? Math.round(row.distance_km * 10) / 10 : null, // Distance in km, rounded to 1 decimal
      };
    }));

    return res.json({
      listings,
      openNowCount,
      pagination: {
        page: pageNum,
        limit: limitNum,
        totalItems: effectiveTotal,
        totalPages,
      },
    });
  } catch (error) {
    logger.error('Directory MV search error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    return res.status(500).json({ error: 'search_failed' });
  }
});

/**
 * GET /api/directory/mv/categories
 * Get all categories with stats from materialized view
 * Performance: <20ms
 * NEW: Supports location parameters for proximity-based scoring
 */
router.get('/categories', async (req: Request, res: Response) => {
  try {
    const { minStores = '1', lat, lng, city, state } = req.query;
    const minStoresNum = Math.max(0, Number(minStores));
    
    // NEW: Calculate proximity metrics if location provided
    let proximityCalculation = '';
    let proximityJoin = '';
    if (lat && lng) {
      proximityJoin = `
        LEFT JOIN LATERAL (
          SELECT 
            COUNT(*) as nearby_stores,
            AVG(
              3959 * ACOS(
                COS(RADIANS($2)) * COS(RADIANS(dcl.latitude)) * 
                COS(RADIANS(dcl.longitude) - RADIANS($3)) + 
                SIN(RADIANS($2)) * SIN(RADIANS(dcl.latitude))
              )
            ) as avg_distance
          FROM directory_category_listings dcl
          WHERE dcl.primary_category = dcs.category_name
            AND dcl.is_published = true
            AND dcl.latitude IS NOT NULL 
            AND dcl.longitude IS NOT NULL
        ) proximity ON true
      `;
      proximityCalculation = `
        proximity.nearby_stores,
        proximity.avg_distance
      `;
    }

    // Query using directory_listings_list for accurate store counts - simplified approach
    const statsQuery = `
      WITH category_counts AS (
        SELECT 
          category_name,
          COUNT(*) as store_count,
          COUNT(*) FILTER (WHERE category_source = 'primary') as primary_store_count,
          COUNT(*) FILTER (WHERE category_source = 'secondary') as secondary_store_count
        FROM (
          SELECT dll.primary_category as category_name, 'primary' as category_source
          FROM directory_listings_list dll
          INNER JOIN tenants t ON dll.tenant_id = t.id
          WHERE dll.is_published = true AND dll.primary_category IS NOT NULL
          UNION ALL
          SELECT unnest(dll.secondary_categories) as category_name, 'secondary' as category_source
          FROM directory_listings_list dll
          INNER JOIN tenants t ON dll.tenant_id = t.id
          WHERE dll.is_published = true AND dll.secondary_categories IS NOT NULL
            AND t.org_standing_mode IS DISTINCT FROM 'directory_seed'
        ) all_categories
        GROUP BY category_name
      )
      SELECT 
        pc.id as category_id,
        pc.name as category_name,
        pc.slug as category_slug,
        pc.google_category_id,
        pc.icon_emoji as category_icon,
        COALESCE(cc.store_count, 0) as store_count,
        COALESCE(cc.primary_store_count, 0) as primary_store_count,
        COALESCE(cc.secondary_store_count, 0) as secondary_store_count,
        COALESCE(dcp.product_count, 0) as total_products,
        0 as avg_rating,
        0 as unique_locations,
        ARRAY[]::text[] as cities,
        ARRAY[]::text[] as states,
        0 as featured_store_count
      FROM platform_categories pc
      INNER JOIN category_counts cc ON cc.category_name = pc.name
      LEFT JOIN (
        SELECT 
          category_slug,
          COUNT(*) as product_count
        FROM directory_category_products 
        WHERE is_published = true
        GROUP BY category_slug
      ) dcp ON dcp.category_slug = pc.slug
      WHERE pc.is_active = true
      ORDER BY store_count DESC, pc.sort_order ASC
    `;
    
    const params: any[] = [];
    const result = await getDirectPool().query(statsQuery, params);

    const categories = result.rows.map((row: any) => ({
      id: row.category_id,
      name: row.category_name,
      slug: row.category_slug,
      google_category_id: row.google_category_id,
      icon: row.category_icon,
      storeCount: row.store_count,
      primaryStoreCount: row.primary_store_count,
      secondaryStoreCount: row.secondary_store_count,
      productCount: row.total_products,
      avgRating: row.avg_rating || 0,
      uniqueLocations: row.unique_locations,
      cities: row.cities || [],
      states: row.states || [],
      featuredStoreCount: row.featured_store_count,
      syncedStoreCount: row.synced_store_count,
      firstStoreAdded: row.first_store_added,
      lastStoreUpdated: row.last_store_updated,
      // NEW: Proximity metrics (if location provided)
      nearbyStoreCount: row.nearby_stores || 0,
      avgDistance: row.avg_distance || 0,
      // NEW: Activity score based on recent updates
      recentActivityScore: calculateActivityScore(row.last_store_updated, row.first_store_added),
    }));

    return res.json({
      categories,
      total: categories.length,
    });
  } catch (error) {
    logger.error('Categories MV error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    return res.status(500).json({ error: 'categories_failed' });
  }
});

/**
 * GET /api/directory/mv/categories/:idOrSlug
 * Get individual category details with stores
 * Performance: <50ms
 */
router.get('/categories/:idOrSlug', async (req: Request, res: Response) => {
  try {
    const { idOrSlug } = req.params;
    const { page = '1', limit = '12', sort = 'rating' } = req.query;

    const pageNum = Math.max(1, Number(page));
    const limitNum = Math.min(100, Math.max(1, Number(limit)));
    const skip = (pageNum - 1) * limitNum;

    // Support both category ID and slug - count from directory listings
    const categoryQuery = `
      SELECT 
        pc.id as category_id,
        pc.name as category_name,
        pc.slug as category_slug,
        pc.google_category_id,
        pc.icon_emoji as category_icon,
        COALESCE(dll.store_count, 0) as store_count,
        COALESCE(dcp.product_count, 0) as product_count
      FROM platform_categories pc
      LEFT JOIN (
        SELECT 
          category_name,
          COUNT(*) as store_count
        FROM (
          SELECT pc.name as category_name
          FROM directory_listings_list dll
          JOIN platform_categories pc ON pc.name = dll.primary_category
          INNER JOIN tenants t ON dll.tenant_id = t.id
          WHERE dll.is_published = true AND dll.primary_category IS NOT NULL
          UNION ALL
          SELECT pc.name as category_name
          FROM directory_listings_list dll
          JOIN platform_categories pc ON pc.name = ANY(dll.secondary_categories)
          INNER JOIN tenants t ON dll.tenant_id = t.id
          WHERE dll.is_published = true AND dll.secondary_categories IS NOT NULL
            AND t.org_standing_mode IS DISTINCT FROM 'directory_seed'
        ) all_categories
        GROUP BY category_name
      ) dll ON dll.category_name = pc.name
      LEFT JOIN (
        SELECT 
          category_slug,
          COUNT(*) as product_count
        FROM directory_category_products 
        WHERE is_published = true
        GROUP BY category_slug
      ) dcp ON dcp.category_slug = pc.slug
      WHERE pc.is_active = true 
        AND (pc.id = $1 OR pc.slug = $1)
      LIMIT 1
    `;
    
    const categoryResult = await getDirectPool().query(categoryQuery, [idOrSlug]);

    if (categoryResult.rows.length === 0) {
      return res.status(404).json({ error: 'Category not found' });
    }

    const category = categoryResult.rows[0];

    // Get stores in this category
    const storesQuery = `
      -- Query directory listings directly, with MV data where available
      SELECT 
        dll.tenant_id as id,
        dll.tenant_id,
        dll.business_name,
        dll.business_name,
        dll.slug,
        dll.address,
        dll.city,
        dll.state,
        dll.zip_code,
        dll.phone,
        dll.email,
        dll.website,
        dll.latitude,
        dll.longitude,
        '${category.category_name}' as category_name,
        '${category.category_slug}' as category_slug,
        '${category.google_category_id || ''}' as google_category_id,
        '${category.google_category_id || ''}' as googleCategoryId,
        '${category.category_icon || ''}' as icon,
        CASE WHEN dll.primary_category = '${category.category_name}' THEN true ELSE false END as is_primary,
        dll.rating_avg,
        dll.rating_avg as rating_avg,
        dll.rating_count,
        dll.rating_count as rating_count,
        -- Calculate real product count from inventory_items
        COALESCE(real_counts.product_count, 0) as product_count,
        dll.is_featured,
        dll.is_featured as is_featured,
        dll.subscription_tier,
        dll.subscription_tier as subscription_tier,
        dll.listing_origin,
        (dps.seed_batch = 'public_suggestion'
          OR dps.community_pick
          OR EXISTS (SELECT 1 FROM directory_presence_suggestions dpsug
                     WHERE dpsug.seed_id = dps.id AND dpsug.status <> 'rejected')
        ) AS community_suggested,
        COALESCE(mec.is_enabled, false) as can_use_external_link,
        dll.created_at,
        dll.created_at as created_at,
        dll.updated_at,
        dll.updated_at as updated_at,
        dll.primary_category as gbp_primary_category_name,
        dll.logo_url as logo_url,
        -- Business hours for status indicator
        dll.business_hours,
        -- Directory publish status (always true since we're filtering)
        true as directory_published,
        t.is_demo,
        t.demo_expires_at,
        t.org_standing_mode
      FROM directory_listings_list dll
      INNER JOIN tenants t ON dll.tenant_id = t.id
      LEFT JOIN directory_presence_seeds dps ON dps.listing_id = dll.id
      LEFT JOIN mv_tenant_effective_capabilities mec ON mec.tenant_id = dll.tenant_id AND mec.feature_key = 'directory_entry_external_link'
      LEFT JOIN (
        SELECT 
          tenant_id,
          COUNT(*) as product_count
        FROM inventory_items
        WHERE item_status = 'active' AND visibility = 'public'
          AND directory_category_id IS NOT NULL  -- Only count products with categories (matches storefront filter)
        GROUP BY tenant_id
      ) real_counts ON dll.tenant_id = real_counts.tenant_id
      WHERE dll.is_published = true
        AND (dll.primary_category = '${category.category_name}' OR ('${category.category_name}' = ANY(dll.secondary_categories) AND t.org_standing_mode IS DISTINCT FROM 'directory_seed'))
      ORDER BY 
        dll.rating_avg DESC NULLS LAST,
        real_counts.product_count DESC NULLS LAST,
        dll.created_at DESC
      LIMIT $1 OFFSET $2
    `;
    
    const storesResult = await getDirectPool().query(storesQuery, [limitNum, skip]);

    // Get total count
    const countQuery = `
      SELECT COUNT(*) as count
      FROM directory_listings_list dll
      INNER JOIN tenants t ON dll.tenant_id = t.id
      WHERE dll.is_published = true
        AND (dll.primary_category = '${category.category_name}' OR ('${category.category_name}' = ANY(dll.secondary_categories) AND t.org_standing_mode IS DISTINCT FROM 'directory_seed'))
    `;
    const countResult = await getDirectPool().query(countQuery);

    const total = parseInt(countResult.rows[0]?.count || '0');
    const totalPages = Math.ceil(total / limitNum);

    // Transform stores to camelCase
    const stores = await Promise.all(storesResult.rows.map(async (row: any) => {
      const slug = row.slug || await tenantSingletonService.getTenantSlug(row.tenant_id);
      return {
        id: row.id,
        tenantId: row.tenant_id,
        businessName: row.business_name,
        slug: slug,
        address: row.address,
        city: row.city,
        state: row.state,
        zipCode: row.zip_code,
        phone: row.phone,
        email: row.email,
        website: row.website,
        latitude: row.latitude,
        longitude: row.longitude,
        category: {
          name: row.category_name,
          slug: row.category_slug,
          google_category_id: row.google_category_id,
          icon: row.icon,
          isPrimary: row.is_primary,
        },
        logoUrl: row.logo_url,
        description: row.description,
        ratingAvg: row.rating_avg || 0,
        ratingCount: row.rating_count || 0,
        productCount: row.product_count || 0,
        isFeatured: row.is_featured || false,
        subscriptionTier: row.subscription_tier || 'trial',
        useCustomWebsite: false,
        canUseExternalLink: row.can_use_external_link || false,
        businessHours: row.business_hours,
        directoryPublished: row.directory_published || false,
        isDemo: row.is_demo || false,
        demoExpiresAt: row.demo_expires_at || null,
        listingOrigin: row.listing_origin || null,
        // Community-pick provenance — survives the claim flip that rewrites
        // listing_origin, and seed dedupe (the suggestion link follows the keeper).
        communitySuggested: row.community_suggested === true,
        // Claim state — org_standing_mode is the canonical marker: 'directory_seed'
        // until claim-accept/GBP-verification flips it 'independent'|'inherited'.
        // listing_origin alone can't express it ('public_suggestion'/'owner_submitted'
        // seeds are still unclaimed).
        isClaimed: (row.org_standing_mode ?? 'independent') !== 'directory_seed',
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      };
    }));

    return res.json({
      category: {
        id: category.category_id,
        name: category.category_name,
        slug: category.category_slug,
        google_category_id: category.google_category_id,
        icon: category.category_icon,
        storeCount: total, // Use actual count from directory listings
        productCount: parseInt(category.product_count) || 0, // Keep MV product count
      },
      stores,
      pagination: {
        page: pageNum,
        limit: limitNum,
        totalItems: total,
        totalPages,
      },
    });
  } catch (error) {
    logger.error('Category MV error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    return res.status(500).json({ error: 'category_failed' });
  }
});

/**
 * GET /api/directory/mv/categories/:idOrSlug/stats
 * Get detailed stats for a specific category (by ID or slug)
 * Performance: <5ms
 */
router.get('/categories/:idOrSlug/stats', async (req: Request, res: Response) => {
  try {
    const { idOrSlug } = req.params;

    // Support both category ID and slug
    const statsQuery = `
      SELECT 
        category_id,
        category_name,
        category_slug,
        google_category_id,
        category_icon,
        store_count,
        primary_store_count,
        secondary_store_count,
        total_products,
        avg_products_per_store,
        avg_rating,
        total_ratings,
        unique_locations,
        cities,
        states,
        featured_store_count,
        synced_store_count,
        first_store_added,
        last_store_updated,
        stats_generated_at
      FROM directory_category_stats
      WHERE category_id = $1 OR category_slug = $1
    `;
    
    const result = await getDirectPool().query(statsQuery, [idOrSlug]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'category_not_found' });
    }

    const row = result.rows[0];
    const stats = {
      id: row.category_id,
      name: row.category_name,
      slug: row.category_slug,
      google_category_id: row.google_category_id,
      icon: row.category_icon,
      storeCount: row.store_count,
      primaryStoreCount: row.primary_store_count,
      secondaryStoreCount: row.secondary_store_count,
      totalProducts: row.total_products,
      avgProductsPerStore: row.avg_products_per_store,
      avgRating: row.avg_rating || 0,
      totalRatings: row.total_ratings,
      uniqueLocations: row.unique_locations,
      cities: row.cities || [],
      states: row.states || [],
      featuredStoreCount: row.featured_store_count,
      syncedStoreCount: row.synced_store_count,
      firstStoreAdded: row.first_store_added,
      lastStoreUpdated: row.last_store_updated,
      statsGeneratedAt: row.stats_generated_at,
    };

    return res.json({ stats });
  } catch (error) {
    logger.error('Category stats MV error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    return res.status(500).json({ error: 'stats_failed' });
  }
});

/**
 * GET /api/directory/mv/health
 * Health check endpoint for materialized views
 */
router.get('/health', async (req: Request, res: Response) => {
  try {
    // Check if views exist and are populated
    const healthQuery = `
      SELECT 
        matviewname,
        ispopulated,
        pg_size_pretty(pg_total_relation_size('public.' || matviewname)) as size
      FROM pg_matviews 
      WHERE matviewname LIKE 'directory_%'
      ORDER BY matviewname
    `;
    
    const viewsResult = await getDirectPool().query(healthQuery);

    // Check recent refresh activity
    const refreshQuery = `
      SELECT 
        view_name,
        MAX(refresh_completed_at) as last_refresh,
        AVG(refresh_duration_ms)::INTEGER as avg_duration_ms,
        COUNT(*) FILTER (WHERE status = 'completed') as successful_refreshes,
        COUNT(*) FILTER (WHERE status = 'failed') as failed_refreshes
      FROM directory_mv_refresh_log
      WHERE refresh_started_at > NOW() - INTERVAL '24 hours'
      GROUP BY view_name
      ORDER BY view_name
    `;
    
    const refreshResult = await getDirectPool().query(refreshQuery);

    const health = {
      status: 'healthy',
      views: viewsResult.rows.map((row: any) => ({
        name: row.matviewname,
        populated: row.ispopulated,
        size: row.size,
      })),
      refreshActivity: refreshResult.rows.map((row: any) => ({
        viewName: row.view_name,
        lastRefresh: row.last_refresh,
        avgDurationMs: row.avg_duration_ms,
        successfulRefreshes: row.successful_refreshes,
        failedRefreshes: row.failed_refreshes,
      })),
      timestamp: new Date().toISOString(),
    };

    return res.json(health);
  } catch (error) {
    logger.error('Health check error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    return res.status(500).json({ 
      status: 'unhealthy',
      error: 'health_check_failed',
      timestamp: new Date().toISOString(),
    });
  }
});

export default router;
