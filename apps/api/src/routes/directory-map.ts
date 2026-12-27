/**
 * Directory Map Data Endpoint
 * 
 * Unified endpoint for fetching store locations for map display
 * Uses directory_settings_list which has reliable coordinate data
 */

import { Router, Request, Response } from 'express';
import { getDirectPool } from '../utils/db-pool';
import { logger } from '../logger';

const router = Router();

export interface DirectoryMapQueryInput {
  category?: string;
  storeType?: string;
  city?: string;
  state?: string;
  q?: string;
  includeProducts?: boolean;
  limit?: number;
}

export function buildDirectoryMapQuery(input: DirectoryMapQueryInput): {
  sql: string;
  params: any[];
} {
  const {
    category,
    storeType,
    city,
    state,
    q: searchQuery,
    includeProducts = true,
    limit = 100,
  } = input;

  const conditions: string[] = [];
  const params: any[] = [];
  let paramIndex = 1;

  // Filter by category (primary or claimed-listing secondary; seed secondaries are staged until claim)
  if (category) {
    conditions.push(`(dll.primary_category = $${paramIndex} OR ($${paramIndex} = ANY(dll.secondary_categories) AND t.org_standing_mode IS DISTINCT FROM 'directory_seed'))`);
    params.push(category);
    paramIndex++;
  }

  // Filter by store type - need to map slug to actual category
  if (storeType && !category) {
    const storeTypeToCategory: Record<string, string> = {
      'specialty-food-store': 'Indian Grocery Store',
    };

    const actualCategory = storeTypeToCategory[storeType] || storeType;
    conditions.push(`(dll.primary_category = $${paramIndex} OR ($${paramIndex} = ANY(dll.secondary_categories) AND t.org_standing_mode IS DISTINCT FROM 'directory_seed'))`);
    params.push(actualCategory);
    paramIndex++;
  }

  // Filter by city
  if (city) {
    conditions.push(`dll.city ILIKE $${paramIndex}`);
    params.push(`%${city}%`);
    paramIndex++;
  }

  // Filter by state
  if (state) {
    conditions.push(`dll.state = $${paramIndex}`);
    params.push(state);
    paramIndex++;
  }

  // Filter by search query (store name, city, or active public product)
  let searchParamRef: string | null = null;
  if (searchQuery && searchQuery.trim()) {
    searchParamRef = `$${paramIndex}`;
    conditions.push(`(
      t.name ILIKE ${searchParamRef}
      OR dll.city ILIKE ${searchParamRef}
      OR EXISTS (
        SELECT 1
        FROM inventory_items ii_match
        WHERE ii_match.tenant_id = dsl.tenant_id
          AND ii_match.item_status = 'active'
          AND ii_match.visibility = 'public'
          AND (
            ii_match.name ILIKE ${searchParamRef}
            OR ii_match.title ILIKE ${searchParamRef}
            OR ii_match.brand ILIKE ${searchParamRef}
            OR COALESCE(ii_match.description, '') ILIKE ${searchParamRef}
          )
      )
    )`);
    params.push(`%${searchQuery.trim()}%`);
    paramIndex++;
  }

  // Product projection follows the store's directory publication status.
  conditions.push('dll.is_published = true');
  conditions.push('dll.latitude IS NOT NULL');
  conditions.push('dll.longitude IS NOT NULL');

  const whereClause = conditions.join(' AND ');
  const clampedLimit = Math.min(Math.max(Number.isFinite(limit) ? limit : 100, 1), 200);

  const productMatchOrder = searchParamRef
    ? `CASE WHEN (ii.name ILIKE ${searchParamRef} OR ii.title ILIKE ${searchParamRef} OR ii.brand ILIKE ${searchParamRef}) THEN 0 ELSE 1 END ASC,`
    : '';

  const productsSelect = includeProducts
    ? `,
        COALESCE(
          (SELECT json_agg(p) FROM (
            SELECT
              ii.id,
              COALESCE(NULLIF(ii.title, ''), ii.name) as name,
              ii.price_cents as "priceCents",
              ii.sale_price_cents as "salePriceCents",
              TRIM(ii.currency) as currency,
              ii.image_url as "imageUrl",
              ii.availability::text as availability,
              (ii.availability::text = 'in_stock' OR ii.stock > 0) as "inStock",
              ii.brand,
              ii.product_slug as "productSlug"
            FROM inventory_items ii
            WHERE ii.tenant_id = dsl.tenant_id
              AND ii.item_status = 'active'
              AND ii.visibility = 'public'
            ORDER BY
              ${productMatchOrder}
              ii.is_featured DESC NULLS LAST,
              (ii.image_url IS NOT NULL) DESC,
              ii.updated_at DESC
            LIMIT 3
          ) p),
          '[]'::json
        ) as "products"`
    : '';

  const sql = `
      SELECT 
        dsl.tenant_id as "tenantId",
        t.name as "businessName",
        dsl.slug,
        dll.address,
        dll.city,
        dll.state,
        dll.zip_code as "zipCode",
        dll.latitude,
        dll.longitude,
        (t.metadata->>'logo_url') as "logoUrl",
        dll.primary_category as "primaryCategory",
        dll.primary_category as "gbpPrimaryCategoryName",
        COALESCE(
          (SELECT COUNT(*) 
           FROM inventory_items 
           WHERE tenant_id = dsl.tenant_id 
             AND item_status = 'active' 
             AND visibility = 'public'
             AND directory_category_id IS NOT NULL),
          0
        ) as "productCount",
        0 as "ratingAvg",
        0 as "ratingCount",
        (dll.is_promoted AND dll.promotion_expires_at IS NOT NULL AND dll.promotion_expires_at > NOW()) as "isPromoted",
        dll.promotion_tier as "promotionTier",
        dll.promotion_expires_at as "promotionExpiresAt"
        ${productsSelect}
      FROM directory_settings_list dsl
      INNER JOIN tenants t ON dsl.tenant_id = t.id
      LEFT JOIN directory_listings_list dll ON dsl.tenant_id = dll.tenant_id
      WHERE ${whereClause}
      LIMIT $${paramIndex}
    `;

  params.push(clampedLimit);
  return { sql, params };
}

