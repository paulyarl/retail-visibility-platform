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
  /** Campaigns holding this seed's 'primary' link — the location's own
   *  business campaign(s). Distinct from tier 1: chain-member seeds carry
   *  the whole prospect's business campaigns as 'sibling' links, so
   *  priority membership alone can't name the seed's owner. */
  primaryLinkedCampaignIds: string[];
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
      link_role: string | null;
      scope: string | null;
      parent_campaign_id: string | null;
    }>
  >`
    SELECT l.campaign_id, l.link_role, c.scope, c.parent_campaign_id
    FROM directory_seed_campaign_links l
    JOIN mkt_campaigns_list c ON c.id = l.campaign_id
    WHERE l.seed_id = ${seedId}
    ORDER BY l.link_role ASC, l.created_at ASC
  `) as Array<{
    campaign_id: string;
    link_role: string | null;
    scope: string | null;
    parent_campaign_id: string | null;
  }>;

  const linkedCampaignIds = (links ?? []).map((l) => l.campaign_id);
  const primaryLinkedCampaignIds = (links ?? [])
    .filter((l) => l.link_role === 'primary')
    .map((l) => l.campaign_id);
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
    primaryLinkedCampaignIds,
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

// ─── Per-location scope (chain-shared prospects) ─────────────────────────

/**
 * The seed's *location* cut of a chain-shared prospect.
 *
 * Chain grouping (DirectoryChainService.buildCampaignsForGroup) stamps every
 * member location's campaigns with ONE business_prospect_id, and
 * ensureProspectSiblingLinks fans the whole prospect's business campaigns
 * onto every member seed as 'sibling' links. So for a chain member, link
 * family membership alone can no longer tell "this location's campaigns"
 * from the rest of the chain — the family IS the chain.
 *
 * The location cut:
 *
 *   family members
 *   − business campaigns that primary-own a DIFFERENT live seed (they
 *     belong to that seed's location)
 *   − linked campaigns whose business address sits at a different location
 *     than the seed's anchor campaign (other locations' archetype siblings
 *     copy their own location's address at creation)
 *
 * Family members with no link row here (the fallback-tier parents) pass
 * through — a producing scan legitimately serves every seed it birthed.
 * Fields missing on either side of the address compare abstain — a
 * campaign is never dropped for want of address data.
 */
export interface SeedLocationScope {
  /** The seed's own location campaign — its first business-scope link. */
  anchorCampaignId: string | null;
  /** Campaigns primary-linked to THIS seed (1:1 with its location). */
  primaryCampaignIds: string[];
  /** Family members attributable to this location (+ unlinked parents). */
  campaignIds: string[];
}

interface SeedLocationFields {
  address_line1?: string | null;
  address_city?: string | null;
  address_state?: string | null;
  address_zip?: string | null;
  city?: string | null;
  state?: string | null;
}

const locNorm = (v: unknown): string =>
  typeof v === 'string' ? v.trim().toLowerCase() : '';

/**
 * Same-location evidence check — every field populated on BOTH sides must
 * match; an absent field on either side abstains. All-empty → true (no
 * evidence of a different location, never a drop).
 */
function sameSeedLocation(a: SeedLocationFields, b: SeedLocationFields): boolean {
  const pairs: [string, string][] = [
    [locNorm(a.address_line1), locNorm(b.address_line1)],
    [locNorm(a.address_city ?? a.city), locNorm(b.address_city ?? b.city)],
    [locNorm(a.address_state ?? a.state), locNorm(b.address_state ?? b.state)],
    [locNorm(a.address_zip), locNorm(b.address_zip)],
  ];
  for (const [x, y] of pairs) {
    if (x && y && x !== y) return false;
  }
  return true;
}

/**
 * Resolve the seed's location scope — null when the seed has no link
 * family (callers degrade to their existing family-wide behavior).
 * `precomputed` lets a caller reuse the chain it already resolved.
 */
