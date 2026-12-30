/**
 * MarketingProspectQueueService
 *
 * Operator-facing Prospect Queue — capture businesses from audit surfaces
 * for later campaign creation, without navigating away from the audit.
 *
 *  - addToQueue: persist a prospect (dedup vs active queue + campaign-exists check)
 *  - list: filtered list + queuedCount for nav badge (include=campaigns for board)
 *  - update: priority / note / assigned_to (claim semantics)
 *  - createCampaignFromQueue: replay the stored snapshot through the existing
 *    derive services (scan path → MarketingHotProspectService, thin path →
 *    MarketingCampaignService), carry ownership forward, mark processed
 *  - dismiss: set status dismissed + reason
 *
 * Pattern: singleton extends BaseService (mirrors MarketingHotProspectService —
 * Prisma directly, RequestCtx logging, handleError). All mkt_* tables are
 * platform-admin scoped (no RLS, no tenant key in IDs).
 *
 * Per docs/LocalBiz/marketing_ops_prospect_queue_sprint_plan.md
 * Sprint — Phase 1 (Data + API).
 */

import { BaseService } from './BaseService';
import { logger } from '../logger';
import type { RequestCtx } from '../context';
import { NotFoundError, ConflictError, ValidationError } from '../middleware/errorHandler';
import { generateProspectQueueId } from '../lib/id-generator';
import { addressParser } from '../lib/address-parser';
import { PLATFORM_CRM_PROJECT_ID } from '../lib/platform-scope';
import MarketingCampaignService, { INACTIVE_STAGES } from './MarketingCampaignService';
import { MarketingHotProspectService } from './MarketingHotProspectService';
import { validateDiscoveryContext, type DiscoveryContext } from '../validators/intelligence-discovery.schema';
import {
  computeSeedConfidence,
  loadSignalSeedWiring,
  type SignalSeedWiring,
} from './triage/discovery-verdict';
import {
  normalizeCategoryKey,
  normalizeReferenceCity,
  normalizeReferenceState,
} from './intelligence/IntelligenceProfileService';
import { resolveProvingGroundBadges } from './provingGroundBadge';

// ─── Types ──────────────────────────────────────────────────────────────

export type ProspectSourceKind =
  | 'category_analysis'
  | 'city_category_audit'
  | 'scan_unmatched'
  | 'manual'
  | 'intelligence_seek'
  | 'directory_lead_gen'
  | 'category_identification'
  | 'public_suggestion'
  | 'owner_submission'
  | 'gold_standard_candidate'
  | 'search_batch'
  | 'partner_referral'
  // 'intel_report_request' — a business asked for (or was nominated for) the
  // free business intel report; the queue row is the request ledger and
  // business_snapshot.tenant_id carries the tenant subject when present.
  // See ANY_BUSINESS_INTEL_REPORT_SPEC §4/G1.
  | 'intel_report_request';

// Migration 262 — 'hold' parks the prospect (touch-cap / nurture; re-enters
// at next_touch_at) and 'in_thread' marks a live conversation (the ladder is
// done or interrupted — the thread drives next moves). See spec §4.6.
// Migration 310 — 'intake' is the unvetted public-intake staging lane:
// directory suggestions + owner-submitted draft seeds land here automatically
// and are either dismissed or graduated (→ queued / verify_then_outreach) by
// an operator. Intake entries cannot create campaigns.
export type ProspectStatus = 'intake' | 'queued' | 'verify_then_outreach' | 'campaign_created' | 'dismissed' | 'hold' | 'in_thread';
export type ProspectPriority = 'high' | 'normal';

// ─── Verify-then-outreach (Migration 255) ───────────────────────────────
// When an audit cannot independently verify NAP and finds zero live listings,
// the prospect is routed into a verification gate. The operator calls the
// business to confirm operational status + capture a verified NAP before a
// campaign is created. See docs spec: verify-then-outreach queue status.

export type VerificationOutcome =
  | 'operational'
  | 'closed'
  | 'closed_temporarily'
  | 'relocated'
  | 'unreachable'
  | 'wrong_business';
export type OwnerReceptivity = 'interested' | 'neutral' | 'defensive' | 'no_answer';
export type VerificationNextAction = 'requeue' | 'create_campaign' | 'dismiss';

/** A captured social profile (platform + URL) — mirrors campaign.social_profiles. */
export interface VerifiedSocialProfile {
  platform: string;
  url: string;
}

/** A captured directory profile (platform + URL) — mirrors campaign.directory_profiles. */
export interface VerifiedDirectoryProfile {
  platform: string;
  url: string;
  claim_status?: 'claimed' | 'unclaimed' | 'unknown';
  star_rating?: number | null;
  review_count?: number | null;
  category?: string;
}

// Pre-campaign verification filter (Migration 255 follow-up). The verification
// modal is an authoritative identity enricher AND a gate: only a
// verified-operational prospect — or a relocated one, i.e. operational at a
// new address — may graduate to a campaign. Every other resolved outcome
// (permanently closed, temporarily closed, unreachable, wrong business) blocks
// creation until the prospect is re-verified. Rows that were never verified
// carry no outcome and are unaffected. Extend this set when new blocking
// statuses are added.
const CAMPAIGN_CLEARED_OUTCOMES: ReadonlySet<string> = new Set(['operational', 'relocated']);

export function verificationClearsCampaign(outcome: string | null | undefined): boolean {
  return !outcome || CAMPAIGN_CLEARED_OUTCOMES.has(outcome);
}

export interface VerificationRequestInput {
  queueEntryId: string;
  actingUserId?: string;
}

// Migration 310 — intake graduation: 'queued' accepts the prospect into the
// normal queue; 'verify_then_outreach' routes it through the phone gate first.
export type IntakeGraduateTarget = 'queued' | 'verify_then_outreach';
export interface IntakeGraduateInput {
  queueEntryId: string;
  target: IntakeGraduateTarget;
  actingUserId?: string;
}

export interface VerificationResolutionInput {
  queueEntryId: string;
  outcome: VerificationOutcome;
  verifiedName?: string;
  verifiedPhone?: string;
  verifiedWhatsapp?: string;
  verifiedAddress?: string;
  verifiedCity?: string;
  verifiedState?: string;
  verifiedZip?: string;
  // Enrichment fields captured on the verification call — written onto the
  // queue entry's snapshot (and category column) so the campaign derive path
  // re-enriches the prospect's record instead of inheriting stale data.
  verifiedWebsite?: string;
  verifiedEmail?: string;
  verifiedCategory?: string;
  verifiedOwnerName?: string;
  // Migration 296 — opening hours pasted from the GBP listing on the call.
  // Stored on the snapshot (verified_nap.hours + flat `hours`) and carried
  // onto the campaign, then the seed listing.
  verifiedHours?: Record<string, any>;
  // Identity enrichment captured on the call — social + directory profile
  // URLs are authoritative: they overwrite the campaign's social_profiles /
  // directory_profiles on promotion (not fill-null).
  verifiedSocialProfiles?: VerifiedSocialProfile[];
  verifiedDirectoryProfiles?: VerifiedDirectoryProfile[];
  ownerReceptivity?: OwnerReceptivity;
  callNotes?: string;
  nextAction: VerificationNextAction;
  actingUserId?: string;
}

export interface VerificationRecord {
  requested_at: string;
  requested_by: string | null;
  resolved_at?: string;
  resolved_by?: string | null;
  outcome?: VerificationOutcome;
  verified_name?: string;
  verified_phone?: string;
  verified_whatsapp?: string;
  verified_address?: string;
  verified_city?: string;
  verified_state?: string;
  verified_zip?: string;
  verified_website?: string;
  verified_email?: string;
  verified_category?: string;
  verified_owner_name?: string;
  verified_social_profiles?: VerifiedSocialProfile[];
  verified_directory_profiles?: VerifiedDirectoryProfile[];
  owner_receptivity?: OwnerReceptivity;
  call_notes?: string;
  next_action?: VerificationNextAction;
}

export type ProspectCampaignScope = 'business' | 'category' | 'city' | 'intelligence';

export interface ProspectQueueAddInput {
  // Required for business-scope entries; optional for category/city-scope
  // entries (the triggering business may be unknown or irrelevant).
  business_name?: string;
  // Required — scope-neutral descriptive title (e.g. "Homer Hills Fleet
  // Services — Review Recovery"). Persisted on the queue entry and forwarded
  // to the campaign when the operator creates one from the queue. Also serves
  // as the primary dedup key for the campaign-exists check (title + city +
  // state), which prevents false positives where different businesses in the
  // same city+category would match each other.
  title: string;
  category?: string;
  city?: string;
  state?: string;
  source_kind: ProspectSourceKind;
  // Optional for manual entries added directly from the queue page (no parent
  // campaign to inherit scope/category/city/state from).
  source_campaign_id?: string;
  source_audit_id?: string;
  source_execution_id?: string;
  audit_date?: Date;
  business_snapshot?: Record<string, any>;
  priority?: ProspectPriority;
  note?: string;
  queuedBy?: string;
  // Operator-chosen campaign scope for manual entries (no parent campaign).
  // Defaults to 'business' (legacy behavior). Audit-derived entries inherit
  // the parent campaign's scope and ignore this field.
  scope?: ProspectCampaignScope;
  // ─── Intelligence discovery fields (Sprint §5.10) ───────────────────
  // Populated when source_kind = 'intelligence_seek'. Stored on the dedicated
  // intelligence columns so the queue can render discovery assessment without
  // unpacking business_snapshot.
  category_fit?: 'verified' | 'probable' | 'insufficient';
  identity_confidence?: 'high' | 'medium' | 'low';
  location_status?: 'inside_city' | 'adjacent_city' | 'metro_area' | 'outside_market';
  discovery_provenance?: Record<string, any>[];
  discovery_signals?: string[];
  business_seek_priority?: 'high' | 'medium' | 'low' | 'hold';
  intelligence_run_id?: string;
  // When 'verify_then_outreach', the entry is created directly in the
  // verification state (skipping 'queued'). Used by discovery surfaces where
  // the audit already flagged NAP/digital presence as unable_to_verify and the
  // operator wants to send the prospect straight to phone verification.
  // 'intake' parks unvetted public-sourced records in the staging lane until
  // an operator graduates (→ queued/verify) or dismisses them (Migration 310).
  // Defaults to 'queued' (legacy behavior).
  initial_status?: 'intake' | 'queued' | 'verify_then_outreach';
  // Pre-linked seed (Migration 310) — owner-submission intake mirrors carry
  // the draft seed they were born from so the funnel reads queue → seed.
  seed_id?: string;
}

export type AddToQueueResult =
  | { kind: 'created'; entry: any; created: true }
  | { kind: 'already_queued'; entry: any; created: false }
  | { kind: 'campaign_exists'; campaignId: string };

export interface ListQueueFilters {
  status?: ProspectStatus | ProspectStatus[]; // comma-separated → array at route layer
  category?: string;
  city?: string;
  source_kind?: ProspectSourceKind;
  // Migration 262 — proving-ground tree scope: queue rows whose
  // source_campaign_id is any of these (the parent's intelligence children).
  source_campaign_ids?: string[];
  // Migration 282 — queue-list PG initiation: rows grouped directly into a
  // proving ground carry proving_ground_id. OR'd with source_campaign_ids
  // (dedup on row id is inherent — OR returns each row once). Tree-aware:
  // the PG's child campaigns are folded into the source_campaign_id clause
  // server-side, so a bare proving_ground_id scopes to the whole tree.
  proving_ground_id?: string;
  // Queue-page PG lens — membership across EVERY proving-ground tree
  // (direct proving_ground_id OR a source campaign that is a PG / child of
  // one). 'any' limits to PG-affiliated rows; 'none' to ungrouped rows —
  // the "still needs grouping" cut for queue-list PG initiation.
  pg_membership?: 'any' | 'none';
  assigned_to?: string; // 'me' resolved to userId at route layer; 'unassigned' → null filter
  // When true, the assigned_to filter is OR'd with assigned_to IS NULL
  // (matches the "Assigned to me + unassigned" checkbox label on the queue page).
  include_unassigned?: boolean;
  limit?: number;
  includeCampaigns?: boolean;
  // When true, each entry gets a shelf_enriched flag — every one of the
  // prospect's sweep categories (queue + snapshot + processed campaign
  // secondaries) × its geo carries a campaign-applied
  // directory_category_enrichment row (composer_version >= 2). Powers the
  // promote panel's "enriched" badge so selective sweeps can skip covered
  // prospects. Requires the campaign join (geo + secondaries fallback).
  includeEnrichment?: boolean;
}

export interface UpdateQueueInput {
  priority?: ProspectPriority;
  note?: string | null;
  assigned_to?: string | null; // null = unassign
  // Migration 262 — account family groups prospects sharing an owner
  // (e.g. the Tairov storefronts): one operator, one thread. Editable on
  // hold/in_thread too — family assignment is identity, not cadence state.
  account_family?: string | null;
  // Migration 296 — opening hours (business_snapshot.hours). Identity
  // enrichment, so editable on the same statuses as account_family. `null`
  // clears them.
  hours?: Record<string, any> | null;
  // Operator "contacted" flag (business_snapshot.manually_contacted_at) —
  // the contact-state override for prospects with no log anchor (queue-only
  // rows have no campaign outreach log or seed touch to derive it from).
  // Editable on the same enrichment statuses as account_family/hours.
  contacted?: boolean;
}

export interface CreateCampaignInput {
  queueEntryId: string;
  actingUserId?: string; // req.user.id — fallback for assigned_to
}

export interface DismissInput {
  queueEntryId: string;
  reason?: 'already_customer' | 'bad_fit' | 'duplicate' | 'unverified_closed' | 'other';
}

// ─── Service ────────────────────────────────────────────────────────────

