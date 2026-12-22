/**
 * ProspectCommunicationService
 *
 * Prospect-scoped communication history — one timeline that spans the whole
 * relationship, from pre-campaign seed touches (the "is this business even
 * real / who do I talk to" phone calls) through campaign outreach log rows.
 *
 * The two source records are keyed differently and carry different channel
 * vocabularies, so this service is a read-only aggregator + normalizer:
 *
 *   - directory_seed_outreach_touches (pre-campaign; keyed by seed_id)
 *     channel: call | email | sms | mail | form | referral | visit | other
 *   - mkt_outreach_log (post-campaign; keyed by campaign_id)
 *     channel: phone | email | website | social | in_person | other
 *
 * A "prospect" is anchored on the queue entry (mkt_prospect_queue) — the
 * queue is the prospect registry and carries both the seed link (pre-campaign)
 * and the processed campaign link (post-campaign). Sibling campaigns that
 * share a business_prospect_id are folded in so multi-archetype outreach
 * shows as a single conversation.
 *
 * Read-only: no writes, no new tables, no migrations.
 *
 * Pattern: singleton extends BaseService (Prisma directly, RequestCtx
 * logging, handleError). Mirrors MarketingProspectQueueService.
 */

import { BaseService } from './BaseService';
import { logger } from '../logger';
import type { RequestCtx } from '../context';
import { NotFoundError, ValidationError } from '../middleware/errorHandler';
import DirectoryPresenceSeedService from './DirectoryPresenceSeedService';
import { resolveProvingGroundBadges, type ProvingGroundBadge } from './provingGroundBadge';

// ─── Types ──────────────────────────────────────────────────────────────

export type ProspectCommunicationDirection = 'inbound' | 'outbound' | 'system';

export interface ProspectCommunicationEvent {
  id: string;
  /** Which record the event came from. */
  source: 'campaign_outreach' | 'seed_touch' | 'inbound_touch' | 'claim_request' | 'analytics' | 'system';
  /** Inbound replies are 'inbound'; outbound touches 'outbound'; claims/analytics 'system'. */
  direction: ProspectCommunicationDirection;
  occurred_at: string;
  /** Timestamptz the row was logged (campaign logs: created_at); null for other sources. */
  logged_at: string | null;
  /** Normalized channel vocabulary (see CHANNEL_ALIASES). */
  channel: string;
  /** The channel exactly as stored on the source row. */
  raw_channel: string;
  outcome: string | null;
  outcome_label: string;
  subject: string | null;
  message: string | null;
  notes: string | null;
  contacted_by: string | null;
  campaign_id: string | null;
  campaign_title: string | null;
  stage_at_time: string | null;
  follow_up_date: string | null;
  follow_up_completed_at: string | null;
  delivery_status: string | null;
  call_details: Record<string, any> | null;
  /** Recording URL when the call carries one (migration 295 for seed touches;
   *  call_details.recording_url for campaign calls). */
  recording_url: string | null;
  recording_duration_seconds: number | null;
  anchor_snapshot: Record<string, any> | null;
  verification_results: Record<string, any>[] | null;
  /** True for machine-generated rows (auto follow-ups, report delivery). */
  system_generated: boolean;
  /** Composed draft / unsent row — pending, failed, or retrying delivery. */
  draft?: boolean;
  /** Fragment provenance for composed messages ([{kind, ref}]). */
  composition_refs?: Array<{ kind: string; ref: string }>;
}

export interface ProspectCommunicationSummary {
  total_events: number;
  first_contact_at: string | null;
  last_contact_at: string | null;
  days_since_last_contact: number | null;
  last_outcome: string | null;
  last_channel: string | null;
  by_channel: Record<string, number>;
  by_source: { campaign_outreach: number; seed_touch: number; inbound_touch: number };
  next_follow_up_at: string | null;
}

export interface ProspectSummary {
  /** Queue entry id — the prospect anchor. */
  id: string;
  business_name: string | null;
  title: string | null;
  category: string | null;
  city: string | null;
  state: string | null;
  status: string;
  priority: string;
  assigned_to: string | null;
  seed_id: string | null;
  campaign_id: string | null;
  campaign_title: string | null;
  campaign_stage: string | null;
  business_prospect_id: string | null;
  last_contact_at: string | null;
  contact_count: number;
  /** Direct proving-ground stamp on the queue row (migration 282). */
  proving_ground_id: string | null;
  /** Resolved PG badge — the PG this prospect belongs to via either linkage
   *  (direct stamp, or a source campaign that is a PG / discovery child of
   *  one). Null when ungrouped. Populated on the list read (picker filters). */
  proving_ground: ProvingGroundBadge | null;
  /** Populated on the timeline payload only — the raw queue row's snapshot,
   *  needed by the shared resolve-verification modal to pre-fill verified NAP. */
  business_snapshot?: Record<string, any> | null;
  verification?: Record<string, any> | null;
  /** Contact channels from the processed campaign + linked seed listing. */
  campaign_whatsapp_number?: string | null;
  listing_whatsapp_number?: string | null;
}

