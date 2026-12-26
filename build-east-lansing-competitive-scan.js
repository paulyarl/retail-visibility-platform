// Builds the COMPETITIVE discovery scan from the EMERGING scan output.
// Same geography ledger and per-candidate evidence; re-derives focus,
// seek priorities, gold-standard matches, competitive weaknesses, and
// platform analysis for the benchmarking set.
const fs = require('fs');

const SRC = 'east-lansing-smoke-shop-emerging-discovery.json';
const OUT = 'east-lansing-smoke-shop-competitive-discovery.json';
const j = JSON.parse(fs.readFileSync(SRC, 'utf8'));

j.focus = 'competitive';
j.profile_id = 'mip-9gcw67e2';
j.profile_version = 1;
j.intelligence_mode = 'profile';

// Competitive decisions keyed by discovered_businesses index.
// gsm = gold_standard_match; rec = business_seek_recommended;
// pri = business_seek_priority; wk = competitive_weaknesses.
const W = (k, b) => ({ weakness_key: k, basis: b });
const D = {
  0:  { rec: true,  pri: 'high',   gsm: true,  wk: [W('directory_dominant_social_weak', 'Deep Google+Yelp+owned site, but no Facebook/Instagram surface observed')] },
  1:  { rec: true,  pri: 'high',   gsm: true,  wk: [W('single_platform_concentration', '5.0/138 Google reviews but no Yelp or Facebook page — reputation lives on one platform')] },
  2:  { rec: true,  pri: 'high',   gsm: true,  wk: [W('nap_drift', 'Hours conflict across sources and Google 4.4 vs Yelp 1.8 rating divergence'), W('website_gap', 'No owned website on record')] },
  3:  { rec: true,  pri: 'high',   gsm: true,  wk: [W('website_gap', 'Web presence is a GoDaddy template marketing site, not a real catalog')] },
  4:  { rec: false, pri: 'low',    gsm: false, wk: [W('website_gap', 'No owned website; directory-mirror footprint only'), W('thin_media_surface', '30 Google reviews but thin corroborating surface')] },
  5:  { rec: true,  pri: 'medium', gsm: false, wk: [W('unclaimed_secondary_profiles', 'Yelp page unclaimed; claimed GBP but no verified social claim')] },
  6:  { rec: true,  pri: 'medium', gsm: true,  wk: [W('nap_drift', 'Hours conflict across sources (11am-3am vs 9-6 M-F vs 24h) and Bing NAP inconsistent')] },
  7:  { rec: false, pri: 'low',    gsm: false, wk: [W('website_gap', 'No owned website across ~16-location chain')] },
  8:  { rec: true,  pri: 'medium', gsm: false, wk: [W('unclaimed_secondary_profiles', 'No Facebook page and Yelp unclaimed despite owned site + Google')] },
  9:  { rec: false, pri: 'low',    gsm: false, wk: [W('nap_drift', 'Dual trading names (Puffers Tobacco / US GAPS SMOKERS) at one suite'), W('website_gap', 'No owned website')] },
  10: { rec: true,  pri: 'medium', gsm: false, wk: [W('website_gap', 'No owned website; Google hours absent'), W('thin_service_surface', 'Hours missing on Google profile')] },
  11: { rec: true,  pri: 'medium', gsm: true,  wk: [W('website_gap', 'No owned website despite 4.6/136 Google + Facebook presence')] },
  12: { rec: true,  pri: 'medium', gsm: true,  wk: [W('category_drift', 'Tire-shop hybrid — smoke assortment sits under an auto-service listing'), W('website_gap', 'No owned website')] },
  13: { rec: true,  pri: 'high',   gsm: true,  wk: [W('website_gap', 'No owned website'), W('single_platform_concentration', '4.9/341 Google reviews but no Yelp/Facebook/BBB surface')] },
  14: { rec: false, pri: 'low',    gsm: false, wk: [W('website_gap', 'No owned website'), W('thin_service_surface', '1 Yelp review vs deep Google photo library — shallow review base')] },
  15: { rec: false, pri: 'low',    gsm: false, wk: [W('nap_drift', 'Brand split with Vapor City Smoke Shop at adjacent suites'), W('thin_service_surface', 'New 2026 shop, 12 Google reviews — shallow review base')] },
  16: { rec: false, pri: 'hold',   gsm: false, wk: [W('website_gap', 'No owned website'), W('thin_service_surface', 'Directory-only trace, no review depth')] },
  17: { rec: true,  pri: 'low',    gsm: false, wk: [W('website_gap', 'No owned website'), W('single_platform_concentration', '4.9/94 Google reviews; no secondary platform presence')] },
  18: { rec: true,  pri: 'high',   gsm: true,  wk: [W('website_gap', 'No owned website — strongest profile in pool still lacks one')] },
  19: { rec: true,  pri: 'high',   gsm: true,  wk: [W('website_gap', 'No owned website'), W('single_platform_concentration', '4.6/648 Google reviews; no Yelp/Facebook/BBB surface')] },
  20: { rec: false, pri: 'low',    gsm: false, wk: [W('website_gap', 'No owned website'), W('unclaimed_secondary_profiles', 'GBP unclaimed; Birdeye mirror only')] },
};

