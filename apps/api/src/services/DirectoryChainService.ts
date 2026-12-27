/**
 * DirectoryChainService — the chain entity behind the dedup prospecting
 * feed (Migration 359, docs/LocalBiz/CHAIN_PROSPECTING_FEED_SPEC.md).
 *
 * The dedup surface resolves duplicate groups to a binary verdict; a
 * third outcome — distinct entities that are one business — was being
 * thrown away. This service owns:
 *
 *   - computeChainSignals(members) — pure chain-candidacy scoring over
 *     an already-loaded phone-match group's member rows. Shared by the
 *     cleanup report (detection chips) and linkFromVerdict (server-side
 *     recompute — confidence is never client-supplied).
 *   - linkFromVerdict({seedIds}) — called after a 'distinct_chain'
 *     verdict lands: computes signals, then creates or extends a
 *     directory_chain_groups row (a third location found next month
 *     joins the existing chain, never a new group).
 *   - dismissForVerdict(seedIds) — a later same_entity/distinct verdict
 *     that covers a group's full membership dismisses it; the verdict
 *     row still protects the funnel gate.
 *   - buildCampaignsForGroup(chainGroupId) — the §7.2 1-click prospect
 *     build: promote each member's prospect-queue entry, group the
 *     campaigns under one business_prospect_id, and seed-link each
 *     member so the normal campaign pipelines (comms, diagnostics,
 *     VAST, log contact) take over from there.
 *   - listFeed() — the prospecting feed: groups + members + copy-ready
 *     pitch hooks generated from the stored signals.
 *
 * Chain tables are accessed via $queryRaw — they're created by Migration
 * 359 and land in the generated client on the next `prisma db pull`.
 */

import { prisma } from '../prisma';
import { logger } from '../logger';
import { audit } from '../audit';
import type { RequestCtx } from '../context';
import { generateDirectoryChainGroupId } from '../lib/id-generator';

export type ChainConfidence = 'chain_confirmed' | 'chain_probable';

/** prisma or a transaction client — lets callers keep the detach atomic. */
type RawDb = Pick<typeof prisma, '$queryRaw' | '$executeRaw'>;

export interface ChainMemberSignals {
  id: string;
  business_name: string | null;
  address: string | null;
  zip_code: string | null;
  city: string | null;
  state: string | null;
  phone: string | null;
  category: string | null;
  same_as: unknown;
  owner_email: string | null;
  owner_phone: string | null;
}

export interface ChainSignalResult {
  confidence: ChainConfidence;
  signals: string[];
  sharedPhone: string | null;
  nameTokenOverlap: string[];
  cities: string[];
}

/** Generic storefront words + entity suffixes — not brand tokens. */
const CHAIN_NAME_STOPWORDS = new Set([
  'the', 'store', 'market', 'super', 'shop', 'mart', 'llc', 'inc', 'co',
  'grocery', 'foods', 'food', 'of', 'and', 'center', 'centre', 'international',
]);

const digits = (v: string | null | undefined) =>
  v ? String(v).replace(/[^0-9]/g, '') : '';

const domainOf = (url: unknown): string | null => {
  if (typeof url !== 'string' || !url) return null;
  try {
    return new URL(url.includes('://') ? url : `https://${url}`)
      .hostname.replace(/^www\./, '').toLowerCase() || null;
  } catch {
    return null;
  }
};

/**
 * Score a phone-match group's chain candidacy. Pure — callers pass the
 * member rows they already loaded.
 */