export interface ProspectTimeline {
  prospect: ProspectSummary;
  summary: ProspectCommunicationSummary;
  events: ProspectCommunicationEvent[];
  /** Pending/failed/retrying campaign rows across every linked campaign —
   *  the Drafts strip (§3.2). Same rows as the draft-flagged events. */
  drafts: ProspectCommunicationEvent[];
  /** Every campaign folded into this timeline (processed + siblings). */
  campaigns: Array<{
    id: string;
    title: string | null;
    stage: string | null;
    archetype?: string | null;
    archetype_label?: string | null;
  }>;
}

/** delivery_status values that mean "not sent yet" — never a real contact. */
export const DRAFT_DELIVERY_STATUSES = ['pending', 'failed', 'retrying'] as const;
const DRAFT_DELIVERY_SET = new Set<string>(DRAFT_DELIVERY_STATUSES);

export interface ListProspectsFilters {
  status?: string[];
  category?: string;
  city?: string;
  search?: string;
  /** Resolve the prospect anchored on a seed (deep-link from the seed page). */
  seedId?: string;
  /** Resolve the prospect for a campaign — the queue row's processed
   *  campaign, a seed-linked campaign, or a sibling sharing the business
   *  prospect (deep-link from the campaign page). */
  campaignId?: string;
  limit?: number;
}

interface SeedLinkedCampaign {
  id: string;
  title: string | null;
  business_name: string | null;
  stage: string;
  business_prospect_id: string | null;
  link_role: string;
  created_at: Date;
}

// ─── Channel normalization ──────────────────────────────────────────────

// Seed-touch channels → the ecosystem display vocabulary. Campaign
// outreach-log channels already use it. Mirrors the mapping in
// ProvingGroundCadenceService (CHANNEL_TO_OUTREACH), kept separate because
// that one collapses mail→other for the campaign-log taxonomy, whereas the
// operator-facing history should preserve the real channel.
const CHANNEL_ALIASES: Record<string, string> = {
  call: 'phone',
  visit: 'in_person',
  social_dm: 'social',
};

export function normalizeChannel(channel: string | null | undefined): string {
  if (!channel) return 'other';
  return CHANNEL_ALIASES[channel] ?? channel;
}

const CHANNEL_LABELS: Record<string, string> = {
  phone: 'Phone',
  email: 'Email',
  sms: 'SMS',
  mail: 'Mail',
  form: 'Form',
  referral: 'Referral',
  in_person: 'In person',
  website: 'Website',
  social: 'Social Media DM',
  social_dm: 'Social Media DM',
  messenger: 'Messenger',
  other: 'Other',
};

export function channelLabel(channel: string): string {
  return CHANNEL_LABELS[channel] ?? channel;
}

// ─── Outcome labels ─────────────────────────────────────────────────────

const OUTCOME_LABELS: Record<string, string> = {
  // campaign outreach-log outcomes
  reached: 'Reached',
  no_answer: 'No answer',
  left_message: 'Left message',
  interested: 'Interested',
  not_interested: 'Not interested',
  callback_scheduled: 'Callback scheduled',
  auto_follow_up_scheduled: 'Auto follow-up scheduled',
  wrong_number: 'Wrong number',
  disconnected_number: 'Disconnected',
  seed_outreach_scheduled: 'Seed outreach scheduled',
  freshness_verified: 'Freshness verified',
  freshness_failed: 'Freshness failed',
  // seed-touch outcomes
  connected: 'Connected',
  no_response: 'No response',
  no_reply: 'No reply',
  voicemail: 'Voicemail',
  bad_number: 'Bad number',
  bounce: 'Bounced',
  unread: 'Unread',
  read_no_reply: 'Read, no reply',
  form_submitted: 'Form submitted',
  referral_asked: 'Referral asked',
  claimed: 'Claimed',
  report_delivered: 'Report delivered',
  report_viewed: 'Report viewed',
  report_claimed: 'Report claimed',
  report_declined: 'Report declined',
  claim_qr_generated: 'Claim QR generated',
  announce_scheduled: 'Announce scheduled',
  announce_delivered: 'Announce delivered',
  // inbound-touch outcomes (mkt_inbound_touches)
  question: 'Question',
  callback_requested: 'Callback requested',
  opt_out: 'Opted out',
  spam: 'Spam',
  // claim lifecycle events (include=claims)
  claim_submitted: 'Claim submitted',
  claim_approved: 'Claim approved',
  claim_rejected: 'Claim rejected',
  claim_withdrawn: 'Claim withdrawn',
  other: 'Other',
};

function outcomeLabel(outcome: string | null): string {
  if (!outcome) return 'Logged';
  return OUTCOME_LABELS[outcome] ?? outcome.replace(/_/g, ' ');
}

// Machine-generated events — auto follow-ups and report-delivery touches.
// Surfaced with a "System" badge so they don't read as operator activity.
const SYSTEM_OUTCOMES = new Set([
  'auto_follow_up_scheduled',
  'report_delivered',
  'report_viewed',
  'report_claimed',
  'report_declined',
  'claim_qr_generated',
  'announce_scheduled',
  // claim lifecycle events (include=claims)
  'claim_submitted',
  'claim_approved',
  'claim_rejected',
  'claim_withdrawn',
]);

