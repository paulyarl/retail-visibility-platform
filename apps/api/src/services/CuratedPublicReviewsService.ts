/**
 * CuratedPublicReviewsService — analyst-curated verbatim third-party reviews
 * projected one-way from a Marketing Ops campaign onto the linked
 * seed/tenant's public surfaces (/place/[slug], /directory/[slug],
 * /tenant/[id]).
 *
 * Guardrails (spec §3):
 *  - Verbatim only: candidates must carry observed review text — audit themes
 *    and complaint summaries are never candidates.
 *  - Never writes to store_reviews (first-party) or gbp_reviews (OAuth sync).
 *    A later OAuth connect suppresses the Google subset publicly; the rows
 *    stay for provenance.
 *  - Dedupe by content_hash = sha256(platform + normalized text), unique per
 *    tenant — re-selecting the same review is a no-op.
 *
 * Spec: docs/LocalBiz/CURATED_PUBLIC_REVIEWS_PROJECTION_SPEC.md
 */
import { createHash } from 'crypto';
import { BaseService } from './BaseService';
import { prisma } from '../prisma';
import { logger } from '../logger';
import { audit } from '../audit';
import type { RequestCtx } from '../context';
import { ConflictError, NotFoundError } from '../middleware/errorHandler';
import { reviewIntakeSchema } from '../validators/review-intake.schema';
import { isStubBusinessAnalysisAudit } from '../lib/marketing-audits';
import { generateCuratedPublicReviewId } from '../lib/id-generator';
import DirectorySeedCampaignLinkService from './DirectorySeedCampaignLinkService';

export const REVIEW_INTAKE_TEMPLATE_ID = 'mpt-review-intake';

export const CURATED_REVIEW_SURFACES = ['place', 'directory', 'storefront'] as const;
export type CuratedReviewSurface = (typeof CURATED_REVIEW_SURFACES)[number];

export type CuratedReviewSourceKind = 'review_intake' | 'audit_payload' | 'analyst_entry' | 'prospect_snapshot';

export interface ReviewCandidate {
  candidateKey: string; // content_hash — stable dedupe key for the UI
  platform: string;
  authorName: string | null;
  rating: number | null;
  reviewText: string;
  reviewDate: string | null;
  reviewDateLabel?: string | null;
  ownerResponse: string | null;
  sourceKind: CuratedReviewSourceKind;
  sourceUrl: string | null;
  sourceExecutionId: string | null;
  sourceAuditId: string | null;
  accessedAt: string | null;
  alreadyPersisted: boolean;
}

export interface CuratedReviewRow {
  id: string;
  tenantId: string;
  seedId: string | null;
  campaignId: string | null;
  platform: string;
  authorName: string | null;
  rating: number | null;
  reviewText: string;
  reviewDate: string | null;
  reviewDateLabel: string | null;
  ownerResponse: string | null;
  sourceKind: string;
  sourceUrl: string | null;
  sourceExecutionId: string | null;
  sourceAuditId: string | null;
  accessedAt: string;
  contentHash: string;
  displayOrder: number;
  showOnPublic: boolean;
  surfaces: string[];
  curatedBy: string;
  curatedAt: string;
}

export interface PersistReviewInput {
  platform: string;
  authorName?: string | null;
  rating?: number | null;
  reviewText: string;
  reviewDate?: string | null;
  reviewDateLabel?: string | null;
  ownerResponse?: string | null;
  sourceKind: CuratedReviewSourceKind;
  sourceUrl?: string | null;
  sourceExecutionId?: string | null;
  sourceAuditId?: string | null;
  accessedAt?: string | null;
  displayOrder?: number;
}

const PLATFORM_ALIASES: Record<string, string> = {
  google: 'google',
  'google maps': 'google',
  'google business': 'google',
  gbp: 'google',
  yelp: 'yelp',
  facebook: 'facebook',
  fb: 'facebook',
  nextdoor: 'nextdoor',
  bbb: 'bbb',
  'better business bureau': 'bbb',
  tripadvisor: 'tripadvisor',
  'trip advisor': 'tripadvisor',
};

function normalizePlatform(raw: string | null | undefined): string {
  const key = (raw ?? '').trim().toLowerCase();
  if (!key) return 'other';
  const aliased = PLATFORM_ALIASES[key] ?? key;
  // Keep simple slugs (angi, trustpilot, thumbtack) — anything messier collapses.
  return /^[a-z0-9_.-]{1,40}$/.test(aliased) ? aliased : 'other';
}

/** Whitespace/case-insensitive text normalization for content dedupe. */
function normalizeReviewText(text: string): string {
  return text.toLowerCase().replace(/\s+/g, ' ').trim();
}

export function reviewContentHash(platform: string, text: string): string {
  return createHash('sha256')
    .update(`${normalizePlatform(platform)}|${normalizeReviewText(text)}`)
    .digest('hex');
}