/**
 * GET /api/directory/map/locations
 * 
 * Get store locations with coordinates for map display
 * Supports filtering by category, store type, location, and product/store query.
 */
router.get('/map/locations', async (req: Request, res: Response) => {
  try {
    const queryParams = req.query as { 
      category?: string; 
      storeType?: string; 
      city?: string; 
      state?: string; 
      q?: string;
      includeProducts?: string;
      limit?: string;
    };
    const {
      category,
      storeType,
      city,
      state,
      q,
      includeProducts,
      limit = '100',
    } = queryParams;
    
    const pool = getDirectPool();
    const { sql, params } = buildDirectoryMapQuery({
      category,
      storeType,
      city,
      state,
      q,
      includeProducts: includeProducts !== 'false',
      limit: parseInt(limit, 10),
    });

    const result = await pool.query(sql, params);

    res.json({
      success: true,
      data: {
        listings: result.rows,
        count: result.rows.length,
      },
    });
  } catch (error) {
    logger.error('[Directory Map] Error fetching locations:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({
      success: false,
      error: 'Failed to fetch map locations',
    });
  }
});

export type DirectoryProductsSort = 'featured' | 'price_asc' | 'price_desc' | 'newest';

export interface DirectoryProductsQueryInput {
  q?: string;
  category?: string;
  city?: string;
  state?: string;
  inStock?: boolean;
  sort?: DirectoryProductsSort;
  page?: number;
  limit?: number;
}