class MarketingProspectQueueServiceClass extends BaseService {
  /**
   * Add a business to the queue.
   *
   * Dedup: if a `queued` row already exists for the same normalized
   * business_name + city + category → returns it (created: false).
   * Campaign-exists: if a business-scope campaign already exists for the same
   * triple (AC84 rule) → returns { kind: 'campaign_exists', campaignId } so
   * the route can surface a 409 with a link.
   */
  async addToQueue(input: ProspectQueueAddInput, ctx?: RequestCtx): Promise<AddToQueueResult> {
    try {
      // Load parent campaign to inherit scope/category/city/state defaults.
      // Parentless entries (manual adds, public_suggestion, lead-gen) have no
      // parent campaign — fall back to the input values directly.
      const isManual = !input.source_campaign_id;
      let parent: any = null;
      if (!isManual) {
        parent = await this.prisma.mkt_campaigns_list.findUnique({
          where: { id: input.source_campaign_id! },
        });
        if (!parent) {
          throw new NotFoundError(`Source campaign ${input.source_campaign_id} not found`);
        }
      }

      const category = (input.category ?? parent?.category ?? null) as string | null;
      const city = (input.city ?? parent?.city ?? null) as string | null;
      const state = (input.state ?? parent?.state ?? null) as string | null;
      // For audit-derived entries, inherit the parent campaign's scope.
      // For manual entries (no parent), use the operator-chosen scope,
      // defaulting to 'business' (legacy behavior).
      const sourceScope = parent
        ? (parent.scope as string | null)
        : (input.scope ?? 'business');
      const resolvedScope = sourceScope ?? 'business';

      // business_name is required only for business-scope entries. For
      // category/city-scope entries the triggering business may be unknown
      // or irrelevant, so it is optional.
      const businessName = (input.business_name ?? '').trim();
      if (resolvedScope === 'business' && !businessName) {
        throw new ConflictError('business_name is required for business-scope entries');
      }

      // Denormalize signal/rating/review fields from the snapshot so the card
      // can render without unpacking business_snapshot per row.
      const snapshot = input.business_snapshot ?? {};
      const detectedSignals = extractDetectedSignals(snapshot);
      const signalCount = detectedSignals.length;
      const rating = extractRating(snapshot);
      const reviewCount = extractReviewCount(snapshot);

      // Dedup: non-dismissed queue entry for the same normalized identity.
      // Business scope dedups on the full triple (business_name + city +
      // category). Category/city scope entries have no business_name, so they
      // dedup on city + category only (matching a null business_name row).
      // Matches every live status — queued, verify_then_outreach, hold,
      // in_thread, AND campaign_created — so a prospect that already
      // graduated to a campaign is never re-queued as a second row (the PG
      // promote panel would render both, and promoting both would mint
      // duplicate listings).
      const initialStatus = input.initial_status === 'verify_then_outreach'
        ? 'verify_then_outreach'
        : input.initial_status === 'intake'
          ? 'intake'
          : 'queued';
      const dedupWhere: any = {
        status: { in: ['intake', 'queued', 'verify_then_outreach', 'hold', 'in_thread', 'campaign_created'] },
      };
      if (businessName) {
        dedupWhere.business_name = { equals: businessName, mode: 'insensitive' };
      } else {
        dedupWhere.business_name = null;
      }
      Object.assign(dedupWhere, insensitiveEq('city', city));
      Object.assign(dedupWhere, insensitiveEq('category', category));
      const existingQueued = await this.prisma.mkt_prospect_queue.findFirst({
        where: dedupWhere,
      });
      if (existingQueued) {
        logger.info('addToQueue: returning existing queue entry', ctx, {
          existingId: existingQueued.id, businessName: businessName || null,
          existingStatus: existingQueued.status,
        });
        if (existingQueued.status === 'campaign_created' && existingQueued.processed_campaign_id) {
          return { kind: 'campaign_exists', campaignId: existingQueued.processed_campaign_id };
        }
        // Dual-lane attribution merge (COMPETITIVE_WEAKNESS_ATTRIBUTION_SPEC
        // §8): a prospect found in both discovery lanes accumulates
        // attribution rather than last-write-win — union-merge the incoming
        // lane's attribution into the existing entry.
        await this.mergeAttributionOnDedup(existingQueued, snapshot, input.discovery_provenance, ctx, input);
        return { kind: 'already_queued', entry: existingQueued, created: false };
      }

      // Campaign-exists check (AC84 rule): a campaign for the same title +
      // city + state means the prospect is already in the pipeline — surface
      // it. Title is the primary identifier (required on input), and city +
      // state disambiguate geographically. This replaces the earlier
      // scope + city + category (+ business_name) check, which could return
      // false positives for different businesses in the same city+category.
      //
      // business_name is matched as an alternative key: campaigns derived
      // straight from an audit card (never queued) carry business_name with
      // title=null, so a title-only check missed them and the same prospect
      // could be queued again alongside its existing campaign.
      //
      // Inactive campaigns (dead/lost/closed/resolved_and_closed) don't
      // block — same semantics as the structural-duplicate guardrail: a
      // killed campaign frees the slot for a fresh run.
      //
      // Exclude the source/parent campaign (e.g. a city_category_audit that
      // discovered this prospect) — it is the originator, not a campaign for
      // this specific business, so matching it would falsely report the
      // prospect as already in the pipeline.
      const resolvedTitle = input.title.trim();
      const campaignExistsWhere: any = {
        stage: { notIn: [...INACTIVE_STAGES] },
        OR: [
          { title: { equals: resolvedTitle, mode: 'insensitive' } },
          ...(businessName
            ? [{ business_name: { equals: businessName, mode: 'insensitive' } }]
            : []),
        ],
      };
      if (input.source_campaign_id) {
        campaignExistsWhere.id = { not: input.source_campaign_id };
      }
      Object.assign(campaignExistsWhere, insensitiveEq('city', city));
      Object.assign(campaignExistsWhere, insensitiveEq('state', state));
      const existingCampaign = await this.prisma.mkt_campaigns_list.findFirst({
        where: campaignExistsWhere,
        select: { id: true },
      });
      if (existingCampaign) {
        logger.info('addToQueue: campaign already exists for prospect', ctx, {
          campaignId: existingCampaign.id, businessName: businessName || null, scope: resolvedScope,
        });
        return { kind: 'campaign_exists', campaignId: existingCampaign.id };
      }

      const id = generateProspectQueueId();
      const entry = await this.prisma.mkt_prospect_queue.create({
        data: {
          id,
          business_name: businessName || null,
          title: input.title.trim(),
          category,
          city,
          state,
          source_kind: input.source_kind,
          source_scope: sourceScope,
          source_campaign_id: input.source_campaign_id ?? null,
          source_audit_id: input.source_audit_id ?? null,
          source_execution_id: input.source_execution_id ?? null,
          audit_date: input.audit_date ?? null,
          business_snapshot: snapshot as any,
          detected_signals: detectedSignals as any,
          signal_count: signalCount,
          rating: rating != null ? rating : null,
          review_count: reviewCount ?? null,
          status: initialStatus,
          priority: input.priority ?? 'normal',
          note: input.note ?? null,
          queued_by: input.queuedBy ?? null,
          // Migration 310 — owner-submission intake mirrors arrive pre-linked
          // to their draft seed.
          seed_id: input.seed_id ?? null,
          // When created directly in verify_then_outreach (from discovery
          // surfaces), stamp the verification request metadata so the queue
          // card can show who requested it and when.
          verification: initialStatus === 'verify_then_outreach'
            ? {
                requested_at: new Date().toISOString(),
                requested_by: input.queuedBy ?? null,
              } as any
            : undefined,
          // Intelligence discovery columns (Sprint §5.10). Populated when
          // source_kind = 'intelligence_seek'; null/undefined for other
          // source kinds (the columns are nullable).
          category_fit: input.category_fit ?? null,
          identity_confidence: input.identity_confidence ?? null,
          location_status: input.location_status ?? null,
          discovery_provenance: (input.discovery_provenance as any) ?? undefined,
          discovery_signals: (input.discovery_signals as any) ?? undefined,
          business_seek_priority: input.business_seek_priority ?? null,
          intelligence_run_id: input.intelligence_run_id ?? null,
        },
      });

      logger.info('addToQueue: created queue entry', ctx, {
        id, businessName: businessName || null, sourceKind: input.source_kind, signalCount,
      });
      return { kind: 'created', entry, created: true };
    } catch (error) {
      logger.error('addToQueue failed', ctx, {
        error: (error as Error).message,
        businessName: input.business_name ?? null,
        sourceCampaignId: input.source_campaign_id,
      });
      throw this.handleError(error, ctx);
    }
  }