/** Defensive date parse — intake dates arrive as free text; null when unparseable. */
function toIsoDate(raw: unknown): string | null {
  if (raw == null || raw === '') return null;
  const d = raw instanceof Date ? raw : new Date(String(raw));
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

/**
 * Relative/free-text review dates ("a year ago", "2 months ago") can't fill the
 * review_date Date column directly — resolve them to MONTH precision anchored
 * on the access date so the public "X ago" label stays truthful over time.
 * Unparseable values keep the verbatim label for display instead of dropping.
 */
function splitReviewDateLabel(raw: unknown): string | null {
  if (raw == null || raw === '') return null;
  if (toIsoDate(raw)) return null;
  const s = String(raw).trim();
  return s ? s.slice(0, 80) : null;
}

const RELATIVE_DATE_RE =
  /(?:(\d+|a|an)\s+)?(hour|day|week|month|year)s?\s+ago|yesterday|today/i;

/**
 * Resolve a relative review-date label to a month-precision ISO date
 * (YYYY-MM-01) anchored on `anchor` (the access/persist date). Returns null
 * for ISO-parseable input (handled by toIsoDate) and unrecognized text.
 */
function resolveRelativeReviewDate(raw: unknown, anchor: Date): string | null {
  if (raw == null || raw === '') return null;
  if (toIsoDate(raw)) return null;
  const s = String(raw).trim().toLowerCase();
  if (!s) return null;

  let months = 0;
  if (/^yesterday$/.test(s)) months = 0;
  else if (/^today$/.test(s)) months = 0;
  else {
    const m = RELATIVE_DATE_RE.exec(s);
    if (!m) return null;
    const qty = m[1] == null || m[1] === 'a' || m[1] === 'an' ? 1 : parseInt(m[1], 10);
    if (!Number.isFinite(qty)) return null;
    switch (m[2]) {
      case 'hour':
      case 'day':
      case 'week':
        months = 0;
        break;
      case 'month':
        months = qty;
        break;
      case 'year':
        months = qty * 12;
        break;
      default:
        return null;
    }
  }

  const d = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() - months, 1));
  return d.toISOString().slice(0, 10);
}

/** Effective review_date ISO for a persist row: ISO input wins, else relative label → month precision. */
function effectiveReviewDateIso(r: PersistReviewInput, anchor: Date): string | null {
  return toIsoDate(r.reviewDate) ?? resolveRelativeReviewDate(r.reviewDate ?? r.reviewDateLabel, anchor);
}

function rowToCurated(r: any): CuratedReviewRow {
  return {
    id: r.id,
    tenantId: r.tenant_id,
    seedId: r.seed_id ?? null,
    campaignId: r.campaign_id ?? null,
    platform: r.platform,
    authorName: r.author_name ?? null,
    rating: r.rating ?? null,
    reviewText: r.review_text,
    reviewDate: toIsoDate(r.review_date),
    reviewDateLabel: r.review_date_label ?? null,
    ownerResponse: r.owner_response ?? null,
    sourceKind: r.source_kind,
    sourceUrl: r.source_url ?? null,
    sourceExecutionId: r.source_execution_id ?? null,
    sourceAuditId: r.source_audit_id ?? null,
    accessedAt: toIsoDate(r.accessed_at) ?? '',
    contentHash: r.content_hash,
    displayOrder: r.display_order ?? 0,
    showOnPublic: !!r.show_on_public,
    surfaces: Array.isArray(r.surfaces) ? r.surfaces : [],
    curatedBy: r.curated_by,
    curatedAt: r.curated_at ? new Date(r.curated_at).toISOString() : '',
  };
}

class CuratedPublicReviewsService extends BaseService {
  private static instance: CuratedPublicReviewsService;

  private constructor() { super(); }

  static getInstance(): CuratedPublicReviewsService {
    if (!CuratedPublicReviewsService.instance) {
      CuratedPublicReviewsService.instance = new CuratedPublicReviewsService();
    }
    return CuratedPublicReviewsService.instance;
  }

  // ========================================================================
  // CANDIDATE DISCOVERY — read-only aggregation over campaign artifacts (§5.1)
  // ========================================================================

