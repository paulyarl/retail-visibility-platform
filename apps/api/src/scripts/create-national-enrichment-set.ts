/**
 * One-off: create the national category-set enrichment campaign.
 *
 * Replicates the PG shelf-sweep child shape at national scope: a
 * scope='category', campaign_category='directory_enrichment' campaign
 * anchored on ('African Grocery Store', '__all__', '__all__') carrying
 * discovery_context.shelf_sweep.markets — one entry per category that
 * should carry a national ('<cat>','__all__','__all__') packet.
 *
 * Run `mpt-category-set-enrichment-default` (Enrichment: Category Set
 * Market SEO) against it — internal execution or external import. The set
 * apply loop routes each packet on its own city/state, so every entry
 * writes the national row for that category (national packets skip the
 * listing fan-out and the covered-guard does not match '__all__', so
 * stale v2 national rows are refreshed, not skipped).
 *
 * The national ('__location__','__all__','__all__') location packet is a
 * separate lane — re-run existing campaign mcamp-5g00i756
 * ("Enrichment - National", scope='city') with a location_enrichment
 * template; the national variant renders automatically.
 *
 * Usage (from apps/api):
 *   doppler run --config prd -- npx tsx src/scripts/create-national-enrichment-set.ts
 */

import { MarketingCampaignService } from '../services/MarketingCampaignService';

// The 17 live shelf categories (published/invited seeds on prd) plus
// Smoke Shop — the MI pipeline category whose city packets already exist
// ahead of seed publication.
const CATEGORIES = [
  'African Grocery Store',
  'Asian Grocery Store',
  'Hispanic Grocery Store',
  'Halal Grocery Store',
  'Mexican Grocery Store',
  'Indian Grocery Store',
  'International Grocery Store',
  'Grocery Store',
  'Japanese Grocery Store',
  'Burmese Grocery Store',
  'Middle Eastern Grocery Store',
  'Russian Grocery Store',
  'Ethiopian Grocery Store',
  'African Goods Store',
  'Discount Store',
  'African Restaurant',
  'Ethiopian Restaurant',
  'Smoke Shop',
];

async function main() {
  const markets = CATEGORIES.map((category) => ({
    category,
    city: '__all__',
    state: '__all__',
  }));

  const campaign = await MarketingCampaignService.getInstance().createCampaign({
    scope: 'category',
    campaignCategory: 'directory_enrichment',
    category: 'African Grocery Store',
    city: '__all__',
    state: '__all__',
    title: `Category Set Enrichment — ${markets.length} markets — National`,
    discoveryContext: {
      shelf_sweep: {
        swept_at: new Date().toISOString(),
        markets,
      },
    } as any,
  });

  console.log(JSON.stringify({
    id: campaign.id,
    scope: campaign.scope,
    category: campaign.category,
    city: campaign.city,
    state: campaign.state,
    stage: campaign.stage,
    sweepMarkets: markets.length,
  }, null, 2));
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('create-national-enrichment-set failed:', err);
    process.exit(1);
  });
