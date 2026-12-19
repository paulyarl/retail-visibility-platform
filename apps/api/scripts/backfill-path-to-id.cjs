// path→id backfill for items of any status where the leaf slug resolves to
// an active tenant category.
const { Client } = require('pg');
const SSL_PARAMS = /[?&](sslmode|sslcert|sslkey|sslrootcert|ssl)=?[^&]*/g;
const cleanUrl = (process.env.DATABASE_URL || '').replace(SSL_PARAMS, '');
const client = new Client({
  connectionString: cleanUrl,
  ssl: /localhost|127\.0\.0\.1/.test(cleanUrl) ? false : { rejectUnauthorized: false },
});
(async () => {
  await client.connect();
  const r = await client.query(
    `update inventory_items i
        set directory_category_id = dc.id
       from directory_category dc
      where dc."tenantId" = i.tenant_id
        and dc.slug = i.category_path[array_length(i.category_path, 1)]
        and dc."isActive"
        and i.directory_category_id is null
        and i.category_path is not null and i.category_path <> '{}'`
  );
  console.log(`path→id backfilled: ${r.rowCount}`);
  await client.end();
})().catch((e) => { console.error(e.message); process.exit(1); });
