/**
 * DirectorySeedCleanupService — post-batch-publish verification surface.
 *
 * Publish-first / clean-later: seeds ship publicly the moment they're
 * published (every public field is meant to carry provenance), so the
 * operator reviews the batch afterwards — duplicate groups, thin-seed
 * completeness — and resolves from one panel.
 *
 *   - getCleanupReport(seedBatch?)
 *       Duplicate groups use the SAME normalizers as the funnel's
 *       detection (SeedFunnelAnalyticsService spec §3.1: phone digits /
 *       address+city punctuation-stripped / name+city over business_name +
 *       name_variants) so verdicts recorded here clear the funnel's
 *       duplicateSeedCount gate. name_city exists because a thin twin with
 *       a placeholder address and no phone shares neither of the other
 *       keys with its richer sibling; candidate spellings are anchored on
 *       the business_name's leading token so scraped middle-of-name
 *       variants can't pull different storefronts into a group. A batch-scoped report still
 *       compares against ALL live seeds — a batch can duplicate an older
 *       seed from a previous batch, not just siblings. Verdicts are
 *       returned with each group rather than filtering them out, so the
 *       panel can show resolved history.
 *       Completeness reports which contract fields each seed is missing:
 *       canonical provenance rows (name/address/phone/website/
 *       primary_category/secondary_categories/hours — the createFromCampaign
 *       birth set), SEO enrichment (description/keywords/same_as +
 *       seo_enrichment json), attributes. Proving-ground ('pg-*') batches
 *       are flagged — their thin profile is structural (the pg path only
 *       writes discovery:* provenance), not a defect.
 *       orphanSeedTenants lists seed-tier tenants with no seed row —
 *       debris from pre-atomic createSeed failures; dead shells with no
 *       memberships, surfaced so they don't accumulate invisibly.
 *   - resolveDuplicates({keepSeedId, suppressSeedIds, matchKey, rationale})
 *       Dedicated atomic resolve: suppress the losers + revoke their live
 *       claim tokens in one transaction, then record the dedup verdict
 *       (same_entity → merge_into) so the name_variants identity ledger
 *       accumulates and the funnel gate clears. Claimed seeds can be the
 *       KEEPER but never a loser — refusing rather than silently retiring
 *       a real customer.
 *   - backfillEnrichment({seedIds})
 *       Brings thin seeds up to the createFromCampaign birth standard:
 *       decomposes a full single-line address out of the street column
 *       (stored city/state win; zip_code fills only when empty), then
 *       canonical provenance INSERT ... ON CONFLICT DO NOTHING (never
 *       overwrites an existing or operator-overridden row), sourced
 *       attributes mined from the linked queue entry's business_snapshot,
 *       then SEO per-seed through getComposedEnrichment — the same
 *       campaign/market compose lanes Reset uses, but fill-missing only
 *       (Reset is the overwrite path). Both bulk writers — backfill and
 *       recompose — only touch draft/published seeds; invited (live claim
 *       link outstanding), claimed and suppressed are skipped.
 */

import { prisma } from '../prisma';
import { logger } from '../logger';
import { audit } from '../audit';
import { generateDirectoryFieldProvenanceId } from '../lib/id-generator';
import DirectoryPresenceSeedService from './DirectoryPresenceSeedService';
import DirectorySeedCampaignLinkService from './DirectorySeedCampaignLinkService';
import ProvingGroundDedupService, { type DedupMatchKey } from './ProvingGroundDedupService';
import DirectoryChainService, { computeChainSignals } from './DirectoryChainService';
import { isJunkAddress } from './directory/seedPublishability';
import { addressParser } from '../lib/address-parser';
import {
  ATTRIBUTE_AUDIT_PLATFORMS,
  extractAttributesFromAudits,
  normalizeAttributeEntry,
} from './directory/listingAttributes';
import { buildSeoEnrichmentJson, DISCLOSURE_SENTENCE, type SeedSeoPacket } from './directory/SeedSeoComposer';

type SeedAuditCtx = {
  actorId?: string;
  actorType?: 'user' | 'system' | 'integration' | 'customer';
  ip?: string;
  userAgent?: string;
};

export interface CleanupSeedRef {
  seedId: string;
  businessName: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  phone: string | null;
  category: string | null;
  status: string;
  seedBatch: string | null;
  isPgBatch: boolean;
  slug: string | null;
  isPublished: boolean;
  hasActiveClaimToken: boolean;
  primaryCampaignId: string | null;
  /** Prospect-queue lane for the seed's producing entry — null when the
   *  seed was born campaign-side (no queue row). 'verify_then_outreach'
   *  renders as "verify pending" on the card. */
  queueStatus: string | null;
  /** Thin/heavy signals for keeper picks — the same columns the report
   *  already selects, surfaced so the card can show *why* one record is
   *  richer instead of letting the operator pick the thinner twin. */
  richness: {
    descLen: number;
    hasWebsite: boolean;
    hasHours: boolean;
    secondaryCats: number;
    attributes: number;
    keywords: number;
    seoEnrichment: boolean;
    identityConfidence: string | null;
  };
  /** Composite weight for a recommended-keeper hint (display only — the
   *  operator still picks). phone/description/seo weigh most. */
  richnessScore: number;
}

export interface CleanupDuplicateGroup {
  matchKey: DedupMatchKey;
  seedIds: string[];
  seeds: CleanupSeedRef[];
  verdict: {
    verdict: string;
    mergeInto: string | null;
    resolvedBy: string | null;
    resolvedAt: string | null;
    rationale: string | null;
  } | null;
  /** Chain candidacy — phone + name_city groups (Migration 359, spec §4.1;
   *  address_city groups are merge territory: same address = same
   *  storefront, not a chain). */
  chain: {
    confidence: 'chain_confirmed' | 'chain_probable';
    signals: string[];
    sharedPhone: string | null;
    nameTokenOverlap: string[];
    existingChainGroupId: string | null;
  } | null;
}

export interface CleanupThinSeed {
  seedId: string;
  businessName: string | null;
  seedBatch: string | null;
  isPgBatch: boolean;
  status: string;
  missing: string[];
}

export interface CleanupOrphanTenant {
  tenantId: string;
  name: string | null;
  /** 'directory_seed' for a createSeed that died mid-flight; anything else
   *  (e.g. 'independent') means a different origin — flagged, not
   *  auto-attributed. */
  orgStandingMode: string | null;
  createdAt: string | null;
  /** Bare orphans carry no listing; a listing here means createSeed died
   *  after the listing insert but before the seed insert. */
  listingId: string | null;
  slug: string | null;
  isPublished: boolean;
}

export interface CleanupReport {
  generatedAt: string;
  seedBatch: string | null;
  /** Batch option universe — the label plus the facts a human needs to
   *  recognise the cohort without decoding pg-/from-campaign- slugs. */
  batches: Array<{
    seedBatch: string;
    seedCount: number;
    isPgBatch: boolean;
    /** Earliest seed in the cohort — the batch's birth date. */
    createdAt: string | null;
    /** Dominant shelf in the cohort (MODE — ties break alphabetically). */
    topCategory: string | null;
    /** Distinct shelves, so the label can collapse the rest to "+N". */
    categoryCount: number;
    /** Dominant "City, ST" in the cohort (state omitted when absent). */
    topPlace: string | null;
    /** Distinct places, so the label can collapse the rest to "+N". */
    placeCount: number;
  }>;
  duplicateGroups: CleanupDuplicateGroup[];
  completeness: {
    totalSeeds: number;
    thinSeeds: CleanupThinSeed[];
    summary: Record<string, number>;
  };
  /** Seed-tier tenants with no directory_presence_seeds row — the debris
   *  a non-atomic createSeed left when an insert failed mid-flight (the
   *  2026-10-29 500s produced several). Dead shells: zero user
   *  memberships, invisible to every seed surface. Global — not batch
   *  scoped; there is no seed row to carry a batch. */
  orphanSeedTenants: CleanupOrphanTenant[];
}

/**
 * Normalized "name in city" dup key — same punctuation-strip convention as
 * the phone/address_city keys. Requires a usable name (≥3 alphanumeric
 * chars) and a city; both pieces collapse to lowercase single-spaced text.
 * Keep in lockstep with the name_dups CTE in SeedFunnelAnalyticsService.
 */
function normalizeNameCityKey(
  name: string | null | undefined,
  city: string | null | undefined,
): string | null {
  if (!name || !city) return null;
  const n = name.toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
  const c = city.toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
  if (n.replace(/ /g, '').length < 3 || !c) return null;
  return `${n} ${c}`;
}

/** Leading token of a normalized name — the anchor every grouping
 *  candidate must share with the seed's own business_name. */
function firstNameToken(name: string | null | undefined): string | null {
  if (!name) return null;
  const n = name.toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
  return n.split(' ')[0] || null;
}

