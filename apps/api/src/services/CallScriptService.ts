/**
 * CallScriptService — Cold-call script assembly + worksheet write-back
 *
 * Two responsibilities:
 * 1. assembleForCampaign — deterministic assembly of the five-stage
 *    cold-call script (Verify → Hook → Bridge → Ask → Close) with merge
 *    fields resolved server-side. Only Stage 2 (the Hook) varies per
 *    angle; stages 1/3/4/5 are code-defined constants.
 * 2. applyCallConfirmations — fill-and-confirm write-back of call-confirmed
 *    fields into the Outreach Intelligence worksheet. Never clobbers a
 *    conflicting non-null value; conflicts surface to the operator.
 *
 * Pattern: singleton extends BaseService
 * Design doc: docs/LocalBiz/marketing_ops_cold_call_channel_sprint_plan.md §5.2–§5.4
 */

import { BaseService } from './BaseService';
import { logger } from '../logger';
import { audit } from '../audit';
import type { RequestCtx } from '../context';
import { unifiedConfig } from '../config/unifiedConfig';
import { formatCampaignAddress } from '../lib/canonical-nap';
import { resolveScopedSeedAuditChain } from '../lib/seed-audit-chain';
import { NotFoundError, ValidationError } from '../middleware/errorHandler';
import MarketingCampaignService from './MarketingCampaignService';
import { resolveCampaignArchetype } from './OutreachOpenerService';
import CampaignTriageService from './CampaignTriageService';
import OutreachIntelligenceService, {
  resolveSalutation,
  foldSeedReconTouches,
  type SourceConfidence,
  type TeamSignalValue,
  type SourcedField,
  type TeamSignalField,
  type ReconPayload,
  type OutreachIntelligenceResult,
} from './OutreachIntelligenceService';
import MarketingDeliverableService from './MarketingDeliverableService';
import {
  HOOK_LIBRARY,
  HOOK_ANGLE_KEYS,
  getHook,
  isValidHookAngle,
  CALL_SCRIPT_VERIFY,
  CALL_SCRIPT_BRIDGE,
  CALL_SCRIPT_ASK,
  CALL_SCRIPT_ASK_DECLINE_FALLBACK,
  CALL_SCRIPT_CLOSE,
  CALL_SCRIPT_OBJECTIONS,
  WEBSITE_CALL_SCRIPT_OBJECTIONS,
  REPAIR_CALL_SCRIPT_OBJECTIONS,
  RECON_SCRIPT_OPEN,
  RECON_SCRIPT_AUTHORITY,
  RECON_SCRIPT_CLOSE,
  RECON_SCRIPT_OWNER_BRIDGE,
  RECON_AUTHORITY_BRANCHES,
  RECON_INTEL_ASKS,
  RECON_OBJECTIONS,
  type ReconIntelAsk,
  type HookAngle,
  type HookTemplate,
  type ObjectionRow,
} from './outreach-openers/hook-library';
import {
  getEmergingAngles,
  extractEmergingArchetype,
  extractGrowthReadiness,
  deriveChannelHint,
  type ChannelHint,
} from './outreach-openers/emerging-angle-map';
import type { ArchetypeCode } from './outreach-openers/archetype-selection';
import {
  buildOutreachLinkVars,
  resolveCampaignSeedId,
  resolveIntakeLinkVarsForCampaign,
} from './outreach-openers/outreach-link-vars';
import { computeSignalSeverity, severityRank, type SignalSeverity } from './outreach-openers/signal-magnitude';
import { signalPlatformDisplayName, type LeadPlatformSelection } from './intelligence/IntelligenceProfileService';
import type { BusinessAnalysisAuditData } from './outreach-openers/archetype-selection';
import type { DetectedSignal } from './triage/types';
import BusinessContextService from './deliverable/BusinessContextService';

// ─── Types ──────────────────────────────────────────────────────────────

export interface RankedPhoneHook {
  angle: HookAngle;
  label: string;
  archetypes: ArchetypeCode[];
  signals: string[];
  phone_hook: string;
  resolved_phone_hook: string;
  rank: number;
  matchedSignals: string[];
}

export interface CallContext {
  phone: string;
  owner_name: string | null;
  owner_name_confidence: SourceConfidence;
  team_signal: TeamSignalValue;
  gallery_short_url: string | null;
  channel_hint: ChannelHint;
  /**
   * Lead platform for the pitch (spec §2 — signal_weight × gap_severity
   * argmax): where this category's customers are AND the audit shows gaps.
   * Null when no weights resolve or nothing is weak. Read-only premise for
   * the operator — never recite the raw weight on the call.
   */
  platform_premise: {
    platform: string;
    display_name: string | null;
    signal_weight: number;
    gap_severity: number;
    scope: string | null;
    basis: string | null;
  } | null;
  /**
   * All gapped platforms ranked by signal_weight × gap_severity — the
   * priority order the hook ranking followed. Empty when unresolved.
   */
  platform_priorities: Array<{
    platform: string;
    display_name: string | null;
    score: number;
    signal_weight: number;
    gap_severity: number;
    scope: string | null;
    /** Measured basis behind the weight — the rationale the operator cites. */
    basis: string | null;
  }>;
  /**
   * The linked directory-presence seed resolved for link/QR variables
   * (resolveCampaignSeedId — primary link preferred). Surfaced so the
   * Openers surface can drive the seed-scoped preview-storefront action
   * (spec §4 campaign-side trigger, D-5). Null when no seed is linked.
   */
  linked_seed_id: string | null;
}

/**
 * One problem → solution pair from the audit `outreach_problems` contract
 * (Triage & Repair Outreach Problems spec §5) — the "Outreach Ammunition"
 * card copy. Analyst-authored verbatim lines surfaced on both call-script
 * payloads as operator reference only; never interpolated into stage text.
 */
export interface OutreachAmmunitionEntry {
  problem: string;
  regular: string;
  hook: string;
  solution: string;
  evidence: string;
  outreach_use: string;
}

export interface AssembledCallScript {
  /**
   * Script kind (spec §3.2 / OUTREACH_TOUCH_LADDER_SPEC §10) — the pitch
   * script is 'pitch'; 'recon' and 'visit' return their own payload shapes
   * (AssembledReconScript). Stamped so the debrief modal can infer which
   * intel block to render.
   */
  script_kind: 'pitch';
  stages: {
    verify: string;
    hook: { angle: HookAngle; label: string; line: string };
    bridge: string;
    ask: string;
    ask_decline_fallback: string;
    close: string;
  };
  hookOptions: RankedPhoneHook[];
  objections: ObjectionRow[];
  callContext: CallContext;
  /**
   * Measured 30-day shopper views on the linked seed's live listing — the
   * collateral fact the operator cites ("your listing already had N views
   * last month"). Null when the seed has no measured traffic.
   */
  listing_views_30d: number | null;
  /** Present when an anchorId was supplied — operator-selected verification thesis. */
  anchor: {
    id: string;
    anchor_type: string;
    title: string;
    verification_question: string;
    pain_question: string | null;
    recommended_transition: string | null;
    operator_thesis: string;
  } | null;
  /**
   * Verbatim outreach ammunition from the campaign's latest business_analysis
   * audit (outreach_problems contract). Empty when no audit carries it.
   */
  ammunition: OutreachAmmunitionEntry[];
  /**
   * The audit's `benefits` lines — the upside counterpart to ammunition.
   * Operator reference only: what to say when the owner asks what the work
   * gets them. Empty when no audit carries it.
   */
  benefits: string[];
  /**
   * The engagement brief's do_not_claim guardrails — prohibitions that
   * travel with the ammunition so claim-motion copy can't contradict the
   * spine. Empty when no brief/audit exists.
   */
  guardrails: string[];
}

/**
 * Seed-side verification call script (spec §13.3 seed path).
 *
 * A seed call is a verification call, not a cold-call sale — the stages are
 * verify → report hook → verification → pain probe → transition → claim ask
 * → close. The anchor supplies the verification question, pain probe, and
 * transition; without an anchor, generic verification defaults apply.
 */
export interface AssembledSeedCallScript {
  seed_id: string;
  stages: {
    verify: string;
    report_hook: string;
    verification: string;
    pain_probe: string | null;
    transition: string | null;
    claim_ask: string;
    close: string;
  };
  anchor: AssembledCallScript['anchor'];
  callContext: {
    phone: string | null;
    business_name: string | null;
    address: string | null;
    city: string | null;
    report_url: string;
    claim_url: string | null;
    claim_short_url: string | null;
    /** Tracked QR short URLs (§5.1) — null when the kit cannot resolve. */
    qr_url_walkin: string | null;
    qr_url_report_in_person: string | null;
    qr_url_report_text: string | null;
    /** Measured 30-day shopper views on this seed's live listing — the
     *  collateral fact cited in the report hook. Null when no traffic. */
    listing_views_30d: number | null;
    /** Prospect clicked "request the full audit" on the free report —
     *  the warmest claim signal; lead the pitch with their own request. */
    full_audit_requested: boolean;
  };
  /**
   * Verbatim outreach ammunition resolved through the seed's primary-linked
   * campaign → engagement brief spine (business_analysis fallback).
   * Empty for unlinked or unaudited seeds.
   */
  ammunition: OutreachAmmunitionEntry[];
  /**
   * The same audit's `benefits` lines — the upside counterpart to
   * ammunition. Empty for unlinked or unaudited seeds.
   */
  benefits: string[];
  /**
   * The linked campaign brief's do_not_claim guardrails — the claim-motion
   * copy on this script must not contradict them. Empty for unlinked or
   * unaudited seeds.
   */
  guardrails: string[];
}