  /**
   * List queue entries with filters. `statusCounts` (per-status row counts)
   * plus the `queuedCount` / `intakeCount` conveniences are tallied under the
   * caller's non-status filters — the status filter itself is excluded so
   * each tab/lane reports its own filtered total. Callers that pass no
   * filters (nav badge, dashboard widget) get global counts.
   * `includeCampaigns` LEFT JOINs processed_campaign_id → mkt_campaigns_list
   * and decorates each entry with campaign stage fields for the board view.
   */
  async list(filters: ListQueueFilters, ctx?: RequestCtx): Promise<{ entries: any[]; queuedCount: number; intakeCount: number; statusCounts: Record<string, number> }> {
    try {
      const statusValues = normalizeStatusFilter(filters.status);
      const where: any = {};
      if (statusValues) where.status = { in: statusValues };
      if (filters.category) where.category = { equals: filters.category, mode: 'insensitive' };
      if (filters.city) where.city = { equals: filters.city, mode: 'insensitive' };
      if (filters.source_kind) where.source_kind = filters.source_kind;
      // Migration 262 — proving-ground tree scope: the worklist queries
      // `source_campaign_id IN (children of this proving ground)` (spec §5.2).
      // Migration 282 adds the direct proving_ground_id column — grouped
      // entries may have no source campaign, so the two linkages OR together
      // (each row returns once regardless of how many columns match).
      // proving_ground_id is tree-aware server-side: the PG's children are
      // folded into the source clause so a bare id scopes to the whole tree
      // (same union as getProvingGroundStageDistribution — callers no longer
      // need to pre-resolve children).
      const pgLinkageOr: any[] = [];
      const pgSourceIds = new Set(filters.source_campaign_ids ?? []);
      if (filters.proving_ground_id) {
        const pgChildren = await this.prisma.mkt_campaigns_list.findMany({
          where: { parent_campaign_id: filters.proving_ground_id },
          select: { id: true },
        });
        pgSourceIds.add(filters.proving_ground_id);
        for (const c of pgChildren) pgSourceIds.add(c.id);
        pgLinkageOr.push({ proving_ground_id: filters.proving_ground_id });
      }
      if (pgSourceIds.size > 0) {
        pgLinkageOr.unshift({ source_campaign_id: { in: [...pgSourceIds] } });
      }
      if (pgLinkageOr.length === 1) {
        Object.assign(where, pgLinkageOr[0]);
      } else if (pgLinkageOr.length > 1) {
        where.AND = [...(where.AND ?? []), { OR: pgLinkageOr }];
      }

      // pg_membership — cross-PG lens for the queue page's Proving Ground
      // filter. 'any' keeps rows affiliated with any PG tree; 'none' keeps
      // ungrouped rows (group-into-PG candidates).
      if (filters.pg_membership) {
        const pgs = await this.prisma.mkt_campaigns_list.findMany({
          where: { campaign_category: 'proving_ground' },
          select: { id: true },
        });
        const pgIds = pgs.map((p) => p.id);
        const pgChildrenAll = pgIds.length > 0
          ? await this.prisma.mkt_campaigns_list.findMany({
              where: { parent_campaign_id: { in: pgIds } },
              select: { id: true },
            })
          : [];
        const allTreeIds = [...pgIds, ...pgChildrenAll.map((c) => c.id)];
        const memberOr = [
          { source_campaign_id: { in: allTreeIds } },
          { proving_ground_id: { in: pgIds } },
        ];
        where.AND = [
          ...(where.AND ?? []),
          filters.pg_membership === 'any' ? { OR: memberOr } : { NOT: { OR: memberOr } },
        ];
      }
      if (filters.assigned_to === 'unassigned') {
        where.assigned_to = null;
      } else if (filters.assigned_to && filters.include_unassigned) {
        // "Assigned to me + unassigned" — OR the assignee with NULL rows so
        // newly-queued (unassigned) prospects are visible alongside the
        // operator's own claims.
        where.OR = [
          { assigned_to: filters.assigned_to },
          { assigned_to: null },
        ];
      } else if (filters.assigned_to) {
        where.assigned_to = filters.assigned_to;
      }

      // Suppressed seeds are terminal (off every surface) — a queue row still
      // pointing at one is a retired duplicate/preflight seed, not a live
      // prospect. Keep it out of the list and the status tallies.
      where.AND = [
        ...(where.AND ?? []),
        {
          OR: [
            { seed_id: null },
            { directory_presence_seeds: { is: { status: { not: 'suppressed' } } } },
          ],
        },
      ];

      const limit = Math.max(1, Math.min(filters.limit ?? 100, 500));

      const entries = await this.prisma.mkt_prospect_queue.findMany({
        where,
        orderBy: [
          { status: 'asc' },
          { priority: 'desc' },
          { signal_count: 'desc' },
          { created_at: 'asc' },
        ],
        take: limit,
        include: filters.includeCampaigns || filters.includeEnrichment
          ? {
              mkt_campaigns_list_mkt_prospect_queue_processed_campaign_idTomkt_campaigns_list: {
                select: {
                  id: true,
                  stage: true,
                  category: true,
                  secondary_categories: true,
                  city: true,
                  state: true,
                  repair_track: true,
                  is_hot_prospect: true,
                  stage_entered_at: true,
                  // Contact channels — the PG cockpit communications panel
                  // renders the campaign's verified phone/email/website/social
                  // without a per-row getCampaign fetch.
                  phone: true,
                  email: true,
                  website_url: true,
                  social_profiles: true,
                },
              },
            }
          : undefined,
      });

      // statusCounts tallies every status under the caller's non-status
      // filters — the status filter is dropped so each queue tab reports its
      // own count within the filtered set (a global tally would desync the
      // badges from the rows on screen). Filter-free calls (nav badge,
      // dashboard widget) still produce global counts. One groupBy instead
      // of N count queries.
      const { status: _statusFilter, ...countWhere } = where;
      const statusGroups = await this.prisma.mkt_prospect_queue.groupBy({
        by: ['status'],
        where: countWhere,
        _count: { _all: true },
      });
      const statusCounts: Record<string, number> = {};
      for (const g of statusGroups) statusCounts[g.status] = g._count._all;
      let queuedCount = statusCounts['queued'] ?? 0;
      let intakeCount = statusCounts['intake'] ?? 0;

      // Proving-ground badge decoration — resolves each row's PG from either
      // linkage (direct proving_ground_id, or a source campaign that is a PG
      // / a discovery child of one). Shared with the communications picker.
      const pgByEntry = await resolveProvingGroundBadges(entries as any[], ctx);

      // Audit coverage (pre-push tracking): when decorating with campaigns,
      // also flag which processed campaigns already have a business_analysis
      // audit — the proving-ground cockpit's promote panel uses it to steer
      // operators toward audit-first seeding (audits produce the richest
      // seed data for the public listings). Keyed on the processed_campaign_id
      // FK column, not the join, so the flag reflects the row's own state.
      const auditDates = new Map<string, Date>();
      const checklistCounts = new Map<string, number>();
      // Live seed per processed campaign — queue.seed_id is only stamped by
      // the proving-ground promote path, so seeds born campaign-side
      // (createFromCampaign / linkCampaign) leave the column null and the
      // promote panel still offers the prospect a checkbox. Resolving the
      // campaign's seed links at read time keeps the decoration truthful for
      // rows stamped before the write-path heal existed.
      const seedByCampaignId = new Map<string, { seed_id: string; seed_status: string | null }>();
      // Direct queue stamps (migration 262 PG promote) carry seed_id without a
      // processed campaign. Fetch their status too so the cockpit can tell a
      // draft seed (publishable) from a live published/invited one.
      const directSeedIds = Array.from(
        new Set(entries.map((e: any) => e.seed_id).filter(Boolean)),
      ) as string[];
      const seedStatusById = new Map<string, string>();
      if (directSeedIds.length > 0) {
        const directSeedRows = await this.prisma.$queryRaw<{ id: string; status: string }[]>`
          SELECT id, status FROM directory_presence_seeds WHERE id = ANY(${directSeedIds})
        `;
        for (const r of directSeedRows) seedStatusById.set(r.id, r.status);
      }
      if (filters.includeCampaigns) {
        const campaignIds = entries
          .map((e: any) => e.processed_campaign_id)
          .filter(Boolean);
        if (campaignIds.length > 0) {
          // Only real audits count — queue-promotion placeholder audits
          // (audit_metadata.source = manual_queue/queue_promotion/
          // derived_from_parent/discovery_scan) carry signals, not audit data.
          const audits = await this.prisma.$queryRaw<{ campaign_id: string; created_at: Date }[]>`
            SELECT campaign_id, created_at
            FROM mkt_audits_list
            WHERE campaign_id = ANY(${campaignIds})
              AND platform = 'business_analysis'
              AND COALESCE(audit_data->'audit_metadata'->>'source', '')
                NOT IN ('manual_queue', 'queue_promotion', 'derived_from_parent', 'discovery_scan')
          `;
          for (const a of audits) {
            const prev = auditDates.get(a.campaign_id);
            if (!prev || a.created_at > prev) auditDates.set(a.campaign_id, a.created_at);
          }

          // Checklist emission (stage-culture fit §6.4 tier-1b, cheap
          // level): completed-step count per processed campaign in ONE
          // groupBy — no per-row getCampaignChecklist calls. Denominators
          // vary by effective playbook, so emit the raw completed count;
          // the checklist chip renders "checklist · N done" and the
          // campaign's checklist tab remains the full fraction view.
          // Progress rows persist after permanent steps leave their stage
          // window, so seed-wedge completions keep counting post-seek.
          const checklist = await this.prisma.mkt_campaign_checklist_progress.groupBy({
            by: ['campaign_id'],
            where: {
              campaign_id: { in: campaignIds },
              completed_at: { not: null },
            },
            _count: { step_id: true },
          });
          for (const p of checklist) {
            checklistCounts.set(p.campaign_id, p._count.step_id);
          }

          const linkedSeeds = await this.prisma.$queryRaw<{
            campaign_id: string;
            seed_id: string;
            seed_status: string | null;
          }[]>`
            SELECT dscl.campaign_id, dscl.seed_id, dps.status AS seed_status
            FROM directory_seed_campaign_links dscl
            JOIN directory_presence_seeds dps ON dps.id = dscl.seed_id
            WHERE dscl.campaign_id = ANY(${campaignIds})
              AND dps.status IS DISTINCT FROM 'suppressed'
          `;
          for (const r of linkedSeeds) {
            if (r.seed_id && !seedByCampaignId.has(r.campaign_id)) {
              seedByCampaignId.set(r.campaign_id, {
                seed_id: r.seed_id,
                seed_status: r.seed_status,
              });
            }
          }
        }
      }

      // Shelf enrichment coverage (selective-sweep aid): for each entry, the
      // prospect's sweep category set × its geo → which of those markets
      // already carry a campaign-applied enrichment row. Mirrors the sweep's
      // own discovery inputs (queue category, snapshot cats, processed
      // campaign cats + secondaries) and its 'covered' bar
      // (composer_version >= 2). One batched pair lookup for the whole page.
      const enrichmentByEntry = new Map<string, { covered: number; total: number }>();
      if (filters.includeEnrichment) {
        const perEntry: Array<{ id: string; pairs: string[] }> = [];
        const pairSet = new Set<string>();
        for (const e of entries as any[]) {
          const camp = e.mkt_campaigns_list_mkt_prospect_queue_processed_campaign_idTomkt_campaigns_list;
          const snap = e.business_snapshot as any;
          const cats = new Set<string>();
          const addCat = (c: unknown) => {
            const k = normalizeCategoryKey(String(c ?? ''));
            if (k) cats.add(k);
          };
          addCat(e.category);
          addCat(snap?.identified_category);
          for (const c of snap?.secondary_categories ?? []) addCat(c);
          addCat(camp?.category);
          for (const c of camp?.secondary_categories ?? []) addCat(c);
          const city = normalizeReferenceCity(e.city ?? camp?.city, e.state ?? camp?.state);
          const state = normalizeReferenceState(e.state ?? camp?.state);
          if (!city || !state || cats.size === 0) {
            perEntry.push({ id: e.id, pairs: [] });
            continue;
          }
          const pairs = Array.from(cats).map((k) => `${k}|${city}|${state}`);
          for (const p of pairs) pairSet.add(p);
          perEntry.push({ id: e.id, pairs });
        }
        const unique = Array.from(pairSet).map((p) => {
          const [category_key, city, state] = p.split('|');
          return { category_key, city, state };
        });
        const coveredSet = new Set<string>();
        if (unique.length > 0) {
          const rows = await this.prisma.directory_category_enrichment.findMany({
            where: { composer_version: { gte: 2 }, OR: unique },
            select: { category_key: true, city: true, state: true },
          });
          for (const r of rows) coveredSet.add(`${r.category_key}|${r.city}|${r.state}`);
        }
        for (const pe of perEntry) {
          enrichmentByEntry.set(pe.id, {
            covered: pe.pairs.filter((p) => coveredSet.has(p)).length,
            total: pe.pairs.length,
          });
        }
      }

      // Contacted signal (communications panel grouping) — presence of ANY
      // logged contact: campaign outreach log via processed_campaign_id, or
      // seed outreach touch via seed_id. Two batched groupBy lookups for the
      // whole page; the operator's manual flag (snapshot
      // .manually_contacted_at) folds in at decoration below.
      const logCampaignIds = (entries as any[])
        .map((e) => e.processed_campaign_id)
        .filter((id): id is string => !!id);
      const touchSeedIds = (entries as any[])
        .map((e) => e.seed_id)
        .filter((id): id is string => !!id);
      const lastLogByCampaign = new Map<string, Date>();
      const lastTouchBySeed = new Map<string, Date>();
      try {
        const [campaignLogs, seedTouches] = await Promise.all([
          logCampaignIds.length > 0
            ? this.prisma.mkt_outreach_log.groupBy({
                by: ['campaign_id'],
                // delivery_status 'pending' = composed draft awaiting
                // operator dispatch — not a contact.
                where: { campaign_id: { in: logCampaignIds }, delivery_status: { not: 'pending' } },
                _max: { created_at: true },
              })
            : Promise.resolve([] as { campaign_id: string; _max: { created_at: Date | null } }[]),
          touchSeedIds.length > 0
            ? this.prisma.directory_seed_outreach_touches.groupBy({
                by: ['seed_id'],
                where: { seed_id: { in: touchSeedIds } },
                _max: { occurred_at: true },
              })
            : Promise.resolve([] as { seed_id: string; _max: { occurred_at: Date | null } }[]),
        ]);
        for (const r of campaignLogs) {
          if (r._max.created_at) lastLogByCampaign.set(r.campaign_id, r._max.created_at);
        }
        for (const r of seedTouches) {
          if (r._max.occurred_at) lastTouchBySeed.set(r.seed_id, r._max.occurred_at);
        }
      } catch (e) {
        // Non-fatal — grouping degrades to the manual flag alone.
        logger.warn('list: contact-signal lookup failed (non-fatal)', ctx, {
          error: (e as Error).message,
        });
      }

      // Flatten the campaign join for the board view so the API payload is
      // { ..., campaign_stage, campaign_category, ... } instead of the long
      // Prisma relation name.
      const decorated = filters.includeCampaigns
        ? entries.map((e: any) => {
            const camp = e.mkt_campaigns_list_mkt_prospect_queue_processed_campaign_idTomkt_campaigns_list;
            const { mkt_campaigns_list_mkt_prospect_queue_processed_campaign_idTomkt_campaigns_list, ...rest } = e;
            const linkedSeed = e.processed_campaign_id
              ? seedByCampaignId.get(e.processed_campaign_id)
              : null;
            const resolvedSeedId = rest.seed_id ?? linkedSeed?.seed_id ?? null;
            const resolvedSeedStatus = rest.seed_id
              ? seedStatusById.get(rest.seed_id) ?? null
              : linkedSeed?.seed_status ?? null;
            return {
              ...rest,
              seed_id: resolvedSeedId,
              seed_status: resolvedSeedStatus,
              campaign_stage: camp?.stage ?? null,
              campaign_category: camp?.category ?? null,
              repair_track: camp?.repair_track ?? null,
              is_hot_prospect: camp?.is_hot_prospect ?? null,
              stage_entered_at: camp?.stage_entered_at ?? null,
              campaign_has_business_audit: e.processed_campaign_id ? auditDates.has(e.processed_campaign_id) : null,
              business_audit_at: e.processed_campaign_id ? auditDates.get(e.processed_campaign_id) ?? null : null,
              checklist_completed: e.processed_campaign_id ? checklistCounts.get(e.processed_campaign_id) ?? 0 : null,
              campaign_phone: camp?.phone ?? null,
              campaign_whatsapp_number: camp?.whatsapp_number ?? null,
              campaign_email: camp?.email ?? null,
              campaign_website_url: camp?.website_url ?? null,
              campaign_social_profiles: camp?.social_profiles ?? null,
            };
          })
        : entries;

      // Attach the seed lifecycle status on every read path, not just the
      // campaign-decorated one. The cockpit's "Publish drafts" count must be
      // draft-only; a published/invited seed is already live and must not be
      // offered as a draft again.
      for (const d of decorated as any[]) {
        if (d.seed_status === undefined) {
          d.seed_status = d.seed_id ? seedStatusById.get(d.seed_id) ?? null : null;
        }
      }

      // The seed's campaign (directory_seed_campaign_links) — the reverse of
      // the campaign→seed resolution above. Lets surfaces link to the
      // campaign a seeded row's seed belongs to even when the row carries
      // neither processed_campaign_id nor a matching source_campaign_id.
      // 'primary' link_role wins when a seed is linked to several campaigns.
      const resolvedSeedIds = Array.from(
        new Set((decorated as any[]).map((d) => d.seed_id).filter(Boolean)),
      ) as string[];
      if (resolvedSeedIds.length > 0) {
        const seedCampaignRows = await this.prisma.$queryRaw<{
          seed_id: string;
          campaign_id: string;
          scope: string | null;
          stage: string | null;
          category: string | null;
          repair_track: string | null;
          is_hot_prospect: boolean | null;
          stage_entered_at: Date | null;
        }[]>`
          SELECT dscl.seed_id, dscl.campaign_id, c.scope, c.stage,
                 c.category, c.repair_track, c.is_hot_prospect, c.stage_entered_at
          FROM directory_seed_campaign_links dscl
          JOIN mkt_campaigns_list c ON c.id = dscl.campaign_id
          WHERE dscl.seed_id = ANY(${resolvedSeedIds})
          ORDER BY (dscl.link_role = 'primary') DESC
        `;
        const campaignBySeedId = new Map<string, string>();
        for (const r of seedCampaignRows) {
          if (!campaignBySeedId.has(r.seed_id)) campaignBySeedId.set(r.seed_id, r.campaign_id);
        }
        for (const d of decorated as any[]) {
          d.seed_campaign_id = d.seed_id ? campaignBySeedId.get(d.seed_id) ?? null : null;
        }

        // Graduation heal — a business-scope campaign already linked to the
        // row's seed means the prospect graduated through a non-queue path
        // (seed → "spawn campaign") that never stamped processed_campaign_id,
        // so the row still offers Create for a campaign that exists. Mirror
        // deriveBusinessCampaign's back-stamp semantics.
        const bizCampaignBySeedId = new Map<string, (typeof seedCampaignRows)[number]>();
        for (const r of seedCampaignRows) {
          if (r.scope === 'business' && !bizCampaignBySeedId.has(r.seed_id)) {
            bizCampaignBySeedId.set(r.seed_id, r);
          }
        }
        const drifted = (decorated as any[]).filter((d) =>
          d.seed_id && !d.processed_campaign_id &&
          d.status !== 'dismissed' && d.status !== 'campaign_created' &&
          bizCampaignBySeedId.has(d.seed_id),
        );
        if (drifted.length > 0) {
          const healIds: string[] = [];
          const healCids: string[] = [];
          for (const d of drifted) {
            const biz = bizCampaignBySeedId.get(d.seed_id)!;
            healIds.push(d.id);
            healCids.push(biz.campaign_id);
            statusCounts[d.status] = Math.max(0, (statusCounts[d.status] ?? 0) - 1);
            statusCounts['campaign_created'] = (statusCounts['campaign_created'] ?? 0) + 1;
            d.status = 'campaign_created';
            d.processed_campaign_id = biz.campaign_id;
            d.processed_at = new Date();
            // Same decoration the includeCampaigns join produces, sourced
            // from the link row so healed cards land in the right board lane.
            if (d.campaign_stage === undefined || d.campaign_stage === null) {
              d.campaign_stage = biz.stage;
              d.campaign_category = biz.category;
              d.repair_track = biz.repair_track;
              d.is_hot_prospect = biz.is_hot_prospect;
              d.stage_entered_at = biz.stage_entered_at;
            }
          }
          try {
            await this.prisma.$executeRaw`
              UPDATE mkt_prospect_queue q
              SET status = 'campaign_created',
                  processed_campaign_id = v.cid,
                  processed_at = now(),
                  updated_at = now()
              FROM (
                SELECT UNNEST(${healIds}::text[]) AS id,
                       UNNEST(${healCids}::text[]) AS cid
              ) v
              WHERE q.id = v.id
                AND q.processed_campaign_id IS NULL
                AND q.status NOT IN ('campaign_created', 'dismissed')
            `;
            logger.info('list: healed seed-graduated queue rows', ctx, {
              count: drifted.length,
            });
          } catch (healErr) {
            logger.warn('list: seed-graduation heal failed (non-fatal)', ctx, {
              error: (healErr as Error).message,
            });
          }
          queuedCount = statusCounts['queued'] ?? 0;
          intakeCount = statusCounts['intake'] ?? 0;
        }
      }

      if (filters.includeEnrichment) {
        for (const d of decorated as any[]) {
          const s = enrichmentByEntry.get(d.id);
          d.shelf_enriched = !!s && s.total > 0 && s.covered === s.total;
          d.shelf_enriched_covered = s?.covered ?? 0;
          d.shelf_enriched_total = s?.total ?? 0;
          // enrichment-only callers still got the raw relation — strip it.
          delete d.mkt_campaigns_list_mkt_prospect_queue_processed_campaign_idTomkt_campaigns_list;
        }
      }

      // Contacted decoration — a logged outreach (campaign log or seed
      // touch) marks the prospect contacted, as does a completed
      // verification call (verification.resolved_at — the resolve modal IS
      // a completed outreach touch). The operator's manual flag is the
      // fallback for queue-only rows. last_contact_at reflects the most
      // recent signal of any kind.
      for (const d of decorated as any[]) {
        const snap = (d.business_snapshot as any) ?? {};
        const manualAt = snap.manually_contacted_at ? new Date(snap.manually_contacted_at) : null;
        // verification.resolved_at covers the queue-mode resolve;
        // campaign_verified_at is stamped by resolveCampaignVerification
        // (the campaign-scoped counterpart) for the same signal.
        const verifiedRaw =
          (d.verification as any)?.resolved_at ?? snap.campaign_verified_at;
        const verifiedAt = verifiedRaw ? new Date(verifiedRaw) : null;
        const logAt = [
          d.processed_campaign_id ? lastLogByCampaign.get(d.processed_campaign_id) : undefined,
          d.seed_id ? lastTouchBySeed.get(d.seed_id) : undefined,
        ]
          .filter((t): t is Date => !!t)
          .sort((a, b) => b.getTime() - a.getTime())[0] ?? null;
        const latest = [logAt, verifiedAt, manualAt]
          .filter((t): t is Date => !!t)
          .sort((a, b) => b.getTime() - a.getTime())[0] ?? null;
        d.last_contact_at = latest ? latest.toISOString() : null;
        d.contacted = !!(logAt || verifiedAt || manualAt);
        d.contact_source = logAt ? 'log' : verifiedAt ? 'verify' : manualAt ? 'manual' : null;
        // PG badge — null when the row isn't affiliated with any proving
        // ground tree.
        d.proving_ground = pgByEntry.get(d.id) ?? null;
      }

      // Seed confidence meter (discovery → seed lane): prospects carrying
      // discovery evidence get a composite score toward "a real, distinct,
      // in-market, category-fit business worth seeding" — identity
      // corroboration (INT_*), category fit, location status, provenance
      // depth, NAP completeness, verification outcome. Computed at read —
      // always fresh, no stored column.
      // Registry playbook wiring (migration-308 pattern) applies the declared
      // route's tilt to signal terms — one prefetch over the union of codes,
      // reused per entry. Non-fatal: canonical defaults still apply.
      let queueSignalWiring: SignalSeedWiring[] = [];
      try {
        const queueSignalCodes = [...new Set(
          (decorated as any[]).flatMap((d) =>
            Array.isArray(d.discovery_signals) ? d.discovery_signals : []),
        )];
        if (queueSignalCodes.length > 0) {
          queueSignalWiring = await loadSignalSeedWiring(this.prisma as any, queueSignalCodes);
        }
      } catch {
        queueSignalWiring = [];
      }
      for (const d of decorated as any[]) {
        const hasDiscoveryEvidence =
          d.source_kind === 'intelligence_seek'
          || d.category_fit != null
          || d.identity_confidence != null
          || (Array.isArray(d.discovery_signals) && d.discovery_signals.length > 0)
          || (Array.isArray(d.discovery_provenance) && d.discovery_provenance.length > 0);
        if (!hasDiscoveryEvidence) continue;
        const snapshot = (d.business_snapshot as any) ?? {};
        const verifiedNap = (snapshot.verified_nap as any) ?? {};
        d.seed_confidence = computeSeedConfidence({
          identityConfidence: d.identity_confidence,
          categoryFit: d.category_fit,
          locationStatus: d.location_status,
          businessSeekPriority: d.business_seek_priority,
          discoverySignals: d.discovery_signals,
          provenanceCount: Array.isArray(d.discovery_provenance) ? d.discovery_provenance.length : 0,
          ownershipType: snapshot.ownership_type ?? null,
          hasAddress: !!(verifiedNap.address ?? snapshot.address),
          hasPhone: !!(verifiedNap.phone ?? snapshot.phone),
          hasWebsite: !!(verifiedNap.website ?? snapshot.website),
          verificationOutcome: (d.verification as any)?.outcome ?? null,
          signalWiring: queueSignalWiring,
        });
      }

      return { entries: decorated, queuedCount, intakeCount, statusCounts };
    } catch (error) {
      logger.error('list failed', ctx, { error: (error as Error).message });
      throw this.handleError(error, ctx);
    }
  }

