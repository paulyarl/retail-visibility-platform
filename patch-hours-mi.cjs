// Patch East Lansing + Livonia smoke-shop discovery JSONs with verified hours
// (+ phone/website/rating where confirmed) for candidates whose report_evidence
// recorded hours as not_found during the original run. Same contract as
// patch-hours-indy.cjs. Overnight closes use next-day times ("04:00"/"01:00")
// since the day grid stores one open/close pair per day.
const fs = require('fs');
const TODAY = '2026-12-30';
const TZ = 'America/Detroit';

const FILES = [
  'east-lansing-smoke-shop-competitive-discovery.json',
  'east-lansing-smoke-shop-emerging-discovery.json',
  'livonia-smoke-shop-competitive-discovery.json',
  'livonia-smoke-shop-emerging-discovery-final.json',
];

const day = (open, close) => ({ open, close, closed: false });
const grid = (spec) => {
  const g = { timezone: TZ };
  for (const [k, v] of Object.entries(spec)) g[k] = v === 'closed' ? { open: '00:00', close: '00:00', closed: true } : day(...v.split('-'));
  return g;
};

// match: exact business_name. hoursSpec 'HH:MM-HH:MM' | 'closed'.
// fields fill only null/empty. prov appended to discovery_provenance when absent.
const PATCHES = [
  // ── East Lansing ────────────────────────────────────────────────────
  {
    match: "Wild Bill's Tobacco",
    hours: grid({
      monday: '09:00-20:00', tuesday: '09:00-20:00', wednesday: '09:00-20:00',
      thursday: '09:00-20:00', friday: '09:00-20:00', saturday: '09:00-20:00',
      sunday: '10:00-18:00',
    }),
    fields: { phone: '(517) 483-2200', website: 'https://wildbillstobacco.com/' },
    evidence: { hoursObs: { source_name: 'wildbillstobacco.com (first-party chain locator)', source_url: 'https://wildbillstobacco.com/locations/wild-bills-of-lansing-3/' }, prov: { source: 'wildbillstobacco.com', role: 'first_party', url: 'https://wildbillstobacco.com/locations/wild-bills-of-lansing-3/', evidence_types: ['hours', 'phone', 'website'] } },
    note: 'Hours verified 2026-12-30 from the chain\'s own location page for 3020 E Saginaw St: Mon-Sat 9AM-8PM, Sun 10AM-6PM. Chain also operates a W Saginaw Hwy Lansing store and Saginaw stores with different hours.',
  },
  {
    match: 'Sweet Fire Tobacco',
    hours: grid({
      monday: '09:00-20:00', tuesday: '09:00-20:00', wednesday: '09:00-20:00',
      thursday: '09:00-20:00', friday: '09:00-21:00', saturday: '09:00-21:00',
      sunday: '10:00-19:00',
    }),
    fields: { phone: '(517) 318-6359', website: 'http://sweetfiretobacco.com/', rating: 3.7, review_count: 27 },
    evidence: { hoursObs: { source_name: 'sweetfiretobacco.com (first-party)', source_url: 'https://sweetfiretobacco.com/locations/east-lansing/' }, prov: { source: 'sweetfiretobacco.com', role: 'first_party', url: 'https://sweetfiretobacco.com/locations/east-lansing/', evidence_types: ['hours', 'phone', 'website', 'reviews'] } },
    note: 'Hours verified 2026-12-30 from first-party location page: Mon-Thu 9AM-8PM, Fri-Sat 9AM-9PM, Sun 10AM-7PM (Yelp + exa agree; exa notes Fri/Sat close 9PM on its mirror).',
  },
  {
    match: "Mikho's Smoke Shop",
    hours: grid({
      monday: '10:00-18:00', tuesday: '10:00-18:00', wednesday: '10:00-18:00',
      thursday: '10:00-18:00', friday: '10:00-18:00', saturday: '10:00-18:00',
      sunday: 'closed',
    }),
    fields: { phone: '(517) 882-9710', rating: 5.0, review_count: 150 },
    evidence: { hoursObs: { source_name: 'shisha.com', source_url: 'https://www.shisha.com/listing/michigan/lansing/mikhos-smoke-shop/' }, prov: { source: 'shisha.com', role: 'hours_verification', url: 'https://www.shisha.com/listing/michigan/lansing/mikhos-smoke-shop/', evidence_types: ['hours', 'phone', 'reviews'] } },
    note: 'Hours verified 2026-12-30: Mon-Sat 10AM-6PM, Sun closed — consistent across shisha.com, loc8nearme, exa, puffingbird.',
  },
  {
    match: 'Rise Smoke & Vape Shop',
    hours: grid({
      monday: '11:00-19:00', tuesday: '11:00-19:00', wednesday: '11:00-19:00',
      thursday: '11:00-19:00', friday: '11:00-19:00', saturday: '11:00-19:00',
      sunday: '11:00-19:00',
    }),
    fields: { phone: '(517) 977-8501' },
    evidence: { hoursObs: { source_name: 'shisha.com', source_url: 'https://www.shisha.com/listing/michigan/east-lansing/rise-smokevape-shop/' }, prov: { source: 'shisha.com', role: 'hours_verification', url: 'https://www.shisha.com/listing/michigan/east-lansing/rise-smokevape-shop/', evidence_types: ['hours', 'phone'] } },
    note: 'Hours verified 2026-12-30: daily 11AM-7PM per shisha.com, sativauniversity, smokeshopsnearby. Older GBP-derived mirrors (bizarchive, puffingbird) show M-Th 10AM-9PM / F-Sa 10AM-10PM / Su 10AM-9PM — likely stale; newer sources agree on 11-7 daily.',
  },
  {
    match: 'Joost Vapor',
    hours: grid({
      monday: '09:00-21:00', tuesday: '09:00-21:00', wednesday: '09:00-21:00',
      thursday: '09:00-21:00', friday: '09:00-21:00', saturday: '09:00-21:00',
      sunday: '12:00-17:00',
    }),
    fields: { phone: '(517) 347-7650', rating: 4.6, review_count: 72 },
    evidence: { hoursObs: { source_name: 'vapersmap.com', source_url: 'https://www.vapersmap.com/shops/joost-vapor-6334-west-saginaw-highway-suite-e-lansing' }, prov: { source: 'vapersmap.com', role: 'hours_verification', url: 'https://www.vapersmap.com/shops/joost-vapor-6334-west-saginaw-highway-suite-e-lansing', evidence_types: ['hours', 'phone', 'reviews'] } },
    note: 'Hours verified 2026-12-30: Mon-Sat 9AM-9PM, Sun noon-5PM — vapersmap, dexknows, two-pos, superpages agree. (dexknows lists alt phone 517-230-2721; vapersmap/two-pos show 517-347-7650.)',
  },
  {
    match: 'Smokerz Puff & Pass',
    hours: grid({
      monday: '09:00-23:00', tuesday: '09:00-23:00', wednesday: '09:00-23:00',
      thursday: '09:00-23:00', friday: '09:00-23:00', saturday: '09:00-23:00',
      sunday: '10:00-22:00',
    }),
    fields: { phone: '(517) 220-2173', rating: 4.9, review_count: 94 },
    evidence: { hoursObs: { source_name: 'exa.ai (GBP-derived)', source_url: 'https://exa.ai/library/place/f4ykchh2w00' }, prov: { source: 'exa.ai', role: 'hours_verification', url: 'https://exa.ai/library/place/f4ykchh2w00', evidence_types: ['hours', 'phone', 'reviews'] } },
    note: 'Hours verified 2026-12-30: Mon-Sat 9AM-11PM, Sun 10AM-10PM — exa, shisha.com, smokeshopsnearby agree (zmenu shows slightly earlier closes; minority).',
  },
  {
    match: 'Vapor City Mini Mart',
    hours: grid({
      monday: '07:00-23:00', tuesday: '07:00-23:00', wednesday: '07:00-23:00',
      thursday: '07:00-23:00', friday: '07:00-23:00', saturday: '07:00-23:00',
      sunday: '07:00-23:00',
    }),
    fields: { phone: '(517) 705-6054', website: 'https://minimartlansing.com/', rating: 4.7, review_count: 19 },
    evidence: { hoursObs: { source_name: 'minimartlansing.com (first-party)', source_url: 'https://www.minimartlansing.com/about_us' }, prov: { source: 'minimartlansing.com', role: 'first_party', url: 'https://www.minimartlansing.com/about_us', evidence_types: ['hours', 'phone', 'website', 'reviews'] } },
    note: 'Hours verified 2026-12-30: open daily 7AM-11PM — first-party site, exa, shisha.com, smokeshopsnearby all agree. Distinct from Vapor City Smoke Shop at 2515 W Jolly Rd (different storefront, already has hours).',
  },
  {
    match: 'Wild Side Smoke Shop',
    hours: grid({
      monday: '09:00-22:00', tuesday: '09:00-22:00', wednesday: '09:00-22:00',
      thursday: '09:00-22:00', friday: '09:00-23:00', saturday: '09:00-23:00',
      sunday: '09:00-22:00',
    }),
    fields: { phone: '(517) 580-4833', rating: 4.4, review_count: 225 },
    evidence: { hoursObs: { source_name: 'exa.ai (GBP-derived)', source_url: 'https://exa.ai/library/place/qftm60nxrgx' }, prov: { source: 'exa.ai', role: 'hours_verification', url: 'https://exa.ai/library/place/qftm60nxrgx', evidence_types: ['hours', 'phone', 'reviews'] } },
    note: 'Hours verified 2026-12-30: M-Th 9AM-10PM, F-Sa 9AM-11PM, Sun 9AM-10PM — exa, Yelp, loc8nearme, Apple Maps agree.',
  },
  {
    match: 'Every Day Tobacco',
    hours: grid({
      monday: '09:00-20:00', tuesday: '09:00-20:00', wednesday: '09:00-20:00',
      thursday: '09:00-20:00', friday: '09:00-20:00', saturday: '09:00-20:00',
      sunday: '09:00-19:00',
    }),
    fields: { phone: '(517) 580-4620', website: 'https://everydaytobacco.com/', rating: 4.9, review_count: 341 },
    evidence: { hoursObs: { source_name: 'shisha.com', source_url: 'https://www.shisha.com/listing/michigan/lansing/every-day-tobacco/' }, prov: { source: 'shisha.com', role: 'hours_verification', url: 'https://www.shisha.com/listing/michigan/lansing/every-day-tobacco/', evidence_types: ['hours', 'phone', 'website', 'reviews'] } },
    note: 'Hours verified 2026-12-30: M-Sa 9AM-8PM, Sun 9AM-7PM — shisha.com, exa, smokeshopsnearby, sativauniversity, lansingguide agree. Ste B at 1824 S Pennsylvania Ave.',
  },
  {
    match: 'Exscape Smoke Shop & Vapor Lounge',
    hours: grid({
      monday: '11:00-21:00', tuesday: '11:00-21:00', wednesday: '11:00-21:00',
      thursday: '11:00-21:00', friday: '11:00-22:00', saturday: '11:00-22:00',
      sunday: '11:00-19:00',
    }),
    fields: { phone: '(517) 253-7266', rating: 3.6, review_count: 25 },
    evidence: { hoursObs: { source_name: 'cannapages.com', source_url: 'https://cannapages.com/vape-shops/exscape-1/' }, prov: { source: 'cannapages.com', role: 'hours_verification', url: 'https://cannapages.com/vape-shops/excape-1/', evidence_types: ['hours', 'phone', 'reviews'] } },
    note: 'Hours verified 2026-12-30: Su 11AM-7PM, M-Th 11AM-9PM, F-Sa 11AM-10PM — cannapages, vapersmap, roadtrippers, puffingbird, tellows agree.',
  },
  {
    match: 'A Clean Cigarette',
    hours: grid({
      monday: '09:00-20:00', tuesday: '09:00-20:00', wednesday: '09:00-20:00',
      thursday: '09:00-20:00', friday: '09:00-20:00', saturday: '09:00-20:00',
      sunday: '12:00-17:00',
    }),
    fields: { phone: '(517) 993-6650' },
    evidence: { hoursObs: { source_name: 'vapersmap.com', source_url: 'https://www.vapersmap.com/shops/a-clean-cigarette-2110-north-larch-street-lansing' }, prov: { source: 'vapersmap.com', role: 'hours_verification', url: 'https://www.vapersmap.com/shops/a-clean-cigarette-2110-north-larch-street-lansing', evidence_types: ['hours', 'phone'] } },
    note: 'Hours verified 2026-12-30: Mon-Sat 9AM-8PM, Sun noon-5PM — vapersmap, SuperPages, Birdeye, two-pos, MapQuest agree.',
  },
  // ── Livonia metro area ──────────────────────────────────────────────
  {
    match: "Joe's Smoke Shop",
    hours: grid({
      monday: '09:00-19:30', tuesday: '09:00-19:30', wednesday: '09:00-19:30',
      thursday: '09:00-19:30', friday: '09:00-19:30', saturday: '09:00-19:30',
      sunday: '10:00-18:00',
    }),
    fields: { phone: '(313) 286-3444', rating: 4.8, review_count: 50 },
    evidence: { hoursObs: { source_name: 'shisha.com', source_url: 'https://www.shisha.com/listing/michigan/redford-township/joes-smoke-shop/' }, prov: { source: 'shisha.com', role: 'hours_verification', url: 'https://www.shisha.com/listing/michigan/redford-township/joes-smoke-shop/', evidence_types: ['hours', 'phone', 'reviews'] } },
    note: 'Hours verified 2026-12-30: Mon-Sat 9AM-7:30PM, Sun 10AM-6PM — shisha.com, exa, smokeshopsnearby agree. ADDRESS FLAG: all sources place Joe\'s Smoke Shop at 25760 Joy Rd, Redford Township 48239 — discovery recorded 25501 W Warren Ave; same name/city/ZIP, different street. Needs address correction.',
  },
  {
    match: 'Smoke Stop',
    hours: grid({
      monday: '10:00-04:00', tuesday: '10:00-04:00', wednesday: '10:00-04:00',
      thursday: '10:00-04:00', friday: '10:00-04:00', saturday: '10:00-04:00',
      sunday: '10:00-04:00',
    }),
    fields: { phone: '(313) 436-5151', website: 'http://shopsmokestop.com/', rating: 4.6, review_count: 176 },
    evidence: { hoursObs: { source_name: 'exa.ai (GBP-derived)', source_url: 'https://exa.ai/library/place/s5d0rhpks5s' }, prov: { source: 'exa.ai', role: 'hours_verification', url: 'https://exa.ai/library/place/s5d0rhpks5s', evidence_types: ['hours', 'phone', 'website', 'reviews'] } },
    note: 'Hours verified 2026-12-30: open daily 10AM-4AM next day (overnight — close recorded as 04:00). exa, Apple Maps, loc8nearme, own site agree. ADDRESS FLAG: sources place Smoke Stop at 24606 Ford Rd Ste C, Dearborn Heights 48127 — discovery recorded 8530 N Telegraph Rd; same city/ZIP, different street. Needs address correction.',
  },
  {
    match: 'Smoky Moe Vape & Smoke Shop',
    hours: grid({
      monday: '08:00-23:00', tuesday: '08:00-23:00', wednesday: '08:00-23:00',
      thursday: '08:00-23:00', friday: '08:00-23:00', saturday: '08:00-23:00',
      sunday: '09:00-23:00',
    }),
    fields: { phone: '(734) 744-7149', website: 'https://smokeymoes.com/', rating: 4.9, review_count: 145 },
    evidence: { hoursObs: { source_name: 'smokeymoes.com (first-party)', source_url: 'https://smokeymoes.com/' }, prov: { source: 'smokeymoes.com', role: 'first_party', url: 'https://smokeymoes.com/', evidence_types: ['hours', 'phone', 'website', 'reviews'] } },
    note: 'Hours verified 2026-12-30: M-Sa 8AM-11PM, Sun 9AM-11PM per first-party site + location.com + sativauniversity. exa/Apple Maps show M-F 7:30AM open — minor open-time conflict, close agrees.',
  },
  {
    match: 'Vape Mart',
    hours: grid({
      monday: '09:30-20:30', tuesday: '09:30-20:30', wednesday: '09:30-20:30',
      thursday: '09:30-20:30', friday: '09:30-20:30', saturday: '09:00-21:00',
      sunday: '11:00-18:00',
    }),
    fields: { phone: '(313) 286-3200', website: 'https://www.vapemartllc.com/', rating: 4.9, review_count: 166 },
    evidence: { hoursObs: { source_name: 'vapemartllc.com (first-party)', source_url: 'https://vapemartllc.com/' }, prov: { source: 'vapemartllc.com', role: 'first_party', url: 'https://vapemartllc.com/', evidence_types: ['hours', 'phone', 'website', 'reviews'] } },
    note: 'Hours verified 2026-12-30: M-F 9:30AM-8:30PM, Sat 9AM-9PM, Sun 11AM-6PM — first-party site, exa, shisha.com, smokeshopsnearme agree.',
  },
  {
    match: 'City Smoker',
    hours: grid({
      monday: '09:00-20:00', tuesday: '09:00-20:00', wednesday: '09:00-20:00',
      thursday: '09:00-20:00', friday: '09:00-20:00', saturday: '09:00-20:00',
      sunday: '10:00-18:00',
    }),
    fields: { phone: '(734) 329-2170', website: 'http://city-smoker.com/', rating: 4.3, review_count: 178 },
    evidence: { hoursObs: { source_name: 'exa.ai (GBP-derived)', source_url: 'https://exa.ai/library/place/pkn4ldbz7m9' }, prov: { source: 'exa.ai', role: 'hours_verification', url: 'https://exa.ai/library/place/pkn4ldbz7m9', evidence_types: ['hours', 'phone', 'website', 'reviews'] } },
    note: 'Hours verified 2026-12-30 for the 240 N Wayne Rd store: M-Sa 9AM-8PM, Sun 10AM-6PM — exa, roadtrippers, MapQuest, loc8nearme agree. Separate City Smoker II at 32951 Warren Rd is a different record.',
  },
  {
    match: 'Infinite Clouds Smoke & Vape',
    hours: grid({
      monday: '08:00-22:00', tuesday: '08:00-22:00', wednesday: '08:00-22:00',
      thursday: '08:00-22:00', friday: '08:00-22:00', saturday: '09:00-21:00',
      sunday: '10:00-21:00',
    }),
    fields: { phone: '(734) 644-5050', website: 'https://infinitecloudsmokers.com/', rating: 5.0, review_count: 175 },
    evidence: { hoursObs: { source_name: 'exa.ai (GBP-derived)', source_url: 'https://exa.ai/library/place/l8jlxy0zy41' }, prov: { source: 'exa.ai', role: 'hours_verification', url: 'https://exa.ai/library/place/l8jlxy0zy41', evidence_types: ['hours', 'phone', 'website', 'reviews'] } },
    note: 'Hours verified 2026-12-30: M-F 8AM-10PM, Sat 9AM-9PM, Sun 10AM-9PM per exa + Yelp (GBP-derived). First-party site lists slightly different times (M-Th 9AM open) — GBP grid preferred.',
  },
  {
    match: 'Westland Hookah And Tobacco',
    hours: grid({
      monday: '08:00-24:00', tuesday: '08:00-24:00', wednesday: '08:00-24:00',
      thursday: '08:00-24:00', friday: '08:00-01:00', saturday: '08:00-01:00',
      sunday: '08:00-24:00',
    }),
    fields: { phone: '(734) 398-1824', rating: 4.9, review_count: 251 },
    evidence: { hoursObs: { source_name: 'exa.ai (GBP-derived)', source_url: 'https://exa.ai/library/place/pc91dfgdtrn' }, prov: { source: 'exa.ai', role: 'hours_verification', url: 'https://exa.ai/library/place/pc91dfgdtrn', evidence_types: ['hours', 'phone', 'reviews'] } },
    note: 'Hours verified 2026-12-30: M-Th 8AM-midnight, F-Sa 8AM-1AM next day (overnight — close recorded as 01:00), Sun 8AM-midnight — exa + shisha.com agree. Older Yahoo/Fivestars listings show 11AM opens — stale.',
  },
  {
    match: 'Metro Smokers & Vape',
    hours: grid({
      monday: '09:00-20:00', tuesday: '09:00-20:00', wednesday: '09:00-20:00',
      thursday: '09:00-20:00', friday: '09:00-20:00', saturday: '09:00-20:00',
      sunday: '10:00-19:00',
    }),
    fields: { phone: '(734) 266-7008', website: 'https://www.metrosmokersshop.com/', rating: 4.7, review_count: 132 },
    evidence: { hoursObs: { source_name: 'metrosmokersshop.com (first-party)', source_url: 'https://www.metrosmokersshop.com/' }, prov: { source: 'metrosmokersshop.com', role: 'first_party', url: 'https://www.metrosmokersshop.com/', evidence_types: ['hours', 'phone', 'website', 'reviews'] } },
    note: 'Hours verified 2026-12-30: M-Sa 9AM-8PM, Sun 10AM-7PM — first-party site, exa, smokeshops.com agree. ADDRESS FLAG: sources place Metro Smokers at 8155 N Middlebelt Rd, Westland 48185 — discovery recorded 35120 Warren Rd; same city/ZIP, different street. Needs address correction.',
  },
  {
    match: 'The Smoke Shop of Livonia',
    hours: grid({
      monday: '08:30-21:00', tuesday: '08:30-21:00', wednesday: '08:30-21:00',
      thursday: '08:30-21:00', friday: '08:30-21:00', saturday: '08:30-21:00',
      sunday: '10:00-18:00',
    }),
    fields: { phone: '(248) 987-4159', rating: 4.8, review_count: 103 },
    evidence: { hoursObs: { source_name: 'exa.ai (GBP-derived)', source_url: 'https://exa.ai/library/place/drhp4th6ltv' }, prov: { source: 'exa.ai', role: 'hours_verification', url: 'https://exa.ai/library/place/drhp4th6ltv', evidence_types: ['hours', 'phone', 'reviews'] } },
    note: 'Hours verified 2026-12-30: M-Sa 8:30AM-9PM, Sun 10AM-6PM — YellowPages, SuperPages, DexKnows, exa agree.',
  },
  {
    match: 'Taylor Smoke & Vape',
    hours: grid({
      monday: '09:00-23:00', tuesday: '09:00-23:00', wednesday: '09:00-23:00',
      thursday: '09:00-23:00', friday: '09:00-24:00', saturday: '09:00-24:00',
      sunday: '09:00-23:00',
    }),
    fields: { phone: '(313) 722-4520', website: 'https://taylorsmoke.com/', rating: 4.9, review_count: 611 },
    evidence: { hoursObs: { source_name: 'exa.ai (GBP-derived)', source_url: 'https://exa.ai/library/place/ggjljmzcmrq' }, prov: { source: 'exa.ai', role: 'hours_verification', url: 'https://exa.ai/library/place/ggjljmzcmrq', evidence_types: ['hours', 'phone', 'website', 'reviews'] } },
    note: 'Hours verified 2026-12-30: M-Th 9AM-11PM, F-Sa 9AM-midnight, Sun 9AM-11PM — exa, loc8nearme, roadtrippers, smokeshopsnearby agree.',
  },
];

