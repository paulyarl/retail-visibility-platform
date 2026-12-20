/**
 * Campaign demand snapshot — the per-campaign rollup of Search Console
 * demand for print + prompt surfaces.
 *
 * SeoDemandMatchService already attaches `campaign_id` to every
 * seo_query_signals row that matched the campaign's listing, so the rollup
 * is one read: rolling totals + the top queries by 28-day impressions.
 *
 * Consumers:
 *   - demandPromptBlock — appended to the resolved opener prompt so
 *     postcard/packet/opener copy can cite real search volume (never
 *     invented demand lines).
 *   - PostalPacketService — the packet's "what customers searched" report.
 *
 * GSC's API drops anonymized queries, so totals here undercount — the
 * numbers are honest as a floor, and copy should say "at least".
 */
import { prisma } from '../../prisma';

export interface DemandQueryRow {
  query: string;
  impressions28d: number;
  clicks28d: number;
  position28d: number | null;
  topPage: string | null;
}

export interface CampaignDemandSnapshot {
  campaignId: string;
  impressions28d: number;
  clicks28d: number;
  impressions90d: number;
  queryCount: number;
  topQueries: DemandQueryRow[];
  /** The page carrying the most 28-day impressions — usually the merchant's
   *  /place/* page. */
  topPage: string | null;
}

const TOP_QUERY_LIMIT = 8;

export async function getCampaignDemandSnapshot(
  campaignId: string,
): Promise<CampaignDemandSnapshot | null> {
  const rows = await prisma.seo_query_signals.findMany({
    where: { campaign_id: campaignId },
    orderBy: [{ impressions_28d: 'desc' }, { impressions_90d: 'desc' }],
    select: {
      sample_query: true,
      impressions_28d: true,
      impressions_90d: true,
      clicks_28d: true,
      position_28d: true,
      top_page: true,
    },
  });

  const live = rows.filter((r) => r.impressions_28d > 0 || r.clicks_28d > 0);
  if (live.length === 0) return null;

  return {
    campaignId,
    impressions28d: live.reduce((s, r) => s + r.impressions_28d, 0),
    clicks28d: live.reduce((s, r) => s + r.clicks_28d, 0),
    impressions90d: live.reduce((s, r) => s + r.impressions_90d, 0),
    queryCount: live.length,
    topQueries: live.slice(0, TOP_QUERY_LIMIT).map((r) => ({
      query: r.sample_query,
      impressions28d: r.impressions_28d,
      clicks28d: r.clicks_28d,
      position28d: r.position_28d,
      topPage: r.top_page,
    })),
    topPage: live[0]?.top_page ?? null,
  };
}

/** Compact prompt block — real demand numbers for generated copy. */
export function demandPromptBlock(d: CampaignDemandSnapshot): string {
  const lines = [
    'SEARCH DEMAND — real Google Search Console numbers for this business (last 28 days). Cite at most one or two of these; never invent demand figures:',
    `- In the last 28 days, this business's free VisibleShelf listing appeared at least ${d.impressions28d} times in Google search results; ${d.clicks28d} visits came from them.`,
  ];
  if (d.topQueries.length > 0) {
    lines.push(
      `- Top searches: ${d.topQueries
        .slice(0, 5)
        .map((q) => `"${q.query}" (${q.impressions28d} impressions)`)
        .join(', ')}.`,
    );
  }
  if (d.topPage) lines.push(`- Their page: ${d.topPage}`);
  return lines.join('\n');
}
