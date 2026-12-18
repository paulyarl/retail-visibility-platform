/**
 * Promote registered/orphan category labels to platform_categories shelves.
 *
 * Context: registered labels (mkt_service_categories_list, written by the
 * cat-id act flow and owner-proposal accepts) are assignable vocab — but the
 * public mv shelf endpoints resolve platform_categories only. A listing
 * tagged with a registered-only label renders category chips that link to
 * /directory/categories/<slug> → 404. Free-text names written directly to
 * listings (seed imports, GBP sync) produce the same dead chip.
 *
 * This script finds every distinct category name referenced by published
 * listings that has no ACTIVE platform_categories row, then:
 *   - reactivates an existing row when one matches by slug or name
 *     (e.g. wholesale-food-store, deliberately deactivated then re-registered)
 *   - inserts a new row otherwise (conventions mirror
 *     cleanup-platform-categories.ts NEW_SHELVES: gcid ids, icon/sort/level
 *     inherited from the 'grocery-store' anchor)
 *
 * Idempotent — a second run reports zero orphans.
 *
 * Dry-run by default; --apply writes.
 *
 * Run from apps/api:
 *   doppler run --config prd -- node scripts/promote-registered-shelves.cjs
 *   doppler run --config prd -- node scripts/promote-registered-shelves.cjs --apply
 */
const { Client } = require('pg');

const dbUrl = process.env.DIRECT_URL || process.env.DATABASE_URL;
const SSL_PARAMS = /^(sslmode|sslcert|sslkey|sslrootcert|sslcrl|sslcompression|uselibpqcompat)=/;
const [base, ...qs] = (dbUrl || '').split('?');
const cleanUrl = qs.length
  ? `${base}?${qs.join('?').split('&').filter((p) => p && !SSL_PARAMS.test(p)).join('&')}`.replace(/\?$/, '')
  : base;
const client = new Client({
  connectionString: cleanUrl,
  ssl: /localhost|127\.0\.0\.1/.test(cleanUrl) ? false : { rejectUnauthorized: false },
});

const slugify = (name) =>
  name.toLowerCase().replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, '-');

const SHELF_ICON_RULES = [
  [/restaurant|pizza|sushi|bbq|barbecue|diner|eatery/i, '🍽️'],
  [/baker|bakery|donut|dessert|pastry|cake/i, '🥖'],
  [/print/i, '🖨️'],
  [/liquidat/i, '🏷️'],
];
const iconFor = (name) => {
  const rule = SHELF_ICON_RULES.find(([re]) => re.test(name));
  return rule ? rule[1] : null;
};

async function main() {
  const apply = process.argv.includes('--apply');
  if (!dbUrl) throw new Error('No DATABASE_URL/DIRECT_URL — run via doppler run --config <env>');
  await client.connect();

  const orphans = await client.query(`
    WITH listing_cats AS (
      SELECT primary_category AS name FROM directory_listings_list
      WHERE is_published = true AND primary_category IS NOT NULL
      UNION
      SELECT unnest(secondary_categories) FROM directory_listings_list
      WHERE is_published = true AND secondary_categories IS NOT NULL
    )
    SELECT DISTINCT lc.name,
      (SELECT COUNT(*) FROM directory_listings_list d
        WHERE d.is_published = true
          AND (d.primary_category = lc.name OR lc.name = ANY(d.secondary_categories))
      ) AS published_listings
    FROM listing_cats lc
    WHERE NOT EXISTS (
      SELECT 1 FROM platform_categories pc WHERE pc.name = lc.name AND pc.is_active = true
    )
    ORDER BY published_listings DESC, lc.name
  `);

  console.log(`orphans: ${orphans.rows.length}`);
  if (orphans.rows.length === 0) {
    console.log('nothing to do');
    await client.end();
    return;
  }

  const anchor = await client.query(
    `SELECT icon_emoji, sort_order, level FROM platform_categories WHERE slug = 'grocery-store'`,
  );
  const icon = anchor.rows[0]?.icon_emoji ?? '🛒';
  const sortOrder = anchor.rows[0]?.sort_order ?? 0;
  const level = anchor.rows[0]?.level ?? 0;

  for (const { name, published_listings } of orphans.rows) {
    const slug = slugify(name);
    if (!slug) {
      console.log(`SKIP  ${name} — slugifies to empty`);
      continue;
    }

    const existing = await client.query(
      `SELECT id, slug, is_active FROM platform_categories WHERE slug = $1 OR lower(name) = lower($2) LIMIT 1`,
      [slug, name],
    );

    if (existing.rows.length > 0) {
      const row = existing.rows[0];
      if (row.is_active) {
        console.log(`SKIP  ${name} → ${row.slug} (already active, slug/name variant)`);
        continue;
      }
      console.log(`${apply ? 'REACTIVATE' : 'would reactivate'}  ${name} → ${row.slug} (${published_listings} listings)`);
      if (apply) {
        await client.query(
          `UPDATE platform_categories SET is_active = true, updated_at = now() WHERE id = $1`,
          [row.id],
        );
      }
      continue;
    }

    const rowIcon = iconFor(name) ?? icon;
    console.log(`${apply ? 'INSERT' : 'would insert'}  ${name} → ${slug} (${published_listings} listings, icon ${rowIcon})`);
    if (apply) {
      await client.query(
        `INSERT INTO platform_categories (name, slug, google_category_id, gcid, icon_emoji, sort_order, level, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, true)
         ON CONFLICT (slug) DO NOTHING`,
        [name, slug, `gcid:${slug}`, `gcid:${slug.replace(/-/g, '_')}`, rowIcon, sortOrder, level],
      );
    }
  }

  await client.end();
}

main().catch((err) => {
  console.error('fatal:', err.message);
  process.exit(1);
});
