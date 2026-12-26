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

export default router;