export function buildDirectoryProductsQuery(input: DirectoryProductsQueryInput): {
  sql: string;
  countSql: string;
  params: any[];
  countParams: any[];
  page: number;
  limit: number;
} {
  const {
    q: searchQuery,
    category,
    city,
    state,
    inStock = false,
    sort = 'featured',
    page: rawPage = 1,
    limit: rawLimit = 24,
  } = input;

  const page = Math.max(Number.isFinite(rawPage) ? Math.floor(rawPage) : 1, 1);
  const limit = Math.min(Math.max(Number.isFinite(rawLimit) ? Math.floor(rawLimit) : 24, 1), 48);
  const offset = (page - 1) * limit;

  const conditions: string[] = [
    "ii.item_status = 'active'",
    "ii.visibility = 'public'",
    'dll.is_published = true',
  ];
  const params: any[] = [];
  let paramIndex = 1;

  if (category) {
    conditions.push(`(dll.primary_category = $${paramIndex} OR ($${paramIndex} = ANY(dll.secondary_categories) AND t.org_standing_mode IS DISTINCT FROM 'directory_seed'))`);
    params.push(category);
    paramIndex++;
  }

  if (city) {
    conditions.push(`dll.city ILIKE $${paramIndex}`);
    params.push(`%${city}%`);
    paramIndex++;
  }

  if (state) {
    conditions.push(`dll.state = $${paramIndex}`);
    params.push(state);
    paramIndex++;
  }

  if (inStock) {
    conditions.push(`(ii.availability::text = 'in_stock' OR ii.stock > 0)`);
  }

  if (searchQuery && searchQuery.trim()) {
    const qRef = `$${paramIndex}`;
    conditions.push(`(
      ii.name ILIKE ${qRef}
      OR ii.title ILIKE ${qRef}
      OR ii.brand ILIKE ${qRef}
      OR COALESCE(ii.description, '') ILIKE ${qRef}
      OR t.name ILIKE ${qRef}
      OR dll.city ILIKE ${qRef}
    )`);
    params.push(`%${searchQuery.trim()}%`);
    paramIndex++;
  }

  const whereClause = conditions.join(' AND ');

  let orderByClause = 'ii.is_featured DESC NULLS LAST, (ii.image_url IS NOT NULL) DESC, ii.updated_at DESC';
  if (sort === 'price_asc') {
    orderByClause = 'COALESCE(NULLIF(ii.sale_price_cents, 0), ii.price_cents) ASC, ii.updated_at DESC';
  } else if (sort === 'price_desc') {
    orderByClause = 'COALESCE(NULLIF(ii.sale_price_cents, 0), ii.price_cents) DESC, ii.updated_at DESC';
  } else if (sort === 'newest') {
    orderByClause = 'ii.created_at DESC, ii.updated_at DESC';
  }

  const fromAndWhere = `
    FROM inventory_items ii
    INNER JOIN directory_settings_list dsl ON ii.tenant_id = dsl.tenant_id
    INNER JOIN tenants t ON ii.tenant_id = t.id
    LEFT JOIN directory_listings_list dll ON ii.tenant_id = dll.tenant_id
    WHERE ${whereClause}
  `;

  const countSql = `SELECT COUNT(*)::int as total ${fromAndWhere}`;
  const countParams = [...params];

  const sql = `
    SELECT
      ii.id,
      COALESCE(NULLIF(ii.title, ''), ii.name) as name,
      ii.brand,
      ii.description,
      ii.price_cents as "priceCents",
      ii.sale_price_cents as "salePriceCents",
      TRIM(ii.currency) as currency,
      ii.image_url as "imageUrl",
      ii.availability::text as availability,
      (ii.availability::text = 'in_stock' OR ii.stock > 0) as "inStock",
      ii.product_slug as "productSlug",
      dsl.tenant_id as "tenantId",
      t.name as "businessName",
      dsl.slug as "storeSlug",
      dll.city,
      dll.state,
      dll.primary_category as "primaryCategory",
      dll.latitude,
      dll.longitude
    ${fromAndWhere}
    ORDER BY ${orderByClause}
    LIMIT $${paramIndex} OFFSET $${paramIndex + 1}
  `;

  params.push(limit, offset);

  return { sql, countSql, params, countParams, page, limit };
}

/**
 * GET /api/directory/products
 *
 * Central paginated, filterable, searchable public product projections endpoint.
 */