/** Every name+city key a seed can claim: its business_name plus each
 *  name_variants entry (post-merge the keeper absorbs loser names, so a
 *  re-seeded variant still groups with the survivor).
 *
 *  First-token anchor: a candidate spelling only counts when it leads
 *  with the same token as the seed's business_name — variants are fuzzy
 *  scraped spellings, and "Halal Market (Halalmarket Indiana)" recorded
 *  on "Shams Halal market & Afghan Kitchen" is a middle-of-name hit that
 *  pulled two different storefronts into one group (observed 2026-12-14).
 *  Anchored keys still cover suffix variants ('Viet Hua — Castleton') and
 *  same-lead rebrands. A seed with no usable business_name has no anchor —
 *  its variants key independently (same behaviour as before). */
function nameCityKeysFor(seed: {
  business_name?: string | null;
  name_variants?: string[] | null;
  city?: string | null;
}): string[] {
  const keys = new Set<string>();
  const anchor = firstNameToken(seed.business_name);
  for (const n of [seed.business_name, ...(Array.isArray(seed.name_variants) ? seed.name_variants : [])]) {
    if (anchor && firstNameToken(n) !== anchor) continue;
    const key = normalizeNameCityKey(n, seed.city ?? null);
    if (key) keys.add(key);
  }
  return [...keys];
}

const CANONICAL_PROVENANCE_KEYS = [
  'name',
  'address',
  'phone',
  'website',
  'primary_category',
  'secondary_categories',
  'hours',
] as const;

class DirectorySeedCleanupService {
  /** seed_batch convention for proving-ground batches: pg-<campaign>-<date>. */
  private isPgBatch(seedBatch: string | null | undefined): boolean {
    return typeof seedBatch === 'string' && seedBatch.startsWith('pg-');
  }