  /**
   * Update priority / note / assigned_to on a queued entry.
   * 404 if not found; 409 if not in 'queued' status (only queued rows are
   * editable — graduated/dismissed rows are history).
   */
  async update(id: string, patch: UpdateQueueInput, ctx?: RequestCtx): Promise<any> {
    try {
      const existing = await this.prisma.mkt_prospect_queue.findUnique({ where: { id } });
      if (!existing) {
        throw new NotFoundError(`Queue entry ${id} not found`);
      }
      // account_family + hours + the manual contacted flag are identity
      // enrichment — editable on hold/in_thread too. Cadence fields
      // (priority/note/assigned_to) stay gated to open statuses.
      const onlyEnrichmentPatch =
        (patch.account_family !== undefined || patch.hours !== undefined || patch.contacted !== undefined) &&
        patch.priority === undefined && patch.note === undefined && patch.assigned_to === undefined;
      const enrichmentEditable = ['intake', 'queued', 'verify_then_outreach', 'hold', 'in_thread'].includes(existing.status);
      // The contacted flag is outreach annotation, not identity — a
      // contact-only patch is allowed one step further, on campaign_created
      // rows too (marked before the first logged outreach lands).
      const contactOnly =
        patch.contacted !== undefined && patch.account_family === undefined && patch.hours === undefined &&
        patch.priority === undefined && patch.note === undefined && patch.assigned_to === undefined;
      // Migration 310 — intake rows are editable (priority/note/assign) while
      // parked in the staging lane; they still cannot create campaigns.
      const open = existing.status === 'intake' || existing.status === 'queued' || existing.status === 'verify_then_outreach';
      if (!open && !(onlyEnrichmentPatch && enrichmentEditable) && !(contactOnly && existing.status === 'campaign_created')) {
        throw new ConflictError(`Queue entry ${id} is not editable (status=${existing.status})`);
      }

      const data: any = {};
      if (patch.priority !== undefined) data.priority = patch.priority;
      if (patch.note !== undefined) data.note = patch.note;
      if (patch.account_family !== undefined) data.account_family = patch.account_family;
      // Migration 296 — hours live on the snapshot. Keep the flat `hours` key
      // and the verified_nap provenance block in sync (createCampaignFromQueue
      // reads verified_nap.hours first, then the flat key).
      if (patch.hours !== undefined) {
        const snapshot = { ...((existing.business_snapshot as any) ?? {}) };
        if (patch.hours === null) delete snapshot.hours;
        else snapshot.hours = patch.hours;
        if (snapshot.verified_nap && typeof snapshot.verified_nap === 'object') {
          const nap = { ...snapshot.verified_nap };
          if (patch.hours === null) delete nap.hours;
          else nap.hours = patch.hours;
          snapshot.verified_nap = nap;
        }
        data.business_snapshot = snapshot;
      }
      // Manual contacted flag — the contact-state signal for queue-only
      // prospects (no campaign outreach log or seed touch to derive it
      // from). Stored on the snapshot so list() can fold it into the
      // contacted decoration without a schema change.
      if (patch.contacted !== undefined) {
        const snapshot = { ...((data.business_snapshot as any) ?? (existing.business_snapshot as any) ?? {}) };
        if (patch.contacted) snapshot.manually_contacted_at = new Date().toISOString();
        else delete snapshot.manually_contacted_at;
        data.business_snapshot = snapshot;
      }
      if (patch.assigned_to !== undefined) {
        if (patch.assigned_to === null) {
          data.assigned_to = null;
          data.assigned_at = null;
        } else {
          data.assigned_to = patch.assigned_to;
          data.assigned_at = new Date();
        }
      }

      const updated = await this.prisma.mkt_prospect_queue.update({
        where: { id },
        data,
      });
      logger.info('update: patched queue entry', ctx, { id, fields: Object.keys(data) });
      return updated;
    } catch (error) {
      logger.error('update failed', ctx, { error: (error as Error).message, id });
      throw this.handleError(error, ctx);
    }
  }