  async listCandidates(campaignId: string, ctx?: RequestCtx): Promise<{
    candidates: ReviewCandidate[];
    linkedSeed: {
      seedId: string;
      tenantId: string;
      slug: string | null;
      publicUrl: string | null;
      status: string;
      isPublished: boolean;
    } | null;
    persistedCount: number;
  }> {
    const campaign = await prisma.mkt_campaigns_list.findUnique({
      where: { id: campaignId },
      select: { id: true, tenant_id: true },
    });
    if (!campaign) throw new NotFoundError(`Campaign ${campaignId} not found`);

    const candidates: ReviewCandidate[] = [];
    const seen = new Set<string>();
    const push = (c: Omit<ReviewCandidate, 'candidateKey' | 'alreadyPersisted'>) => {
      const text = (c.reviewText ?? '').trim();
      if (!text) return;
      // Owner-authored entries are replies, not customer voice — exclude from
      // the testimonial pool (Google marks them "(Owner)").
      if (/\(owner\)\s*$/i.test((c.authorName ?? '').trim())) return;
      // Truncated excerpts ("... More") are not verbatim text.
      if (/(\.{2,}|…)\s*more\s*$/i.test(text)) return;
      const key = reviewContentHash(c.platform, text);
      if (seen.has(key)) return;
      seen.add(key);
      candidates.push({ ...c, reviewText: text, candidateKey: key, alreadyPersisted: false });
    };

    // 1. Latest completed review_intake execution — verbatim reviews[] +
    //    testimonials[] (quote → text). The execution row supplies
    //    source_execution_id + accessed_at provenance.
    const intakeExec = await prisma.mkt_prompt_executions_list.findFirst({
      where: { campaign_id: campaignId, template_id: REVIEW_INTAKE_TEMPLATE_ID, status: 'completed' },
      orderBy: { executed_at: 'desc' },
      select: { id: true, raw_output: true, executed_at: true },
    });
    if (intakeExec?.raw_output) {
      const parsed = reviewIntakeSchema.safeParse(
        typeof intakeExec.raw_output === 'string'
          ? safeJson(intakeExec.raw_output)
          : intakeExec.raw_output,
      );
      const accessedAt = intakeExec.executed_at ? toIsoDate(intakeExec.executed_at) : null;
      if (parsed.success) {
        for (const r of parsed.data.reviews ?? []) {
          push({
            platform: normalizePlatform(r.platform),
            authorName: r.author ?? null,
            rating: r.rating ?? null,
            reviewText: r.text ?? '',
            reviewDate: toIsoDate(r.date),
            reviewDateLabel: splitReviewDateLabel(r.date),
            ownerResponse: r.owner_response ?? null,
            sourceKind: 'review_intake',
            sourceUrl: null,
            sourceExecutionId: intakeExec.id,
            sourceAuditId: null,
            accessedAt,
          });
        }
        for (const t of parsed.data.testimonials ?? []) {
          push({
            platform: normalizePlatform(t.platform),
            authorName: t.author ?? null,
            rating: t.rating ?? null,
            reviewText: t.quote ?? '',
            reviewDate: toIsoDate(t.date),
            reviewDateLabel: splitReviewDateLabel(t.date),
            ownerResponse: null,
            sourceKind: 'review_intake',
            sourceUrl: null,
            sourceExecutionId: intakeExec.id,
            sourceAuditId: null,
            accessedAt,
          });
        }
      }
    }

    // 2. Latest non-stub business_analysis audit — platforms.{p}.reviews[]
    //    entries carrying verbatim text. Themes/complaint summaries are NOT
    //    verbatim proof and are excluded by construction.
    const audits = await prisma.mkt_audits_list.findMany({
      where: { campaign_id: campaignId, platform: 'business_analysis' },
      orderBy: { created_at: 'desc' },
      take: 10,
    }).catch(() => []);
    const auditRow = (audits ?? []).find((a: any) => !isStubBusinessAnalysisAudit(a)) ?? null;
    if (auditRow?.audit_data) {
      const platforms = (auditRow.audit_data as any).platforms ?? {};
      const accessedAt = toIsoDate(auditRow.created_at);
      for (const pkey of Object.keys(platforms)) {
        const pdata = platforms[pkey];
        if (!pdata || typeof pdata !== 'object') continue;
        const reviews = Array.isArray(pdata.reviews) ? pdata.reviews : [];
        for (const r of reviews) {
          const text = String(r?.text ?? r?.comment ?? r?.review_text ?? '').trim();
          push({
            platform: normalizePlatform(r?.platform ?? pkey),
            authorName: r?.author ?? r?.author_name ?? r?.reviewer_name ?? null,
            rating: typeof r?.rating === 'number' ? r.rating : null,
            reviewText: text,
            reviewDate: toIsoDate(r?.date ?? r?.created_at ?? r?.review_date),
            reviewDateLabel: splitReviewDateLabel(r?.date ?? r?.created_at ?? r?.review_date),
            ownerResponse: r?.owner_response ?? r?.ownerResponse ?? null,
            sourceKind: 'audit_payload',
            sourceUrl: typeof pdata.profile_url === 'string' ? pdata.profile_url : null,
            sourceExecutionId: null,
            sourceAuditId: auditRow.id,
            accessedAt,
          });
        }
      }
    }

    // 3. Linked seed/tenant status + which candidates are already persisted.
    const seedId = await DirectorySeedCampaignLinkService.resolveSeedIdForCampaign(campaignId);
    let linkedSeed: {
      seedId: string; tenantId: string; slug: string | null;
      publicUrl: string | null; status: string; isPublished: boolean;
    } | null = null;
    if (seedId) {
      const seeds = await DirectorySeedCampaignLinkService.listSeedsForCampaign(campaignId);
      const s = seeds.find((x) => x.seedId === seedId) ?? seeds[0];
      if (s) {
        linkedSeed = {
          seedId: s.seedId,
          tenantId: s.tenantId,
          slug: s.slug,
          publicUrl: s.publicUrl,
          status: s.status,
          isPublished: s.isPublished,
        };
      }
    }

    const persisted = await prisma.curated_public_reviews.findMany({
      where: { campaign_id: campaignId },
      select: { content_hash: true },
    });
    const persistedHashes = new Set(persisted.map((p) => p.content_hash));
    for (const c of candidates) c.alreadyPersisted = persistedHashes.has(c.candidateKey);

    // Best-first default sort: rating desc (nulls last), then most recent.
    candidates.sort((a, b) =>
      (b.rating ?? -1) - (a.rating ?? -1) ||
      (b.reviewDate ?? '').localeCompare(a.reviewDate ?? ''),
    );

    logger.info('CuratedPublicReviewsService.listCandidates', ctx, {
      campaignId, candidates: candidates.length, persisted: persistedHashes.size,
    });

    return { candidates, linkedSeed, persistedCount: persisted.length };
  }

  // ========================================================================
  // PERSIST & PROJECT (§5.2)
  // ========================================================================