// Inbound-touch capture (mkt_inbound_touches, migration 423). Channel and
// outcome vocabularies mirror the DB CHECKs.
export const INBOUND_CHANNELS = [
  'phone', 'email', 'sms', 'form', 'website', 'social', 'whatsapp', 'messenger', 'other',
] as const;
export type InboundChannel = (typeof INBOUND_CHANNELS)[number];

export const INBOUND_OUTCOMES = [
  'interested', 'not_interested', 'question', 'callback_requested', 'opt_out', 'spam', 'other',
] as const;
export type InboundOutcome = (typeof INBOUND_OUTCOMES)[number];

export interface LogInboundTouchInput {
  channel: InboundChannel;
  outcome: InboundOutcome;
  occurred_at?: string;
  contact_name?: string | null;
  contact_email?: string | null;
  contact_phone?: string | null;
  message?: string | null;
}

// ─── Service ────────────────────────────────────────────────────────────

class ProspectCommunicationServiceClass extends BaseService {
  private static instance: ProspectCommunicationServiceClass;

  private constructor() {
    super();
  }

  static getInstance(): ProspectCommunicationServiceClass {
    if (!ProspectCommunicationServiceClass.instance) {
      ProspectCommunicationServiceClass.instance = new ProspectCommunicationServiceClass();
    }
    return ProspectCommunicationServiceClass.instance;
  }

  /**
   * List prospects for the picker. Anchored on mkt_prospect_queue, decorated
   * with the processed campaign and rolled-up contact counts. All statuses
   * are included by default — a dismissed prospect still has a history worth
   * reading.
   */
  async listProspects(filters: ListProspectsFilters = {}, ctx?: RequestCtx): Promise<ProspectSummary[]> {
    try {
      const where: any = {};
      if (filters.status?.length) where.status = { in: filters.status };
      if (filters.category) where.category = { equals: filters.category, mode: 'insensitive' };
      if (filters.city) where.city = { equals: filters.city, mode: 'insensitive' };
      if (filters.search?.trim()) {
        const q = filters.search.trim();
        where.OR = [
          { business_name: { contains: q, mode: 'insensitive' } },
          { title: { contains: q, mode: 'insensitive' } },
          { city: { contains: q, mode: 'insensitive' } },
        ];
      }
      if (filters.seedId) where.seed_id = filters.seedId;
      if (filters.campaignId) {
        // Campaign → prospect anchor: the queue row's processed campaign, a
        // seed-linked campaign (directory_seed_campaign_links), or a sibling
        // campaign sharing the business_prospect_id.
        const campaign = await this.prisma.mkt_campaigns_list.findUnique({
          where: { id: filters.campaignId },
          select: { business_prospect_id: true },
        });
        const siblingIds = new Set<string>([filters.campaignId]);
        if (campaign?.business_prospect_id) {
          const siblings = await this.prisma.mkt_campaigns_list.findMany({
            where: { business_prospect_id: campaign.business_prospect_id, scope: 'business' } as any,
            select: { id: true },
          });
          for (const s of siblings) siblingIds.add(s.id);
        }
        const seedLinks = await this.prisma.directory_seed_campaign_links.findMany({
          where: { campaign_id: { in: [...siblingIds] } },
          select: { seed_id: true },
        });
        const seedIds = [...new Set((seedLinks as any[]).map((l) => l.seed_id))];
        const orClauses: any[] = [{ processed_campaign_id: { in: [...siblingIds] } }];
        if (seedIds.length) orClauses.push({ seed_id: { in: seedIds } });
        where.AND = [...(where.AND ?? []), { OR: orClauses }];
      }

      // Suppressed seeds are terminal — hide their queue rows from the picker.
      where.AND = [
        ...(where.AND ?? []),
        {
          OR: [
            { seed_id: null },
            { directory_presence_seeds: { is: { status: { not: 'suppressed' } } } },
          ],
        },
      ];

      const limit = Math.max(1, Math.min(filters.limit ?? 200, 500));

      const entries = await this.prisma.mkt_prospect_queue.findMany({
        where,
        orderBy: [
          { status: 'asc' },
          { priority: 'desc' },
          { created_at: 'desc' },
        ],
        take: limit,
        include: {
          mkt_campaigns_list_mkt_prospect_queue_processed_campaign_idTomkt_campaigns_list: {
            select: { id: true, title: true, business_name: true, stage: true, business_prospect_id: true },
          },
        },
      });

      if (entries.length === 0) return [];

      // Roll up contact counts + last-contact in two grouped queries rather
      // than N per-prospect queries.
      const seedIds = entries.map((e) => e.seed_id).filter((v): v is string => !!v);
      // Campaigns spawned straight from a seed link to the seed
      // (directory_seed_campaign_links), not to the queue row's
      // processed_campaign_id — fold those business-scope campaigns in so the
      // picker's campaign linkage and contact roll-ups see them.
      const seedLinked = await this.resolveSeedLinkedCampaigns(seedIds);
      const campaignIds = new Set<string>();
      for (const e of entries) {
        if (e.processed_campaign_id) campaignIds.add(e.processed_campaign_id);
        for (const c of seedLinked.get(e.seed_id ?? '') ?? []) campaignIds.add(c.id);
      }

      const seedStats = new Map<string, { count: number; last: Date | null }>();
      if (seedIds.length) {
        const rows = await this.prisma.directory_seed_outreach_touches.groupBy({
          by: ['seed_id'],
          where: { seed_id: { in: seedIds } },
          _count: { _all: true },
          _max: { occurred_at: true },
        });
        for (const r of rows as any[]) {
          seedStats.set(r.seed_id, { count: r._count?._all ?? 0, last: r._max?.occurred_at ?? null });
        }
      }

      const campaignStats = new Map<string, { count: number; last: Date | null }>();
      if (campaignIds.size) {
        const rows = await this.prisma.mkt_outreach_log.groupBy({
          by: ['campaign_id'],
          // Pending drafts (operator-send queue) are not contacts.
          where: { campaign_id: { in: [...campaignIds] }, delivery_status: { not: 'pending' } },
          _count: { _all: true },
          _max: { contact_date: true },
        });
        for (const r of rows as any[]) {
          campaignStats.set(r.campaign_id, { count: r._count?._all ?? 0, last: r._max?.contact_date ?? null });
        }
      }

      const pgByEntry = await resolveProvingGroundBadges(entries as any[], ctx);

      return entries.map((e) => {
        const processed = (e as any)
          .mkt_campaigns_list_mkt_prospect_queue_processed_campaign_idTomkt_campaigns_list;
        const linked = seedLinked.get(e.seed_id ?? '') ?? [];
        const primaryLinked = linked[0] ?? null;
        const campaign = processed ?? primaryLinked;
        const seed = e.seed_id ? seedStats.get(e.seed_id) : undefined;
        const entryCampaignIds = [
          ...(e.processed_campaign_id ? [e.processed_campaign_id] : []),
          ...linked.map((c) => c.id),
        ];
        let campCount = 0;
        let campLast: Date | null = null;
        for (const cid of new Set(entryCampaignIds)) {
          const cs = campaignStats.get(cid);
          if (!cs) continue;
          campCount += cs.count;
          if (cs.last && (!campLast || cs.last > campLast)) campLast = cs.last;
        }
        const lastDates = [seed?.last, campLast].filter((d): d is Date => !!d);
        const last = lastDates.length
          ? new Date(Math.max(...lastDates.map((d) => d.getTime())))
          : null;
        return {
          id: e.id,
          business_name: e.business_name ?? null,
          title: e.title ?? null,
          category: e.category ?? null,
          city: e.city ?? null,
          state: e.state ?? null,
          status: e.status,
          priority: e.priority,
          assigned_to: e.assigned_to ?? null,
          seed_id: e.seed_id ?? null,
          campaign_id: e.processed_campaign_id ?? primaryLinked?.id ?? null,
          campaign_title: campaign?.title ?? campaign?.business_name ?? null,
          campaign_stage: campaign?.stage ?? null,
          business_prospect_id: campaign?.business_prospect_id ?? null,
          last_contact_at: last ? last.toISOString() : null,
          contact_count: (seed?.count ?? 0) + campCount,
          proving_ground_id: (e as any).proving_ground_id ?? null,
          proving_ground: pgByEntry.get(e.id) ?? null,
        };
      });
    } catch (error) {
      logger.error('Failed to list prospects for communications', ctx, {
        error: (error as Error).message,
      });
      throw this.handleError(error, ctx);
    }
  }