  /**
   * Dual-lane attribution merge (COMPETITIVE_WEAKNESS_ATTRIBUTION_SPEC §8).
   *
   * When a second discovery lane queues an already-queued identity, the
   * existing entry accumulates attribution rather than last-write-winning —
   * the PG merge pattern applied to attribution-bearing rows. Union by key
   * (`reason_key` / `weakness_key` / `source`+`url`); on duplicate keys the
   * entry with a non-empty `basis` wins. Attribution fields live on
   * `business_snapshot`; provenance lives on its own column. No-op when the
   * incoming payload contributes nothing new.
   *
   * Unseeded rows also refresh their descriptive snapshot and source scan.
   * That is the drop → re-queue → promote cycle: the old seed is deleted
   * (`seed_id` cleared), the PG attaches a newer discovery twin, and the
   * operator re-queues the same business. Without this fill, the row keeps
   * its empty/template snapshot and the new seed is born thin again. Seeded
   * rows are live — never rewrite their source or copy here.
   */
  private async mergeAttributionOnDedup(
    existing: any,
    incomingSnapshot: Record<string, any>,
    incomingProvenance: Record<string, any>[] | undefined,
    ctx?: RequestCtx,
    incoming?: ProspectQueueAddInput,
  ): Promise<void> {
    const existingSnapshot = (existing.business_snapshot as Record<string, any>) ?? {};

    const unionByKey = (
      existingArr: any,
      incomingArr: any,
      keyOf: (e: any) => string | null,
    ): any[] | undefined => {
      const inc: any[] = Array.isArray(incomingArr) ? incomingArr : [];
      if (inc.length === 0) return undefined;
      const ex: any[] = Array.isArray(existingArr) ? existingArr : [];
      const byKey = new Map<string, any>();
      const keyless: any[] = [];
      for (const e of ex) {
        const k = keyOf(e);
        if (k) byKey.set(k, e); else keyless.push(e);
      }
      let added = 0;
      for (const e of inc) {
        const k = keyOf(e);
        if (!k) { keyless.push(e); added++; continue; }
        const prev = byKey.get(k);
        // New key or a basis upgrade (existing empty, incoming non-empty)
        // both count as a change worth persisting.
        if (!prev || (!prev.basis && e.basis)) {
          byKey.set(k, e);
          added++;
        }
      }
      return added > 0 ? [...byKey.values(), ...keyless] : undefined;
    };

    const mergedBronze = unionByKey(
      existingSnapshot.bronze_attribution,
      incomingSnapshot.bronze_attribution,
      (e) => e?.reason_key ?? null,
    );
    const mergedWeaknesses = unionByKey(
      existingSnapshot.competitive_weaknesses,
      incomingSnapshot.competitive_weaknesses,
      (e) => e?.weakness_key ?? null,
    );
    const mergedProvenance = unionByKey(
      existing.discovery_provenance,
      incomingProvenance,
      (e) => (e?.source ? `${e.source}|${e.url ?? ''}` : null),
    );

    let nextSnapshot = existingSnapshot;
    if (mergedBronze || mergedWeaknesses) {
      nextSnapshot = {
        ...nextSnapshot,
        ...(mergedBronze ? { bronze_attribution: mergedBronze } : {}),
        ...(mergedWeaknesses ? { competitive_weaknesses: mergedWeaknesses } : {}),
      };
    }

    // Descriptive fill for re-promotable rows (fill-missing only — never
    // overwrite a verified NAP, operator edit, or already-good copy).
    const fillKeys = [
      'description', 'hours', 'address', 'phone', 'email', 'website',
      'gbp_url', 'rating', 'review_count', 'ownership_type', 'location',
    ] as const;
    let filledSnapshot = false;
    if (!existing.seed_id) {
      const filled: Record<string, any> = {};
      for (const key of fillKeys) {
        const current = nextSnapshot[key];
        const incomingValue = incomingSnapshot[key];
        const empty = current === null || current === undefined || current === '';
        if (empty && incomingValue !== null && incomingValue !== undefined && incomingValue !== '') {
          filled[key] = incomingValue;
        }
      }
      if (Object.keys(filled).length > 0) {
        nextSnapshot = { ...nextSnapshot, ...filled };
        filledSnapshot = true;
      }
    }

    const data: any = {};
    if (nextSnapshot !== existingSnapshot) {
      data.business_snapshot = nextSnapshot;
      existing.business_snapshot = nextSnapshot;
    }
    if (mergedProvenance) {
      data.discovery_provenance = mergedProvenance;
      existing.discovery_provenance = mergedProvenance;
    }
    // Unseeded rows follow the newer twin; seeded rows keep their producing
    // campaign so funnel attribution and primary-link reads stay stable.
    if (
      !existing.seed_id &&
      incoming?.source_campaign_id &&
      incoming.source_campaign_id !== existing.source_campaign_id
    ) {
      data.source_campaign_id = incoming.source_campaign_id;
      if (incoming.source_audit_id) data.source_audit_id = incoming.source_audit_id;
      if (incoming.audit_date) data.audit_date = incoming.audit_date;
      existing.source_campaign_id = incoming.source_campaign_id;
    }

    if (Object.keys(data).length === 0) return;

    await this.prisma.mkt_prospect_queue.update({ where: { id: existing.id }, data });
    logger.info('addToQueue: merged into existing queue entry', ctx, {
      existingId: existing.id,
      bronze: mergedBronze?.length ?? 0,
      weaknesses: mergedWeaknesses?.length ?? 0,
      provenance: mergedProvenance?.length ?? 0,
      descriptiveFill: filledSnapshot,
      sourceCampaignUpdated: !!data.source_campaign_id,
    });
  }

