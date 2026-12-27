const { Client } = require('pg');
const raw = process.env.DIRECT_URL || process.env.DATABASE_URL;
const u = new URL(raw);
[...u.searchParams.keys()].forEach((k) => { if (/^ssl/.test(k) || k === 'uselibpqcompat') u.searchParams.delete(k); });
const c = new Client({ connectionString: u.toString(), ssl: { rejectUnauthorized: false } });
(async () => {
  await c.connect();
  // Unify the two East Lansing campaigns into the group's stamped prospect.
  // mcamp-4ubaobyp (Livonia) keeps is_primary_sibling on bp-c3uuy717.
  const r = await c.query(`
    UPDATE mkt_campaigns_list
    SET business_prospect_id = 'bp-c3uuy717', is_primary_sibling = false, updated_at = now()
    WHERE id IN ('mcamp-ynrs1wr1','mcamp-wvxdc8kv')
    RETURNING id, business_prospect_id, is_primary_sibling`);
  console.log('repointed:', JSON.stringify(r.rows));
  const check = await c.query(`SELECT id, business_prospect_id, is_primary_sibling FROM mkt_campaigns_list WHERE business_prospect_id IN ('bp-c3uuy717','bp-lntf8lsd','bp-kvpkum9b') OR id IN ('mcamp-nm8a02vu','mcamp-4ubaobyp','mcamp-wvxdc8kv','mcamp-ynrs1wr1') ORDER BY created_at`);
  console.log('after:', JSON.stringify(check.rows));
  await c.end();
})().catch((e) => { console.error('ERR', e.message); process.exit(1); });
