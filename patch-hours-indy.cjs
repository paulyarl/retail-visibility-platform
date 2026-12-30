// Patch indianapolis-smoke-shop-emerging-discovery.json with verified hours
// (+ phone/website/rating where confirmed) for candidates whose report_evidence
// recorded hours as not_found during the original run.
const fs = require('fs');
const path = 'indianapolis-smoke-shop-emerging-discovery.json';
const d = JSON.parse(fs.readFileSync(path, 'utf8'));
const TODAY = '2026-12-30';
const TZ = 'America/Indiana/Indianapolis';

const day = (open, close) => ({ open, close, closed: false });
const grid = (spec) => {
  const g = { timezone: TZ };
  for (const [k, v] of Object.entries(spec)) g[k] = v === 'closed' ? { open: '00:00', close: '00:00', closed: true } : day(...v.split('-'));
  return g;
};

// name-match -> patch. hoursSpec uses 'HH:MM-HH:MM' or 'closed'.
const PATCHES = [
  {
    match: 'Eastside Tobacco',
    hours: grid({
      monday: '08:00-20:00', tuesday: '08:00-20:00', wednesday: '08:00-20:00',
      thursday: '08:00-20:00', friday: '08:00-20:00', saturday: '08:00-20:00',
      sunday: '10:00-17:00',
    }),
    fields: { phone: '(317) 890-9600', website: 'http://www.eastsidetobacco.com', rating: 4.6, review_count: 99 },
    evidence: { hoursObs: { source_name: 'shisha.com', source_url: 'https://www.shisha.com/listing/indiana/indianapolis/eastside-tobacco-cigars-smoke-shop/' }, prov: { source: 'shisha.com', role: 'hours_verification', url: 'https://www.shisha.com/listing/indiana/indianapolis/eastside-tobacco-cigars-smoke-shop/', evidence_types: ['hours', 'phone', 'website', 'reviews'] } },
    note: 'Hours verified 2026-12-30: Mon-Sat 8AM-8PM, Sun 10AM-5PM (shisha.com, loc8nearme, cigarlounges agree). Address is 10044 E 10th St, ZIP 46229 (Warren).',
  },
  {
    match: 'Indy Smoke Time',
    hours: grid({
      monday: '09:00-22:00', tuesday: '09:00-22:00', wednesday: '09:00-22:00',
      thursday: '09:00-22:00', friday: '09:00-23:00', saturday: '09:00-23:00',
      sunday: '10:00-22:00',
    }),
    fields: { phone: '(317) 723-3107', website: 'https://indysmoketimes.com/', rating: 5.0, review_count: 90 },
    evidence: { hoursObs: { source_name: 'Google Business Profile (via exa.ai mirror)', source_url: 'https://exa.ai/library/place/mblrp8bcv8l' }, prov: { source: 'Google Business Profile (via exa.ai mirror)', role: 'hours_verification', url: 'https://exa.ai/library/place/mblrp8bcv8l', evidence_types: ['hours', 'phone', 'website', 'reviews'] } },
    note: 'Hours verified 2026-12-30 for the 11725 Fox Rd Ste 200 (Castleton) location: M-Th 9AM-10PM, F-Sa 9AM-11PM, Sun 10AM-10PM (GBP-derived). Second location at 6034 E 82nd St has different hours (M-Th 9-10, F-Sa 9-11, Su 9-10) and phone (317) 437-7035.',
  },
  {
    match: 'The Cigar Box Indianapolis',
    hours: grid({
      monday: '10:00-19:00', tuesday: '10:00-19:00', wednesday: '10:00-19:00',
      thursday: '10:00-19:00', friday: '10:00-19:00', saturday: '10:00-17:00',
      sunday: '12:00-16:00',
    }),
    fields: { phone: '(317) 841-9992', website: 'http://www.thecigarboxonline.com/', rating: 4.9, review_count: 173 },
    evidence: { hoursObs: { source_name: 'thecigarboxonline.com (first-party)', source_url: 'https://www.thecigarboxonline.com/' }, prov: { source: 'thecigarboxonline.com', role: 'first_party', url: 'https://www.thecigarboxonline.com/', evidence_types: ['hours', 'phone', 'website', 'reviews'] } },
    note: 'Hours verified 2026-12-30 from the business\'s own site: Mon-Fri 10AM-7PM, Sat 10AM-5PM, Sun Noon-4PM (holiday hours also published). Part of a 3-location local group (Indy + Carmel + Westfield lounge).',
  },
  {
    match: 'The Smoke Shoppe / Smoker Friendly',
    hours: grid({
      monday: '08:00-20:00', tuesday: '08:00-20:00', wednesday: '08:00-20:00',
      thursday: '08:00-20:00', friday: '08:00-20:00', saturday: '09:00-20:00',
      sunday: '10:00-18:00',
    }),
    fields: { website: 'https://sfsmokinrewards.com/', rating: 4.1, review_count: 818 },
    evidence: { hoursObs: { source_name: 'shisha.com', source_url: 'https://www.shisha.com/listing/indiana/indianapolis/smoker-friendly-6411-e-washington-st/' }, prov: { source: 'shisha.com', role: 'hours_verification', url: 'https://www.shisha.com/listing/indiana/indianapolis/smoker-friendly-6411-e-washington-st/', evidence_types: ['hours', 'website', 'reviews'] } },
    note: 'Hours verified 2026-12-30: Mon-Fri 8AM-8PM, Sat 9AM-8PM, Sun 10AM-6PM — consistent across shisha.com, loc8nearme, Waze, and GBP-derived mirrors. Rating 4.1/818 reviews.',
  },
  {
    match: "Sam's Food Mart & Tobacco",
    hours: grid({
      monday: '06:30-22:00', tuesday: '06:30-22:00', wednesday: '06:30-22:00',
      thursday: '06:30-22:00', friday: '06:30-22:00',
    }),
    fields: { phone: '(317) 354-8478' },
    evidence: { hoursObs: { source_name: 'YellowPages', source_url: 'https://www.yellowpages.com/indianapolis-in/mip/sams-food-mart-tobacco-480055629' }, prov: { source: 'YellowPages', role: 'hours_verification', url: 'https://www.yellowpages.com/indianapolis-in/mip/sams-food-mart-tobacco-480055629', evidence_types: ['hours', 'phone'] } },
    note: 'Hours verified 2026-12-30: Mon-Fri 6:30AM-10PM confirmed on YellowPages, localsearch, timetoopen. Weekend hours not published on any source — Saturday/Sunday omitted rather than guessed.',
  },
  {
    match: 'My Vapor Vice',
    hours: grid({
      monday: '10:00-20:00', tuesday: '10:00-20:00', wednesday: '10:00-20:00',
      thursday: '10:00-20:00', friday: '10:00-21:30', saturday: '11:00-21:30',
    }),
    fields: { phone: '(317) 998-1922', website: 'http://thevaporvice.com/', rating: 4.9, review_count: 141 },
    evidence: { hoursObs: { source_name: 'shisha.com', source_url: 'https://www.shisha.com/listing/indiana/indianapolis/my-vapor-vice/' }, prov: { source: 'shisha.com', role: 'hours_verification', url: 'https://www.shisha.com/listing/indiana/indianapolis/my-vapor-vice/', evidence_types: ['hours', 'phone', 'website', 'reviews'] } },
    note: 'Hours verified 2026-12-30: Mon-Thu 10AM-8PM, Fri 10AM-9:30PM, Sat 11AM-9:30PM (exa + cannabisshop agree). Sunday omitted — sources conflict (shisha.com says closed; exa/Waze show ~10AM-7:30/9PM).',
  },
];

