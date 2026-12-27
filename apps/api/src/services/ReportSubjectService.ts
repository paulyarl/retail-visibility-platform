/**
 * ReportSubjectService — the any-business intel report triad resolver
 * (ANY_BUSINESS_INTEL_REPORT_SPEC §3/M1).
 *
 * Every reportable subject reduces to: one business-scope campaign +
 * a business_prospect_id + (eventually) a reportable audit. This service
 * resolves arbitrary subjects (seed, queue entry, tenant, bare business
 * identity) onto that triad by reusing the existing mint/promote primitives
 * — it never reimplements campaign creation:
 *
 *   seed        → directory_seed_campaign_links (primary first), else
 *                 DirectoryPresenceSeedService.createCampaignFromSeed
 *   queue entry → processed_campaign_id else
 *                 MarketingProspectQueueService.createCampaignFromQueue
 *   tenant      → business-scope campaign on tenant_id, else
 *                 createCampaign({tenantId}) + campaign_origin='upsell'
 *   business    → addToQueue dedupe (campaign_exists short-circuits),
 *                 then createCampaignFromQueue on the enqueued row
 *
 * The request ledger is the prospect queue (G1): recordRequest enqueues
 * source_kind='intel_report_request' rows (seed_id pre-linked when the
 * subject has a seed; business_snapshot.tenant_id for tenant subjects);
 * resolveRequest promotes a row to the triad and returns report readiness.
 *
 * Pattern: singleton extends BaseService.
 */

import { BaseService } from './BaseService';
import { logger } from '../logger';
import type { RequestCtx } from '../context';
import { NotFoundError, ValidationError } from '../middleware/errorHandler';
import MarketingProspectQueueService from './MarketingProspectQueueService';
import prospectReportService from './ProspectReportService';
import { resolveScopedSeedAuditChain } from '../lib/seed-audit-chain';
import type { AddToQueueResult } from './MarketingProspectQueueService';

// ─── Inputs ──────────────────────────────────────────────────────────────

export interface SubjectBusinessInput {
  business_name: string;
  category?: string;
  city?: string;
  state?: string;
  phone?: string;
  email?: string;
  website_url?: string;
  contact_info?: string;
  note?: string;
}

export interface ReportRequestInput {
  seedId?: string;
  tenantId?: string;
  /** Business identity — optional when seedId or tenantId supplies it. */
  business?: Partial<SubjectBusinessInput>;
  /** Prospect-family reference (owner-report pain asks from
      /prospect-report) — stamped into business_snapshot for triage. */
  prospectId?: string;
  priority?: 'high' | 'normal';
  note?: string;
}

export type SubjectRef =
  | { kind: 'seed'; seedId: string }
  | { kind: 'queue'; queueEntryId: string }
  | { kind: 'tenant'; tenantId: string }
  | { kind: 'business'; business: SubjectBusinessInput };

export interface ResolvedSubject {
  campaignId: string;
  prospectId: string;
  /** true when this call minted the campaign. */
  campaignCreated: boolean;
  source: SubjectRef['kind'];
  queueEntryId?: string;
  /** Family seed covering this subject (null → "Seed this business" shows). */
  seedId?: string | null;
}

// ─── Service ─────────────────────────────────────────────────────────────

export class ReportSubjectService extends BaseService {
  private static instance: ReportSubjectService;

  private constructor() {
    super();
  }

  static getInstance(): ReportSubjectService {
    if (!ReportSubjectService.instance) {
      ReportSubjectService.instance = new ReportSubjectService();
    }
    return ReportSubjectService.instance;
  }

  // ─── Request ledger (spec §4/G1) ───────────────────────────────────────