  /**
   * Build the unified communication timeline for a prospect (queue entry).
   * Folds in the processed campaign plus any sibling campaigns sharing its
   * business_prospect_id, and the prospect's seed touches.
   */
  async getTimeline(
    queueEntryId: string,
    ctx?: RequestCtx,
    options: { include?: string[] } = {},
  ): Promise<ProspectTimeline> {
    try {
      const entry = await this.prisma.mkt_prospect_queue.findUnique({
        where: { id: queueEntryId },
      });
      if (!entry) throw new NotFoundError(`Prospect ${queueEntryId} not found`);

      const include = new Set(options.include ?? []);

      // Resolve the campaign set: the processed campaign, any business-scope
      // campaign linked to the prospect's seed (seed-spawned campaigns don't
      // set processed_campaign_id), plus siblings that share a
      // business_prospect_id (multi-archetype outreach is one conversation
      // from the prospect's side).
      const seedLinked = entry.seed_id
        ? (await this.resolveSeedLinkedCampaigns([entry.seed_id])).get(entry.seed_id) ?? []
        : [];
      const primaryLinked = seedLinked[0] ?? null;
      const primaryCampaignId = entry.processed_campaign_id ?? primaryLinked?.id ?? null;

      const campaignIds = new Set<string>();
      if (entry.processed_campaign_id) campaignIds.add(entry.processed_campaign_id);
      for (const c of seedLinked) campaignIds.add(c.id);

      let businessProspectId: string | null = null;
      if (primaryCampaignId) {
        const primary = entry.processed_campaign_id
          ? await this.prisma.mkt_campaigns_list.findUnique({
              where: { id: entry.processed_campaign_id },
              select: { business_prospect_id: true },
            })
          : { business_prospect_id: primaryLinked?.business_prospect_id ?? null };
        businessProspectId = primary?.business_prospect_id ?? null;
        if (businessProspectId) {
          const siblings = await this.prisma.mkt_campaigns_list.findMany({
            where: { business_prospect_id: businessProspectId, scope: 'business' } as any,
            select: { id: true },
          });
          for (const s of siblings) campaignIds.add(s.id);
        }
      }

      const idList = [...campaignIds];
      const campaigns = idList.length
        ? await this.prisma.mkt_campaigns_list.findMany({
            where: { id: { in: idList } },
            select: {
              id: true,
              title: true,
              business_name: true,
              stage: true,
              whatsapp_number: true,
              playbook_code: true,
            },
          })
        : [];
      const campaignById = new Map(campaigns.map((c) => [c.id, c]));

      const [logs, touches, inboundRows, archetypes] = await Promise.all([
        idList.length
          ? this.prisma.mkt_outreach_log.findMany({
              where: { campaign_id: { in: idList } },
              orderBy: { contact_date: 'desc' },
            })
          : Promise.resolve([] as any[]),
        entry.seed_id
          ? DirectoryPresenceSeedService.listOutreachTouches(entry.seed_id)
          : Promise.resolve([] as any[]),
        this.prisma.mkt_inbound_touches.findMany({
          where: { prospect_id: queueEntryId },
          orderBy: { occurred_at: 'desc' },
        }),
        this.resolveCampaignArchetypes(campaigns as any[], ctx),
      ]);

      const [claimEvents, engagementEvents] = await Promise.all([
        include.has('claims') && entry.seed_id
          ? this.claimEvents(entry.seed_id)
          : Promise.resolve([] as ProspectCommunicationEvent[]),
        include.has('engagement') && entry.seed_id
          ? this.engagementEvents(entry.seed_id)
          : Promise.resolve([] as ProspectCommunicationEvent[]),
      ]);

      const events: ProspectCommunicationEvent[] = [
        ...logs.map((l: any) => this.campaignEvent(l, campaignById)),
        ...touches.map((t: any) => this.seedEvent(t)),
        ...(inboundRows as any[]).map((r: any) => this.inboundEvent(r)),
        ...claimEvents,
        ...engagementEvents,
      ].sort((a, b) => {
        const delta = new Date(b.occurred_at).getTime() - new Date(a.occurred_at).getTime();
        if (delta !== 0) return delta;
        return new Date(b.logged_at ?? b.occurred_at).getTime() - new Date(a.logged_at ?? a.occurred_at).getTime();
      });

      const summary = this.buildSummary(events, logs as any[]);
      const drafts = events.filter((e) => e.draft === true);

      const processed = primaryCampaignId
        ? campaignById.get(primaryCampaignId)
        : undefined;

      const pgBadges = await resolveProvingGroundBadges([entry as any], ctx);

      let listingWhatsapp: string | null = null;
      if (entry.seed_id) {
        try {
          const seedRows = await this.prisma.$queryRaw<any[]>`
            SELECT dl.whatsapp_number
            FROM directory_presence_seeds dps
            JOIN directory_listings_list dl ON dl.id = dps.listing_id
            WHERE dps.id = ${entry.seed_id}
            LIMIT 1
          `;
          listingWhatsapp = seedRows[0]?.whatsapp_number ?? null;
        } catch {
          listingWhatsapp = null;
        }
      }

      const prospect: ProspectSummary = {
        id: entry.id,
        business_name: entry.business_name ?? null,
        title: entry.title ?? null,
        category: entry.category ?? null,
        city: entry.city ?? null,
        state: entry.state ?? null,
        status: entry.status,
        priority: entry.priority,
        assigned_to: entry.assigned_to ?? null,
        seed_id: entry.seed_id ?? null,
        campaign_id: primaryCampaignId,
        campaign_title: processed?.title ?? processed?.business_name ?? null,
        campaign_stage: processed?.stage ?? null,
        business_prospect_id: businessProspectId,
        last_contact_at: summary.last_contact_at,
        contact_count: summary.total_events,
        proving_ground_id: (entry as any).proving_ground_id ?? null,
        proving_ground: pgBadges.get(entry.id) ?? null,
        business_snapshot: (entry.business_snapshot ?? null) as Record<string, any> | null,
        verification: (entry.verification ?? null) as Record<string, any> | null,
        campaign_whatsapp_number: (processed as any)?.whatsapp_number ?? null,
        listing_whatsapp_number: listingWhatsapp,
      };

      return {
        prospect,
        summary,
        events,
        drafts,
        campaigns: campaigns.map((c) => {
          const arch = archetypes.get(c.id);
          return {
            id: c.id,
            title: c.title ?? c.business_name ?? null,
            stage: c.stage,
            archetype: arch?.archetype ?? null,
            archetype_label: arch?.archetype_label ?? null,
          };
        }),
      };
    } catch (error) {
      logger.error('Failed to build prospect timeline', ctx, {
        error: (error as Error).message,
        queueEntryId,
      });
      throw this.handleError(error, ctx);
    }
  }