  async persist(
    campaignId: string,
    payload: {
      seedId?: string;
      tenantId?: string;
      surfaces?: CuratedReviewSurface[];
      reviews: PersistReviewInput[];
    },
    ctx?: RequestCtx,
  ): Promise<{
    inserted: number;
    skipped: number;
    tenantId: string;
    seedId: string | null;
    publicUrl: string | null;
  }> {
    const campaign = await prisma.mkt_campaigns_list.findUnique({
      where: { id: campaignId },
      select: { id: true, tenant_id: true },
    });
    if (!campaign) throw new NotFoundError(`Campaign ${campaignId} not found`);

    const seedId = payload.seedId ?? await DirectorySeedCampaignLinkService.resolveSeedIdForCampaign(campaignId);
    let tenantId = payload.tenantId ?? null;
    if (!tenantId && seedId) {
      const seedRows = await prisma.$queryRaw<any[]>`
        SELECT tenant_id FROM directory_presence_seeds WHERE id = ${seedId} LIMIT 1
      `;
      tenantId = seedRows[0]?.tenant_id ?? null;
    }
    if (!tenantId) tenantId = campaign.tenant_id ?? null;
    if (!tenantId) {
      throw new ConflictError(
        'no_linked_target — this campaign has no linked place listing or tenant yet. Add it to a place listing (or pass tenantId) before projecting reviews.',
      );
    }

    const surfaces = (payload.surfaces?.length ? payload.surfaces : [...CURATED_REVIEW_SURFACES])
      .filter((s) => (CURATED_REVIEW_SURFACES as readonly string[]).includes(s));

    let inserted = 0;
    let skipped = 0;
    for (const [i, r] of payload.reviews.entries()) {
      const text = (r.reviewText ?? '').trim();
      // Skip empty text, owner-authored entries (replies, not customer voice),
      // and truncated excerpts ("... More") that are not verbatim reviews.
      if (!text || /\(owner\)\s*$/i.test((r.authorName ?? '').trim()) || /(\.{2,}|…)\s*more\s*$/i.test(text)) {
        skipped++; continue;
      }
      const platform = normalizePlatform(r.platform);
      const rating = typeof r.rating === 'number' && r.rating >= 1 && r.rating <= 5 ? Math.round(r.rating) : null;
      const accessedDate = toIsoDate(r.accessedAt) ? new Date(toIsoDate(r.accessedAt)!) : new Date();
      const reviewDateIso = effectiveReviewDateIso(r, accessedDate);
      const created = await prisma.curated_public_reviews.createMany({
        data: [{
          id: generateCuratedPublicReviewId(),
          tenant_id: tenantId,
          seed_id: seedId ?? null,
          campaign_id: campaignId,
          platform,
          author_name: r.authorName ?? null,
          rating,
          review_text: text,
          review_date: reviewDateIso ? new Date(reviewDateIso) : null,
          review_date_label: r.reviewDateLabel ?? splitReviewDateLabel(r.reviewDate ?? r.reviewDateLabel),
          owner_response: r.ownerResponse ?? null,
          source_kind: r.sourceKind,
          source_url: r.sourceUrl ?? null,
          source_execution_id: r.sourceExecutionId ?? null,
          source_audit_id: r.sourceAuditId ?? null,
          accessed_at: accessedDate,
          content_hash: reviewContentHash(platform, text),
          display_order: r.displayOrder ?? i,
          show_on_public: true,
          surfaces,
          curated_by: ctx?.userId ?? 'operator',
        }],
        skipDuplicates: true,
      });
      created.count > 0 ? inserted++ : skipped++;
    }

    if (seedId) {
      await this.refreshSeedProvenance(seedId, campaignId, ctx);
    }

    audit({
      actor: ctx?.userId,
      actorType: 'user',
      action: 'curated_public_reviews.persist',
      payload: { campaignId, tenantId, seedId, inserted, skipped, surfaces },
    });

    let publicUrl: string | null = null;
    if (seedId) {
      const slugRows = await prisma.$queryRaw<any[]>`
        SELECT dl.slug FROM directory_presence_seeds dps
        JOIN directory_listings_list dl ON dl.id = dps.listing_id
        WHERE dps.id = ${seedId} LIMIT 1
      `;
      publicUrl = slugRows[0]?.slug ? `/place/${slugRows[0].slug}` : null;
    }

    return { inserted, skipped, tenantId, seedId: seedId ?? null, publicUrl };
  }

  // ========================================================================
  // TENANT (MERCHANT) LANE — testimonial_display capability
  // Merchant-owned rows carry campaign_id = NULL; operator rows keep theirs.
  // ========================================================================

  /**
   * Candidate evidence for a merchant's own business: the verbatim review
   * pools gathered across the tenant's marketing-ops campaigns (review
   * intake executions + business_analysis audit platforms).
   */
  async listCandidatesForTenant(tenantId: string, ctx?: RequestCtx): Promise<{
    candidates: ReviewCandidate[];
    persistedCount: number;
  }> {
    const campaigns = await prisma.mkt_campaigns_list.findMany({
      where: { tenant_id: tenantId },
      select: { id: true },
      take: 10,
      orderBy: { created_at: 'desc' },
    });

    const merged = new Map<string, ReviewCandidate>();
    for (const c of campaigns) {
      try {
        const { candidates } = await this.listCandidates(c.id, ctx);
        for (const cand of candidates) {
          if (!merged.has(cand.candidateKey)) merged.set(cand.candidateKey, cand);
        }
      } catch {
        // Skip campaigns that fail to resolve — best-effort aggregation.
      }
    }

    const persisted = await prisma.curated_public_reviews.findMany({
      where: { tenant_id: tenantId },
      select: { content_hash: true },
    });
    const persistedHashes = new Set(persisted.map((p) => p.content_hash));
    const candidates = [...merged.values()];
    for (const c of candidates) c.alreadyPersisted = persistedHashes.has(c.candidateKey);

    candidates.sort((a, b) =>
      (b.rating ?? -1) - (a.rating ?? -1) ||
      (b.reviewDate ?? '').localeCompare(a.reviewDate ?? ''),
    );

    logger.info('CuratedPublicReviewsService.listCandidatesForTenant', ctx, {
      tenantId, candidates: candidates.length, persisted: persistedHashes.size,
    });

    return { candidates, persistedCount: persisted.length };
  }