  /**
   * Create a campaign from a queued entry by replaying the stored snapshot
   * through the existing derive services. Idempotent — repeat calls return
   * the already-created campaign. Ownership carries forward: if the entry
   * has an assignee, the campaign's assigned_to is set to the same user
   * (falling back to the acting user when unassigned).
   */
  async createCampaignFromQueue(input: CreateCampaignInput, ctx?: RequestCtx): Promise<{ campaign: any; created: boolean; queueEntry: any }> {
    try {
      const entry = await this.prisma.mkt_prospect_queue.findUnique({
        where: { id: input.queueEntryId },
      });
      if (!entry) {
        throw new NotFoundError(`Queue entry ${input.queueEntryId} not found`);
      }

      // Idempotent: already processed → return the existing campaign.
      if (entry.status === 'campaign_created' && entry.processed_campaign_id) {
        const existingCampaign = await this.prisma.mkt_campaigns_list.findUnique({
          where: { id: entry.processed_campaign_id },
        });
        if (existingCampaign) {
          // Heal the campaign→seed link for rows promoted before the
          // preflight-seed link existed (chain builds also self-heal via
          // their own link step, but a plain re-run should too). The seed
          // may also have been minted AFTER the campaign graduated —
          // createSeedsForProvingGround links late seeds itself, but a
          // re-run here graduates a still-seek campaign the same way.
          if (entry.seed_id) {
            await this.ensureCampaignSeedLink(existingCampaign.id, entry.seed_id, input.actingUserId, ctx);
            await MarketingCampaignService.graduateCampaignForPreflightSeed(
              existingCampaign.id, entry.seed_id, ctx,
            );
          }
          logger.info('createCampaignFromQueue: idempotent return', ctx, {
            queueEntryId: input.queueEntryId, campaignId: existingCampaign.id,
          });
          return { campaign: existingCampaign, created: false, queueEntry: entry };
        }
        // Campaign was deleted — fall through to re-create.
      }

      // Verify-then-outreach gate (Migration 255): an entry pending
      // verification cannot graduate to a campaign via the direct
      // create-campaign endpoint. The operator must resolve the
      // verification first (resolveVerification with nextAction:
      // 'create_campaign'), which calls createCampaignFromQueue internally
      // after stamping the verification record. This prevents bypassing the
      // human-call gate for prospects with unverified NAP.
      if (entry.status === 'verify_then_outreach') {
        throw new ConflictError(
          `Queue entry ${input.queueEntryId} is pending verification — resolve verification before creating a campaign`,
        );
      }

      // Migration 310 — intake is an unvetted staging lane: the record must be
      // graduated (→ queued / verify_then_outreach) or dismissed by an
      // operator before a campaign can be created from it.
      if (entry.status === 'intake') {
        throw new ConflictError(
          `Queue entry ${input.queueEntryId} is unvalidated intake — graduate it to the queue (or verify) before creating a campaign`,
        );
      }

      // Pre-campaign verification filter: a resolved verification whose outcome
      // is not operational/relocated blocks graduation — permanently closed,
      // temporarily closed, unreachable, and wrong-business prospects must be
      // re-verified as operational before a campaign is built. Rows that were
      // never verified carry no outcome and are unaffected.
      const resolvedOutcome = (entry.verification as any)?.outcome as string | undefined;
      if (!verificationClearsCampaign(resolvedOutcome)) {
        throw new ConflictError(
          `Queue entry ${input.queueEntryId} failed verification (outcome=${resolvedOutcome}) — re-verify as operational before creating a campaign`,
        );
      }

      // Intel-report requests (ANY_BUSINESS_INTEL_REPORT_SPEC §4) linked to a
      // seed resolve through the seed's existing campaign family — minting
      // here would double the subject's business campaign. Same reuse-first
      // rule as ReportSubjectService.resolveRequest; stamps the row
      // processed so the worklist closes.
      if (entry.source_kind === 'intel_report_request' && entry.seed_id) {
        const seedLinked = await this.prisma.directory_seed_campaign_links.findFirst({
          where: { seed_id: entry.seed_id },
          orderBy: { created_at: 'asc' },
          select: { campaign_id: true },
        });
        if (seedLinked) {
          const seedCampaign = await this.prisma.mkt_campaigns_list.findUnique({
            where: { id: seedLinked.campaign_id },
          });
          if (seedCampaign) {
            await this.prisma.mkt_prospect_queue.update({
              where: { id: entry.id },
              data: {
                processed_campaign_id: seedCampaign.id,
                status: 'campaign_created',
                processed_at: new Date(),
              } as any,
            });
            logger.info('createCampaignFromQueue: intel-report request resolved via seed family', ctx, {
              queueEntryId: input.queueEntryId, campaignId: seedCampaign.id,
            });
            return { campaign: seedCampaign, created: false, queueEntry: entry };
          }
        }
      }

      const assignee = entry.assigned_to ?? input.actingUserId ?? null;
      const snapshot = (entry.business_snapshot as any) ?? {};
      // Verified NAP/enrichment (written by resolveVerification) takes
      // precedence over the raw discovery snapshot so a correction captured
      // on the verification call flows into the campaign.
      const verifiedNap = (snapshot.verified_nap as Record<string, any> | undefined) ?? {};
      // Migration 296 — opening hours captured on the verification call. They
      // ride onto the campaign (business_hours) and from there onto the seed
      // listing at "Add to place listing" time.
      const verifiedHours = (verifiedNap.hours as Record<string, any> | undefined)
        ?? (snapshot.hours as Record<string, any> | undefined)
        ?? undefined;
      // Authoritative identity enrichment — social + directory profile URLs
      // captured on the verification call. Written to the snapshot by
      // resolveVerification; overwrite the campaign's profiles on promotion.
      const verifiedSocialProfiles = Array.isArray(snapshot.social_profiles)
        ? (snapshot.social_profiles as VerifiedSocialProfile[])
        : undefined;
      const verifiedDirectoryProfiles = Array.isArray(snapshot.directory_profiles)
        ? (snapshot.directory_profiles as VerifiedDirectoryProfile[]).map((p) => ({
            ...p,
            // DirectoryProfileEntry requires claim_status; snapshot rows may
            // predate the field, so default it here.
            claim_status: p.claim_status ?? ('unknown' as const),
          }))
        : undefined;
      const snapshotOwnerNames = Array.isArray(snapshot.owner_names) ? (snapshot.owner_names as string[]) : undefined;
      const ownerNames = verifiedNap.owner_name
        ? [verifiedNap.owner_name]
        : ((snapshot.owner_name as string) ? [snapshot.owner_name as string] : snapshotOwnerNames);

      let result: { campaign: any; created: boolean };

      // Manual entries with no parent campaign (added directly from the queue
      // page) create a campaign directly — there is no parent to derive
      // category/city/tone/attributes from, so we seed from the queue entry's
      // own fields. The campaign scope follows the operator's choice stored
      // on the entry (source_scope), defaulting to 'business' for legacy rows.
      if (!entry.source_campaign_id) {
        const campaignScope = (entry.source_scope as any) ?? 'business';
        // The discovery snapshot's flat `address` is a full single-line
        // address ("7421 Shadeland Ave, Indianapolis, IN 46220") — decompose
        // it so the street column doesn't carry city/state/zip that then
        // render duplicated downstream. Verified values still win.
        const rawAddressLine1 =
          (verifiedNap.address as string) ?? (snapshot.address as string) ?? undefined;
        const parsedAddressLine1 = rawAddressLine1
          ? addressParser.parseComponents(rawAddressLine1)
          : null;
        const effAddressLine1 = parsedAddressLine1
          ? [parsedAddressLine1.address_line1?.trim(), parsedAddressLine1.address_line2?.trim()]
              .filter(Boolean)
              .join(', ') || rawAddressLine1
          : rawAddressLine1;
        const effAddressCity =
          (verifiedNap.city as string) ?? (snapshot.address_city as string)
          ?? parsedAddressLine1?.city ?? undefined;
        const effAddressState =
          (verifiedNap.state as string) ?? (snapshot.address_state as string)
          ?? parsedAddressLine1?.state ?? undefined;
        const effAddressZip =
          (verifiedNap.zip as string) ?? (snapshot.address_zip as string)
          ?? parsedAddressLine1?.postal_code ?? undefined;
        const campaign = await MarketingCampaignService.createCampaign({
          scope: campaignScope,
          title: entry.title ?? undefined,
          businessName: entry.business_name ?? undefined,
          category: entry.category ?? '',
          city: entry.city ?? '',
          state: entry.state ?? undefined,
          assignedTo: assignee ?? undefined,
          // Contact enrichment from the snapshot (refreshed by verification
          // resolution) so the campaign is born with verified NAP + contacts.
          phone: (verifiedNap.phone as string) ?? (snapshot.phone as string) ?? undefined,
          whatsappNumber: (verifiedNap.whatsapp as string) ?? (snapshot.whatsapp_number as string) ?? undefined,
          email: (verifiedNap.email as string) ?? (snapshot.email as string) ?? undefined,
          websiteUrl: (verifiedNap.website as string) ?? (snapshot.website as string) ?? undefined,
          // Verified street address carries too — without this a correction
          // captured on the verification call was dropped for parentless
          // entries (city/state rode along via the top-level columns only).
          addressLine1: effAddressLine1,
          addressCity: effAddressCity,
          addressState: effAddressState,
          addressZip: effAddressZip,
          ownerNames,
          // Authoritative identity enrichment captured on the verification call.
          socialProfiles: verifiedSocialProfiles,
          directoryProfiles: verifiedDirectoryProfiles,
          // Migration 296 — verified opening hours.
          businessHours: verifiedHours,
          notes: [
            `Manually queued prospect (no parent campaign, scope=${campaignScope}).`,
            entry.city ? `City: ${entry.city}` : null,
            entry.category ? `Category: ${entry.category}` : null,
            entry.rating != null ? `Rating: ${Number(entry.rating).toFixed(1)}` : null,
            entry.review_count != null ? `Reviews: ${entry.review_count}` : null,
            (entry.detected_signals as string[])?.length
              ? `Detected signals: ${(entry.detected_signals as string[]).join(', ')}`
              : null,
            entry.note ? `Operator note: ${entry.note}` : null,
          ].filter(Boolean).join('\n'),
        }, ctx);

        // Seed a business_analysis audit with the queued signals so triage can
        // assign a playbook immediately (mirrors the derive path). Snapshot
        // attributes ride along at the top level so the campaign → seed
        // attribute mining finds them (migration 267 sourced attributes).
        const signals = (entry.detected_signals as string[]) ?? [];
        const snapshotAttributes = Array.isArray(snapshot.attributes) ? snapshot.attributes : [];
        if (signals.length > 0 || snapshotAttributes.length > 0) {
          const { generateMarketingAuditId } = await import('../lib/id-generator.js');
          const auditId = generateMarketingAuditId();
          await this.prisma.mkt_audits_list.create({
            data: {
              id: auditId,
              campaign_id: campaign.id,
              platform: 'business_analysis',
              audit_data: {
                audit_metadata: {
                  business_name: entry.business_name,
                  source: 'manual_queue',
                },
                detected_signals: signals,
                summary: `Manually queued with ${signals.length} detected signals.`,
                // Sourced attributes carried from the queue snapshot — the
                // campaign → seed path mines this block (migration 267).
                ...(snapshotAttributes.length > 0 ? { attributes: snapshotAttributes } : {}),
              } as any,
            },
          });
          try {
            const { default: CampaignTriageService } = await import('./CampaignTriageService.js');
            await CampaignTriageService.evaluateTriageForCampaign({ campaignId: campaign.id }, ctx);
          } catch (triageError) {
            logger.warn('Auto-triage failed for manual queue campaign (non-fatal)', ctx, {
              campaignId: campaign.id,
              error: (triageError as Error).message,
            });
          }
        }

        result = { campaign, created: true };
      } else if (entry.source_kind === 'city_category_audit' || entry.source_kind === 'scan_unmatched') {
        // Replay path is selected by source_kind — scan-derived entries carry
        // the full business JSON; category-analysis entries carry a thin payload.
        // Verified NAP/enrichment is overlaid onto the scan-shape keys
        // (business_phone, website.url, business_name, category) so the
        // campaign is born with the values confirmed on the verification call.
        const scanBusiness: any = { ...snapshot };
        if (verifiedNap.name) scanBusiness.business_name = verifiedNap.name;
        if (verifiedNap.phone) scanBusiness.business_phone = verifiedNap.phone;
        if (verifiedNap.website) {
          scanBusiness.website = {
            ...((typeof snapshot.website === 'object' && snapshot.website) ? snapshot.website : {}),
            url: verifiedNap.website,
          };
        }
        if (verifiedNap.category) scanBusiness.category = verifiedNap.category;
        if (verifiedNap.email) scanBusiness.email = verifiedNap.email;
        const r = await MarketingHotProspectService.getInstance().deriveBusinessCampaignFromScanBusiness(
          entry.source_campaign_id,
          scanBusiness,
          ctx,
          { note: entry.note ?? undefined },
        );
        result = r;
        // The scan path derives city/state from the parent campaign — apply
        // the verified location when the operator captured a different one.
        // The structured address fields are overlaid here too: the scan
        // business JSON's own address (canonical/google/matched) outranks the
        // flat `address` key inside syncContactFields, so a verified street
        // correction must be applied after derive to win.
        const geoPatch: any = {};
        if (verifiedNap.city && r.campaign?.city !== verifiedNap.city) geoPatch.city = verifiedNap.city;
        if (verifiedNap.state && r.campaign?.state !== verifiedNap.state) geoPatch.state = verifiedNap.state;
        if (verifiedNap.address && r.campaign?.address_line1 !== verifiedNap.address) geoPatch.address_line1 = verifiedNap.address;
        if (verifiedNap.city && r.campaign?.address_city !== verifiedNap.city) geoPatch.address_city = verifiedNap.city;
        if (verifiedNap.state && r.campaign?.address_state !== verifiedNap.state) geoPatch.address_state = verifiedNap.state;
        // Authoritative identity enrichment — the scan path has no native
        // social/directory profile inputs, so a verified capture is applied as
        // an overwrite after derive (the scan payload carries no socials).
        if (verifiedSocialProfiles?.length) geoPatch.social_profiles = verifiedSocialProfiles;
        if (verifiedDirectoryProfiles?.length) geoPatch.directory_profiles = verifiedDirectoryProfiles;
        // Migration 296 — verified opening hours (scan path has no native
        // hours input, so apply as an overwrite after derive).
        if (verifiedHours) geoPatch.business_hours = verifiedHours;
        if (r.created && r.campaign?.id && Object.keys(geoPatch).length > 0) {
          await this.prisma.mkt_campaigns_list.update({
            where: { id: r.campaign.id },
            data: geoPatch,
          });
          r.campaign = { ...r.campaign, ...geoPatch };
        }
        // Carry ownership forward for the scan path (deriveBusinessCampaign
        // accepts assignedTo natively; the scan path does not, so set it
        // after creation when the entry had an assignee).
        if (entry.assigned_to && r.campaign?.id && r.campaign.assigned_to !== entry.assigned_to) {
          await this.prisma.mkt_campaigns_list.update({
            where: { id: r.campaign.id },
            data: { assigned_to: entry.assigned_to },
          });
          r.campaign = { ...r.campaign, assigned_to: entry.assigned_to };
        }
      } else {
        // category_analysis / manual (with parent) → thin path.
        // deriveBusinessCampaign creates a business-scope child, so a
        // business_name is required. Audit-derived entries always carry one.
        const derivedBusinessName = entry.business_name ?? '';
        if (!derivedBusinessName) {
          throw new ConflictError('Cannot derive business campaign: queue entry has no business_name');
        }

        // Migration 253 — GAP-E3: build discovery context from the queue entry
        // for intelligence_seek entries. The context carries discovery signals,
        // provenance, seek priority, category fit, and run lineage onto the
        // child business campaign so the audit prompt can render a "Discovery
        // leads" block as verification hypotheses (spec §8.3).
        //
        // Validation boundary (spec §6): invalid context is logged and dropped
        // here at handoff time — never blocks campaign creation. The
        // render-time check in renderDiscoveryLeadsBlock is cheap defense only.
        let discoveryContext: DiscoveryContext | null = null;
        let intelligenceRunId: string | undefined;
        // Gate on carried discovery evidence, not only source_kind — a
        // category-identification reroute re-emits the origin lane's
        // attribution onto the new category's queue row (spec §8 carry), so
        // its promotion deserves the same context + partial verdict an
        // intelligence_seek entry gets.
        const hasDiscoveryEvidence =
          (Array.isArray(entry.discovery_signals) && (entry.discovery_signals as any[]).length > 0)
          || (Array.isArray(entry.discovery_provenance) && (entry.discovery_provenance as any[]).length > 0)
          || (Array.isArray(snapshot.bronze_attribution) && snapshot.bronze_attribution.length > 0)
          || (Array.isArray(snapshot.competitive_weaknesses) && snapshot.competitive_weaknesses.length > 0);
        if (entry.source_kind === 'intelligence_seek' || hasDiscoveryEvidence) {
          intelligenceRunId = entry.intelligence_run_id ?? undefined;
          const focus = await this.resolveRunFocus(entry.intelligence_run_id, ctx);
          const rawContext = {
            focus,
            discovered_at: entry.created_at?.toISOString?.() ?? (entry.created_at as any) ?? undefined,
            business_seek_priority: entry.business_seek_priority ?? undefined,
            category_fit: entry.category_fit ?? undefined,
            identity_confidence: entry.identity_confidence ?? undefined,
            location_status: entry.location_status ?? undefined,
            seek_batch_id: entry.seek_batch_id ?? undefined,
            // The discovery scan's own category context. For
            // category-identification reroutes the entry's own category is
            // the IDENTIFIED category — the origin scan's category rides
            // snapshot.source_category instead (written by the cat-id act
            // route from the prior lane's queue row).
            source_category: (snapshot.source_category as string) ?? (entry.category as string) ?? undefined,
            discovery_signals: (entry.discovery_signals as string[]) ?? [],
            discovery_provenance: (entry.discovery_provenance as any[]) ?? [],
            // Bronze reason attribution rides the business_snapshot (written
            // by the discovery card's Queue/Verify action) — the catalog
            // reason(s) directly responsible for the find (spec §7.4).
            bronze_attribution: (snapshot.bronze_attribution as any[]) ?? undefined,
            // Competitive weaknesses ride the same snapshot — the incumbent's
            // named exposures, the pitch wedge (COMPETITIVE_WEAKNESS_SPEC §7).
            // Both kinds may coexist on a dual-lane merged prospect (§8).
            competitive_weaknesses: (snapshot.competitive_weaknesses as any[]) ?? undefined,
            // Seed-confidence inputs the partial qualification lane needs on
            // the campaign (IdentityPacketService): the meter's ownership
            // exclusion + resolved verification outcome.
            ownership_type: (snapshot.ownership_type as string) ?? undefined,
            verification_outcome: ((entry.verification as any)?.outcome as string) ?? undefined,
          };
          discoveryContext = validateDiscoveryContext(rawContext);
          if (!discoveryContext) {
            logger.warn('createCampaignFromQueue: discovery context invalid or empty — dropped (non-fatal)', ctx, {
              queueEntryId: input.queueEntryId,
              intelligenceRunId: intelligenceRunId ?? null,
            });
          }
        }

        const campaign = await MarketingCampaignService.deriveBusinessCampaign({
          parentId: entry.source_campaign_id,
          businessName: derivedBusinessName,
          title: entry.title ?? undefined,
          rating: entry.rating != null ? Number(entry.rating) : undefined,
          reviewCount: entry.review_count ?? undefined,
          location: (snapshot.location as string) ?? undefined,
          detectedSignals: (entry.detected_signals as string[]) ?? undefined,
          assignedTo: assignee ?? undefined,
          note: entry.note ?? undefined,
          // Migration 253 — GAP-E3 discovery context handoff
          discoveryContext: discoveryContext ?? undefined,
          intelligenceRunId,
          // Migration 253 — GAP-E4 NAP handoff: forward the discovery
          // snapshot's contact + address fields so the derived campaign
          // inherits NAP from the queue entry (set by the discovery card's
          // Queue/Verify actions) instead of only business_name. The flat
          // `address` string maps to addressLine1. Verified values captured
          // on the verification call (business_snapshot.verified_nap) take
          // precedence over the raw discovery snapshot.
          phone: (verifiedNap.phone as string) ?? (snapshot.phone as string) ?? undefined,
          whatsappNumber: (verifiedNap.whatsapp as string) ?? (snapshot.whatsapp_number as string) ?? undefined,
          email: (verifiedNap.email as string) ?? (snapshot.email as string) ?? undefined,
          websiteUrl: (verifiedNap.website as string)
            ?? (typeof snapshot.website === 'string' ? snapshot.website : ((snapshot.website as any)?.url as string | undefined))
            ?? undefined,
          gbpUrl: (snapshot.gbp_url as string) ?? undefined,
          addressLine1: (verifiedNap.address as string) ?? (snapshot.address as string) ?? undefined,
          addressCity: (verifiedNap.city as string) ?? (snapshot.address_city as string) ?? undefined,
          addressState: (verifiedNap.state as string) ?? (snapshot.address_state as string) ?? undefined,
          addressZip: (verifiedNap.zip as string) ?? (snapshot.address_zip as string) ?? undefined,
          addressCountry: (snapshot.address_country as string) ?? undefined,
          ownerNames,
          // Authoritative identity enrichment captured on the verification
          // call — overwrite the child's social/directory profiles.
          socialProfiles: verifiedSocialProfiles,
          directoryProfiles: verifiedDirectoryProfiles,
          // Migration 296 — verified opening hours ride onto the child campaign.
          businessHours: verifiedHours,
          // Category corrected on the verification call overrides the
          // parent-inherited category (undefined → inherit as before).
          categoryOverride: (verifiedNap.category as string) ?? undefined,
          // Migration 317 — attribution lineage for the canonical child row
          // (mkt_discovery_attributions): which queue entry / scan audit /
          // execution carried this prospect's context.
          queueEntryId: entry.id,
          sourceAuditId: entry.source_audit_id ?? undefined,
          sourceExecutionId: entry.source_execution_id ?? undefined,
        }, ctx);
        result = { campaign, created: true };
      }

      // Attribute handoff (migration 267): when the queue snapshot carries
      // sourced attributes, stamp them onto a business_analysis audit on the
      // campaign so createFromCampaign mines them at seed time. Covers the
      // thin derive path (the scan path already stores the full business JSON
      // in its city_analysis audit, and the manual path stamps its own audit
      // above). Best-effort — attribute handoff never blocks promotion.
      const snapshotAttributes = Array.isArray((entry.business_snapshot as any)?.attributes)
        ? (entry.business_snapshot as any).attributes
        : [];
      if (snapshotAttributes.length > 0 && result.campaign?.id) {
        try {
          const { generateMarketingAuditId } = await import('../lib/id-generator.js');
          const existingAttrAudit = await this.prisma.mkt_audits_list.findFirst({
            where: { campaign_id: result.campaign.id, platform: 'business_analysis' },
            orderBy: { created_at: 'desc' },
          });
          if (existingAttrAudit) {
            const merged = {
              ...(existingAttrAudit.audit_data as any),
              attributes: snapshotAttributes,
            };
            await this.prisma.mkt_audits_list.update({
              where: { id: existingAttrAudit.id },
              data: { audit_data: merged as any },
            });
          } else {
            const attrAuditId = generateMarketingAuditId();
            await this.prisma.mkt_audits_list.create({
              data: {
                id: attrAuditId,
                campaign_id: result.campaign.id,
                platform: 'business_analysis',
                audit_data: {
                  audit_metadata: {
                    business_name: entry.business_name,
                    source: 'queue_promotion',
                  },
                  attributes: snapshotAttributes,
                } as any,
              },
            });
          }
        } catch (attrError) {
          logger.warn('createCampaignFromQueue: attribute handoff failed (non-fatal)', ctx, {
            queueEntryId: input.queueEntryId,
            error: (attrError as Error).message,
          });
        }
      }

      // AC84 dedup inside the derive services may return created:false — the
      // entry is still marked processed against the pre-existing campaign
      // (the prospect is in the pipeline, which is the operator's goal).
      const updated = await this.prisma.mkt_prospect_queue.update({
        where: { id: input.queueEntryId },
        data: {
          status: 'campaign_created',
          processed_campaign_id: result.campaign.id,
          processed_at: new Date(),
        },
      });

      // A lead-gen intake ticket resolves the moment its queue entry is
      // decided — campaign promotion is the terminal decision.
      await this.resolveLinkedLeadTicket(updated, ctx);

      // Migration 317 — re-key attribution rows that were propagated onto
      // this queue entry BEFORE promotion (a second scan attributed an
      // already-queued prospect): they now resolve against the campaign.
      if (result.campaign?.id) {
        try {
          const { ProspectAttributionService } = await import('./ProspectAttributionService.js');
          await ProspectAttributionService.getInstance().linkAttributionsToCampaign(
            input.queueEntryId,
            result.campaign.id,
            result.campaign.business_prospect_id ?? null,
            ctx,
          );
        } catch (linkErr) {
          logger.warn('createCampaignFromQueue: attribution link failed (non-fatal)', ctx, {
            queueEntryId: input.queueEntryId,
            campaignId: result.campaign.id,
            error: (linkErr as Error).message,
          });
        }
      }

      // Preflight seeds were born linked to the scan/PG campaigns; the
      // promoted business campaign needs its own link row or every
      // campaign-side surface (identity packet seed resolution, claim
      // propagation, spawned-listings) misses the seed it owns.
      if (entry.seed_id && result.campaign?.id) {
        await this.ensureCampaignSeedLink(result.campaign.id, entry.seed_id, input.actingUserId, ctx);
      }

      // PG retrofit (D2 — CAMPAIGN_SEED_STAGE_SPRINT_PLAN): a queue entry
      // carrying seed_id was preflight-seeded by its proving ground — the
      // seed wedge (listing created + published, claim token minted +
      // invited) is already done. Graduate the campaign straight into
      // `seed` instead of `seek`, and mark the objectively-complete
      // seed-wedge checklist steps done so the checklist reflects the
      // preflight work. qcSeed stays unchecked — field-level QC is still
      // human review. Non-fatal: graduation must never fail on the
      // advance. The stage guard keeps dedup-attached campaigns that have
      // already progressed past seek untouched.
      if (entry.seed_id && result.campaign?.id && result.campaign.stage === 'seek') {
        try {
          const { advanced } = await MarketingCampaignService.graduateCampaignForPreflightSeed(
            result.campaign.id, entry.seed_id, ctx,
          );
          if (advanced) result.campaign = { ...result.campaign, stage: 'seed' };
        } catch (advanceError) {
          logger.warn('createCampaignFromQueue: seed auto-advance failed (non-fatal)', ctx, {
            queueEntryId: input.queueEntryId,
            campaignId: result.campaign?.id,
            error: (advanceError as Error).message,
          });
        }
      }

      // Ground-truth cache warm (§14): a promoted queue entry now owns a
      // business campaign with NAP — fetch-or-cache the Maps packet so the
      // first business-audit/repair render hits the 30-day prospect-scoped
      // cache instead of paying a cold resolve. Dedup-attached campaigns
      // (created:false) pass through the same cache-first path, so a warm
      // against an already-fetched prospect costs nothing. Best-effort: a
      // failed warm must not block promotion, and a missing HASDATA_API_KEY
      // no-ops inside fetchPacket.
      if (result.campaign?.id) {
        try {
          const { default: groundTruth } = await import('./HasDataGroundTruthService.js');
          const warm = await groundTruth.fetchPacket(result.campaign.id, 'latest', ctx);
          logger.info('createCampaignFromQueue: ground-truth warm', ctx, {
            queueEntryId: input.queueEntryId,
            campaignId: result.campaign.id,
            warmed: !!warm.packet,
            cached: warm.cached,
            creditsSpent: warm.credits_spent,
          });
        } catch (warmErr) {
          logger.warn('createCampaignFromQueue: ground-truth warm failed (non-fatal)', ctx, {
            queueEntryId: input.queueEntryId,
            campaignId: result.campaign.id,
            error: (warmErr as Error).message,
          });
        }
      }

      logger.info('createCampaignFromQueue: campaign created/attached', ctx, {
        queueEntryId: input.queueEntryId,
        campaignId: result.campaign.id,
        created: result.created,
      });
      return { campaign: result.campaign, created: result.created, queueEntry: updated };
    } catch (error) {
      logger.error('createCampaignFromQueue failed', ctx, {
        error: (error as Error).message,
        queueEntryId: input.queueEntryId,
      });
      throw this.handleError(error, ctx);
    }
  }

