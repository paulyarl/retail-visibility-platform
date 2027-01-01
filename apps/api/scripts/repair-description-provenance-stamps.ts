/**
 * repair-description-provenance-stamps.ts — re-stamp description provenance
 * rows that syncFromCampaign wrote with the flat 'linked_campaign' stamp.
 *
 * The campaign→seed description sync projected REAL narrative copy (campaign
 * notes, business_analysis / category_identification public_narrative, or a
 * discovery-scan candidate description) but stamped the provenance row
 * 'linked_campaign' — a template lane that sweeps the seed onto the
 * templated-descriptions worklist even though the live copy is analyst
 * narrative. This replays the same resolution per linked campaign
 * (primary → sibling → recovery) and re-stamps rows whose resolved copy
 * matches the live description exactly. Rows nothing resolves to are left
 * alone — an audit-backed composer packet is indistinguishable from
 * boilerplate without recomposition, and 'linked_campaign' is the honest
 * stamp there anyway.
 *
 *   cd apps/api && doppler run --config prd -- npx tsx scripts/repair-description-provenance-stamps.ts
 *   add --apply to write (default is a dry run)
 */
import { prisma } from '../src/prisma';
import DirectorySeedCampaignLinkService from '../src/services/DirectorySeedCampaignLinkService';

const APPLY = process.argv.includes('--apply');

async function main() {
  const rows = await prisma.$queryRaw<any[]>`
    SELECT dps.id AS seed_id, dps.tenant_id, dl.business_name, dl.city,
           dl.description
    FROM directory_field_provenance dfp
    JOIN directory_presence_seeds dps ON dps.id = dfp.seed_id
    JOIN directory_listings_list dl ON dl.id = dps.listing_id
    WHERE dfp.field_key = 'description' AND dfp.source_name = 'linked_campaign'
    ORDER BY dps.created_at
  `;
  console.log(`${rows.length} linked_campaign-stamped description rows`);

  let restamped = 0;
  const unmatched: string[] = [];
  for (const row of rows) {
    const links = await prisma.$queryRaw<any[]>`
      SELECT l.campaign_id, c.notes
      FROM directory_seed_campaign_links l
      JOIN mkt_campaigns_list c ON c.id = l.campaign_id
      WHERE l.seed_id = ${row.seed_id}
      ORDER BY CASE l.link_role WHEN 'primary' THEN 0 WHEN 'sibling' THEN 1 ELSE 2 END,
               l.created_at
    `;
    let source: string | null = null;
    for (const link of links) {
      const resolved = await DirectorySeedCampaignLinkService.resolveCampaignDescription(
        link.campaign_id,
        link.notes,
        { businessName: row.business_name, city: row.city },
      );
      if (!resolved) continue;
      const expected = DirectorySeedCampaignLinkService.normalizeProjectedDescription(resolved.text);
      if (expected && expected === row.description) {
        source = resolved.source;
        break;
      }
    }

    // Fallback — the sync may have run while a different campaign was
    // linked (link roles shift). If ANY audit's public_narrative normalizes
    // to the live description, the copy is still analyst narrative and the
    // audit lane is the honest stamp. Prefer business_analysis — the sync's
    // own precedence.
    if (!source && typeof row.business_name === 'string' && row.business_name.trim()) {
      const prefix = row.business_name.trim().replace(/[%_\\]/g, (m) => `\\${m}`);
      const narrativeRows = await prisma.$queryRawUnsafe<any[]>(
        `SELECT platform, audit_data->>'public_narrative' AS narrative
         FROM mkt_audits_list
         WHERE platform IN ('business_analysis', 'category_identification')
           AND audit_data->>'public_narrative' LIKE $1
         ORDER BY CASE platform WHEN 'business_analysis' THEN 0 ELSE 1 END
         LIMIT 20`,
        `${prefix}%`,
      );
      for (const n of narrativeRows) {
        if (typeof n.narrative !== 'string') continue;
        const expected = DirectorySeedCampaignLinkService.normalizeProjectedDescription(n.narrative);
        if (expected && expected === row.description) {
          source = n.platform;
          break;
        }
      }
    }
    if (!source) {
      unmatched.push(`${row.seed_id} ${row.business_name}`);
      continue;
    }
    if (APPLY) {
      await prisma.$executeRaw`
        UPDATE directory_field_provenance
        SET source_name = ${source}, updated_at = now()
        WHERE seed_id = ${row.seed_id} AND field_key = 'description'
      `;
    }
    restamped++;
    console.log(`  ${APPLY ? 'SET   ' : 'WOULD '} ${row.seed_id} ${row.business_name} → ${source}`);
  }

  console.log(`\n${restamped} ${APPLY ? 're-stamped' : 'would re-stamp'}, ${unmatched.length} unmatched`);
  for (const u of unmatched) console.log(`  MISS ${u}`);
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