  private async resolveCampaignArchetypes(
    campaigns: Array<{ id: string; playbook_code?: string | null }>,
    ctx?: RequestCtx,
  ): Promise<Map<string, { archetype: string; archetype_label: string }>> {
    const result = new Map<string, { archetype: string; archetype_label: string }>();
    if (!campaigns.length) return result;
    const campaignIds = campaigns.map((c) => c.id);
    try {
      const triageRows = await this.prisma.mkt_campaign_triage_results.findMany({
        where: { campaign_id: { in: campaignIds } },
        include: {
          playbook: { select: { archetype: true, archetype_label: true } },
          overridden_playbook: { select: { archetype: true, archetype_label: true } },
        },
      });
      for (const row of triageRows as any[]) {
        if (row.is_operator_accepted !== true) continue;
        const pb = row.overridden_playbook ?? row.playbook;
        if (pb?.archetype) {
          result.set(row.campaign_id, {
            archetype: pb.archetype,
            archetype_label: pb.archetype_label ?? pb.archetype,
          });
        }
      }

      // Campaigns without an accepted triage fall back to their declared
      // playbook lane — a sibling campaign is created FOR a playbook and
      // playbook_code is that declaration. Mirrors the precedence in
      // OutreachOpenerService.resolveDeclaredArchetype (triage → declared
      // lane); the audit-derived fallback is intentionally not recomputed
      // per campaign on this read path.
      const undeclared = campaigns.filter((c) => !result.has(c.id) && c.playbook_code);
      if (undeclared.length) {
        const codes = [...new Set(undeclared.map((c) => c.playbook_code as string))];
        const playbooks = await this.prisma.mkt_playbook_catalog.findMany({
          where: { code: { in: codes } },
          select: { code: true, archetype: true, archetype_label: true },
        });
        const byCode = new Map((playbooks as any[]).map((p) => [p.code, p]));
        for (const c of undeclared) {
          const pb = byCode.get(c.playbook_code as string);
          if (pb?.archetype) {
            result.set(c.id, {
              archetype: pb.archetype,
              archetype_label: pb.archetype_label ?? pb.archetype,
            });
          }
        }
      }
    } catch (error) {
      logger.warn('Failed to resolve campaign archetypes for prospect timeline', ctx, {
        error: (error as Error).message,
        campaignCount: campaignIds.length,
      });
    }
    return result;
  }