export interface CallConfirmationInput {
  campaignId: string;
  callLogId: string;
  callDate: string; // YYYY-MM-DD
  contactedBy: string | null;
  ownerNameConfirmed: string | null;
  teamSignalConfirmed: TeamSignalValue | null;
  preferredChannelConfirmed: string | null;
  emailObtained: boolean | null;
  emailValue: string | null;
}

export interface CallConfirmationResult {
  writeTargetCampaignId: string;
  worksheetId: string | null;
  written: string[];
  conflicts: Array<{ field: string; existingValue: string; newValue: string }>;
  campaignEmailFilled: boolean;
}

// ─── Recon script (OUTREACH_TOUCH_LADDER_SPEC §3) ───────────────────────
//
// The recon call maps authority before the reveal is spent. Four stages:
// open → authority probe (branching) → intel asks (pick ≤3, gap-driven)
// → close. The owner-answers escalation bridge is the only branch allowed
// to pitch. script_kind distinguishes the payload for the debrief modal
// ('pitch' | 'recon' | 'visit').

export type ScriptKind = 'pitch' | 'recon' | 'visit';

export type ContactReachedRole = 'owner' | 'manager' | 'staffer' | 'answering_service' | 'none';
export type PhoneReachability = 'answered_live' | 'voicemail' | 'dead_air' | 'wrong_number' | 'disconnected';
export type GatekeeperRelationship = 'ally' | 'neutral' | 'blocker' | 'unknown';
export type ContactDigitalLiteracy = 'low' | 'moderate' | 'high' | 'unknown';

/** An intel ask annotated with the worksheet's current state — the panel
 *  renders "unknown — ask this" vs "obtained — skip" (§13.1). */
export interface ResolvedReconIntelAsk extends ReconIntelAsk {
  known: boolean;
  current_value: string | null;
}

export interface ReconCallContext {
  phone: string | null;
  business_name: string | null;
  owner_name: string | null;
  /** Derived — true once contact_reached_role === 'owner' or an owner
   *  contact hint is on file (§7). Latches; never regresses. */
  authority_reached: boolean;
  recon_completed_at: string | null;
  gallery_short_url: string | null;
  linked_seed_id: string | null;
}

export interface AssembledReconScript {
  script_kind: 'recon';
  stages: {
    open: string;
    authority_probe: string;
    /** The four answer-paths rendered inline on the card (§3.2). */
    authority_branches: typeof RECON_AUTHORITY_BRANCHES;
    intel_asks: ResolvedReconIntelAsk[];
    close: string;
    /** §3.3 — only permitted pitch branch, for "I'm the owner". */
    owner_bridge: string;
  };
  objections: ObjectionRow[];
  callContext: ReconCallContext;
}

export interface ReconConfirmationInput {
  campaignId: string;
  callLogId: string;
  callDate: string; // YYYY-MM-DD
  contactedBy: string | null;
  // Observation fields — latest observation wins, restamped (§7.2)
  contactReachedRole?: ContactReachedRole | null;
  phoneReachability?: PhoneReachability | null;
  ownerPresenceTiming?: string | null;
  canActAtFloor?: boolean | null;
  gatekeeperRelationship?: GatekeeperRelationship | null;
  contactDigitalLiteracy?: ContactDigitalLiteracy | null;
  // Identity fields — null-only fill, conflicts surfaced (§7.2)
  ownerContactHint?: string | null;
  gatekeeperName?: string | null;
}

export interface ReconConfirmationResult {
  writeTargetCampaignId: string;
  worksheetId: string | null;
  written: string[];
  conflicts: Array<{ field: string; existingValue: string; newValue: string }>;
  authorityReached: boolean;
}

// ─── Service ────────────────────────────────────────────────────────────

export class CallScriptService extends BaseService {
  private static instance: CallScriptService;

  private constructor() {
    super();
  }

  static getInstance(): CallScriptService {
    if (!CallScriptService.instance) {
      CallScriptService.instance = new CallScriptService();
    }
    return CallScriptService.instance;
  }

  // ─── Assembly ─────────────────────────────────────────────────────────