  /**
   * Ensure the promoted campaign carries a 'sibling' link to its
   * pre-seeded seed. PG preflight births link 'primary' to the producing
   * scan campaign (and 'sibling' to the proving ground); the promoted
   * business campaign gets 'sibling' — never 'primary', which would
   * throw on the single-primary guard and on the non_primary_sibling
   * rule. An existing link row is left alone: linkCampaign's upsert
   * would demote a 'primary' role to 'sibling'. Non-fatal throughout —
   * the campaign exists and is usable without the link.
   */
  private async ensureCampaignSeedLink(
    campaignId: string,
    seedId: string,
    actingUserId: string | undefined,
    ctx?: RequestCtx,
  ): Promise<void> {
    try {
      const existing = await this.prisma.$queryRaw<any[]>`
        SELECT link_role FROM directory_seed_campaign_links
        WHERE seed_id = ${seedId} AND campaign_id = ${campaignId}
        LIMIT 1
      `;
      if (existing[0]) return;
      const { default: DirectorySeedCampaignLinkService } = await import('./DirectorySeedCampaignLinkService.js');
      await DirectorySeedCampaignLinkService.linkCampaign(seedId, campaignId, 'sibling', {
        actorType: 'user',
        actorId: actingUserId,
      });
      logger.info('createCampaignFromQueue: campaign linked to preflight seed', ctx, {
        campaignId, seedId,
      });
    } catch (err) {
      logger.warn('createCampaignFromQueue: campaign seed-link failed (non-fatal)', ctx, {
        campaignId, seedId, error: (err as Error).message,
      });
    }
  }

  /**
   * Resolve the intelligence focus ('emerging' | 'competitive') from the
   * source run row (Migration 253 — GAP-E3, spec §8.3). Focus is not a queue
   * column — it lives on mkt_intelligence_runs. Returns undefined when the
   * run row is missing or the column is unset, so the leads block renders
   * without the focus parenthetical (graceful degradation).
   */
  private async resolveRunFocus(
    intelligenceRunId: string | null | undefined,
    ctx?: RequestCtx,
  ): Promise<'emerging' | 'competitive' | undefined> {
    if (!intelligenceRunId) return undefined;
    try {
      const run = await this.prisma.mkt_intelligence_runs.findUnique({
        where: { id: intelligenceRunId },
        select: { focus: true },
      });
      const focus = run?.focus;
      if (focus === 'emerging' || focus === 'competitive') return focus;
      return undefined;
    } catch (error) {
      logger.warn('resolveRunFocus: failed to load run row (non-fatal)', ctx, {
        intelligenceRunId,
        error: (error as Error).message,
      });
      return undefined;
    }
  }

  /**
   * Move a queued entry into the verify_then_outreach status. The operator
   * is signaling that the prospect needs a human phone call to confirm
   * operational status and capture a verified NAP before a campaign is
   * created. Only callable from the 'queued' status — prevents
   * double-request and prevents moving already-graduated rows backward.
   *
   * The entry remains editable (assign, note, priority) while in
   * verify_then_outreach — the verification task is itself assignable work.
   */
  async requestVerification(input: VerificationRequestInput, ctx?: RequestCtx): Promise<any> {
    try {
      const existing = await this.prisma.mkt_prospect_queue.findUnique({
        where: { id: input.queueEntryId },
      });
      if (!existing) {
        throw new NotFoundError(`Queue entry ${input.queueEntryId} not found`);
      }
      if (existing.status !== 'queued') {
        throw new ConflictError(
          `Queue entry ${input.queueEntryId} cannot be moved to verify (status=${existing.status})`,
        );
      }

      const now = new Date().toISOString();
      const verification: VerificationRecord = {
        requested_at: now,
        requested_by: input.actingUserId ?? null,
      };

      const updated = await this.prisma.mkt_prospect_queue.update({
        where: { id: input.queueEntryId },
        data: {
          status: 'verify_then_outreach',
          verification: verification as any,
        },
      });
      logger.info('requestVerification: entry moved to verify_then_outreach', ctx, {
        id: input.queueEntryId, requestedBy: input.actingUserId ?? null,
      });
      return updated;
    } catch (error) {
      logger.error('requestVerification failed', ctx, {
        error: (error as Error).message,
        queueEntryId: input.queueEntryId,
      });
      throw this.handleError(error, ctx);
    }
  }