  /**
   * Duplicate groups + completeness for a batch (or every live seed when
   * seedBatch is omitted). Duplicate detection compares against ALL live
   * seeds; a batch filter only narrows which groups are surfaced (any group
   * containing a batch member) and which seeds get completeness rows.
   */
  async getCleanupReport(seedBatch?: string): Promise<CleanupReport> {
    // Verdict ledger — keyed on (sorted seed_ids, match_key), mirrors the
    // funnel's exclusion join but surfaces the verdict instead of hiding.
    // Fetched first so verdict members (even suppressed ones) stay in the
    // seed read — a resolved group is history and must remain visible after
    // the loser leaves the live surfaces.
    const verdictRows = await prisma.$queryRaw<any[]>`
      SELECT seed_ids, match_key, verdict, merge_into, resolved_by, resolved_at, rationale
      FROM mkt_prospect_dedup_verdicts
    `;
    const verdictByKey = new Map<string, any>(
      verdictRows.map((v) => [`${v.match_key}:${(v.seed_ids as string[]).join(',')}`, v]),
    );
    const verdictSeedIds = [...new Set(verdictRows.flatMap((v) => v.seed_ids as string[]))];

    // All live seeds — suppressed is terminal (off every surface, never a
    // dup candidate); claimed stays in: it can be the keeper and operators
    // still need to see a live listing colliding with a real customer.
    // Verdict participants ride the OR clause so resolved groups keep their
    // full member set even after suppression.
    const seeds = await prisma.$queryRaw<any[]>`
      SELECT dps.id, dps.tenant_id, dps.listing_id, dps.status, dps.seed_batch,
             dps.category, dps.city AS seed_city, dps.state AS seed_state,
             dps.identity_confidence, dps.seo_enrichment,
             dps.owner_email, dps.owner_phone, dps.name_variants,
             dl.business_name, dl.address, dl.zip_code, dl.city, dl.state, dl.phone,
             dl.website, dl.slug, dl.is_published, dl.description,
             dl.keywords, dl.same_as, dl.secondary_categories,
             dl.business_hours, dl.attributes,
             EXISTS(
               SELECT 1 FROM directory_claim_tokens dct
               WHERE dct.seed_id = dps.id AND dct.consumed_at IS NULL
             ) AS has_active_claim_token,
             (
               SELECT dscl.campaign_id FROM directory_seed_campaign_links dscl
               WHERE dscl.seed_id = dps.id AND dscl.link_role = 'primary'
               LIMIT 1
             ) AS primary_campaign_id,
             (
               SELECT pq.status FROM mkt_prospect_queue pq
               WHERE pq.seed_id = dps.id
               ORDER BY pq.created_at DESC
               LIMIT 1
             ) AS queue_status
      FROM directory_presence_seeds dps
      JOIN directory_listings_list dl ON dl.id = dps.listing_id
      WHERE dps.status IS DISTINCT FROM 'suppressed'
         OR dps.id = ANY(${verdictSeedIds}::text[])
    `;

    const toRef = (s: any): CleanupSeedRef => {
      const descLen = typeof s.description === 'string' ? s.description.length : 0;
      const secondaryCats = Array.isArray(s.secondary_categories) ? s.secondary_categories.length : 0;
      const attributes = Array.isArray(s.attributes) ? s.attributes.length : 0;
      const keywords = Array.isArray(s.keywords) ? s.keywords.length : 0;
      const hasPhone = !!s.phone;
      const hasWebsite = !!s.website;
      const hasHours = !!s.business_hours;
      const seoEnrichment = !!s.seo_enrichment;
      const richnessScore =
        (hasPhone ? 2 : 0) + (descLen > 0 ? 2 : 0) + (seoEnrichment ? 2 : 0) +
        (hasWebsite ? 1 : 0) + (hasHours ? 1 : 0) + (keywords > 0 ? 1 : 0) +
        Math.min(secondaryCats, 2) + Math.min(attributes, 3) + (s.is_published ? 1 : 0);
      return {
        seedId: s.id,
        businessName: s.business_name,
        address: s.address,
        city: s.city ?? s.seed_city,
        state: s.state ?? s.seed_state,
        phone: s.phone,
        category: s.category,
        status: s.status,
        seedBatch: s.seed_batch,
        isPgBatch: this.isPgBatch(s.seed_batch),
        slug: s.slug,
        isPublished: !!s.is_published,
        hasActiveClaimToken: !!s.has_active_claim_token,
        primaryCampaignId: s.primary_campaign_id,
        queueStatus: s.queue_status ?? null,
        richness: {
          descLen, hasWebsite, hasHours, secondaryCats, attributes,
          keywords, seoEnrichment,
          identityConfidence: s.identity_confidence ?? null,
        },
        richnessScore,
      };
    };

    // ── Duplicate groups — same normalizers as the funnel detection so
    // verdict keys (sorted seed_ids + match_key) line up and clear the
    // preflight gate. ────────────────────────────────────────────────
    const phoneGroups = new Map<string, any[]>();
    const addressGroups = new Map<string, any[]>();
    const nameCityGroups = new Map<string, Map<string, any>>();
    for (const s of seeds) {
      // Suppressed is never a dup candidate — it's in the read set only so
      // verdicted groups keep their member history for display.
      if (s.status === 'suppressed') continue;
      const phoneDigits = s.phone ? String(s.phone).replace(/[^0-9]/g, '') : '';
      if (phoneDigits.length >= 7) {
        const list = phoneGroups.get(phoneDigits) ?? [];
        list.push(s);
        phoneGroups.set(phoneDigits, list);
      }
      const city = s.city ?? s.seed_city;
      if (s.address && city) {
        const key = `${s.address} ${city}`
          .toLowerCase()
          .replace(/[^a-z0-9 ]/g, '')
          .trim();
        const list = addressGroups.get(key) ?? [];
        list.push(s);
        addressGroups.set(key, list);
      }
      for (const key of nameCityKeysFor({ business_name: s.business_name, name_variants: s.name_variants, city })) {
        const members = nameCityGroups.get(key) ?? new Map<string, any>();
        members.set(s.id, s);
        nameCityGroups.set(key, members);
      }
    }

    const inScope = (members: any[]) =>
      !seedBatch || members.some((m) => m.seed_batch === seedBatch);

    const groupCandidates: Array<{ matchKey: DedupMatchKey; members: any[] }> = [];
    for (const members of phoneGroups.values()) {
      if (members.length > 1 && inScope(members)) {
        groupCandidates.push({ matchKey: 'phone', members });
      }
    }
    for (const members of addressGroups.values()) {
      if (members.length > 1 && inScope(members)) {
        groupCandidates.push({ matchKey: 'address_city', members });
      }
    }
    // name_city — the same member set can surface under several name keys
    // (keeper name + a shared variant), so dedupe on the sorted seed set.
    const seenNameCitySets = new Set<string>();
    for (const memberMap of nameCityGroups.values()) {
      const members = [...memberMap.values()];
      if (members.length < 2 || !inScope(members)) continue;
      const setKey = members.map((m) => m.id as string).sort().join(',');
      if (seenNameCitySets.has(setKey)) continue;
      seenNameCitySets.add(setKey);
      groupCandidates.push({ matchKey: 'name_city', members });
    }

    // (Verdict ledger fetched above the seed query — see verdictByKey.)

    // Chain candidacy — phone + name_city groups (address_city groups are
    // merge territory: same address = same storefront, not a chain).
    // Memberships are fetched once so the card can show "already linked".
    const chainCandidateSeedIds = [
      ...new Set(
        groupCandidates
          .filter((c) => c.matchKey !== 'address_city')
          .flatMap((c) => c.members.map((m) => m.id as string)),
      ),
    ];
    const chainMemberships = await DirectoryChainService.membershipsForSeeds(chainCandidateSeedIds);

    const duplicateGroups: CleanupDuplicateGroup[] = groupCandidates
      .map(({ matchKey, members }) => {
        const seedIds = members.map((m) => m.id).sort();
        const verdict = verdictByKey.get(`${matchKey}:${seedIds.join(',')}`);
        const signals = matchKey !== 'address_city'
          ? computeChainSignals(members.map((m) => ({
              id: m.id,
              business_name: m.business_name,
              address: m.address,
              zip_code: m.zip_code,
              city: m.city ?? m.seed_city,
              state: m.state ?? m.seed_state,
              phone: m.phone,
              category: m.category,
              same_as: m.same_as,
              owner_email: m.owner_email,
              owner_phone: m.owner_phone,
            })))
          : null;
        return {
          matchKey,
          seedIds,
          seeds: members
            .slice()
            .sort((a, b) => String(a.id).localeCompare(String(b.id)))
            .map(toRef),
          chain: signals
            ? {
                confidence: signals.confidence,
                signals: signals.signals,
                sharedPhone: signals.sharedPhone,
                nameTokenOverlap: signals.nameTokenOverlap,
                existingChainGroupId:
                  seedIds.map((id) => chainMemberships.get(id)).find(Boolean) ?? null,
              }
            : null,
          verdict: verdict
            ? {
                verdict: verdict.verdict,
                mergeInto: verdict.merge_into,
                resolvedBy: verdict.resolved_by,
                resolvedAt: verdict.resolved_at ? new Date(verdict.resolved_at).toISOString() : null,
                rationale: verdict.rationale,
              }
            : null,
        };
      })
      .sort((a, b) => Number(!!a.verdict) - Number(!!b.verdict));

    // Resolved-and-applied history: once a loser is suppressed the group
    // leaves candidate detection entirely — re-emit verdicted groups whose
    // members are no longer all live so "resolved" stays visible instead
    // of the group silently evaporating from the report.
    const seedById = new Map(seeds.map((s) => [s.id as string, s]));
    const liveGroupKeys = new Set(
      duplicateGroups.map((g) => `${g.matchKey}:${g.seedIds.join(',')}`),
    );
    for (const v of verdictRows) {
      const seedIds = v.seed_ids as string[];
      if (liveGroupKeys.has(`${v.match_key}:${seedIds.join(',')}`)) continue;
      const members = seedIds.map((id) => seedById.get(id)).filter(Boolean);
      if (members.length < 2 || !inScope(members)) continue;
      duplicateGroups.push({
        matchKey: v.match_key as DedupMatchKey,
        seedIds,
        seeds: members.slice().sort((a, b) => String(a.id).localeCompare(String(b.id))).map(toRef),
        chain: null,
        verdict: {
          verdict: v.verdict,
          mergeInto: v.merge_into,
          resolvedBy: v.resolved_by,
          resolvedAt: v.resolved_at ? new Date(v.resolved_at).toISOString() : null,
          rationale: v.rationale,
        },
      });
    }

    // ── Completeness — scoped seeds only (batch filter applies here). ──
    const scopedSeeds = seedBatch ? seeds.filter((s) => s.seed_batch === seedBatch) : seeds;
    const scopedIds = scopedSeeds.map((s) => s.id);

    const provenanceRows = scopedIds.length
      ? await prisma.$queryRaw<any[]>`
          SELECT seed_id, field_key
          FROM directory_field_provenance
          WHERE seed_id = ANY(${scopedIds}::varchar[])
            AND field_key NOT LIKE 'discovery:%'
        `
      : [];
    const provenanceBySeed = new Map<string, Set<string>>();
    for (const p of provenanceRows) {
      const set = provenanceBySeed.get(p.seed_id) ?? new Set<string>();
      set.add(p.field_key);
      provenanceBySeed.set(p.seed_id, set);
    }

    const thinSeeds: CleanupThinSeed[] = [];
    const summary: Record<string, number> = {};
    const bump = (key: string) => {
      summary[key] = (summary[key] ?? 0) + 1;
    };

    for (const s of scopedSeeds) {
      // Suppressed seeds only enter the read set as verdicted-group member
      // history — they are retired and unactionable, not thin.
      if (s.status === 'suppressed') continue;
      const prov = provenanceBySeed.get(s.id) ?? new Set<string>();
      const missing: string[] = [];

      // Canonical provenance — required when the field carries a value.
      // Address is the listing's anchor — a live seed with no address (or
      // a scan placeholder like "unverified (Southport search)") violates
      // the same publish-gate rule isJunkAddress enforces, so flag it here
      // rather than letting it hide behind real completeness chips.
      if (!s.address) { missing.push('address'); bump('address'); }
      else if (isJunkAddress(s.address)) { missing.push('address_junk'); bump('address_junk'); }

      if (!prov.has('name')) { missing.push('provenance:name'); bump('provenance:name'); }
      if (!prov.has('address') && s.address) { missing.push('provenance:address'); bump('provenance:address'); }
      if (!prov.has('phone') && s.phone) { missing.push('provenance:phone'); bump('provenance:phone'); }
      if (!prov.has('primary_category')) { missing.push('provenance:primary_category'); bump('provenance:primary_category'); }
      if (!prov.has('website') && s.website) { missing.push('provenance:website'); bump('provenance:website'); }
      if (!prov.has('secondary_categories') && Array.isArray(s.secondary_categories) && s.secondary_categories.length > 0) {
        missing.push('provenance:secondary_categories'); bump('provenance:secondary_categories');
      }
      if (!prov.has('hours') && s.business_hours) { missing.push('provenance:hours'); bump('provenance:hours'); }

      // SEO enrichment — the createFromCampaign birth packet.
      if (!s.description) { missing.push('description'); bump('description'); }
      if (!Array.isArray(s.keywords) || s.keywords.length === 0) { missing.push('keywords'); bump('keywords'); }
      if (!s.seo_enrichment) { missing.push('seo_enrichment'); bump('seo_enrichment'); }
      if (!Array.isArray(s.same_as) || s.same_as.length === 0) { missing.push('same_as'); bump('same_as'); }
      if (!Array.isArray(s.attributes) || s.attributes.length === 0) { missing.push('attributes'); bump('attributes'); }
      if (!s.business_hours) { missing.push('hours'); bump('hours'); }
      if (!Array.isArray(s.secondary_categories) || s.secondary_categories.length === 0) {
        missing.push('secondary_categories'); bump('secondary_categories');
      }

      if (missing.length > 0) {
        thinSeeds.push({
          seedId: s.id,
          businessName: s.business_name,
          seedBatch: s.seed_batch,
          isPgBatch: this.isPgBatch(s.seed_batch),
          status: s.status,
          missing,
        });
      }
    }

    // Batch selector universe. The label alone (pg-<campaign>-<date>,
    // from-campaign-<id>) is unreadable in a dropdown, so each row carries
    // the cohort's birth date, its dominant shelf and its dominant
    // "City, ST" — the web side composes
    // "Oct 28 · African Grocery Store · Kansas City, MO +9 · 42 seeds".
    // MODE (not ARRAY_AGG's alphabetical first) so a multi-city cohort
    // leads with the city that actually holds most of its seeds.
    const batches = await prisma.$queryRaw<any[]>`
      SELECT seed_batch,
             COUNT(*)::int AS seed_count,
             MIN(created_at) AS created_at,
             MODE() WITHIN GROUP (ORDER BY category)
               FILTER (WHERE NULLIF(category, '') IS NOT NULL) AS top_category,
             (COUNT(DISTINCT NULLIF(category, ''))
               FILTER (WHERE NULLIF(category, '') IS NOT NULL))::int AS category_count,
             MODE() WITHIN GROUP (ORDER BY CONCAT_WS(', ', NULLIF(city, ''), NULLIF(state, '')))
               FILTER (WHERE COALESCE(NULLIF(city, ''), NULLIF(state, '')) IS NOT NULL) AS top_place,
             (COUNT(DISTINCT CONCAT_WS(', ', NULLIF(city, ''), NULLIF(state, '')))
               FILTER (WHERE COALESCE(NULLIF(city, ''), NULLIF(state, '')) IS NOT NULL))::int AS place_count
      FROM directory_presence_seeds
      WHERE seed_batch IS NOT NULL
      GROUP BY seed_batch
      ORDER BY MAX(created_at) DESC
    `;

    // Orphaned seed-tier tenants — a directory_presence tenant with no
    // seed row means createSeed died mid-insert before it was made atomic
    // (tenant / listing written, seed never). Global, not batch-scoped:
    // the missing seed row is what would carry the batch label.
    const orphanRows = await prisma.$queryRaw<any[]>`
      SELECT t.id, t.name, t.org_standing_mode, t.created_at,
             l.id AS listing_id, l.slug, l.is_published
      FROM tenants t
      LEFT JOIN directory_listings_list l ON l.tenant_id = t.id
      WHERE t.subscription_tier = 'directory_presence'
        AND NOT EXISTS (
          SELECT 1 FROM directory_presence_seeds s WHERE s.tenant_id = t.id
        )
      ORDER BY t.created_at
    `;

    return {
      generatedAt: new Date().toISOString(),
      seedBatch: seedBatch ?? null,
      batches: batches.map((b) => ({
        seedBatch: b.seed_batch,
        seedCount: b.seed_count,
        isPgBatch: this.isPgBatch(b.seed_batch),
        createdAt: b.created_at ? new Date(b.created_at).toISOString() : null,
        topCategory: b.top_category ?? null,
        categoryCount: b.category_count ?? 0,
        topPlace: b.top_place ?? null,
        placeCount: b.place_count ?? 0,
      })),
      duplicateGroups,
      completeness: {
        totalSeeds: scopedSeeds.length,
        thinSeeds,
        summary,
      },
      orphanSeedTenants: orphanRows.map((t) => ({
        tenantId: t.id,
        name: t.name ?? null,
        orgStandingMode: t.org_standing_mode ?? null,
        createdAt: t.created_at ? new Date(t.created_at).toISOString() : null,
        listingId: t.listing_id ?? null,
        slug: t.slug ?? null,
        isPublished: !!t.is_published,
      })),
    };
  }