  /**
   * Describe a seed/tenant subject's public identity for the request row —
   * seed listings carry NAP + category; tenant business profiles carry the
   * same shape. Returns nulls when the subject doesn't exist.
   */
  async describeSubjectIdentity(input: { seedId?: string; tenantId?: string }, ctx?: RequestCtx): Promise<SubjectBusinessInput | null> {
    if (input.seedId) {
      const rows = (await this.prisma.$queryRaw`
        SELECT dl.business_name, dl.city, dl.state, dl.phone, dl.website, dps.category
        FROM directory_presence_seeds dps
        JOIN directory_listings_list dl ON dl.id = dps.listing_id
        WHERE dps.id = ${input.seedId} LIMIT 1
      `) as any[];
      const r = rows[0];
      if (!r) return null;
      return {
        business_name: r.business_name,
        category: r.category ?? undefined,
        city: r.city ?? undefined,
        state: r.state ?? undefined,
        phone: r.phone ?? undefined,
        website_url: r.website ?? undefined,
      };
    }
    if (input.tenantId) {
      const tenant = (await this.prisma.tenants.findUnique({
        where: { id: input.tenantId },
        select: { name: true },
      })) as any;
      if (!tenant) return null;
      const profile = (await this.prisma.tenant_business_profiles_list.findUnique({
        where: { tenant_id: input.tenantId },
      })) as any;
      return {
        business_name: profile?.business_name ?? tenant.name,
        category: profile?.gbp_category_name ?? undefined,
        city: profile?.city ?? undefined,
        state: profile?.state ?? undefined,
        phone: profile?.phone_number ?? undefined,
        email: profile?.email ?? undefined,
        website_url: profile?.website ?? undefined,
      };
    }
    return null;
  }

  /**
   * Record an intel-report request on the prospect queue — the unified
   * worklist for all subject kinds. Seed subjects pre-link seed_id;
   * tenant subjects carry tenant_id in business_snapshot so resolveRequest
   * can stamp the tenant link + 'upsell' origin on the minted campaign.
   *
   * Dedupe is inherited from addToQueue: a second request for a business
   * that already has an active campaign resolves to campaign_exists.
   */
  async recordRequest(input: ReportRequestInput, ctx?: RequestCtx): Promise<AddToQueueResult> {
    const described = input.business?.business_name
      ? (input.business as SubjectBusinessInput)
      : await this.describeSubjectIdentity(input, ctx);
    if (!described?.business_name) {
      throw new ValidationError('business.business_name is required (or supply seedId/tenantId to resolve it)');
    }
    const snapshot: Record<string, any> = {
      ...described,
      request_kind: 'intel_report',
      ...(input.tenantId ? { tenant_id: input.tenantId } : {}),
      ...(input.prospectId ? { prospect_id: input.prospectId } : {}),
    };
    return MarketingProspectQueueService.addToQueue(
      {
        business_name: described.business_name,
        title: described.business_name,
        category: described.category,
        city: described.city,
        state: described.state,
        source_kind: 'intel_report_request',
        business_snapshot: snapshot,
        priority: input.priority ?? 'normal',
        note: input.note ?? described.note,
        queuedBy: ctx?.userId,
        scope: 'business',
        seed_id: input.seedId,
      },
      ctx,
    );
  }

  // ─── Subject → campaign resolution ─────────────────────────────────────

  /**
   * Resolve a subject to its business-scope campaign + prospect id.
   * Reuse-first: every lane returns an existing campaign before minting.
   */
  async resolveSubject(ref: SubjectRef, ctx?: RequestCtx): Promise<ResolvedSubject> {
    switch (ref.kind) {
      case 'seed':
        return this.resolveFromSeed(ref.seedId, ctx);
      case 'queue':
        return this.resolveFromQueueEntry(ref.queueEntryId, ctx);
      case 'tenant':
        return this.resolveFromTenant(ref.tenantId, ctx);
      case 'business':
        return this.resolveFromBusiness(ref.business, ctx);
    }
  }

  private async finish(campaignId: string, source: SubjectRef['kind'], campaignCreated: boolean, ctx?: RequestCtx, queueEntryId?: string): Promise<ResolvedSubject> {
    const prospectId = await prospectReportService.resolveProspectIdForCampaign(campaignId, ctx);
    const seedId = await this.linkedSeedId(campaignId);
    return { campaignId, prospectId, campaignCreated, source, queueEntryId, seedId };
  }

