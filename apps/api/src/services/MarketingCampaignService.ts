/**
 * MarketingCampaignService — Campaign CRUD + stage transitions + pipeline queries
 *
 * Manages the campaign journey lifecycle from prospecting through retainer.
 * Enforces stage transition rules and logs all transitions to stage history.
 *
 * Pattern: singleton extends BaseService (mirrors CouponService.ts)
 * Design doc: docs/LocalBiz/local_marketing_ops_gap_analysis_and_optimized_plan.md
 */

import { BaseService } from './BaseService';
import { prisma } from '../prisma';
import { Prisma } from '@prisma/client';
import { logger } from '../logger';
import type { RequestCtx } from '../context';
import { NotFoundError, ValidationError, ConflictError, HttpError } from '../middleware/errorHandler';
import { generateCampaignId, generateStageHistoryId, generateMarketingRevenueId, generateMarketingAuditId, generateProspectQueueId } from '../lib/id-generator';
import { addressParser } from '../lib/address-parser';
import CampaignTriageService from './CampaignTriageService';
import MarketingCategoryToneService from './MarketingCategoryToneService';
import DemoTenantService from './DemoTenantService';
import { unifiedConfig } from '../config/unifiedConfig';
import { getBillingNotificationService } from './subscription/BillingNotificationService';
import { MarketingScorecardService } from './MarketingScorecardService';
import MarketingServiceCategoryService from './MarketingServiceCategoryService';
import { normalizeReferenceState } from './intelligence/IntelligenceProfileService.js';
import { isNationalSentinel } from './intelligence/geography-grid.js';
import type { DiscoveryContext } from '../validators/intelligence-discovery.schema';
import { deriveDiscoverySignals } from './triage/discovery-verdict';
import type { IdentityFieldKey } from './directory/identityScoring';
import { isStubBusinessAnalysisAudit } from '../lib/marketing-audits';
import { isBuildDeliveryMode, deliveryModeLockReasons, modesForScope } from '../lib/website-build';
import { normalizeRepairIssueType } from '../lib/repair-issue-type';

/** Call outcome — mirrors the queue's VerificationOutcome. */
export type CampaignVerificationOutcome =
  | 'operational'
  | 'closed'
  | 'closed_temporarily'
  | 'relocated'
  | 'unreachable'
  | 'wrong_business';

/**
 * Input for `resolveCampaignVerification` — the campaign-scoped counterpart of
 * the queue's `VerificationResolutionInput`. Same verified-record fields; the
 * queue-only `nextAction` is absent (the campaign already exists, so there is
 * nothing to graduate). `outcome` is provenance, not a gate.
 */
export interface CampaignVerificationInput {
  outcome: CampaignVerificationOutcome;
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
  verifiedOwnerName?: string;
  verifiedOwnerPhone?: string;
  verifiedOwnerEmail?: string;
  verifiedHours?: Record<string, any>;
  verifiedSocialProfiles?: Array<{ platform: string; url: string }>;
  verifiedDirectoryProfiles?: Array<Record<string, any>>;
  ownerReceptivity?: 'interested' | 'neutral' | 'defensive' | 'no_answer';
  callNotes?: string;
  /**
   * Required by the UI only when the edit clears a conflict — recorded on the
   * attributed evidence row so the correction is explainable beyond `updated_at`.
   */
  reason?: string;
  /** Provenance label for the captured source (defaults to 'Owner phone call'). */
  sourceName?: string;
}

// ─── INT signal labels (Migration 253 — GAP-E3) ──────────────────────────
// Hardcoded label map for the INT_* discovery signal family. The intelligence
// sprint's proposed registry seed (migration 199, GAP-S1) was never delivered:
// no INT_* rows exist in mkt_signal_registry. The INT family is closed and
// defined by the SEED (`seed-intelligence-discovery-signals.ts`) — do not
// restate its size here; it drifted once already (the comment said "11-code"
// while the seed carried 13, and the missing label shipped).
// `int-discovery-signals-parity.test.ts` enforces this map against the seed.
// Spec: docs/LocalBiz/marketing_ops_discovery_leads_handoff_spec.md §8.4
const INT_SIGNAL_LABELS: Record<string, string> = {
  INT_LOW_VISIBILITY: 'Low Visibility',
  INT_WEAK_MAINSTREAM_INDEXING: 'Weak Mainstream Indexing',
  INT_SINGLE_SOURCE: 'Single Source Only',
  INT_HIDDEN_TRUST: 'Strong Hidden Trust',
  INT_RECENT_BUSINESS_EVIDENCE: 'Recently Established',
  INT_POSSIBLE_CATEGORY_MISALIGNMENT: 'Possible Category Misalignment',
  INT_VERTICAL_SOURCE_DISCOVERY: 'Vertical Source Discovery',
  INT_MULTISOURCE_IDENTITY: 'Multisource Identity',
  INT_ACTIVE_OPERATIONAL_EVIDENCE: 'Active Operational Evidence',
  INT_CATEGORY_SPECIALIZATION: 'Category Specialization',
  INT_UNDEREXPOSED_CREDENTIAL: 'Underexposed Credential',
  INT_POSSIBLE_DUPLICATE_LISTING: 'Possible Duplicate Listing',
  INT_PLATFORM_SIGNAL_DIVERGENCE: 'Platform Signal Divergence',
};

// ====================
// TYPES
// ====================

// Migration 271 — cap on secondary categories per campaign. Matches the seed
// create/edit pattern (CategorySelectorMulti maxSecondaryCategories = 9).
const MAX_SECONDARY_CATEGORIES = 9;


export type CampaignStage =
  | 'seek'
  | 'seed'
  | 'preview_built'
  | 'shown'
  | 'paid'
  | 'delivered'
  | 'retainer_pitched'
  | 'retainer_won'
  | 'lost'
  | 'dead'
  | 'tenant_onboarded';

// Recovery Management stages live on the same mkt_campaigns_list.stage
// column (VARCHAR(50), no DB enum). The literals are centralized in
// recoveryStages.ts; the transition map is below. A campaign's
// campaign_category determines which transition table governs it.
// 'proving_ground' (Migration 262 / spec §4.1): city/category-scope operator
// workspace for city-launch campaigns. Not a triage outcome — set directly at
// creation; filtered out of triage candidate playbooks in
// CampaignTriageService.loadSignalsAndPlaybooks.
export type CampaignCategory = 'review_management' | 'recovery_management' | 'profile_repair' | 'triage_management' | 'proving_ground' | 'directory_enrichment';

export type RepairTrack = 'standard' | 'escalated';

export const CAMPAIGN_CATEGORY_DEFAULT: CampaignCategory = 'review_management';

export type RetainerStatus = 'not_pitched' | 'pitched' | 'won' | 'declined';

export type ConversionSource =
  | 'qr_deliverable'
  | 'demo_storefront'
  | 'gbp_enhancer'
  | 'directory_preview'
  | 'manual'
  | 'external'
  | 'portal_checkout'
  | 'diagnostic_gallery'
  | 'directory_claim'
  | 'market_intel_unlock';

export type CampaignOrigin = 'prospect' | 'upsell';

export type CampaignScope = 'business' | 'category' | 'city' | 'intelligence';

// Review track — existing sales-pipeline machine (unchanged).
// 'seed' (Migration 280 / CAMPAIGN_SEED_STAGE_SPRINT_PLAN) splits the old
// seek → preview_built edge: seek owns discovery+audit, seed owns the
// good-faith wedge (listing → QC → publish → claim token → invite).
const REVIEW_TRANSITIONS: Record<string, string[]> = {
  seek:           ['seed', 'dead'],
  seed:           ['preview_built', 'dead'],
  preview_built:  ['shown', 'dead'],
  // 'dead' is reachable from shown so an operator can kill a campaign when a
  // permanently-closed business is discovered mid-outreach (verify-operating-
  // status flow). 'lost' remains the no-response auto-advance target.
  shown:          ['paid', 'lost', 'dead', 'tenant_onboarded'],
  paid:           ['delivered', 'tenant_onboarded', 'gbp_intake_submitted', 'review_setup_submitted', 'repair_access_submitted'],
  delivered:      ['retainer_pitched', 'closed', 'tenant_onboarded', 'gbp_intake_submitted', 'review_setup_submitted', 'repair_access_submitted'],
  // Registry-driven intake submitted stages — flow back to delivered for
  // the normal pipeline to continue (operator sees the intake evidence +
  // proceeds with fulfillment)
  gbp_intake_submitted:    ['delivered', 'tenant_onboarded'],
  review_setup_submitted:  ['delivered', 'tenant_onboarded'],
  // DFY profile-repair access intake submitted (Profile Repair Fulfillment
  // Sprint W3c) — flows back to delivered so fulfillment continues.
  repair_access_submitted: ['delivered', 'tenant_onboarded'],
  retainer_pitched: ['retainer_won', 'closed'],
  retainer_won:   ['lost', 'tenant_onboarded'],
  lost:           ['seek', 'tenant_onboarded'],   // resurrection: late QR/demo conversion (G1)
  dead:           ['seek', 'tenant_onboarded'],   // resurrection: re-engaged prospect converts (G1)
};

// Recovery track — dispute intake machine (Recovery Engine Sprint 1).
// awaiting_owner_intake allows re-dispatch to outreach_dispatched (token
// expired / cascade re-touch) and dead (cascade exhaustion / timeout).
// dead resurrects to audit_identified (re-engage after cooldown).
const RECOVERY_TRANSITIONS: Record<string, string[]> = {
  audit_identified:            ['framework_preview_generated', 'dead'],
  framework_preview_generated: ['outreach_dispatched', 'dead'],
  outreach_dispatched:         ['awaiting_owner_intake', 'dead'],
  awaiting_owner_intake:       ['intake_submitted', 'outreach_dispatched', 'dead'],
  intake_submitted:            ['final_resolution_drafted'],
  final_resolution_drafted:    ['owner_approved'],
  owner_approved:              ['resolved_and_closed'],
  resolved_and_closed:         [],
  dead:                        ['audit_identified'],
};

/**
 * Returns the transition map for the given campaign category + repair track.
 * - review_management → review machine
 * - recovery_management → recovery machine
 * - profile_repair + NULL (triage) → review machine (safe default)
 * - profile_repair + 'standard' → review machine
 * - profile_repair + 'escalated' → recovery machine
 * - triage_management → review machine (campaign stays in 'seek' until the
 *   operator accepts a triage recommendation, at which point the category is
 *   re-written to the playbook's category; see roadmap Risk 4)
 * - proving_ground → review machine (the parent workspace stays at 'seek'
 *   and never transitions; the machine exists so stage fields are well-formed,
 *   not because the parent participates in the funnel — spec §2.1)
 * Defaults to review_management so every existing caller that does not
 * pass a category gets unchanged behavior.
 */
export function transitionsFor(
  category: CampaignCategory = CAMPAIGN_CATEGORY_DEFAULT,
  repairTrack?: RepairTrack | null,
): Record<string, string[]> {
  if (category === 'recovery_management') return RECOVERY_TRANSITIONS;
  if (category === 'profile_repair' && repairTrack === 'escalated') return RECOVERY_TRANSITIONS;
  // proving_ground and all other categories use the review machine.
  return REVIEW_TRANSITIONS;
}

/**
 * Derives the pipeline name for a campaign — used by the web app to
 * filter Openers/Follow-Ups (review pipeline) vs Recovery tab
 * (recovery pipeline) without re-implementing the dispatch rule.
 *
 * triage_management maps to 'review' until the operator accepts a triage
 * recommendation that re-categorizes the campaign.
 */
export function pipelineFor(
  category: CampaignCategory = CAMPAIGN_CATEGORY_DEFAULT,
  repairTrack?: RepairTrack | null,
): 'review' | 'recovery' {
  if (category === 'recovery_management') return 'recovery';
  if (category === 'profile_repair' && repairTrack === 'escalated') return 'recovery';
  return 'review';
}

const RESURRECTION_STAGES = ['lost', 'dead'];

// ─── Structural-duplicate guardrail ───────────────────────────────────────
// Campaigns that are "done" / parked no longer appear in the operator's
// active selection list, so they do NOT block a fresh campaign with the same
// structural signature. A campaign in any other stage is considered active
// and will trip the duplicate guardrail.
//
//   review track terminals:        lost, dead, closed
//   recovery track terminals:      resolved_and_closed, dead
//
// Rationale (operator feedback): the operator should never see two
// establishment / discovery campaigns with the same signature in the
// campaign-selection list. Re-running an existing campaign produces a
// versioned output instead of spawning a duplicate row.
export const INACTIVE_STAGES = new Set(['lost', 'dead', 'closed', 'resolved_and_closed']);

/**
 * Normalizes a free-text geo / platform value for signature comparison.
 * Returns null when the value is empty so it can be matched against DB NULL.
 */
function normalizeSignatureValue(value: string | null | undefined): string | null {
  const v = (value ?? '').toString().trim().toLowerCase();
  return v || null;
}

/**
 * Case-insensitive equals filter for a normalized signature field. Postgres
 * string equality is case-sensitive, so a lowercased normalized value would
 * never match the mixed-case value stored on the row ('madison' vs 'Madison')
 * and the duplicate guardrail would silently match nothing. Null keeps the
 * IS NULL semantics (nationwide / no-geo signatures).
 */
function insensitiveSignatureFilter(
  value: string | null,
): string | null | { equals: string; mode: 'insensitive' } {
  return value === null ? null : { equals: value, mode: 'insensitive' };
}

/**
 * Normalizes the intelligence platform discriminator. Null / empty / "all"
 * (and obvious "all platforms" spellings) collapse to 'all' so that a
 * nationwide gold-standard campaign and one explicitly tagged "All
 * Platforms" are treated as the same signature.
 */
function normalizePlatformValue(value: string | null | undefined): string {
  const v = (value ?? '').toString().trim().toLowerCase();
  if (!v || v === 'all' || v === 'all_platforms' || v === 'all platforms') return 'all';
  return v;
}

const FOCUS_TITLE_LABEL: Record<string, string> = {
  emerging: 'Emerging',
  competitive: 'Competitive',
  gold_standards: 'Gold_standards',
  bronze_standards: 'Bronze_standards',
};

/**
 * Default campaign title. Business campaigns name the business; intelligence
 * campaigns name the market and lens, because an untitled intelligence row
 * renders as a blank line in every campaign list and in the cockpit's attach
 * picker (batch-born discovery campaigns shipped with title=null).
 */
function buildDefaultCampaignTitle(input: any): string | null {
  if (input.scope === 'business' && input.businessName && input.category) {
    return [input.businessName, input.category, input.city].filter(Boolean).join(' - ');
  }
  if (input.scope === 'intelligence' && input.category) {
    const kind = input.intelligenceCampaignKind === 'establishment' ? 'Establishment' : 'Discovery';
    const focus = FOCUS_TITLE_LABEL[input.intelligenceFocus ?? 'emerging'] ?? null;
    const geo = input.city ? `${input.city}${input.state ? `, ${input.state}` : ''}` : 'Nationwide';
    return [input.category, kind, focus, geo].filter(Boolean).join(' - ');
  }
  // Proving ground: "[City], [ST] [Category] Proving Ground" — the state
  // disambiguates cities that exist in multiple states (Columbia,
  // Springfield). The '__all__' national sentinel never becomes title text.
  if (input.campaignCategory === 'proving_ground') {
    const loc = input.city && !isNationalSentinel(input.city)
      ? `${input.city}${input.state && !isNationalSentinel(input.state) ? `, ${input.state}` : ''}`
      : '';
    return [loc, input.category, 'Proving Ground'].filter(Boolean).join(' ');
  }
  return null;
}

const normalizeMarketPart = (value: unknown): string =>
  String(value ?? '').trim().toLowerCase();

/**
 * Market compliance for proving-ground children (2026-10-28 batch-born
 * discovery gap). A discovery run belongs to the proving ground for ITS
 * market: a Milwaukee scan parented to the Indianapolis PG renders another
 * market's prospects in the cockpit's Discovery panel and strands its own
 * queue rows.
 *
 * Tolerant by design — the check only fires when BOTH rows carry the fields,
 * so legacy rows (null state, pre-2026-10 rows) and geography-free PGs keep
 * attaching exactly as before.
 */
function assertChildMarketMatchesParent(parent: any, child: any): void {
  const parentCity = normalizeMarketPart(parent?.city);
  if (!parentCity) return; // geography-free (mixed) PG — no market to violate

  const childCategory = normalizeMarketPart(child?.category);
  const parentCategories = [
    parent?.category,
    ...(Array.isArray(parent?.secondary_categories) ? parent.secondary_categories : []),
  ]
    .map(normalizeMarketPart)
    .filter(Boolean);
  if (childCategory && parentCategories.length && !parentCategories.includes(childCategory)) {
    throw new ValidationError('child_market_category_mismatch');
  }

  const childCity = normalizeMarketPart(child?.city);
  if (!childCity) return; // child carries no market — nothing to compare
  const childState = normalizeMarketPart(child?.state);
  const geos = [
    { city: parentCity, state: normalizeMarketPart(parent?.state) },
    ...(Array.isArray(parent?.member_geos) ? parent.member_geos : []).map((g: any) => ({
      city: normalizeMarketPart(g?.city),
      state: normalizeMarketPart(g?.state),
    })),
  ].filter((g) => g.city);

  const cityMatches = geos.some(
    (g) => g.city === childCity && (!g.state || !childState || g.state === childState),
  );
  if (!cityMatches) throw new ValidationError('child_market_city_mismatch');
}

const STAGE_DATE_FIELDS: Record<string, string> = {
  seed:             'date_seed',
  preview_built:    'date_preview_built',
  shown:            'date_shown',
  paid:             'date_paid',
  delivered:        'date_delivered',
  retainer_pitched: 'date_retainer_pitched',
  retainer_won:     'date_retainer_won',
  tenant_onboarded: 'date_tenant_onboarded',
};

export interface DirectoryProfileEntry {
  platform: string;
  url: string;
  claim_status: 'claimed' | 'unclaimed' | 'unknown';
  star_rating?: number | null;
  review_count?: number | null;
  category?: string;
}

export interface CampaignInput {
  scope?: CampaignScope;
  campaignCategory?: CampaignCategory;
  repairTrack?: RepairTrack | null;
  repairIssueType?: string;
  title?: string;
  businessName?: string;
  // Category is optional for business-scope campaigns — a category-identification
  // campaign is created without knowing the category (the prompt identifies it).
  // The service defaults to '' when absent. Non-business scopes enforce category
  // at the route validation layer.
  category?: string;
  // Migration 271 — additional categories beyond the primary. Populated by the
  // category-identification act flow (campaign_exists path registers later
  // candidates here) and the campaign create/edit form. Mirrors the
  // primary/secondary pattern on directory_presence_seeds.
  secondaryCategories?: string[];
  // City is optional for gold_standards campaigns (city-agnostic / nationwide).
  // Non-gold_standards campaigns enforce city at the route validation layer.
  city?: string;
  state?: string;
  neighborhood?: string;
  contactMethod?: string;
  contactInfo?: string;
  phone?: string;
  whatsappNumber?: string;
  email?: string;
  websiteUrl?: string;
  socialProfiles?: { platform: string; url: string }[];
  ownerNames?: string[];
  phones?: { label: string; number: string }[];
  addressLine1?: string;
  addressLine2?: string;
  addressCity?: string;
  addressState?: string;
  addressZip?: string;
  addressCountry?: string;
  directoryProfiles?: DirectoryProfileEntry[];
  // Migration 296 — opening hours captured on the verification call (or
  // supplied by a discovery pass). Shape mirrors
  // directory_listings_list.business_hours; flows onto the seed listing at
  // "Add to place listing" time.
  businessHours?: Record<string, any>;
  displayId?: string;
  gbpClaimed?: boolean;
  unaddressedReviews?: number;
  lastReviewDate?: Date | null;
  hasWebsite?: string;
  napConsistent?: boolean;
  estimatedTier?: string;
  estimatedFeeCents?: number;
  painScore?: number;
  tone?: string;
  retainer?: 'Fast' | 'Medium' | 'Slow';
  attributes?: string[];
  assignedTo?: string;
  notes?: string;
  parentCampaignId?: string;
  businessProspectId?: string;
  /** Tenant that this campaign belongs to (e.g. a directory-listed tenant). */
  tenantId?: string;
  // Intelligence scope fields (Sprint 3 — Migration 200)
  intelligenceFocus?: 'emerging' | 'competitive' | 'gold_standards' | 'bronze_standards';
  intelligenceZipCodes?: string;
  intelligenceSearchRadiusMiles?: number;
  // Migration 201 — discriminator for intelligence-scope campaigns
  intelligenceCampaignKind?: 'discovery' | 'establishment';
  // Migration 234 — platform focus for gold-standard campaigns
  intelligencePlatform?: string | null;
  // Migration 204 — diaspora / heritage-origin categorization
  businessOriginCountry?: string;
  businessOriginRegion?: string;
  // Migration 253 — GAP-E3 discovery context handoff (nullable; additive).
  // Carries discovery signals/provenance/seek-priority from the queue entry
  // onto the child business campaign for the audit prompt's "Discovery leads"
  // block. See docs/LocalBiz/marketing_ops_discovery_leads_handoff_spec.md.
  discoveryContext?: DiscoveryContext | null;
  intelligenceRunId?: string;
  /** Seek-batch provenance — set by BatchSeekService.launchBatch so batch
   *  campaigns remain attributable and relaunch can reuse them. */
  seekBatchId?: string;
}

export interface CampaignUpdateInput {
  scope?: CampaignScope;
  campaignCategory?: CampaignCategory;
  title?: string;
  businessName?: string;
  category?: string;
  // Migration 271 — secondary categories, operator-managed on the edit form.
  secondaryCategories?: string[];
  city?: string;
  state?: string;
  neighborhood?: string;
  contactMethod?: string;
  contactInfo?: string;
  phone?: string;
  whatsappNumber?: string;
  email?: string;
  websiteUrl?: string;
  socialProfiles?: { platform: string; url: string }[];
  ownerNames?: string[];
  phones?: { label: string; number: string }[];
  addressLine1?: string;
  addressLine2?: string;
  addressCity?: string;
  addressState?: string;
  addressZip?: string;
  addressCountry?: string;
  directoryProfiles?: DirectoryProfileEntry[];
  // Migration 296 — opening hours, editable on the campaign leg. `null`
  // clears them (Prisma needs DbNull for a nullable Json column).
  businessHours?: Record<string, any> | null;
  gbpClaimed?: boolean;
  unaddressedReviews?: number;
  lastReviewDate?: Date | null;
  hasWebsite?: string;
  napConsistent?: boolean;
  estimatedTier?: string;
  estimatedFeeCents?: number;
  painScore?: number;
  assignedTo?: string;
  notes?: string;
  tone?: string;
  retainer?: 'Fast' | 'Medium' | 'Slow' | null;
  attributes?: string[];
  retainerStatus?: RetainerStatus | null;
  retainerAmountCents?: number;
  retainerStartDate?: Date | null;
  amountPaidCents?: number;
  packageDelivered?: string;
  campaignOrigin?: CampaignOrigin;
  packagePriceCents?: number;
  subscriptionTierId?: string;
  couponCode?: string;
  serviceCategory?: string;
  // Intelligence scope fields (Sprint 3 — Migration 200)
  intelligenceFocus?: 'emerging' | 'competitive' | 'gold_standards' | 'bronze_standards';
  intelligenceZipCodes?: string;
  intelligenceSearchRadiusMiles?: number;
  // Migration 201 — discriminator for intelligence-scope campaigns
  intelligenceCampaignKind?: 'discovery' | 'establishment';
  // Migration 234 — platform focus for gold-standard campaigns
  intelligencePlatform?: string | null;
  // Migration 204 — diaspora / heritage-origin categorization
  businessOriginCountry?: string;
  businessOriginRegion?: string;
}

export interface ContactReadiness {
  hasPhone: boolean;
  hasEmail: boolean;
  hasWebsite: boolean;
  hasSocial: boolean;
  complete: boolean;
}

export interface LinkTenantInput {
  campaignId: string;
  tenantId: string;
  conversionSource: ConversionSource;
  changedBy?: string;
}

export interface DemoStorefrontResult {
  demoTenantId: string;
  slug: string;
  template: string;
  expiresAt: Date;
  previewToken: string;
  previewUrl: string;
  demoUrl: string;
}

export interface StageTransitionInput {
  campaignId: string;
  // Accepts both review (CampaignStage) and recovery stage literals.
  // Recovery stages are centralized in recoveryStages.ts.
  toStage: CampaignStage | string;
  notes?: string;
  triggerType?: 'manual' | 'automated' | 'system';
  changedBy?: string;
}