  /**
   * Merchant-side persist — same verbatim/dedupe contract as `persist`, but
   * the row is owned by the tenant (campaign_id NULL, seed resolved from the
   * tenant's published listing when present).
   */
  async persistForTenant(
    tenantId: string,
    payload: {
      surfaces?: CuratedReviewSurface[];
      reviews: PersistReviewInput[];
    },
    ctx?: RequestCtx,
  ): Promise<{ inserted: number; skipped: number; tenantId: string }> {
    const tenant = await prisma.tenants.findUnique({
      where: { id: tenantId },
      select: { id: true },
    });
    if (!tenant) throw new NotFoundError(`Tenant ${tenantId} not found`);

    const seedRows = await prisma.$queryRaw<any[]>`
      SELECT id FROM directory_presence_seeds WHERE tenant_id = ${tenantId} LIMIT 1
    `;
    const seedId: string | null = seedRows[0]?.id ?? null;

    const surfaces = (payload.surfaces?.length ? payload.surfaces : [...CURATED_REVIEW_SURFACES])
      .filter((s) => (CURATED_REVIEW_SURFACES as readonly string[]).includes(s));

    let inserted = 0;
    let skipped = 0;
    for (const [i, r] of payload.reviews.entries()) {
      const text = (r.reviewText ?? '').trim();
      if (!text || /\(owner\)\s*$/i.test((r.authorName ?? '').trim()) || /(\.{2,}|…)\s*more\s*$/i.test(text)) {
        skipped++; continue;
      }
      const platform = normalizePlatform(r.platform);
      const rating = typeof r.rating === 'number' && r.rating >= 1 && r.rating <= 5 ? Math.round(r.rating) : null;
      const accessedDate = toIsoDate(r.accessedAt) ? new Date(toIsoDate(r.accessedAt)!) : new Date();
      const reviewDateIso = effectiveReviewDateIso(r, accessedDate);
      const created = await prisma.curated_public_reviews.createMany({
        data: [{
          id: generateCuratedPublicReviewId(),
          tenant_id: tenantId,
          seed_id: seedId,
          campaign_id: null,
          platform,
          author_name: r.authorName ?? null,
          rating,
          review_text: text,
          review_date: reviewDateIso ? new Date(reviewDateIso) : null,
          review_date_label: r.reviewDateLabel ?? splitReviewDateLabel(r.reviewDate ?? r.reviewDateLabel),
          owner_response: r.ownerResponse ?? null,
          source_kind: r.sourceKind,
          source_url: r.sourceUrl ?? null,
          source_execution_id: r.sourceExecutionId ?? null,
          source_audit_id: r.sourceAuditId ?? null,
          accessed_at: accessedDate,
          content_hash: reviewContentHash(platform, text),
          display_order: r.displayOrder ?? i,
          show_on_public: true,
          surfaces,
          curated_by: ctx?.userId ?? 'merchant',
        }],
        skipDuplicates: true,
      });
      created.count > 0 ? inserted++ : skipped++;
    }

    if (seedId) {
      await this.refreshSeedProvenance(seedId, null, ctx);
    }

    audit({
      actor: ctx?.userId,
      actorType: 'user',
      action: 'curated_public_reviews.persist_tenant',
      payload: { tenantId, seedId, inserted, skipped, surfaces },
    });

    return { inserted, skipped, tenantId };
  }

  // ========================================================================
  // SEED LANE — operator curates per-seed during market deployment so the
  // listing launches with testimonials. Candidates = the seed's linked
  // campaign evidence + the prospect-queue snapshot's platform reviews.
  // ========================================================================

