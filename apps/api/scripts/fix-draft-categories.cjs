// One-off: backfill category_path on the tptv_get_scale_asian_grocery_store_v1
// draft — the first 10 samples are Clover-sandbox menu stubs whose categoryId
// never mapped to category_path. Maps name → Clover category slug.
// usage: doppler run --config prd -- node scripts/fix-draft-categories.cjs
const { Client } = require('pg');

const ID = 'tptv_get_scale_asian_grocery_store_v1';
const NAME_TO_CAT = {
  'Caesar Salad': 'appetizers',
  'Soup of the Day': 'appetizers',
  'Grilled Salmon': 'main-courses',
  'Ribeye Steak': 'main-courses',
  'Pasta Primavera': 'main-courses',
  'Chocolate Cake': 'desserts',
  'Tiramisu': 'desserts',
  'Iced Tea': 'beverages',
  'Fresh Lemonade': 'beverages',
  'French Fries': 'sides',
};

const SSL_PARAMS = /[?&](sslmode|sslcert|sslkey|sslrootcert|ssl)=?[^&]*/g;
const cleanUrl = (process.env.DATABASE_URL || '').replace(SSL_PARAMS, '');
const client = new Client({
  connectionString: cleanUrl,
  ssl: /localhost|127\.0\.0\.1/.test(cleanUrl) ? false : { rejectUnauthorized: false },
});

(async () => {
  await client.connect();
  const { rows } = await client.query(
    `select content from tenant_package_template_versions where id = $1`, [ID],
  );
  const content = rows[0]?.content;
  if (!content) throw new Error(`draft ${ID} not found`);
  const items = content.sample_catalog?.items ?? [];
  let patched = 0;
  for (const item of items) {
    if ((!item.category_path || item.category_path.length === 0) && NAME_TO_CAT[item.name]) {
      item.category_path = [NAME_TO_CAT[item.name]];
      patched++;
    }
  }
  const stillEmpty = items.filter((i) => !i.category_path || i.category_path.length === 0);
  await client.query(
    `update tenant_package_template_versions set content = $2 where id = $1`,
    [ID, JSON.stringify(content)],
  );
  console.log(`patched ${patched} items; still empty: ${stillEmpty.map((i) => i.name).join(', ') || 'none'}`);
  await client.end();
})().catch((e) => { console.error(e.message); process.exit(1); });
