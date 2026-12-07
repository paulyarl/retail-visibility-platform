/**
 * tmp-backfill-thin-seeds — one-off bulk backfill for the post-deploy
 * completeness worklist (report generated 2026-12-07T04:59Z: same_as:57,
 * hours:29, secondary_categories:41, attributes:4). Runs the real
 * backfillEnrichment lane — same action as the cleanup page's
 * "Backfill N thin seeds" button — including the new scan-candidate
 * same_as resolution. Fill-missing + insert-only provenance.
 *
 *   cd apps/api && doppler run --config prd -- npx tsx scripts/tmp-backfill-thin-seeds.ts
 *   cd apps/api && doppler run --config local -- npx tsx scripts/tmp-backfill-thin-seeds.ts
 */

import DirectorySeedCleanupService from '../src/services/DirectorySeedCleanupService';
import { prisma } from '../src/prisma';

// Draft/published thin seeds from the 2026-12-07 04:59Z report. The four
// 'invited' thin seeds are excluded — bulk writes wait for claim resolution
// (same skip the admin button applies).
const SEED_IDS = [
  'dps-XG25-4hslfvc4', 'dps-8QB7-d09hee6d', 'dps-JER6-w1pt34jm', 'dps-5TXH-m3d4f0vs',
  'dps-DDFW-exuqgcob', 'dps-4TJ7-hehsckn1', 'dps-NLHX-eql4kpz1', 'dps-V7MH-74m28xty',
  'dps-YTF2-9soiop5i', 'dps-SAJ6-98rec57w', 'dps-MJ6J-zb0fzzk0', 'dps-L5FD-wb8t9ose',
  'dps-URZY-lhreobml', 'dps-JZNM-c6yxo8jp', 'dps-3ACN-93f1cgfp', 'dps-U82B-h9qof5k5',
  'dps-PJA6-mo3ooquw', 'dps-QDC9-auwxfwn2', 'dps-U2QX-6qyj2lpg', 'dps-8LZ6-zeq2v0vt',
  'dps-FVLU-e6rfb43g', 'dps-ZAX6-ad1zwitb', 'dps-CS2B-03vpr5v0', 'dps-JVDF-ykx3sxg8',
  'dps-DWJ7-7iauxabc', 'dps-Z755-6x1tjvo2', 'dps-9K4L-opdsd1xv', 'dps-AC76-8gin3i0l',
  'dps-96HC-zyegd9r3', 'dps-3ZCE-vfxusu56', 'dps-F7QN-brbu8a54', 'dps-WA6W-1qt8shlx',
  'dps-G9U2-ghrx1gd8', 'dps-EPU6-3j68jsug', 'dps-ZSL2-8jiq3fik', 'dps-TRKR-60gyvhot',
  'dps-RH74-kph55gbb', 'dps-UY9V-l83w4apn', 'dps-87S5-aunnhq4r', 'dps-RL3W-9oyi1md9',
  'dps-HHR4-e4044ahj', 'dps-F26B-0fmivqaz', 'dps-4FF2-yzc6grd7', 'dps-4YU5-96rryytr',
  'dps-Q4LE-9hcuh7hh', 'dps-VGPC-ygwgi81f', 'dps-XAT3-3tqc27he', 'dps-RF7V-3eikwp9e',
  'dps-8ETG-r03u601u', 'dps-J47Q-a87zgvbf', 'dps-ULNJ-3gr5amls', 'dps-9CW2-8wi2qj24',
  'dps-HNZ5-vcxrfeue', 'dps-N3ME-hs41n6lf', 'dps-DR8D-gdm055m8', 'dps-T9LC-ftforgi0',
  'dps-MXTH-1lyf1qav', 'dps-5ECY-m8o7kuww', 'dps-SKE7-76iem363', 'dps-H842-7bg7migm',
  'dps-6A8J-k7gh4xiv', 'dps-RSSX-wheolwpb', 'dps-WX8K-35f7tqm9',
];

async function main() {
  console.log(`backfillEnrichment on ${SEED_IDS.length} thin seeds…`);
  const result = await DirectorySeedCleanupService.backfillEnrichment(
    { seedIds: SEED_IDS },
    { actorType: 'system' } as any,
  );
  const r = result.results ?? [];
  const tally = {
    seeds: r.length,
    skipped: r.filter((x: any) => x.skipped).length,
    provenance: r.reduce((n: number, x: any) => n + (x.provenanceWritten ?? 0), 0),
    seoSharpened: r.filter((x: any) => x.seoSharpened).length,
    attributes: r.reduce((n: number, x: any) => n + (x.attributesWritten ?? 0), 0),
    hours: r.filter((x: any) => x.hoursWritten).length,
  };
  console.log('result:', JSON.stringify(tally));
  const skips = r.filter((x: any) => x.skipped);
  if (skips.length) console.log('skipped:', JSON.stringify(skips));
  // same_as spot check — how many flagged seeds now carry links.
  const rows = await prisma.$queryRaw<any[]>`
    SELECT dps.id, dl.business_name, cardinality(dl.same_as) AS n
    FROM directory_presence_seeds dps
    JOIN directory_listings_list dl ON dl.id = dps.listing_id
    WHERE dps.id = ANY(${SEED_IDS}::varchar[])
    ORDER BY n DESC, dl.business_name
  `;
  const filled = rows.filter((x) => Number(x.n) > 0);
  console.log(`same_as populated on ${filled.length}/${rows.length} seeds`);
  for (const x of rows.filter((x) => Number(x.n) === 0)) {
    console.log(`  still empty: ${x.id} ${x.business_name}`);
  }
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
