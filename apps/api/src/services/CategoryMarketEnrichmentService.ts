import { Prisma } from '@prisma/client';
import { BaseService } from './BaseService';
import {
  IntelligenceProfileService,
  normalizeCategoryKey,
  normalizeReferenceCity,
  normalizeReferenceState,
} from './intelligence/IntelligenceProfileService';
import { isNationalSentinel } from './intelligence/geography-grid';
import {
  buildCategorySeoPacket,
  buildSeedSeoPacket,
  buildSeoEnrichmentJson,
  DISCLOSURE_SENTENCE,
  type CategorySeoPacket,
  type SeedSeoPacket,
  type CampaignSeoFields,
  type IntelligenceProfileSeoFields,
  type GoldStandardSeoFields,
} from './directory/SeedSeoComposer';
import {
  generateCategoryMarketEnrichmentId,
  generateListingEnrichmentLogId,
} from '../lib/id-generator';
import type { CategoryEnrichmentOutput } from '../validators/directory-enrichment.schema';
import { audit } from '../audit';
import { logger } from '../logger';
import type { RequestCtx } from '../context';

const LOCATION_SENTINEL_KEY = '__location__';

// composer_version=1 is the deterministic SeedSeoComposer output; 2 marks
// rows written by a directory_enrichment campaign run (AI-produced packet).
const CAMPAIGN_COMPOSER_VERSION = 2;

// Provenance source_names stamped by the campaign packet paths — seed birth
// (seed_seo_composer / intelligence_profile), post-audit resharpen
// (business_analysis_audit / linked_campaign), operator campaign-field sync
// (linked_campaign + the resolved description lanes: campaign_notes /
// business_analysis / category_identification / discovery_scan /
// business_analysis_audit), campaign-aware reset, and the narrative lanes the
// listing resolver reads (category_identification / business_analysis /
// discovery_scan). Content stamped with any of these is audit/campaign-derived
// and outranks the market template. The narrative names were missing from this
// set after the 2026-10-28 source-name refactor, so a category-set enrichment
// overwrote freshly recomposed discovery copy with the market template.
const CAMPAIGN_SOURCED_PROVENANCE = new Set([
  'linked_campaign',
  'business_analysis_audit',
  'business_analysis',
  'category_identification',
  'discovery_scan',
  'campaign_notes',
  'operator_override',
  'seed_seo_composer',
  'intelligence_profile',
]);

export function isCampaignSourcedProvenance(source: string | null | undefined): boolean {
  return CAMPAIGN_SOURCED_PROVENANCE.has(source ?? '');
}

/**
 * Normalized coverage key for a (category, city, state) market — the same
 * key shape ProvingGroundShelfSweepService uses to classify sweep
 * outcomes. Null when any part fails normalization; invalid markets never
 * count as covered.
 */
export function categoryMarketCoverageKey(
  category: string | null | undefined,
  city: string | null | undefined,
  state: string | null | undefined,
): string | null {
  const categoryKey = normalizeCategoryKey(category ?? '');
  const normalizedCity = normalizeReferenceCity(city, state);
  const normalizedState = normalizeReferenceState(state);
  if (!categoryKey || !normalizedCity || !normalizedState) return null;
  return `${categoryKey}|${normalizedCity.toLowerCase()}|${normalizedState.toLowerCase()}`;
}

// Prisma.join throws on an empty array — emit a literal empty text[] instead.
const textArraySql = (arr: string[]) =>
  arr.length ? Prisma.sql`ARRAY[${Prisma.join(arr)}]::text[]` : Prisma.sql`ARRAY[]::text[]`;

// Raw $queryRaw params serialize JS arrays as Postgres arrays (jsonb[]), not
// jsonb — stringify JSON-typed values and cast so they land as a single jsonb.
const jsonbSql = (v: unknown) =>
  v == null ? Prisma.sql`NULL` : Prisma.sql`${JSON.stringify(v)}::jsonb`;

export interface MarketState {
  id: string;
  categoryKey: string;
  categoryName: string;
  city: string;
  state: string;
  composed: CategorySeoPacket;
  override: {
    description: string | null;
    metaTitle: string | null;
    keywords: string[] | null;
  };
  effective: CategorySeoPacket;
  synonyms: string[];
  enrichedAt: Date;
  enrichedBy: string | null;
  triggerSource: string;
  intelligenceProfileId: string | null;
  goldStandardProfileId: string | null;
  composerVersion: number;
  overrideBy: string | null;
  overrideAt: Date | null;
  // Multi-task enrichment fields (migration 284)
  bodyCopy: string | null;
  shopperGuide: string | null;
  faq: any | null;
  context: any | null;
}

export interface EnrichMarketResult {
  marketKey: { categoryKey: string; city: string; state: string };
  categoryEnrichmentId: string | null;
  listingsEnriched: number;
  listingsSkipped: number;
  skipReasons: Record<string, number>;
}

class CategoryMarketEnrichmentService extends BaseService {
  private static instance: CategoryMarketEnrichmentService;

  private constructor() {
    super();
  }

  static getInstance(): CategoryMarketEnrichmentService {
    if (!CategoryMarketEnrichmentService.instance) {
      CategoryMarketEnrichmentService.instance = new CategoryMarketEnrichmentService();
    }
    return CategoryMarketEnrichmentService.instance;
  }