  /**
   * Resolve a duplicate group: keep one seed, suppress the losers, revoke
   * their live claim tokens, re-home their campaign links and suggestion
   * rows onto the keeper, and record the same_entity verdict so the
   * survivor absorbs the losers' name variants (identity ledger) and the
   * funnel gate clears.
   */
  async resolveDuplicates(input: {
    keepSeedId: string;
    suppressSeedIds: string[];
    matchKey: DedupMatchKey;
    rationale?: string;
  }, ctx?: SeedAuditCtx): Promise<{
    suppressed: string[];
    alreadySuppressed: string[];
    tokensRevoked: number;
    verdictRecorded: boolean;
    revived: boolean;
    linksMigrated: number;
    suggestionsRelinked: number;
  }> {
    const { keepSeedId, matchKey, rationale } = input;
    const suppressSeedIds = [...new Set(input.suppressSeedIds)].filter((id) => id !== keepSeedId);
    if (suppressSeedIds.length === 0) {
      throw new Error('nothing_to_suppress');
    }

    const rows = await prisma.$queryRaw<any[]>`
      SELECT dps.id, dps.status, dps.name_variants, dl.phone, dl.address,
             dl.business_name, COALESCE(dl.city, dps.city) AS city
      FROM directory_presence_seeds dps
      JOIN directory_listings_list dl ON dl.id = dps.listing_id
      WHERE dps.id = ANY(${[keepSeedId, ...suppressSeedIds]}::varchar[])
    `;
    const byId = new Map(rows.map((r) => [r.id, r]));

    const keep = byId.get(keepSeedId);
    if (!keep) throw new Error('keep_seed_not_found');
    // Dedup revision may pick a previously-suppressed record as keeper —
    // revive it to 'draft' inside the transaction (never straight to a live
    // surface: republish still goes through the publish gate).
    const reviveKeep = keep.status === 'suppressed';

    const claimed = suppressSeedIds.filter((id) => byId.get(id)?.status === 'claimed');
    if (claimed.length > 0) {
      // A claimed seed is a real customer — never retire it from a dedup
      // panel. The operator must keep the claimed row (or handle it
      // through the claim/offboarding flow).
      throw new Error(`claimed_seed_cannot_suppress:${claimed.join(',')}`);
    }
    const missing = suppressSeedIds.filter((id) => !byId.has(id));
    if (missing.length > 0) throw new Error(`seeds_not_found:${missing.join(',')}`);

    const toSuppress = suppressSeedIds.filter((id) => byId.get(id)?.status !== 'suppressed');
    const alreadySuppressed = suppressSeedIds.filter((id) => byId.get(id)?.status === 'suppressed');

    const actorTag = ctx?.actorId ? `dup-resolve:${ctx.actorId}` : 'dup-resolve';
    let linksMigrated = 0;
    let suggestionsRelinked = 0;
    const tokensRevoked = await prisma.$transaction(async (tx) => {
      let revoked = 0;

      // Re-home a loser's campaign links onto the keeper. Without this the
      // suppression silently orphans the survivor: the loser's primary link
      // dies with it and the keeper is left sibling-only (or linkless),
      // which used to blind every compose/resharpen lane that read
      // link_role='primary' (observed 2026-12-08 — Reset-to-composed rewrote
      // market boilerplate over a fresh audit narrative).
      const migrateSeedLinks = async (loserId: string): Promise<void> => {
        // 1. The loser's primary demotes when the keeper already carries one
        //    (partial unique index: one primary per seed). Sequential
        //    per-loser processing means the first migrated primary fills the
        //    keeper's slot and later losers demote automatically.
        await tx.$executeRaw`
          UPDATE directory_seed_campaign_links
          SET link_role = 'sibling', updated_at = now()
          WHERE seed_id = ${loserId} AND link_role = 'primary'
            AND EXISTS (
              SELECT 1 FROM directory_seed_campaign_links k
              WHERE k.seed_id = ${keepSeedId} AND k.link_role = 'primary'
            )
        `;
        // 2. Move links the keeper doesn't already have. The stored NAP
        //    verdicts describe the loser, but the group was resolved as the
        //    same entity — the match is approximately valid, and the next
        //    sync recomputes anything that matters.
        linksMigrated += await tx.$executeRaw`
          UPDATE directory_seed_campaign_links
          SET seed_id = ${keepSeedId}, updated_at = now()
          WHERE seed_id = ${loserId}
            AND campaign_id NOT IN (
              SELECT campaign_id FROM directory_seed_campaign_links
              WHERE seed_id = ${keepSeedId}
            )
        `;
        // 3. Drop the remainder — campaigns the keeper was already linked to.
        await tx.$executeRaw`
          DELETE FROM directory_seed_campaign_links WHERE seed_id = ${loserId}
        `;
        // 4. Suggestion provenance follows the keeper the same way campaign
        //    links do — a suggestion minted on (or resolved onto) a suppressed
        //    loser resolved into the surviving listing, so 'community pick'
        //    surfaces keep working post-merge.
        suggestionsRelinked += await tx.$executeRaw`
          UPDATE directory_presence_suggestions
          SET seed_id = ${keepSeedId}, updated_at = now()
          WHERE seed_id = ${loserId}
        `;
        await tx.$executeRaw`
          UPDATE directory_presence_suggestions
          SET link_to_seed_id = ${keepSeedId}, updated_at = now()
          WHERE link_to_seed_id = ${loserId}
        `;
        // 5. Operator-asserted community_pick (migration 451) merges onto the
        //    keeper the same way — a pick flagged on a loser belongs to the
        //    surviving entity. OR-semantics: never clears the keeper's flag.
        await tx.$executeRaw`
          UPDATE directory_presence_seeds
          SET community_pick = true, updated_at = now()
          WHERE id = ${keepSeedId}
            AND EXISTS (
              SELECT 1 FROM directory_presence_seeds l
              WHERE l.id = ${loserId} AND l.community_pick
            )
        `;
      };

      if (reviveKeep) {
        await tx.$executeRaw`
          UPDATE directory_presence_seeds
          SET status = 'draft', updated_at = now()
          WHERE id = ${keepSeedId}
        `;
      }
      for (const loserId of toSuppress) {
        await tx.$executeRaw`
          UPDATE directory_presence_seeds
          SET status = 'suppressed', updated_at = now()
          WHERE id = ${loserId}
        `;
        // Suppressed is terminal — the loser listing must go dark on every
        // surface, not just the status-gated reads. Same is_published
        // coupling updateStatus enforces, written inside this transaction
        // so a suppressed seed can't leave a live listing remnant.
        await tx.$executeRaw`
          UPDATE directory_listings_list
          SET is_published = false, updated_at = now()
          WHERE id = (SELECT listing_id FROM directory_presence_seeds WHERE id = ${loserId})
        `;
        await tx.$executeRaw`
          UPDATE directory_settings_list
          SET is_published = false, updated_at = now()
          WHERE tenant_id = (SELECT tenant_id FROM directory_presence_seeds WHERE id = ${loserId})
        `;
        revoked += await tx.$executeRaw`
          UPDATE directory_claim_tokens
          SET consumed_at = now(),
              consumed_by = ${`platform:revoked:${actorTag}`}
          WHERE seed_id = ${loserId} AND consumed_at IS NULL
        `;

        await migrateSeedLinks(loserId);
      }
      // Already-suppressed members migrate their links too — a loser retired
      // before this migration existed still holds links the keeper needs.
      // Idempotent: a second run finds nothing to move and deletes nothing.
      for (const loserId of alreadySuppressed) {
        await migrateSeedLinks(loserId);
      }
      // Retire queue rows pointing at the suppressed losers — same contract
      // as updateStatus('suppressed'): suppressed is terminal, so a lingering
      // queued row must not block re-queue dedup or inflate queue counts.
      for (const loserId of suppressSeedIds) {
        await tx.$executeRaw`
          UPDATE mkt_prospect_queue
          SET status = 'dismissed',
              dismissed_reason = 'seed_suppressed',
              processed_at = COALESCE(processed_at, now()),
              updated_at = now()
          WHERE seed_id = ${loserId}
            AND status <> 'dismissed'
        `;
      }
      // Same terminal detach: a suppressed seed is not a chain location —
      // its membership rows die with it (else the group keeps counting the
      // loser and the grouped invite can mint it a claim token).
      await DirectoryChainService.removeMembers(suppressSeedIds, tx);
      return revoked;
    });

    // Suppressed listings went dark — restamp the national coverage fact
    // layer (debounced; the whole batch coalesces into one re-measure).
    if (suppressSeedIds.length > 0) {
      import('./LocationMarketEnrichmentService.js')
        .then((m) => m.default.requestNationalCoverageRefresh())
        .catch(() => undefined);
    }

    // Verdict AFTER the writes: a verdict that lands while the losers are
    // still live would clear the funnel gate over un-resolved data. A
    // verdict failure after suppression is the safer partial state.
    //
    // Record one verdict per match key the group actually satisfies — the
    // same pair can surface under 'phone' AND 'address_city' (verdicts are
    // keyed per match_key), and resolving one must clear its twin row too.
    const groupMembers = [keepSeedId, ...suppressSeedIds];
    const satisfiedKeys = new Set<DedupMatchKey>([matchKey]);
    {
      const members = groupMembers.map((id) => byId.get(id));
      const phones = new Set(
        members.map((m) => (m?.phone ? String(m.phone).replace(/[^0-9]/g, '') : null)),
      );
      phones.delete(null);
      if (phones.size === 1) satisfiedKeys.add('phone');
      const addrKeys = new Set(
        members.map((m) =>
          m?.address && m?.city
            ? `${m.address} ${m.city}`.toLowerCase().replace(/[^a-z0-9 ]/g, '').trim()
            : null,
        ),
      );
      addrKeys.delete(null);
      if (addrKeys.size === 1) satisfiedKeys.add('address_city');
      // name_city — satisfied when every member shares at least one
      // normalized name+city spelling (business_name or an absorbed
      // variant). Intersection keeps this honest: a same-name pair plus a
      // same-address third member only satisfies the keys it truly shares.
      const perMemberKeys = members.map(
        (m) => new Set(nameCityKeysFor({ business_name: m?.business_name, name_variants: m?.name_variants, city: m?.city })),
      );
      const sharedNameKeys = perMemberKeys.reduce(
        (acc, ks) => new Set([...acc].filter((k) => ks.has(k))),
      );
      if (sharedNameKeys.size > 0) satisfiedKeys.add('name_city');
    }

    let verdictRecorded = false;
    for (const key of satisfiedKeys) {
      try {
        await ProvingGroundDedupService.recordVerdict({
          seedIds: groupMembers,
          matchKey: key,
          verdict: 'same_entity',
          mergeInto: keepSeedId,
          rationale,
        }, { userId: ctx?.actorId, actorType: ctx?.actorType || 'user' } as any);
        verdictRecorded = true;
      } catch (err) {
        logger.error('DirectorySeedCleanupService.resolveDuplicates — verdict write failed', undefined, {
          keepSeedId,
          matchKey: key,
          error: (err as Error).message,
        });
      }
    }

    // A same_entity verdict covering a chain group's full membership means
    // the earlier chain read was wrong — dismiss it (the verdict still
    // protects the funnel gate). Non-fatal.
    try {
      await DirectoryChainService.dismissForVerdict(groupMembers);
    } catch (err) {
      logger.error('DirectorySeedCleanupService.resolveDuplicates — chain dismiss failed', undefined, {
        error: (err as Error).message,
      });
    }

    audit({
      actor: ctx?.actorId,
      actorType: ctx?.actorType,
      action: 'directory_presence_seed.resolve_duplicates',
      payload: {
        keepSeedId,
        suppressSeedIds,
        suppressed: toSuppress,
        alreadySuppressed,
        tokensRevoked,
        linksMigrated,
        matchKey,
        verdictRecorded,
        revived: reviveKeep,
        suggestionsRelinked,
      },
    });
    logger.info('DirectorySeedCleanupService.resolveDuplicates', undefined, {
      keepSeedId,
      suppressed: toSuppress.length,
      alreadySuppressed: alreadySuppressed.length,
      tokensRevoked,
      linksMigrated,
      suggestionsRelinked,
      verdictRecorded,
    });

    return { suppressed: toSuppress, alreadySuppressed, tokensRevoked, verdictRecorded, revived: reviveKeep, linksMigrated, suggestionsRelinked };
  }