  async listCandidatesForSeed(seedId: string, ctx?: RequestCtx): Promise<{
    candidates: ReviewCandidate[];
    persistedCount: number;
  }> {
    const seed = await prisma.directory_presence_seeds.findUnique({
      where: { id: seedId },
      select: { id: true, tenant_id: true },
    });
    if (!seed) throw new NotFoundError(`Seed ${seedId} not found`);

    const merged = new Map<string, ReviewCandidate>();
    const push = (c: ReviewCandidate) => { if (!merged.has(c.candidateKey)) merged.set(c.candidateKey, c); };

    // 1. Linked campaign evidence (intake executions + audits).
    const links = await prisma.directory_seed_campaign_links.findMany({
      where: { seed_id: seedId },
      select: { campaign_id: true },
      take: 10,
    }).catch(() => [] as { campaign_id: string }[]);
    for (const l of links) {
      try {
        const { candidates } = await this.listCandidates(l.campaign_id, ctx);
        for (const c of candidates) push(c);
      } catch { /* best-effort */ }
    }

    // 2. Prospect-queue snapshot — business_snapshot.platforms.{p}.reviews[].
    const prospect = await prisma.mkt_prospect_queue.findFirst({
      where: { seed_id: seedId },
      select: { business_snapshot: true, updated_at: true },
      orderBy: { created_at: 'desc' },
    }).catch(() => null);
    const snap = (prospect?.business_snapshot ?? null) as any;
    const snapPlatforms = snap?.platforms ?? {};
    for (const pkey of Object.keys(snapPlatforms)) {
      const pdata = snapPlatforms[pkey];
      if (!pdata || typeof pdata !== 'object') continue;
      const reviews = Array.isArray(pdata.reviews) ? pdata.reviews : [];
      for (const r of reviews) {
        const text = String(r?.text ?? r?.comment ?? r?.review_text ?? '').trim();
        if (!text) continue;
        const key = reviewContentHash(normalizePlatform(r?.platform ?? pkey), text);
        push({
          candidateKey: key,
          platform: normalizePlatform(r?.platform ?? pkey),
          authorName: r?.author ?? r?.author_name ?? r?.reviewer_name ?? null,
          rating: typeof r?.rating === 'number' ? r.rating : null,
          reviewText: text,
          reviewDate: toIsoDate(r?.date ?? r?.created_at ?? r?.review_date),
          reviewDateLabel: splitReviewDateLabel(r?.date ?? r?.created_at ?? r?.review_date),
          ownerResponse: r?.owner_response ?? r?.ownerResponse ?? null,
          sourceKind: 'prospect_snapshot',
          sourceUrl: typeof pdata.profile_url === 'string' ? pdata.profile_url : null,
          sourceExecutionId: null,
          sourceAuditId: null,
          accessedAt: toIsoDate(prospect?.updated_at),
          alreadyPersisted: false,
        });
      }
    }

    const persisted = await prisma.curated_public_reviews.findMany({
      where: { seed_id: seedId },
      select: { content_hash: true },
    });
    const persistedHashes = new Set(persisted.map((p) => p.content_hash));
    const candidates = [...merged.values()];
    for (const c of candidates) c.alreadyPersisted = persistedHashes.has(c.candidateKey);

    candidates.sort((a, b) =>
      (b.rating ?? -1) - (a.rating ?? -1) ||
      (b.reviewDate ?? '').localeCompare(a.reviewDate ?? ''),
    );

    return { candidates, persistedCount: persisted.length };
  }

  /**
   * Operator persist onto a specific seed — the market-deployment dressing
   * path. campaign_id carries the linked campaign as provenance when present.
   */
  async persistForSeed(
    seedId: string,
    payload: {
      surfaces?: CuratedReviewSurface[];
      reviews: PersistReviewInput[];
    },
    ctx?: RequestCtx,
  ): Promise<{ inserted: number; skipped: number; seedId: string; tenantId: string }> {
    const seed = await prisma.directory_presence_seeds.findUnique({
      where: { id: seedId },
      select: { id: true, tenant_id: true },
    });
    if (!seed) throw new NotFoundError(`Seed ${seedId} not found`);

    const link = await prisma.directory_seed_campaign_links.findFirst({
      where: { seed_id: seedId },
      select: { campaign_id: true },
    }).catch(() => null);

    const surfaces = (payload.surfaces?.length ? payload.surfaces : [...CURATED_REVIEW_SURFACES])
      .filter((s) => (CURATED_REVIEW_SURFACES as readonly string[]).includes(s));

    let inserted = 0;
    let skipped = 0;
    for (const [i, r] of payload.reviews.entries()) {
      const text = (r.reviewText ?? '').trim();
      if (!text || /\(owner\)\s*$/i.test((r.authorName ?? '').trim()) || /(\.{2,}|…)\s*more\s*$/i.test(text)) {
        skipped++; continue;
      }
      const platform = normalizePlatform(r.platform);
      const rating = typeof r.rating === 'number' && r.rating >= 1 && r.rating <= 5 ? Math.round(r.rating) : null;
      const accessedDate = toIsoDate(r.accessedAt) ? new Date(toIsoDate(r.accessedAt)!) : new Date();
      const reviewDateIso = effectiveReviewDateIso(r, accessedDate);
      const created = await prisma.curated_public_reviews.createMany({
        data: [{
          id: generateCuratedPublicReviewId(),
          tenant_id: seed.tenant_id,
          seed_id: seedId,
          campaign_id: link?.campaign_id ?? null,
          platform,
          author_name: r.authorName ?? null,
          rating,
          review_text: text,
          review_date: reviewDateIso ? new Date(reviewDateIso) : null,
          review_date_label: r.reviewDateLabel ?? splitReviewDateLabel(r.reviewDate ?? r.reviewDateLabel),
          owner_response: r.ownerResponse ?? null,
          source_kind: r.sourceKind,
          source_url: r.sourceUrl ?? null,
          source_execution_id: r.sourceExecutionId ?? null,
          source_audit_id: r.sourceAuditId ?? null,
          accessed_at: accessedDate,
          content_hash: reviewContentHash(platform, text),
          display_order: r.displayOrder ?? i,
          show_on_public: true,
          surfaces,
          curated_by: ctx?.userId ?? 'operator',
        }],
        skipDuplicates: true,
      });
      created.count > 0 ? inserted++ : skipped++;
    }

    await this.refreshSeedProvenance(seedId, link?.campaign_id ?? null, ctx);

    audit({
      actor: ctx?.userId,
      actorType: 'user',
      action: 'curated_public_reviews.persist_seed',
      payload: { seedId, tenantId: seed.tenant_id, campaignId: link?.campaign_id, inserted, skipped, surfaces },
    });

    return { inserted, skipped, seedId, tenantId: seed.tenant_id };
  }

  async listForTenant(tenantId: string): Promise<CuratedReviewRow[]> {
    const rows = await prisma.$queryRaw<any[]>`
      SELECT * FROM curated_public_reviews
      WHERE tenant_id = ${tenantId}
      ORDER BY display_order ASC, review_date DESC NULLS LAST, curated_at ASC
    `;
    return rows.map(rowToCurated);
  }