  /**
   * Assemble the five-stage cold-call script for a campaign.
   *
   * 1. Load campaign (404 if missing). Require campaign.phone (400
   *    phone_required otherwise).
   * 2. Resolve ranked hooks (archetype + signals — channel-agnostic ranking).
   * 3. Resolve phone merge fields.
   * 4. Read the worksheet for call context (who to ask for, team signal).
   * 5. Resolve the active gallery short URL for the SMS handoff.
   * 6. Return the assembled script with all ranked hook options.
   */
  async assembleForCampaign(
    campaignId: string,
    angle?: string,
    ctx?: RequestCtx,
    anchorId?: string,
  ): Promise<AssembledCallScript> {
    // 1. Load campaign
    const campaign = await MarketingCampaignService.getCampaign(campaignId, ctx);
    if (!campaign) {
      throw new NotFoundError(`Campaign ${campaignId} not found`);
    }
    if (!campaign.phone) {
      throw new ValidationError('phone_required');
    }

    // 2. Resolve ranked hooks
    const resolved = await resolveCampaignArchetype(campaignId, ctx);

    let detectedSignals: DetectedSignal[] = [];
    try {
      const triage = await CampaignTriageService.getTriageResult(campaignId, ctx);
      if (triage?.detectedSignals) {
        detectedSignals = triage.detectedSignals;
      }
    } catch {
      // No triage — rank by archetype affinity only
    }
    const signalCodes = new Set(detectedSignals.map((s) => s.code));

    // 3. Resolve phone merge fields
    const businessName = campaign.business_name ?? null;
    const city = campaign.city ?? null;
    // service_category is the operator-set field; category is the prospect-
    // discovery field. Fall back to category when service_category is null.
    const rawCategory = campaign.service_category ?? campaign.category ?? null;
    const category = rawCategory ? rawCategory.toLowerCase() : null;
    const address = this.formatAddress(campaign);
    const operatorName = await this.resolveOperatorName(campaign, ctx);

    // Tracked link + QR variables (§5.1) — report_url, claim_url,
    // claim_short_url, qr_url_* — resolved from the seed's claim/report kits.
    const seedId = await resolveCampaignSeedId(campaignId);
    const linkVars = {
      ...(await buildOutreachLinkVars(seedId)),
      ...(await resolveIntakeLinkVarsForCampaign(campaignId)),
    };

    const mergeContext: PhoneMergeContext = {
      business: businessName,
      address,
      category,
      city,
      operator_name: operatorName,
      claim_url: linkVars.claim_url ?? null,
      // Phone follow-up links record on the phone surface, not the generic
      // email-channel report_url default.
      report_url: linkVars.qr_url_report_phone ?? linkVars.report_url ?? null,
      claim_short_url: linkVars.claim_short_url ?? null,
      qr_url_mail: linkVars.qr_url_mail ?? null,
      qr_url_walkin: linkVars.qr_url_walkin ?? null,
      qr_url_claim_social: linkVars.qr_url_claim_social ?? null,
      qr_url_claim_email: linkVars.qr_url_claim_email ?? null,
      qr_url_report_phone: linkVars.qr_url_report_phone ?? null,
      qr_url_report_email: linkVars.qr_url_report_email ?? null,
      qr_url_report_social: linkVars.qr_url_report_social ?? null,
      qr_url_report_in_person: linkVars.qr_url_report_in_person ?? null,
      qr_url_report_text: linkVars.qr_url_report_text ?? null,
      seed_views_30d: linkVars.seed_views_30d ?? null,
      seed_traffic_line: linkVars.seed_traffic_line ?? null,
      full_audit_request_line: linkVars.full_audit_request_line ?? null,
      lead_platform: null,
    };

    // 4. Read worksheet for call context
    let ownerName: string | null = null;
    let ownerNameConfidence: SourceConfidence = 'unavailable';
    let teamSignal: TeamSignalValue = 'unknown';
    try {
      const worksheet = await OutreachIntelligenceService.getForCampaign(campaignId, ctx);
      if (worksheet) {
        ownerName = worksheet.owner_name ?? null;
        ownerNameConfidence = worksheet.owner_name_confidence ?? 'unavailable';
        teamSignal = worksheet.team_signal ?? 'unknown';
      }
    } catch {
      // Worksheet lookup failed — use defaults
    }

    // 5. Resolve gallery short URL
    const galleryShortUrl = await this.resolveGalleryShortUrl(campaignId, ctx);

    // 5b. Extract V3 emerging archetype + channel hint (best-effort)
    let emergingAngles: HookAngle[] = [];
    let channelHint: ChannelHint = null;
    let auditDataForSeverity: BusinessAnalysisAuditData | null = null;
    // Spine pack — the engagement brief's ranked pains + benefits +
    // guardrails, overlaid for this campaign's archetype lane. Resolved
    // once; ammunition/benefits/guardrails read it below (OQ7 migration —
    // audit outreach_problems remains the fallback when no spine resolves).
    const spinePack = await this.resolveSpinePack(campaignId, resolved.archetype);
    try {
      const auditResult = await BusinessContextService.getLatestAuditData(campaignId, ctx);
      if (auditResult) {
        auditDataForSeverity = auditResult.auditData;
        const emergingArchetype = extractEmergingArchetype(auditResult.auditData, businessName);
        if (emergingArchetype) {
          emergingAngles = getEmergingAngles(emergingArchetype);
        }
        const growthReadiness = extractGrowthReadiness(auditResult.auditData, businessName);
        channelHint = deriveChannelHint(
          growthReadiness,
          !!campaign.phone,
          !!campaign.email,
          !!campaign.website,
        );
      }
    } catch {
      // No audit data — rank without emerging boost
    }

    // 5c. Compute severity for each detected signal — same severity-weighted
    // ranking as HookSuggestionService. Prevents cosmetic NAP drift (3
    // signals) from outranking a crisis broken-website signal (1 signal).
    const signalSeverity = new Map<string, SignalSeverity>();
    for (const code of signalCodes) {
      signalSeverity.set(code, auditDataForSeverity
        ? computeSignalSeverity(code, auditDataForSeverity)
        : 'borderline');
    }

    // 5d. Platform-aware priority (CATEGORY_PLATFORM_SIGNAL_WEIGHT_SPEC §2) —
    //     rank platforms by signal_weight × gap_severity. Feeds the hook
    //     ranking boost below, the {{lead_platform}} merge var, and
    //     callContext.platform_premise so the operator knows where the
    //     category's customers are. Best-effort: unresolved → empty
    //     priorities → legacy ordering.
    let platformPriorities: LeadPlatformSelection[] = [];
    try {
      const { IntelligenceProfileService, rankPlatformPriorities } =
        await import('./intelligence/IntelligenceProfileService');
      const resolvedWeights = await IntelligenceProfileService.getInstance()
        .resolveSignalWeightsForCampaign(campaign as any, auditDataForSeverity, ctx);
      platformPriorities = rankPlatformPriorities(auditDataForSeverity, resolvedWeights);
    } catch {
      // Weight resolution is best-effort — hooks rank by severity alone.
    }
    const platformScores = new Map(platformPriorities.map((p) => [p.platform, p.score]));
    const leadPlatform = platformPriorities[0] ?? null;
    mergeContext.lead_platform = leadPlatform
      ? signalPlatformDisplayName(leadPlatform.platform)
      : null;

    // 6. Rank + resolve every hook (with emerging-archetype boost + severity weighting)
    const ranked = this.rankPhoneHooks(resolved.archetype, signalCodes, mergeContext, emergingAngles, signalSeverity, platformScores);

    // 7. Select the hook for Stage 2
    const selectedAngle: HookAngle = (angle && isValidHookAngle(angle))
      ? (angle as HookAngle)
      : ranked[0]?.angle ?? 'gbp_verification';
    const selectedHook = getHook(selectedAngle);
    const selectedRanked = ranked.find((h) => h.angle === selectedAngle);

    const hookLine = selectedRanked?.resolved_phone_hook
      ?? this.resolveMerge(selectedHook?.phone_hook ?? '', mergeContext);

    // 8. Assemble the fixed stages
    const verifyStage = this.resolveMerge(CALL_SCRIPT_VERIFY, mergeContext);
    const bridgeStage = this.resolveMerge(CALL_SCRIPT_BRIDGE, mergeContext);
    const askStage = this.resolveMerge(CALL_SCRIPT_ASK, mergeContext);
    const closeStage = this.resolveMerge(CALL_SCRIPT_CLOSE, mergeContext);

    // 9. Load optional anchor — affects the verification question and
    // recommended transition without changing the detected archetype.
    let anchorBlock: AssembledCallScript['anchor'] = null;
    if (anchorId) {
      try {
        const { default: anchorService } = await import(
          './intelligence/ManualOutreachAnchorService.js'
        );
        const anchor = await anchorService.getAnchor(anchorId, ctx);
        if (anchor && anchor.status !== 'retired') {
          anchorBlock = {
            id: anchor.id,
            anchor_type: anchor.anchor_type,
            title: anchor.title,
            verification_question: anchor.verification_question,
            pain_question: anchor.pain_question,
            recommended_transition: anchor.recommended_transition,
            operator_thesis: anchor.operator_thesis,
          };
        }
      } catch {
        // Anchor lookup failed — proceed without it
      }
    }

    return {
      script_kind: 'pitch',
      stages: {
        verify: verifyStage,
        hook: {
          angle: selectedAngle,
          label: selectedHook?.label ?? selectedAngle,
          line: hookLine,
        },
        bridge: bridgeStage,
        ask: askStage,
        ask_decline_fallback: CALL_SCRIPT_ASK_DECLINE_FALLBACK,
        close: closeStage,
      },
      hookOptions: ranked,
      objections: this.objectionsForArchetype(resolved.archetype),
      callContext: {
        phone: campaign.phone,
        owner_name: ownerName,
        owner_name_confidence: ownerNameConfidence,
        team_signal: teamSignal,
        gallery_short_url: galleryShortUrl,
        channel_hint: channelHint,
        platform_premise: leadPlatform
          ? {
              platform: leadPlatform.platform,
              display_name: signalPlatformDisplayName(leadPlatform.platform),
              signal_weight: leadPlatform.signalWeight,
              gap_severity: leadPlatform.gapSeverity,
              scope: leadPlatform.scope,
              basis: leadPlatform.basis,
            }
          : null,
        platform_priorities: platformPriorities.map((p) => ({
          platform: p.platform,
          display_name: signalPlatformDisplayName(p.platform),
          score: p.score,
          signal_weight: p.signalWeight,
          gap_severity: p.gapSeverity,
          scope: p.scope,
          basis: p.basis,
        })),
        linked_seed_id: seedId,
      },
      // Outreach ammunition — spine-first (the engagement brief's ranked
      // pains + guardrails, overlaid for this campaign's archetype lane);
      // audit outreach_problems is the fallback when no spine resolves.
      ammunition: spinePack?.ammunition.length
        ? spinePack.ammunition
        : this.extractAmmunition(auditDataForSeverity),
      benefits: spinePack?.benefits.length
        ? spinePack.benefits
        : this.extractBenefits(auditDataForSeverity),
      guardrails: spinePack?.guardrails ?? [],
      listing_views_30d: linkVars.seed_views_30d
        ? parseInt(linkVars.seed_views_30d, 10)
        : null,
      anchor: anchorBlock,
    };
  }

  // ─── Seed-side assembly (spec §13.3) ──────────────────────────────────