  async enrichMarket(
    category: string,
    city: string,
    state: string,
    opts: { triggerSource?: 'manual' | 'profile_activated' | 'pg_sweep'; enrichedBy?: string } = {},
    ctx?: RequestCtx,
  ): Promise<EnrichMarketResult> {
    const categoryKey = normalizeCategoryKey(category);
    // National ('__all__') category rows come from the campaign lane
    // (applyEnrichmentPacket) — the deterministic path is city-scoped
    // (profile resolution + listing fan-out). Bail before the normalizers
    // title-case the sentinel into a phantom '__All__' row.
    if (isNationalSentinel(city)) {
      return {
        marketKey: { categoryKey, city, state },
        categoryEnrichmentId: null,
        listingsEnriched: 0,
        listingsSkipped: 0,
        skipReasons: { invalid_market: 1 },
      };
    }
    const normalizedCity = normalizeReferenceCity(city, state);
    const normalizedState = normalizeReferenceState(state);

    if (!normalizedCity || !normalizedState) {
      return {
        marketKey: { categoryKey, city, state },
        categoryEnrichmentId: null,
        listingsEnriched: 0,
        listingsSkipped: 0,
        skipReasons: { invalid_market: 1 },
      };
    }

    const profile = await this.resolveProfileForMarket(categoryKey, normalizedCity, ctx);
    if (!profile) {
      return {
        marketKey: { categoryKey, city: normalizedCity, state: normalizedState },
        categoryEnrichmentId: null,
        listingsEnriched: 0,
        listingsSkipped: 0,
        skipReasons: { no_active_profile: 1 },
      };
    }

    const goldStandard = await IntelligenceProfileService.getInstance().resolveGoldStandard(
      categoryKey,
      null,
      normalizedCity,
      normalizedState,
      ctx,
    );

    const profileSeo = this.toIntelligenceProfileSeoFields(profile);
    const goldSeo = this.toGoldStandardSeoFields(goldStandard);

    const packet = buildCategorySeoPacket({
      categoryKey,
      categoryName: profile.category_name,
      city: normalizedCity,
      state: normalizedState,
      intelligenceProfile: profileSeo,
      goldStandard: goldSeo,
    });

    const id = generateCategoryMarketEnrichmentId();
    const enrichedAt = new Date();
    const triggerSource = opts.triggerSource ?? 'manual';
    const enrichedBy = opts.enrichedBy ?? null;

    // A campaign-applied row (composer_version=2) keeps its AI head copy —
    // this sync refreshes the deterministic baseline on v1 rows only.
    // Re-enrich triggers (listing re-enrich, profile activation, manual
    // refresh) must not silently revert campaign packet copy on the public
    // category page — same guard as the location/national syncs.
    const existingMarket = await this.getMarketByKey(categoryKey, normalizedCity, normalizedState);
    const campaignRow = existingMarket?.composerVersion === CAMPAIGN_COMPOSER_VERSION;
    const metaTitle = campaignRow ? existingMarket.composed.metaTitle : packet.metaTitle;
    const description = campaignRow ? existingMarket.composed.description : packet.description;
    const keywords = campaignRow
      ? (existingMarket.composed.keywords ?? [])
      : (packet.keywords.length > 0 ? packet.keywords : []);
    const secondary = campaignRow
      ? (existingMarket.composed.secondaryCategories ?? [])
      : (packet.secondaryCategories.length > 0 ? packet.secondaryCategories : []);
    const schemaTypeHint = campaignRow ? existingMarket.composed.schemaTypeHint : packet.schemaTypeHint;
    const composerVersion = campaignRow ? CAMPAIGN_COMPOSER_VERSION : packet.composerVersion;

    const upsert = Prisma.sql`
      INSERT INTO directory_category_enrichment (
        id, category_key, category_name, city, state,
        meta_title, description, keywords, secondary_categories, schema_type_hint,
        intelligence_profile_id, gold_standard_profile_id, composer_version,
        enriched_at, enriched_by, trigger_source, created_at, updated_at
      )
      VALUES (
        ${id}, ${categoryKey}, ${profile.category_name}, ${normalizedCity}, ${normalizedState},
        ${metaTitle}, ${description},
        ${textArraySql(keywords)},
        ${textArraySql(secondary)},
        ${schemaTypeHint},
        ${packet.inputs.intelligenceProfileId}, ${packet.inputs.goldStandardProfileId}, ${composerVersion},
        ${enrichedAt}, ${enrichedBy}, ${triggerSource}, now(), now()
      )
      ON CONFLICT (category_key, city, state) DO UPDATE SET
        category_name = EXCLUDED.category_name,
        meta_title = EXCLUDED.meta_title,
        description = EXCLUDED.description,
        keywords = EXCLUDED.keywords,
        secondary_categories = EXCLUDED.secondary_categories,
        schema_type_hint = EXCLUDED.schema_type_hint,
        intelligence_profile_id = EXCLUDED.intelligence_profile_id,
        gold_standard_profile_id = EXCLUDED.gold_standard_profile_id,
        composer_version = EXCLUDED.composer_version,
        enriched_at = EXCLUDED.enriched_at,
        enriched_by = EXCLUDED.enriched_by,
        trigger_source = EXCLUDED.trigger_source,
        updated_at = now()
      WHERE directory_category_enrichment.category_key = EXCLUDED.category_key
        AND directory_category_enrichment.city = EXCLUDED.city
        AND directory_category_enrichment.state = EXCLUDED.state
    `;

    await this.prisma.$queryRaw(upsert);

    await audit({
      tenantId: undefined,
      actor: enrichedBy,
      actorType: 'user',
      action: 'directory_market_enrichment.sync',
      payload: {
        market: { categoryKey, city: normalizedCity, state: normalizedState },
        categoryEnrichmentId: id,
        profileId: profile.id,
        triggerSource,
      },
    });

    const listingResult = await this.enrichMarketListings(
      { categoryKey, city: normalizedCity, state: normalizedState },
      profile.category_name,
      profileSeo,
      goldSeo,
      { triggerSource, enrichedBy },
      ctx,
    );

    // Recompute the city-level location SEO so category-page and location-page
    // enrichment stay in sync whenever a category market is enriched.
    try {
      const { default: locationService } = await import('./LocationMarketEnrichmentService');
      await locationService.enrichLocation(normalizedCity, normalizedState, { triggerSource, enrichedBy }, ctx);
    } catch (locationErr) {
      logger.warn('[CategoryMarketEnrichmentService] location enrichment failed', ctx, {
        error: (locationErr as Error).message,
        city: normalizedCity,
        state: normalizedState,
      });
    }

    return {
      marketKey: { categoryKey, city: normalizedCity, state: normalizedState },
      categoryEnrichmentId: id,
      listingsEnriched: listingResult.enriched,
      listingsSkipped: listingResult.skipped,
      skipReasons: listingResult.skipReasons,
    };
  }

  /**
   * Batch coverage read: the coverage keys of the given markets that already
   * carry an AI-produced packet (composer_version >= CAMPAIGN_COMPOSER_VERSION)
   * — the same "covered" classification the PG shelf sweep applies. Used to
   * keep a stored shelf_sweep set idempotent across reruns: markets enriched
   * since the set was written drop out of the prompt and out of the apply
   * loop so a rerun neither re-asks for nor overwrites finished work.
   */
  async coveredCategoryMarketKeys(
    markets: Array<{ category?: string | null; city?: string | null; state?: string | null }>,
    ctx?: RequestCtx,
  ): Promise<Set<string>> {
    const pairs = new Map<string, { categoryKey: string; city: string; state: string }>();
    for (const m of markets) {
      const categoryKey = normalizeCategoryKey(m?.category ?? '');
      const city = normalizeReferenceCity(m?.city, m?.state);
      const state = normalizeReferenceState(m?.state);
      if (!categoryKey || !city || !state) continue;
      pairs.set(`${categoryKey}|${city.toLowerCase()}|${state.toLowerCase()}`, { categoryKey, city, state });
    }
    if (pairs.size === 0) return new Set();

    const rows = await this.prisma.directory_category_enrichment.findMany({
      where: {
        OR: [...pairs.values()].map((p) => ({ category_key: p.categoryKey, city: p.city, state: p.state })),
      },
      select: { category_key: true, city: true, state: true, composer_version: true },
    });
    const covered = new Set<string>();
    for (const r of rows) {
      if ((r.composer_version ?? 1) >= CAMPAIGN_COMPOSER_VERSION) {
        const key = categoryMarketCoverageKey(r.category_key, r.city, r.state);
        if (key) covered.add(key);
      }
    }
    return covered;
  }