  private async resolveFromSeed(seedId: string, ctx?: RequestCtx): Promise<ResolvedSubject> {
    const links = (await this.prisma.directory_seed_campaign_links.findMany({
      where: { seed_id: seedId },
      orderBy: { created_at: 'asc' },
      select: { campaign_id: true, link_role: true },
    })) as any[];
    if (links.length === 0) {
      const { default: seedService } = await import('./DirectoryPresenceSeedService.js');
      const result = await seedService.createCampaignFromSeed(
        seedId,
        {},
        { actorType: 'user', actorId: ctx?.userId, ip: ctx?.ip, userAgent: ctx?.userAgent },
      );
      logger.info('ReportSubject: campaign spawned from seed', ctx, { seedId, campaignId: result.campaign.id });
      return this.finish(result.campaign.id, 'seed', true, ctx);
    }
    // Family-wide policy: the tier-1 business-scope campaign owns the
    // subject — link_role stays an association signal, never a resolver
    // filter (same doctrine as seed-audit-chain consumers).
    const chain = await resolveScopedSeedAuditChain(seedId, this.prisma);
    const anchorCampaignId =
      chain.anchorCampaignId ?? chain.priorityCampaignIds[0] ?? chain.linkedCampaignIds[0];
    return this.finish(anchorCampaignId as string, 'seed', false, ctx);
  }

  private async resolveFromQueueEntry(queueEntryId: string, ctx?: RequestCtx): Promise<ResolvedSubject> {
    const result = await MarketingProspectQueueService.createCampaignFromQueue(
      { queueEntryId, actingUserId: ctx?.userId },
      ctx,
    );
    await this.stampTenantLink(result.campaign.id, (result.queueEntry?.business_snapshot as any)?.tenant_id, ctx);
    return this.finish(result.campaign.id, 'queue', result.created, ctx, queueEntryId);
  }

  private async resolveFromTenant(tenantId: string, ctx?: RequestCtx): Promise<ResolvedSubject> {
    const existing = (await this.prisma.mkt_campaigns_list.findFirst({
      where: { tenant_id: tenantId, scope: 'business' } as any,
      orderBy: { created_at: 'desc' },
      select: { id: true },
    })) as any;
    if (existing) {
      return this.finish(existing.id as string, 'tenant', false, ctx);
    }

    const tenant = (await this.prisma.tenants.findUnique({ where: { id: tenantId } })) as any;
    if (!tenant) throw new NotFoundError(`Tenant ${tenantId} not found`);
    const profile = (await this.prisma.tenant_business_profiles_list.findUnique({
      where: { tenant_id: tenantId },
    })) as any;

    const { default: campaignService } = await import('./MarketingCampaignService.js');
    const campaign = await campaignService.createCampaign(
      {
        scope: 'business',
        tenantId,
        businessName: profile?.business_name ?? tenant.name,
        category: profile?.gbp_category_name ?? undefined,
        city: profile?.city ?? undefined,
        state: profile?.state ?? undefined,
        phone: profile?.phone_number ?? undefined,
        email: profile?.email ?? undefined,
        websiteUrl: profile?.website ?? undefined,
        notes: `Service campaign minted for tenant ${tenantId} — intel report triad (ReportSubjectService).`,
      },
      ctx,
    );
    // campaign_origin isn't a create input (update-only) — stamp it so the
    // service lane reads 'upsell' rather than the 'prospect' default (G2).
    await campaignService.updateCampaign(campaign.id, { campaignOrigin: 'upsell' }, ctx);
    logger.info('ReportSubject: tenant service campaign minted', ctx, { tenantId, campaignId: campaign.id });
    return this.finish(campaign.id, 'tenant', true, ctx);
  }