  /**
   * Assemble a verification call script for a directory presence seed.
   *
   * Unlike assembleForCampaign, this does not require a campaign worksheet
   * or detected archetype — the script is driven by the seed's resolved
   * identity (listing + seed row) plus the selected outreach anchor.
   *
   * When anchorId is provided, the anchor's verification_question,
   * pain_question, and recommended_transition drive the middle stages.
   * The anchor does not change any detected archetype (§11.4 rule 3).
   */
  async assembleForSeed(
    seedId: string,
    anchorId?: string,
    ctx?: RequestCtx,
  ): Promise<AssembledSeedCallScript> {
    // 1. Load seed + listing identity
    const rows = await this.prisma.$queryRaw<any[]>`
      SELECT
        dps.id,
        dps.city AS seed_city,
        dps.state AS seed_state,
        dps.category AS seed_category,
        dl.business_name,
        dl.address,
        dl.city AS listing_city,
        dl.state AS listing_state,
        dl.zip_code,
        dl.phone,
        dl.website
      FROM directory_presence_seeds dps
      LEFT JOIN directory_listings_list dl ON dl.id = dps.listing_id
      WHERE dps.id = ${seedId}
      LIMIT 1
    `;
    const seed = rows[0];
    if (!seed) {
      throw new NotFoundError(`Seed ${seedId} not found`);
    }

    // 2. Resolve claim token → claim URL + tracked short URL
    let claimUrl: string | null = null;
    let claimShortUrl: string | null = null;
    try {
      const tokens = await this.prisma.$queryRaw<any[]>`
        SELECT token, short_code FROM directory_claim_tokens
        WHERE seed_id = ${seedId}
          AND consumed_at IS NULL
          AND (expires_at IS NULL OR expires_at > now())
        ORDER BY created_at DESC
        LIMIT 1
      `;
      const baseUrl = unifiedConfig.frontendUrl || unifiedConfig.webUrl || '';
      if (tokens[0]?.token) {
        claimUrl = `${baseUrl}/place/claim/${tokens[0].token}`;
      }
      if (tokens[0]?.short_code) {
        // Channel-neutral compact claim link — a phone-context handoff is
        // neither the mail (/q/) nor email (/qe/) surface.
        claimShortUrl = `${baseUrl}/c/${tokens[0].short_code}`;
      }
    } catch {
      // Claim URL is best-effort — the script still works without it
    }

    const baseUrl = unifiedConfig.frontendUrl || unifiedConfig.webUrl || '';
    const reportUrl = `${baseUrl}/seed-report/${seedId}`;

    // 3. Build merge context
    const business = seed.business_name ?? null;
    const city = seed.seed_city ?? seed.listing_city ?? null;
    const state = seed.seed_state ?? seed.listing_state ?? null;
    const addressParts = [seed.address, city, state].filter(Boolean);
    const address = addressParts.length > 0 ? addressParts.join(', ') : null;
    const category = seed.seed_category ?? null;
    const operatorName = await this.resolveOperatorNameFromCtx(ctx);

    // Tracked link + QR variables (§5.1). Explicit report_url/claim_url keep
    // their seed-side precedence (short claim URL preferred for verbal
    // handoff); the qr_url_* keys come from the shared resolver.
    // Seed-scoped assembly (no campaign in context) — intake link vars are
    // campaign-scoped, so only the seed-side resolver applies here.
    const linkVars = await buildOutreachLinkVars(seedId);
    const merge: Record<string, string | null> = {
      ...linkVars,
      business,
      address,
      category,
      city,
      operator_name: operatorName,
      // Phone follow-up links record on the phone surface; falls back to
      // the canonical preview URL when the report kit can't resolve.
      report_url: linkVars.qr_url_report_phone ?? reportUrl,
      claim_url: claimShortUrl ?? claimUrl,
    };
    const mergeText = (t: string) =>
      t.replace(/\{\{(\w+)\}\}/g, (m, k) => merge[k] ?? m);

    // 4. Load optional anchor
    let anchorBlock: AssembledSeedCallScript['anchor'] = null;
    if (anchorId) {
      try {
        const { default: anchorService } = await import(
          './intelligence/ManualOutreachAnchorService.js'
        );
        const anchor = await anchorService.getAnchor(anchorId, ctx);
        if (anchor && anchor.status !== 'retired') {
          anchorBlock = {
            id: anchor.id,
            anchor_type: anchor.anchor_type,
            title: anchor.title,
            verification_question: anchor.verification_question,
            pain_question: anchor.pain_question,
            recommended_transition: anchor.recommended_transition,
            operator_thesis: anchor.operator_thesis,
          };
        }
      } catch {
        // Anchor lookup failed — proceed with generic verification
      }
    }

    // 4b. Outreach ammunition (best-effort) — resolve the seed's linked
    //     campaigns' ENGAGEMENT BRIEF SPINE first (ranked pains +
    //     do_not_claim guardrails; the claim-motion copy inherits the
    //     prohibitions the audit-only read never carried). Falls back
    //     to the audit's outreach_problems when no spine resolves.
    //     Every linked campaign is in scope, walked business-scope first
    //     — the audit-priority policy: the promoted business campaign
    //     (any link role) is where the brief/audit land, the scan is the
    //     active fallback. Unlinked or unaudited seeds get an empty list.
    let ammunition: OutreachAmmunitionEntry[] = [];
    let benefits: string[] = [];
    let guardrails: string[] = [];
    try {
      const auditChain = await resolveScopedSeedAuditChain(seedId, this.prisma);
      const prioritySet = new Set(auditChain.priorityCampaignIds);
      const orderedCampaignIds = [
        ...auditChain.priorityCampaignIds,
        ...auditChain.linkedCampaignIds.filter((id) => !prioritySet.has(id)),
      ];
      for (const campaignId of orderedCampaignIds) {
        const pack = await this.resolveSpinePack(campaignId, null);
        if (pack) {
          ammunition = pack.ammunition;
          benefits = pack.benefits;
          guardrails = pack.guardrails;
          // Legacy v1 briefs lack projection fields the fold can't
          // backfill (e.g. benefits) — fill empty lanes from the audit.
          if (!ammunition.length || !benefits.length) {
            const auditResult = await BusinessContextService.getLatestAuditData(campaignId, ctx);
            if (!ammunition.length) ammunition = this.extractAmmunition(auditResult?.auditData);
            if (!benefits.length) benefits = this.extractBenefits(auditResult?.auditData);
          }
          break;
        }
        // No spine on this campaign — capture the first audit payload
        // that carries content as the fallback, but keep walking: a
        // later sibling may still hold a spine pack, which wins.
        if (!ammunition.length && !benefits.length) {
          const auditResult = await BusinessContextService.getLatestAuditData(campaignId, ctx);
          ammunition = this.extractAmmunition(auditResult?.auditData);
          benefits = this.extractBenefits(auditResult?.auditData);
        }
      }
    } catch {
      // No linked campaign / audit lookup failed — ammunition stays empty
    }

    // 5. Assemble stages — verification-call structure (not the five-stage
    //    cold-call arc). Defaults are tone-safe per §6.10: no alarmism, no
    //    unsupported claims, absence framed as "not found during discovery".
    const verify = mergeText(
      'Hi, may I speak with the owner or manager of {{business}}? ' +
      'My name is {{operator_name}} — I\'m calling on behalf of the local business directory.',
    );

    const listingViews30d = linkVars.seed_views_30d
      ? parseInt(linkVars.seed_views_30d, 10)
      : null;
    const trafficClause = listingViews30d
      ? ` It's already live — shoppers have viewed it ${listingViews30d.toLocaleString()} time${listingViews30d === 1 ? '' : 's'} in the last 30 days.`
      : '';
    const reportHook = mergeText(
      'We came across {{business}} while reviewing {{category}} businesses in {{city}}, ' +
      'and we put together a free snapshot of how the business appears across public ' +
      'sources. Before I send it over, I\'d like to verify a couple of details with you — ' +
      'it takes about a minute.',
    ) + trafficClause;

    const verification = anchorBlock
      ? mergeText(anchorBlock.verification_question)
      : mergeText(
          'I have {{business}} listed at {{address}} — is that still correct? ' +
          'And is this the best phone number for the business?',
        );

    const painProbe = anchorBlock?.pain_question
      ? mergeText(anchorBlock.pain_question)
      : null;

    const transition = anchorBlock?.recommended_transition
      ? mergeText(anchorBlock.recommended_transition)
      : null;

    // Profile-website pitch angle — when the seed's evidence shows the
    // merchant's GBP/Facebook/Instagram website field missing, broken, or
    // hijacked, the ask adds the spoken variant: "your free listing URL IS
    // the website you can paste into that field".
    const websitePitchSpoken = linkVars.profile_website_pitch_spoken ?? null;
    const claimAsk =
      mergeText(
        'The snapshot is free — it\'s at {{report_url}}. If anything looks off, you can ' +
        'claim the listing and correct it yourself at {{claim_url}} — it takes about two minutes, ' +
        'and claiming lets you pick your own web address and puts up to 5 of your products ' +
        'on the map where shoppers browse what\'s in stock.',
      ) + (websitePitchSpoken ? ` ${websitePitchSpoken}` : '');

    const close = mergeText(
      'Thanks for confirming — I\'ll make sure the record reflects what you told me. ' +
      'I can text or email you the report link so you can review it when it\'s convenient — ' +
      'or leave a card with a code you can scan on the go.',
    );

    return {
      seed_id: seedId,
      stages: {
        verify,
        report_hook: reportHook,
        verification,
        pain_probe: painProbe,
        transition,
        claim_ask: claimAsk,
        close,
      },
      anchor: anchorBlock,
      callContext: {
        phone: seed.phone ?? null,
        business_name: business,
        address,
        city,
        report_url: reportUrl,
        claim_url: claimUrl,
        claim_short_url: claimShortUrl,
        qr_url_walkin: linkVars.qr_url_walkin ?? null,
        qr_url_report_in_person: linkVars.qr_url_report_in_person ?? null,
        listing_views_30d: listingViews30d,
        qr_url_report_text: linkVars.qr_url_report_text ?? null,
        // Prospect hand-raise: they clicked "request the full audit" on
        // the free report — the pitch leads with the request they made.
        full_audit_requested: linkVars.full_audit_requested === 'true',
      },
      ammunition,
      benefits,
      guardrails,
    };
  }

  // ─── Recon assembly (OUTREACH_TOUCH_LADDER_SPEC §3) ───────────────────

  /**
   * Assemble the four-stage recon call script for a campaign.
   *
   * Carries no finding — the reveal is a resource spent only on authority.
   * Intel asks are gap-driven: each ask is labeled with the worksheet's
   * current state so "pick ≤3" becomes "fill what's unknown" (§3.2/§13.1).
   *
   * Requires campaign.phone — a recon call without a reachable number
   * is itself the finding (phone_reachability: dead, §7.4).
   */
  async assembleReconForCampaign(
    campaignId: string,
    ctx?: RequestCtx,
  ): Promise<AssembledReconScript> {
    const campaign = await MarketingCampaignService.getCampaign(campaignId, ctx);
    if (!campaign) {
      throw new NotFoundError(`Campaign ${campaignId} not found`);
    }
    if (!campaign.phone) {
      throw new ValidationError('phone_required');
    }

    const operatorName = await this.resolveOperatorName(campaign, ctx);
    const merge: Record<string, string | null> = {
      business: campaign.business_name ?? null,
      address: this.formatAddress(campaign),
      category: (campaign.service_category ?? campaign.category ?? null)?.toLowerCase() ?? null,
      city: campaign.city ?? null,
      operator_name: operatorName,
    };
    const mergeText = (t: string) =>
      t.replace(/\{\{(\w+)\}\}/g, (m, k) => merge[k] ?? m);

    // Worksheet recon state drives the intel-ask gap labels + derived badge.
    let worksheet: OutreachIntelligenceResult | null = null;
    try {
      worksheet = await OutreachIntelligenceService.getForCampaign(campaignId, ctx);
    } catch {
      // Worksheet lookup failed — all asks render as unknown
    }
    const recon = worksheet?.payload?.recon;
    const intelAsks = this.resolveIntelAsks(recon, worksheet);

    const seedId = await resolveCampaignSeedId(campaignId);
    const galleryShortUrl = await this.resolveGalleryShortUrl(campaignId, ctx);

    return {
      script_kind: 'recon',
      stages: {
        open: mergeText(RECON_SCRIPT_OPEN),
        authority_probe: mergeText(RECON_SCRIPT_AUTHORITY),
        authority_branches: RECON_AUTHORITY_BRANCHES,
        intel_asks: intelAsks,
        close: mergeText(RECON_SCRIPT_CLOSE),
        owner_bridge: mergeText(RECON_SCRIPT_OWNER_BRIDGE),
      },
      objections: RECON_OBJECTIONS,
      callContext: {
        phone: campaign.phone,
        business_name: campaign.business_name ?? null,
        owner_name: worksheet?.owner_name ?? null,
        authority_reached: recon?.authority_reached === true,
        recon_completed_at: recon?.recon_completed_at ?? null,
        gallery_short_url: galleryShortUrl,
        linked_seed_id: seedId,
      },
    };
  }