  /**
   * Apply a validated AI-produced enrichment packet to a category market row.
   *
   * Entry point for the directory_enrichment campaign lane (both internal-run
   * and external-import executions). Differences from enrichMarket:
   *   - The packet is the content source, but an established intelligence
   *     profile is still consumed when one exists for the market — it stamps
   *     intelligence_profile_id lineage and supplies the listing fan-out
   *     vocabulary (field-level merge over packet-synthesized fields).
   *   - Sentinel handling: campaign city '__all__' writes the national
   *     (category, '__all__', '__all__') row literally; normalizers are
   *     bypassed for sentinels (normalizeReferenceState('__all__') would
   *     return '__ALL__' via its unknown-format passthrough).
   *   - Writes trigger_source='campaign_run' + source_campaign_id /
   *     source_execution_id lineage + body_copy.
   *   - Fans out to published listings in the market using the resolved
   *     intelligence profile's SEO fields when present, else a synthesized
   *     IntelligenceProfileSeoFields built from the AI packet (no profile row).
   *     National packets skip fan-out — there is no city to match on.
   */
  async applyEnrichmentPacket(
    input: {
      campaign: { id: string; category?: string | null; city?: string | null; state?: string | null };
      packet: CategoryEnrichmentOutput;
      executionId?: string | null;
      enrichedBy?: string | null;
    },
    ctx?: RequestCtx,
  ): Promise<EnrichMarketResult> {
    const { campaign, packet } = input;
    const categoryKey = normalizeCategoryKey(campaign.category ?? packet.category_key ?? '');
    const isNational = (campaign.city ?? '').trim().toLowerCase() === '__all__';

    // Sentinels are written literally — do NOT run them through
    // normalizeReferenceCity/normalizeReferenceState.
    const normalizedCity = isNational ? '__all__' : normalizeReferenceCity(campaign.city, campaign.state);
    const normalizedState = isNational ? '__all__' : normalizeReferenceState(campaign.state);

    if (!categoryKey || !normalizedCity || !normalizedState) {
      return {
        marketKey: { categoryKey, city: campaign.city ?? '', state: campaign.state ?? '' },
        categoryEnrichmentId: null,
        listingsEnriched: 0,
        listingsSkipped: 0,
        skipReasons: { invalid_market: 1 },
      };
    }

    const categoryName =
      packet.category_name?.trim() ||
      (campaign.category ?? '')
        .replace(/[-_]+/g, ' ')
        .trim()
        .replace(/\b\w/g, (c) => c.toUpperCase()) ||
      categoryKey;

    const id = generateCategoryMarketEnrichmentId();
    const enrichedAt = new Date();
    const enrichedBy = input.enrichedBy ?? null;
    const triggerSource = 'campaign_run';

    // Establishment-profile consumption: resolve the market's intelligence
    // profile (competitive → emerging, same order as enrichMarket) so the
    // campaign lane stamps lineage and fans out with the establishment
    // vocabulary instead of running profile-blind. National packets resolve
    // the national slot (reference_city NULL) directly — '__all__' is the
    // enrichment-layer marker for the same fact-layer floor city markets
    // fall back to.
    const intelProfile = await this.resolveProfileForMarket(categoryKey, isNational ? null : normalizedCity, ctx);
    const intelProfileSeo = this.toIntelligenceProfileSeoFields(intelProfile);

    const keywords = (packet.keywords ?? []).map((k) => k.trim()).filter(Boolean);
    const secondary = (packet.secondary_categories ?? []).map((s) => s.trim()).filter(Boolean);
    const bodyCopy = packet.body_copy?.trim() || null;
    const shopperGuide = packet.shopper_guide?.trim() || null;
    const faq = packet.faq ?? null;
    // Merge top-level shopper-facing fields (category_overview, hierarchy) into
    // the context JSONB alongside the analyst-facing context. No dedicated
    // columns — the context JSONB is already exposed to the frontend.
    const context = {
      ...(packet.context ?? {}),
      category_overview: packet.category_overview?.trim() || null,
      super_categories: packet.super_categories ?? null,
      sub_categories: packet.sub_categories ?? null,
      adjacent_categories: packet.adjacent_categories ?? null,
    };

    const upsert = Prisma.sql`
      INSERT INTO directory_category_enrichment (
        id, category_key, category_name, city, state,
        meta_title, description, keywords, secondary_categories, schema_type_hint,
        body_copy, shopper_guide, faq, area_breakdown, context,
        intelligence_profile_id, gold_standard_profile_id, composer_version,
        enriched_at, enriched_by, trigger_source,
        source_campaign_id, source_execution_id, created_at, updated_at
      )
      VALUES (
        ${id}, ${categoryKey}, ${categoryName}, ${normalizedCity}, ${normalizedState},
        ${packet.meta_title}, ${packet.description},
        ${textArraySql(keywords)},
        ${textArraySql(secondary)},
        ${packet.schema_type_hint ?? null},
        ${bodyCopy},
        ${shopperGuide},
        ${jsonbSql(faq)},
        ${null as any},
        ${jsonbSql(context)},
        ${intelProfile?.id ?? null}, ${null}, ${CAMPAIGN_COMPOSER_VERSION},
        ${enrichedAt}, ${enrichedBy}, ${triggerSource},
        ${campaign.id}, ${input.executionId ?? null}, now(), now()
      )
      ON CONFLICT (category_key, city, state) DO UPDATE SET
        category_name = EXCLUDED.category_name,
        meta_title = EXCLUDED.meta_title,
        description = EXCLUDED.description,
        keywords = EXCLUDED.keywords,
        secondary_categories = EXCLUDED.secondary_categories,
        schema_type_hint = EXCLUDED.schema_type_hint,
        body_copy = EXCLUDED.body_copy,
        shopper_guide = EXCLUDED.shopper_guide,
        faq = EXCLUDED.faq,
        area_breakdown = EXCLUDED.area_breakdown,
        context = EXCLUDED.context,
        intelligence_profile_id = EXCLUDED.intelligence_profile_id,
        composer_version = EXCLUDED.composer_version,
        enriched_at = EXCLUDED.enriched_at,
        enriched_by = EXCLUDED.enriched_by,
        trigger_source = EXCLUDED.trigger_source,
        source_campaign_id = EXCLUDED.source_campaign_id,
        source_execution_id = EXCLUDED.source_execution_id,
        updated_at = now()
      WHERE directory_category_enrichment.category_key = EXCLUDED.category_key
        AND directory_category_enrichment.city = EXCLUDED.city
        AND directory_category_enrichment.state = EXCLUDED.state
    `;

    await this.prisma.$queryRaw(upsert);

    await audit({
      tenantId: undefined,
      actor: enrichedBy,
      actorType: 'user',
      action: 'directory_market_enrichment.campaign_apply',
      payload: {
        market: { categoryKey, city: normalizedCity, state: normalizedState },
        categoryEnrichmentId: id,
        campaignId: campaign.id,
        executionId: input.executionId ?? null,
        triggerSource,
      },
    });

    let listingResult = { enriched: 0, skipped: 0, skipReasons: {} as Record<string, number> };
    if (!isNational) {
      // Fan-out vocabulary: the resolved intelligence profile wins
      // field-by-field (establishment is the fact source); packet-synthesized
      // values fill what the profile doesn't carry so the no-profile path is
      // unchanged. profileId is null only when no profile backs the run.
      const fanoutProfileSeo: IntelligenceProfileSeoFields = intelProfileSeo
        ? {
            profileId: intelProfile!.id,
            synonyms: intelProfileSeo.synonyms ?? keywords,
            subcategories: intelProfileSeo.subcategories ?? secondary,
            prohibitedKeywords: intelProfileSeo.prohibitedKeywords,
            schemaOrgType: intelProfileSeo.schemaOrgType ?? packet.schema_type_hint ?? null,
          }
        : {
            profileId: null,
            synonyms: keywords,
            subcategories: secondary,
            schemaOrgType: packet.schema_type_hint ?? null,
          };
      listingResult = await this.enrichMarketListings(
        { categoryKey, city: normalizedCity, state: normalizedState },
        categoryName,
        fanoutProfileSeo,
        null,
        { triggerSource, enrichedBy },
        ctx,
      );

      // Keep the city-level location SEO in sync after a market enrichment.
      try {
        const { default: locationService } = await import('./LocationMarketEnrichmentService');
        await locationService.enrichLocation(normalizedCity, normalizedState, { triggerSource, enrichedBy }, ctx);
      } catch (locationErr) {
        logger.warn('[CategoryMarketEnrichmentService] location enrichment failed', ctx, {
          error: (locationErr as Error).message,
          city: normalizedCity,
          state: normalizedState,
        });
      }
    } else {
      // Same contract one level up: a national category packet is an input
      // to the ('__location__','__all__','__all__') row's aggregates, so
      // applying one re-syncs the national location row. The sentinel routes
      // enrichLocation → enrichNational — a cheap coverage/aggregate refresh
      // that preserves campaign-applied copy.
      try {
        const { default: locationService } = await import('./LocationMarketEnrichmentService');
        await locationService.enrichLocation('__all__', '__all__', { triggerSource, enrichedBy }, ctx);
      } catch (locationErr) {
        logger.warn('[CategoryMarketEnrichmentService] national location enrichment failed', ctx, {
          error: (locationErr as Error).message,
        });
      }
    }

    return {
      marketKey: { categoryKey, city: normalizedCity, state: normalizedState },
      categoryEnrichmentId: id,
      listingsEnriched: listingResult.enriched,
      listingsSkipped: listingResult.skipped,
      skipReasons: listingResult.skipReasons,
    };
  }