router.get('/products', async (req: Request, res: Response) => {
  try {
    const queryParams = req.query as {
      q?: string;
      category?: string;
      city?: string;
      state?: string;
      inStock?: string;
      sort?: DirectoryProductsSort;
      page?: string;
      limit?: string;
    };

    const {
      q,
      category,
      city,
      state,
      inStock,
      sort = 'featured',
      page = '1',
      limit = '24',
    } = queryParams;

    const validSort: DirectoryProductsSort =
      sort === 'price_asc' || sort === 'price_desc' || sort === 'newest' ? sort : 'featured';

    const pool = getDirectPool();
    const built = buildDirectoryProductsQuery({
      q,
      category,
      city,
      state,
      inStock: inStock === 'true' || inStock === '1',
      sort: validSort,
      page: parseInt(page, 10),
      limit: parseInt(limit, 10),
    });

    const [itemsResult, countResult] = await Promise.all([
      pool.query(built.sql, built.params),
      pool.query(built.countSql, built.countParams),
    ]);

    const totalItems = Number(countResult.rows[0]?.total ?? 0);
    const totalPages = Math.max(1, Math.ceil(totalItems / built.limit));

    res.json({
      success: true,
      data: {
        products: itemsResult.rows,
        pagination: {
          page: built.page,
          limit: built.limit,
          totalItems,
          totalPages,
        },
      },
    });
  } catch (error) {
    logger.error('[Directory Products] Error fetching products:', undefined, {
      error: {
        name: (error as any)?.name || 'Error',
        message: (error as any)?.message || String(error),
        stack: (error as any)?.stack,
      },
    });
    res.status(500).json({
      success: false,
      error: 'Failed to fetch directory products',
    });
  }
});

// ====================
// SHELF BOOST — paid product projection (docs/SHELF_BOOST_SPEC.md)
// ====================

/**
 * Round-robin rotation across merchants so one store cannot flood a shelf.
 * Same fairness primitive as directory-premium-featured's diversifyByMerchant.
 */
function diversifyBoostedByMerchant(products: any[], limit: number): any[] {
  if (!products || products.length === 0) return [];

  const merchantGroups = new Map<string, any[]>();
  products.forEach(product => {
    const merchantId = product.tenantId;
    if (!merchantGroups.has(merchantId)) merchantGroups.set(merchantId, []);
    merchantGroups.get(merchantId)!.push(product);
  });

  const merchantIds = Array.from(merchantGroups.keys());
  for (let i = merchantIds.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [merchantIds[i], merchantIds[j]] = [merchantIds[j], merchantIds[i]];
  }

  const diversified: any[] = [];
  let round = 0;
  let remaining = true;
  while (diversified.length < limit && remaining) {
    remaining = false;
    for (const merchantId of merchantIds) {
      if (diversified.length >= limit) break;
      const pool = merchantGroups.get(merchantId)!;
      if (round < pool.length) {
        diversified.push(pool[round]);
        remaining = true;
      }
    }
    round++;
  }
  return diversified.slice(0, limit);
}

/**
 * GET /api/directory/products/boosted
 *
 * Active shelf_boost placements projected onto public shelf surfaces.
 * Scope predicates mirror the organic products query so a boosted item only
 * lands on shelves it legitimately belongs to (same store category / market).
 *
 * Params: category, city, state, limit (max 12), surface_key (impression rollup key —
 * e.g. 'place', 'place_city:detroit-mi', 'place_category:smoke-shop', 'directory_products').
 */