  /**
   * Seed-scoped recon (§7.5) — pre-campaign prospects have no worksheet;
   * gap state comes from the seed's touch metadata (`recon_*` keys written
   * by the log-touch path, latest non-null observation per field).
   */
  async assembleReconForSeed(
    seedId: string,
    ctx?: RequestCtx,
  ): Promise<AssembledReconScript> {
    const rows = await this.prisma.$queryRaw<any[]>`
      SELECT
        dl.business_name,
        dl.address,
        dl.city,
        dl.state,
        dl.phone
      FROM directory_presence_seeds dps
      LEFT JOIN directory_listings_list dl ON dl.id = dps.listing_id
      WHERE dps.id = ${seedId}
      LIMIT 1
    `;
    const seed = rows[0];
    if (!seed) {
      throw new NotFoundError(`Seed ${seedId} not found`);
    }

    const operatorName = await this.resolveOperatorNameFromCtx(ctx);
    const merge: Record<string, string | null> = {
      business: seed.business_name ?? null,
      address: [seed.address, seed.city, seed.state].filter(Boolean).join(', ') || null,
      category: null,
      city: seed.city ?? null,
      operator_name: operatorName,
    };
    const mergeText = (t: string) =>
      t.replace(/\{\{(\w+)\}\}/g, (m, k) => merge[k] ?? m);

    // Latest recon_* observations from touch metadata — same gap labels as
    // the campaign path, sourced pre-worksheet (§7.5).
    const seedRecon = await this.latestReconFromSeedTouches(seedId);
    const intelAsks = this.resolveIntelAsks(seedRecon, null);

    return {
      script_kind: 'recon',
      stages: {
        open: mergeText(RECON_SCRIPT_OPEN),
        authority_probe: mergeText(RECON_SCRIPT_AUTHORITY),
        authority_branches: RECON_AUTHORITY_BRANCHES,
        intel_asks: intelAsks,
        close: mergeText(RECON_SCRIPT_CLOSE),
        owner_bridge: mergeText(RECON_SCRIPT_OWNER_BRIDGE),
      },
      objections: RECON_OBJECTIONS,
      callContext: {
        phone: seed.phone ?? null,
        business_name: seed.business_name ?? null,
        owner_name: null,
        authority_reached: seedRecon?.authority_reached === true,
        recon_completed_at: seedRecon?.recon_completed_at ?? null,
        gallery_short_url: null,
        linked_seed_id: seedId,
      },
    };
  }

  /**
   * Annotate each intel ask with the prospect's current state. `recon` is
   * the worksheet payload's recon block (or the seed-touch aggregation —
   * same shape); worksheet-level fields (preferred channel, team signal)
   * fall back to the denormalized worksheet columns when supplied.
   */
  private resolveIntelAsks(
    recon: ReconPayload | null | undefined,
    worksheet: OutreachIntelligenceResult | null,
  ): ResolvedReconIntelAsk[] {
    const state = (fills: ReconIntelAsk['fills']): { known: boolean; current_value: string | null } => {
      switch (fills) {
        case 'owner_presence_timing':
          return { known: !!recon?.owner_presence_timing?.value, current_value: recon?.owner_presence_timing?.value ?? null };
        case 'owner_contact_hint':
          return { known: !!recon?.owner_contact_hint?.value, current_value: recon?.owner_contact_hint?.value ?? null };
        case 'can_act_at_floor':
          return { known: !!recon?.can_act_at_floor?.value, current_value: recon?.can_act_at_floor?.value ?? null };
        case 'preferred_contact_channel': {
          const v = worksheet?.preferred_contact_channel ?? recon?.preferred_contact_channel?.value ?? null;
          return { known: !!v, current_value: v };
        }
        case 'team_signal': {
          const v = worksheet?.team_signal && worksheet.team_signal !== 'unknown' ? worksheet.team_signal : null;
          return { known: !!v, current_value: v };
        }
      }
    };
    return RECON_INTEL_ASKS.map((ask) => ({ ...ask, ...state(ask.fills) }));
  }

  /**
   * Aggregate the latest `metadata.recon_*` observations across a seed's
   * touch history into the worksheet-recon shape (§7.5). The fold itself
   * lives in OutreachIntelligenceService (the worksheet's owner) — ONE
   * key list shared with the upsert-time seed→worksheet fold.
   */
  private async latestReconFromSeedTouches(seedId: string): Promise<ReconPayload | null> {
    const touches = await this.prisma.$queryRaw<any[]>`
      SELECT metadata, occurred_at
      FROM directory_seed_outreach_touches
      WHERE seed_id = ${seedId}
        AND metadata IS NOT NULL
        AND metadata ?| array[
          'recon_contact_reached_role', 'recon_phone_reachability',
          'recon_owner_presence_timing', 'recon_can_act_at_floor',
          'recon_owner_contact_hint', 'recon_gatekeeper_relationship',
          'recon_gatekeeper_name', 'recon_contact_digital_literacy'
        ]
      ORDER BY occurred_at DESC
      LIMIT 50
    `;
    return foldSeedReconTouches(touches);
  }

