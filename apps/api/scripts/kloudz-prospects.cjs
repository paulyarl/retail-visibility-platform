const { Client } = require('pg');
const raw = process.env.DIRECT_URL || process.env.DATABASE_URL;
const u = new URL(raw);
[...u.searchParams.keys()].forEach((k) => { if (/^ssl/.test(k) || k === 'uselibpqcompat') u.searchParams.delete(k); });
const c = new Client({ connectionString: u.toString(), ssl: { rejectUnauthorized: false } });
(async () => {
  await c.connect();
  const r1 = await c.query(`SELECT id, business_prospect_id, is_primary_sibling, created_at FROM mkt_campaigns_list WHERE id IN ('mcamp-nm8a02vu','mcamp-4ubaobyp','mcamp-wvxdc8kv','mcamp-ynrs1wr1') ORDER BY created_at`);
  console.log('campaigns:', JSON.stringify(r1.rows, null, 1));
  const r2 = await c.query(`SELECT id, display_name, status, source_signals FROM directory_chain_groups WHERE id='dcg-3lds2v2g'`);
  console.log('group:', JSON.stringify(r2.rows, null, 1));
  const r3 = await c.query(`SELECT * FROM business_prospects_list WHERE id IN (SELECT DISTINCT business_prospect_id FROM mkt_campaigns_list WHERE id IN ('mcamp-nm8a02vu','mcamp-4ubaobyp','mcamp-wvxdc8kv','mcamp-ynrs1wr1'))`);
  console.log('prospects:', JSON.stringify(r3.rows, null, 1));
  await c.end();
})().catch((e) => { console.error('ERR', e.message); process.exit(1); });