  /**
   * Merchant guard — tenants may only mutate rows they own
   * (tenant_id match AND campaign_id NULL; operator-curated rows are
   * read-only in the merchant lane).
   */
  private async requireMerchantOwned(id: string, tenantId: string) {
    const existing = await prisma.curated_public_reviews.findUnique({ where: { id } });
    if (!existing || existing.tenant_id !== tenantId) {
      throw new NotFoundError(`curated review ${id} not found`);
    }
    if (existing.campaign_id) {
      throw new ConflictError('operator-managed review — contact support to change it');
    }
    return existing;
  }

  async updateForTenant(
    id: string,
    tenantId: string,
    patch: {
      showOnPublic?: boolean;
      surfaces?: CuratedReviewSurface[];
      displayOrder?: number;
      sourceUrl?: string | null;
    },
    ctx?: RequestCtx,
  ): Promise<CuratedReviewRow> {
    await this.requireMerchantOwned(id, tenantId);
    return this.update(id, patch, ctx);
  }

  async removeForTenant(id: string, tenantId: string, ctx?: RequestCtx): Promise<void> {
    await this.requireMerchantOwned(id, tenantId);
    return this.remove(id, ctx);
  }

  /**
   * Execution-import processing lane — persist a validated
   * `curated_review_selection` output produced by the
   * `mpt-curated-review-selection` prompt (internal run or external import).
   * The execution row is the lineage anchor: every persisted review carries
   * `source_execution_id` back to it.
   *
   * Best-effort contract — callers (post-import/post-run hooks) wrap this in
   * try/catch so a persist failure never fails the execution import.
   */
  async persistFromSelection(
    campaignId: string,
    parsedJson: any,
    executionId: string,
    ctx?: RequestCtx,
  ): Promise<{ inserted: number; skipped: number }> {
    const selected = Array.isArray(parsedJson?.selected_reviews) ? parsedJson.selected_reviews : [];
    if (selected.length === 0) return { inserted: 0, skipped: 0 };

    const result = await this.persist(campaignId, {
      surfaces: Array.isArray(parsedJson?.surfaces) ? parsedJson.surfaces : undefined,
      reviews: selected.map((r: any, i: number) => ({
        platform: r.platform,
        authorName: r.author ?? null,
        rating: r.rating ?? null,
        reviewText: r.text,
        reviewDate: r.date ?? null,
        ownerResponse: r.owner_response ?? null,
        // The selection prompt curates already-collected evidence — mark the
        // lineage as review_intake-derived unless the row cites an audit.
        sourceKind: 'review_intake' as const,
        sourceUrl: r.source_url ?? null,
        sourceExecutionId: executionId,
        accessedAt: null,
        displayOrder: r.display_order ?? i,
      })),
    }, ctx);

    logger.info('CuratedPublicReviewsService.persistFromSelection', ctx, {
      campaignId, executionId, inserted: result.inserted, skipped: result.skipped,
    });
    return { inserted: result.inserted, skipped: result.skipped };
  }

  /**
   * §4.2 — summary provenance row on the seed so getSeedDetail / the
   * provenance ledger stays consistent with every other projected field.
   */
  async refreshSeedProvenance(seedId: string, campaignId: string | null, ctx?: RequestCtx): Promise<void> {
    const rows = await prisma.$queryRaw<any[]>`
      SELECT tenant_id FROM directory_presence_seeds WHERE id = ${seedId} LIMIT 1
    `;
    const tenantId = rows[0]?.tenant_id;
    if (!tenantId) return;

    const stats = await prisma.$queryRaw<any[]>`
      SELECT count(*)::int AS n, coalesce(array_agg(DISTINCT platform), '{}') AS platforms
      FROM curated_public_reviews
      WHERE seed_id = ${seedId}
    `;
    const n = stats[0]?.n ?? 0;
    const platforms: string[] = stats[0]?.platforms ?? [];
    const value = n > 0
      ? `${n} curated review${n === 1 ? '' : 's'} (${platforms.join(', ')})`
      : '0 curated reviews';
    const sourceUrl = campaignId
      ? `/settings/admin/marketing-ops/campaigns/${campaignId}`
      : null;
    const provenanceId = `curated_reviews-${seedId}-${campaignId ?? 'ops'}`.substring(0, 60);

    await prisma.$executeRaw`
      INSERT INTO directory_field_provenance (
        id, seed_id, tenant_id, field_key, value,
        source_name, source_url, accessed_at, confidence, show_on_public,
        override_by, override_at, created_at, updated_at
      ) VALUES (
        ${provenanceId}, ${seedId}, ${tenantId}, 'curated_reviews', ${value},
        'linked_campaign', ${sourceUrl}, now(), 'high', true,
        ${ctx?.userId ?? null}, now(), now(), now()
      )
      ON CONFLICT (seed_id, field_key) DO UPDATE SET
        value = EXCLUDED.value,
        source_name = EXCLUDED.source_name,
        source_url = EXCLUDED.source_url,
        accessed_at = EXCLUDED.accessed_at,
        show_on_public = EXCLUDED.show_on_public,
        override_by = EXCLUDED.override_by,
        override_at = EXCLUDED.override_at,
        updated_at = now()
    `;
  }

  // ========================================================================
  // MANAGE (§5.3)
  // ========================================================================