j.discovered_businesses.forEach((b, i) => {
  const d = D[i];
  if (!d) return;
  b.business_seek_recommended = d.rec;
  b.business_seek_priority = d.pri;
  b.gold_standard_match = d.gsm;
  b.competitive_weaknesses = d.wk;
});

// Wild Bill's: ~4-location owner-operated Lansing-area group = local_chain
// under competitive ownership rules (regional_chain needs 10+/multi-state).
const wb = j.discovered_businesses[19];
wb.ownership_type = 'local_chain';

// Rebuild qualifying set: all discovered minus outside_market / national /
// regional chains. Joost stays (hold is a seek decision, not exclusion).
const EXCLUDE_OWNERSHIP = new Set(['national_chain', 'national_franchise', 'regional_chain']);
j.qualifying_businesses = j.discovered_businesses
  .filter(b => b.location_status !== 'outside_market' && !EXCLUDE_OWNERSHIP.has(b.ownership_type))
  .map(b => JSON.parse(JSON.stringify(b)));

j.candidate_count = j.discovered_businesses.length;
j.qualifying_count = j.qualifying_businesses.length;
j.hold_count = j.qualifying_businesses.filter(b => b.business_seek_priority === 'hold').length;

j.ownership_exclusion_notes =
  'Exclusions are ownership/scale-based, not quality-based: Puff Puff Tobacco (~16 Michigan stores) and A Clean Cigarette (~17 stores) are regional_chain — large multi-store groups beyond local decision reach. Wild Bill\'s Tobacco (~4 Lansing-area stores) is owner-operated and classed local_chain under the competitive rules, so it qualifies and is the market\'s deepest review base (648 Google). Mister-E\'s (~8), Rise (~6), Kloudz/Smoky Supplies (3), Sweet Fire (2), and Vapor City qualify as small-group local chains with reachable owners. Joost Vapor remains in the discovered set at hold priority on low identity confidence.';

j.geographic_classification_notes =
  'inside_city = East Lansing storefronts on the M.A.C./Grand River campus spine and side streets; adjacent_city = Lansing, Okemos, and Meridian storefronts inside the 10-mile retail catchment; metro_area/outside_market candidates were excluded. The category splits between the East Lansing campus corridor and the south-Lansing S Cedar corridor — both are inside the catchment and fully swept.';

// ---- platform_analysis recompute over the 21-candidate discovered pool ----
const NON_NEG = new Set(['canonical_nap', 'hours_present', 'website_present', 'gbp_claimed', 'primary_category', 'nap_consistent', 'apple_listing_exists', 'category_correct']);
const gateFails = {};
let allGatesPass = 0;
for (const b of j.qualifying_businesses) {
  const fails = new Set();
  for (const g of b.gold_standard_gate_results || []) {
    if (!g.passed && NON_NEG.has(g.gate)) fails.add(g.gate);
  }
  if (fails.size === 0) allGatesPass++;
  for (const f of fails) gateFails[f] = (gateFails[f] || 0) + 1;
}
const severity = g => (NON_NEG.has(g) ? 'non_negotiable' : 'recommended');
j.platform_analysis.candidates_meeting_all_gates = allGatesPass;
j.platform_analysis.most_common_gate_failures = Object.entries(gateFails)
  .map(([gate, failed_count]) => ({ gate, failed_count, severity: severity(gate) }))
  .sort((a, b) => b.failed_count - a.failed_count);

