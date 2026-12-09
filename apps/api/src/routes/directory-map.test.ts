import { describe, it, expect } from 'vitest';
import { buildDirectoryMapQuery, buildDirectoryProductsQuery } from './directory-map';

describe('buildDirectoryMapQuery', () => {
  it('includes products projection by default', () => {
    const { sql, params } = buildDirectoryMapQuery({});
    expect(sql).toContain('as "products"');
    expect(sql).toContain("ii.item_status = 'active'");
    expect(sql).toContain("ii.visibility = 'public'");
    expect(params).toEqual([100]);
  });

  it('restricts projection to published directory listings', () => {
    const { sql } = buildDirectoryMapQuery({});
    expect(sql).toContain('dll.is_published = true');
  });

  it('allows opting out of products projection', () => {
    const { sql } = buildDirectoryMapQuery({ includeProducts: false });
    expect(sql).not.toContain('as "products"');
  });

  it('matches q against store name, city, and active public inventory_items and prioritizes matching products', () => {
    const { sql, params } = buildDirectoryMapQuery({ q: 'cassava' });
    expect(sql).toContain('EXISTS (');
    expect(sql).toContain('FROM inventory_items ii_match');
    expect(sql).toContain('ii_match.name ILIKE $1');
    expect(sql).toContain('ii_match.title ILIKE $1');
    expect(sql).toContain('CASE WHEN (ii.name ILIKE $1 OR ii.title ILIKE $1 OR ii.brand ILIKE $1) THEN 0 ELSE 1 END ASC');
    expect(params).toEqual(['%cassava%', 100]);
  });

  it('clamps limit between 1 and 200', () => {
    expect(buildDirectoryMapQuery({ limit: 500 }).params.at(-1)).toBe(200);
    expect(buildDirectoryMapQuery({ limit: 0 }).params.at(-1)).toBe(1);
  });
});

describe('buildDirectoryProductsQuery', () => {
  it('filters to active public items with pagination defaults', () => {
    const built = buildDirectoryProductsQuery({});
    expect(built.sql).toContain("ii.item_status = 'active'");
    expect(built.sql).toContain("ii.visibility = 'public'");
    expect(built.page).toBe(1);
    expect(built.limit).toBe(24);
    expect(built.params).toEqual([24, 0]);
  });

  it('restricts projection to published directory listings', () => {
    const built = buildDirectoryProductsQuery({});
    expect(built.sql).toContain('dll.is_published = true');
    expect(built.countSql).toContain('dll.is_published = true');
  });

  it('applies search, category, city, inStock, and price_asc sort', () => {
    const built = buildDirectoryProductsQuery({
      q: 'cassava',
      category: 'African Grocery Store',
      city: 'Indianapolis',
      inStock: true,
      sort: 'price_asc',
      page: 2,
      limit: 12,
    });

    expect(built.sql).toContain('ii.name ILIKE $3');
    expect(built.sql).toContain("(ii.availability::text = 'in_stock' OR ii.stock > 0)");
    expect(built.sql).toContain('ORDER BY COALESCE(NULLIF(ii.sale_price_cents, 0), ii.price_cents) ASC');
    expect(built.params).toEqual(['African Grocery Store', '%Indianapolis%', '%cassava%', 12, 12]);
    expect(built.countParams).toEqual(['African Grocery Store', '%Indianapolis%', '%cassava%']);
  });
});