export interface CampaignListFilters {
  stage?: CampaignStage;
  scope?: CampaignScope;
  campaignCategory?: CampaignCategory;
  category?: string;
  city?: string;
  assignedTo?: string;
  tone?: string;
  retainer?: 'Fast' | 'Medium' | 'Slow';
  attributes?: string[];
  search?: string;
  page?: number;
  limit?: number;
  parentCampaignId?: string;
  businessProspectId?: string;
  // Proving-ground drill-down: business campaigns belonging to this PG's
  // tree (queue-graduated + direct parent-linked). Resolves through
  // mkt_prospect_queue + parent_campaign_id, not a direct column.
  provingGroundId?: string;
  // Migration 201 — filter intelligence-scope campaigns by kind
  intelligenceCampaignKind?: 'discovery' | 'establishment';
  // Intelligence-lane dimensions: focus + platform focus (gold standards),
  // and the campaign's state column (sentinel-aware like city).
  intelligenceFocus?: 'emerging' | 'competitive' | 'gold_standards' | 'bronze_standards';
  intelligencePlatform?: string;
  state?: string;
}

export interface MarkCampaignPaidInput {
  campaignId: string;
  amountCents: number;
  discountCents: number;
  orderId?: string;
  gatewayType: string;
  gatewayTransactionId?: string;
  source: ConversionSource;
  couponCode?: string;
  subscriptionTierId?: string;
  serviceCategory?: string;
  changedBy?: string;
}

// ====================
// SERVICE
// ====================

export class MarketingCampaignService extends BaseService {
  private static instance: MarketingCampaignService;

  private constructor() {
    super();
  }

  static getInstance(): MarketingCampaignService {
    if (!MarketingCampaignService.instance) {
      MarketingCampaignService.instance = new MarketingCampaignService();
    }
    return MarketingCampaignService.instance;
  }

  // ====================
  // VALIDATION
  // ====================

  isValidTransition(
    from: string | null,
    to: string,
    category: CampaignCategory = CAMPAIGN_CATEGORY_DEFAULT,
    repairTrack?: RepairTrack | null,
  ): boolean {
    if (!from) return true;
    const allowed = transitionsFor(category, repairTrack)[from];
    return allowed ? allowed.includes(to) : false;
  }

  // ====================
  // STRUCTURAL-DUPLICATE GUARDRAIL
  // ====================

  /**
   * Builds the structural-signature Prisma `where` clause for a campaign
   * based on its scope. Two campaigns with the same signature are considered
   * duplicates and the second creation is blocked (hard 409).
   *
   * The signature is intentionally NOT keyed on campaign id — it is keyed on
   * the structural attributes that define the campaign's identity:
   *
   *   intelligence scope → scope + category + intelligence_campaign_kind +
   *                        intelligence_focus + intelligence_platform +
   *                        city + state
   *     (the "Indian Grocery / Establishment / Gold_standards / All
   *      Platforms" case — city/state null = nationwide)
   *
   *   business scope     → scope + campaign_category + business_name +
   *                        category + city + state
   *     (a specific business engagement; business_name disambiguates two
   *      different businesses in the same category/city)
   *
   *   category / city    → scope + campaign_category + category + city + state
   *     (non-intelligence aggregate scopes)
   *
   * Inactive (terminal/parked) campaigns — lost, dead, closed,
   * resolved_and_closed — are excluded so a fresh campaign can be created
   * after the prior one was killed. Re-running an active campaign should
   * produce a versioned output, not a duplicate row.
   *
   * Returns the existing active campaign if a duplicate signature is found,
   * otherwise null.
   */
  async findDuplicateCampaign(input: CampaignInput, ctx?: RequestCtx): Promise<any | null> {
    const scope = input.scope ?? 'business';
    const category = input.category ?? '';
    const city = normalizeSignatureValue(input.city);
    const state = normalizeSignatureValue(input.state);
    const campaignCategory = input.campaignCategory || CAMPAIGN_CATEGORY_DEFAULT;

    // Build the active-stage filter: stage NOT IN the inactive set. Prisma
    // `NOT` + `in` excludes both the listed stages and (because null stages
    // are impossible — `stage` has a non-null default) keeps every active
    // row.
    const activeStageFilter = { NOT: { stage: { in: [...INACTIVE_STAGES] } } };

    // Geo fields are normalized to trimmed-lowercase, so they must be
    // compared case-insensitively against the mixed-case stored values.
    const cityFilter = insensitiveSignatureFilter(city);
    const stateFilter = insensitiveSignatureFilter(state);

    let where: any;

    if (scope === 'intelligence') {
      const kind = input.intelligenceCampaignKind || 'discovery';
      const focus = input.intelligenceFocus || 'emerging';
      // intelligence_platform is a nullable varchar; normalize null/empty/
      // "all" to a single 'all' sentinel. Because the DB stores NULL for
      // nationwide, we match either NULL or the literal 'all' (case-folded
      // via equalsIgnoreCase is not available, so we compare against both).
      const platform = normalizePlatformValue(input.intelligencePlatform);
      const platformIsAll = platform === 'all';

      where = {
        scope: 'intelligence',
        category,
        intelligence_campaign_kind: kind,
        intelligence_focus: focus,
        city: cityFilter,
        state: stateFilter,
        ...(platformIsAll
          ? { OR: [{ intelligence_platform: null }, { intelligence_platform: { in: ['all', 'All', 'ALL'] } }] }
          : { intelligence_platform: input.intelligencePlatform }),
        ...activeStageFilter,
      };
      // A null state must not defeat the signature: batch-born discovery
      // campaigns launched with state=null and minted unparented twins
      // (2026-10-28). With a city present, match any state and let the caller
      // adopt the market's existing campaign.
      if (city && !state) delete (where as any).state;
    } else if (scope === 'business') {
      const businessName = normalizeSignatureValue(input.businessName);
      where = {
        scope: 'business',
        campaign_category: campaignCategory,
        category,
        city: cityFilter,
        state: stateFilter,
        // business_name is nullable; compare case-insensitively so name-case
        // variants ('Joe Plumbing' vs 'joe plumbing') still trip the
        // guardrail. Null business_name matches null.
        business_name: insensitiveSignatureFilter(businessName),
        ...activeStageFilter,
      };
    } else {
      // category / city scopes
      where = {
        scope,
        campaign_category: campaignCategory,
        category,
        city: cityFilter,
        state: stateFilter,
        ...activeStageFilter,
      };
      // directory_enrichment children are per-parent: each proving ground
      // gets its own location/category enrichment child (preflight step 9 —
      // "It attaches under this PG automatically"). The enrichment *output*
      // is still deduplicated by the (category_key, city, state) upsert in
      // LocationMarketEnrichmentService / CategoryMarketEnrichmentService,
      // so multiple per-PG children just overwrite the same shared row;
      // only the campaign rows (lineage/audit) multiply. Scoping the
      // signature by parent_campaign_id prevents one PG's enrichment child
      // from globally blocking every other PG in the same market. A null
      // parent (orphan enrichment campaign) matches null parent only, so
      // an orphan still collides with another orphan but not with a child.
      if (campaignCategory === 'directory_enrichment') {
        where.parent_campaign_id = input.parentCampaignId ?? null;
      }
    }

    try {
      const existing = await this.prisma.mkt_campaigns_list.findFirst({
        where,
        select: {
          id: true,
          display_id: true,
          scope: true,
          campaign_category: true,
          category: true,
          city: true,
          state: true,
          business_name: true,
          stage: true,
          intelligence_campaign_kind: true,
          intelligence_focus: true,
          intelligence_platform: true,
        },
        orderBy: { created_at: 'desc' },
      });
      return existing ?? null;
    } catch (error) {
      // The guardrail is best-effort on read failures — never block creation
      // because the duplicate-check query itself errored. Log and proceed.
      logger.warn('duplicate-campaign guardrail lookup failed (allowing create)', ctx, {
        error: (error as Error).message,
        scope,
        category,
      });
      return null;
    }
  }

  /**
   * Renders a human-readable label for a duplicate campaign, used in the
   * 409 response so the operator can locate the existing row.
   */
  private formatDuplicateLabel(existing: any): string {
    const parts: string[] = [];
    if (existing.scope === 'intelligence') {
      parts.push(existing.category);
      parts.push(existing.intelligence_campaign_kind);
      parts.push(existing.intelligence_focus);
      const plat = existing.intelligence_platform;
      parts.push(plat ? `${plat} platform` : 'all platforms');
      if (existing.city) parts.push(`${existing.city}${existing.state ? ', ' + existing.state : ''}`);
      else if (existing.state) parts.push(existing.state);
      else parts.push('nationwide');
    } else if (existing.scope === 'business') {
      if (existing.business_name) parts.push(existing.business_name);
      parts.push(existing.category);
      if (existing.city) parts.push(existing.city);
      if (existing.state) parts.push(existing.state);
      parts.push(`(${existing.campaign_category})`);
    } else {
      parts.push(`${existing.scope} scope`);
      parts.push(existing.category);
      if (existing.city) parts.push(existing.city);
      if (existing.state) parts.push(existing.state);
    }
    return parts.join(' · ');
  }

  // ====================
  // CREATE
  // ====================

  async createCampaign(input: CampaignInput, ctx?: RequestCtx): Promise<any> {
    const id = generateCampaignId();
    try {
      let tone = input.tone;
      if (!tone) {
        const preset = await MarketingCategoryToneService.getPresetByCategory(input.category || '');
        tone = preset?.tone || undefined;
      }

      const campaignCategory = input.campaignCategory || CAMPAIGN_CATEGORY_DEFAULT;
      const initialStage = campaignCategory === 'recovery_management' ? 'audit_identified' : 'seek';
      // profile_repair starts in 'seek' (triage) — the track is decided later

      // ─── Structural-duplicate guardrail ───────────────────────────────
      // Block creation of a second active campaign with the same structural
      // signature (scope + category + kind + focus + platform + geo, or the
      // per-scope equivalent). Re-run the existing campaign to produce a
      // versioned output instead. Inactive (dead/lost/closed) campaigns do
      // not block. See findDuplicateCampaign for the signature definition.
      // Runs before the intelligence-profile prerequisite so a duplicate
      // short-circuits the heavier profile lookup.
      const duplicate = await this.findDuplicateCampaign(input, ctx);
      if (duplicate) {
        const label = this.formatDuplicateLabel(duplicate);
        const idPart = duplicate.display_id ? ` (display_id=${duplicate.display_id})` : ` (id=${duplicate.id})`;
        const conflict = new ConflictError(
          `An active campaign with the same structural signature already exists: ${label}${idPart}, ` +
          `currently in stage "${duplicate.stage}". Re-run that campaign to produce a versioned output ` +
          `instead of creating a duplicate. If the existing campaign is no longer needed, transition it ` +
          `to dead/lost first.`,
        );
        // Migration 271 — structured handle on the duplicate so composite flows
        // (category-identification act, destination='campaign') can register
        // the identified category on the existing campaign instead of surfacing
        // a bare 409.
        (conflict as any).existingCampaignId = duplicate.id;
        throw conflict;
      }

      // Intelligence discovery prerequisite: an active establishment profile
      // must exist before a discovery campaign can be created. This enforces
      // the "establishment before discovery" architecture rule — discovery
      // without a profile runs in degraded/generic mode and produces poor
      // results with no signal to the operator (ghost-bug class).
      // See docs/LocalBiz/PLATFORM_OFFERING_ARCHITECTURE.md §1.1 + §4.2a.
      if (input.scope === 'intelligence' && input.intelligenceCampaignKind === 'discovery') {
        const { IntelligenceProfileService } = await import('./intelligence/IntelligenceProfileService.js');
        const profileService = IntelligenceProfileService.getInstance();
        // National ('__all__') discovery resolves the national profile slot —
        // reference_city NULL. The literal sentinel would cascade to the same
        // slot via misses, but mapping it here keeps resolution explicit and
        // avoids the "city contamination" warn-log.
        const isNational = isNationalSentinel(input.city);
        const resolveCity = isNational ? null : (input.city || null);
        const resolveState = isNational ? null : (input.state || null);
        const hasProfile = input.intelligenceFocus === 'gold_standards'
          ? await profileService.resolveGoldStandard(input.category || '', input.intelligencePlatform || null, resolveCity, resolveState, ctx)
          : input.intelligenceFocus === 'bronze_standards'
          // Bronze cascades city → state → nationwide: a city (stage-2) scan
          // is backed by the national bronze profile even before a city
          // profile exists (BRONZE_STANDARD_SPEC §6.1).
          ? await profileService.resolveBronzeStandard(input.category || '', input.intelligencePlatform || null, resolveCity, resolveState, ctx)
          : await profileService.resolve(input.category || '', input.intelligenceFocus as any, resolveCity, input.intelligencePlatform || null, ctx);
        if (!hasProfile) {
          const focusLabel = input.intelligenceFocus === 'gold_standards'
            ? `gold standard${input.intelligencePlatform ? ` (${input.intelligencePlatform})` : ''}`
            : `${input.intelligenceFocus}`;
          const geoLabel = isNational
            ? ' nationwide'
            : input.city ? ` in ${input.city}${input.state ? ', ' + input.state : ''}` : '';
          throw new ValidationError(
            `No active ${focusLabel} profile exists for "${input.category}"${geoLabel}. ` +
            `Run and activate an establishment campaign first — discovery requires an active profile to know what to search for. ` +
            `See the Coverage page to view profile gaps.`
          );
        }
      }

      const defaultTitle = buildDefaultCampaignTitle(input);

      const campaign = await this.prisma.mkt_campaigns_list.create({
        data: {
          id,
          display_id: input.displayId || null,
          scope: input.scope ?? 'business',
          campaign_category: campaignCategory,
          repair_track: input.repairTrack || null,
          repair_issue_type: normalizeRepairIssueType(input.repairIssueType),
          title: input.title || defaultTitle || null,
          business_name: input.businessName || null,
          category: input.category || '',
          secondary_categories: (input.secondaryCategories ?? []) as any,
          city: input.city || '',
          state: normalizeReferenceState(input.state) || null,
          neighborhood: input.neighborhood || null,
          contact_method: input.contactMethod || null,
          contact_info: input.contactInfo || null,
          phone: input.phone || null,
          whatsapp_number: input.whatsappNumber || null,
          email: input.email || null,
          website_url: input.websiteUrl || null,
          social_profiles: (input.socialProfiles ?? undefined) as any,
          owner_names: (input.ownerNames ?? undefined) as any,
          phones: (input.phones ?? undefined) as any,
          address_line1: input.addressLine1 || null,
          address_line2: input.addressLine2 || null,
          address_city: input.addressCity || null,
          address_state: input.addressState || null,
          address_zip: input.addressZip || null,
          address_country: input.addressCountry || null,
          directory_profiles: (input.directoryProfiles ?? undefined) as any,
          // Migration 296 — verified opening hours ride the campaign leg.
          business_hours: (input.businessHours ?? undefined) as any,
          gbp_claimed: input.directoryProfiles
            ? (input.directoryProfiles.find((p) => p.platform.toLowerCase() === 'google')?.claim_status === 'claimed') || input.gbpClaimed || false
            : input.gbpClaimed || false,
          unaddressed_reviews: input.directoryProfiles
            ? (input.directoryProfiles.find((p) => p.platform.toLowerCase() === 'google')?.review_count ?? input.unaddressedReviews ?? 0)
            : input.unaddressedReviews || 0,
          last_review_date: input.lastReviewDate || null,
          has_website: input.websiteUrl ? 'yes' : (input.hasWebsite || null),
          nap_consistent: input.napConsistent ?? null,
          estimated_tier: input.estimatedTier || null,
          estimated_fee_cents: input.estimatedFeeCents || 0,
          pain_score: input.painScore || 0,
          tone: tone || null,
          retainer: input.retainer || null,
          attributes: input.attributes || [],
          assigned_to: input.assignedTo || null,
          notes: input.notes || null,
          parent_campaign_id: input.parentCampaignId || null,
          business_prospect_id: input.businessProspectId || null,
          tenant_id: input.tenantId || null,
          stage: initialStage,
          stage_entered_at: new Date(),
          // Intelligence scope fields (Sprint 3 — Migration 200)
          intelligence_focus: input.intelligenceFocus || 'emerging',
          intelligence_zip_codes: input.intelligenceZipCodes || null,
          intelligence_search_radius_miles: (input.intelligenceSearchRadiusMiles ?? null) as any,
          intelligence_campaign_kind: input.intelligenceCampaignKind || 'discovery',
          intelligence_platform: input.intelligencePlatform || null,
          business_origin_country: input.businessOriginCountry || null,
          business_origin_region: input.businessOriginRegion || null,
          // Migration 253 — GAP-E3 discovery context handoff
          discovery_context: (input.discoveryContext ?? null) as any,
          intelligence_run_id: input.intelligenceRunId || null,
          seek_batch_id: input.seekBatchId || null,
        },
      });

      await this.logStageTransition({
        campaignId: id,
        fromStage: null,
        toStage: initialStage,
        triggerType: 'system',
        changedBy: input.assignedTo,
      });

      logger.info('Marketing campaign created', ctx, { campaignId: id, businessName: input.businessName });

      // Sprint 3: evaluate pain_score fallback for hot-prospect flagging
      try {
        const { MarketingHotProspectService } = await import('./MarketingHotProspectService.js');
        await MarketingHotProspectService.getInstance().evaluatePainScoreFallback(id, ctx);
      } catch (fbErr) {
        logger.error('pain_score fallback eval failed (best-effort)', ctx, { error: (fbErr as Error).message, campaignId: id });
      }

      return campaign;
    } catch (error) {
      logger.error('Failed to create marketing campaign', ctx, { error: (error as Error).message, businessName: input.businessName });
      throw this.handleError(error, ctx);
    }
  }

  // ====================
  // PROVING GROUND — CHILD ATTACHMENT (spec §4.2)
  // ====================

  /**
   * Attach an intelligence discovery campaign as a child of a proving-ground
   * parent. Guards (spec §4.2):
   * - parent must exist and have campaign_category = 'proving_ground'
   * - child must exist and have scope = 'intelligence'
   * - child must be a discovery prospect run — intelligence_campaign_kind =
   *   'discovery' and intelligence_focus ∈ {emerging, competitive}.
   *   Establishment / gold-standards runs produce profiles, not prospects,
   *   and are often state/nationwide-scoped — they are excluded from the
   *   tree entirely.
   * - child must not already be parented — one proving ground owns the tree
   */
  async attachChildCampaign(
    parentId: string,
    childId: string,
    ctx?: RequestCtx,
  ): Promise<{ attached: true; parentId: string; childId: string }> {
    try {
      const parent = await this.prisma.mkt_campaigns_list.findUnique({
        where: { id: parentId },
      });
      if (!parent) {
        throw new NotFoundError(`Parent campaign ${parentId} not found`);
      }
      if ((parent.campaign_category as string | null) !== 'proving_ground') {
        throw new ConflictError('parent_not_proving_ground');
      }

      const child = await this.prisma.mkt_campaigns_list.findUnique({
        where: { id: childId },
      });
      if (!child) {
        throw new NotFoundError(`Child campaign ${childId} not found`);
      }

      // Branch on campaign_category first: directory_enrichment children
      // (category/city-scope enrichment campaigns) attach without the
      // intelligence kind/focus checks — they carry no intelligence_* fields.
      // Business-scope children attach only on geography-free (mixed) PGs —
      // a city-scope PG's members come through the queue, not direct attach
      // (culture-fit §6.5). All other children must be intelligence-scope
      // discovery runs.
      const childCategory = (child.campaign_category as string | null) || 'review_management';
      const childScope = child.scope as string | null;
      if (childScope === 'business') {
        if (parent.city) {
          throw new ValidationError('business_children_require_geography_free_pg');
        }
      } else if (childCategory !== 'directory_enrichment') {
        if (childScope !== 'intelligence') {
          throw new ValidationError('child_not_intelligence_scope');
        }
        const childKind = (child.intelligence_campaign_kind as string | null) || 'discovery';
        const childFocus = (child.intelligence_focus as string | null) || 'emerging';
        if (childKind !== 'discovery' || (childFocus !== 'emerging' && childFocus !== 'competitive')) {
          throw new ValidationError('child_not_discovery_prospect_run');
        }
        // Market compliance — the attach picker can no longer parent another
        // market's discovery run to this PG (see assertChildMarketMatchesParent).
        assertChildMarketMatchesParent(parent, child);
      } else if (childScope !== 'category' && childScope !== 'city') {
        // Enrichment children are category- or city-scope only.
        throw new ValidationError('child_not_enrichment_scope');
      }
      if (child.parent_campaign_id) {
        // Idempotent: re-attaching a child to its existing parent is a no-op
        // success. This lets the governed attach endpoint be called as a
        // belt-and-suspenders validation after a create passthrough already
        // stamped parent_campaign_id, and tolerates retries/double-clicks
        // without surfacing a 409. A child parented to a DIFFERENT campaign
        // is still a real conflict.
        if (child.parent_campaign_id === parentId) {
          logger.info('attachChildCampaign: already attached (idempotent)', ctx, { parentId, childId });
          return { attached: true, parentId, childId };
        }
        throw new ConflictError('child_already_parented');
      }

      await this.prisma.mkt_campaigns_list.update({
        where: { id: childId },
        data: { parent_campaign_id: parentId },
      });

      logger.info('attachChildCampaign: attached', ctx, { parentId, childId });
      return { attached: true, parentId, childId };
    } catch (error) {
      logger.error('Failed to attach child campaign', ctx, { error: (error as Error).message });
      throw this.handleError(error, ctx);
    }
  }

  /**
   * Detach a child campaign from its proving-ground parent.
   */
  async detachChildCampaign(
    childId: string,
    ctx?: RequestCtx,
  ): Promise<{ detached: true; childId: string }> {
    try {
      const child = await this.prisma.mkt_campaigns_list.findUnique({
        where: { id: childId },
      });
      if (!child) {
        throw new NotFoundError(`Child campaign ${childId} not found`);
      }
      if (!child.parent_campaign_id) {
        throw new ConflictError('child_not_parented');
      }
      await this.prisma.mkt_campaigns_list.update({
        where: { id: childId },
        data: { parent_campaign_id: null },
      });
      logger.info('detachChildCampaign: detached', ctx, { childId, parentId: child.parent_campaign_id });
      return { detached: true, childId };
    } catch (error) {
      logger.error('Failed to detach child campaign', ctx, { error: (error as Error).message });
      throw this.handleError(error, ctx);
    }
  }