  /**
   * Business-scope campaigns linked to each seed via
   * directory_seed_campaign_links. Campaigns spawned from a seed never set
   * mkt_prospect_queue.processed_campaign_id, so this is how a still-queued
   * prospect can nevertheless have a campaign. Ordered primary first, then
   * newest; scan/discovery (non-business) links are ignored — those are the
   * source campaigns that produced the seed, not the prospect's campaign.
   */
  private async resolveSeedLinkedCampaigns(
    seedIds: string[],
  ): Promise<Map<string, SeedLinkedCampaign[]>> {
    const bySeed = new Map<string, SeedLinkedCampaign[]>();
    const ids = [...new Set(seedIds.filter(Boolean))];
    if (!ids.length) return bySeed;

    const rows = await this.prisma.directory_seed_campaign_links.findMany({
      where: { seed_id: { in: ids } },
      select: {
        seed_id: true,
        link_role: true,
        created_at: true,
        mkt_campaigns_list: {
          select: {
            id: true,
            title: true,
            business_name: true,
            stage: true,
            business_prospect_id: true,
            scope: true,
          },
        },
      },
    });

    for (const r of rows as any[]) {
      const c = r.mkt_campaigns_list;
      if (!c || c.scope !== 'business') continue;
      const list = bySeed.get(r.seed_id) ?? [];
      list.push({
        id: c.id,
        title: c.title ?? null,
        business_name: c.business_name ?? null,
        stage: c.stage,
        business_prospect_id: c.business_prospect_id ?? null,
        link_role: r.link_role,
        created_at: new Date(r.created_at),
      });
      bySeed.set(r.seed_id, list);
    }

    const rank = (role: string) => (role === 'primary' ? 0 : role === 'sibling' ? 1 : 2);
    for (const list of bySeed.values()) {
      list.sort(
        (a, b) =>
          rank(a.link_role) - rank(b.link_role) ||
          b.created_at.getTime() - a.created_at.getTime(),
      );
    }
    return bySeed;
  }

  // ─── Mappers ──────────────────────────────────────────────────────────

  private campaignEvent(
    log: any,
    campaignById: Map<string, { id: string; title: string | null; business_name: string | null; stage: string }>,
  ): ProspectCommunicationEvent {
    const campaign = campaignById.get(log.campaign_id);
    const callDetails = (log.call_details ?? null) as Record<string, any> | null;
    const channel = normalizeChannel(log.contact_channel);
    return {
      id: log.id,
      source: 'campaign_outreach',
      direction: 'outbound',
      occurred_at: new Date(log.contact_date).toISOString(),
      logged_at: log.created_at ? new Date(log.created_at).toISOString() : null,
      channel,
      raw_channel: log.contact_channel,
      outcome: log.outcome ?? null,
      outcome_label: outcomeLabel(log.outcome ?? null),
      subject: log.message_subject ?? null,
      message: log.message_snapshot ?? null,
      notes: log.notes ?? null,
      contacted_by: log.contacted_by ?? null,
      campaign_id: log.campaign_id,
      campaign_title: campaign?.title ?? campaign?.business_name ?? null,
      stage_at_time: log.stage_at_time ?? null,
      follow_up_date: log.follow_up_date ? new Date(log.follow_up_date).toISOString() : null,
      follow_up_completed_at: log.follow_up_completed_at
        ? new Date(log.follow_up_completed_at).toISOString()
        : null,
      delivery_status: log.delivery_status ?? null,
      call_details: callDetails,
      recording_url: (callDetails?.recording_url as string) ?? null,
      recording_duration_seconds:
        callDetails?.recording_duration_seconds != null
          ? Number(callDetails.recording_duration_seconds)
          : null,
      anchor_snapshot: (log.anchor_snapshot ?? null) as Record<string, any> | null,
      verification_results: (log.verification_results ?? null) as Record<string, any>[] | null,
      system_generated: SYSTEM_OUTCOMES.has(log.outcome ?? ''),
      draft: DRAFT_DELIVERY_SET.has(log.delivery_status ?? ''),
      composition_refs: Array.isArray(log.composition_refs)
        ? (log.composition_refs as Array<{ kind: string; ref: string }>)
        : [],
    };
  }

