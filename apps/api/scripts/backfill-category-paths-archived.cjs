// Follow-up: same id→path backfill but covers non-active statuses too.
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
        set category_path = array[dc.slug]
       from directory_category dc
      where i.directory_category_id = dc.id
        and (i.category_path is null or i.category_path = '{}')`
  );
  console.log(`id→path backfilled (all statuses): ${r.rowCount}`);
  await client.end();
})().catch((e) => { console.error(e.message); process.exit(1); });