  /**
   * Promote an intelligence discovery campaign into a proving-ground tree
   * (spec §4.2 / §7 — the "Create" + "Attach" steps in one action).
   *
   * Creates the city-scope proving_ground parent — or reuses the existing
   * active one when a matching city+category workspace already exists (the
   * merge case: emerging + competitive discovery runs for the same market
   * folding into one proving ground). The source campaign plus any
   * mergeCampaignIds are attached via attachChildCampaign, so all its
   * guards (intelligence scope, unparented) apply per child; failures are
   * collected in `skipped` rather than aborting the whole promotion.
   *
   * `category` may be overridden to an umbrella value (e.g. 'Grocery') when
   * the merge spans ethnic sub-categories; `city`/`state` default from the
   * source campaign.
   */
  async promoteToProvingGround(
    sourceId: string,
    input: {
      title?: string;
      scope?: 'city' | 'category';
      category?: string;
      city?: string;
      state?: string;
      mergeCampaignIds?: string[];
    } = {},
    ctx?: RequestCtx,
  ): Promise<{
    provingGround: any;
    reusedExisting: boolean;
    attached: string[];
    skipped: Array<{ id: string; reason: string }>;
    domainExpanded: { categories: string[]; geos: Array<{ city: string; state: string | null }> };
  }> {
    try {
      const source = await this.prisma.mkt_campaigns_list.findUnique({
        where: { id: sourceId },
      });
      if (!source) {
        throw new NotFoundError(`Source campaign ${sourceId} not found`);
      }
      if ((source.scope as string | null) !== 'intelligence') {
        throw new ValidationError('source_not_intelligence_scope');
      }
      if (source.parent_campaign_id) {
        throw new ConflictError('source_already_parented');
      }
      // Only discovery prospect runs (emerging / competitive focus) may
      // *originate* or merge into a proving ground — they carry the
      // market's candidate businesses. Establishment runs produce the
      // profile, not prospects, and are often state/nationwide-scoped
      // (city null); the PG already consumes the profile their activation
      // produces (profile_activated market enrichment), so the campaign
      // container adds nothing to the tree. attachChildCampaign enforces
      // the same discovery-only guard for children.
      const sourceKind = (source.intelligence_campaign_kind as string | null) || 'discovery';
      const sourceFocus = (source.intelligence_focus as string | null) || 'emerging';
      if (sourceKind !== 'discovery' || (sourceFocus !== 'emerging' && sourceFocus !== 'competitive')) {
        throw new ValidationError('source_not_discovery_prospect_run');
      }

      let pgScope = input.scope ?? 'city';
      if (pgScope !== 'city' && pgScope !== 'category') {
        throw new ValidationError('scope must be city or category');
      }
      const category = (input.category ?? source.category ?? '').trim();
      let city = (input.city ?? source.city ?? '').trim();
      let state = (input.state ?? source.state ?? '').trim();
      // National discovery sources carry the '__all__' sentinel — a scope
      // marker, not a market. A proving ground is a market deployment
      // workspace, so the sentinel never becomes a city-scope PG anchor: it
      // maps to the geography-free category-scope umbrella instead (category
      // PGs legitimately span cities, §6.5). An explicit real input.city
      // still lets the operator deploy a national run into a chosen market.
      if (isNationalSentinel(city)) {
        pgScope = 'category';
        city = '';
        state = '';
      }
      // A sentinel state with a real city is malformed input — never stored.
      if (isNationalSentinel(state)) state = '';
      // Scope-conditional requirements (PG scope flex, culture-fit §6.5):
      // category is the market identity — required for both scopes. city is
      // only required for a city-scope PG; a category-scope PG legitimately
      // spans cities.
      if (!category) {
        throw new ValidationError('category is required to create a proving ground');
      }
      if (pgScope === 'city' && !city) {
        throw new ValidationError('city is required to create a city-scope proving ground');
      }

      // Reuse an existing active proving ground for this signature rather
      // than tripping the structural-duplicate guardrail — promoting a
      // second discovery run for the same market is a merge, not a
      // duplicate create.
      let provingGround = await this.findDuplicateCampaign(
        { scope: pgScope, campaignCategory: 'proving_ground', category, city, state },
        ctx,
      );
      const reusedExisting = !!provingGround;
      if (!provingGround) {
        provingGround = await this.createCampaign({
          scope: pgScope,
          campaignCategory: 'proving_ground',
          category,
          city: city || undefined,
          state: state || undefined,
          title: input.title,
        }, ctx);
      }

      const attachIds = [
        sourceId,
        ...(input.mergeCampaignIds ?? []).filter((id) => id !== sourceId),
      ];
      const attached: string[] = [];
      const skipped: Array<{ id: string; reason: string }> = [];
      for (const childId of attachIds) {
        try {
          await this.attachChildCampaign(provingGround.id, childId, ctx);
          attached.push(childId);
        } catch (err: any) {
          skipped.push({ id: childId, reason: err?.message || String(err) });
        }
      }

      // Migration 283 — merged runs widen the PG's declared domain: their
      // categories flow into secondary_categories, their geos into
      // member_geos (umbrella + multi-city PGs describe what they contain).
      let domainExpanded: { categories: string[]; geos: Array<{ city: string; state: string | null }> } = {
        categories: [],
        geos: [],
      };
      if (attached.length > 0) {
        const attachedCampaigns = await this.prisma.mkt_campaigns_list.findMany({
          where: { id: { in: attached } },
          select: { category: true, city: true, state: true },
        });
        domainExpanded = await this.expandProvingGroundDomain(provingGround, attachedCampaigns);
        if (domainExpanded.categories.length || domainExpanded.geos.length) {
          provingGround = {
            ...provingGround,
            secondary_categories: [
              ...(provingGround.secondary_categories ?? []),
              ...domainExpanded.categories,
            ],
            member_geos: [
              ...((Array.isArray(provingGround.member_geos) ? provingGround.member_geos : []) as unknown[]),
              ...domainExpanded.geos,
            ],
          };
        }
      }

      logger.info('promoteToProvingGround: completed', ctx, {
        sourceId,
        provingGroundId: provingGround.id,
        reusedExisting,
        attachedCount: attached.length,
        skippedCount: skipped.length,
        domainExpanded: domainExpanded.categories.length + domainExpanded.geos.length,
      });
      return { provingGround, reusedExisting, attached, skipped, domainExpanded };
    } catch (error) {
      logger.error('Failed to promote campaign to proving ground', ctx, { error: (error as Error).message, sourceId });
      throw this.handleError(error, ctx);
    }
  }

  /**
   * Queue-list PG initiation (Migration 282, culture-fit §5.5/§6.5): group
   * selected queue entries directly into a proving ground — no intelligence
   * discovery intermediary. Creates (or reuses) the PG campaign and stamps
   * `mkt_prospect_queue.proving_ground_id` on each entry. Entries keep their
   * `source_campaign_id` discovery provenance; the new column marks PG
   * membership. Every linkage reader treats the two columns with OR
   * semantics, so dual-linked rows never double-count.
   *
   * Re-grouping is a move: stamping overwrites a prior proving_ground_id.
   */
  /**
   * PG domain expansion (Migration 283 — describe + auto-expand). A proving
   * ground's constraint domain is two axes:
   *   categories = category ∪ secondary_categories
   *   geos       = {city,state} ∪ member_geos   (only when the anchor city is
   *                set — a geography-free PG's geo domain is unconstrained)
   * Members that arrive out-of-domain are never rejected — the domain widens
   * to describe them. Returns what was appended so callers can report it.
   */
  private async expandProvingGroundDomain(
    pg: {
      id: string;
      category?: string | null;
      city?: string | null;
      state?: string | null;
      secondary_categories?: string[] | null;
      member_geos?: unknown;
    },
    members: Array<{ category?: string | null; city?: string | null; state?: string | null }>,
  ): Promise<{ categories: string[]; geos: Array<{ city: string; state: string | null }> }> {
    const norm = (v?: string | null) => (v ?? '').trim().toLowerCase();

    const existingCats = new Set(
      [pg.category, ...(pg.secondary_categories ?? [])].map(norm).filter(Boolean),
    );
    const newCategories: string[] = [];
    const seenCats = new Set<string>();
    for (const m of members) {
      const c = (m.category ?? '').trim();
      const key = norm(c);
      if (key && !existingCats.has(key) && !seenCats.has(key)) {
        seenCats.add(key);
        newCategories.push(c);
      }
    }

    const newGeos: Array<{ city: string; state: string | null }> = [];
    // A '__all__' anchor is the national scope marker, not a market — treat
    // it like a geography-free PG (unconstrained geo domain) so the sentinel
    // never lands in member_geos.
    if (norm(pg.city) && !isNationalSentinel(pg.city)) {
      const geoKey = (city?: string | null, state?: string | null) =>
        `${norm(city)}|${norm(state)}`;
      const declared = new Set<string>([
        geoKey(pg.city, pg.state),
        ...((Array.isArray(pg.member_geos) ? pg.member_geos : []) as Array<{
          city?: string;
          state?: string | null;
        }>).map((g) => geoKey(g.city, g.state)),
      ]);
      const seenGeos = new Set<string>();
      for (const m of members) {
        const city = (m.city ?? '').trim();
        const state = (m.state ?? '').trim();
        const key = geoKey(city, state);
        if (norm(city) && !isNationalSentinel(city) && !declared.has(key) && !seenGeos.has(key)) {
          seenGeos.add(key);
          newGeos.push({ city, state: state || null });
        }
      }
    }

    if (newCategories.length === 0 && newGeos.length === 0) {
      return { categories: [], geos: [] };
    }
    const memberGeos = [
      ...((Array.isArray(pg.member_geos) ? pg.member_geos : []) as unknown[]),
      ...newGeos,
    ];
    await this.prisma.mkt_campaigns_list.update({
      where: { id: pg.id },
      data: {
        secondary_categories: [...(pg.secondary_categories ?? []), ...newCategories] as any,
        member_geos: (memberGeos.length ? memberGeos : null) as any,
        updated_at: new Date(),
      },
    });
    return { categories: newCategories, geos: newGeos };
  }

  async groupQueueEntriesIntoProvingGround(
    input: {
      queueEntryIds: string[];
      // Explicit add-to-existing target (populated-PG adds). When omitted the
      // anchor signature is derived and findDuplicateCampaign decides
      // create-vs-reuse.
      provingGroundId?: string;
      title?: string;
      scope?: 'city' | 'category';
      category?: string;
      city?: string;
      state?: string;
    },
    ctx?: RequestCtx,
  ): Promise<{
    provingGround: any;
    reusedExisting: boolean;
    stamped: number;
    notFound: string[];
    domainExpanded: { categories: string[]; geos: Array<{ city: string; state: string | null }> };
  }> {
    try {
      const entryIds = [...new Set(input.queueEntryIds)];
      if (entryIds.length === 0) {
        throw new ValidationError('queueEntryIds is required');
      }

      const entries = await this.prisma.mkt_prospect_queue.findMany({
        where: { id: { in: entryIds } },
        select: { id: true, category: true, city: true, state: true },
      });
      const foundIds = new Set(entries.map((e) => e.id));
      const notFound = entryIds.filter((id) => !foundIds.has(id));

      let provingGround: any;
      let reusedExisting = false;
      if (input.provingGroundId) {
        provingGround = await this.prisma.mkt_campaigns_list.findUnique({
          where: { id: input.provingGroundId },
        });
        if (!provingGround) {
          throw new NotFoundError(`Proving ground ${input.provingGroundId} not found`);
        }
        if (provingGround.campaign_category !== 'proving_ground') {
          throw new ValidationError('target_not_proving_ground');
        }
        reusedExisting = true;
      } else {
        // Defaults: operator input wins; otherwise the most common non-empty
        // value across the grouped entries (a queue group usually shares a
        // market — city or category may still vary).
        const modal = (values: Array<string | null>): string => {
          const counts = new Map<string, number>();
          for (const v of values) {
            const t = (v ?? '').trim();
            if (t) counts.set(t, (counts.get(t) ?? 0) + 1);
          }
          return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
        };
        const category = (input.category ?? '').trim() || modal(entries.map((e) => e.category));
        // Queue entries carry real cities by contract (national discovery
        // writes per-candidate city/state), but guard anyway — '__all__' is
        // a scope marker, never a PG anchor. A sentinel-derived or
        // sentinel-passed city collapses to blank → category-scope umbrella.
        const cityRaw = (input.city ?? '').trim() || modal(entries.map((e) => e.city));
        const city = isNationalSentinel(cityRaw) ? '' : cityRaw;
        const stateRaw = (input.state ?? '').trim() || modal(entries.map((e) => e.state));
        const state = city ? stateRaw : (isNationalSentinel(stateRaw) ? '' : stateRaw);
        const pgScope = input.scope ?? (city ? 'city' : 'category');
        if (pgScope !== 'city' && pgScope !== 'category') {
          throw new ValidationError('scope must be city or category');
        }
        if (!category) {
          throw new ValidationError('category is required to create a proving ground');
        }
        if (pgScope === 'city' && !city) {
          throw new ValidationError('city is required to create a city-scope proving ground');
        }

        provingGround = await this.findDuplicateCampaign(
          { scope: pgScope, campaignCategory: 'proving_ground', category, city, state },
          ctx,
        );
        reusedExisting = !!provingGround;
        if (!provingGround) {
          provingGround = await this.createCampaign({
            scope: pgScope,
            campaignCategory: 'proving_ground',
            category,
            city: city || undefined,
            state: state || undefined,
            title: input.title,
          }, ctx);
        }
      }

      // Domain auto-expand — grouped entries outside the declared domain
      // widen it rather than being rejected (soft gate is the caller's UI).
      const domainExpanded = await this.expandProvingGroundDomain(provingGround, entries);
      if (domainExpanded.categories.length || domainExpanded.geos.length) {
        provingGround = {
          ...provingGround,
          secondary_categories: [
            ...(provingGround.secondary_categories ?? []),
            ...domainExpanded.categories,
          ],
          member_geos: [
            ...((Array.isArray(provingGround.member_geos) ? provingGround.member_geos : []) as unknown[]),
            ...domainExpanded.geos,
          ],
        };
      }

      const stampResult = entries.length > 0
        ? await this.prisma.mkt_prospect_queue.updateMany({
            where: { id: { in: [...foundIds] } },
            data: { proving_ground_id: provingGround.id, updated_at: new Date() },
          })
        : { count: 0 };

      logger.info('groupQueueEntriesIntoProvingGround: completed', ctx, {
        provingGroundId: provingGround.id,
        reusedExisting,
        stamped: stampResult.count,
        notFound: notFound.length,
        domainExpanded: domainExpanded.categories.length + domainExpanded.geos.length,
      });
      return {
        provingGround,
        reusedExisting,
        stamped: stampResult.count,
        notFound,
        domainExpanded,
      };
    } catch (error) {
      logger.error('Failed to group queue entries into proving ground', ctx, {
        error: (error as Error).message,
      });
      throw this.handleError(error, ctx);
    }
  }

  /**
   * Append a mid-run gap entry to the campaign's gap_log (Migration 262,
   * spec §4.5). The gap log is a chronological incident record — entries
   * are append-only; corrections are new entries, not edits.
   */
  async appendGapLog(
    campaignId: string,
    entry: {
      field: string;
      description: string;
      severity: 'critical' | 'important' | 'minor';
      resolver: 'self' | 'staff' | 'developer';
    },
    ctx?: RequestCtx,
  ): Promise<{ id: string; entry: any }> {
    try {
      const campaign = await this.prisma.mkt_campaigns_list.findUnique({
        where: { id: campaignId },
        select: { id: true, gap_log: true },
      });
      if (!campaign) {
        throw new NotFoundError(`Campaign ${campaignId} not found`);
      }
      const record = {
        timestamp: new Date().toISOString(),
        field: entry.field,
        description: entry.description,
        severity: entry.severity,
        resolver: entry.resolver,
        logged_by: ctx?.userId ?? 'unknown',
      };
      const existing = Array.isArray(campaign.gap_log) ? (campaign.gap_log as any[]) : [];
      await this.prisma.mkt_campaigns_list.update({
        where: { id: campaignId },
        data: { gap_log: [...existing, record] },
      });
      logger.info('appendGapLog: appended', ctx, { campaignId, field: entry.field, severity: entry.severity });
      return { id: campaignId, entry: record };
    } catch (error) {
      logger.error('Failed to append gap log', ctx, { error: (error as Error).message, campaignId });
      throw this.handleError(error, ctx);
    }
  }

  // ====================
  // READ
  // ====================

  async getCampaign(id: string, ctx?: RequestCtx): Promise<any | null> {
    try {
      const campaign = await this.prisma.mkt_campaigns_list.findUnique({
        where: { id },
        include: {
          mkt_audits_list: { orderBy: { created_at: 'desc' } },
          mkt_files_list: { orderBy: { uploaded_at: 'desc' } },
          mkt_stage_history_list: { orderBy: { changed_at: 'desc' }, take: 20 },
          parent: { select: { id: true, business_name: true, category: true, city: true, scope: true, stage: true } },
          mkt_campaigns_list_parent_campaign_idTomkt_campaigns_list: {
            // Migration 262 — title/category/city added: proving-ground
            // children are intelligence campaigns whose identity is
            // title + category + city (business_name is null).
            // _count.mkt_audits_list surfaces whether each child has been
            // executed (an audit row is the authoritative "ran" signal —
            // enrichment campaigns stay at stage='seek' after a run, and
            // the directory_category_enrichment row may not exist yet, so
            // the proving-ground Sentiment flow uses audit_count to mark a
            // lane green instead of relying on stage or the markets API).
            select: {
              id: true, business_name: true, title: true, category: true, city: true, scope: true, stage: true, created_at: true,
              _count: { select: { mkt_audits_list: true } },
            },
            orderBy: { created_at: 'desc' },
          },
          mkt_outreach_log: { orderBy: { contact_date: 'desc' }, take: 20 },
        },
      });
      if (!campaign) return null;

      const service_category_label = await MarketingServiceCategoryService.getLabel(
        campaign.service_category || '',
        ctx,
      );
      // Normalize Prisma relation keys to the client-expected names so the
      // campaign detail page's Audits / Files / Stage History tabs render.
      // Without this, the raw `mkt_audits_list` / `mkt_files_list` /
      // `mkt_stage_history_list` keys are dropped at the web client boundary
      // (which expects `audits` / `files` / `stage_history`) and the tabs
      // appear empty for every campaign.
      const {
        mkt_audits_list,
        mkt_files_list,
        mkt_stage_history_list,
        mkt_campaigns_list_parent_campaign_idTomkt_campaigns_list: children,
        mkt_outreach_log,
        parent,
        ...rest
      } = campaign as any;

      let audits = mkt_audits_list ?? [];

      // Sibling audit inheritance: a non-primary sibling shares the same
      // business prospect as the primary, but the business_analysis audit
      // (and category/city audits) live on the primary's row. This is a
      // per-platform merge — the sibling CAN carry audits of its own (a
      // PB-08 sibling's website_positioning audit, queue stubs), so the old
      // audits.length===0 gate blocked inheritance for exactly the siblings
      // that need it: the opener/header/closer readers all gate on a real
      // business_analysis audit that only the primary holds. The sibling's
      // own audit wins for any platform it covers with a REAL audit (a
      // business_analysis stub is a placeholder, not coverage); platforms
      // it lacks are inherited from the primary sibling and tagged
      // `inherited: true` so the UI can distinguish them.
      const isNonPrimarySibling =
        rest.business_prospect_id && rest.is_primary_sibling === false;
      if (isNonPrimarySibling) {
        const coveredPlatforms = new Set(
          audits
            .filter((a: any) => !isStubBusinessAnalysisAudit(a))
            .map((a: any) => a.platform),
        );
        const inherited = (await this.loadPrimarySiblingAudits(
          rest.business_prospect_id,
          rest.id,
          ctx,
        )).filter((a: any) => !coveredPlatforms.has(a.platform));
        if (inherited.length > 0) {
          audits = [
            ...audits,
            ...inherited.map((a: any) => ({ ...a, inherited: true })),
          ];
          // Newest-first so .find(platform) consumers pick the freshest
          // audit of each platform and the Audits tab reads chronologically.
          audits.sort(
            (a: any, b: any) =>
              new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
          );
        }
      }

      // Resolve the declared archetype for this campaign (from its
      // operator-accepted triage result's playbook) so the detail header can
      // show the A1–A6 badge. Mirrors listCampaigns' batch resolution.
      const declaredArchetype = await this.resolveDeclaredArchetypes([rest.id], ctx);
      const archetypeInfo = declaredArchetype.get(rest.id);

      // Proving-ground awareness for business-scope campaigns (Migration 262):
      // a business campaign created from a prospect queue entry whose source
      // campaign lives in a proving-ground tree should surface a "View
      // Proving Ground" link, mirroring the intelligence-discovery detail page.
      // The link is resolved via the prospect queue entry's source_campaign_id
      // — either the source is the PG itself (city/category scope,
      // campaign_category='proving_ground') or it is an intelligence discovery
      // child whose parent_campaign_id is the PG.
      const provingGround = rest.scope === 'business'
        ? await this.resolveBusinessProvingGround(rest.id, ctx)
        : null;

      // Sibling/audit-surface awareness for the Owner Report panel.
      // isPrimarySibling only marks the first-created sibling — it doesn't
      // say whether OTHERS exist (a lone primary is common, e.g. a
      // discovery-derived prospect). The three flags let the panel skip its
      // /prospect-report probe only when NO campaign in the prospect group
      // can produce a chapter:
      //   hasAudit        — THIS campaign's own audit rows carry a reportable
      //                     audit (full business_analysis / website_positioning
      //                     only — stub sources like discovery_scan and
      //                     other platforms like cat-id never count; read
      //                     off mkt_audits_list BEFORE inheritance so an
      //                     inherited primary audit doesn't mark a sibling);
      //   siblingHasAudit — ANY business-scope campaign in the prospect
      //                     group (self included) carries one;
      //   hasSiblings     — at least one OTHER sibling exists.
      // Probe failure leaves the flags undefined → the client falls back to
      // inspecting `audits` or probes anyway (fetch beats a wrong silence).
      let hasAudit: boolean | undefined;
      let siblingHasAudit: boolean | undefined;
      let hasSiblings: boolean | undefined;
      if (rest.scope === 'business') {
        try {
          const { auditIsReportable, REPORTABLE_AUDIT_SOURCES } =
            await import('./ProspectReportService');
          hasAudit = (mkt_audits_list ?? []).some(auditIsReportable);
          if (rest.business_prospect_id) {
            const siblings = await this.prisma.mkt_campaigns_list.findMany({
              where: {
                business_prospect_id: rest.business_prospect_id,
                scope: 'business',
              } as any,
              select: { id: true },
            });
            hasSiblings = siblings.some((s: any) => s.id !== rest.id);
            const siblingAudits = await this.prisma.mkt_audits_list.findMany({
              where: {
                campaign_id: { in: siblings.map((s: any) => s.id as string) },
                platform: { in: REPORTABLE_AUDIT_SOURCES },
              },
              select: { platform: true, audit_data: true },
            });
            siblingHasAudit = siblingAudits.some(auditIsReportable);
          } else {
            // No prospect group — this campaign IS the whole sibling set.
            hasSiblings = false;
            siblingHasAudit = hasAudit;
          }
        } catch (probeError) {
          logger.warn('Owner-report audit-surface probe failed', ctx, {
            error: (probeError as Error).message,
            campaignId: rest.id,
          });
        }
      }

      // A prospect derived from a discovery scan keeps its candidate's suggested
      // categories on the parent's discovery audit, not on this row. Merge them
      // into the response only (read-only; the stored discovery_context is unchanged).
      let discoveryContext = rest.discovery_context ?? null;
      if (rest.parent_campaign_id && !discoveryContext?.suggested_categories) {
        try {
          const parentScan = await this.prisma.mkt_audits_list.findFirst({
            where: { campaign_id: rest.parent_campaign_id, platform: 'intelligence_discovery' },
            orderBy: { created_at: 'desc' },
            select: { audit_data: true },
          });
          const norm = (v: unknown) => String(v ?? '').trim().toLowerCase();
          const match = ((parentScan?.audit_data as any)?.discovered_businesses ?? []).find(
            (b: any) => norm(b.business_name) === norm(rest.business_name) && norm(b.city) === norm(rest.city),
          );
          if (Array.isArray(match?.suggested_categories)) {
            discoveryContext = { ...(discoveryContext ?? {}), suggested_categories: match.suggested_categories };
          }
        } catch (scanError) {
          logger.warn('Parent discovery suggestion merge failed', ctx, {
            error: (scanError as Error).message,
            campaignId: rest.id,
          });
        }
      }

      return {
        ...rest,
        discovery_context: discoveryContext,
        audits,
        files: mkt_files_list ?? [],
        stage_history: mkt_stage_history_list ?? [],
        outreach_log: mkt_outreach_log ?? [],
        parent_campaign: parent ?? null,
        children: (children ?? []).map((c: any) => {
          const { _count, ...childRest } = c;
          return { ...childRest, audit_count: _count?.mkt_audits_list ?? 0 };
        }),
        service_category_label,
        proving_ground: provingGround,
        // Surface sibling grouping + archetype in camelCase so the detail
        // page header can disambiguate siblings (matches listCampaigns).
        businessProspectId: rest.business_prospect_id ?? null,
        isPrimarySibling: rest.is_primary_sibling ?? false,
        hasSiblings,
        hasAudit,
        siblingHasAudit,
        engagementCycle: rest.engagement_cycle ?? 1,
        archetype: archetypeInfo?.archetype ?? null,
        archetypeLabel: archetypeInfo?.archetypeLabel ?? null,
      };
    } catch (error) {
      logger.error('Failed to get campaign', ctx, { error: (error as Error).message, campaignId: id });
      throw this.handleError(error, ctx);
    }
  }