  private seedEvent(touch: any): ProspectCommunicationEvent {
    const channel = normalizeChannel(touch.channel);
    return {
      id: touch.id,
      source: 'seed_touch',
      direction: 'outbound',
      occurred_at: new Date(touch.occurred_at).toISOString(),
      logged_at: null,
      channel,
      raw_channel: touch.channel,
      outcome: touch.outcome ?? null,
      outcome_label: outcomeLabel(touch.outcome ?? null),
      subject: null,
      message: null,
      notes: touch.notes ?? null,
      contacted_by: touch.operator_id ?? null,
      campaign_id: null,
      campaign_title: null,
      stage_at_time: null,
      follow_up_date: null,
      follow_up_completed_at: null,
      delivery_status: null,
      call_details: null,
      recording_url: touch.recording_url ?? null,
      recording_duration_seconds:
        touch.recording_duration_seconds != null ? Number(touch.recording_duration_seconds) : null,
      anchor_snapshot: null,
      verification_results: null,
      system_generated: SYSTEM_OUTCOMES.has(touch.outcome ?? ''),
      draft: false,
      composition_refs: Array.isArray(touch.metadata?.composition_refs)
        ? (touch.metadata.composition_refs as Array<{ kind: string; ref: string }>)
        : [],
    };
  }

  private inboundEvent(row: any): ProspectCommunicationEvent {
    const channel = normalizeChannel(row.channel);
    return {
      id: String(row.id),
      source: 'inbound_touch',
      direction: 'inbound',
      occurred_at: new Date(row.occurred_at).toISOString(),
      logged_at: row.created_at ? new Date(row.created_at).toISOString() : null,
      channel,
      raw_channel: row.channel,
      outcome: row.outcome ?? null,
      outcome_label: outcomeLabel(row.outcome ?? null),
      subject: null,
      message: row.message ?? null,
      notes: row.message ?? null,
      contacted_by: row.logged_by ?? null,
      campaign_id: row.campaign_id ?? null,
      campaign_title: null,
      stage_at_time: null,
      follow_up_date: null,
      follow_up_completed_at: null,
      delivery_status: null,
      call_details: null,
      recording_url: null,
      recording_duration_seconds: null,
      anchor_snapshot: null,
      verification_results: null,
      system_generated: false,
    };
  }

  private async claimEvents(seedId: string): Promise<ProspectCommunicationEvent[]> {
    const requests = await this.prisma.directory_claim_requests.findMany({
      where: { seed_id: seedId },
      orderBy: { submitted_at: 'asc' },
    });
    const events: ProspectCommunicationEvent[] = [];
    for (const r of requests as any[]) {
      const base = {
        source: 'claim_request' as const,
        direction: 'system' as const,
        channel: 'claim',
        raw_channel: 'claim',
        subject: null,
        message: null,
        notes: r.rejection_reason ?? null,
        contacted_by: r.reviewed_by ?? null,
        campaign_id: null,
        campaign_title: null,
        stage_at_time: null,
        follow_up_date: null,
        follow_up_completed_at: null,
        delivery_status: null,
        call_details: null,
        recording_url: null,
        recording_duration_seconds: null,
        anchor_snapshot: null,
        verification_results: null,
        system_generated: true,
      };
      events.push({
        ...base,
        id: `${r.id}:submitted`,
        occurred_at: new Date(r.submitted_at).toISOString(),
        logged_at: null,
        outcome: 'claim_submitted',
        outcome_label: outcomeLabel('claim_submitted'),
      });
      if (r.status && r.status !== 'pending') {
        const outcome = `claim_${r.status}`;
        events.push({
          ...base,
          id: `${r.id}:${r.status}`,
          occurred_at: new Date(r.reviewed_at ?? r.submitted_at).toISOString(),
          logged_at: null,
          outcome,
          outcome_label: outcomeLabel(outcome),
        });
      }
    }
    return events;
  }

