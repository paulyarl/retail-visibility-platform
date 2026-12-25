/**
 * The seed ↔ campaign audit-priority policy.
 *
 * `directory_seed_campaign_links.link_role` ('primary' / 'sibling' /
 * 'recovery') is an ASSOCIATION signal — it records who produced the seed
 * (the scan) vs. who engages it (the promoted business campaign). It is
 * NEVER an audit filter.
 *
 * Within a seed's link family, audit reads and audit-driven writes rank:
 *
 *   tier 1 — PRIORITY: business-scope linked campaigns. They carry the
 *            operator-run business_analysis audits; the latest real audit
 *            in this tier always wins.
 *   tier 2 — FALLBACK: every other linked campaign + each linked
 *            campaign's parent. The producing scan lands here and is the
 *            active fallback while the relationship has no real audit
 *            (its category_identification and discovery audits still
 *            serve the narrative lanes).
 *
 * See `.devin/skills/directory-presence-seed-claim/SKILL.md`
 * ("Seed ↔ Campaign Link Roles") for the doctrine.
 */

/** Rows the consumers typically need after resolving the chain. */
export interface SeedAuditChain {
  /** Every linked campaign, link-table order (primary first). */
  linkedCampaignIds: string[];
  /** Tier 1 — business-scope linked campaigns, link order preserved. */
  priorityCampaignIds: string[];
  /** Tier 2 — non-business links + every linked campaign's parent. */
  fallbackCampaignIds: string[];
  /** The full audit search set: tier 1 ∪ tier 2, deduped, tier-1 first. */
  campaignChainIds: string[];
}

/**
 * Resolve a seed's link family into the two audit tiers.
 *
 * `db` is any prisma-shaped client (a service's `this.prisma`, a tx
 * handle, or the singleton default) — callers pass their own so test
 * mocks keep working.
 */
export async function resolveSeedAuditChain(
  seedId: string,
  db: any,
): Promise<SeedAuditChain> {
  const links = (await db.$queryRaw<
    Array<{
      campaign_id: string;
      scope: string | null;
      parent_campaign_id: string | null;
    }>
  >`
    SELECT l.campaign_id, c.scope, c.parent_campaign_id
    FROM directory_seed_campaign_links l
    JOIN mkt_campaigns_list c ON c.id = l.campaign_id
    WHERE l.seed_id = ${seedId}
    ORDER BY l.link_role ASC, l.created_at ASC
  `) as Array<{
    campaign_id: string;
    scope: string | null;
    parent_campaign_id: string | null;
  }>;

  const linkedCampaignIds = (links ?? []).map((l) => l.campaign_id);
  const priorityCampaignIds = (links ?? [])
    // scope NULL reads as 'business' — the column defaults to it and
    // legacy campaigns predate the scope marker.
    .filter((l) => (l.scope ?? 'business') === 'business')
    .map((l) => l.campaign_id);
  const prioritySet = new Set(priorityCampaignIds);
  const fallbackCampaignIds = Array.from(
    new Set(
      [
        ...linkedCampaignIds.filter((id) => !prioritySet.has(id)),
        ...(links ?? [])
          .map((l) => l.parent_campaign_id)
          .filter((id): id is string => typeof id === 'string' && id.length > 0),
      ],
    ),
  );

  return {
    linkedCampaignIds,
    priorityCampaignIds,
    fallbackCampaignIds,
    campaignChainIds: [...priorityCampaignIds, ...fallbackCampaignIds],
  };
}

/**
 * Pick the winning candidate from an audit list ordered newest-first:
 * tier 1 (business-scope) audits rank ahead of the fallback tier —
 * a business-scope audit wins even when a fallback audit is newer.
 */
export function pickPriorityAudit<T extends { campaign_id: string }>(
  audits: readonly T[],
  priorityCampaignIds: readonly string[],
): T | null {
  const priority = new Set(priorityCampaignIds);
  return audits.find((a) => priority.has(a.campaign_id)) ?? audits[0] ?? null;
}