export function computeChainSignals(members: ChainMemberSignals[]): ChainSignalResult | null {
  if (members.length < 2) return null;

  // distinct_address is REQUIRED for chain candidacy (spec §2.1): a chain
  // is different storefronts, so an identical normalized street address
  // means merge territory — a city-label data issue (e.g. "Fort Wayne" vs
  // "Huntertown" on the same 46748 address), not a second location.
  const normAddr = (v: string | null | undefined) =>
    (v ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const normZip = (v: string | null | undefined) => digits(v).slice(0, 5);
  const allSameAddress = members.every((m) => {
    const a = normAddr(m.address);
    return a && a === normAddr(members[0].address);
  });
  const zipSets = new Set(members.map((m) => normZip(m.zip_code)).filter(Boolean));
  if (allSameAddress && (zipSets.size <= 1 || normZip(members[0].zip_code) === '')) {
    return null;
  }

  // same_phone — every member must actually carry the shared number. A
  // name_city group can include a stub member with no phone at all; "one
  // surviving digit string" is not the same signal.
  const phones = new Set(members.map((m) => digits(m.phone)).filter((p) => p.length >= 7));
  const samePhone = phones.size === 1 && members.every((m) => digits(m.phone).length >= 7);

  // name_token_overlap — brand tokens that survive the stopword strip and
  // the members' own city names ("Plainfield" isn't a brand).
  const cityTokens = new Set(
    members.flatMap((m) => (m.city ? m.city.toLowerCase().split(/[^a-z0-9]+/) : [])),
  );
  const tokenize = (name: string | null) =>
    new Set(
      (name ?? '')
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((t) => t.length > 1 && !CHAIN_NAME_STOPWORDS.has(t) && !cityTokens.has(t)),
    );
  const tokenSets = members.map((m) => tokenize(m.business_name));
  const nameTokenOverlap = [...tokenSets[0]].filter((t) => tokenSets.every((s) => s.has(t)));

  // same_as_overlap — shared profile domains are near-proof.
  const domainSets = members.map(
    (m) => new Set((Array.isArray(m.same_as) ? m.same_as : []).map(domainOf).filter(Boolean) as string[]),
  );
  const sameAsOverlap = domainSets[0].size
    ? [...domainSets[0]].filter((d) => domainSets.every((s) => s.has(d))).length
    : 0;

  // owner_contact_match — seed-captured owner email or phone identical.
  const ownerPhones = new Set(members.map((m) => digits(m.owner_phone)).filter((p) => p.length >= 7));
  const ownerEmails = new Set(
    members.map((m) => m.owner_email?.trim().toLowerCase()).filter(Boolean),
  );
  const ownerContactMatch =
    (ownerPhones.size === 1 && members.every((m) => digits(m.owner_phone).length >= 7)) ||
    (ownerEmails.size === 1 && members.every((m) => !!m.owner_email?.trim()));

  // Category compare is formatting-insensitive — "Smoke shop" and
  // "Smoke Shop" are the same category; a case-historical mismatch here
  // silently killed real chains (chain_signals_absent).
  const normCat = (v: string | null | undefined) =>
    (v ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const sameCategory = members.every(
    (m) => normCat(m.category) && normCat(m.category) === normCat(members[0].category),
  );

  const signals: string[] = [];
  if (samePhone) signals.push('same_phone');
  if (nameTokenOverlap.length > 0) signals.push('name_token_overlap');
  if (sameAsOverlap > 0) signals.push('same_as_overlap');
  if (ownerContactMatch) signals.push('owner_contact_match');
  if (sameCategory) signals.push('same_category');

  let confidence: ChainConfidence | null = null;
  if (samePhone && (nameTokenOverlap.length > 0 || sameAsOverlap > 0 || ownerContactMatch)) {
    confidence = 'chain_confirmed';
  } else if (samePhone || ownerContactMatch || (nameTokenOverlap.length > 0 && sameCategory)) {
    // ownerContactMatch alone is chain-probable: storefronts sharing one
    // bound owner email/phone are the §7.2 volunteered-group criterion —
    // the same-owner signal, not an inferred cluster.
    confidence = 'chain_probable';
  }
  if (!confidence) return null;

  const cities = [...new Set(members.map((m) => m.city).filter(Boolean))] as string[];
  return {
    confidence,
    signals,
    sharedPhone: samePhone ? [...phones][0] : null,
    nameTokenOverlap,
    cities,
  };
}

/** Signal set → copy-ready opener fragments (spec §7.1). */
function buildPitchHooks(
  signals: string[],
  sourceSignals: Record<string, unknown>,
  memberNames: string[],
  cities: string[],
): string[] {
  const hooks: string[] = [];
  if (signals.includes('same_phone')) {
    hooks.push('We can tell both stores are yours — same phone on every listing.');
  }
  if (signals.includes('name_token_overlap') && memberNames.length >= 2) {
    hooks.push(
      `${memberNames[0]} vs ${memberNames[1]} — Google can't tell they're one brand.`,
    );
  }
  if (cities.length > 1) {
    hooks.push(
      `${cities.slice(0, 2).join(' and ')} are different shelves — each store should be findable on its own.`,
    );
  }
  if (signals.includes('same_category')) {
    hooks.push('Every location shares the same specialty — one brand story, two shelves.');
  }
  if (signals.includes('same_as_overlap')) {
    hooks.push('Both listings already point at the same profiles — the brand exists, it just isn’t linked.');
  }
  hooks.push('Claim once. Manage both. One brand.');
  return hooks;
}

class DirectoryChainService {
  /**
   * Attach a verdict-approved group to the chain entity: compute signals
   * server-side, then extend the group any member already belongs to or
   * create a new one. Idempotent — member inserts are ON CONFLICT.
   */
  async linkFromVerdict(input: { seedIds: string[]; resolvedBy?: string | null }): Promise<{
    chainGroupId: string;
    confidence: ChainConfidence;
    memberCount: number;
    created: boolean;
  }> {
    const seedIds = [...new Set(input.seedIds)];
    const members = await prisma.$queryRaw<ChainMemberSignals[]>`
      SELECT dps.id, dl.business_name, dl.address, dl.zip_code,
             COALESCE(dl.city, dps.city) AS city,
             COALESCE(dl.state, dps.state) AS state, dl.phone,
             dps.category, dl.same_as, dps.owner_email, dps.owner_phone
      FROM directory_presence_seeds dps
      JOIN directory_listings_list dl ON dl.id = dps.listing_id
      WHERE dps.id = ANY(${seedIds}::varchar[])
    `;
    const signals = computeChainSignals(members);
    if (!signals) {
      throw new Error('chain_signals_absent');
    }

    // Group continuity — any member already in a group means this verdict
    // extends that chain (third location joins, never a new group).
    const existing = await prisma.$queryRaw<{ chain_group_id: string }[]>`
      SELECT DISTINCT chain_group_id
      FROM directory_chain_group_members
      WHERE seed_id = ANY(${seedIds}::varchar[])
    `;
    const created = existing.length === 0;
    const chainGroupId = created ? generateDirectoryChainGroupId() : existing[0].chain_group_id;
    if (existing.length > 1) {
      logger.warn('DirectoryChainService.linkFromVerdict — members span multiple groups', undefined, {
        seedIds, groups: existing.map((e) => e.chain_group_id),
      });
    }

    const nameTokens = signals.nameTokenOverlap;
    const displayName = created && nameTokens.length > 0
      ? nameTokens.map((t) => t[0].toUpperCase() + t.slice(1)).join(' ')
      : null;

    await prisma.$transaction(async (tx) => {
      if (created) {
        await tx.$executeRaw`
          INSERT INTO directory_chain_groups
            (id, display_name, status, confidence, source_signals)
          VALUES (
            ${chainGroupId}, ${displayName}, 'candidate', ${signals.confidence},
            ${JSON.stringify({
              match_keys: ['phone'],
              signals: signals.signals,
              name_tokens: nameTokens,
              shared_phone: signals.sharedPhone,
              cities: signals.cities,
            })}::jsonb
          )
        `;
      }
      for (const m of members) {
        await tx.$executeRaw`
          INSERT INTO directory_chain_group_members
            (chain_group_id, seed_id, tenant_id, added_by)
          SELECT ${chainGroupId}, dps.id, dps.tenant_id, ${input.resolvedBy ?? null}
          FROM directory_presence_seeds dps
          WHERE dps.id = ${m.id}
          ON CONFLICT (chain_group_id, seed_id) DO NOTHING
        `;
      }
    });

    const memberCountRows = await prisma.$queryRaw<{ n: number }[]>`
      SELECT COUNT(*)::int AS n FROM directory_chain_group_members WHERE chain_group_id = ${chainGroupId}
    `;
    logger.info('DirectoryChainService.linkFromVerdict', undefined, {
      chainGroupId, seedIds, created, confidence: signals.confidence,
    });
    return {
      chainGroupId,
      confidence: signals.confidence,
      memberCount: memberCountRows[0]?.n ?? members.length,
      created,
    };
  }

  /**
   * §7.3 — "Find siblings" candidate search for the Chain Associations
   * panel. The match logic is the INVERSE of the dedup matcher: a chain
   * sibling shares identity (name tokens / owner contact / profile domain)
   * but MUST differ on NAP. Same-NAP hits are labelled `same_entity` so the
   * operator routes them to the duplicate path instead of filing a chain
   * verdict on a true duplicate.
   */
  async chainCandidatesForSeed(seedId: string): Promise<{
    seed: {
      seedId: string;
      businessName: string;
      city: string | null;
      state: string | null;
      group: {
        chainGroupId: string;
        displayName: string | null;
        status: string;
        memberSeedIds: string[];
        members?: Array<{ seedId: string; businessName: string; city: string | null; state: string | null; claimed: boolean; status: string }>;
      } | null;
    } | null;
    candidates: Array<{
      seedId: string;
      businessName: string;
      address: string | null;
      city: string | null;
      state: string | null;
      phone: string | null;
      ownerEmail: string | null;
      status: string;
      claimed: boolean;
      label: 'chain_candidate' | 'same_entity';
      alreadyGrouped: boolean;
      match: {
        nameTokens: string[];
        email: boolean;
        phone: boolean;
        address: boolean;
        domain: boolean;
      };
      confidence: ChainConfidence | null;
    }>;
  }> {
    const srcRows = await prisma.$queryRaw<any[]>`
      SELECT dps.id, dl.business_name, dl.address, dl.zip_code,
             COALESCE(dl.city, dps.city) AS city,
             COALESCE(dl.state, dps.state) AS state,
             dl.phone, dl.same_as, dps.category, dps.owner_email, dps.owner_phone
      FROM directory_presence_seeds dps
      JOIN directory_listings_list dl ON dl.id = dps.listing_id
      WHERE dps.id = ${seedId} LIMIT 1
    `;
    const src = srcRows[0];
    if (!src) return { seed: null, candidates: [] };

    const normAddr = (v: string | null | undefined) =>
      (v ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const normZip = (v: string | null | undefined) => digits(v).slice(0, 5);
    const cityTokens = new Set(
      (src.city ?? '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean),
    );
    const tokenize = (name: string | null) =>
      new Set(
        (name ?? '')
          .toLowerCase()
          .split(/[^a-z0-9]+/)
          .filter((t) => t.length > 2 && !CHAIN_NAME_STOPWORDS.has(t) && !cityTokens.has(t)),
      );
    const srcTokens = tokenize(src.business_name);
    const srcEmail = (src.owner_email || '').toLowerCase().trim() || null;
    const srcPhone = digits(src.phone);
    const srcOwnerPhone = digits(src.owner_phone);
    const srcDomains = new Set(
      (Array.isArray(src.same_as) ? src.same_as : []).map(domainOf).filter(Boolean) as string[],
    );

    // Fragment-matched pool — owner email, shared phone, or a distinctive
    // name token. A candidate needs at least one identity fragment.
    const pool = new Map<string, any>();
    const absorb = (rows: any[]) => rows.forEach((r) => pool.set(r.id, r));

    if (srcEmail) {
      absorb(await prisma.$queryRaw<any[]>`
        SELECT dps.id, dl.business_name, dl.address, dl.zip_code,
               COALESCE(dl.city, dps.city) AS city, COALESCE(dl.state, dps.state) AS state,
               dl.phone, dl.same_as, dps.category, dps.status, dps.claimed_at,
               dps.owner_email, dps.owner_phone
        FROM directory_presence_seeds dps
        JOIN directory_listings_list dl ON dl.id = dps.listing_id
        WHERE dps.id <> ${seedId} AND lower(dps.owner_email) = ${srcEmail}
          AND dps.status <> 'dismissed'
        LIMIT 100
      `);
    }
    for (const p of [srcPhone, srcOwnerPhone]) {
      if (p.length < 7) continue;
      const tail = p.slice(-10);
      absorb(await prisma.$queryRaw<any[]>`
        SELECT dps.id, dl.business_name, dl.address, dl.zip_code,
               COALESCE(dl.city, dps.city) AS city, COALESCE(dl.state, dps.state) AS state,
               dl.phone, dl.same_as, dps.category, dps.status, dps.claimed_at,
               dps.owner_email, dps.owner_phone
        FROM directory_presence_seeds dps
        JOIN directory_listings_list dl ON dl.id = dps.listing_id
        WHERE dps.id <> ${seedId} AND dps.status <> 'dismissed'
          AND (regexp_replace(COALESCE(dl.phone,''), '[^0-9]', '', 'g') LIKE ${'%' + tail}
               OR regexp_replace(COALESCE(dps.owner_phone,''), '[^0-9]', '', 'g') LIKE ${'%' + tail})
        LIMIT 100
      `);
    }
    for (const token of [...srcTokens].slice(0, 4)) {
      absorb(await prisma.$queryRaw<any[]>`
        SELECT dps.id, dl.business_name, dl.address, dl.zip_code,
               COALESCE(dl.city, dps.city) AS city, COALESCE(dl.state, dps.state) AS state,
               dl.phone, dl.same_as, dps.category, dps.status, dps.claimed_at,
               dps.owner_email, dps.owner_phone
        FROM directory_presence_seeds dps
        JOIN directory_listings_list dl ON dl.id = dps.listing_id
        WHERE dps.id <> ${seedId} AND dps.status <> 'dismissed'
          AND dl.business_name ILIKE ${'%' + token + '%'}
        LIMIT 100
      `);
    }
    // Group membership — all members of the source's group with display
    // details (the panel chip + the campaign Locations card render these;
    // members not in the candidate pool still appear).
    const srcGroupRows = await prisma.$queryRaw<any[]>`
      SELECT dcg.id AS chain_group_id, dcg.display_name, dcg.status AS group_status,
             dps.id AS member_seed_id, dps.claimed_at, dps.status AS member_status,
             COALESCE(dl.business_name, 'your business') AS business_name,
             COALESCE(dl.city, dps.city) AS city, COALESCE(dl.state, dps.state) AS state
      FROM directory_chain_group_members dcgm
      JOIN directory_chain_groups dcg ON dcg.id = dcgm.chain_group_id
      JOIN directory_presence_seeds dps ON dps.id = dcgm.seed_id
      LEFT JOIN directory_listings_list dl ON dl.id = dps.listing_id
      WHERE dcgm.chain_group_id IN (
        SELECT chain_group_id FROM directory_chain_group_members WHERE seed_id = ${seedId}
      )
        AND dps.status <> 'suppressed'
      ORDER BY dps.created_at ASC
    `;
    const sourceGroup = srcGroupRows[0]
      ? {
          chainGroupId: srcGroupRows[0].chain_group_id,
          displayName: srcGroupRows[0].display_name,
          status: srcGroupRows[0].group_status,
          memberSeedIds: srcGroupRows.map((g) => g.member_seed_id),
          members: srcGroupRows.map((g) => ({
            seedId: g.member_seed_id,
            businessName: g.business_name,
            city: g.city,
            state: g.state,
            claimed: !!g.claimed_at,
            status: g.member_status,
          })),
        }
      : null;
    const sourceMemberSet = new Set(sourceGroup?.memberSeedIds ?? []);

    if (pool.size === 0) {
      return {
        seed: { seedId: src.id, businessName: src.business_name, city: src.city, state: src.state, group: sourceGroup },
        candidates: [],
      };
    }

    const candidates = [...pool.values()].map((m) => {
      const candTokens = tokenize(m.business_name);
      const shared = [...srcTokens].filter((t) => candTokens.has(t));
      const nameRatio = srcTokens.size ? shared.length / Math.max(srcTokens.size, candTokens.size) : 0;
      const emailMatch = !!srcEmail && (m.owner_email || '').toLowerCase().trim() === srcEmail;
      const candPhones = [digits(m.phone), digits(m.owner_phone)].filter((p) => p.length >= 7);
      const phoneMatch =
        (srcPhone.length >= 7 || srcOwnerPhone.length >= 7) &&
        candPhones.some((p) => [srcPhone, srcOwnerPhone].filter((s) => s.length >= 7).some((s) => p === s || p.endsWith(s) || s.endsWith(p)));
      const candDomains = new Set(
        (Array.isArray(m.same_as) ? m.same_as : []).map(domainOf).filter(Boolean) as string[],
      );
      const domainMatch = srcDomains.size > 0 && [...srcDomains].some((d) => candDomains.has(d));
      const addressMatch =
        normAddr(m.address) !== '' && normAddr(m.address) === normAddr(src.address) &&
        (normZip(m.zip_code) === normZip(src.zip_code) || (m.city || '').toLowerCase() === (src.city || '').toLowerCase());
      // same-NAP = identical normalized street address in the same zip/city —
      // a duplicate, never a chain sibling. A shared phone is a chain
      // signal, NOT a dup signal (chains share phone blocks legitimately).
      const napEqual = addressMatch;

      const alreadyGrouped = sourceMemberSet.has(m.id);

      // Reuse the verdict scorer for a confidence hint — null when the pair
      // doesn't clear candidacy (e.g. email-only match on divergent names).
      const pairSignals = computeChainSignals([
        { id: src.id, business_name: src.business_name, address: src.address, zip_code: src.zip_code, city: src.city, state: src.state, phone: src.phone, category: src.category, same_as: src.same_as, owner_email: src.owner_email, owner_phone: src.owner_phone },
        { id: m.id, business_name: m.business_name, address: m.address, zip_code: m.zip_code, city: m.city, state: m.state, phone: m.phone, category: m.category, same_as: m.same_as, owner_email: m.owner_email, owner_phone: m.owner_phone },
      ]);

      return {
        seedId: m.id,
        businessName: m.business_name,
        address: m.address,
        city: m.city,
        state: m.state,
        phone: m.phone,
        ownerEmail: m.owner_email,
        status: m.status,
        claimed: !!m.claimed_at,
        label: (napEqual ? 'same_entity' : 'chain_candidate') as 'same_entity' | 'chain_candidate',
        alreadyGrouped,
        match: { nameTokens: shared, email: emailMatch, phone: phoneMatch, address: addressMatch, domain: domainMatch },
        confidence: pairSignals?.confidence ?? null,
        _rank: (emailMatch ? 4 : 0) + (phoneMatch ? 2 : 0) + (domainMatch ? 2 : 0) + (nameRatio >= 0.5 ? 2 : shared.length ? 1 : 0),
      };
    });

    // Keep only rows carrying an identity fragment, ranked strongest first.
    const filtered = candidates
      .filter((c) => c.match.email || c.match.phone || c.match.domain || c.match.nameTokens.length > 0 || c.match.address)
      .sort((a, b) => b._rank - a._rank)
      .slice(0, 50)
      .map(({ _rank, ...rest }) => rest);

    return {
      seed: {
        seedId: src.id,
        businessName: src.business_name,
        city: src.city,
        state: src.state,
        group: sourceGroup,
      },
      candidates: filtered,
    };
  }

  /**
   * Dismiss groups that shrank below two members — a one-location chain
   * is a resolved pair, not a chain. Shared by removeMembers/detachMember.
   */
  private async dismissShrunkenGroups(
    groupIds: string[],
    db: RawDb = prisma,
  ): Promise<string[]> {
    const ids = [...new Set(groupIds)];
    if (ids.length === 0) return [];
    const rows = await db.$queryRaw<{ id: string }[]>`
      UPDATE directory_chain_groups dcg
      SET status = 'dismissed', updated_at = now()
      WHERE dcg.id = ANY(${ids}::varchar[])
        AND dcg.status <> 'dismissed'
        AND (
          SELECT COUNT(*) FROM directory_chain_group_members m
          WHERE m.chain_group_id = dcg.id
        ) < 2
      RETURNING dcg.id
    `;
    return rows.map((r) => r.id);
  }

  /**
   * Suppression detach — a suppressed seed is terminal, not a location:
   * its membership rows die with it (same contract deleteSeed enforces).
   * Called inside the resolveDuplicates transaction and from
   * updateStatus('suppressed'). Groups that drop below two members are
   * dismissed — pass the tx client so the detach commits atomically with
   * the suppression.
   */
  async removeMembers(
    seedIds: string[],
    db: RawDb = prisma,
  ): Promise<{ removed: number; groupsDismissed: string[] }> {
    const ids = [...new Set(seedIds)];
    if (ids.length === 0) return { removed: 0, groupsDismissed: [] };
    const affected = (await db.$queryRaw<{ chain_group_id: string }[]>`
      SELECT DISTINCT chain_group_id FROM directory_chain_group_members
      WHERE seed_id = ANY(${ids}::varchar[])
    `) ?? [];
    const removed = await db.$executeRaw`
      DELETE FROM directory_chain_group_members WHERE seed_id = ANY(${ids}::varchar[])
    `;
    const groupsDismissed = await this.dismissShrunkenGroups(
      affected.map((a) => a.chain_group_id),
      db,
    );
    if (removed > 0 || groupsDismissed.length > 0) {
      logger.info('DirectoryChainService.removeMembers', undefined, {
        seedIds: ids,
        removed,
        groupsDismissed,
      });
    }
    return { removed, groupsDismissed };
  }

  /**
   * Panel "Remove from group" — detach one member from the groups the
   * context seed belongs to (scoped: a member can't reach into a group
   * the viewing seed isn't part of). No verdict, no suppression — the
   * repair path for a wrongly-linked sibling. Same shrink-dismiss rule.
   */
  async detachMember(input: {
    seedId: string;
    memberSeedId: string;
    actorId?: string | null;
  }): Promise<{ removed: boolean; groupsDismissed: string[] }> {
    const affected = await prisma.$queryRaw<{ chain_group_id: string }[]>`
      DELETE FROM directory_chain_group_members
      WHERE seed_id = ${input.memberSeedId}
        AND chain_group_id IN (
          SELECT chain_group_id FROM directory_chain_group_members WHERE seed_id = ${input.seedId}
        )
      RETURNING chain_group_id
    `;
    if (affected.length === 0) return { removed: false, groupsDismissed: [] };
    const groupsDismissed = await this.dismissShrunkenGroups(
      affected.map((a) => a.chain_group_id),
    );
    audit({
      actor: input.actorId ?? undefined,
      actorType: 'user',
      action: 'directory_chain.detach_member',
      payload: {
        seedId: input.seedId,
        memberSeedId: input.memberSeedId,
        groupsDismissed,
      },
    });
    logger.info('DirectoryChainService.detachMember', undefined, {
      seedId: input.seedId,
      memberSeedId: input.memberSeedId,
      groupsDismissed,
    });
    return { removed: true, groupsDismissed };
  }

  /**
   * A later non-chain verdict covering a group's full membership dismisses
   * the group (spec §4.3) — the chain read was wrong. Returns group ids.
   */
  async dismissForVerdict(seedIds: string[]): Promise<string[]> {
    const covered = await prisma.$queryRaw<{ chain_group_id: string }[]>`
      SELECT dcgm.chain_group_id
      FROM directory_chain_group_members dcgm
      GROUP BY dcgm.chain_group_id
      HAVING COUNT(*) FILTER (WHERE dcgm.seed_id = ANY(${seedIds}::varchar[])) = COUNT(*)
    `;
    if (covered.length === 0) return [];
    const ids = covered.map((c) => c.chain_group_id);
    await prisma.$executeRaw`
      UPDATE directory_chain_groups
      SET status = 'dismissed', updated_at = now()
      WHERE id = ANY(${ids}::varchar[]) AND status <> 'dismissed'
    `;
    return ids;
  }

  /**
   * §7.3 — "Add chain location" (spawn-sibling). One gesture: create the
   * sibling seed (identity fields inherited from the source — business
   * name, owner contact, categories, brand attributes; location fields
   * supplied by the operator), record the distinct_chain verdict, and
   * linkFromVerdict — which joins the source seed's existing group or
   * creates one. Runs the same-entity NAP check first: a spawn must never
   * mint a duplicate of an already-seeded location.
   */
  async spawnSeed(input: {
    sourceSeedId: string;
    address: string;
    city: string;
    state: string;
    zipCode?: string;
    phone?: string;
    whatsapp?: string;
    latitude?: number;
    longitude?: number;
    businessHours?: any;
    businessName?: string;
    notes?: string;
  }, ctx?: { actorId?: string | null; actorType?: string }): Promise<{
    seed: { id: string; tenantId: string; listingId: string; businessName: string };
    chainGroup: { chainGroupId: string; confidence: ChainConfidence; memberCount: number; created: boolean };
  } | { error: 'source_not_found' | 'same_entity_collision'; existingSeedId?: string }> {
    const srcRows = await prisma.$queryRaw<any[]>`
      SELECT dps.id, dps.tenant_id, dps.category, dps.owner_name, dps.owner_email, dps.owner_phone,
             dps.owner_contact_consent, dps.seed_batch,
             dl.business_name, dl.website, dl.same_as
      FROM directory_presence_seeds dps
      JOIN directory_listings_list dl ON dl.id = dps.listing_id
      WHERE dps.id = ${input.sourceSeedId} LIMIT 1
    `;
    const src = srcRows[0];
    if (!src) return { error: 'source_not_found' };

    // Same-entity NAP check on the new address — a same-address (+zip)
    // seed means this location is already seeded → dedup path, not spawn.
    const normAddr = input.address.toLowerCase().replace(/[^a-z0-9]/g, '');
    const zip5 = (input.zipCode || '').replace(/[^0-9]/g, '').slice(0, 5);
    const collisions = await prisma.$queryRaw<any[]>`
      SELECT dps.id, dl.address, dl.zip_code
      FROM directory_presence_seeds dps
      JOIN directory_listings_list dl ON dl.id = dps.listing_id
      WHERE dps.status <> 'dismissed'
        AND dl.address IS NOT NULL
        AND regexp_replace(lower(dl.address), '[^a-z0-9]', '', 'g') = ${normAddr}
        AND (regexp_replace(COALESCE(dl.zip_code,''), '[^0-9]', '', 'g') LIKE ${zip5 + '%'} OR ${zip5} = '')
      LIMIT 5
    `;
    if (collisions.length) {
      return { error: 'same_entity_collision', existingSeedId: collisions[0].id };
    }

    const { default: DirectoryPresenceSeedService } = await import('./DirectoryPresenceSeedService');
    const seed = await DirectoryPresenceSeedService.createSeed(
      {
        businessName: input.businessName || src.business_name,
        address: input.address,
        city: input.city,
        state: input.state,
        zipCode: input.zipCode,
        phone: input.phone,
        whatsapp: input.whatsapp,
        website: src.website || undefined,
        primaryCategory: src.category || 'retail',
        latitude: input.latitude,
        longitude: input.longitude,
        businessHours: input.businessHours,
        seedBatch: `${src.seed_batch || 'operator'}-chain`,
        identityConfidence: 'high',
        categoryFit: 'verified',
        notes: input.notes || `Spawned as chain sibling of seed ${input.sourceSeedId}.`,
        ownerName: src.owner_name || undefined,
        ownerEmail: src.owner_email || undefined,
        ownerPhone: src.owner_phone || undefined,
        ownerContactConsent: src.owner_contact_consent ?? undefined,
        listingOrigin: 'chain_spawn',
        sameAs: Array.isArray(src.same_as) ? src.same_as : undefined,
        provenance: [
          { fieldKey: 'business_name', value: input.businessName || src.business_name, sourceName: 'chain_spawn', confidence: 'high' },
          { fieldKey: 'owner_email', value: src.owner_email, sourceName: 'chain_spawn', confidence: 'high' },
          { fieldKey: 'address', value: input.address, sourceName: 'operator', confidence: 'high' },
        ],
      },
      ctx as any,
    );

    // Verdict + link in the same gesture — the dedup-verdict row protects
    // the funnel gate; linkFromVerdict joins/creates the group.
    const { default: ProvingGroundDedupService } = await import('./ProvingGroundDedupService');
    try {
      await ProvingGroundDedupService.recordVerdict(
        {
          seedIds: [input.sourceSeedId, seed.id],
          matchKey: 'name_city',
          verdict: 'distinct_chain',
          rationale: `Chain spawn: ${src.business_name} → ${seed.businessName} (${input.city}, ${input.state})`,
        },
        { userId: ctx?.actorId || undefined, actorType: ctx?.actorType || 'user' } as any,
      );
    } catch (err: any) {
      logger.warn('spawnSeed: verdict record failed (link still attempted)', undefined, {
        sourceSeedId: input.sourceSeedId,
        newSeedId: seed.id,
        error: { name: err?.name || 'Error', message: err?.message || String(err) },
      });
    }
    const chainGroup = await this.linkFromVerdict({
      seedIds: [input.sourceSeedId, seed.id],
      resolvedBy: ctx?.actorId || null,
    });

    audit({
      actor: ctx?.actorId ?? undefined,
      actorType: (ctx?.actorType as any) || 'user',
      action: 'directory_chain.spawn_seed',
      payload: { sourceSeedId: input.sourceSeedId, newSeedId: seed.id, chainGroupId: chainGroup.chainGroupId },
    });
    logger.info('DirectoryChainService.spawnSeed', undefined, {
      sourceSeedId: input.sourceSeedId,
      newSeedId: seed.id,
      chainGroupId: chainGroup.chainGroupId,
      memberCount: chainGroup.memberCount,
    });

    return {
      seed: { id: seed.id, tenantId: seed.tenantId, listingId: seed.listingId, businessName: seed.businessName },
      chainGroup,
    };
  }

  /**
   * §7.2 — the 1-click prospect build behind the feed's "Build sibling
   * campaigns" action. For each live member: promote its prospect-queue
   * entry via createCampaignFromQueue (idempotent — PG-seeded entries
   * graduate straight to the `seed` stage), group every resulting
   * campaign under one business_prospect_id (first member's campaign is
   * the primary sibling), and seed-link each member so the campaign's
   * seeded-listing surfaces resolve.
   *
   * Link role is always 'sibling': the seed's 'primary' link already
   * belongs to the scan campaign that produced it, and inside a chain
   * each location campaign is a sibling of the others. 'sibling' also
   * avoids ensureProspectSiblingLinks cross-wiring every location's
   * campaign to every location's seed.
   *
   * Partial-success semantics mirror createSeedsForProvingGround: each
   * member reports created/existing/skipped/failed and the group keeps
   * going. Members promoted independently arrive with auto-minted 1:1
   * prospects — those merge into the group's prospect automatically.
   * A prospect containing non-member campaigns (or a prospect-report
   * link) is a real sibling set: it is never stolen, and when merging
   * would require touching one, grouping is skipped entirely and
   * prospectConflict reports the ids for manual resolution.
   */
  async buildCampaignsForGroup(input: {
    chainGroupId: string;
    actorId?: string | null;
    ip?: string;
    userAgent?: string;
  }, ctx?: RequestCtx): Promise<{
    chainGroupId: string;
    businessProspectId: string | null;
    prospectConflict: string[] | null;
    members: Array<{
      seedId: string;
      status: 'created' | 'existing' | 'skipped' | 'failed';
      campaignId?: string;
      reason?: string;
      linked?: boolean;
    }>;
  }> {
    const groups = await prisma.$queryRaw<any[]>`
      SELECT id, status, source_signals
      FROM directory_chain_groups
      WHERE id = ${input.chainGroupId}
      LIMIT 1
    `;
    const group = groups[0];
    if (!group) throw new Error('chain_group_not_found');
    if (group.status === 'dismissed') throw new Error('chain_group_dismissed');

    const reqCtx: RequestCtx = ctx ?? {
      region: 'us-east-1',
      userId: input.actorId ?? undefined,
      ip: input.ip,
      userAgent: input.userAgent,
    };

    const members = await prisma.$queryRaw<any[]>`
      SELECT dcgm.seed_id, dps.status AS seed_status,
             pq.id AS queue_entry_id, pq.status AS queue_status,
             pq.processed_campaign_id
      FROM directory_chain_group_members dcgm
      JOIN directory_presence_seeds dps ON dps.id = dcgm.seed_id
      JOIN directory_listings_list dl ON dl.id = dps.listing_id
      LEFT JOIN LATERAL (
        SELECT id, status, processed_campaign_id
        FROM mkt_prospect_queue
        WHERE seed_id = dps.id
        ORDER BY (processed_campaign_id IS NOT NULL) DESC, created_at DESC
        LIMIT 1
      ) pq ON true
      WHERE dcgm.chain_group_id = ${input.chainGroupId}
        AND dps.status <> 'suppressed'
      ORDER BY dl.business_name
    `;
    if (members.length === 0) throw new Error('chain_group_empty');

    const { default: MarketingProspectQueueService } = await import('./MarketingProspectQueueService.js');
    const { default: DirectorySeedCampaignLinkService } = await import('./DirectorySeedCampaignLinkService.js');
    const { BusinessProspectService } = await import('./BusinessProspectService.js');
    const prospectService = BusinessProspectService.getInstance();

    const results: Array<{
      seedId: string;
      status: 'created' | 'existing' | 'skipped' | 'failed';
      campaignId?: string;
      reason?: string;
      linked?: boolean;
    }> = [];

    // 1. Promote each member's queue entry — createCampaignFromQueue is
    //    idempotent and already handles the PG-seeded graduation path.
    for (const m of members) {
      if (!m.queue_entry_id) {
        results.push({ seedId: m.seed_id, status: 'skipped', reason: 'no_queue_entry' });
        continue;
      }
      try {
        const r = await MarketingProspectQueueService.createCampaignFromQueue({
          queueEntryId: m.queue_entry_id,
          actingUserId: input.actorId ?? undefined,
        }, reqCtx);
        results.push({
          seedId: m.seed_id,
          status: r.created ? 'created' : 'existing',
          campaignId: r.campaign.id,
        });
      } catch (err: any) {
        results.push({ seedId: m.seed_id, status: 'failed', reason: err?.message || 'promote_failed' });
        logger.warn('DirectoryChainService.buildCampaignsForGroup — member promote failed', reqCtx, {
          chainGroupId: input.chainGroupId, seedId: m.seed_id,
          error: err?.message || String(err),
        });
      }
    }

    // 2. Group the campaigns under one business_prospect_id. Adopt an
    //    existing prospect when exactly one member already belongs to
    //    one; merge several prospects only when each is a member-only
    //    auto-mint (nothing to steal); otherwise refuse and report.
    const promoted = results.filter((r) => r.campaignId);
    let businessProspectId: string | null = null;
    let prospectConflict: string[] | null = null;
    if (promoted.length > 0) {
      const campRows = await prisma.mkt_campaigns_list.findMany({
        where: { id: { in: promoted.map((p) => p.campaignId!) } },
        select: { id: true, business_prospect_id: true, is_primary_sibling: true },
      }) as any[];
      const existingProspects = [...new Set(
        campRows.map((c) => c.business_prospect_id as string | null).filter(Boolean),
      )] as string[];

      // Queue promotions mint a 1:1 prospect per campaign, so members that
      // graduated independently arrive already spanning several prospects.
      // That case unifies safely — nothing is stolen when every campaign
      // carrying each conflicting prospect is itself a member — but a
      // prospect holding non-member campaigns (or a prospect-report link,
      // which would strand the link target) is a real sibling set and is
      // still surfaced as a conflict for manual resolution.
      let winner: string | null = null;
      if (existingProspects.length > 1) {
        const stamped = (group.source_signals as Record<string, unknown> | null)?.business_prospect_id as string | undefined;
        winner = stamped && existingProspects.includes(stamped)
          ? stamped
          : existingProspects[0];
        const prospectRows = await prisma.mkt_campaigns_list.findMany({
          where: { business_prospect_id: { in: existingProspects } },
          select: { id: true },
        }) as any[];
        const memberCampaignIds = new Set(promoted.map((p) => p.campaignId));
        const reportLinks = await prisma.mkt_prospect_report_links.findMany({
          where: { business_prospect_id: { in: existingProspects } },
          select: { business_prospect_id: true },
        }) as any[];
        const reported = new Set(reportLinks.map((r) => r.business_prospect_id as string));
        const stealFree = prospectRows.every((c) => memberCampaignIds.has(c.id))
          && existingProspects.every((p) => p === winner || !reported.has(p));
        if (!stealFree) {
          winner = null;
          prospectConflict = existingProspects;
          logger.warn('DirectoryChainService.buildCampaignsForGroup — members span multiple prospects', reqCtx, {
            chainGroupId: input.chainGroupId, prospects: existingProspects,
          });
        }
      }

      if (existingProspects.length <= 1 || winner) {
        businessProspectId = winner ?? existingProspects[0]
          ?? await prospectService.initializeProspectFromCampaign(promoted[0].campaignId!, reqCtx);
        for (const c of campRows) {
          if (c.business_prospect_id !== businessProspectId) {
            await prisma.mkt_campaigns_list.update({
              where: { id: c.id },
              data: { business_prospect_id: businessProspectId, is_primary_sibling: false } as any,
            });
          }
        }
        // An adopted prospect should already have a primary — but if the
        // build is the only member (or the flag was lost), pin it.
        const primaryCount = await prisma.mkt_campaigns_list.count({
          where: { business_prospect_id: businessProspectId, is_primary_sibling: true } as any,
        });
        if (primaryCount === 0) {
          await prisma.mkt_campaigns_list.update({
            where: { id: promoted[0].campaignId! },
            data: { is_primary_sibling: true } as any,
          });
        }
      }
    }

    // 3. Seed-link each promoted member (non-fatal per member).
    const linkCtx = {
      actorType: 'user' as const,
      actorId: input.actorId ?? undefined,
      ip: input.ip,
      userAgent: input.userAgent,
    };
    for (const r of results) {
      if (!r.campaignId) continue;
      try {
        // Already linked — leave the row alone (the upsert would otherwise
        // downgrade an existing 'primary' role to 'sibling').
        const existingLink = await prisma.$queryRaw<any[]>`
          SELECT link_role FROM directory_seed_campaign_links
          WHERE seed_id = ${r.seedId} AND campaign_id = ${r.campaignId}
          LIMIT 1
        `;
        if (existingLink[0]) {
          r.linked = true;
          continue;
        }
        await DirectorySeedCampaignLinkService.linkCampaign(r.seedId, r.campaignId, 'sibling', linkCtx);
        r.linked = true;
      } catch (err: any) {
        r.linked = false;
        logger.warn('DirectoryChainService.buildCampaignsForGroup — seed link failed (non-fatal)', reqCtx, {
          chainGroupId: input.chainGroupId, seedId: r.seedId, campaignId: r.campaignId,
          error: err?.message || String(err),
        });
      }
    }

    // 4. The operator worked the lead — candidate → confirmed, and stamp
    //    the prospect pointer onto source_signals for durable lineage.
    if (businessProspectId) {
      await prisma.$executeRaw`
        UPDATE directory_chain_groups
        SET status = CASE WHEN status = 'candidate' THEN 'confirmed' ELSE status END,
            source_signals = source_signals || ${JSON.stringify({ business_prospect_id: businessProspectId })}::jsonb,
            updated_at = now()
        WHERE id = ${input.chainGroupId}
      `;
    }

    audit({
      actor: input.actorId ?? undefined,
      actorType: 'user',
      action: 'directory_chain_group.build_campaigns',
      payload: {
        chainGroupId: input.chainGroupId,
        businessProspectId,
        prospectConflict,
        memberStatuses: results.map((r) => ({ seedId: r.seedId, status: r.status, campaignId: r.campaignId ?? null })),
      },
    });
    logger.info('DirectoryChainService.buildCampaignsForGroup', reqCtx, {
      chainGroupId: input.chainGroupId,
      businessProspectId,
      created: results.filter((r) => r.status === 'created').length,
      existing: results.filter((r) => r.status === 'existing').length,
    });

    return { chainGroupId: input.chainGroupId, businessProspectId, prospectConflict, members: results };
  }

  /**
   * Chain-group memberships for a set of seeds — the cleanup report calls
   * this once per run so group chips can show "already linked".
   */
  async membershipsForSeeds(seedIds: string[]): Promise<Map<string, string>> {
    if (seedIds.length === 0) return new Map();
    const rows = await prisma.$queryRaw<{ seed_id: string; chain_group_id: string }[]>`
      SELECT dcgm.seed_id, dcgm.chain_group_id
      FROM directory_chain_group_members dcgm
      JOIN directory_presence_seeds dps ON dps.id = dcgm.seed_id
      WHERE dcgm.seed_id = ANY(${seedIds}::varchar[])
        AND dps.status <> 'suppressed'
    `;
    return new Map(rows.map((r) => [r.seed_id, r.chain_group_id]));
  }

  /** The prospecting feed — groups + members + pitch hooks (spec §5.2). */
  async listFeed(): Promise<any[]> {
    const groups = await prisma.$queryRaw<any[]>`
      SELECT id, display_name, status, confidence, source_signals, created_at, updated_at
      FROM directory_chain_groups
      ORDER BY
        CASE status WHEN 'candidate' THEN 0 WHEN 'confirmed' THEN 1
                    WHEN 'claimed' THEN 2 WHEN 'org_linked' THEN 3 ELSE 4 END,
        created_at DESC
    `;
    if (groups.length === 0) return [];

    const members = await prisma.$queryRaw<any[]>`
      SELECT dcgm.chain_group_id, dps.id AS seed_id, dps.status AS seed_status,
             dps.owner_email, dps.owner_phone,
             dl.business_name, dl.slug, dl.city, dl.state, dl.phone, dl.is_published,
             dl.listing_origin, dl.primary_category,
             -- §2.3 roll-up: a member is regulated when its claimed tenant
             -- carries surface_policy.regulated, or (pre-claim) when its
             -- listing primary_category resolves to a policy-tagged
             -- platform category.
             (
               COALESCE((t.surface_policy->>'regulated')::boolean, false)
               OR EXISTS (
                 SELECT 1 FROM platform_categories pc
                 WHERE pc.is_active IS DISTINCT FROM false
                   AND COALESCE(array_length(pc.policy_tags, 1), 0) > 0
                   AND (
                     pc.slug = dl.primary_category
                     OR pc.google_category_id = dl.primary_category
                     OR pc.gcid = dl.primary_category
                     OR pc.slug = lower(regexp_replace(dl.primary_category, '[\\s_]+', '-', 'g'))
                     OR pc.google_category_id = lower(regexp_replace(dl.primary_category, '[\\s_]+', '-', 'g'))
                     OR pc.gcid = lower(regexp_replace(dl.primary_category, '[\\s_]+', '-', 'g'))
                     OR pc.gcid = 'gcid:' || lower(regexp_replace(dl.primary_category, '[\\s_]+', '-', 'g'))
                   )
               )
             ) AS member_regulated,
             mcamp.id AS campaign_id, mcamp.display_id AS campaign_display_id,
             mcamp.business_prospect_id AS campaign_prospect_id,
             EXISTS(
               SELECT 1 FROM directory_claim_tokens dct
               WHERE dct.seed_id = dps.id AND dct.consumed_at IS NULL AND dct.expires_at > now()
             ) AS has_active_claim_token
      FROM directory_chain_group_members dcgm
      JOIN directory_presence_seeds dps ON dps.id = dcgm.seed_id
      JOIN directory_listings_list dl ON dl.id = dps.listing_id
      LEFT JOIN tenants t ON t.id = dps.tenant_id
      LEFT JOIN LATERAL (
        SELECT processed_campaign_id
        FROM mkt_prospect_queue
        WHERE seed_id = dps.id AND processed_campaign_id IS NOT NULL
        ORDER BY processed_at DESC NULLS LAST, created_at DESC
        LIMIT 1
      ) pq ON true
      LEFT JOIN mkt_campaigns_list mcamp ON mcamp.id = pq.processed_campaign_id
      ORDER BY dl.business_name
    `;

    const byGroup = new Map<string, any[]>();
    for (const m of members) {
      const list = byGroup.get(m.chain_group_id) ?? [];
      list.push(m);
      byGroup.set(m.chain_group_id, list);
    }

    const statusOrder: Record<string, number> = {
      draft: 0, published: 1, invited: 2, claimed: 3, suppressed: 4,
    };

    return groups.map((g) => {
      const ms = byGroup.get(g.id) ?? [];
      const live = ms.filter((m) => m.seed_status !== 'suppressed');
      const sourceSignals = (g.source_signals ?? {}) as Record<string, unknown>;
      const uniqueSignals = [...new Set((sourceSignals.signals as string[] | undefined) ?? [])];
      const cities = [...new Set(live.map((m) => m.city).filter(Boolean))] as string[];
      const names = live.map((m) => m.business_name).filter(Boolean) as string[];
      const contact = live.find((m) => m.owner_email || m.owner_phone) ?? null;
      // The §7.2 prospect build stamps source_signals.business_prospect_id;
      // member campaigns' own prospect ids are the fallback witness (and
      // surface a conflict when members somehow span multiple prospects).
      const memberProspects = [...new Set(
        live.map((m) => m.campaign_prospect_id as string | null).filter(Boolean),
      )] as string[];

      return {
        chainGroupId: g.id,
        displayName: g.display_name ?? names[0] ?? g.id,
        status: g.status,
        confidence: g.confidence,
        sourceSignals,
        cities,
        businessProspectId:
          (sourceSignals.business_prospect_id as string | undefined)
          ?? (memberProspects.length === 1 ? memberProspects[0] : null),
        prospectConflict: memberProspects.length > 1 ? memberProspects : null,
        contact: {
          phone: live.find((m) => m.phone)?.phone ?? null,
          ownerEmail: contact?.owner_email ?? null,
          ownerPhone: contact?.owner_phone ?? null,
        },
        // §2.3 roll-up — "1 of 2 locations restricted from Google surfaces."
        regulated: {
          flagged: live.filter((m) => m.member_regulated).length,
          total: live.length,
        },
        members: live.map((m) => ({
          seedId: m.seed_id,
          businessName: m.business_name,
          slug: m.slug,
          city: m.city,
          state: m.state,
          status: m.seed_status,
          isPublished: !!m.is_published,
          listingOrigin: m.listing_origin,
          hasActiveClaimToken: !!m.has_active_claim_token,
          campaignId: m.campaign_id ?? null,
          campaignDisplayId: m.campaign_display_id ?? null,
          regulated: !!m.member_regulated,
        })),
        claimProgress: {
          total: ms.length,
          live: live.length,
          claimed: ms.filter((m) => m.seed_status === 'claimed').length,
          invited: ms.filter((m) => m.seed_status === 'invited' || m.has_active_claim_token).length,
        },
        pitchHooks: buildPitchHooks(uniqueSignals, sourceSignals, names, cities),
        createdAt: g.created_at ? new Date(g.created_at).toISOString() : null,
        // Feed sort hint for clients — most-workable lead state.
        memberStatusRank: Math.min(...ms.map((m) => statusOrder[m.seed_status] ?? 9)),
      };
    });
  }
}

export default new DirectoryChainService();
export { DirectoryChainService };