  /**
   * "Needs a call" action for an open duplicate group — same-address /
   * same-phone groups the signals can't settle get routed into the
   * verify_then_outreach lane so an operator's call can return a merge /
   * distinct / chain verdict with evidence.
   *
   * Per member: finds its producing queue entry and requests verification.
   * Members already in the verify lane report 'already_pending'; members
   * whose entries moved on (campaign_created, dismissed, intake) or have
   * no queue row report 'skipped' with the reason. The group itself stays
   * open — this defers the verdict, it doesn't record one.
   */
  async requestVerificationForGroup(input: {
    seedIds: string[];
    requestedBy?: string | null;
  }, ctx?: SeedAuditCtx): Promise<{
    results: Array<{ seedId: string; status: 'requested' | 'already_pending' | 'skipped'; reason?: string }>;
  }> {
    const reqCtx = ctx ? {
      region: 'us-east-1' as const,
      userId: ctx.actorId,
      ip: ctx.ip,
      userAgent: ctx.userAgent,
    } : undefined;
    const members = await prisma.$queryRaw<any[]>`
      SELECT dps.id AS seed_id, pq.id AS queue_entry_id, pq.status AS queue_status
      FROM directory_presence_seeds dps
      LEFT JOIN LATERAL (
        SELECT id, status FROM mkt_prospect_queue
        WHERE seed_id = dps.id
        ORDER BY created_at DESC
        LIMIT 1
      ) pq ON true
      WHERE dps.id = ANY(${input.seedIds}::varchar[])
    `;

    const { default: queueService } = await import('./MarketingProspectQueueService.js');
    const results: Array<{ seedId: string; status: 'requested' | 'already_pending' | 'skipped'; reason?: string }> = [];
    for (const m of members) {
      if (!m.queue_entry_id) {
        results.push({ seedId: m.seed_id, status: 'skipped', reason: 'no_queue_entry' });
        continue;
      }
      if (m.queue_status === 'verify_then_outreach') {
        results.push({ seedId: m.seed_id, status: 'already_pending' });
        continue;
      }
      if (m.queue_status !== 'queued') {
        results.push({ seedId: m.seed_id, status: 'skipped', reason: `queue_${m.queue_status ?? 'unknown'}` });
        continue;
      }
      try {
        await queueService.requestVerification(
          { queueEntryId: m.queue_entry_id, actingUserId: input.requestedBy ?? undefined },
          reqCtx,
        );
        results.push({ seedId: m.seed_id, status: 'requested' });
      } catch (err: any) {
        results.push({ seedId: m.seed_id, status: 'skipped', reason: err?.message || 'request_failed' });
      }
    }

    audit({
      actor: input.requestedBy ?? undefined,
      actorType: 'user',
      action: 'directory_presence_seed.group_request_verification',
      payload: { seedIds: input.seedIds, results },
    });
    return { results };
  }