router.get('/products/boosted', async (req: Request, res: Response) => {
  try {
    const { category, city, state, surface_key } = req.query as Record<string, string | undefined>;
    const limit = Math.min(12, Math.max(1, parseInt((req.query.limit as string) || '6', 10) || 6));

    const conditions: string[] = [
      "fpp.surface = 'shelf_boost'",
      "fpp.status = 'active'",
      '(fpp.expires_at IS NULL OR fpp.expires_at > NOW())',
      "ii.item_status = 'active'",
      "ii.visibility = 'public'",
      'dll.is_published = true',
    ];
    const params: any[] = [];
    let paramIndex = 1;

    if (category) {
      conditions.push(`(dll.primary_category = $${paramIndex} OR ($${paramIndex} = ANY(dll.secondary_categories) AND t.org_standing_mode IS DISTINCT FROM 'directory_seed'))`);
      params.push(category);
      paramIndex++;
    }
    if (city) {
      conditions.push(`dll.city ILIKE $${paramIndex}`);
      params.push(`%${city}%`);
      paramIndex++;
    }
    if (state) {
      conditions.push(`dll.state = $${paramIndex}`);
      params.push(state);
      paramIndex++;
    }

    // Oversample for merchant diversification; RANDOM() rotates the pool per request.
    const sql = `
      SELECT
        ii.id,
        COALESCE(NULLIF(ii.title, ''), ii.name) as name,
        ii.brand,
        ii.description,
        ii.price_cents as "priceCents",
        ii.sale_price_cents as "salePriceCents",
        TRIM(ii.currency) as currency,
        ii.image_url as "imageUrl",
        ii.availability::text as availability,
        (ii.availability::text = 'in_stock' OR ii.stock > 0) as "inStock",
        ii.product_slug as "productSlug",
        fpp.tenant_id as "tenantId",
        t.name as "businessName",
        dsl.slug as "storeSlug",
        dll.city,
        dll.state,
        dll.primary_category as "primaryCategory",
        dll.latitude,
        dll.longitude,
        fpp.id as "purchaseId",
        true as boosted
      FROM featured_placement_purchases fpp
      INNER JOIN inventory_items ii ON ii.id = fpp.inventory_item_id
      INNER JOIN directory_settings_list dsl ON fpp.tenant_id = dsl.tenant_id
      INNER JOIN tenants t ON fpp.tenant_id = t.id
      LEFT JOIN directory_listings_list dll ON fpp.tenant_id = dll.tenant_id
      WHERE ${conditions.join(' AND ')}
      ORDER BY RANDOM()
      LIMIT $${paramIndex}
    `;
    params.push(limit * 3);

    const pool = getDirectPool();
    const result = await pool.query(sql, params);
    const products = diversifyBoostedByMerchant(result.rows, limit);

    // Impressions rollup — the call is the projection event. Fire-and-forget:
    // surfacing products must never be blocked by telemetry.
    if (surface_key && products.length > 0) {
      const rows = products.map((p: any) => ({ purchase_id: p.purchaseId, tenant_id: p.tenantId }));
      pool.query(
        `INSERT INTO featured_placement_impressions (id, purchase_id, tenant_id, surface_key, date, impressions)
         SELECT gen_random_uuid()::text, r.purchase_id, r.tenant_id, $1, CURRENT_DATE, 1
         FROM jsonb_to_recordset($2::jsonb) AS r(purchase_id text, tenant_id text)
         ON CONFLICT (purchase_id, surface_key, date)
         DO UPDATE SET impressions = featured_placement_impressions.impressions + 1`,
        [surface_key, JSON.stringify(rows)],
      ).catch((err: any) => {
        logger.warn('[Directory Products Boosted] impressions upsert failed', undefined, { error: err?.message });
      });
    }

    res.json({
      success: true,
      data: { products },
    });
  } catch (error) {
    logger.error('[Directory Products Boosted] Error fetching boosted products:', undefined, {
      error: {
        name: (error as any)?.name || 'Error',
        message: (error as any)?.message || String(error),
        stack: (error as any)?.stack,
      },
    });
    res.status(500).json({
      success: false,
      error: 'Failed to fetch boosted products',
    });
  }
});

/**
 * POST /api/directory/products/boosted-click
 *
 * A shopper tapped a boosted card. Finds the item's active shelf_boost
 * purchase and increments clicks on today's rollup row. Body: { itemId, surface_key? }.
 */
router.post('/products/boosted-click', async (req: Request, res: Response) => {
  try {
    const { itemId, surface_key } = req.body || {};
    if (!itemId) {
      return res.status(400).json({ success: false, error: 'itemId required' });
    }

    const pool = getDirectPool();
    const purchase = await pool.query(
      `SELECT id, tenant_id FROM featured_placement_purchases
       WHERE inventory_item_id = $1 AND surface = 'shelf_boost' AND status = 'active'
         AND (expires_at IS NULL OR expires_at > NOW())
       LIMIT 1`,
      [itemId],
    );

    const row = purchase.rows[0];
    if (row) {
      await pool.query(
        `INSERT INTO featured_placement_impressions (id, purchase_id, tenant_id, surface_key, date, clicks)
         VALUES (gen_random_uuid()::text, $1, $2, $3, CURRENT_DATE, 1)
         ON CONFLICT (purchase_id, surface_key, date)
         DO UPDATE SET clicks = featured_placement_impressions.clicks + 1`,
        [row.id, row.tenant_id, surface_key || 'unknown'],
      );
    }

    res.json({ success: true });
  } catch (error) {
    logger.error('[Directory Products Boosted] click record failed:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ success: false });
  }
});

export default router;