  private async engagementEvents(seedId: string): Promise<ProspectCommunicationEvent[]> {
    const seed = await this.prisma.directory_presence_seeds.findUnique({
      where: { id: seedId },
      select: { tenant_id: true },
    });
    const tenantId = seed?.tenant_id;
    if (!tenantId) return [];
    const [presence, qr] = await Promise.all([
      this.prisma.directory_presence_events.findMany({
        where: { tenant_id: tenantId },
        orderBy: { created_at: 'desc' },
        take: 200,
      }),
      this.prisma.qr_scan_events.findMany({
        where: { tenant_id: tenantId, surface: { startsWith: 'claim_invite' }, consumer: 'merchant' },
        orderBy: { created_at: 'desc' },
        take: 100,
      }),
    ]);
    const events: ProspectCommunicationEvent[] = [];
    const push = (id: string, outcome: string, at: any) => {
      events.push({
        id,
        source: 'analytics',
        direction: 'system',
        occurred_at: new Date(at).toISOString(),
        logged_at: null,
        channel: 'analytics',
        raw_channel: 'analytics',
        outcome,
        outcome_label: outcomeLabel(outcome),
        subject: null,
        message: null,
        notes: null,
        contacted_by: null,
        campaign_id: null,
        campaign_title: null,
        stage_at_time: null,
        follow_up_date: null,
        follow_up_completed_at: null,
        delivery_status: null,
        call_details: null,
        recording_url: null,
        recording_duration_seconds: null,
        anchor_snapshot: null,
        verification_results: null,
        system_generated: true,
      });
    };
    for (const p of presence as any[]) push(`dpe:${p.id}`, p.event_type, p.created_at);
    for (const q of qr as any[]) push(`qrs:${q.id}`, 'qr_scan', q.created_at);
    return events;
  }

  /**
   * Log a manual inbound touch (mkt_inbound_touches, migration 423).
   * Queue-anchored; seed_id / campaign_id are derived from the prospect row.
   */
  async logInboundTouch(
    prospectId: string,
    input: LogInboundTouchInput,
    ctx?: RequestCtx,
  ): Promise<any> {
    try {
      if (!(INBOUND_CHANNELS as readonly string[]).includes(input.channel)) {
        throw new ValidationError(`Invalid inbound channel: ${input.channel}`);
      }
      if (!(INBOUND_OUTCOMES as readonly string[]).includes(input.outcome)) {
        throw new ValidationError(`Invalid inbound outcome: ${input.outcome}`);
      }
      const entry = await this.prisma.mkt_prospect_queue.findUnique({
        where: { id: prospectId },
        select: { id: true, seed_id: true, processed_campaign_id: true },
      });
      if (!entry) throw new NotFoundError(`Prospect ${prospectId} not found`);

      const occurredAt = input.occurred_at ? new Date(input.occurred_at) : new Date();
      if (Number.isNaN(occurredAt.getTime())) {
        throw new ValidationError('Invalid occurred_at');
      }

      return await this.prisma.mkt_inbound_touches.create({
        data: {
          prospect_id: entry.id,
          seed_id: entry.seed_id ?? null,
          campaign_id: entry.processed_campaign_id ?? null,
          channel: input.channel,
          outcome: input.outcome,
          contact_name: input.contact_name ?? null,
          contact_email: input.contact_email ?? null,
          contact_phone: input.contact_phone ?? null,
          message: input.message ?? null,
          occurred_at: occurredAt,
          logged_by: ctx?.userId ?? 'unknown',
        },
      });
    } catch (error) {
      throw this.handleError(error, ctx);
    }
  }

  private buildSummary(
    events: ProspectCommunicationEvent[],
    logs: any[],
  ): ProspectCommunicationSummary {
    // Unsent drafts (pending/failed/retrying) haven't reached anyone — they
    // stay in the event list (the UI shows their draft status) but don't
    // count as contact. System events (claims, analytics) are not contacts.
    const contacts = events.filter(
      (e) => !DRAFT_DELIVERY_SET.has(e.delivery_status ?? '') && e.direction !== 'system',
    );

    const byChannel: Record<string, number> = {};
    for (const e of contacts) byChannel[e.channel] = (byChannel[e.channel] ?? 0) + 1;

    const first = contacts.length ? contacts[contacts.length - 1].occurred_at : null;
    const last = contacts.length ? contacts[0].occurred_at : null;
    const daysSince = last
      ? Math.floor((Date.now() - new Date(last).getTime()) / 86400000)
      : null;

    // Next open follow-up across every campaign in the set.
    const openFollowUps = logs
      .filter((l) => l.follow_up_date && !l.follow_up_completed_at)
      .map((l) => new Date(l.follow_up_date).getTime());
    const nextFollowUp = openFollowUps.length ? new Date(Math.min(...openFollowUps)) : null;

    return {
      total_events: contacts.length,
      first_contact_at: first,
      last_contact_at: last,
      days_since_last_contact: daysSince,
      last_outcome: contacts[0]?.outcome_label ?? null,
      last_channel: contacts[0]?.channel ?? null,
      by_channel: byChannel,
      by_source: {
        campaign_outreach: contacts.filter((e) => e.source === 'campaign_outreach').length,
        seed_touch: contacts.filter((e) => e.source === 'seed_touch').length,
        inbound_touch: contacts.filter((e) => e.source === 'inbound_touch').length,
      },
      next_follow_up_at: nextFollowUp ? nextFollowUp.toISOString() : null,
    };
  }
}

export const ProspectCommunicationService = ProspectCommunicationServiceClass.getInstance();
export default ProspectCommunicationService;