// Left null deliberately — mirrors conflict.
const NOTES_ONLY = {
  'Legit Vape & Tobacco Co.': 'Re-checked 2026-12-30: hours sources conflict — exa shows Tue 5PM-12AM / Wed 3PM-12AM / Thu 6PM-12AM / Fri-Sun 3PM-12AM / Mon closed; smokeshopsnearme (Google, checked 2026-12-09) shows different evening times; shisha.com shows mostly closed with only Sun 6PM-12AM. No reliable grid — hours left null.',
};

function fillMissing(obj, key, val) {
  if (obj[key] === null || obj[key] === undefined || obj[key] === '') obj[key] = val;
}

for (const file of FILES) {
  if (!fs.existsSync(file)) { console.log('MISSING FILE:', file); continue; }
  const d = JSON.parse(fs.readFileSync(file, 'utf8'));
  const all = [...(d.discovered_businesses || []), ...(d.qualifying_businesses || [])];
  const reportRows = d.report_evidence || [];
  let patched = 0, notes = 0;

  for (const p of PATCHES) {
    let hit = 0;
    for (const b of all) {
      if (b.business_name !== p.match) continue;
      hit++;
      b.hours = p.hours;
      for (const [k, v] of Object.entries(p.fields)) fillMissing(b, k, v);
      const prov = Array.isArray(b.discovery_provenance) ? b.discovery_provenance : (b.discovery_provenance = []);
      if (!prov.some((s) => s.source === p.evidence.prov.source)) prov.push({ ...p.evidence.prov, accessed_at: TODAY });
    }
    for (const row of reportRows.filter((r) => r.business_name === p.match)) {
      const obs = row.report_evidence?.observations || [];
      for (const h of obs.filter((o) => o.field === 'hours')) {
        h.state = 'observed';
        h.value = JSON.stringify(p.hours);
        h.source_name = p.evidence.hoursObs.source_name;
        h.source_url = p.evidence.hoursObs.source_url;
        h.observed_at = TODAY;
        h.notes = p.note;
      }
    }
    if (hit) patched += hit; else console.log(`  NO MATCH in ${file}: ${p.match}`);
  }

  for (const [name, note] of Object.entries(NOTES_ONLY)) {
    for (const row of reportRows.filter((r) => r.business_name === name)) {
      const obs = row.report_evidence?.observations || [];
      for (const h of obs.filter((o) => o.field === 'hours')) { h.notes = note; notes++; }
    }
  }

  fs.writeFileSync(file, JSON.stringify(d, null, 2) + '\n');
  console.log(`${file}: ${patched} candidate records patched, ${notes} notes`);
}
