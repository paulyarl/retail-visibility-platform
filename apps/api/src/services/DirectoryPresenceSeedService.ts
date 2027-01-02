/**
 * DirectoryPresenceSeedService — admin-facing service for managing directory
 * presence seed records.
 *
 * Supports the seed/claim workflow:
 *   - List/view presence seeds
 *   - Create a seed (tenant + listing + provenance)
 *   - Publish a seed (set listing + seed to published)
 *   - Invite (mint a claim token)
 *   - Update sourced fields
 *
 * Seed tenants use org_standing_mode = 'directory_seed' and
 * subscription_tier = 'directory_presence'.
 */

import { randomUUID } from 'crypto';
import { prisma } from '../prisma';
import { logger } from '../logger';
import { audit } from '../audit';
import { PLATFORM_CRM_PROJECT_ID } from '../lib/platform-scope';
import { isStubBusinessAnalysisAudit } from '../lib/marketing-audits';
import { resolveCampaignNap } from '../lib/canonical-nap';
import { usStateTimezone } from '../lib/us-timezone';
import {
  validateDiscoveryContext,
  type DiscoveryContext,
} from '../validators/intelligence-discovery.schema';
import { emailService } from './email-service';
import DirectorySeedCampaignLinkService from './DirectorySeedCampaignLinkService';
import { SeedOutreachTriggerService } from './SeedOutreachTriggerService';
import { isReservedPlaceSlug } from '../utils/slug';
import { addressParser } from '../lib/address-parser';
import {
  generateDirectoryListingId,
  generateDirectoryPresenceSeedId,
  generateDirectoryFieldProvenanceId,
  generateDirectoryClaimTokenId,
  generateDirectoryClaimTokenString,
  generateDirectoryEnrichmentTokenId,
  generateDirectoryEnrichmentTokenString,
  generateTenantId,
  generateClaimShortCode,
  generateStorefrontQrSettingsId,
} from '../lib/id-generator';
import {
  buildSeedSeoPacket,
  buildSeoEnrichmentJson,
  extractCatIdSeoFields,
  discoveryProvenanceSameAsUrls,
  DISCLOSURE_SENTENCE,
  DESCRIPTION_MAX,
  type SeedSeoPacket,
} from './directory/SeedSeoComposer';
import {
  evaluateSeedPublishability,
  type SeedPublishability,
} from './directory/seedPublishability';
import { recordSlugAlias, clearSlugAliasFor } from './directory/slugAliases';
import {
  resolveSeedListingNarrative,
  type SeedListingNarrativeSource,
} from './intelligence/auditPublicNarrative';
import { resolveCatIdPublicNarrative } from './intelligence/auditPublicNarrative';
import {
  ATTRIBUTE_AUDIT_PLATFORMS,
  columnCoveredAttributeKeys,
  extractAttributesFromAuditData,
  extractAttributesFromAudits,
  isColumnCoveredAttribute,
  normalizeAttributeEntry,
  type DirectoryListingAttribute,
} from './directory/listingAttributes';
import {
  extractFulfillmentFromAuditData,
  extractSeedObservedAssets,
} from './directory/fulfillmentFacts';
import IntelligenceProfileService, {
  normalizeCategoryKey,
  normalizeReferenceCity,
  normalizeReferenceState,
} from './intelligence/IntelligenceProfileService';
import { resolveCatIdAudit } from './intelligence/auditPublicNarrative';
import type { RequestCtx } from '../context';

/**
 * Provenance source_names stamped by automated compose lanes — seed birth
 * (seed_seo_composer / intelligence_profile), post-audit resharpen
 * (business_analysis_audit / linked_campaign), campaign field sync
 * (linked_campaign), and market sweep/reset (market_enrichment). Anything
 * else (operator_override, owner_claim, manual) is human-authored.
 */
const COMPOSED_PROVENANCE_SOURCES = new Set([
  'seed_seo_composer',
  'intelligence_profile',
  'business_analysis_audit',
  'linked_campaign',
  'market_enrichment',
]);

/** Audit context for seed/claim operations */
interface SeedAuditCtx {
  actorType?: 'user' | 'system' | 'integration' | 'customer';
  actorId?: string;
  ip?: string;
  userAgent?: string;
}

/**
 * A single sourced attribute chip on a directory listing — canonical type
 * lives in ./directory/listingAttributes (shared by every attribute surface).
 */
export type { DirectoryListingAttribute } from './directory/listingAttributes';

/**
 * A predefined attribute chip offered by the seed editor's attribute picker
 * (migration 268). Universal definitions (applies_to_categories NULL) apply
 * to every category; category-specific definitions match on the category
 * name (case-insensitive) or its platform_categories slug.
 */
export interface DirectoryAttributeDefinition {
  attributeKey: string;
  label: string;
  groupKey: string;
  /** NULL = universal (applies to every category); otherwise category names. */
  appliesToCategories?: string[] | null;
  defaultSourcePlatform?: string | null;
  sortOrder: number;
}

/**
 * One entry in a seed's claim_activity log (migration 404) — the durable,
 * per-seed record of the claim/intake lifecycle. `event` reuses the
 * audit_log vocabulary ('directory_claim.*') plus origin events
 * ('owner_submission.created', 'public_suggestion.submitted').
 */
export interface ClaimActivityEntry {
  event: string;
  actor?: string | null;
  actorType?: 'user' | 'system' | 'integration' | 'customer';
  ip?: string | null;
  userAgent?: string | null;
  details?: Record<string, any>;
  at?: Date | string;
}

/** Serialize a claim-activity entry into its stored JSONB shape. */
function normalizeClaimActivityEntry(entry: ClaimActivityEntry) {
  return {
    at: (entry.at ? new Date(entry.at) : new Date()).toISOString(),
    event: entry.event,
    actor: entry.actor ?? null,
    actorType: entry.actorType ?? 'system',
    ...(entry.ip ? { ip: entry.ip } : {}),
    ...(entry.userAgent ? { userAgent: entry.userAgent } : {}),
    ...(entry.details ? { details: entry.details } : {}),
  };
}

export interface CreateSeedInput {
  businessName: string;
  address: string;
  city: string;
  state: string;
  zipCode?: string;
  phone?: string;
  whatsapp?: string;
  website?: string;
  /** The listing's public contact email (directory_listings_list.email) —
   * audit-observed or verified evidence. The seed's bound owner contact is
   * `ownerEmail`; both populate from the same resolved value at birth. */
  email?: string;
  primaryCategory: string;
  secondaryCategories?: string[];
  latitude?: number;
  longitude?: number;
  snapEbtReported?: boolean;
  snapEbtAsOf?: Date;
  snapEbtSource?: string;
  snapEbtSourceName?: string;
  /**
   * OQ1 fulfillment facts (migration 337). Tri-state: null = unobserved,
   * false = explicit rendered negative, true = observed/owner-confirmed.
   * Public filters only match `= true`.
   */
  deliveryOffered?: boolean | null;
  pickupOffered?: boolean | null;
  fulfillmentAsOf?: Date | null;
  fulfillmentSource?: string | null;
  fulfillmentSourceName?: string | null;
  /**
   * OQ5 internal metadata — verified_on_surface observed_assets[] from the
   * audit. Stored on directory_presence_seeds.observed_assets for operator
   * review; never rendered on public surfaces.
   */
  observedAssets?: any[] | null;
  /**
   * Sourced attribute chips (payments accepted, accessibility, ownership,
   * service options). Each entry carries its own evidence — never inferred
   * from category labels. SNAP/EBT stays in its dedicated snap_ebt_* columns.
   */
  attributes?: DirectoryListingAttribute[];
  seedBatch: string;
  identityConfidence: 'high' | 'medium';
  categoryFit: 'verified' | 'probable';
  notes?: string;
  slug?: string;
  businessHours?: any;
  /** Owner-submitted seeds can carry owner identity for faster claim handoff. */
  ownerName?: string;
  ownerEmail?: string;
  ownerPhone?: string;
  /** Owner opted in to being contacted back (migration 275). */
  ownerContactConsent?: boolean;
  /** Override listing_origin and disclaimer for owner or campaign sources. */
  listingOrigin?: string;
  publicDisclaimer?: string;
  /** SEO enrichment fields (composed by SeedSeoComposer, spec §5.1). */
  description?: string;
  keywords?: string[];
  sameAs?: string[];
  /** Stored on the seed's seo_enrichment JSON, not the listing. */
  seoEnrichment?: any;
  provenance?: Array<{
    fieldKey: string;
    value?: string;
    sourceName?: string;
    sourceUrl?: string;
    accessedAt?: Date;
    confidence?: 'high' | 'medium' | 'low';
    showOnPublic?: boolean;
  }>;
  /**
   * Initial claim-activity entries minted atomically with the seed row
   * (migration 404) — e.g. 'owner_submission.created' carrying the owner's
   * legal-acceptance snapshot. Later events append via appendClaimActivity.
   */
  claimActivity?: ClaimActivityEntry[];
}

export interface SeedSummary {
  id: string;
  tenantId: string;
  listingId: string;
  businessName: string;
  category: string;
  city: string;
  state: string;
  status: string;
  identityConfidence: string;
  categoryFit: string;
  seedBatch: string;
  snapEbtReported: boolean;
  snapEbtAsOf: Date | null;
  snapEbtSource: string | null;
  snapEbtSourceName: string | null;
  /** OQ1 — listing-level fulfillment columns (migration 337). */
  deliveryOffered: boolean | null;
  pickupOffered: boolean | null;
  fulfillmentAsOf: Date | null;
  fulfillmentSource: string | null;
  fulfillmentSourceName: string | null;
  hasClaimToken: boolean;
  claimTokenExpiresAt: Date | null;
  createdAt: Date;
  publishedAt: Date | null;
  invitedAt: Date | null;
  claimedAt: Date | null;
  outreachState?: string;
  outreachStateEnteredAt?: Date | null;
  outreachScheduledAt?: Date | null;
  /** Count of owner-proposed categories still awaiting operator review
   *  (migration 274 — abuse gate for owner-typed labels). */
  pendingOwnerProposals?: number;
}

/** A linked campaign row on the templated-description worklist — tells the
 *  operator whether a business-scope audit campaign already exists for the
 *  seed (and whether a real, non-stub business_analysis audit has landed). */
export interface TemplatedDescriptionSeedCampaign {
  id: string;
  displayId: string | null;
  title: string | null;
  scope: string | null;
  linkRole: 'primary' | 'sibling' | 'recovery';
  stage: string | null;
  /** True when a non-stub business_analysis audit exists on the campaign. */
  hasRealAudit: boolean;
}

export interface TemplatedDescriptionSeed {
  id: string;
  tenantId: string;
  listingId: string;
  slug: string | null;
  businessName: string;
  category: string;
  city: string;
  state: string;
  status: string;
  seedBatch: string;
  description: string;
  /** Provenance stamp on the description row — the template lanes are
   *  seed_seo_composer / market_enrichment / linked_campaign /
   *  intelligence_profile; null when no provenance row exists. */
  descriptionSource: string | null;
  descriptionSourceAt: Date | null;
  campaigns: TemplatedDescriptionSeedCampaign[];
  createdAt: Date;
  publishedAt: Date | null;
}

class DirectoryPresenceSeedService {
  /**
   * Translate a queue entry's discovery_provenance ({source, role, url,
   * accessed_at} — WHERE the business was found) into seed field-provenance
   * rows ({fieldKey, value, sourceName, ...}). Discovery sources aren't
   * listing fields, so they record under the synthetic 'discovery' key.
   */
  private toSeedProvenance(discoveryProvenance: any[] | null | undefined): NonNullable<CreateSeedInput['provenance']> {
    if (!Array.isArray(discoveryProvenance)) return [];
    // (seed_id, field_key) is UNIQUE — and one platform can hold two
    // distinct listings for the business (alias listings: 'Puffers' /
    // 'US GAPS' are separate shisha.com pages). Exact repeats collapse;
    // distinct listings each keep an evidence row under a '~N' field-key
    // suffix (the slug charset never produces '~', and 'discovery:%'
    // prefix reads still match).
    const seenRows = new Set<string>();
    const usedKeys = new Map<string, number>();
    const out: NonNullable<CreateSeedInput['provenance']> = [];
    for (const p of discoveryProvenance) {
      if (!p || !(p.source || p.source_name)) continue;
      const source = p.source || p.source_name;
      const sourceKey = String(source).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
      const sourceUrl = p.url || p.source_url || undefined;
      const role = p.role || p.value || '';
      // field_key is varchar(50) — 'discovery:' + slug, truncated.
      const baseKey = `discovery:${sourceKey}`.slice(0, 50);
      // A repeat is the same citation (platform + page + observed role);
      // a differing URL or role is a distinct observation.
      const rowKey = `${baseKey}|${sourceUrl ?? ''}|${role}`;
      if (seenRows.has(rowKey)) continue;
      seenRows.add(rowKey);
      const ordinal = usedKeys.get(baseKey) ?? 0;
      usedKeys.set(baseKey, ordinal + 1);
      const fieldKey = ordinal === 0 ? baseKey
        : `${baseKey.slice(0, 50 - String(ordinal + 1).length - 1)}~${ordinal + 1}`;
      out.push({
        fieldKey,
        value: p.role || p.value || undefined,
        sourceName: String(source).slice(0, 50),
        sourceUrl,
        accessedAt: p.accessed_at ? new Date(p.accessed_at) : p.accessedAt,
        confidence: (['high', 'medium', 'low'].includes(p.confidence) ? p.confidence : 'medium') as 'high' | 'medium' | 'low',
        showOnPublic: false,
      });
    }
    return out;
  }

  /**
   * Field-level provenance for captured opening hours (queue/PG seed paths).
   * Operator-verified hours (resolveVerification mirrors them into
   * verified_nap.hours) cite the verification call; scan-captured hours cite
   * the discovery_provenance source whose evidence_types includes 'hours'
   * (the directive requires that citation) — falling back to a plain
   * 'discovery_scan' marker when the emission predates the citation rule.
   */
  private toHoursProvenance(
    businessHours: any,
    snapshot: any,
    discoveryProvenance: any[] | null | undefined,
  ): NonNullable<CreateSeedInput['provenance']> {
    if (!businessHours || typeof businessHours !== 'object' || Array.isArray(businessHours)) return [];
    const value = JSON.stringify(businessHours);
    if (snapshot?.verified_nap?.hours) {
      return [{
        fieldKey: 'hours',
        value,
        sourceName: 'verification_call',
        confidence: 'high' as const,
        showOnPublic: true,
      }];
    }
    const cite = (Array.isArray(discoveryProvenance) ? discoveryProvenance : [])
      .find((p) => p && Array.isArray(p.evidence_types) && p.evidence_types.includes('hours'));
    return [{
      fieldKey: 'hours',
      value,
      sourceName: String(cite?.source ?? cite?.source_name ?? 'discovery_scan').slice(0, 50),
      sourceUrl: cite?.url ?? cite?.source_url ?? undefined,
      accessedAt: cite?.accessed_at ? new Date(cite.accessed_at) : undefined,
      confidence: 'medium' as const,
      showOnPublic: true,
    }];
  }

  /**
   * Secondary shelf labels captured on the queue snapshot. The queue card
   * writes the scan's suggested_categories labels (minus the resolved
   * primary) into business_snapshot.secondary_categories; tolerate
   * {category} objects so any producer shape lands. The resolved primary
   * is always excluded — it is already the seed's canonical shelf.
   */
  private toSnapshotSecondaryCategories(
    snapshot: any,
    primaryCategory: string | null | undefined,
  ): string[] {
    const raw = Array.isArray(snapshot?.secondary_categories) ? snapshot.secondary_categories : [];
    const primary = String(primaryCategory ?? '').trim().toLowerCase();
    const seen = new Set<string>();
    const out: string[] = [];
    for (const entry of raw) {
      const label = String(
        typeof entry === 'object' && entry ? entry.category ?? '' : entry ?? '',
      ).trim();
      const key = label.toLowerCase();
      if (!label || key === primary || seen.has(key)) continue;
      seen.add(key);
      out.push(label);
    }
    return out;
  }

  /**
   * Field-level provenance for secondary shelf labels — cited to the
   * discovery scan that suggested them (same lane as scan-captured hours).
   */
  private toSecondaryCategoriesProvenance(
    categories: string[],
  ): NonNullable<CreateSeedInput['provenance']> {
    if (categories.length === 0) return [];
    return [{
      fieldKey: 'secondary_categories',
      value: categories.join(', '),
      sourceName: 'discovery_scan',
      confidence: 'medium' as const,
      showOnPublic: true,
    }];
  }

  /**
   * Sourced attribute chips captured on the queue snapshot — the same
   * normalize pipeline every attribute surface runs (listingAttributes.ts),
   * key-deduped per seed. Chips carry their own platform/URL/as-of
   * evidence; 'prospect_queue' is stamped only when the entry didn't
   * record a platform of its own.
   */
  private toSnapshotAttributes(snapshot: any): DirectoryListingAttribute[] {
    const raw = Array.isArray(snapshot?.attributes) ? snapshot.attributes : [];
    const seen = new Set<string>();
    const out: DirectoryListingAttribute[] = [];
    for (const entry of raw) {
      const a = normalizeAttributeEntry(
        entry,
        typeof entry === 'object' && entry ? String(entry.platform ?? '') || 'prospect_queue' : 'prospect_queue',
      );
      if (!a) continue;
      const key = a.key.toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(a);
    }
    return out;
  }

  /**
   * Field-level provenance for snapshot-carried attributes — cites the
   * queue snapshot lane (the same stamp cleanup backfill uses for
   * snapshot-mined chips).
   */
  private toAttributesProvenance(
    attributes: DirectoryListingAttribute[],
  ): NonNullable<CreateSeedInput['provenance']> {
    if (attributes.length === 0) return [];
    return [{
      fieldKey: 'attributes',
      value: 'sourced',
      sourceName: 'prospect_queue',
      confidence: 'medium' as const,
      showOnPublic: true,
    }];
  }