  private async resolveFromBusiness(business: SubjectBusinessInput, ctx?: RequestCtx): Promise<ResolvedSubject> {
    const queued = await this.recordRequest({ business }, ctx);
    if (queued.kind === 'campaign_exists') {
      return this.finish(queued.campaignId, 'business', false, ctx);
    }
    if (queued.kind === 'already_queued') {
      // Request already on the worklist — promote the existing row so the
      // resolve still returns a usable triad when the entry is processable;
      // a non-processable status surfaces the queue entry for the operator.
      try {
        const promoted = await MarketingProspectQueueService.createCampaignFromQueue(
          { queueEntryId: queued.entry.id, actingUserId: ctx?.userId },
          ctx,
        );
        return this.finish(promoted.campaign.id, 'business', promoted.created, ctx, queued.entry.id);
      } catch (error) {
        logger.warn('ReportSubject: already-queued entry not promotable — returning entry for operator triage', ctx, {
          queueEntryId: queued.entry.id,
          error: (error as Error).message,
        });
        throw new ValidationError(
          `Business is already on the request worklist (${queued.entry.id}) and is not promotable yet — resolve its queue status first`,
        );
      }
    }
    const promoted = await MarketingProspectQueueService.createCampaignFromQueue(
      { queueEntryId: queued.entry.id, actingUserId: ctx?.userId },
      ctx,
    );
    return this.finish(promoted.campaign.id, 'business', promoted.created, ctx, queued.entry.id);
  }

  /**
   * Stamp tenant_id + 'upsell' origin onto a campaign minted for a tenant
   * request (queue rows carry the tenant link in business_snapshot).
   * tenant_id is written directly — updateCampaign doesn't map it, and
   * linkCampaignToTenant fires conversion notifications meant for
   * prospect→customer graduation, not a service campaign.
   */
  private async stampTenantLink(campaignId: string, tenantId: string | undefined, ctx?: RequestCtx): Promise<void> {
    if (!tenantId) return;
    await this.prisma.mkt_campaigns_list.update({
      where: { id: campaignId },
      data: { tenant_id: tenantId } as any,
    });
    const { default: campaignService } = await import('./MarketingCampaignService.js');
    await campaignService.updateCampaign(campaignId, { campaignOrigin: 'upsell' }, ctx);
    logger.info('ReportSubject: tenant link stamped on minted campaign', ctx, { campaignId, tenantId });
  }

  /**
   * The seed covering this subject's campaign family — siblings share the
   * prospect's seed via link_role='sibling', so the lookup spans the whole
   * business_prospect_id group, not just the resolved campaign.
   */
  async linkedSeedId(campaignId: string): Promise<string | null> {
    const rows = ((await this.prisma.$queryRaw<{ seed_id: string }[]>`
      SELECT dscl.seed_id
      FROM directory_seed_campaign_links dscl
      JOIN mkt_campaigns_list mc ON mc.id = dscl.campaign_id
      WHERE dscl.campaign_id = ${campaignId}
         OR (mc.business_prospect_id IS NOT NULL
             AND mc.business_prospect_id = (
               SELECT business_prospect_id FROM mkt_campaigns_list WHERE id = ${campaignId}
             ))
      ORDER BY dscl.created_at ASC
      LIMIT 1
    `) as { seed_id: string }[] | null) ?? [];
    return rows[0]?.seed_id ?? null;
  }

  /**
   * "Seed this business" — the M3 upsell (spec §5). Mints a directory seed
   * from the resolved subject's campaign via the same createFromCampaign
   * primitive as "Add to place listing" (manual lane, operator-decided
   * publish). Idempotent: a family seed returns {created:false}. When the
   * request row is passed, its seed_id gets stamped so future resolves go
   * through the seed family.
   */
  async seedSubject(
    input: { campaignId: string; queueEntryId?: string; publish?: boolean },
    ctx?: RequestCtx,
  ): Promise<{ created: boolean; seedId: string; slug?: string; publicUrl?: string }> {
    const existing = await this.linkedSeedId(input.campaignId);
    if (existing) return { created: false, seedId: existing };

    const { default: seedService } = await import('./DirectoryPresenceSeedService.js');
    const result = await seedService.createFromCampaign(
      input.campaignId,
      { publish: input.publish ?? false },
      { actorType: 'user', actorId: ctx?.userId, ip: ctx?.ip, userAgent: ctx?.userAgent },
    );
    if (input.queueEntryId) {
      await this.prisma.mkt_prospect_queue.update({
        where: { id: input.queueEntryId },
        data: { seed_id: result.seedId } as any,
      });
    }
    logger.info('ReportSubject: subject seeded', ctx, { campaignId: input.campaignId, seedId: result.seedId });
    return { created: result.created, seedId: result.seedId, slug: result.slug, publicUrl: result.publicUrl };
  }