// platform presence map (observed during the sweep)
const PRESENCE = {
  google:      ['Campbell\'s Smoke Shop','Legit Vape & Tobacco Co.','Wild Side Smoke Shop','Rise Smoke & Vape Shop','Exscape Smoke Shop & Vapor Lounge','Sweet Fire Tobacco','Kloudz Smoke Shop (Smoky Supplies)','Puff Puff Tobacco','AB SmokeShop','Puffers Tobacco / US GAPS SMOKERS','The Haven Smoke Shop','Smoke City Smoke Shop','Mikho\'s Smoke Shop','Every Day Tobacco','Vapor City Smoke Shop Tobacco & Vape','Vapor City Mini Mart','Smokerz Puff & Pass','Mister-E\'s Vape Shop','Wild Bill\'s Tobacco','A Clean Cigarette'],
  yelp:        ['Sweet Fire Tobacco','Wild Side Smoke Shop','Vapor City Smoke Shop Tobacco & Vape','Mister-E\'s Vape Shop','A Clean Cigarette'],
  facebook:    ['Campbell\'s Smoke Shop','Sweet Fire Tobacco','Wild Side Smoke Shop','Kloudz Smoke Shop (Smoky Supplies)','Vapor City Mini Mart','Smoke City Smoke Shop','Mister-E\'s Vape Shop'],
  bbb:         [],
  apple_maps:  ['Campbell\'s Smoke Shop','Legit Vape & Tobacco Co.','Wild Side Smoke Shop','Rise Smoke & Vape Shop','Exscape Smoke Shop & Vapor Lounge','Sweet Fire Tobacco','Kloudz Smoke Shop (Smoky Supplies)','Puff Puff Tobacco','AB SmokeShop','Puffers Tobacco / US GAPS SMOKERS','The Haven Smoke Shop','Smoke City Smoke Shop','Mikho\'s Smoke Shop','Every Day Tobacco','Vapor City Smoke Shop Tobacco & Vape','Vapor City Mini Mart','Smokerz Puff & Pass','Mister-E\'s Vape Shop','Wild Bill\'s Tobacco','A Clean Cigarette'],
  bing:        ['Campbell\'s Smoke Shop','Legit Vape & Tobacco Co.','Wild Side Smoke Shop','Rise Smoke & Vape Shop','Exscape Smoke Shop & Vapor Lounge','Sweet Fire Tobacco','Kloudz Smoke Shop (Smoky Supplies)','Puff Puff Tobacco','AB SmokeShop','Puffers Tobacco / US GAPS SMOKERS','The Haven Smoke Shop','Smoke City Smoke Shop','Mikho\'s Smoke Shop','Every Day Tobacco','Vapor City Smoke Shop Tobacco & Vape','Vapor City Mini Mart','Smokerz Puff & Pass','Mister-E\'s Vape Shop','Wild Bill\'s Tobacco','A Clean Cigarette'],
};
const N = j.discovered_businesses.length;
const MEETS = { google: 7, yelp: 1, facebook: 2, bbb: 0, apple_maps: 0, bing: 0 };
const COMMON_FAIL = {
  google:      [{ gate: 'website_present', failed_count: 14 }, { gate: 'gbp_claimed', failed_count: 9 }, { gate: 'primary_category', failed_count: 4 }],
  yelp:        [{ gate: 'yelp_claimed', failed_count: 4 }, { gate: 'review_count', failed_count: 4 }, { gate: 'primary_category', failed_count: 1 }],
  facebook:    [{ gate: 'fb_page_exists', failed_count: 5 }, { gate: 'cover_photo', failed_count: 4 }, { gate: 'recent_activity', failed_count: 5 }],
  bbb:         [{ gate: 'bbb_profile_exists', failed_count: 21 }],
  apple_maps:  [{ gate: 'category_correct', failed_count: 7 }, { gate: 'hours_synced', failed_count: 11 }],
  bing:        [{ gate: 'nap_consistent', failed_count: 9 }, { gate: 'bing_listing_exists', failed_count: 7 }],
};
j.platform_analysis.platform_breakdown = Object.entries(PRESENCE).map(([platform, names]) => ({
  platform,
  present_count: names.length,
  absent_count: N - names.length,
  meets_gold_standard_count: MEETS[platform] || 0,
  common_gate_failures: COMMON_FAIL[platform] || [],
}));
j.platform_analysis.outreach_recommendation = {
  primary_platform: 'google',
  platform_rationale: 'Google is where this category\'s reputation activity concentrates — 20/21 candidates carry a GBP and review depth runs 1-648 — and where the benchmark leaders are measured. The most fixable gap is website_present (14 qualifying candidates lack an owned site) plus gbp_claimed gaps on the mid-tier; closing those moves a candidate toward the Campbell + Legit + Rise standard.',
  platform_specific_opportunities: [
    { platform: 'google', opportunity: '14 qualifying candidates lack a functional owned website; several already run Shopify/Saucey/GoDaddy surfaces that could be promoted to real sites', evidence_summary: 'Kloudz (myshopify+Saucey), Rise (GoDaddy template), Vapor City Mini Mart and AB SmokeShop (owned sites) show the gap is closable' },
    { platform: 'yelp', opportunity: 'Only Mister-E\'s has a claimed Yelp page in the whole market; claimed-Yelp + attribute chips is an open benchmark lane', evidence_summary: 'Mister-E\'s claimed Yelp (3.9/11, full attribute chips) is the only verified claim — the Yelp gate set is effectively uncontested' },
    { platform: 'facebook', opportunity: '7 candidates have pages but recent_activity fails dominate; posting cadence is the weakest benchmark axis', evidence_summary: 'fb_page_exists fails for 5 candidates and recent_activity fails for 5 — pages exist as NAP anchors, not engagement surfaces' },
    { platform: 'bbb', opportunity: 'Zero candidates have a BBB profile — an entirely unclaimed trust surface for the category', evidence_summary: 'bbb_profile_exists fails for all 21 candidates; AB SmokeShop\'s advertised \'certified seller\' status could anchor the first profile' },
  ],
  recommended_platform_focus: 'google',
  primary_angle: 'Benchmark gap: the market leaders win on Google review depth + owned sites; mid-tier shops have the reviews but not the site or the claimed secondary profiles — the pitch is closing the last mile to the Campbell\'s/Legit standard.',
  suggested_call_to_action: 'Claim and complete your Google profile, stand up a real website, and claim your Yelp page — the three moves every market leader already has.',
};

