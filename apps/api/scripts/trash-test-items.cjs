// One-off: trash Clover/API-import test leftovers on tid-m8ijkrnk.
const { Client } = require('pg');

const raw = process.env.DIRECT_URL || process.env.DATABASE_URL;
const u = new URL(raw);
for (const k of [...u.searchParams.keys()]) {
  if (/^(sslmode|sslcert|sslkey|sslrootcert|sslcrl|sslcompression|uselibpqcompat)$/.test(k)) u.searchParams.delete(k);
}
const c = new Client({
  connectionString: u.toString(),
  ssl: /localhost|127\.0\.0\.1/.test(u.toString()) ? false : { rejectUnauthorized: false },
});

const IDS = ['pid-ULCW-79au4s1v', 'csid-rgomrlhi', 'csid-qxcydbay', 'csid-90l4x3jw', 'csid-hfbmcocr'];

(async () => {
  await c.connect();
  const r1 = await c.query(
    `update inventory_items set item_status='trashed', updated_at=now() where id=any($1) returning id, sku, item_status`,
    [IDS],
  );
  console.log('items:', JSON.stringify(r1.rows));
  const r2 = await c.query(`update product_variants set is_active=false where parent_item_id=any($1)`, [IDS]);
  console.log('variants deactivated:', r2.rowCount);
  const r3 = await c.query(
    `update gmc_item_sync_state set status='excluded', updated_at=now() where inventory_item_id=any($1) and status='error'`,
    [IDS],
  );
  console.log('sync states excluded:', r3.rowCount);
  await c.end();
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