  /**
   * Resolve the proving ground a business-scope campaign belongs to, if any.
   *
   * A business campaign is "in a PG promotion queue" when it was created from
   * a prospect queue entry whose `source_campaign_id` lives in a proving-ground
   * tree — either the source is the PG itself (city/category scope,
   * campaign_category='proving_ground') or it is an intelligence discovery
   * child whose `parent_campaign_id` is the PG. Returns a minimal lineage
   * summary (id + label fields) so the detail header can render a "View
   * Proving Ground" link, or null when the campaign is not PG-affiliated.
   *
   * Best-effort: any lookup failure logs and returns null so the detail page
   * still renders without the link.
   */
  private async resolveBusinessProvingGround(
    campaignId: string,
    ctx?: RequestCtx,
  ): Promise<{ id: string; business_name: string | null; title?: string | null; category?: string | null; city?: string | null; scope: string; stage: string } | null> {
    const pgSelect = {
      id: true, business_name: true, title: true, category: true, city: true,
      scope: true, stage: true, campaign_category: true,
    } as const;
    try {
      const queueEntry = await this.prisma.mkt_prospect_queue.findFirst({
        where: { processed_campaign_id: campaignId },
        select: { source_campaign_id: true, proving_ground_id: true },
      });

      // Queue-list initiation (Migration 282): the entry carries the PG id
      // directly — resolve it without walking the discovery-source chain.
      if (queueEntry?.proving_ground_id) {
        const pg = await this.prisma.mkt_campaigns_list.findUnique({
          where: { id: queueEntry.proving_ground_id },
          select: pgSelect,
        });
        if (pg?.campaign_category === 'proving_ground') {
          const { campaign_category, ...lineage } = pg as any;
          return lineage;
        }
      }

      if (queueEntry?.source_campaign_id) {
        const source = await this.prisma.mkt_campaigns_list.findUnique({
          where: { id: queueEntry.source_campaign_id },
          select: {
            id: true, scope: true, campaign_category: true, parent_campaign_id: true,
            business_name: true, title: true, category: true, city: true, stage: true,
          },
        });

        // Source is the PG itself (city/category scope proving ground).
        if (source?.campaign_category === 'proving_ground') {
          return {
            id: source.id, business_name: source.business_name, title: source.title,
            category: source.category, city: source.city, scope: source.scope, stage: source.stage,
          };
        }

        // Source is an intelligence discovery child of a PG — resolve the parent
        // and verify it is actually a proving ground before surfacing the link.
        if (source?.parent_campaign_id) {
          const parent = await this.prisma.mkt_campaigns_list.findUnique({
            where: { id: source.parent_campaign_id },
            select: pgSelect,
          });
          if (parent?.campaign_category === 'proving_ground') {
            const { campaign_category, ...lineage } = parent as any;
            return lineage;
          }
        }
      }

      // Parent-chain fallback: business campaigns linked to the tree via
      // parent_campaign_id have no queue entry — derive flows create
      // business grandchildren under intelligence children, and mixed-PG
      // direct attach puts business campaigns straight under the PG.
      // Walk up to 2 hops (campaign → parent → grandparent).
      const self = await this.prisma.mkt_campaigns_list.findUnique({
        where: { id: campaignId },
        select: { parent_campaign_id: true },
      });
      let hopId = self?.parent_campaign_id ?? null;
      for (let depth = 0; depth < 2 && hopId; depth++) {
        const hop = await this.prisma.mkt_campaigns_list.findUnique({
          where: { id: hopId },
          select: { ...pgSelect, parent_campaign_id: true },
        });
        if (!hop) break;
        if (hop.campaign_category === 'proving_ground') {
          const { campaign_category, parent_campaign_id, ...lineage } = hop as any;
          return lineage;
        }
        hopId = (hop as any).parent_campaign_id ?? null;
      }

      return null;
    } catch (error) {
      logger.warn('resolveBusinessProvingGround — lookup failed', ctx, {
        campaignId, error: (error as Error).message,
      });
      return null;
    }
  }

  /**
   * Read-only stage distribution for a proving ground (spec: PG stage-culture
   * fit analysis §6.2). Aggregates the `stage` column of business-scope
   * campaigns spawned from the PG's tree — queue-graduated campaigns
   * (queue.source_campaign_id → processed_campaign_id) UNION direct
   * parent_campaign_id children (derive flows / future direct-attach
   * business children never touch the queue).
   *
   * stillInQueue / seededPreGraduation are computed from queue STATUS
   * buckets, not subtraction — dismiss() has no status guard, so a
   * campaign_created row can be dismissed while keeping
   * processed_campaign_id and a subtraction would double-count.
   */
  async getProvingGroundStageDistribution(
    provingGroundId: string,
    ctx?: RequestCtx,
  ): Promise<{
    totalInPipeline: number;
    byStage: Record<string, number>;
    stillInQueue: number;
    seededPreGraduation: number;
    dismissed: number;
  }> {
    try {
      const pg = await this.prisma.mkt_campaigns_list.findUnique({
        where: { id: provingGroundId },
        select: { id: true, campaign_category: true },
      });
      if (!pg) {
        throw new NotFoundError(`Proving ground ${provingGroundId} not found`);
      }
      if ((pg.campaign_category as string | null) !== 'proving_ground') {
        throw new ValidationError('not_a_proving_ground');
      }

      // The tree: PG + direct children. Business grandchildren linked via
      // parent_campaign_id are captured below through the treeIds union.
      const children = await this.prisma.mkt_campaigns_list.findMany({
        where: { parent_campaign_id: provingGroundId },
        select: { id: true },
      });
      const treeIds = [provingGroundId, ...children.map((c) => c.id)];

      // Queue linkage (Migration 262 + 282): entries reached either through
      // their discovery source campaign (treeIds) or by direct
      // proving_ground_id membership (queue-list initiation). OR'd — a row
      // carrying both still returns once.
      const queueLinkage = {
        OR: [
          { source_campaign_id: { in: treeIds } },
          { proving_ground_id: provingGroundId },
        ],
      };

      // Queue-graduated campaigns — dedupe on processed_campaign_id: AC84's
      // campaign_exists path can mark a second queue row campaign_created
      // against the SAME campaign.
      const queueEntries = await this.prisma.mkt_prospect_queue.findMany({
        where: {
          ...queueLinkage,
          processed_campaign_id: { not: null },
        },
        select: { processed_campaign_id: true },
      });
      const campaignIds = new Set(
        queueEntries
          .map((e) => e.processed_campaign_id)
          .filter((id): id is string => id != null),
      );

      // Direct parent-linked business campaigns — queue-invisible lineage.
      const directChildren = await this.prisma.mkt_campaigns_list.findMany({
        where: { parent_campaign_id: { in: treeIds }, scope: 'business' },
        select: { id: true },
      });
      directChildren.forEach((c) => campaignIds.add(c.id));

      const byStage: Record<string, number> = {};
      if (campaignIds.size > 0) {
        const stageGroups = await this.prisma.mkt_campaigns_list.groupBy({
          by: ['stage'],
          where: { id: { in: [...campaignIds] } },
          _count: { id: true },
        });
        stageGroups.forEach((g) => { byStage[g.stage] = g._count.id; });
      }

      const OPEN_QUEUE_STATUSES = ['queued', 'hold', 'in_thread', 'verify_then_outreach'];
      const [stillInQueue, seededPreGraduation, dismissed] = await Promise.all([
        this.prisma.mkt_prospect_queue.count({
          where: { ...queueLinkage, status: { in: OPEN_QUEUE_STATUSES } },
        }),
        this.prisma.mkt_prospect_queue.count({
          where: { ...queueLinkage, status: { in: OPEN_QUEUE_STATUSES }, seed_id: { not: null } },
        }),
        this.prisma.mkt_prospect_queue.count({
          where: { ...queueLinkage, status: 'dismissed' },
        }),
      ]);

      return {
        totalInPipeline: campaignIds.size,
        byStage,
        stillInQueue,
        seededPreGraduation,
        dismissed,
      };
    } catch (error) {
      logger.error('getProvingGroundStageDistribution failed', ctx, {
        error: (error as Error).message, provingGroundId,
      });
      throw this.handleError(error, ctx);
    }
  }

  /**
   * Resolve the campaign ids belonging to a proving ground's tree — the
   * same union as getProvingGroundStageDistribution: queue-graduated
   * business campaigns plus direct parent-linked business children. Used
   * by the provingGroundId list filter (drill-down from the cockpit's
   * stage distribution).
   */
  private async resolveProvingGroundCampaignIds(
    provingGroundId: string,
  ): Promise<Set<string>> {
    const children = await this.prisma.mkt_campaigns_list.findMany({
      where: { parent_campaign_id: provingGroundId },
      select: { id: true },
    });
    const treeIds = [provingGroundId, ...children.map((c) => c.id)];

    const [queueEntries, directChildren] = await Promise.all([
      this.prisma.mkt_prospect_queue.findMany({
        where: {
          OR: [
            { source_campaign_id: { in: treeIds } },
            { proving_ground_id: provingGroundId },
          ],
          processed_campaign_id: { not: null },
        },
        select: { processed_campaign_id: true },
      }),
      this.prisma.mkt_campaigns_list.findMany({
        where: { parent_campaign_id: { in: treeIds }, scope: 'business' },
        select: { id: true },
      }),
    ]);

    const ids = new Set<string>();
    queueEntries.forEach((e) => { if (e.processed_campaign_id) ids.add(e.processed_campaign_id); });
    directChildren.forEach((c) => ids.add(c.id));
    return ids;
  }

  /**
   * Load the primary sibling's audits for inheritance by a non-primary
   * sibling. Falls back to the earliest-created sibling if no primary is
   * marked (legacy data). Excludes the requesting sibling's own id. The
   * caller tags each returned audit with `inherited: true`.
   */
  private async loadPrimarySiblingAudits(
    businessProspectId: string,
    excludeCampaignId: string,
    ctx?: RequestCtx,
  ): Promise<any[]> {
    try {
      const siblings = await this.prisma.mkt_campaigns_list.findMany({
        where: { business_prospect_id: businessProspectId, scope: 'business' } as any,
        select: {
          id: true,
          is_primary_sibling: true,
          created_at: true,
          mkt_audits_list: true,
        },
        orderBy: { created_at: 'asc' },
      }) as any[];
      const primary =
        siblings.find((s) => s.is_primary_sibling === true && s.id !== excludeCampaignId) ??
        siblings.find((s) => s.id !== excludeCampaignId);
      return primary?.mkt_audits_list ?? [];
    } catch (error) {
      logger.warn('Failed to load primary sibling audits for inheritance', ctx, {
        error: (error as Error).message,
        businessProspectId,
        excludeCampaignId,
      });
      return [];
    }
  }

  /**
   * Returns contact readiness flags for a campaign.
   * A campaign is "contact complete" if it has at least one of phone or email
   * (a reachable channel for outreach), plus a website or social profile for
   * context. Phone alone is sufficient for cold-call workflows.
   */
  async getContactReadiness(id: string, ctx?: RequestCtx): Promise<ContactReadiness> {
    try {
      const campaign = await this.prisma.mkt_campaigns_list.findUnique({
        where: { id },
        select: { phone: true, email: true, website_url: true, social_profiles: true },
      });
      if (!campaign) {
        throw new NotFoundError('Campaign not found');
      }
      const hasSocial = Array.isArray(campaign.social_profiles) && campaign.social_profiles.length > 0;
      const hasPhone = !!campaign.phone;
      const hasEmail = !!campaign.email;
      const hasWebsite = !!campaign.website_url;
      const complete = hasPhone || hasEmail;
      return { hasPhone, hasEmail, hasWebsite, hasSocial, complete };
    } catch (error) {
      logger.error('Failed to get contact readiness', ctx, { error: (error as Error).message, campaignId: id });
      throw this.handleError(error, ctx);
    }
  }

  /**
   * Derive a business-scope child campaign from a parent category/city/business
   * campaign, seeded with a discovered competitor's data. The child starts at
   * `seek` stage — it needs a business-scope analysis (full contact details,
   * GBP audit) before reaching `preview_built`.
   *
   * Inherited from parent: category, city, neighborhood, tone, attributes.
   * Seeded from payload: business_name, estimated_tier (derived from
   * rating/review count), notes (references parent + outreach angle if
   * available from the parent's latest category_analysis audit).
   *
   * Recursion is allowed: a business-scope parent can spawn business children
   * (e.g. from competitors uncovered by a business scan). The parent link is
   * an optional lineage reference only.
   *
   * Rejects spawning category/city children from a business parent (no use
   * case; prevents confusion) — but this method always creates a business
   * child, so that guard is enforced by the fixed `scope='business'` here.
   */
  async deriveBusinessCampaign(input: {
    parentId: string;
    businessName: string;
    title?: string;
    rating?: number;
    reviewCount?: number;
    location?: string;
    detectedSignals?: string[];
    assignedTo?: string;
    note?: string;
    // Migration 253 — GAP-E3 discovery context handoff
    discoveryContext?: DiscoveryContext | null;
    intelligenceRunId?: string;
    // NAP handoff (Migration 253 — GAP-E4): discovery audits surface
    // phone/email/website/address/gbp_url per discovered business. Without
    // passing these through, the derived business campaign only inherits
    // business_name from the payload + category/city from the parent, so the
    // operator has to re-key NAP that the discovery pass already produced.
    phone?: string;
    whatsappNumber?: string;
    email?: string;
    websiteUrl?: string;
    addressLine1?: string;
    addressLine2?: string;
    addressCity?: string;
    addressState?: string;
    addressZip?: string;
    addressCountry?: string;
    directoryProfiles?: DirectoryProfileEntry[];
    gbpUrl?: string;
    // Analyst-written public description from the discovery scan. Rides the
    // campaign's business_snapshot so seed creation can use it as the
    // listing's default copy instead of composing boilerplate from NAP.
    description?: string;
    socialProfiles?: { platform: string; url: string }[];
    ownerNames?: string[];
    // Category identification override: when the parent is a category-ID
    // campaign, the identified category may differ from the parent's. These
    // optional overrides replace the inherited values instead of the default
    // parent-inheritance behavior.
    categoryOverride?: string;
    cityOverride?: string;
    stateOverride?: string;
    // Migration 296 — opening hours captured on the verification call, carried
    // onto the derived campaign so "Add to place listing" can seed them.
    businessHours?: Record<string, any>;
    // Migration 317 — attribution lineage: the queue entry / scan audit /
    // execution that carried this prospect's discovery context. Stamped onto
    // the mkt_discovery_attributions child row written alongside the context
    // snapshot.
    queueEntryId?: string;
    sourceAuditId?: string;
    sourceExecutionId?: string;
  }, ctx?: RequestCtx): Promise<any> {
    try {
      const parent = await this.prisma.mkt_campaigns_list.findUnique({
        where: { id: input.parentId },
        include: {
          mkt_audits_list: {
            where: { platform: { in: ['category_analysis', 'city_category_analysis'] } },
            orderBy: { created_at: 'desc' },
            take: 1,
          },
        },
      });
      if (!parent) {
        throw new NotFoundError(`Parent campaign ${input.parentId} not found`);
      }

      // Two-lane triage (Category Discovery → partial verdict): when no
      // explicit audit signals were passed but the derive carries discovery
      // context, translate the scan's named evidence (competitive weaknesses,
      // bronze reason attribution, field absences, INT_* codes with clean
      // audit-family equivalents) into canonical RA/DS/WC/CP/VP codes via the
      // deterministic mapper. They seed a stub business_analysis audit marked
      // source='discovery_scan' so the campaign is born with a partial
      // verdict; a later real audit supersedes it (selectAuditForTriage
      // prefers non-stub audits, and refreshUndecidedVerdict re-evaluates on
      // business_analysis import).
      const discoveryDerived =
        !(input.detectedSignals?.length) && input.discoveryContext
          ? deriveDiscoverySignals({
              discoverySignals: input.discoveryContext.discovery_signals,
              competitiveWeaknesses: input.discoveryContext.competitive_weaknesses,
              bronzeAttribution: input.discoveryContext.bronze_attribution,
              website: input.websiteUrl,
              phone: input.phone,
              gbpUrl: input.gbpUrl,
              reviewCount: input.reviewCount,
            })
          : null;
      const triageSignals = input.detectedSignals?.length
        ? input.detectedSignals
        : (discoveryDerived?.signals ?? []);

      // Derive estimated_tier from rating + review count heuristics.
      const tier = this.inferTierFromMetrics(input.rating, input.reviewCount);

      // Build notes referencing the parent + outreach angle (if available).
      // Supports both the legacy market_analysis shape and the newer
      // city_category_opportunity shape (outreach_recommendation.primary_angle).
      const latestAudit = parent.mkt_audits_list[0];
      const auditData = latestAudit?.audit_data as any;
      const outreachAngle =
        auditData?.outreach_recommendation?.primary_angle ??
        auditData?.market_analysis?.recommended_outreach_angle;
      const noteParts = [
        `Derived from parent campaign ${parent.display_id ?? parent.id} (${parent.scope} scope).`,
        input.location ? `Discovered location: ${input.location}` : null,
        input.rating != null ? `Rating: ${input.rating.toFixed(1)}` : null,
        input.reviewCount != null ? `Reviews: ${input.reviewCount}` : null,
        outreachAngle ? `Outreach angle: ${outreachAngle}` : null,
        input.detectedSignals?.length ? `Detected signals: ${input.detectedSignals.join(', ')}` : null,
        discoveryDerived?.signals.length
          ? `Partial verdict signals (discovery-derived): ${discoveryDerived.signals.join(', ')}`
          : discoveryDerived
            ? 'Partial verdict: discovery context present; no defect-equivalent signals translated.'
            : null,
        input.note ? `Operator note: ${input.note}` : null,
      ].filter(Boolean);

      // Migration 253 — GAP-E3: append a human-readable discovery context
      // section to notes so the context is visible in the existing campaign
      // UI with zero frontend work. Mirrors the spec §8.2 notes format.
      if (input.discoveryContext) {
        const dc = input.discoveryContext;
        const discoveredAt = dc.discovered_at
          ? new Date(dc.discovered_at).toISOString().slice(0, 10)
          : 'unknown date';
        const signalLabels = (dc.discovery_signals ?? [])
          .map((code) => INT_SIGNAL_LABELS[code] ?? code)
          .join(', ');
        const sourceLabels = (dc.discovery_provenance ?? [])
          .map((p) => `${p.source} (${p.role})`)
          .join(', ');
        // Category-identification reroutes can carry the origin scan's
        // category — surface it when it differs from what this campaign
        // evaluates as, mirroring the audit prompt's framing.
        const auditCategoryLabel = (input.categoryOverride ?? parent.category ?? '').trim();
        const scanCategory = (dc.source_category ?? '').trim();
        const scanCategoryNote = scanCategory && scanCategory.toLowerCase() !== auditCategoryLabel.toLowerCase()
          ? `  Discovery scan category: ${scanCategory} — audited as ${auditCategoryLabel || 'unassigned'}`
          : null;
        noteParts.push(
          `Discovery context (intelligence run ${input.intelligenceRunId ?? 'unknown'}, discovered ${discoveredAt}):`,
          `  Seek priority: ${dc.business_seek_priority ?? 'unknown'} · Category fit: ${dc.category_fit ?? 'unknown'} · Identity confidence: ${dc.identity_confidence ?? 'unknown'}`,
          signalLabels ? `  Signals: ${signalLabels}` : null,
          sourceLabels ? `  Sources: ${sourceLabels}` : null,
          scanCategoryNote,
        );
      }
      const notes = noteParts.filter(Boolean).join('\n');

      // A flat discovery `address` ("7421 Shadeland Ave, Indianapolis, IN
      // 46220") arrives as addressLine1 with city/state/zip unset — writing
      // it whole doubles city/state in every composed display downstream and
      // drops the zip. Decompose it at the write boundary, same contract as
      // the verification paths; explicit structured fields still win.
      const rawLine1 = input.addressLine1?.trim() || '';
      const parsedLine1 =
        rawLine1 && !input.addressLine2 ? addressParser.parseComponents(rawLine1) : null;
      const effAddressLine1 = parsedLine1
        ? [parsedLine1.address_line1?.trim(), parsedLine1.address_line2?.trim()]
            .filter(Boolean)
            .join(', ') || rawLine1
        : rawLine1 || undefined;
      const effAddressCity = input.addressCity || parsedLine1?.city || undefined;
      const effAddressState = input.addressState || parsedLine1?.state || undefined;
      const effAddressZip = input.addressZip || parsedLine1?.postal_code || undefined;

      const child = await this.createCampaign({
        scope: 'business',
        businessName: input.businessName,
        title: input.title,
        category: input.categoryOverride ?? parent.category,
        city: input.cityOverride ?? parent.city,
        state: input.stateOverride ?? parent.state ?? undefined,
        neighborhood: parent.neighborhood ?? undefined,
        tone: parent.tone ?? undefined,
        attributes: (parent.attributes as string[]) ?? undefined,
        estimatedTier: tier ?? undefined,
        assignedTo: input.assignedTo,
        notes,
        parentCampaignId: input.parentId,
        // Migration 253 — GAP-E3 discovery context handoff
        discoveryContext: input.discoveryContext,
        intelligenceRunId: input.intelligenceRunId,
        // Migration 253 — GAP-E4 NAP handoff: forward discovery-derived
        // contact + address fields so the child campaign is born with the
        // NAP the discovery pass already produced, instead of just the
        // business name. gbp_url is folded into directoryProfiles (Google
        // entry) when no explicit directoryProfiles payload is supplied.
        phone: input.phone,
        whatsappNumber: input.whatsappNumber,
        email: input.email,
        websiteUrl: input.websiteUrl,
        addressLine1: effAddressLine1,
        addressLine2: input.addressLine2,
        addressCity: effAddressCity,
        addressState: effAddressState,
        addressZip: effAddressZip,
        addressCountry: input.addressCountry,
        socialProfiles: input.socialProfiles,
        ownerNames: input.ownerNames,
        // Migration 296 — verified opening hours ride onto the child campaign.
        businessHours: input.businessHours,
        directoryProfiles: input.directoryProfiles ??
          (input.gbpUrl
            ? [{
                platform: 'google',
                url: input.gbpUrl,
                claim_status: 'unknown',
                star_rating: input.rating != null ? Number(input.rating) : null,
                review_count: input.reviewCount ?? null,
              }]
            : undefined),
      }, ctx);

      // Migration 317 — canonical attribution row: the discovery context was
      // just stamped on the campaign as a point-in-time snapshot; persist it
      // as a mkt_discovery_attributions child too so late-arriving scans,
      // siblings, and seeds resolve the union instead of a stale snapshot.
      // Best-effort — a write failure never fails the derive.
      if (input.discoveryContext) {
        try {
          const { ProspectAttributionService } = await import('./ProspectAttributionService.js');
          await ProspectAttributionService.getInstance().recordAttribution({
            campaignId: child.id,
            businessProspectId: child.business_prospect_id ?? null,
            queueEntryId: input.queueEntryId ?? null,
            sourceCampaignId: input.parentId,
            sourceAuditId: input.sourceAuditId ?? null,
            sourceExecutionId: input.sourceExecutionId ?? null,
            context: input.discoveryContext,
          }, ctx);
        } catch (attrErr) {
          logger.warn('deriveBusinessCampaign: attribution record failed (non-fatal)', ctx, {
            campaignId: child.id,
            error: (attrErr as Error).message,
          });
        }
      }

      // Queue linkage (proving-ground promote panel): when the derived
      // business mirrors a prospect queued from the same discovery campaign,
      // stamp the queue entry so the cockpit's promote panel sees the
      // campaign + audit coverage instead of "no campaign". Mirrors the
      // queue-path createCampaignFromQueue semantics (processed_campaign_id
      // + status='campaign_created'). Best-effort — a missed stamp only
      // costs panel accuracy, never data.
      try {
        const stamped = await this.prisma.mkt_prospect_queue.updateMany({
          where: {
            source_campaign_id: input.parentId,
            processed_campaign_id: null,
            status: { not: 'dismissed' },
            OR: [
              { business_name: { equals: input.businessName, mode: 'insensitive' } },
              { title: { equals: input.businessName, mode: 'insensitive' } },
            ],
          },
          data: {
            processed_campaign_id: child.id,
            processed_at: new Date(),
            status: 'campaign_created',
          },
        });
        if (stamped.count > 0) {
          logger.info('deriveBusinessCampaign: stamped matching queue entries', ctx, {
            campaignId: child.id,
            parentId: input.parentId,
            businessName: input.businessName,
            queueEntriesStamped: stamped.count,
          });
        } else if (
          // No queued prospect mirrored this derive — the operator went
          // straight to "create campaign" without queueing first. Backfill
          // the queue row (status='campaign_created', already stamped) so the
          // prospect still surfaces in the proving-ground promotion panel,
          // which is tree-scoped on source_campaign_id. Gated to discovery
          // prospect runs (emerging / competitive focus) — the same kind/
          // focus gate as the PG itself; establishment / gold-standards runs
          // produce profiles, not prospects, and other scopes have their own
          // queue semantics (category-ID composite, scan path).
          (parent.scope as string | null) === 'intelligence'
          && ((parent.intelligence_campaign_kind as string | null) || 'discovery') === 'discovery'
          && ['emerging', 'competitive'].includes(((parent.intelligence_focus as string | null) || 'emerging'))
        ) {
          await this.prisma.mkt_prospect_queue.create({
            data: {
              id: generateProspectQueueId(),
              business_name: input.businessName,
              title: input.title ?? input.businessName,
              category: child.category,
              city: child.city,
              state: child.state,
              source_kind: 'intelligence_seek',
              source_scope: parent.scope as string,
              source_campaign_id: input.parentId,
              business_snapshot: {
                business_name: input.businessName,
                location: input.location ?? null,
                rating: input.rating ?? null,
                review_count: input.reviewCount ?? null,
                description: input.description ?? null,
                derived_from_campaign_id: child.id,
              } as any,
              detected_signals: triageSignals as any,
              signal_count: triageSignals.length,
              rating: input.rating ?? null,
              review_count: input.reviewCount ?? null,
              status: 'campaign_created',
              priority: 'normal',
              queued_by: ctx?.userId ?? null,
              assigned_to: input.assignedTo ?? null,
              processed_campaign_id: child.id,
              processed_at: new Date(),
              // Intelligence discovery columns — carried from the discovery
              // context handoff so the promotion panel keeps its assessment
              // (seek priority / category fit / identity confidence).
              category_fit: input.discoveryContext?.category_fit ?? null,
              identity_confidence: input.discoveryContext?.identity_confidence ?? null,
              location_status: input.discoveryContext?.location_status ?? null,
              discovery_provenance: (input.discoveryContext?.discovery_provenance ?? undefined) as any,
              discovery_signals: (input.discoveryContext?.discovery_signals ?? undefined) as any,
              business_seek_priority: input.discoveryContext?.business_seek_priority ?? null,
              intelligence_run_id: input.intelligenceRunId ?? null,
            },
          });
          logger.info('deriveBusinessCampaign: backfilled campaign_created queue row', ctx, {
            campaignId: child.id,
            parentId: input.parentId,
            businessName: input.businessName,
          });
        }
      } catch (linkError) {
        logger.warn('deriveBusinessCampaign: queue stamp failed (non-fatal)', ctx, {
          campaignId: child.id,
          error: (linkError as Error).message,
        });
      }

      // If the caller passed detected_signals (from the category audit's
      // per-business detected_signals[]) OR a discovery context was handed
      // off, create a business_analysis stub audit on the child so the triage
      // engine can read them, then auto-trigger triage to assign a playbook
      // immediately — the "spawn pre-triaged" flow.
      // Discovery-derived stubs are marked source='discovery_scan' +
      // verdict='partial' (two-lane triage: discovery = partial, business
      // audit = full) and carry discovery_signal_map provenance.
      // A discovery context that produced ZERO translated signals still seeds
      // the stub — the campaign is explicitly in the partial lane, and triage
      // lands on the fallback playbook instead of having no verdict at all.
      if (triageSignals.length > 0 || discoveryDerived) {
        const isDiscovery = !(input.detectedSignals?.length);
        const auditId = generateMarketingAuditId();
        await this.prisma.mkt_audits_list.create({
          data: {
            id: auditId,
            campaign_id: child.id,
            platform: 'business_analysis',
            audit_data: {
              audit_metadata: {
                business_name: input.businessName,
                source: isDiscovery ? 'discovery_scan' : 'derived_from_parent',
                parent_campaign_id: input.parentId,
                ...(isDiscovery ? { verdict: 'partial' } : {}),
              },
              detected_signals: triageSignals,
              ...(discoveryDerived?.contributions.length
                ? { discovery_signal_map: discoveryDerived.contributions }
                : {}),
              summary: isDiscovery
                ? triageSignals.length > 0
                  ? `Discovery scan verdict (partial) — ${triageSignals.length} signal${triageSignals.length === 1 ? '' : 's'} translated from discovery evidence.`
                  : 'Discovery scan verdict (partial) — no defect-equivalent signals translated; awaiting a full business audit.'
                : `Derived from parent campaign with ${triageSignals.length} detected signals.`,
            } as any,
          },
        });
        logger.info('Derived audit with signals created', ctx, {
          campaignId: child.id,
          auditId,
          signalCount: triageSignals.length,
          source: isDiscovery ? 'discovery_scan' : 'derived_from_parent',
        });

        // Auto-trigger triage so the campaign is born with a playbook.
        try {
          const triageResult = await CampaignTriageService.evaluateTriageForCampaign({
            campaignId: child.id,
          }, ctx);
          logger.info('Auto-triage completed for derived campaign', ctx, {
            campaignId: child.id,
            playbookCode: triageResult.recommendedPlaybook.code,
          });
        } catch (triageError) {
          // Non-fatal — the campaign is created; triage can be re-run.
          logger.warn('Auto-triage failed for derived campaign (non-fatal)', ctx, {
            campaignId: child.id,
            error: (triageError as Error).message,
          });
        }
      }

      return child;
    } catch (error) {
      logger.error('Failed to derive business campaign', ctx, {
        error: (error as Error).message,
        parentId: input.parentId,
        businessName: input.businessName,
      });
      throw this.handleError(error, ctx);
    }
  }

