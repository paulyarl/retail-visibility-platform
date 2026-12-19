// Backfill the category two-field invariant:
//   1. id → path: items with directory_category_id but empty category_path get [slug]
//   2. path → id: items with a leaf slug but no id get the tenant's matching category id
// usage: doppler run --config <env> -- node scripts/backfill-category-paths.cjs
const { Client } = require('pg');
const SSL_PARAMS = /[?&](sslmode|sslcert|sslkey|sslrootcert|ssl)=?[^&]*/g;
const cleanUrl = (process.env.DATABASE_URL || '').replace(SSL_PARAMS, '');
const client = new Client({
  connectionString: cleanUrl,
  ssl: /localhost|127\.0\.0\.1/.test(cleanUrl) ? false : { rejectUnauthorized: false },
});

(async () => {
  await client.connect();
  const r1 = await client.query(
    `update inventory_items i
        set category_path = array[dc.slug]
       from directory_category dc
      where i.directory_category_id = dc.id
        and (i.category_path is null or i.category_path = '{}')
        and i.item_status = 'active'`
  );
  console.log(`id→path backfilled: ${r1.rowCount}`);

  const { rows: orphans } = await client.query(
    `select i.id, i.tenant_id, i.name, i.category_path
       from inventory_items i
      where i.item_status = 'active'
        and i.directory_category_id is null
        and i.category_path is not null and i.category_path <> '{}'`
  );
  let patched = 0;
  for (const item of orphans) {
    const leaf = item.category_path[item.category_path.length - 1];
    const { rows: cats } = await client.query(
      `select id from directory_category where "tenantId" = $1 and slug = $2 and "isActive" limit 1`,
      [item.tenant_id, leaf],
    );
    if (cats[0]) {
      await client.query(`update inventory_items set directory_category_id = $2 where id = $1`, [item.id, cats[0].id]);
      patched++;
    } else {
      console.log(`  no matching category for "${item.name}" leaf "${leaf}" (tenant ${item.tenant_id}) — skipped`);
    }
  }
  console.log(`path→id backfilled: ${patched}/${orphans.length}`);
  await client.end();
})().catch((e) => { console.error(e.message); process.exit(1); });