  /**
   * sameAs links captured on the queue snapshot — verification-call
   * captures and scan-emitted profile URLs ride business_snapshot
   * .social_profiles/.directory_profiles (entries are {platform,url}
   * objects or bare URL strings). http/https only, deduped — the same
   * bar composeSameAs applies to campaign/audit URLs.
   */
  private toSnapshotSameAs(snapshot: any): string[] {
    const urls: string[] = [];
    const push = (u: unknown) => {
      if (typeof u === 'string' && /^https?:\/\//i.test(u.trim())) urls.push(u.trim());
    };
    for (const p of Array.isArray(snapshot?.social_profiles) ? snapshot.social_profiles : []) {
      push(typeof p === 'string' ? p : p?.url);
    }
    for (const p of Array.isArray(snapshot?.directory_profiles) ? snapshot.directory_profiles : []) {
      push(typeof p === 'string' ? p : p?.url);
    }
    return [...new Set(urls)];
  }

  /**
   * Field-level provenance for snapshot/scan-carried sameAs links — cites
   * the lane that produced them (queue snapshot for verification-captured
   * profiles, discovery scan for per-candidate provenance URLs).
   */
  private toSameAsProvenance(
    urls: string[],
    sourceName = 'prospect_queue',
  ): NonNullable<CreateSeedInput['provenance']> {
    if (urls.length === 0) return [];
    return [{
      fieldKey: 'same_as',
      value: urls.join(', '),
      sourceName,
      confidence: 'medium' as const,
      showOnPublic: true,
    }];
  }

  /**
   * List all presence seeds, optionally filtered by seed_batch, status, city,
   * state, category, identity_confidence, category_fit, or claim-token state.
   *
   * `hasClaimToken` accepts 'yes' (only seeds with an active, unconsumed token)
   * or 'no' (only seeds without one). Any other value is ignored.
   */
  async listSeeds(filters?: {
    seedBatch?: string;
    status?: string;
    city?: string;
    state?: string;
    category?: string;
    identityConfidence?: string;
    categoryFit?: string;
    hasClaimToken?: string;
    outreachState?: string;
  }): Promise<SeedSummary[]> {
    const conditions: string[] = [];
    const params: any[] = [];
    let paramIdx = 1;

    if (filters?.seedBatch) {
      conditions.push(`dps.seed_batch = $${paramIdx++}`);
      params.push(filters.seedBatch);
    }
    if (filters?.status) {
      conditions.push(`dps.status = $${paramIdx++}`);
      params.push(filters.status);
    }
    if (filters?.city) {
      // Case-insensitive contains match so operators can type a partial city name.
      conditions.push(`dps.city ILIKE $${paramIdx++}`);
      params.push(`%${filters.city}%`);
    }
    if (filters?.state) {
      conditions.push(`dps.state ILIKE $${paramIdx++}`);
      params.push(`%${filters.state}%`);
    }
    if (filters?.category) {
      // Case-insensitive contains match so a partial category like "grocer" works.
      conditions.push(`dps.category ILIKE $${paramIdx++}`);
      params.push(`%${filters.category}%`);
    }
    if (filters?.identityConfidence) {
      conditions.push(`dps.identity_confidence = $${paramIdx++}`);
      params.push(filters.identityConfidence);
    }
    if (filters?.categoryFit) {
      conditions.push(`dps.category_fit = $${paramIdx++}`);
      params.push(filters.categoryFit);
    }
    if (filters?.hasClaimToken === 'yes') {
      conditions.push(
        `EXISTS (SELECT 1 FROM directory_claim_tokens dct WHERE dct.seed_id = dps.id AND dct.consumed_at IS NULL)`,
      );
    } else if (filters?.hasClaimToken === 'no') {
      conditions.push(
        `NOT EXISTS (SELECT 1 FROM directory_claim_tokens dct WHERE dct.seed_id = dps.id AND dct.consumed_at IS NULL)`,
      );
    }
    if (filters?.outreachState) {
      conditions.push(`dps.outreach_state = $${paramIdx++}`);
      params.push(filters.outreachState);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const seeds = await prisma.$queryRawUnsafe<any[]>(`
      SELECT
        dps.id,
        dps.tenant_id,
        dps.listing_id,
        dps.category,
        dps.city,
        dps.state,
        dps.status,
        dps.identity_confidence,
        dps.category_fit,
        dps.seed_batch,
        dps.created_at,
        dps.published_at,
        dps.invited_at,
        dps.claimed_at,
        dl.business_name,
        dl.snap_ebt_reported,
        dl.snap_ebt_as_of,
        dl.snap_ebt_source,
        dl.snap_ebt_source_name,
        dl.delivery_offered,
        dl.pickup_offered,
        dl.fulfillment_as_of,
        dl.fulfillment_source,
        dl.fulfillment_source_name,
        (SELECT 1 FROM directory_claim_tokens dct WHERE dct.seed_id = dps.id AND dct.consumed_at IS NULL LIMIT 1) AS has_claim_token,
        (SELECT dct.expires_at FROM directory_claim_tokens dct WHERE dct.seed_id = dps.id AND dct.consumed_at IS NULL ORDER BY dct.created_at DESC LIMIT 1) AS claim_token_expires_at,
        dps.outreach_state,
        dps.outreach_state_entered_at,
        dps.outreach_scheduled_at,
        dps.owner_proposed_categories
      FROM directory_presence_seeds dps
      JOIN directory_listings_list dl ON dl.id = dps.listing_id
      ${whereClause}
      ORDER BY dps.created_at DESC
    `, ...params);

    return seeds.map((s) => ({
      id: s.id,
      tenantId: s.tenant_id,
      listingId: s.listing_id,
      businessName: s.business_name,
      category: s.category,
      city: s.city,
      state: s.state,
      status: s.status,
      identityConfidence: s.identity_confidence,
      categoryFit: s.category_fit,
      seedBatch: s.seed_batch,
      snapEbtReported: s.snap_ebt_reported ?? false,
      snapEbtAsOf: s.snap_ebt_as_of ? new Date(s.snap_ebt_as_of) : null,
      snapEbtSource: s.snap_ebt_source ?? null,
      snapEbtSourceName: s.snap_ebt_source_name ?? null,
      deliveryOffered: s.delivery_offered ?? null,
      pickupOffered: s.pickup_offered ?? null,
      fulfillmentAsOf: s.fulfillment_as_of ? new Date(s.fulfillment_as_of) : null,
      fulfillmentSource: s.fulfillment_source ?? null,
      fulfillmentSourceName: s.fulfillment_source_name ?? null,
      hasClaimToken: !!s.has_claim_token,
      claimTokenExpiresAt: s.claim_token_expires_at ? new Date(s.claim_token_expires_at) : null,
      createdAt: new Date(s.created_at),
      publishedAt: s.published_at ? new Date(s.published_at) : null,
      invitedAt: s.invited_at ? new Date(s.invited_at) : null,
      claimedAt: s.claimed_at ? new Date(s.claimed_at) : null,
      outreachState: s.outreach_state ?? 'not_started',
      outreachStateEnteredAt: s.outreach_state_entered_at ? new Date(s.outreach_state_entered_at) : null,
      outreachScheduledAt: s.outreach_scheduled_at ? new Date(s.outreach_scheduled_at) : null,
      pendingOwnerProposals: Array.isArray(s.owner_proposed_categories)
        ? s.owner_proposed_categories.filter((p: any) => p?.status === 'pending').length
        : 0,
    }));
  }

  /**
   * Seeds whose public listing description is still the composer's
   * deterministic template ("<name> is a <category> …") rather than an
   * analyst narrative or human-authored copy — the cohort an operator
   * enriches by spawning a business-scope campaign and running a
   * business_analysis audit on it (the post-audit resharpen recomposes
   * description/keywords/same_as from the audit).
   *
   * Templated means any of:
   *   - the description provenance row is stamped by a pure-template lane
   *     (seed_seo_composer, market_enrichment, linked_campaign,
   *     intelligence_profile)
   *   - the listing carries a description with no provenance row at all
   *   - the stored copy is still literal template shape ("<name> is a|an …"
   *     + the disclosure suffix, single-sentence body) even though a
   *     non-narrative audit lane stamped it — a real audit without a
   *     public_narrative leaves template text behind. The body must be
   *     sentence-free AND no longer than the composer's maximum output:
   *     clampDescription can cut a multi-sentence analyst narrative at its
   *     first sentence, so sentence count alone is not proof (observed
   *     2026-12-10 — His Grace's cat-id narrative was clamped to one long
   *     sentence and swept in). Provenance rows written from
   *     resolveDiscoveryDescription (category_identification /
   *     business_analysis / discovery_scan) are analyst copy by construction
   *     and are exempt from this shape fallback.
   *
   * Operator overrides (provenance override_by) and owner/retired seeds
   * (claimed/suppressed — the resharpen skips them anyway) are excluded.
   */
  async listTemplatedDescriptionSeeds(filters?: {
    status?: string;
    city?: string;
    state?: string;
    category?: string;
    seedBatch?: string;
    /** Limit to seeds attributable to a proving ground — via a campaign link
     *  (any role) or the `pg-<campaignId>-<yyyymmdd>` batch-label convention
     *  (same lineage doctrine as listSeedBatches). */
    pgCampaignId?: string;
  }): Promise<TemplatedDescriptionSeed[]> {
    const conditions: string[] = [
      `dps.status IS DISTINCT FROM 'claimed'`,
      `dps.status IS DISTINCT FROM 'suppressed'`,
      `dl.description IS NOT NULL`,
      `dfp.override_by IS NULL`,
      `(
        dfp.source_name IN ('seed_seo_composer', 'market_enrichment', 'linked_campaign', 'intelligence_profile')
        OR dfp.seed_id IS NULL
        OR (
          dl.business_name IS NOT NULL
          AND (
            lower(left(dl.description, length(dl.business_name) + 6)) = lower(dl.business_name) || ' is a '
            OR lower(left(dl.description, length(dl.business_name) + 7)) = lower(dl.business_name) || ' is an '
          )
          AND right(dl.description, $1::int) = $2
          AND length(dl.description) <= $3::int
          AND position('. ' in left(dl.description, length(dl.description) - $1::int)) = 0
          AND position('! ' in left(dl.description, length(dl.description) - $1::int)) = 0
          AND position('? ' in left(dl.description, length(dl.description) - $1::int)) = 0
          AND COALESCE(dfp.source_name, '') NOT IN ('category_identification', 'business_analysis', 'discovery_scan')
        )
      )`,
    ];
    const params: any[] = [DISCLOSURE_SENTENCE.length, DISCLOSURE_SENTENCE, DESCRIPTION_MAX];
    let paramIdx = 4;

    if (filters?.status) {
      conditions.push(`dps.status = $${paramIdx++}`);
      params.push(filters.status);
    }
    if (filters?.city) {
      conditions.push(`dps.city ILIKE $${paramIdx++}`);
      params.push(`%${filters.city}%`);
    }
    if (filters?.state) {
      conditions.push(`dps.state ILIKE $${paramIdx++}`);
      params.push(`%${filters.state}%`);
    }
    if (filters?.category) {
      conditions.push(`dps.category ILIKE $${paramIdx++}`);
      params.push(`%${filters.category}%`);
    }
    if (filters?.seedBatch) {
      conditions.push(`dps.seed_batch = $${paramIdx++}`);
      params.push(filters.seedBatch);
    }
    if (filters?.pgCampaignId) {
      const p = `$${paramIdx++}`;
      params.push(filters.pgCampaignId);
      conditions.push(`(
        EXISTS (
          SELECT 1 FROM directory_seed_campaign_links pgl
          WHERE pgl.seed_id = dps.id AND pgl.campaign_id = ${p}
        )
        OR dps.seed_batch ILIKE 'pg-' || ${p} || '-%'
      )`);
    }

    const seeds = await prisma.$queryRawUnsafe<any[]>(`
      SELECT
        dps.id,
        dps.tenant_id,
        dps.listing_id,
        dps.category,
        dps.city,
        dps.state,
        dps.status,
        dps.seed_batch,
        dps.created_at,
        dps.published_at,
        dl.business_name,
        dl.slug,
        dl.description,
        dfp.source_name AS description_source,
        dfp.updated_at AS description_source_at,
        COALESCE((
          SELECT json_agg(link_row.campaign ORDER BY link_row.sort_key)
          FROM (
            SELECT
              CASE l.link_role WHEN 'primary' THEN 0 WHEN 'sibling' THEN 1 ELSE 2 END AS sort_key,
              json_build_object(
                'id', c.id,
                'displayId', c.display_id,
                'title', c.title,
                'scope', c.scope,
                'linkRole', l.link_role,
                'stage', c.stage,
                'hasRealAudit', EXISTS (
                  SELECT 1 FROM mkt_audits_list a
                  WHERE a.campaign_id = c.id
                    AND a.platform = 'business_analysis'
                    AND COALESCE(a.audit_data->'audit_metadata'->>'source', '')
                        NOT IN ('manual_queue', 'queue_promotion', 'derived_from_parent', 'derived_from_city_scan', 'discovery_scan')
                )
              ) AS campaign
            FROM directory_seed_campaign_links l
            JOIN mkt_campaigns_list c ON c.id = l.campaign_id
            WHERE l.seed_id = dps.id
          ) link_row
        ), '[]'::json) AS campaigns
      FROM directory_presence_seeds dps
      JOIN directory_listings_list dl ON dl.id = dps.listing_id
      LEFT JOIN directory_field_provenance dfp
        ON dfp.seed_id = dps.id AND dfp.field_key = 'description'
      WHERE ${conditions.join(' AND ')}
      ORDER BY dps.created_at DESC
    `, ...params);

    return seeds.map((s) => ({
      id: s.id,
      tenantId: s.tenant_id,
      listingId: s.listing_id,
      slug: s.slug ?? null,
      businessName: s.business_name,
      category: s.category,
      city: s.city,
      state: s.state,
      status: s.status,
      seedBatch: s.seed_batch,
      description: s.description,
      descriptionSource: s.description_source ?? null,
      descriptionSourceAt: s.description_source_at ? new Date(s.description_source_at) : null,
      campaigns: Array.isArray(s.campaigns) ? s.campaigns : [],
      createdAt: new Date(s.created_at),
      publishedAt: s.published_at ? new Date(s.published_at) : null,
    }));
  }

  /**
   * Get a single seed with full detail including provenance rows.
   */
  async getSeed(seedId: string) {
    const seed = await prisma.$queryRaw<any[]>`
      SELECT * FROM directory_presence_seeds WHERE id = ${seedId} LIMIT 1
    `;
    if (!seed[0]) return null;

    const listing = await prisma.$queryRaw<any[]>`
      SELECT * FROM directory_listings_list WHERE id = ${seed[0].listing_id} LIMIT 1
    `;
    const provenance = await prisma.$queryRaw<any[]>`
      SELECT * FROM directory_field_provenance WHERE seed_id = ${seedId} ORDER BY field_key
    `;
    const tokens = await prisma.$queryRaw<any[]>`
      SELECT id, token, short_code, expires_at, consumed_at, consumed_by, created_at
      FROM directory_claim_tokens WHERE seed_id = ${seedId} ORDER BY created_at DESC
    `;

    // Producing queue entry — the verify_then_outreach lane parks here while
    // the seed stays live. Surfaced on the seed detail so the cockpit can
    // open the shared ResolveVerificationModal without leaving the page.
    const queueEntry = await prisma.$queryRaw<any[]>`
      SELECT id, business_name, title, category, city, state, status,
             business_snapshot, verification
      FROM mkt_prospect_queue WHERE seed_id = ${seedId}
      ORDER BY created_at DESC LIMIT 1
    `;

    return {
      seed: seed[0],
      listing: listing[0],
      producingQueueEntry: queueEntry[0] ?? null,
      provenance: provenance.map((p) => ({
        id: p.id,
        fieldKey: p.field_key,
        value: p.value,
        sourceName: p.source_name,
        sourceUrl: p.source_url,
        accessedAt: p.accessed_at ? new Date(p.accessed_at) : null,
        confidence: p.confidence,
        showOnPublic: p.show_on_public,
      })),
      claimTokens: tokens.map((t) => ({
        id: t.id,
        token: t.token,
        shortCode: t.short_code ?? null,
        expiresAt: new Date(t.expires_at),
        consumedAt: t.consumed_at ? new Date(t.consumed_at) : null,
        consumedBy: t.consumed_by,
        createdAt: new Date(t.created_at),
      })),
    };
  }

  /**
   * Normalize and de-duplicate a directory listing slug. If the requested slug
   * is already in use by another listing, appends an incrementing numeric suffix.
   * Reserved /place/ slugs (about, claim, search, category, city) are suffixed
   * to avoid collision with static Next.js routes.
   */
  private async ensureUniqueSlug(
    rawSlug: string,
    excludeListingId?: string,
    excludeTenantId?: string
  ): Promise<string> {
    let base = rawSlug
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .substring(0, 80);
    if (!base) base = 'listing';

    // Avoid collision with reserved /place/ static routes
    if (isReservedPlaceSlug(base)) {
      base = `${base}-listing`;
    }

    // Uniqueness across the shared slug namespace — updateSlug keeps
    // directory_listings_list, directory_settings_list, and tenants.slug
    // mirrored, so a candidate must be free in all three or it collides on
    // another public surface (/tenant/{slug}, /directory/{slug}).
    let candidate = base;
    let counter = 2;
    while (true) {
      const existing = await prisma.$queryRaw<{ row_id: string; owner: string; src: string }[]>`
        SELECT id AS row_id, tenant_id AS owner, 'listing' AS src FROM directory_listings_list WHERE slug = ${candidate}
        UNION ALL
        SELECT tenant_id AS row_id, tenant_id AS owner, 'settings' AS src FROM directory_settings_list WHERE slug = ${candidate}
        UNION ALL
        SELECT id AS row_id, id AS owner, 'tenant' AS src FROM tenants WHERE slug = ${candidate}
      `;
      const blocking = existing.filter(
        (r) =>
          !(excludeTenantId && r.owner === excludeTenantId) &&
          !(excludeListingId && r.src === 'listing' && r.row_id === excludeListingId)
      );
      if (blocking.length === 0) {
        return candidate;
      }
      candidate = `${base}-${counter++}`;
    }
  }

  /**
   * Create a new presence seed: tenant + listing + seed record + provenance.
   * The tenant is created with org_standing_mode = 'directory_seed'.
   */
  async createSeed(input: CreateSeedInput, ctx?: SeedAuditCtx): Promise<SeedSummary> {
    const tenantId = generateTenantId();
    const listingId = generateDirectoryListingId(tenantId);
    const seedId = generateDirectoryPresenceSeedId(tenantId);

    // Slug + description resolved before the transaction — reads and pure
    // computation don't need the tx, and keeping them outside shortens the
    // lock window.
    const slug = await this.ensureUniqueSlug(input.slug || input.businessName, undefined, tenantId);

    // Description normalization — every public listing description carries
    // the disclosure sentence (updateFields appends it on edit; the SEO
    // composer bakes it in). Ensure it here so batch-born seeds whose
    // description came from the discovery analyst — and manual creates —
    // get the same treatment. `includes` (not endsWith) because composed
    // packets may have the sentence truncated mid-way at the 300-char cap.
    const listingDescription = (() => {
      const raw = (input.description || '').trim();
      if (!raw) return null;
      return raw.includes('Listed on VisibleShelf from public information')
        ? raw
        : raw + DISCLOSURE_SENTENCE;
    })();

    // contact_status is derived at ingest per the seed-funnel analytics
    // spec (§7 gap 1): contactable when any outreach route exists (listing
    // phone/email or owner phone/email). Absence is recorded as
    // contact_unverified — never as unreachable.
    const contactStatus =
      input.phone || input.ownerPhone || input.email || input.ownerEmail
        ? 'contactable'
        : 'contact_unverified';

    // Decompose a full single-line address ("7421 Shadeland Ave, Indianapolis,
    // IN 46220") before it lands in the street column — discovery snapshots
    // carry the whole string, and writing it verbatim duplicates city/state
    // at render time while the zip column stays empty. Explicit caller values
    // win; parsed components fill gaps (including 'Unknown *' placeholders).
    const parsedNap = input.address ? addressParser.parseComponents(input.address) : null;
    const isNapPlaceholder = (v?: string | null) => !v || /^unknown\b/i.test(v.trim());
    const effAddress =
      [parsedNap?.address_line1?.trim(), parsedNap?.address_line2?.trim()]
        .filter(Boolean)
        .join(', ') || input.address;
    const effCity = isNapPlaceholder(input.city) ? parsedNap?.city || input.city : input.city;
    const effState = isNapPlaceholder(input.state) ? parsedNap?.state || input.state : input.state;
    const effZip = input.zipCode || parsedNap?.postal_code || null;

    // One transaction: tenant → listing → settings → profile → seed →
    // provenance. A mid-create failure previously left an orphaned
    // directory_seed tenant (sometimes with a listing) and no seed row —
    // invisible to every seed surface (observed 2026-12-14: 24 orphans,
    // incl. tid-fq2ra68k Dreamcast which died at the settings insert).
    await prisma.$transaction(async (tx) => {
    // Create the tenant (unclaimed directory seed). Status is 'active', not
    // 'trial' — the gateway tier is free forever and must never enter the
    // paid-trial machinery (which stamps a 14-day clock and auto-expires).
    await tx.$executeRaw`
      INSERT INTO tenants (
        id, name, subscription_tier, subscription_status, org_standing_mode,
        directory_visible, service_level, location_status, created_at, updated_at
      ) VALUES (
        ${tenantId},
        ${input.businessName},
        'directory_presence',
        'active',
        'directory_seed',
        true,
        'self_service',
        'active',
        now(), now()
      )
    `;

    // Create the directory listing
    await tx.$executeRaw`
      INSERT INTO directory_listings_list (
        id, tenant_id, business_name, slug, address, city, state, zip_code,
        phone, whatsapp_number, website, email, primary_category, secondary_categories,
        latitude, longitude, business_hours, is_published, listing_origin, public_disclaimer,
        snap_ebt_reported, snap_ebt_as_of, snap_ebt_source, snap_ebt_source_name,
        delivery_offered, pickup_offered,
        fulfillment_as_of, fulfillment_source, fulfillment_source_name,
        attributes,
        subscription_tier, product_count, description, keywords, same_as,
        created_at, updated_at
      ) VALUES (
        ${listingId},
        ${tenantId},
        ${input.businessName},
        ${slug},
        ${effAddress},
        ${effCity},
        ${effState},
        ${effZip},
        ${input.phone || null},
        ${input.whatsapp || null},
        ${input.website || null},
        ${input.email || null},
        ${input.primaryCategory},
        ${input.secondaryCategories || []}::text[],
        ${input.latitude || null},
        ${input.longitude || null},
        ${input.businessHours ? JSON.stringify(input.businessHours) : null}::jsonb,
        false,
        ${input.listingOrigin || 'directory_seed'},
        ${input.publicDisclaimer || 'Assembled from public business information. This listing has not been claimed yet.'},
        ${input.snapEbtReported || false},
        ${input.snapEbtAsOf || null},
        ${input.snapEbtSource || null},
        ${input.snapEbtSourceName || null},
        ${input.deliveryOffered ?? null},
        ${input.pickupOffered ?? null},
        ${input.fulfillmentAsOf || null},
        ${input.fulfillmentSource || null},
        ${input.fulfillmentSourceName || null},
        ${JSON.stringify(input.attributes || [])}::jsonb,
        'directory_presence',
        0,
        ${listingDescription},
        ${input.keywords || []}::text[],
        ${input.sameAs || []}::text[],
        now(), now()
      )
    `;

    // Make the directory listing options page work for unclaimed seeds by
    // seeding the two tables the page validates (business name / category).
    await tx.$executeRaw`
      INSERT INTO directory_settings_list (
        id, tenant_id, is_published, primary_category, secondary_categories,
        seo_description, seo_keywords, slug, updated_at
      ) VALUES (
        ${tenantId},
        ${tenantId},
        false,
        ${input.primaryCategory},
        ${input.secondaryCategories || []}::text[],
        ${listingDescription},
        ${input.keywords || []}::text[],
        ${slug},
        now()
      )
      ON CONFLICT (id) DO NOTHING
    `;

    await tx.$executeRaw`
      INSERT INTO tenant_business_profiles_list (
        tenant_id, business_name, address_line1, city, state, postal_code,
        country_code, phone_number, website, logo_url, business_description,
        hours, latitude, longitude, display_map, map_privacy_mode, updated_at
      ) VALUES (
        ${tenantId},
        ${input.businessName},
        ${effAddress},
        ${effCity},
        ${effState},
        ${effZip || ''},
        'US',
        ${input.phone || null},
        ${input.website || null},
        null,
        ${listingDescription},
        ${input.businessHours ? JSON.stringify(input.businessHours) : null}::jsonb,
        ${input.latitude || null},
        ${input.longitude || null},
        false,
        'precise',
        now()
      )
      ON CONFLICT (tenant_id) DO NOTHING
    `;

    // Create the seed record.
    await tx.$executeRaw`
      INSERT INTO directory_presence_seeds (
        id, tenant_id, listing_id, category, city, state,
        seed_batch, status, identity_confidence, category_fit, notes,
        owner_name, owner_email, owner_phone, owner_contact_consent, seo_enrichment,
        contact_status, contact_status_derived_at,
        name_variants, observed_assets, claim_activity,
        created_at, updated_at
      ) VALUES (
        ${seedId},
        ${tenantId},
        ${listingId},
        ${input.primaryCategory},
        ${effCity},
        ${effState},
        ${input.seedBatch},
        'draft',
        ${input.identityConfidence},
        ${input.categoryFit},
        ${input.notes || null},
        ${input.ownerName || null},
        ${input.ownerEmail || null},
        ${input.ownerPhone || null},
        ${input.ownerContactConsent === true},
        ${input.seoEnrichment ? JSON.stringify(input.seoEnrichment) : null}::jsonb,
        ${contactStatus},
        now(),
        ARRAY[${input.businessName}]::text[],
        ${input.observedAssets && input.observedAssets.length > 0 ? JSON.stringify(input.observedAssets) : null}::jsonb,
        ${JSON.stringify((input.claimActivity ?? []).map((e) => normalizeClaimActivityEntry(e)))}::jsonb,
        now(), now()
      )
    `;

    // Insert provenance rows. (seed_id, field_key) is UNIQUE — a repeat
    // key inside one input keeps the first row instead of rolling back
    // the whole seed transaction.
    if (input.provenance && input.provenance.length > 0) {
      const seenFieldKeys = new Set<string>();
      for (const p of input.provenance) {
        if (!p.fieldKey || seenFieldKeys.has(p.fieldKey)) continue;
        seenFieldKeys.add(p.fieldKey);
        const provenanceId = generateDirectoryFieldProvenanceId(tenantId);
        await tx.$executeRaw`
          INSERT INTO directory_field_provenance (
            id, seed_id, tenant_id, field_key, value,
            source_name, source_url, accessed_at, confidence, show_on_public,
            created_at, updated_at
          ) VALUES (
            ${provenanceId},
            ${seedId},
            ${tenantId},
            ${p.fieldKey},
            ${p.value || null},
            ${p.sourceName || null},
            ${p.sourceUrl || null},
            ${p.accessedAt || null},
            ${p.confidence || 'medium'},
            ${p.showOnPublic || false},
            now(), now()
          )
        `;
      }
    }
    }, { timeout: 30000 });

    // Shelf mint — the mv shelf endpoints resolve platform_categories only,
    // so a label that exists solely in the campaign/enrichment supplement
    // would leave the listing's category chip linking to a 404.
    // ensurePlatformShelf is idempotent and never throws.
    try {
      const { default: categoryVocabularyService } = await import('./CategoryVocabularyService');
      for (const shelfLabel of [input.primaryCategory, ...(input.secondaryCategories ?? [])]) {
        if (shelfLabel?.trim()) {
          await categoryVocabularyService.ensurePlatformShelf(shelfLabel, ctx as any);
        }
      }
    } catch (err) {
      logger.warn('DirectoryPresenceSeedService.createSeed — shelf mint failed', undefined, {
        seedId,
        error: (err as Error).message,
      });
    }

    audit({
      actor: ctx?.actorId,
      actorType: ctx?.actorType,
      action: 'directory_presence_seed.create',
      payload: {
        seedId,
        tenantId,
        listingId,
        businessName: input.businessName,
        seoEnriched: !!input.seoEnrichment,
        composerVersion: input.seoEnrichment?.composer_version ?? null,
      },
    });

    logger.info('DirectoryPresenceSeedService.createSeed', undefined, { seedId, tenantId, listingId });

    // Coordinates are address-derived, not publish-derived — fill them as
    // soon as the address exists so the listing can pin the moment it goes
    // live. Snapshot-supplied coords win (the helper only fills NULLs).
    await this.geocodeSeedListingIfMissing(listingId);

    // Return the summary
    const seeds = await this.listSeeds({ seedBatch: input.seedBatch });
    return seeds.find((s) => s.id === seedId)!;
  }

  /**
   * §4.8 publish gate — a seed is publishable only when its public copy is
   * not the NAP template, its address can anchor a real page, its category is
   * resolved, and it does not duplicate another live seed.
   *
   * The duplicate check is separate from the shared predicate because it
   * compares against the rest of the live seed set rather than one row.
   */
  async getSeedPublishReadiness(
    seedId: string,
  ): Promise<SeedPublishability & { duplicateOf?: string | null }> {
    const rows = await prisma.$queryRaw<any[]>`
      SELECT dps.status, dps.category, dll.business_name, dll.description,
             dll.address, dll.city, dll.phone
      FROM directory_presence_seeds dps
      JOIN directory_listings_list dll ON dll.id = dps.listing_id
      WHERE dps.id = ${seedId}
      LIMIT 1
    `;
    const row = rows[0];
    if (!row) throw new Error('seed_not_found');

    const result = evaluateSeedPublishability({
      status: row.status,
      businessName: row.business_name,
      description: row.description,
      address: row.address,
      category: row.category,
    });
    if (!result.publishable) return result;

    const duplicates = await prisma.$queryRaw<any[]>`
      WITH self AS (
        SELECT dll.phone, dll.address, dll.city
        FROM directory_presence_seeds dps
        JOIN directory_listings_list dll ON dll.id = dps.listing_id
        WHERE dps.id = ${seedId}
        LIMIT 1
      )
      SELECT dll2.slug
      FROM directory_presence_seeds dps2
      JOIN directory_listings_list dll2 ON dll2.id = dps2.listing_id
      CROSS JOIN self
      WHERE dps2.id <> ${seedId}
        AND dps2.status <> 'suppressed'
        AND dll2.is_published = true
        AND (
          (
            length(right(regexp_replace(coalesce(self.phone, ''), '[^0-9]', '', 'g'), 10)) = 10
            AND right(regexp_replace(coalesce(self.phone, ''), '[^0-9]', '', 'g'), 10)
                = right(regexp_replace(coalesce(dll2.phone, ''), '[^0-9]', '', 'g'), 10)
          )
          OR (
            length(regexp_replace(coalesce(self.address, ''), '[^a-zA-Z0-9]', '', 'g')) > 5
            AND regexp_replace(coalesce(self.address, ''), '[^a-zA-Z0-9]', '', 'g')
                = regexp_replace(coalesce(dll2.address, ''), '[^a-zA-Z0-9]', '', 'g')
            AND lower(coalesce(self.city, '')) = lower(coalesce(dll2.city, ''))
          )
        )
      LIMIT 1
    `;

    if (duplicates[0]) {
      return {
        ...result,
        publishable: false,
        blockers: [...result.blockers, 'duplicate_seed'],
        duplicateOf: duplicates[0].slug,
      };
    }
    return { ...result, duplicateOf: null };
  }

  /**
   * Publish a seed: set listing is_published = true and seed status = 'published'.
   *
   * Gate (§4.8): refuses template-only copy, junk NAP, missing categories, and
   * live duplicates unless the caller explicitly forces (owner-submitted /
   * operator-approved seeds).
   */
  async publishSeed(
    seedId: string,
    ctx?: SeedAuditCtx,
    opts?: { force?: boolean; deferOwnerInvite?: boolean },
  ): Promise<void> {
    const seed = await prisma.$queryRaw<any[]>`
      SELECT dps.tenant_id, dps.listing_id, dps.status, dl.primary_category, dl.secondary_categories
      FROM directory_presence_seeds dps
      JOIN directory_listings_list dl ON dl.id = dps.listing_id
      WHERE dps.id = ${seedId} LIMIT 1
    `;
    if (!seed[0]) throw new Error('seed_not_found');
    if (seed[0].status === 'claimed') throw new Error('seed_already_claimed');

    if (!opts?.force) {
      const readiness = await this.getSeedPublishReadiness(seedId);
      if (!readiness.publishable) {
        throw new Error(`seed_not_publishable:${readiness.blockers.join(',')}`);
      }
    }

    await prisma.$executeRaw`
      UPDATE directory_listings_list SET is_published = true, updated_at = now()
      WHERE id = ${seed[0].listing_id}
    `;
    await prisma.$executeRaw`
      UPDATE directory_presence_seeds SET status = 'published', published_at = now(), updated_at = now()
      WHERE id = ${seedId}
    `;

    // Keep the tenant directory settings in sync so the listing options page
    // shows the correct published state / category for the published seed.
    await prisma.$executeRaw`
      INSERT INTO directory_settings_list (
        id, tenant_id, is_published, primary_category, secondary_categories,
        seo_description, seo_keywords, slug, updated_at
      )
      SELECT
        ${seed[0].tenant_id},
        ${seed[0].tenant_id},
        true,
        dl.primary_category,
        dl.secondary_categories,
        dl.description,
        dl.keywords,
        dl.slug,
        now()
      FROM directory_listings_list dl
      WHERE dl.id = ${seed[0].listing_id}
      ON CONFLICT (id) DO UPDATE SET
        is_published = true,
        primary_category = EXCLUDED.primary_category,
        secondary_categories = EXCLUDED.secondary_categories,
        seo_description = EXCLUDED.seo_description,
        seo_keywords = EXCLUDED.seo_keywords,
        slug = EXCLUDED.slug,
        updated_at = now()
    `;

    // Shelf mint (same rationale as createSeed) — covers seeds born before
    // the create-time mint and categories applied via updateFields on a
    // draft; a published listing's category chip must never 404.
    try {
      const { default: categoryVocabularyService } = await import('./CategoryVocabularyService');
      const publishShelfLabels: string[] = [
        seed[0].primary_category,
        ...(Array.isArray(seed[0].secondary_categories) ? seed[0].secondary_categories : []),
      ];
      for (const shelfLabel of publishShelfLabels) {
        if (shelfLabel?.trim()) {
          await categoryVocabularyService.ensurePlatformShelf(shelfLabel, ctx as any);
        }
      }
    } catch (err) {
      logger.warn('DirectoryPresenceSeedService.publishSeed — shelf mint failed', undefined, {
        seedId,
        error: (err as Error).message,
      });
    }

    audit({
      actor: ctx?.actorId,
      actorType: ctx?.actorType,
      action: 'directory_presence_seed.publish',
      payload: { seedId, tenantId: seed[0].tenant_id },
    });
    // Wedge fidelity (project-phase spec §4/§6): the publish-time verdict is
    // authoritative for every public claim surface. Non-fatal — a fidelity
    // compute failure must never block a publish.
    try {
      const { computeAndStoreSeedFidelity } = await import('./seed-fidelity.js');
      await computeAndStoreSeedFidelity(seedId);
    } catch (err: any) {
      logger.warn('DirectoryPresenceSeedService.publishSeed: fidelity compute failed', undefined, {
        seedId,
        error: err?.message,
      });
    }
    await this.geocodeSeedListingIfMissing(seed[0].listing_id);
    await this.resolveIntakeTickets(seedId);
    await this.notifyOwnerSeedPublished(seedId, ctx);
    // Owner-invite automation — firing point 1 (publish). Fire-and-forget:
    // the evaluator gates on published status + owner email and is idempotent.
    // deferOwnerInvite: callers with their own invite ordering (approve-as-
    // chain's grouped send) suppress the per-seed fire here.
    if (!opts?.deferOwnerInvite) {
      import('./SeedOwnerInviteService')
        .then((m) => m.seedOwnerInviteService.maybeFireOwnerInvite(seedId, { actorType: 'system' }))
        .catch(() => undefined);
    }
    // National coverage fact layer — the publish just grew the counted set;
    // debounced so batch publishes coalesce into one re-measure.
    import('./LocationMarketEnrichmentService.js')
      .then((m) => m.default.requestNationalCoverageRefresh())
      .catch(() => undefined);
    logger.info('DirectoryPresenceSeedService.publishSeed', undefined, { seedId });
  }

  /**
   * Geocode the seed listing when its coordinates are missing — delegates to
   * the shared lib/geocode-listing helper (fill-only, non-fatal). A seed
   * without lat/lng is invisible on the shelf map surfaces, so every
   * address-write point triggers it.
   */
  private async geocodeSeedListingIfMissing(listingId: string): Promise<void> {
    const { geocodeListingIfMissing } = await import('../lib/geocode-listing');
    await geocodeListingIfMissing(listingId);
  }

  /**
   * Resolve any Requests-Hub ticket filed when this seed arrived via a
   * public intake surface (owner submission). Called from publish/delete —
   * the seed's deciding actions — so the operator inbox self-cleans.
   */
  private async resolveIntakeTickets(seedId: string): Promise<void> {
    try {
      await prisma.$executeRaw`
        UPDATE crm_support_tickets
        SET status = 'resolved', resolved_at = now(), updated_at = now()
        WHERE project_id = ${PLATFORM_CRM_PROJECT_ID}
          AND inquiry_id = ${seedId}
          AND category = 'directory_owner_submission'
          AND status IN ('open', 'in_progress', 'waiting')
      `;
    } catch (err) {
      logger.error('DirectoryPresenceSeedService.resolveIntakeTickets', undefined, {
        error: (err as Error).message,
        seedId,
      });
    }
  }

  /**
   * Email the owner when their owner-submitted listing goes live — the
   * publish-side status response the intake flow promised ("we'll review
   * your submission"). Fires only for listing_origin='owner_submitted'
   * seeds where the owner opted into contact; the suggestion approve path
   * sends its own claim invite via approveAndInvite. Non-fatal — the
   * publish is already committed.
   */
  private async notifyOwnerSeedPublished(seedId: string, ctx?: SeedAuditCtx): Promise<void> {
    try {
      const rows = await prisma.$queryRaw<any[]>`
        SELECT
          dps.owner_email,
          dps.owner_name,
          dps.owner_contact_consent,
          dl.listing_origin,
          dl.business_name,
          dl.slug,
          dl.city,
          dl.state
        FROM directory_presence_seeds dps
        JOIN directory_listings_list dl ON dl.id = dps.listing_id
        WHERE dps.id = ${seedId}
        LIMIT 1
      `;
      const row = rows[0];
      if (row?.listing_origin !== 'owner_submitted' || !row.owner_contact_consent || !row.owner_email) return;

      const baseUrl = process.env.WEB_URL || process.env.NEXT_PUBLIC_WEB_URL || 'http://localhost:3000';
      const placeUrl = row.slug ? `${baseUrl}/place/${row.slug}` : `${baseUrl}/directory`;

      const html = `
        <h1>Your business listing is live</h1>
        <p><strong>${row.business_name}</strong>${row.city ? ` in ${row.city}, ${row.state}` : ''} has been reviewed and published in the directory.</p>
        <p>View your listing:</p>
        <p><a href="${placeUrl}" style="padding: 12px 24px; background: #2563eb; color: white; text-decoration: none; border-radius: 6px; display: inline-block;">View my listing</a></p>
        <p>Or copy and paste this URL into your browser:</p>
        <p><code>${placeUrl}</code></p>
      `;
      const text = `Your listing for ${row.business_name} is live: ${placeUrl}`;

      const { unifiedConfig } = await import('../config/unifiedConfig');
      await emailService.sendEmail({
        to: row.owner_email,
        from: unifiedConfig.emailReplyTo,
        fromName: 'Claims',
        replyTo: unifiedConfig.emailReplyTo,
        subject: `Your ${row.business_name} listing is live`,
        html,
        text,
      });

      // The owner has been notified — a queued announce must not stay open.
      try {
        const { default: announceService } = await import('./SeedAnnounceService.js');
        await announceService.markDelivered(
          seedId,
          {
            channel: 'email',
            notes: 'Listing-live email sent by publishSeed (owner-submission path).',
            metadata: { trigger_source: 'publishSeed' },
          },
          ctx,
        );
      } catch (err) {
        logger.warn('publishSeed: announce delivery marker failed (non-fatal)', undefined, {
          seedId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    } catch (err) {
      logger.error('DirectoryPresenceSeedService.notifyOwnerSeedPublished failed (non-fatal)', undefined, {
        error: (err as Error).message,
        seedId,
      });
    }
  }

  /**
   * Mint a claim token for a seed. Expires in 90 days by default.
   * Also mints a 6-char short_code (migration 278) for compact /c/{shortCode}
   * claim links and short QR tracked redirects. Retry on the vanishingly-rare
   * unique-index collision (32^6 ≈ 1B space).
   */
  async inviteSeed(seedId: string, expiresInDays: number = 90, ctx?: SeedAuditCtx): Promise<{ token: string; expiresAt: Date; shortCode: string | null }> {
    const seed = await prisma.$queryRaw<any[]>`
      SELECT tenant_id, status, owner_email, owner_phone FROM directory_presence_seeds WHERE id = ${seedId} LIMIT 1
    `;
    if (!seed[0]) throw new Error('seed_not_found');
    if (seed[0].status === 'claimed') throw new Error('seed_already_claimed');

    const tokenId = generateDirectoryClaimTokenId(seed[0].tenant_id);
    const token = generateDirectoryClaimTokenString();
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + expiresInDays);

    // Bind token to owner contact info if available (Sprint 3 verification)
    const boundEmail = seed[0].owner_email || null;
    // Hydrate owner_phone from the freshest linked Google Maps ground-truth
    // packet when absent — the listing's published phone is the manual
    // outreach + claim-verification channel (operator call/SMS, touch-logged).
    const boundPhone = seed[0].owner_phone
      || await this.hydrateOwnerPhoneFromGroundTruth(seedId, ctx);
    let verificationRequired = !!(boundEmail || boundPhone);
    let operatorApprovalRequired = !verificationRequired;

    // §7.2 — a seed in a *volunteered* group (chain members share this bound
    // email) is a volunteer asserting their own group, not a stranger
    // asserting ownership: mint relaxed-verification tokens; bound_email
    // stays the delivery credential.
    if (boundEmail) {
      try {
        const members = await prisma.$queryRaw<{ owner_email: string | null }[]>`
          SELECT dps.owner_email
          FROM directory_chain_group_members dcgm
          JOIN directory_presence_seeds dps ON dps.id = dcgm.seed_id
          JOIN directory_chain_groups dcg ON dcg.id = dcgm.chain_group_id
          WHERE dcgm.chain_group_id IN (
            SELECT chain_group_id FROM directory_chain_group_members WHERE seed_id = ${seedId}
          )
            AND dcg.status <> 'dismissed'
            AND dps.status <> 'suppressed'
        `;
        const volunteered = members.length > 1 && members.every(
          (m) => m.owner_email && m.owner_email.toLowerCase() === boundEmail.toLowerCase(),
        );
        if (volunteered) {
          verificationRequired = false;
          operatorApprovalRequired = false;
        }
      } catch (groupErr) {
        logger.warn('inviteSeed: chain-group volunteered check failed (non-fatal)', undefined, {
          seedId,
          error: { name: (groupErr as any)?.name || 'Error', message: (groupErr as any)?.message || String(groupErr) },
        });
      }
    }

    // Mint a unique 6-char short code for compact claim links + QR URLs.
    let shortCode: string | null = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      const candidate = generateClaimShortCode();
      const clash = await prisma.$queryRaw<any[]>`
        SELECT 1 FROM directory_claim_tokens WHERE short_code = ${candidate} LIMIT 1
      `;
      if (!clash[0]) {
        shortCode = candidate;
        break;
      }
      logger.warn('Claim short code collision, retrying', undefined, { candidate, attempt });
    }
    if (!shortCode) {
      // Exhausted retries — insert without a short code; long URL still works.
      logger.error('Claim short code generation exhausted retries', undefined, { seedId });
    }

    await prisma.$executeRaw`
      INSERT INTO directory_claim_tokens (
        id, seed_id, tenant_id, token, short_code, expires_at, single_use, created_at,
        bound_email, bound_phone, verification_required, operator_approval_required
      ) VALUES (
        ${tokenId},
        ${seedId},
        ${seed[0].tenant_id},
        ${token},
        ${shortCode},
        ${expiresAt},
        true,
        now(),
        ${boundEmail},
        ${boundPhone},
        ${verificationRequired},
        ${operatorApprovalRequired}
      )
    `;

    // Status-preserving mint (2026-10-28): promoting from the cockpit parks the
    // seed as 'draft' for QA + enrichment, but the claim-token mint below used
    // to flip it to 'invited' — a draft with an invite status and no published
    // listing, so the seed page showed no public affordance. A token may exist
    // while the seed is still draft (the claim link resolves as a private
    // preview); only a PUBLISHED seed moves to 'invited' on mint.
    await prisma.$executeRaw`
      UPDATE directory_presence_seeds
      SET status = CASE WHEN status = 'published' THEN 'invited' ELSE status END,
          invited_at = CASE WHEN status = 'published' THEN now() ELSE invited_at END,
          updated_at = now()
      WHERE id = ${seedId}
    `;

    audit({
      actor: ctx?.actorId,
      actorType: ctx?.actorType,
      action: 'directory_presence_seed.invite',
      payload: { seedId, tenantId: seed[0].tenant_id, tokenId, verificationRequired, operatorApprovalRequired, shortCode },
    });
    logger.info('DirectoryPresenceSeedService.inviteSeed', undefined, { seedId, tokenId, verificationRequired, shortCode });

    return { token, expiresAt, shortCode };
  }

  /**
   * Hydrate a missing owner_phone from the freshest Google Maps ground-truth
   * packet (mkt_ground_truth_packets) across the seed's linked campaigns.
   * The packet's phone is measured from the business's live listing, so it
   * doubles as 'phone' provenance: written only when no phone provenance row
   * exists (operator-entered rows always win), with the Maps place link as
   * source_url carrying the place_id/data_id evidence. Also fills the
   * listing's display phone and upgrades contact_status to 'contactable' —
   * same sourced fact, null-only everywhere. Returns the hydrated phone for
   * token binding, or null when no packet/phone exists. Never throws — a
   * failed hydration must not block the invite.
   */
  private async hydrateOwnerPhoneFromGroundTruth(seedId: string, ctx?: SeedAuditCtx): Promise<string | null> {
    try {
      const rows = await prisma.$queryRaw<any[]>`
        SELECT p.packet->>'phone' AS packet_phone,
               p.place_id, p.data_id, p.fetched_at,
               dps.tenant_id, dps.listing_id
        FROM mkt_ground_truth_packets p
        JOIN directory_seed_campaign_links l ON l.campaign_id = p.campaign_id
        JOIN directory_presence_seeds dps ON dps.id = ${seedId}
        WHERE l.seed_id = ${seedId}
          AND p.packet->>'phone' IS NOT NULL
          AND p.packet->>'phone' <> ''
        ORDER BY p.fetched_at DESC
        LIMIT 1
      `;
      const row = rows[0];
      const phone = typeof row?.packet_phone === 'string' ? row.packet_phone.trim() : '';
      if (!phone) return null;

      await prisma.$executeRaw`
        UPDATE directory_presence_seeds
        SET owner_phone = ${phone},
            contact_status = CASE WHEN contact_status = 'contact_unverified' THEN 'contactable' ELSE contact_status END,
            contact_status_derived_at = CASE WHEN contact_status = 'contact_unverified' THEN now() ELSE contact_status_derived_at END,
            updated_at = now()
        WHERE id = ${seedId} AND owner_phone IS NULL
      `;

      await prisma.$executeRaw`
        UPDATE directory_listings_list
        SET phone = ${phone}, updated_at = now()
        WHERE id = ${row.listing_id} AND (phone IS NULL OR phone = '')
      `;

      const mapsUrl = row.place_id
        ? `https://www.google.com/maps/search/?api=1&query_place_id=${encodeURIComponent(row.place_id)}`
        : row.data_id
          ? `https://maps.google.com/?cid=${encodeURIComponent(row.data_id)}`
          : null;

      const provenanceId = generateDirectoryFieldProvenanceId(row.tenant_id);
      await prisma.$executeRaw`
        INSERT INTO directory_field_provenance (
          id, seed_id, tenant_id, field_key, value,
          source_name, source_url, accessed_at, confidence, show_on_public,
          created_at, updated_at
        ) VALUES (
          ${provenanceId},
          ${seedId},
          ${row.tenant_id},
          'phone',
          ${phone},
          'google_maps_ground_truth',
          ${mapsUrl},
          ${row.fetched_at ?? null},
          'high',
          true,
          now(), now()
        )
        ON CONFLICT (seed_id, field_key) DO NOTHING
      `;

      audit({
        actor: ctx?.actorId,
        actorType: ctx?.actorType,
        action: 'directory_presence_seed.owner_phone_hydrated',
        payload: { seedId, tenantId: row.tenant_id, placeId: row.place_id ?? null, source: 'google_maps_ground_truth' },
      });
      logger.info('DirectoryPresenceSeedService.hydrateOwnerPhoneFromGroundTruth', undefined, {
        seedId,
        placeId: row.place_id,
      });

      return phone;
    } catch (err) {
      logger.warn('Ground-truth owner-phone hydration failed (non-fatal)', undefined, {
        seedId,
        error: (err as Error).message,
      });
      return null;
    }
  }

  /**
   * Resolve a 6-char claim short code to the underlying token string.
   * Used by the public /api/public/directory/claim-code/:shortCode endpoint
   * that backs the /c/[shortCode] redirect page, by the short-code QR
   * tracked redirect /api/public/qr/c/:shortCode, and by the combined
   * resolve + track endpoint /api/public/qr/claim-scan/:shortCode that
   * backs the /q/, /qw/, /qs/ frontend redirect pages.
   *
   * Short codes survive token reissue (same pattern as intake short codes):
   * the code→seed mapping is permanent, so an expired or consumed code
   * resolves to the seed's CURRENT live token when one exists — printed
   * cards and shared links keep working after a re-invite.
   *
   * Returns null only when the code is unknown or the seed has no live token.
   */
  async resolveClaimShortCode(shortCode: string): Promise<{ token: string; tenantId: string } | null> {
    const normalized = shortCode.toUpperCase();
    const rows = await prisma.$queryRaw<
      Array<{ token: string | null; tenant_id: string }>
    >`
      SELECT t2.token, dps.tenant_id
      FROM directory_claim_tokens t1
      JOIN directory_presence_seeds dps ON dps.id = t1.seed_id
      LEFT JOIN directory_claim_tokens t2
        ON t2.seed_id = t1.seed_id
        AND t2.consumed_at IS NULL
        AND (t2.expires_at IS NULL OR t2.expires_at > now())
      WHERE t1.short_code = ${normalized}
      ORDER BY t2.created_at DESC
      LIMIT 1
    `;
    if (!rows[0]?.token) return null;
    return { token: rows[0].token, tenantId: rows[0].tenant_id };
  }

  // ─── On-page banner QR style ─────────────────────────────────────────────
  //
  // The public listing banner's QR design persists on the seed's tenant in
  // tenant_storefront_qr_settings — the storefront_qr capability module's
  // per-tenant style row. Tier gates don't apply: this is operator-authored
  // platform styling for the report banner, not a tenant entitlement. The row
  // survives claim — the claimed tenant keeps its QR style.

  async getBannerQrStyle(seedId: string): Promise<Record<string, unknown> | null> {
    const rows = await prisma.$queryRaw<Record<string, unknown>[]>`
      SELECT tsqs.*
      FROM tenant_storefront_qr_settings tsqs
      JOIN directory_presence_seeds dps ON dps.tenant_id = tsqs.tenant_id
      WHERE dps.id = ${seedId}
      LIMIT 1
    `;
    return rows[0] ?? null;
  }

  async updateBannerQrStyle(
    seedId: string,
    style: Record<string, unknown>,
    ctx?: SeedAuditCtx,
  ): Promise<{ tenantId: string }> {
    const seed = await prisma.$queryRaw<Array<{ tenant_id: string }>>`
      SELECT tenant_id FROM directory_presence_seeds WHERE id = ${seedId} LIMIT 1
    `;
    if (!seed[0]) throw new Error('seed_not_found');
    const tenantId = seed[0].tenant_id;

    await prisma.tenant_storefront_qr_settings.upsert({
      where: { tenant_id: tenantId },
      create: {
        id: generateStorefrontQrSettingsId(tenantId),
        tenant_id: tenantId,
        ...style,
      },
      update: { ...style, updated_at: new Date() },
    });

    audit({
      actor: ctx?.actorId,
      actorType: ctx?.actorType,
      action: 'directory_presence_seed.banner_qr_style_update',
      payload: { seedId, tenantId, fields: Object.keys(style) },
    });

    logger.info('DirectoryPresenceSeedService.updateBannerQrStyle', undefined, { seedId, tenantId });
    return { tenantId };
  }

  // ─── Report QR design (delivery channels) ────────────────────────────────
  //
  // The Report QR Kit's delivery cards (in_person / text / email / social /
  // phone) share ONE operator-authored design, persisted on the seed so the
  // card preview, the card's QR PNG, and the card's Postcard PDF all render it.
  // Stored as the camelCase PersistedQrStyle projection (@/lib/qr-engine) — the
  // shape the public banner QR consumes. The on-page banner keeps its own
  // persistence (tenant_storefront_qr_settings) because it renders publicly.

  async getReportQrStyle(seedId: string): Promise<Record<string, unknown> | null> {
    const rows = await prisma.$queryRaw<Array<{ report_qr_style: unknown }>>`
      SELECT report_qr_style FROM directory_presence_seeds WHERE id = ${seedId} LIMIT 1
    `;
    const style = rows[0]?.report_qr_style;
    return style && typeof style === 'object' ? (style as Record<string, unknown>) : null;
  }

  async updateReportQrStyle(
    seedId: string,
    style: Record<string, unknown>,
    ctx?: SeedAuditCtx,
  ): Promise<void> {
    const updated = await prisma.$executeRaw`
      UPDATE directory_presence_seeds
      SET report_qr_style = ${JSON.stringify(style)}::jsonb, updated_at = now()
      WHERE id = ${seedId}
    `;
    if (updated === 0) throw new Error('seed_not_found');

    audit({
      actor: ctx?.actorId,
      actorType: ctx?.actorType,
      action: 'directory_presence_seed.report_qr_style_update',
      payload: { seedId, fields: Object.keys(style) },
    });

    logger.info('DirectoryPresenceSeedService.updateReportQrStyle', undefined, { seedId });
  }

  // ─── Claim-invite QR design (claim kit variants) ─────────────────────────
  //
  // The Claim QR Kit's variant cards (mail / walkin / social / email) share ONE
  // operator-authored design, persisted on the seed so the card preview, the
  // card's QR PNG, and the card's Postcard PDF all render it. Separate from the
  // report design — the two kits are independent artifacts.

  async getClaimQrStyle(seedId: string): Promise<Record<string, unknown> | null> {
    const rows = await prisma.$queryRaw<Array<{ claim_qr_style: unknown }>>`
      SELECT claim_qr_style FROM directory_presence_seeds WHERE id = ${seedId} LIMIT 1
    `;
    const style = rows[0]?.claim_qr_style;
    return style && typeof style === 'object' ? (style as Record<string, unknown>) : null;
  }

  async updateClaimQrStyle(
    seedId: string,
    style: Record<string, unknown>,
    ctx?: SeedAuditCtx,
  ): Promise<void> {
    const updated = await prisma.$executeRaw`
      UPDATE directory_presence_seeds
      SET claim_qr_style = ${JSON.stringify(style)}::jsonb, updated_at = now()
      WHERE id = ${seedId}
    `;
    if (updated === 0) throw new Error('seed_not_found');

    audit({
      actor: ctx?.actorId,
      actorType: ctx?.actorType,
      action: 'directory_presence_seed.claim_qr_style_update',
      payload: { seedId, fields: Object.keys(style) },
    });

    logger.info('DirectoryPresenceSeedService.updateClaimQrStyle', undefined, { seedId });
  }

  /**
   * Upload a logo for a seed tenant — the same write a tenant's own logo
   * upload performs (tenant_business_profiles_list.logo_url), so every QR
   * surface that resolves the tenant profile logo picks it up: the seeded
   * listing's banner QR, and post-claim the tenant's storefront/directory
   * QRs (TenantQRCode/QrPreviewPane read the same field). Also syncs
   * directory_listings_list.logo_url so the public place page + banner QR
   * use it without an extra fetch.
   */
  async uploadSeedLogo(
    seedId: string,
    dataUrl: string,
    contentType: string,
    ctx?: SeedAuditCtx,
  ): Promise<{ logoUrl: string }> {
    const seed = await prisma.$queryRaw<
      Array<{ tenant_id: string; listing_id: string }>
    >`
      SELECT tenant_id, listing_id FROM directory_presence_seeds WHERE id = ${seedId} LIMIT 1
    `;
    if (!seed[0]) throw new Error('seed_not_found');
    const { tenant_id: tenantId, listing_id: listingId } = seed[0];

    if (!contentType.startsWith('image/')) throw new Error('invalid_content_type');
    const base64 = dataUrl.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
    const buffer = Buffer.from(base64, 'base64');
    if (buffer.length > 5 * 1024 * 1024) throw new Error('file_too_large');

    const { createClient } = await import('@supabase/supabase-js');
    const { unifiedConfig } = await import('../config/unifiedConfig');
    const { StorageBuckets } = await import('../storage-config');
    if (!unifiedConfig.supabaseUrl || !unifiedConfig.supabaseServiceRoleKey) {
      throw new Error('storage_not_configured');
    }
    const supabase = createClient(unifiedConfig.supabaseUrl, unifiedConfig.supabaseServiceRoleKey);

    // Same bucket/path convention as POST /api/tenant/:tenantId/logo
    const ext = contentType.split('/')[1] || 'png';
    const pathKey = `logos/${tenantId}/tenant-logo-${tenantId}-${Date.now()}.${ext}`;
    const { error: uploadError } = await supabase.storage
      .from(StorageBuckets.TENANTS.name)
      .upload(pathKey, buffer, { contentType, upsert: false, cacheControl: '3600' });
    if (uploadError) throw new Error(`storage_upload_failed: ${uploadError.message}`);
    const { data: pub } = supabase.storage
      .from(StorageBuckets.TENANTS.name)
      .getPublicUrl(pathKey);
    const logoUrl = pub.publicUrl;

    // Tenant profile — the field QR surfaces resolve as the tenant's logo.
    // On create, seed the profile from the listing rather than empty strings.
    const listing = await prisma.$queryRaw<any[]>`
      SELECT business_name, address, city, state, zip_code, phone, website, description
      FROM directory_listings_list WHERE id = ${listingId} LIMIT 1
    `;
    const l = listing[0] || {};
    await prisma.tenant_business_profiles_list.upsert({
      where: { tenant_id: tenantId },
      update: { logo_url: logoUrl },
      create: {
        tenant_id: tenantId,
        logo_url: logoUrl,
        business_name: l.business_name || '',
        address_line1: l.address || '',
        city: l.city || '',
        state: l.state || '',
        postal_code: l.zip_code || '',
        country_code: 'US',
        phone_number: l.phone || '',
        email: '',
        website: l.website || '',
        business_description: l.description || '',
        updated_at: new Date(),
      },
    });

    // The listing's own logo column feeds /place/{slug} (header + banner QR).
    await prisma.$executeRaw`
      UPDATE directory_listings_list SET logo_url = ${logoUrl}, updated_at = now()
      WHERE id = ${listingId}
    `;

    audit({
      actor: ctx?.actorId,
      actorType: ctx?.actorType,
      action: 'directory_presence_seed.logo_upload',
      payload: { seedId, tenantId, listingId, logoUrl },
    });

    logger.info('DirectoryPresenceSeedService.uploadSeedLogo', undefined, { seedId, tenantId });
    return { logoUrl };
  }

  /**
   * Lazily backfill a short_code on a legacy claim token that doesn't have one.
   * Called when an admin fetches the seed detail / QR kit and finds a token
   * missing a short code. Returns the updated short_code (or null on failure).
   */
  async ensureClaimShortCode(tokenId: string, ctx?: SeedAuditCtx): Promise<string | null> {
    const existing = await prisma.$queryRaw<any[]>`
      SELECT short_code FROM directory_claim_tokens WHERE id = ${tokenId} LIMIT 1
    `;
    if (!existing[0]) return null;
    if (existing[0].short_code) return existing[0].short_code;

    for (let attempt = 0; attempt < 3; attempt++) {
      const candidate = generateClaimShortCode();
      const clash = await prisma.$queryRaw<any[]>`
        SELECT 1 FROM directory_claim_tokens WHERE short_code = ${candidate} LIMIT 1
      `;
      if (clash[0]) continue;
      try {
        await prisma.$executeRaw`
          UPDATE directory_claim_tokens SET short_code = ${candidate} WHERE id = ${tokenId}
        `;
        logger.info('Backfilled claim short code', undefined, { tokenId, shortCode: candidate });
        return candidate;
      } catch (error: any) {
        // Unique constraint violation (code 23505) — retry with a new code.
        if (error?.code === '23505') continue;
        throw error;
      }
    }
    logger.warn('Claim short code backfill exhausted retries', undefined, { tokenId });
    return null;
  }

  /**
   * Approve a seed: publish it, mint a claim token, and email the owner/submitter
   * the claim link. Used for public suggestions and owner-submitted seeds.
   */
  /**
   * §7.2 — volunteered-group context for a seed. A group qualifies when it
   * has ≥2 members sharing one bound_email — the shared email is what
   * distinguishes a volunteered group from an inferred cluster (spec §7.2:
   * relaxed verification + grouped send fire only on shared bound_email).
   * Returns null for ungrouped seeds, dismissed groups, single-member groups,
   * and member sets whose owner_email differs or is missing anywhere.
   */
  private async loadVolunteeredGroup(seedId: string): Promise<{
    groupId: string;
    groupName: string;
    sharedEmail: string;
    members: Array<{
      seedId: string;
      status: string;
      claimed: boolean;
      ownerEmail: string | null;
      businessName: string;
      city: string | null;
      state: string | null;
      category: string | null;
      listingOrigin: string | null;
    }>;
  } | null> {
    const rows = await prisma.$queryRaw<any[]>`
      SELECT dcg.id AS group_id, dcg.display_name AS group_name,
             dps.id AS seed_id, dps.status, dps.claimed_at,
             dps.owner_email, dps.category, dl.listing_origin,
             COALESCE(dl.business_name, 'your business') AS business_name,
             dps.city, dps.state
      FROM directory_chain_group_members dcgm
      JOIN directory_chain_groups dcg ON dcg.id = dcgm.chain_group_id
      JOIN directory_presence_seeds dps ON dps.id = dcgm.seed_id
      LEFT JOIN directory_listings_list dl ON dl.id = dps.listing_id
      WHERE dcgm.chain_group_id IN (
        SELECT chain_group_id FROM directory_chain_group_members WHERE seed_id = ${seedId}
      )
        AND dcg.status <> 'dismissed'
        AND dps.status <> 'suppressed'
      ORDER BY dps.created_at ASC
    `;
    if (rows.length < 2) return null;
    const emails = rows.map((r) => (r.owner_email || '').toLowerCase().trim());
    if (emails.some((e) => !e) || new Set(emails).size !== 1) return null;
    return {
      groupId: rows[0].group_id,
      groupName: rows[0].group_name || 'your locations',
      sharedEmail: emails[0],
      members: rows.map((r) => ({
        seedId: r.seed_id,
        status: r.status,
        claimed: !!r.claimed_at,
        ownerEmail: r.owner_email,
        businessName: r.business_name,
        city: r.city,
        state: r.state,
        category: r.category,
        listingOrigin: r.listing_origin,
      })),
    };
  }

  /**
   * §7.1 — the regulated_category covering copy for claim-invite sends.
   * Returns the honest-note paragraph when any category resolves a
   * surface-policy readout; `volunteered` (public suggestion / owner
   * submission) adds the "you asked, we built" credit — the submitter
   * surfaced the gap, never "we were watching".
   */
  async regulatedCoveringCopy(
    categories: Array<string | null>,
    volunteered: boolean,
  ): Promise<{ noteHtml: string; noteText: string; creditHtml: string; creditText: string } | null> {
    try {
      const { surfacePolicyService } = await import('./SurfacePolicyService');
      let regulated = false;
      for (const cat of categories) {
        const readout = await surfacePolicyService.resolveReadoutForCategory(cat);
        if (readout.policies.length) {
          regulated = true;
          break;
        }
      }
      if (!regulated) return null;
      const noteText =
        `One honest note on what to expect: Google doesn't allow product listings or local ` +
        `inventory for this business category — that's Google's policy for every retailer in ` +
        `the category, not a limit of your account or ours. So your products won't appear on ` +
        `Google Shopping or its local shelf — but your directory pages, your storefront ` +
        `catalog, product discovery on VisibleShelf itself, and reserve-for-pickup (shoppers ` +
        `claim an item online, pay at your counter) all work normally.`;
      const creditText = volunteered
        ? `Your suggestion also helped us in a real way — this category needed handling we ` +
          `hadn't built yet, and what we built for you makes the platform safer and more ` +
          `honest for every merchant.`
        : '';
      return {
        noteHtml: `<p>${noteText}</p>`,
        noteText,
        creditHtml: creditText ? `<p>${creditText}</p>` : '',
        creditText,
      };
    } catch (err) {
      logger.warn('regulatedCoveringCopy: readout failed (copy omitted)', undefined, {
        error: { name: (err as any)?.name || 'Error', message: (err as any)?.message || String(err) },
      });
      return null;
    }
  }

  /**
   * §7.2 — membership-aware invite. When the seed sits in a volunteered
   * group, mints/refreshes tokens for every unclaimed member and emits ONE
   * grouped send to the shared bound_email naming every location + its claim
   * link — one email per group, not per seed. Ungrouped / non-shared-email
   * sets return { grouped: false } so the caller falls back to the per-seed
   * path unchanged.
   */
  async inviteSeedGroupAware(
    seedId: string,
    expiresInDays: number = 90,
    ctx?: SeedAuditCtx,
  ): Promise<
    | { grouped: false }
    | {
        grouped: true;
        emailedTo: string | null;
        sendSuppressed?: boolean;
        minted: Array<{ seedId: string; businessName: string; city: string | null; state: string | null; claimUrl: string; reportUrl: string | null }>;
        seedToken: { token: string; expiresAt: Date; shortCode: string | null } | null;
      }
  > {
    let group;
    try {
      group = await this.loadVolunteeredGroup(seedId);
    } catch (err) {
      logger.warn('inviteSeedGroupAware: group load failed (per-seed fallback)', undefined, {
        seedId,
        error: { name: (err as any)?.name || 'Error', message: (err as any)?.message || String(err) },
      });
      return { grouped: false };
    }
    if (!group) return { grouped: false };

    const baseUrl = process.env.WEB_URL || process.env.NEXT_PUBLIC_WEB_URL || 'http://localhost:3000';
    const minted: Array<{ seedId: string; businessName: string; city: string | null; state: string | null; claimUrl: string; reportUrl: string | null }> = [];
    let seedToken: { token: string; expiresAt: Date; shortCode: string | null } | null = null;

    // Mint/refresh for every unclaimed member; claimed members are skipped,
    // not re-invited (§7.2). Reuse a live token when one exists so a QR kit
    // already in the mail keeps resolving.
    for (const member of group.members) {
      if (member.claimed) continue;
      try {
        const live = await prisma.$queryRaw<any[]>`
          SELECT short_code, token, expires_at FROM directory_claim_tokens
          WHERE seed_id = ${member.seedId} AND consumed_at IS NULL AND expires_at > now()
          ORDER BY created_at DESC LIMIT 1
        `;
        let claimUrl: string;
        let mint: { token: string; expiresAt: Date; shortCode: string | null };
        if (live[0]) {
          claimUrl = live[0].short_code ? `${baseUrl}/qe/${live[0].short_code}` : `${baseUrl}/place/claim/${live[0].token}`;
          mint = { token: live[0].token, expiresAt: live[0].expires_at, shortCode: live[0].short_code ?? null };
        } else {
          mint = await this.inviteSeed(member.seedId, expiresInDays, ctx);
          claimUrl = mint.shortCode ? `${baseUrl}/qe/${mint.shortCode}` : `${baseUrl}/place/claim/${mint.token}`;
        }
        // Report hook — per-member free-report link with the tracked /re/
        // short URL; omitted when the member has no published report.
        let reportUrl: string | null = null;
        try {
          const { SeedIntelligenceReportService } = await import('./intelligence/SeedIntelligenceReportService');
          const published = await SeedIntelligenceReportService.getInstance().getLatestPublishedReport(member.seedId);
          if (published) {
            reportUrl = mint.shortCode ? `${baseUrl}/re/${mint.shortCode}` : `${baseUrl}/seed-report/${member.seedId}`;
          }
        } catch {
          reportUrl = null;
        }
        minted.push({ seedId: member.seedId, businessName: member.businessName, city: member.city, state: member.state, claimUrl, reportUrl });
        if (member.seedId === seedId) seedToken = mint;
      } catch (err) {
        logger.warn('inviteSeedGroupAware: member mint failed (continuing)', undefined, {
          seedId,
          memberSeedId: member.seedId,
          error: { name: (err as any)?.name || 'Error', message: (err as any)?.message || String(err) },
        });
      }
    }
    if (!minted.length) return { grouped: false };

    // One grouped email naming every location + its claim link.
    const memberList = minted
      .map((m) => `<li><strong>${m.businessName}</strong>${m.city ? ` — ${m.city}${m.state ? `, ${m.state}` : ''}` : ''}<br><a href="${m.claimUrl}">${m.claimUrl}</a>${m.reportUrl ? `<br>Free report preview: <a href="${m.reportUrl}">${m.reportUrl}</a> (claiming unlocks the full report)` : ''}</li>`)
      .join('');
    const memberText = minted
      .map((m) => `- ${m.businessName}${m.city ? ` — ${m.city}${m.state ? `, ${m.state}` : ''}` : ''}: ${m.claimUrl}${m.reportUrl ? `\n  free report preview: ${m.reportUrl} (claiming unlocks the full report)` : ''}`)
      .join('\n');

    // §7.1 — regulated covering copy: the honest Google note lands once, in
    // plain language, when any member category carries a policy tag. The
    // "you asked, we built" credit only fires for volunteered groups.
    const covering = await this.regulatedCoveringCopy(
      group.members.map((m) => m.category),
      group.members.some((m) => ['public_suggestion', 'owner_request'].includes(m.listingOrigin || '')),
    );

    const html = `
      <h1>Claim your ${minted.length === 1 ? 'listing' : `${minted.length} locations`}</h1>
      <p><strong>${group.groupName}</strong> has ${minted.length} listing${minted.length === 1 ? '' : 's'} ready to claim — each link below claims one location:</p>
      <ul>${memberList}</ul>
      ${covering?.noteHtml ?? ''}
      ${covering?.creditHtml ?? ''}
      <p>Claiming is free and takes a few minutes per location. Each link expires in ${expiresInDays} days.</p>
      <p>Once claimed, every location lives under one sign-in — bookmark your portal address: <a href="${baseUrl}/portal">${baseUrl}/portal</a></p>
      <p>If you did not request this, please ignore this email.</p>
    `;
    const text = `Claim your ${group.groupName} locations:\n\n${memberText}\n\n${covering ? `${covering.noteText}\n\n` : ''}${covering?.creditText ? `${covering.creditText}\n\n` : ''}Each link expires in ${expiresInDays} days.\n\nOnce claimed, every location lives under one sign-in at ${baseUrl}/portal — bookmark it.\n\nIf you did not request this, ignore this email.`;

    // Operator control plane — `seed_group_invite` gate. Tokens stay minted
    // (callers still get working claim links); only the email is withheld,
    // and no idempotency stamps are written so a re-enabled send re-fires.
    {
      const { outboundAutomationService } = await import('./OutboundAutomationService');
      if (!(await outboundAutomationService.isEnabled('seed_group_invite'))) {
        await outboundAutomationService.recordSuppressed('seed_group_invite', {
          seedId,
          groupId: group.groupId,
          memberCount: minted.length,
        });
        audit({
          actor: ctx?.actorId,
          actorType: ctx?.actorType,
          action: 'directory_presence_seed.group_invite_suppressed',
          payload: { seedId, groupId: group.groupId, memberCount: minted.length },
        });
        return { grouped: true, emailedTo: null, sendSuppressed: true, minted, seedToken };
      }
    }

    let emailedTo: string;
    try {
      const { unifiedConfig } = await import('../config/unifiedConfig');
      const { emailService } = await import('./email-service');
      await emailService.sendEmail({
        to: group.sharedEmail,
        from: unifiedConfig.emailReplyTo,
        fromName: 'Claims',
        replyTo: unifiedConfig.emailReplyTo,
        subject: `Claim your ${minted.length === 1 ? 'listing' : `${minted.length} ${group.groupName} locations`}`,
        html,
        text,
      });
      emailedTo = group.sharedEmail;
    } catch (err) {
      logger.error('inviteSeedGroupAware: grouped send failed', undefined, {
        seedId,
        groupId: group.groupId,
        error: { name: (err as any)?.name || 'Error', message: (err as any)?.message || String(err) },
      });
      throw err;
    }

    // Stamp the one-shot idempotency pair on every emailed member so the
    // automated evaluator doesn't re-fire per-seed invites to the same box.
    const emailedIds = minted.map((m) => m.seedId);
    await prisma.$executeRaw`
      UPDATE directory_presence_seeds
      SET invite_email_sent_at = now(), invite_email_sent_to = ${emailedTo}, updated_at = now()
      WHERE id = ANY(${emailedIds}::text[])
    `;

    audit({
      actor: ctx?.actorId,
      actorType: ctx?.actorType,
      action: 'directory_presence_seed.group_invite_sent',
      payload: { seedId, groupId: group.groupId, emailedTo, memberCount: minted.length, memberSeedIds: emailedIds },
    });
    logger.info('inviteSeedGroupAware: grouped invite sent', undefined, {
      seedId,
      groupId: group.groupId,
      memberCount: minted.length,
    });

    return { grouped: true, emailedTo, minted, seedToken };
  }

  async approveAndInvite(seedId: string, ctx?: SeedAuditCtx): Promise<{ token: string; expiresAt: Date; claimUrl: string }> {
    // Owner-submitted / operator-approved seeds bypass the §4.8 enrichment
    // gate: the submitter is the source of truth, and refusing here would
    // break the public-suggestion flow. The gate targets discovery-born seeds.
    // deferOwnerInvite — this method sends the invite itself (grouped when a
    // volunteered group exists); the publish-time evaluator would race it.
    await this.publishSeed(seedId, ctx, { force: true, deferOwnerInvite: true });

    // §7.2 — grouped seed + shared bound_email: mint all unclaimed members
    // and emit the single grouped send instead of the per-seed email below.
    const grouped = await this.inviteSeedGroupAware(seedId, 90, ctx);
    if (grouped.grouped && grouped.seedToken) {
      const baseUrl = process.env.WEB_URL || process.env.NEXT_PUBLIC_WEB_URL || 'http://localhost:3000';
      return {
        token: grouped.seedToken.token,
        expiresAt: grouped.seedToken.expiresAt,
        claimUrl: grouped.seedToken.shortCode
          ? `${baseUrl}/c/${grouped.seedToken.shortCode}`
          : `${baseUrl}/place/claim/${grouped.seedToken.token}`,
      };
    }

    const { token, expiresAt, shortCode } = await this.inviteSeed(seedId, 90, ctx);

    const baseUrl = process.env.WEB_URL || process.env.NEXT_PUBLIC_WEB_URL || 'http://localhost:3000';
    // Messages emit the short URL: /qe/ is the tracked email-surface claim
    // link (it lands on /place/claim/{token}); the returned claimUrl is the
    // channel-neutral /c/ compact link for operator reuse.
    const claimUrl = shortCode ? `${baseUrl}/c/${shortCode}` : `${baseUrl}/place/claim/${token}`;
    const emailClaimUrl = shortCode ? `${baseUrl}/qe/${shortCode}` : claimUrl;

    const seed = await prisma.$queryRaw<any[]>`
      SELECT
        dps.owner_email,
        dps.owner_name,
        dps.category,
        dps.city,
        dps.state,
        dps.seed_fidelity,
        dl.listing_origin,
        dl.business_name,
        dl.slug
      FROM directory_presence_seeds dps
      JOIN directory_listings_list dl ON dl.id = dps.listing_id
      WHERE dps.id = ${seedId}
      LIMIT 1
    `;

    // Wedge fidelity: a misaligned seed never sends a claim CTA — the invite
    // email is suppressed (the token is still minted; the seed needs repair
    // before the owner sees a claim link).
    let emailSent = false;
    // Operator control plane — `seed_claim_invite` gate. The token stays
    // minted and claimUrl still returns; only the email is withheld.
    const { outboundAutomationService } = await import('./OutboundAutomationService');
    const claimInviteAllowed =
      !seed[0]?.owner_email || (await outboundAutomationService.isEnabled('seed_claim_invite'));
    if (seed[0]?.owner_email && !claimInviteAllowed) {
      await outboundAutomationService.recordSuppressed('seed_claim_invite', {
        seedId,
        trigger: 'approveAndInvite',
      });
    }
    if (seed[0]?.owner_email && claimInviteAllowed && seed[0].seed_fidelity !== 'misaligned') {
      // §7.1 — regulated covering copy for category-gated seeds; the credit
      // line only fires for volunteered origins.
      const covering = await this.regulatedCoveringCopy(
        [seed[0].category],
        ['public_suggestion', 'owner_request'].includes(seed[0].listing_origin || ''),
      );
      // Report hook — hint at the free report preview with the tracked
      // /re/ short link when a published report exists (the full report
      // read is itself claim-gated). Omit when there's nothing to read.
      let reportUrl: string | null = null;
      try {
        const { SeedIntelligenceReportService } = await import('./intelligence/SeedIntelligenceReportService');
        const published = await SeedIntelligenceReportService.getInstance().getLatestPublishedReport(seedId);
        if (published) {
          reportUrl = shortCode ? `${baseUrl}/re/${shortCode}` : `${baseUrl}/seed-report/${seedId}`;
        }
      } catch {
        reportUrl = null;
      }
      // Profile-website pitch angle — when the seed's evidence shows the
      // merchant's GBP/Facebook/Instagram website field missing, broken, or
      // hijacked, the invite points out their listing URL is already a
      // working website they can paste into that field. Best-effort.
      let websitePitchParagraph: string | null = null;
      try {
        const { resolveProfileWebsitePitch } = await import('./directory/profileWebsitePitch');
        const pitch = await resolveProfileWebsitePitch(seedId, {
          placeUrl: seed[0].slug ? `${baseUrl}/place/${seed[0].slug}` : null,
        });
        websitePitchParagraph = pitch?.pitch ?? null;
      } catch {
        websitePitchParagraph = null;
      }
      const html = `
        <h1>Your business listing is ready to claim</h1>
        <p><strong>${seed[0].business_name}</strong> in ${seed[0].city}, ${seed[0].state} has been added to the directory.</p>
        <p>Click the link below to claim and manage your listing:</p>
        <p><a href="${emailClaimUrl}" style="padding: 12px 24px; background: #2563eb; color: white; text-decoration: none; border-radius: 6px; display: inline-block;">Claim my listing</a></p>
        <p>Or copy and paste this URL into your browser:</p>
        <p><code>${emailClaimUrl}</code></p>
        <p>Claiming is free — you pick your own web address, and the 5 product slots that come with it put your items on the map where shoppers browse products.</p>
        ${websitePitchParagraph ? `<p>${websitePitchParagraph.replace(/\n/g, '<br/>')}</p>` : ''}
        ${reportUrl ? `<p>We also put together a free report on what we found — sources checked, market signals, and where your listing could be filed. The preview is at <a href="${reportUrl}">${reportUrl}</a>; claiming unlocks the full report.</p>` : ''}
        ${covering?.noteHtml ?? ''}
        ${covering?.creditHtml ?? ''}
        <p>After you claim, your store lives at <a href="${baseUrl}/portal">${baseUrl}/portal</a> — one sign-in for every store you own.</p>
        <p>This link expires in 90 days.</p>
        <p>If you did not request this, please ignore this email.</p>
      `;
      const text = `Claim your listing for ${seed[0].business_name}: ${emailClaimUrl} (expires in 90 days)\n\nClaiming is free — you pick your own web address, and the 5 product slots that come with it put your items on the map where shoppers browse products.${websitePitchParagraph ? `\n\n${websitePitchParagraph}` : ''}${reportUrl ? `\n\nWe also put together a free report on what we found — take a look: ${reportUrl} (claiming unlocks the full report).` : ''}${covering ? `\n\n${covering.noteText}` : ''}${covering?.creditText ? `\n\n${covering.creditText}` : ''}\n\nAfter you claim, your store lives at ${baseUrl}/portal — one sign-in for every store you own.`;

      try {
        const { unifiedConfig } = await import('../config/unifiedConfig');
        await emailService.sendEmail({
          to: seed[0].owner_email,
          from: unifiedConfig.emailReplyTo,
          fromName: 'Claims',
          replyTo: unifiedConfig.emailReplyTo,
          subject: `Claim your ${seed[0].business_name} listing`,
          html,
          text,
        });
        emailSent = true;
        // Stamp the idempotency pair — without it the invite evaluator /
        // sweep re-fires a second "homework" email on top of this send.
        await prisma.$executeRaw`
          UPDATE directory_presence_seeds
          SET invite_email_sent_at = now(), invite_email_sent_to = ${seed[0].owner_email}, updated_at = now()
          WHERE id = ${seedId}
        `;
      } catch (error) {
        logger.error('[DirectoryPresenceSeedService.approveAndInvite] Failed to send claim invite:', undefined, {
          error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
          seedId,
          to: seed[0].owner_email,
        });
      }
    }

    // Four-Act cascade (migration 348): the owner-initiated invite email is a
    // delivered announce, so it must not sit in the announce queue. Only mark
    // when the email actually sent; a suppressed/misaligned seed stays queued
    // for the operator.
    if (emailSent) {
      try {
        const { default: announceService } = await import('./SeedAnnounceService.js');
        await announceService.markDelivered(
          seedId,
          {
            channel: 'email',
            notes: 'Claim invite emailed by approveAndInvite (owner-initiated path).',
            metadata: { trigger_source: 'approveAndInvite' },
          },
          ctx,
        );
      } catch (err) {
        logger.warn('approveAndInvite: announce delivery marker failed (non-fatal)', undefined, {
          seedId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    return { token, expiresAt, claimUrl };
  }

  /**
   * Update sourced fields on the listing + provenance.
   */
  async updateFields(
    seedId: string,
    fields: {
      snapEbtReported?: boolean;
      snapEbtAsOf?: Date | null;
      snapEbtSource?: string | null;
      snapEbtSourceName?: string | null;
      deliveryOffered?: boolean | null;
      pickupOffered?: boolean | null;
      fulfillmentAsOf?: Date | null;
      fulfillmentSource?: string | null;
      fulfillmentSourceName?: string | null;
      attributes?: DirectoryListingAttribute[] | null;
      phone?: string | null;
      whatsapp?: string | null;
      email?: string | null;
      website?: string | null;
      businessHours?: any;
      description?: string | null;
      primaryCategory?: string | null;
      secondaryCategories?: string[];
      address?: string;
      city?: string;
      state?: string;
      zipCode?: string | null;
      latitude?: number | null;
      longitude?: number | null;
      slug?: string;
    },
    provenanceUpdates?: Array<{
      fieldKey: string;
      value?: string;
      sourceName?: string;
      sourceUrl?: string;
      accessedAt?: Date;
      confidence?: 'high' | 'medium' | 'low';
      showOnPublic?: boolean;
    }>,
    ctx?: SeedAuditCtx
  ): Promise<void> {
    const seed = await prisma.$queryRaw<any[]>`
      SELECT dps.tenant_id, dps.listing_id, dps.status AS seed_status,
             dl.phone, dl.whatsapp_number, dl.address, dl.city, dl.state, dl.zip_code, dl.website,
             dl.email, dl.primary_category, dl.secondary_categories, dl.slug
      FROM directory_presence_seeds dps
      JOIN directory_listings_list dl ON dl.id = dps.listing_id
      WHERE dps.id = ${seedId} LIMIT 1
    `;
    if (!seed[0]) throw new Error('seed_not_found');

    const listingId = seed[0].listing_id;
    const tenantId = seed[0].tenant_id;

    // Pre-update NAP snapshot for owner-correction detection (seed-funnel
    // analytics spec §7 gap 2): diffed against the submitted fields after the
    // listing UPDATE below.
    const napColumns = ['phone', 'address', 'city', 'state', 'zip_code', 'website'] as const;
    const napFieldKeys: Record<string, keyof typeof fields> = {
      phone: 'phone',
      address: 'address',
      city: 'city',
      state: 'state',
      zip_code: 'zipCode',
      website: 'website',
    };
    const changedNapFields: Record<string, { from: string | null; to: string | null }> = {};
    for (const column of napColumns) {
      const submitted = (fields as any)[napFieldKeys[column]];
      if (submitted === undefined) continue;
      const before = seed[0][column] == null ? null : String(seed[0][column]).trim();
      const after = submitted == null ? null : String(submitted).trim();
      if (before !== after) {
        changedNapFields[column] = { from: before, to: after };
      }
    }

    // Auto-provenance — every changed identity/category field gets an
    // 'operator_override' provenance row so the ledger (and the report's
    // provenance-derived evidence) reflects the edit. The report's
    // business_identity section resolves values from the listing, but the
    // provenance rows still carry the audit trail of who set them. Caller-
    // supplied provenanceUpdates win per field_key.
    const autoProvenance: NonNullable<typeof provenanceUpdates> = [];
    const napSubmittedValues: Record<string, string | null | undefined> = {
      phone: fields.phone,
      address: fields.address,
      city: fields.city,
      state: fields.state,
      zip_code: fields.zipCode,
      website: fields.website,
    };
    for (const column of Object.keys(changedNapFields)) {
      const v = napSubmittedValues[column];
      autoProvenance.push({
        fieldKey: column,
        value: v == null ? undefined : String(v),
        sourceName: 'operator_override',
        accessedAt: new Date(),
        confidence: 'high',
        showOnPublic: v != null && String(v).trim() !== '',
      });
    }
    if (fields.email !== undefined) {
      const before = seed[0].email == null ? null : String(seed[0].email).trim();
      const after = fields.email == null ? null : String(fields.email).trim();
      if (before !== after) {
        autoProvenance.push({
          fieldKey: 'email',
          value: after ?? undefined,
          sourceName: 'operator_override',
          accessedAt: new Date(),
          confidence: 'high',
          showOnPublic: !!after,
        });
      }
    }
    if (fields.whatsapp !== undefined) {
      const before = seed[0].whatsapp_number == null ? null : String(seed[0].whatsapp_number).trim();
      const after = fields.whatsapp == null ? null : String(fields.whatsapp).trim();
      if (before !== after) {
        autoProvenance.push({
          fieldKey: 'whatsapp',
          value: after ?? undefined,
          sourceName: 'operator_override',
          accessedAt: new Date(),
          confidence: 'high',
          showOnPublic: !!after,
        });
      }
    }
    if (fields.primaryCategory !== undefined) {
      const before = String(seed[0].primary_category ?? '').trim();
      const after = String(fields.primaryCategory ?? '').trim();
      if (before !== after) {
        autoProvenance.push({
          fieldKey: 'primary_category',
          value: after || undefined,
          sourceName: 'operator_override',
          accessedAt: new Date(),
          confidence: 'high',
          showOnPublic: !!after,
        });
      }
    }
    if (fields.secondaryCategories !== undefined) {
      const normCats = (arr: any): string[] =>
        Array.isArray(arr) ? arr.map((s: any) => String(s).trim()).filter(Boolean) : [];
      const before = normCats(seed[0].secondary_categories).map((s) => s.toLowerCase()).sort();
      const after = normCats(fields.secondaryCategories);
      const changed =
        after.length !== before.length ||
        after.some((c) => !before.includes(c.toLowerCase()));
      if (changed) {
        autoProvenance.push({
          fieldKey: 'secondary_categories',
          value: after.join(', ') || undefined,
          sourceName: 'operator_override',
          accessedAt: new Date(),
          confidence: 'high',
          showOnPublic: after.length > 0,
        });
      }
    }

    // Build dynamic UPDATE for listing
    const setClauses: string[] = ['updated_at = now()'];
    const params: any[] = [];
    if (fields.email !== undefined) {
      setClauses.push('email = $' + (params.length + 1));
      params.push(fields.email);
    }
    if (fields.snapEbtReported !== undefined) {
      setClauses.push('snap_ebt_reported = $' + (params.length + 1));
      params.push(fields.snapEbtReported);
    }
    if (fields.snapEbtAsOf !== undefined) {
      setClauses.push('snap_ebt_as_of = $' + (params.length + 1));
      params.push(fields.snapEbtAsOf);
    }
    if (fields.snapEbtSource !== undefined) {
      setClauses.push('snap_ebt_source = $' + (params.length + 1));
      params.push(fields.snapEbtSource);
    }
    if (fields.snapEbtSourceName !== undefined) {
      setClauses.push('snap_ebt_source_name = $' + (params.length + 1));
      params.push(fields.snapEbtSourceName);
    }
    if (fields.deliveryOffered !== undefined) {
      setClauses.push('delivery_offered = $' + (params.length + 1));
      params.push(fields.deliveryOffered);
    }
    if (fields.pickupOffered !== undefined) {
      setClauses.push('pickup_offered = $' + (params.length + 1));
      params.push(fields.pickupOffered);
    }
    if (fields.fulfillmentAsOf !== undefined) {
      setClauses.push('fulfillment_as_of = $' + (params.length + 1));
      params.push(fields.fulfillmentAsOf);
    }
    if (fields.fulfillmentSource !== undefined) {
      setClauses.push('fulfillment_source = $' + (params.length + 1));
      params.push(fields.fulfillmentSource);
    }
    if (fields.fulfillmentSourceName !== undefined) {
      setClauses.push('fulfillment_source_name = $' + (params.length + 1));
      params.push(fields.fulfillmentSourceName);
    }
    if (fields.attributes !== undefined) {
      setClauses.push('attributes = $' + (params.length + 1) + '::jsonb');
      params.push(JSON.stringify(fields.attributes || []));
    }
    if (fields.phone !== undefined) {
      setClauses.push('phone = $' + (params.length + 1));
      params.push(fields.phone);
    }
    if (fields.whatsapp !== undefined) {
      setClauses.push('whatsapp_number = $' + (params.length + 1));
      params.push(fields.whatsapp);
    }
    if (fields.website !== undefined) {
      setClauses.push('website = $' + (params.length + 1));
      params.push(fields.website);
    }
    if (fields.businessHours !== undefined) {
      setClauses.push('business_hours = $' + (params.length + 1) + '::jsonb');
      params.push(fields.businessHours === null ? null : JSON.stringify(fields.businessHours));
    }
    if (fields.description !== undefined) {
      if (fields.description && fields.description.length > 500) {
        throw new Error('description_too_long');
      }
      const withDisclosure = fields.description && !fields.description.endsWith(DISCLOSURE_SENTENCE)
        ? fields.description + DISCLOSURE_SENTENCE
        : fields.description;
      setClauses.push('description = $' + (params.length + 1));
      params.push(withDisclosure);
    }
    if (fields.primaryCategory !== undefined) {
      setClauses.push('primary_category = $' + (params.length + 1));
      params.push(fields.primaryCategory || null);
    }
    if (fields.secondaryCategories !== undefined) {
      setClauses.push('secondary_categories = $' + (params.length + 1) + '::text[]');
      params.push(fields.secondaryCategories || []);
    }
    if (fields.address !== undefined) {
      setClauses.push('address = $' + (params.length + 1));
      params.push(fields.address);
    }
    if (fields.city !== undefined) {
      setClauses.push('city = $' + (params.length + 1));
      params.push(fields.city);
    }
    if (fields.state !== undefined) {
      setClauses.push('state = $' + (params.length + 1));
      params.push(fields.state);
    }
    if (fields.zipCode !== undefined) {
      setClauses.push('zip_code = $' + (params.length + 1));
      params.push(fields.zipCode);
    }
    if (fields.latitude !== undefined) {
      setClauses.push('latitude = $' + (params.length + 1));
      params.push(fields.latitude);
    }
    if (fields.longitude !== undefined) {
      setClauses.push('longitude = $' + (params.length + 1));
      params.push(fields.longitude);
    }
    let renamedSlug: string | null = null;
    if (fields.slug !== undefined) {
      renamedSlug = await this.ensureUniqueSlug(fields.slug, listingId, tenantId);
      setClauses.push('slug = $' + (params.length + 1));
      params.push(renamedSlug);
    }

    params.push(listingId);
    await prisma.$executeRawUnsafe(
      `UPDATE directory_listings_list SET ${setClauses.join(', ')} WHERE id = $${params.length}`,
      ...params
    );

    // Address fields arriving without coordinates → geocode once they're
    // usable. Fill-only: a caller-supplied latitude/longitude (or an earlier
    // pin) always wins.
    if (
      fields.latitude === undefined &&
      fields.longitude === undefined &&
      (fields.address !== undefined || fields.city !== undefined ||
       fields.state !== undefined || fields.zipCode !== undefined)
    ) {
      await this.geocodeSeedListingIfMissing(listingId);
    }

    // Mirror the rename into directory_settings_list — the tenant-side slug
    // oracle (SlugSingletonService availability + the owner's directory
    // settings) reads that table, and seed creation writes the same slug to
    // both stores. Only write when the new value is free there or already
    // this tenant's — never overwrite another tenant's settings slug.
    if (renamedSlug) {
      // Dead-slug insurance (migration 375): the vacated listing slug becomes
      // an alias → tenant so its old URLs 308 deterministically; the newly
      // assigned slug drops any stale alias (slug recycling).
      await recordSlugAlias(tenantId, seed[0].slug, renamedSlug);
      await clearSlugAliasFor(renamedSlug);
      const settingsHolder = await prisma.directory_settings_list.findFirst({
        where: { slug: renamedSlug },
        select: { tenant_id: true },
      });
      if (!settingsHolder || settingsHolder.tenant_id === tenantId) {
        await prisma.directory_settings_list.updateMany({
          where: { tenant_id: tenantId },
          data: { slug: renamedSlug, updated_at: new Date() },
        });
      } else {
        logger.warn(
          `[DirectoryPresenceSeedService] Slug rename diverged from settings table (seed=${seedId} tenant=${tenantId} listing=${listingId} slug=${renamedSlug})`
        );
      }
    }

    // Owner-correction capture: when a CLAIMED seed's NAP fields change,
    // persist the diff and flag the seed. The claim itself stamped
    // nap_verified_at (owner confirmed the filed NAP); this records every
    // later correction for the funnel's owner_corrected_nap signal. The
    // report refresh that §5.1 requires runs once at the end of this method
    // for ALL seed statuses — it must read the post-update listing, city/state
    // mirror, and provenance rows, not the state mid-write.
    if (seed[0].seed_status === 'claimed' && Object.keys(changedNapFields).length > 0) {
      await prisma.$executeRaw`
        INSERT INTO directory_seed_nap_verifications (
          id, seed_id, tenant_id, source, changed_fields, owner_corrected, created_at
        ) VALUES (
          ${randomUUID()},
          ${seedId},
          ${tenantId},
          'owner_update',
          ${JSON.stringify(changedNapFields)}::jsonb,
          TRUE,
          now()
        )
      `;
      await prisma.$executeRaw`
        UPDATE directory_presence_seeds
        SET nap_owner_corrected = TRUE, nap_verified_at = COALESCE(nap_verified_at, now()), updated_at = now()
        WHERE id = ${seedId}
      `;
    }

    // Sync seed hours into the canonical business_hours_list so the public
    // business-hours and status endpoints (which read that table) reflect them.
    if (fields.businessHours && typeof fields.businessHours === 'object') {
      // Respect the listing's real zone — the saved grid may not carry a
      // timezone, so infer from the business state (submitted or stored)
      // before the Eastern last resort.
      const tz =
        fields.businessHours.timezone ||
        usStateTimezone(fields.state ?? seed[0].state) ||
        'America/New_York';
      const periods: any[] = [];
      const dayOrder = ['monday','tuesday','wednesday','thursday','friday','saturday','sunday'];
      for (const day of dayOrder) {
        const h = fields.businessHours[day];
        if (h && typeof h === 'object' && !h.closed && h.open && h.close) {
          periods.push({ day: day.toUpperCase(), open: h.open, close: h.close });
        }
      }

      await prisma.business_hours_list.upsert({
        where: { tenant_id: tenantId },
        update: { timezone: tz, periods: periods as any, updated_at: new Date() },
        create: {
          id: `${tenantId}_hours`,
          tenant_id: tenantId,
          timezone: tz,
          periods: periods as any,
          updated_at: new Date(),
        },
      });

      // Keep the legacy business profile hours in sync.
      const {
        updateBusinessProfileHours,
        syncDirectoryListingHours,
        invalidateBusinessHoursCaches,
      } = await import('../utils/business-hours-utils');
      await updateBusinessProfileHours(tenantId);
      await syncDirectoryListingHours(tenantId);
      await invalidateBusinessHoursCaches(tenantId);
    }

    // If primary category changed, also update the seed's category column so
    // the /place browse pages and seed list reflect the new category.
    if (fields.primaryCategory !== undefined) {
      await prisma.$executeRaw`
        UPDATE directory_presence_seeds SET category = ${fields.primaryCategory || null}, updated_at = now()
        WHERE id = ${seedId}
      `;
    }

    // Shelf mint for re-categorization — an operator-assigned label must
    // resolve at the mv shelf endpoint (same rationale as createSeed).
    const shelfMintLabels = [
      ...(fields.primaryCategory !== undefined ? [fields.primaryCategory] : []),
      ...(fields.secondaryCategories ?? []),
    ];
    if (shelfMintLabels.some((l) => l?.trim())) {
      try {
        const { default: categoryVocabularyService } = await import('./CategoryVocabularyService');
        for (const shelfLabel of shelfMintLabels) {
          if (shelfLabel?.trim()) {
            await categoryVocabularyService.ensurePlatformShelf(shelfLabel, ctx as any);
          }
        }
      } catch (err) {
        logger.warn('DirectoryPresenceSeedService.updateFields — shelf mint failed', undefined, {
          seedId,
          error: (err as Error).message,
        });
      }
    }

    // Keep seed city/state in sync with the listing.
    if (fields.city !== undefined || fields.state !== undefined) {
      await prisma.$executeRaw`
        UPDATE directory_presence_seeds
        SET city = ${fields.city || null}, state = ${fields.state || null}, updated_at = now()
        WHERE id = ${seedId}
      `;
    }

    // Upsert provenance rows — caller-supplied first, then the auto rows for
    // changed identity/category fields the caller didn't already cover.
    // A caller row only covers a changed field when it asserts the NEW value;
    // the form echoes the whole existing ledger back, and an untouched stale
    // row must not suppress the operator_override stamp the change earned.
    const autoValueByKey = new Map(
      autoProvenance.map((p) => [p.fieldKey, p.value == null ? null : String(p.value)]),
    );
    const callerRows = (provenanceUpdates ?? []).filter((p) => {
      const autoValue = autoValueByKey.get(p.fieldKey);
      if (autoValue === undefined) return true; // field not changed — caller row stands
      return (p.value == null ? null : String(p.value)) === autoValue;
    });
    const providedKeys = new Set(callerRows.map((p) => p.fieldKey));
    const mergedProvenance = [
      ...callerRows,
      ...autoProvenance.filter((p) => !providedKeys.has(p.fieldKey)),
    ];
    if (mergedProvenance.length > 0) {
      for (const p of mergedProvenance) {
        // operator_override and owner_claim both record WHO confirmed the
        // field value — the operator user id or the claiming customer id.
        const stampsOverride = p.sourceName === 'operator_override' || p.sourceName === 'owner_claim';
        const overrideBy = stampsOverride ? (ctx?.actorId || null) : null;
        const overrideAt = stampsOverride ? new Date() : null;
        const provenanceId = generateDirectoryFieldProvenanceId(tenantId);
        await prisma.$executeRaw`
          INSERT INTO directory_field_provenance (
            id, seed_id, tenant_id, field_key, value,
            source_name, source_url, accessed_at, confidence, show_on_public,
            override_by, override_at,
            created_at, updated_at
          ) VALUES (
            ${provenanceId},
            ${seedId},
            ${tenantId},
            ${p.fieldKey},
            ${p.value || null},
            ${p.sourceName || null},
            ${p.sourceUrl || null},
            ${p.accessedAt || null},
            ${p.confidence || 'medium'},
            ${p.showOnPublic || false},
            ${overrideBy},
            ${overrideAt},
            now(), now()
          )
          ON CONFLICT (seed_id, field_key) DO UPDATE SET
            value = EXCLUDED.value,
            source_name = EXCLUDED.source_name,
            source_url = EXCLUDED.source_url,
            accessed_at = EXCLUDED.accessed_at,
            confidence = EXCLUDED.confidence,
            show_on_public = EXCLUDED.show_on_public,
            override_by = EXCLUDED.override_by,
            override_at = EXCLUDED.override_at,
            updated_at = now()
        `;
      }
    }

    // §5.1 report trigger — a report-visible identity change re-versions the
    // report for ANY seed status, not just claimed (the minted report
    // delivered via the QR kit otherwise stays stale until a manual refresh).
    // Runs after every write above so the snapshot reads the updated listing,
    // city/state mirror, and provenance rows. Idempotent via the evidence
    // snapshot hash; best-effort — a build failure must not fail the edit,
    // and the last published version is preserved regardless (§20.4.11).
    if (autoProvenance.length > 0) {
      try {
        const { SeedIntelligenceReportService } = await import('./intelligence/SeedIntelligenceReportService.js');
        await SeedIntelligenceReportService.getInstance().refreshReport(
          seedId,
          ctx ? { region: 'us-east-1', userId: ctx.actorId, ip: ctx.ip, userAgent: ctx.userAgent } : undefined,
        );
      } catch (err: any) {
        logger.warn('DirectoryPresenceSeedService: post-update report refresh failed', undefined, {
          seedId,
          error: err?.message,
        });
      }
    }

    // Fidelity repair path: when the listing's NAP fields or hours change, the
    // stored seed_fidelity verdict is stale — recompute so a repaired seed can
    // leave 'misaligned'/'thin' and its claim CTAs come back. Non-fatal.
    if (Object.keys(changedNapFields).length > 0 || fields.businessHours !== undefined) {
      try {
        const { computeAndStoreSeedFidelity } = await import('./seed-fidelity.js');
        await computeAndStoreSeedFidelity(seedId);
      } catch (err: any) {
        logger.warn('DirectoryPresenceSeedService.updateFields: fidelity recompute failed', undefined, {
          seedId,
          error: err?.message,
        });
      }
    }

    audit({
      actor: ctx?.actorId,
      actorType: ctx?.actorType,
      action: 'directory_presence_seed.update_fields',
      payload: {
        seedId,
        tenantId,
        fields: Object.keys(fields),
        napChanged: Object.keys(changedNapFields).length > 0,
      },
    });
    logger.info('DirectoryPresenceSeedService.updateFields', undefined, {
      seedId,
      napChanged: Object.keys(changedNapFields).length > 0,
    });
  }

  /**
   * Seed verification back-fill — mirror owner-verified facts into the seed's
   * NAP ledger + provenance so the seed report reflects the same confirmation
   * the verifying surface just recorded. Shared by two callers:
   *
   *   - `MarketingCampaignService.resolveCampaignVerification` (a campaign
   *     verify back-fills its linked seed, source 'campaign_verification')
   *   - `DirectoryPresenceSeedService.resolveVerification` (the seed cockpit's
   *     own Verify record flow, source 'seed_verification')
   *
   * Confirmed vs corrected is measured against the seed's current provenance
   * — same split as the anchor path. Writes: `directory_seed_nap_verifications`
   * ledger rows, `nap_verified_at`/`nap_owner_corrected` stamps, provenance
   * upserts with evidence_state (tenant_id-gated), listing write-back for
   * corrected core fields, seed city/state + name_variants mirrors, then a
   * report refresh + fidelity recompute (§5.1; both best-effort).
   *
   * Connected-contact gate lives at the caller — 'unreachable' /
   * 'wrong_business' can produce no verified facts.
   */
  async applyVerificationBackfill(
    seedId: string,
    verified: Array<[value: string, fieldKey: string]>,
    opts: { sourceName: string; note: string | null; userId: string },
  ): Promise<void> {
    if (verified.length === 0) return;

    const seedRows = await prisma.$queryRaw<
      { tenant_id: string | null; listing_id: string | null }[]
    >`SELECT tenant_id, listing_id FROM directory_presence_seeds WHERE id = ${seedId} LIMIT 1`;
    const tenantId = seedRows[0]?.tenant_id ?? null;
    const listingId = seedRows[0]?.listing_id ?? null;
    const { sourceName, note, userId } = opts;

    const provRows = await prisma.$queryRaw<{ field_key: string; value: string }[]>`
      SELECT field_key, value FROM directory_field_provenance
      WHERE seed_id = ${seedId} AND field_key = ANY(${verified.map(([, k]) => k)})`;
    const current = new Map(provRows.map((r) => [r.field_key, String(r.value ?? '').trim()]));
    const confirmed = verified.filter(([v, k]) => current.get(k) === v);
    const corrected = verified.filter(([v, k]) => current.get(k) !== v);

    if (confirmed.length > 0) {
      await prisma.$executeRaw`
        INSERT INTO directory_seed_nap_verifications (
          id, seed_id, tenant_id, source, changed_fields, owner_corrected, created_at
        ) VALUES (
          ${randomUUID()}, ${seedId}, ${tenantId}, ${sourceName},
          ${JSON.stringify(Object.fromEntries(confirmed.map(([v, k]) => [k, { confirmed: v }])))}::jsonb,
          FALSE, now()
        )`;
    }
    if (corrected.length > 0) {
      await prisma.$executeRaw`
        INSERT INTO directory_seed_nap_verifications (
          id, seed_id, tenant_id, source, changed_fields, owner_corrected, created_at
        ) VALUES (
          ${randomUUID()}, ${seedId}, ${tenantId}, ${sourceName},
          ${JSON.stringify(
            Object.fromEntries(
              corrected.map(([v, k]) => [k, { previous: current.get(k) ?? null, corrected: v }]),
            ),
          )}::jsonb,
          TRUE, now()
        )`;
      await prisma.$executeRaw`
        UPDATE directory_presence_seeds
        SET nap_owner_corrected = TRUE, updated_at = now()
        WHERE id = ${seedId}`;
    }
    await prisma.$executeRaw`
      UPDATE directory_presence_seeds
      SET nap_verified_at = COALESCE(nap_verified_at, now()), updated_at = now()
      WHERE id = ${seedId}`;

    // Provenance requires a tenant_id (the ID generator is tenant-scoped, and
    // the anchor path skips the same write when the seed has no tenant). The
    // listing write-back needs only the listing — a tenantless seed's listing
    // is the resolved record, so verified facts still land on it.
    const generateProvenanceId = tenantId
      ? (await import('../lib/id-generator')).generateDirectoryFieldProvenanceId
      : null;
    for (const [v, k] of verified) {
      const evidenceState = current.get(k) === v ? 'owner_confirmed' : 'owner_corrected';
      if (tenantId && generateProvenanceId) {
        await prisma.$executeRaw`
          INSERT INTO directory_field_provenance (
            id, seed_id, tenant_id, field_key, value,
            source_name, accessed_at, confidence, show_on_public,
            override_by, override_at, evidence_state, notes,
            created_at, updated_at
          ) VALUES (
            ${generateProvenanceId(tenantId)},
            ${seedId}, ${tenantId}, ${k}, ${v},
            ${sourceName}, CURRENT_DATE, 'high', TRUE,
            ${userId}, now(), ${evidenceState}, ${note},
            now(), now()
          )
          ON CONFLICT (seed_id, field_key) DO UPDATE SET
            value = EXCLUDED.value,
            source_name = EXCLUDED.source_name,
            accessed_at = EXCLUDED.accessed_at,
            confidence = EXCLUDED.confidence,
            show_on_public = EXCLUDED.show_on_public,
            override_by = EXCLUDED.override_by,
            override_at = EXCLUDED.override_at,
            evidence_state = EXCLUDED.evidence_state,
            notes = EXCLUDED.notes,
            updated_at = now()`;
      }

      // Keep the public listing in step for corrected core fields —
      // same write-back the anchor path performs (§11.6).
      if (evidenceState === 'owner_corrected' && listingId) {
        const col =
          k === 'business_name' ? 'business_name'
          : k === 'address' ? 'address'
          : k === 'city' ? 'city'
          : k === 'state' ? 'state'
          : k === 'zip_code' ? 'zip_code'
          : k === 'phone' ? 'phone'
          : k === 'whatsapp' ? 'whatsapp_number'
          : k === 'website' ? 'website'
          : k === 'email' ? 'email'
          : k === 'primary_category' ? 'primary_category'
          : null;
        if (col) {
          await prisma.$executeRawUnsafe(
            `UPDATE directory_listings_list SET ${col} = $1, updated_at = now() WHERE id = $2`,
            v,
            listingId,
          );
        }
      }
    }

    // A verified address arriving is a geocode trigger — same fill-only
    // semantics as createSeed/updateFields/publishSeed. A corrected street
    // is precisely the evidence that fixes an unpinnable seed.
    if (
      listingId &&
      corrected.some(([, k]) => k === 'address' || k === 'city' || k === 'state' || k === 'zip_code')
    ) {
      await this.geocodeSeedListingIfMissing(listingId);
    }

    // Seed-row mirrors for corrected identity — the listing UPDATE above
    // moves the public card; these keep the seed's browse index (dps.city/
    // state drive /place shelves + seed list filters) and name_variants
    // ledger in step, matching the mirrors updateFields and syncFromCampaign
    // perform. city/state only mirror when the listing was writable
    // (tenantId && listingId) or when no listing exists at all (dps IS the
    // resolved record then) — otherwise the browse index would diverge from
    // the listing the report reads.
    const correctedName = corrected.find(([, k]) => k === 'business_name')?.[0];
    const correctedCity = corrected.find(([, k]) => k === 'city')?.[0];
    const correctedState = corrected.find(([, k]) => k === 'state')?.[0];
    if ((correctedCity || correctedState) && (!listingId || tenantId)) {
      await prisma.$executeRaw`
        UPDATE directory_presence_seeds
        SET city = COALESCE(${correctedCity ?? null}, city),
            state = COALESCE(${correctedState ?? null}, state),
            updated_at = now()
        WHERE id = ${seedId}`;
    }
    if (correctedName) {
      await prisma.$executeRaw`
        UPDATE directory_presence_seeds
        SET name_variants = array_prepend(
              ${correctedName},
              array_remove(COALESCE(name_variants, '{}'::text[]), ${correctedName})
            ),
            updated_at = now()
        WHERE id = ${seedId}`;
      if (tenantId) {
        await prisma.$executeRaw`
          UPDATE tenants SET name = ${correctedName}, updated_at = now() WHERE id = ${tenantId}`;
        await prisma.$executeRaw`
          UPDATE tenant_business_profiles_list
          SET business_name = ${correctedName}, updated_at = now()
          WHERE tenant_id = ${tenantId}`;
      }
    }

    // §5.1: an owner confirmation/correction is a report-version trigger.
    // Best-effort — the seed ledger write must not fail on it.
    try {
      const { SeedIntelligenceReportService } = await import('./intelligence/SeedIntelligenceReportService.js');
      await SeedIntelligenceReportService.getInstance().refreshReport(seedId);
    } catch (refreshErr) {
      logger.warn('DirectoryPresenceSeedService.applyVerificationBackfill: report refresh failed', undefined, {
        seedId,
        error: (refreshErr as Error).message,
      });
    }

    // Wedge fidelity (project-phase spec §4/§6): the verification just
    // stamped nap_verified_at / nap_owner_corrected, and those are verdict
    // inputs — evaluateSeedFidelity treats the listing NAP as authoritative
    // once the owner attested it. The stored verdict is therefore stale, and
    // a seed verified AFTER its publish-time verdict would stay 'misaligned'
    // forever, degrading every claim surface (QR kits, claim links, report
    // CTAs) to the inquiry path. Non-fatal — same precedent as
    // publish/updateFields.
    try {
      const { computeAndStoreSeedFidelity } = await import('./seed-fidelity.js');
      await computeAndStoreSeedFidelity(seedId);
    } catch (fidelityErr) {
      logger.warn('DirectoryPresenceSeedService.applyVerificationBackfill: fidelity recompute failed', undefined, {
        seedId,
        error: (fidelityErr as Error).message,
      });
    }
  }

  /**
   * Verification enrichment fan-out — the non-NAP halves of a Verify record
   * save that land on the seed's own writable paths. Shared by both callers
   * of the verify flow so a verification writes the same facts regardless of
   * which surface the operator used:
   *
   *   - `DirectoryPresenceSeedService.resolveVerification` (seed cockpit)
   *   - `MarketingCampaignService.resolveCampaignVerification` (campaign)
   *
   * Writes: verified hours → updateFields (listing business_hours +
   * business_hours_list + legacy profile sync, plus its own report refresh +
   * fidelity recompute); social/directory profile URLs →
   * directory_listings_list.same_as merge (never a replace — audit-seeded
   * URLs the modal didn't surface stay); owner contact → dps.owner_* with
   * the same contact_status upgrade rule as
   * hydrateOwnerPhoneFromGroundTruth, plus the verified_by_call /
   * verified_by_email outreach milestone for connected call/email channels.
   *
   * Caller gates on a connected outcome — 'unreachable' / 'wrong_business'
   * produce no verified facts. Returns the merged same_as list so the caller
   * can carry it into the provenance pairs passed to
   * applyVerificationBackfill.
   */
  async applyVerificationEnrichment(
    seedId: string,
    input: {
      outcome: string;
      verifiedHours?: Record<string, any> | null;
      profileUrls?: string[];
      ownerName?: string | null;
      ownerPhone?: string | null;
      ownerEmail?: string | null;
      channel?: 'call' | 'email' | 'sms' | 'visit' | 'other';
      sourceName: string;
    },
    ctx?: SeedAuditCtx,
  ): Promise<{ sameAsMerged: string | null }> {
    const seedRows = await prisma.$queryRaw<any[]>`
      SELECT dps.listing_id, dps.contact_status, dl.same_as
      FROM directory_presence_seeds dps
      LEFT JOIN directory_listings_list dl ON dl.id = dps.listing_id
      WHERE dps.id = ${seedId} LIMIT 1
    `;
    if (!seedRows[0]) throw new Error('seed_not_found');
    const listingId: string | null = seedRows[0].listing_id ?? null;
    const existingSameAs: string[] = Array.isArray(seedRows[0].same_as) ? seedRows[0].same_as : [];
    const channel = input.channel ?? 'call';

    // Hours — updateFields owns the listing write + business_hours_list
    // upsert + legacy profile sync, plus its own report refresh and
    // fidelity recompute (hours are verdict inputs too).
    if (input.verifiedHours && Object.keys(input.verifiedHours).length > 0 && listingId) {
      await this.updateFields(
        seedId,
        { businessHours: input.verifiedHours },
        [
          {
            fieldKey: 'hours',
            value: `Owner-verified (${input.outcome})`,
            sourceName: input.sourceName,
            confidence: 'high',
            showOnPublic: true,
          },
        ],
        ctx,
      );
    }

    // Social + directory profiles — the "other contact channels" the seed
    // carries as directory_listings_list.same_as (text[]). Merge, never
    // replace: audit-seeded URLs the modal didn't surface stay.
    const profileUrls = (input.profileUrls ?? []).filter((u): u is string => !!u);
    let sameAsMerged: string | null = null;
    if (profileUrls.length > 0 && listingId) {
      const merged = [...existingSameAs];
      for (const url of profileUrls) if (!merged.includes(url)) merged.push(url);
      if (merged.length !== existingSameAs.length) {
        await prisma.$executeRaw`
          UPDATE directory_listings_list
          SET same_as = ${merged}::text[], updated_at = now()
          WHERE id = ${listingId}`;
        sameAsMerged = merged.join(', ');
      }
    }

    // Owner contact — the claim-invite binding (inviteSeed reads owner_email
    // / owner_phone) and the announce channel picker. Verified-on-call wins
    // over whatever the seed was ingested with; a first landed channel
    // upgrades contact_status exactly like hydrateOwnerPhoneFromGroundTruth.
    const ownerName = input.ownerName?.trim() || null;
    const ownerPhone = input.ownerPhone?.trim() || null;
    const ownerEmail = input.ownerEmail?.trim() || null;
    const sets: string[] = ['updated_at = now()'];
    const params: any[] = [];
    if (ownerName) {
      sets.push(`owner_name = $${params.length + 1}`);
      params.push(ownerName);
    }
    if (ownerPhone) {
      sets.push(`owner_phone = $${params.length + 1}`);
      params.push(ownerPhone);
    }
    if (ownerEmail) {
      sets.push(`owner_email = $${params.length + 1}`);
      params.push(ownerEmail);
    }
    if ((ownerPhone || ownerEmail) && seedRows[0].contact_status === 'contact_unverified') {
      sets.push(`contact_status = 'contactable', contact_status_derived_at = now()`);
    }
    // A connected verification IS the verified_by_call / verified_by_email
    // outreach milestone (walk-in / sms / other channels have no verified_*
    // status, so they leave outreach_status alone).
    if (channel === 'call' || channel === 'email') {
      sets.push(`outreach_status = '${channel === 'call' ? 'verified_by_call' : 'verified_by_email'}'`);
    }
    if (sets.length > 1) {
      params.push(seedId);
      await prisma.$executeRawUnsafe(
        `UPDATE directory_presence_seeds SET ${sets.join(', ')} WHERE id = $${params.length}`,
        ...params,
      );
    }

    return { sameAsMerged };
  }

  /**
   * Resolve a record verification against an EXISTING seed — the seed-scoped
   * counterpart of `MarketingCampaignService.resolveCampaignVerification`,
   * called by the cockpit's Verify record modal (same shared modal, mode
   * 'seed'). The campaign path writes the campaign record + attributed owner
   * evidence; the seed already IS the record, so the verified facts land on
   * the seed's NAP ledger + provenance directly via applyVerificationBackfill.
   *
   * Beyond the campaign back-fill's NAP pairs, this path also carries the
   * parts the campaign keeps for itself and a seed needs on its own record:
   *
   *   - verifiedHours        → updateFields (listing business_hours +
   *                            business_hours_list upsert + legacy profile sync)
   *   - social/directory URLs → merge into directory_listings_list.same_as
   *                            (the seed's social channel list — the campaign
   *                            back-fill never touches same_as)
   *   - owner name/phone/email → dps.owner_* — the invite-token binding and the
   *                            announce channel picker read these; landing one
   *                            upgrades contact_status to 'contactable' (same
   *                            rule as hydrateOwnerPhoneFromGroundTruth)
   *   - outreach_status      → 'verified_by_call' / 'verified_by_email' for a
   *                            connected outcome on the matching channel
   *   - the call itself      → a directory_seed_outreach_touches row carrying
   *                            the outcome + receptivity in verification_results
   *
   * Connected-contact gate (§20.4): 'unreachable' / 'wrong_business' produce
   * no verified facts — the touch is logged and nothing else writes.
   */
  async resolveVerification(
    seedId: string,
    input: {
      outcome: 'operational' | 'closed' | 'closed_temporarily' | 'relocated' | 'unreachable' | 'wrong_business';
      verifiedName?: string;
      verifiedPhone?: string;
      verifiedWhatsapp?: string;
      verifiedAddress?: string;
      verifiedCity?: string;
      verifiedState?: string;
      verifiedZip?: string;
      verifiedWebsite?: string;
      verifiedEmail?: string;
      verifiedCategory?: string;
      verifiedHours?: Record<string, any>;
      verifiedSocialProfiles?: Array<{ platform: string; url: string }>;
      verifiedDirectoryProfiles?: Array<{ platform: string; url: string; [k: string]: any }>;
      verifiedOwnerName?: string;
      verifiedOwnerPhone?: string;
      verifiedOwnerEmail?: string;
      ownerReceptivity?: 'interested' | 'neutral' | 'defensive' | 'no_answer';
      callNotes?: string;
      reason?: string;
      channel?: 'call' | 'email' | 'sms' | 'visit' | 'other';
      /** Variant A announce-by-call — this contact also told the owner the
       *  listing is live; writes the announce_delivered marker (idempotent). */
      announced?: boolean;
      /** C3 — the desk-picked pain fact asked on this contact. */
      painOutcome?: 'not_asked' | 'confirmed' | 'disputed';
      /** Fact identity for the C3 result (field = signal code / 'desk_fact'). */
      painFactField?: string;
      painFactValue?: string;
      /** C4 — follow-up permission granted/denied on the contact. */
      followUpPermission?: 'not_asked' | 'yes' | 'no';
    },
    ctx?: SeedAuditCtx,
  ): Promise<void> {
    const seedRows = await prisma.$queryRaw<any[]>`
      SELECT tenant_id FROM directory_presence_seeds WHERE id = ${seedId} LIMIT 1
    `;
    if (!seedRows[0]) throw new Error('seed_not_found');
    const tenantId: string | null = seedRows[0].tenant_id ?? null;

    const channel = input.channel ?? 'call';
    const connected = !['unreachable', 'wrong_business'].includes(input.outcome);
    const userId = ctx?.actorId ?? 'system';
    const sourceName = 'seed_verification';
    const note = `Seed verification — outcome: ${input.outcome}${
      input.reason ? `; reason: ${input.reason}` : ''
    }${input.callNotes ? `; ${input.callNotes}` : ''}`;

    if (connected) {
      // A pasted full address ("2605 Independence Ave, Kansas City, MO 64124")
      // must not land whole as the street while city/state land separately —
      // same split the campaign write boundary performs. Suite/unit stays on
      // the street line; explicit verifiedCity/State/Zip still win.
      const rawAddress = input.verifiedAddress?.trim() || '';
      const parsed = rawAddress ? addressParser.parseComponents(rawAddress) : null;
      const addressValue = rawAddress
        ? [parsed?.address_line1?.trim() || rawAddress, parsed?.address_line2?.trim()]
            .filter(Boolean)
            .join(', ')
        : undefined;
      const verifiedCity = input.verifiedCity?.trim() || parsed?.city?.trim() || undefined;
      const verifiedState = input.verifiedState?.trim() || parsed?.state?.trim() || undefined;
      const verifiedZip = input.verifiedZip?.trim() || parsed?.postal_code?.trim() || undefined;

      // Hours, same_as merge, and owner contact — the non-NAP fan-out shared
      // with the campaign-scoped verify path.
      const { sameAsMerged } = await this.applyVerificationEnrichment(
        seedId,
        {
          outcome: input.outcome,
          verifiedHours: input.verifiedHours,
          profileUrls: [
            ...(input.verifiedSocialProfiles ?? []).map((p) => p.url?.trim()),
            ...(input.verifiedDirectoryProfiles ?? []).map((p) => p.url?.trim()),
          ].filter((u): u is string => !!u),
          ownerName: input.verifiedOwnerName,
          ownerPhone: input.verifiedOwnerPhone,
          ownerEmail: input.verifiedOwnerEmail,
          channel,
          sourceName,
        },
        ctx,
      );

      const verified: Array<[string, string]> = (
        [
          [input.verifiedName, 'business_name'],
          [addressValue, 'address'],
          [verifiedCity, 'city'],
          [verifiedState, 'state'],
          [verifiedZip, 'zip_code'],
          [input.verifiedPhone, 'phone'],
          [input.verifiedWhatsapp, 'whatsapp'],
          [input.verifiedWebsite, 'website'],
          [input.verifiedEmail, 'email'],
          [input.verifiedCategory, 'primary_category'],
          [sameAsMerged ?? undefined, 'same_as'],
        ] as Array<[string | undefined, string]>
      )
        .filter(([v]) => v?.trim())
        .map(([v, k]) => [v!.trim(), k]);

      await this.applyVerificationBackfill(seedId, verified, { sourceName, note, userId });
    }

    // Cascade capture on the same contact (spec §2.0 Variant A — the
    // announce-by-call carries C1+C2+C3+C4 in one record): the C3/C4 results
    // ride this touch's verification_results next to the record_verification
    // outcome, and the C2 announce marker lands as its own announce_delivered
    // touch via markDelivered. Connected outcomes only — no announce or pain
    // result on unreachable / wrong_business.
    const cascadeResults: Array<Record<string, any>> = [];
    if (connected) {
      const factFields =
        input.painFactField || input.painFactValue
          ? {
              field: input.painFactField || 'desk_fact',
              value: input.painFactValue || undefined,
            }
          : {};
      if (input.painOutcome === 'confirmed') {
        cascadeResults.push({ type: 'pain_confirmed', ...factFields });
      } else if (input.painOutcome === 'disputed') {
        cascadeResults.push({ type: 'fact_disputed', ...(input.painFactField ? factFields : { field: 'desk_fact' }) });
      }
      if (input.followUpPermission === 'yes') {
        cascadeResults.push({ type: 'follow_up_requested' });
      } else if (input.followUpPermission === 'no') {
        cascadeResults.push({ type: 'other', field: 'follow_up_permission', value: 'no' });
      }
    }

    // The verification contact itself is a touch — logged on every outcome so
    // 'unreachable' still lands in the cadence ledger. The structured outcome
    // rides metadata.verification_results, the same carrier the manual-anchor
    // contact path uses for corrected facts.
    await this.addOutreachTouch(
      seedId,
      {
        channel,
        outcome:
          input.outcome === 'unreachable'
            ? 'no_answer'
            : input.outcome === 'wrong_business'
              ? 'bad_number'
              : 'connected',
        notes: note,
        metadata: {
          verification_results: [
            {
              kind: 'record_verification',
              outcome: input.outcome,
              owner_receptivity: input.ownerReceptivity ?? null,
            },
            ...cascadeResults,
          ],
        },
      },
      ctx,
    );

    // C2 — the contact also announced the listing (Variant A). markDelivered
    // is idempotent, so a repeat Verify record can't double-stamp it.
    if (connected && input.announced) {
      try {
        const { default: announceService } = await import('./SeedAnnounceService.js');
        await announceService.markDelivered(
          seedId,
          {
            channel,
            notes: 'Announced on the verification contact (Verify record).',
          },
          ctx,
        );
      } catch (err) {
        logger.warn('resolveVerification: announce marker failed (non-fatal)', undefined, {
          seedId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    audit({
      actor: ctx?.actorId,
      actorType: ctx?.actorType,
      action: 'directory_presence_seed.resolve_verification',
      payload: { seedId, tenantId, outcome: input.outcome, channel },
    });
    logger.info('DirectoryPresenceSeedService.resolveVerification', undefined, {
      seedId,
      outcome: input.outcome,
      channel,
    });
  }

  /**
   * Directly set a seed's status. Operators use this to correct a misclassified
   * seed (e.g. flip a published seed to suppressed, or reset an invited seed
   * back to published after revoking its token).
   *
   * Allowed transitions: any -> any of {draft, published, invited, claimed, suppressed}.
   * Setting status to 'claimed' is allowed but does NOT consume tokens or flip
   * org_standing_mode — that only happens via DirectoryClaimService.acceptClaim.
   */
  async updateStatus(seedId: string, newStatus: string, ctx?: SeedAuditCtx): Promise<void> {
    const allowed = ['draft', 'published', 'invited', 'claimed', 'suppressed'];
    if (!allowed.includes(newStatus)) {
      throw new Error('invalid_status');
    }

    // 'published' is a publish, not a bare status write — it flips the
    // listing row public, stamps published_at, syncs directory_settings, and
    // passes the §4.8 readiness gate. Delegating prevents the inconsistent
    // status='published' + is_published=false state a raw write produces.
    if (newStatus === 'published') {
      await this.publishSeed(seedId, ctx);
      return;
    }

    const seed = await prisma.$queryRaw<any[]>`
      SELECT tenant_id, listing_id, status FROM directory_presence_seeds WHERE id = ${seedId} LIMIT 1
    `;
    if (!seed[0]) throw new Error('seed_not_found');

    const prevStatus = seed[0].status;

    await prisma.$executeRaw`
      UPDATE directory_presence_seeds
      SET status = ${newStatus}, updated_at = now()
      WHERE id = ${seedId}
    `;

    // Seed status is the listing's visibility contract — the same coupling
    // the tenant directory unpublish endpoint enforces (settings + listing
    // flag in lockstep). draft/suppressed take the listing off the direct
    // URL too, not just the dps.status-gated browse reads. invited/claimed
    // stay bookkeeping-only — the invite/accept flows manage the flag.
    if (newStatus === 'draft' || newStatus === 'suppressed') {
      if (seed[0].listing_id) {
        await prisma.$executeRaw`
          UPDATE directory_listings_list
          SET is_published = false, updated_at = now()
          WHERE id = ${seed[0].listing_id}
        `;
      }
      if (seed[0].tenant_id) {
        await prisma.$executeRaw`
          UPDATE directory_settings_list
          SET is_published = false, updated_at = now()
          WHERE tenant_id = ${seed[0].tenant_id}
        `;
      }
    }

    if (newStatus === 'suppressed') {
      // Suppressed is terminal — retire any live queue rows pointing at the
      // seed so they don't linger in queue lists/counts or block re-queueing
      // the same business through the addToQueue dedup.
      await prisma.$executeRaw`
        UPDATE mkt_prospect_queue
        SET status = 'dismissed',
            dismissed_reason = 'seed_suppressed',
            processed_at = COALESCE(processed_at, now()),
            updated_at = now()
        WHERE seed_id = ${seedId}
          AND status <> 'dismissed'
      `;
      // … and it's not a chain location either — detach the membership
      // (same contract deleteSeed enforces).
      const { default: DirectoryChainService } = await import('./DirectoryChainService.js');
      await DirectoryChainService.removeMembers([seedId]);
    }

    // draft/suppressed flipped the listing private — restamp the national
    // coverage fact layer (debounced).
    if (newStatus === 'draft' || newStatus === 'suppressed') {
      import('./LocationMarketEnrichmentService.js')
        .then((m) => m.default.requestNationalCoverageRefresh())
        .catch(() => undefined);
    }
    audit({
      actor: ctx?.actorId,
      actorType: ctx?.actorType,
      action: 'directory_presence_seed.update_status',
      payload: { seedId, tenantId: seed[0].tenant_id, prevStatus, newStatus },
    });
    logger.info('DirectoryPresenceSeedService.updateStatus', undefined, {
      seedId,
      prevStatus,
      newStatus,
    });
  }

  /**
   * Operator "community pick" toggle (migration 451) — the rare manual
   * assertion that a seed is community-sourced even though it didn't arrive
   * through the suggestion mint (the canonical case: a suggestion-minted
   * seed loses a dedupe resolve and the pick belongs on the survivor).
   * Public surfaces read it through the community_suggested projection —
   * seed_batch stays untouched so campaign attribution is preserved.
   */
  async setCommunityPick(seedId: string, enabled: boolean, ctx?: SeedAuditCtx): Promise<void> {
    const rows = await prisma.$queryRaw<{ tenant_id: string | null }[]>`
      UPDATE directory_presence_seeds
      SET community_pick = ${enabled}, updated_at = now()
      WHERE id = ${seedId}
      RETURNING tenant_id
    `;
    if (!rows[0]) throw new Error('seed_not_found');

    audit({
      actor: ctx?.actorId,
      actorType: ctx?.actorType,
      action: 'directory_presence_seed.community_pick_set',
      payload: { seedId, tenantId: rows[0].tenant_id, communityPick: enabled },
    });
    logger.info('DirectoryPresenceSeedService.setCommunityPick', undefined, {
      seedId,
      communityPick: enabled,
    });
  }

  /**
   * Operator decision on an owner-proposed category (migration 274).
   *
   * Owners can type category labels that aren't in the platform/vocab set at
   * claim time; those are held on owner_proposed_categories with status
   * 'pending' (abuse gate — nothing flows to the listing or the vocab until
   * an operator accepts). On 'accepted' the label is registered into
   * mkt_service_categories_list (same vocab the category-identification act
   * flow writes) and minted onto the listing — primary_category when the
   * proposal role is 'primary', otherwise appended to secondary_categories
   * (deduped, capped at 9 like the selector). On 'rejected' only the
   * proposal status changes.
   */
  async decideProposedCategory(
    seedId: string,
    label: string,
    decision: 'accepted' | 'rejected',
    ctx?: SeedAuditCtx,
  ): Promise<{ label: string; role: string; status: string }> {
    const seed = await prisma.$queryRaw<any[]>`
      SELECT id, tenant_id, listing_id, owner_proposed_categories
      FROM directory_presence_seeds WHERE id = ${seedId} LIMIT 1
    `;
    if (!seed[0]) throw new Error('seed_not_found');

    const proposals: any[] = Array.isArray(seed[0].owner_proposed_categories)
      ? [...seed[0].owner_proposed_categories]
      : [];
    const target = label.trim().toLowerCase();
    const idx = proposals.findIndex(
      (p) => String(p?.label ?? '').trim().toLowerCase() === target && p?.status === 'pending',
    );
    if (idx === -1) throw new Error('proposal_not_found');

    const proposal = proposals[idx];
    proposals[idx] = {
      ...proposal,
      status: decision,
      decided_at: new Date().toISOString(),
      decided_by: ctx?.actorId ?? null,
    };

    await prisma.$executeRaw`
      UPDATE directory_presence_seeds
      SET owner_proposed_categories = ${JSON.stringify(proposals)}::jsonb, updated_at = now()
      WHERE id = ${seedId}
    `;

    // When the last pending proposal is decided, resolve the Requests-Hub
    // ticket so the operator inbox reflects the work is done.
    if (!proposals.some((p) => p?.status === 'pending')) {
      try {
        await prisma.$executeRaw`
          UPDATE crm_support_tickets
          SET status = 'resolved', resolved_at = now(), updated_at = now()
          WHERE project_id = ${PLATFORM_CRM_PROJECT_ID}
            AND inquiry_id = ${seedId}
            AND category = 'directory_claim'
            AND title LIKE 'Owner-proposed categories%'
            AND status IN ('open', 'in_progress', 'waiting')
        `;
      } catch (err) {
        logger.error('DirectoryPresenceSeedService.decideProposedCategory — ticket resolve failed', undefined, {
          error: (err as Error).message,
        });
      }
    }

    if (decision === 'accepted') {
      const acceptedLabel = String(proposal.label).trim().slice(0, 100);

      // Register into the service-category vocab so the accepted label
      // becomes a known category everywhere (same registration the
      // category-identification act flow performs).
      const { default: serviceCategoryService } = await import('./MarketingServiceCategoryService');
      const vocabValue =
        acceptedLabel.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || acceptedLabel;
      await serviceCategoryService.upsertCategory(
        { value: vocabValue, label: acceptedLabel, isActive: true },
        ctx as any,
      );

      const { default: categoryVocabularyService } = await import('./CategoryVocabularyService');
      await categoryVocabularyService.ensurePlatformShelf(acceptedLabel, ctx as any);

      const listingRows = await prisma.$queryRaw<any[]>`
        SELECT primary_category, secondary_categories
        FROM directory_listings_list WHERE id = ${seed[0].listing_id} LIMIT 1
      `;
      const listing = listingRows[0] || {};
      const currentSecondary: string[] = Array.isArray(listing.secondary_categories)
        ? listing.secondary_categories
        : [];

      const fields: { primaryCategory?: string | null; secondaryCategories?: string[] } = {};
      const provenanceUpdates: Array<{
        fieldKey: string; value?: string; sourceName?: string;
        accessedAt?: Date; confidence?: 'high' | 'medium' | 'low'; showOnPublic?: boolean;
      }> = [];

      if (proposal.role === 'primary') {
        fields.primaryCategory = acceptedLabel;
        provenanceUpdates.push({
          fieldKey: 'primary_category', value: acceptedLabel, sourceName: 'owner_claim',
          accessedAt: new Date(), confidence: 'high', showOnPublic: true,
        });
      } else {
        const exists = currentSecondary.some(
          (s) => String(s).trim().toLowerCase() === acceptedLabel.toLowerCase(),
        );
        if (!exists && currentSecondary.length < 9) {
          fields.secondaryCategories = [...currentSecondary, acceptedLabel];
          provenanceUpdates.push({
            fieldKey: 'secondary_categories', value: fields.secondaryCategories.join(', '),
            sourceName: 'owner_claim', accessedAt: new Date(), confidence: 'high', showOnPublic: true,
          });
        }
      }

      if (provenanceUpdates.length > 0) {
        await this.updateFields(seedId, fields, provenanceUpdates, ctx);
      }

      // Keep the tenant's directory settings row in sync with the listing.
      await prisma.$executeRaw`
        INSERT INTO directory_settings_list (
          id, tenant_id, is_published, primary_category, secondary_categories, updated_at
        ) VALUES (
          ${seed[0].tenant_id}, ${seed[0].tenant_id}, false,
          ${fields.primaryCategory !== undefined ? fields.primaryCategory : listing.primary_category ?? null},
          ${(fields.secondaryCategories ?? currentSecondary)}::text[], now()
        )
        ON CONFLICT (id) DO UPDATE SET
          primary_category = EXCLUDED.primary_category,
          secondary_categories = EXCLUDED.secondary_categories,
          updated_at = now()
      `;
    }

    audit({
      actor: ctx?.actorId,
      actorType: ctx?.actorType,
      action: 'directory_presence_seed.proposed_category_decision',
      payload: {
        seedId,
        tenantId: seed[0].tenant_id,
        label: proposal.label,
        role: proposal.role,
        decision,
      },
    });
    logger.info('DirectoryPresenceSeedService.decideProposedCategory', undefined, {
      seedId,
      label: proposal.label,
      decision,
    });

    return { label: proposal.label, role: proposal.role, status: decision };
  }

  /**
   * Revoke a claim token. Marks the token as consumed (preserving audit trail)
   * with consumed_by = 'platform:revoked'. If the seed was in 'invited' status
   * and no other active tokens remain, flips the seed back to 'published' so
   * the operator doesn't have to manually reset the status.
   */
  async revokeToken(seedId: string, tokenId: string, ctx?: SeedAuditCtx): Promise<void> {
    const token = await prisma.$queryRaw<any[]>`
      SELECT id, seed_id, consumed_at
      FROM directory_claim_tokens
      WHERE id = ${tokenId} AND seed_id = ${seedId}
      LIMIT 1
    `;
    if (!token[0]) throw new Error('token_not_found');
    if (token[0].consumed_at) throw new Error('token_already_consumed');

    const revokedBy = ctx?.actorId ? `platform:revoked:${ctx.actorId}` : 'platform:revoked';

    await prisma.$executeRaw`
      UPDATE directory_claim_tokens
      SET consumed_at = now(), consumed_by = ${revokedBy}
      WHERE id = ${tokenId}
    `;

    // If the seed is 'invited' and no other active tokens remain, flip back to 'published'.
    const seed = await prisma.$queryRaw<any[]>`
      SELECT status FROM directory_presence_seeds WHERE id = ${seedId} LIMIT 1
    `;
    if (seed[0]?.status === 'invited') {
      const active = await prisma.$queryRaw<any[]>`
        SELECT 1 FROM directory_claim_tokens
        WHERE seed_id = ${seedId} AND consumed_at IS NULL
        LIMIT 1
      `;
      if (!active[0]) {
        await prisma.$executeRaw`
          UPDATE directory_presence_seeds
          SET status = 'published', updated_at = now()
          WHERE id = ${seedId}
        `;
      }
    }

    audit({
      actor: ctx?.actorId,
      actorType: ctx?.actorType,
      action: 'directory_presence_seed.revoke_token',
      payload: { seedId, tokenId, revokedBy },
    });
    logger.info('DirectoryPresenceSeedService.revokeToken', undefined, { seedId, tokenId });
  }

  /**
   * Permanently delete a seed and its tenant. Seeds are backed by a real
   * tenant row (org_standing_mode = 'directory_seed'), so deletion follows
   * the tenant-delete pattern: tear down seed-scoped children, the listing,
   * tenant-scoped rows, then the tenant itself.
   *
   * Refuses to delete a seed whose status is 'claimed' — a claimed seed has
   * been promoted to a real customer relationship and deleting it would
   * destroy customer data. Suppress or re-create unclaimed seeds instead.
   *
   * Returns { deleted: true } on success, or { deleted: false, reason } when
   * the seed is missing or claimed.
   */
  async deleteSeed(
    seedId: string,
    ctx?: SeedAuditCtx,
  ): Promise<{ deleted: boolean; reason?: string }> {
    const seed = await prisma.$queryRaw<any[]>`
      SELECT tenant_id, listing_id, status FROM directory_presence_seeds WHERE id = ${seedId} LIMIT 1
    `;
    if (!seed[0]) return { deleted: false, reason: 'seed_not_found' };
    if (seed[0].status === 'claimed') return { deleted: false, reason: 'seed_already_claimed' };

    const tenantId = seed[0].tenant_id;
    const listingId = seed[0].listing_id;

    // Detach any custom domains from Vercel before the tenant row cascades
    // them (sprint plan 1.6/D11 — orphan attachments would keep routing to a
    // gone tenant). Best-effort: a Vercel-side failure must not block delete.
    try {
      const { customDomainService } = await import('./CustomDomainService');
      await customDomainService.detachAllForTenant(tenantId);
    } catch (detachError) {
      logger.warn('[DirectoryPresenceSeed] custom-domain detach failed during seed delete (continuing)', undefined, {
        error: { name: (detachError as any)?.name || 'Error', message: (detachError as any)?.message || String(detachError) },
        tenantId,
      });
    }

    // One transaction: a failed step must not leave the seed deleted while its
    // listing/tenant survive (the 2026-10-29 500s left orphaned seed tenants).
    // Two FKs are NO ACTION and must be cleared explicitly before the seed row:
    //   - mkt_prospect_dedup_verdicts.merge_into (a dedupe keeper)
    //   - directory_chain_group_members.seed_id (a chain member)
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        UPDATE directory_presence_suggestions SET seed_id = NULL, updated_at = now()
        WHERE seed_id = ${seedId}
      `;

      await tx.$executeRaw`
        DELETE FROM mkt_prospect_dedup_verdicts
        WHERE merge_into = ${seedId}
           OR seed_ids && ARRAY[${seedId}]::varchar[]
      `;
      await tx.$executeRaw`DELETE FROM directory_chain_group_members WHERE seed_id = ${seedId}`;

      // Seed-scoped children (cascades exist on most, but delete explicitly for
      // safety — mirrors the DemoTenantService tenant-delete pattern).
      await tx.$executeRaw`DELETE FROM directory_claim_tokens WHERE seed_id = ${seedId}`;
      await tx.$executeRaw`DELETE FROM directory_enrichment_tokens WHERE seed_id = ${seedId}`;
      await tx.$executeRaw`DELETE FROM directory_field_provenance WHERE seed_id = ${seedId}`;
      await tx.$executeRaw`DELETE FROM directory_seed_campaign_links WHERE seed_id = ${seedId}`;
      // claim_requests cascade from seed (fk_dcr_seed) and from tokens
      // (fk_dcr_token); deleting the tokens above already cascades their
      // claim_requests, but delete explicitly in case a request references a
      // already-consumed token that was not removed.
      await tx.$executeRaw`DELETE FROM directory_claim_requests WHERE seed_id = ${seedId}`;

      // Proving-ground stamp cleanup: any queue entry seeded from this seed
      // returns to unseeded so it can be promoted again — the cockpit's
      // promote panel keys on mkt_prospect_queue.seed_id.
      await tx.$executeRaw`
        UPDATE mkt_prospect_queue SET seed_id = NULL, updated_at = now()
        WHERE seed_id = ${seedId}
      `;

      // The seed row itself.
      await tx.$executeRaw`DELETE FROM directory_presence_seeds WHERE id = ${seedId}`;

      // The listing — directory_listings_list has no tenant FK cascade in the
      // schema, so delete it directly. Cascades directory_photos.
      await tx.$executeRaw`DELETE FROM directory_listings_list WHERE id = ${listingId}`;

      // Tenant-scoped rows (most cascade from tenants, but explicit for safety).
      await tx.$executeRaw`DELETE FROM directory_settings_list WHERE tenant_id = ${tenantId}`;
      await tx.$executeRaw`DELETE FROM tenant_business_profiles_list WHERE tenant_id = ${tenantId}`;
      await tx.$executeRaw`DELETE FROM business_hours_list WHERE tenant_id = ${tenantId}`;
      await tx.$executeRaw`DELETE FROM business_hours_special_list WHERE tenant_id = ${tenantId}`;
      await tx.$executeRaw`DELETE FROM user_tenants WHERE tenant_id = ${tenantId}`;

      // Finally, the tenant row. Cascades any remaining tenant-scoped tables.
      await tx.$executeRaw`DELETE FROM tenants WHERE id = ${tenantId}`;
    }, { timeout: 30000 });

    // Post-commit side effect — the ticket resolution is not part of the DB
    // transaction and must not roll the delete back if it fails.
    await this.resolveIntakeTickets(seedId);
    // The listing row is gone — restamp the national coverage fact layer.
    import('./LocationMarketEnrichmentService.js')
      .then((m) => m.default.requestNationalCoverageRefresh())
      .catch(() => undefined);

    audit({
      actor: ctx?.actorId,
      actorType: ctx?.actorType,
      action: 'directory_presence_seed.delete',
      payload: { seedId, tenantId, listingId },
    });
    logger.info('DirectoryPresenceSeedService.deleteSeed', undefined, {
      seedId,
      tenantId,
      listingId,
    });

    return { deleted: true };
  }

  // ============================
  // Batch operations (Sprint 4)
  // ============================

  /**
   * Create seeds from multiple prospect queue entries in batch.
   * Each prospect is converted to a seed independently — one failure
   * doesn't block others. All seeds get the same seed_batch identifier.
   */
  /**
   * Prospect → suggested-owner match. A swept queue entry is born
   * email-null even when the platform already knows the owner — from a
   * pending suggestion the owner volunteered for the same business, or a
   * same-named sibling seed already carrying the contact. Resolve it at
   * creation so chain detection and the claim invite see the signal from
   * birth. Normalized-name match within the same state; a cross-source
   * disagreement resolves to no attach (the operator attaches manually
   * via PATCH /outreach).
   */
  private async resolveOwnerContactForProspect(entry: {
    business_name?: string | null;
    title?: string | null;
    state?: string | null;
    category?: string | null;
  }): Promise<{ ownerEmail: string | null; ownerSource: 'suggestion' | 'chain_sibling' | null }> {
    const businessName = (entry.business_name || entry.title || '').trim();
    const state = (entry.state || '').trim().toUpperCase();
    const norm = businessName.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (norm.length < 3 || !state) return { ownerEmail: null, ownerSource: null };

    const empty = { ownerEmail: null, ownerSource: null };

    // Volunteered owner — a pending suggestion for the same business
    // whose submitter consented to contact. The email lands as
    // owner_email without owner_contact_consent: consent was scoped to
    // the suggested listing, not this one.
    try {
      const rows = await prisma.$queryRaw<{ submitter_email: string | null }[]>`
        SELECT submitter_email FROM directory_presence_suggestions
        WHERE status IN ('submitted', 'under_review')
          AND contact_consent = true
          AND submitter_email IS NOT NULL
          AND upper(state) = ${state}
          AND regexp_replace(lower(business_name), '[^a-z0-9]', '', 'g') = ${norm}
      `;
      const emails = new Set(rows.map((r) => (r.submitter_email || '').trim().toLowerCase()).filter(Boolean));
      if (emails.size === 1) return { ownerEmail: [...emails][0], ownerSource: 'suggestion' };
      if (emails.size > 1) return empty;
    } catch {
      return empty;
    }

    // Chain sibling — an existing seed with the same normalized name +
    // category in-state already carrying a consistent owner_email.
    if (entry.category) {
      try {
        const rows = await prisma.$queryRaw<{ owner_email: string | null }[]>`
          SELECT dps.owner_email
          FROM directory_presence_seeds dps
          JOIN directory_listings_list dl ON dl.id = dps.listing_id
          WHERE dps.status IS DISTINCT FROM 'suppressed'
            AND dps.owner_email IS NOT NULL
            AND upper(dps.state) = ${state}
            AND lower(dps.category) = lower(${entry.category})
            AND regexp_replace(lower(dl.business_name), '[^a-z0-9]', '', 'g') = ${norm}
        `;
        const emails = new Set(rows.map((r) => (r.owner_email || '').trim().toLowerCase()).filter(Boolean));
        if (emails.size === 1) return { ownerEmail: [...emails][0], ownerSource: 'chain_sibling' };
      } catch {
        return empty;
      }
    }
    return empty;
  }

  async createSeedsFromBatch(
    queueEntryIds: string[],
    seedBatch: string,
    ctx?: SeedAuditCtx,
  ): Promise<{
    created: string[];
    skipped: Array<{ queueEntryId: string; reason: string }>;
    failed: Array<{ queueEntryId: string; error: string }>;
  }> {
    const created: string[] = [];
    const skipped: Array<{ queueEntryId: string; reason: string }> = [];
    const failed: Array<{ queueEntryId: string; error: string }> = [];

    // Load queue entries
    const entries = await prisma.$queryRaw<any[]>`
      SELECT * FROM mkt_prospect_queue WHERE id = ANY(${queueEntryIds}::text[])
    `;

    for (const entry of entries) {
      try {
        // Check if a seed already exists for this business (by tenant_id or listing)
        const existing = await prisma.$queryRaw<any[]>`
          SELECT id FROM directory_presence_seeds
          WHERE city = ${entry.city} AND category = ${entry.category}
          AND EXISTS (
            SELECT 1 FROM directory_listings_list dl
            WHERE dl.id = directory_presence_seeds.listing_id
            AND LOWER(dl.business_name) = LOWER(${entry.business_name || entry.title})
          )
          LIMIT 1
        `;

        if (existing[0]) {
          skipped.push({ queueEntryId: entry.id, reason: 'duplicate_seed' });
          continue;
        }

        const snapshot = entry.business_snapshot || {};
        // Migration 296 — opening hours captured on the verification call
        // (snapshot.hours / verified_nap.hours) or observed on a cited
        // discovery source (snapshot.hours emitted by the scan).
        const seedBusinessHours = snapshot.hours || snapshot.verified_nap?.hours || undefined;
        const primaryCategory = entry.category || 'Unknown Category';
        // Suggested shelf labels the scan emitted (snapshot.secondary_
        // categories) — the listing's secondary_categories, minus the
        // resolved primary.
        const seedSecondaryCategories = this.toSnapshotSecondaryCategories(snapshot, primaryCategory);
        // Sourced attribute chips observed on the scan's snapshot — same
        // carry-over as hours/secondary shelves. Seeds are born with chips +
        // provenance instead of waiting for the cleanup backfill.
        const seedSourcedAttributes = this.toSnapshotAttributes(snapshot);
        // Profile URLs captured on the call / emitted by the scan — the
        // queue lane's sameAs carry-over. Two sources merge: snapshot
        // social/directory profiles (verification captures, scan emissions)
        // and the queue entry's own discovery_provenance URLs — the scan
        // records where each business was found, which is exactly what
        // sameAs asserts.
        const snapshotSameAs = this.toSnapshotSameAs(snapshot);
        const scanSameAs = discoveryProvenanceSameAsUrls(entry.discovery_provenance);
        const seedSameAs = [...new Set([...scanSameAs, ...snapshotSameAs])];
        const resolvedOwner = await this.resolveOwnerContactForProspect(entry);
        const seedInput: CreateSeedInput = {
          businessName: entry.business_name || entry.title || 'Unknown Business',
          address: snapshot.address || 'Address not available',
          city: entry.city || 'Unknown City',
          state: entry.state || snapshot.state || 'IN',
          zipCode: snapshot.zip_code || null,
          phone: snapshot.phone || null,
          website: snapshot.website || null,
          primaryCategory,
          secondaryCategories: seedSecondaryCategories.length > 0 ? seedSecondaryCategories : undefined,
          latitude: snapshot.latitude || null,
          longitude: snapshot.longitude || null,
          snapEbtReported: snapshot.snap_ebt_reported || false,
          snapEbtAsOf: snapshot.snap_ebt_as_of || null,
          snapEbtSource: snapshot.snap_ebt_source || null,
          snapEbtSourceName: snapshot.snap_ebt_source_name || null,
          ownerEmail: resolvedOwner.ownerEmail || undefined,
          seedBatch,
          identityConfidence: (entry.identity_confidence as 'high' | 'medium') || 'medium',
          categoryFit: (entry.category_fit as 'verified' | 'probable') || 'probable',
          notes: entry.note || null,
          // Analyst-written public description from the discovery scan —
          // rides business_snapshot.description so batch-born seeds carry
          // default listing copy instead of NULL. createSeed normalizes it
          // (trims + appends the disclosure sentence when absent).
          description: (snapshot.description as string) || undefined,
          businessHours: seedBusinessHours,
          attributes: seedSourcedAttributes.length > 0 ? seedSourcedAttributes : undefined,
          sameAs: seedSameAs.length > 0 ? seedSameAs : undefined,
          provenance: [
            ...this.toSeedProvenance(entry.discovery_provenance),
            ...this.toHoursProvenance(seedBusinessHours, snapshot, entry.discovery_provenance),
            ...this.toSecondaryCategoriesProvenance(seedSecondaryCategories),
            ...this.toAttributesProvenance(seedSourcedAttributes),
            ...this.toSameAsProvenance(
              seedSameAs,
              snapshotSameAs.length > 0 ? 'prospect_queue' : 'discovery_scan',
            ),
            // The scan-written description earns its own provenance row —
            // without one the templated-descriptions worklist reads a live
            // narrative as 'no provenance' template copy.
            ...(typeof snapshot.description === 'string' && snapshot.description.trim()
              ? [{
                  fieldKey: 'description',
                  value: String(snapshot.description).trim(),
                  sourceName: 'discovery_scan',
                  confidence: 'medium' as const,
                  showOnPublic: true,
                }]
              : []),
          ],
        };

        const result = await this.createSeed(seedInput, ctx);
        if (resolvedOwner.ownerEmail) {
          audit({
            actor: ctx?.actorId,
            actorType: ctx?.actorType as 'customer' | 'integration' | 'system' | 'user',
            action: 'directory_presence_seed.owner_contact_inferred',
            payload: { seedId: result.id, queueEntryId: entry.id, source: resolvedOwner.ownerSource },
          });
        }

        // Link seed to seek batch if the queue entry has one
        if (entry.seek_batch_id) {
          await prisma.$executeRaw`
            UPDATE directory_presence_seeds
            SET seek_batch_id = ${entry.seek_batch_id}, updated_at = now()
            WHERE id = ${result.id}
          `;
        }

        // Update queue entry status + seed stamp — the promote panel keys
        // on seed_id; an unstamped seed leaves the prospect promotable.
        await prisma.$executeRaw`
          UPDATE mkt_prospect_queue
          SET status = 'campaign_created', seed_id = ${result.id}, processed_at = now(), updated_at = now()
          WHERE id = ${entry.id}
        `;

        created.push(result.id);
      } catch (err) {
        failed.push({ queueEntryId: entry.id, error: (err as Error).message });
        logger.error('DirectoryPresenceSeedService.createSeedsFromBatch — entry failed', undefined, {
          queueEntryId: entry.id, error: (err as Error).message,
        });
      }
    }

    // Handle entries that weren't found
    const foundIds = new Set(entries.map((e) => e.id));
    for (const id of queueEntryIds) {
      if (!foundIds.has(id)) {
        failed.push({ queueEntryId: id, error: 'queue_entry_not_found' });
      }
    }

    audit({
      actor: ctx?.actorId,
      actorType: ctx?.actorType,
      action: 'directory_presence_seed.batch_create',
      payload: { seedBatch, created: created.length, skipped: skipped.length, failed: failed.length },
    });

    logger.info('DirectoryPresenceSeedService.createSeedsFromBatch', undefined, {
      seedBatch, created: created.length, skipped: skipped.length, failed: failed.length,
    });

    return { created, skipped, failed };
  }

  /**
   * Create seeds for proving-ground queue entries (Migration 262, spec §4.4).
   *
   * Sibling of createSeedsFromBatch with different lifecycle semantics: for
   * the proving ground, seeding is the *start* of outreach, not graduation.
   * Per entry it: creates + publishes the seed, links it to the entry's
   * source (intelligence) campaign via directory_seed_campaign_links so the
   * tree-filtered funnel sees it, mints a claim token (QR kits resolve
   * through directory_claim_tokens), and stamps mkt_prospect_queue.seed_id —
   * leaving status = 'queued' so the prospect stays on the worklist.
   *
   * Idempotent: entries with seed_id already set are skipped
   * ('already_seeded'), and the same-business duplicate check from
   * createSeedsFromBatch applies.
   */
  async createSeedsForProvingGround(
    queueEntryIds: string[],
    seedBatch: string,
    ctx?: SeedAuditCtx,
    opts?: { publish?: boolean },
  ): Promise<{
    created: Array<{ queueEntryId: string; seedId: string; claimToken: string | null }>;
    skipped: Array<{ queueEntryId: string; reason: string }>;
    failed: Array<{ queueEntryId: string; error: string }>;
  }> {
    const created: Array<{ queueEntryId: string; seedId: string; claimToken: string | null }> = [];
    const skipped: Array<{ queueEntryId: string; reason: string }> = [];
    const failed: Array<{ queueEntryId: string; error: string }> = [];

    const entries = await prisma.$queryRaw<any[]>`
      SELECT * FROM mkt_prospect_queue WHERE id = ANY(${queueEntryIds}::text[])
    `;

    for (const entry of entries) {
      try {
        if (entry.seed_id) {
          // Campaign-first ordering heal — the entry may carry a processed
          // campaign that graduated before the seed was minted and so never
          // got its seed link / seek→seed graduation. Converge it here so
          // a re-run of promote repairs the campaign instead of no-oping.
          await this.ensureProcessedCampaignSeedLink(entry, entry.seed_id, ctx);
          skipped.push({ queueEntryId: entry.id, reason: 'already_seeded' });
          continue;
        }

        // Campaign-side births (createFromCampaign / linkCampaign) leave
        // queue.seed_id unstamped — an entry whose processed campaign
        // already links a live seed is already seeded regardless of the
        // stamp. Heal the column so the promote panel stops offering it.
        if (entry.processed_campaign_id) {
          const linkedSeed = await prisma.$queryRaw<any[]>`
            SELECT dscl.seed_id
            FROM directory_seed_campaign_links dscl
            JOIN directory_presence_seeds dps ON dps.id = dscl.seed_id
            WHERE dscl.campaign_id = ${entry.processed_campaign_id}
              AND dps.status IS DISTINCT FROM 'suppressed'
            LIMIT 1
          `;
          if (linkedSeed[0]) {
            await prisma.$executeRaw`
              UPDATE mkt_prospect_queue
              SET seed_id = ${linkedSeed[0].seed_id}, updated_at = now()
              WHERE id = ${entry.id}
            `;
            // The link exists but the campaign may still sit at seek
            // (linked before the preflight graduation ran) — converge it.
            await this.ensureProcessedCampaignSeedLink(entry, linkedSeed[0].seed_id, ctx);
            skipped.push({ queueEntryId: entry.id, reason: 'already_seeded' });
            continue;
          }
        }

        // Same-business duplicate guard (mirrors createSeedsFromBatch).
        const existing = await prisma.$queryRaw<any[]>`
          SELECT id FROM directory_presence_seeds
          WHERE city = ${entry.city} AND category = ${entry.category}
          AND EXISTS (
            SELECT 1 FROM directory_listings_list dl
            WHERE dl.id = directory_presence_seeds.listing_id
            AND LOWER(dl.business_name) = LOWER(${entry.business_name || entry.title})
          )
          LIMIT 1
        `;
        if (existing[0]) {
          skipped.push({ queueEntryId: entry.id, reason: 'duplicate_seed' });
          continue;
        }

        const snapshot = entry.business_snapshot || {};
        // Migration 296 — opening hours captured on the verification call
        // (snapshot.hours / verified_nap.hours) or observed on a cited
        // discovery source (snapshot.hours emitted by the scan).
        const seedBusinessHours = snapshot.hours || snapshot.verified_nap?.hours || undefined;
        const primaryCategory = entry.category || 'Unknown Category';
        // Suggested shelf labels the scan emitted (snapshot.secondary_
        // categories) — same snapshot handoff as createSeedsFromBatch.
        const seedSecondaryCategories = this.toSnapshotSecondaryCategories(snapshot, primaryCategory);
        // Sourced attribute chips — same snapshot handoff as
        // createSeedsFromBatch (born with chips + provenance, not deferred
        // to the cleanup backfill).
        const seedSourcedAttributes = this.toSnapshotAttributes(snapshot);
        // Profile URLs — same two-source merge as createSeedsFromBatch
        // (snapshot profiles + the entry's discovery_provenance URLs).
        const snapshotSameAs = this.toSnapshotSameAs(snapshot);
        const scanSameAs = discoveryProvenanceSameAsUrls(entry.discovery_provenance);
        const seedSameAs = [...new Set([...scanSameAs, ...snapshotSameAs])];
        const resolvedOwner = await this.resolveOwnerContactForProspect(entry);
        const seedInput: CreateSeedInput = {
          businessName: entry.business_name || entry.title || 'Unknown Business',
          address: snapshot.address || 'Address not available',
          city: entry.city || 'Unknown City',
          state: entry.state || snapshot.state || 'IN',
          zipCode: snapshot.zip_code || null,
          phone: snapshot.phone || null,
          website: snapshot.website || null,
          primaryCategory,
          secondaryCategories: seedSecondaryCategories.length > 0 ? seedSecondaryCategories : undefined,
          latitude: snapshot.latitude || null,
          longitude: snapshot.longitude || null,
          snapEbtReported: snapshot.snap_ebt_reported || false,
          snapEbtAsOf: snapshot.snap_ebt_as_of || null,
          snapEbtSource: snapshot.snap_ebt_source || null,
          snapEbtSourceName: snapshot.snap_ebt_source_name || null,
          ownerEmail: resolvedOwner.ownerEmail || undefined,
          seedBatch,
          identityConfidence: (entry.identity_confidence as 'high' | 'medium') || 'medium',
          categoryFit: (entry.category_fit as 'verified' | 'probable') || 'probable',
          notes: entry.note || null,
          // Analyst-written public description from the discovery scan —
          // same snapshot handoff as createSeedsFromBatch.
          description: (snapshot.description as string) || undefined,
          businessHours: seedBusinessHours,
          attributes: seedSourcedAttributes.length > 0 ? seedSourcedAttributes : undefined,
          sameAs: seedSameAs.length > 0 ? seedSameAs : undefined,
          provenance: [
            ...this.toSeedProvenance(entry.discovery_provenance),
            ...this.toHoursProvenance(seedBusinessHours, snapshot, entry.discovery_provenance),
            ...this.toSecondaryCategoriesProvenance(seedSecondaryCategories),
            ...this.toAttributesProvenance(seedSourcedAttributes),
            ...this.toSameAsProvenance(
              seedSameAs,
              snapshotSameAs.length > 0 ? 'prospect_queue' : 'discovery_scan',
            ),
            // Same description provenance row as createSeedsFromBatch —
            // scan-written copy must not read as 'no provenance' template
            // text on the templated-descriptions worklist.
            ...(typeof snapshot.description === 'string' && snapshot.description.trim()
              ? [{
                  fieldKey: 'description',
                  value: String(snapshot.description).trim(),
                  sourceName: 'discovery_scan',
                  confidence: 'medium' as const,
                  showOnPublic: true,
                }]
              : []),
          ],
        };

        const result = await this.createSeed(seedInput, ctx);
        if (resolvedOwner.ownerEmail) {
          audit({
            actor: ctx?.actorId,
            actorType: ctx?.actorType as 'customer' | 'integration' | 'system' | 'user',
            action: 'directory_presence_seed.owner_contact_inferred',
            payload: { seedId: result.id, queueEntryId: entry.id, source: resolvedOwner.ownerSource },
          });
        }

        // Persist lineage back onto the queue row. The entry was read FROM the
        // queue, but nothing stamped the seed id on it — so a draft born
        // without a campaign link had no joinable parent at all. This keeps
        // the lineage recoverable even when the link writes below fail.
        try {
          await prisma.$executeRaw`
            UPDATE mkt_prospect_queue
               SET seed_id = ${result.id}, updated_at = now()
             WHERE id = ${entry.id} AND seed_id IS NULL
          `;
        } catch (lineageErr) {
          logger.warn('createSeedsForProvingGround: queue lineage stamp failed (non-fatal)', undefined, {
            queueEntryId: entry.id,
            seedId: result.id,
            error: lineageErr instanceof Error ? lineageErr.message : String(lineageErr),
          });
        }

        // Draft-first promote (spec PLATFORM_GBP_GOOGLE_ADS_SPEC §4.8): PG
        // seeds park as 'draft' for QA + enrichment; publishing is the
        // separate full-push step (bulk publish), not implicit on promote.
        if (opts?.publish === true) {
          try {
            await this.publishSeed(result.id, ctx);
          } catch (err) {
            if (String((err as Error).message).startsWith('seed_not_publishable:')) {
              // Keep the seed draft — the claim token still resolves as a
              // private preview, so outreach is not blocked by the gate.
              logger.warn('createSeedsForProvingGround: seed left draft — not publishable', undefined, {
                seedId: result.id,
                error: (err as Error).message,
              });
            } else {
              throw err;
            }
          }
        }

        // Link to the entry's source (intelligence) campaign so the funnel's
        // directory_seed_campaign_links join sees the seed for tree-filtered
        // cohorts (spec §4.4/§6).
        if (entry.source_campaign_id) {
          await DirectorySeedCampaignLinkService.linkCampaign(
            result.id, entry.source_campaign_id, 'primary', ctx,
          );
        }

        // Migration 282 (queue-list PG initiation): entries grouped directly
        // into a proving ground carry proving_ground_id — link the seed to
        // the PG too so campaignIds=[pgId] cohorts see it. 'sibling' role
        // when the discovery source already holds the primary link; the
        // funnel's COUNT(DISTINCT dps.id) keeps dual-linked seeds from
        // double-counting inside one cohort. Non-fatal — the seed is already
        // live; a link failure shouldn't fail the entry.
        if (entry.proving_ground_id) {
          try {
            await DirectorySeedCampaignLinkService.linkCampaign(
              result.id, entry.proving_ground_id,
              entry.source_campaign_id ? 'sibling' : 'primary', ctx,
            );
          } catch (linkErr) {
            logger.warn('createSeedsForProvingGround: PG seed link failed (non-fatal)', undefined, {
              queueEntryId: entry.id, seedId: result.id,
              error: linkErr instanceof Error ? linkErr.message : String(linkErr),
            });
          }
        }

        // Mint the claim token — QR kits resolve through
        // directory_claim_tokens (spec §3 row: ClaimInviteQrKitService).
        let claimToken: string | null = null;
        try {
          const invite = await this.inviteSeed(result.id, 90, ctx);
          claimToken = invite.token;
        } catch (err) {
          logger.warn('createSeedsForProvingGround: claim token mint failed', undefined, {
            queueEntryId: entry.id, seedId: result.id,
            error: err instanceof Error ? err.message : String(err),
          });
        }

        // Four-Act cascade (migration 348): every published seed gets an
        // announce marker. Campaign-linked entries reuse the trigger (which
        // writes the campaign log + seed marker); campaign-less entries use
        // the seed touch ledger directly. The mint above stays at publish
        // (Q3/Q20 reversed) — the trigger will see the active token.
        try {
          if (entry.source_campaign_id) {
            await SeedOutreachTriggerService.getInstance().onSeedCreated({
              campaignId: entry.source_campaign_id,
              seedId: result.id,
              ctx,
            });
          } else {
            const { default: announceService } = await import('./SeedAnnounceService.js');
            await announceService.scheduleForSeed(result.id, ctx);
          }
        } catch (err) {
          logger.warn('createSeedsForProvingGround: announce scheduling failed (non-fatal)', undefined, {
            queueEntryId: entry.id,
            seedId: result.id,
            error: err instanceof Error ? err.message : String(err),
          });
        }

        if (entry.seek_batch_id) {
          await prisma.$executeRaw`
            UPDATE directory_presence_seeds
            SET seek_batch_id = ${entry.seek_batch_id}, updated_at = now()
            WHERE id = ${result.id}
          `;
        }

        // Stamp the keystone linkage; leave status='queued' — the prospect
        // remains on the outreach worklist until claim or campaign creation.
        await prisma.$executeRaw`
          UPDATE mkt_prospect_queue
          SET seed_id = ${result.id}, updated_at = now()
          WHERE id = ${entry.id}
        `;

        // Campaign-first ordering: the entry's business campaign may have
        // graduated BEFORE this preflight mint ran — the promote-time heal
        // in createCampaignFromQueue only sees seeds that already existed.
        // Link + graduate it here or the campaign never learns about its
        // seed ("Push draft seed" against an already-live listing).
        await this.ensureProcessedCampaignSeedLink(entry, result.id, ctx);

        created.push({ queueEntryId: entry.id, seedId: result.id, claimToken });
      } catch (err) {
        failed.push({ queueEntryId: entry.id, error: (err as Error).message });
        logger.error('createSeedsForProvingGround — entry failed', undefined, {
          queueEntryId: entry.id, error: (err as Error).message,
        });
      }
    }

    const foundIds = new Set(entries.map((e) => e.id));
    for (const id of queueEntryIds) {
      if (!foundIds.has(id)) {
        failed.push({ queueEntryId: id, error: 'queue_entry_not_found' });
      }
    }

    audit({
      actor: ctx?.actorId,
      actorType: ctx?.actorType,
      action: 'directory_presence_seed.proving_ground_seed',
      payload: { seedBatch, created: created.length, skipped: skipped.length, failed: failed.length },
    });

    logger.info('DirectoryPresenceSeedService.createSeedsForProvingGround', undefined, {
      seedBatch, created: created.length, skipped: skipped.length, failed: failed.length,
    });

    return { created, skipped, failed };
  }

  /**
   * Campaign-first ordering heal: a queue entry can graduate to its
   * business campaign BEFORE the preflight seeds it (the promote-time
   * link in createCampaignFromQueue only runs when queue.seed_id was
   * already stamped). Ensure the processed campaign carries a 'sibling'
   * link to the seed — 'primary' stays with the producing scan campaign —
   * then run the same seek→seed graduation the promote path performs.
   * Without this the campaign never learns about its seed ("Push draft
   * seed" against an already-live listing).
   *
   * Idempotent + non-fatal: an existing link row is left alone
   * (linkCampaign's upsert would demote 'primary' to 'sibling'), the
   * graduation is stage-guarded, and the seed-not-found / campaign-not-
   * found throws are swallowed — only a verified link state advances
   * the campaign.
   */
  private async ensureProcessedCampaignSeedLink(
    entry: { id: string; processed_campaign_id: string | null },
    seedId: string,
    ctx?: SeedAuditCtx,
  ): Promise<void> {
    if (!entry.processed_campaign_id) return;

    let linked = false;
    try {
      const existing = await prisma.$queryRaw<any[]>`
        SELECT link_role FROM directory_seed_campaign_links
        WHERE seed_id = ${seedId} AND campaign_id = ${entry.processed_campaign_id}
        LIMIT 1
      `;
      if (!existing[0]) {
        await DirectorySeedCampaignLinkService.linkCampaign(
          seedId, entry.processed_campaign_id, 'sibling', ctx,
        );
      }
      linked = true;
    } catch (err) {
      logger.warn('createSeedsForProvingGround: processed-campaign seed link failed (non-fatal)', undefined, {
        queueEntryId: entry.id,
        seedId,
        campaignId: entry.processed_campaign_id,
        error: err instanceof Error ? err.message : String(err),
      });
    }
    if (!linked) return;

    try {
      // Dynamic import mirrors createFromCampaign — avoids a module-load
      // circular dependency with MarketingCampaignService.
      const { default: MarketingCampaignService } = await import('./MarketingCampaignService.js');
      const requestCtx: RequestCtx = {
        region: 'us-east-1',
        userId: ctx?.actorId,
        ip: ctx?.ip,
        userAgent: ctx?.userAgent,
      };
      await MarketingCampaignService.graduateCampaignForPreflightSeed(
        entry.processed_campaign_id, seedId, requestCtx,
      );
    } catch (err) {
      logger.warn('createSeedsForProvingGround: processed-campaign graduation failed (non-fatal)', undefined, {
        queueEntryId: entry.id,
        seedId,
        campaignId: entry.processed_campaign_id,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  /**
   * Queue convergence (mirrors deriveBusinessCampaign's back-stamp in
   * MarketingCampaignService): a queued prospect whose seed just spawned a
   * business campaign has graduated through a non-queue path — stamp
   * processed_campaign_id + status='campaign_created' or the queue keeps
   * offering Create/Verify for a prospect that already has its campaign.
   * Non-fatal: the read-time heal in MarketingProspectQueueService.list
   * converges the same drift on the next fetch.
   */
  private async stampQueueGraduation(seedId: string, campaignId: string): Promise<void> {
    try {
      const stamped = await prisma.$executeRaw`
        UPDATE mkt_prospect_queue
        SET status = 'campaign_created',
            processed_campaign_id = ${campaignId},
            processed_at = now(),
            updated_at = now()
        WHERE seed_id = ${seedId}
          AND processed_campaign_id IS NULL
          AND status NOT IN ('campaign_created', 'dismissed')
      `;
      if (stamped > 0) {
        logger.info('stampQueueGraduation: converged queue rows', undefined, {
          seedId, campaignId, stamped,
        });
      }
    } catch (err) {
      logger.warn('stampQueueGraduation failed (non-fatal)', undefined, {
        seedId, campaignId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  /**
   * Publish multiple seeds in batch.
   */
  async publishBatch(
    seedIds: string[],
    ctx?: SeedAuditCtx,
  ): Promise<{
    published: string[];
    skipped: Array<{ seedId: string; reason: string }>;
    failed: Array<{ seedId: string; error: string }>;
  }> {
    const published: string[] = [];
    const skipped: Array<{ seedId: string; reason: string }> = [];
    const failed: Array<{ seedId: string; error: string }> = [];

    for (const seedId of seedIds) {
      try {
        // Check current status
        const seedRows = await prisma.$queryRaw<any[]>`
          SELECT status FROM directory_presence_seeds WHERE id = ${seedId} LIMIT 1
        `;
        if (!seedRows[0]) {
          failed.push({ seedId, error: 'seed_not_found' });
          continue;
        }
        if (seedRows[0].status === 'published') {
          skipped.push({ seedId, reason: 'already_published' });
          continue;
        }
        if (seedRows[0].status === 'claimed') {
          skipped.push({ seedId, reason: 'already_claimed' });
          continue;
        }

        await this.publishSeed(seedId, ctx);
        published.push(seedId);

        // Four-Act cascade (migration 348): batch-published seeds still get
        // the announce marker so the queue is complete. The announce copy is
        // operator-composed (batch stays outside the trigger path).
        try {
          const { default: announceService } = await import('./SeedAnnounceService.js');
          await announceService.scheduleForSeed(seedId, ctx);
        } catch (err) {
          logger.warn('publishBatch: announce scheduling failed (non-fatal)', undefined, {
            seedId,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      } catch (err) {
        failed.push({ seedId, error: (err as Error).message });
      }
    }

    audit({
      actor: ctx?.actorId,
      actorType: ctx?.actorType,
      action: 'directory_presence_seed.batch_publish',
      payload: { published: published.length, skipped: skipped.length, failed: failed.length },
    });

    return { published, skipped, failed };
  }

  /**
   * Invite (mint claim tokens) for multiple seeds in batch.
   */
  async inviteBatch(
    seedIds: string[],
    expiresInDays: number = 90,
    ctx?: SeedAuditCtx,
  ): Promise<{
    invited: Array<{ seedId: string; token: string }>;
    skipped: Array<{ seedId: string; reason: string }>;
    failed: Array<{ seedId: string; error: string }>;
  }> {
    const invited: Array<{ seedId: string; token: string }> = [];
    const skipped: Array<{ seedId: string; reason: string }> = [];
    const failed: Array<{ seedId: string; error: string }> = [];

    for (const seedId of seedIds) {
      try {
        const result = await this.inviteSeed(seedId, expiresInDays, ctx);
        invited.push({ seedId, token: result.token });
      } catch (err) {
        const msg = (err as Error).message;
        if (msg === 'seed_already_claimed') {
          skipped.push({ seedId, reason: 'already_claimed' });
        } else {
          failed.push({ seedId, error: msg });
        }
      }
    }

    audit({
      actor: ctx?.actorId,
      actorType: ctx?.actorType,
      action: 'directory_presence_seed.batch_invite',
      payload: { invited: invited.length, skipped: skipped.length, failed: failed.length },
    });

    return { invited, skipped, failed };
  }

  // ============================
  // Enrichment tokens (Sprint 3)
  // ============================

  /**
   * The token is sent to the business owner via email/SMS so they can
   * self-serve enrich their listing without creating an account.
   *
   * 90-day expiry. Multi-use (single_use = false) so the owner can submit
   * multiple times as they gather photos/info.
   */
  async generateEnrichmentToken(
    seedId: string,
    ctx?: SeedAuditCtx,
  ): Promise<{ tokenId: string; token: string; expiresAt: Date } | { error: string }> {
    const seedRows = await prisma.$queryRaw<any[]>`
      SELECT tenant_id FROM directory_presence_seeds WHERE id = ${seedId} LIMIT 1
    `;
    if (!seedRows[0]) {
      return { error: 'seed_not_found' };
    }
    const tenantId = seedRows[0].tenant_id;
    const tokenId = generateDirectoryEnrichmentTokenId(tenantId);
    const token = generateDirectoryEnrichmentTokenString();
    const expiresAt = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000); // 90 days

    await prisma.$executeRaw`
      INSERT INTO directory_enrichment_tokens (id, seed_id, tenant_id, token, expires_at, single_use, created_at)
      VALUES (${tokenId}, ${seedId}, ${tenantId}, ${token}, ${expiresAt}, false, now())
    `;

    // Update seed outreach status to enrichment_sent
    await prisma.$executeRaw`
      UPDATE directory_presence_seeds
      SET outreach_status = 'enrichment_sent', updated_at = now()
      WHERE id = ${seedId}
    `;

    audit({
      actor: ctx?.actorId,
      actorType: ctx?.actorType,
      action: 'directory_presence_seed.generate_enrichment_token',
      payload: { seedId, tenantId, tokenId },
    });

    logger.info('DirectoryPresenceSeedService.generateEnrichmentToken', undefined, {
      seedId,
      tenantId,
      tokenId,
    });

    return { tokenId, token, expiresAt };
  }

  /**
   * Resolve an enrichment token to its seed context + intake definition.
   * Public, no auth — the token itself is the gate.
   */
  async resolveEnrichmentToken(
    token: string,
  ): Promise<{
    seedId: string;
    tenantId: string;
    slug: string;
    businessName: string;
    category: string;
    city: string;
    state: string;
    isExpired: boolean;
    verificationRequired: boolean;
    submissionReviewRequired: boolean;
    boundEmail: string | null;
    boundPhone: string | null;
  } | null> {
    const rows = await prisma.$queryRaw<any[]>`
      SELECT
        det.id AS token_id,
        det.seed_id,
        det.tenant_id,
        det.expires_at,
        det.consumed_at,
        det.verification_required,
        det.submission_review_required,
        det.bound_email,
        det.bound_phone,
        dps.category,
        dps.city,
        dps.state,
        dl.slug,
        dl.business_name
      FROM directory_enrichment_tokens det
      JOIN directory_presence_seeds dps ON dps.id = det.seed_id
      JOIN directory_listings_list dl ON dl.id = dps.listing_id
      WHERE det.token = ${token}
      LIMIT 1
    `;
    if (!rows[0]) return null;
    const r = rows[0];
    const now = new Date();
    const expiresAt = new Date(r.expires_at);
    return {
      seedId: r.seed_id,
      tenantId: r.tenant_id,
      slug: r.slug,
      businessName: r.business_name,
      category: r.category,
      city: r.city,
      state: r.state,
      isExpired: now > expiresAt,
      verificationRequired: !!r.verification_required,
      submissionReviewRequired: !!r.submission_review_required,
      boundEmail: r.bound_email || null,
      boundPhone: r.bound_phone || null,
    };
  }

  // ============================
  // Outreach status (Sprint 3)
  // ============================

  /**
   * Update the outreach status and optionally log an outreach attempt.
   * Also captures owner contact info if provided.
   */
  async updateOutreachStatus(
    seedId: string,
    input: {
      status: string;
      notes?: string | null;
      ownerName?: string | null;
      ownerEmail?: string | null;
      ownerPhone?: string | null;
    },
    ctx?: SeedAuditCtx,
  ): Promise<{ success: boolean; error?: string }> {
    const validStatuses = [
      'unverified',
      'outreach_attempted',
      'verified_by_call',
      'verified_by_email',
      'enrichment_sent',
      'enrichment_pending_review',
      'enriched',
    ];
    if (!validStatuses.includes(input.status)) {
      return { success: false, error: 'invalid_status' };
    }

    const seedRows = await prisma.$queryRaw<any[]>`
      SELECT 1 FROM directory_presence_seeds WHERE id = ${seedId} LIMIT 1
    `;
    if (!seedRows[0]) {
      return { success: false, error: 'seed_not_found' };
    }

    // Build dynamic update for outreach columns
    const sets: string[] = [`outreach_status = $1`, `updated_at = now()`];
    const params: any[] = [input.status];
    let paramIdx = 2;

    if (input.notes !== undefined) {
      sets.push(`outreach_notes = $${paramIdx++}`);
      params.push(input.notes);
    }
    if (input.ownerName !== undefined) {
      sets.push(`owner_name = $${paramIdx++}`);
      params.push(input.ownerName);
    }
    if (input.ownerEmail !== undefined) {
      sets.push(`owner_email = $${paramIdx++}`);
      params.push(input.ownerEmail);
    }
    if (input.ownerPhone !== undefined) {
      sets.push(`owner_phone = $${paramIdx++}`);
      params.push(input.ownerPhone);
    }

    params.push(seedId);
    const seedParamIdx = paramIdx++;

    await prisma.$executeRawUnsafe(
      `UPDATE directory_presence_seeds SET ${sets.join(', ')} WHERE id = $${seedParamIdx}`,
      ...params,
    );

    audit({
      actor: ctx?.actorId,
      actorType: ctx?.actorType,
      action: 'directory_presence_seed.update_outreach',
      payload: { seedId, status: input.status },
    });

    logger.info('DirectoryPresenceSeedService.updateOutreachStatus', undefined, {
      seedId,
      status: input.status,
    });

    return { success: true };
  }

  /**
   * Update the seed's outreach_state (courtesy-window state machine).
   * This is separate from outreach_status (verification/enrichment lifecycle).
   * See sprint plan §3.2 for the state machine and §7.2 for this method.
   */
  async setOutreachState(
    seedId: string,
    state: string,
    ctx?: SeedAuditCtx,
  ): Promise<void> {
    await prisma.$executeRaw`
      UPDATE directory_presence_seeds
      SET outreach_state = ${state},
          outreach_state_entered_at = now(),
          outreach_scheduled_at = CASE WHEN ${state} = 'outreach_scheduled' THEN now() ELSE outreach_scheduled_at END,
          updated_at = now()
      WHERE id = ${seedId}
    `;

    audit({
      actor: ctx?.actorId,
      actorType: ctx?.actorType,
      action: 'directory_presence_seed.outreach_state_change',
      payload: { seedId, state },
    });

    logger.info('DirectoryPresenceSeedService.setOutreachState', undefined, {
      seedId,
      state,
    });
  }

  /**
   * Create, publish, and link a directory presence seed from the latest
   * business_analysis audit on a marketing campaign. Reuses createSeed,
   * publishSeed, and DirectorySeedCampaignLinkService for the campaign bond.
   *
   * Idempotent: if a primary seed link already exists for this campaign,
   * returns the existing seed without creating a new one.
   */
  async createFromCampaign(
    campaignId: string,
    opts: { publish?: boolean; lane?: 'guarded' | 'manual' } = {},
    ctx?: SeedAuditCtx,
  ): Promise<{ seedId: string; listingId: string; tenantId: string; slug: string; publicUrl: string; created: boolean; seoEnriched: boolean; published: boolean }> {
    const campaign = await (prisma as any).mkt_campaigns_list.findUnique({
      where: { id: campaignId },
    });
    if (!campaign) throw new Error('campaign_not_found');

    // One seed per prospect: sibling campaigns share a business_prospect_id,
    // but only the PRIMARY sibling graduates to a seed — a second seed would
    // duplicate the same business's listing and split the claim surface. The
    // secondary sibling's shelf coverage rides the primary's seed via
    // secondary_categories (cat-id Promote expansion), and the sibling itself
    // can still attach to the primary's seed with link_role='sibling'.
    if (campaign.business_prospect_id && campaign.is_primary_sibling === false) {
      const siblingErr: any = new Error('non_primary_sibling');
      try {
        // Resolve the primary so the route/UI can point the operator at the
        // campaign that owns the prospect's seed.
        const { BusinessProspectService } = await import('./BusinessProspectService.js');
        const primary = await BusinessProspectService.getInstance().getPrimarySibling(
          campaign.business_prospect_id,
        );
        siblingErr.primaryCampaignId = primary?.id ?? null;
        siblingErr.primaryCampaignDisplayId = primary?.display_id ?? null;
      } catch {
        // Resolution failure must not mask the gate itself.
      }
      throw siblingErr;
    }

    const auditCandidates = await (prisma as any).mkt_audits_list.findMany({
      where: { campaign_id: campaignId, platform: 'business_analysis' },
      orderBy: { created_at: 'desc' },
      take: 10,
    });
    // Skip queue-promotion placeholder audits — they carry signals/attributes
    // only and must not satisfy the "latest business_analysis audit" lookup.
    const audit = (Array.isArray(auditCandidates) ? auditCandidates : []).find(
      (a: any) => !isStubBusinessAnalysisAudit(a),
    ) ?? null;
    // The newest stub (discovery_scan / queue promotion) — the partial lane's
    // fallback blob. Its summary + audit_metadata.source ride the seed's notes
    // and provenance so a discovery-qualified seed still cites the evidence
    // lane that produced it.
    const stubAudit = audit
      ? null
      : (Array.isArray(auditCandidates) ? auditCandidates : []).find(
          (a: any) => isStubBusinessAnalysisAudit(a),
        ) ?? null;

    // The campaign's discovery context — the partial lane's verdict inputs
    // (identity_confidence / category_fit) for seed confidence + fit stamps.
    // Re-validated at read, same cheap defense as the packet.
    const discoveryContext = validateDiscoveryContext(campaign.discovery_context);
    const dc: DiscoveryContext = discoveryContext ?? {};

    // Two-lane qualification (mirrors triage's partial/full verdict): the
    // partial lane can seed from discovery evidence without a real audit.
    // The guarded gate below arbitrates the Identity tab's Push; the manual
    // lane is discovery-aware too — a campaign carrying a discovery context
    // is a partial-lane prospect, not an empty record. Only a campaign with
    // NEITHER a real audit NOR discovery evidence keeps the audit
    // requirement.
    if (!audit && opts.lane !== 'guarded' && !discoveryContext) {
      throw new Error('business_analysis_audit_not_found');
    }

    const d = ((audit ?? stubAudit)?.audit_data ?? {}) as any;
    const meta = d.audit_metadata ?? {};
    const dataQuality = d.data_quality ?? {};

    if (meta.identity_status === 'mismatched') {
      throw new Error('identity_mismatch');
    }

    // Guarded lane (spec §6): the Identity tab's Push evaluates the seed gate
    // server-side. In the partial lane (no real audit) this is also the
    // testimony check — the packet must have qualified on discovery evidence.
    // The raw capability stays open for the manual lane ("Add to place
    // listing", testing/back channels) — those deliberately bypass the gate.
    // This is the enforcement point; without it the block is advisory (UI-only).
    if (opts.lane === 'guarded') {
      const { default: IdentityPacketService } = await import('./IdentityPacketService');
      const packet = await IdentityPacketService.buildForCampaign(campaignId);
      if (!packet.score.pushRecommended) {
        const gateError: any = new Error('gate_blocked');
        gateError.gate = packet.score.gate;
        gateError.vetoes = packet.score.vetoes;
        throw gateError;
      }
    }

    // Canonical NAP — one resolution contract (lib/canonical-nap). Strict lane:
    // no market-scope fallback — a guessed city must not satisfy the gate.
    const resolvedNap = resolveCampaignNap(campaign, d);
    const businessName = resolvedNap.name;
    const address = resolvedNap.address;
    const city = resolvedNap.city;
    const state = resolvedNap.state;
    const zipCode = resolvedNap.zip;
    const phone = resolvedNap.phone;
    const websiteUrl = resolvedNap.website;
    const email = resolvedNap.email;

    if (!businessName || !address || !city || !state) {
      throw new Error('incomplete_nap');
    }

    // Idempotency — SHELF-AWARE. A seed is a child of the campaign, and the
    // child relationship is per shelf filing: when the campaign's primary
    // category moved since seeding (cat-id Promote swap), the prior seed
    // keeps its old filing and this call births the SUCCESSOR seed for the
    // new shelf — the caller then suppresses the old child so exactly one
    // seed per campaign is visible/claimable. Only a live linked seed whose
    // listing is ALREADY filed under the current primary short-circuits the
    // create; suppressed children don't count (they're off every public
    // surface — a suppressed covering seed must not silently block rebirth).
    const campaignPrimaryLower = (campaign.category ?? '').trim().toLowerCase();
    const existing = await prisma.$queryRaw<any[]>`
      SELECT dscl.seed_id, dps.listing_id, dps.tenant_id, dl.slug, dl.is_published,
             dl.primary_category
      FROM directory_seed_campaign_links dscl
      JOIN directory_presence_seeds dps ON dps.id = dscl.seed_id
      JOIN directory_listings_list dl ON dl.id = dps.listing_id
      WHERE dscl.campaign_id = ${campaignId} AND dscl.link_role = 'primary'
        AND dps.status IS DISTINCT FROM 'suppressed'
    `;
    const covering = existing.find(
      (r) => (r.primary_category ?? '').trim().toLowerCase() === campaignPrimaryLower,
    );
    if (covering) {
      return {
        seedId: covering.seed_id,
        listingId: covering.listing_id,
        tenantId: covering.tenant_id,
        slug: covering.slug,
        publicUrl: `/place/${covering.slug}`,
        created: false,
        seoEnriched: false,
        published: !!covering.is_published,
      };
    }

    // Confidence + fit stamps. Full lane: the audit's own metadata. Partial
    // lane: the discovery context's verdict fields (a stub carries neither).
    const rawConfidence = String(
      meta.identity_confidence || dataQuality.confidence || dc.identity_confidence || 'medium',
    ).toLowerCase();
    const identityConfidence: 'high' | 'medium' = ['high', 'medium'].includes(rawConfidence) ? (rawConfidence as 'high' | 'medium') : 'medium';
    const categoryFit: 'verified' | 'probable' = audit
      ? meta.identity_status === 'confirmed' ? 'verified' : 'probable'
      : dc.category_fit === 'verified' ? 'verified' : 'probable';

    const accessedAt = (audit ?? stubAudit)?.created_at
      ? new Date((audit ?? stubAudit)!.created_at)
      : new Date();
    // Provenance cites the evidence lane honestly — a real audit for the full
    // lane, the stub's own source marker (discovery_scan / queue_promotion /
    // manual_queue / derived_from_parent) for the partial lane.
    const sourceName = audit ? 'business_analysis_audit' : String(meta.source || 'queue_promotion');
    const sourceUrl = `/settings/admin/marketing-ops/campaigns/${campaignId}`;
    const provenanceConfidence = ['high', 'medium', 'low'].includes(dataQuality.confidence)
      ? (dataQuality.confidence as 'high' | 'medium' | 'low')
      : audit
        ? 'high'
        : 'medium';

    // ── SEO enrichment (spec §5.1, §4.2) ────────────────────────────────
    // Composed from the latest business_analysis audit + intelligence
    // profile + gold standard via the shared composer (also powers the
    // manual Create Seed form's seo-preview prefill). The composer also
    // pulls the category_identification audit (self + parent) for the
    // partial lane — narrative (cat-primary), profile URLs, keywords.
    const { packet: seoPacket, enrichmentJson: seoEnrichmentJson, catIdAudit } =
      await this.composeCampaignSeoPacket(campaign, d, (audit ?? stubAudit)?.id ?? '', businessName);

    // Discovery narrative outranks the composed boilerplate — the same
    // precedence the backfill applies, here at birth so a scan-born seed never
    // starts life on "X is a Y. Listed on VisibleShelf from public
    // information" when the scan wrote real copy.
    const resolvedNarrative = await this.resolveDiscoveryDescription(campaignId, businessName);
    const descriptionSource = resolvedNarrative?.source ?? 'seed_seo_composer';
    if (resolvedNarrative) {
      const narrativeText = resolvedNarrative.narrative;
      seoPacket.description = narrativeText.endsWith(DISCLOSURE_SENTENCE)
        ? narrativeText
        : narrativeText + DISCLOSURE_SENTENCE;
    }

    // ── Sourced attributes (migration 267) ───────────────────────────────
    // Mine every attribute-bearing audit on THIS campaign (gold-standard
    // scans, business audits, discovery scans, city scans) so the seed is
    // born with the analyst-recorded attribute chips and their evidence —
    // not just NAP. Newest audit wins per key; each attribute carries its
    // own provenance, and a provenance row is written for the set.
    const campaignAudits = await (prisma as any).mkt_audits_list.findMany({
      where: {
        campaign_id: campaignId,
        platform: { in: [...ATTRIBUTE_AUDIT_PLATFORMS] },
      },
      orderBy: { created_at: 'desc' },
      take: 20,
    });
    const sourcedAttributes = extractAttributesFromAudits(
      (Array.isArray(campaignAudits) ? campaignAudits : []).map((a: any) => ({
        platform: String(a.platform),
        audit_data: a.audit_data,
        created_at: a.created_at,
      })),
      { cap: 40 },
    );

    // Campaign-assigned secondary categories flow onto the seed at birth
    // (case-insensitive dedup, exclude the primary, cap at 9). The operator
    // assigns these via the category-identification audit's "secondary"
    // destination action — they're already on the campaign when "Add to
    // place listing" is clicked.
    const campaignSecondaryRaw = Array.isArray(campaign.secondary_categories)
      ? campaign.secondary_categories.map((c: any) => String(c).trim()).filter(Boolean)
      : [];
    // Post-swap rebirth: the successor's secondaries mirror the campaign's
    // list verbatim — the demoted incumbent primary sits among them, so the
    // single visible seed still covers BOTH shelves (primary card on the
    // new shelf, secondary filing on the old one). The suppressed child is
    // untouched — it keeps its seed-time filing as the audit record.
    const campaignSecondary = campaignSecondaryRaw
      .filter((c: string) => c.toLowerCase() !== campaignPrimaryLower)
      .slice(0, 9);

    // Opening hours — the campaign record's capture (verification call or
    // operator edit; migration 296) outranks the audit's observed hours
    // (audit_data.business_hours). The provenance row names which lane the
    // seed carries.
    const seedBusinessHours = campaign.business_hours || d.business_hours || undefined;

    const seedInput: CreateSeedInput = {
      businessName,
      address,
      city,
      state,
      zipCode: zipCode || undefined,
      phone: phone || undefined,
      whatsapp: campaign.whatsapp_number || undefined,
      website: websiteUrl || undefined,
      email: email || undefined,
      // The published business email binds as the seed's owner contact —
      // same value the announce/invite senders resolve through their
      // fallback chain, written at birth so maybeFireOwnerInvite can see it.
      ownerEmail: email || undefined,
      primaryCategory: campaign.category,
      secondaryCategories: campaignSecondary.length > 0 ? campaignSecondary : undefined,
      snapEbtReported: false,
      // OQ1 — tri-state fulfillment facts from the audit's product-visibility
      // block. The extractor returns null when the audit observed neither
      // field, so a stub/discovery blob writes nothing.
      ...(extractFulfillmentFromAuditData(d, (audit ?? stubAudit)?.created_at) ?? {}),
      // OQ5 — verified_on_surface observed_assets ride the seed as internal
      // operator metadata (directory_presence_seeds.observed_assets).
      observedAssets: extractSeedObservedAssets(d),
      attributes: sourcedAttributes.length > 0 ? sourcedAttributes : undefined,
      seedBatch: `from-campaign-${campaign.display_id || campaignId}`,
      identityConfidence,
      categoryFit,
      notes: ([d.summary, (catIdAudit?.auditData as any)?.business_summary]
        .find((s): s is string => typeof s === 'string' && s.trim().length > 0))?.substring(0, 1000),
      businessHours: seedBusinessHours,
      description: seoPacket.description,
      keywords: seoPacket.keywords,
      sameAs: seoPacket.sameAs,
      seoEnrichment: seoEnrichmentJson,
      provenance: [
        { fieldKey: 'name', value: businessName, sourceName, sourceUrl, accessedAt, confidence: provenanceConfidence, showOnPublic: true },
        { fieldKey: 'address', value: address, sourceName, sourceUrl, accessedAt, confidence: provenanceConfidence, showOnPublic: true },
        { fieldKey: 'phone', value: phone || undefined, sourceName, sourceUrl, accessedAt, confidence: provenanceConfidence, showOnPublic: !!phone },
        { fieldKey: 'whatsapp', value: campaign.whatsapp_number || undefined, sourceName, sourceUrl, accessedAt, confidence: provenanceConfidence, showOnPublic: !!campaign.whatsapp_number },
        { fieldKey: 'website', value: websiteUrl || undefined, sourceName, sourceUrl, accessedAt, confidence: provenanceConfidence, showOnPublic: !!websiteUrl },
        { fieldKey: 'email', value: email || undefined, sourceName, sourceUrl, accessedAt, confidence: provenanceConfidence, showOnPublic: !!email },
        { fieldKey: 'hours', value: seedBusinessHours ? JSON.stringify(seedBusinessHours) : undefined, sourceName: campaign.business_hours ? 'campaign_record' : sourceName, sourceUrl, accessedAt, confidence: provenanceConfidence, showOnPublic: !!seedBusinessHours },
        { fieldKey: 'primary_category', value: campaign.category, sourceName, sourceUrl, accessedAt, confidence: provenanceConfidence, showOnPublic: true },
        { fieldKey: 'secondary_categories', value: campaignSecondary.length > 0 ? campaignSecondary.join(', ') : undefined, sourceName, sourceUrl, accessedAt, confidence: provenanceConfidence, showOnPublic: campaignSecondary.length > 0 },
        // SEO provenance rows (spec §4.4.6)
        { fieldKey: 'description', value: seoPacket.description, sourceName: descriptionSource, sourceUrl, accessedAt, confidence: provenanceConfidence, showOnPublic: true },
        { fieldKey: 'keywords', value: seoPacket.keywords.join(', '), sourceName: seoPacket.inputs.intelligenceProfileId ? 'intelligence_profile' : 'seed_seo_composer', sourceUrl, accessedAt, confidence: provenanceConfidence, showOnPublic: true },
        { fieldKey: 'same_as', value: seoPacket.sameAs.join(', '), sourceName, sourceUrl, accessedAt, confidence: provenanceConfidence, showOnPublic: seoPacket.sameAs.length > 0 },
        // Sourced attributes — evidence lives on each attribute entry; the
        // provenance row records the audit lineage for the set.
        { fieldKey: 'attributes', value: sourcedAttributes.length > 0 ? 'sourced' : undefined, sourceName: sourcedAttributes[0]?.sourcePlatform || sourceName, sourceUrl: sourcedAttributes[0]?.sourceUrl || sourceUrl, accessedAt, confidence: provenanceConfidence, showOnPublic: sourcedAttributes.length > 0 },
      ].filter((p) => p.value != null && p.value !== '') as any,
    };

    const seed = await this.createSeed(seedInput, ctx);

    // Successor births overlap deliberately — the new shelf's seed links
    // primary while the superseded child is still live (the caller suppresses
    // it right after), so the one-seed-per-business-campaign guard is opted
    // out here. The steady state is still exactly one live primary seed per
    // campaign; the overlap is transient by design.
    await DirectorySeedCampaignLinkService.linkCampaign(seed.id, campaignId, 'primary', ctx, {
      allowMultiSeedPrimary: true,
    });

    // By default the seed is parked in 'draft' so the operator can QC the
    // mined data (hours, attributes, categories, SEO, NAP) on the seed detail
    // page before publishing. Only publish (and fire the outreach courtesy
    // window) when the caller explicitly opts in.
    let published = false;
    if (opts.publish === true) {
      try {
        await this.publishSeed(seed.id, ctx);
        published = true;
      } catch (err) {
        if (String((err as Error).message).startsWith('seed_not_publishable:')) {
          // Leave the seed draft for QC; the caller gets published: false.
          logger.warn('createFromCampaign: seed left draft — not publishable', undefined, {
            seedId: seed.id,
            error: (err as Error).message,
          });
        } else {
          throw err;
        }
      }
    }

    if (published) {
      // ★ Seed Outreach Courtesy Window: trigger campaign-aware outreach
      // after the seed is published and linked. Fire-and-forget — outreach
      // trigger failure must not roll back seed creation.
      try {
        await SeedOutreachTriggerService.getInstance().onSeedCreated({
          campaignId,
          seedId: seed.id,
          ctx,
        });
      } catch (err) {
        logger.warn('SeedOutreachTriggerService.onSeedCreated failed', undefined, {
          campaignId,
          seedId: seed.id,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    const listingRows = await prisma.$queryRaw<any[]>`
      SELECT slug FROM directory_listings_list WHERE id = ${seed.listingId} LIMIT 1
    `;
    const slug = listingRows[0]?.slug || '';

    return {
      seedId: seed.id,
      listingId: seed.listingId,
      tenantId: seed.tenantId,
      slug,
      publicUrl: `/place/${slug}`,
      created: true,
      seoEnriched: true,
      published,
    };
  }

  /**
   * Compose the SEO packet (spec §5.1) for a campaign from its latest
   * business_analysis audit + intelligence profile + gold standard. Shared by
   * createFromCampaign and previewCampaignSeo so the manual Create Seed form
   * prefills exactly what the automated path would write. Degrades to Tier A
   * campaign facts when the audit blob is empty.
   *
   * The packet runs the full/partial lane split: a business_analysis audit
   * produces the full packet; the category_identification audit (on this
   * campaign or its parent — derive lanes stamp parent_campaign_id from
   * source_campaign_id) supplies the partial lane — narrative PRIMARY on
   * cat surfaces, profile URLs, and candidate-category keyword terms.
   */
  private async composeCampaignSeoPacket(
    campaign: any,
    auditData: any,
    auditId: string,
    businessName: string,
  ): Promise<{
    packet: SeedSeoPacket;
    enrichmentJson: ReturnType<typeof buildSeoEnrichmentJson>;
    /** Latest cat-id audit row reachable via self+parent, when present. */
    catIdAudit: { id: string; auditData: unknown } | null;
  }> {
    const d = auditData ?? {};
    const meta = d.audit_metadata ?? {};
    const google = d.platforms?.google ?? {};

    // Partial SEO lane — the category_identification audit that filed this
    // business onto its shelves. Feeds narrative (cat-primary), sameAs, and
    // candidate-category keywords inside the composer.
    const catIdAudit = await resolveCatIdAudit(
      prisma,
      campaign.id,
      campaign.parent_campaign_id ?? null,
    ).catch(() => null);

    const seoFocus = (campaign.intelligence_focus === 'gold_standards'
      ? 'competitive'
      : campaign.intelligence_focus || 'competitive') as 'emerging' | 'competitive';
    const profile = await IntelligenceProfileService.resolve(
      campaign.category,
      seoFocus,
      campaign.address_city ?? null,
      campaign.intelligence_platform ?? null,
    ).catch(() => null);

    const goldStandard = await IntelligenceProfileService.resolveGoldStandard(
      campaign.category,
      campaign.intelligence_platform ?? 'google',
      campaign.address_city ?? null,
      campaign.address_state ?? null,
    ).catch(() => null);

    // Build composer inputs from explicit fields only (never the raw blob)
    const platformsObj = d.platforms ?? {};
    const platformProfileUrls: Array<{ platform: string; url: string }> = [];
    const alternateProfileUrls: Array<{ platform: string; url: string }> = [];
    for (const pkey of ['google', 'yelp', 'facebook', 'bbb']) {
      const pdata = (platformsObj as any)[pkey];
      if (pdata?.profile_url && typeof pdata.profile_url === 'string') {
        platformProfileUrls.push({ platform: pkey, url: pdata.profile_url });
      }
      // Alternate listings for the same business (DS_DUPLICATE_LISTING) are
      // "same entity elsewhere" links — and the reason a resharpen must not
      // drop a hand-added alternate URL.
      if (Array.isArray(pdata?.alternate_profiles)) {
        for (const alt of pdata.alternate_profiles) {
          if (typeof alt?.url === 'string' && alt.url) {
            alternateProfileUrls.push({ platform: pkey, url: alt.url });
          }
        }
      }
    }

    const packet = buildSeedSeoPacket({
      campaign: {
        businessName,
        category: campaign.category,
        addressCity: campaign.address_city ?? null,
        addressState: campaign.address_state ?? null,
        neighborhood: campaign.neighborhood ?? null,
        businessOriginCountry: campaign.business_origin_country ?? null,
        businessOriginRegion: campaign.business_origin_region ?? null,
        directoryProfiles: Array.isArray(campaign.directory_profiles)
          ? campaign.directory_profiles
          : null,
        socialProfiles: Array.isArray(campaign.social_profiles)
          ? campaign.social_profiles
          : null,
      },
      audit: {
        auditId,
        storeFormat: meta.matched_business?.store_format ?? null,
        googleAdditionalCategories: google.additional_categories ?? null,
        platformProfileUrls: platformProfileUrls.length > 0 ? platformProfileUrls : null,
        alternateProfileUrls: alternateProfileUrls.length > 0 ? alternateProfileUrls : null,
        publicNarrative: d.public_narrative ?? null,
      },
      categoryIdAudit: catIdAudit
        ? extractCatIdSeoFields(catIdAudit.auditData, catIdAudit.id)
        : null,
      intelligenceProfile: profile
        ? {
            profileId: profile.id,
            synonyms: profile.configuration_json?.synonyms ?? undefined,
            subcategories: profile.configuration_json?.subcategories ?? undefined,
            prohibitedKeywords: profile.configuration_json?.prohibited_keywords ?? undefined,
            schemaOrgType: profile.configuration_json?.schema_org_type ?? null,
          }
        : null,
      goldStandard: goldStandard
        ? {
            profileId: goldStandard.id,
            expectedFieldNames: Array.isArray(goldStandard.configuration_json?.expected_fields)
              ? (goldStandard.configuration_json.expected_fields as any[]).map((f: any) =>
                  typeof f === 'string' ? f : f?.field || f?.name,
                ).filter(Boolean)
              : undefined,
          }
        : null,
    });

    return { packet, enrichmentJson: buildSeoEnrichmentJson(packet), catIdAudit };
  }

  /**
   * Preview the SEO packet a campaign would contribute to a seed (spec §5.1)
   * without creating anything — the manual Create Seed form prefills its SEO
   * enrichment section from this when the operator loads a campaign prospect.
   * Full lane: business_analysis audit. Partial lane: a reachable
   * category_identification audit alone still produces an enriched packet
   * (seoEnrichment sent). Degrades to Tier A campaign facts only when
   * neither audit exists (seoEnrichment null — nothing to store).
   */
  async previewCampaignSeo(campaignId: string): Promise<{
    hasAudit: boolean;
    hasCategoryIdAudit: boolean;
    businessName: string;
    metaTitle: string;
    description: string;
    keywords: string[];
    secondaryCategories: string[];
    sameAs: string[];
    schemaTypeHint: string | null;
    seoEnrichment: ReturnType<typeof buildSeoEnrichmentJson> | null;
  } | null> {
    const campaign = await (prisma as any).mkt_campaigns_list.findUnique({
      where: { id: campaignId },
    });
    if (!campaign) return null;

    const auditCandidates = await (prisma as any).mkt_audits_list.findMany({
      where: { campaign_id: campaignId, platform: 'business_analysis' },
      orderBy: { created_at: 'desc' },
      take: 10,
    });
    const audit = (Array.isArray(auditCandidates) ? auditCandidates : []).find(
      (a: any) => !isStubBusinessAnalysisAudit(a),
    ) ?? null;
    const d = (audit?.audit_data ?? {}) as any;
    const meta = d.audit_metadata ?? {};
    const businessName =
      campaign.business_name ||
      meta.matched_business?.business_name ||
      meta.requested_business?.business_name ||
      campaign.category ||
      'Business';

    const { packet, enrichmentJson, catIdAudit } = await this.composeCampaignSeoPacket(
      campaign,
      d,
      audit?.id ?? 'preview',
      businessName,
    );

    return {
      hasAudit: !!audit,
      hasCategoryIdAudit: !!catIdAudit,
      businessName,
      metaTitle: packet.metaTitle,
      description: packet.description,
      keywords: packet.keywords,
      secondaryCategories: packet.secondaryCategories,
      sameAs: packet.sameAs,
      schemaTypeHint: packet.schemaTypeHint,
      // Partial lane counts as audit-derived: a cat-id audit alone still
      // produces an enriched packet (narrative, keywords, sameAs).
      seoEnrichment: (audit || catIdAudit) ? enrichmentJson : null,
    };
  }

  // ── Outreach touch log (spec §7 gap 4, sprint plan W1) ───────────────
  // The 257 outreach_state machine tracks *state*; this tracks individual
  // touches (call/email/sms/mail) with outcomes — the CAC numerator for G5.

  async addOutreachTouch(
    seedId: string,
    input: {
      // Migration 262 — 'form' + 'referral' added for the proving-ground
      // channel ladder (spec §4.8). Migration 273 — 'visit' added for
      // same-town walk-in touches (leave-behind QR cards).
      channel: 'call' | 'email' | 'sms' | 'whatsapp' | 'messenger' | 'mail' | 'form' | 'referral' | 'visit' | 'social_dm' | 'other';
      // Migration 262 — extended with the full cadence signal set
      // ('no_answer','no_reply','bounce','unread','read_no_reply',
      // 'form_submitted','referral_asked'); 'no_response' remains as the
      // legacy alias of 'no_answer'. Migration 289 added the report-delivery
      // lifecycle; migration 348 added the announce markers.
      outcome?: 'connected' | 'no_response' | 'no_answer' | 'no_reply' | 'voicemail'
        | 'bad_number' | 'bounce' | 'unread' | 'read_no_reply' | 'form_submitted'
        | 'referral_asked' | 'claimed' | 'not_interested'
        | 'report_delivered' | 'report_viewed' | 'report_claimed' | 'report_declined'
        | 'claim_qr_generated'
        | 'announce_scheduled' | 'announce_delivered';
      notes?: string;
      occurredAt?: Date;
      /** Migration 348 — structured payload for the announce markers (claim/place
       *  URLs, identification values + snapshot date) and C3/C4 capture for
       *  campaign-less seeds. */
      metadata?: Record<string, any>;
      // Migration 295 — optional call recording captured at log time. Usually
      // attached after the fact via attachTouchRecording.
      recordingUrl?: string;
      recordingDurationSeconds?: number;
      recordingProvider?: string;
    },
    ctx?: SeedAuditCtx,
  ): Promise<{ id: string }> {
    const seed = await prisma.$queryRaw<any[]>`
      SELECT tenant_id FROM directory_presence_seeds WHERE id = ${seedId} LIMIT 1
    `;
    if (!seed[0]) throw new Error('seed_not_found');

    const touchId = randomUUID();
    const occurredAt = input.occurredAt ?? new Date();
    const hasRecording = !!input.recordingUrl;

    await prisma.$executeRaw`
      INSERT INTO directory_seed_outreach_touches (
        id, seed_id, tenant_id, channel, outcome, notes, operator_id, occurred_at, created_at,
        recording_url, recording_duration_seconds, recording_provider,
        recording_attached_at, recording_attached_by, metadata
      ) VALUES (
        ${touchId}::uuid,
        ${seedId},
        ${seed[0].tenant_id},
        ${input.channel},
        ${input.outcome || null},
        ${input.notes || null},
        ${ctx?.actorId || null},
        ${occurredAt},
        now(),
        ${input.recordingUrl || null},
        ${input.recordingDurationSeconds ?? null},
        ${input.recordingProvider || null},
        ${hasRecording ? new Date() : null},
        ${hasRecording ? (ctx?.actorId || null) : null},
        ${input.metadata ? JSON.stringify(input.metadata) : null}::jsonb
      )
    `;

    if (ctx) {
      await audit({
        actor: ctx.actorId,
        actorType: ctx.actorType,
        action: 'directory_presence_seed.touch_logged',
        payload: {
          seedId,
          tenantId: seed[0].tenant_id,
          touchId,
          channel: input.channel,
          outcome: input.outcome || null,
          hasRecording,
        },
      });
    }

    logger.info('DirectoryPresenceSeedService.addOutreachTouch', undefined, {
      seedId,
      touchId,
      channel: input.channel,
    });

    return { id: touchId };
  }

  // ── Claim activity history (migration 404) ───────────────────────────
  // Append-only per-seed event log for the claim/intake lifecycle —
  // mirrors the flag-gated audit_log 'directory_claim.*' actions into a
  // durable record on the seed itself (the seed detail GET selects *).

  /**
   * Append one entry to directory_presence_seeds.claim_activity. Throws —
   * callers treating the log as non-fatal wrap it (DirectoryClaimService
   * does via recordClaimActivity).
   */
  async appendClaimActivity(seedId: string, entry: ClaimActivityEntry): Promise<void> {
    await prisma.$executeRaw`
      UPDATE directory_presence_seeds
      SET claim_activity = COALESCE(claim_activity, '[]'::jsonb) || ${JSON.stringify([normalizeClaimActivityEntry(entry)])}::jsonb,
          updated_at = now()
      WHERE id = ${seedId}
    `;
  }

  // ── Owner-request triage (migration 322, D-1 follow-up) ──────────────
  // Anonymous claim/takedown forms resolve to a seed in the public inquiry
  // route; alongside the crm_inquiries row + outreach touch, a structured
  // request row is written here so the seed page can list requests with an
  // SLA clock and operators can record a verdict. Takedown (intent='remove')
  // is the only intent that carries an SLA — it's the privileged action.

  /** Takedown response window — see TAKEDOWN_SLA_HOURS (module export). */

  async createOwnerRequest(
    seedId: string,
    input: {
      inquiryId?: string;
      intent: 'claim' | 'remove' | 'question';
      requesterRole?: string;
      credibility?: string;
      senderName?: string;
      senderEmail?: string;
      senderPhone?: string;
      senderSocial?: string;
      subject?: string;
    },
  ): Promise<{ id: string }> {
    const id = randomUUID();
    const slaDueAt = input.intent === 'remove'
      ? new Date(Date.now() + TAKEDOWN_SLA_HOURS * 3600_000)
      : null;
    await prisma.$executeRaw`
      INSERT INTO directory_presence_owner_requests (
        id, seed_id, inquiry_id, intent, requester_role, credibility,
        sender_name, sender_email, sender_phone, sender_social, subject,
        sla_due_at, status, created_at, updated_at
      ) VALUES (
        ${id}::uuid, ${seedId}, ${input.inquiryId || null}, ${input.intent},
        ${input.requesterRole || null}, ${input.credibility || null},
        ${input.senderName || null}, ${input.senderEmail || null},
        ${input.senderPhone || null}, ${input.senderSocial || null},
        ${input.subject || null}, ${slaDueAt}, 'open', now(), now()
      )
    `;
    return { id };
  }

  async listOwnerRequests(seedId: string) {
    return prisma.$queryRaw<any[]>`
      SELECT id, inquiry_id, intent, requester_role, credibility,
             sender_name, sender_email, sender_phone, sender_social, subject,
             sla_due_at, status, triaged_at, triaged_by, triage_note, created_at
      FROM directory_presence_owner_requests
      WHERE seed_id = ${seedId}
      ORDER BY created_at DESC
      LIMIT 50
    `;
  }

  /**
   * Public suggestions tied to this seed — the directory's "suggest a
   * business" intake is a second kind of inbound owner request: an owner
   * who can't find their listing submits it publicly. Three link kinds:
   *   'minted'   — the suggestion was approved into THIS seed
   *   'linked'   — an operator chain-tag pointed it here (migration 441)
   *   'possible' — pending suggestion naming the same business + city,
   *                unlinked — the panel offers the link gesture
   * `from_owner_contact` flags the submitter email matching the seed's
   * bound owner contact — the strongest signal the request came from the
   * owner themselves.
   */
  async listLinkedPublicSuggestions(seedId: string) {
    return prisma.$queryRaw<any[]>`
      SELECT s.id, s.business_name, s.city, s.state, s.submitter_email,
             s.submitter_comment, s.source_page, s.status, s.created_at,
             CASE
               WHEN s.seed_id = ${seedId} THEN 'minted'
               WHEN s.link_to_seed_id = ${seedId} THEN 'linked'
               ELSE 'possible'
             END AS link_kind,
             (dps.owner_email IS NOT NULL
               AND lower(s.submitter_email) = lower(dps.owner_email)) AS from_owner_contact
      FROM directory_presence_suggestions s
      JOIN directory_presence_seeds dps ON dps.id = ${seedId}
      JOIN directory_listings_list dl ON dl.id = dps.listing_id
      WHERE s.seed_id = ${seedId}
         OR s.link_to_seed_id = ${seedId}
         OR (
           s.seed_id IS NULL AND s.link_to_seed_id IS NULL
           AND s.status IN ('submitted', 'under_review')
           AND lower(s.business_name) = lower(dl.business_name)
           AND lower(s.city) = lower(dps.city)
         )
      ORDER BY s.created_at DESC
      LIMIT 25
    `;
  }

  /**
   * Owner-aware suggestions for the Owner Requests panel — the seed often
   * already knows the owner (enriched contact, verification state,
   * outreach window), so the panel surfaces the proactive asks the
   * operator can send, not just inbound anonymous requests. Derived live
   * from seed state; informational only — the actions themselves live in
   * the Outreach & Enrichment card.
   */
  async ownerAskSuggestions(seedId: string): Promise<Array<{ key: string; title: string; detail?: string }>> {
    const [seed] = await prisma.$queryRaw<any[]>`
      SELECT owner_name, owner_email, owner_phone, contact_status,
             owner_verified_at, nap_verified_at, claimed_at, invited_at,
             invite_email_sent_at, invite_email_sent_to, outreach_state,
             owner_proposed_categories
      FROM directory_presence_seeds
      WHERE id = ${seedId}
      LIMIT 1
    `;
    if (!seed) return [];
    const suggestions: Array<{ key: string; title: string; detail?: string }> = [];
    if (seed.claimed_at) return suggestions; // owner already inside — nothing to ask for

    const contact = seed.owner_email || seed.owner_phone || null;
    const proposed = Array.isArray(seed.owner_proposed_categories)
      ? seed.owner_proposed_categories.length
      : 0;

    if (proposed > 0) {
      suggestions.push({
        key: 'review-proposed-shelves',
        title: `Review ${proposed} owner-proposed ${proposed === 1 ? 'shelf' : 'shelves'}`,
        detail: 'The owner suggested categories through the preview storefront — they wait in Edit Fields.',
      });
    }
    if (!contact) {
      suggestions.push({
        key: 'enrich-contact',
        title: 'Find an owner contact',
        detail: 'No owner email or phone on file — the enrichment link or a call to the listing is the way in.',
      });
    } else {
      if (seed.contact_status !== 'contact_verified' && !seed.owner_verified_at) {
        suggestions.push({
          key: 'verify-contact',
          title: 'Verify the contact on file',
          detail: `${contact} — a call (Mark Verified) or the enrichment link confirms it reaches the owner.`,
        });
      }
      if (!seed.nap_verified_at) {
        suggestions.push({
          key: 'confirm-details',
          title: 'Ask the owner to confirm the listing details',
          detail: 'Name/address/phone not yet verified — the enrichment flow collects corrections.',
        });
      }
      if (seed.owner_email && !seed.invite_email_sent_at) {
        suggestions.push({
          key: 'send-invite',
          title: `Send the claim invite to ${seed.owner_email}`,
          detail: 'The report and QR kit exist — the invite converts owner awareness into a claim.',
        });
      }
      if (seed.outreach_state === 'not_started') {
        suggestions.push({
          key: 'start-outreach',
          title: 'Start the courtesy window',
          detail: 'Outreach has not begun — logging the first attempt starts the clock.',
        });
      }
    }
    return suggestions;
  }

  /** Record an operator verdict. Terminal actions (anything but
   *  'acknowledge') also resolve the linked crm_inquiries row and log an
   *  outreach touch so the triage is visible on the seed timeline. */
  async triageOwnerRequest(
    seedId: string,
    requestId: string,
    action: 'acknowledge' | 'actioned' | 'dismiss_spam' | 'dismiss_not_credible',
    note: string | undefined,
    ctx?: SeedAuditCtx,
  ): Promise<{ status: string }> {
    const statusMap = {
      acknowledge: 'acknowledged',
      actioned: 'actioned',
      dismiss_spam: 'dismissed_spam',
      dismiss_not_credible: 'dismissed_not_credible',
    } as const;
    const status = statusMap[action];
    const terminal = action !== 'acknowledge';

    const rows = await prisma.$queryRaw<any[]>`
      UPDATE directory_presence_owner_requests
      SET status = ${status},
          triaged_at = now(),
          triaged_by = ${ctx?.actorId || null},
          triage_note = ${note || null},
          updated_at = now()
      WHERE id = ${requestId}::uuid AND seed_id = ${seedId}
      RETURNING id, inquiry_id, intent, requester_role, subject
    `;
    if (!rows[0]) throw new Error('owner_request_not_found');

    if (terminal && rows[0].inquiry_id) {
      try {
        await prisma.$executeRaw`
          UPDATE crm_inquiries
          SET status = 'resolved', resolved_at = now(), updated_at = now()
          WHERE id = ${rows[0].inquiry_id} AND status <> 'resolved'
        `;
      } catch (err) {
        logger.warn('[triageOwnerRequest] inquiry status mirror failed (non-fatal)', undefined, {
          error: { name: (err as any)?.name || 'Error', message: String(err) },
        });
      }
    }

    try {
      await this.addOutreachTouch(seedId, {
        channel: 'other',
        notes: `Owner request triaged: ${status} — "${rows[0].subject || rows[0].intent}" (intent: ${rows[0].intent}, says ${rows[0].requester_role || 'unknown'})${note ? `. Note: ${note}` : ''}`,
      }, ctx);
    } catch (touchErr) {
      logger.warn('[triageOwnerRequest] touch log failed (non-fatal)', undefined, {
        error: { name: (touchErr as any)?.name || 'Error', message: String(touchErr) },
      });
    }

    if (ctx) {
      await audit({
        actor: ctx.actorId,
        actorType: ctx.actorType,
        action: 'directory_presence_seed.owner_request_triaged',
        payload: { seedId, requestId, action, status },
      });
    }

    return { status };
  }

  /**
   * Attach (or replace) a call recording on an existing touch. Recordings
   * typically land after the touch is logged, so this is a separate write
   * (migration 295). Scoped by seed_id so a touch cannot be edited across
   * seeds.
   */
  async attachTouchRecording(
    seedId: string,
    touchId: string,
    input: {
      recordingUrl: string;
      recordingDurationSeconds?: number;
      recordingProvider?: string;
    },
    ctx?: SeedAuditCtx,
  ): Promise<{ id: string }> {
    const rows = await prisma.$queryRaw<any[]>`
      UPDATE directory_seed_outreach_touches
      SET recording_url              = ${input.recordingUrl},
          recording_duration_seconds = ${input.recordingDurationSeconds ?? null},
          recording_provider         = ${input.recordingProvider || null},
          recording_attached_at      = now(),
          recording_attached_by      = ${ctx?.actorId || null}
      WHERE id = ${touchId}::uuid AND seed_id = ${seedId}
      RETURNING id
    `;
    if (!rows[0]) throw new Error('touch_not_found');

    if (ctx) {
      await audit({
        actor: ctx.actorId,
        actorType: ctx.actorType,
        action: 'directory_presence_seed.touch_recording_attached',
        payload: {
          seedId,
          touchId,
          provider: input.recordingProvider || null,
          durationSeconds: input.recordingDurationSeconds ?? null,
        },
      });
    }

    logger.info('DirectoryPresenceSeedService.attachTouchRecording', undefined, { seedId, touchId });
    return { id: rows[0].id };
  }

  async listOutreachTouches(seedId: string): Promise<any[]> {
    return prisma.$queryRaw<any[]>`
      SELECT id, seed_id, tenant_id, channel, outcome, notes, operator_id, occurred_at, created_at,
             recording_url, recording_duration_seconds, recording_provider,
             recording_attached_at, recording_attached_by, metadata
      FROM directory_seed_outreach_touches
      WHERE seed_id = ${seedId}
      ORDER BY occurred_at DESC
    `;
  }

  /**
   * Operator-run in-store demo window (migration 317). Logged as a 'visit'
   * touch. Expiry is read from demo_window_expected_end_at, so no background
   * job is needed; only one window may be active per seed.
   */
  async getActiveDemoWindow(seedId: string): Promise<any | null> {
    const rows = await prisma.$queryRaw<any[]>`
      SELECT id, demo_window_started_at, demo_window_expected_end_at,
             demo_window_ended_at, demo_window_started_by
      FROM directory_seed_outreach_touches
      WHERE seed_id = ${seedId}
        AND demo_window_started_at IS NOT NULL
        AND demo_window_ended_at IS NULL
        AND demo_window_expected_end_at > now()
      ORDER BY demo_window_started_at DESC
      LIMIT 1
    `;
    return rows[0] ?? null;
  }

  async listDemoWindows(seedId: string): Promise<any[]> {
    return prisma.$queryRaw<any[]>`
      SELECT id, demo_window_started_at, demo_window_expected_end_at,
             demo_window_ended_at, demo_window_started_by
      FROM directory_seed_outreach_touches
      WHERE seed_id = ${seedId}
        AND demo_window_started_at IS NOT NULL
      ORDER BY demo_window_started_at DESC
    `;
  }

  async startDemoWindow(
    seedId: string,
    durationMinutes: number,
    ctx?: SeedAuditCtx,
  ): Promise<{ id: string; startedAt: Date; expectedEndAt: Date }> {
    if (await this.getActiveDemoWindow(seedId)) throw new Error('demo_window_active');

    const seed = await prisma.$queryRaw<any[]>`
      SELECT tenant_id FROM directory_presence_seeds WHERE id = ${seedId} LIMIT 1
    `;
    if (!seed[0]) throw new Error('seed_not_found');

    const touchId = randomUUID();
    const startedAt = new Date();
    const expectedEndAt = new Date(startedAt.getTime() + durationMinutes * 60_000);

    await prisma.$executeRaw`
      INSERT INTO directory_seed_outreach_touches (
        id, seed_id, tenant_id, channel, notes, operator_id, occurred_at, created_at,
        demo_window_started_at, demo_window_expected_end_at, demo_window_started_by
      ) VALUES (
        ${touchId}::uuid,
        ${seedId},
        ${seed[0].tenant_id},
        'visit',
        'In-store demo window',
        ${ctx?.actorId || null},
        ${startedAt},
        now(),
        ${startedAt},
        ${expectedEndAt},
        ${ctx?.actorId || null}
      )
    `;

    if (ctx) {
      await audit({
        actor: ctx.actorId,
        actorType: ctx.actorType,
        action: 'directory_presence_seed.demo_window_started',
        payload: { seedId, tenantId: seed[0].tenant_id, touchId, durationMinutes },
      });
    }

    logger.info('DirectoryPresenceSeedService.startDemoWindow', undefined, { seedId, touchId, durationMinutes });
    return { id: touchId, startedAt, expectedEndAt };
  }

  async stopDemoWindow(seedId: string, ctx?: SeedAuditCtx): Promise<{ id: string }> {
    const rows = await prisma.$queryRaw<any[]>`
      UPDATE directory_seed_outreach_touches
      SET demo_window_ended_at = now()
      WHERE seed_id = ${seedId}
        AND demo_window_started_at IS NOT NULL
        AND demo_window_ended_at IS NULL
        AND demo_window_expected_end_at > now()
      RETURNING id
    `;
    if (!rows[0]) throw new Error('demo_window_not_active');

    if (ctx) {
      await audit({
        actor: ctx.actorId,
        actorType: ctx.actorType,
        action: 'directory_presence_seed.demo_window_stopped',
        payload: { seedId, touchId: rows[0].id },
      });
    }

    logger.info('DirectoryPresenceSeedService.stopDemoWindow', undefined, { seedId, touchId: rows[0].id });
    return { id: rows[0].id };
  }

  /**
   * Spawn a business-scope marketing campaign from a directory presence seed,
   * pre-populated with the seed's NAP (name / address / phone / website /
   * category / geo), and immediately link it to the seed.
   *
   * This is the reverse of {@link createFromCampaign}: it lets an operator
   * leverage the marketing architecture (audit prompts, enrichment actions,
   * SEO/description composition, recovery playbooks) for a seed that has no
   * campaign yet.
   *
   * The campaign is created with `scope = 'business'` and starts at the
   * `seek` stage (standard triage entry). The operator can override the
   * category (directory categories and marketing niche categories don't
   * always match) and add notes. The link role defaults to `primary` but
   * can be set to `sibling` / `recovery`.
   *
   * The structural-duplicate guardrail in MarketingCampaignService still
   * applies — if an active campaign with the same business-scope signature
   * already exists, a ConflictError (409) is thrown and the operator should
   * link the existing campaign instead.
   */
  async createCampaignFromSeed(
    seedId: string,
    opts: {
      category?: string;
      notes?: string;
      linkRole?: 'primary' | 'sibling' | 'recovery';
    } = {},
    ctx?: SeedAuditCtx,
  ): Promise<{
    campaign: any;
    link: any;
    autoProjected: boolean;
    napMatch: any;
  }> {
    const seed = await prisma.$queryRaw<any[]>`
      SELECT * FROM directory_presence_seeds WHERE id = ${seedId} LIMIT 1
    `;
    if (!seed[0]) throw new Error('seed_not_found');

    const listing = await prisma.$queryRaw<any[]>`
      SELECT * FROM directory_listings_list WHERE id = ${seed[0].listing_id} LIMIT 1
    `;
    if (!listing[0]) throw new Error('listing_not_found');

    const s = seed[0];
    const dl = listing[0];
    const businessName = dl.business_name;
    const category = (opts.category && opts.category.trim()) || s.category || '';
    const city = dl.city || s.city || '';
    const state = dl.state || s.state || null;
    const phone = dl.phone || null;
    const whatsapp = dl.whatsapp_number || null;
    const websiteUrl = dl.website || null;
    const addressLine1 = dl.address || null;
    const addressZip = dl.zip_code || null;

    if (!businessName) {
      throw new Error('incomplete_nap');
    }

    const defaultNotes =
      `Spawned from directory presence seed ${seedId} (batch: ${s.seed_batch || '—'}). ` +
      `Listing: ${dl.slug || dl.id}.`;
    const notes = opts.notes != null ? opts.notes : defaultNotes;

    // Dynamic import to avoid any module-load circular dependency with
    // MarketingCampaignService (which is a large service module).
    const { default: MarketingCampaignService } = await import('./MarketingCampaignService.js');

    const requestCtx: RequestCtx = {
      region: 'us-east-1',
      userId: ctx?.actorId,
      ip: ctx?.ip,
      userAgent: ctx?.userAgent,
    };

    const campaign = await MarketingCampaignService.createCampaign(
      {
        scope: 'business',
        businessName,
        category,
        city,
        state: state || undefined,
        phone: phone || undefined,
        whatsappNumber: whatsapp || undefined,
        websiteUrl: websiteUrl || undefined,
        addressLine1: addressLine1 || undefined,
        addressCity: city || undefined,
        addressState: state || undefined,
        addressZip: addressZip || undefined,
        addressCountry: 'US',
        hasWebsite: websiteUrl ? 'yes' : undefined,
        notes,
        // W1b — propagate the seed's tenant so intakes/adapters resolve
        // tenant context before the claim lands.
        tenantId: s.tenant_id || undefined,
      },
      requestCtx,
    );

    audit({
      actor: ctx?.actorId,
      actorType: ctx?.actorType,
      action: 'directory_presence_seed.spawn_campaign',
      payload: {
        seedId,
        campaignId: campaign.id,
        businessName,
        category,
        city,
        state,
      },
    });

    logger.info('DirectoryPresenceSeedService.createCampaignFromSeed', undefined, {
      seedId,
      campaignId: campaign.id,
    });

    // Queue convergence — a queued prospect whose seed spawned this business
    // campaign is graduated; stamp it or the queue keeps offering Create.
    // Before the link call so a primary_link_already_exists throw doesn't
    // skip it (the campaign exists and owns the prospect either way).
    await this.stampQueueGraduation(seedId, campaign.id);

    // Link the freshly created campaign back to the seed. Use the requested
    // role (default primary). linkCampaign enforces single-primary and will
    // throw primary_link_already_exists if one is already present — surface
    // that to the operator so they can choose a different role or unlink first.
    const linkRole = opts.linkRole || 'primary';
    const linkResult = await DirectorySeedCampaignLinkService.linkCampaign(
      seedId,
      campaign.id,
      linkRole,
      ctx,
    );

    // W1b — stamp repair_fulfillment.seed_id, preserving any existing
    // fulfillment keys. Best-effort: the campaign+link already exist.
    try {
      const rf = (campaign.repair_fulfillment as Record<string, any> | null) ?? {};
      await prisma.mkt_campaigns_list.update({
        where: { id: campaign.id },
        data: { repair_fulfillment: { ...rf, seed_id: seedId } },
      });
    } catch (rfErr) {
      logger.warn('createCampaignFromSeed — repair_fulfillment.seed_id merge failed', undefined, {
        campaignId: campaign.id,
        seedId,
        error: (rfErr as Error).message,
      });
    }

    return {
      campaign,
      link: linkResult.link,
      autoProjected: linkResult.autoProjected,
      napMatch: linkResult.napMatch,
    };
  }

  /**
   * Spawn a business-scope marketing campaign from a tenant's directory
   * listing (a claimed or non-seed tenant). This is the tenant-listing
   * counterpart to {@link createCampaignFromSeed} — it lets an operator
   * pull any directory-listed business into the marketing architecture
   * (audit prompts, enrichment, SEO composition, recovery playbooks)
   * without needing a directory_presence_seeds row.
   *
   * Unlike the seed variant, there is no seed-campaign link table to bond
   * (the tenant already has a real customer relationship). The campaign is
   * created with `scope = 'business'` and starts at the `seek` stage.
   *
   * The structural-duplicate guardrail in MarketingCampaignService still
   * applies — if an active campaign with the same business-scope signature
   * already exists, a ConflictError (409) is thrown.
   */
  async createCampaignFromTenantListing(
    tenantId: string,
    opts: {
      category?: string;
      notes?: string;
    } = {},
    ctx?: SeedAuditCtx,
  ): Promise<{ campaign: any }> {
    const listing = await prisma.$queryRaw<any[]>`
      SELECT * FROM directory_listings_list WHERE tenant_id = ${tenantId} LIMIT 1
    `;
    if (!listing[0]) throw new Error('listing_not_found');

    // Draft / directory-presence-tier seeds may not have projected their
    // category onto the directory listing yet. Use the seed category as a
    // fallback so the operator doesn't have to type it manually.
    const seed = await prisma.$queryRaw<any[]>`
      SELECT * FROM directory_presence_seeds WHERE tenant_id = ${tenantId} LIMIT 1
    `;
    const seedRow = seed[0];

    const dl = listing[0];
    const businessName = dl.business_name;
    const category = (opts.category && opts.category.trim()) || dl.primary_category || seedRow?.category || '';
    const city = dl.city || seedRow?.city || '';
    const state = dl.state || seedRow?.state || null;
    const phone = dl.phone || null;
    const whatsapp = dl.whatsapp_number || null;
    const websiteUrl = dl.website || null;
    const addressLine1 = dl.address || null;
    const addressZip = dl.zip_code || null;

    if (!businessName) {
      throw new Error('incomplete_nap');
    }

    const defaultNotes =
      `Spawned from tenant directory listing (tenant: ${tenantId}, slug: ${dl.slug || dl.id}).`;
    const notes = opts.notes != null ? opts.notes : defaultNotes;

    // Dynamic import to avoid any module-load circular dependency.
    const { default: MarketingCampaignService } = await import('./MarketingCampaignService.js');

    const requestCtx: RequestCtx = {
      region: 'us-east-1',
      userId: ctx?.actorId,
      ip: ctx?.ip,
      userAgent: ctx?.userAgent,
    };

    const campaign = await MarketingCampaignService.createCampaign(
      {
        scope: 'business',
        tenantId,
        businessName,
        category,
        city,
        state: state || undefined,
        phone: phone || undefined,
        whatsappNumber: whatsapp || undefined,
        websiteUrl: websiteUrl || undefined,
        addressLine1: addressLine1 || undefined,
        addressCity: city || undefined,
        addressState: state || undefined,
        addressZip: addressZip || undefined,
        addressCountry: 'US',
        hasWebsite: websiteUrl ? 'yes' : undefined,
        notes,
      },
      requestCtx,
    );

    // If this tenant is a directory presence seed, link the new campaign so
    // both the directory listings table and the seed panel show it.
    if (seedRow) {
      try {
        await DirectorySeedCampaignLinkService.linkCampaign(seedRow.id, campaign.id, 'primary', ctx);
      } catch (linkErr: any) {
        logger.warn(
          'DirectoryPresenceSeedService.createCampaignFromTenantListing — could not link seed campaign',
          undefined,
          {
            tenantId,
            seedId: seedRow.id,
            campaignId: campaign.id,
            error: linkErr?.message || String(linkErr),
          },
        );
      }
      // Queue convergence — same stamp as createCampaignFromSeed. Runs even
      // when the link failed: the campaign exists and owns this prospect.
      await this.stampQueueGraduation(seedRow.id, campaign.id);
    }

    audit({
      actor: ctx?.actorId,
      actorType: ctx?.actorType,
      action: 'directory_listing.spawn_campaign',
      payload: {
        tenantId,
        campaignId: campaign.id,
        businessName,
        category,
        city,
        state,
      },
    });

    logger.info('DirectoryPresenceSeedService.createCampaignFromTenantListing', undefined, {
      tenantId,
      campaignId: campaign.id,
    });

    return { campaign };
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Seed description override support (Phase 4)
  // ─────────────────────────────────────────────────────────────────────────

  private async resolveProfileForMarket(
    categoryKey: string,
    city: string | null,
    ctx?: RequestCtx,
  ): Promise<{ id: string; category_name: string; configuration_json: any } | null> {
    const service = IntelligenceProfileService;
    const competitive = await service.resolve(categoryKey, 'competitive', city, null, ctx);
    if (competitive) return competitive;
    const emerging = await service.resolve(categoryKey, 'emerging', city, null, ctx);
    return emerging ?? null;
  }

  private toIntelligenceProfileSeoFields(
    profile: { id: string; configuration_json: any } | null,
  ): any {
    if (!profile) return null;
    const cfg = profile.configuration_json || {};
    return {
      profileId: profile.id,
      synonyms: cfg.synonyms ?? undefined,
      subcategories: cfg.subcategories ?? undefined,
      prohibitedKeywords: cfg.prohibited_keywords ?? undefined,
      schemaOrgType: cfg.schema_org_type ?? null,
    };
  }

  private toGoldStandardSeoFields(
    gold: { id: string; configuration_json: any } | null,
  ): any {
    if (!gold) return null;
    const cfg = gold.configuration_json || {};
    const expected = Array.isArray(cfg.expected_fields)
      ? (cfg.expected_fields as any[])
          .map((f: any) => (typeof f === 'string' ? f : f?.field || f?.name))
          .filter(Boolean)
      : undefined;
    return { profileId: gold.id, expectedFieldNames: expected };
  }

  /**
   * Keep a narrative inside the public listing budget (500 chars including the
   * disclosure sentence). Prefers a sentence boundary so the copy does not end
   * mid-thought; falls back to a word boundary.
   */
  private clampDescription(text: string, budget = 440): string {
    if (text.length <= budget) return text;
    const window = text.slice(0, budget);
    const sentenceEnd = Math.max(window.lastIndexOf('. '), window.lastIndexOf('! '), window.lastIndexOf('? '));
    if (sentenceEnd > budget * 0.5) return window.slice(0, sentenceEnd + 1).trim();
    const wordEnd = window.lastIndexOf(' ');
    return (wordEnd > 0 ? window.slice(0, wordEnd) : window).trim();
  }

  /**
   * Discovery description — the narrative this business already has on file,
   * preferred over the NAP-derived boilerplate the composer can assemble from
   * name + category + city. Resolution order, best first:
   *
   *   1. the category_identification narrative — top dog on a cat surface,
   *      which the listing description is; the cat-id analyst filed the
   *      business onto its shelves, and the audit can exist with no business
   *      analysis at all
   *   2. the linked campaign's own business_analysis narrative (stubs skipped —
   *      a stub carries none, which is the signal to keep climbing)
   *   3. the discovery scan on that campaign
   *   4. the discovery scan on its parent
   *
   * Lane 3 is load-bearing: a campaign derived from a discovery scan (the
   * "+ Campaign" path) has no discovery audit of its own and usually has no
   * real business analysis yet, so the parent climb is the only route to the
   * analyst narrative. Returns null when no lane has one — callers then fall
   * back to the composed packet, which is the honest result.
   */
  /**
   * Narrative a seed's public listing should carry. Precedence lives in
   * resolveSeedListingNarrative (cat-id, then business analysis, then the
   * discovery scan on the campaign, then on its parent) because
   * directory_listings_list.description is a cat surface. Returns the source
   * too, so provenance records which lane actually supplied the copy rather
   * than stamping every narrative as "discovery_scan".
   */
  private async resolveDiscoveryDescription(
    campaignId: string | null,
    businessName: string,
  ): Promise<{ narrative: string; source: SeedListingNarrativeSource } | null> {
    const resolved = await resolveSeedListingNarrative(prisma as any, {
      campaignId,
      businessName,
    });
    if (!resolved) return null;
    return { narrative: this.clampDescription(resolved.narrative), source: resolved.source };
  }

  async getComposedEnrichment(seedId: string, ctx?: RequestCtx): Promise<any> {
    const seed = await prisma.$queryRaw<any[]>`
      SELECT dps.*, dl.business_name, dl.primary_category, dl.city, dl.state, dl.description, dl.keywords
      FROM directory_presence_seeds dps
      JOIN directory_listings_list dl ON dl.id = dps.listing_id
      WHERE dps.id = ${seedId}
      LIMIT 1
    `;
    if (!seed[0]) throw new Error('seed_not_found');
    const row = seed[0];

    // Campaign lane — a seed with a primary-linked campaign composes from the
    // campaign's CURRENT audit state through composeCampaignSeoPacket, the
    // same path seed birth and resharpenSeedsForCampaign use. The audit: null
    // market packet below would strip analyst narratives from linked seeds.
    let packet: SeedSeoPacket | null = null;
    let sourceName = 'none';
    // Role-preference ordering (primary → sibling → recovery), the same
    // precedent resolveSeedIdForCampaign and the cleanup recompose lane
    // follow: a seed whose only link is a sibling still composes from that
    // campaign's audit state. The primary-only read was the root of sibling
    // seeds falling back to the audit:null market template even when the
    // linked campaign carried a fresh analyst narrative.
    const link = await prisma.$queryRaw<{ campaign_id: string }[]>`
      SELECT campaign_id FROM directory_seed_campaign_links
      WHERE seed_id = ${seedId}
      ORDER BY
        CASE link_role WHEN 'primary' THEN 0 WHEN 'sibling' THEN 1 ELSE 2 END,
        created_at
      LIMIT 1
    `;
    const linkedCampaignId = link[0]?.campaign_id ?? null;

    // Campaign-less seeds still know their parent: the queue row carries the
    // source campaign (and PG) the seed was promoted from. Resolve that
    // lineage so the narrative lanes stay reachable without a campaign link —
    // the draft-first promote path parks seeds before any link is written.
    let lineageCampaignIds: string[] = [];
    if (!linkedCampaignId) {
      try {
        const lineage = await prisma.$queryRaw<any[]>`
          SELECT source_campaign_id, processed_campaign_id
            FROM mkt_prospect_queue
           WHERE seed_id = ${seedId}
           LIMIT 1
        `;
        // processed_campaign_id FIRST: the business campaign that worked the
        // row is where BA/cat-id audits (and their narratives) land. The scan
        // campaign (source) is the fallback — and is usually reachable anyway
        // through the processed campaign's parent climb.
        lineageCampaignIds = [
          lineage[0]?.processed_campaign_id,
          lineage[0]?.source_campaign_id,
        ].filter(
          (id, i, arr): id is string =>
            typeof id === 'string' && id.length > 0 && arr.indexOf(id) === i,
        );
      } catch (lineageErr) {
        logger.warn('getComposedEnrichment: queue lineage lookup failed (non-fatal)', undefined, {
          seedId,
          error: lineageErr instanceof Error ? lineageErr.message : String(lineageErr),
        });
      }
    }
    const narrativeCampaignIds = linkedCampaignId ? [linkedCampaignId] : lineageCampaignIds;
    if (linkedCampaignId) {
      const linkedCampaign = await prisma.mkt_campaigns_list.findUnique({
        where: { id: linkedCampaignId },
      });
      if (linkedCampaign) {
        const auditCandidates = await prisma.mkt_audits_list.findMany({
          where: { campaign_id: linkedCampaignId, platform: 'business_analysis' },
          orderBy: { created_at: 'desc' },
          take: 10,
        });
        const audit =
          (Array.isArray(auditCandidates) ? auditCandidates : []).find(
            (a: any) => !isStubBusinessAnalysisAudit(a),
          ) ?? null;
        const stubAudit = audit
          ? null
          : ((Array.isArray(auditCandidates) ? auditCandidates : []).find(
              (a: any) => isStubBusinessAnalysisAudit(a),
            ) ?? null);
        const d = ((audit ?? stubAudit)?.audit_data ?? {}) as any;
        const resolvedNap = resolveCampaignNap(linkedCampaign, d);
        packet = (
          await this.composeCampaignSeoPacket(
            linkedCampaign,
            d,
            (audit ?? stubAudit)?.id ?? '',
            resolvedNap.name || linkedCampaign.business_name || row.business_name || 'Business',
          )
        ).packet;
        // Cite the lane honestly — same stamps resharpen writes: a real audit
        // for the full lane, linked_campaign for the partial/discovery lanes.
        sourceName = audit ? 'business_analysis_audit' : 'linked_campaign';
      }
    }

    if (!packet) {
      // Market lane — no campaign link: Tier A listing facts + intelligence
      // profile (the only composition available to unlinked seeds).
      const category = row.primary_category || row.category || '';
      const city = row.city || '';
      const state = row.state || '';
      const profile = await this.resolveProfileForMarket(
        normalizeCategoryKey(category),
        normalizeReferenceCity(city, state),
        ctx,
      );
      const goldStandard = state
        ? await IntelligenceProfileService.resolveGoldStandard(
            normalizeCategoryKey(category),
            null,
            normalizeReferenceCity(city, state),
            normalizeReferenceState(state),
            ctx,
          )
        : null;

      const campaign: any = {
        businessName: row.business_name || 'Business',
        category,
        addressCity: city || null,
        addressState: state || null,
      };

      packet = buildSeedSeoPacket({
        campaign,
        audit: null,
        intelligenceProfile: this.toIntelligenceProfileSeoFields(profile),
        goldStandard: this.toGoldStandardSeoFields(goldStandard),
      });

      sourceName = packet.inputs.auditId
        ? 'linked_campaign'
        : packet.inputs.intelligenceProfileId
          ? 'market_enrichment'
          : 'none';
    }

    // Discovery narrative outranks the composed packet here too, so the
    // preview panel, "Reset to composed" and the backfill all resolve to the
    // same copy — the scan's, not boilerplate. Candidates are tried in order
    // (linked campaign, else processed-then-source lineage) — the first lane
    // carrying a narrative wins.
    if (packet && narrativeCampaignIds.length > 0) {
      for (const narrativeCampaignId of narrativeCampaignIds) {
        const resolvedNarrative = await this.resolveDiscoveryDescription(
          narrativeCampaignId,
          row.business_name || '',
        );
        if (resolvedNarrative) {
          const narrativeText = resolvedNarrative.narrative;
          packet = {
            ...packet,
            description: narrativeText.endsWith(DISCLOSURE_SENTENCE)
              ? narrativeText
              : narrativeText + DISCLOSURE_SENTENCE,
          };
          sourceName = resolvedNarrative.source;
          break;
        }
      }
    }

    const provenance = await prisma.directory_field_provenance.findFirst({
      where: { seed_id: seedId, field_key: 'description' },
      select: { source_name: true, updated_at: true, value: true },
    });

    return {
      seedId,
      packet,
      sourceName,
      // "Last composed" reflects when the live description was last written by
      // ANY automated compose lane (seed birth, audit resharpen, campaign sync,
      // market sweep/reset) — not only when its stamp matches this packet's.
      composedAt:
        provenance && COMPOSED_PROVENANCE_SOURCES.has(provenance.source_name ?? '')
          ? provenance.updated_at
          : null,
      currentDescription: row.description || null,
      provenanceValue: provenance?.value || null,
    };
  }

  async resetEnrichment(seedId: string, ctx?: SeedAuditCtx): Promise<any> {
    const seed = await prisma.$queryRaw<any[]>`
      SELECT dps.*, dl.id AS listing_id, dl.business_name, dl.primary_category, dl.city, dl.state
      FROM directory_presence_seeds dps
      JOIN directory_listings_list dl ON dl.id = dps.listing_id
      WHERE dps.id = ${seedId}
      LIMIT 1
    `;
    if (!seed[0]) throw new Error('seed_not_found');
    const row = seed[0];

    const composeCtx: RequestCtx = {
      region: 'us-east-1',
      userId: ctx?.actorId,
      ip: ctx?.ip,
      userAgent: ctx?.userAgent,
    };
    const composed = await this.getComposedEnrichment(seedId, composeCtx);
    const packet = composed.packet as SeedSeoPacket;
    const now = new Date();

    // Stamp the lane the packet actually came from — campaign-derived packets
    // (linked_campaign / business_analysis_audit) keep the market sweep's
    // campaign-content guard and preserve the audit provenance trail; pure
    // template packets keep market_enrichment.
    const provenanceSource =
      composed.sourceName && composed.sourceName !== 'none'
        ? composed.sourceName
        : 'market_enrichment';
    const provenanceConfidence =
      provenanceSource === 'market_enrichment' ? 'medium' : 'high';

    await prisma.$executeRaw`
      UPDATE directory_listings_list
      SET description = ${packet.description},
          keywords = ${packet.keywords}::text[],
          updated_at = now()
      WHERE id = ${row.listing_id}
    `;

    await prisma.$executeRaw`
      UPDATE directory_presence_seeds
      SET seo_enrichment = ${buildSeoEnrichmentJson(packet)}::jsonb,
          updated_at = now()
      WHERE id = ${seedId}
    `;

    const provenanceIdDesc = generateDirectoryFieldProvenanceId(row.tenant_id);
    await prisma.$executeRaw`
      INSERT INTO directory_field_provenance (
        id, seed_id, tenant_id, field_key, value,
        source_name, source_url, accessed_at, confidence, show_on_public,
        override_by, override_at,
        created_at, updated_at
      ) VALUES (
        ${provenanceIdDesc},
        ${seedId},
        ${row.tenant_id},
        'description',
        ${packet.description},
        ${provenanceSource},
        null,
        null,
        ${provenanceConfidence},
        true,
        null,
        null,
        now(), now()
      )
      ON CONFLICT (seed_id, field_key) DO UPDATE SET
        value = EXCLUDED.value,
        source_name = EXCLUDED.source_name,
        source_url = EXCLUDED.source_url,
        accessed_at = EXCLUDED.accessed_at,
        confidence = EXCLUDED.confidence,
        show_on_public = EXCLUDED.show_on_public,
        override_by = null,
        override_at = null,
        updated_at = now()
    `;

    const provenanceIdKw = generateDirectoryFieldProvenanceId(row.tenant_id);
    await prisma.$executeRaw`
      INSERT INTO directory_field_provenance (
        id, seed_id, tenant_id, field_key, value,
        source_name, source_url, accessed_at, confidence, show_on_public,
        override_by, override_at,
        created_at, updated_at
      ) VALUES (
        ${provenanceIdKw},
        ${seedId},
        ${row.tenant_id},
        'keywords',
        ${packet.keywords.join(', ')},
        ${provenanceSource},
        null,
        null,
        ${provenanceConfidence},
        true,
        null,
        null,
        now(), now()
      )
      ON CONFLICT (seed_id, field_key) DO UPDATE SET
        value = EXCLUDED.value,
        source_name = EXCLUDED.source_name,
        source_url = EXCLUDED.source_url,
        accessed_at = EXCLUDED.accessed_at,
        confidence = EXCLUDED.confidence,
        show_on_public = EXCLUDED.show_on_public,
        override_by = null,
        override_at = null,
        updated_at = now()
    `;

    audit({
      action: 'directory_enrichment.operator_reset',
      actor: ctx?.actorId,
      actorType: ctx?.actorType || 'user',
      payload: { seedId, listingId: row.listing_id, category: packet.inputs.intelligenceProfileId },
    });

    return composed;
  }

  /**
   * Post-audit sharpen — fires when a REAL (non-stub) narrative-bearing
   * audit (business_analysis or category_identification) lands on a
   * campaign. The intended cadence is cat-id scan → business audit right
   * after, so a seed born on the partial/discovery lanes upgrades without
   * waiting for a manual Reset: recompose description/keywords/same_as +
   * seo_enrichment from the linked campaign's CURRENT audit state (the
   * same composeCampaignSeoPacket path seeds are born with — the market
   * sweep's getComposedEnrichment is NOT used: it passes audit: null and
   * would strip audit-driven narratives).
   *
   * Reachability mirrors the narrative resolver: the audit may land on the
   * seeded campaign OR on the scan campaign it was derived from, so live
   * primary-linked seeds are resolved across the campaign AND its parent.
   * Each seed's packet is composed from ITS OWN linked campaign.
   *
   * Guards (same posture as the promote + sweep lanes):
   *  - 'claimed' / 'suppressed' seeds are skipped (owner-managed / retired)
   *  - a seed whose description/keywords/same_as provenance row carries
   *    override_by is skipped — a hand edit outranks audit copy
   *
   * Fire-and-forget by contract: callers wrap in try/catch — a sharpen
   * failure must never roll back the audit that triggered it.
   */
  async resharpenSeedsForCampaign(
    campaignId: string,
    ctx?: SeedAuditCtx,
  ): Promise<{ sharpened: string[]; skipped: string[] }> {
    const seeds = await prisma.$queryRaw<
      {
        seed_id: string;
        campaign_id: string;
        listing_id: string;
        tenant_id: string;
        attributes: any;
        business_name: string | null;
        city: string | null;
      }[]
    >`
      SELECT dscl.seed_id, dscl.campaign_id, dps.listing_id, dps.tenant_id,
             dl.attributes, dl.business_name, dl.city
      FROM directory_seed_campaign_links dscl
      JOIN directory_presence_seeds dps ON dps.id = dscl.seed_id
      JOIN directory_listings_list dl ON dl.id = dps.listing_id
      JOIN mkt_campaigns_list dlc ON dlc.id = dscl.campaign_id
      WHERE dps.status IS DISTINCT FROM 'claimed'
        AND dps.status IS DISTINCT FROM 'suppressed'
        AND dscl.campaign_id IN (
          SELECT c.id FROM mkt_campaigns_list c
          WHERE c.id = ${campaignId} OR c.parent_campaign_id = ${campaignId}
        )
        AND (
          -- Audit-priority policy, write lane: a business-scope linked
          -- campaign carrying a REAL (non-stub) business_analysis audit
          -- owns the seed's copy at ANY link role — the promoted
          -- sibling's audit outranks the producer's copy, so promote
          -- paths sharpen without needing a role swap.
          (
            COALESCE(dlc.scope, 'business') = 'business'
            AND EXISTS (
              SELECT 1 FROM mkt_audits_list ba
              WHERE ba.campaign_id = dscl.campaign_id
                AND ba.platform = 'business_analysis'
                AND COALESCE(ba.audit_data->'audit_metadata'->>'source', '')
                    NOT IN ('manual_queue', 'queue_promotion', 'derived_from_parent',
                            'derived_from_city_scan', 'discovery_scan')
            )
          )
          -- Fallback tier: while NO business-scope audited campaign is
          -- linked to the seed, the producer stays the author — primary
          -- first, siblings only when no primary owns the seed (the
          -- one-seed-per-sibling chain family). A re-run scan cannot
          -- clobber a business audit's copy once one is linked.
          OR (
            NOT EXISTS (
              SELECT 1 FROM directory_seed_campaign_links bsl
              JOIN mkt_campaigns_list bsc ON bsc.id = bsl.campaign_id
              WHERE bsl.seed_id = dscl.seed_id
                AND COALESCE(bsc.scope, 'business') = 'business'
                AND EXISTS (
                  SELECT 1 FROM mkt_audits_list ba
                  WHERE ba.campaign_id = bsl.campaign_id
                    AND ba.platform = 'business_analysis'
                    AND COALESCE(ba.audit_data->'audit_metadata'->>'source', '')
                        NOT IN ('manual_queue', 'queue_promotion', 'derived_from_parent',
                                'derived_from_city_scan', 'discovery_scan')
                )
            )
            AND (
              dscl.link_role = 'primary'
              OR NOT EXISTS (
                SELECT 1 FROM directory_seed_campaign_links p
                WHERE p.seed_id = dscl.seed_id AND p.link_role = 'primary'
              )
            )
          )
        )
    `;
    if (seeds.length === 0) return { sharpened: [], skipped: [] };

    // Compose the packet ONCE per linked campaign — several seeds may share
    // the same parent (successor children post-swap). The attribute corpus
    // rides the same cache: mined per campaign, filled per seed.
    const packetByCampaign = new Map<
      string,
      {
        packet: SeedSeoPacket;
        enrichmentJson: any;
        sourceName: string;
        minedAttributes: DirectoryListingAttribute[];
      }
    >();
    const campaignsFor = async (campId: string) => {
      const cached = packetByCampaign.get(campId);
      if (cached) return cached;
      const campaign = await prisma.mkt_campaigns_list.findUnique({ where: { id: campId } });
      if (!campaign) return null;
      const auditCandidates = await prisma.mkt_audits_list.findMany({
        where: { campaign_id: campId, platform: 'business_analysis' },
        orderBy: { created_at: 'desc' },
        take: 10,
      });
      const audit =
        (Array.isArray(auditCandidates) ? auditCandidates : []).find(
          (a: any) => !isStubBusinessAnalysisAudit(a),
        ) ?? null;
      const stubAudit = audit
        ? null
        : ((Array.isArray(auditCandidates) ? auditCandidates : []).find(
            (a: any) => isStubBusinessAnalysisAudit(a),
          ) ?? null);
      const d = ((audit ?? stubAudit)?.audit_data ?? {}) as any;
      const resolvedNap = resolveCampaignNap(campaign, d);
      const composed = await this.composeCampaignSeoPacket(
        campaign,
        d,
        (audit ?? stubAudit)?.id ?? '',
        resolvedNap.name || campaign.business_name || 'Business',
      );
      // Same narrative override seed birth applies — without it the
      // resharpen rewrites a narrative-bearing seed with the composed
      // packet (clamped shorter) and stamps 'linked_campaign' over real
      // analyst copy, which also sweeps the seed into the
      // templated-descriptions worklist.
      const resolvedNarrative = await this.resolveDiscoveryDescription(
        campId,
        resolvedNap.name || campaign.business_name || 'Business',
      );
      if (resolvedNarrative) {
        const narrativeText = resolvedNarrative.narrative;
        composed.packet.description = narrativeText.endsWith(DISCLOSURE_SENTENCE)
          ? narrativeText
          : narrativeText + DISCLOSURE_SENTENCE;
      }
      // Sourced-attribute corpus — the same audit set createFromCampaign
      // mines at birth, refreshed here so seeds born before the audit
      // landed pick up the chips without waiting for a cleanup backfill.
      const attributeAudits = await prisma.mkt_audits_list.findMany({
        where: {
          campaign_id: campId,
          platform: { in: [...ATTRIBUTE_AUDIT_PLATFORMS] },
        },
        orderBy: { created_at: 'desc' },
        take: 20,
      });
      const minedAttributes = extractAttributesFromAudits(
        (Array.isArray(attributeAudits) ? attributeAudits : []).map((a: any) => ({
          platform: String(a.platform),
          audit_data: a.audit_data,
          created_at: a.created_at,
        })),
        { cap: 40 },
      );
      const entry = {
        packet: composed.packet,
        enrichmentJson: composed.enrichmentJson,
        // Cite the lane honestly — the narrative's own source when one
        // resolved (category_identification / business_analysis /
        // discovery_scan), else a real audit for the full lane, the
        // linked campaign for the partial lanes.
        sourceName:
          resolvedNarrative?.source ??
          (audit ? 'business_analysis_audit' : 'linked_campaign'),
        minedAttributes,
      };
      packetByCampaign.set(campId, entry);
      return entry;
    };

    const now = new Date();
    const sharpened: string[] = [];
    const skipped: string[] = [];
    for (const s of seeds) {
      const overridden = await prisma.$queryRaw<{ overridden: boolean }[]>`
        SELECT EXISTS(
          SELECT 1 FROM directory_field_provenance
          WHERE seed_id = ${s.seed_id}
            AND field_key IN ('description', 'keywords', 'same_as')
            AND override_by IS NOT NULL
        ) AS overridden
      `;
      // campaignsFor runs even for override-stamped seeds — the attribute
      // corpus is cached per campaign and chips fill independently of the
      // SEO gate (a hand-edited description doesn't mint attributes).
      const composed = await campaignsFor(s.campaign_id);
      if (!composed) {
        skipped.push(s.seed_id);
        continue;
      }
      const { packet, enrichmentJson, sourceName, minedAttributes } = composed;
      const seoOverridden = overridden[0]?.overridden === true;

      if (!seoOverridden) {
        // Scan-candidate profile URLs ride the per-business record in the
        // discovery audit — campaign-level packet composition can't reach
        // them (same resolution the cleanup backfill applies).
        const campaignSameAs = await DirectorySeedCampaignLinkService.resolveCampaignSameAs(
          s.campaign_id,
          { businessName: s.business_name, city: s.city },
        );
        const sameAsValue = [...new Set([...packet.sameAs, ...campaignSameAs])];
        await prisma.$executeRaw`
          UPDATE directory_listings_list
          SET description = ${packet.description},
              keywords = ${packet.keywords}::text[],
              same_as = ${sameAsValue}::text[],
              updated_at = now()
          WHERE id = ${s.listing_id}
        `;
        await prisma.$executeRaw`
          UPDATE directory_presence_seeds
          SET seo_enrichment = ${enrichmentJson}::jsonb,
              updated_at = now()
          WHERE id = ${s.seed_id}
        `;

        // Provenance — update value/source on conflict but never clear an
        // override stamp that raced in between the check and the write.
        for (const [fieldKey, value, fieldSource] of [
          ['description', packet.description, undefined],
          ['keywords', packet.keywords.join(', '), undefined],
          // Scan-candidate URLs carry the linked-campaign stamp when the
          // packet itself contributed no sameAs links.
          ['same_as', sameAsValue.join(', '),
            packet.sameAs.length === 0 && campaignSameAs.length > 0 ? 'linked_campaign' : undefined],
        ] as Array<[string, string, string | undefined]>) {
          await prisma.$executeRaw`
            INSERT INTO directory_field_provenance (
              id, seed_id, tenant_id, field_key, value,
              source_name, accessed_at, confidence, show_on_public,
              created_at, updated_at
            ) VALUES (
              ${generateDirectoryFieldProvenanceId(s.tenant_id)},
              ${s.seed_id},
              ${s.tenant_id},
              ${fieldKey},
              ${value},
              ${fieldSource ?? sourceName},
              ${now},
              'high',
              true,
              now(), now()
            )
            ON CONFLICT (seed_id, field_key) DO UPDATE SET
              value = EXCLUDED.value,
              source_name = EXCLUDED.source_name,
              accessed_at = EXCLUDED.accessed_at,
              confidence = EXCLUDED.confidence,
              show_on_public = EXCLUDED.show_on_public,
              updated_at = now()
          `;
        }
      }

      // Sourced attributes — fill-missing only: never overwrite or append
      // to an operator-curated list.
      const listingAttrs = Array.isArray(s.attributes) ? s.attributes : [];
      if (listingAttrs.length === 0 && minedAttributes.length > 0) {
        await prisma.$executeRaw`
          UPDATE directory_listings_list
          SET attributes = ${JSON.stringify(minedAttributes)}::jsonb,
              updated_at = now()
          WHERE id = ${s.listing_id}
        `;
        await prisma.$executeRaw`
          INSERT INTO directory_field_provenance (
            id, seed_id, tenant_id, field_key, value,
            source_name, accessed_at, confidence, show_on_public,
            created_at, updated_at
          ) VALUES (
            ${generateDirectoryFieldProvenanceId(s.tenant_id)},
            ${s.seed_id},
            ${s.tenant_id},
            'attributes',
            'sourced',
            ${minedAttributes[0].sourcePlatform || sourceName},
            ${now},
            'medium',
            true,
            now(), now()
          )
          ON CONFLICT (seed_id, field_key) DO NOTHING
        `;
      }

      (seoOverridden ? skipped : sharpened).push(s.seed_id);
    }

    // Report refresh — a sharpened seed just received report-visible copy
    // (narrative provenance, description, same_as, attributes), and a real
    // business_analysis audit flips the seed to the 'full' audit lane. The
    // business audit is the only input the robust report requires; firing
    // the refresh here closes the BA→report loop so operators can trust the
    // report lands as soon as the audit does — no manual refresh needed.
    // Idempotent (§22.3 snapshot hash) and best-effort per seed.
    if (sharpened.length > 0) {
      try {
        const { SeedIntelligenceReportService } = await import(
          './intelligence/SeedIntelligenceReportService.js'
        );
        const reportService = SeedIntelligenceReportService.getInstance();
        for (const seedId of sharpened) {
          try {
            await reportService.refreshReport(seedId);
          } catch (refreshErr) {
            logger.warn('resharpenSeedsForCampaign: post-resharpen report refresh failed (non-fatal)', undefined, {
              seedId,
              error: (refreshErr as Error).message,
            });
          }
        }
      } catch (importErr) {
        logger.warn('resharpenSeedsForCampaign: report service import failed (non-fatal)', undefined, {
          error: (importErr as Error).message,
        });
      }
    }

    logger.info('DirectoryPresenceSeedService.resharpenSeedsForCampaign', undefined, {
      campaignId,
      sharpened: sharpened.length,
      skipped: skipped.length,
    });
    audit({
      actor: ctx?.actorId,
      actorType: ctx?.actorType || 'system',
      action: 'directory_presence_seed.resharpen',
      payload: { campaignId, sharpened, skipped },
    });
    return { sharpened, skipped };
  }

  /**
   * Audit-sync name propagation — when a campaign's business_name is
   * corrected (verified audit canonical name, owner edit), push the OWNING
   * campaign's name onto each affected seed's listing. Ownership mirrors
   * resharpenSeedsForCampaign's audit-priority posture:
   *   1. a business-scope linked campaign carrying a REAL (non-stub)
   *      business_analysis audit owns the name at ANY link role — a
   *      sibling-attached audited campaign outranks a nameless or
   *      pre-audit primary (the Smoker's Choice case: the seed's primary
   *      link is an intelligence-scope campaign with business_name NULL)
   *   2. otherwise the 'primary' link's campaign name wins
   *
   * Guards mirror resharpenSeedsForCampaign / applyVerificationBackfill:
   *  - 'claimed' / 'suppressed' seeds are skipped (owner-managed / retired)
   *  - a 'business_name' provenance row with override_by set wins — a
   *    hand-edited listing name is never clobbered by campaign copy
   *  - the previous listing name is prepended to name_variants so dedup
   *    name_city keys keep matching the old spelling (rebrand case)
   *
   * Fire-and-forget by contract: callers wrap in try/catch — a name-sync
   * failure must never roll back the audit sync that triggered it.
   */
  async syncLinkedSeedNames(
    campaignId: string,
    ctx?: SeedAuditCtx,
  ): Promise<{ renamed: string[]; skipped: string[] }> {
    const links = await prisma.$queryRaw<
      {
        seed_id: string;
        listing_id: string;
        tenant_id: string | null;
        seed_name: string | null;
        campaign_name: string | null;
        link_role: string | null;
        campaign_scope: string | null;
        has_real_ba_audit: boolean;
      }[]
    >`
      SELECT dscl.seed_id, dscl.link_role, dps.listing_id, dps.tenant_id,
             dl.business_name AS seed_name,
             lc.business_name AS campaign_name,
             COALESCE(lc.scope, 'business') AS campaign_scope,
             EXISTS (
               SELECT 1 FROM mkt_audits_list ba
               WHERE ba.campaign_id = lc.id
                 AND ba.platform = 'business_analysis'
                 AND COALESCE(ba.audit_data->'audit_metadata'->>'source', '')
                     NOT IN ('manual_queue', 'queue_promotion', 'derived_from_parent',
                             'derived_from_city_scan', 'discovery_scan')
             ) AS has_real_ba_audit
      FROM directory_seed_campaign_links dscl
      JOIN directory_presence_seeds dps ON dps.id = dscl.seed_id
      JOIN directory_listings_list dl ON dl.id = dps.listing_id
      JOIN mkt_campaigns_list lc ON lc.id = dscl.campaign_id
      WHERE dps.status IS DISTINCT FROM 'claimed'
        AND dps.status IS DISTINCT FROM 'suppressed'
        AND dscl.seed_id IN (
          SELECT l2.seed_id FROM directory_seed_campaign_links l2
          WHERE l2.campaign_id IN (
            SELECT c.id FROM mkt_campaigns_list c
            WHERE c.id = ${campaignId} OR c.parent_campaign_id = ${campaignId}
          )
        )
    `;
    if (links.length === 0) return { renamed: [], skipped: [] };

    // One owner per seed: audited business-scope campaign first (primary
    // role preferred within that tier), else the primary link's campaign.
    type LinkRow = (typeof links)[number];
    const bySeed = new Map<string, LinkRow[]>();
    for (const l of links) {
      const arr = bySeed.get(l.seed_id) ?? [];
      arr.push(l);
      bySeed.set(l.seed_id, arr);
    }
    const owners = [...bySeed.entries()].map(([seedId, rows]) => {
      const named = (r: LinkRow) => !!r.campaign_name?.trim();
      const audited = rows.filter(
        (r) => r.campaign_scope === 'business' && r.has_real_ba_audit && named(r),
      );
      const owner =
        audited.find((r) => r.link_role === 'primary') ??
        audited[0] ??
        rows.find((r) => r.link_role === 'primary' && named(r)) ??
        null;
      return { seedId, owner, seed: rows[0] };
    });

    const norm = (v: string | null | undefined) => (v ?? '').trim().toLowerCase();
    const now = new Date();
    const renamed: string[] = [];
    const skipped: string[] = [];

    for (const { seedId, owner, seed } of owners) {
      const target = owner?.campaign_name?.trim();
      if (!target || norm(target) === norm(seed.seed_name)) {
        skipped.push(seedId);
        continue;
      }

      const overridden = await prisma.$queryRaw<{ overridden: boolean }[]>`
        SELECT EXISTS(
          SELECT 1 FROM directory_field_provenance
          WHERE seed_id = ${seedId}
            AND field_key = 'business_name'
            AND override_by IS NOT NULL
        ) AS overridden
      `;
      if (overridden[0]?.overridden === true) {
        skipped.push(seedId);
        continue;
      }

      await prisma.$executeRaw`
        UPDATE directory_listings_list
        SET business_name = ${target},
            updated_at = now()
        WHERE id = ${seed.listing_id}
      `;
      // Preserve the outgoing spelling as a name variant — directories and
      // dedup keys still carry it (rebrand case: 'Smoker's Choice' →
      // 'Smoker Friendly').
      if (seed.seed_name?.trim() && norm(seed.seed_name) !== norm(target)) {
        await prisma.$executeRaw`
          UPDATE directory_presence_seeds
          SET name_variants = array_prepend(
                ${seed.seed_name.trim()},
                array_remove(COALESCE(name_variants, '{}'::text[]), ${seed.seed_name.trim()})
              ),
              updated_at = now()
          WHERE id = ${seedId}
        `;
      }
      if (seed.tenant_id) {
        await prisma.$executeRaw`
          INSERT INTO directory_field_provenance (
            id, seed_id, tenant_id, field_key, value,
            source_name, accessed_at, confidence, show_on_public,
            created_at, updated_at
          ) VALUES (
            ${generateDirectoryFieldProvenanceId(seed.tenant_id)},
            ${seedId},
            ${seed.tenant_id},
            'business_name',
            ${target},
            'linked_campaign',
            ${now},
            'high',
            true,
            now(), now()
          )
          ON CONFLICT (seed_id, field_key) DO UPDATE SET
            value = EXCLUDED.value,
            source_name = EXCLUDED.source_name,
            accessed_at = EXCLUDED.accessed_at,
            confidence = EXCLUDED.confidence,
            show_on_public = EXCLUDED.show_on_public,
            updated_at = now()
        `;
      }
      renamed.push(seedId);
    }

    logger.info('DirectoryPresenceSeedService.syncLinkedSeedNames', undefined, {
      campaignId,
      renamed: renamed.length,
      skipped: skipped.length,
    });
    audit({
      actor: ctx?.actorId,
      actorType: ctx?.actorType || 'system',
      action: 'directory_presence_seed.sync_names',
      payload: { campaignId, renamed, skipped },
    });
    return { renamed, skipped };
  }

  /**
   * Null-only email hydration for the seeds linked to a campaign (the same
   * link set syncLinkedSeedNames owns — this campaign + its children). When
   * an audit sync or operator edit lands mkt_campaigns_list.email AFTER seed
   * birth, the linked seeds never saw it: this back-fills dps.owner_email
   * (the invite gate / announce recipient), dl.email (the public listing
   * surface), and one directory_field_provenance row so the value carries
   * its lineage. Null-only — an operator- or verification-entered owner
   * contact is never clobbered. A first landed channel upgrades
   * contact_unverified → contactable exactly like
   * applyVerificationEnrichment.
   */
  async hydrateLinkedSeedEmails(
    campaignId: string,
    ctx?: SeedAuditCtx,
  ): Promise<{ hydrated: string[] }> {
    const campRows = await prisma.$queryRaw<{ email: string | null }[]>`
      SELECT email FROM mkt_campaigns_list WHERE id = ${campaignId} LIMIT 1
    `;
    const email = campRows[0]?.email?.trim() || null;
    if (!email) return { hydrated: [] };

    const links = await prisma.$queryRaw<
      { seed_id: string; tenant_id: string | null; listing_id: string }[]
    >`
      SELECT DISTINCT dps.id AS seed_id, dps.tenant_id, dps.listing_id
      FROM directory_seed_campaign_links dscl
      JOIN directory_presence_seeds dps ON dps.id = dscl.seed_id
      WHERE dps.status IS DISTINCT FROM 'claimed'
        AND dps.status IS DISTINCT FROM 'suppressed'
        AND dscl.campaign_id IN (
          SELECT c.id FROM mkt_campaigns_list c
          WHERE c.id = ${campaignId} OR c.parent_campaign_id = ${campaignId}
        )
    `;
    if (links.length === 0) return { hydrated: [] };

    const hydrated: string[] = [];
    const now = new Date();
    for (const link of links) {
      const updated = await prisma.$executeRaw`
        UPDATE directory_presence_seeds
        SET owner_email = ${email},
            contact_status = CASE
              WHEN contact_status = 'contact_unverified' THEN 'contactable'
              ELSE contact_status
            END,
            contact_status_derived_at = CASE
              WHEN contact_status = 'contact_unverified' THEN now()
              ELSE contact_status_derived_at
            END,
            updated_at = now()
        WHERE id = ${link.seed_id}
          AND owner_email IS NULL
      `;
      if (updated === 0) continue;
      hydrated.push(link.seed_id);

      await prisma.$executeRaw`
        UPDATE directory_listings_list
        SET email = ${email}, updated_at = now()
        WHERE id = ${link.listing_id} AND email IS NULL
      `;

      // (seed_id, field_key) is UNIQUE — an existing 'email' row (audit-seeded
      // or operator) wins; this only records the lineage when none exists.
      if (link.tenant_id) {
        await prisma.$executeRaw`
          INSERT INTO directory_field_provenance (
            id, seed_id, tenant_id, field_key, value,
            source_name, accessed_at, confidence, show_on_public,
            created_at, updated_at
          ) VALUES (
            ${generateDirectoryFieldProvenanceId(link.tenant_id)},
            ${link.seed_id},
            ${link.tenant_id},
            'email',
            ${email},
            'campaign_record',
            ${now},
            'high',
            false,
            now(), now()
          )
          ON CONFLICT (seed_id, field_key) DO NOTHING
        `;
      }
    }

    logger.info('DirectoryPresenceSeedService.hydrateLinkedSeedEmails', undefined, {
      campaignId,
      hydrated: hydrated.length,
    });
    audit({
      actor: ctx?.actorId,
      actorType: ctx?.actorType || 'system',
      action: 'directory_presence_seed.hydrate_emails',
      payload: { campaignId, hydrated },
    });
    return { hydrated };
  }

  /**
   * OQ1/OQ5 — project the latest REAL business_analysis audit's fulfillment
   * facts (listing delivery_offered/pickup_offered + provenance) and
   * verified_on_surface observed_assets (seed column) onto live primary-
   * linked seeds. Covers seeds that predate the audit — the seed-born-with
   * path is createFromCampaign.
   *
   *  - 'claimed' / 'suppressed' seeds are skipped (owner-managed / retired)
   *  - a listing whose fulfillment_source = 'owner_confirmed' keeps its
   *    values — owner confirmation outranks audit writes
   *  - a NULL determination never overwrites: COALESCE preserves a prior
   *    sourced value when the latest audit didn't address that field
   *
   * Fire-and-forget by contract: callers wrap in try/catch — a sync failure
   * must never roll back the audit that triggered it.
   */
  async syncFulfillmentForCampaign(
    campaignId: string,
    ctx?: SeedAuditCtx,
  ): Promise<{ synced: string[]; skipped: string[] }> {
    const seeds = await prisma.$queryRaw<
      {
        seed_id: string;
        campaign_id: string;
        listing_id: string;
        fulfillment_source: string | null;
      }[]
    >`
      SELECT dscl.seed_id, dscl.campaign_id, dps.listing_id, dl.fulfillment_source
      FROM directory_seed_campaign_links dscl
      JOIN directory_presence_seeds dps ON dps.id = dscl.seed_id
      JOIN directory_listings_list dl ON dl.id = dps.listing_id
      JOIN mkt_campaigns_list dlc ON dlc.id = dscl.campaign_id
      WHERE dps.status IS DISTINCT FROM 'claimed'
        AND dps.status IS DISTINCT FROM 'suppressed'
        AND dscl.campaign_id IN (
          SELECT c.id FROM mkt_campaigns_list c
          WHERE c.id = ${campaignId} OR c.parent_campaign_id = ${campaignId}
        )
        AND (
          -- Same audit-priority posture as resharpenSeedsForCampaign:
          -- business-scope + real audit owns the facts lane at any role;
          -- producer/siblings write only while no such campaign is linked.
          (
            COALESCE(dlc.scope, 'business') = 'business'
            AND EXISTS (
              SELECT 1 FROM mkt_audits_list ba
              WHERE ba.campaign_id = dscl.campaign_id
                AND ba.platform = 'business_analysis'
                AND COALESCE(ba.audit_data->'audit_metadata'->>'source', '')
                    NOT IN ('manual_queue', 'queue_promotion', 'derived_from_parent',
                            'derived_from_city_scan', 'discovery_scan')
            )
          )
          OR (
            NOT EXISTS (
              SELECT 1 FROM directory_seed_campaign_links bsl
              JOIN mkt_campaigns_list bsc ON bsc.id = bsl.campaign_id
              WHERE bsl.seed_id = dscl.seed_id
                AND COALESCE(bsc.scope, 'business') = 'business'
                AND EXISTS (
                  SELECT 1 FROM mkt_audits_list ba
                  WHERE ba.campaign_id = bsl.campaign_id
                    AND ba.platform = 'business_analysis'
                    AND COALESCE(ba.audit_data->'audit_metadata'->>'source', '')
                        NOT IN ('manual_queue', 'queue_promotion', 'derived_from_parent',
                                'derived_from_city_scan', 'discovery_scan')
                )
            )
            AND (
              dscl.link_role = 'primary'
              OR NOT EXISTS (
                SELECT 1 FROM directory_seed_campaign_links p
                WHERE p.seed_id = dscl.seed_id AND p.link_role = 'primary'
              )
            )
          )
        )
    `;
    if (seeds.length === 0) return { synced: [], skipped: [] };

    // Resolve the audit facts ONCE per linked campaign — several seeds may
    // share the same parent (successor children post-swap).
    const factsByCampaign = new Map<
      string,
      { facts: ReturnType<typeof extractFulfillmentFromAuditData>; assets: any[] }
    >();
    const forCampaign = async (campId: string) => {
      const cached = factsByCampaign.get(campId);
      if (cached) return cached;
      const auditCandidates = await prisma.mkt_audits_list.findMany({
        where: { campaign_id: campId, platform: 'business_analysis' },
        orderBy: { created_at: 'desc' },
        take: 10,
      });
      const audit =
        (Array.isArray(auditCandidates) ? auditCandidates : []).find(
          (a: any) => !isStubBusinessAnalysisAudit(a),
        ) ?? null;
      const d = (audit?.audit_data ?? {}) as any;
      const entry = {
        facts: audit
          ? extractFulfillmentFromAuditData(d, audit.created_at)
          : null,
        assets: audit ? extractSeedObservedAssets(d) : [],
      };
      factsByCampaign.set(campId, entry);
      return entry;
    };

    const synced: string[] = [];
    const skipped: string[] = [];
    for (const s of seeds) {
      const { facts, assets } = await forCampaign(s.campaign_id);
      if (!facts && assets.length === 0) {
        skipped.push(s.seed_id);
        continue;
      }

      // Owner-confirmed fulfillment outranks audit writes — the guard is on
      // the listing's current fulfillment_source, not the value itself.
      if (facts && s.fulfillment_source !== 'owner_confirmed') {
        await prisma.$executeRaw`
          UPDATE directory_listings_list
          SET delivery_offered = COALESCE(${facts.deliveryOffered}, delivery_offered),
              pickup_offered = COALESCE(${facts.pickupOffered}, pickup_offered),
              fulfillment_as_of = ${facts.fulfillmentAsOf},
              fulfillment_source = ${facts.fulfillmentSource},
              fulfillment_source_name = ${facts.fulfillmentSourceName},
              updated_at = now()
          WHERE id = ${s.listing_id}
        `;
      }

      // observed_assets is audit-derived internal metadata — always
      // reprojected from the latest audit (never owner-edited).
      if (assets.length > 0) {
        await prisma.$executeRaw`
          UPDATE directory_presence_seeds
          SET observed_assets = ${JSON.stringify(assets)}::jsonb,
              updated_at = now()
          WHERE id = ${s.seed_id}
        `;
      }
      synced.push(s.seed_id);
    }

    logger.info('DirectoryPresenceSeedService.syncFulfillmentForCampaign', undefined, {
      campaignId,
      synced: synced.length,
      skipped: skipped.length,
    });
    audit({
      actor: ctx?.actorId,
      actorType: ctx?.actorType || 'system',
      action: 'directory_presence_seed.fulfillment_sync',
      payload: { campaignId, synced, skipped },
    });
    return { synced, skipped };
  }

  /**
   * List active attribute definitions for the seed editor's attribute picker.
   *
   * When a category is provided, the category's platform_categories slug is
   * resolved and definitions match when their applies_to_categories array is
   * NULL (universal) or contains the category name (case-insensitive) or the
   * slug. Results are ordered by group then sort_order so the picker can
   * render stable sections.
   */
  async listAttributeDefinitions(
    category?: string | null,
  ): Promise<DirectoryAttributeDefinition[]> {
    const catName = (category ?? '').trim().toLowerCase();
    let catSlug = '';
    if (catName) {
      const catRows = await prisma.$queryRaw<any[]>`
        SELECT slug FROM platform_categories WHERE LOWER(name) = ${catName} LIMIT 1
      `;
      catSlug = (Array.isArray(catRows) && catRows[0]?.slug) || '';
    }
    const rows = await prisma.$queryRaw<any[]>`
      SELECT attribute_key, label, group_key, default_source_platform, sort_order
      FROM directory_attribute_definitions
      WHERE is_active = true
        AND (
          applies_to_categories IS NULL
          OR ${catName} = ANY(applies_to_categories)
          OR ${catSlug} = ANY(applies_to_categories)
        )
      ORDER BY group_key ASC, sort_order ASC, label ASC
    `;
    return (Array.isArray(rows) ? rows : []).map((row) => ({
      attributeKey: row.attribute_key,
      label: row.label,
      groupKey: row.group_key || 'other',
      defaultSourcePlatform: row.default_source_platform ?? null,
      sortOrder: row.sort_order ?? 100,
    }));
  }

  /**
   * List ALL attribute definitions (including inactive, unfiltered by
   * category) for the operator's attribute-library management page.
   */
  async listAllAttributeDefinitions(): Promise<Array<DirectoryAttributeDefinition & {
    id: string;
    appliesToCategories: string[] | null;
    isActive: boolean;
  }>> {
    const rows = await prisma.$queryRaw<any[]>`
      SELECT id, attribute_key, label, group_key, applies_to_categories,
             default_source_platform, sort_order, is_active, created_at, updated_at
      FROM directory_attribute_definitions
      ORDER BY group_key ASC, sort_order ASC, label ASC
    `;
    return (Array.isArray(rows) ? rows : []).map((row) => ({
      id: row.id,
      attributeKey: row.attribute_key,
      label: row.label,
      groupKey: row.group_key || 'other',
      appliesToCategories: Array.isArray(row.applies_to_categories) ? row.applies_to_categories : null,
      defaultSourcePlatform: row.default_source_platform ?? null,
      sortOrder: row.sort_order ?? 100,
      isActive: row.is_active !== false,
    }));
  }

  /**
   * Create (or reactivate) an attribute definition. Upsert on attribute_key:
   * re-adding an existing key reactivates it and applies the new fields.
   */
  async createAttributeDefinition(input: {
    attributeKey: string;
    label: string;
    groupKey: string;
    appliesToCategories?: string[] | null;
    defaultSourcePlatform?: string | null;
    sortOrder?: number;
  }, ctx?: SeedAuditCtx): Promise<DirectoryAttributeDefinition & { id: string }> {
    const key = input.attributeKey.trim().toLowerCase();
    if (!/^[a-z0-9_]+$/.test(key)) {
      throw new Error('attribute_key must be lowercase letters, numbers, and underscores');
    }
    const applies = (input.appliesToCategories ?? []).map((c) => c.trim().toLowerCase()).filter(Boolean);
    const rows = await prisma.$queryRaw<any[]>`
      INSERT INTO directory_attribute_definitions
        (attribute_key, label, group_key, applies_to_categories, default_source_platform, sort_order)
      VALUES (
        ${key}, ${input.label.trim()}, ${input.groupKey || 'other'},
        ${applies.length > 0 ? applies : null}::text[],
        ${input.defaultSourcePlatform || null}, ${input.sortOrder ?? 100}
      )
      ON CONFLICT (attribute_key) DO UPDATE SET
        label = EXCLUDED.label,
        group_key = EXCLUDED.group_key,
        applies_to_categories = EXCLUDED.applies_to_categories,
        default_source_platform = EXCLUDED.default_source_platform,
        sort_order = EXCLUDED.sort_order,
        is_active = true,
        updated_at = now()
      RETURNING id, attribute_key, label, group_key, default_source_platform, sort_order
    `;
    const row = (Array.isArray(rows) ? rows : [])[0];
    audit({
      action: 'directory_attribute_definition.created',
      actorType: 'user',
      payload: { attributeKey: input.attributeKey, groupKey: input.groupKey },
    });
    return {
      id: row.id,
      attributeKey: row.attribute_key,
      label: row.label,
      groupKey: row.group_key || 'other',
      appliesToCategories: input.appliesToCategories ?? null,
      defaultSourcePlatform: row.default_source_platform ?? null,
      sortOrder: row.sort_order ?? 100,
    };
  }

  /**
   * Update an attribute definition (label, group, category scoping, sort
   * order, active flag). Deactivation is soft — existing listings keep their
   * assigned attributes; the key just stops being offered to new edits.
   */
  async updateAttributeDefinition(
    id: string,
    fields: {
      label?: string;
      groupKey?: string;
      appliesToCategories?: string[] | null;
      defaultSourcePlatform?: string | null;
      sortOrder?: number;
      isActive?: boolean;
    },
  ): Promise<void> {
    const setClauses: string[] = [];
    const params: any[] = [];
    const toPgArrayLiteral = (arr: string[] | null | undefined): string | null => {
      if (!arr || arr.length === 0) return null;
      return `{${arr.map((v) => `"${String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`).join(',')}}`;
    };
    if (fields.label !== undefined) {
      params.push(fields.label);
      setClauses.push(`label = $${params.length}`);
    }
    if (fields.groupKey !== undefined) {
      params.push(fields.groupKey);
      setClauses.push(`group_key = $${params.length}`);
    }
    if (fields.appliesToCategories !== undefined) {
      const applies = (fields.appliesToCategories ?? []).map((c) => c.trim().toLowerCase()).filter(Boolean);
      params.push(applies.length > 0 ? applies : null);
      setClauses.push(`applies_to_categories = $${params.length}::text[]`);
    }
    if (fields.defaultSourcePlatform !== undefined) {
      params.push(fields.defaultSourcePlatform);
      setClauses.push(`default_source_platform = $${params.length}`);
    }
    if (fields.sortOrder !== undefined) {
      params.push(fields.sortOrder);
      setClauses.push(`sort_order = $${params.length}`);
    }
    if (fields.isActive !== undefined) {
      params.push(fields.isActive);
      setClauses.push(`is_active = $${params.length}`);
    }
    if (setClauses.length === 0) return;
    await prisma.$executeRawUnsafe(
      `UPDATE directory_attribute_definitions SET ${setClauses.join(', ')}, updated_at = now() WHERE id = $${params.length + 1}`,
      ...params,
      id,
    );
    audit({
      action: 'directory_attribute_definition.updated',
      actorType: 'user',
      payload: { id, fields: Object.keys(fields) },
    });
  }

  /**
   * Delete an attribute definition. Listings keep their assigned attributes
   * (the JSONB on the listing is the source of truth for display) — only the
   * preset disappears from the picker.
   */
  async deleteAttributeDefinition(id: string): Promise<void> {
    await prisma.$executeRaw`DELETE FROM directory_attribute_definitions WHERE id = ${id}`;
    audit({
      action: 'directory_attribute_definition.deleted',
      actorType: 'user',
      payload: { id },
    });
  }

  /**
   * Sourced attribute suggestions for a seed — mined from intelligence audits
   * (gold-standard scans, business audits, intelligence discovery) that are
   * linked to the seed's campaigns or share its category. Each suggestion
   * carries the evidence the analyst recorded (source platform + URL + as_of)
   * so accepting one is a legitimate provenance event, never an inference.
   *
   * Suggestions already present on the listing are excluded; the remainder is
   * deduped by key (newest audit wins) and annotated with the predefined
   * definition they match, when one exists.
   */
  async listAttributeSuggestions(seedId: string): Promise<{
    suggestions: Array<{
      key: string;
      label: string;
      sourcePlatform?: string | null;
      sourceUrl?: string | null;
      asOf?: string | null;
      origin: string;
      matchedDefinitionKey: string | null;
    }>;
    recommendations: Array<{
      key: string;
      label: string;
      platform?: string | null;
      basis?: string | null;
      rationale?: string | null;
      currentState?: string | null;
      matchedDefinitionKey: string | null;
    }>;
  }> {
    const seedRows = await prisma.$queryRaw<any[]>`
      SELECT dps.category, dl.attributes, dl.delivery_offered, dl.pickup_offered, dl.snap_ebt_reported
      FROM directory_presence_seeds dps
      JOIN directory_listings_list dl ON dl.id = dps.listing_id
      WHERE dps.id = ${seedId} LIMIT 1
    `;
    const seedRow = Array.isArray(seedRows) ? seedRows[0] : null;
    if (!seedRow) return { suggestions: [], recommendations: [] };

    const existingKeys = new Set<string>(
      (Array.isArray(seedRow.attributes) ? seedRow.attributes : [])
        .map((a: any) => String(a?.key ?? '').trim().toLowerCase())
        .filter(Boolean),
    );

    // Facts a first-class column already carries (fulfillment tri-state,
    // SNAP flag) — suggesting or recommending the chip form is redundant:
    // the card badge reads the column, and accepting would mint a second,
    // weaker-stamped representation of the same fact.
    const columnCovered = columnCoveredAttributeKeys(seedRow);

    const auditRows = await prisma.$queryRaw<any[]>`
      SELECT a.id, a.campaign_id, a.platform, a.audit_data, a.created_at
      FROM mkt_audits_list a
      WHERE a.platform IN (SELECT unnest(${ATTRIBUTE_AUDIT_PLATFORMS}::text[]))
        AND (
          a.campaign_id IN (SELECT campaign_id FROM directory_seed_campaign_links WHERE seed_id = ${seedId})
          OR EXISTS (
            SELECT 1 FROM mkt_campaigns_list c
            WHERE c.id = a.campaign_id AND LOWER(c.category) = LOWER(${String(seedRow.category ?? '')})
          )
        )
      ORDER BY a.created_at DESC
      LIMIT 30
    `;

    const definitions = await this.listAttributeDefinitions(seedRow.category ?? undefined);
    const defByKey = new Map<string, DirectoryAttributeDefinition>(
      definitions.map((d) => [d.attributeKey.toLowerCase(), d]),
    );

    // Shared extraction pipeline (directory/listingAttributes.ts) — one
    // normalize/extract/dedupe implementation for every attribute surface.
    // Audits arrive newest-first; first occurrence of a key wins.
    const originByKey = new Map<string, string>();
    const attrByKey = new Map<string, DirectoryListingAttribute>();
    for (const audit of Array.isArray(auditRows) ? auditRows : []) {
      const data = audit.audit_data;
      if (!data || typeof data !== 'object') continue;
      const origin = String(audit.platform);
      for (const a of extractAttributesFromAuditData(origin, data)) {
        const key = a.key.toLowerCase();
        if (!key || originByKey.has(key)) continue;
        originByKey.set(key, origin);
        attrByKey.set(key, a);
      }
      // Cap per-audit work — suggestions are best-effort, never a hot path.
      if (originByKey.size >= 120) break;
    }

    // Drop entries already on the listing and annotate the predefined
    // definition each suggestion matches (if any).
    const out: Array<{
      key: string;
      label: string;
      sourcePlatform?: string | null;
      sourceUrl?: string | null;
      asOf?: string | null;
      origin: string;
      matchedDefinitionKey: string | null;
    }> = [];
    for (const [key, a] of attrByKey) {
      if (existingKeys.has(key)) continue;
      const def = defByKey.get(key);
      if (isColumnCoveredAttribute(columnCovered, { key, label: a.label, matchedDefinitionKey: def?.attributeKey })) continue;
      out.push({
        key: def?.attributeKey ?? a.key,
        label: a.label,
        sourcePlatform: a.sourcePlatform ?? null,
        sourceUrl: a.sourceUrl ?? null,
        asOf: a.asOf ?? null,
        origin: originByKey.get(key) ?? 'unknown',
        matchedDefinitionKey: def?.attributeKey ?? null,
      });
      if (out.length >= 40) break;
    }

    // Advisory recommendations — business_analysis audits may emit a
    // top-level recommended_attributes array. These are NOT sourced
    // observations: no evidence URL, no as_of. They surface as a separate
    // group so the operator can see "the audit thinks this chip is worth
    // enabling/verifying" without it being confused with sourced chips.
    // Deduped against the listing AND against observed suggestions.
    const recByKey = new Map<string, any>();
    for (const audit of Array.isArray(auditRows) ? auditRows : []) {
      if (audit.platform !== 'business_analysis') continue;
      const data = audit.audit_data;
      if (!data || typeof data !== 'object') continue;
      for (const r of Array.isArray(data.recommended_attributes) ? data.recommended_attributes : []) {
        const key = String(r?.key ?? '').trim().toLowerCase();
        const label = String(r?.label ?? '').trim();
        if (!key || !label || existingKeys.has(key) || originByKey.has(key) || recByKey.has(key)) continue;
        if (isColumnCoveredAttribute(columnCovered, { key, label, matchedDefinitionKey: defByKey.get(key)?.attributeKey })) continue;
        recByKey.set(key, r);
        if (recByKey.size >= 40) break;
      }
    }
    const recommendations: Array<{
      key: string;
      label: string;
      platform?: string | null;
      basis?: string | null;
      rationale?: string | null;
      currentState?: string | null;
      matchedDefinitionKey: string | null;
    }> = [];
    for (const [key, r] of recByKey) {
      const def = defByKey.get(key);
      recommendations.push({
        key: def?.attributeKey ?? key,
        label: String(r.label),
        platform: r.platform ?? null,
        basis: r.basis ?? null,
        rationale: r.rationale ?? null,
        currentState: r.current_state ?? null,
        matchedDefinitionKey: def?.attributeKey ?? null,
      });
    }

    return { suggestions: out, recommendations };
  }
}

/** Takedown response window for owner requests (migration 322). Surfaced on
 *  the seed page as active/expired — also returned by the owner-requests GET
 *  route so the UI renders the same window the API enforces. */
export const TAKEDOWN_SLA_HOURS = 48;

export default new DirectoryPresenceSeedService();