  async getMarket(
    category: string,
    city: string,
    state?: string | null,
    ctx?: RequestCtx,
  ): Promise<MarketState | null> {
    const categoryKey = normalizeCategoryKey(category);
    // National ('__all__') packets are stored literally — bypass the
    // reference normalizers for the sentinel (normalizeReferenceState would
    // corrupt '__all__' to '__ALL__' via its passthrough) and pin state to
    // '__all__' regardless of what the caller passed.
    const isNational = city.trim().toLowerCase() === '__all__';
    const normalizedCity = isNational ? '__all__' : normalizeReferenceCity(city, state);
    if (!normalizedCity) return null;

    let normalizedState: string | null = null;
    if (isNational) {
      normalizedState = '__all__';
    } else if (state) {
      normalizedState = normalizeReferenceState(state);
    }

    let rows: any[];
    if (normalizedState) {
      rows = await this.prisma.$queryRaw`
        SELECT * FROM directory_category_enrichment
        WHERE category_key = ${categoryKey}
          AND city = ${normalizedCity}
          AND state = ${normalizedState}
        LIMIT 1
      `;
    } else {
      rows = await this.prisma.$queryRaw`
        SELECT * FROM directory_category_enrichment
        WHERE category_key = ${categoryKey}
          AND city = ${normalizedCity}
        ORDER BY state
        LIMIT 2
      `;
      if (rows.length !== 1) return null;
    }

    if (!rows || rows.length === 0) return null;
    return await this.rowToMarketState(rows[0]);
  }

  async getMarketByKey(
    categoryKey: string,
    city: string,
    state: string,
  ): Promise<MarketState | null> {
    const rows = await this.prisma.$queryRaw`
      SELECT * FROM directory_category_enrichment
      WHERE category_key = ${categoryKey}
        AND city = ${city}
        AND state = ${state}
      LIMIT 1
    `;
    if (!rows || !Array.isArray(rows) || rows.length === 0) return null;
    return await this.rowToMarketState(rows[0]);
  }

  /**
   * Every national ('__all__') category packet in one call — the home-page
   * roster. Per-category `getMarket` calls don't scale to a grid of N cards,
   * so the surfaces that render national category narratives fetch the whole
   * national set once.
   */
  async getNationalRoster(ctx?: RequestCtx): Promise<MarketState[]> {
    const rows = await this.prisma.$queryRaw`
      SELECT * FROM directory_category_enrichment
      WHERE category_key != '__location__'
        AND city = '__all__'
        AND state = '__all__'
      ORDER BY category_name ASC
    `;
    if (!rows || !Array.isArray(rows) || rows.length === 0) return [];
    return Promise.all(rows.map((r: any) => this.rowToMarketState(r)));
  }

