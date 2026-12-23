/**
 * GtmDashboardService
 *
 * Read-only GTM prospect dashboard aggregator (spec:
 * docs/LocalBiz/GTM_PROSPECT_DASHBOARD_SPEC.md). Joins the prospect queue
 * (mkt_prospect_queue — the prospect registry) with:
 *   - outbound touches: directory_seed_outreach_touches + mkt_outreach_log
 *   - inbound touches:  mkt_inbound_touches (manual capture, migration 423)
 *   - claims:           directory_claim_requests (latest per seed) + tokens
 *   - seeds/listings:   directory_presence_seeds + directory_listings_list
 *   - campaigns:        mkt_campaigns_list (processed + seed-linked + siblings)
 *   - engagement:       user_behavior_simple + directory_presence_events + qr_scan_events
 *   - cohort funnel:    SeedFunnelAnalyticsService (global)
 *   - pipeline:         active campaigns (same definition as
 *                       MarketingCampaignService.getDashboardStats) + paid tenants/MRR
 *
 * Timeline lives in ProspectCommunicationService (not here). Inbound writes
 * go through ProspectCommunicationService.logInboundTouch.
 */

import { BaseService } from '../BaseService';
import { logger } from '../../logger';
import type { RequestCtx } from '../../context';
import { ValidationError } from '../../middleware/errorHandler';
import { pipelineFor } from '../MarketingCampaignService';
import SeedFunnelAnalyticsService from '../SeedFunnelAnalyticsService';

// ─── Types ──────────────────────────────────────────────────────────────

export const GTM_CHANNELS = [
  'phone', 'email', 'sms', 'mail', 'form', 'referral', 'in_person',
  'website', 'social', 'whatsapp', 'messenger', 'other',
] as const;
export type GtmChannel = (typeof GTM_CHANNELS)[number];
export type ChannelCounts = Record<GtmChannel, number>;

export type GtmSortKey =
  | 'business_name'
  | 'category'
  | 'city'
  | 'status'
  | 'source_kind'
  | 'next_touch_at'
  | 'last_contact_at'
  | 'created_at'
  | 'claim_status'
  | 'views_30d';

export const GTM_SORT_KEYS: GtmSortKey[] = [
  'business_name', 'category', 'city', 'status', 'source_kind',
  'next_touch_at', 'last_contact_at', 'created_at', 'claim_status', 'views_30d',
];

export const GTM_PRESETS = [
  'needs_outreach', 'stale_7d', 'hot_claims', 'no_campaign', 'engaged_no_claim',
] as const;
export type GtmPreset = (typeof GTM_PRESETS)[number];

export interface GtmDashboardParams {
  date_from?: string;
  date_to?: string;
  source_kind?: string;
  status?: string[];
  claim_status?: string;
  assigned_to?: string;
  caller_id?: string;
  preset?: string;
  search?: string;
  page?: number;
  page_size?: number;
  sort?: string;
  order?: string;
}

export interface GtmSummary {
  cohort: {
    total_prospects: number;
    by_status: Record<string, number>;
    by_source_kind: Record<string, number>;
    claims_pending: number;
    claims_approved: number;
    claims_rejected: number;
    claims_withdrawn: number;
  };
  activity: {
    outbound_touches: number;
    inbound_touches: number;
    outbound_channels: ChannelCounts;
    inbound_channels: ChannelCounts;
    recordings: number;
    total_views: number;
    unique_sessions: number;
    avg_dwell_seconds: number | null;
    ctr_percent: number | null;
    qr_scans: number;
  };
  pipeline: {
    active_campaigns: number;
    paid_subscriptions: number;
    mrr_cents: number;
  };
  claim_cohort: {
    claimed: number;
    converted: number;
    claim_to_converted_rate: number | null;
    retention_90d: number | null;
  };
}

export interface GtmProspectRow {
  prospect_id: string;
  business_name: string | null;
  title: string | null;
  category: string | null;
  city: string | null;
  state: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;

  source_kind: string;
  source_campaign_id: string | null;
  source_campaign_name: string | null;

  status: string;
  latest_claim_request_id: string | null;
  claim_status: string | null;
  claim_submitted_at: string | null;
  claim_approved_at: string | null;
  claim_token_created_at: string | null;
  seed_claimed_at: string | null;

  processed_campaign_id: string | null;
  campaign_stage: string | null;
  campaign_pipeline: 'review' | 'recovery' | null;
  campaign_category: string | null;
  business_prospect_id: string | null;
  sibling_count: number;

  seed_id: string | null;
  seed_status: string | null;
  seed_fidelity: string | null;
  listing_id: string | null;
  listing_slug: string | null;
  listing_origin: string | null;

  last_contact_at: string | null;
  last_contact_channel: string | null;
  last_contact_outcome: string | null;
  contact_source: 'log' | 'verify' | 'manual' | null;
  next_touch_at: string | null;
  contacted: boolean;
  total_touches: number;
  inbound_touches_total: number;
  last_inbound_at: string | null;
  touches_last_7d: number;
  touches_last_30d: number;
  has_recording: boolean;

  views_30d: number;
  unique_sessions_30d: number;
  avg_dwell_seconds_30d: number | null;
  ctr_30d: number | null;
  shelf_referrals_30d: number;

  created_at: string;
  updated_at: string;
}

export interface GtmDashboardResponse {
  summary: GtmSummary;
  prospects: GtmProspectRow[];
  pagination: { page: number; page_size: number; total: number; total_pages: number };
}

export interface GtmTrendPoint {
  snapshot_date: string; // YYYY-MM-DD (UTC)
  total_prospects: number;
  outbound_touches: number;
  inbound_touches: number;
  claims_pending: number;
  claims_approved: number;
  total_views: number;
  ctr_percent: number | null;
  active_campaigns: number;
  paid_subscriptions: number;
  mrr_cents: number;
}

// ─── SQL fragments ──────────────────────────────────────────────────────

const LAST_CONTACT_EXPR = `GREATEST(
  (SELECT MAX(o.created_at) FROM mkt_outreach_log o
     WHERE o.campaign_id = q.processed_campaign_id
       AND o.delivery_status IS DISTINCT FROM 'pending'),
  (SELECT MAX(t.occurred_at) FROM directory_seed_outreach_touches t
     WHERE t.seed_id = q.seed_id),
  (SELECT MAX(i.occurred_at) FROM mkt_inbound_touches i
     WHERE i.prospect_id = q.id),
  NULLIF(q.verification->>'resolved_at', '')::timestamptz,
  NULLIF(q.business_snapshot->>'campaign_verified_at', '')::timestamptz,
  NULLIF(q.business_snapshot->>'manually_contacted_at', '')::timestamptz
)`;