  /**
   * Infer an estimated tier from GBP rating + review count.
   *   - High: rating >= 4.5 AND review_count >= 200
   *   - Mid:  rating >= 4.0 OR review_count >= 50
   *   - Low:  everything else (or insufficient data)
   */
  private inferTierFromMetrics(rating?: number, reviewCount?: number): string | null {
    if (rating == null && reviewCount == null) return null;
    const r = rating ?? 0;
    const rc = reviewCount ?? 0;
    if (r >= 4.5 && rc >= 200) return 'High';
    if (r >= 4.0 || rc >= 50) return 'Mid';
    return 'Low';
  }

  async listCampaigns(filters: CampaignListFilters = {}, ctx?: RequestCtx): Promise<{ items: any[]; total: number; page: number; limit: number; totalPages: number }> {
    const page = filters.page || 1;
    const limit = filters.limit || 50;
    const skip = (page - 1) * limit;

    const where: any = {};
    if (filters.stage) where.stage = filters.stage;
    if (filters.scope) where.scope = filters.scope;
    if (filters.campaignCategory) where.campaign_category = filters.campaignCategory;
    if (filters.category) where.category = filters.category;
    if (filters.city) {
      // '__all__' = the national scope marker — match sentinel-stored
      // campaigns AND geo-blank national campaigns (gold standards / bronze
      // establishment store city: '' — the column is NOT NULL). Distinct from
      // no city filter, which means "all markets". AND-wrapped so it composes
      // with the search OR.
      if (isNationalSentinel(filters.city)) {
        (where.AND ??= []).push({
          OR: [{ city: { equals: '__all__', mode: 'insensitive' } }, { city: '' }],
        });
      } else {
        where.city = filters.city;
      }
    }
    if (filters.assignedTo) where.assigned_to = filters.assignedTo;
    if (filters.tone) where.tone = filters.tone;
    if (filters.retainer) where.retainer = filters.retainer;
    if (filters.parentCampaignId) where.parent_campaign_id = filters.parentCampaignId;
    if (filters.businessProspectId) where.business_prospect_id = filters.businessProspectId;
    if (filters.intelligenceCampaignKind) where.intelligence_campaign_kind = filters.intelligenceCampaignKind;
    if (filters.intelligenceFocus) where.intelligence_focus = filters.intelligenceFocus;
    if (filters.intelligencePlatform) where.intelligence_platform = filters.intelligencePlatform;
    if (filters.state) {
      // Same sentinel semantics as city: '__all__' = national scope — match
      // sentinel-stored AND geo-blank national campaigns (state is nullable,
      // so geo-blank stores NULL, not '').
      if (isNationalSentinel(filters.state)) {
        (where.AND ??= []).push({
          OR: [{ state: { equals: '__all__', mode: 'insensitive' } }, { state: null }],
        });
      } else {
        where.state = filters.state;
      }
    }
    if (filters.provingGroundId) {
      const pgIds = await this.resolveProvingGroundCampaignIds(filters.provingGroundId);
      // Explicit empty set — `id: { in: [] }` is a valid never-match in
      // Prisma, so a PG with no graduated prospects returns an empty page.
      where.id = { in: [...pgIds] };
    }
    if (filters.attributes && filters.attributes.length > 0) {
      where.attributes = { hasEvery: filters.attributes };
    }
    if (filters.search) {
      where.OR = [
        { business_name: { contains: filters.search, mode: 'insensitive' } },
        { title: { contains: filters.search, mode: 'insensitive' } },
        { display_id: { contains: filters.search, mode: 'insensitive' } },
      ];
    }

    try {
      const [items, total] = await Promise.all([
        this.prisma.mkt_campaigns_list.findMany({
          where,
          skip,
          take: limit,
          orderBy: { date_entered: 'desc' },
        }),
        this.prisma.mkt_campaigns_list.count({ where }),
      ]);

      // Batch-resolve the declared archetype for each campaign from its
      // operator-accepted triage result's playbook. Sibling campaigns share
      // a business_prospect_id + business_name, so the archetype code (A1–A6)
      // is the only signal that distinguishes them in a flat list. We resolve
      // from the accepted triage result only (no per-campaign audit fallback)
      // so this stays a single extra query for the whole page.
      const archetypeByCampaign = await this.resolveDeclaredArchetypes(
        items.map((i) => i.id),
        ctx,
      );

      // Derive the pipeline field for each campaign so the web app
      // can filter Openers/Follow-Ups (review) vs Recovery tab (recovery)
      // without re-implementing the dispatch rule. Also surface the sibling
      // grouping fields (business_prospect_id, is_primary_sibling,
      // engagement_cycle) + declared archetype so list UIs can disambiguate
      // siblings that share a business name.
      const itemsWithPipeline = items.map((item: any) => {
        const declared = archetypeByCampaign.get(item.id);
        return {
          ...item,
          pipeline: pipelineFor(
            (item.campaign_category as CampaignCategory) || CAMPAIGN_CATEGORY_DEFAULT,
            (item.repair_track as RepairTrack | null) ?? null,
          ),
          businessProspectId: item.business_prospect_id ?? null,
          isPrimarySibling: item.is_primary_sibling ?? false,
          engagementCycle: item.engagement_cycle ?? 1,
          archetype: declared?.archetype ?? null,
          archetypeLabel: declared?.archetypeLabel ?? null,
        };
      });

      return {
        items: itemsWithPipeline,
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      };
    } catch (error) {
      logger.error('Failed to list campaigns', ctx, { error: (error as Error).message, filters });
      throw this.handleError(error, ctx);
    }
  }