  async overrideMarket(
    categoryKey: string,
    city: string,
    state: string,
    opts: {
      overrideDescription?: string | null;
      overrideMetaTitle?: string | null;
      overrideKeywords?: string[] | null;
      resetDescription?: boolean;
      resetMetaTitle?: boolean;
      resetKeywords?: boolean;
    },
    overrideBy?: string | null,
    ctx?: RequestCtx,
  ): Promise<MarketState | null> {
    const normalizedKey = normalizeCategoryKey(categoryKey);
    const isNational = city.trim().toLowerCase() === '__all__';
    const normalizedCity = isNational ? '__all__' : normalizeReferenceCity(city, state);
    const normalizedState = isNational ? '__all__' : normalizeReferenceState(state);
    if (!normalizedCity || !normalizedState) {
      throw new Error('invalid_market_key');
    }

    const row = await this.prisma.directory_category_enrichment.findFirst({
      where: {
        category_key: normalizedKey,
        city: normalizedCity,
        state: normalizedState,
      },
    });
    if (!row) {
      throw new Error('market_not_found');
    }

    const remaining = await this.prisma.directory_category_enrichment.findUnique({
      where: { id: row.id },
      select: {
        operator_override_description: true,
        operator_override_meta_title: true,
        operator_override_keywords: true,
        override_by: true,
        override_at: true,
      },
    });

    const updateData: any = { updated_at: new Date() };
    if (opts.resetDescription) {
      updateData.operator_override_description = null;
    } else if (opts.overrideDescription !== undefined && opts.overrideDescription !== null) {
      if (opts.overrideDescription.length > 1000) {
        throw new Error('description_too_long');
      }
      updateData.operator_override_description = opts.overrideDescription;
    }
    if (opts.resetMetaTitle) {
      updateData.operator_override_meta_title = null;
    } else if (opts.overrideMetaTitle !== undefined && opts.overrideMetaTitle !== null) {
      if (opts.overrideMetaTitle.length > 70) {
        throw new Error('meta_title_too_long');
      }
      updateData.operator_override_meta_title = opts.overrideMetaTitle;
    }
    if (opts.resetKeywords) {
      updateData.operator_override_keywords = [];
    } else if (opts.overrideKeywords !== undefined && opts.overrideKeywords !== null) {
      if (opts.overrideKeywords.length > 15) {
        throw new Error('keywords_too_long');
      }
      updateData.operator_override_keywords = opts.overrideKeywords;
    }

    const wroteDescription = opts.overrideDescription !== undefined && opts.overrideDescription !== null;
    const wroteMetaTitle = opts.overrideMetaTitle !== undefined && opts.overrideMetaTitle !== null;
    const wroteKeywords = opts.overrideKeywords !== undefined && opts.overrideKeywords !== null;
    const anyOverride = wroteDescription || wroteMetaTitle || wroteKeywords;
    const anyReset = opts.resetDescription || opts.resetMetaTitle || opts.resetKeywords;

    const finalDescription = updateData.operator_override_description !== undefined
      ? updateData.operator_override_description
      : (remaining?.operator_override_description ?? null);
    const finalMetaTitle = updateData.operator_override_meta_title !== undefined
      ? updateData.operator_override_meta_title
      : (remaining?.operator_override_meta_title ?? null);
    const finalKeywords = updateData.operator_override_keywords !== undefined
      ? (updateData.operator_override_keywords || [])
      : (remaining?.operator_override_keywords || []);
    const hasAnyOverride = !!(finalDescription || finalMetaTitle || finalKeywords.length > 0);

    if (anyOverride) {
      updateData.override_by = overrideBy || null;
      updateData.override_at = new Date();
    } else if (anyReset && !hasAnyOverride) {
      updateData.override_by = null;
      updateData.override_at = null;
    }

    await this.prisma.directory_category_enrichment.update({
      where: { id: row.id },
      data: updateData,
    });

    const action = anyReset ? 'directory_enrichment.operator_reset' : 'directory_enrichment.operator_override';
    audit({
      action,
      actor: overrideBy,
      actorType: 'user',
      payload: {
        market: { categoryKey: normalizedKey, city: normalizedCity, state: normalizedState },
        override: {
          description: opts.overrideDescription,
          metaTitle: opts.overrideMetaTitle,
          keywords: opts.overrideKeywords,
        },
        reset: {
          description: opts.resetDescription,
          metaTitle: opts.resetMetaTitle,
          keywords: opts.resetKeywords,
        },
      },
    });

    return await this.getMarketByKey(normalizedKey, normalizedCity, normalizedState);
  }

  async listMarkets(opts: {
    category?: string;
    city?: string;
    state?: string;
    limit?: number;
    offset?: number;
  } = {}): Promise<MarketState[]> {
    const where: any = { category_key: { not: LOCATION_SENTINEL_KEY } };
    if (opts.category) where.category_key = normalizeCategoryKey(opts.category);
    if (opts.city) where.city = { equals: normalizeReferenceCity(opts.city, opts.state), mode: 'insensitive' };
    if (opts.state) where.state = { equals: normalizeReferenceState(opts.state), mode: 'insensitive' };

    const rows = await this.prisma.directory_category_enrichment.findMany({
      where,
      orderBy: { enriched_at: 'desc' },
      take: opts.limit ?? 50,
      skip: opts.offset ?? 0,
    });

    return Promise.all(rows.map((r: any) => this.rowToMarketState(r)));
  }

  /**
   * Enrich all published listings that match the market key.
   * For seed listings, guard against operator_override provenance and audit-powered
   * linked-campaign content. For tenant listings, guard against owner_edit and
   * operator_override log rows.
   *
   * Accepts resolved SEO fields (not raw profile rows) so the campaign-run path
   * can feed a packet synthesized from AI output — there is no intelligence
   * profile in that lane.
   */
  private async enrichMarketListings(
    marketKey: { categoryKey: string; city: string; state: string },
    categoryName: string,
    profileSeo: IntelligenceProfileSeoFields | null,
    goldSeo: GoldStandardSeoFields | null,
    opts: { triggerSource: string; enrichedBy: string | null },
    ctx?: RequestCtx,
  ): Promise<{ enriched: number; skipped: number; skipReasons: Record<string, number> }> {
    const pageSize = 200;
    let skip = 0;
    let enriched = 0;
    let skipped = 0;
    const skipReasons: Record<string, number> = {};

    while (true) {
      const listings = await this.prisma.directory_listings_list.findMany({
        where: {
          is_published: true,
          primary_category: { equals: categoryName, mode: 'insensitive' },
          city: { equals: marketKey.city, mode: 'insensitive' },
          state: { equals: marketKey.state, mode: 'insensitive' },
        },
        include: { directory_presence_seeds: true },
        take: pageSize,
        skip,
      });
      if (listings.length === 0) break;

      const listingIds = listings.map((l) => l.id);
      const seedIds = listings
        .map((l) => l.directory_presence_seeds?.id)
        .filter(Boolean) as string[];

      const [seedProvenanceRows, latestLogByListingId] = await Promise.all([
        seedIds.length
          ? this.prisma.directory_field_provenance.findMany({
              where: {
                seed_id: { in: seedIds },
                field_key: { in: ['description', 'keywords'] },
              },
            })
          : Promise.resolve([] as any[]),
        this.getLatestLogsByListingId(listingIds),
      ]);

      const seedProvenanceMap = new Map<string, Map<string, any>>();
      for (const row of seedProvenanceRows) {
        if (!seedProvenanceMap.has(row.seed_id)) seedProvenanceMap.set(row.seed_id, new Map());
        seedProvenanceMap.get(row.seed_id)!.set(row.field_key, row);
      }

      for (const listing of listings) {
        try {
          const campaignFields: CampaignSeoFields = {
            businessName: listing.business_name || 'Business',
            category: listing.primary_category || categoryName,
            addressCity: listing.city || null,
            addressState: listing.state || null,
          };

          const packet = buildSeedSeoPacket({
            campaign: campaignFields,
            audit: null,
            intelligenceProfile: profileSeo,
            goldStandard: goldSeo,
          });

          if (!packet.description) {
            this.incSkipReason(skipReasons, 'composer_degraded');
            skipped++;
            continue;
          }

          if (listing.directory_presence_seeds) {
            const seed = listing.directory_presence_seeds;
            const provenanceMap = seedProvenanceMap.get(seed.id) || new Map();
            const descriptionOverridden =
              provenanceMap.get('description')?.source_name === 'operator_override';
            const keywordsOverridden =
              provenanceMap.get('keywords')?.source_name === 'operator_override';

            if (descriptionOverridden && keywordsOverridden) {
              this.incSkipReason(skipReasons, 'operator_override');
              skipped++;
              continue;
            }

            // Also skip if a campaign already powered this seed. Campaign-path
            // provenance on description/keywords means the content came from an
            // operator-validated audit or the campaign composer, which outranks
            // market enrichment.
            const hasCampaignContent =
              isCampaignSourcedProvenance(provenanceMap.get('description')?.source_name) ||
              isCampaignSourcedProvenance(provenanceMap.get('keywords')?.source_name);
            if (hasCampaignContent) {
              this.incSkipReason(skipReasons, 'linked_campaign');
              skipped++;
              continue;
            }

            await this.writeSeedListing(
              listing,
              seed,
              packet,
              { descriptionOverridden, keywordsOverridden },
              opts,
              ctx,
            );
            enriched++;
          } else {
            const latestLog = latestLogByListingId.get(listing.id);
            const guard = this.computeTenantGuard(latestLog);
            if (guard.ownerAuthored) {
              this.incSkipReason(skipReasons, 'owner_authored');
              skipped++;
              continue;
            }
            if (guard.descriptionOverridden && guard.keywordsOverridden) {
              this.incSkipReason(skipReasons, 'operator_override');
              skipped++;
              continue;
            }

            await this.writeTenantListing(listing, packet, guard, opts, ctx);
            enriched++;
          }
        } catch (err) {
          this.incSkipReason(skipReasons, 'error');
          skipped++;
          logger.warn('[CategoryMarketEnrichmentService] listing enrichment failed', ctx, {
            listingId: listing.id,
            error: (err as Error).message,
          });
        }
      }

      skip += pageSize;
      if (listings.length < pageSize) break;
    }

    return { enriched, skipped, skipReasons };
  }