const VIEWS_30D_EXPR = `(
  SELECT COUNT(*) FROM user_behavior_simple ub
   WHERE ub.entity_id = s.tenant_id
     AND ub.entity_type = 'store'
     AND ub.page_type = 'directory_detail'
     AND ub.timestamp >= NOW() - INTERVAL '30 days'
)`;

const BASE_FROM = `
  FROM mkt_prospect_queue q
  LEFT JOIN directory_presence_seeds s ON s.id = q.seed_id
  LEFT JOIN directory_listings_list l ON l.id = s.listing_id
  LEFT JOIN mkt_campaigns_list pc ON pc.id = q.processed_campaign_id
  LEFT JOIN mkt_campaigns_list sc ON sc.id = q.source_campaign_id
  LEFT JOIN LATERAL (
    SELECT dcr.id, dcr.status, dcr.submitted_at, dcr.reviewed_at, dcr.token_id
      FROM directory_claim_requests dcr
     WHERE dcr.seed_id = q.seed_id
     ORDER BY dcr.submitted_at DESC, dcr.id DESC
     LIMIT 1
  ) lc ON TRUE
`;

const SORT_SQL: Record<GtmSortKey, string> = {
  business_name: 'q.business_name',
  category: 'q.category',
  city: 'q.city',
  status: 'q.status',
  source_kind: 'q.source_kind',
  next_touch_at: 'q.next_touch_at',
  last_contact_at: LAST_CONTACT_EXPR,
  created_at: 'q.created_at',
  claim_status: 'lc.status',
  views_30d: VIEWS_30D_EXPR,
};

const ACTIVE_CAMPAIGN_STAGES = [
  'seek', 'seed', 'preview_built', 'shown', 'paid', 'delivered', 'retainer_pitched',
];

// ─── Helpers ────────────────────────────────────────────────────────────

function emptyChannelCounts(): ChannelCounts {
  const out = {} as ChannelCounts;
  for (const c of GTM_CHANNELS) out[c] = 0;
  return out;
}

function normChannel(raw: string | null | undefined): GtmChannel {
  if (!raw) return 'other';
  if (raw === 'call') return 'phone';
  if (raw === 'visit') return 'in_person';
  if (raw === 'social_dm') return 'social';
  return (GTM_CHANNELS as readonly string[]).includes(raw) ? (raw as GtmChannel) : 'other';
}