  async listForCampaign(campaignId: string): Promise<CuratedReviewRow[]> {
    const rows = await prisma.$queryRaw<any[]>`
      SELECT * FROM curated_public_reviews
      WHERE campaign_id = ${campaignId}
      ORDER BY display_order ASC, review_date DESC NULLS LAST, curated_at ASC
    `;
    return rows.map(rowToCurated);
  }

  async listForSeed(seedId: string): Promise<CuratedReviewRow[]> {
    const rows = await prisma.$queryRaw<any[]>`
      SELECT * FROM curated_public_reviews
      WHERE seed_id = ${seedId}
      ORDER BY display_order ASC, review_date DESC NULLS LAST, curated_at ASC
    `;
    return rows.map(rowToCurated);
  }

  async update(
    id: string,
    patch: {
      showOnPublic?: boolean;
      surfaces?: CuratedReviewSurface[];
      displayOrder?: number;
      sourceUrl?: string | null;
    },
    ctx?: RequestCtx,
  ): Promise<CuratedReviewRow> {
    const existing = await prisma.curated_public_reviews.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError(`curated review ${id} not found`);

    if (patch.surfaces) {
      const bad = patch.surfaces.filter((s) => !(CURATED_REVIEW_SURFACES as readonly string[]).includes(s));
      if (bad.length > 0) throw new ConflictError(`invalid surfaces: ${bad.join(', ')}`);
      if (patch.surfaces.length === 0) throw new ConflictError('surfaces must not be empty');
    }

    const updated = await prisma.curated_public_reviews.update({
      where: { id },
      data: {
        ...(patch.showOnPublic !== undefined ? { show_on_public: patch.showOnPublic } : {}),
        ...(patch.surfaces !== undefined ? { surfaces: patch.surfaces } : {}),
        ...(patch.displayOrder !== undefined ? { display_order: patch.displayOrder } : {}),
        ...(patch.sourceUrl !== undefined ? { source_url: patch.sourceUrl } : {}),
        updated_at: new Date(),
      },
    });

    audit({
      actor: ctx?.userId,
      actorType: 'user',
      action: 'curated_public_reviews.update',
      payload: { id, patch },
    });

    return rowToCurated(updated);
  }

  async remove(id: string, ctx?: RequestCtx): Promise<void> {
    const existing = await prisma.curated_public_reviews.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError(`curated review ${id} not found`);
    await prisma.curated_public_reviews.delete({ where: { id } });

    // Keep the seed provenance summary honest after removal.
    if (existing.seed_id) {
      await this.refreshSeedProvenance(existing.seed_id, existing.campaign_id, ctx);
    }

    audit({
      actor: ctx?.userId,
      actorType: 'user',
      action: 'curated_public_reviews.delete',
      payload: { id, seedId: existing.seed_id, campaignId: existing.campaign_id },
    });
  }

  // ========================================================================
  // PUBLIC PROJECTION (§6.1)
  // ========================================================================

  /**
   * Public-safe read for /place, /directory, /tenant surfaces.
   * `excludeGoogle` lets the caller suppress the Google subset when live GBP
   * reviews are already rendering (GBP OAuth coexistence rule, §6.1).
   * Internal provenance columns (curated_by, campaign_id, *_id refs) never
   * leave this method.
   */
  async listPublic(
    tenantId: string,
    surface: CuratedReviewSurface,
    opts?: { excludeGoogle?: boolean; limit?: number },
  ): Promise<Array<{
    id: string;
    platform: string;
    authorName: string | null;
    rating: number | null;
    reviewText: string;
    reviewDate: string | null;
    reviewDateLabel: string | null;
    ownerResponse: string | null;
    sourceUrl: string | null;
    accessedAt: string;
  }>> {
    const limit = Math.min(Math.max(opts?.limit ?? 10, 1), 25);
    const rows = opts?.excludeGoogle
      ? await prisma.$queryRaw<any[]>`
          SELECT * FROM curated_public_reviews
          WHERE tenant_id = ${tenantId}
            AND show_on_public = true
            AND ${surface} = ANY(surfaces)
            AND platform <> 'google'
          ORDER BY display_order ASC, review_date DESC NULLS LAST, curated_at ASC
          LIMIT ${limit}
        `
      : await prisma.$queryRaw<any[]>`
          SELECT * FROM curated_public_reviews
          WHERE tenant_id = ${tenantId}
            AND show_on_public = true
            AND ${surface} = ANY(surfaces)
          ORDER BY display_order ASC, review_date DESC NULLS LAST, curated_at ASC
          LIMIT ${limit}
        `;
    return rows.map((r) => ({
      id: r.id,
      platform: r.platform,
      authorName: r.author_name ?? null,
      rating: r.rating ?? null,
      reviewText: r.review_text,
      reviewDate: toIsoDate(r.review_date),
      reviewDateLabel: r.review_date_label ?? null,
      ownerResponse: r.owner_response ?? null,
      sourceUrl: r.source_url ?? null,
      accessedAt: toIsoDate(r.accessed_at) ?? '',
    }));
  }
}

/** Strip markdown fences / leading prose the same way DeliverableSourceService does. */
function stripJsonArtifacts(raw: string): string {
  let s = raw.trim();
  if (s.startsWith('```')) {
    s = s.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  }
  const first = s.indexOf('{');
  const last = s.lastIndexOf('}');
  return first >= 0 && last > first ? s.slice(first, last + 1) : s;
}

function safeJson(raw: string): unknown {
  try { return JSON.parse(stripJsonArtifacts(raw)); } catch { return null; }
}

export default CuratedPublicReviewsService.getInstance();