  private incSkipReason(reasons: Record<string, number>, key: string) {
    reasons[key] = (reasons[key] || 0) + 1;
  }

  private async getLatestLogsByListingId(
    listingIds: string[],
  ): Promise<Map<string, any>> {
    if (listingIds.length === 0) return new Map();
    const rows = await this.prisma.$queryRaw`
      SELECT DISTINCT ON (listing_id) *
      FROM directory_listing_enrichment_log
      WHERE listing_id IN (${Prisma.join(listingIds)})
      ORDER BY listing_id, enriched_at DESC
    ` as any[];
    const map = new Map<string, any>();
    for (const row of rows) {
      map.set(row.listing_id, row);
    }
    return map;
  }

  private computeTenantGuard(latestLog: any): {
    ownerAuthored: boolean;
    descriptionOverridden: boolean;
    keywordsOverridden: boolean;
  } {
    if (!latestLog) {
      return { ownerAuthored: false, descriptionOverridden: false, keywordsOverridden: false };
    }
    const values = latestLog.fields_values || {};
    const isOwner = latestLog.trigger_source === 'owner_edit';
    const isOperator = latestLog.trigger_source === 'operator_override';
    const descriptionPresent = values.description !== undefined && values.description !== null;
    const keywordsPresent = Array.isArray(values.keywords) && values.keywords.length > 0;
    return {
      ownerAuthored: isOwner,
      descriptionOverridden: isOperator && descriptionPresent,
      keywordsOverridden: isOperator && keywordsPresent,
    };
  }

  private async writeSeedListing(
    listing: any,
    seed: any,
    packet: SeedSeoPacket,
    guard: { descriptionOverridden: boolean; keywordsOverridden: boolean },
    opts: { triggerSource: string; enrichedBy: string | null },
    ctx?: RequestCtx,
  ): Promise<void> {
    const updatedDescription = !guard.descriptionOverridden;
    const updatedKeywords = !guard.keywordsOverridden;

    if (!updatedDescription && !updatedKeywords) return;

    const updateData: any = {};
    if (updatedDescription) updateData.description = packet.description;
    if (updatedKeywords) updateData.keywords = packet.keywords;
    updateData.updated_at = new Date();

    await this.prisma.directory_listings_list.update({
      where: { id: listing.id },
      data: updateData,
    });

    const now = new Date();
    const upsertProvenance = async (fieldKey: 'description' | 'keywords', value: string | string[]) => {
      const id = `${fieldKey}-${seed.id}`.substring(0, 60);
      await this.prisma.directory_field_provenance.upsert({
        where: { seed_id_field_key: { seed_id: seed.id, field_key: fieldKey } },
        update: {
          value: Array.isArray(value) ? value.join(', ') : value,
          source_name: 'market_enrichment',
          source_url: null,
          accessed_at: null,
          confidence: 'medium',
          show_on_public: true,
          updated_at: now,
        },
        create: {
          id,
          seed_id: seed.id,
          tenant_id: seed.tenant_id || listing.tenant_id,
          field_key: fieldKey,
          value: Array.isArray(value) ? value.join(', ') : value,
          source_name: 'market_enrichment',
          source_url: null,
          accessed_at: null,
          confidence: 'medium',
          show_on_public: true,
          created_at: now,
          updated_at: now,
        },
      });
    };

    if (updatedDescription) await upsertProvenance('description', packet.description);
    if (updatedKeywords) await upsertProvenance('keywords', packet.keywords);

    await this.prisma.directory_presence_seeds.update({
      where: { id: seed.id },
      data: {
        seo_enrichment: buildSeoEnrichmentJson(packet) as any,
        updated_at: new Date(),
      },
    });

    logger.info('[CategoryMarketEnrichmentService] seed listing enriched', ctx, {
      listingId: listing.id,
      seedId: seed.id,
      triggerSource: opts.triggerSource,
    });
  }

  private async writeTenantListing(
    listing: any,
    packet: SeedSeoPacket,
    guard: { ownerAuthored: boolean; descriptionOverridden: boolean; keywordsOverridden: boolean },
    opts: { triggerSource: string; enrichedBy: string | null },
    ctx?: RequestCtx,
  ): Promise<void> {
    const updatedDescription = !guard.descriptionOverridden;
    const updatedKeywords = !guard.keywordsOverridden;

    if (!updatedDescription && !updatedKeywords) {
      return;
    }

    const updateData: any = {};
    if (updatedDescription) updateData.description = packet.description;
    if (updatedKeywords) updateData.keywords = packet.keywords;
    updateData.updated_at = new Date();

    await this.prisma.directory_listings_list.update({
      where: { id: listing.id },
      data: updateData,
    });

    await this.prisma.directory_settings_list.upsert({
      where: { tenant_id: listing.tenant_id },
      update: {
        ...(updatedDescription ? { seo_description: packet.description } : {}),
        ...(updatedKeywords ? { seo_keywords: packet.keywords } : {}),
        updated_at: new Date(),
      },
      create: {
        id: listing.tenant_id,
        tenant_id: listing.tenant_id,
        seo_description: updatedDescription ? packet.description : null,
        seo_keywords: updatedKeywords ? packet.keywords : [],
        updated_at: new Date(),
      },
    });

    const projected: string[] = [];
    const skipped: string[] = [];
    const fieldsValues: Record<string, any> = {};
    if (updatedDescription) {
      projected.push('description');
      fieldsValues.description = packet.description;
    } else {
      skipped.push('description');
    }
    if (updatedKeywords) {
      projected.push('keywords');
      fieldsValues.keywords = packet.keywords;
    } else {
      skipped.push('keywords');
    }

    await this.prisma.directory_listing_enrichment_log.create({
      data: {
        id: generateListingEnrichmentLogId(),
        tenant_id: listing.tenant_id,
        listing_id: listing.id,
        category_key: normalizeCategoryKey(listing.primary_category || ''),
        city: listing.city || '',
        state: listing.state || '',
        fields_projected: projected,
        fields_skipped: skipped,
        skip_reasons: skipped.length ? { reason: 'operator_override' } : undefined,
        fields_values: fieldsValues,
        intelligence_profile_id: packet.inputs.intelligenceProfileId,
        composer_version: packet.composerVersion,
        enriched_at: new Date(),
        enriched_by: opts.enrichedBy,
        trigger_source: opts.triggerSource,
      },
    });

    logger.info('[CategoryMarketEnrichmentService] tenant listing enriched', ctx, {
      listingId: listing.id,
      triggerSource: opts.triggerSource,
    });
  }