// ---- suggested_reasons / suggested_signals: keep brand-family split (still
// the load-bearing competitive pattern) and add a name-variant reconciliation
// note inside the existing reason's expected vectors.
j.suggested_reasons = j.suggested_reasons || [];
j.suggested_signals = j.suggested_signals || [];

// ---- scan_contract: keep ledger; ensure Wild Bill's key present in
// added_this_pass and reconciliation ----
const wbKey = 'wild-bills-tobacco--lansing-mi';
if (!j.scan_contract.reconciliation.added_this_pass.includes(wbKey)) {
  j.scan_contract.reconciliation.added_this_pass.push(wbKey);
}
// Mister-E's (Okemos) was missed in the emerging ledger's candidate_keys —
// its city is Okemos = ZIP 48864 on the W Saginaw Hwy corridor. Patch the
// two rows it belongs to.
const slug = s => s.toLowerCase().replace(/'s\b/g, 's').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const meKey = `${slug("Mister-E's Vape Shop")}--okemos-mi`;
for (const row of j.scan_contract.sweep_ledger) {
  if (row.unit_id === 'zip:48864') {
    row.status = 'executed_with_findings';
    row.findings_count = 1;
    row.candidate_keys = [meKey];
  }
  if (row.unit_id === 'corridor:w-saginaw-hwy' && !row.candidate_keys.includes(meKey)) {
    row.candidate_keys.push(meKey);
    row.findings_count = row.candidate_keys.length;
  }
}
// fix coverage_attestation counts for the zip status flip
j.scan_contract.coverage_attestation.units_executed_empty -= 1;
j.scan_contract.coverage_attestation.units_executed += 0; // executed stays same total

// ensure every discovered business appears in some ledger candidate_keys
const ledgerKeys = new Set();
for (const row of j.scan_contract.sweep_ledger) for (const k of row.candidate_keys || []) ledgerKeys.add(k);
const missing = j.discovered_businesses
  .map(b => `${slug(b.business_name)}--${slug(b.city)}-${b.state.toLowerCase()}`)
  .filter(k => !ledgerKeys.has(k));
if (missing.length) console.log('WARN missing ledger keys:', missing);

fs.writeFileSync(OUT, JSON.stringify(j, null, 2));
console.log(`written ${j.discovered_businesses.length} discovered, ${j.qualifying_businesses.length} qualifying, ${j.hold_count} holds`);