  // ─── Request resolution → triad + readiness ────────────────────────────

  /**
   * Promote an intel_report_request queue row to the triad and report
   * readiness. Idempotent — a processed row resolves to its campaign.
   */
  async resolveRequest(queueEntryId: string, ctx?: RequestCtx): Promise<ResolvedSubject & {
    availableChapters: string[];
    latestAuditAt: string | null;
    reportReady: boolean;
  }> {
    const entry = (await this.prisma.mkt_prospect_queue.findUnique({ where: { id: queueEntryId } })) as any;
    if (!entry) throw new NotFoundError(`Queue entry ${queueEntryId} not found`);
    if (entry.source_kind !== 'intel_report_request') {
      throw new ValidationError(`Queue entry ${queueEntryId} is not an intel report request (source_kind=${entry.source_kind})`);
    }
    // Seed-linked requests resolve through the seed's existing campaign
    // family first — queue promote would mint a second campaign for a
    // subject the seed lane already serves. Stamp the row processed so the
    // worklist closes (createCampaignFromQueue does this itself on the
    // queue path).
    const resolved = entry.seed_id
      ? await this.resolveFromSeed(entry.seed_id, ctx)
      : await this.resolveFromQueueEntry(queueEntryId, ctx);
    // Tenant requests resolved through the seed family still need tenant_id
    // on the resolved campaign — without it the tenant delivery surface
    // (GET /tenants/:id/intel-report) never sees the minted link. The queue
    // path stamps it via resolveFromQueueEntry; the origin stays 'prospect'
    // here because the seed-family campaign predates the request.
    const snapshotTenantId = (entry.business_snapshot as any)?.tenant_id as string | undefined;
    if (entry.seed_id && snapshotTenantId) {
      await this.prisma.mkt_campaigns_list.update({
        where: { id: resolved.campaignId },
        data: { tenant_id: snapshotTenantId } as any,
      });
    }
    if (entry.seed_id && entry.processed_campaign_id !== resolved.campaignId) {
      await this.prisma.mkt_prospect_queue.update({
        where: { id: queueEntryId },
        data: { processed_campaign_id: resolved.campaignId, status: 'campaign_created', processed_at: new Date() } as any,
      });
    }
    return { ...resolved, ...(await this.readiness(resolved.prospectId, resolved.campaignId, ctx, resolved.seedId)) };
  }

  /**
   * Report readiness for a resolved subject — what the operator needs for
   * the generate-vs-serve decision: which chapters can build today and how
   * fresh the underlying audit is. A seed subject scopes the chapter set
   * to that location (chain-shared prospects).
   */
  async readiness(prospectId: string, campaignId: string, ctx?: RequestCtx, seedId?: string | null): Promise<{
    availableChapters: string[];
    latestAuditAt: string | null;
    reportReady: boolean;
  }> {
    const available = await prospectReportService.listAvailableChapters(prospectId, ctx, seedId ?? undefined);
    const latest = (await this.prisma.mkt_audits_list.findFirst({
      where: { campaign_id: campaignId, platform: { in: ['business_analysis', 'website_positioning'] } },
      orderBy: { created_at: 'desc' },
      select: { created_at: true },
    })) as any;
    return {
      availableChapters: available,
      latestAuditAt: latest ? (latest.created_at as Date).toISOString() : null,
      reportReady: available.length > 0,
    };
  }
}

export const reportSubjectService = ReportSubjectService.getInstance();
export default reportSubjectService;