  /**
   * Recon confirmation write-back (§7.1/§7.2) — recon_* call_details land
   * on the worksheet's `payload.recon` block (the payload is the worksheet's
   * source of truth; no denormalized columns):
   *
   * - Identity fields (owner_contact_hint, gatekeeper_name): null-only
   *   fill, differing non-null existing value → conflict surfaced.
   * - Observation fields (role, reachability, timing, can-act, gatekeeper
   *   relationship, literacy): latest observation wins, restamped — they
   *   describe current-state reality, not identity facts.
   * - Derived: authority_reached latches true on owner contact /
   *   contact hint; recon_completed_at set on first recon write-back.
   */
  async applyReconConfirmations(
    input: ReconConfirmationInput,
    ctx?: RequestCtx,
  ): Promise<ReconConfirmationResult> {
    const writeTargetCampaignId = await this.resolveWriteTarget(input.campaignId, ctx);
    const existing = await this.prisma.mkt_outreach_intelligence.findUnique({
      where: { campaign_id: writeTargetCampaignId },
    });

    const sourceString = input.contactedBy
      ? `${input.contactedBy} — recon ${input.callDate}`
      : `Recon ${input.callDate}`;
    const written: string[] = [];
    const conflicts: Array<{ field: string; existingValue: string; newValue: string }> = [];

    const recon: ReconPayload = { ...((existing?.payload as any)?.recon ?? {}) };
    const sourced = (value: string): SourcedField => ({
      value,
      source: sourceString,
      source_confidence: 'confirmed',
    });

    // Identity fields — null-only fill, conflicts surfaced
    const identityFill = (
      key: 'owner_contact_hint' | 'gatekeeper_name',
      raw: string | null | undefined,
    ) => {
      const value = raw?.trim();
      if (!value) return;
      const existingValue = (recon[key] as SourcedField | undefined)?.value ?? null;
      if (!existingValue) {
        (recon as any)[key] = sourced(value);
        written.push(key);
      } else if (existingValue !== value) {
        conflicts.push({ field: key, existingValue, newValue: value });
      }
    };
    identityFill('owner_contact_hint', input.ownerContactHint);
    identityFill('gatekeeper_name', input.gatekeeperName);

    // Observation fields — latest observation wins with a fresh stamp
    const observe = (
      key: 'contact_reached_role' | 'phone_reachability' | 'owner_presence_timing'
        | 'can_act_at_floor' | 'gatekeeper_relationship' | 'contact_digital_literacy',
      raw: string | boolean | null | undefined,
    ) => {
      if (raw === undefined || raw === null || raw === '') return;
      const value = typeof raw === 'boolean' ? String(raw) : String(raw).trim();
      if (!value) return;
      if ((recon[key] as SourcedField | undefined)?.value === value) return; // idempotent
      (recon as any)[key] = sourced(value);
      written.push(key);
    };
    observe('contact_reached_role', input.contactReachedRole);
    observe('phone_reachability', input.phoneReachability);
    observe('owner_presence_timing', input.ownerPresenceTiming);
    observe('can_act_at_floor', input.canActAtFloor);
    observe('gatekeeper_relationship', input.gatekeeperRelationship);
    observe('contact_digital_literacy', input.contactDigitalLiteracy);

    // Derived fields (§7): authority latches; completion stamps once
    if (recon.contact_reached_role?.value === 'owner' || recon.owner_contact_hint?.value) {
      recon.authority_reached = true;
    }
    if (written.length > 0 && !recon.recon_completed_at) {
      recon.recon_completed_at = new Date().toISOString();
    }

    // Persist — merge recon into the worksheet payload
    let worksheetId: string | null = null;
    if (existing) {
      const payload = { ...(existing.payload as any), recon };
      await this.prisma.mkt_outreach_intelligence.update({
        where: { campaign_id: writeTargetCampaignId },
        data: { payload: payload as any, updated_at: new Date() },
      });
      worksheetId = existing.id;
    } else {
      const campaign = await this.prisma.mkt_campaigns_list.findUnique({
        where: { id: writeTargetCampaignId },
        select: { business_name: true },
      });
      const id = await this.generateId();
      const created = await this.prisma.mkt_outreach_intelligence.create({
        data: {
          id,
          campaign_id: writeTargetCampaignId,
          owner_name: null,
          business_email: null,
          team_signal: 'unknown',
          preferred_contact_channel: null,
          recommended_salutation: campaign?.business_name
            ? resolveSalutation({ owner_name: { value: null, source: null, source_confidence: 'unavailable' } }, campaign.business_name)
            : 'Hi there,',
          prepared_by: input.contactedBy ?? 'recon',
          research_date: new Date(`${input.callDate}T00:00:00.000Z`),
          payload: {
            business_name: campaign?.business_name ?? '',
            address: null,
            linked_audit_reference: null,
            prepared_by: input.contactedBy ?? 'recon',
            research_date: input.callDate,
            researcher_notes: `Created from ${sourceString}`,
            recon,
          } as any,
        },
      });
      worksheetId = created.id;
    }

    try {
      await audit({
        actor: ctx?.userId ?? null,
        actorType: 'user',
        action: 'update',
        payload: {
          entity_type: 'other',
          id: writeTargetCampaignId,
          campaign_id: writeTargetCampaignId,
          call_log_id: input.callLogId,
          call_date: input.callDate,
          script_kind: 'recon',
          written,
          conflicts: conflicts.map((c) => c.field),
          authority_reached: recon.authority_reached === true,
          worksheet_id: worksheetId,
        },
      });
    } catch (e) {
      // audit failures must not block
    }

    logger.info('Recon confirmations applied', ctx, {
      campaignId: writeTargetCampaignId,
      callLogId: input.callLogId,
      written,
      conflicts: conflicts.length,
      authorityReached: recon.authority_reached === true,
    });

    return {
      writeTargetCampaignId,
      worksheetId,
      written,
      conflicts,
      authorityReached: recon.authority_reached === true,
    };
  }

  /**
   * Resolve the engagement-brief spine for a campaign and project it into
   * the ammunition/benefits/guardrails the script surfaces need. Applies
   * the archetype overlay when a lane is known (sibling campaigns rank the
   * shared spine differently — D3). Returns null when no persisted brief
   * and no business_analysis audit exist — callers keep their Pass-1
   * fallback in that case (dual-emit migration posture).
   */
  private async resolveSpinePack(
    campaignId: string,
    archetype: string | null,
  ): Promise<{
    ammunition: OutreachAmmunitionEntry[];
    benefits: string[];
    guardrails: string[];
  } | null> {
    try {
      const { loadBriefSpine, applyArchetypeOverlay, spineToAmmunition, spineBenefits, spineGuardrails } =
        await import('./engagement-brief/brief-spine');
      const pack = await loadBriefSpine(this.prisma, campaignId);
      if (!pack) return null;
      const spine = archetype ? applyArchetypeOverlay(pack.spine, archetype) : pack.spine;
      return {
        ammunition: spineToAmmunition(spine),
        benefits: spineBenefits(spine),
        guardrails: spineGuardrails(spine),
      };
    } catch {
      return null;
    }
  }

  /**
   * Extract the outreach_problems contract from a business_analysis audit
   * payload — the analyst-authored problem → hook → fix pairs rendered as
   * "Outreach Ammunition" on the audit card. audit_data is analyst JSON, so
   * only well-formed entries survive. Returns [] when absent.
   */
  private extractAmmunition(auditData: any): OutreachAmmunitionEntry[] {
    const raw = auditData?.outreach_problems;
    if (!Array.isArray(raw)) return [];
    const asString = (v: unknown): string => (typeof v === 'string' ? v : '');
    return raw
      .filter((p) => p && typeof p === 'object' && typeof p.problem === 'string' && p.problem.trim())
      .map((p) => ({
        problem: p.problem,
        regular: asString(p.regular),
        hook: asString(p.hook),
        solution: asString(p.solution),
        evidence: asString(p.evidence),
        outreach_use: asString(p.outreach_use),
      }));
  }

  /**
   * Extract the `benefits` lines from a business_analysis audit payload —
   * the upside counterpart to extractAmmunition. Returns [] when absent.
   */
  private extractBenefits(auditData: any): string[] {
    const raw = auditData?.benefits;
    if (!Array.isArray(raw)) return [];
    return raw.filter((b): b is string => typeof b === 'string' && !!b.trim());
  }

  /**
   * Resolve the operator display name from the request context — looks up
   * the calling user's display name. Falls back to a neutral label.
   */
  private async resolveOperatorNameFromCtx(ctx?: RequestCtx): Promise<string> {
    const userId = ctx?.userId;
    if (userId && typeof userId === 'string') {
      try {
        const user = await this.prisma.users.findUnique({
          where: { id: userId },
          select: { first_name: true, last_name: true, email: true },
        });
        if (user) {
          const displayName = [user.first_name, user.last_name].filter(Boolean).join(' ').trim();
          if (displayName) return displayName;
          if (user.email) return user.email.split('@')[0];
        }
      } catch {
        // Fall through to default
      }
    }
    return 'the directory team';
  }

  // ─── Worksheet write-back ─────────────────────────────────────────────