  /**
   * Resolve a verify_then_outreach entry after the operator's phone call.
   * Branches on nextAction:
   *
   *  - 'requeue': status → 'queued'. Verified NAP fields (when provided)
   *    are written onto the row's top-level columns (business_name, city,
   *    state) and into business_snapshot.verified_nap so the campaign
   *    derive path picks them up.
   *  - 'create_campaign': stamps the verification record, then calls
   *    createCampaignFromQueue internally (the status is flipped back to
   *    'queued' first so the create-campaign guard passes). The verified
   *    NAP flows into the campaign via the snapshot.
   *  - 'dismiss': status → 'dismissed', dismissed_reason = 'unverified_closed'.
   *
   * Only callable from 'verify_then_outreach'. Resolving an already-resolved
   * row → 409 (except 'dismiss' which is idempotent, matching dismiss()).
   */
  async resolveVerification(input: VerificationResolutionInput, ctx?: RequestCtx): Promise<any> {
    try {
      const existing = await this.prisma.mkt_prospect_queue.findUnique({
        where: { id: input.queueEntryId },
      });
      if (!existing) {
        throw new NotFoundError(`Queue entry ${input.queueEntryId} not found`);
      }
      if (existing.status !== 'verify_then_outreach') {
        throw new ConflictError(
          `Queue entry ${input.queueEntryId} is not pending verification (status=${existing.status})`,
        );
      }

      // A non-operational outcome must never graduate to a campaign. The UI
      // hides the create option for these outcomes; this is the API-level
      // safety net against a hand-rolled request.
      if (input.nextAction === 'create_campaign' && !verificationClearsCampaign(input.outcome)) {
        throw new ValidationError(
          `Verification outcome '${input.outcome}' cannot create a campaign — only operational/relocated prospects graduate`,
        );
      }

      // Authoritative identity enrichment — social + directory profile URLs
      // captured on the call. Incomplete rows are dropped; blank values are
      // treated as "not captured" so we never overwrite with empties.
      const verifiedSocial = (input.verifiedSocialProfiles ?? [])
        .filter((p) => p?.platform?.trim() && p?.url?.trim())
        .map((p) => ({ platform: p.platform.trim(), url: p.url.trim() }));
      const verifiedDirectory = (input.verifiedDirectoryProfiles ?? [])
        .filter((p) => p?.platform?.trim() && p?.url?.trim())
        .map((p) => ({
          claim_status: 'unknown' as const,
          ...p,
          platform: p.platform.trim(),
          url: p.url.trim(),
        }));

      const prior = (existing.verification as any) ?? {};
      // A pasted full address ("123 Main St, Kansas City, MO 64124") must not
      // land whole in the street slot while city/state land separately — that
      // doubles them in every composed display downstream. Split it here at
      // the write boundary; explicit verifiedCity/verifiedState/verifiedZip
      // inputs still win over parsed components.
      const rawAddress = input.verifiedAddress?.trim() || '';
      const parsedAddress = rawAddress ? addressParser.parseComponents(rawAddress) : null;
      const verifiedCity = input.verifiedCity?.trim() || parsedAddress?.city?.trim() || undefined;
      const verifiedState = input.verifiedState?.trim() || parsedAddress?.state?.trim() || undefined;
      const verifiedZip = input.verifiedZip?.trim() || parsedAddress?.postal_code?.trim() || undefined;

      const resolvedVerification: VerificationRecord = {
        ...prior,
        resolved_at: new Date().toISOString(),
        resolved_by: input.actingUserId ?? null,
        outcome: input.outcome,
        verified_name: input.verifiedName,
        verified_phone: input.verifiedPhone,
        verified_whatsapp: input.verifiedWhatsapp,
        verified_address: input.verifiedAddress,
        verified_city: verifiedCity,
        verified_state: verifiedState,
        verified_zip: verifiedZip,
        verified_website: input.verifiedWebsite,
        verified_email: input.verifiedEmail,
        verified_category: input.verifiedCategory,
        verified_owner_name: input.verifiedOwnerName,
        verified_social_profiles: verifiedSocial.length > 0 ? verifiedSocial : undefined,
        verified_directory_profiles: verifiedDirectory.length > 0 ? verifiedDirectory : undefined,
        owner_receptivity: input.ownerReceptivity,
        call_notes: input.callNotes,
        next_action: input.nextAction,
      };

      // Build the NAP patch — only apply verified fields when the operator
      // captured them (operational / relocated outcomes). Empty strings are
      // treated as "not captured" (null) so we don't overwrite existing
      // values with blanks.
      const napPatch: any = {};
      if (input.verifiedName && input.verifiedName.trim()) napPatch.business_name = input.verifiedName.trim();
      if (verifiedCity) napPatch.city = verifiedCity;
      if (verifiedState) napPatch.state = verifiedState;
      if (input.verifiedCategory && input.verifiedCategory.trim()) napPatch.category = input.verifiedCategory.trim();

      // Merge verified NAP + enrichment into the business_snapshot so the
      // campaign derive path can pick them up. Verified values are written
      // both to the verified_nap provenance block and to the flat snapshot
      // keys the derive paths read (phone, email, website, address*, owner).
      // We preserve all existing snapshot fields.
      const snapshot = (existing.business_snapshot as any) ?? {};
      const verifiedNap: Record<string, any> = {};
      if (input.verifiedName?.trim()) verifiedNap.name = input.verifiedName.trim();
      if (input.verifiedPhone?.trim()) verifiedNap.phone = input.verifiedPhone.trim();
      if (input.verifiedWhatsapp?.trim()) verifiedNap.whatsapp = input.verifiedWhatsapp.trim();
      if (input.verifiedAddress?.trim()) {
        verifiedNap.address = parsedAddress?.address_line1?.trim() || input.verifiedAddress.trim();
        if (parsedAddress?.address_line2?.trim()) verifiedNap.address2 = parsedAddress.address_line2.trim();
      }
      if (verifiedCity) verifiedNap.city = verifiedCity;
      if (verifiedState) verifiedNap.state = verifiedState;
      if (verifiedZip) verifiedNap.zip = verifiedZip;
      if (input.verifiedWebsite?.trim()) verifiedNap.website = input.verifiedWebsite.trim();
      if (input.verifiedEmail?.trim()) verifiedNap.email = input.verifiedEmail.trim();
      if (input.verifiedCategory?.trim()) verifiedNap.category = input.verifiedCategory.trim();
      if (input.verifiedOwnerName?.trim()) verifiedNap.owner_name = input.verifiedOwnerName.trim();
      // Migration 296 — opening hours (a day-map object, not a string).
      const verifiedHours =
        input.verifiedHours && typeof input.verifiedHours === 'object' && Object.keys(input.verifiedHours).length > 0
          ? input.verifiedHours
          : null;
      if (verifiedHours) verifiedNap.hours = verifiedHours;

      // Flat enrichment — mirrors verified values onto the snapshot keys the
      // campaign derive paths read, so a verified correction (e.g. phone
      // captured on the call) replaces the discovery-pass value. `website`
      // is only flattened when the existing snapshot stores it as a string —
      // scan snapshots store it as an object ({ status, url }), which the
      // create-campaign paths overlay separately.
      const flatEnrichment: Record<string, string> = {};
      if (verifiedNap.phone) flatEnrichment.phone = verifiedNap.phone;
      if (verifiedNap.whatsapp) flatEnrichment.whatsapp_number = verifiedNap.whatsapp;
      if (verifiedNap.email) flatEnrichment.email = verifiedNap.email;
      if (verifiedNap.website && typeof snapshot.website !== 'object') flatEnrichment.website = verifiedNap.website;
      if (verifiedNap.address) flatEnrichment.address = verifiedNap.address;
      if (verifiedNap.city) flatEnrichment.address_city = verifiedNap.city;
      if (verifiedNap.state) flatEnrichment.address_state = verifiedNap.state;
      if (verifiedNap.zip) flatEnrichment.address_zip = verifiedNap.zip;
      if (verifiedNap.owner_name) flatEnrichment.owner_name = verifiedNap.owner_name;
      // Migration 296 — hours are an object, not a string, so they get their
      // own flat snapshot key (`hours`) that the seed create paths read.
      const flatHours = verifiedHours ? { hours: verifiedHours } : {};
      if (verifiedNap.address || verifiedNap.city || verifiedNap.state) {
        flatEnrichment.location = [verifiedNap.address, verifiedNap.city ?? snapshot.address_city, verifiedNap.state ?? snapshot.address_state]
          .filter(Boolean).join(', ');
      }

      const hasVerified = Object.keys(verifiedNap).length > 0;
      const hasIdentityEnrichment = hasVerified || verifiedSocial.length > 0 || verifiedDirectory.length > 0;
      const updatedSnapshot = hasIdentityEnrichment
        ? {
            ...snapshot,
            ...flatEnrichment,
            ...flatHours,
            ...(verifiedSocial.length > 0 ? { social_profiles: verifiedSocial } : {}),
            ...(verifiedDirectory.length > 0 ? { directory_profiles: verifiedDirectory } : {}),
            verified_nap: { ...((snapshot.verified_nap as any) ?? {}), ...verifiedNap },
          }
        : snapshot;

      if (input.nextAction === 'dismiss') {
        const updated = await this.prisma.mkt_prospect_queue.update({
          where: { id: input.queueEntryId },
          data: {
            status: 'dismissed',
            dismissed_reason: 'unverified_closed',
            processed_at: new Date(),
            verification: resolvedVerification as any,
            ...napPatch,
            business_snapshot: updatedSnapshot as any,
          },
        });
        // Migration 310 — a suggestion-sourced entry dismissed here rejects
        // the linked public suggestion and resolves its intake ticket.
        await this.syncLinkedSuggestion(existing, 'rejected', null, ctx);
        await this.resolveLinkedLeadTicket(existing, ctx);
        logger.info('resolveVerification: dismissed (unverified_closed)', ctx, {
          id: input.queueEntryId, outcome: input.outcome,
        });
        return { queueEntry: updated, campaign: null, created: false };
      }

      if (input.nextAction === 'requeue') {
        const updated = await this.prisma.mkt_prospect_queue.update({
          where: { id: input.queueEntryId },
          data: {
            status: 'queued',
            verification: resolvedVerification as any,
            ...napPatch,
            business_snapshot: updatedSnapshot as any,
          },
        });
        await this.resolveLinkedLeadTicket(existing, ctx);
        logger.info('resolveVerification: re-queued with verified NAP', ctx, {
          id: input.queueEntryId, outcome: input.outcome,
          napFields: Object.keys(napPatch),
        });
        return { queueEntry: updated, campaign: null, created: false };
      }

      // nextAction === 'create_campaign'
      // Flip status back to 'queued' + stamp verification + write NAP, then
      // delegate to createCampaignFromQueue. The create-campaign guard
      // (which blocks verify_then_outreach) is satisfied because the row is
      // now 'queued' again.
      await this.prisma.mkt_prospect_queue.update({
        where: { id: input.queueEntryId },
        data: {
          status: 'queued',
          verification: resolvedVerification as any,
          ...napPatch,
          business_snapshot: updatedSnapshot as any,
        },
      });

      const campaignResult = await this.createCampaignFromQueue({
        queueEntryId: input.queueEntryId,
        actingUserId: input.actingUserId,
      }, ctx);

      logger.info('resolveVerification: created campaign after verification', ctx, {
        id: input.queueEntryId, campaignId: campaignResult.campaign.id,
        outcome: input.outcome,
      });
      return {
        queueEntry: campaignResult.queueEntry,
        campaign: campaignResult.campaign,
        created: campaignResult.created,
      };
    } catch (error) {
      logger.error('resolveVerification failed', ctx, {
        error: (error as Error).message,
        queueEntryId: input.queueEntryId,
      });
      throw this.handleError(error, ctx);
    }
  }

  /**
   * Graduate an intake entry out of the unvetted staging lane (Migration 310).
   * 'intake' → 'queued' accepts the prospect into the normal queue; 'intake' →
   * 'verify_then_outreach' routes it through the phone-verification gate first
   * (stamps the verification request metadata like requestVerification).
   * Only callable from 'intake' — graduated rows never move backward. A linked
   * directory suggestion is flipped to 'under_review' (it left the inbox).
   */
  async graduate(input: IntakeGraduateInput, ctx?: RequestCtx): Promise<any> {
    try {
      const existing = await this.prisma.mkt_prospect_queue.findUnique({
        where: { id: input.queueEntryId },
      });
      if (!existing) {
        throw new NotFoundError(`Queue entry ${input.queueEntryId} not found`);
      }
      if (existing.status !== 'intake') {
        throw new ConflictError(
          `Queue entry ${input.queueEntryId} cannot be graduated (status=${existing.status})`,
        );
      }

      const verification: VerificationRecord | undefined =
        input.target === 'verify_then_outreach'
          ? {
              requested_at: new Date().toISOString(),
              requested_by: input.actingUserId ?? null,
            }
          : undefined;

      const updated = await this.prisma.mkt_prospect_queue.update({
        where: { id: input.queueEntryId },
        data: {
          status: input.target,
          ...(verification ? { verification: verification as any } : {}),
        },
      });

      await this.syncLinkedSuggestion(existing, 'under_review', input.actingUserId, ctx);
      await this.resolveLinkedLeadTicket(existing, ctx);

      logger.info('graduate: intake entry graduated', ctx, {
        id: input.queueEntryId, target: input.target,
      });
      return updated;
    } catch (error) {
      logger.error('graduate failed', ctx, {
        error: (error as Error).message,
        queueEntryId: input.queueEntryId,
      });
      throw this.handleError(error, ctx);
    }
  }

  /**
   * Sync a queue decision back to the linked public suggestion
   * (business_snapshot->>'suggestion_id', Migration 310). Dismissal →
   * 'rejected'; graduation → 'under_review'. Only pre-terminal suggestion
   * statuses are touched (approved/duplicate rows are never overwritten) and
   * the intake Requests-Hub ticket resolves with the operator's decision.
   * Non-fatal — the queue transition already committed.
   */
  private async syncLinkedSuggestion(
    entry: any,
    status: 'under_review' | 'rejected',
    actorId?: string | null,
    ctx?: RequestCtx,
  ): Promise<void> {
    const suggestionId = (entry?.business_snapshot as any)?.suggestion_id;
    if (typeof suggestionId !== 'string' || !suggestionId) return;
    try {
      await this.prisma.$executeRaw`
        UPDATE directory_presence_suggestions
        SET status = ${status},
            reviewed_by = COALESCE(reviewed_by, ${actorId ?? 'system'}),
            reviewed_at = COALESCE(reviewed_at, NOW()),
            updated_at = NOW()
        WHERE id = ${suggestionId}
          AND status IN ('submitted', 'under_review')
      `;
      await this.prisma.$executeRaw`
        UPDATE crm_support_tickets
        SET status = 'resolved', resolved_at = now(), updated_at = now()
        WHERE project_id = ${PLATFORM_CRM_PROJECT_ID}
          AND inquiry_id = ${suggestionId}
          AND category = 'directory_suggestion'
          AND status IN ('open', 'in_progress', 'waiting')
      `;
    } catch (err) {
      logger.error('syncLinkedSuggestion failed (non-fatal)', ctx, {
        error: (err as Error).message,
        queueEntryId: entry?.id,
        suggestionId,
      });
    }
  }

  /**
   * Resolve a lead-gen intake ticket when its queue entry is decided
   * (graduate / dismiss / campaign_created). Unlike suggestions, the
   * ticket's inquiry_id IS the queue entry id — the entry itself is the
   * intake record. Called from the same decision points as
   * syncLinkedSuggestion. Non-fatal — the queue transition already
   * committed.
   */
  private async resolveLinkedLeadTicket(entry: any, ctx?: RequestCtx): Promise<void> {
    if (entry?.source_kind !== 'directory_lead_gen') return;
    try {
      await this.prisma.$executeRaw`
        UPDATE crm_support_tickets
        SET status = 'resolved', resolved_at = now(), updated_at = now()
        WHERE project_id = ${PLATFORM_CRM_PROJECT_ID}
          AND inquiry_id = ${entry.id}
          AND category = 'directory_lead_gen'
          AND status IN ('open', 'in_progress', 'waiting')
      `;
    } catch (err) {
      logger.error('resolveLinkedLeadTicket failed (non-fatal)', ctx, {
        error: (err as Error).message,
        queueEntryId: entry?.id,
      });
    }
  }

  /**
   * Dismiss a queued entry. Idempotent — dismissing an already-dismissed
   * entry just updates the reason. Re-queueing a dismissed business creates
   * a new row (the partial unique index only covers status='queued').
   */
  async dismiss(input: DismissInput, ctx?: RequestCtx): Promise<any> {
    try {
      const existing = await this.prisma.mkt_prospect_queue.findUnique({
        where: { id: input.queueEntryId },
      });
      if (!existing) {
        throw new NotFoundError(`Queue entry ${input.queueEntryId} not found`);
      }

      const updated = await this.prisma.mkt_prospect_queue.update({
        where: { id: input.queueEntryId },
        data: {
          status: 'dismissed',
          dismissed_reason: input.reason ?? null,
          processed_at: new Date(),
        },
      });

      // Migration 310 — dismissing a suggestion-sourced entry rejects the
      // linked public suggestion and resolves its intake ticket.
      await this.syncLinkedSuggestion(existing, 'rejected', null, ctx);
      await this.resolveLinkedLeadTicket(existing, ctx);

      logger.info('dismiss: entry dismissed', ctx, {
        id: input.queueEntryId, reason: input.reason ?? null,
      });
      return updated;
    } catch (error) {
      logger.error('dismiss failed', ctx, {
        error: (error as Error).message,
        queueEntryId: input.queueEntryId,
      });
      throw this.handleError(error, ctx);
    }
  }
}

// ─── Snapshot field extraction helpers ──────────────────────────────────
// Handle both the full scan business JSON shape (platforms.google.rating,
// combined_review_metrics.observable_total_reviews) and the thin
// category-analysis payload ({ rating, review_count } at top level).

function extractDetectedSignals(snapshot: any): string[] {
  const signals = snapshot?.detected_signals;
  if (Array.isArray(signals)) return signals.filter((s) => typeof s === 'string');
  return [];
}

function extractRating(snapshot: any): number | null {
  const r =
    snapshot?.rating ??
    snapshot?.platforms?.google?.rating ??
    null;
  if (r == null || typeof r !== 'number') return null;
  // Numeric(2,1) — clamp to one decimal.
  return Math.round(r * 10) / 10;
}

function extractReviewCount(snapshot: any): number | null {
  const rc =
    snapshot?.review_count ??
    snapshot?.combined_review_metrics?.observable_total_reviews ??
    snapshot?.platforms?.google?.total_reviews ??
    null;
  if (rc == null || typeof rc !== 'number') return null;
  return Math.round(rc);
}

function normalizeStatusFilter(status?: ProspectStatus | ProspectStatus[]): ProspectStatus[] | undefined {
  if (!status) return undefined;
  if (Array.isArray(status)) return status.length ? status : undefined;
  return [status];
}

/**
 * Build a Prisma insensitive-equals filter for an optional string field.
 * Returns `{}` (spread no-op) when the value is null/undefined so Prisma
 * treats the field as "not filtered" rather than "must be null".
 */
function insensitiveEq(field: string, value: string | null | undefined): Record<string, any> {
  if (value == null) return {};
  return { [field]: { equals: value, mode: 'insensitive' as const } };
}

// Singleton export (mirrors MarketingHotProspectService.getInstance pattern).
const MarketingProspectQueueService = new MarketingProspectQueueServiceClass();
export default MarketingProspectQueueService;