function num(v: any): number {
  if (v == null) return 0;
  return Number(v);
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function iso(v: any): string | null {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function parseJsonObject(v: any): Record<string, any> {
  if (!v) return {};
  if (typeof v === 'string') {
    try {
      const parsed = JSON.parse(v);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }
  return typeof v === 'object' ? v : {};
}

function csvEscape(value: any): string {
  const s = value == null ? '' : String(value);
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

/** Builds a positional IN clause, appending values to params. */
function inClause(values: any[], params: any[]): string {
  const placeholders = values.map((v) => {
    params.push(v);
    return `$${params.length}`;
  });
  return placeholders.join(', ');
}

interface FilterResult {
  whereSql: string;
  params: any[];
}

// ─── Service ────────────────────────────────────────────────────────────

class GtmDashboardServiceClass extends BaseService {
  private static instance: GtmDashboardServiceClass;

  private constructor() {
    super();
  }

  static getInstance(): GtmDashboardServiceClass {
    if (!GtmDashboardServiceClass.instance) {
      GtmDashboardServiceClass.instance = new GtmDashboardServiceClass();
    }
    return GtmDashboardServiceClass.instance;
  }

  async getDashboard(params: GtmDashboardParams, ctx?: RequestCtx): Promise<GtmDashboardResponse> {
    try {
      const page = Math.max(1, Number(params.page) || 1);
      const pageSize = Math.max(1, Math.min(Number(params.page_size) || 50, 200));
      const sortKey: GtmSortKey = GTM_SORT_KEYS.includes(params.sort as GtmSortKey)
        ? (params.sort as GtmSortKey)
        : 'next_touch_at';
      const order = String(params.order).toLowerCase() === 'desc' ? 'DESC' : 'ASC';

      const filter = this.buildFilter(params);
      const [summary, total, rows] = await Promise.all([
        this.getSummary(params, ctx),
        this.countProspects(filter),
        this.fetchProspects(filter, sortKey, order, pageSize, (page - 1) * pageSize),
      ]);

      return {
        summary,
        prospects: rows,
        pagination: {
          page,
          page_size: pageSize,
          total,
          total_pages: Math.max(1, Math.ceil(total / pageSize)),
        },
      };
    } catch (error) {
      logger.error('Failed to build GTM dashboard', ctx, { error: (error as Error).message });
      throw this.handleError(error, ctx);
    }
  }

  async getSummary(params: GtmDashboardParams, ctx?: RequestCtx): Promise<GtmSummary> {
    try {
      const filter = this.buildFilter(params);
      const { from, to } = this.resolveWindow(params);

      const [cohort, activity, pipeline, claimCohort] = await Promise.all([
        this.buildCohortSummary(filter),
        this.buildActivitySummary(filter, from, to),
        this.buildPipelineSummary(),
        this.buildClaimCohort(),
      ]);

      return { cohort, activity, pipeline, claim_cohort: claimCohort };
    } catch (error) {
      logger.error('Failed to build GTM summary', ctx, { error: (error as Error).message });
      throw this.handleError(error, ctx);
    }
  }

  async exportCsv(params: GtmDashboardParams, ctx?: RequestCtx): Promise<string> {
    try {
      const filter = this.buildFilter(params);
      const sortKey: GtmSortKey = GTM_SORT_KEYS.includes(params.sort as GtmSortKey)
        ? (params.sort as GtmSortKey)
        : 'next_touch_at';
      const order = String(params.order).toLowerCase() === 'desc' ? 'DESC' : 'ASC';
      const rows = await this.fetchProspects(filter, sortKey, order, 10000, 0);

      const headers = [
        'prospect_id', 'business_name', 'category', 'city', 'state', 'phone', 'email', 'website',
        'source_kind', 'status', 'claim_status', 'claim_submitted_at', 'claim_approved_at',
        'campaign_stage', 'campaign_pipeline', 'seed_status', 'listing_slug', 'listing_origin',
        'last_contact_at', 'last_contact_channel', 'last_contact_outcome', 'contact_source',
        'next_touch_at', 'contacted', 'total_touches', 'inbound_touches_total', 'last_inbound_at',
        'touches_last_7d', 'touches_last_30d', 'has_recording',
        'views_30d', 'unique_sessions_30d', 'avg_dwell_seconds_30d', 'ctr_30d', 'shelf_referrals_30d',
        'created_at', 'updated_at',
      ];
      const lines = [headers.join(',')];
      for (const r of rows) {
        lines.push(headers.map((h) => csvEscape((r as any)[h])).join(','));
      }
      return lines.join('\n');
    } catch (error) {
      logger.error('Failed to export GTM dashboard CSV', ctx, { error: (error as Error).message });
      throw this.handleError(error, ctx);
    }
  }

  /**
   * Store the daily funnel snapshot for today's UTC date (idempotent upsert).
   * Called by the gtm-daily-snapshot job at 02:00 UTC.
   */
  async snapshotDaily(ctx?: RequestCtx): Promise<{ snapshot_date: string; total_prospects: number }> {
    try {
      const summary = await this.getSummary({}, ctx);
      const now = new Date();
      const snapshotDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

      await this.prisma.mkt_gtm_daily_snapshots.upsert({
        where: { snapshot_date: snapshotDate },
        create: {
          snapshot_date: snapshotDate,
          total_prospects: summary.cohort.total_prospects,
          by_status: summary.cohort.by_status,
          by_source_kind: summary.cohort.by_source_kind,
          outbound_touches: summary.activity.outbound_touches,
          inbound_touches: summary.activity.inbound_touches,
          claims_pending: summary.cohort.claims_pending,
          claims_approved: summary.cohort.claims_approved,
          claims_rejected: summary.cohort.claims_rejected,
          claims_withdrawn: summary.cohort.claims_withdrawn,
          claim_cohort: summary.claim_cohort as any,
          total_views: BigInt(summary.activity.total_views),
          unique_sessions: summary.activity.unique_sessions,
          ctr_percent: summary.activity.ctr_percent as any,
          qr_scans: summary.activity.qr_scans,
          active_campaigns: summary.pipeline.active_campaigns,
          paid_subscriptions: summary.pipeline.paid_subscriptions,
          mrr_cents: BigInt(summary.pipeline.mrr_cents),
        },
        update: {
          total_prospects: summary.cohort.total_prospects,
          by_status: summary.cohort.by_status,
          by_source_kind: summary.cohort.by_source_kind,
          outbound_touches: summary.activity.outbound_touches,
          inbound_touches: summary.activity.inbound_touches,
          claims_pending: summary.cohort.claims_pending,
          claims_approved: summary.cohort.claims_approved,
          claims_rejected: summary.cohort.claims_rejected,
          claims_withdrawn: summary.cohort.claims_withdrawn,
          claim_cohort: summary.claim_cohort as any,
          total_views: BigInt(summary.activity.total_views),
          unique_sessions: summary.activity.unique_sessions,
          ctr_percent: summary.activity.ctr_percent as any,
          qr_scans: summary.activity.qr_scans,
          active_campaigns: summary.pipeline.active_campaigns,
          paid_subscriptions: summary.pipeline.paid_subscriptions,
          mrr_cents: BigInt(summary.pipeline.mrr_cents),
        },
      });

      const dateStr = snapshotDate.toISOString().slice(0, 10);
      return { snapshot_date: dateStr, total_prospects: summary.cohort.total_prospects };
    } catch (error) {
      logger.error('Failed to snapshot GTM daily metrics', ctx, { error: (error as Error).message });
      throw this.handleError(error, ctx);
    }
  }

  /** Daily snapshot series for the trend charts (ascending by date). */
  async getTrends(days = 30, ctx?: RequestCtx): Promise<GtmTrendPoint[]> {
    try {
      const clamped = Math.max(1, Math.min(Number(days) || 30, 365));
      const cutoff = new Date(Date.now() - clamped * 24 * 60 * 60 * 1000);
      const rows = await this.prisma.mkt_gtm_daily_snapshots.findMany({
        where: { snapshot_date: { gte: cutoff } },
        orderBy: { snapshot_date: 'asc' },
      });
      return rows.map((r: any) => ({
        snapshot_date: new Date(r.snapshot_date).toISOString().slice(0, 10),
        total_prospects: num(r.total_prospects),
        outbound_touches: num(r.outbound_touches),
        inbound_touches: num(r.inbound_touches),
        claims_pending: num(r.claims_pending),
        claims_approved: num(r.claims_approved),
        total_views: num(r.total_views),
        ctr_percent: r.ctr_percent != null ? Number(r.ctr_percent) : null,
        active_campaigns: num(r.active_campaigns),
        paid_subscriptions: num(r.paid_subscriptions),
        mrr_cents: num(r.mrr_cents),
      }));
    } catch (error) {
      logger.error('Failed to load GTM trends', ctx, { error: (error as Error).message });
      throw this.handleError(error, ctx);
    }
  }

  // ─── Filtering ─────────────────────────────────────────────────────────

  private buildFilter(params: GtmDashboardParams): FilterResult {
    const params_: any[] = [];
    const conditions: string[] = [];

    // Suppressed seeds are terminal — excluded (matches ProspectCommunicationService.listProspects).
    conditions.push(`(q.seed_id IS NULL OR COALESCE(s.status, '') <> 'suppressed')`);

    if (params.status?.length) {
      const list = params.status.filter(Boolean);
      if (list.length) {
        conditions.push(`q.status IN (${inClause(list, params_)})`);
      }
    }
    if (params.source_kind) {
      params_.push(params.source_kind);
      conditions.push(`q.source_kind = $${params_.length}`);
    }
    if (params.assigned_to) {
      if (params.assigned_to === 'unassigned') {
        conditions.push(`q.assigned_to IS NULL`);
      } else if (params.assigned_to === 'me') {
        if (params.caller_id) {
          params_.push(params.caller_id);
          conditions.push(`q.assigned_to = $${params_.length}`);
        } else {
          conditions.push(`FALSE`);
        }
      } else {
        params_.push(params.assigned_to);
        conditions.push(`q.assigned_to = $${params_.length}`);
      }
    }
    if (params.search?.trim()) {
      params_.push(`%${params.search.trim()}%`);
      const p = `$${params_.length}`;
      conditions.push(
        `(q.business_name ILIKE ${p} OR q.title ILIKE ${p} OR q.city ILIKE ${p}` +
        ` OR q.business_snapshot->>'email' ILIKE ${p} OR q.business_snapshot->>'phone' ILIKE ${p})`,
      );
    }
    if (params.claim_status) {
      params_.push(params.claim_status);
      conditions.push(`lc.status = $${params_.length}`);
    }

    if (params.preset) {
      if (!(GTM_PRESETS as readonly string[]).includes(params.preset)) {
        throw new ValidationError(`Invalid preset: ${params.preset}`);
      }
      switch (params.preset as GtmPreset) {
        case 'needs_outreach':
          conditions.push(
            `q.status IN ('queued','verify_then_outreach')` +
            ` AND q.next_touch_at IS NOT NULL AND q.next_touch_at <= NOW()`,
          );
          break;
        case 'stale_7d':
          conditions.push(
            `(${LAST_CONTACT_EXPR}) < NOW() - INTERVAL '7 days'` +
            ` AND q.status NOT IN ('dismissed','campaign_created')`,
          );
          break;
        case 'hot_claims':
          conditions.push(`lc.status IN ('pending','approved')`);
          break;
        case 'no_campaign':
          conditions.push(`q.processed_campaign_id IS NULL AND q.status = 'campaign_created'`);
          break;
        case 'engaged_no_claim':
          conditions.push(`(${VIEWS_30D_EXPR}) > 10 AND lc.id IS NULL`);
          break;
      }
    }

    return { whereSql: conditions.join(' AND '), params: params_ };
  }

  private resolveWindow(params: GtmDashboardParams): { from: Date; to: Date } {
    const now = new Date();
    const to = params.date_to ? new Date(params.date_to) : now;
    const from = params.date_from
      ? new Date(params.date_from)
      : new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
      throw new ValidationError('Invalid date_from/date_to');
    }
    return { from, to };
  }

  private async countProspects(filter: FilterResult): Promise<number> {
    const rows = await this.executeQuery<{ total: number }>(
      `SELECT COUNT(*)::int AS total ${BASE_FROM} WHERE ${filter.whereSql}`,
      filter.params,
    );
    return num(rows[0]?.total);
  }

  // ─── Row query + enrichment ────────────────────────────────────────────

  private async fetchProspects(
    filter: FilterResult,
    sortKey: GtmSortKey,
    order: 'ASC' | 'DESC',
    limit: number,
    offset: number,
  ): Promise<GtmProspectRow[]> {
    const params = [...filter.params];
    const limitIdx = params.push(limit);
    const offsetIdx = params.push(offset);

    const rows = await this.executeQuery<any>(
      `SELECT
         q.id, q.business_name, q.title, q.category, q.city, q.state,
         q.source_kind, q.source_campaign_id, q.status, q.assigned_to,
         q.processed_campaign_id, q.seed_id, q.next_touch_at, q.created_at, q.updated_at,
         q.business_snapshot, q.verification,
         s.tenant_id AS seed_tenant_id, s.status AS seed_status, s.seed_fidelity,
         s.claimed_at AS seed_claimed_at, s.listing_id,
         l.slug AS listing_slug, l.listing_origin,
         lc.id AS latest_claim_id, lc.status AS latest_claim_status,
         lc.submitted_at AS claim_submitted_at, lc.reviewed_at AS claim_reviewed_at,
         lc.token_id AS claim_token_id,
         pc.stage AS campaign_stage, pc.campaign_category AS campaign_category,
         pc.repair_track AS repair_track, pc.business_prospect_id AS business_prospect_id,
         sc.title AS source_campaign_title, sc.business_name AS source_campaign_business_name
       ${BASE_FROM}
       WHERE ${filter.whereSql}
       ORDER BY ${SORT_SQL[sortKey]} ${order} NULLS LAST, q.id ASC
       LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
      params,
    );
    if (!rows.length) return [];

    return this.enrichRows(rows);
  }

  private async enrichRows(rawRows: any[]): Promise<GtmProspectRow[]> {
    const prospectIds = rawRows.map((r) => r.id);
    const seedIds = [...new Set(rawRows.map((r) => r.seed_id).filter(Boolean))] as string[];
    const processedIds = [...new Set(rawRows.map((r) => r.processed_campaign_id).filter(Boolean))] as string[];
    const bpIds = [...new Set(rawRows.map((r) => r.business_prospect_id).filter(Boolean))] as string[];
    const tokenIds = [...new Set(rawRows.map((r) => r.claim_token_id).filter(Boolean))] as string[];
    const tenantIds = [...new Set(rawRows.map((r) => r.seed_tenant_id).filter(Boolean))] as string[];

    // 1. Campaign set resolution: processed ∪ seed-linked business ∪ siblings.
    const seedLinked = new Map<string, Array<{ id: string; business_prospect_id: string | null }>>();
    if (seedIds.length) {
      const p: any[] = [];
      const rows = await this.executeQuery<any>(
        `SELECT l.seed_id, c.id, c.business_prospect_id
           FROM directory_seed_campaign_links l
           JOIN mkt_campaigns_list c ON c.id = l.campaign_id
          WHERE l.seed_id IN (${inClause(seedIds, p)})
            AND c.scope = 'business'`,
        p,
      );
      for (const r of rows) {
        const list = seedLinked.get(r.seed_id) ?? [];
        list.push({ id: r.id, business_prospect_id: r.business_prospect_id ?? null });
        seedLinked.set(r.seed_id, list);
      }
    }

    // Resolve effective business_prospect_id per row (processed campaign first,
    // then the primary seed-linked campaign) so sibling lookup covers both.
    const rowBpId = new Map<string, string | null>();
    for (const r of rawRows) {
      let bp: string | null = r.business_prospect_id ?? null;
      if (!bp && r.seed_id) {
        const linked = seedLinked.get(r.seed_id) ?? [];
        bp = linked.find((c) => c.business_prospect_id)?.business_prospect_id ?? null;
      }
      rowBpId.set(r.id, bp);
    }
    const allBpIds = [...new Set([...bpIds, ...[...rowBpId.values()].filter(Boolean)])] as string[];

    const siblingsByBp = new Map<string, string[]>();
    if (allBpIds.length) {
      const p: any[] = [];
      const rows = await this.executeQuery<any>(
        `SELECT id, business_prospect_id FROM mkt_campaigns_list
          WHERE scope = 'business' AND business_prospect_id IN (${inClause(allBpIds, p)})`,
        p,
      );
      for (const r of rows) {
        const list = siblingsByBp.get(r.business_prospect_id) ?? [];
        list.push(r.id);
        siblingsByBp.set(r.business_prospect_id, list);
      }
    }

    // Per-row campaign-id set + sibling_count.
    const campaignIdsByRow = new Map<string, string[]>();
    const siblingCountByRow = new Map<string, number>();
    const allCampaignIds = new Set<string>();
    for (const r of rawRows) {
      const ids = new Set<string>();
      if (r.processed_campaign_id) ids.add(r.processed_campaign_id);
      const linked = r.seed_id ? seedLinked.get(r.seed_id) ?? [] : [];
      for (const c of linked) ids.add(c.id);
      const bp = rowBpId.get(r.id) ?? null;
      const siblings = bp ? siblingsByBp.get(bp) ?? [] : [];
      const selfId = r.processed_campaign_id ?? linked[0]?.id ?? null;
      for (const s of siblings) {
        if (s !== selfId) ids.add(s);
      }
      siblingCountByRow.set(r.id, siblings.filter((s) => s !== selfId).length);
      const arr = [...ids];
      campaignIdsByRow.set(r.id, arr);
      for (const id of arr) allCampaignIds.add(id);
    }
    const campaignIds = [...allCampaignIds];

    // 2. Outbound aggregates + latest rows.
    const seedAgg = new Map<string, { total: number; last7: number; last30: number; lastAt: Date | null; hasRec: boolean }>();
    const seedLatest = new Map<string, { at: Date; channel: string; outcome: string | null }>();
    if (seedIds.length) {
      const p1: any[] = [];
      const agg = await this.executeQuery<any>(
        `SELECT seed_id,
                COUNT(*)::int AS total,
                COUNT(*) FILTER (WHERE occurred_at >= NOW() - INTERVAL '7 days')::int AS last7,
                COUNT(*) FILTER (WHERE occurred_at >= NOW() - INTERVAL '30 days')::int AS last30,
                MAX(occurred_at) AS last_at,
                BOOL_OR(recording_url IS NOT NULL) AS has_rec
           FROM directory_seed_outreach_touches
          WHERE seed_id IN (${inClause(seedIds, p1)})
          GROUP BY seed_id`,
        p1,
      );
      for (const a of agg) {
        seedAgg.set(a.seed_id, {
          total: num(a.total),
          last7: num(a.last7),
          last30: num(a.last30),
          lastAt: a.last_at ? new Date(a.last_at) : null,
          hasRec: !!a.has_rec,
        });
      }
      const p2: any[] = [];
      const latest = await this.executeQuery<any>(
        `SELECT DISTINCT ON (seed_id) seed_id, channel, outcome, occurred_at
           FROM directory_seed_outreach_touches
          WHERE seed_id IN (${inClause(seedIds, p2)})
          ORDER BY seed_id, occurred_at DESC, id DESC`,
        p2,
      );
      for (const l of latest) {
        seedLatest.set(l.seed_id, {
          at: new Date(l.occurred_at),
          channel: l.channel,
          outcome: l.outcome ?? null,
        });
      }
    }

    const logAgg = new Map<string, { total: number; last7: number; last30: number; lastAt: Date | null; hasRec: boolean }>();
    const logLatest = new Map<string, { at: Date; channel: string; outcome: string | null }>();
    if (campaignIds.length) {
      const p1: any[] = [];
      const agg = await this.executeQuery<any>(
        `SELECT campaign_id,
                COUNT(*)::int AS total,
                COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '7 days')::int AS last7,
                COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '30 days')::int AS last30,
                MAX(created_at) AS last_at,
                BOOL_OR(call_details->>'recording_url' IS NOT NULL) AS has_rec
           FROM mkt_outreach_log
          WHERE campaign_id IN (${inClause(campaignIds, p1)})
            AND delivery_status IS DISTINCT FROM 'pending'
          GROUP BY campaign_id`,
        p1,
      );
      for (const a of agg) {
        logAgg.set(a.campaign_id, {
          total: num(a.total),
          last7: num(a.last7),
          last30: num(a.last30),
          lastAt: a.last_at ? new Date(a.last_at) : null,
          hasRec: !!a.has_rec,
        });
      }
      const p2: any[] = [];
      const latest = await this.executeQuery<any>(
        `SELECT DISTINCT ON (campaign_id) campaign_id, contact_channel, outcome, created_at
           FROM mkt_outreach_log
          WHERE campaign_id IN (${inClause(campaignIds, p2)})
            AND delivery_status IS DISTINCT FROM 'pending'
          ORDER BY campaign_id, created_at DESC, id DESC`,
        p2,
      );
      for (const l of latest) {
        logLatest.set(l.campaign_id, {
          at: new Date(l.created_at),
          channel: l.contact_channel,
          outcome: l.outcome ?? null,
        });
      }
    }

    // 3. Inbound aggregates + latest.
    const inboundAgg = new Map<string, { total: number; last7: number; last30: number; lastAt: Date | null }>();
    const inboundLatest = new Map<string, { at: Date; channel: string; outcome: string | null }>();
    {
      const p1: any[] = [];
      const agg = await this.executeQuery<any>(
        `SELECT prospect_id,
                COUNT(*)::int AS total,
                COUNT(*) FILTER (WHERE occurred_at >= NOW() - INTERVAL '7 days')::int AS last7,
                COUNT(*) FILTER (WHERE occurred_at >= NOW() - INTERVAL '30 days')::int AS last30,
                MAX(occurred_at) AS last_at
           FROM mkt_inbound_touches
          WHERE prospect_id IN (${inClause(prospectIds, p1)})
          GROUP BY prospect_id`,
        p1,
      );
      for (const a of agg) {
        inboundAgg.set(a.prospect_id, {
          total: num(a.total),
          last7: num(a.last7),
          last30: num(a.last30),
          lastAt: a.last_at ? new Date(a.last_at) : null,
        });
      }
      const p2: any[] = [];
      const latest = await this.executeQuery<any>(
        `SELECT DISTINCT ON (prospect_id) prospect_id, channel, outcome, occurred_at
           FROM mkt_inbound_touches
          WHERE prospect_id IN (${inClause(prospectIds, p2)})
          ORDER BY prospect_id, occurred_at DESC, id DESC`,
        p2,
      );
      for (const l of latest) {
        inboundLatest.set(l.prospect_id, {
          at: new Date(l.occurred_at),
          channel: l.channel,
          outcome: l.outcome ?? null,
        });
      }
    }

    // 4. Claim token timestamps.
    const tokenCreated = new Map<string, string>();
    if (tokenIds.length) {
      const p: any[] = [];
      const rows = await this.executeQuery<any>(
        `SELECT id, created_at FROM directory_claim_tokens WHERE id IN (${inClause(tokenIds, p)})`,
        p,
      );
      for (const r of rows) tokenCreated.set(r.id, iso(r.created_at) as string);
    }

    // 5. Engagement (fixed 30d window).
    const viewsAgg = new Map<string, { views: number; uniqueSessions: number; avgDwell: number | null; shelfReferrals: number }>();
    const ctrAgg = new Map<string, { views: number; clicks: number }>();
    if (tenantIds.length) {
      const p1: any[] = [];
      const rows = await this.executeQuery<any>(
        `SELECT entity_id AS tenant_id,
                COUNT(*)::int AS views,
                COUNT(DISTINCT session_id)::int AS unique_sessions,
                AVG(duration_seconds)::float AS avg_dwell,
                COUNT(*) FILTER (WHERE context->>'referrer_shelf' IS NOT NULL)::int AS shelf_referrals
           FROM user_behavior_simple
          WHERE entity_type = 'store' AND page_type = 'directory_detail'
            AND entity_id IN (${inClause(tenantIds, p1)})
            AND timestamp >= NOW() - INTERVAL '30 days'
          GROUP BY entity_id`,
        p1,
      );
      for (const r of rows) {
        viewsAgg.set(r.tenant_id, {
          views: num(r.views),
          uniqueSessions: num(r.unique_sessions),
          avgDwell: r.avg_dwell != null ? Number(r.avg_dwell) : null,
          shelfReferrals: num(r.shelf_referrals),
        });
      }
      const p2: any[] = [];
      const evRows = await this.executeQuery<any>(
        `SELECT tenant_id,
                COUNT(*) FILTER (WHERE event_type = 'listing_viewed')::int AS views,
                COUNT(*) FILTER (WHERE event_type IN ('claim_clicked','storefront_clicked','call_clicked','directions_clicked'))::int AS clicks
           FROM directory_presence_events
          WHERE tenant_id IN (${inClause(tenantIds, p2)})
            AND created_at >= NOW() - INTERVAL '30 days'
          GROUP BY tenant_id`,
        p2,
      );
      for (const r of evRows) {
        ctrAgg.set(r.tenant_id, { views: num(r.views), clicks: num(r.clicks) });
      }
    }

    // 6. Map rows.
    return rawRows.map((r) => {
      const snap = parseJsonObject(r.business_snapshot);
      const verification = parseJsonObject(r.verification);
      const campaignIdsForRow = campaignIdsByRow.get(r.id) ?? [];
      const inbound = inboundAgg.get(r.id) ?? { total: 0, last7: 0, last30: 0, lastAt: null };
      const seedStats = r.seed_id ? seedAgg.get(r.seed_id) : undefined;

      let outboundTotal = seedStats?.total ?? 0;
      let out7 = seedStats?.last7 ?? 0;
      let out30 = seedStats?.last30 ?? 0;
      let hasRec = seedStats?.hasRec ?? false;
      for (const cid of campaignIdsForRow) {
        const a = logAgg.get(cid);
        if (!a) continue;
        outboundTotal += a.total;
        out7 += a.last7;
        out30 += a.last30;
        hasRec = hasRec || a.hasRec;
      }

      // Latest contact candidates.
      const candidates: Array<{ at: Date; channel: string | null; outcome: string | null; kind: 'log' | 'verify' | 'manual' }> = [];
      if (r.seed_id) {
        const s = seedLatest.get(r.seed_id);
        if (s) candidates.push({ at: s.at, channel: normChannel(s.channel), outcome: s.outcome, kind: 'log' });
      }
      for (const cid of campaignIdsForRow) {
        const l = logLatest.get(cid);
        if (l) candidates.push({ at: l.at, channel: normChannel(l.channel), outcome: l.outcome, kind: 'log' });
      }
      const inLatest = inboundLatest.get(r.id);
      if (inLatest) candidates.push({ at: inLatest.at, channel: normChannel(inLatest.channel), outcome: inLatest.outcome, kind: 'log' });
      const verifiedRaw = verification.resolved_at ?? snap.campaign_verified_at ?? null;
      const verifiedAt = verifiedRaw ? new Date(verifiedRaw) : null;
      if (verifiedAt && !Number.isNaN(verifiedAt.getTime())) {
        candidates.push({ at: verifiedAt, channel: null, outcome: null, kind: 'verify' });
      }
      const manualRaw = snap.manually_contacted_at ?? null;
      const manualAt = manualRaw ? new Date(manualRaw) : null;
      if (manualAt && !Number.isNaN(manualAt.getTime())) {
        candidates.push({ at: manualAt, channel: null, outcome: null, kind: 'manual' });
      }
      candidates.sort((a, b) => b.at.getTime() - a.at.getTime());
      const latest = candidates[0] ?? null;
      const logCandidate = candidates.find((c) => c.kind === 'log') ?? null;
      const contactSource: 'log' | 'verify' | 'manual' | null =
        logCandidate ? 'log' : candidates.some((c) => c.kind === 'verify') ? 'verify' : candidates.some((c) => c.kind === 'manual') ? 'manual' : null;

      const views = r.seed_tenant_id ? viewsAgg.get(r.seed_tenant_id) : undefined;
      const ctr = r.seed_tenant_id ? ctrAgg.get(r.seed_tenant_id) : undefined;

      const campaignCategory = r.campaign_category ?? null;
      const campaignPipeline = r.processed_campaign_id && campaignCategory
        ? pipelineFor(campaignCategory as any, (r.repair_track ?? null) as any)
        : null;

      return {
        prospect_id: r.id,
        business_name: r.business_name ?? null,
        title: r.title ?? null,
        category: r.category ?? null,
        city: r.city ?? null,
        state: r.state ?? null,
        phone: snap.phone ?? null,
        email: snap.email ?? null,
        website: snap.website ?? null,

        source_kind: r.source_kind,
        source_campaign_id: r.source_campaign_id ?? null,
        source_campaign_name: r.source_campaign_title ?? r.source_campaign_business_name ?? null,

        status: r.status,
        latest_claim_request_id: r.latest_claim_id ?? null,
        claim_status: r.latest_claim_status ?? null,
        claim_submitted_at: iso(r.claim_submitted_at),
        claim_approved_at: r.latest_claim_status === 'approved' ? iso(r.claim_reviewed_at) : null,
        claim_token_created_at: r.claim_token_id ? tokenCreated.get(r.claim_token_id) ?? null : null,
        seed_claimed_at: iso(r.seed_claimed_at),

        processed_campaign_id: r.processed_campaign_id ?? null,
        campaign_stage: r.campaign_stage ?? null,
        campaign_pipeline: campaignPipeline,
        campaign_category: campaignCategory,
        business_prospect_id: rowBpId.get(r.id) ?? null,
        sibling_count: siblingCountByRow.get(r.id) ?? 0,

        seed_id: r.seed_id ?? null,
        seed_status: r.seed_status ?? null,
        seed_fidelity: r.seed_fidelity ?? null,
        listing_id: r.listing_id ?? null,
        listing_slug: r.listing_slug ?? null,
        listing_origin: r.listing_origin ?? null,

        last_contact_at: latest ? latest.at.toISOString() : null,
        last_contact_channel: latest?.channel ?? null,
        last_contact_outcome: latest?.outcome ?? null,
        contact_source: contactSource,
        next_touch_at: iso(r.next_touch_at),
        contacted: candidates.length > 0,
        total_touches: outboundTotal + inbound.total,
        inbound_touches_total: inbound.total,
        last_inbound_at: inbound.lastAt ? inbound.lastAt.toISOString() : null,
        touches_last_7d: out7 + inbound.last7,
        touches_last_30d: out30 + inbound.last30,
        has_recording: hasRec,

        views_30d: views?.views ?? 0,
        unique_sessions_30d: views?.uniqueSessions ?? 0,
        avg_dwell_seconds_30d: views?.avgDwell != null ? round2(views.avgDwell) : null,
        ctr_30d: ctr && ctr.views > 0 ? round2((100 * ctr.clicks) / ctr.views) : null,
        shelf_referrals_30d: views?.shelfReferrals ?? 0,

        created_at: iso(r.created_at) as string,
        updated_at: iso(r.updated_at) as string,
      };
    });
  }

  // ─── Summary builders ──────────────────────────────────────────────────

  private async buildCohortSummary(filter: FilterResult): Promise<GtmSummary['cohort']> {
    const [totalRows, statusRows, sourceRows, claimRows] = await Promise.all([
      this.executeQuery<{ total: number }>(
        `SELECT COUNT(*)::int AS total ${BASE_FROM} WHERE ${filter.whereSql}`,
        filter.params,
      ),
      this.executeQuery<any>(
        `SELECT q.status, COUNT(*)::int AS n ${BASE_FROM} WHERE ${filter.whereSql} GROUP BY q.status`,
        filter.params,
      ),
      this.executeQuery<any>(
        `SELECT q.source_kind, COUNT(*)::int AS n ${BASE_FROM} WHERE ${filter.whereSql} GROUP BY q.source_kind`,
        filter.params,
      ),
      this.executeQuery<any>(
        `SELECT lc.status, COUNT(*)::int AS n ${BASE_FROM}
          WHERE ${filter.whereSql} AND lc.status IS NOT NULL GROUP BY lc.status`,
        filter.params,
      ),
    ]);

    const by_status: Record<string, number> = {};
    for (const r of statusRows) by_status[r.status] = num(r.n);
    const by_source_kind: Record<string, number> = {};
    for (const r of sourceRows) by_source_kind[r.source_kind] = num(r.n);
    const claims: Record<string, number> = {};
    for (const r of claimRows) claims[r.status] = num(r.n);

    return {
      total_prospects: num(totalRows[0]?.total),
      by_status,
      by_source_kind,
      claims_pending: claims.pending ?? 0,
      claims_approved: claims.approved ?? 0,
      claims_rejected: claims.rejected ?? 0,
      claims_withdrawn: claims.withdrawn ?? 0,
    };
  }

  private async buildActivitySummary(
    filter: FilterResult,
    from: Date,
    to: Date,
  ): Promise<GtmSummary['activity']> {
    const baseRows = await this.executeQuery<any>(
      `SELECT q.id, q.seed_id, q.processed_campaign_id, s.tenant_id AS seed_tenant_id,
              pc.business_prospect_id AS business_prospect_id
         ${BASE_FROM} WHERE ${filter.whereSql}`,
      filter.params,
    );

    const prospectIds = baseRows.map((r) => r.id);
    const seedIds = [...new Set(baseRows.map((r) => r.seed_id).filter(Boolean))] as string[];
    const tenantIds = [...new Set(baseRows.map((r) => r.seed_tenant_id).filter(Boolean))] as string[];
    const bpIds = [...new Set(baseRows.map((r) => r.business_prospect_id).filter(Boolean))] as string[];

    // Campaign set: processed ∪ seed-linked business ∪ siblings.
    const campaignSet = new Set<string>();
    for (const r of baseRows) if (r.processed_campaign_id) campaignSet.add(r.processed_campaign_id);
    if (seedIds.length) {
      const p: any[] = [];
      const rows = await this.executeQuery<any>(
        `SELECT l.campaign_id FROM directory_seed_campaign_links l
           JOIN mkt_campaigns_list c ON c.id = l.campaign_id
          WHERE l.seed_id IN (${inClause(seedIds, p)}) AND c.scope = 'business'`,
        p,
      );
      for (const r of rows) campaignSet.add(r.campaign_id);
    }
    if (bpIds.length) {
      const p: any[] = [];
      const rows = await this.executeQuery<any>(
        `SELECT id FROM mkt_campaigns_list WHERE scope = 'business' AND business_prospect_id IN (${inClause(bpIds, p)})`,
        p,
      );
      for (const r of rows) campaignSet.add(r.id);
    }
    const campaignIds = [...campaignSet];

    const outbound_channels = emptyChannelCounts();
    const inbound_channels = emptyChannelCounts();
    let outbound_touches = 0;
    let inbound_touches = 0;
    let recordings = 0;
    let total_views = 0;
    let unique_sessions = 0;
    let avg_dwell_seconds: number | null = null;
    let ctr_percent: number | null = null;
    let qr_scans = 0;

    // Outbound touches (seed touches + non-pending campaign logs).
    if (seedIds.length || campaignIds.length) {
      const parts: string[] = [];
      const p: any[] = [];
      if (seedIds.length) {
        p.push(from, to);
        const fromIdx = p.length - 1;
        const toIdx = p.length;
        parts.push(
          `SELECT CASE WHEN channel = 'call' THEN 'phone' WHEN channel = 'visit' THEN 'in_person' ELSE channel END AS channel,
                  (recording_url IS NOT NULL) AS has_rec
             FROM directory_seed_outreach_touches
            WHERE seed_id IN (${inClause(seedIds, p)})
              AND occurred_at >= $${fromIdx} AND occurred_at <= $${toIdx}`,
        );
      }
      if (campaignIds.length) {
        p.push(from, to);
        const fromIdx = p.length - 1;
        const toIdx = p.length;
        parts.push(
          `SELECT contact_channel AS channel,
                  (call_details->>'recording_url' IS NOT NULL) AS has_rec
             FROM mkt_outreach_log
            WHERE campaign_id IN (${inClause(campaignIds, p)})
              AND delivery_status IS DISTINCT FROM 'pending'
              AND created_at >= $${fromIdx} AND created_at <= $${toIdx}`,
        );
      }
      const rows = await this.executeQuery<any>(
        `SELECT channel, COUNT(*)::int AS n, SUM(CASE WHEN has_rec THEN 1 ELSE 0 END)::int AS recs
           FROM (${parts.join(' UNION ALL ')}) u
          GROUP BY channel`,
        p,
      );
      for (const r of rows) {
        const ch = normChannel(r.channel);
        const n = num(r.n);
        outbound_channels[ch] += n;
        outbound_touches += n;
        recordings += num(r.recs);
      }
    }

    // Inbound touches.
    if (prospectIds.length) {
      const p: any[] = [];
      p.push(from, to);
      const fromIdx = p.length - 1;
      const toIdx = p.length;
      const rows = await this.executeQuery<any>(
        `SELECT channel, COUNT(*)::int AS n
           FROM mkt_inbound_touches
          WHERE prospect_id IN (${inClause(prospectIds, p)})
            AND occurred_at >= $${fromIdx} AND occurred_at <= $${toIdx}
          GROUP BY channel`,
        p,
      );
      for (const r of rows) {
        const ch = normChannel(r.channel);
        const n = num(r.n);
        inbound_channels[ch] += n;
        inbound_touches += n;
      }
    }

    // Views / dwell / CTR / QR scans.
    if (tenantIds.length) {
      const p1: any[] = [];
      p1.push(from, to);
      const f1 = p1.length - 1;
      const t1 = p1.length;
      const viewRows = await this.executeQuery<any>(
        `SELECT COUNT(*)::int AS views,
                COUNT(DISTINCT session_id)::int AS unique_sessions,
                AVG(duration_seconds)::float AS avg_dwell
           FROM user_behavior_simple
          WHERE entity_type = 'store' AND page_type = 'directory_detail'
            AND entity_id IN (${inClause(tenantIds, p1)})
            AND timestamp >= $${f1} AND timestamp <= $${t1}`,
        p1,
      );
      total_views = num(viewRows[0]?.views);
      unique_sessions = num(viewRows[0]?.unique_sessions);
      avg_dwell_seconds = viewRows[0]?.avg_dwell != null ? round2(Number(viewRows[0].avg_dwell)) : null;

      const p2: any[] = [];
      p2.push(from, to);
      const f2 = p2.length - 1;
      const t2 = p2.length;
      const evRows = await this.executeQuery<any>(
        `SELECT COUNT(*) FILTER (WHERE event_type = 'listing_viewed')::int AS views,
                COUNT(*) FILTER (WHERE event_type IN ('claim_clicked','storefront_clicked','call_clicked','directions_clicked'))::int AS clicks
           FROM directory_presence_events
          WHERE tenant_id IN (${inClause(tenantIds, p2)})
            AND created_at >= $${f2} AND created_at <= $${t2}`,
        p2,
      );
      const evViews = num(evRows[0]?.views);
      const evClicks = num(evRows[0]?.clicks);
      ctr_percent = evViews > 0 ? round2((100 * evClicks) / evViews) : null;

      const p3: any[] = [];
      p3.push(from, to);
      const f3 = p3.length - 1;
      const t3 = p3.length;
      const qrRows = await this.executeQuery<any>(
        `SELECT COUNT(*)::int AS n
           FROM qr_scan_events
          WHERE tenant_id IN (${inClause(tenantIds, p3)})
            AND surface LIKE 'claim_invite%'
            AND consumer = 'merchant'
            AND created_at >= $${f3} AND created_at <= $${t3}`,
        p3,
      );
      qr_scans = num(qrRows[0]?.n);
    }

    return {
      outbound_touches,
      inbound_touches,
      outbound_channels,
      inbound_channels,
      recordings,
      total_views,
      unique_sessions,
      avg_dwell_seconds,
      ctr_percent,
      qr_scans,
    };
  }

  private async buildPipelineSummary(): Promise<GtmSummary['pipeline']> {
    const p: any[] = [];
    const stageList = inClause(ACTIVE_CAMPAIGN_STAGES, p);
    const [activeRows, paidRows] = await Promise.all([
      this.executeQuery<{ n: number }>(
        `SELECT COUNT(*)::int AS n FROM mkt_campaigns_list WHERE stage IN (${stageList})`,
        p,
      ),
      this.executeQuery<any>(
        `SELECT COUNT(*)::int AS paid, COALESCE(SUM(st.price_monthly), 0)::float AS mrr
           FROM tenants t
           JOIN subscription_tiers_list st ON st.tier_key = t.subscription_tier
          WHERE t.subscription_status = 'active'
            AND COALESCE(t.is_demo, false) = false
            AND t.org_standing_mode IS DISTINCT FROM 'directory_seed'
            AND st.price_monthly > 0`,
        [],
      ),
    ]);
    const paid = num(paidRows[0]?.paid);
    const mrr = Number(paidRows[0]?.mrr ?? 0);
    return {
      active_campaigns: num(activeRows[0]?.n),
      paid_subscriptions: paid,
      mrr_cents: Math.round(mrr * 100),
    };
  }

  private async buildClaimCohort(): Promise<GtmSummary['claim_cohort']> {
    try {
      const report = await SeedFunnelAnalyticsService.getCohortFunnel({});
      const m: any = (report as any)?.combined?.metrics ?? {};
      const claimed = num(m.claimed);
      const converted = num(m.converted);
      return {
        claimed,
        converted,
        claim_to_converted_rate: claimed > 0 ? round2(converted / claimed) : null,
        retention_90d: m.retention_90d != null ? num(m.retention_90d) : null,
      };
    } catch (error) {
      // Cohort funnel is a secondary summary block — never fail the dashboard on it.
      logger.warn('GTM claim_cohort unavailable', undefined, { error: (error as Error).message });
      return { claimed: 0, converted: 0, claim_to_converted_rate: null, retention_90d: null };
    }
  }
}

export const GtmDashboardService = GtmDashboardServiceClass.getInstance();
export default GtmDashboardService;