  /**
   * Apply call-confirmed fields to the Outreach Intelligence worksheet.
   *
   * Fill-and-confirm semantics:
   * - Field empty/unavailable + call confirmed a value → write value,
   *   source: "Phone call YYYY-MM-DD", source_confidence: 'confirmed'.
   * - Field already confirmed with the same value → no-op (idempotent).
   * - Field holds a different non-null value → conflict (returned, not
   *   overwritten).
   * - No worksheet row → create one with the confirmed fields.
   * - email_obtained + email_value also fills campaigns.email null-only.
   *
   * Write target: the campaign itself, unless it's a non-primary sibling
   * — then the primary sibling's campaign id (never hits the 409 path).
   */
  async applyCallConfirmations(
    input: CallConfirmationInput,
    ctx?: RequestCtx,
  ): Promise<CallConfirmationResult> {
    // 1. Resolve write target (primary sibling if non-primary)
    const writeTargetCampaignId = await this.resolveWriteTarget(input.campaignId, ctx);

    // 2. Load the target worksheet
    const existing = await this.prisma.mkt_outreach_intelligence.findUnique({
      where: { campaign_id: writeTargetCampaignId },
    });

    const sourceString = `Phone call ${input.callDate}`;
    const written: string[] = [];
    const conflicts: Array<{ field: string; existingValue: string; newValue: string }> = [];

    // 3. Build the update payload (fill-and-confirm).
    //
    // Provenance lives in the `payload` JSONB's SourcedField records — the
    // worksheet's source of truth (migration 188 denormalizes only the
    // merge/query columns). The `_source` siblings of the denormalized
    // columns were never created, so sources are written here, not as
    // top-level columns.
    const updateData: any = {};
    const payloadUpdates: Record<string, SourcedField | TeamSignalField | undefined> = {};
    const createData: any = {
      id: await this.generateId(),
      campaign_id: writeTargetCampaignId,
      prepared_by: input.contactedBy ?? 'phone_call',
      research_date: input.callDate,
      payload: {
        business_name: '',
        address: null,
        linked_audit_reference: null,
        prepared_by: input.contactedBy ?? 'phone_call',
        research_date: input.callDate,
        owner_name: null,
        business_email: null,
        team_signal: null,
        preferred_contact_channel: null,
        recommended_salutation: '',
        researcher_notes: `Created from ${sourceString}`,
      },
    };

    // Owner name
    if (input.ownerNameConfirmed && input.ownerNameConfirmed.trim()) {
      const existingValue = existing?.owner_name ?? null;
      const existingConfidence = existing?.owner_name_confidence ?? 'unavailable';
      if (!existingValue || existingConfidence === 'unavailable') {
        updateData.owner_name = input.ownerNameConfirmed.trim();
        updateData.owner_name_confidence = 'confirmed';
        createData.owner_name = input.ownerNameConfirmed.trim();
        createData.owner_name_confidence = 'confirmed';
        payloadUpdates.owner_name = {
          value: input.ownerNameConfirmed.trim(),
          source: sourceString,
          source_confidence: 'confirmed',
        };
        written.push('owner_name');
      } else if (existingValue === input.ownerNameConfirmed.trim()) {
        // Idempotent — same value, no-op
      } else {
        conflicts.push({
          field: 'owner_name',
          existingValue,
          newValue: input.ownerNameConfirmed.trim(),
        });
      }
    }

    // Team signal
    if (input.teamSignalConfirmed && input.teamSignalConfirmed !== 'unknown') {
      const existingValue = existing?.team_signal ?? 'unknown';
      if (existingValue === 'unknown') {
        updateData.team_signal = input.teamSignalConfirmed;
        createData.team_signal = input.teamSignalConfirmed;
        payloadUpdates.team_signal = {
          value: input.teamSignalConfirmed,
          // Preserve an existing operator-authored description if present
          quoted_description: (existing?.payload as any)?.team_signal?.quoted_description ?? null,
          source: sourceString,
          source_confidence: 'confirmed',
        };
        written.push('team_signal');
      } else if (existingValue === input.teamSignalConfirmed) {
        // Idempotent
      } else {
        conflicts.push({
          field: 'team_signal',
          existingValue,
          newValue: input.teamSignalConfirmed,
        });
      }
    }

    // Preferred channel
    if (input.preferredChannelConfirmed && input.preferredChannelConfirmed.trim()) {
      const existingValue = existing?.preferred_contact_channel ?? null;
      if (!existingValue) {
        updateData.preferred_contact_channel = input.preferredChannelConfirmed.trim();
        createData.preferred_contact_channel = input.preferredChannelConfirmed.trim();
        payloadUpdates.preferred_contact_channel = {
          value: input.preferredChannelConfirmed.trim(),
          source: sourceString,
          source_confidence: 'confirmed',
        };
        written.push('preferred_contact_channel');
      } else if (existingValue === input.preferredChannelConfirmed.trim()) {
        // Idempotent
      } else {
        conflicts.push({
          field: 'preferred_contact_channel',
          existingValue,
          newValue: input.preferredChannelConfirmed.trim(),
        });
      }
    }

    // Email — fills worksheet + campaign.email (null-only)
    let campaignEmailFilled = false;
    if (input.emailObtained === true && input.emailValue && input.emailValue.trim()) {
      const existingEmail = existing?.business_email ?? null;
      if (!existingEmail) {
        updateData.business_email = input.emailValue.trim();
        updateData.business_email_confidence = 'confirmed';
        createData.business_email = input.emailValue.trim();
        createData.business_email_confidence = 'confirmed';
        payloadUpdates.business_email = {
          value: input.emailValue.trim(),
          source: sourceString,
          source_confidence: 'confirmed',
        };
        written.push('business_email');
      } else if (existingEmail === input.emailValue.trim()) {
        // Idempotent
      } else {
        conflicts.push({
          field: 'business_email',
          existingValue: existingEmail,
          newValue: input.emailValue.trim(),
        });
      }

      // Null-only campaign.email fill (mirrors HotProspectService rule)
      const campaignRow = await this.prisma.mkt_campaigns_list.findUnique({
        where: { id: writeTargetCampaignId },
        select: { email: true },
      });
      if (campaignRow && !campaignRow.email) {
        await this.prisma.mkt_campaigns_list.update({
          where: { id: writeTargetCampaignId },
          data: { email: input.emailValue.trim() },
        });
        campaignEmailFilled = true;
      }
    }

    // 4. Persist — update existing or create new
    let worksheetId: string | null = null;
    if (existing) {
      if (written.length > 0) {
        // Merge the confirmed sourced fields into the payload JSONB —
        // provenance lives there, not on phantom *_source columns.
        updateData.payload = { ...(existing.payload as any), ...payloadUpdates };
        // Recompute salutation if owner_name changed
        if (written.includes('owner_name')) {
          const campaign = await this.prisma.mkt_campaigns_list.findUnique({
            where: { id: writeTargetCampaignId },
            select: { business_name: true },
          });
          updateData.recommended_salutation = resolveSalutation(
            { owner_name: { value: updateData.owner_name, source: sourceString, source_confidence: 'confirmed' } },
            campaign?.business_name ?? null,
          );
        }
        const updated = await this.prisma.mkt_outreach_intelligence.update({
          where: { campaign_id: writeTargetCampaignId },
          data: updateData,
        });
        worksheetId = updated.id;
      } else {
        worksheetId = existing.id;
      }
    } else {
      // Create new worksheet with confirmed fields
      // Recompute salutation
      const campaign = await this.prisma.mkt_campaigns_list.findUnique({
        where: { id: writeTargetCampaignId },
        select: { business_name: true },
      });
      const salutation = resolveSalutation(
        { owner_name: { value: createData.owner_name ?? null, source: sourceString, source_confidence: 'confirmed' } },
        campaign?.business_name ?? null,
      );
      createData.recommended_salutation = salutation;
      // Payload sourced fields — empty SourcedField for unconfirmed fields,
      // matching the upsert path's payload shape.
      const empty = { value: null, source: null, source_confidence: 'unavailable' };
      createData.payload.owner_name = payloadUpdates.owner_name ?? { ...empty };
      createData.payload.business_email = payloadUpdates.business_email ?? { ...empty };
      createData.payload.team_signal = payloadUpdates.team_signal ?? {
        value: 'unknown',
        quoted_description: null,
        source: null,
        source_confidence: 'unavailable',
      };
      createData.payload.preferred_contact_channel = payloadUpdates.preferred_contact_channel ?? { ...empty };
      createData.payload.recommended_salutation = salutation;
      // Fill defaults for fields not confirmed
      if (!createData.owner_name) createData.owner_name = null;
      if (!createData.business_email) createData.business_email = null;
      if (!createData.team_signal) createData.team_signal = 'unknown';
      if (!createData.preferred_contact_channel) createData.preferred_contact_channel = null;

      const created = await this.prisma.mkt_outreach_intelligence.create({
        data: createData,
      });
      worksheetId = created.id;
    }

    // 5. Audit
    try {
      await audit({
        actor: ctx?.userId ?? null,
        actorType: 'user',
        action: 'update',
        payload: {
          entity_type: 'other',
          id: writeTargetCampaignId,
          campaign_id: writeTargetCampaignId,
          call_log_id: input.callLogId,
          call_date: input.callDate,
          written,
          conflicts: conflicts.map((c) => c.field),
          campaign_email_filled: campaignEmailFilled,
          worksheet_id: worksheetId,
        },
      });
    } catch (e) {
      // audit failures must not block
    }

    logger.info('Call confirmations applied', ctx, {
      campaignId: writeTargetCampaignId,
      callLogId: input.callLogId,
      written,
      conflicts: conflicts.length,
    });

    return {
      writeTargetCampaignId,
      worksheetId,
      written,
      conflicts,
      campaignEmailFilled,
    };
  }

  // ─── Ranking (phone hooks) ────────────────────────────────────────────

  /**
   * Archetype-scoped objection set. Website (A7) and repair/presence
   * (A3/A5/A8) campaigns get their own on-point objections prepended ahead
   * of the generic five; every other archetype gets the generic set only.
   * A8 shares the repair objection set — the "I already have a listing" /
   * "I don't need more platforms" pushbacks land in the same place.
   */
  private objectionsForArchetype(archetype: ArchetypeCode): ObjectionRow[] {
    if (archetype === 'A7') {
      return [...WEBSITE_CALL_SCRIPT_OBJECTIONS, ...CALL_SCRIPT_OBJECTIONS];
    }
    if (archetype === 'A3' || archetype === 'A5' || archetype === 'A8') {
      return [...REPAIR_CALL_SCRIPT_OBJECTIONS, ...CALL_SCRIPT_OBJECTIONS];
    }
    return CALL_SCRIPT_OBJECTIONS;
  }

