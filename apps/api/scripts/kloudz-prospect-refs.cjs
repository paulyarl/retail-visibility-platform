const { Client } = require('pg');
const raw = process.env.DIRECT_URL || process.env.DATABASE_URL;
const u = new URL(raw);
[...u.searchParams.keys()].forEach((k) => { if (/^ssl/.test(k) || k === 'uselibpqcompat') u.searchParams.delete(k); });
const c = new Client({ connectionString: u.toString(), ssl: { rejectUnauthorized: false } });
const BPS = ['bp-c3uuy717','bp-lntf8lsd','bp-kvpkum9b'];
const TABLES = ['mkt_campaigns_list','mkt_signal_captures','mkt_identity_evidence','mkt_prospect_report_links','mkt_prospect_dedup_verdicts','mkt_prospect_queue','mkt_audits_list','directory_presence_seeds','directory_seed_campaign_links'];
(async () => {
  await c.connect();
  for (const t of TABLES) {
    try {
      const r = await c.query(
        `SELECT business_prospect_id, count(*) FROM ${t} WHERE business_prospect_id = ANY($1) GROUP BY 1`, [BPS]);
      if (r.rows.length) console.log(t + ':', JSON.stringify(r.rows));
    } catch (e) { /* column absent — skip */ }
  }
  // audit counts per campaign (does the EL campaign already carry audits?)
  const r2 = await c.query(`SELECT campaign_id, platform, count(*) FROM mkt_audits_list WHERE campaign_id IN ('mcamp-nm8a02vu','mcamp-4ubaobyp','mcamp-wvxdc8kv','mcamp-ynrs1wr1') GROUP BY 1,2 ORDER BY 1,2`);
  console.log('audits:', JSON.stringify(r2.rows));
  await c.end();
})().catch((e) => { console.error('ERR', e.message); process.exit(1); });