  /**
   * Backfill a thin seed to the createFromCampaign birth standard:
   * canonical field provenance (insert-only — never clobbers an existing
   * or operator-overridden row), sourced attributes mined from the linked
   * queue entry's business_snapshot, then SEO via the shared resharpen
   * lane per primary-linked campaign.
   */
  /**
   * Batch recompose — overwrite (not fill-missing) the SEO copy for a filtered
   * set of seeds. The cleanup counterpart to backfillEnrichment: backfill
   * closes gaps, recompose replaces stale copy, including a disclosure
   * sentence or a narrative composed before the directives changed. Each seed
   * goes through getComposedEnrichment, so the narrative precedence
   * (cat-id → business analysis → discovery → parent) applies per seed.
   */
  async recomposeEnrichment(
    input: { seedIds: string[] },
    ctx?: SeedAuditCtx,
  ): Promise<{
    recomposed: number;
    skipped: Array<{ seedId: string; reason: string }>;
    results: Array<{ seedId: string; descriptionSource?: string }>;
  }> {
    const seedIds = Array.isArray(input.seedIds) ? input.seedIds.filter(Boolean) : [];
    const results: Array<{ seedId: string; descriptionSource?: string }> = [];
    const skipped: Array<{ seedId: string; reason: string }> = [];

    // Queue snapshots — profile URLs captured on the verification call or
    // emitted by the scan ride business_snapshot.social_profiles/
    // .directory_profiles. same_as is a set: the overwrite must merge them
    // with the packet's campaign/audit URLs, not drop captured links the
    // compose lanes can't see.
    const queueRows = await prisma.$queryRaw<any[]>`
      SELECT seed_id, business_snapshot
      FROM mkt_prospect_queue
      WHERE seed_id = ANY(${seedIds}::varchar[])
    `;
    const snapshotBySeed = new Map(queueRows.map((q) => [q.seed_id, q.business_snapshot]));

    for (const seedId of seedIds) {
      const rows = await prisma.$queryRaw<any[]>`
        SELECT dps.id, dps.status, dps.listing_id, dps.tenant_id,
               dl.business_name, dl.city,
               (
                 SELECT json_agg(dscl.campaign_id ORDER BY (dscl.link_role = 'primary') DESC, dscl.created_at)
                 FROM directory_seed_campaign_links dscl
                 WHERE dscl.seed_id = dps.id
               ) AS linked_campaign_ids
        FROM directory_presence_seeds dps
        JOIN directory_listings_list dl ON dl.id = dps.listing_id
        WHERE dps.id = ${seedId}
        LIMIT 1
      `;
      const seed = rows[0];
      if (!seed) {
        skipped.push({ seedId, reason: 'seed_not_found' });
        continue;
      }
      // Only operator-editable states may be rewritten — invited means a
      // claim link is already in the business's hands, claimed is a real
      // customer, suppressed is retired.
      if (seed.status !== 'draft' && seed.status !== 'published') {
        skipped.push({ seedId, reason: `status_${seed.status}` });
        continue;
      }

      const composed = await DirectoryPresenceSeedService.getComposedEnrichment(seedId, {
        region: 'us-east-1',
        userId: ctx?.actorId,
        ip: ctx?.ip,
        userAgent: ctx?.userAgent,
      } as any);
      const packet = composed.packet as SeedSeoPacket;
      const sourceName =
        composed.sourceName && composed.sourceName !== 'none'
          ? composed.sourceName
          : 'market_enrichment';

      const snapshot = snapshotBySeed.get(seedId);
      const snapshotSameAs: string[] = [];
      for (const list of [snapshot?.social_profiles, snapshot?.directory_profiles]) {
        for (const p of Array.isArray(list) ? list : []) {
          const u = typeof p === 'string' ? p : p?.url;
          if (typeof u === 'string' && /^https?:\/\//i.test(u.trim())) snapshotSameAs.push(u.trim());
        }
      }
      // Scan-candidate profile URLs too — an overwrite that ignored the
      // discovery audit would drop the links backfill just wrote.
      const campaignSameAs: string[] = [];
      for (const campaignId of Array.isArray(seed.linked_campaign_ids) ? seed.linked_campaign_ids : []) {
        campaignSameAs.push(
          ...(await DirectorySeedCampaignLinkService.resolveCampaignSameAs(
            campaignId,
            { businessName: seed.business_name, city: seed.city },
          )),
        );
      }
      const sameAsValue = [...new Set([...packet.sameAs, ...campaignSameAs, ...snapshotSameAs])];

      await prisma.$executeRaw`
        UPDATE directory_listings_list
        SET description = ${packet.description},
            keywords = ${packet.keywords}::text[],
            same_as = ${sameAsValue}::text[],
            updated_at = now()
        WHERE id = ${seed.listing_id}
      `;

      await prisma.$executeRaw`
        UPDATE directory_presence_seeds
        SET seo_enrichment = ${buildSeoEnrichmentJson(packet)}::jsonb, updated_at = now()
        WHERE id = ${seedId}
      `;

      const provRows: Array<[string, string]> = [
        ['description', packet.description],
        ['keywords', packet.keywords.join(', ')],
        ['same_as', sameAsValue.join(', ')],
      ];
      for (const [fieldKey, value] of provRows) {
        if (!value) continue;
        await prisma.$executeRaw`
          INSERT INTO directory_field_provenance (
            id, seed_id, tenant_id, field_key, value,
            source_name, accessed_at, confidence, show_on_public,
            created_at, updated_at
          ) VALUES (
            ${generateDirectoryFieldProvenanceId(seed.tenant_id)},
            ${seedId},
            ${seed.tenant_id},
            ${fieldKey},
            ${value},
            ${sourceName},
            now(),
            ${'medium'},
            true,
            now(), now()
          )
          ON CONFLICT (seed_id, field_key) DO UPDATE
            SET value = EXCLUDED.value,
                source_name = EXCLUDED.source_name,
                accessed_at = EXCLUDED.accessed_at,
                confidence = EXCLUDED.confidence,
                updated_at = now()
        `;
      }

      results.push({ seedId, descriptionSource: sourceName });
    }

    return { recomposed: results.length, skipped, results };
  }

  async backfillEnrichment(input: { seedIds: string[] }, ctx?: SeedAuditCtx): Promise<{
    results: Array<{
      seedId: string;
      skipped?: string;
      provenanceWritten?: number;
      attributesWritten?: number;
      secondaryCategoriesWritten?: number;
      hoursWritten?: boolean;
      seoSharpened?: boolean;
      addressNormalized?: boolean;
    }>;
  }> {
    const seedIds = [...new Set(input.seedIds)];
    const seeds = await prisma.$queryRaw<any[]>`
      SELECT dps.id, dps.tenant_id, dps.listing_id, dps.status,
             dps.identity_confidence, dps.seo_enrichment,
             dl.business_name, dl.address, dl.phone, dl.website, dl.city,
             dl.state, dl.zip_code,
             dl.primary_category, dl.secondary_categories, dl.business_hours,
             dl.attributes, dl.description, dl.keywords, dl.same_as,
             (
               SELECT dscl.campaign_id FROM directory_seed_campaign_links dscl
               WHERE dscl.seed_id = dps.id AND dscl.link_role = 'primary'
               LIMIT 1
             ) AS primary_campaign_id,
             (
               SELECT json_agg(
                        json_build_object(
                          'campaign_id', dscl.campaign_id,
                          'business_hours', mc.business_hours
                        )
                        ORDER BY (dscl.link_role = 'primary') DESC, dscl.created_at
                      )
               FROM directory_seed_campaign_links dscl
               JOIN mkt_campaigns_list mc ON mc.id = dscl.campaign_id
               WHERE dscl.seed_id = dps.id
             ) AS linked_campaigns
      FROM directory_presence_seeds dps
      JOIN directory_listings_list dl ON dl.id = dps.listing_id
      WHERE dps.id = ANY(${seedIds}::varchar[])
    `;
    const byId = new Map(seeds.map((s) => [s.id, s]));

    // Queue linkage — pg/queue seeds cite the prospect snapshot as their
    // NAP source; it may also carry observed attributes.
    const queueRows = await prisma.$queryRaw<any[]>`
      SELECT seed_id, business_snapshot
      FROM mkt_prospect_queue
      WHERE seed_id = ANY(${seedIds}::varchar[])
    `;
    const queueBySeed = new Map(queueRows.map((q) => [q.seed_id, q]));

    const existingProv = await prisma.$queryRaw<any[]>`
      SELECT seed_id, field_key FROM directory_field_provenance
      WHERE seed_id = ANY(${seedIds}::varchar[])
    `;
    const provBySeed = new Map<string, Set<string>>();
    for (const p of existingProv) {
      const set = provBySeed.get(p.seed_id) ?? new Set<string>();
      set.add(p.field_key);
      provBySeed.set(p.seed_id, set);
    }

    // Attribute corpus per seed — audits on the seed's linked campaigns,
    // the same corpus createFromCampaign mines at birth. Fetched once for
    // every linked campaign; grouping by campaign keeps each cohort
    // newest-first for the extractor's first-occurrence-wins dedupe.
    const campaignIdsBySeed = new Map<string, string[]>();
    const allCampaignIds = new Set<string>();
    for (const s of seeds) {
      const ids = (Array.isArray(s.linked_campaigns) ? s.linked_campaigns : [])
        .map((c: any) => String(c?.campaign_id ?? ''))
        .filter(Boolean);
      campaignIdsBySeed.set(s.id, ids);
      for (const id of ids) allCampaignIds.add(id);
    }
    const auditRows = allCampaignIds.size
      ? ((await prisma.$queryRaw<any[]>`
          SELECT campaign_id, platform, audit_data, created_at
          FROM mkt_audits_list
          WHERE campaign_id = ANY(${[...allCampaignIds]}::varchar[])
            AND platform = ANY(${[...ATTRIBUTE_AUDIT_PLATFORMS]}::varchar[])
          ORDER BY created_at DESC
          LIMIT 500
        `) ?? [])
      : [];
    const auditsByCampaign = new Map<string, any[]>();
    for (const a of auditRows) {
      const list = auditsByCampaign.get(a.campaign_id) ?? [];
      list.push(a);
      auditsByCampaign.set(a.campaign_id, list);
    }

    const results: Array<any> = [];

    for (const seedId of seedIds) {
      const s = byId.get(seedId);
      if (!s) {
        results.push({ seedId, skipped: 'seed_not_found' });
        continue;
      }
      if (s.status !== 'draft' && s.status !== 'published') {
        // Mirrors the resharpen/promote guards — owner-managed (claimed),
        // in-flight invite (invited), or retired (suppressed). Bulk writes
        // wait for the claim to resolve one way or the other.
        results.push({ seedId, skipped: `status_${s.status}` });
        continue;
      }

      const queue = queueBySeed.get(seedId);
      const snapshot = queue?.business_snapshot ?? null;
      const sourceName = queue ? 'prospect_queue' : 'cleanup_backfill';
      const confidence = s.identity_confidence === 'high' ? 'high' : 'medium';
      const prov = provBySeed.get(seedId) ?? new Set<string>();

      // Address normalization — discovery-born listings can carry the full
      // single-line address ("7421 Shadeland Ave, Indianapolis, IN 46220")
      // in the street column: city/state then render a second time at display
      // and zip_code stays empty. Decompose it the same way createSeed now
      // does at birth. Stored city/state columns win; zip_code fills only
      // when empty. Runs before fieldRows so the provenance 'address' row
      // records the corrected value.
      let addressNormalized = false;
      const parsedAddr = typeof s.address === 'string' && s.address.trim()
        ? addressParser.parseComponents(s.address)
        : null;
      if (parsedAddr) {
        const street = [parsedAddr.address_line1?.trim(), parsedAddr.address_line2?.trim()]
          .filter(Boolean)
          .join(', ');
        const isGap = (v: any) => !v || /^unknown\b/i.test(String(v).trim());
        const nextAddress = street || s.address;
        const nextCity = isGap(s.city) && parsedAddr.city ? parsedAddr.city : s.city;
        const nextState = isGap(s.state) && parsedAddr.state ? parsedAddr.state : s.state;
        const nextZip = s.zip_code || parsedAddr.postal_code || null;
        if (
          nextAddress !== s.address || nextCity !== s.city
          || nextState !== s.state || nextZip !== s.zip_code
        ) {
          await prisma.$executeRaw`
            UPDATE directory_listings_list
            SET address = ${nextAddress}, city = ${nextCity}, state = ${nextState},
                zip_code = ${nextZip}, updated_at = now()
            WHERE id = ${s.listing_id}
          `;
          await prisma.$executeRaw`
            UPDATE tenant_business_profiles_list
            SET address_line1 = ${nextAddress}, city = ${nextCity}, state = ${nextState},
                postal_code = ${nextZip || ''}, updated_at = now()
            WHERE tenant_id = ${s.tenant_id}
          `;
          s.address = nextAddress;
          s.city = nextCity;
          s.state = nextState;
          s.zip_code = nextZip;
          addressNormalized = true;
        }
      }

      const secondary = Array.isArray(s.secondary_categories)
        ? s.secondary_categories.filter((c: any) => typeof c === 'string' && c.trim())
        : [];
      const fieldRows: Array<{ fieldKey: string; value: string }> = [
        { fieldKey: 'name', value: s.business_name },
        { fieldKey: 'address', value: s.address },
        { fieldKey: 'phone', value: s.phone },
        { fieldKey: 'website', value: s.website },
        { fieldKey: 'primary_category', value: s.primary_category },
        { fieldKey: 'secondary_categories', value: secondary.join(', ') },
        { fieldKey: 'hours', value: s.business_hours ? JSON.stringify(s.business_hours) : '' },
      ].filter((r) => typeof r.value === 'string' && r.value.trim() !== '');

      // INSERT-only backfill: ON CONFLICT DO NOTHING — a hand edit or an
      // owner-claimed row always outranks a cleanup write.
      let provenanceWritten = 0;
      for (const row of fieldRows) {
        if (prov.has(row.fieldKey)) continue;
        const wrote = await prisma.$executeRaw`
          INSERT INTO directory_field_provenance (
            id, seed_id, tenant_id, field_key, value,
            source_name, accessed_at, confidence, show_on_public,
            created_at, updated_at
          ) VALUES (
            ${generateDirectoryFieldProvenanceId(s.tenant_id)},
            ${seedId},
            ${s.tenant_id},
            ${row.fieldKey},
            ${row.value},
            ${sourceName},
            now(),
            ${confidence},
            true,
            now(), now()
          )
          ON CONFLICT (seed_id, field_key) DO NOTHING
        `;
        provenanceWritten += wrote;
      }

      // Sourced attributes — queue-snapshot carry-over first (same normalize
      // pipeline as every attribute surface), then the linked campaigns'
      // audit corpus (the same extraction createFromCampaign runs at birth)
      // for seeds with no queue snapshot — e.g. campaign-born seeds whose
      // attribute-bearing audits landed after birth. Only when the listing
      // has none: never overwrite or append to operator-curated chips.
      let attributesWritten = 0;
      const snapshotAttrs = Array.isArray(snapshot?.attributes) ? snapshot.attributes : [];
      const listingAttrs = Array.isArray(s.attributes) ? s.attributes : [];
      if (listingAttrs.length === 0) {
        const mined = snapshotAttrs.length > 0
          ? snapshotAttrs
              .map((a: any) => normalizeAttributeEntry(a, 'prospect_queue'))
              .filter(Boolean)
          : extractAttributesFromAudits(
              (campaignIdsBySeed.get(seedId) ?? [])
                .flatMap((cid) => auditsByCampaign.get(cid) ?? [])
                .map((a: any) => ({
                  platform: String(a.platform),
                  audit_data: a.audit_data,
                  created_at: a.created_at,
                })),
              { cap: 40 },
            );
        if (mined.length > 0) {
          const attrsSource = snapshotAttrs.length > 0
            ? 'prospect_queue'
            : String(mined[0].sourcePlatform || sourceName);
          await prisma.$executeRaw`
            UPDATE directory_listings_list
            SET attributes = ${JSON.stringify(mined)}::jsonb, updated_at = now()
            WHERE id = ${s.listing_id}
          `;
          await prisma.$executeRaw`
            INSERT INTO directory_field_provenance (
              id, seed_id, tenant_id, field_key, value,
              source_name, accessed_at, confidence, show_on_public,
              created_at, updated_at
            ) VALUES (
              ${generateDirectoryFieldProvenanceId(s.tenant_id)},
              ${seedId},
              ${s.tenant_id},
              'attributes',
              'sourced',
              ${attrsSource},
              now(),
              ${confidence},
              true,
              now(), now()
            )
            ON CONFLICT (seed_id, field_key) DO NOTHING
          `;
          attributesWritten = mined.length;
        }
      }

      // Sourced secondary shelves — the queue card now writes the scan's
      // suggested_categories into snapshot.secondary_categories, and batch
      // seed birth carries them onto the listing. Fill-missing only (same
      // as attributes): never reorder an operator-curated shelf list.
      let secondaryCategoriesWritten = 0;
      const snapshotSecondaryRaw = Array.isArray(snapshot?.secondary_categories) && snapshot.secondary_categories.length > 0
        ? snapshot.secondary_categories
        : (Array.isArray(snapshot?.suggested_categories) ? snapshot.suggested_categories : []);
      const primaryCatKey = String(s.primary_category ?? '').trim().toLowerCase();
      const seenSecondary = new Set<string>();
      const snapshotSecondary: string[] = [];
      for (const entry of snapshotSecondaryRaw) {
        const label = String(
          typeof entry === 'object' && entry ? (entry as any).category ?? '' : entry ?? '',
        ).trim();
        const key = label.toLowerCase();
        if (!label || key === primaryCatKey || seenSecondary.has(key)) continue;
        seenSecondary.add(key);
        snapshotSecondary.push(label);
      }
      if (secondary.length === 0 && snapshotSecondary.length > 0) {
        await prisma.$executeRaw`
          UPDATE directory_listings_list
          SET secondary_categories = ${snapshotSecondary}::text[], updated_at = now()
          WHERE id = ${s.listing_id}
        `;
        await prisma.$executeRaw`
          INSERT INTO directory_field_provenance (
            id, seed_id, tenant_id, field_key, value,
            source_name, accessed_at, confidence, show_on_public,
            created_at, updated_at
          ) VALUES (
            ${generateDirectoryFieldProvenanceId(s.tenant_id)},
            ${seedId},
            ${s.tenant_id},
            'secondary_categories',
            ${snapshotSecondary.join(', ')},
            'prospect_queue',
            now(),
            ${confidence},
            true,
            now(), now()
          )
          ON CONFLICT (seed_id, field_key) DO NOTHING
        `;
        secondaryCategoriesWritten = snapshotSecondary.length;
      }

      // Sourced opening hours — fill-missing, best lane first:
      //   1. the queue snapshot (verification call outranks the scan),
      //   2. every campaign linked to this seed (primary first, then
      //      siblings/recovery): the campaign record, then that campaign's
      //      audits. Scan-born seeds carry hours ONLY in the discovery scan's
      //      per-candidate record (the campaign row has no business_hours), so
      //      without this lane "hours" stayed permanently missing and the
      //      backfill could not close it. Following every link matters once a
      //      business campaign with its own business_analysis audit is
      //      attached to the seed — those hours are the best source of all.
      let hoursWritten = false;
      const snapshotHours = snapshot?.hours ?? snapshot?.verified_nap?.hours ?? null;
      let resolvedHours: any = null;
      let hoursSource = 'prospect_queue';
      let hoursConfidence = confidence;
      if (snapshotHours && typeof snapshotHours === 'object') {
        resolvedHours = snapshotHours;
        if (snapshot?.verified_nap?.hours) {
          hoursSource = 'verification_call';
          hoursConfidence = 'high';
        }
      } else {
        const linkedCampaigns: Array<{ campaign_id: string; business_hours: any }> =
          Array.isArray(s.linked_campaigns) ? s.linked_campaigns.filter(Boolean) : [];
        for (const link of linkedCampaigns) {
          if (!link?.campaign_id) continue;
          const campaignHours = await DirectorySeedCampaignLinkService.resolveCampaignHours(
            link.campaign_id,
            link.business_hours ?? null,
            { businessName: s.business_name, city: s.city },
          );
          if (campaignHours) {
            resolvedHours = campaignHours;
            hoursSource = 'linked_campaign';
            hoursConfidence = 'high';
            break;
          }
        }
      }
      if (!s.business_hours && resolvedHours) {
        await prisma.$executeRaw`
          UPDATE directory_listings_list
          SET business_hours = ${JSON.stringify(resolvedHours)}::jsonb, updated_at = now()
          WHERE id = ${s.listing_id}
        `;
        await prisma.$executeRaw`
          INSERT INTO directory_field_provenance (
            id, seed_id, tenant_id, field_key, value,
            source_name, accessed_at, confidence, show_on_public,
            created_at, updated_at
          ) VALUES (
            ${generateDirectoryFieldProvenanceId(s.tenant_id)},
            ${seedId},
            ${s.tenant_id},
            'hours',
            ${JSON.stringify(resolvedHours)},
            ${hoursSource},
            now(),
            ${hoursConfidence},
            true,
            now(), now()
          )
          ON CONFLICT (seed_id, field_key) DO NOTHING
        `;
        hoursWritten = true;
      }

      // SEO — per-seed compose through getComposedEnrichment: linked seeds
      // get the campaign packet (latest audit narrative), unlinked seeds the
      // market profile. Writes are fill-missing only — an existing
      // description/keywords/same_as (however it got there) is never
      // overwritten; the operator's Reset action is the overwrite path.
      let seoWritten = false;
      try {
        const composed = await DirectoryPresenceSeedService.getComposedEnrichment(seedId, {
          region: 'us-east-1',
          userId: ctx?.actorId,
          ip: ctx?.ip,
          userAgent: ctx?.userAgent,
        } as any);
        const packet = composed.packet as SeedSeoPacket;
        const seoSource =
          composed.sourceName && composed.sourceName !== 'none'
            ? composed.sourceName
            : 'market_enrichment';
        const seoConfidence = seoSource === 'market_enrichment' ? 'medium' : 'high';

        // Sourced description — the discovery scan's analyst-written narrative
        // rides business_snapshot.description (the same lane as hours above)
        // and outranks the composed packet: the scan wrote it from observed
        // evidence, while the composer assembles boilerplate from NAP and
        // category. Falls back to the packet when the scan omitted it (thin
        // evidence) or when the seed predates the field.
        const snapshotDescription =
          typeof snapshot?.description === 'string' && snapshot.description.trim() !== ''
            ? snapshot.description.trim()
            : null;
        const descriptionValue = snapshotDescription
          ? snapshotDescription.endsWith(DISCLOSURE_SENTENCE)
            ? snapshotDescription
            : snapshotDescription + DISCLOSURE_SENTENCE
          : packet.description;
        const descriptionSource = snapshotDescription ? 'discovery_scan' : seoSource;

        const hasDesc = typeof s.description === 'string' && s.description.trim() !== '';
        const hasKw = Array.isArray(s.keywords) && s.keywords.length > 0;
        const hasSameAs = Array.isArray(s.same_as) && s.same_as.length > 0;
        const hasSeoJson = s.seo_enrichment != null;

        // Snapshot profile URLs — verification-call captures and
        // scan-emitted social/directory profiles the composed packet can't
        // see (unlinked seeds' market lane has no profile URLs at all).
        // same_as is a set: merge with the packet's campaign/audit URLs.
        const snapshotSameAs: string[] = [];
        for (const list of [snapshot?.social_profiles, snapshot?.directory_profiles]) {
          for (const p of Array.isArray(list) ? list : []) {
            const u = typeof p === 'string' ? p : p?.url;
            if (typeof u === 'string' && /^https?:\/\//i.test(u.trim())) snapshotSameAs.push(u.trim());
          }
        }
        // Scan-candidate profile URLs — the discovery audit records where
        // each business was found (discovery_provenance[].url + gbp_url),
        // per business, so campaign-level composition never sees them.
        // Same name-matched resolution as the hours lane above; only dug
        // when the flag can actually be filled (fill-missing).
        const campaignSameAs: string[] = [];
        if (!hasSameAs) {
          for (const link of Array.isArray(s.linked_campaigns) ? s.linked_campaigns.filter(Boolean) : []) {
            if (!link?.campaign_id) continue;
            campaignSameAs.push(
              ...(await DirectorySeedCampaignLinkService.resolveCampaignSameAs(
                link.campaign_id,
                { businessName: s.business_name, city: s.city },
              )),
            );
          }
        }
        const sameAsValue = [...new Set([...packet.sameAs, ...campaignSameAs, ...snapshotSameAs])];
        const sameAsSource =
          packet.sameAs.length > 0
            ? seoSource
            : campaignSameAs.length > 0 || snapshotSameAs.length === 0
              ? 'linked_campaign'
              : 'prospect_queue';

        if (!hasDesc || !hasKw || !hasSameAs) {
          await prisma.$executeRaw`
            UPDATE directory_listings_list
            SET description = CASE WHEN ${hasDesc} THEN description ELSE ${descriptionValue} END,
                keywords = CASE WHEN ${hasKw} THEN keywords ELSE ${packet.keywords}::text[] END,
                same_as = CASE WHEN ${hasSameAs} THEN same_as ELSE ${sameAsValue}::text[] END,
                updated_at = now()
            WHERE id = ${s.listing_id}
          `;
        }
        if (!hasSeoJson) {
          await prisma.$executeRaw`
            UPDATE directory_presence_seeds
            SET seo_enrichment = ${buildSeoEnrichmentJson(packet)}::jsonb, updated_at = now()
            WHERE id = ${seedId}
          `;
        }
        // Provenance rows are insert-only — an existing row (any lane or a
        // human edit) outranks a backfill write.
        const seoProvRows: Array<[string, string, string]> = [];
        if (!hasDesc) seoProvRows.push(['description', descriptionValue, descriptionSource]);
        if (!hasKw) seoProvRows.push(['keywords', packet.keywords.join(', '), seoSource]);
        if (!hasSameAs && sameAsValue.length > 0) seoProvRows.push(['same_as', sameAsValue.join(', '), sameAsSource]);
        for (const [fieldKey, value, rowSource] of seoProvRows) {
          await prisma.$executeRaw`
            INSERT INTO directory_field_provenance (
              id, seed_id, tenant_id, field_key, value,
              source_name, accessed_at, confidence, show_on_public,
              created_at, updated_at
            ) VALUES (
              ${generateDirectoryFieldProvenanceId(s.tenant_id)},
              ${seedId},
              ${s.tenant_id},
              ${fieldKey},
              ${value},
              ${rowSource},
              now(),
              ${seoConfidence},
              true,
              now(), now()
            )
            ON CONFLICT (seed_id, field_key) DO NOTHING
          `;
        }
        seoWritten = !hasDesc || !hasKw || !hasSameAs || !hasSeoJson || seoProvRows.length > 0;
      } catch (err) {
        logger.error('DirectorySeedCleanupService.backfillEnrichment — SEO compose failed', undefined, {
          seedId,
          error: (err as Error).message,
        });
      }

      results.push({
        seedId,
        provenanceWritten,
        attributesWritten,
        secondaryCategoriesWritten,
        hoursWritten,
        seoSharpened: seoWritten,
        addressNormalized,
      });
    }

    audit({
      actor: ctx?.actorId,
      actorType: ctx?.actorType,
      action: 'directory_presence_seed.backfill_enrichment',
      payload: {
        seedIds,
        provenanceWritten: results.reduce((n, r) => n + (r.provenanceWritten ?? 0), 0),
        attributesWritten: results.reduce((n, r) => n + (r.attributesWritten ?? 0), 0),
        secondaryCategoriesWritten: results.reduce((n, r) => n + (r.secondaryCategoriesWritten ?? 0), 0),
        hoursWritten: results.filter((r) => r.hoursWritten).map((r) => r.seedId),
        seoSharpened: results.filter((r) => r.seoSharpened).map((r) => r.seedId),
        addressNormalized: results.filter((r) => r.addressNormalized).map((r) => r.seedId),
      },
    });
    logger.info('DirectorySeedCleanupService.backfillEnrichment', undefined, {
      seedIds: seedIds.length,
      seoSharpened: results.filter((r) => r.seoSharpened).length,
    });

    return { results };
  }
}

export default new DirectorySeedCleanupService();