  private async loadSynonyms(row: any): Promise<string[]> {
    const profileId: string | null = row.intelligence_profile_id ?? null;
    if (!profileId) return [];
    const profile = await this.prisma.mkt_intelligence_profiles.findFirst({
      where: { id: profileId, status: 'active' },
      orderBy: { version: 'desc' },
    });
    const cfg = (profile as any)?.configuration_json || {};
    const prohibited = new Set<string>();
    if (cfg.prohibited_keywords && Array.isArray(cfg.prohibited_keywords)) {
      for (const kw of cfg.prohibited_keywords) {
        if (typeof kw === 'string') prohibited.add(kw.toLowerCase().trim());
      }
    }
    const seen = new Set<string>();
    const result: string[] = [];
    if (cfg.synonyms && Array.isArray(cfg.synonyms)) {
      for (const syn of cfg.synonyms) {
        const value = typeof syn === 'string' ? syn : null;
        if (!value) continue;
        // Profile synonyms are language-annotated ("african grocery store
        // [English]", "habesha store [endonym — Amharic/Tigrinya]") — the
        // bracketed tag is analyst provenance, not display text. Strip it
        // the same way SeedSeoComposer.stripLanguageTag does; the term
        // itself is real search vocabulary and is kept verbatim. Strip
        // before dedupe so tag variants collapse to one term.
        const trimmed = value.replace(/\s*\[[^\]]*\]\s*$/, '').trim();
        const lower = trimmed.toLowerCase();
        if (!trimmed || prohibited.has(lower) || seen.has(lower)) continue;
        seen.add(lower);
        result.push(trimmed);
      }
    }
    return result.slice(0, 6);
  }

  private async rowToMarketState(row: any): Promise<MarketState> {
    const composed: CategorySeoPacket = {
      metaTitle: row.meta_title ?? '',
      description: row.description ?? '',
      keywords: row.keywords ?? [],
      secondaryCategories: row.secondary_categories ?? [],
      schemaTypeHint: row.schema_type_hint ?? null,
      inputs: {
        intelligenceProfileId: row.intelligence_profile_id ?? null,
        goldStandardProfileId: row.gold_standard_profile_id ?? null,
      },
      composerVersion: row.composer_version ?? 1,
    };

    const override = {
      description: row.operator_override_description ?? null,
      metaTitle: row.operator_override_meta_title ?? null,
      keywords: row.operator_override_keywords ?? null,
    };

    const effective: CategorySeoPacket = {
      metaTitle: override.metaTitle ?? composed.metaTitle,
      description: override.description ?? composed.description,
      keywords: (override.keywords?.length ? override.keywords : composed.keywords) ?? [],
      secondaryCategories: composed.secondaryCategories,
      schemaTypeHint: composed.schemaTypeHint,
      inputs: composed.inputs,
      composerVersion: composed.composerVersion,
    };

    const synonyms = await this.loadSynonyms(row);

    return {
      id: row.id,
      categoryKey: row.category_key,
      categoryName: row.category_name,
      city: row.city,
      state: row.state,
      composed,
      override,
      effective,
      synonyms,
      enrichedAt: row.enriched_at,
      enrichedBy: row.enriched_by ?? null,
      triggerSource: row.trigger_source,
      intelligenceProfileId: row.intelligence_profile_id ?? null,
      goldStandardProfileId: row.gold_standard_profile_id ?? null,
      composerVersion: row.composer_version ?? 1,
      overrideBy: row.override_by ?? null,
      overrideAt: row.override_at ?? null,
      bodyCopy: row.body_copy ?? null,
      shopperGuide: row.shopper_guide ?? null,
      faq: row.faq ?? null,
      context: row.context ?? null,
    };
  }

  private async resolveProfileForMarket(
    categoryKey: string,
    city: string | null,
    ctx?: RequestCtx,
  ): Promise<{ id: string; category_name: string; configuration_json: any } | null> {
    const service = IntelligenceProfileService.getInstance();
    const competitive = await service.resolve(categoryKey, 'competitive', city, null, ctx);
    if (competitive) return competitive;
    const emerging = await service.resolve(categoryKey, 'emerging', city, null, ctx);
    return emerging ?? null;
  }

  private toIntelligenceProfileSeoFields(
    profile: { id: string; configuration_json: any } | null,
  ): IntelligenceProfileSeoFields | null {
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
  ): GoldStandardSeoFields | null {
    if (!gold) return null;
    const cfg = gold.configuration_json || {};
    const expected = Array.isArray(cfg.expected_fields)
      ? (cfg.expected_fields as any[])
          .map((f: any) => (typeof f === 'string' ? f : f?.field || f?.name))
          .filter(Boolean)
      : undefined;
    return {
      profileId: gold.id,
      expectedFieldNames: expected,
    };
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Tenant listing operator override (Phase 4)
  // ─────────────────────────────────────────────────────────────────────────

  private async refreshDirectoryMaterializedViews(): Promise<void> {
    const views = [
      'directory_gbp_listings',
      'directory_category_products',
      'directory_gbp_stats',
      'directory_category_listings',
      'directory_category_stats',
    ];
    for (const view of views) {
      try {
        await this.prisma.$executeRawUnsafe(`REFRESH MATERIALIZED VIEW CONCURRENTLY ${view}`);
      } catch (err: any) {
        if (err?.code === '55000') {
          await this.prisma.$executeRawUnsafe(`REFRESH MATERIALIZED VIEW ${view}`);
        } else {
          logger.warn(`MV refresh skipped for ${view}`, undefined, { error: err?.message });
        }
      }
    }
  }

  private async composeTenantListingPacket(
    listing: any,
    ctx?: RequestCtx,
  ): Promise<SeedSeoPacket> {
    const category = listing.primary_category || '';
    const city = listing.city || '';
    const state = listing.state || '';
    const profile = await this.resolveProfileForMarket(
      normalizeCategoryKey(category),
      normalizeReferenceCity(city, state),
      ctx,
    );
    const goldStandard = state
      ? await IntelligenceProfileService.getInstance().resolveGoldStandard(
          normalizeCategoryKey(category),
          null,
          normalizeReferenceCity(city, state),
          normalizeReferenceState(state),
          ctx,
        )
      : null;

    const campaign: CampaignSeoFields = {
      businessName: listing.business_name || 'Business',
      category,
      addressCity: listing.city || null,
      addressState: listing.state || null,
    };

    return buildSeedSeoPacket({
      campaign,
      audit: null,
      intelligenceProfile: this.toIntelligenceProfileSeoFields(profile),
      goldStandard: this.toGoldStandardSeoFields(goldStandard),
    });
  }

  async getTenantSeoState(
    tenantId: string,
    ctx?: RequestCtx,
  ): Promise<{
    tenantId: string;
    listingId: string;
    ownerAuthored: { description: boolean; keywords: boolean };
    composed: { description: string; keywords: string[] };
    current: {
      description: string | null;
      keywords: string[];
      seoDescription: string | null;
      seoKeywords: string[];
    };
    lastEnrichment: any | null;
    disclosure: string;
  }> {
    const [listing, settings] = await Promise.all([
      this.prisma.directory_listings_list.findFirst({ where: { tenant_id: tenantId } }),
      this.prisma.directory_settings_list.findUnique({ where: { tenant_id: tenantId } }),
    ]);
    if (!listing) {
      throw new Error('listing_not_found');
    }

    const latestLog = await this.prisma.directory_listing_enrichment_log.findFirst({
      where: { listing_id: listing.id },
      orderBy: { enriched_at: 'desc' },
    });

    const ownerValues = latestLog?.trigger_source === 'owner_edit' ? (latestLog.fields_values as any) || {} : {};
    const ownerAuthored = {
      description: ownerValues.description !== undefined && ownerValues.description !== null,
      keywords: Array.isArray(ownerValues.keywords) && ownerValues.keywords.length > 0,
    };

    const packet = await this.composeTenantListingPacket(listing, ctx);

    return {
      tenantId,
      listingId: listing.id,
      ownerAuthored,
      composed: { description: packet.description, keywords: packet.keywords },
      current: {
        description: listing.description ?? null,
        keywords: listing.keywords ?? [],
        seoDescription: settings?.seo_description ?? null,
        seoKeywords: settings?.seo_keywords ?? [],
      },
      lastEnrichment: latestLog,
      disclosure: DISCLOSURE_SENTENCE,
    };
  }

  async overrideTenantSeo(
    tenantId: string,
    opts: {
      seo_description?: string;
      seo_keywords?: string[];
      reset_description?: boolean;
      reset_keywords?: boolean;
    },
    overrideBy?: string | null,
    ctx?: RequestCtx,
  ): Promise<any> {
    const listing = await this.prisma.directory_listings_list.findFirst({
      where: { tenant_id: tenantId },
    });
    if (!listing) {
      throw new Error('listing_not_found');
    }

    const latestLog = await this.prisma.directory_listing_enrichment_log.findFirst({
      where: { listing_id: listing.id },
      orderBy: { enriched_at: 'desc' },
    });

    const ownerValues = latestLog?.trigger_source === 'owner_edit' ? (latestLog.fields_values as any) || {} : {};
    const ownerDescription = ownerValues.description !== undefined && ownerValues.description !== null;
    const ownerKeywords = Array.isArray(ownerValues.keywords) && ownerValues.keywords.length > 0;

    const requestedDescription = opts.seo_description !== undefined || opts.reset_description;
    const requestedKeywords = opts.seo_keywords !== undefined || opts.reset_keywords;
    if (requestedDescription && ownerDescription) {
      throw new Error('owner_authored');
    }
    if (requestedKeywords && ownerKeywords) {
      throw new Error('owner_authored');
    }

    const packet = await this.composeTenantListingPacket(listing, ctx);

    let finalDescription = listing.description;
    let finalKeywords = listing.keywords ?? [];
    const projected: string[] = [];

    if (opts.reset_description) {
      finalDescription = packet.description;
      projected.push('description');
    } else if (opts.seo_description !== undefined) {
      if (opts.seo_description.length > 500) {
        throw new Error('description_too_long');
      }
      const withDisclosure = opts.seo_description.endsWith(DISCLOSURE_SENTENCE)
        ? opts.seo_description
        : opts.seo_description + DISCLOSURE_SENTENCE;
      finalDescription = withDisclosure;
      projected.push('description');
    }

    if (opts.reset_keywords) {
      finalKeywords = packet.keywords;
      projected.push('keywords');
    } else if (opts.seo_keywords !== undefined) {
      if (opts.seo_keywords.length > 10) {
        throw new Error('keywords_too_long');
      }
      finalKeywords = opts.seo_keywords;
      projected.push('keywords');
    }

    if (projected.length === 0) {
      return this.getTenantSeoState(tenantId, ctx);
    }

    await this.prisma.directory_listings_list.update({
      where: { id: listing.id },
      data: {
        description: finalDescription,
        keywords: finalKeywords,
        updated_at: new Date(),
      },
    });

    await this.prisma.directory_settings_list.upsert({
      where: { tenant_id: tenantId },
      update: {
        seo_description: finalDescription,
        seo_keywords: finalKeywords,
        updated_at: new Date(),
      },
      create: {
        id: tenantId,
        tenant_id: tenantId,
        seo_description: finalDescription,
        seo_keywords: finalKeywords,
        updated_at: new Date(),
      },
    });

    const triggerSource = opts.reset_description || opts.reset_keywords ? 'operator_reset' : 'operator_override';
    await this.prisma.directory_listing_enrichment_log.create({
      data: {
        id: generateListingEnrichmentLogId(),
        tenant_id: tenantId,
        listing_id: listing.id,
        category_key: normalizeCategoryKey(listing.primary_category || ''),
        city: listing.city || '',
        state: listing.state || '',
        fields_projected: projected,
        fields_skipped: [],
        fields_values: {
          description: projected.includes('description') ? finalDescription : null,
          keywords: projected.includes('keywords') ? finalKeywords : null,
        },
        intelligence_profile_id: packet.inputs.intelligenceProfileId,
        composer_version: packet.composerVersion,
        enriched_at: new Date(),
        enriched_by: overrideBy || null,
        trigger_source: triggerSource,
      },
    });

    audit({
      action: triggerSource === 'operator_reset' ? 'directory_enrichment.operator_reset' : 'directory_enrichment.operator_override',
      actor: overrideBy,
      actorType: 'user',
      payload: {
        tenantId,
        projected,
        reset: { description: opts.reset_description, keywords: opts.reset_keywords },
        override: { seo_description: opts.seo_description, seo_keywords: opts.seo_keywords },
      },
    });

    await this.refreshDirectoryMaterializedViews();

    return this.getTenantSeoState(tenantId, ctx);
  }
}

export default CategoryMarketEnrichmentService;
