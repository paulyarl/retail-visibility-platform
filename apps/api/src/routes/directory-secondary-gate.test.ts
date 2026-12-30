/**
 * Secondary-category claim gate — unclaimed seeds project only their primary
 * category shelf; the stored secondary filings go live on /directory when the
 * owner claims (listing_origin 'directory_seed' → 'claimed').
 *
 * Two sides are pinned:
 *   1. /directory surfaces (mixed claimed + unclaimed rows) gate every
 *      secondary arm on `org_standing_mode IS DISTINCT FROM 'directory_seed'`
 *      (the canonical unclaimed-seed marker — covers volunteered listing
 *      origins, not just 'directory_seed').
 *   2. /place surfaces are two-way unions (seeds + claimed listings). The
 *      SEED branch still files by primary only — it never reads
 *      dll.secondary_categories/unnest; the CLAIMED branch legitimately
 *      projects secondary_categories (the claim-gated multi-shelf benefit),
 *      always inside a `listing_origin = 'claimed'` arm. The places sitemap
 *      remains seed-only (claimed listings are sitemap'd under /directory).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';

const { poolQuery } = vi.hoisted(() => ({ poolQuery: vi.fn() }));

vi.mock('../utils/db-pool', () => ({
  getDirectPool: () => ({ query: poolQuery }),
}));
vi.mock('../services/TenantSingletonService', () => ({
  default: { getTenantSlug: vi.fn(async () => 'store-slug') },
}));
vi.mock('../logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('../services/CategoryMarketEnrichmentService', () => ({
  default: { getCategory: vi.fn(async () => null) },
}));
vi.mock('../services/LocationMarketEnrichmentService', () => ({
  default: { getLocation: vi.fn(async () => null) },
}));
vi.mock('../utils/category-counts', () => ({
  getCategoryCounts: vi.fn(async () => []),
}));

import directoryMvRoutes from './directory-mv';
import directoryPresencePublicRoutes from './directory-presence-public';
import directoryEnhancedRoutes from './directory-enhanced';
import {
  buildDirectoryMapQuery,
  buildDirectoryProductsQuery,
} from './directory-map';

const SEED_ORIGIN_GATE = "org_standing_mode IS DISTINCT FROM 'directory_seed'";

function mvApp() {
  const app = express();
  app.use('/api/directory/mv', directoryMvRoutes);
  return app;
}

function placesApp() {
  const app = express();
  app.use('/api/public/directory', directoryPresencePublicRoutes);
  return app;
}

function enhancedApp() {
  const app = express();
  app.use('/api/directory', directoryEnhancedRoutes);
  return app;
}

const sqlCalls = () => poolQuery.mock.calls.map(([sql]) => String(sql));

beforeEach(() => {
  poolQuery.mockReset();
  poolQuery.mockImplementation(async (sql: string) => {
    if (String(sql).includes('COUNT(*) as total')) return { rows: [{ total: '0' }] };
    return { rows: [] };
  });
});

describe('GET /api/directory/mv/search — secondary arm claim-gated', () => {
  it('gates the category filter secondary arm on listing_origin', async () => {
    const res = await request(mvApp()).get(
      '/api/directory/mv/search?category=halal-grocery-store',
    );

    expect(res.status).toBe(200);
    const listingsSql = sqlCalls().find((s) => s.includes('business_name'))!;
    expect(listingsSql).toContain('ANY(dll.secondary_categories)');
    expect(listingsSql).toContain(SEED_ORIGIN_GATE);
    expect(listingsSql).toContain('dll.primary_category = $1::text');
  });

  it('gates secondary-category text matches on listing_origin', async () => {
    const res = await request(mvApp()).get('/api/directory/mv/search?q=halal');

    expect(res.status).toBe(200);
    const listingsSql = sqlCalls().find((s) => s.includes('business_name'))!;
    const secondaryArm = listingsSql
      .split('unnest(dll.secondary_categories)')[1]
      ?.split(')')[0];
    expect(secondaryArm).toContain(SEED_ORIGIN_GATE);
  });
});

describe('GET /api/directory/mv/categories — secondary counts claim-gated', () => {
  it('excludes unclaimed seeds from secondary shelf counts', async () => {
    const res = await request(mvApp()).get('/api/directory/mv/categories');

    expect(res.status).toBe(200);
    const statsSql = sqlCalls().find((s) => s.includes('category_counts'))!;
    const secondaryArm = statsSql.split('UNION ALL')[1]!;
    expect(secondaryArm).toContain(SEED_ORIGIN_GATE);
  });
});

describe('GET /api/directory/mv/categories/:slug — shelf membership claim-gated', () => {
  it('gates both the store list and its count on listing_origin', async () => {
    poolQuery.mockImplementation(async (sql: string) => {
      if (String(sql).includes('FROM platform_categories')) {
        return { rows: [{ category_name: 'Halal Grocery', store_count: 1, product_count: 0 }] };
      }
      return { rows: [] };
    });

    const res = await request(mvApp()).get(
      '/api/directory/mv/categories/halal-grocery-store',
    );

    expect(res.status).toBe(200);
    const shelfSqls = sqlCalls().filter((s) =>
      s.includes("ANY(dll.secondary_categories)"),
    );
    expect(shelfSqls.length).toBeGreaterThan(0);
    for (const sql of shelfSqls) {
      expect(sql).toContain(SEED_ORIGIN_GATE);
    }
  });
});

describe('/place surfaces — seeds primary-only; claimed project all shelves', () => {
  it('/places shelf index: seed branch files primary-only, claimed branch projects', async () => {
    const res = await request(placesApp()).get('/api/public/directory/places');

    expect(res.status).toBe(200);
    const sql = sqlCalls().find((s) => s.includes('UNION ALL'))!;
    const [seedArm, claimedArm] = sql.split('UNION ALL');
    expect(seedArm).not.toContain('secondary_categories');
    expect(seedArm).not.toContain('unnest');
    expect(claimedArm).toContain('dll.secondary_categories');
    expect(claimedArm).toContain("listing_origin = 'claimed'");
  });

  it('/places/:categorySlug: seed branch primary-only, claimed branch projects', async () => {
    const res = await request(placesApp()).get(
      '/api/public/directory/places/halal-grocery',
    );

    expect(res.status).toBe(200);
    const sql = sqlCalls().find((s) => s.includes('UNION ALL'))!;
    const [seedArm, claimedArm] = sql.split('UNION ALL');
    expect(seedArm).not.toContain('dll.secondary_categories');
    expect(seedArm).not.toContain('unnest');
    expect(claimedArm).toContain('unnest(dll.secondary_categories)');
    expect(claimedArm).toContain("listing_origin = 'claimed'");
  });

  it('/places/search?category=: seed branch primary-only, claimed branch projects', async () => {
    const res = await request(placesApp()).get(
      '/api/public/directory/places/search?category=Halal%20Grocery',
    );

    expect(res.status).toBe(200);
    const sql = sqlCalls().find((s) => s.includes('UNION ALL'))!;
    const [seedArm, claimedArm] = sql.split('UNION ALL');
    expect(seedArm).not.toContain('dll.secondary_categories');
    expect(claimedArm).toContain('unnest(dll.secondary_categories)');
    expect(claimedArm).toContain("listing_origin = 'claimed'");
  });

  it('/places-map?category=: seed branch primary-only, claimed branch projects', async () => {
    const res = await request(placesApp()).get(
      '/api/public/directory/places-map?category=Halal%20Grocery',
    );

    expect(res.status).toBe(200);
    const sql = sqlCalls().find((s) => s.includes('UNION ALL'))!;
    const [seedArm, claimedArm] = sql.split('UNION ALL');
    expect(seedArm).not.toContain('dll.secondary_categories');
    expect(seedArm).not.toContain('unnest');
    expect(claimedArm).toContain('unnest(dll.secondary_categories)');
    expect(claimedArm).toContain("listing_origin = 'claimed'");
  });

  it('/places/city/:citySlug projects secondaries for claimed rows only', async () => {
    poolQuery.mockImplementation(async (sql: string) => {
      const s = String(sql);
      if (s.includes('COUNT(*) as total')) return { rows: [{ total: '2' }] };
      if (s.includes('COUNT(*) AS cnt')) {
        return { rows: [{ city: 'Indianapolis', state: 'Indiana', cnt: '2' }] };
      }
      if (s.includes('dll.business_name')) {
        return {
          rows: [
            {
              id: 'dll-1',
              tenant_id: 't-1',
              business_name: 'Halal Mart',
              slug: 'halal-mart',
              category: 'Halal Grocery',
              seed_city: 'Indianapolis',
              seed_state: 'Indiana',
              listing_origin: 'directory_seed',
              secondary_categories: null,
            },
            {
              id: 'dll-2',
              tenant_id: 't-2',
              business_name: 'Claimed Mart',
              slug: 'claimed-mart',
              category: 'Halal Grocery',
              seed_city: 'Indianapolis',
              seed_state: 'Indiana',
              listing_origin: 'claimed',
              secondary_categories: ['African Goods'],
            },
          ],
        };
      }
      return { rows: [] };
    });

    const res = await request(placesApp()).get(
      '/api/public/directory/places/city/indianapolis-in',
    );

    expect(res.status).toBe(200);
    const seed = res.body.places.find((p: any) => p.listingOrigin === 'directory_seed');
    const claimed = res.body.places.find((p: any) => p.listingOrigin === 'claimed');
    expect(seed.secondaryCategories).toEqual([]);
    expect(claimed.secondaryCategories).toEqual(['African Goods']);
    // Seed lands in one group; the claimed row projects its secondary shelf.
    expect(res.body.categories).toHaveLength(2);
    expect(res.body.categories.map((c: any) => c.category).sort()).toEqual(['African Goods', 'Halal Grocery']);
  });
});

describe('directory-map query builders — secondary arm claim-gated', () => {
  it('buildDirectoryMapQuery gates the category secondary arm', () => {
    const { sql } = buildDirectoryMapQuery({ category: 'Halal Grocery' });
    expect(sql).toContain('ANY(dll.secondary_categories)');
    expect(sql).toContain(SEED_ORIGIN_GATE);
  });

  it('buildDirectoryMapQuery gates the storeType secondary arm', () => {
    const { sql } = buildDirectoryMapQuery({ storeType: 'halal-grocery' });
    expect(sql).toContain(SEED_ORIGIN_GATE);
  });

  it('buildDirectoryProductsQuery gates the category secondary arm', () => {
    const { sql } = buildDirectoryProductsQuery({ category: 'Halal Grocery' });
    expect(sql).toContain('ANY(dll.secondary_categories)');
    expect(sql).toContain(SEED_ORIGIN_GATE);
  });
});

describe('GET /api/directory/:slug/related — seed secondaries never projected', () => {
  const CURRENT = {
    tenant_id: 't-cur',
    business_name: 'Current Store',
    slug: 'current-store',
    primary_category: 'Grocery Store',
    secondary_categories: ['African Goods'],
    city: 'Indianapolis',
    state: 'Indiana',
    rating_avg: 4.2,
    is_published: true,
  };

  it('gates the fallback relevance secondary arms on the unclaimed-seed marker', async () => {
    poolQuery.mockImplementation(async (sql: string) => {
      const s = String(sql);
      if (s.includes('WHERE slug = $1')) return { rows: [CURRENT] };
      if (s.includes('FROM directory_category_listings dcl')) {
        throw new Error('mv unavailable');
      }
      return { rows: [] };
    });

    const res = await request(enhancedApp()).get(
      '/api/directory/current-store/related',
    );

    if (res.status !== 200) console.log('RELATED ERR', res.body);
    expect(res.status).toBe(200);
    const fallbackSql = sqlCalls().find((s) =>
      s.includes('relevance_score') && s.includes('dll.secondary_categories'),
    )!;
    expect(fallbackSql).toBeDefined();
    const secondaryArms = fallbackSql
      .split('WHEN')
      .slice(1)
      .filter((frag) => frag.includes('secondary_categories'));
    expect(secondaryArms.length).toBe(2);
    for (const arm of secondaryArms) {
      expect(arm).toContain(SEED_ORIGIN_GATE);
    }
  });

  it('empties secondaryCategories for unclaimed seeds, keeps them for claimed rows', async () => {
    const base = {
      id: 'dll-x',
      tenant_id: 't-x',
      business_name: 'Row',
      slug: 'row',
      address: '1 Main',
      city: 'Indianapolis',
      state: 'Indiana',
      zip_code: '46201',
      phone: null,
      email: null,
      website: null,
      latitude: 39.7,
      longitude: -86.1,
      primary_category: 'Grocery Store',
      secondary_categories: ['African Goods'],
      logo_url: 'https://img/logo.png',
      description: null,
      rating_avg: 4,
      rating_count: 5,
      product_count: 3,
      is_featured: true,
      subscription_tier: 'storefront',
      use_custom_website: false,
      is_published: true,
      business_hours: null,
      relevance_score: 0.5,
      created_at: null,
      updated_at: null,
    };
    poolQuery.mockImplementation(async (sql: string) => {
      const s = String(sql);
      if (s.includes('WHERE slug = $1')) return { rows: [CURRENT] };
      if (s.includes('directory_category_listings dcl')) return { rows: [] };
      if (s.includes('is_featured = true')) {
        return {
          rows: [
            { ...base, tenant_id: 't-seed', org_standing_mode: 'directory_seed' },
            { ...base, tenant_id: 't-claimed', org_standing_mode: 'independent' },
          ],
        };
      }
      return { rows: [] };
    });

    const res = await request(enhancedApp()).get(
      '/api/directory/current-store/related',
    );

    expect(res.status).toBe(200);
    const seed = res.body.related.find((r: any) => r.tenantId === 't-seed');
    const claimed = res.body.related.find((r: any) => r.tenantId === 't-claimed');
    expect(seed.secondaryCategories).toEqual([]);
    expect(claimed.secondaryCategories).toEqual(['African Goods']);
  });
});