export async function resolveSeedLocationScope(
  seedId: string,
  db: any,
  precomputed?: SeedAuditChain,
): Promise<SeedLocationScope | null> {
  const chain = precomputed ?? (await resolveSeedAuditChain(seedId, db));
  if (chain.campaignChainIds.length === 0) return null;

  // One read for both legs: this seed's link rows carry the candidates'
  // address fields + the primary-owner ids; link_role='primary' rows on
  // OTHER seeds mark which family campaigns belong to other locations.
  const rows = (await db.$queryRaw<
    Array<{
      campaign_id: string;
      seed_id: string;
      link_role: string | null;
      scope: string | null;
      seed_status: string | null;
      address_line1: string | null;
      address_city: string | null;
      address_state: string | null;
      address_zip: string | null;
      city: string | null;
      state: string | null;
      seed_city: string | null;
      seed_state_col: string | null;
      seed_address: string | null;
    }>
  >`
    SELECT l.campaign_id, l.seed_id, l.link_role,
           c.scope,
           c.address_line1, c.address_city, c.address_state, c.address_zip,
           c.city, c.state,
           s.city AS seed_city, s.state AS seed_state_col, s.address AS seed_address
    FROM directory_seed_campaign_links l
    JOIN mkt_campaigns_list c ON c.id = l.campaign_id
    JOIN directory_presence_seeds dps ON dps.id = l.seed_id
    JOIN directory_presence_seeds s ON s.id = ${seedId}
    WHERE l.campaign_id = ANY(${chain.campaignChainIds})
      AND (l.seed_id = ${seedId} OR l.link_role = 'primary')
  `) as Array<{
    campaign_id: string;
    seed_id: string;
    link_role: string | null;
    scope: string | null;
    seed_status: string | null;
    address_line1: string | null;
    address_city: string | null;
    address_state: string | null;
    address_zip: string | null;
    city: string | null;
    state: string | null;
    seed_city: string | null;
    seed_state_col: string | null;
    seed_address: string | null;
  }>;

  const primaryHere = new Set(chain.primaryLinkedCampaignIds);
  const foreignOwned = new Set(
    (rows ?? [])
      .filter(
        (r) =>
          r.seed_id !== seedId &&
          r.link_role === 'primary' &&
          r.seed_status !== 'suppressed' &&
          (r.scope ?? 'business') === 'business' &&
          // Primary on both seeds (data anomaly) → still ours.
          !primaryHere.has(r.campaign_id),
      )
      .map((r) => r.campaign_id),
  );

  // Anchor: the seed's primary business campaign — else the first
  // business link that isn't another location's (chain families sort
  // foreign siblings first when the seed's own campaign never took
  // 'primary'), else the chain's link-order leader.
  const anchorId =
    chain.priorityCampaignIds.find((id) => primaryHere.has(id)) ??
    chain.priorityCampaignIds.find((id) => !foreignOwned.has(id)) ??
    chain.priorityCampaignIds[0] ??
    chain.campaignChainIds[0] ??
    null;

  // Compare bases: the seed's own address is the ground truth (a member
  // campaign may be sibling-linked, never primary, so the anchor can be
  // foreign); the anchor campaign's copied address is the second base —
  // but only when the anchor isn't itself foreign-owned.
  const seedRow = (rows ?? [])[0];
  const bases: SeedLocationFields[] = [];
  if (seedRow) {
    bases.push({ address_city: seedRow.seed_city, address_state: seedRow.seed_state_col });
  }
  const anchorRow =
    anchorId && !foreignOwned.has(anchorId)
      ? (rows ?? []).find((r) => r.seed_id === seedId && r.campaign_id === anchorId) ??
        null
      : null;
  if (anchorRow) bases.push(anchorRow);

  const linkedInfo = new Map(
    (rows ?? [])
      .filter((r) => r.seed_id === seedId)
      .map((r) => [r.campaign_id, r] as const),
  );

  const campaignIds = chain.campaignChainIds.filter((id) => {
    if (foreignOwned.has(id)) return false;
    if (id === anchorId) return true;
    const info = linkedInfo.get(id);
    // No link row on this seed → fallback-tier parent — family member
    // by definition, location-agnostic.
    if (!info) return true;
    // Drop only on a decisive mismatch — every populated field shared by
    // base and candidate must agree; all-abstain bases never drop.
    return bases.length === 0 || bases.every((b) => sameSeedLocation(b, info));
  });

  return {
    anchorCampaignId: anchorId,
    primaryCampaignIds: chain.primaryLinkedCampaignIds,
    campaignIds,
  };
}

/**
 * Drop-in for `resolveSeedAuditChain` on audit reads: the same chain
 * shape, but every tier filtered to the seed's location. For a
 * chain-member seed the raw family IS the whole chain — tier-1 picks
 * otherwise surface a sibling location's audit on this location's
 * surfaces. Falls back to the unfiltered chain when no scope resolves.
 */
export async function resolveScopedSeedAuditChain(
  seedId: string,
  db: any,
): Promise<SeedAuditChain & { anchorCampaignId: string | null }> {
  const chain = await resolveSeedAuditChain(seedId, db);
  const scope = await resolveSeedLocationScope(seedId, db, chain);
  if (!scope) return { ...chain, anchorCampaignId: null };
  const allowed = new Set(scope.campaignIds);
  const scoped = (ids: string[]) => ids.filter((id) => allowed.has(id));
  return {
    linkedCampaignIds: scoped(chain.linkedCampaignIds),
    primaryLinkedCampaignIds: scoped(chain.primaryLinkedCampaignIds),
    priorityCampaignIds: scoped(chain.priorityCampaignIds),
    fallbackCampaignIds: scoped(chain.fallbackCampaignIds),
    campaignChainIds: scope.campaignIds,
    anchorCampaignId: scope.anchorCampaignId,
  };
}