  /**
   * Rank every hook for the phone channel. Same ranking logic as
   * HookSuggestionService but resolves phone_hook instead of email body.
   * Emerging-archetype boost applied after archetype affinity, before
   * signal-match tie-break.
   */
  private rankPhoneHooks(
    archetype: ArchetypeCode,
    signalCodes: Set<string>,
    mergeContext: PhoneMergeContext,
    emergingAngles: HookAngle[] = [],
    signalSeverity: Map<string, SignalSeverity> = new Map(),
    platformScores: Map<string, number> = new Map(),
  ): RankedPhoneHook[] {
    const emergingBoostPos = new Map<HookAngle, number>();
    emergingAngles.forEach((a, idx) => emergingBoostPos.set(a, idx));

    return HOOK_LIBRARY.map((template, catalogIdx) => {
      const hasArchetypeAffinity = template.archetypes.includes(archetype);
      const matchedSignals = template.signals.filter((s) => signalCodes.has(s));
      const emergingBoost = emergingBoostPos.has(template.angle)
        ? emergingBoostPos.get(template.angle)!
        : -1;
      // Severity-weighted scoring (same logic as HookSuggestionService)
      const matchedSeverities = matchedSignals.map((s) => signalSeverity.get(s) ?? 'borderline');
      const maxSeverityRank = matchedSeverities.length > 0
        ? Math.max(...matchedSeverities.map(severityRank))
        : 0;
      const severitySum = matchedSeverities.reduce((sum, sev) => sum + severityRank(sev), 0);
      // Platform-aware score (spec §2): the hook's platforms' best
      // signal_weight × gap_severity. 0 for untagged/unweighted hooks.
      const platformScore = Math.max(
        0,
        ...(template.platforms ?? []).map((p) => platformScores.get(p) ?? 0),
      );
      return {
        template,
        hasArchetypeAffinity,
        hasEmergingBoost: emergingBoost >= 0,
        emergingBoost,
        signalCount: matchedSignals.length,
        maxSeverityRank,
        severitySum,
        platformScore,
        catalogIdx,
        matchedSignals,
      };
    }).sort((a, b) => {
      // 1. Archetype-affinity hooks first
      if (a.hasArchetypeAffinity !== b.hasArchetypeAffinity) {
        return a.hasArchetypeAffinity ? -1 : 1;
      }
      // 2. Emerging-archetype boost (after affinity, before signal tie-break)
      if (a.hasEmergingBoost !== b.hasEmergingBoost) {
        return a.hasEmergingBoost ? -1 : 1;
      }
      if (a.hasEmergingBoost && b.hasEmergingBoost) {
        return a.emergingBoost - b.emergingBoost;
      }
      // 3a. Max severity among matched signals, scaled by platform pull —
      //     the same problem on a high-weight platform outranks one on a
      //     low-weight platform.
      const aMax = a.maxSeverityRank * (1 + a.platformScore);
      const bMax = b.maxSeverityRank * (1 + b.platformScore);
      if (aMax !== bMax) {
        return bMax - aMax;
      }
      // 3b. Severity-weighted sum, same platform scaling
      const aSum = a.severitySum * (1 + a.platformScore);
      const bSum = b.severitySum * (1 + b.platformScore);
      if (aSum !== bSum) {
        return bSum - aSum;
      }
      // 3c. Residual platform pull — orders signal-less hooks toward the
      //     platform where the category's customers are.
      if (a.platformScore !== b.platformScore) {
        return b.platformScore - a.platformScore;
      }
      // 4. Catalog order (deterministic)
      return a.catalogIdx - b.catalogIdx;
    }).map((entry, idx) => ({
      angle: entry.template.angle,
      label: entry.template.label,
      archetypes: entry.template.archetypes,
      signals: entry.template.signals,
      phone_hook: entry.template.phone_hook,
      resolved_phone_hook: this.resolveMerge(entry.template.phone_hook, mergeContext),
      rank: idx + 1,
      matchedSignals: entry.matchedSignals,
    }));
  }

  // ─── Merge resolution ─────────────────────────────────────────────────

  /**
   * Resolve phone merge placeholders. Unresolvable placeholders render
   * as-is (visible to the operator — never fabricated). Generic over the
   * context keys so every tracked-link/QR variable (§5.1) resolves without
   * a hand-maintained replace chain.
   */
  private resolveMerge(template: string, ctx: PhoneMergeContext): string {
    return template.replace(
      /\{\{(\w+)\}\}/g,
      (m, k) => (ctx as unknown as Record<string, string | null>)[k] ?? m,
    );
  }

  // ─── Helpers ──────────────────────────────────────────────────────────

  /**
   * Format the campaign address into a single spoken string.
   * Shared NAP contract — lib/canonical-nap (structured columns, market-scope
   * city/state as the display fallback).
   */
  private formatAddress(campaign: any): string | null {
    return formatCampaignAddress(campaign);
  }

  /**
   * Resolve the operator display name — looks up the assigned operator's
   * display name from the users table. Falls back to a platform default
   * when no operator is assigned or the lookup fails.
   */
  private async resolveOperatorName(campaign: any, ctx?: RequestCtx): Promise<string> {
    const assigned = campaign?.assigned_to;
    if (assigned && typeof assigned === 'string' && assigned.trim().length > 0) {
      // If it's already a display name (not a uid-), use it directly
      if (!assigned.startsWith('uid-')) {
        return assigned.trim();
      }
      // Look up the user's display name from the users table
      try {
        const user = await this.prisma.users.findUnique({
          where: { id: assigned },
          select: { first_name: true, last_name: true, email: true },
        });
        if (user) {
          const displayName = [user.first_name, user.last_name].filter(Boolean).join(' ').trim()
            || null;
          if (displayName && displayName.length > 0) {
            return displayName;
          }
          // Fall back to email local-part if no name fields
          if (user.email) {
            return user.email.split('@')[0];
          }
        }
      } catch {
        // User lookup failed — fall through to default
      }
    }
    return 'your team';
  }

  /**
   * Resolve the campaign's most recent active gallery short URL for the
   * SMS handoff. Mirrors LogContactModal.handleInsertGalleryLink.
   */
  private async resolveGalleryShortUrl(
    campaignId: string,
    ctx?: RequestCtx,
  ): Promise<string | null> {
    try {
      const tokens = await this.prisma.mkt_deliverable_preview_tokens.findMany({
        where: {
          campaign_id: campaignId,
          token_type: { in: ['diagnostic_gallery', 'multi_diagnostic_gallery'] },
        },
        orderBy: { created_at: 'desc' },
        select: {
          id: true,
          token: true,
          token_type: true,
          short_code: true,
          expires_at: true,
          converted_at: true,
        },
      });

      const now = new Date();
      const activeToken = tokens
        .filter((t: any) => !t.converted_at && (!t.expires_at || new Date(t.expires_at) > now))
        .sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0];

      if (!activeToken) return null;

      // Lazy backfill for legacy tokens without a short code
      let shortCode = activeToken.short_code;
      if (!shortCode) {
        shortCode = await MarketingDeliverableService.ensureShortCode(activeToken.id, activeToken.token_type, ctx);
      }

      if (shortCode) {
        return `/g/${shortCode}`;
      }
      // Fall back to long URL if short code backfill failed
      return `/preview/${activeToken.token}`;
    } catch (e) {
      logger.warn('Failed to resolve gallery short URL for call script', ctx, { campaignId });
      return null;
    }
  }

  /**
   * Resolve the write target for worksheet write-back. If the campaign
   * is a non-primary sibling, returns the primary sibling's campaign id.
   * Otherwise returns the campaign itself.
   */
  private async resolveWriteTarget(
    campaignId: string,
    ctx?: RequestCtx,
  ): Promise<string> {
    const campaign = await this.prisma.mkt_campaigns_list.findUnique({
      where: { id: campaignId },
      select: {
        id: true,
        business_prospect_id: true,
        is_primary_sibling: true,
        scope: true,
      },
    });

    if (!campaign) return campaignId;

    const isNonPrimarySibling =
      campaign.business_prospect_id &&
      campaign.is_primary_sibling === false &&
      campaign.scope === 'business';

    if (!isNonPrimarySibling) return campaignId;

    // Resolve primary sibling
    const siblings = await this.prisma.mkt_campaigns_list.findMany({
      where: {
        business_prospect_id: campaign.business_prospect_id,
        scope: 'business',
      } as any,
      select: { id: true, is_primary_sibling: true, created_at: true },
      orderBy: { created_at: 'asc' },
    }) as any[];

    const primary =
      siblings.find((s) => s.is_primary_sibling === true && s.id !== campaignId) ??
      siblings.find((s) => s.id !== campaignId);

    return primary?.id ?? campaignId;
  }

  /**
   * Generate an ID for a new worksheet row. Uses the same generator as
   * OutreachIntelligenceService.
   */
  private async generateId(): Promise<string> {
    try {
      const { generateOutreachIntelligenceId } = await import('../lib/id-generator');
      return generateOutreachIntelligenceId();
    } catch {
      return `moi-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    }
  }
}

// ─── Internal types ─────────────────────────────────────────────────────

interface PhoneMergeContext {
  business: string | null;
  address: string | null;
  category: string | null;
  city: string | null;
  operator_name: string | null;
  claim_url: string | null;
  /** Tracked-link + QR variables (§5.1) — see outreach-link-vars.ts. */
  report_url: string | null;
  claim_short_url: string | null;
  qr_url_mail: string | null;
  qr_url_walkin: string | null;
  qr_url_claim_social: string | null;
  qr_url_claim_email: string | null;
  qr_url_report_phone: string | null;
  qr_url_report_email: string | null;
  qr_url_report_social: string | null;
  qr_url_report_in_person: string | null;
  qr_url_report_text: string | null;
  /**
   * Measured 30-day shopper views on the linked seed's live listing +
   * the ready-made collateral clause ("your free listing has already had
   * N shopper views in the last 30 days"). Absent when the seed has no
   * traffic — the placeholder stays visible, never fabricated.
   */
  seed_views_30d: string | null;
  seed_traffic_line: string | null;
  /**
   * The prospect's own "request the full audit" hand-raise on the free
   * report — a ready-made claim-pitch clause. Absent when no request is
   * pending; the placeholder stays visible, never fabricated.
   */
  full_audit_request_line: string | null;
  /**
   * Display name of the lead platform (signal_weight × gap_severity argmax,
   * spec §2) — "Google", "Yelp", … for spoken lines like "your customers
   * are on {{lead_platform}}". Null when no weights resolve; the
   * placeholder stays visible.
   */
  lead_platform: string | null;
}

// ─── Re-exports for route layer ─────────────────────────────────────────

export { CALL_SCRIPT_OBJECTIONS };

// ─── Export singleton ───────────────────────────────────────────────────

export default CallScriptService.getInstance();