// Candidates left null deliberately — record why on their hours observation.
const NOTES_ONLY = {
  'Tobacco Farm (Manufacturers Outlet)': 'Re-checked 2026-12-30: mirrors still conflict (MapQuest 9AM-7PM daily vs ylistus M-F 9-6/Sat-Sun 11-5 vs businessyab 10-6 M-Sat) — no reliable grid, hours left null.',
  "Smoker's Choice": 'Re-checked 2026-12-30: no hours published for the 2501 W Washington St location. The 2927 Kentucky Ave location lists M-F 9-6, Sat-Sun 11-5 but is a different storefront — not applied.',
  'Food Pluse Tobacco': 'Re-checked 2026-12-30: food-us.org flags the business CLOSED; mirror hours (M-F 9AM-8PM) cannot be confirmed for a possibly-closed storefront — hours left null, closure suspect.',
  'Sams Mini Market Smoke Shop': 'Re-checked 2026-12-30: IBJ reports Borage restaurant/market replaced this storefront (5240 W 16th St, Speedway) opening June 2024 — likely closed, hours left null.',
};

const all = [...(d.discovered_businesses || []), ...(d.qualifying_businesses || [])];
const reportRows = d.report_evidence || [];

function fillMissing(obj, key, val) {
  if (obj[key] === null || obj[key] === undefined || obj[key] === '') obj[key] = val;
}

let patched = 0;
for (const p of PATCHES) {
  for (const b of all) {
    if (b.business_name !== p.match) continue;
    b.hours = p.hours;
    for (const [k, v] of Object.entries(p.fields)) fillMissing(b, k, v);
    const prov = Array.isArray(b.discovery_provenance) ? b.discovery_provenance : (b.discovery_provenance = []);
    if (!prov.some((s) => s.source === p.evidence.prov.source)) prov.push({ ...p.evidence.prov, accessed_at: TODAY });
    patched++;
  }
  const row = reportRows.find((r) => r.business_name === p.match);
  if (row) {
    const obs = row.report_evidence?.observations || [];
    const h = obs.find((o) => o.field === 'hours');
    if (h) {
      h.state = 'observed';
      h.value = JSON.stringify(p.hours);
      h.source_name = p.evidence.hoursObs.source_name;
      h.source_url = p.evidence.hoursObs.source_url;
      h.observed_at = TODAY;
      h.notes = p.note;
    }
  }
}

for (const [name, note] of Object.entries(NOTES_ONLY)) {
  for (const b of all) {
    if (b.business_name === name && (!b.hours || !Object.keys(b.hours).length)) {
      // ensure the null is explicit
      b.hours = null;
    }
  }
  const row = reportRows.find((r) => r.business_name === name);
  if (row) {
    const obs = row.report_evidence?.observations || [];
    const h = obs.find((o) => o.field === 'hours');
    if (h) h.notes = note;
  }
}

fs.writeFileSync(path, JSON.stringify(d, null, 2) + '\n');
console.log('candidate records patched:', patched);