  /**
   * Batch-resolve the declared archetype (A1–A6) for a set of campaigns from
   * their operator-accepted triage result's effective playbook. The effective
   * playbook is the override if present, otherwise the recommendation.
   *
   * Returns a Map keyed by campaign_id. Campaigns with no accepted triage
   * result (e.g. seek-stage before triage, or legacy campaigns) are absent.
   *
   * This mirrors the triage-precedence branch of
   * OutreachOpenerService.resolveCampaignArchetype but skips the audit
   * fallback (which would be an N+1 per campaign) so it is safe to call from
   * list endpoints.
   */
  private async resolveDeclaredArchetypes(
    campaignIds: string[],
    ctx?: RequestCtx,
  ): Promise<Map<string, { archetype: string; archetypeLabel: string }>> {
    const result = new Map<string, { archetype: string; archetypeLabel: string }>();
    if (campaignIds.length === 0) return result;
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
            archetypeLabel: pb.archetype_label ?? pb.archetype,
          });
        }
      }
    } catch (error) {
      // Non-fatal: archetype badges are a display nicety. If triage lookup
      // fails, the list still renders — campaigns just lack the badge.
      logger.warn('Failed to resolve declared archetypes for campaign list', ctx, {
        error: (error as Error).message,
        campaignCount: campaignIds.length,
      });
    }
    return result;
  }

  // ====================
  // UPDATE
  // ====================

  async updateCampaign(id: string, input: CampaignUpdateInput, ctx?: RequestCtx): Promise<any> {
    const data: any = {};
    if (input.scope !== undefined) data.scope = input.scope;
    if (input.campaignCategory !== undefined) data.campaign_category = input.campaignCategory;
    if (input.title !== undefined) data.title = input.title || null;
    if (input.businessName !== undefined) data.business_name = input.businessName || null;
    if (input.category !== undefined) data.category = input.category;
    if (input.secondaryCategories !== undefined) data.secondary_categories = input.secondaryCategories;
    if (input.city !== undefined) data.city = input.city;
    if (input.state !== undefined) data.state = normalizeReferenceState(input.state) || null;
    if (input.neighborhood !== undefined) data.neighborhood = input.neighborhood || null;
    if (input.contactMethod !== undefined) data.contact_method = input.contactMethod || null;
    if (input.contactInfo !== undefined) data.contact_info = input.contactInfo || null;
    if (input.phone !== undefined) data.phone = input.phone || null;
    if (input.whatsappNumber !== undefined) data.whatsapp_number = input.whatsappNumber || null;
    if (input.email !== undefined) data.email = input.email || null;
    if (input.websiteUrl !== undefined) {
      data.website_url = input.websiteUrl || null;
      if (input.websiteUrl) data.has_website = 'yes';
    }
    if (input.socialProfiles !== undefined) data.social_profiles = (input.socialProfiles || undefined) as any;
    if (input.ownerNames !== undefined) data.owner_names = (input.ownerNames || undefined) as any;
    if (input.phones !== undefined) data.phones = (input.phones || undefined) as any;
    if (input.addressLine1 !== undefined) data.address_line1 = input.addressLine1 || null;
    if (input.addressLine2 !== undefined) data.address_line2 = input.addressLine2 || null;
    if (input.addressCity !== undefined) data.address_city = input.addressCity || null;
    if (input.addressState !== undefined) data.address_state = input.addressState || null;
    if (input.addressZip !== undefined) data.address_zip = input.addressZip || null;
    if (input.addressCountry !== undefined) data.address_country = input.addressCountry || null;
    // Migration 296 — opening hours. `null` clears the column.
    if (input.businessHours !== undefined) {
      data.business_hours = input.businessHours === null ? Prisma.DbNull : input.businessHours;
    }
    if (input.directoryProfiles !== undefined) {
      data.directory_profiles = (input.directoryProfiles || undefined) as any;
      // Auto-sync legacy GBP fields from the Google row
      const googleRow = input.directoryProfiles.find((p) => p.platform.toLowerCase() === 'google');
      if (googleRow) {
        data.gbp_claimed = googleRow.claim_status === 'claimed';
        if (googleRow.review_count != null) data.unaddressed_reviews = googleRow.review_count;
      }
    }
    if (input.gbpClaimed !== undefined) data.gbp_claimed = input.gbpClaimed;
    if (input.unaddressedReviews !== undefined) data.unaddressed_reviews = input.unaddressedReviews;
    if (input.lastReviewDate !== undefined) data.last_review_date = input.lastReviewDate;
    if (input.hasWebsite !== undefined) data.has_website = input.hasWebsite || null;
    if (input.napConsistent !== undefined) data.nap_consistent = input.napConsistent;
    if (input.estimatedTier !== undefined) data.estimated_tier = input.estimatedTier || null;
    if (input.estimatedFeeCents !== undefined) data.estimated_fee_cents = input.estimatedFeeCents;
    if (input.painScore !== undefined) data.pain_score = input.painScore;
    if (input.assignedTo !== undefined) data.assigned_to = input.assignedTo || null;
    if (input.notes !== undefined) data.notes = input.notes || null;
    if (input.tone !== undefined) data.tone = input.tone || null;
    if (input.retainer !== undefined) data.retainer = input.retainer;
    if (input.attributes !== undefined) data.attributes = input.attributes;
    if (input.retainerStatus !== undefined) data.retainer_status = input.retainerStatus;
    if (input.retainerAmountCents !== undefined) data.retainer_amount_cents = input.retainerAmountCents;
    if (input.retainerStartDate !== undefined) data.retainer_start_date = input.retainerStartDate;
    if (input.amountPaidCents !== undefined) data.amount_paid_cents = input.amountPaidCents;
    if (input.packageDelivered !== undefined) data.package_delivered = input.packageDelivered || null;
    if (input.campaignOrigin !== undefined) data.campaign_origin = input.campaignOrigin;
    if (input.packagePriceCents !== undefined) data.package_price_cents = input.packagePriceCents;
    if (input.subscriptionTierId !== undefined) data.subscription_tier_id = input.subscriptionTierId || null;
    if (input.couponCode !== undefined) data.coupon_code = input.couponCode || null;
    if (input.serviceCategory !== undefined) data.service_category = input.serviceCategory || null;
    // Intelligence scope fields (Sprint 3 — Migration 200)
    if (input.intelligenceFocus !== undefined) data.intelligence_focus = input.intelligenceFocus || 'emerging';
    if (input.intelligenceZipCodes !== undefined) data.intelligence_zip_codes = input.intelligenceZipCodes || null;
    if (input.intelligenceSearchRadiusMiles !== undefined) data.intelligence_search_radius_miles = (input.intelligenceSearchRadiusMiles ?? null) as any;
    if (input.intelligenceCampaignKind !== undefined) data.intelligence_campaign_kind = input.intelligenceCampaignKind || 'discovery';
    if (input.intelligencePlatform !== undefined) data.intelligence_platform = input.intelligencePlatform || null;
    // Migration 204 — diaspora / heritage-origin categorization
    if (input.businessOriginCountry !== undefined) data.business_origin_country = input.businessOriginCountry || null;
    if (input.businessOriginRegion !== undefined) data.business_origin_region = input.businessOriginRegion || null;

    try {
      const updated = await this.prisma.mkt_campaigns_list.update({ where: { id }, data });

      // Sprint 3: evaluate pain_score fallback for hot-prospect flagging
      if (input.painScore !== undefined) {
        try {
          const { MarketingHotProspectService } = await import('./MarketingHotProspectService.js');
          await MarketingHotProspectService.getInstance().evaluatePainScoreFallback(id, ctx);
        } catch (fbErr) {
          logger.error('pain_score fallback eval failed (best-effort)', ctx, { error: (fbErr as Error).message, campaignId: id });
        }
      }

      return updated;
    } catch (error) {
      logger.error('Failed to update campaign', ctx, { error: (error as Error).message, campaignId: id });
      throw this.handleError(error, ctx);
    }
  }

  // ====================
  // CAMPAIGN VERIFICATION (record verification — campaign target)
  // ====================

  /**
   * Resolve a record verification against an EXISTING campaign — the
   * campaign-scoped counterpart of `MarketingProspectQueueService.resolveVerification`.
   *
   * Same fields, different target. The queue leg writes the row's
   * `business_snapshot` and the values reach the campaign only on promotion;
   * here the campaign already exists, so the verified NAP is written to the
   * campaign record directly — the canonical the Identity Packet reads — and
   * the capture is recorded as ATTRIBUTED owner evidence.
   *
   * Two writes, one call:
   *   1. NAP → `updateCampaign` (canonical: business_name / address / phone /
   *      website / category / hours / profiles).
   *   2. Owner evidence → `IdentityEvidenceService.create` with the call outcome
   *      as provenance (`owner_confirmed`). Feeds the packet's ownerContact and
   *      the owner axis, and back-fills the campaign's owner contact fields.
   *
   * The outcome is PROVENANCE here, not a graduation gate — the campaign exists.
   * Spec: docs/LocalBiz/CATEGORY_PLATFORM_SIGNAL_WEIGHT_SPEC.md §2 (owner axis).
   */
  async resolveCampaignVerification(
    campaignId: string,
    input: CampaignVerificationInput,
    ctx?: RequestCtx,
  ): Promise<any> {
    const campaign = await this.prisma.mkt_campaigns_list.findUnique({ where: { id: campaignId } });
    if (!campaign) throw new NotFoundError('Campaign not found');

    // 1. Canonical NAP → the campaign record (the source of truth the packet reads).
    const napPatch: CampaignUpdateInput = {};
    if (input.verifiedName?.trim()) napPatch.businessName = input.verifiedName.trim();
    if (input.verifiedPhone?.trim()) napPatch.phone = input.verifiedPhone.trim();
    if (input.verifiedWhatsapp?.trim()) napPatch.whatsappNumber = input.verifiedWhatsapp.trim();
    if (input.verifiedEmail?.trim()) napPatch.email = input.verifiedEmail.trim();
    if (input.verifiedWebsite?.trim()) napPatch.websiteUrl = input.verifiedWebsite.trim();
    // A pasted full address ("2605 Independence Ave, Kansas City, MO 64124")
    // must not land whole in address_line1 while city/state land separately —
    // that doubles them in every composed display. Split it at the write
    // boundary; explicit verifiedCity/verifiedState/verifiedZip inputs still
    // win over parsed components.
    const rawAddress = input.verifiedAddress?.trim() || '';
    const parsedAddress = rawAddress ? addressParser.parseComponents(rawAddress) : null;
    if (rawAddress) {
      napPatch.addressLine1 = parsedAddress?.address_line1?.trim() || rawAddress;
      if (parsedAddress?.address_line2?.trim()) napPatch.addressLine2 = parsedAddress.address_line2.trim();
    }
    const verifiedCity = input.verifiedCity?.trim() || parsedAddress?.city?.trim() || undefined;
    const verifiedState = input.verifiedState?.trim() || parsedAddress?.state?.trim() || undefined;
    const verifiedZip = input.verifiedZip?.trim() || parsedAddress?.postal_code?.trim() || undefined;
    if (verifiedCity) napPatch.addressCity = verifiedCity;
    if (verifiedState) napPatch.addressState = verifiedState;
    if (verifiedZip) napPatch.addressZip = verifiedZip;
    if (input.verifiedCategory?.trim()) napPatch.category = input.verifiedCategory.trim();
    if (input.verifiedHours) napPatch.businessHours = input.verifiedHours as any;
    if (input.verifiedSocialProfiles?.length) napPatch.socialProfiles = input.verifiedSocialProfiles as any;
    if (input.verifiedDirectoryProfiles?.length) napPatch.directoryProfiles = input.verifiedDirectoryProfiles as any;

    const updated =
      Object.keys(napPatch).length > 0 ? await this.updateCampaign(campaignId, napPatch, ctx) : campaign;

    // 2. Owner evidence — attributed capture (who/when + call outcome). Owner is
    //    the fifth axis: this is the owner testimony the gate over-rule needs.
    const corroborates: IdentityFieldKey[] = [];
    if (input.verifiedName?.trim()) corroborates.push('name');
    if (input.verifiedAddress?.trim()) corroborates.push('address');
    if (input.verifiedPhone?.trim()) corroborates.push('phone');
    if (input.verifiedWhatsapp?.trim()) corroborates.push('whatsapp');
    if (input.verifiedWebsite?.trim()) corroborates.push('website');

    const ownerName = input.verifiedOwnerName?.trim() || null;
    const ownerPhone = input.verifiedOwnerPhone?.trim() || null;
    const ownerEmail = input.verifiedOwnerEmail?.trim() || null;

    if (corroborates.length > 0 || ownerName || ownerPhone || ownerEmail) {
      try {
        // Dynamic import — IdentityEvidenceService reads the packet, which reads
        // this service's campaign rows; a static import risks a cycle.
        const { default: IdentityEvidenceService } = await import('./IdentityEvidenceService');
        await IdentityEvidenceService.create({
          campaignId,
          sourceName: input.sourceName?.trim() || 'Owner phone call',
          tier: 'first_party',
          evidenceState: 'owner_confirmed',
          corroborates,
          ownerName,
          ownerPhone,
          ownerEmail,
          notes: `Campaign verification — outcome: ${input.outcome}${
            input.reason ? `; reason: ${input.reason}` : ''
          }${input.callNotes ? `; ${input.callNotes}` : ''}`,
          createdBy: ctx?.userId ?? null,
        });
      } catch (error) {
        logger.warn('resolveCampaignVerification: owner evidence capture failed (non-fatal)', ctx, {
          campaignId,
          error: (error as Error).message,
        });
      }
    }

    // 3. Seed fan-out — the Verify record is the single write boundary for
    //    human-verified data, so a connected save delivers every captured
    //    fact to the seed's writable paths: the NAP ledger + provenance +
    //    listing columns (applyVerificationBackfill), verified hours →
    //    business_hours_list, social/directory profile URLs → same_as, and
    //    the owner contact → dps.owner_* + contact/outreach status
    //    (applyVerificationEnrichment — the same shared helpers the seed
    //    cockpit's own Verify record uses). Connected-contact gate (§20.4):
    //    'unreachable' / 'wrong_business' can produce no verified facts.
    const connected = !['unreachable', 'wrong_business'].includes(input.outcome);

    // The campaign's working seed — resolved once and reused by the verified
    // fan-out, the touch ledger write, and the queue snapshot merge.
    let resolvedSeedId: string | null = null;
    try {
      const { default: DirectorySeedCampaignLinkService } = await import('./DirectorySeedCampaignLinkService.js');
      resolvedSeedId = await DirectorySeedCampaignLinkService.resolveSeedIdForCampaign(campaignId);
    } catch (error) {
      logger.warn('resolveCampaignVerification: seed resolution failed (non-fatal)', ctx, {
        campaignId,
        error: (error as Error).message,
      });
    }

    if (connected && resolvedSeedId) {
      try {
        // Dynamic import: the seed service's graph reaches back toward
        // campaign reads, so a static import risks a cycle.
        const { default: directoryPresenceSeedService } = await import(
          './DirectoryPresenceSeedService.js'
        );
        const { sameAsMerged } = await directoryPresenceSeedService.applyVerificationEnrichment(
          resolvedSeedId,
          {
            outcome: input.outcome,
            verifiedHours: input.verifiedHours,
            profileUrls: [
              ...(input.verifiedSocialProfiles ?? []).map((p) => p.url?.trim()),
              ...(input.verifiedDirectoryProfiles ?? []).map((p) => p.url?.trim()),
            ].filter((u): u is string => !!u),
            ownerName,
            ownerPhone,
            ownerEmail,
            channel: 'call',
            sourceName: 'campaign_verification',
          },
          { actorId: ctx?.userId ?? 'system', actorType: 'user' },
        );

        // Confirmed vs corrected is measured against the seed's current
        // provenance — same split as the anchor path. `address` carries the
        // combined street (line1 + line2), same as the seed-mode save.
        const verified: Array<[string, string]> = (
          [
            [input.verifiedName, 'business_name'],
            [[napPatch.addressLine1, napPatch.addressLine2].filter(Boolean).join(', ') || undefined, 'address'],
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

        if (verified.length > 0) {
          await directoryPresenceSeedService.applyVerificationBackfill(resolvedSeedId, verified, {
            sourceName: 'campaign_verification',
            note: `Campaign verification — outcome: ${input.outcome}${
              input.reason ? `; reason: ${input.reason}` : ''
            }`,
            userId: ctx?.userId ?? 'system',
          });
        }
      } catch (error) {
        logger.warn('resolveCampaignVerification: seed back-fill failed (non-fatal)', ctx, {
          campaignId,
          error: (error as Error).message,
        });
      }
    }

    // 3b. The verification call is a seed touch for every outcome — the
    //     seed's cadence ledger + cascade summary see the attempt exactly as
    //     if it had been recorded from the seed cockpit (which logs the same
    //     connected / no_answer / bad_number mapping).
    if (resolvedSeedId) {
      try {
        const { default: seedService } = await import('./DirectoryPresenceSeedService.js');
        await seedService.addOutreachTouch(
          resolvedSeedId,
          {
            channel: 'call',
            outcome:
              input.outcome === 'unreachable'
                ? 'no_answer'
                : input.outcome === 'wrong_business'
                  ? 'bad_number'
                  : 'connected',
            notes: `Campaign verification — outcome: ${input.outcome}${
              input.reason ? `; reason: ${input.reason}` : ''
            }${input.callNotes ? `; ${input.callNotes}` : ''}`,
            metadata: {
              trigger_source: 'campaign_verification',
              verification_results: [
                {
                  kind: 'record_verification',
                  outcome: input.outcome,
                  owner_receptivity: input.ownerReceptivity ?? null,
                },
              ],
            },
          },
          { actorId: ctx?.userId ?? 'system', actorType: 'user' },
        );
      } catch (error) {
        logger.warn('resolveCampaignVerification: seed touch failed (non-fatal)', ctx, {
          campaignId,
          error: (error as Error).message,
        });
      }
    }

    // 4. Queue fan-out — the verification call IS outreach: stamp the linked
    //    queue rows' snapshot (the contacted decoration reads
    //    campaign_verified_at) AND merge the verified facts into
    //    verified_nap + the flat snapshot keys the derive/announce paths
    //    read — the campaign-scoped counterpart of the queue's own
    //    resolveVerification snapshot write. Covers rows bound to this
    //    campaign (processed_campaign_id) and rows bound to the seed.
    if (connected) {
      try {
        const verifiedSocial = (input.verifiedSocialProfiles ?? [])
          .filter((p) => p?.platform?.trim() && p?.url?.trim())
          .map((p) => ({ platform: p.platform.trim(), url: p.url.trim() }));
        const verifiedDirectory = (input.verifiedDirectoryProfiles ?? [])
          .filter((p) => p?.platform?.trim() && p?.url?.trim())
          .map((p) => ({ claim_status: 'unknown', ...p, platform: p.platform.trim(), url: p.url.trim() }));
        const verifiedHours =
          input.verifiedHours && typeof input.verifiedHours === 'object' && Object.keys(input.verifiedHours).length > 0
            ? input.verifiedHours
            : null;

        const verifiedNap: Record<string, any> = {};
        if (input.verifiedName?.trim()) verifiedNap.name = input.verifiedName.trim();
        if (input.verifiedPhone?.trim()) verifiedNap.phone = input.verifiedPhone.trim();
        if (input.verifiedWhatsapp?.trim()) verifiedNap.whatsapp = input.verifiedWhatsapp.trim();
        if (napPatch.addressLine1) verifiedNap.address = napPatch.addressLine1;
        if (napPatch.addressLine2) verifiedNap.address2 = napPatch.addressLine2;
        if (verifiedCity) verifiedNap.city = verifiedCity;
        if (verifiedState) verifiedNap.state = verifiedState;
        if (verifiedZip) verifiedNap.zip = verifiedZip;
        if (input.verifiedWebsite?.trim()) verifiedNap.website = input.verifiedWebsite.trim();
        if (input.verifiedEmail?.trim()) verifiedNap.email = input.verifiedEmail.trim();
        if (input.verifiedCategory?.trim()) verifiedNap.category = input.verifiedCategory.trim();
        if (ownerName) verifiedNap.owner_name = ownerName;
        if (ownerPhone) verifiedNap.owner_phone = ownerPhone;
        if (ownerEmail) verifiedNap.owner_email = ownerEmail;
        if (verifiedHours) verifiedNap.hours = verifiedHours;

        // Flat enrichment — the snapshot keys the campaign derive paths and
        // the announce draft read. `website` is only flattened via SQL when
        // the stored snapshot doesn't keep it as an object ({ status, url }
        // on scan snapshots) — same rule as the queue-mode merge.
        const flatEnrichment: Record<string, any> = {};
        if (verifiedNap.phone) flatEnrichment.phone = verifiedNap.phone;
        if (verifiedNap.whatsapp) flatEnrichment.whatsapp_number = verifiedNap.whatsapp;
        if (verifiedNap.email) flatEnrichment.email = verifiedNap.email;
        if (verifiedNap.address) flatEnrichment.address = verifiedNap.address;
        if (verifiedNap.city) flatEnrichment.address_city = verifiedNap.city;
        if (verifiedNap.state) flatEnrichment.address_state = verifiedNap.state;
        if (verifiedNap.zip) flatEnrichment.address_zip = verifiedNap.zip;
        if (verifiedNap.owner_name) flatEnrichment.owner_name = verifiedNap.owner_name;
        if (verifiedNap.owner_phone) flatEnrichment.owner_phone = verifiedNap.owner_phone;
        if (verifiedNap.owner_email) flatEnrichment.owner_email = verifiedNap.owner_email;
        if (verifiedHours) flatEnrichment.hours = verifiedHours;
        if (verifiedSocial.length > 0) flatEnrichment.social_profiles = verifiedSocial;
        if (verifiedDirectory.length > 0) flatEnrichment.directory_profiles = verifiedDirectory;

        await this.prisma.$executeRaw`
          UPDATE mkt_prospect_queue
          SET business_name = COALESCE(${verifiedNap.name ?? null}::text, business_name),
              city = COALESCE(${verifiedNap.city ?? null}::text, city),
              state = COALESCE(${verifiedNap.state ?? null}::text, state),
              category = COALESCE(${verifiedNap.category ?? null}::text, category),
              business_snapshot =
                COALESCE(business_snapshot, '{}'::jsonb)
                || ${JSON.stringify(flatEnrichment)}::jsonb
                || jsonb_build_object(
                     'campaign_verified_at', ${new Date().toISOString()}::text,
                     'verified_nap',
                     COALESCE(business_snapshot->'verified_nap', '{}'::jsonb)
                       || ${JSON.stringify(verifiedNap)}::jsonb)
                || (CASE WHEN ${verifiedNap.website ?? null}::text IS NOT NULL
                          AND jsonb_typeof(COALESCE(business_snapshot, '{}'::jsonb)->'website')
                              IS DISTINCT FROM 'object'
                         THEN jsonb_build_object('website', ${verifiedNap.website ?? ''}::text)
                         ELSE '{}'::jsonb END)
                || (CASE WHEN ${verifiedNap.address ?? null}::text IS NOT NULL
                           OR ${verifiedNap.city ?? null}::text IS NOT NULL
                           OR ${verifiedNap.state ?? null}::text IS NOT NULL
                         THEN jsonb_build_object('location', concat_ws(', ',
                           ${verifiedNap.address ?? null}::text,
                           COALESCE(${verifiedNap.city ?? null}::text, business_snapshot->>'address_city'),
                           COALESCE(${verifiedNap.state ?? null}::text, business_snapshot->>'address_state')))
                         ELSE '{}'::jsonb END),
              updated_at = now()
          WHERE (processed_campaign_id = ${campaignId} OR seed_id = ${resolvedSeedId})
            AND status IS DISTINCT FROM 'dismissed'`;
      } catch (error) {
        logger.warn('resolveCampaignVerification: queue contacted stamp failed (non-fatal)', ctx, {
          campaignId,
          error: (error as Error).message,
        });
      }
    }

    return updated;
  }

  // ====================
  // CATEGORY REGISTRATION (Migration 271)
  // ====================

  /**
   * Registers an identified category onto an existing campaign.
   *
   * Used by the category-identification act flow when the prospect's campaign
   * already exists (addToQueue → campaign_exists). Previously the category was
   * only added to the service-category vocab, so the campaign detail showed no
   * trace of it — the operator saw "category registered" but the campaign
   * itself never changed.
   *
   * Slot resolution (case-insensitive dedup):
   *   - campaign has no primary category → the label becomes the primary
   *   - label matches the primary (case-insensitive) → already_present
   *   - label already in secondary_categories → already_present
   *   - otherwise → appended to secondary_categories (capped at 9)
   *
   * Returns the updated campaign plus which slot the category landed in, so
   * the route can surface "set as primary category" vs "added as secondary
   * category" to the operator.
   */
  async registerIdentifiedCategory(
    campaignId: string,
    categoryLabel: string,
    ctx?: RequestCtx,
  ): Promise<{ campaign: any; registeredAs: 'primary' | 'secondary' | 'already_present' }> {
    const label = categoryLabel.trim();
    if (!label) {
      throw new ValidationError('category_label is required');
    }

    try {
      const campaign = await this.prisma.mkt_campaigns_list.findUnique({
        where: { id: campaignId },
      });
      if (!campaign) {
        throw new NotFoundError(`Campaign ${campaignId} not found`);
      }

      const primary = (campaign.category ?? '').trim();
      const secondary = ((campaign.secondary_categories as string[] | null) ?? [])
        .map((c) => c.trim())
        .filter(Boolean);

      const eq = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

      if (primary && eq(primary, label)) {
        return { campaign, registeredAs: 'already_present' };
      }
      if (secondary.some((c) => eq(c, label))) {
        return { campaign, registeredAs: 'already_present' };
      }

      if (!primary) {
        const updated = await this.prisma.mkt_campaigns_list.update({
          where: { id: campaignId },
          data: { category: label },
        });
        logger.info('Identified category registered as primary', ctx, { campaignId, category: label });
        return { campaign: updated, registeredAs: 'primary' };
      }

      if (secondary.length >= MAX_SECONDARY_CATEGORIES) {
        // Cap reached — treat as present rather than silently dropping.
        return { campaign, registeredAs: 'already_present' };
      }

      const updated = await this.prisma.mkt_campaigns_list.update({
        where: { id: campaignId },
        data: { secondary_categories: [...secondary, label] },
      });
      logger.info('Identified category registered as secondary', ctx, { campaignId, category: label });
      return { campaign: updated, registeredAs: 'secondary' };
    } catch (error) {
      if (error instanceof HttpError) throw error;
      logger.error('Failed to register identified category', ctx, {
        error: (error as Error).message,
        campaignId,
        category: label,
      });
      throw this.handleError(error, ctx);
    }
  }

  /**
   * Promote an identified category to the campaign's primary slot — the
   * cat-id "recommended" action.
   *
   * The incumbent primary is NOT dropped: it demotes into
   * secondary_categories (front of the list) so the prospect keeps every
   * shelf it belongs on — PG sweep engagement and its enrichments are
   * preserved. The promoted label likewise leaves secondary_categories
   * when it was already filed there.
   *
   * Refuses when the secondary slots are already full and the promoted
   * label isn't among them — retaining all categories would require an
   * 11th slot the schema doesn't have. The operator frees a slot first.
   */
  async promoteIdentifiedCategory(
    campaignId: string,
    categoryLabel: string,
    ctx?: RequestCtx,
  ): Promise<{ campaign: any; registeredAs: 'primary' | 'already_present'; demotedPrimary: string | null }> {
    const label = categoryLabel.trim();
    if (!label) {
      throw new ValidationError('category_label is required');
    }

    try {
      const campaign = await this.prisma.mkt_campaigns_list.findUnique({
        where: { id: campaignId },
      });
      if (!campaign) {
        throw new NotFoundError(`Campaign ${campaignId} not found`);
      }

      const primary = (campaign.category ?? '').trim();
      const secondary = ((campaign.secondary_categories as string[] | null) ?? [])
        .map((c) => c.trim())
        .filter(Boolean);

      const eq = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

      if (primary && eq(primary, label)) {
        return { campaign, registeredAs: 'already_present', demotedPrimary: null };
      }

      // Demoted incumbent first — it was the canonical shelf, so it keeps
      // the top secondary slot; the promoted label drops out of the list.
      const demoted: string[] = [];
      for (const c of [primary, ...secondary]) {
        if (!c || eq(c, label) || demoted.some((x) => eq(x, c))) continue;
        demoted.push(c);
      }
      if (demoted.length > MAX_SECONDARY_CATEGORIES) {
        throw new ValidationError(
          `secondary_categories is full (${MAX_SECONDARY_CATEGORIES}) — remove a secondary category before promoting "${label}"`,
        );
      }

      const updated = await this.prisma.mkt_campaigns_list.update({
        where: { id: campaignId },
        data: { category: label, secondary_categories: demoted },
      });
      logger.info('Identified category promoted to primary', ctx, {
        campaignId,
        category: label,
        demotedPrimary: primary || null,
      });
      return { campaign: updated, registeredAs: 'primary', demotedPrimary: primary || null };
    } catch (error) {
      if (error instanceof HttpError) throw error;
      logger.error('Failed to promote identified category', ctx, {
        error: (error as Error).message,
        campaignId,
        category: label,
      });
      throw this.handleError(error, ctx);
    }
  }

  // ====================
  // STAGE TRANSITION
  // ====================

  async transitionStage(input: StageTransitionInput, ctx?: RequestCtx): Promise<any> {
    const { campaignId, toStage, notes, triggerType = 'manual', changedBy } = input;

    try {
      const campaign = await this.prisma.mkt_campaigns_list.findUnique({ where: { id: campaignId } });
      if (!campaign) {
        throw new Error(`Campaign ${campaignId} not found`);
      }

      const fromStage = campaign.stage as string;
      const scope = (campaign.scope as CampaignScope) ?? 'business';
      const category = (campaign.campaign_category as CampaignCategory) || CAMPAIGN_CATEGORY_DEFAULT;
      const repairTrack = (campaign.repair_track as RepairTrack | null) ?? null;

      // Scope guard: only business-scope campaigns move through the sales
      // pipeline (seek → preview_built → shown → paid → … or the recovery
      // pipeline). Category/city/intelligence-scope campaigns are aggregate
      // scans that discover businesses and spawn business-scope children —
      // they must not advance through pipeline stages. Tenant onboarding
      // (linkTenant) is a separate flow and is not blocked here.
      if (scope !== 'business') {
        throw new ValidationError(
          `Stage transitions are only allowed for business-scope campaigns. This campaign has scope "${scope}". Use the Non-Business Campaigns table to manage aggregate-scope campaigns.`,
        );
      }

      if (!this.isValidTransition(fromStage, toStage, category, repairTrack)) {
        throw new Error(`Invalid stage transition: ${fromStage} → ${toStage}`);
      }

      // Best-effort GBP enrichment on seek → seed when no phone AND
      // no website_url are present. Soft gate: enrichment failure must NOT
      // block the transition (some campaigns advance on in-person context).
      // The audit-informed contact data should land before seeding, not
      // after (moved from seek → preview_built by the seed-stage sprint).
      if (fromStage === 'seek' && toStage === 'seed' && !campaign.phone && !campaign.website_url) {
        try {
          const { MarketingGbpEnhancerService } = await import('./MarketingGbpEnhancerService.js');
          await MarketingGbpEnhancerService.getInstance().populateContactFields(campaignId, ctx);
          logger.info('Best-effort GBP enrichment completed for seek → seed', ctx, { campaignId });
        } catch (enrichError) {
          logger.warn('Best-effort GBP enrichment failed, proceeding with transition', ctx, {
            campaignId,
            error: (enrichError as Error).message,
          });
        }
      }

      // Recovery Engine: auto-generate dispute intake link when a recovery
      // campaign (or escalated profile repair campaign) enters
      // outreach_dispatched. The link URL is included in the outreach
      // opener payload so the owner can submit their side of the dispute.
      // Best-effort — failure must NOT block the transition.
      if (
        toStage === 'outreach_dispatched' &&
        (category === 'recovery_management' || (category === 'profile_repair' && repairTrack === 'escalated'))
      ) {
        try {
          const { DisputeIntakeService } = await import('./DisputeIntakeService.js');
          const intakeKind = category === 'profile_repair' ? 'profile_repair' : 'dispute';
          await DisputeIntakeService.getInstance().generateIntakeLink(campaignId, ctx, intakeKind);
          logger.info('Intake link auto-generated for outreach_dispatched', ctx, { campaignId, intakeKind });
        } catch (intakeError) {
          logger.warn('Intake link generation failed, proceeding with transition', ctx, {
            campaignId,
            error: (intakeError as Error).message,
          });
        }
      }

      // Registry-driven intake auto-gen: for campaigns running the review
      // pipeline (review_management, triage_management, profile_repair on
      // the standard track, or the PB-08 website-gap playbook), check
      // mkt_intake_definitions for registry kinds whose trigger_stages include
      // the target stage. Generate an intake link for each match. Best-effort —
      // failure must NOT block the transition.
      //
      // profile_repair + escalated is excluded here because it gets dispute
      // intake via the recovery block above. PB-08 also carries
      // category='profile_repair' but no repair track — it is included so the
      // website_build intake (trigger_guard: playbook_code = 'PB-08') fires.
      const isWebsiteGap = category === 'profile_repair' && (campaign as any).playbook_code === 'PB-08';
      const runsReviewPipeline =
        category === 'review_management' ||
        category === 'triage_management' ||
        (category === 'profile_repair' && repairTrack === 'standard') ||
        isWebsiteGap;
      if (runsReviewPipeline) {
        try {
          const { intakeDefinitionService } = await import('./intake/IntakeDefinitionService.js');
          const { DisputeIntakeService } = await import('./DisputeIntakeService.js');
          const defs = await intakeDefinitionService.getDefinitionsForTrigger(
            toStage,
            campaign?.service_category || null,
            ctx,
            campaign,
          );
          for (const def of defs) {
            try {
              await DisputeIntakeService.getInstance().generateIntakeLink(campaignId, ctx, def.intake_kind);
              logger.info('Registry intake link auto-generated', ctx, {
                campaignId,
                intakeKind: def.intake_kind,
                triggerStage: toStage,
              });
            } catch (genError) {
              logger.warn('Registry intake link generation failed, proceeding with transition', ctx, {
                campaignId,
                intakeKind: def.intake_kind,
                error: (genError as Error).message,
              });
            }
          }
        } catch (defError) {
          logger.warn('Registry intake definition lookup failed, proceeding with transition', ctx, {
            campaignId,
            error: (defError as Error).message,
          });
        }
      }

      const updateData: any = {
        stage: toStage,
        stage_entered_at: new Date(),
      };

      const dateField = STAGE_DATE_FIELDS[toStage];
      if (dateField) {
        updateData[dateField] = new Date();
      }

      if (toStage === 'retainer_won') {
        updateData.retainer_status = 'won';
      }

      const updated = await this.prisma.mkt_campaigns_list.update({
        where: { id: campaignId },
        data: updateData,
      });

      await this.logStageTransition({
        campaignId,
        fromStage,
        toStage,
        notes,
        triggerType,
        changedBy,
      });

      // Loop-back hook (Profile Repair Fulfillment Sprint W7): when a
      // Track B sibling spawned via platform escalation reaches
      // resolved_and_closed, mark the parent campaign's platform_status
      // entry verified.
      if (toStage === 'resolved_and_closed') {
        await this.recordEscalatedPlatformResolved(campaign, ctx);
      }

      // Dead-click seed silencing: ANY transition into `dead` — the stage
      // pipeline, verifyOperatingStatus(confirmed_closed), or an automated
      // cascade — retires the directory presence + queue rows tied to this
      // campaign, so a dead prospect cannot keep a live seed publishing
      // stale NAP. Idempotent: already-suppressed seeds and dismissed
      // queue rows are skipped inside the helper.
      if (toStage === 'dead') {
        const presenceRetirement = await this.retirePresenceForClosedCampaign(
          campaignId, changedBy, ctx,
        );
        (updated as any).presence_retirement = presenceRetirement;
      }

      logger.info('Campaign stage transitioned', ctx, { campaignId, fromStage, toStage, triggerType });
      return updated;
    } catch (error) {
      logger.error('Failed to transition campaign stage', ctx, { error: (error as Error).message, campaignId, toStage });
      throw this.handleError(error, ctx);
    }
  }

  /**
   * PG retrofit (D2 — CAMPAIGN_SEED_STAGE_SPRINT_PLAN): a business campaign
   * whose prospect was preflight-seeded by its proving ground already has
   * the seed wedge done (listing created + published, claim token minted +
   * invited). Graduate the campaign straight into `seed` and mark the
   * objectively-complete seed-wedge checklist steps done so the checklist
   * reflects the preflight work. qcSeed stays unchecked — field-level QC
   * is still human review.
   *
   * Stage-guarded (only fires from `seek`) and non-fatal — it exists so
   * every path that discovers a campaign-side seed link can converge the
   * campaign: promote-time (createCampaignFromQueue fresh + idempotent
   * paths) and seed-time (createSeedsForProvingGround campaign-first
   * ordering, where the campaign graduated before the seed was minted).
   * Returns whether the advance ran.
   */
  async graduateCampaignForPreflightSeed(
    campaignId: string,
    seedId: string,
    ctx?: RequestCtx,
  ): Promise<{ advanced: boolean }> {
    try {
      const campaign = await this.prisma.mkt_campaigns_list.findUnique({
        where: { id: campaignId },
        select: { id: true, stage: true },
      });
      if (!campaign || campaign.stage !== 'seek') return { advanced: false };

      await this.transitionStage({
        campaignId,
        toStage: 'seed',
        triggerType: 'automated',
        notes: `Auto-advanced on queue graduation — proving-ground preflight minted seed ${seedId}.`,
      }, ctx);

      const { generateCampaignChecklistProgressId } = await import('../lib/id-generator.js');
      for (const stepId of [
        '_permanent_seed_place_listing',
        '_permanent_publish_seed',
        '_permanent_mint_claim_token',
        '_permanent_pitch_free_claim',
      ]) {
        await this.prisma.mkt_campaign_checklist_progress.upsert({
          where: { campaign_id_step_id: { campaign_id: campaignId, step_id: stepId } },
          create: {
            id: generateCampaignChecklistProgressId(),
            campaign_id: campaignId,
            step_id: stepId,
            completed_at: new Date(),
            completed_by: 'pg_preflight',
            note: `Auto-completed — proving-ground preflight minted seed ${seedId}.`,
          },
          update: {
            completed_at: new Date(),
            completed_by: 'pg_preflight',
          },
        });
      }
      return { advanced: true };
    } catch (advanceError) {
      logger.warn('graduateCampaignForPreflightSeed failed (non-fatal)', ctx, {
        campaignId,
        seedId,
        error: (advanceError as Error).message,
      });
      return { advanced: false };
    }
  }

  /**
   * When a Track B sibling campaign resolves, flip the escalated platform
   * on the parent Track A campaign's repair_fulfillment.platform_status to
   * 'verified'. Best-effort — logs + continues on failure.
   */
  private async recordEscalatedPlatformResolved(
    sibling: any,
    ctx?: RequestCtx,
  ): Promise<void> {
    try {
      const rf = (sibling?.repair_fulfillment as Record<string, any> | null) ?? null;
      const from = rf?.escalated_from;
      const parentId = from?.campaign_id;
      const platform = from?.platform;
      if (!parentId || !platform) return;

      const parent = await this.prisma.mkt_campaigns_list.findUnique({
        where: { id: parentId },
        select: { id: true, repair_fulfillment: true },
      });
      if (!parent) {
        logger.warn('Escalation loop-back: parent campaign not found', ctx, { siblingId: sibling.id, parentId });
        return;
      }

      const parentRf = { ...((parent.repair_fulfillment as Record<string, any>) ?? {}) };
      const status = { ...((parentRf.platform_status as Record<string, any>) ?? {}) };
      const entry = { ...((status[platform] as Record<string, any>) ?? {}) };
      entry.status = 'verified';
      entry.verified_at = new Date().toISOString();
      if (entry.note !== undefined) {
        entry.note = `${entry.note} [resolved via escalation ${sibling.id}]`;
      }
      status[platform] = entry;
      parentRf.platform_status = status;

      await this.prisma.mkt_campaigns_list.update({
        where: { id: parentId },
        data: { repair_fulfillment: parentRf },
      });
      logger.info('Escalated platform marked verified on parent campaign', ctx, {
        siblingId: sibling.id,
        parentId,
        platform,
      });
    } catch (error) {
      logger.error('Escalation loop-back failed', ctx, {
        error: (error as Error).message,
        siblingId: sibling?.id,
      });
    }
  }

  // ====================
  // OPERATING STATUS VERIFICATION
  // ====================

  /**
   * Record the result of an operator phone-verification of a prospect's
   * operating status (triggered when an audit / Google surfaces a
   * "permanently closed" label that the analyst couldn't verify).
   *
   * - confirmed_closed: appends a timestamped note to the campaign and
   *   transitions to `dead` (resurrection path exists if the business
   *   reopens). Only allowed from pre-paid review-pipeline stages and all
   *   pre-intake recovery-pipeline stages; throws on invalid transition.
   * - still_open / no_answer: appends a timestamped note only (no stage
   *   change) so the operator has a record that the Google label was
   *   checked and disproved / couldn't be confirmed.
   */
  async verifyOperatingStatus(input: {
    campaignId: string;
    outcome: 'confirmed_closed' | 'still_open' | 'no_answer';
    sourceUrl?: string;
    notes?: string;
    changedBy?: string;
  }, ctx?: RequestCtx): Promise<any> {
    const { campaignId, outcome, sourceUrl, notes, changedBy } = input;
    try {
      const campaign = await this.prisma.mkt_campaigns_list.findUnique({ where: { id: campaignId } });
      if (!campaign) throw new Error(`Campaign ${campaignId} not found`);

      const stamp = new Date().toISOString();
      const sourcePart = sourceUrl ? ` Source: ${sourceUrl}.` : '';
      const notesPart = notes ? ` ${notes}` : '';
      const verificationNote =
        outcome === 'confirmed_closed'
          ? `[${stamp}] Permanently closed verified via phone call.${sourcePart}${notesPart}`
          : outcome === 'still_open'
          ? `[${stamp}] Operating status verified via phone call: still open (Google "permanently closed" label was wrong).${sourcePart}${notesPart}`
          : `[${stamp}] Phone verification attempted — no answer.${sourcePart}${notesPart}`;

      // Append to the campaign notes field (preserve any existing notes).
      const existingNotes = (campaign.notes as string | null) ?? '';
      const updatedNotes = existingNotes
        ? `${existingNotes}\n${verificationNote}`
        : verificationNote;

      await this.prisma.mkt_campaigns_list.update({
        where: { id: campaignId },
        data: { notes: updatedNotes },
      });

      if (outcome === 'confirmed_closed') {
        // Transition to dead. The transition map allows seek/preview_built/
        // shown → dead (review) and all pre-intake recovery stages → dead.
        // An invalid transition (e.g. already paid) throws here — the
        // operator should handle paid campaigns via refund + manual stage.
        // transitionStage retires presence for ANY transition into `dead`
        // (see the toStage === 'dead' hook there) and attaches the result
        // as presence_retirement on the returned campaign.
        return await this.transitionStage({
          campaignId,
          toStage: 'dead',
          notes: verificationNote,
          triggerType: 'manual',
          changedBy,
        }, ctx);
      }

      logger.info('Operating status verification recorded', ctx, { campaignId, outcome });
      return await this.prisma.mkt_campaigns_list.findUnique({ where: { id: campaignId } });
    } catch (error) {
      logger.error('Failed to record operating status verification', ctx, { error: (error as Error).message, campaignId, outcome });
      throw this.handleError(error, ctx);
    }
  }

  /**
   * Retire the directory presence + queue rows tied to a campaign whose
   * business is confirmed permanently closed. Invoked from
   * verifyOperatingStatus(confirmed_closed) so the "dead" click is also the
   * seed-silencing click.
   *
   * - Seeds linked via directory_seed_campaign_links on this campaign OR its
   *   children (parent_campaign_id) are suppressed through
   *   DirectoryPresenceSeedService.updateStatus — which also flips the
   *   listing's is_published off. 'claimed' seeds are skipped and reported:
   *   unpublishing a customer-owned listing is a support decision, not an
   *   automated side effect.
   * - Prospect-queue rows stamped processed_campaign_id = this campaign are
   *   dismissed with reason 'unverified_closed' (idempotent).
   */
  private async retirePresenceForClosedCampaign(
    campaignId: string,
    changedBy: string | undefined,
    ctx?: RequestCtx,
  ): Promise<{
    suppressedSeedIds: string[];
    skippedClaimedSeedIds: string[];
    dismissedQueueEntryIds: string[];
    errors: string[];
  }> {
    const result = {
      suppressedSeedIds: [] as string[],
      skippedClaimedSeedIds: [] as string[],
      dismissedQueueEntryIds: [] as string[],
      errors: [] as string[],
    };

    const seedRows = await this.prisma.$queryRaw<{ id: string; status: string }[]>`
      SELECT DISTINCT dps.id, dps.status
      FROM directory_seed_campaign_links dscl
      JOIN directory_presence_seeds dps ON dps.id = dscl.seed_id
      WHERE dscl.campaign_id IN (
        SELECT id FROM mkt_campaigns_list WHERE id = ${campaignId} OR parent_campaign_id = ${campaignId}
      )
    `;

    // Queue dismissal runs BEFORE seed suppression so rows tied to the
    // campaign/seed record reason 'unverified_closed' rather than the generic
    // 'seed_suppressed' fallback updateStatus writes.
    const dismissSeedIds = seedRows
      .filter((s) => s.status !== 'claimed')
      .map((s) => s.id);
    const queueRows = await this.prisma.mkt_prospect_queue.findMany({
      where: {
        status: { not: 'dismissed' },
        OR: [
          { processed_campaign_id: campaignId },
          ...(dismissSeedIds.length > 0 ? [{ seed_id: { in: dismissSeedIds } }] : []),
        ],
      },
      select: { id: true },
    });
    if (queueRows.length > 0) {
      const { default: MarketingProspectQueueService } = await import('./MarketingProspectQueueService.js');
      for (const row of queueRows) {
        try {
          await MarketingProspectQueueService.dismiss(
            { queueEntryId: row.id, reason: 'unverified_closed' },
            ctx,
          );
          result.dismissedQueueEntryIds.push(row.id);
        } catch (err) {
          result.errors.push(`queue ${row.id}: ${(err as Error).message}`);
        }
      }
    }

    if (seedRows.length > 0) {
      const { default: directoryPresenceSeedService } = await import('./DirectoryPresenceSeedService.js');
      for (const seed of seedRows) {
        if (seed.status === 'claimed') {
          result.skippedClaimedSeedIds.push(seed.id);
          continue;
        }
        if (seed.status === 'suppressed') continue;
        try {
          await directoryPresenceSeedService.updateStatus(seed.id, 'suppressed', {
            actorType: 'user',
            actorId: changedBy,
          });
          result.suppressedSeedIds.push(seed.id);
        } catch (err) {
          result.errors.push(`seed ${seed.id}: ${(err as Error).message}`);
        }
      }
    }

    logger.info('Closed-campaign presence retired', ctx, {
      campaignId,
      suppressedSeeds: result.suppressedSeedIds.length,
      skippedClaimedSeeds: result.skippedClaimedSeedIds.length,
      dismissedQueueEntries: result.dismissedQueueEntryIds.length,
      errors: result.errors.length,
    });
    return result;
  }

  // ====================
  // PROFILE REPAIR — TRACK SWITCHING
  // ====================

  /**
   * Stage remap table for track switches (§4.3 of spec).
   * Review → Recovery: seek → audit_identified, preview_built → framework_preview_generated,
   *   shown → outreach_dispatched. paid+ → BLOCKED.
   * Recovery → Review: audit_identified → seek, framework_preview_generated → preview_built,
   *   outreach_dispatched → shown (BLOCKED — reverse not allowed),
   *   awaiting_owner_intake → shown (allowed — de-escalation before intake).
   *   intake_submitted+ → BLOCKED.
   */
  private static readonly TRACK_REMAP_REVIEW_TO_RECOVERY: Record<string, string | null> = {
    seek: 'audit_identified',
    seed: 'audit_identified',
    preview_built: 'framework_preview_generated',
    shown: 'outreach_dispatched',
    // paid and later → blocked (return null)
  };

  private static readonly TRACK_REMAP_RECOVERY_TO_REVIEW: Record<string, string | null> = {
    audit_identified: 'seek',
    framework_preview_generated: 'preview_built',
    outreach_dispatched: 'shown',
    awaiting_owner_intake: 'shown', // de-escalation before intake — allowed
    // intake_submitted and later → blocked (return null)
  };

  /**
   * Switch a profile_repair campaign between standard (review pipeline)
   * and escalated (recovery pipeline) tracks. Remaps the current stage
   * to its counterpart in the target machine, with guardrails.
   */
  async switchRepairTrack(input: {
    campaignId: string;
    toTrack: RepairTrack;
    issueType?: string;
    reason: string;
    changedBy?: string;
  }, ctx?: RequestCtx): Promise<any> {
    try {
      const campaign = await this.prisma.mkt_campaigns_list.findUnique({
        where: { id: input.campaignId },
      });
      if (!campaign) throw new Error(`Campaign ${input.campaignId} not found`);

      // Allow track switching for profile_repair campaigns and triage_management
      // campaigns (PB-05 sets triage_management — the repair triage briefing
      // bridges from triage to the repair track). On confirm, re-categorize
      // triage_management campaigns to profile_repair so the campaign enters
      // the repair pipeline.
      const isEligibleForRepairTrack =
        campaign.campaign_category === 'profile_repair' ||
        campaign.campaign_category === 'triage_management';
      if (!isEligibleForRepairTrack) {
        throw new Error('Track switching is only available for profile_repair or triage_management campaigns');
      }

      const fromTrack = (campaign.repair_track as RepairTrack | null) ?? null;
      const fromStage = campaign.stage as string;
      const toTrack = input.toTrack;

      if (fromTrack === toTrack) {
        throw new Error(`Campaign is already on the ${toTrack} track`);
      }

      if (!input.reason || input.reason.trim().length === 0) {
        throw new Error('A reason is required for track switches');
      }

      // Determine the remapped stage
      let remappedStage: string | null;
      if (fromTrack === null) {
        // Initial track confirmation from triage mode (repair_track is null,
        // stage is 'seek'). This is NOT a track switch — it's the first
        // assignment. Confirming 'standard' keeps the stage as 'seek' (the
        // Review pipeline's first stage). Confirming 'escalated' remaps
        // 'seek' → 'audit_identified' (the Recovery pipeline's first stage).
        if (toTrack === 'escalated') {
          remappedStage = MarketingCampaignService.TRACK_REMAP_REVIEW_TO_RECOVERY[fromStage] ?? null;
          if (!remappedStage) {
            throw new Error(
              `Cannot escalate from stage '${fromStage}'. Escalate before payment or refund first (operator procedure).`
            );
          }
        } else {
          // Confirming standard from triage: keep the current Review-track
          // stage (typically 'seek'). No remap needed.
          remappedStage = fromStage;
        }
      } else if (toTrack === 'escalated') {
        // Review → Recovery
        remappedStage = MarketingCampaignService.TRACK_REMAP_REVIEW_TO_RECOVERY[fromStage] ?? null;
        if (!remappedStage) {
          throw new Error(
            `Cannot escalate from stage '${fromStage}'. Escalate before payment or refund first (operator procedure).`
          );
        }
      } else {
        // Recovery → Review (de-escalation)
        remappedStage = MarketingCampaignService.TRACK_REMAP_RECOVERY_TO_REVIEW[fromStage] ?? null;
        if (!remappedStage) {
          throw new Error(
            `Cannot de-escalate from stage '${fromStage}'. Evidence already collected — finish on the recovery track.`
          );
        }
      }

      // If switching TO escalated while entering outreach_dispatched equivalent,
      // we need to auto-generate the intake link (same hook as transitionStage).
      // The remapped stage for 'shown' → 'outreach_dispatched' triggers this.
      const needsIntakeLink = toTrack === 'escalated' && remappedStage === 'outreach_dispatched';

      // If switching AWAY from escalated during awaiting_owner_intake,
      // void the outstanding intake token.
      const needsTokenVoid = fromTrack === 'escalated' && fromStage === 'awaiting_owner_intake';

      const updateData: any = {
        repair_track: toTrack,
        stage: remappedStage,
        stage_entered_at: new Date(),
        track_decided_at: new Date(),
        track_decision_reason: input.reason,
      };

      // Re-categorize triage_management campaigns to profile_repair on track
      // confirmation — the campaign transitions from triage mode to the
      // repair pipeline. profile_repair campaigns are already categorized.
      if (campaign.campaign_category === 'triage_management') {
        updateData.campaign_category = 'profile_repair';
      }

      // The triage AI emits a free-form diagnosis here and the column is
      // VarChar(40) — normalize to the canonical triage token so the write
      // cannot overflow and resolveSeekTemplateId can match it.
      if (input.issueType) {
        updateData.repair_issue_type = normalizeRepairIssueType(input.issueType);
      }

      const updated = await this.prisma.mkt_campaigns_list.update({
        where: { id: input.campaignId },
        data: updateData,
      });

      // Log the track switch in stage history
      await this.logStageTransition({
        campaignId: input.campaignId,
        fromStage,
        toStage: remappedStage,
        notes: `Track switch: ${fromTrack ?? 'triage'} → ${toTrack}. Reason: ${input.reason}`,
        triggerType: 'track_switch',
        changedBy: input.changedBy,
      });

      // Auto-generate intake link if needed
      if (needsIntakeLink) {
        try {
          const { DisputeIntakeService } = await import('./DisputeIntakeService.js');
          await DisputeIntakeService.getInstance().generateIntakeLink(input.campaignId, ctx, 'profile_repair');
          logger.info('Intake link auto-generated for track switch to escalated', ctx, { campaignId: input.campaignId });
        } catch (intakeError) {
          logger.warn('Intake link generation failed during track switch', ctx, {
            campaignId: input.campaignId,
            error: (intakeError as Error).message,
          });
        }
      }

      // Void outstanding intake token if de-escalating from awaiting_owner_intake
      if (needsTokenVoid) {
        try {
          await this.prisma.mkt_dispute_intake.updateMany({
            where: {
              campaign_id: input.campaignId,
              submitted_at: null,
              expires_at: { gt: new Date() },
            },
            data: { expires_at: new Date() },
          });
          logger.info('Outstanding intake token voided during de-escalation', ctx, { campaignId: input.campaignId });
        } catch (voidError) {
          logger.warn('Failed to void intake token during de-escalation', ctx, {
            campaignId: input.campaignId,
            error: (voidError as Error).message,
          });
        }
      }

      logger.info('Profile repair track switched', ctx, {
        campaignId: input.campaignId,
        fromTrack,
        toTrack,
        fromStage,
        remappedStage,
      });

      return updated;
    } catch (error) {
      logger.error('Failed to switch repair track', ctx, {
        error: (error as Error).message,
        campaignId: input.campaignId,
      });
      throw this.handleError(error, ctx);
    }
  }

  /**
   * PB-08 / A7 — confirm the website build-scope decision.
   *
   * The positioning audit's build_scope.recommended is advisory; this commits
   * the operator's decision to campaign.playbook_decision — the decision
   * analog of repair track confirmation. The column is playbook-agnostic
   * (migration 309); this writer namespaces its payload kind
   * 'website_build_scope'. No stage remap: the website-gap motion keeps its
   * stage; the decision is workflow state only.
   *
   * Eligibility mirrors the web gate (repairCampaignGate.isWebsiteGapCampaign):
   * playbook_code === 'PB-08' is definitive, and the accepted triage result's
   * effective playbook archetype === 'A7' is the belt-and-braces fallback.
   */
  async confirmWebsiteBuildScope(input: {
    campaignId: string;
    scope: 'new_build' | 'rebuild' | 'repair' | 'secure_and_refresh';
    reason: string;
    deliveryMode?: 'dfy' | 'diy';
    changedBy?: string;
  }, ctx?: RequestCtx): Promise<any> {
    try {
      const campaign = await this.prisma.mkt_campaigns_list.findUnique({
        where: { id: input.campaignId },
      });
      if (!campaign) throw new Error(`Campaign ${input.campaignId} not found`);

      let archetype: string | null = null;
      const triageRow = await this.prisma.mkt_campaign_triage_results.findFirst({
        where: { campaign_id: input.campaignId, is_operator_accepted: true },
        include: {
          playbook: { select: { archetype: true } },
          overridden_playbook: { select: { archetype: true } },
        },
      });
      archetype = (triageRow as any)?.overridden_playbook?.archetype
        ?? (triageRow as any)?.playbook?.archetype
        ?? null;

      const isWebsiteGap = campaign.playbook_code === 'PB-08' || archetype === 'A7';
      if (!isWebsiteGap) {
        throw new Error('Build-scope confirmation is only available for website-gap (PB-08 / A7) campaigns');
      }
      if (!input.reason || input.reason.trim().length === 0) {
        throw new Error('A reason is required for build-scope confirmation');
      }

      // Record divergence from the latest positioning audit's recommendation.
      const latestAudit = await this.prisma.mkt_audits_list.findFirst({
        where: { campaign_id: input.campaignId, platform: 'website_positioning' },
        orderBy: { created_at: 'desc' },
      });
      const recommended = (latestAudit?.audit_data as any)?.build_scope?.recommended ?? null;

      // Delivery mode (dfy/diy) is scope-gated: an explicit mode must be one
      // the scope offers, and a re-confirm only carries a prior mode forward
      // while it remains valid for the new scope.
      const scopeModes = modesForScope(input.scope);
      if (input.deliveryMode && !scopeModes.includes(input.deliveryMode)) {
        throw new Error(`Delivery mode '${input.deliveryMode}' is not offered for scope '${input.scope}'`);
      }
      const prior = (campaign.playbook_decision as Record<string, any> | null) ?? null;
      const carriedMode =
        prior?.kind === 'website_build_scope' && isBuildDeliveryMode(prior.delivery_mode) && scopeModes.includes(prior.delivery_mode)
          ? prior.delivery_mode
          : null;
      const deliveryMode = input.deliveryMode ?? carriedMode;

      // Mode-flip guard — the same invariant as PATCH
      // /website-gap/delivery-mode (WebsiteBuildExecutionService): a chosen
      // lane is immutable once execution artifacts exist. An explicit mode
      // change through scope re-confirmation must not bypass the lock.
      if (
        input.deliveryMode &&
        prior?.kind === 'website_build_scope' &&
        isBuildDeliveryMode(prior.delivery_mode) &&
        input.deliveryMode !== prior.delivery_mode
      ) {
        const reasons = await deliveryModeLockReasons(this.prisma, campaign);
        if (reasons.length > 0) {
          throw new ConflictError(
            `delivery_mode_locked: the delivery mode cannot change after execution has begun (${reasons.join('; ')})`,
          );
        }
      }

      const decision = {
        kind: 'website_build_scope',
        confirmed_scope: input.scope,
        recommended_scope: recommended,
        diverged_from_audit: recommended ? recommended !== input.scope : null,
        reason: input.reason,
        decided_at: new Date().toISOString(),
        decided_by: input.changedBy ?? null,
        audit_id: latestAudit?.id ?? null,
        ...(deliveryMode ? { delivery_mode: deliveryMode } : {}),
      };

      const updated = await this.prisma.mkt_campaigns_list.update({
        where: { id: input.campaignId },
        data: { playbook_decision: decision },
      });

      await this.logStageTransition({
        campaignId: input.campaignId,
        fromStage: campaign.stage,
        toStage: campaign.stage,
        notes: `Build scope confirmed: ${input.scope}${
          recommended && recommended !== input.scope ? ` (audit recommended ${recommended})` : ''
        }. Reason: ${input.reason}`,
        triggerType: 'build_scope_confirm',
        changedBy: input.changedBy,
      });

      logger.info('Website gap build scope confirmed', ctx, {
        campaignId: input.campaignId,
        scope: input.scope,
        recommended,
      });

      return updated;
    } catch (error) {
      logger.error('Failed to confirm website build scope', ctx, {
        error: (error as Error).message,
        campaignId: input.campaignId,
      });
      throw this.handleError(error, ctx);
    }
  }

  /**
   * Set the REVIEW lane's delivery mode (PB-02 / A1 review responses).
   *
   * The dfy/diy vocabulary is shared with the repair and website lanes, but the
   * division of labour is the review lane's own:
   *   DIY — the platform obtained the reviews and drafted the responses; the
   *         OWNER posts them.
   *   DFY — the platform posts the responses on the owner's behalf, on
   *         delegated access.
   *
   * Stored in `playbook_decision` — the playbook-agnostic decision column
   * (migration 309) — namespaced `kind='review_delivery_mode'`, exactly as
   * PB-08 namespaces `kind='website_build_scope'`. One campaign holds one
   * decision, which is fine: a review-lane campaign has no website decision.
   */
  async setReviewDeliveryMode(
    campaignId: string,
    mode: 'dfy' | 'diy',
    changedBy?: string,
    ctx?: RequestCtx,
  ): Promise<any> {
    return this.writeDeliveryDecision(campaignId, 'review_delivery_mode', mode, changedBy, ctx);
  }

  /**
   * Set the RECOVERY lane's delivery mode (PB-04 / A2 — BBB complaints,
   * suspensions, ownership disputes, reinstatement appeals).
   *
   * Same shape as the review lane, one step further along the same road: the
   * platform produces the written case either way, and the fork is who *files*
   * it.
   *   DIY — the platform drafted the resolution and appeal; the OWNER submits.
   *   DFY — the platform files it on the owner's behalf, on delegated access.
   */
  async setRecoveryDeliveryMode(
    campaignId: string,
    mode: 'dfy' | 'diy',
    changedBy?: string,
    ctx?: RequestCtx,
  ): Promise<any> {
    return this.writeDeliveryDecision(campaignId, 'recovery_delivery_mode', mode, changedBy, ctx);
  }

  /**
   * Write a delivery-lane decision into `playbook_decision` — the
   * playbook-agnostic decision column (migration 309), namespaced by `kind`,
   * exactly as PB-08 namespaces `kind='website_build_scope'`. One campaign
   * holds one decision, which is fine: the lanes that write here (PB-02
   * review, PB-04 recovery) are mutually exclusive on a campaign.
   */
  private async writeDeliveryDecision(
    campaignId: string,
    kind: 'review_delivery_mode' | 'recovery_delivery_mode',
    mode: 'dfy' | 'diy',
    changedBy?: string,
    ctx?: RequestCtx,
  ): Promise<any> {
    try {
      if (mode !== 'dfy' && mode !== 'diy') {
        throw new ValidationError(`Unknown delivery mode '${mode}'`);
      }
      const campaign = await this.prisma.mkt_campaigns_list.findUnique({
        where: { id: campaignId },
        select: { id: true, playbook_decision: true },
      });
      if (!campaign) throw new NotFoundError(`Campaign ${campaignId} not found`);

      const prior = (campaign.playbook_decision as Record<string, any> | null) ?? null;
      const decision = {
        kind,
        delivery_mode: mode,
        decided_at: new Date().toISOString(),
        decided_by: changedBy ?? null,
        // Carry a prior same-kind decision's reason forward when re-setting.
        ...(prior?.kind === kind && prior.reason ? { reason: prior.reason } : {}),
      };

      const updated = await this.prisma.mkt_campaigns_list.update({
        where: { id: campaignId },
        data: { playbook_decision: decision },
      });

      logger.info('Delivery mode set', ctx, { campaignId, kind, mode });
      return updated;
    } catch (error) {
      logger.error('Failed to set delivery mode', ctx, {
        error: (error as Error).message, campaignId, kind, mode,
      });
      throw this.handleError(error, ctx);
    }
  }

  private async logStageTransition(params: {
    campaignId: string;
    fromStage: string | null;
    toStage: string;
    notes?: string;
    triggerType?: string;
    changedBy?: string;
  }): Promise<void> {
    try {
      await this.prisma.mkt_stage_history_list.create({
        data: {
          id: generateStageHistoryId(),
          campaign_id: params.campaignId,
          from_stage: params.fromStage,
          to_stage: params.toStage,
          notes: params.notes || null,
          trigger_type: params.triggerType || 'manual',
          changed_by: params.changedBy || null,
        },
      });
    } catch (error) {
      logger.error('Failed to log stage transition', undefined, { error: (error as Error).message, campaignId: params.campaignId });
    }
  }

  // ====================
  // DELETE
  // ====================

  async deleteCampaign(id: string, ctx?: RequestCtx): Promise<void> {
    try {
      await this.prisma.mkt_campaigns_list.delete({ where: { id } });
      logger.info('Campaign deleted', ctx, { campaignId: id });
    } catch (error) {
      logger.error('Failed to delete campaign', ctx, { error: (error as Error).message, campaignId: id });
      throw this.handleError(error, ctx);
    }
  }

  // ====================
  // DASHBOARD
  // ====================

  async getDashboardStats(ctx?: RequestCtx): Promise<any> {
    try {
      const stageCounts = await this.prisma.mkt_campaigns_list.groupBy({
        by: ['stage'],
        _count: { id: true },
      });

      const totalRevenue = await this.prisma.mkt_campaigns_list.aggregate({
        _sum: { amount_paid_cents: true },
      });

      const totalRetainerRevenue = await this.prisma.mkt_campaigns_list.aggregate({
        _sum: { retainer_amount_cents: true },
        where: { retainer_status: 'won' },
      });

      const totalCampaigns = await this.prisma.mkt_campaigns_list.count();

      const activeStages = ['seek', 'seed', 'preview_built', 'shown', 'paid', 'delivered', 'retainer_pitched'];
      const activeCampaigns = await this.prisma.mkt_campaigns_list.count({
        where: { stage: { in: activeStages } },
      });

      const retainersWon = await this.prisma.mkt_campaigns_list.count({
        where: { retainer_status: 'won' },
      });

      const paidCount = await this.prisma.mkt_campaigns_list.count({
        where: { stage: { in: ['paid', 'delivered', 'retainer_pitched', 'retainer_won'] } },
      });
      const shownCount = await this.prisma.mkt_campaigns_list.count({
        where: { stage: { in: ['shown', 'paid', 'delivered', 'retainer_pitched', 'retainer_won'] } },
      });
      const conversionRate = shownCount > 0 ? paidCount / shownCount : 0;

      const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
      const weeklyRevenue = await this.prisma.mkt_campaigns_list.aggregate({
        _sum: { amount_paid_cents: true },
        where: { date_paid: { gte: weekAgo } },
      });

      // Also aggregate from marketing_revenue table for payment-confirmed revenue
      const marketingRevenueAgg = await (this.prisma as any).marketing_revenue.aggregate({
        _sum: { amount_cents: true },
        _count: { id: true },
      }).catch(() => ({ _sum: { amount_cents: 0 }, _count: { id: 0 } }));

      const weeklyMarketingRevenue = await (this.prisma as any).marketing_revenue.aggregate({
        _sum: { amount_cents: true },
        where: { recorded_at: { gte: weekAgo } },
      }).catch(() => ({ _sum: { amount_cents: 0 } }));

      const weeklyPreviews = await this.prisma.mkt_campaigns_list.count({
        where: {
          stage: { in: ['preview_built', 'shown', 'paid', 'delivered', 'retainer_pitched', 'retainer_won'] },
          date_entered: { gte: weekAgo },
        },
      });

      const weeklyDelivered = await this.prisma.mkt_campaigns_list.count({
        where: {
          stage: { in: ['delivered', 'retainer_pitched', 'retainer_won'] },
          date_entered: { gte: weekAgo },
        },
      });

      const recentTransitions = await this.prisma.mkt_stage_history_list.findMany({
        take: 10,
        orderBy: { changed_at: 'desc' },
        include: { mkt_campaigns_list: { select: { business_name: true, display_id: true } } },
      });

      const totalConversions = await this.prisma.mkt_campaigns_list.count({
        where: { tenant_id: { not: null } },
      });

      const resurrectedConversions = await this.prisma.mkt_stage_history_list.count({
        where: { to_stage: 'tenant_onboarded', from_stage: { in: RESURRECTION_STAGES } },
      });

      const stageMap: Record<string, number> = {};
      stageCounts.forEach((s: any) => { stageMap[s.stage] = s._count.id; });

      // Motion segmentation — the pipeline/revenue cards are prospect-campaign
      // metrics, but mkt_campaigns_list also holds intelligence, proving-ground,
      // and directory-enrichment campaigns that never traverse shown → paid.
      // Expose the mix so the dashboard can keep the top-line cards honest
      // (and scope the stage bars to the prospect motion).
      const categoryCounts = await this.prisma.mkt_campaigns_list.groupBy({
        by: ['campaign_category'],
        _count: { id: true },
      });
      const scopeCounts = await this.prisma.mkt_campaigns_list.groupBy({
        by: ['scope'],
        _count: { id: true },
      });
      const prospectStageCounts = await this.prisma.mkt_campaigns_list.groupBy({
        by: ['stage'],
        _count: { id: true },
        where: { scope: 'business' },
      });

      const categoryMap: Record<string, number> = {};
      categoryCounts.forEach((s: any) => { categoryMap[s.campaign_category ?? 'prospect'] = s._count.id; });
      const scopeMap: Record<string, number> = {};
      scopeCounts.forEach((s: any) => { scopeMap[s.scope] = s._count.id; });
      const prospectStageMap: Record<string, number> = {};
      prospectStageCounts.forEach((s: any) => { prospectStageMap[s.stage] = s._count.id; });

      return {
        totalCampaigns,
        activeCampaigns,
        stageCounts: stageMap,
        byCategory: categoryMap,
        byScope: scopeMap,
        prospectStageCounts: prospectStageMap,
        prospectCampaigns: scopeMap.business ?? 0,
        intelligenceCampaigns: scopeMap.intelligence ?? 0,
        provingGroundCampaigns: categoryMap.proving_ground ?? 0,
        totalRevenueCents: totalRevenue._sum.amount_paid_cents || 0,
        marketingRevenueCents: marketingRevenueAgg._sum.amount_cents || 0,
        marketingRevenueCount: marketingRevenueAgg._count.id || 0,
        totalRetainerRevenueCents: totalRetainerRevenue._sum.retainer_amount_cents || 0,
        totalRetainersWon: retainersWon,
        conversionRate,
        weeklyRevenueCents: weeklyRevenue._sum.amount_paid_cents || 0,
        weeklyMarketingRevenueCents: weeklyMarketingRevenue._sum.amount_cents || 0,
        weeklyPreviews,
        weeklyDelivered,
        recentTransitions,
        totalConversions,
        resurrectedConversions,
      };
    } catch (error) {
      logger.error('Failed to get dashboard stats', ctx, { error: (error as Error).message });
      throw this.handleError(error, ctx);
    }
  }

  // ====================
  // AUTO-ADVANCE (called by scheduled job)
  // ====================

  async autoAdvanceStaleShownCampaigns(days: number = 7, ctx?: RequestCtx): Promise<{ advanced: number; skipped: number }> {
    const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    try {
      const stale = await this.prisma.mkt_campaigns_list.findMany({
        where: {
          stage: 'shown',
          stage_entered_at: { lt: cutoff },
        },
        select: { id: true, next_follow_up_at: true, last_contacted_at: true },
      });

      // G1 guard: skip campaigns with live unconverted preview tokens —
      // 30-day tokens outlive the 7-day stale window; late QR conversions
      // must not land on a 'lost' campaign (resurrection transitions are the safety net)
      const staleIds = stale.map((c: any) => c.id);
      const liveTokenCampaigns = staleIds.length > 0
        ? await this.prisma.mkt_deliverable_preview_tokens.findMany({
            where: {
              campaign_id: { in: staleIds },
              converted_at: null,
              expires_at: { gt: new Date() },
            },
            select: { campaign_id: true },
            distinct: ['campaign_id'],
          })
        : [];
      const guardedIds = new Set(liveTokenCampaigns.map((t: any) => t.campaign_id));

      let advanced = 0;
      let skipped = 0;
      const now = new Date();
      for (const campaign of stale) {
        if (guardedIds.has(campaign.id)) {
          skipped++;
          logger.info('Auto-advance skipped: campaign has live unconverted preview tokens', ctx, { campaignId: campaign.id });
          continue;
        }

        // Sprint 2 follow-up guard: respect scheduled follow-ups.
        //  - next_follow_up_at in the future → skip (do not auto-lose)
        //  - next_follow_up_at in the past AND last_contacted_at is older than
        //    the follow-up date → auto-advance (follow-up was missed)
        //  - no next_follow_up_at → keep existing 7-day rule
        const nextFu = campaign.next_follow_up_at ? new Date(campaign.next_follow_up_at) : null;
        if (nextFu) {
          if (nextFu > now) {
            skipped++;
            logger.info('Auto-advance skipped: future follow-up scheduled', ctx, { campaignId: campaign.id, next_follow_up_at: nextFu, reason: 'follow_up_scheduled' });
            continue;
          }
          // Follow-up is in the past — only auto-advance if the operator
          // hasn't contacted since the follow-up was due.
          const lastContact = campaign.last_contacted_at ? new Date(campaign.last_contacted_at) : null;
          if (lastContact && lastContact >= nextFu) {
            skipped++;
            logger.info('Auto-advance skipped: contacted after follow-up due date', ctx, { campaignId: campaign.id, last_contacted_at: lastContact, reason: 'recent_contact' });
            continue;
          }
        }

        try {
          await this.transitionStage({
            campaignId: campaign.id,
            toStage: 'lost',
            triggerType: 'automated',
            notes: `Auto-advanced: no response after ${days} days`,
          });
          advanced++;
        } catch (error) {
          logger.error('Failed to auto-advance campaign', ctx, { error: (error as Error).message, campaignId: campaign.id });
        }
      }

      logger.info(`Auto-advanced ${advanced} stale shown campaigns to lost (${skipped} skipped — live tokens / follow-ups / recent contacts)`, ctx, { advanced, skipped, days });
      return { advanced, skipped };
    } catch (error) {
      logger.error('Failed to auto-advance stale campaigns', ctx, { error: (error as Error).message });
      throw this.handleError(error, ctx);
    }
  }

  // ====================
  // TENANT CONVERSION (Tenant Prospecting Channel — Sprint 5A)
  // ====================

  mapCategoryToDemoTemplate(category: string): 'grocery' | 'convenience' | 'specialty_retail' {
    const c = (category || '').toLowerCase();
    if (c.includes('grocery') || c.includes('supermarket') || c.includes('food')) return 'grocery';
    if (c.includes('convenience') || c.includes('corner') || c.includes('bodega')) return 'convenience';
    return 'specialty_retail';
  }

  async linkTenant(input: LinkTenantInput, ctx?: RequestCtx): Promise<any> {
    const { campaignId, tenantId, conversionSource, changedBy } = input;
    try {
      const campaign = await this.prisma.mkt_campaigns_list.findUnique({ where: { id: campaignId } });
      if (!campaign) {
        throw new Error(`Campaign ${campaignId} not found`);
      }

      const fromStage = campaign.stage as string;
      const category = (campaign.campaign_category as CampaignCategory) || CAMPAIGN_CATEGORY_DEFAULT;
      if (fromStage !== 'tenant_onboarded' && !this.isValidTransition(fromStage, 'tenant_onboarded', category)) {
        throw new Error(`Invalid stage transition: ${fromStage} → tenant_onboarded`);
      }

      const resurrected = RESURRECTION_STAGES.includes(fromStage);
      const notes = resurrected
        ? `Resurrected: converted via ${conversionSource} after ${fromStage}`
        : `Converted via ${conversionSource}`;

      const updateData: any = {
        tenant_id: tenantId,
        last_touch_source: conversionSource,
        stage: 'tenant_onboarded',
        stage_entered_at: new Date(),
        date_tenant_onboarded: new Date(),
      };
      if (!campaign.first_touch_source) {
        updateData.first_touch_source = conversionSource;
      }

      const updated = await this.prisma.mkt_campaigns_list.update({
        where: { id: campaignId },
        data: updateData,
      });

      if (fromStage !== 'tenant_onboarded') {
        await this.logStageTransition({
          campaignId,
          fromStage,
          toStage: 'tenant_onboarded',
          notes,
          triggerType: conversionSource === 'manual' ? 'manual' : 'system',
          changedBy,
        });
      }

      this.fireConversionNotification(updated, tenantId, conversionSource, resurrected, ctx);

      logger.info('Campaign linked to tenant', ctx, { campaignId, tenantId, conversionSource, resurrected });
      return updated;
    } catch (error) {
      logger.error('Failed to link campaign to tenant', ctx, { error: (error as Error).message, campaignId, tenantId });
      throw this.handleError(error, ctx);
    }
  }

  private fireConversionNotification(campaign: any, tenantId: string, conversionSource: ConversionSource, resurrected: boolean, ctx?: RequestCtx): void {
    (async () => {
      try {
        await getBillingNotificationService().sendNotification({
          tenantId,
          type: 'marketing_campaign_converted',
          metadata: {
            campaignId: campaign.id,
            displayId: campaign.display_id,
            businessName: campaign.business_name,
            conversionSource,
            resurrected,
          },
        });
      } catch (error) {
        logger.error('Failed to fire conversion notification', ctx, { error: (error as Error).message, campaignId: campaign.id, tenantId });
      }
    })();
  }

  async generateDemoStorefront(campaignId: string, ctx?: RequestCtx): Promise<DemoStorefrontResult> {
    try {
      const campaign = await this.prisma.mkt_campaigns_list.findUnique({ where: { id: campaignId } });
      if (!campaign) {
        throw new Error(`Campaign ${campaignId} not found`);
      }

      const { default: deliverableService } = await import('./MarketingDeliverableService');

      // Reuse existing active demo if still live
      if (campaign.demo_tenant_id) {
        const existingDemo = await this.prisma.tenants.findUnique({
          where: { id: campaign.demo_tenant_id },
          select: { id: true, slug: true, is_demo: true, location_status: true, demo_expires_at: true, demo_template: true },
        });
        if (existingDemo?.is_demo && existingDemo.location_status === 'active'
          && existingDemo.demo_expires_at && existingDemo.demo_expires_at > new Date()) {
          const token = await deliverableService.generateCampaignToken(campaignId, 'demo_storefront');
          return {
            demoTenantId: existingDemo.id,
            slug: existingDemo.slug || '',
            template: existingDemo.demo_template || 'specialty_retail',
            expiresAt: existingDemo.demo_expires_at,
            previewToken: token.token,
            previewUrl: `${unifiedConfig.webUrl}/p/deliverable/${token.token}`,
            demoUrl: `${unifiedConfig.webUrl}/t/${existingDemo.slug}?ptoken=${token.token}`,
          };
        }
      }

      const template = this.mapCategoryToDemoTemplate(campaign.category);
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

      const demo = await DemoTenantService.createDemoTenant({
        template,
        businessName: campaign.business_name ?? undefined,
        expiresAt,
      });

      await this.prisma.mkt_campaigns_list.update({
        where: { id: campaignId },
        data: { demo_tenant_id: demo.tenantId },
      });

      const token = await deliverableService.generateCampaignToken(campaignId, 'demo_storefront');

      logger.info('Demo storefront generated for campaign', ctx, { campaignId, demoTenantId: demo.tenantId, template });

      return {
        demoTenantId: demo.tenantId,
        slug: demo.slug,
        template: demo.template,
        expiresAt: demo.expiresAt,
        previewToken: token.token,
        previewUrl: `${unifiedConfig.webUrl}/p/deliverable/${token.token}`,
        demoUrl: `${unifiedConfig.webUrl}/t/${demo.slug}?ptoken=${token.token}`,
      };
    } catch (error) {
      logger.error('Failed to generate demo storefront', ctx, { error: (error as Error).message, campaignId });
      throw this.handleError(error, ctx);
    }
  }

  async getConversionStats(ctx?: RequestCtx): Promise<any> {
    try {
      const totalConversions = await this.prisma.mkt_campaigns_list.count({
        where: { tenant_id: { not: null } },
      });

      const lastTouchGroups = await this.prisma.mkt_campaigns_list.groupBy({
        by: ['last_touch_source'],
        where: { tenant_id: { not: null } },
        _count: { id: true },
      });

      const firstTouchGroups = await this.prisma.mkt_campaigns_list.groupBy({
        by: ['first_touch_source'],
        where: { tenant_id: { not: null } },
        _count: { id: true },
      });

      const originGroups = await this.prisma.mkt_campaigns_list.groupBy({
        by: ['campaign_origin'],
        where: { tenant_id: { not: null } },
        _count: { id: true },
      });

      const resurrectedConversions = await this.prisma.mkt_stage_history_list.count({
        where: { to_stage: 'tenant_onboarded', from_stage: { in: RESURRECTION_STAGES } },
      });

      const funnelStages = ['shown', 'paid', 'delivered', 'retainer_won', 'tenant_onboarded'];
      const funnelCount = await this.prisma.mkt_campaigns_list.count({
        where: { stage: { in: funnelStages } },
      });
      const conversionRate = funnelCount > 0 ? totalConversions / funnelCount : 0;

      const tokensIssued = await this.prisma.mkt_deliverable_preview_tokens.count();
      const tokensViewed = await this.prisma.mkt_deliverable_preview_tokens.count({ where: { viewed_at: { not: null } } });
      const tokensConverted = await this.prisma.mkt_deliverable_preview_tokens.count({ where: { converted_at: { not: null } } });
      const demoTokensIssued = await this.prisma.mkt_deliverable_preview_tokens.count({ where: { token_type: 'demo_storefront' } });
      const demoTokensConverted = await this.prisma.mkt_deliverable_preview_tokens.count({ where: { token_type: 'demo_storefront', converted_at: { not: null } } });

      const converted = await this.prisma.mkt_campaigns_list.findMany({
        where: { tenant_id: { not: null }, date_tenant_onboarded: { not: null } },
        select: { date_entered: true, date_tenant_onboarded: true },
      });
      let avgDaysToConvert = 0;
      if (converted.length > 0) {
        const totalMs = converted.reduce((sum: number, c: any) =>
          sum + (c.date_tenant_onboarded.getTime() - c.date_entered.getTime()), 0);
        avgDaysToConvert = totalMs / converted.length / (24 * 60 * 60 * 1000);
      }

      const toMap = (groups: any[], key: string) => {
        const map: Record<string, number> = {};
        groups.forEach((g: any) => { map[g[key] || 'unknown'] = g._count.id; });
        return map;
      };

      return {
        totalConversions,
        conversionRate,
        byLastTouchSource: toMap(lastTouchGroups, 'last_touch_source'),
        byFirstTouchSource: toMap(firstTouchGroups, 'first_touch_source'),
        byOrigin: toMap(originGroups, 'campaign_origin'),
        resurrectedConversions,
        tokensIssued,
        tokensViewed,
        tokensConverted,
        qrViewRate: tokensIssued > 0 ? tokensViewed / tokensIssued : 0,
        qrConversionRate: tokensViewed > 0 ? tokensConverted / tokensViewed : 0,
        demoTokensIssued,
        demoClaimRate: demoTokensIssued > 0 ? demoTokensConverted / demoTokensIssued : 0,
        avgDaysToConvert: Math.round(avgDaysToConvert * 10) / 10,
      };
    } catch (error) {
      logger.error('Failed to get conversion stats', ctx, { error: (error as Error).message });
      throw this.handleError(error, ctx);
    }
  }

  // ====================
  // PAYMENT COLLECTION (Payment Collection Sprint)
  // ====================

  async markCampaignPaid(input: MarkCampaignPaidInput, ctx?: RequestCtx): Promise<any> {
    const {
      campaignId,
      amountCents,
      discountCents,
      orderId,
      gatewayType,
      gatewayTransactionId,
      source,
      couponCode,
      subscriptionTierId,
      serviceCategory,
      changedBy,
    } = input;

    try {
      const campaign = await this.prisma.mkt_campaigns_list.findUnique({ where: { id: campaignId } });
      if (!campaign) {
        throw new Error(`Campaign ${campaignId} not found`);
      }

      const fromStage = campaign.stage as string;
      const validPaidTransitions = ['shown', 'preview_built', 'paid', 'delivered', 'lost', 'dead'];
      if (!validPaidTransitions.includes(fromStage)) {
        throw new Error(`Cannot mark campaign paid from stage: ${fromStage}`);
      }

      const isResurrection = fromStage === 'lost' || fromStage === 'dead';
      const updateData: any = {
        stage: 'paid',
        stage_entered_at: new Date(),
        date_paid: new Date(),
        amount_paid_cents: amountCents,
        last_touch_source: source,
      };
      if (!campaign.first_touch_source) {
        updateData.first_touch_source = source;
      }
      if (couponCode) {
        updateData.coupon_code = couponCode;
      }
      if (subscriptionTierId) {
        updateData.subscription_tier_id = subscriptionTierId;
      }
      if (serviceCategory) {
        updateData.service_category = serviceCategory;
      }

      const updated = await this.prisma.mkt_campaigns_list.update({
        where: { id: campaignId },
        data: updateData,
      });

      await this.logStageTransition({
        campaignId,
        fromStage,
        toStage: 'paid',
        notes: isResurrection
          ? `Resurrected: paid via ${source} after ${fromStage} (${gatewayType})`
          : `Paid via ${source} (${gatewayType})`,
        triggerType: source === 'manual' ? 'manual' : 'system',
        changedBy,
      });

      await this.recordMarketingRevenue({
        campaignId,
        amountCents,
        discountCents,
        orderId,
        gatewayType,
        gatewayTransactionId,
        source,
        subscriptionTierId,
        serviceCategory: serviceCategory || campaign.service_category || undefined,
      }, ctx);

      this.firePaymentNotification(updated, gatewayType, amountCents, source, ctx);

      const scorecardService = MarketingScorecardService.getInstance();
      const today = new Date();
      const existingScorecard = await scorecardService.getScorecard(campaign.assigned_to || 'system', today, ctx);
      await scorecardService.upsertScorecard({
        userId: campaign.assigned_to || 'system',
        date: today,
        packagesPaid: (existingScorecard?.packages_paid || 0) + 1,
        revenueCollectedCents: (existingScorecard?.revenue_collected_cents || 0) + amountCents,
      }, ctx);

      logger.info('Campaign marked paid', ctx, {
        campaignId,
        amountCents,
        gatewayType,
        source,
        fromStage,
        isResurrection,
      });
      return updated;
    } catch (error) {
      logger.error('Failed to mark campaign paid', ctx, { error: (error as Error).message, campaignId, amountCents });
      throw this.handleError(error, ctx);
    }
  }

  async recordMarketingRevenue(params: {
    campaignId: string;
    amountCents: number;
    discountCents: number;
    orderId?: string;
    gatewayType: string;
    gatewayTransactionId?: string;
    source: string;
    subscriptionTierId?: string;
    serviceCategory?: string;
  }, ctx?: RequestCtx): Promise<any> {
    try {
      const revenue = await this.prisma.marketing_revenue.create({
        data: {
          id: generateMarketingRevenueId(),
          campaign_id: params.campaignId,
          order_id: params.orderId || null,
          amount_cents: params.amountCents,
          discount_cents: params.discountCents,
          gateway_type: params.gatewayType,
          gateway_transaction_id: params.gatewayTransactionId || null,
          source: params.source,
          subscription_tier_id: params.subscriptionTierId || null,
          service_category: params.serviceCategory || null,
        },
      });
      logger.info('Marketing revenue recorded', ctx, {
        campaignId: params.campaignId,
        amountCents: params.amountCents,
        gatewayType: params.gatewayType,
        source: params.source,
      });
      return revenue;
    } catch (error) {
      logger.error('Failed to record marketing revenue', ctx, { error: (error as Error).message, campaignId: params.campaignId });
      throw this.handleError(error, ctx);
    }
  }

  private firePaymentNotification(campaign: any, gatewayType: string, amountCents: number, source: string, ctx?: RequestCtx): void {
    (async () => {
      try {
        const serviceCategoryLabel = await MarketingServiceCategoryService.getLabel(
          campaign.service_category || '',
          ctx,
        );
        const tenantId = campaign.tenant_id || campaign.demo_tenant_id;
        if (tenantId) {
          await getBillingNotificationService().sendNotification({
            tenantId,
            type: 'marketing_package_paid' as any,
            metadata: {
              campaignId: campaign.id,
              displayId: campaign.display_id,
              businessName: campaign.business_name,
              amountCents,
              gatewayType,
              source,
              serviceCategory: serviceCategoryLabel,
            },
          });
        }
      } catch (error) {
        logger.error('Failed to fire payment notification', ctx, { error: (error as Error).message, campaignId: campaign.id });
      }
    })();
  }

  async getCampaignRevenue(campaignId: string, ctx?: RequestCtx): Promise<any[]> {
    try {
      return await this.prisma.marketing_revenue.findMany({
        where: { campaign_id: campaignId },
        orderBy: { recorded_at: 'desc' },
      });
    } catch (error) {
      logger.error('Failed to get campaign revenue', ctx, { error: (error as Error).message, campaignId });
      throw this.handleError(error, ctx);
    }
  }
}

export default MarketingCampaignService.getInstance();
