/**
 * Marketing Ops Service
 *
 * Extends AdminApiSingleton to provide admin CRUD operations
 * for the marketing ops module (campaigns, audits, prompts, files,
 * scorecards, deliverables, branding).
 *
 * Base URL: /api/admin/marketing-ops
 */

import { AdminApiSingleton } from '../providers/base/AdminApiSingleton';
import { ResponseType } from '../providers/base/FlexibleApiSingleton';
import { clientLogger } from '../lib/client-logger';
import { uploadImage, ImageUploadPresets } from '../lib/image-upload';
import type { SeedCascadeSummary } from './DirectoryPresenceAdminService';

// ====================
// TYPES
// ====================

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

// Recovery Management stages run on the same stage column; literals are
// app-layer-enforced (no DB enum). See recoveryStages.ts on the API side.
// Kept as a separate union (not merged into CampaignStage) so exhaustive
// Record<CampaignStage, …> maps elsewhere don't need recovery keys.
export type RecoveryStage =
  | 'audit_identified'
  | 'framework_preview_generated'
  | 'outreach_dispatched'
  | 'awaiting_owner_intake'
  | 'intake_submitted'
  | 'final_resolution_drafted'
  | 'owner_approved'
  | 'resolved_and_closed';

/** Any stage a business-scope campaign can occupy, on either pipeline. */
export type PipelineStage = CampaignStage | RecoveryStage;

export type CampaignCategory = 'review_management' | 'recovery_management' | 'profile_repair' | 'triage_management'
  // Migration 262 — city/category proving ground (spec §4.2)
  | 'proving_ground'
  // Directory enrichment lane — category/location enrichment campaigns
  // (docs/LocalBiz/DIRECTORY_ENRICHMENT_CAMPAIGNS_SPRINT_PLAN.md)
  | 'directory_enrichment';
export type RepairTrack = 'standard' | 'escalated';

export type ConversionSource =
  | 'qr_deliverable'
  | 'demo_storefront'
  | 'gbp_enhancer'
  | 'directory_preview'
  | 'manual'
  | 'external';

export type CampaignOrigin = 'prospect' | 'upsell';

export type CampaignScope = 'business' | 'category' | 'city' | 'intelligence';

export type RetainerStatus = 'not_pitched' | 'pitched' | 'won' | 'declined';

export type PromptType =
  | 'seek'
  | 'fulfill'
  | 'filter'
  | 'retainer'
  | 'category_analysis'
  | 'city_analysis'
  | 'enrichment'
  | 'fragment';

export type ExecutionStatus = 'pending' | 'completed' | 'failed' | 'filtered' | 'reviewed' | 'delivered' | 'archived';

export type FilterFlagStatus = 'pending' | 'fixed' | 'approved_as_is';

export type DeliverableType =
  | 'review_responses'
  | 'service_menu'
  | 'gbp_audit'
  | 'testimonial_cards'
  | 'nap_report'
  | 'seo_content'
  | 'lead_magnet'
  | 'recovery_resolution'
  | 'reinstatement_appeal'
  | 'citation_repair_package'
  | 'repair_completion_report'
  | 'product_visibility_preview'
  | 'website_mockup'
  | 'website_build_package'
  | 'profile_presence_plan';

export type DeliverableStatus = 'preview' | 'paid' | 'archived';

export interface DirectoryProfileEntry {
  platform: string;
  url: string;
  claim_status: 'claimed' | 'unclaimed' | 'unknown';
  star_rating?: number | null;
  review_count?: number | null;
  category?: string;
}

/**
 * One problem → solution pair from the outreach_problems contract (Triage &
 * Repair Outreach Problems spec). Shared by triage briefings, per-issue repair
 * briefings, and business audits — one card component renders all three.
 */
export interface OutreachProblem {
  problem: string;
  regular: string;
  hook: string;
  solution: string;
  evidence: string;
  outreach_use: string;
}

export interface TriageRecommendation {
  severity_score: number;
  recommended_track: 'standard' | 'escalated';
  issue_type_confirmed: string;
  rationale: string;
  escalation_signals?: string[];
  standard_signals?: string[];
  scope?: {
    summary: string;
    broken_platforms: string[];
    drift_details: string;
    missing_assets: string[];
  };
  viability?: {
    pursuit_recommendation: 'pursue' | 'pursue_with_caveats' | 'low_probability';
    rationale: string;
  };
  pitch?: {
    primary_angle: string;
    opener_hook: string;
    pain_points: string[];
    marketplace_positioning: string;
  };
  risks?: string[];
  // Operator outreach ammunition — 1–3 problem → solution pairs (§5).
  // Optional: absent on briefings persisted before the contract landed.
  outreach_problems?: OutreachProblem[];
  // Operator benefits — 2–5 owner-speakable benefit statements, the upside
  // counterpart to outreach_problems (same level in the briefing).
  benefits?: string[];
  // Provenance metadata (persisted alongside the briefing)
  _execution_id?: string;
  _validated?: boolean;
}

export type WebsiteBuildScope = 'new_build' | 'rebuild' | 'repair' | 'secure_and_refresh';
export type WebsiteBuildDeliveryMode = 'dfy' | 'diy';

export interface WebsiteGapDecision {
  kind: 'website_build_scope';
  confirmed_scope: WebsiteBuildScope;
  recommended_scope: string | null;
  diverged_from_audit: boolean | null;
  reason: string;
  decided_at: string;
  decided_by: string | null;
  audit_id: string | null;
  // Delivery mode (dfy/diy) — the PB-08 analog of the repair package mode.
  // Scope-gated by BUILD_SCOPE_MODES on the API side.
  delivery_mode?: WebsiteBuildDeliveryMode | null;
  delivery_mode_decided_at?: string | null;
  delivery_mode_decided_by?: string | null;
}

/**
 * Review lane (PB-02 / A1) delivery decision — same `playbook_decision` column,
 * namespaced by `kind`. The dfy/diy vocabulary is shared with PB-08, but the
 * division of labour is the review lane's own:
 *   DIY — the platform obtained the reviews and drafted the responses; the
 *         OWNER posts them.
 *   DFY — the platform posts the responses on the owner's behalf, on delegated
 *         access.
 */
export interface ReviewDeliveryDecision {
  kind: 'review_delivery_mode';
  delivery_mode: WebsiteBuildDeliveryMode;
  decided_at: string;
  decided_by: string | null;
  reason?: string;
}

/**
 * Recovery lane (PB-04 / A2) delivery decision — same `playbook_decision`
 * column, namespaced by `kind`. Same shape as the review lane one step further
 * along the same road: the platform produces the written case either way, and
 * the fork is who *files* it.
 *   DIY — the platform drafted the resolution and appeal; the OWNER submits.
 *   DFY — the platform files it on the owner's behalf, on delegated access.
 */
export interface RecoveryDeliveryDecision {
  kind: 'recovery_delivery_mode';
  delivery_mode: WebsiteBuildDeliveryMode;
  decided_at: string;
  decided_by: string | null;
  reason?: string;
}

// PB-08 / A7 — post-decision execution read model
// (GET /campaigns/:id/website-build-execution). The counterpart of
// RepairExecutionReadModel for the website-gap motion.
export interface WebsiteBuildExecutionReadModel {
  campaign_id: string;
  stage: string;
  decision: WebsiteGapDecision | null;
  confirmed_scope: WebsiteBuildScope | null;
  delivery_mode: WebsiteBuildDeliveryMode | null;
  /** True once a mode is set AND execution artifacts exist (live preview
   *  storefront, submitted owner intake, or a post-sale stage) — the PB-08
   *  analog of the repair package's mode_locked rule. */
  delivery_mode_locked: boolean;
  delivery_mode_lock_reason: string | null;
  scope_modes: WebsiteBuildDeliveryMode[];
  seed: {
    seed_id: string;
    link_role: string;
    nap_match_confidence: string | null;
    nap_match_summary: any;
    seed_status: string | null;
    seed_claimed: boolean;
    claimed_at: string | null;
  } | null;
  linkable_seeds: Array<{
    seed_id: string;
    linked_via_campaign_id: string;
    linked_via_role: string;
    linked_via_playbook_code: string | null;
    linked_via_playbook_name: string | null;
    seed_status: string | null;
    business_name: string | null;
    city: string | null;
    state: string | null;
  }>;
  preview: {
    eligible: boolean;
    storefront_url: string | null;
    tenant_id: string | null;
    expires_at: string | null;
    extensions_used: number;
    page_views: number;
  } | null;
  intake: {
    intake_id: string;
    short_code: string | null;
    short_url: string | null;
    submitted_at: string | null;
    viewed_at: string | null;
    viewed_count: number;
    expires_at: string | null;
    attachment_count: number;
  } | null;
  checklist: {
    steps_total: number;
    steps_completed: number;
    required_total: number;
    required_completed: number;
    next_steps: Array<{ id: string; title: string; step_order: number }>;
  } | null;
}

export interface Campaign {
  id: string;
  display_id: string | null;
  scope: CampaignScope;
  campaign_category?: CampaignCategory;
  repair_track?: RepairTrack | null;
  repair_issue_type?: string | null;
  repair_triage_briefing?: TriageRecommendation | null;
  // PB-08 / A7 (migration 309) — operator-confirmed build scope, the decision
  // analog of repair track confirmation. The column is playbook-agnostic;
  // the PB-08 writer namespaces payloads kind='website_build_scope'.
  // The review lane (PB-02 / A1) and recovery lane (PB-04 / A2) write the same
  // column with their own `kind` — one decision per campaign, discriminated by
  // `kind`.
  playbook_decision?: WebsiteGapDecision | ReviewDeliveryDecision | RecoveryDeliveryDecision | null;
  // Profile Repair Fulfillment Sprint (migration 301) — Track A package state.
  repair_fulfillment?: RepairFulfillment | null;
  pipeline?: 'review' | 'recovery';
  title: string | null;
  business_name: string | null;
  category: string;
  // Migration 271 — additional categories beyond the primary, populated by
  // the category-identification act flow and the campaign edit form.
  secondary_categories?: string[];
  // Migration 283 — proving-ground domain extras: extra declared {city,state}
  // pairs beyond the anchor geo (city + suburbs, auto-expanded membership).
  // Only meaningful when the anchor city is set.
  member_geos?: Array<{ city: string; state?: string | null }> | null;
  city: string;
  neighborhood: string | null;
  contact_method: string | null;
  contact_info: string | null;
  phone: string | null;
  whatsapp_number?: string | null;
  email: string | null;
  website_url: string | null;
  social_profiles: { platform: string; url: string }[] | null;
  owner_names: string[] | null;
  phones: { label: string; number: string }[] | null;
  address_line1: string | null;
  address_line2: string | null;
  address_city: string | null;
  address_state: string | null;
  address_zip: string | null;
  address_country: string | null;
  directory_profiles: DirectoryProfileEntry[] | null;
  // Migration 296 — opening hours (day-map + timezone), carried from the
  // verification call and onto the seed listing.
  business_hours?: Record<string, any> | null;
  gbp_claimed: boolean | null;
  unaddressed_reviews: number | null;
  last_review_date: string | null;
  has_website: string | null;
  nap_consistent: boolean | null;
  estimated_tier: string | null;
  estimated_fee_cents: number | null;
  pain_score: number | null;
  tone: string | null;
  retainer: 'Fast' | 'Medium' | 'Slow' | null;
  attributes: string[];
  stage: CampaignStage;
  stage_entered_at: string | null;
  date_entered: string | null;
  date_seed?: string | null;
  date_preview_built: string | null;
  date_shown: string | null;
  date_paid: string | null;
  date_delivered: string | null;
  date_retainer_pitched: string | null;
  date_retainer_won: string | null;
  amount_paid_cents: number | null;
  package_delivered: string | null;
  retainer_status: RetainerStatus | null;
  retainer_amount_cents: number | null;
  retainer_start_date: string | null;
  notes: string | null;
  assigned_to: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  tenant_id?: string | null;
  date_tenant_onboarded?: string | null;
  first_touch_source?: ConversionSource | null;
  last_touch_source?: ConversionSource | null;
  campaign_origin?: CampaignOrigin;
  demo_tenant_id?: string | null;
  package_price_cents?: number | null;
  subscription_tier_id?: string | null;
  coupon_code?: string | null;
  service_category?: string | null;
  service_category_label?: string | null;
  parent_campaign_id?: string | null;
  last_contacted_at?: string | null;
  next_follow_up_at?: string | null;
  last_contact_channel?: string | null;
  state?: string | null;
  is_hot_prospect?: boolean;
  hot_prospect_reason?: string | null;
  hot_prospect_set_at?: string | null;
  hot_prospect_deprioritized?: boolean;
  auto_followup_count?: number;
  customer_id?: string | null;
  // ─── Multi-archetype sibling fields (migration 179) ────────────────────
  // Surfaced on list + detail responses so list UIs can disambiguate
  // sibling campaigns that share a business_name. businessProspectId groups
  // siblings; isPrimarySibling marks the first-created sibling; the declared
  // archetype (A1–A6) is resolved from the operator-accepted triage result's
  // playbook (null when no accepted triage exists yet).
  businessProspectId?: string | null;
  isPrimarySibling?: boolean;
  // Sibling + audit-surface flags (detail responses, business scope only) —
  // they let sibling-scoped panels (Owner Report) skip a doomed probe.
  // isPrimarySibling alone doesn't imply siblings exist — a lone primary is
  // common for single-campaign prospects.
  //   hasSiblings      — at least one OTHER business-scope campaign shares
  //                      this prospect group;
  //   hasAudit         — THIS campaign's own audit rows carry a reportable
  //                      audit (full business_analysis / website_positioning
  //                      only — discovery_scan/queue stubs and cat-id rows
  //                      never count; inherited audits don't count either);
  //   siblingHasAudit  — ANY campaign in the prospect group (self included)
  //                      carries a reportable audit.
  // Absent on non-business scopes, older payloads, or probe failure → the
  // client falls back to inspecting `audits` / probing anyway.
  hasSiblings?: boolean;
  hasAudit?: boolean;
  siblingHasAudit?: boolean;
  engagementCycle?: number;
  archetype?: string | null;
  archetypeLabel?: string | null;
  // Migration 184 — the accepted playbook for this campaign (e.g. 'PB-08').
  // Present on the raw campaign row (the detail/list responses spread it).
  playbook_code?: string | null;
  // Intelligence scope fields (Sprint 3 — Migration 200)
  intelligence_focus?: 'emerging' | 'competitive' | 'gold_standards' | 'bronze_standards' | null;
  intelligence_zip_codes?: string | null;
  intelligence_search_radius_miles?: number | null;
  // Migration 201 — discriminator for intelligence-scope campaigns
  intelligence_campaign_kind?: 'discovery' | 'establishment' | null;
  // Migration 234 — platform focus for gold-standard campaigns
  intelligence_platform?: string | null;
  // Migration 216 — the seek batch that minted this campaign (discovery
  // scope), or the batch that adopted it on launch.
  seek_batch_id?: string | null;
  // Migration 204 — diaspora / heritage-origin categorization
  business_origin_country?: string | null;
  business_origin_region?: string | null;
}

// ─── Profile Repair Fulfillment (W2/W7) ──────────────────────────────────

export interface RepairPlatformStatusEntry {
  status: string;
  access_answer?: string;
  note?: string | null;
  verified_at?: string | null;
  updated_at?: string;
  escalated_campaign_id?: string | null;
}

export interface RepairFulfillment {
  tier?: 'standard' | 'plus' | 'premium';
  mode?: 'diy' | 'dfy';
  platforms?: string[];
  sla_hours?: number;
  canonical_nap?: {
    business_name?: string;
    address?: string;
    city?: string;
    state?: string;
    zip?: string;
    phone?: string;
    website?: string;
  } | null;
  access_intake_id?: string;
  access_collected_at?: string | null;
  sla_due_at?: string | null;
  seed_id?: string | null;
  seed_claimed?: boolean;
  claimed_at?: string | null;
  platform_status?: Record<string, RepairPlatformStatusEntry>;
  completion?: { report_deliverable_id?: string | null; remaining_actions?: string[] };
  escalated_from?: { campaign_id: string; platform: string; escalated_at: string };
}

export interface RepairExecutionReadModel {
  campaign_id: string;
  stage: string;
  repair_fulfillment: RepairFulfillment;
  tier: string | null;
  mode: string | null;
  platforms: string[];
  sla_hours: number | null;
  sla_due_at: string | null;
  access_collected_at: string | null;
  canonical_nap: RepairFulfillment['canonical_nap'];
  platform_status: Record<string, RepairPlatformStatusEntry>;
  seed: {
    seed_id: string;
    link_role: string;
    nap_match_confidence: string | null;
    nap_match_summary: any;
    seed_status: string | null;
    seed_claimed: boolean;
    claimed_at: string | null;
  } | null;
  access_intake: {
    intake_id: string;
    short_code: string | null;
    short_url: string | null;
    submitted_at: string | null;
    viewed_count: number;
    expires_at: string | null;
    attachment_count: number;
  } | null;
  /**
   * Delivery-lane suggestion derived from the worksheet's team signal
   * (`recommendDeliveryMode`). Advisory — the operator still sets the mode;
   * `strength: 'strong'` means capacity decides it, `'lean'` means both lanes
   * are viable and the team is only the lean. Null when the team signal is
   * still `unknown`.
   */
  recommended_mode: {
    mode: 'dfy' | 'diy';
    strength: 'strong' | 'lean';
    reason: string;
  } | null;
}

export interface SeedLinkSuggestion {
  seed_id: string;
  tenant_id: string;
  listing_id: string | null;
  business_name: string | null;
  city: string | null;
  state: string | null;
  status: string;
  nap_match_confidence: string;
  nap_match_summary: any;
}

export interface CampaignLineageEntry {
  id: string;
  business_name: string | null;
  title?: string | null;
  scope: CampaignScope;
  stage: CampaignStage;
  created_at?: string;
  category?: string | null;
  city?: string | null;
  // Number of mkt_audits_list rows on the child. An audit row is the
  // authoritative "this enrichment campaign has been executed" signal —
  // enrichment campaigns stay at stage='seek' after a run, so the
  // proving-ground Sentiment flow keys "done" off audit_count > 0.
  audit_count?: number;
}

export interface CampaignDetail extends Campaign {
  audits?: Audit[];
  files?: MarketingFile[];
  stage_history?: StageHistory[];
  parent_campaign?: CampaignLineageEntry | null;
  // Proving-ground link for business-scope campaigns created from a prospect
  // in a PG promotion queue (Migration 262). Null for non-business scopes or
  // when the campaign is not PG-affiliated. Mirrors parent_campaign's shape.
  proving_ground?: CampaignLineageEntry | null;
  children?: CampaignLineageEntry[];
  outreach_log?: OutreachLogEntry[];
  // Migration 262 — proving-ground gap log (chronological incident record)
  gap_log?: Array<{
    timestamp: string;
    field: string;
    description: string;
    severity: 'critical' | 'important' | 'minor';
    resolver: 'self' | 'staff' | 'developer';
    logged_by?: string;
  }> | null;
}

export type ContactChannel = 'phone' | 'email' | 'website' | 'social' | 'social_dm' | 'whatsapp' | 'messenger' | 'in_person' | 'other';
export type ContactOutcome = 'reached' | 'no_answer' | 'left_message' | 'interested' | 'not_interested' | 'callback_scheduled' | 'other' | 'auto_follow_up_scheduled' | 'wrong_number' | 'disconnected_number' | 'seed_outreach_scheduled' | 'freshness_verified' | 'freshness_failed';

export interface OutreachLogEntry {
  id: string;
  campaign_id: string;
  stage_at_time: string;
  contact_channel: ContactChannel;
  contact_date: string;
  outcome: ContactOutcome;
  follow_up_date: string | null;
  follow_up_completed_at: string | null;
  notes: string | null;
  contacted_by: string | null;
  message_snapshot: string | null;
  message_subject: string | null;
  // Delivery lifecycle — 'pending' = composed draft awaiting operator send.
  delivery_status: string | null;
  delivery_attempts: number | null;
  last_delivery_error: string | null;
  retry_after: string | null;
  data_snapshot: {
    review_count?: number;
    average_rating?: number | null;
    unaddressed_reviews?: number;
    last_review_date?: string | null;
    gbp_claimed?: boolean;
    photo_count?: number;
  } | null;
  data_fresh_at: string | null;
  preview_token: string | null;
  call_details?: CallDetails | null;
  created_at: string;
}

export interface FreshSnapshot {
  dataSnapshot: OutreachLogEntry['data_snapshot'];
  dataFreshAt: string;
}

// ─── Review Response Pipeline types ──────────────────────────────────────
export type ReviewPipelineStage = 'backlog' | 'responding' | 'follow_up' | 'closed' | 'monitoring';
export type ReviewResponseType = 'first_response' | 'follow_up' | 'public_reply' | 'private_message';
export type ReviewLogStatus = 'scheduled' | 'completed' | 'skipped';
export type FollowUpOutcome = 'converted_paid' | 'customer_responded' | 'no_response' | 'duplicate' | 'out_of_scope' | 'other';

// ─── Outreach Opener Types ──────────────────────────────────────────────
export type OpenerArchetype = 'A1' | 'A2' | 'A3' | 'A4' | 'A5' | 'A6' | 'A7' | 'A8';
export type OpenerSource = 'ai' | 'external' | 'ai_briefing';
export type CloseVariant = 'soft' | 'direct_paid';

export interface OpenerArchetypeSelection {
  archetype: OpenerArchetype;
  reason: string;
  theme?: { theme: string; summary: string; supporting_review_count: number };
}

export interface OpenerResolution {
  selection: OpenerArchetypeSelection;
  extractedFields: Record<string, any>;
  resolvedPrompt: string;
  closeVariant: CloseVariant;
}

export interface QualityGateResult {
  passed: boolean;
  issues: string[];
}

export interface OpenerResult {
  opener: OutreachOpener;
  selection: OpenerArchetypeSelection;
  extractedFields: Record<string, any>;
  qualityGate: QualityGateResult;
  resolvedPrompt: string;
}

export interface OutreachOpener {
  id: string;
  campaign_id: string;
  archetype: OpenerArchetype;
  close_variant: CloseVariant | null;
  opener_text: string | null;
  quality_gate_passed: boolean;
  quality_gate_issues: string[] | null;
  source: OpenerSource;
  ai_provider: string | null;
  ai_model: string | null;
  tokens_used: number;
  cost_cents: number;
  extracted_fields: Record<string, any> | null;
  executed_by: string | null;
  operator_name: string | null;
  executed_at: string;
  created_at: string;
  updated_at: string;
}

// ─── Split-Test Analytics Types ─────────────────────────────────────────
// Cohort comparison by close_variant. See OutreachOpenerService.getSplitTestStats.

export interface SplitTestCampaignRow {
  campaign_id: string;
  business_name: string;
  stage: string;
  city: string | null;
  service_category: string | null;
  archetype: string;
  close_variant: string;
  opener_source: string;
  quality_gate_passed: boolean;
  sent: boolean;
  replied: boolean;
  latest_outcome: string | null;
  date_shown: string | null;
}

export interface SplitTestCohort {
  variant: string;
  openers: number;
  campaigns: number;
  sent: number;
  replies: number;
  replyRate: number;
  outcomeBreakdown: Record<string, number>;
  campaignRows: SplitTestCampaignRow[];
}

export interface HookAngleStats {
  angle: string;
  openers: number;
  sent: number;
  replies: number;
  replyRate: number;
}

export interface ChannelStats {
  channel: string;
  contacts: number;
  replies: number;
  replyRate: number;
  outcomeBreakdown: Record<string, number>;
}

export interface AngleChannelStats {
  angle: string;
  channel: string;
  contacts: number;
  replies: number;
  replyRate: number;
}

export interface SplitTestStats {
  cohorts: SplitTestCohort[];
  totals: { openers: number; sent: number; replies: number; replyRate: number };
  byHookAngle: HookAngleStats[];
  byChannel: ChannelStats[];
  byAngleChannel: AngleChannelStats[];
}

// ─── Hook Suggestion Types (Sprint 2 — Light-Score Hook Library) ────────

export type HookAngle =
  | 'gbp_verification'
  | 'nap_normalization'
  | 'hours_sync'
  | 'website_foundation'
  | 'website_repair'
  | 'product_category_pages'
  | 'availability_inquiry'
  | 'review_acquisition'
  | 'testimonial_amplification'
  | 'local_seo'
  | 'cross_platform_expansion'
  | 'photo_content_setup'
  | 'click_to_call'
  | 'reputation_monitoring'
  | 'zero_footprint';

/** Runtime mirror of HookAngle — for selects (e.g. Save-as-template modal). */
export const HOOK_ANGLES: HookAngle[] = [
  'gbp_verification',
  'nap_normalization',
  'hours_sync',
  'website_foundation',
  'website_repair',
  'product_category_pages',
  'availability_inquiry',
  'review_acquisition',
  'testimonial_amplification',
  'local_seo',
  'cross_platform_expansion',
  'photo_content_setup',
  'click_to_call',
  'reputation_monitoring',
  'zero_footprint',
];

/** Runtime mirror of the backend MANUAL_ANCHOR_TYPES enum. */
export const MANUAL_ANCHOR_TYPES = [
  'identity_verification',
  'address_verification',
  'hours_verification',
  'operating_status_verification',
  'website_or_profile_claim',
  'category_verification',
  'service_verification',
  'customer_discovery_problem',
  'listing_accuracy',
  'seed_claim_invitation',
  'owner_reported_pain',
  'custom',
] as const;

export interface RankedHook {
  angle: HookAngle;
  label: string;
  archetypes: string[];
  signals: string[];
  subject: string;
  body: string;
  shape: {
    score_hook: string;
    reassurance: string;
    quantified_upside: string;
    audit_offer: string;
    soft_cta: string;
  };
  rank: number;
  matchedSignals: string[];
  resolved: { subject: string; body: string };
}

export interface HookSuggestionResult {
  archetype: string;
  archetypeSource: 'triage' | 'fallback';
  /** Merge values used to resolve the hooks (business, city, salutation …). */
  mergeContext?: Record<string, string>;
  suggestions: RankedHook[];
}

// ─── Cold Call Script Types (Sprint 1 — Cold Call Channel) ──────────────

export interface RankedPhoneHook {
  angle: HookAngle;
  label: string;
  archetypes: string[];
  signals: string[];
  phone_hook: string;
  resolved_phone_hook: string;
  rank: number;
  matchedSignals: string[];
}

export interface CallScriptContext {
  phone: string;
  owner_name: string | null;
  owner_name_confidence: string;
  team_signal: string;
  gallery_short_url: string | null;
  channel_hint: 'phone_first' | null;
  /** Linked directory-presence seed (primary link preferred) — drives the
   *  seed-scoped preview-storefront action on PB-08 campaigns (spec §4, D-5). */
  linked_seed_id?: string | null;
  /** Lead platform for the pitch (signal_weight × gap_severity argmax) —
   *  where this category's customers are AND the audit shows gaps. */
  platform_premise?: {
    platform: string;
    display_name: string | null;
    signal_weight: number;
    gap_severity: number;
    scope: string | null;
    basis: string | null;
  } | null;
  /** All gapped platforms ranked by signal_weight × gap_severity — the
   *  priority order the analyst uses to educate on the call. */
  platform_priorities?: Array<{
    platform: string;
    display_name: string | null;
    score: number;
    signal_weight: number;
    gap_severity: number;
    scope: string | null;
    basis: string | null;
  }>;
}

export interface ObjectionRow {
  objection: string;
  response: string;
}

export interface AssembledCallScript {
  /** TOUCH LADDER §10 — the pitch script is 'pitch'; 'recon' returns
   *  AssembledReconScript from ?kind=recon. */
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
  callContext: CallScriptContext;
  /** Present when an anchorId was supplied — operator-selected verification thesis (spec §11). */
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
  ammunition: OutreachProblem[];
  /**
   * The audit's `benefits` lines — the upside counterpart to ammunition.
   * Operator reference only. Empty when no audit carries it.
   */
  benefits: string[];
}

// ─── Recon call script (OUTREACH_TOUCH_LADDER_SPEC §3) ──────────────────

export interface ReconBranchRow {
  answer: string;
  path: string;
}

/** An intel ask labeled with the worksheet's current state — the panel
 *  renders "unknown — ask this" vs "obtained — skip" (§13.1). */
export interface ReconIntelAsk {
  ask: string;
  fills:
    | 'owner_presence_timing'
    | 'owner_contact_hint'
    | 'can_act_at_floor'
    | 'preferred_contact_channel'
    | 'team_signal';
  note: string;
  known: boolean;
  current_value: string | null;
}

export interface ReconCallContext {
  phone: string | null;
  business_name: string | null;
  owner_name: string | null;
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
    authority_branches: ReconBranchRow[];
    intel_asks: ReconIntelAsk[];
    close: string;
    owner_bridge: string;
  };
  objections: ObjectionRow[];
  callContext: ReconCallContext;
}

/** Cache state + cost estimate for the `google_maps_ground_truth`
 *  workspace knob (TOUCH LADDER §14.1a). */
export interface GroundTruthStatus {
  cached: boolean;
  level: 'latest' | 'deep' | null;
  fetched_at: string | null;
  est_credits: number;
  /** Cost of a forced refresh — est_credits is 0 while the row is fresh. */
  refresh_credits?: number;
  configured: boolean;
}

export interface CampaignOutreachAnchor {
  id: string;
  seed_id: string | null;
  campaign_id: string | null;
  business_prospect_id: string | null;
  anchor_type: string;
  status: 'draft' | 'active' | 'used' | 'retired';
  title: string;
  operator_thesis: string;
  verification_question: string;
  pain_question: string | null;
  recommended_transition: string | null;
}

// ─── Manual Outreach Scripts (Manual tab — producer lane) ───────────────

export type ManualFieldRole = 'opener' | 'header' | 'closer' | 'thesis' | 'note';

export interface ManualPlayField {
  key: string;
  label: string;
  role: ManualFieldRole;
  placeholder: string;
  defaultValue: string;
}

export interface ManualPlayTemplate {
  key: string;
  label: string;
  description: string;
  anchorType: string;
  hookAngle?: string;
  suggestedWhenSignal?: string;
  fields: ManualPlayField[];
  scriptBody: string;
}

export interface ManualTemplateListItem extends ManualPlayTemplate {
  suggested: boolean;
  saved: boolean;
  source: 'catalog' | 'operator';
  status?: 'active' | 'archived';
}

/** Create/update body for operator-authored templates ("Save as template"). */
export interface ManualPlayTemplateInput {
  key?: string;
  label: string;
  description: string;
  anchor_type?: string;
  hook_angle?: string | null;
  suggested_when_signal?: string | null;
  fields: ManualPlayField[];
  script_body: string;
  status?: 'active' | 'archived';
  created_from_campaign_id?: string | null;
  created_from_template_key?: string | null;
}

/** Management view of an operator-authored template row. */
export interface ManualPlayTemplateRow {
  id: string;
  key: string;
  label: string;
  description: string;
  anchor_type: string;
  hook_angle: string | null;
  suggested_when_signal: string | null;
  fields: ManualPlayField[];
  script_body: string;
  status: 'active' | 'archived';
  created_from_campaign_id: string | null;
  created_from_template_key: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ManualScript {
  id: string;
  campaign_id: string;
  template_key: string;
  title: string;
  fields: Record<string, string>;
  script_body: string;
  promoted_opener_id: string | null;
  promoted_anchor_id: string | null;
  promoted_header_id: string | null;
  promoted_closer_id: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
  resolved_fields: Record<string, string>;
  resolved_body: string;
}

export type CallResult = 'connected' | 'voicemail' | 'no_answer' | 'wrong_number' | 'disconnected_number';

// Per-channel contact results for non-phone channels.
export type ContactResult =
  // shared
  | 'replied'
  | 'sent_no_reply'
  | 'refused'
  | 'failed_to_send'
  | 'bad_contact_info'
  // email
  | 'bounced'
  | 'unsubscribed'
  | 'marked_spam'
  // website
  | 'form_submitted'
  | 'awaiting_response'
  | 'form_error'
  | 'no_contact_form'
  | 'page_not_found'
  // social
  | 'comment_left'
  | 'profile_not_found'
  | 'no_dm_access'
  // in_person
  | 'met_owner'
  | 'met_staff'
  | 'not_available'
  | 'left_message_with_staff'
  | 'closed_permanently'
  | 'wrong_location';

// Subtype for the "other" channel.
export type OtherSubtype = 'dm' | 'text' | 'email' | 'fax_mail';

export interface CallDetails {
  call_result?: CallResult;
  contact_result?: ContactResult | null;
  other_subtype?: OtherSubtype | null;
  identity_verified?: boolean | null;
  operating_status_confirmed?: boolean | null;
  angle_used?: string | null;
  hook_response_notes?: string | null;
  objections_raised?: string[];
  email_obtained?: boolean | null;
  email_value?: string | null;
  callback_number_left?: boolean | null;
  owner_name_confirmed?: string | null;
  team_signal_confirmed?: string | null;
  preferred_channel_confirmed?: string | null;
  // Seed-outreach trigger fields
  seed_outreach?: boolean | null;
  seed_id?: string | null;
  claim_url?: string | null;
  place_url?: string | null;
  hook_angle?: string | null;
  trigger_source?: string | null;
  profile_quality_findings?: Array<{ signal: string; severity: string; label: string }> | null;
  /** Four-Act cascade C2 — the announce was actually delivered. */
  announce_delivered?: boolean | null;
  // ─── Touch Ladder (OUTREACH_TOUCH_LADDER_SPEC §7) ──────────────────────
  /** Which script the touch ran — stamped by the surface that launched the
   *  debrief. Drives recon write-back + checklist auto-complete. */
  script_kind?: 'pitch' | 'recon' | 'visit' | null;
  // Recon intel — captured by recon calls and visits (in_person). Identity
  // fields fill null-only on the worksheet; observation fields restamp.
  recon_contact_reached_role?: 'owner' | 'manager' | 'staffer' | 'answering_service' | 'none' | null;
  recon_phone_reachability?: 'answered_live' | 'voicemail' | 'dead_air' | 'wrong_number' | 'disconnected' | null;
  recon_owner_presence_timing?: string | null;
  recon_can_act_at_floor?: boolean | null;
  recon_owner_contact_hint?: string | null;
  recon_gatekeeper_relationship?: 'ally' | 'neutral' | 'blocker' | 'unknown' | null;
  recon_gatekeeper_name?: string | null;
  recon_contact_digital_literacy?: 'low' | 'moderate' | 'high' | 'unknown' | null;
}

// ─── Outreach Follow-Up Types ───────────────────────────────────────────
// Follow-up messages for prospects who didn't reply to the opener.
// Stored in the same table as openers (mkt_outreach_openers_list) with
// message_type='follow_up'. Inherits the opener's close_variant.

export type FollowUpType = 'doing' | 'telling';

export interface FollowUpDataDiff {
  new_review_count?: number;
  new_negative_count?: number;
  new_themes?: string[];
  new_platforms?: string[];
  opener_theme?: string;
  opener_archetype?: string;
}

export interface OutreachFollowUp {
  id: string;
  campaign_id: string;
  archetype: string;
  opener_text: string | null;
  quality_gate_passed: boolean;
  quality_gate_issues: string[] | null;
  source: string;
  ai_provider: string | null;
  ai_model: string | null;
  tokens_used: number;
  cost_cents: number;
  extracted_fields: Record<string, any> | null;
  executed_by: string | null;
  operator_name: string | null;
  executed_at: string;
  created_at: string;
  updated_at: string;
  close_variant: string | null;
  message_type: string | null;
  followup_type: FollowUpType | null;
  followup_number: number | null;
  opener_id: string | null;
  data_diff: FollowUpDataDiff | null;
}

export interface FollowUpResolution {
  opener: OutreachOpener;
  selection: { archetype: string; reason: string; theme: string };
  extractedFields: Record<string, any>;
  followUpType: FollowUpType;
  dataDiff: FollowUpDataDiff | null;
  freshSnapshot: any;
  resolvedPrompt: string;
  closeVariant: CloseVariant;
  followUpNumber: number;
}

export interface FollowUpResult {
  followUp: OutreachFollowUp;
  opener: OutreachOpener;
  selection: { archetype: string; reason: string; theme: string };
  extractedFields: Record<string, any>;
  followUpType: FollowUpType;
  qualityGate: { passed: boolean; issues: string[] };
  resolvedPrompt: string;
}

// ─── Outreach Pitch Types ───────────────────────────────────────────────
// Header / Closer / Contact / ReviewResponseDraft / Pitch — mirrors the
// opener types above. See docs/LocalBiz/marketing_ops_outreach_pitch_construction_sprint_plan.md

export interface OutreachHeader {
  id: string;
  campaign_id: string;
  header_text: string | null;
  quality_gate_passed: boolean;
  quality_gate_issues: string[] | null;
  source: OpenerSource;
  ai_provider: string | null;
  ai_model: string | null;
  tokens_used: number;
  cost_cents: number;
  extracted_fields: Record<string, any> | null;
  executed_by: string | null;
  executed_at: string;
  created_at: string;
  updated_at: string;
}

export interface OutreachCloser {
  id: string;
  campaign_id: string;
  closer_text: string | null;
  quality_gate_passed: boolean;
  quality_gate_issues: string[] | null;
  source: OpenerSource;
  ai_provider: string | null;
  ai_model: string | null;
  tokens_used: number;
  cost_cents: number;
  extracted_fields: Record<string, any> | null;
  executed_by: string | null;
  executed_at: string;
  created_at: string;
  updated_at: string;
}

export interface OutreachContact {
  id: string;
  campaign_id: string;
  contact_text: string | null;
  label: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface HeaderResolution {
  selection: OpenerArchetypeSelection;
  extractedFields: Record<string, any>;
  resolvedPrompt: string;
}

export interface CloserResolution extends HeaderResolution {
  remaining: number;
  defaultTemplate: string;
}

export interface HeaderResult {
  header: OutreachHeader;
  selection: OpenerArchetypeSelection;
  extractedFields: Record<string, any>;
  qualityGate: QualityGateResult;
  resolvedPrompt: string;
}

export interface CloserResult extends HeaderResult {
  remaining: number;
  defaultTemplate: string;
}

export interface ReviewResponseDraft {
  review_text: string;
  response_text: string;
  response_source: OpenerSource;
  response_ai_provider: string | null;
  response_ai_model: string | null;
  response_tokens_used: number;
}

// ── Structured footprint fields (A5 Multi-Signal Footprint, A3 Listing) ──
// Mirror the backend pitch-renderer fields. When platform_name +
// focus_attribute are present, the slot carries a structured
// current_value → correct_value pair keyed by platform + profile URL +
// a single focus attribute. The renderer formats these into a readable
// before/after block; the footprint-diff endpoint exposes them for
// completed-work reporting.
//
// Two families: identity (NAP+W + Claim Status) and problem (the other
// briefing-shaped focuses — category mislabeling, review gap, missing
// presence, …). The intake dropdown surfaces the problem focuses
// archetype-aware.
export type FootprintFocusAttribute =
  | 'name'
  | 'address'
  | 'phone'
  | 'website'
  | 'claim_status'
  | 'category'
  | 'reviews'
  | 'hours'
  | 'photos'
  | 'description'
  | 'products'
  | 'cta'
  | 'presence'
  | 'suspended'
  | 'other';

export interface FootprintFields {
  platform_name?: string;
  profile_url?: string;
  focus_attribute?: FootprintFocusAttribute;
  current_value?: string;
  correct_value?: string;
  summary?: string;
}

export interface ReviewPair extends FootprintFields {
  // Free-text evidence/fix. Required for non-footprint archetypes;
  // optional when structured footprint fields are supplied instead.
  review_text?: string;
  response_text?: string;
  response_source: OpenerSource;
  response_ai_provider?: string | null;
  response_ai_model?: string | null;
  response_tokens_used?: number;
  is_negative_first: boolean;
  // ── Archetype-aware preview-slot labels (additive, optional) ──
  // Mirror the backend pitch-renderer fields. When present, the assembled
  // pitch renders with archetype-appropriate labels instead of the
  // review-centric defaults. Passed straight through to assemblePitch.
  evidence_label?: string;
  fix_label?: string;
  slot_label?: string;
  slot_label_prefix?: string;
  section_title?: string;
  first_slot_label?: string;
  // ── Briefing regular/hook spoken lines (additive, optional) ──
  // Captured verbatim from the campaign's outreach_problems briefing so the
  // slot is architecture-aware of the regular → hook → fix pattern. Rendered
  // as labelled lines above the fix; omitted when blank.
  regular?: string;
  hook?: string;
}

// ── Footprint before/after diff (completed-work reporting) ──
export interface FootprintDiffEntry {
  slot: number;
  slot_label: string | null;
  platform_name: string;
  profile_url: string | null;
  focus_attribute: FootprintFocusAttribute;
  focus_label: string;
  current_value: string;
  correct_value: string;
  summary: string | null;
  /** Briefing spoken lines captured on the slot (regular/hook). */
  regular: string | null;
  hook: string | null;
}

export interface FootprintDiff {
  pitchId: string;
  campaignId: string | null;
  createdAt: string | null;
  diffs: FootprintDiffEntry[];
}

export interface AssemblePitchInput {
  campaignId: string;
  openerId: string;
  headerId?: string | null;
  closerId?: string | null;
  contactId?: string | null;
  reviewPairs: ReviewPair[];
}

export interface OutreachPitch {
  id: string;
  campaign_id: string;
  opener_id: string;
  header_id: string | null;
  closer_id: string | null;
  contact_id: string | null;
  review_pairs: ReviewPair[] | null;
  assembled_text: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface PitchResult {
  pitch: OutreachPitch;
  assembledText: string;
}

export interface ReviewResponsePipeline {
  id: string;
  campaign_id: string;
  platform: string;
  stage: ReviewPipelineStage;
  priority: number;
  total_reviews: number;
  unanswered_count: number;
  response_rate: number;
  average_rating: number | null;
  follow_ups_open: number;
  follow_ups_completed: number;
  gate_met: boolean;
  gate_met_at: string | null;
  next_follow_up_at: string | null;
  last_activity_at: string | null;
  stale_thread_cutoff_at: string | null;
  metadata: any;
  created_at: string;
  updated_at: string;
}

export interface ReviewResponseLogEntry {
  id: string;
  pipeline_id: string;
  platform_review_id: string | null;
  response_text: string | null;
  response_type: ReviewResponseType;
  responded_at: string;
  responded_by: string | null;
  customer_replied: boolean;
  customer_reply_at: string | null;
  thread_closed: boolean;
  thread_closed_at: string | null;
  notes: string | null;
  scheduled_for: string | null;
  status: ReviewLogStatus;
  outcome: FollowUpOutcome | null;
  created_at: string;
}

export interface ReviewGateResult {
  gateMet: boolean;
  reasons: string[];
  metrics: {
    unansweredCount: number;
    responseRate: number;
    followUpsOpen: number;
    thresholdUnanswered: number;
    thresholdResponseRate: number;
  };
}

export interface LogReviewResponseInput {
  platform_review_id?: string;
  response_text?: string;
  response_type: ReviewResponseType;
  notes?: string;
}

export interface ReviewFollowUpsDueResult {
  overdue: ReviewResponsePipeline[];
  dueToday: ReviewResponsePipeline[];
  thisWeek: ReviewResponsePipeline[];
}

export interface FollowUpEntry {
  campaign_id: string;
  business_name: string | null;
  next_follow_up_at: string;
  days_overdue?: number;
  assigned_to: string | null;
}

export interface FollowUpsDueResult {
  overdue: FollowUpEntry[];
  dueToday: FollowUpEntry[];
  thisWeek: FollowUpEntry[];
}

export interface FollowUpWorklistEntry {
  kind: 'campaign' | 'queue' | 'seed_announce';
  id: string;
  businessName: string | null;
  dueAt: string;
  daysOverdue?: number;
  reason: string;
  campaignId?: string | null;
  seedId?: string | null;
  queueEntryId?: string | null;
}

export interface FollowUpWorklistResult {
  overdue: FollowUpWorklistEntry[];
  dueToday: FollowUpWorklistEntry[];
  upcoming: FollowUpWorklistEntry[];
  counts: {
    overdue: number;
    dueToday: number;
    upcoming: number;
    silentAnnounces: number;
  };
}

// ─── Hot-prospect (Sprint 3) ────────────────────────────────────────────
export interface HotProspectEntry {
  campaign_id: string;
  business_name: string | null;
  stage: string;
  city: string | null;
  state: string | null;
  category: string | null;
  pain_score: number | null;
  estimated_tier: string | null;
  hot_prospect_reason: string | null;
  hot_prospect_set_at: string | null;
  auto_followup_count: number;
  max_auto_followups: number;
  next_follow_up_at: string | null;
  last_contacted_at: string | null;
}

export interface HotProspectsResult {
  prospects: HotProspectEntry[];
}

// ─── Business analysis audit sync (Sprint 4) ────────────────────────────
export interface AuditSyncReport {
  campaignId: string;
  auditId: string;
  fieldsSynced: string[];
  contactsSynced: string[];
  hotProspectMarked: boolean;
  hotProspectReason: string | null;
  identityStatus: string | null;
  skipped: boolean;
  skipReason?: string;
  requestedCampaignId?: string;
  syncedToPrimary?: boolean;
}

// ─── Sprint 5: Scan-to-Campaign Spawning ────────────────────────────────
export interface SyncReport {
  executionId?: string;
  city?: string;
  state?: string;
  businessesInOutput?: number;
  matched: Array<{ campaignId: string; businessName: string; hot: boolean }>;
  unmatched: Array<{ businessName: string; reason: string }>;
  skippedChains: number;
  hotProspectsMarked: number;
  summaryStored: boolean;
  syncedAt?: string;
}

export interface DeriveAllUnmatchedResult {
  created: Array<{ campaignId: string; businessName: string }>;
  failed: Array<{ businessName: string; error: string }>;
  message?: string;
}

// ─── Prospect Queue types (Add to Queue sprint) ──────────────────────────

export type ProspectSourceKind = 'category_analysis' | 'city_category_audit' | 'scan_unmatched' | 'manual' | 'intelligence_seek' | 'category_identification' | 'directory_lead_gen' | 'public_suggestion' | 'owner_submission' | 'gold_standard_candidate' | 'search_batch' | 'partner_referral' | 'intel_report_request';
export type ProspectStatus = 'intake' | 'queued' | 'verify_then_outreach' | 'campaign_created' | 'dismissed'
  // Migration 262 — proving-ground cadence states
  | 'hold' | 'in_thread';
export type ProspectPriority = 'high' | 'normal';
export type ProspectDismissReason = 'already_customer' | 'bad_fit' | 'duplicate' | 'unverified_closed' | 'other';

// ─── Verify-then-outreach (Migration 255) ───────────────────────────────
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

/**
 * Pre-campaign verification filter: only a verified-operational prospect (or a
 * relocated one — operational at a new address) may graduate to a campaign.
 * Never-verified rows (no outcome) are unaffected. Mirrors the server-side
 * gate in MarketingProspectQueueService.createCampaignFromQueue.
 */
export function verificationClearsCampaign(outcome: string | null | undefined): boolean {
  return !outcome || outcome === 'operational' || outcome === 'relocated';
}

export interface VerificationResolutionInput {
  outcome: VerificationOutcome;
  verifiedName?: string;
  verifiedPhone?: string;
  verifiedWhatsapp?: string;
  verifiedAddress?: string;
  verifiedCity?: string;
  verifiedState?: string;
  verifiedZip?: string;
  // Enrichment fields captured on the verification call — re-enrich the
  // prospect's record so the campaign created from the queue is born with
  // verified contact + classification data.
  verifiedWebsite?: string;
  verifiedEmail?: string;
  verifiedCategory?: string;
  verifiedOwnerName?: string;
  // Migration 296 — opening hours pasted from the GBP listing on the call.
  // Carried queue → campaign → seed listing.
  verifiedHours?: Record<string, any>;
  // Authoritative identity enrichment — overwrite the campaign's social /
  // directory profiles on promotion (not fill-null).
  verifiedSocialProfiles?: VerifiedSocialProfile[];
  verifiedDirectoryProfiles?: VerifiedDirectoryProfile[];
  ownerReceptivity?: OwnerReceptivity;
  callNotes?: string;
  nextAction: VerificationNextAction;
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

export interface AddToQueueInput {
  // Required for business-scope entries; optional for category/city-scope.
  business_name?: string;
  // Required — primary dedup key for the campaign-exists check (title + city +
  // state). Prevents false positives where different businesses in the same
  // city+category would match each other.
  title: string;
  category?: string;
  city?: string;
  state?: string;
  source_kind: ProspectSourceKind;
  // Optional for manual entries added directly from the queue page.
  source_campaign_id?: string;
  source_audit_id?: string;
  source_execution_id?: string;
  audit_date?: string; // ISO datetime
  business_snapshot?: Record<string, any>;
  priority?: ProspectPriority;
  note?: string;
  // Operator-chosen campaign scope for manual entries (default 'business').
  scope?: CampaignScope;
  // ─── Intelligence discovery fields (Sprint §5.10) ───────────────────
  // Populated when source_kind = 'intelligence_seek'. Stored on the
  // dedicated intelligence columns for denormalized queue rendering.
  category_fit?: 'verified' | 'probable' | 'insufficient';
  identity_confidence?: 'high' | 'medium' | 'low';
  location_status?: 'inside_city' | 'adjacent_city' | 'metro_area' | 'outside_market';
  discovery_provenance?: Record<string, any>[];
  discovery_signals?: string[];
  business_seek_priority?: 'high' | 'medium' | 'low' | 'hold';
  intelligence_run_id?: string;
  // When 'verify_then_outreach', the entry is created directly in the
  // verification state (skipping 'queued'). Used by discovery surfaces where
  // the audit already flagged NAP/digital presence as unable_to_verify.
  // 'intake' parks unvetted public-sourced records in the staging lane until
  // an operator graduates or dismisses them (Migration 310).
  initial_status?: 'intake' | 'queued' | 'verify_then_outreach';
  // Pre-linked seed — owner-submission intake mirrors carry the draft seed.
  seed_id?: string;
}

export type AddToQueueResult =
  | { kind: 'created'; entry: ProspectQueueEntry; created: true }
  | { kind: 'already_queued'; entry: ProspectQueueEntry; created: false }
  | { kind: 'campaign_exists'; campaignId: string };

export interface ProspectQueueListFilters {
  status?: ProspectStatus | ProspectStatus[];
  category?: string;
  city?: string;
  source_kind?: ProspectSourceKind;
  assigned_to?: string; // 'me' | 'unassigned' | <userId>
  limit?: number;
  includeCampaigns?: boolean;
  // 'enrichment' decorates each entry with shelf_enriched (+ covered/total
  // counts) — powers the cockpit promote panel's enriched badge.
  includeEnrichment?: boolean;
  // Migration 262 — tree filter: queue rows whose source_campaign_id is any
  // of these campaign ids (proving ground + its intelligence children).
  source_campaign_ids?: string[];
  // Migration 282 — direct PG membership (queue-list-initiated proving
  // grounds). OR'd with source_campaign_ids server-side; tree-aware — the
  // PG's children fold into the source clause, so a bare id scopes to the
  // whole tree.
  proving_ground_id?: string;
  // Queue-page PG lens — 'any' = rows affiliated with any proving-ground
  // tree, 'none' = ungrouped rows (group-into-PG candidates).
  pg_membership?: 'any' | 'none';
}

export interface ProspectQueuePatch {
  priority?: ProspectPriority;
  note?: string | null;
  assigned_to?: string | null;
  // Migration 262 — account-family grouping (one owner → one operator/thread);
  // also editable on hold/in_thread rows.
  account_family?: string | null;
  // Migration 296 — opening hours on the queue snapshot (null clears);
  // editable on hold/in_thread rows too.
  hours?: Record<string, any> | null;
  // Operator "contacted" flag — the manual contact-state signal for
  // queue-only prospects (no log record to derive it from).
  contacted?: boolean;
}

export interface ProspectQueueEntry {
  id: string;
  business_name: string | null;
  title?: string | null;
  category?: string | null;
  city?: string | null;
  state?: string | null;
  source_kind: ProspectSourceKind;
  source_scope?: string | null;
  source_campaign_id?: string | null;
  source_audit_id?: string | null;
  source_execution_id?: string | null;
  audit_date?: string | null;
  business_snapshot?: Record<string, any>;
  detected_signals?: string[];
  signal_count: number;
  rating?: number | null;
  review_count?: number | null;
  status: ProspectStatus;
  priority: ProspectPriority;
  note?: string | null;
  queued_by?: string | null;
  assigned_to?: string | null;
  assigned_at?: string | null;
  processed_campaign_id?: string | null;
  processed_at?: string | null;
  dismissed_reason?: ProspectDismissReason | null;
  created_at: string;
  updated_at: string;
  // Board-view decoration (present when includeCampaigns=true)
  campaign_stage?: string | null;
  campaign_category?: string | null;
  repair_track?: string | null;
  is_hot_prospect?: boolean | null;
  stage_entered_at?: string | null;
  // Audit coverage (present when includeCampaigns=true) — whether the
  // processed campaign already has a business_analysis audit. Null when the
  // entry has no processed campaign yet.
  campaign_has_business_audit?: boolean | null;
  business_audit_at?: string | null;
  // Checklist emission (stage-culture fit §6.4) — completed-step count on
  // the processed campaign. Raw count only: denominators vary by effective
  // playbook, so cross-campaign comparisons need the fraction view on the
  // campaign's checklist tab.
  checklist_completed?: number | null;
  // Contact channels (present when includeCampaigns=true) — the processed
  // campaign's verified channels, surfaced so comms surfaces (PG cockpit
  // communications panel) can render them without a per-row campaign fetch.
  campaign_phone?: string | null;
  campaign_whatsapp_number?: string | null;
  listing_whatsapp_number?: string | null;
  campaign_email?: string | null;
  campaign_website_url?: string | null;
  campaign_social_profiles?: { platform: string; url: string }[] | null;
  // Contacted signal — presence of any logged outreach (campaign
  // mkt_outreach_log via processed_campaign_id, or seed touch via seed_id),
  // a completed verification call (verification.resolved_at), or the
  // operator's manual flag (snapshot.manually_contacted_at). Powers the
  // communications panel's contacted/not-contacted grouping.
  contacted?: boolean;
  last_contact_at?: string | null;
  contact_source?: 'log' | 'verify' | 'manual' | null;
  // Shelf enrichment coverage (present when includeEnrichment=true) — every
  // sweep category × the prospect's geo carries a campaign-applied
  // (composer_version >= 2) directory enrichment row. covered/total give the
  // fraction for partial coverage tooltips.
  shelf_enriched?: boolean | null;
  shelf_enriched_covered?: number | null;
  shelf_enriched_total?: number | null;
  // Intelligence scope fields (Sprint 2 — Migration 197)
  category_fit?: string | null;
  identity_confidence?: string | null;
  location_status?: string | null;
  discovery_provenance?: Array<{ source: string; role: string; evidence_types?: string[] }> | null;
  discovery_signals?: string[] | null;
  business_seek_priority?: string | null;
  intelligence_run_id?: string | null;
  // Seed confidence meter (discovery → seed lane): composite score toward
  // "real, distinct, in-market, category-fit business worth seeding" —
  // computed at list-read time; absent for non-discovery entries.
  seed_confidence?: {
    score: number;
    band: 'high' | 'medium' | 'low' | 'insufficient';
    factors: Array<{ label: string; delta: number }>;
  } | null;
  // Verify-then-outreach (Migration 255)
  verification?: VerificationRecord | null;
  // Proving ground (Migration 262)
  seed_id?: string | null;
  /** Seed lifecycle status — `draft` is publishable; published/invited/claimed
   *  are already live and must not be counted as "Publish drafts". */
  seed_status?: string | null;
  /** The campaign the row's seed belongs to (directory_seed_campaign_links,
   *  primary preferred). Lets surfaces link to the seed's campaign even when
   *  the queue row itself carries no processed/source campaign. */
  seed_campaign_id?: string | null;
  // Migration 282 — direct PG membership for queue-list-initiated proving
  // grounds (OR'd with source_campaign_id in all tree readers).
  proving_ground_id?: string | null;
  // Resolved proving-ground badge (present on every list read) — the PG
  // this prospect belongs to via either linkage (direct stamp, or the
  // source campaign being a PG / child of one). Null when ungrouped.
  proving_ground?: { id: string; title: string | null; category?: string | null; city?: string | null } | null;
  channel_sequence?: Array<{
    channel: 'call' | 'email' | 'sms' | 'whatsapp' | 'messenger' | 'mail' | 'form' | 'referral' | 'social_dm' | 'other';
    contact?: string;
    evidence?: string;
    status?: 'verified' | 'unverified' | 'dead';
  }> | null;
  current_channel_index?: number;
  next_touch_at?: string | null;
  account_family?: string | null;
  // Spec §5.8 — derived mail-rung outcome at the 10-day decision point
  // (only present for rows whose current rung is 'mail').
  mail_scan_outcome?: 'scanned' | 'no_scan' | 'not_mailed' | null;
}

// ─── Prospect communications (prospect-scoped history) ───────────────────
// One timeline spanning pre-campaign seed touches + campaign outreach logs.

export interface ProspectSummary {
  /** Queue entry id — the prospect anchor. */
  id: string;
  business_name: string | null;
  title: string | null;
  category: string | null;
  city: string | null;
  state: string | null;
  status: ProspectStatus;
  priority: ProspectPriority;
  assigned_to: string | null;
  seed_id: string | null;
  campaign_id: string | null;
  campaign_title: string | null;
  campaign_stage: string | null;
  business_prospect_id: string | null;
  last_contact_at: string | null;
  contact_count: number;
  /** Direct proving-ground stamp on the queue row (migration 282). */
  proving_ground_id?: string | null;
  /** Resolved PG badge — the PG this prospect belongs to via either linkage
   *  (direct stamp, or a source campaign that is a PG / discovery child of
   *  one). Null when ungrouped. */
  proving_ground?: { id: string; title: string | null; category: string | null; city: string | null } | null;
  /** Timeline payload only — raw queue snapshot + verification, used by the
   *  shared resolve-verification modal. */
  business_snapshot?: Record<string, any> | null;
  verification?: VerificationRecord | null;
  /** Timeline payload — verified campaign + linked seed listing WhatsApp. */
  campaign_whatsapp_number?: string | null;
  listing_whatsapp_number?: string | null;
}

export interface ProspectCommunicationEvent {
  id: string;
  source: 'campaign_outreach' | 'seed_touch' | 'inbound_touch' | 'claim_request' | 'analytics' | 'system';
  direction: 'inbound' | 'outbound' | 'system';
  occurred_at: string;
  logged_at?: string | null;
  /** Normalized channel vocabulary (call→phone, visit→in_person). */
  channel: string;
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
  recording_url: string | null;
  recording_duration_seconds: number | null;
  anchor_snapshot: Record<string, any> | null;
  verification_results: Record<string, any>[] | null;
  system_generated: boolean;
  /** Composed draft / unsent row — pending, failed, or retrying delivery. */
  draft?: boolean;
  /** Fragment provenance for composed messages. */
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
  by_source: { campaign_outreach: number; seed_touch: number; inbound_touch?: number };
  next_follow_up_at: string | null;
}

export interface ProspectTimeline {
  prospect: ProspectSummary;
  summary: ProspectCommunicationSummary;
  events: ProspectCommunicationEvent[];
  /** Pending/failed/retrying campaign rows across every linked campaign. */
  drafts?: ProspectCommunicationEvent[];
  campaigns: Array<{
    id: string;
    title: string | null;
    stage: string | null;
    archetype?: string | null;
    archetype_label?: string | null;
  }>;
}

// ─── Prospect Composer (PROSPECT_COMMUNICATIONS_HUB_SPEC §3.3/§4.2) ───────

export type CommsFragmentKind =
  | 'opener' | 'pitch' | 'pitch_part' | 'call_script_stage' | 'manual_script'
  | 'anchor' | 'problem_pair' | 'benefit' | 'hook' | 'announce_draft'
  | 'brief_pain' | 'demand_fact' | 'cascade_step' | 'link' | 'qr_artifact';

/** Analyst-artifact readiness per lane (PROSPECT_ORIGIN_ARTIFACT_SURFACES_SPEC)
 *  — true when a validated artifact audit row exists on the prospect's
 *  campaigns. Informational: the deterministic floors are the fallback. */
export interface ArtifactReadiness {
  engagement_brief: boolean;
  outreach_hooks: boolean;
  call_script: boolean;
  announce_draft: boolean;
}

export interface CommsFragment {
  kind: CommsFragmentKind;
  ref: string;
  campaign_id: string | null;
  title: string;
  text: string;
  options?: Array<{ label: string; text: string }>;
  variants?: Array<{ channel: string; url?: string; download_url?: string }>;
  meta?: Record<string, any>;
}

export interface ComposeBlock {
  kind: string;
  ref?: string;
  text: string;
}

export type ComposerChannel =
  | 'phone' | 'email' | 'sms' | 'whatsapp' | 'messenger' | 'social'
  | 'in_person' | 'mail' | 'form' | 'website' | 'referral' | 'other';

export interface ComposedDraft {
  id: string;
  campaign_id: string;
  channel: string;
  raw_channel: string;
  subject: string | null;
  body: string;
  delivery_status: string;
  composition_refs: Array<{ kind: string; ref: string }>;
  notes: string | null;
  created_at: string | null;
}

export interface ProspectChannels {
  phone: string | null;
  email: string | null;
  whatsapp: string | null;
  website: string | null;
  socials: { platform: string; url: string }[];
  source: 'campaign' | 'snapshot' | 'none';
}

export interface IssueSummaryIssue {
  issue: string;
  why_it_matters?: string | null;
  priority?: string | null;
}

export interface IssueSummaryResult {
  summary: string;
  issues: IssueSummaryIssue[];
  mode: 'ai' | 'external';
}

// ─── GTM Prospect Dashboard ──────────────────────────────────────────────

export type GtmChannel = 'phone' | 'email' | 'sms' | 'mail' | 'form' | 'referral'
  | 'in_person' | 'website' | 'social' | 'whatsapp' | 'messenger' | 'other';
export type GtmChannelCounts = Record<GtmChannel, number>;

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
    outbound_channels: GtmChannelCounts;
    inbound_channels: GtmChannelCounts;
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
  source_kind: ProspectSourceKind;
  source_campaign_id: string | null;
  source_campaign_name: string | null;
  status: ProspectStatus;
  latest_claim_request_id: string | null;
  claim_status: 'pending' | 'approved' | 'rejected' | 'withdrawn' | null;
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
  snapshot_date: string;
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

export interface LogInboundTouchInput {
  channel: 'phone' | 'email' | 'sms' | 'form' | 'website' | 'social' | 'whatsapp' | 'messenger' | 'other';
  outcome: 'interested' | 'not_interested' | 'question' | 'callback_requested' | 'opt_out' | 'spam' | 'other';
  occurred_at?: string;
  contact_name?: string | null;
  contact_email?: string | null;
  contact_phone?: string | null;
  message?: string | null;
}

export interface LogContactInput {
  contact_channel: ContactChannel;
  contact_date: string;
  outcome: ContactOutcome;
  follow_up_date?: string;
  notes?: string;
  message_snapshot?: string;
  message_subject?: string;
  preview_token?: string;
  // Non-phone channels may include call_details with contact_result + other_subtype.
  call_details?: CallDetails;
  update_worksheet?: boolean;
  // Four-Act cascade (C3 pain / C4 permission). Structured verification
  // results ride the outreach log's existing verification_results array.
  verification_results?: Array<Record<string, any>>;
}

export interface Audit {
  id: string;
  campaign_id: string;
  platform: string;
  review_count: number | null;
  average_rating: number | null;
  unaddressed_reviews: number | null;
  owner_response_rate: number | null;
  photo_count: number | null;
  claimed: boolean | null;
  active_page: boolean | null;
  has_booking: boolean | null;
  has_contact_form: boolean | null;
  mobile_friendly: boolean | null;
  audit_data: any;
  /** Free-form import metadata (model, provider, run_id, notes). Present on
   * audits created via external import; absent on legacy/manual audits. */
  import_metadata?: {
    model?: string;
    provider?: string;
    run_id?: string;
    notes?: string;
    [key: string]: any;
  } | null;
  created_at: string;
  // Migration 333 — operator-pinned controlling audit for the project plan.
  // At most one business_analysis audit per prospect group carries this;
  // resolveProspectSignals prefers it over latest-wins.
  is_controlling?: boolean;
  // True when this audit was inherited from the primary sibling (non-primary
  // siblings share the primary's business_analysis audit). Set by the backend
  // in getCampaign; absent for audits generated on the campaign itself.
  inherited?: boolean;
}

export interface StageHistory {
  id: string;
  campaign_id: string;
  from_stage: CampaignStage | null;
  to_stage: CampaignStage;
  changed_by: string | null;
  changed_at: string;
  notes: string | null;
  trigger_type: string;
}

export interface MarketingFile {
  id: string;
  campaign_id: string;
  file_type: string;
  file_name: string;
  storage_path: string;
  file_size: number | null;
  mime_type: string | null;
  uploaded_by: string | null;
  uploaded_at: string;
  briefing_topic?: BriefingTopic | null;
}

/**
 * Briefing-topic linkage for diagnostic screenshots (Migration 355).
 *
 * A screenshot can be anchored to ONE topic in the campaign's archetype
 * briefing — an issue, positioning gap, outreach-ammunition entry, or
 * benefit. The client sends a REF ({auditId, kind, index}); the API resolves
 * it against the audit row and persists the SNAPSHOT (kind + label + detail
 * copy) on mkt_files_list.briefing_topic, so audit re-runs can't re-mean a
 * stored tag. NULL = untagged ("General").
 */
export type BriefingTopicKind = 'issue' | 'gap' | 'ammunition' | 'benefit';

export interface BriefingTopicRef {
  auditId: string;
  kind: BriefingTopicKind;
  index: number;
}

export interface BriefingTopic extends BriefingTopicRef {
  auditPlatform: string;
  label: string;
  detail: Record<string, any>;
}

/**
 * Diagnostic screenshot with short-lived (5 min) Supabase signed URLs.
 * The disputes bucket is private, so `signed_url`/`download_url` are required
 * to render or download the file. Do not cache — the URLs expire.
 */
export interface DiagnosticScreenshot {
  id: string;
  file_name: string;
  signed_url: string | null;
  download_url: string | null;
  mime_type: string | null;
  file_size: number | null;
  uploaded_at: string | null;
  briefing_topic?: BriefingTopic | null;
}

export interface PromptTemplate {
  id: string;
  name: string;
  prompt_type: PromptType;
  scope: CampaignScope;
  category: string | null;
  tone: string | null;
  version: number;
  body: string;
  variables: any;
  output_schema: { name: string; description?: string; schema?: any } | null;
  is_active: boolean;
  is_default: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  intelligence_focus?: IntelligenceFocus | null;
  intelligence_campaign_kind?: IntelligenceCampaignKind | null;
}

export interface PromptExecution {
  id: string;
  campaign_id: string;
  template_id: string | null;
  variables_used: any;
  raw_output: string | null;
  filtered_output: string | null;
  pass_rate: number | null;
  flagged_count: number | null;
  status: ExecutionStatus;
  executed_by: string | null;
  executed_at: string;
  ai_provider: string | null;
  ai_model: string | null;
  tokens_used: number | null;
  cost_cents: number | null;
  filter_flags?: FilterFlag[];
  // Sprint 5: persisted sync report (for city_analysis executions)
  sync_report?: SyncReport | null;
  // Failure reason — set when status === 'failed' so the operator can see
  // why a run failed (AI error, invalid JSON, schema validation) without
  // having to dig through server logs.
  error_message?: string | null;
  // Template info (joined from prompt template)
  prompt_type?: string;
  output_schema?: { name: string } | null;
}

export interface FilterFlag {
  id: string;
  execution_id: string;
  response_number: number | null;
  failed_checks: any;
  suggested_fix: string | null;
  human_override: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  status: FilterFlagStatus;
}

export interface Scorecard {
  id: string;
  user_id: string | null;
  date: string;
  category_focus: string | null;
  neighborhood_focus: string | null;
  scope_focus: CampaignScope | null;
  stage_focus: string | null;
  previews_built: number;
  previews_shown: number;
  packages_paid: number;
  packages_delivered: number;
  revenue_collected_cents: number;
  retainers_pitched: number;
  retainers_won: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * Module-wide activity for a single day, composed server-side from the
 * automated motions (see MarketingDailyDigestService). Read-only.
 */
export interface DailyDigestStage {
  label: string;
  count: number;
  conversionFromPrevious: number | null;
  conversionFromFirst: number;
}

export interface DailyDigestPgRow {
  provingGroundId: string;
  displayId: string | null;
  category: string | null;
  city: string | null;
  state: string | null;
  seeds: number;
  published: number;
  claimed: number;
}

export interface DailyDigest {
  date: string;
  seeks: { runs: number };
  queue: { created: number; byStatus: Record<string, number> };
  seeds: {
    created: number;
    contactable: number;
    published: number;
    invited: number;
    claimed: number;
    upgraded: number;
    pgLinked: number;
  };
  provingGrounds: { workspaces: number; linkedSeeds: number; byWorkspace: DailyDigestPgRow[] };
  batches: { launched: number; completed: number; running: number };
  outreach: {
    seedTouches: number;
    byChannel: Record<string, number>;
    campaignTouches: number;
    byOutcome: Record<string, number>;
  };
  reports: { delivered: number; viewed: number; claimed: number; declined: number };
  funnel: DailyDigestStage[];
  revenue: { canonicalCents: number; loggedCents: number; varianceCents: number; count: number };
}

export interface DeliverableTemplate {
  id: string;
  name: string;
  deliverable_type: DeliverableType;
  category: string | null;
  layout_spec: any;
  page_size: string | null;
  orientation: string | null;
  is_default: boolean;
  is_active: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface Deliverable {
  id: string;
  campaign_id: string;
  execution_id: string | null;
  template_id: string | null;
  deliverable_type: DeliverableType;
  status: DeliverableStatus;
  file_name: string;
  storage_path: string;
  file_size: number | null;
  mime_type: string | null;
  is_watermarked: boolean;
  branding_applied: boolean;
  sent_at: string | null;
  sent_method: string | null;
  generated_by: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * Sentinel for operator_logo_url meaning "no logo — print the operator name".
 * Empty string means "use the platform logo" (resolved server-side via
 * platform_settings_list.logo_url). Mirrors NO_LOGO_URL in the API's
 * MarketingBrandingService.
 */
export const BRANDING_NO_LOGO_URL = '__none__';

export interface BrandingConfig {
  id: string;
  operator_name: string;
  operator_logo_url: string | null;
  primary_color: string | null;
  accent_color: string | null;
  text_color: string | null;
  font_family: string | null;
  footer_disclaimer: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface DashboardStats {
  totalCampaigns: number;
  activeCampaigns: number;
  stageCounts: Record<string, number>;
  /** Motion mix — campaign count keyed by campaign_category ('prospect' when null). */
  byCategory?: Record<string, number>;
  /** Motion mix — campaign count keyed by scope (business | category | city | intelligence). */
  byScope?: Record<string, number>;
  /** Stage counts scoped to the prospect motion (scope='business') so the
   *  pipeline bars aren't diluted by intelligence / proving-ground / enrichment runs. */
  prospectStageCounts?: Record<string, number>;
  prospectCampaigns?: number;
  intelligenceCampaigns?: number;
  provingGroundCampaigns?: number;
  byStage?: Record<CampaignStage, number>;
  totalRevenueCents: number;
  marketingRevenueCents?: number;
  marketingRevenueCount?: number;
  totalRetainerRevenueCents: number;
  totalRetainersWon: number;
  conversionRate: number;
  weeklyRevenueCents: number;
  weeklyMarketingRevenueCents?: number;
  weeklyPreviews: number;
  weeklyDelivered: number;
  recentTransitions?: StageHistory[];
  totalConversions?: number;
  resurrectedConversions?: number;
}

export interface ConversionStats {
  totalConversions: number;
  conversionRate: number;
  byLastTouchSource: Record<string, number>;
  byFirstTouchSource: Record<string, number>;
  byOrigin: Record<string, number>;
  resurrectedConversions: number;
  tokensIssued: number;
  tokensViewed: number;
  tokensConverted: number;
  qrViewRate: number;
  qrConversionRate: number;
  demoTokensIssued: number;
  demoClaimRate: number;
  avgDaysToConvert: number;
}

export interface DemoStorefrontResult {
  demoTenantId: string;
  slug: string;
  template: string;
  expiresAt: string;
  previewToken: string;
  previewUrl: string;
  demoUrl: string;
}

export interface MarketingRevenue {
  id: string;
  campaign_id: string;
  order_id: string | null;
  amount_cents: number;
  discount_cents: number;
  gateway_type: string;
  gateway_transaction_id: string | null;
  source: string;
  subscription_tier_id: string | null;
  service_category: string | null;
  recorded_at: string;
}

export interface ServiceCategory {
  value: string;
  label: string;
}

// ====================
// INPUT TYPES
// ====================

export interface CampaignCreateInput {
  scope?: CampaignScope;
  campaign_category?: CampaignCategory;
  repair_track?: RepairTrack | null;
  repair_issue_type?: string;
  title?: string;
  business_name?: string;
  category?: string;
  // Migration 271 — secondary categories (operator-managed on create/edit).
  secondary_categories?: string[];
  city: string;
  state?: string;
  neighborhood?: string;
  contact_method?: string;
  contact_info?: string;
  phone?: string;
  whatsapp_number?: string;
  email?: string;
  website_url?: string;
  social_profiles?: { platform: string; url: string }[];
  owner_names?: string[];
  phones?: { label: string; number: string }[];
  address_line1?: string;
  address_line2?: string;
  address_city?: string;
  address_state?: string;
  address_zip?: string;
  address_country?: string;
  // Migration 296 — opening hours (null clears).
  business_hours?: Record<string, any> | null;
  directory_profiles?: DirectoryProfileEntry[];
  display_id?: string;
  gbp_claimed?: boolean;
  unaddressed_reviews?: number;
  last_review_date?: string;
  has_website?: string;
  nap_consistent?: boolean;
  estimated_tier?: string;
  estimated_fee_cents?: number;
  pain_score?: number;
  tone?: string;
  retainer?: 'Fast' | 'Medium' | 'Slow';
  attributes?: string[];
  assigned_to?: string;
  notes?: string;
  service_category?: string;
  // Intelligence scope fields (Sprint 3 — Migration 200)
  intelligence_focus?: 'emerging' | 'competitive' | 'gold_standards' | 'bronze_standards';
  intelligence_zip_codes?: string;
  intelligence_search_radius_miles?: number;
  // Migration 201 — discriminator for intelligence-scope campaigns
  intelligence_campaign_kind?: 'discovery' | 'establishment';
  // Migration 234 — platform focus for gold-standard campaigns
  intelligence_platform?: string | null;
  // Migration 204 — diaspora / heritage-origin categorization
  business_origin_country?: string;
  business_origin_region?: string;
  // Migration 262 — proving-ground children normally attach via the guarded
  // POST /:id/children endpoint; this passthrough exists for explicit creation
  // flows (e.g. directory_enrichment campaigns created under a PG parent).
  parent_campaign_id?: string;
}

export interface CampaignUpdateInput extends Partial<CampaignCreateInput> {
  // NOTE: no `stage` — stage moves through POST /:id/transition so the
  // transition guards apply (see StageTransitionInput).
  retainer_status?: RetainerStatus;
  retainer_amount_cents?: number;
  retainer_start_date?: string;
  amount_paid_cents?: number;
  package_delivered?: string;
  campaign_origin?: CampaignOrigin;
  package_price_cents?: number;
  subscription_tier_id?: string;
  coupon_code?: string;
  service_category?: string;
}

export interface StageTransitionInput {
  // Recovery-pipeline stages are legal targets for recovery_management /
  // escalated profile_repair campaigns — the API validates against the
  // category-aware transition map.
  to_stage: PipelineStage;
  notes?: string;
  trigger_type?: 'manual' | 'automated' | 'system';
  acknowledge_incomplete?: boolean;
}

export type OperatingStatusOutcome = 'confirmed_closed' | 'still_open' | 'no_answer';

export interface VerifyOperatingStatusInput {
  outcome: OperatingStatusOutcome;
  source_url?: string;
  notes?: string;
}

export interface ChecklistIncompleteError {
  code: 'checklist_incomplete';
  incompleteSteps: { id: string; title: string; stage_tag?: string | null }[];
  message: string;
}

export interface BusinessAnalysisRequiredError {
  code: 'business_analysis_required';
  message: string;
  action?: string;
}

export interface TriageDecisionRequiredError {
  code: 'triage_decision_required';
  message: string;
  action?: string;
}

export interface ContactReadiness {
  hasPhone: boolean;
  hasEmail: boolean;
  hasWebsite: boolean;
  hasSocial: boolean;
  complete: boolean;
}

export interface EnrichContactResult {
  phone: string | null;
  websiteUrl: string | null;
  source: 'places_api' | 'cache' | 'audit_fallback' | 'no_match' | 'already_populated';
  populated: string[];
}

export interface AuditCreateInput {
  platform: string;
  review_count?: number;
  average_rating?: number;
  unaddressed_reviews?: number;
  owner_response_rate?: number;
  photo_count?: number;
  claimed?: boolean;
  active_page?: boolean;
  has_booking?: boolean;
  has_contact_form?: boolean;
  mobile_friendly?: boolean;
  audit_data?: any;
}

export interface FileCreateInput {
  file_type: string;
  file_name: string;
  storage_path: string;
  file_size?: number;
  mime_type?: string;
}

export interface PromptTemplateCreateInput {
  name: string;
  prompt_type: PromptType;
  scope?: CampaignScope;
  category?: string;
  tone?: string;
  body: string;
  variables?: any;
  output_schema?: { name: string; description?: string; schema?: any } | null;
  is_default?: boolean;
  intelligence_focus?: IntelligenceFocus | null;
  intelligence_campaign_kind?: IntelligenceCampaignKind | null;
}

export interface ExecutionCreateInput {
  campaign_id: string;
  template_id?: string;
  variables_used?: any;
}

export interface ExternalExecutionCreateInput {
  campaign_id: string;
  template_id: string;
  raw_output: string;
  source?: string;
  /** Discovery Scan Contract §3.4 — operator-supplied ground-truth members
   *  reconciled against the scan's candidates at import time (INV-7).
   *  Meaningful only for intelligence_discovery imports. */
  operator_supplied_members?: string[];
  cost_cents?: number;
  metadata?: {
    model?: string;
    provider?: string;
    run_id?: string;
    notes?: string;
    [key: string]: any;
  };
}

export interface ExternalExecutionResult {
  execution: PromptExecution;
  audit: any | null;
}

// ─── Curated Public Reviews (CURATED_PUBLIC_REVIEWS_PROJECTION_SPEC) ────

export interface ReviewCandidate {
  candidateKey: string;
  platform: string;
  authorName: string | null;
  rating: number | null;
  reviewText: string;
  reviewDate: string | null;
  reviewDateLabel?: string | null;
  ownerResponse: string | null;
  sourceKind: 'review_intake' | 'audit_payload' | 'analyst_entry';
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
  reviewDateLabel?: string | null;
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

export interface ExecutionUpdateInput {
  raw_output?: string;
  filtered_output?: string;
  pass_rate?: number;
  flagged_count?: number;
  status?: string;
  ai_provider?: string;
  ai_model?: string;
  tokens_used?: number;
  cost_cents?: number;
}

export interface BatchExecutionInput {
  campaign_ids: string[];
  template_id: string;
  variables?: any;
}

export interface FilterFlagUpdateInput {
  human_override?: string;
  status?: FilterFlagStatus;
}

// ─── Favorites (migration 435 — shared operator shortlist) ──────────────

export type FavoriteEntityType = 'seed' | 'campaign';

export interface MktFavorite {
  id: string;
  entity_type: FavoriteEntityType;
  entity_id: string;
  label: string | null;
  meta?: {
    status?: string;
    stage?: string;
    scope?: string;
    campaign_category?: string;
    category?: string;
    city?: string;
    state?: string | null;
    display_id?: string | null;
  } | null;
  /** True when the underlying seed/campaign was deleted after being starred. */
  missing?: boolean;
  created_by: string | null;
  created_at: string;
}

export interface FavoriteCampaignRef {
  id: string;
  title: string | null;
  business_name: string | null;
  stage: string;
  scope: string;
  display_id: string | null;
  campaign_category: string;
  city: string;
  state: string | null;
}

export interface FavoriteSeedRef {
  id: string;
  business_name: string | null;
  category: string;
  city: string;
  state: string;
  status: string;
  slug: string | null;
}

/** GET /favorites/:type/:id payload — the favorited record plus the
 *  entities it links to (seed ↔ campaign via directory_seed_campaign_links),
 *  which drive the Open Seed / Open Campaign buttons. */
export interface FavoriteDetail {
  favorite: MktFavorite | null;
  entity: {
    kind: FavoriteEntityType;
    id: string;
    label: string;
    [key: string]: any;
  };
  related: {
    seeds: FavoriteSeedRef[];
    campaigns: FavoriteCampaignRef[];
  };
}

export interface ScorecardUpsertInput {
  user_id: string;
  date: string;
  category_focus?: string;
  neighborhood_focus?: string;
  scope_focus?: CampaignScope;
  stage_focus?: string;
  previews_built?: number;
  previews_shown?: number;
  packages_paid?: number;
  packages_delivered?: number;
  revenue_collected_cents?: number;
  retainers_pitched?: number;
  retainers_won?: number;
  notes?: string;
}

export interface ScorecardUpdateInput {
  user_id?: string;
  date?: string;
  category_focus?: string;
  neighborhood_focus?: string;
  scope_focus?: CampaignScope;
  stage_focus?: string;
  previews_built?: number;
  previews_shown?: number;
  packages_paid?: number;
  packages_delivered?: number;
  revenue_collected_cents?: number;
  retainers_pitched?: number;
  retainers_won?: number;
  notes?: string;
}

export interface DeliverableTemplateCreateInput {
  name: string;
  deliverable_type: DeliverableType;
  category?: string;
  layout_spec: any;
  page_size?: string;
  orientation?: string;
  is_default?: boolean;
}

export interface DeliverableCreateInput {
  execution_id?: string;
  template_id?: string;
  deliverable_type: DeliverableType;
  status: DeliverableStatus;
  file_name: string;
  storage_path: string;
  file_size?: number;
  mime_type?: string;
  is_watermarked?: boolean;
  branding_applied?: boolean;
  sent_at?: string;
  sent_method?: string;
}

export interface DeliverableUpdateInput extends Partial<DeliverableCreateInput> {}

export interface BrandingCreateInput {
  operator_name: string;
  operator_logo_url?: string;
  primary_color?: string;
  accent_color?: string;
  text_color?: string;
  font_family?: string;
  footer_disclaimer?: string;
  is_active?: boolean;
}

// ====================
// SERVICE
// ====================

/** Channels the share endpoint mints a code for — maps to
 * prospect_report_{channel} QR surfaces (spec §5.2a). 'qr' → in_person. */
export type ProspectReportChannel = 'email' | 'text' | 'phone' | 'social' | 'in_person';

export interface ProspectReportShare {
  channel: ProspectReportChannel;
  code: string;
  url: string;
  pdf_url: string;
  qr_url: string;
  /** true on operator preview mints — flagged row, never counts as delivery. */
  preview?: boolean;
}

export interface ProspectReportPreview {
  report: import('./ProspectReportPublicService').ProspectReport;
  available_chapters: string[];
  /** chapter_id → owning campaign id (§5.5a — each sibling defaults to its
      own chapter; an inherited audit on a sibling is not "its own"). */
  chapter_campaigns: Record<string, string>;
  prospect_id: string;
}

const BASE_URL = '/api/admin/marketing-ops';

class MarketingOpsService extends AdminApiSingleton {
  private static instance: MarketingOpsService;

  private constructor() {
    super('MarketingOpsService');
  }

  static getInstance(): MarketingOpsService {
    if (!MarketingOpsService.instance) {
      MarketingOpsService.instance = new MarketingOpsService();
    }
    return MarketingOpsService.instance;
  }

  // ─── Campaigns ──────────────────────────────────────────────

  async listCampaigns(filters?: {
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
    intelligenceCampaignKind?: 'discovery' | 'establishment';
    intelligenceFocus?: 'emerging' | 'competitive' | 'gold_standards' | 'bronze_standards';
    intelligencePlatform?: string;
    state?: string;
    // Proving-ground drill-down: business campaigns in this PG's tree.
    provingGroundId?: string;
  }): Promise<{ items: Campaign[]; total: number }> {
    const params = new URLSearchParams();
    if (filters?.stage) params.set('stage', filters.stage);
    if (filters?.scope) params.set('scope', filters.scope);
    if (filters?.campaignCategory) params.set('campaignCategory', filters.campaignCategory);
    if (filters?.category) params.set('category', filters.category);
    if (filters?.city) params.set('city', filters.city);
    if (filters?.assignedTo) params.set('assignedTo', filters.assignedTo);
    if (filters?.tone) params.set('tone', filters.tone);
    if (filters?.retainer) params.set('retainer', filters.retainer);
    if (filters?.attributes && filters.attributes.length > 0) params.set('attributes', filters.attributes.join(','));
    if (filters?.search) params.set('search', filters.search);
    if (filters?.page) params.set('page', String(filters.page));
    if (filters?.limit) params.set('limit', String(filters.limit));
    if (filters?.intelligenceCampaignKind) params.set('intelligence_campaign_kind', filters.intelligenceCampaignKind);
    if (filters?.intelligenceFocus) params.set('intelligence_focus', filters.intelligenceFocus);
    if (filters?.intelligencePlatform) params.set('intelligence_platform', filters.intelligencePlatform);
    if (filters?.state) params.set('state', filters.state);
    if (filters?.provingGroundId) params.set('proving_ground_id', filters.provingGroundId);
    const query = params.toString();
    const url = `${BASE_URL}${query ? `?${query}` : ''}`;

    const result = await this.makeDefaultRequest<any>(url, {}, 'mkt-ops-campaigns-list', this.cacheTTL);
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to fetch campaigns');
    }
    const data = result.data?.data ?? result.data;
    return data?.items ? data : { items: Array.isArray(data) ? data : [], total: data?.length ?? 0 };
  }

  /**
   * Campaigns eligible for the Openers workspace — business campaigns that
   * have a real business_analysis audit (openers resolve an archetype from
   * it). Backend-filtered so the picker never offers a campaign that would
   * fail to resolve.
   */
  async listOpenerEligibleCampaigns(): Promise<{ items: Campaign[]; total: number }> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/openers/eligible-campaigns`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to fetch eligible campaigns');
    }
    const data = result.data?.data ?? result.data;
    return data?.items ? data : { items: Array.isArray(data) ? data : [], total: data?.length ?? 0 };
  }

  async getCampaign(id: string): Promise<CampaignDetail> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${id}`,
      {},
      `mkt-ops-campaign-${id}`,
      this.cacheTTL,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to fetch campaign');
    }
    return result.data?.data ?? result.data;
  }

  /** GET /:campaignId/stage-distribution — proving-ground stage roll-up
   * (PG stage-culture fit §6.2). Read-only aggregation over the PG tree's
   * business campaigns + queue buckets. */
  async getProvingGroundStageDistribution(campaignId: string): Promise<{
    totalInPipeline: number;
    byStage: Record<string, number>;
    stillInQueue: number;
    seededPreGraduation: number;
    dismissed: number;
  }> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/stage-distribution`,
      {},
      `mkt-ops-pg-stage-dist-${campaignId}`,
      0, // no cache — the panel reflects just-run transitions
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to fetch stage distribution');
    }
    return result.data?.data ?? result.data;
  }

  /** POST /:id/gap-log — append a mid-run gap entry (Migration 262, spec §4.5). */
  async appendGapLog(campaignId: string, entry: {
    field: string;
    description: string;
    severity: 'critical' | 'important' | 'minor';
    resolver: 'self' | 'staff' | 'developer';
  }): Promise<{ id: string; entry: any }> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/gap-log`,
      { method: 'POST', body: JSON.stringify(entry) },
      `mkt-ops-gap-log-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to append gap log');
    }
    await this.invalidateCachePattern(`mkt-ops-campaign-${campaignId}`);
    return result.data?.data ?? result.data;
  }

  /** Proving-ground children come embedded on CampaignDetail (GET /:id)
   *  (Migration 262) — this is a thin accessor for call-site clarity. */
  async getCampaignChildren(id: string): Promise<CampaignLineageEntry[]> {
    const campaign = await this.getCampaign(id);
    return campaign.children ?? [];
  }

  async createCampaign(input: CampaignCreateInput): Promise<Campaign> {
    const result = await this.makeDefaultRequest<any>(
      BASE_URL,
      { method: 'POST', body: JSON.stringify(input) },
      'mkt-ops-campaign-create',
      0,
    );
    if (!result.success) {
      const apiErr = typeof result.error === 'object' && result.error ? result.error : null;
      const message = apiErr?.message
        || (typeof result.error === 'string' ? result.error : null)
        || 'Failed to create campaign';
      const err: any = new Error(message);
      if (apiErr) {
        if (apiErr.status) err.status = apiErr.status;
        if (apiErr.code) err.code = apiErr.code;
        if (apiErr.existingCampaignId) err.existingCampaignId = apiErr.existingCampaignId;
      }
      // Older API builds only embed the holder's id in the conflict message
      // text — parse it so callers can still hotlink.
      if (!err.existingCampaignId && apiErr?.code === 'conflict') {
        const m = message.match(/\((?:id|display_id)=([a-z0-9_-]+)\)/i);
        if (m) err.existingCampaignId = m[1];
      }
      throw err;
    }
    await this.invalidateCachePattern('mkt-ops-campaign');
    return result.data?.data ?? result.data;
  }

  /**
   * Derive a business-scope child campaign from a discovered competitor.
   * Seeds business_name + estimated_tier from the payload; inherits category,
   * city, neighborhood, tone, attributes from the parent. Child starts at `seek`.
   * Returns the created child campaign.
   */
  async deriveBusinessCampaign(parentId: string, input: {
    business_name: string;
    rating?: number;
    review_count?: number;
    location?: string;
    detected_signals?: string[];
    assigned_to?: string;
    // NAP handoff (Migration 253 — GAP-E4): discovery audits surface these
    // per discovered business; forward them so the derived campaign is born
    // with the discovery pass's NAP instead of just business_name.
    phone?: string;
    email?: string;
    website?: string;
    gbp_url?: string;
    // Analyst-written public description — rides the campaign snapshot so seed
    // creation uses it as the listing copy instead of composing boilerplate.
    description?: string;
    address?: string;
    address_line1?: string;
    address_line2?: string;
    address_city?: string;
    address_state?: string;
    address_zip?: string;
    address_country?: string;
    // Category identification overrides: when spawning from a category-ID
    // campaign, the identified category/city/state may differ from the parent's.
    category_override?: string;
    city_override?: string;
    state_override?: string;
    // Two-lane triage (GAP-E3 + discovery verdict): the discovery candidate's
    // assessment context — validated server-side; seeds the campaign's
    // discovery_context AND the partial-verdict stub audit.
    discovery_context?: Record<string, any>;
    intelligence_run_id?: string;
  }): Promise<Campaign> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${parentId}/derive-business`,
      { method: 'POST', body: JSON.stringify(input) },
      `mkt-ops-campaign-derive-${parentId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to derive business campaign');
    }
    // Invalidate the parent campaign cache so lineage (children) updates.
    await this.invalidateCachePattern(`mkt-ops-campaign-${parentId}`);
    await this.invalidateCachePattern('mkt-ops-campaigns-list');
    return result.data?.data ?? result.data;
  }

  async updateCampaign(id: string, input: CampaignUpdateInput): Promise<Campaign> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${id}`,
      { method: 'PUT', body: JSON.stringify(input) },
      `mkt-ops-campaign-update-${id}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to update campaign');
    }
    await this.invalidateCachePattern('mkt-ops-campaign');
    return result.data?.data ?? result.data;
  }

  async deleteCampaign(id: string): Promise<void> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${id}`,
      { method: 'DELETE' },
      `mkt-ops-campaign-delete-${id}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to delete campaign');
    }
    await this.invalidateCachePattern('mkt-ops-campaign');
  }

  async transitionStage(id: string, input: StageTransitionInput): Promise<Campaign> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${id}/transition`,
      { method: 'POST', body: JSON.stringify(input) },
      `mkt-ops-campaign-transition-${id}`,
      0,
    );
    if (!result.success) {
      // Surface the checklist_incomplete 409 payload so the UI can show the soft-gate dialog.
      const err = result as any;
      if (err?.error === 'checklist_incomplete' && Array.isArray(err?.incomplete_steps)) {
        const checklistErr: ChecklistIncompleteError & { message: string } = {
          code: 'checklist_incomplete',
          incompleteSteps: err.incomplete_steps,
          message: 'Required checklist steps are incomplete',
        };
        throw checklistErr;
      }
      // Hard gate: preview_built requires a resolvable archetype. Surface the
      // action so the UI can point the operator at the business analysis.
      if (err?.error === 'business_analysis_required') {
        const auditErr: BusinessAnalysisRequiredError = {
          code: 'business_analysis_required',
          message: err.message || 'A business_analysis audit is required before preview_built',
          action: err.action,
        };
        throw auditErr;
      }
      // Hard gate: preview_built requires a decided triage (or a declared
      // playbook lane) — an audit-fallback archetype alone is not enough.
      if (err?.error === 'triage_decision_required') {
        const triageErr: TriageDecisionRequiredError = {
          code: 'triage_decision_required',
          message: err.message || 'Triage must be decided before preview_built',
          action: err.action,
        };
        throw triageErr;
      }
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to transition stage');
    }
    await this.invalidateCachePattern('mkt-ops-campaign');
    return result.data?.data ?? result.data;
  }

  async verifyOperatingStatus(id: string, input: VerifyOperatingStatusInput): Promise<Campaign> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${id}/verify-operating-status`,
      { method: 'POST', body: JSON.stringify(input) },
      `mkt-ops-campaign-verify-status-${id}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to verify operating status');
    }
    await this.invalidateCachePattern('mkt-ops-campaign');
    return result.data?.data ?? result.data;
  }

  async switchRepairTrack(id: string, input: {
    to_track: RepairTrack;
    issue_type?: string;
    reason: string;
  }): Promise<Campaign> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${id}/switch-track`,
      { method: 'POST', body: JSON.stringify(input) },
      `mkt-ops-campaign-switch-track-${id}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to switch repair track');
    }
    await this.invalidateCachePattern('mkt-ops-campaign');
    return result.data?.data ?? result.data;
  }

  // PB-08 / A7 — confirm the operator's build-scope decision (migration 309).
  async confirmWebsiteBuildScope(id: string, input: {
    scope: 'new_build' | 'rebuild' | 'repair' | 'secure_and_refresh';
    reason: string;
    delivery_mode?: WebsiteBuildDeliveryMode;
  }): Promise<Campaign> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${id}/website-gap/confirm-scope`,
      { method: 'POST', body: JSON.stringify(input) },
      `mkt-ops-campaign-website-gap-confirm-${id}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to confirm build scope');
    }
    await this.invalidateCachePattern('mkt-ops-campaign');
    return result.data?.data ?? result.data;
  }

  // PB-08 / A7 — post-decision execution read model (the counterpart of
  // getRepairExecution for the website-gap motion).
  async getWebsiteBuildExecution(campaignId: string): Promise<WebsiteBuildExecutionReadModel> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/website-build-execution`,
      {},
      `mkt-ops-website-build-execution-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to fetch website build execution');
    }
    return result.data?.data ?? result.data;
  }

  // PB-08 / A7 — set the delivery mode on the confirmed build-scope decision.
  async updateWebsiteBuildDeliveryMode(id: string, deliveryMode: WebsiteBuildDeliveryMode): Promise<Campaign> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${id}/website-gap/delivery-mode`,
      { method: 'PATCH', body: JSON.stringify({ delivery_mode: deliveryMode }) },
      `mkt-ops-campaign-website-gap-mode-${id}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to set delivery mode');
    }
    await this.invalidateCachePattern('mkt-ops-campaign');
    return result.data?.data ?? result.data;
  }

  // Review lane (PB-02 / A1) — set the delivery mode for review responses.
  // Same dfy/diy vocabulary as PB-08, different division of labour:
  // DIY = the platform drafts the responses and the OWNER posts them;
  // DFY = the platform posts on the owner's behalf on delegated access.
  async setReviewDeliveryMode(id: string, deliveryMode: WebsiteBuildDeliveryMode): Promise<Campaign> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${id}/review-delivery-mode`,
      { method: 'PATCH', body: JSON.stringify({ delivery_mode: deliveryMode }) },
      `mkt-ops-campaign-review-mode-${id}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to set review delivery mode');
    }
    await this.invalidateCachePattern('mkt-ops-campaign');
    return result.data?.data ?? result.data;
  }

  // Recovery lane (PB-04 / A2) — set the delivery mode for resolution/appeal
  // packages. The platform produces the written case either way; the fork is
  // who FILES it: DIY = the owner submits; DFY = the platform files on
  // delegated access.
  async setRecoveryDeliveryMode(id: string, deliveryMode: WebsiteBuildDeliveryMode): Promise<Campaign> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${id}/recovery-delivery-mode`,
      { method: 'PATCH', body: JSON.stringify({ delivery_mode: deliveryMode }) },
      `mkt-ops-campaign-recovery-mode-${id}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to set recovery delivery mode');
    }
    await this.invalidateCachePattern('mkt-ops-campaign');
    return result.data?.data ?? result.data;
  }

  // ─── Profile Repair Prompts & Triage (§4.5, §4.6) ──────────────────────────
  async runRepairTriage(id: string, templateId?: string, googleMapsGroundTruth?: 'latest' | 'deep'): Promise<{
    executionId: string;
    recommendation: {
      severity_score: number;
      recommended_track: 'standard' | 'escalated';
      issue_type_confirmed: string;
      rationale: string;
      escalation_signals?: string[];
      standard_signals?: string[];
      scope?: {
        summary: string;
        broken_platforms: string[];
        drift_details: string;
        missing_assets: string[];
      };
      viability?: {
        pursuit_recommendation: 'pursue' | 'pursue_with_caveats' | 'low_probability';
        rationale: string;
      };
      pitch?: {
        primary_angle: string;
        opener_hook: string;
        pain_points: string[];
        marketplace_positioning: string;
      };
      risks?: string[];
    } | null;
  }> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${id}/repair-triage`,
      { method: 'POST', body: JSON.stringify({ templateId, google_maps_ground_truth: googleMapsGroundTruth }) },
      `mkt-ops-campaign-repair-triage-${id}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to run profile repair triage');
    }
    await this.invalidateCachePattern('mkt-ops-campaign');
    return result.data?.data ?? result.data;
  }

  async renderRepairTriage(id: string, templateId?: string, googleMapsGroundTruth?: 'latest' | 'deep'): Promise<{
    renderedPrompt: string;
    templateId: string;
    variablesUsed: Record<string, any>;
  }> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${id}/repair-triage/render`,
      { method: 'POST', body: JSON.stringify({ templateId, google_maps_ground_truth: googleMapsGroundTruth }) },
      `mkt-ops-campaign-repair-triage-render-${id}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to render profile repair triage prompt');
    }
    return result.data?.data ?? result.data;
  }

  async importRepairTriage(id: string, rawOutput: string, templateId?: string): Promise<{
    executionId: string;
    passed: boolean;
    errors?: string[];
  }> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${id}/repair-triage/import`,
      { method: 'POST', body: JSON.stringify({ raw_output: rawOutput, templateId }) },
      `mkt-ops-campaign-repair-triage-import-${id}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to import profile repair triage result');
    }
    await this.invalidateCachePattern('mkt-ops-campaign');
    return result.data?.data ?? result.data;
  }

  async runRepairResolution(id: string, intakeId?: string): Promise<{ executionId: string; campaignId: string }> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${id}/repair-resolution`,
      { method: 'POST', body: JSON.stringify({ intakeId }) },
      `mkt-ops-campaign-repair-resolution-${id}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to enqueue repair resolution');
    }
    await this.invalidateCachePattern('mkt-ops-campaign');
    return result.data?.data ?? result.data;
  }

  async renderRepairResolution(id: string): Promise<{
    renderedPrompt: string;
    templateId: string;
    variablesUsed: Record<string, any>;
  }> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${id}/repair-resolution/render`,
      { method: 'POST', body: JSON.stringify({}) },
      `mkt-ops-campaign-repair-resolution-render-${id}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to render repair resolution prompt');
    }
    return result.data?.data ?? result.data;
  }

  async enrichContact(id: string, opts: { force?: boolean } = {}): Promise<EnrichContactResult> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${id}/enrich-contact`,
      { method: 'POST', body: JSON.stringify({ force: opts.force ?? false }) },
      `mkt-ops-campaign-enrich-${id}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to enrich contact from GBP');
    }
    await this.invalidateCachePattern('mkt-ops-campaign');
    return result.data?.data ?? result.data;
  }

  async getContactReadiness(id: string): Promise<ContactReadiness> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${id}/contact-readiness`,
      { method: 'GET' },
      `mkt-ops-campaign-readiness-${id}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to get contact readiness');
    }
    return result.data?.data ?? result.data;
  }

  // ─── Outreach log (Sprint 2) ────────────────────────────────────────────
  async logContact(campaignId: string, input: LogContactInput): Promise<OutreachLogEntry> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/outreach`,
      { method: 'POST', body: JSON.stringify(input) },
      `mkt-ops-campaign-outreach-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to log contact');
    }
    await this.invalidateCachePattern('mkt-ops-campaign');
    return result.data?.data ?? result.data;
  }

  async listOutreach(campaignId: string): Promise<OutreachLogEntry[]> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/outreach`,
      { method: 'GET' },
      `mkt-ops-campaign-outreach-list-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to list outreach log');
    }
    return result.data?.data ?? result.data ?? [];
  }

  /**
   * Dispatch a pending outreach draft (recovery cascade steps + resolution
   * delivery). Email rows send via the platform email service; non-email
   * rows record an operator-confirmed manual send. Optional overrides let
   * the operator edit to/subject/body before dispatch.
   */
  async sendOutreach(
    campaignId: string,
    logId: string,
    opts: { to?: string; subject?: string; body?: string } = {},
  ): Promise<{ success: boolean; attempts: number; error?: string; to?: string }> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/outreach/${logId}/send`,
      { method: 'POST', body: JSON.stringify(opts) },
      `mkt-ops-outreach-send-${logId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to send outreach message');
    }
    await this.invalidateCachePattern('mkt-ops-campaign');
    return result.data?.data ?? result.data;
  }

  async getFreshSnapshot(campaignId: string): Promise<FreshSnapshot> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/fresh-snapshot`,
      { method: 'GET' },
      `mkt-ops-campaign-fresh-snapshot-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to get fresh snapshot');
    }
    return result.data?.data ?? result.data;
  }

  async editOutreach(logId: string, input: Partial<LogContactInput>): Promise<OutreachLogEntry> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/outreach/${logId}`,
      { method: 'PUT', body: JSON.stringify(input) },
      `mkt-ops-outreach-edit-${logId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to edit outreach log');
    }
    await this.invalidateCachePattern('mkt-ops-campaign');
    return result.data?.data ?? result.data;
  }

  async deleteOutreach(logId: string): Promise<void> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/outreach/${logId}`,
      { method: 'DELETE' },
      `mkt-ops-outreach-delete-${logId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to delete outreach log');
    }
    await this.invalidateCachePattern('mkt-ops-campaign');
  }

  async completeFollowUp(logId: string): Promise<OutreachLogEntry> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/outreach/${logId}/complete`,
      { method: 'POST' },
      `mkt-ops-outreach-complete-${logId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to complete follow-up');
    }
    await this.invalidateCachePattern('mkt-ops-campaign');
    return result.data?.data ?? result.data;
  }

  async getFollowUpsDue(opts: { from?: string; to?: string; assignedTo?: string } = {}): Promise<FollowUpsDueResult> {
    const params = new URLSearchParams();
    if (opts.from) params.set('from', opts.from);
    if (opts.to) params.set('to', opts.to);
    if (opts.assignedTo) params.set('assigned_to', opts.assignedTo);
    const qs = params.toString() ? `?${params.toString()}` : '';
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/follow-ups-due${qs}`,
      { method: 'GET' },
      `mkt-ops-follow-ups-due`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to get follow-ups due');
    }
    return result.data?.data ?? result.data;
  }

  /** Unified follow-up worklist — campaign rollups + queue cadence + cascade
   *  announce silence (Four-Act §2.1), bucketed overdue / due today / upcoming. */
  async getFollowUpsWorklist(upcomingDays = 7): Promise<FollowUpWorklistResult> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/follow-ups/worklist?upcoming_days=${upcomingDays}`,
      { method: 'GET' },
      `mkt-ops-follow-ups-worklist`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to get the follow-ups worklist');
    }
    return result.data?.data ?? result.data;
  }

  // ─── Hot-prospect (Sprint 3) ────────────────────────────────────────────
  async setHotProspect(campaignId: string, opts: { isHot: boolean; reason?: string }): Promise<Campaign> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/hot-prospect`,
      { method: 'PUT', body: JSON.stringify({ isHot: opts.isHot, reason: opts.reason }) },
      `mkt-ops-campaign-hot-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to set hot prospect');
    }
    await this.invalidateCachePattern('mkt-ops-campaign');
    return result.data?.data ?? result.data;
  }

  async clearDeprioritized(campaignId: string): Promise<{ is_hot_prospect: boolean; hot_prospect_deprioritized: boolean; auto_followup_count: number }> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/clear-deprioritized`,
      { method: 'POST' },
      `mkt-ops-campaign-clear-deprio-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to clear deprioritization');
    }
    await this.invalidateCachePattern('mkt-ops-campaign');
    return result.data?.data ?? result.data;
  }

  async listHotProspects(filters: { stage?: string; city?: string; state?: string; category?: string } = {}): Promise<HotProspectsResult> {
    const params = new URLSearchParams();
    if (filters.stage) params.set('stage', filters.stage);
    if (filters.city) params.set('city', filters.city);
    if (filters.state) params.set('state', filters.state);
    if (filters.category) params.set('category', filters.category);
    const qs = params.toString() ? `?${params.toString()}` : '';
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/hot-prospects${qs}`,
      { method: 'GET' },
      `mkt-ops-hot-prospects`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to list hot prospects');
    }
    return result.data?.data ?? result.data;
  }

  // ─── Business analysis audit sync (Sprint 4) ────────────────────────────
  async syncAuditToCampaign(campaignId: string, auditId: string): Promise<AuditSyncReport> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/audits/${auditId}/sync`,
      { method: 'POST' },
      `mkt-ops-audit-sync-${auditId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to sync audit to campaign');
    }
    await this.invalidateCachePattern('mkt-ops-campaign');
    return result.data?.data ?? result.data;
  }

  // ─── Sprint 5: Scan-to-Campaign Spawning ────────────────────────────────
  async getSyncReport(executionId: string): Promise<SyncReport | null> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/executions/${executionId}/sync-report`,
      { method: 'GET' },
      `mkt-ops-sync-report-${executionId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to fetch sync report');
    }
    return result.data?.data ?? null;
  }

  async deriveFromScan(parentId: string, business: any): Promise<{ campaign: Campaign; created: boolean }> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${parentId}/derive-from-scan`,
      { method: 'POST', body: JSON.stringify({ business }) },
      `mkt-ops-derive-from-scan-${parentId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to derive campaign from scan');
    }
    await this.invalidateCachePattern('mkt-ops-campaign');
    await this.invalidateCachePattern('mkt-ops-campaigns-list');
    return {
      campaign: result.data?.data ?? result.data,
      created: result.data?.created ?? true,
    };
  }

  async deriveAllUnmatched(parentId: string, executionId: string): Promise<DeriveAllUnmatchedResult> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${parentId}/derive-all-unmatched`,
      { method: 'POST', body: JSON.stringify({ executionId }) },
      `mkt-ops-derive-all-unmatched-${parentId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to derive all unmatched');
    }
    await this.invalidateCachePattern('mkt-ops-campaign');
    await this.invalidateCachePattern('mkt-ops-campaigns-list');
    return result.data?.data ?? result.data;
  }

  async linkTenant(id: string, tenantId: string): Promise<Campaign> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${id}/link-tenant`,
      { method: 'POST', body: JSON.stringify({ tenant_id: tenantId }) },
      `mkt-ops-campaign-link-tenant-${id}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to link tenant');
    }
    await this.invalidateCachePattern('mkt-ops-campaign');
    return result.data?.data ?? result.data;
  }

  async generateDemoStorefront(id: string): Promise<DemoStorefrontResult> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${id}/demo-storefront`,
      {},
      `mkt-ops-campaign-demo-${id}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to generate demo storefront');
    }
    await this.invalidateCachePattern(`mkt-ops-campaign-${id}`);
    return result.data?.data ?? result.data;
  }

  async getConversionStats(): Promise<ConversionStats> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/conversion-stats`,
      {},
      'mkt-ops-conversion-stats',
      this.cacheTTL,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to fetch conversion stats');
    }
    return result.data?.data ?? result.data;
  }

  // ─── Dashboard ──────────────────────────────────────────────

  async getDashboard(): Promise<DashboardStats> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/dashboard`,
      {},
      'mkt-ops-dashboard',
      this.cacheTTL,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to fetch dashboard');
    }
    return result.data?.data ?? result.data;
  }

  // ─── Export ─────────────────────────────────────────────────

  async exportCsv(filters?: {
    stage?: CampaignStage;
    category?: string;
    city?: string;
  }): Promise<string> {
    const params = new URLSearchParams();
    if (filters?.stage) params.set('stage', filters.stage);
    if (filters?.category) params.set('category', filters.category);
    if (filters?.city) params.set('city', filters.city);
    const query = params.toString();
    const url = `${BASE_URL}/export${query ? `?${query}` : ''}`;

    const result = await this.makeDefaultRequest<any>(url, {}, 'mkt-ops-export', 0);
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to export campaigns');
    }
    const data = result.data?.data ?? result.data;
    return typeof data === 'string' ? data : '';
  }

  // ─── Audits ─────────────────────────────────────────────────

  async listAudits(campaignId: string): Promise<Audit[]> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/audits`,
      {},
      `mkt-ops-audits-${campaignId}`,
      this.cacheTTL,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to fetch audits');
    }
    const data = result.data?.data ?? result.data;
    return Array.isArray(data) ? data : [];
  }

  async createAudit(campaignId: string, input: AuditCreateInput): Promise<Audit> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/audits`,
      { method: 'POST', body: JSON.stringify(input) },
      `mkt-ops-audit-create-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to create audit');
    }
    await this.invalidateCachePattern(`mkt-ops-audits-${campaignId}`);
    await this.invalidateCachePattern(`mkt-ops-campaign-${campaignId}`);
    return result.data?.data ?? result.data;
  }

  async updateAudit(id: string, input: Partial<AuditCreateInput>): Promise<Audit> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/audits/${id}`,
      { method: 'PUT', body: JSON.stringify(input) },
      `mkt-ops-audit-update-${id}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to update audit');
    }
    await this.invalidateCachePattern('mkt-ops-audits');
    await this.invalidateCachePattern('mkt-ops-campaign');
    return result.data?.data ?? result.data;
  }

  async deleteAudit(id: string): Promise<void> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/audits/${id}`,
      { method: 'DELETE' },
      `mkt-ops-audit-delete-${id}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to delete audit');
    }
    await this.invalidateCachePattern('mkt-ops-audits');
    await this.invalidateCachePattern('mkt-ops-campaign');
  }

  // ─── Files ──────────────────────────────────────────────────

  async listFiles(campaignId: string): Promise<MarketingFile[]> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/files`,
      {},
      `mkt-ops-files-${campaignId}`,
      this.cacheTTL,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to fetch files');
    }
    const data = result.data?.data ?? result.data;
    return Array.isArray(data) ? data : [];
  }

  async createFile(campaignId: string, input: FileCreateInput): Promise<MarketingFile> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/files`,
      { method: 'POST', body: JSON.stringify(input) },
      `mkt-ops-file-create-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to create file');
    }
    await this.invalidateCachePattern(`mkt-ops-files-${campaignId}`);
    await this.invalidateCachePattern(`mkt-ops-campaign-${campaignId}`);
    return result.data?.data ?? result.data;
  }

  async deleteFile(id: string): Promise<void> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/files/${id}`,
      { method: 'DELETE' },
      `mkt-ops-file-delete-${id}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to delete file');
    }
    await this.invalidateCachePattern('mkt-ops-files');
    await this.invalidateCachePattern('mkt-ops-campaign');
  }

  // ─── Prompt Templates ───────────────────────────────────────

  async listPromptTemplates(filters?: {
    prompt_type?: PromptType;
    scope?: CampaignScope;
    category?: string;
    tone?: string;
    is_active?: boolean;
    intelligence_focus?: IntelligenceFocus;
    intelligence_campaign_kind?: IntelligenceCampaignKind;
    include_null_focus_kind?: boolean;
  }): Promise<PromptTemplate[]> {
    const params = new URLSearchParams();
    if (filters?.prompt_type) params.set('prompt_type', filters.prompt_type);
    if (filters?.scope) params.set('scope', filters.scope);
    if (filters?.category) params.set('category', filters.category);
    if (filters?.tone) params.set('tone', filters.tone);
    if (filters?.is_active !== undefined) params.set('is_active', String(filters.is_active));
    if (filters?.intelligence_focus) params.set('intelligence_focus', filters.intelligence_focus);
    if (filters?.intelligence_campaign_kind) params.set('intelligence_campaign_kind', filters.intelligence_campaign_kind);
    if (filters?.include_null_focus_kind) params.set('include_null_focus_kind', 'true');
    const query = params.toString();
    const url = `${BASE_URL}/prompts/templates${query ? `?${query}` : ''}`;

    const result = await this.makeDefaultRequest<any>(url, {}, 'mkt-ops-prompt-templates', this.cacheTTL);
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to fetch prompt templates');
    }
    const data = result.data?.data ?? result.data;
    return Array.isArray(data) ? data : [];
  }

  async createPromptTemplate(input: PromptTemplateCreateInput): Promise<PromptTemplate> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/prompts/templates`,
      { method: 'POST', body: JSON.stringify(input) },
      'mkt-ops-prompt-template-create',
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to create prompt template');
    }
    await this.invalidateCachePattern('mkt-ops-prompt-templates');
    return result.data?.data ?? result.data;
  }

  async updatePromptTemplate(id: string, input: Partial<PromptTemplateCreateInput>): Promise<PromptTemplate> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/prompts/templates/${id}`,
      { method: 'PUT', body: JSON.stringify(input) },
      `mkt-ops-prompt-template-update-${id}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to update prompt template');
    }
    await this.invalidateCachePattern('mkt-ops-prompt-templates');
    return result.data?.data ?? result.data;
  }

  async deletePromptTemplate(id: string): Promise<void> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/prompts/templates/${id}`,
      { method: 'DELETE' },
      `mkt-ops-prompt-template-delete-${id}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to delete prompt template');
    }
    await this.invalidateCachePattern('mkt-ops-prompt-templates');
  }

  async clonePromptTemplate(id: string, name?: string): Promise<PromptTemplate> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/prompts/templates/${id}/clone`,
      { method: 'POST', body: JSON.stringify({ name }) },
      `mkt-ops-prompt-template-clone-${id}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to clone prompt template');
    }
    await this.invalidateCachePattern('mkt-ops-prompt-templates');
    return result.data?.data ?? result.data;
  }

  async renderPrompt(templateId: string, campaignId: string, variables?: Record<string, string>): Promise<string> {
    const params = new URLSearchParams();
    params.set('campaignId', campaignId);
    if (variables && Object.keys(variables).length > 0) {
      params.set('variables', JSON.stringify(variables));
    }
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/prompts/templates/${templateId}/render?${params.toString()}`,
      {},
      `mkt-ops-prompt-render-${templateId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to render prompt');
    }
    const data = result.data?.data ?? result.data;
    return data?.rendered_prompt ?? '';
  }

  // ─── Prompt Executions ──────────────────────────────────────

  async listExecutions(filters?: {
    campaignId?: string;
    templateId?: string;
    status?: string;
    limit?: number;
    offset?: number;
  }): Promise<PromptExecution[]> {
    const params = new URLSearchParams();
    if (filters?.campaignId) params.set('campaign_id', filters.campaignId);
    if (filters?.templateId) params.set('template_id', filters.templateId);
    if (filters?.status) params.set('status', filters.status);
    if (filters?.limit != null) params.set('limit', String(filters.limit));
    if (filters?.offset != null) params.set('offset', String(filters.offset));
    const query = params.toString();
    const url = `${BASE_URL}/prompts/executions${query ? `?${query}` : ''}`;

    const result = await this.makeDefaultRequest<any>(url, {}, 'mkt-ops-executions', this.cacheTTL);
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to fetch executions');
    }
    const data = result.data?.data ?? result.data;
    return Array.isArray(data) ? data : [];
  }

  async getExecution(id: string): Promise<PromptExecution> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/prompts/executions/${id}`,
      {},
      `mkt-ops-execution-${id}`,
      this.cacheTTL,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to fetch execution');
    }
    return result.data?.data ?? result.data;
  }

  async createExecution(input: ExecutionCreateInput): Promise<PromptExecution> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/prompts/executions`,
      { method: 'POST', body: JSON.stringify(input) },
      'mkt-ops-execution-create',
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to create execution');
    }
    await this.invalidateCachePattern('mkt-ops-executions');
    return result.data?.data ?? result.data;
  }

  async createExternalExecution(input: ExternalExecutionCreateInput): Promise<ExternalExecutionResult> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/prompts/executions/external`,
      { method: 'POST', body: JSON.stringify(input) },
      'mkt-ops-execution-external',
      0,
    );
    if (!result.success) {
      const msg = typeof result.error === 'string'
        ? result.error
        : (result.error?.message ?? 'Failed to import external result');
      throw new Error(msg);
    }
    await this.invalidateCachePattern('mkt-ops-executions');
    await this.invalidateCachePattern(`mkt-ops-audits-${input.campaign_id}`);
    await this.invalidateCachePattern(`mkt-ops-campaign-${input.campaign_id}`);
    return result.data?.data ?? result.data;
  }

  async batchExecution(input: BatchExecutionInput): Promise<{ campaignId: string; success: boolean; error?: string }[]> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/prompts/executions/batch`,
      { method: 'POST', body: JSON.stringify(input) },
      'mkt-ops-execution-batch',
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to batch execute');
    }
    await this.invalidateCachePattern('mkt-ops-executions');
    const data = result.data?.data ?? result.data;
    return Array.isArray(data) ? data : [];
  }

  async updateExecution(id: string, input: ExecutionUpdateInput): Promise<PromptExecution> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/prompts/executions/${id}`,
      { method: 'PUT', body: JSON.stringify(input) },
      `mkt-ops-execution-update-${id}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to update execution');
    }
    await this.invalidateCachePattern('mkt-ops-executions');
    await this.invalidateCachePattern(`mkt-ops-execution-${id}`);
    return result.data?.data ?? result.data;
  }

  // ─── Filter Flags ───────────────────────────────────────────

  async listFilterFlags(filters?: {
    execution_id?: string;
    status?: FilterFlagStatus;
  }): Promise<FilterFlag[]> {
    const params = new URLSearchParams();
    if (filters?.execution_id) params.set('execution_id', filters.execution_id);
    if (filters?.status) params.set('status', filters.status);
    const query = params.toString();
    const url = `${BASE_URL}/prompts/filter-flags${query ? `?${query}` : ''}`;

    const result = await this.makeDefaultRequest<any>(url, {}, 'mkt-ops-filter-flags', this.cacheTTL);
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to fetch filter flags');
    }
    const data = result.data?.data ?? result.data;
    return Array.isArray(data) ? data : [];
  }

  async updateFilterFlag(id: string, input: FilterFlagUpdateInput): Promise<FilterFlag> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/prompts/filter-flags/${id}`,
      { method: 'PUT', body: JSON.stringify(input) },
      `mkt-ops-filter-flag-update-${id}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to update filter flag');
    }
    await this.invalidateCachePattern('mkt-ops-filter-flags');
    return result.data?.data ?? result.data;
  }

  // ─── Favorites (migration 435) ──────────────────────────────

  async listFavorites(): Promise<MktFavorite[]> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/favorites`,
      {},
      'mkt-ops-favorites',
      this.cacheTTL,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to fetch favorites');
    }
    const data = result.data?.data ?? result.data;
    return Array.isArray(data) ? data : [];
  }

  async getFavorite(entityType: FavoriteEntityType, entityId: string): Promise<FavoriteDetail> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/favorites/${entityType}/${entityId}`,
      {},
      `mkt-ops-favorite-${entityType}-${entityId}`,
      this.cacheTTL,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to fetch favorite');
    }
    return result.data?.data ?? result.data;
  }

  async addFavorite(entityType: FavoriteEntityType, entityId: string): Promise<MktFavorite> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/favorites`,
      { method: 'POST', body: JSON.stringify({ entity_type: entityType, entity_id: entityId }) },
      'mkt-ops-favorites',
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to add favorite');
    }
    // 'mkt-ops-favorite' prefix covers both the list key ('mkt-ops-favorites')
    // and the per-entity detail keys ('mkt-ops-favorite-<type>-<id>').
    await this.invalidateCachePattern('mkt-ops-favorite');
    return result.data?.data ?? result.data;
  }

  async removeFavorite(entityType: FavoriteEntityType, entityId: string): Promise<void> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/favorites/${entityType}/${entityId}`,
      { method: 'DELETE' },
      'mkt-ops-favorites',
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to remove favorite');
    }
    await this.invalidateCachePattern('mkt-ops-favorite');
  }

  // ─── Scorecards ─────────────────────────────────────────────

  async listScorecards(filters?: {
    user_id?: string;
    start_date?: string;
    end_date?: string;
    scope?: CampaignScope;
    stage?: string;
  }): Promise<Scorecard[]> {
    const params = new URLSearchParams();
    if (filters?.user_id) params.set('user_id', filters.user_id);
    if (filters?.start_date) params.set('start_date', filters.start_date);
    if (filters?.end_date) params.set('end_date', filters.end_date);
    if (filters?.scope) params.set('scope', filters.scope);
    if (filters?.stage) params.set('stage', filters.stage);
    const query = params.toString();
    const url = `${BASE_URL}/scorecards${query ? `?${query}` : ''}`;

    const result = await this.makeDefaultRequest<any>(url, {}, 'mkt-ops-scorecards', this.cacheTTL);
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to fetch scorecards');
    }
    const data = result.data?.data ?? result.data;
    return Array.isArray(data) ? data : [];
  }

  async upsertScorecard(input: ScorecardUpsertInput): Promise<Scorecard> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/scorecards`,
      { method: 'POST', body: JSON.stringify(input) },
      'mkt-ops-scorecard-upsert',
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to save scorecard');
    }
    await this.invalidateCachePattern('mkt-ops-scorecards');
    return result.data?.data ?? result.data;
  }

  async updateScorecard(id: string, input: ScorecardUpdateInput): Promise<Scorecard> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/scorecards/${id}`,
      { method: 'PUT', body: JSON.stringify(input) },
      `mkt-ops-scorecard-update-${id}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to update scorecard');
    }
    await this.invalidateCachePattern('mkt-ops-scorecards');
    return result.data?.data ?? result.data;
  }

  async deleteScorecard(id: string): Promise<void> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/scorecards/${id}`,
      { method: 'DELETE' },
      `mkt-ops-scorecard-delete-${id}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to delete scorecard');
    }
    await this.invalidateCachePattern('mkt-ops-scorecards');
  }

  /** Derived module-wide activity for a day (YYYY-MM-DD). Read-only. */
  async getDailyDigest(date?: string): Promise<DailyDigest> {
    const url = `${BASE_URL}/scorecards/daily-summary${date ? `?date=${encodeURIComponent(date)}` : ''}`;
    const result = await this.makeDefaultRequest<any>(url, {}, 'mkt-ops-daily-digest', 0);
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to fetch daily digest');
    }
    return result.data?.data ?? result.data;
  }

  // ─── Deliverable Templates ──────────────────────────────────

  async listDeliverableTemplates(filters?: {
    deliverable_type?: DeliverableType;
    category?: string;
    is_active?: boolean;
  }): Promise<DeliverableTemplate[]> {
    const params = new URLSearchParams();
    if (filters?.deliverable_type) params.set('deliverable_type', filters.deliverable_type);
    if (filters?.category) params.set('category', filters.category);
    if (filters?.is_active !== undefined) params.set('is_active', String(filters.is_active));
    const query = params.toString();
    const url = `${BASE_URL}/deliverable-templates${query ? `?${query}` : ''}`;

    const result = await this.makeDefaultRequest<any>(url, {}, 'mkt-ops-deliverable-templates', this.cacheTTL);
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to fetch deliverable templates');
    }
    const data = result.data?.data ?? result.data;
    return Array.isArray(data) ? data : [];
  }

  async createDeliverableTemplate(input: DeliverableTemplateCreateInput): Promise<DeliverableTemplate> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/deliverable-templates`,
      { method: 'POST', body: JSON.stringify(input) },
      'mkt-ops-deliverable-template-create',
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to create deliverable template');
    }
    await this.invalidateCachePattern('mkt-ops-deliverable-templates');
    return result.data?.data ?? result.data;
  }

  async updateDeliverableTemplate(id: string, input: Partial<DeliverableTemplateCreateInput>): Promise<DeliverableTemplate> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/deliverable-templates/${id}`,
      { method: 'PUT', body: JSON.stringify(input) },
      `mkt-ops-deliverable-template-update-${id}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to update deliverable template');
    }
    await this.invalidateCachePattern('mkt-ops-deliverable-templates');
    return result.data?.data ?? result.data;
  }

  async deleteDeliverableTemplate(id: string): Promise<void> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/deliverable-templates/${id}`,
      { method: 'DELETE' },
      `mkt-ops-deliverable-template-delete-${id}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to delete deliverable template');
    }
    await this.invalidateCachePattern('mkt-ops-deliverable-templates');
  }

  // ─── Deliverables ───────────────────────────────────────────

  async listDeliverables(campaignId: string, filters?: {
    status?: DeliverableStatus;
    deliverable_type?: DeliverableType;
  }): Promise<Deliverable[]> {
    const params = new URLSearchParams();
    if (filters?.status) params.set('status', filters.status);
    if (filters?.deliverable_type) params.set('deliverable_type', filters.deliverable_type);
    const query = params.toString();
    const url = `${BASE_URL}/${campaignId}/deliverables${query ? `?${query}` : ''}`;

    const result = await this.makeDefaultRequest<any>(url, {}, `mkt-ops-deliverables-${campaignId}`, this.cacheTTL);
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to fetch deliverables');
    }
    const data = result.data?.data ?? result.data;
    return Array.isArray(data) ? data : [];
  }

  async createDeliverable(campaignId: string, input: DeliverableCreateInput): Promise<Deliverable> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/deliverables`,
      { method: 'POST', body: JSON.stringify(input) },
      `mkt-ops-deliverable-create-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to create deliverable');
    }
    await this.invalidateCachePattern(`mkt-ops-deliverables-${campaignId}`);
    await this.invalidateCachePattern(`mkt-ops-campaign-${campaignId}`);
    return result.data?.data ?? result.data;
  }

  async updateDeliverable(id: string, input: DeliverableUpdateInput): Promise<Deliverable> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/deliverables/${id}`,
      { method: 'PUT', body: JSON.stringify(input) },
      `mkt-ops-deliverable-update-${id}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to update deliverable');
    }
    await this.invalidateCachePattern('mkt-ops-deliverables');
    return result.data?.data ?? result.data;
  }

  async deleteDeliverable(id: string): Promise<void> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/deliverables/${id}`,
      { method: 'DELETE' },
      `mkt-ops-deliverable-delete-${id}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to delete deliverable');
    }
    await this.invalidateCachePattern('mkt-ops-deliverables');
  }

  async generateDeliverable(campaignId: string, input: {
    templateId?: string;
    executionId?: string;
    deliverableType: DeliverableType;
    isPreview: boolean;
    content?: string;
  }): Promise<Deliverable> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/deliverables/generate`,
      {
        method: 'POST',
        body: JSON.stringify({
          template_id: input.templateId,
          execution_id: input.executionId,
          deliverable_type: input.deliverableType,
          is_preview: input.isPreview,
          content: input.content,
        }),
      },
      `mkt-ops-deliverable-generate-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to generate deliverable');
    }
    await this.invalidateCachePattern(`mkt-ops-deliverables-${campaignId}`);
    await this.invalidateCachePattern(`mkt-ops-campaign-${campaignId}`);
    return result.data?.data ?? result.data;
  }

  getDeliverableDownloadUrl(deliverableId: string): string {
    return `${BASE_URL}/deliverables/${deliverableId}/download`;
  }

  // ─── Profile Repair Fulfillment (W2/W7) ───────────────────────────────

  async getRepairExecution(campaignId: string): Promise<RepairExecutionReadModel> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/repair-execution`,
      {},
      `mkt-ops-repair-execution-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to fetch repair execution');
    }
    return result.data?.data ?? result.data;
  }

  async patchRepairFulfillment(campaignId: string, patch: {
    tier?: 'standard' | 'plus' | 'premium';
    mode?: 'diy' | 'dfy';
    platforms?: string[];
    sla_hours?: number;
  }): Promise<{ repair_fulfillment: RepairFulfillment; access_intake?: { intakeId: string; shortUrl: string; url: string } | null }> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/repair-fulfillment`,
      { method: 'PATCH', body: JSON.stringify(patch) },
      `mkt-ops-repair-fulfillment-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to update repair fulfillment');
    }
    await this.invalidateCachePattern(`mkt-ops-campaign-${campaignId}`);
    return result.data?.data ?? result.data;
  }

  async updateRepairPlatformStatus(campaignId: string, platform: string, patch: {
    status: string;
    note?: string;
  }): Promise<{ platform: string; entry: RepairPlatformStatusEntry }> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/repair-fulfillment/platforms/${encodeURIComponent(platform)}`,
      { method: 'PATCH', body: JSON.stringify(patch) },
      `mkt-ops-repair-platform-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to update platform status');
    }
    await this.invalidateCachePattern(`mkt-ops-campaign-${campaignId}`);
    return result.data?.data ?? result.data;
  }

  async escalateRepairPlatform(campaignId: string, platform: string, input: {
    issue_type: string;
    notes?: string;
  }): Promise<{ sibling: Campaign; platform_status: RepairPlatformStatusEntry }> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/repair-fulfillment/platforms/${encodeURIComponent(platform)}/escalate`,
      { method: 'POST', body: JSON.stringify(input) },
      `mkt-ops-repair-escalate-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to escalate platform');
    }
    await this.invalidateCachePattern(`mkt-ops-campaign-${campaignId}`);
    return result.data?.data ?? result.data;
  }

  async getSeedLinkSuggestions(campaignId: string): Promise<SeedLinkSuggestion[]> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/seed-link-suggestions`,
      {},
      `mkt-ops-seed-suggestions-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to fetch seed-link suggestions');
    }
    const data = result.data?.data ?? result.data;
    return Array.isArray(data) ? data : [];
  }

  async sendDeliverable(deliverableId: string, sentMethod: string): Promise<Deliverable> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/deliverables/${deliverableId}/send`,
      { method: 'POST', body: JSON.stringify({ sent_method: sentMethod }) },
      `mkt-ops-deliverable-send-${deliverableId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to mark deliverable as sent');
    }
    await this.invalidateCachePattern('mkt-ops-deliverables');
    return result.data?.data ?? result.data;
  }

  // ─── Branding ───────────────────────────────────────────────

  async listBrandingConfigs(): Promise<BrandingConfig[]> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/branding`,
      {},
      'mkt-ops-branding',
      this.cacheTTL,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to fetch branding configs');
    }
    const data = result.data?.data ?? result.data;
    return Array.isArray(data) ? data : [];
  }

  async getActiveBrandingConfig(): Promise<BrandingConfig | null> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/branding/active`,
      {},
      'mkt-ops-branding-active',
      this.cacheTTL,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to fetch active branding config');
    }
    return result.data?.data ?? null;
  }

  async createBrandingConfig(input: BrandingCreateInput): Promise<BrandingConfig> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/branding`,
      { method: 'POST', body: JSON.stringify(input) },
      'mkt-ops-branding-create',
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to create branding config');
    }
    await this.invalidateCachePattern('mkt-ops-branding');
    return result.data?.data ?? result.data;
  }

  async updateBrandingConfig(id: string, input: Partial<BrandingCreateInput>): Promise<BrandingConfig> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/branding/${id}`,
      { method: 'PUT', body: JSON.stringify(input) },
      `mkt-ops-branding-update-${id}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to update branding config');
    }
    await this.invalidateCachePattern('mkt-ops-branding');
    return result.data?.data ?? result.data;
  }

  async deleteBrandingConfig(id: string): Promise<void> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/branding/${id}`,
      { method: 'DELETE' },
      `mkt-ops-branding-delete-${id}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to delete branding config');
    }
    await this.invalidateCachePattern('mkt-ops-branding');
  }

  // ====================
  // PRICING & REVENUE (Payment Collection Sprint)
  // ====================

  async updatePricing(id: string, input: {
    packagePriceCents?: number;
    subscriptionTierId?: string;
    couponCode?: string;
    serviceCategory?: string;
  }): Promise<Campaign> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${id}/pricing`,
      { method: 'PUT', body: JSON.stringify(input) },
      `mkt-ops-campaign-pricing-${id}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to update pricing');
    }
    await this.invalidateCachePattern(`mkt-ops-campaign-${id}`);
    return result.data?.data ?? result.data;
  }

  async getCampaignRevenue(id: string): Promise<MarketingRevenue[]> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${id}/revenue`,
      {},
      `mkt-ops-campaign-revenue-${id}`,
      this.cacheTTL,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to fetch revenue');
    }
    const data = result.data?.data ?? result.data;
    return Array.isArray(data) ? data : [];
  }

  async getServiceCategories(): Promise<ServiceCategory[]> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/pricing/service-categories`,
      {},
      'mkt-ops-service-categories',
      this.cacheTTL,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to fetch service categories');
    }
    return result.data?.data ?? [];
  }

  /**
   * Fetch the canonical list of tone values from the category-tone presets
   * table. These are always available in every Tone dropdown (campaign form,
   * campaign list filter, prompt library filter, prompt modal) — even when
   * no existing record uses them yet.
   *
   * Returns the distinct, sorted list of `tone` strings.
   */
  async listTonePresets(): Promise<string[]> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/category-tone-presets`,
      {},
      'mkt-ops-category-tone-presets',
      this.cacheTTL,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to fetch tone presets');
    }
    const rows: any[] = result.data?.data ?? [];
    const set = new Set<string>();
    for (const r of rows) {
      const t = typeof r === 'string' ? r : r?.tone;
      if (t && typeof t === 'string') set.add(t.trim());
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }

  async createServiceCategory(value: string, label: string): Promise<ServiceCategory> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/pricing/service-categories`,
      {
        method: 'POST',
        body: JSON.stringify({ value, label }),
      },
      undefined,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to create service category');
    }
    return result.data?.data;
  }

  // ====================
  // PUBLIC PAYMENT (no auth — ptoken gated)
  // Moved to MarketingPayPublicService (extends PublicApiSingleton) —
  // raw fetch is forbidden per deploy-service-extending-base-singleton.
  // ====================

  // ─── Review Response Pipeline (Sprint 4) ─────────────────────────────────
  async listReviewPipelines(campaignId: string): Promise<ReviewResponsePipeline[]> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${encodeURIComponent(campaignId)}/review-response/pipelines`,
      { method: 'GET' },
      `mkt-ops-review-pipelines-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to list review pipelines');
    }
    return result.data?.data ?? result.data ?? [];
  }

  async getReviewPipeline(pipelineId: string): Promise<ReviewResponsePipeline> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/review-response/pipelines/${pipelineId}`,
      { method: 'GET' },
      `mkt-ops-review-pipeline-${pipelineId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to get review pipeline');
    }
    return result.data?.data ?? result.data;
  }

  async createReviewPipeline(input: { campaignId: string; platform: string }): Promise<ReviewResponsePipeline> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${encodeURIComponent(input.campaignId)}/review-response/pipelines`,
      { method: 'POST', body: JSON.stringify({ platform: input.platform }) },
      `mkt-ops-review-pipeline-create-${input.campaignId}-${input.platform}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to create review pipeline');
    }
    await this.invalidateCachePattern('mkt-ops-review-pipeline');
    return result.data?.data ?? result.data;
  }

  async updateReviewMetrics(pipelineId: string, input: Partial<ReviewResponsePipeline>): Promise<ReviewResponsePipeline> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/review-response/pipelines/${pipelineId}/metrics`,
      { method: 'PUT', body: JSON.stringify(input) },
      `mkt-ops-review-pipeline-metrics-${pipelineId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to update review metrics');
    }
    await this.invalidateCachePattern('mkt-ops-review-pipeline');
    return result.data?.data ?? result.data;
  }

  async checkReviewGate(pipelineId: string): Promise<ReviewGateResult> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/review-response/pipelines/${pipelineId}/gate`,
      { method: 'GET' },
      `mkt-ops-review-gate-${pipelineId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to check review gate');
    }
    return result.data?.data ?? result.data;
  }

  async advanceReviewStage(pipelineId: string, force = false): Promise<ReviewResponsePipeline> {
    const forceQuery = force ? '?force=true' : '';
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/review-response/pipelines/${pipelineId}/advance${forceQuery}`,
      { method: 'POST' },
      `mkt-ops-review-advance-${pipelineId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to advance review stage');
    }
    await this.invalidateCachePattern('mkt-ops-review-pipeline');
    return result.data?.data ?? result.data;
  }

  async logReviewResponse(pipelineId: string, input: LogReviewResponseInput): Promise<ReviewResponseLogEntry> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/review-response/pipelines/${pipelineId}/log`,
      { method: 'POST', body: JSON.stringify(input) },
      `mkt-ops-review-log-${pipelineId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to log review response');
    }
    await this.invalidateCachePattern('mkt-ops-review-pipeline');
    return result.data?.data ?? result.data;
  }

  async listReviewLog(pipelineId: string): Promise<ReviewResponseLogEntry[]> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/review-response/pipelines/${pipelineId}/log`,
      { method: 'GET' },
      `mkt-ops-review-log-list-${pipelineId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to list review log');
    }
    return result.data?.data ?? result.data ?? [];
  }

  async markCustomerReply(logId: string): Promise<ReviewResponseLogEntry> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/review-response/log/${logId}/customer-reply`,
      { method: 'POST' },
      `mkt-ops-review-reply-${logId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to mark customer reply');
    }
    await this.invalidateCachePattern('mkt-ops-review-pipeline');
    return result.data?.data ?? result.data;
  }

  async closeReviewThread(logId: string): Promise<ReviewResponseLogEntry> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/review-response/log/${logId}/close`,
      { method: 'POST' },
      `mkt-ops-review-close-${logId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to close review thread');
    }
    await this.invalidateCachePattern('mkt-ops-review-pipeline');
    return result.data?.data ?? result.data;
  }

  async scheduleReviewFollowUp(pipelineId: string, input: { scheduledFor: string; notes?: string }): Promise<ReviewResponseLogEntry> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/review-response/pipelines/${pipelineId}/schedule-follow-up`,
      { method: 'POST', body: JSON.stringify({ scheduled_for: input.scheduledFor, notes: input.notes }) },
      `mkt-ops-review-schedule-${pipelineId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to schedule review follow-up');
    }
    await this.invalidateCachePattern('mkt-ops-review-pipeline');
    return result.data?.data ?? result.data;
  }

  async updateScheduledFollowUp(logId: string, input: { scheduledFor?: string; notes?: string }): Promise<ReviewResponseLogEntry> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/review-response/log/${logId}`,
      { method: 'PUT', body: JSON.stringify({ scheduled_for: input.scheduledFor, notes: input.notes }) },
      `mkt-ops-review-update-fu-${logId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to update scheduled follow-up');
    }
    await this.invalidateCachePattern('mkt-ops-review-pipeline');
    return result.data?.data ?? result.data;
  }

  async completeScheduledFollowUp(logId: string, responseText?: string, outcome?: FollowUpOutcome): Promise<ReviewResponseLogEntry> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/review-response/log/${logId}/complete`,
      { method: 'POST', body: JSON.stringify({ response_text: responseText, outcome }) },
      `mkt-ops-review-complete-fu-${logId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to complete scheduled follow-up');
    }
    await this.invalidateCachePattern('mkt-ops-review-pipeline');
    return result.data?.data ?? result.data;
  }

  async skipScheduledFollowUp(logId: string, reason?: string, outcome?: FollowUpOutcome): Promise<ReviewResponseLogEntry> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/review-response/log/${logId}/skip`,
      { method: 'POST', body: JSON.stringify({ reason, outcome }) },
      `mkt-ops-review-skip-fu-${logId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to skip scheduled follow-up');
    }
    await this.invalidateCachePattern('mkt-ops-review-pipeline');
    return result.data?.data ?? result.data;
  }

  async getReviewFollowUpsDue(): Promise<ReviewFollowUpsDueResult> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/review-response/follow-ups-due`,
      { method: 'GET' },
      `mkt-ops-review-follow-ups-due`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to get review follow-ups due');
    }
    return result.data?.data ?? result.data;
  }

  // ─── Outreach Openers ──────────────────────────────────────────────────
  async resolveOpener(
    campaignId: string,
    closeVariant?: CloseVariant,
    operatorName?: string,
  ): Promise<OpenerResolution> {
    const params = new URLSearchParams();
    params.set('campaignId', campaignId);
    if (closeVariant) params.set('close_variant', closeVariant);
    if (operatorName && operatorName.trim()) params.set('operator_name', operatorName.trim());
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/openers/resolve?${params.toString()}`,
      { method: 'GET' },
      `mkt-ops-opener-resolve-${campaignId}-${closeVariant ?? 'default'}-${operatorName ?? ''}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to resolve opener');
    }
    return result.data?.data ?? result.data;
  }

  async executeOpener(
    campaignId: string,
    closeVariant?: CloseVariant,
    operatorName?: string,
  ): Promise<OpenerResult> {
    const body: Record<string, any> = { campaign_id: campaignId };
    if (closeVariant) body.close_variant = closeVariant;
    if (operatorName && operatorName.trim()) body.operator_name = operatorName.trim();
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/openers/execute`,
      { method: 'POST', body: JSON.stringify(body) },
      `mkt-ops-opener-execute-${campaignId}-${closeVariant ?? 'default'}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to execute opener');
    }
    return result.data?.data ?? result.data;
  }

  async importOpener(
    campaignId: string,
    openerText: string,
    closeVariant?: CloseVariant,
    operatorName?: string,
    hookAngle?: string | null,
  ): Promise<OpenerResult> {
    const body: Record<string, any> = { campaign_id: campaignId, opener_text: openerText };
    if (closeVariant) body.close_variant = closeVariant;
    if (operatorName && operatorName.trim()) body.operator_name = operatorName.trim();
    if (hookAngle) body.hook_angle = hookAngle;
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/openers/import`,
      { method: 'POST', body: JSON.stringify(body) },
      `mkt-ops-opener-import-${campaignId}-${closeVariant ?? 'default'}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to import opener');
    }
    return result.data?.data ?? result.data;
  }

  // Path 3: Create opener from AI briefing hook (triage or per-issue seek).
  // Upserts in place — one opener per campaign. Invalidates campaign + openers cache.
  async createOpenerFromBriefing(input: {
    campaign_id: string;
    opener_text: string;
    primary_angle?: string;
    operator_name?: string;
    source_briefing: 'triage' | 'issue_audit' | 'business_audit' | 'website_audit';
    execution_id?: string;
  }): Promise<OpenerResult> {
    const body: Record<string, any> = {
      campaign_id: input.campaign_id,
      opener_text: input.opener_text,
      source_briefing: input.source_briefing,
    };
    if (input.primary_angle) body.primary_angle = input.primary_angle;
    if (input.operator_name && input.operator_name.trim()) body.operator_name = input.operator_name.trim();
    if (input.execution_id) body.execution_id = input.execution_id;
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/openers/from-briefing`,
      { method: 'POST', body: JSON.stringify(body) },
      `mkt-ops-opener-from-briefing-${input.campaign_id}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to create opener from briefing');
    }
    await this.invalidateCachePattern('mkt-ops-campaign');
    await this.invalidateCachePattern('mkt-ops-openers');
    return result.data?.data ?? result.data;
  }

  async listOpeners(campaignId?: string): Promise<OutreachOpener[]> {
    const url = campaignId
      ? `${BASE_URL}/openers?campaignId=${encodeURIComponent(campaignId)}`
      : `${BASE_URL}/openers`;
    const result = await this.makeDefaultRequest<any>(
      url,
      { method: 'GET' },
      `mkt-ops-openers-${campaignId ?? 'all'}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to list openers');
    }
    return result.data?.data ?? result.data ?? [];
  }

  // ─── Split-Test Analytics ──────────────────────────────────────────────
  async getSplitTestStats(): Promise<SplitTestStats> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/openers/split-tests`,
      { method: 'GET' },
      `mkt-ops-split-tests`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to load split-test stats');
    }
    return result.data?.data ?? result.data;
  }

  // ─── Outreach Follow-Ups ───────────────────────────────────────────────
  async resolveFollowUp(
    campaignId: string,
    closeVariant?: CloseVariant,
    operatorName?: string,
  ): Promise<FollowUpResolution> {
    const params = new URLSearchParams();
    params.set('campaignId', campaignId);
    if (closeVariant) params.set('close_variant', closeVariant);
    if (operatorName && operatorName.trim()) params.set('operator_name', operatorName.trim());
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/follow-ups/resolve?${params.toString()}`,
      { method: 'GET' },
      `mkt-ops-followup-resolve-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to resolve follow-up');
    }
    return result.data?.data ?? result.data;
  }

  async executeFollowUp(
    campaignId: string,
    closeVariant?: CloseVariant,
    operatorName?: string,
  ): Promise<FollowUpResult> {
    const body: Record<string, any> = { campaign_id: campaignId };
    if (closeVariant) body.close_variant = closeVariant;
    if (operatorName && operatorName.trim()) body.operator_name = operatorName.trim();
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/follow-ups/execute`,
      { method: 'POST', body: JSON.stringify(body) },
      `mkt-ops-followup-execute-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to execute follow-up');
    }
    return result.data?.data ?? result.data;
  }

  async importFollowUp(
    campaignId: string,
    followUpText: string,
    closeVariant?: CloseVariant,
    followUpType?: FollowUpType,
    operatorName?: string,
  ): Promise<FollowUpResult> {
    const body: Record<string, any> = { campaign_id: campaignId, followup_text: followUpText };
    if (closeVariant) body.close_variant = closeVariant;
    if (followUpType) body.followup_type = followUpType;
    if (operatorName && operatorName.trim()) body.operator_name = operatorName.trim();
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/follow-ups/import`,
      { method: 'POST', body: JSON.stringify(body) },
      `mkt-ops-followup-import-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to import follow-up');
    }
    return result.data?.data ?? result.data;
  }

  async listFollowUps(campaignId?: string): Promise<OutreachFollowUp[]> {
    const url = campaignId
      ? `${BASE_URL}/follow-ups?campaignId=${encodeURIComponent(campaignId)}`
      : `${BASE_URL}/follow-ups`;
    const result = await this.makeDefaultRequest<any>(
      url,
      { method: 'GET' },
      `mkt-ops-followups-${campaignId ?? 'all'}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to list follow-ups');
    }
    return result.data?.data ?? result.data ?? [];
  }

  // ─── Outreach Pitch — Headers ──────────────────────────────────────────
  async resolveHeader(campaignId: string): Promise<HeaderResolution> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/openers/headers/resolve?campaignId=${encodeURIComponent(campaignId)}`,
      { method: 'GET' },
      `mkt-ops-header-resolve-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to resolve header');
    }
    return result.data?.data ?? result.data;
  }

  async executeHeader(campaignId: string): Promise<HeaderResult> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/openers/headers/execute`,
      { method: 'POST', body: JSON.stringify({ campaign_id: campaignId }) },
      `mkt-ops-header-execute-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to execute header');
    }
    return result.data?.data ?? result.data;
  }

  async importHeader(campaignId: string, headerText: string): Promise<HeaderResult> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/openers/headers/import`,
      { method: 'POST', body: JSON.stringify({ campaign_id: campaignId, header_text: headerText }) },
      `mkt-ops-header-import-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to import header');
    }
    return result.data?.data ?? result.data;
  }

  async listHeaders(campaignId?: string): Promise<OutreachHeader[]> {
    const url = campaignId
      ? `${BASE_URL}/openers/headers?campaignId=${encodeURIComponent(campaignId)}`
      : `${BASE_URL}/openers/headers`;
    const result = await this.makeDefaultRequest<any>(
      url,
      { method: 'GET' },
      `mkt-ops-headers-${campaignId ?? 'all'}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to list headers');
    }
    return result.data?.data ?? result.data ?? [];
  }

  // ─── Outreach Pitch — Closers ──────────────────────────────────────────
  async resolveCloser(campaignId: string): Promise<CloserResolution> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/openers/closers/resolve?campaignId=${encodeURIComponent(campaignId)}`,
      { method: 'GET' },
      `mkt-ops-closer-resolve-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to resolve closer');
    }
    return result.data?.data ?? result.data;
  }

  async executeCloser(campaignId: string): Promise<CloserResult> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/openers/closers/execute`,
      { method: 'POST', body: JSON.stringify({ campaign_id: campaignId }) },
      `mkt-ops-closer-execute-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to execute closer');
    }
    return result.data?.data ?? result.data;
  }

  async importCloser(campaignId: string, closerText: string): Promise<CloserResult> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/openers/closers/import`,
      { method: 'POST', body: JSON.stringify({ campaign_id: campaignId, closer_text: closerText }) },
      `mkt-ops-closer-import-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to import closer');
    }
    return result.data?.data ?? result.data;
  }

  async listClosers(campaignId?: string): Promise<OutreachCloser[]> {
    const url = campaignId
      ? `${BASE_URL}/openers/closers?campaignId=${encodeURIComponent(campaignId)}`
      : `${BASE_URL}/openers/closers`;
    const result = await this.makeDefaultRequest<any>(
      url,
      { method: 'GET' },
      `mkt-ops-closers-${campaignId ?? 'all'}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to list closers');
    }
    return result.data?.data ?? result.data ?? [];
  }

  // ─── Outreach Pitch — Contacts (optional footer, no AI) ────────────────
  async listContacts(campaignId?: string): Promise<OutreachContact[]> {
    const url = campaignId
      ? `${BASE_URL}/openers/contacts?campaignId=${encodeURIComponent(campaignId)}`
      : `${BASE_URL}/openers/contacts`;
    const result = await this.makeDefaultRequest<any>(
      url,
      { method: 'GET' },
      `mkt-ops-contacts-${campaignId ?? 'all'}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to list contacts');
    }
    return result.data?.data ?? result.data ?? [];
  }

  async createContact(
    campaignId: string,
    contactText: string,
    label?: string,
  ): Promise<OutreachContact> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/openers/contacts`,
      { method: 'POST', body: JSON.stringify({ campaign_id: campaignId, contact_text: contactText, label }) },
      `mkt-ops-contact-create-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to create contact');
    }
    return result.data?.data ?? result.data;
  }

  async updateContact(
    id: string,
    input: { contactText?: string; label?: string },
  ): Promise<OutreachContact> {
    const body: any = {};
    if (input.contactText !== undefined) body.contact_text = input.contactText;
    if (input.label !== undefined) body.label = input.label;
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/openers/contacts/${encodeURIComponent(id)}`,
      { method: 'PUT', body: JSON.stringify(body) },
      `mkt-ops-contact-update-${id}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to update contact');
    }
    return result.data?.data ?? result.data;
  }

  async deleteContact(id: string): Promise<void> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/openers/contacts/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      `mkt-ops-contact-delete-${id}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to delete contact');
    }
  }

  // ─── Outreach Pitch — Review Response Drafts (no persistence) ──────────
  async generateReviewResponse(
    campaignId: string,
    reviewText: string,
  ): Promise<ReviewResponseDraft> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/openers/review-responses/generate`,
      { method: 'POST', body: JSON.stringify({ campaign_id: campaignId, review_text: reviewText }) },
      `mkt-ops-review-response-generate-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to generate review response');
    }
    return result.data?.data ?? result.data;
  }

  async importReviewResponse(
    campaignId: string,
    reviewText: string,
    responseText: string,
  ): Promise<ReviewResponseDraft> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/openers/review-responses/import`,
      { method: 'POST', body: JSON.stringify({ campaign_id: campaignId, review_text: reviewText, response_text: responseText }) },
      `mkt-ops-review-response-import-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to import review response');
    }
    return result.data?.data ?? result.data;
  }

  // ─── Outreach Pitch — Preview-Slot Drafts (archetype-aware) ────────────
  // Generalizes generateReviewResponse to archetype-aware preview slots.
  // The frontend calls this when the campaign archetype is anything other
  // than A1/A2/A5 (review-response). Returns the same ReviewResponseDraft
  // shape so the slot wiring in PitchConstructionPanel is unchanged.
  async generatePreviewSlot(
    campaignId: string,
    evidenceText: string,
    archetype: string,
    slotLabel?: string,
  ): Promise<ReviewResponseDraft> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/openers/preview-slots/generate`,
      {
        method: 'POST',
        body: JSON.stringify({
          campaign_id: campaignId,
          evidence_text: evidenceText,
          archetype,
          slot_label: slotLabel,
        }),
      },
      `mkt-ops-preview-slot-generate-${campaignId}-${archetype}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to generate preview-slot fix');
    }
    return result.data?.data ?? result.data;
  }

  // ─── Outreach Pitch — Assembly ─────────────────────────────────────────
  async assemblePitch(input: AssemblePitchInput): Promise<PitchResult> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/openers/pitches`,
      {
        method: 'POST',
        body: JSON.stringify({
          campaign_id: input.campaignId,
          opener_id: input.openerId,
          header_id: input.headerId ?? null,
          closer_id: input.closerId ?? null,
          contact_id: input.contactId ?? null,
          review_pairs: input.reviewPairs,
        }),
      },
      `mkt-ops-pitch-assemble-${input.campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to assemble pitch');
    }
    return result.data?.data ?? result.data;
  }

  async listPitches(campaignId?: string): Promise<OutreachPitch[]> {
    const url = campaignId
      ? `${BASE_URL}/openers/pitches?campaignId=${encodeURIComponent(campaignId)}`
      : `${BASE_URL}/openers/pitches`;
    const result = await this.makeDefaultRequest<any>(
      url,
      { method: 'GET' },
      `mkt-ops-pitches-${campaignId ?? 'all'}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to list pitches');
    }
    return result.data?.data ?? result.data ?? [];
  }

  async getPitch(id: string): Promise<OutreachPitch> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/openers/pitches/${encodeURIComponent(id)}`,
      { method: 'GET' },
      `mkt-ops-pitch-${id}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to get pitch');
    }
    return result.data?.data ?? result.data;
  }

  // Footprint before/after diff — structured platform/profile/focus pairs
  // from a persisted pitch. Used for completed-work reporting on A5/A3
  // campaigns. Returns only the structured pairs (free-text-only pairs
  // are omitted by the backend).
  async getFootprintDiff(pitchId: string): Promise<FootprintDiff> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/openers/pitches/${encodeURIComponent(pitchId)}/footprint-diff`,
      { method: 'GET' },
      `mkt-ops-pitch-footprint-${pitchId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to get footprint diff');
    }
    return result.data?.data ?? result.data;
  }

  // Outreach problems — the verbatim problem → solution pairs the analyst
  // emitted on the campaign's triage briefing (the "AI Triage Briefing"
  // panel) and its per-platform audits. Feeds the Pitch Construction
  // "Sync from briefing" hand-off into the 3 preview slots.
  async getCampaignOutreachProblems(campaignId: string): Promise<OutreachProblem[]> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${encodeURIComponent(campaignId)}/outreach-problems`,
      { method: 'GET' },
      `mkt-ops-outreach-problems-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to load outreach problems');
    }
    return (result.data?.data ?? result.data ?? []) as OutreachProblem[];
  }

  /** Resolve a verification gate on the campaign's persisted engagement
   *  brief — writes status (+optional note) into audit_data. */
  async resolveBriefGate(
    campaignId: string,
    gateIndex: number,
    status: 'pending' | 'answered' | 'skipped' | 'needs_reconfirmation',
    resolutionNote?: string,
  ): Promise<void> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${encodeURIComponent(campaignId)}/engagement-brief/gates/${gateIndex}/resolve`,
      { method: 'POST', body: JSON.stringify({ status, resolution_note: resolutionNote }) },
      `mkt-ops-brief-gate-${campaignId}-${gateIndex}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to resolve gate');
    }
  }

  // ─── Deliverable Construction ──────────────────────────────────────────

  // Deliverable Source Material (spec: marketing_ops_deliverable_source_material_spec.md)
  async getEligibleDeliverableTypes(campaignId: string): Promise<{
    types: DeliverableType[];
    signals: string[];
    source: 'model_emitted' | 'derived' | 'fallback';
    playbook_code?: string | null;
    archetype?: string | null;
    gated_types?: { type: string; owner_playbook: string; owner_campaign_id: string | null }[];
  }> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/deliverable/${campaignId}/eligible-types`,
      { method: 'GET' },
      `mkt-ops-eligible-types-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to resolve eligible deliverable types');
    }
    return result.data?.data ?? result.data;
  }

  async getDeliverableSourceMaterial(campaignId: string): Promise<any | null> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/deliverable/${campaignId}/source-material`,
      { method: 'GET' },
      `mkt-ops-source-material-${campaignId}`,
      0,
    );
    if (!result.success) return null;
    return result.data?.data ?? result.data ?? null;
  }

  async generateDeliverableSourceMaterial(campaignId: string): Promise<{ executionId: string; sourceMaterial: any | null }> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/deliverable/${campaignId}/source-material/generate`,
      { method: 'POST' },
      `mkt-ops-source-material-generate-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to generate source material');
    }
    await this.invalidateCachePattern(`mkt-ops-source-material-${campaignId}`);
    return result.data?.data ?? result.data;
  }

  // External lane: render the source-material prompt with server-assembled
  // variables for copy/paste into an external LLM. snapshotHash is echoed
  // back to importDeliverableSourceMaterial for generate-lane idempotency.
  async renderDeliverableSourceMaterialPrompt(campaignId: string): Promise<{ renderedPrompt: string; snapshotHash: string }> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/deliverable/${campaignId}/source-material/render`,
      { method: 'GET' },
      `mkt-ops-source-material-render-${campaignId}`,
      0,
    );
    if (!result.success) {
      const msg = typeof result.error === 'string'
        ? result.error
        : (result.error?.message ?? 'Failed to render source material prompt');
      throw new Error(msg);
    }
    return result.data?.data ?? result.data;
  }

  // External lane: import an external LLM's validated JSON output.
  async importDeliverableSourceMaterial(
    campaignId: string,
    rawOutput: string,
    snapshotHash?: string,
  ): Promise<{ executionId: string; sourceMaterial: any | null }> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/deliverable/${campaignId}/source-material/import`,
      { method: 'POST', body: JSON.stringify({ raw_output: rawOutput, source: 'external', snapshot_hash: snapshotHash }) },
      `mkt-ops-source-material-import-${campaignId}`,
      0,
    );
    if (!result.success) {
      const msg = typeof result.error === 'string'
        ? result.error
        : (result.error?.message ?? 'Failed to import source material');
      throw new Error(msg);
    }
    await this.invalidateCachePattern(`mkt-ops-source-material-${campaignId}`);
    await this.invalidateCachePattern('mkt-ops-executions');
    return result.data?.data ?? result.data;
  }

  async ingestReviewIntake(campaignId: string, rawReviews: string): Promise<{ executionId: string; intake: any | null }> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/deliverable/${campaignId}/review-intake`,
      { method: 'POST', body: JSON.stringify({ raw_reviews: rawReviews }) },
      `mkt-ops-review-intake-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to ingest review intake');
    }
    await this.invalidateCachePattern(`mkt-ops-source-material-${campaignId}`);
    return result.data?.data ?? result.data;
  }

  // ─── Curated Public Reviews (CURATED_PUBLIC_REVIEWS_PROJECTION_SPEC) ────

  async listReviewCandidates(campaignId: string): Promise<{
    candidates: ReviewCandidate[];
    linkedSeed: { seedId: string; tenantId: string; slug: string | null; publicUrl: string | null; status: string; isPublished: boolean } | null;
    persistedCount: number;
  }> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/campaigns/${campaignId}/review-candidates`,
      { method: 'GET' },
      `mkt-ops-review-candidates-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to fetch review candidates');
    }
    return result.data?.data ?? result.data;
  }

  async listCuratedReviews(campaignId: string): Promise<CuratedReviewRow[]> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/campaigns/${campaignId}/curated-reviews`,
      { method: 'GET' },
      `mkt-ops-curated-reviews-${campaignId}`,
      0,
    );
    if (!result.success) return [];
    const data = result.data?.data ?? result.data;
    return Array.isArray(data) ? data : [];
  }

  async persistCuratedReviews(campaignId: string, input: {
    seedId?: string;
    tenantId?: string;
    surfaces?: Array<'place' | 'directory' | 'storefront'>;
    reviews: Array<{
      platform: string;
      authorName?: string | null;
      rating?: number | null;
      reviewText: string;
      reviewDate?: string | null;
      reviewDateLabel?: string | null;
      ownerResponse?: string | null;
      sourceKind: 'review_intake' | 'audit_payload' | 'analyst_entry';
      sourceUrl?: string | null;
      sourceExecutionId?: string | null;
      sourceAuditId?: string | null;
      accessedAt?: string | null;
      displayOrder?: number;
    }>;
  }): Promise<{ inserted: number; skipped: number; tenantId: string; seedId: string | null; publicUrl: string | null }> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/campaigns/${campaignId}/curated-reviews`,
      { method: 'POST', body: JSON.stringify(input) },
      `mkt-ops-curated-reviews-${campaignId}`,
      0,
    );
    if (!result.success) {
      const msg = typeof result.error === 'string'
        ? result.error
        : (result.error?.message ?? 'Failed to persist curated reviews');
      throw new Error(msg);
    }
    return result.data?.data ?? result.data;
  }

  /**
   * Server-assembled render of mpt-curated-review-selection — the AI
   * curation lane. Candidate JSON is embedded by the API so the same
   * evidence feeds both the internal run (POST /prompts/executions with
   * variables_used={candidate_reviews}) and the external copy-paste lane
   * (POST /prompts/executions/external). Both persist on completion.
   */
  async renderCuratedSelectionPrompt(campaignId: string): Promise<{
    rendered_prompt: string;
    template_id: string;
    candidate_reviews: string;
    candidate_count: number;
  }> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/campaigns/${campaignId}/curated-reviews/render-prompt`,
      { method: 'GET' },
      `mkt-ops-curated-render-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to render selection prompt');
    }
    return result.data?.data ?? result.data;
  }

  // Owner Report (Business Visibility Report — prospect-scoped composite,
  // spec docs/LocalBiz/WEBSITE_GAP_OWNER_REPORT_SPEC.md §5.3). The operator
  // route assembles the report over the campaign's sibling set; the web
  // panel chooses which chapters sign into the link.

  async getProspectReport(campaignId: string, opts: {
    chapters?: string[];
    tier?: 'free' | 'full';
    includePagePlan?: boolean;
  } = {}): Promise<ProspectReportPreview | null> {
    const params = new URLSearchParams();
    if (opts.chapters?.length) params.set('chapters', opts.chapters.join(','));
    if (opts.tier) params.set('tier', opts.tier);
    if (opts.includePagePlan) params.set('includePagePlan', 'true');
    const qs = params.toString();
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/campaigns/${campaignId}/prospect-report${qs ? `?${qs}` : ''}`,
      { method: 'GET' },
      `mkt-ops-prospect-report-${campaignId}-${qs}`,
      0,
    );
    if (!result.success) return null;
    return result.data?.data ?? result.data ?? null;
  }

  async getProspectReportShare(campaignId: string, opts: {
    chapters?: string[];
    tier?: 'free' | 'full';
    channel: ProspectReportChannel;
    includePagePlan?: boolean;
    /** Operator preview mint — flagged row; scan attribution goes to the
     *  prospect_report_preview surface and tenant ready-detection skips it. */
    preview?: boolean;
  }): Promise<ProspectReportShare> {
    const params = new URLSearchParams();
    if (opts.chapters?.length) params.set('chapters', opts.chapters.join(','));
    if (opts.tier) params.set('tier', opts.tier);
    if (opts.includePagePlan) params.set('includePagePlan', 'true');
    if (opts.preview) params.set('preview', 'true');
    params.set('channel', opts.channel);
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/campaigns/${campaignId}/prospect-report/share?${params.toString()}`,
      { method: 'GET' },
      `mkt-ops-prospect-report-share-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to create share link');
    }
    return result.data?.data ?? result.data;
  }

  // Owner Voice
  async getOwnerVoiceProfile(campaignId: string): Promise<OwnerVoiceProfile | null> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/deliverable/voice/${campaignId}`,
      { method: 'GET' },
      `mkt-ops-voice-${campaignId}`,
      0,
    );
    if (!result.success) return null;
    return result.data?.data ?? result.data ?? null;
  }

  async inferOwnerVoice(campaignId: string): Promise<VoiceInferenceResult> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/deliverable/voice/${campaignId}/infer`,
      { method: 'POST' },
      `mkt-ops-voice-infer-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to infer owner voice');
    }
    await this.invalidateCachePattern('mkt-ops-voice');
    return result.data?.data ?? result.data;
  }

  async upsertOwnerVoice(campaignId: string, input: OwnerVoiceInput): Promise<OwnerVoiceProfile> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/deliverable/voice/${campaignId}`,
      { method: 'POST', body: JSON.stringify(input) },
      `mkt-ops-voice-upsert-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to save owner voice profile');
    }
    await this.invalidateCachePattern('mkt-ops-voice');
    return result.data?.data ?? result.data;
  }

  /**
   * External lane — render the voice-inference prompt with the same
   * server-assembled variables /infer uses, for copy/paste into an
   * external LLM.
   */
  async renderVoiceInferencePrompt(campaignId: string): Promise<string> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/deliverable/voice/${campaignId}/render-prompt`,
      { method: 'GET' },
      `mkt-ops-voice-render-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to render voice inference prompt');
    }
    const data = result.data?.data ?? result.data;
    return data?.rendered_prompt ?? '';
  }

  /**
   * External lane — apply the latest completed mpt-owner-voice-inference
   * execution (imported via createExternalExecution) to the profile.
   */
  async applyVoiceExecution(campaignId: string): Promise<VoiceInferenceResult> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/deliverable/voice/${campaignId}/apply-execution`,
      { method: 'POST' },
      `mkt-ops-voice-apply-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to apply voice inference result');
    }
    await this.invalidateCachePattern('mkt-ops-voice');
    return result.data?.data ?? result.data;
  }

  // Review Slots
  async listReviewSlots(campaignId: string): Promise<ReviewSlot[]> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/deliverable/${campaignId}/slots`,
      { method: 'GET' },
      `mkt-ops-slots-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to list review slots');
    }
    return result.data?.data ?? result.data ?? [];
  }

  async ingestReviews(campaignId: string): Promise<{ ingested: number; slots: ReviewSlot[] }> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/deliverable/${campaignId}/slots/ingest`,
      { method: 'POST' },
      `mkt-ops-slots-ingest-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to ingest reviews');
    }
    await this.invalidateCachePattern('mkt-ops-slots');
    return result.data?.data ?? result.data;
  }

  async generateAllResponses(campaignId: string): Promise<{ generated: number; errors: string[] }> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/deliverable/${campaignId}/slots/generate`,
      { method: 'POST' },
      `mkt-ops-slots-generate-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to generate responses');
    }
    await this.invalidateCachePattern('mkt-ops-slots');
    return result.data?.data ?? result.data;
  }

  async regenerateSlot(slotId: string): Promise<ReviewSlot> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/deliverable/slots/${slotId}/regenerate`,
      { method: 'POST' },
      `mkt-ops-slot-regen-${slotId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to regenerate slot');
    }
    await this.invalidateCachePattern('mkt-ops-slots');
    return result.data?.data ?? result.data;
  }

  /**
   * External lane — render this slot's response-draft prompt for an
   * external LLM; the external answer writes back via updateSlotResponse.
   */
  async renderSlotPrompt(slotId: string): Promise<string> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/deliverable/slots/${slotId}/render-prompt`,
      { method: 'GET' },
      `mkt-ops-slot-render-${slotId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to render slot prompt');
    }
    const data = result.data?.data ?? result.data;
    return data?.rendered_prompt ?? '';
  }

  async updateSlotResponse(slotId: string, responseText: string): Promise<ReviewSlot> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/deliverable/slots/${slotId}`,
      { method: 'PUT', body: JSON.stringify({ response_text: responseText }) },
      `mkt-ops-slot-edit-${slotId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to update slot');
    }
    await this.invalidateCachePattern('mkt-ops-slots');
    return result.data?.data ?? result.data;
  }

  async approveSlot(slotId: string): Promise<ReviewSlot> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/deliverable/slots/${slotId}/approve`,
      { method: 'POST' },
      `mkt-ops-slot-approve-${slotId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to approve slot');
    }
    await this.invalidateCachePattern('mkt-ops-slots');
    return result.data?.data ?? result.data;
  }

  async skipSlot(slotId: string): Promise<ReviewSlot> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/deliverable/slots/${slotId}/skip`,
      { method: 'POST' },
      `mkt-ops-slot-skip-${slotId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to skip slot');
    }
    await this.invalidateCachePattern('mkt-ops-slots');
    return result.data?.data ?? result.data;
  }

  // Deliverable Sections
  async listDeliverableSections(campaignId: string): Promise<DeliverableSection[]> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/deliverable/${campaignId}/sections`,
      { method: 'GET' },
      `mkt-ops-sections-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to list sections');
    }
    return result.data?.data ?? result.data ?? [];
  }

  async generateAllSections(campaignId: string): Promise<{ generated: string[]; errors: string[] }> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/deliverable/${campaignId}/sections/generate`,
      { method: 'POST' },
      `mkt-ops-sections-gen-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to generate sections');
    }
    await this.invalidateCachePattern('mkt-ops-sections');
    return result.data?.data ?? result.data;
  }

  /**
   * External lane — render a section's prompt for an external LLM; the
   * external answer writes back via updateSection.
   */
  async renderSectionPrompt(campaignId: string, sectionType: string): Promise<string> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/deliverable/${campaignId}/sections/${sectionType}/render-prompt`,
      { method: 'GET' },
      `mkt-ops-section-render-${campaignId}-${sectionType}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to render section prompt');
    }
    const data = result.data?.data ?? result.data;
    return data?.rendered_prompt ?? '';
  }

  async updateSection(sectionId: string, content: string): Promise<DeliverableSection> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/deliverable/sections/${sectionId}`,
      { method: 'PUT', body: JSON.stringify({ content }) },
      `mkt-ops-section-edit-${sectionId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to update section');
    }
    await this.invalidateCachePattern('mkt-ops-sections');
    return result.data?.data ?? result.data;
  }

  async approveSection(sectionId: string): Promise<DeliverableSection> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/deliverable/sections/${sectionId}/approve`,
      { method: 'POST' },
      `mkt-ops-section-approve-${sectionId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to approve section');
    }
    await this.invalidateCachePattern('mkt-ops-sections');
    return result.data?.data ?? result.data;
  }

  async skipSection(sectionId: string): Promise<DeliverableSection> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/deliverable/sections/${sectionId}/skip`,
      { method: 'POST' },
      `mkt-ops-section-skip-${sectionId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to skip section');
    }
    await this.invalidateCachePattern('mkt-ops-sections');
    return result.data?.data ?? result.data;
  }

  // Render
  async getRenderStatus(campaignId: string): Promise<AssemblyStatus> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/deliverable/${campaignId}/render/status`,
      { method: 'GET' },
      `mkt-ops-render-status-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to get render status');
    }
    return result.data?.data ?? result.data;
  }

  async renderDeliverable(campaignId: string): Promise<RenderResult> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/deliverable/${campaignId}/render`,
      { method: 'POST' },
      `mkt-ops-render-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to render deliverable');
    }
    await this.invalidateCachePattern('mkt-ops-render');
    return result.data?.data ?? result.data;
  }

  // ─── Cascade methods ───────────────────────────────────────────

  async enableCascade(campaignId: string, config?: any): Promise<any> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/cascade/enable`,
      { method: 'POST', body: JSON.stringify({ cascade_config: config }) },
      undefined,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : result.error?.message || 'Failed to enable cascade');
    }
    return result.data?.data ?? result.data;
  }

  async disableCascade(campaignId: string): Promise<any> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/cascade/disable`,
      { method: 'POST' },
      undefined,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : result.error?.message || 'Failed to disable cascade');
    }
    return result.data?.data ?? result.data;
  }

  async getCascadeStatus(campaignId: string): Promise<CascadeStatus> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/cascade/status`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : result.error?.message || 'Failed to get cascade status');
    }
    return result.data?.data ?? result.data;
  }

  // ─── Signal registry + triage methods (Sprint 3.5) ──────────────────

  async listSignals(): Promise<SignalRegistryEntry[]> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/signals`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : result.error?.message || 'Failed to list signals');
    }
    return result.data?.data ?? result.data;
  }

  // ─── Signal capture inventory (migration 384) ─────────────────────

  async listSignalCaptures(filters?: {
    signal_code?: string;
    family?: string;
    status?: string;
    acted?: 'acted' | 'unacted';
    action_category?: string;
    business_prospect_id?: string;
    campaign_id?: string;
    context_quality?: string;
    limit?: number;
    offset?: number;
  }): Promise<{ rows: SignalCaptureRow[]; total: number }> {
    const params = new URLSearchParams();
    if (filters?.signal_code) params.set('signal_code', filters.signal_code);
    if (filters?.family) params.set('family', filters.family);
    if (filters?.status) params.set('status', filters.status);
    if (filters?.acted) params.set('acted', filters.acted);
    if (filters?.action_category) params.set('action_category', filters.action_category);
    if (filters?.business_prospect_id) params.set('business_prospect_id', filters.business_prospect_id);
    if (filters?.campaign_id) params.set('campaign_id', filters.campaign_id);
    if (filters?.context_quality) params.set('context_quality', filters.context_quality);
    if (filters?.limit) params.set('limit', String(filters.limit));
    if (filters?.offset) params.set('offset', String(filters.offset));
    const query = params.toString();
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/signal-captures${query ? `?${query}` : ''}`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : result.error?.message || 'Failed to list signal captures');
    }
    return { rows: result.data?.data ?? [], total: result.data?.total ?? 0 };
  }

  async recordSignalCaptureAction(
    id: string,
    input: { acted: boolean; action_category?: string | null; action_note?: string | null },
  ): Promise<SignalCaptureRow> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/signal-captures/${id}`,
      { method: 'PATCH', body: JSON.stringify(input) },
      undefined,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : result.error?.message || 'Failed to record signal action');
    }
    return result.data?.data ?? result.data;
  }

  // ─── Host classification registry (migration 385) ─────────────────────

  async listHostRegistry(): Promise<HostRegistryRow[]> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/host-registry`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : result.error?.message || 'Failed to list host registry');
    }
    return result.data?.data ?? result.data;
  }

  async registerHost(input: {
    host: string;
    host_class: 'builder_subdomain' | 'social_platform';
    notes?: string | null;
    first_seen_campaign_id?: string | null;
  }): Promise<HostRegistryRow> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/host-registry`,
      { method: 'POST', body: JSON.stringify(input) },
      undefined,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : result.error?.message || 'Failed to register host');
    }
    return result.data?.data ?? result.data;
  }

  async setHostRegistryActive(id: string, active: boolean): Promise<HostRegistryRow> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/host-registry/${id}`,
      { method: 'PATCH', body: JSON.stringify({ active }) },
      undefined,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : result.error?.message || 'Failed to update host registry entry');
    }
    return result.data?.data ?? result.data;
  }

  async getTriage(campaignId: string): Promise<TriageResult | null> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/triage`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) {
      if (result.status === 404 || (typeof result.error === 'object' && result.error?.status === 404)) return null;
      throw new Error(typeof result.error === 'string' ? result.error : result.error?.message || 'Failed to get triage');
    }
    return result.data?.data ?? result.data;
  }

  async evaluateTriage(
    campaignId: string,
    input: {
      bbb?: { bbb_grade?: string; unanswered_bbb_complaints?: number };
      operator_added_signals?: string[];
      operator_removed_signals?: string[];
    },
  ): Promise<TriageResult> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/triage/evaluate`,
      { method: 'POST', body: JSON.stringify(input) },
      undefined,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : result.error?.message || 'Failed to evaluate triage');
    }
    return result.data?.data ?? result.data;
  }

  async acceptTriage(campaignId: string): Promise<TriageResult> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/triage/accept`,
      { method: 'POST' },
      undefined,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : result.error?.message || 'Failed to accept triage');
    }
    return result.data?.data ?? result.data;
  }

  async overrideTriage(campaignId: string, playbookCode: string, reason?: string): Promise<TriageResult> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/triage/override`,
      { method: 'POST', body: JSON.stringify({ playbook_code: playbookCode, reason }) },
      undefined,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : result.error?.message || 'Failed to override triage');
    }
    return result.data?.data ?? result.data;
  }

  // ─── Multi-archetype: triage alternatives + siblings + cycling (Sprint 1/3) ──

  async getTriageAlternatives(campaignId: string): Promise<any> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/triage/alternatives`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) {
      if (result.status === 404 || (typeof result.error === 'object' && result.error?.status === 404)) return null;
      throw new Error(typeof result.error === 'string' ? result.error : result.error?.message || 'Failed to get triage alternatives');
    }
    return result.data?.data ?? result.data;
  }

  async createSiblingCampaign(campaignId: string, input: {
    archetype: string;
    playbookCode?: string;
    campaignCategory?: string;
    repairTrack?: string;
    repairIssueType?: string;
    assignedTo?: string;
    notes?: string;
  }): Promise<any> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/siblings`,
      {
        method: 'POST',
        body: JSON.stringify({
          archetype: input.archetype,
          playbook_code: input.playbookCode,
          campaign_category: input.campaignCategory,
          repair_track: input.repairTrack,
          repair_issue_type: input.repairIssueType,
          assigned_to: input.assignedTo,
          notes: input.notes,
        }),
      },
      undefined,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : result.error?.message || 'Failed to create sibling campaign');
    }
    return result.data?.data ?? result.data;
  }

  async listSiblings(campaignId: string): Promise<any[]> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/siblings`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : result.error?.message || 'Failed to list siblings');
    }
    return result.data?.data ?? result.data ?? [];
  }

  async cycleToNextEngagement(campaignId: string, input?: {
    resetToStage?: string;
    notes?: string;
  }): Promise<any> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/cycle`,
      { method: 'POST', body: JSON.stringify(input ?? {}) },
      undefined,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : result.error?.message || 'Failed to cycle to next engagement');
    }
    return result.data?.data ?? result.data;
  }

  // ─── Project plan (spec §13 — computed-on-read, internal view) ─────────
  //
  // The plan belongs to the prospect group, not one campaign — fetch it
  // with the prospect id (or a campaign id for null-prospect singletons).
  // Every sibling's detail page mounts the same cockpit on `#plan`.

  async getProjectPlan(prospectIdOrCampaignId: string, campaignId?: string): Promise<ProjectPhasePlanResponse> {
    const qs = campaignId ? `?campaignId=${encodeURIComponent(campaignId)}` : '';
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/prospects/${encodeURIComponent(prospectIdOrCampaignId)}/project-plan${qs}`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : result.error?.message || 'Failed to get project plan');
    }
    return result.data?.data ?? result.data;
  }

  /** GET /campaigns/:id/cascade — the Project Plan `#execution` surface. */
  async getCampaignCascade(campaignId: string): Promise<CampaignCascadeResponse> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/campaigns/${encodeURIComponent(campaignId)}/cascade`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) {
      throw new Error(
        typeof result.error === 'string'
          ? result.error
          : result.error?.message || 'Failed to get the campaign cascade',
      );
    }
    return result.data?.data ?? result.data;
  }

  /** GET /campaigns/cascade-batch?campaignIds=… — PG VAST campaign-linked seeds. */
  async getCampaignCascadeBatch(
    campaignIds: string[],
  ): Promise<Record<string, CampaignCascadeResponse>> {
    const ids = [...new Set(campaignIds.filter(Boolean))];
    if (ids.length === 0) return {};
    const params = new URLSearchParams({ campaignIds: ids.join(',') });
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/campaigns/cascade-batch?${params.toString()}`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return {};
    const data = result.data?.data ?? result.data;
    return (data?.cascades ?? data ?? {}) as Record<string, CampaignCascadeResponse>;
  }

  /**
   * operator override for which business_analysis audit feeds the project
   * plan's signal resolution (migration 333). Plan-scoped only.
   */
  async setControllingAudit(
    prospectIdOrCampaignId: string,
    auditId: string | null,
    campaignId?: string,
  ): Promise<{ controlling_audit_id: string | null }> {
    const qs = campaignId ? `?campaignId=${encodeURIComponent(campaignId)}` : '';
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/prospects/${encodeURIComponent(prospectIdOrCampaignId)}/controlling-audit${qs}`,
      { method: 'PUT', body: JSON.stringify({ auditId }) },
      undefined,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : result.error?.message || 'Failed to set controlling audit');
    }
    // Pinned audit rows are embedded in every sibling's cached campaign
    // detail (inherited audits) — drop the whole campaign cache prefix.
    await this.invalidateCachePattern('mkt-ops-campaign');
    await this.invalidateCachePattern('mkt-ops-audits');
    return result.data?.data ?? result.data;
  }

  // ─── Playbook catalog CRUD (Sprint 4) ────────────────────────────────

  async listPlaybooks(filters?: { category?: string; isActive?: boolean }): Promise<PlaybookCatalogEntry[]> {
    const params = new URLSearchParams();
    if (filters?.category) params.set('category', filters.category);
    if (filters?.isActive !== undefined) params.set('is_active', String(filters.isActive));
    const qs = params.toString();
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/playbooks${qs ? `?${qs}` : ''}`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : result.error?.message || 'Failed to list playbooks');
    }
    return result.data?.data ?? result.data;
  }

  async createPlaybook(input: PlaybookCreateInput): Promise<PlaybookCatalogEntry> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/playbooks`,
      { method: 'POST', body: JSON.stringify(input) },
      undefined,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : result.error?.message || 'Failed to create playbook');
    }
    return result.data?.data ?? result.data;
  }

  async updatePlaybook(id: string, input: Partial<PlaybookCreateInput>): Promise<PlaybookCatalogEntry> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/playbooks/${id}`,
      { method: 'PUT', body: JSON.stringify(input) },
      undefined,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : result.error?.message || 'Failed to update playbook');
    }
    return result.data?.data ?? result.data;
  }

  async deletePlaybook(id: string): Promise<void> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/playbooks/${id}`,
      { method: 'DELETE' },
      undefined,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : result.error?.message || 'Failed to delete playbook');
    }
  }

  async reorderPlaybooks(rankings: { id: string; priority_rank: number }[]): Promise<PlaybookCatalogEntry[]> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/playbooks/reorder`,
      { method: 'PUT', body: JSON.stringify({ rankings }) },
      undefined,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : result.error?.message || 'Failed to reorder playbooks');
    }
    return result.data?.data ?? result.data;
  }

  // ─── Signal registry CRUD (Sprint 4) ─────────────────────────────────

  async createSignal(input: {
    code: string;
    family: string;
    label: string;
    description?: string;
    detection_source?: string;
    primary_playbook?: string | null;
    secondary_playbook?: string | null;
    is_active?: boolean;
  }): Promise<SignalRegistryEntry> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/signals`,
      { method: 'POST', body: JSON.stringify(input) },
      undefined,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : result.error?.message || 'Failed to create signal');
    }
    return result.data?.data ?? result.data;
  }

  async updateSignal(id: string, input: Partial<{
    family: string;
    label: string;
    description: string | null;
    detection_source: string;
    primary_playbook: string | null;
    secondary_playbook: string | null;
    is_active: boolean;
  }>): Promise<SignalRegistryEntry> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/signals/${id}`,
      { method: 'PUT', body: JSON.stringify(input) },
      undefined,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : result.error?.message || 'Failed to update signal');
    }
    return result.data?.data ?? result.data;
  }

  async deleteSignal(id: string): Promise<void> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/signals/${id}`,
      { method: 'DELETE' },
      undefined,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : result.error?.message || 'Failed to delete signal');
    }
  }

  // ─── Playbook checklist CRUD (Operator Checklist Sprint) ──────────────

  async listChecklistSteps(playbookId: string, includeInactive = false): Promise<PlaybookChecklistStep[]> {
    const qs = includeInactive ? '?include_inactive=true' : '';
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/playbooks/${playbookId}/checklist${qs}`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : result.error?.message || 'Failed to list checklist steps');
    }
    return result.data?.data ?? result.data;
  }

  async createChecklistStep(playbookId: string, input: ChecklistStepInput): Promise<PlaybookChecklistStep> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/playbooks/${playbookId}/checklist`,
      {
        method: 'POST',
        body: JSON.stringify({
          title: input.title,
          instructions: input.instructions,
          step_type: input.stepType,
          action_config: input.actionConfig,
          is_required: input.isRequired,
          is_active: input.isActive,
          stage_tag: input.stageTag,
        }),
      },
      undefined,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : result.error?.message || 'Failed to create checklist step');
    }
    return result.data?.data ?? result.data;
  }

  async updateChecklistStep(id: string, input: Partial<ChecklistStepInput> & { stepOrder?: number }): Promise<PlaybookChecklistStep> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/checklist-steps/${id}`,
      {
        method: 'PUT',
        body: JSON.stringify({
          title: input.title,
          instructions: input.instructions,
          step_type: input.stepType,
          action_config: input.actionConfig,
          is_required: input.isRequired,
          is_active: input.isActive,
          step_order: input.stepOrder,
          stage_tag: input.stageTag,
        }),
      },
      undefined,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : result.error?.message || 'Failed to update checklist step');
    }
    return result.data?.data ?? result.data;
  }

  async deleteChecklistStep(id: string): Promise<void> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/checklist-steps/${id}`,
      { method: 'DELETE' },
      undefined,
      0,
    );
    if (!result.success) {
      const message = typeof result.error === 'string' ? result.error : result.error?.message;
      throw new Error(message || 'Failed to delete checklist step');
    }
  }

  async reorderChecklistSteps(playbookId: string, rankings: { id: string; step_order: number }[]): Promise<PlaybookChecklistStep[]> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/playbooks/${playbookId}/checklist/reorder`,
      { method: 'PUT', body: JSON.stringify({ rankings }) },
      undefined,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : result.error?.message || 'Failed to reorder checklist steps');
    }
    return result.data?.data ?? result.data;
  }

  // ─── Campaign checklist (resolved view + progress toggle) ────────────

  async getCampaignChecklist(campaignId: string): Promise<CampaignChecklistView> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/checklist`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : result.error?.message || 'Failed to get campaign checklist');
    }
    return result.data?.data ?? result.data;
  }

  async setChecklistStepProgress(campaignId: string, stepId: string, input: { completed: boolean; note?: string | null }): Promise<CampaignChecklistView> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/checklist/${stepId}`,
      { method: 'PUT', body: JSON.stringify(input) },
      undefined,
      0,
    );
    if (!result.success) {
      const message = typeof result.error === 'string' ? result.error : result.error?.message;
      throw new Error(message || 'Failed to toggle checklist step');
    }
    return result.data?.data ?? result.data;
  }

  // ─── Outreach state (bridge sprint) ───────────────────────────────────

  async getOutreachState(campaignId: string): Promise<OutreachState> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/outreach-state`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : result.error?.message || 'Failed to get outreach state');
    }
    return result.data?.data ?? result.data;
  }

  // ─── Checklist suggestions (operator feedback loop) ───────────────────

  async submitChecklistSuggestion(campaignId: string, input: ChecklistSuggestionInput): Promise<PlaybookChecklistSuggestion> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/checklist/suggestions`,
      {
        method: 'POST',
        body: JSON.stringify({
          step_id: input.stepId,
          suggestion_kind: input.suggestionKind,
          position: input.position,
          proposed_step: input.proposedStep,
          rationale: input.rationale,
        }),
      },
      undefined,
      0,
    );
    if (!result.success) {
      const message = typeof result.error === 'string' ? result.error : result.error?.message;
      throw new Error(message || 'Failed to submit suggestion');
    }
    return result.data?.data ?? result.data;
  }

  async listCampaignChecklistSuggestions(campaignId: string): Promise<PlaybookChecklistSuggestion[]> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/checklist/suggestions`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : result.error?.message || 'Failed to list campaign suggestions');
    }
    return result.data?.data ?? result.data;
  }

  async listPlaybookChecklistSuggestions(playbookId: string, status?: 'pending' | 'accepted' | 'rejected'): Promise<PlaybookChecklistSuggestion[]> {
    const qs = status ? `?status=${status}` : '';
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/playbooks/${playbookId}/checklist/suggestions${qs}`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : result.error?.message || 'Failed to list playbook suggestions');
    }
    return result.data?.data ?? result.data;
  }

  async acceptChecklistSuggestion(id: string, amendedStep?: Record<string, any>): Promise<PlaybookChecklistSuggestion> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/checklist-suggestions/${id}/accept`,
      { method: 'POST', body: JSON.stringify({ proposed_step: amendedStep }) },
      undefined,
      0,
    );
    if (!result.success) {
      const message = typeof result.error === 'string' ? result.error : result.error?.message;
      throw new Error(message || 'Failed to accept suggestion');
    }
    return result.data?.data ?? result.data;
  }

  async rejectChecklistSuggestion(id: string, reviewNote?: string): Promise<PlaybookChecklistSuggestion> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/checklist-suggestions/${id}/reject`,
      { method: 'POST', body: JSON.stringify({ review_note: reviewNote }) },
      undefined,
      0,
    );
    if (!result.success) {
      const message = typeof result.error === 'string' ? result.error : result.error?.message;
      throw new Error(message || 'Failed to reject suggestion');
    }
    return result.data?.data ?? result.data;
  }

  // ─── Prospect Queue (Add to Queue sprint) ──────────────────────────────
  // Capture businesses from audit surfaces for later campaign creation
  // without navigating away. Mirrors the backend service's lifecycle:
  // queued → campaign_created / dismissed.

  async addToQueue(input: AddToQueueInput): Promise<AddToQueueResult> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/prospect-queue`,
      { method: 'POST', body: JSON.stringify(input) },
      `mkt-ops-prospect-queue-add`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to add to queue');
    }
    await this.invalidateCachePattern('mkt-ops-prospect-queue');
    const data = result.data?.data ?? result.data;
    const created = result.data?.created ?? true;
    // campaign_exists is returned as 200 with a kind discriminator (the
    // backend avoids 409 so the client can read the campaignId link).
    if (data?.kind === 'campaign_exists') {
      return { kind: 'campaign_exists', campaignId: data.campaignId };
    }
    return {
      kind: created ? 'created' : 'already_queued',
      entry: data,
      created,
    };
  }

  /**
   * Category Identification composite action — performs the full sequenced
   * action in one server-side request:
   *   1. If the category is new (is_known=false), registers it in the service
   *      category vocab.
   *   2. Routes the business to the chosen destination (queue / verify /
   *      campaign / secondary — registers on this campaign's category slots).
   * Returns { kind, id, category_added, category_label }.
   */
  async categoryIdentificationAct(campaignId: string, input: {
    category_label: string;
    is_known: boolean;
    destination: 'queue' | 'verify' | 'campaign' | 'secondary' | 'primary';
    business_name: string;
    city?: string;
    state?: string;
    confidence?: 'high' | 'medium' | 'low';
  }): Promise<{
    kind: string;
    id?: string;
    campaignId?: string;
    category_added: boolean;
    category_label: string;
    registered_as?: 'primary' | 'secondary' | 'already_present';
    demoted_primary?: string | null;
    replacement_seed?: { seedId: string; listingId: string; slug: string } | null;
    retired_seed_ids?: string[];
    campaign?: { category?: string | null; secondary_categories?: string[] | null } | null;
  }> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/category-identification/act`,
      { method: 'POST', body: JSON.stringify(input) },
      `mkt-ops-cat-id-act-${campaignId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to execute category identification action');
    }
    await this.invalidateCachePattern('mkt-ops-prospect-queue');
    await this.invalidateCachePattern('mkt-ops-campaigns-list');
    // The act may have registered a new vocab category — bust the cached
    // service-category list so merged dropdowns (DirectoryCategorySelectorAdapter)
    // pick it up immediately instead of after the 5-min TTL.
    await this.invalidateCachePattern('mkt-ops-service-categories');
    const data = result.data?.data ?? result.data;
    return {
      kind: data?.kind ?? 'unknown',
      id: data?.id,
      campaignId: data?.campaignId,
      category_added: data?.category_added ?? false,
      category_label: data?.category_label ?? input.category_label,
      registered_as: data?.registered_as,
      demoted_primary: data?.demoted_primary,
      replacement_seed: data?.replacement_seed ?? null,
      retired_seed_ids: data?.retired_seed_ids ?? [],
      campaign: data?.campaign ?? null,
    };
  }

  async listProspectQueue(filters?: ProspectQueueListFilters): Promise<{ entries: ProspectQueueEntry[]; queuedCount: number; intakeCount: number; statusCounts: Record<string, number> }> {
    const params = new URLSearchParams();
    if (filters?.status) {
      const s = Array.isArray(filters.status) ? filters.status.join(',') : filters.status;
      params.set('status', s);
    }
    if (filters?.category) params.set('category', filters.category);
    if (filters?.city) params.set('city', filters.city);
    if (filters?.source_kind) params.set('source_kind', filters.source_kind);
    if (filters?.assigned_to) params.set('assigned_to', filters.assigned_to);
    if (filters?.source_campaign_ids?.length) params.set('source_campaign_ids', filters.source_campaign_ids.join(','));
    if (filters?.proving_ground_id) params.set('proving_ground_id', filters.proving_ground_id);
    if (filters?.pg_membership) params.set('pg_membership', filters.pg_membership);
    if (filters?.limit) params.set('limit', String(filters.limit));
    const include = [
      filters?.includeCampaigns ? 'campaigns' : null,
      filters?.includeEnrichment ? 'enrichment' : null,
    ].filter(Boolean).join(',');
    if (include) params.set('include', include);
    const query = params.toString();
    const url = `${BASE_URL}/prospect-queue${query ? `?${query}` : ''}`;

    const result = await this.makeDefaultRequest<any>(url, {}, 'mkt-ops-prospect-queue', this.cacheTTL);
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to list prospect queue');
    }
    const data = result.data?.data ?? result.data;
    return {
      entries: Array.isArray(data) ? data : [],
      queuedCount: result.data?.queuedCount ?? 0,
      intakeCount: result.data?.intakeCount ?? 0,
      statusCounts: result.data?.statusCounts ?? {},
    };
  }

  async listProspects(filters?: {
    status?: string[];
    category?: string;
    city?: string;
    search?: string;
    seed_id?: string;
    campaign_id?: string;
    limit?: number;
  }): Promise<ProspectSummary[]> {
    const params = new URLSearchParams();
    if (filters?.status?.length) params.set('status', filters.status.join(','));
    if (filters?.category) params.set('category', filters.category);
    if (filters?.city) params.set('city', filters.city);
    if (filters?.search) params.set('search', filters.search);
    if (filters?.seed_id) params.set('seed_id', filters.seed_id);
    if (filters?.campaign_id) params.set('campaign_id', filters.campaign_id);
    if (filters?.limit) params.set('limit', String(filters.limit));
    const query = params.toString();
    const url = `${BASE_URL}/prospects${query ? `?${query}` : ''}`;

    const result = await this.makeDefaultRequest<any>(url, {}, `mkt-ops-prospects-${query}`, this.cacheTTL);
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to list prospects');
    }
    const data = result.data?.data ?? result.data;
    return Array.isArray(data) ? data : [];
  }

  async getProspectTimeline(prospectId: string, include?: string[]): Promise<ProspectTimeline> {
    const query = include?.length ? `?include=${encodeURIComponent(include.join(','))}` : '';
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/prospects/${encodeURIComponent(prospectId)}/timeline${query}`,
      {},
      `mkt-ops-prospect-timeline-${prospectId}${query}`,
      this.cacheTTL,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to load prospect timeline');
    }
    return result.data?.data ?? result.data;
  }

  async getProspectFragments(
    prospectId: string,
    kinds?: string[],
  ): Promise<{ fragments: CommsFragment[]; channels: ProspectChannels; readiness?: ArtifactReadiness }> {
    const query = kinds?.length ? `?kinds=${encodeURIComponent(kinds.join(','))}` : '';
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/prospects/${encodeURIComponent(prospectId)}/fragments${query}`,
      {},
      `mkt-ops-prospect-fragments-${prospectId}${query}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to load composer fragments');
    }
    const data = result.data?.data ?? result.data;
    return {
      fragments: Array.isArray(data?.fragments) ? data.fragments : [],
      channels: data?.channels ?? { phone: null, email: null, whatsapp: null, website: null, socials: [], source: 'none' },
      readiness: data?.readiness ?? undefined,
    };
  }

  async composeProspectMessage(
    prospectId: string,
    input: {
      blocks: ComposeBlock[];
      channel: ComposerChannel;
      subject?: string;
      outcome?: string;
    },
  ): Promise<ComposedDraft> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/prospects/${encodeURIComponent(prospectId)}/messages`,
      { method: 'POST', body: JSON.stringify(input) },
      `mkt-ops-prospect-compose-${prospectId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to compose message');
    }
    await this.invalidateCachePattern('mkt-ops-prospect-timeline');
    await this.invalidateCachePattern('mkt-ops-prospect-compose');
    return (result.data?.data ?? result.data)?.draft;
  }

  async updateComposedMessage(
    prospectId: string,
    draftId: string,
    input: {
      blocks?: ComposeBlock[];
      channel?: ComposerChannel;
      subject?: string | null;
      outcome?: string;
    },
  ): Promise<ComposedDraft> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/prospects/${encodeURIComponent(prospectId)}/messages/${encodeURIComponent(draftId)}`,
      { method: 'PATCH', body: JSON.stringify(input) },
      `mkt-ops-prospect-compose-${prospectId}-${draftId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to update draft');
    }
    await this.invalidateCachePattern('mkt-ops-prospect-timeline');
    return (result.data?.data ?? result.data)?.draft;
  }

  async sendComposedMessage(
    prospectId: string,
    draftId: string,
    overrides: { to?: string; subject?: string; body?: string; outcome?: string } = {},
  ): Promise<{ success: boolean; channel: string; to?: string; attempts?: number; error?: string }> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/prospects/${encodeURIComponent(prospectId)}/messages/${encodeURIComponent(draftId)}/send`,
      { method: 'POST', body: JSON.stringify(overrides) },
      `mkt-ops-prospect-compose-send-${prospectId}-${draftId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to send message');
    }
    await this.invalidateCachePattern('mkt-ops-prospect-timeline');
    await this.invalidateCachePattern('mkt-ops-prospect-compose');
    await this.invalidateCachePattern('mkt-ops-gtm-dashboard');
    return result.data?.data ?? result.data;
  }

  /** Test send — [TEST] copy to an operator-entered recipient; writes nothing. */
  async testProspectMessage(
    prospectId: string,
    input: { blocks: ComposeBlock[]; subject?: string; to: string },
  ): Promise<{ sent: boolean; test: boolean; to: string; error?: string }> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/prospects/${encodeURIComponent(prospectId)}/messages/test-send`,
      { method: 'POST', body: JSON.stringify(input) },
      `mkt-ops-prospect-compose-test-${prospectId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to send test email');
    }
    return result.data?.data ?? result.data;
  }

  /** P2 send-now — seed-only prospects send email directly (no draft ledger). */
  async sendProspectMessageNow(
    prospectId: string,
    input: {
      blocks: ComposeBlock[];
      channel: ComposerChannel;
      subject?: string;
      outcome?: string;
    },
  ): Promise<{ mode: 'send_now'; sent: boolean; touch_id?: string }> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/prospects/${encodeURIComponent(prospectId)}/messages`,
      { method: 'POST', body: JSON.stringify({ ...input, mode: 'send_now' }) },
      `mkt-ops-prospect-compose-now-${prospectId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to send message');
    }
    await this.invalidateCachePattern('mkt-ops-prospect-timeline');
    await this.invalidateCachePattern('mkt-ops-gtm-dashboard');
    return result.data?.data ?? result.data;
  }

  // ─── Composer issue summary — AI analyst + dual execution (§3.3) ────────

  /** AI lane: merge the composed message copy + analyst artifacts into a summary. */
  async runProspectIssueSummary(
    prospectId: string,
    input: { blocks?: ComposeBlock[]; campaignFilter?: string | null } = {},
  ): Promise<IssueSummaryResult> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/prospects/${encodeURIComponent(prospectId)}/issue-summary/run`,
      { method: 'POST', body: JSON.stringify(input) },
      `mkt-ops-prospect-issue-summary-run-${prospectId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to summarize issues');
    }
    return result.data?.data ?? result.data;
  }

  /** External lane: render the analyst prompt for copy/paste into an external LLM. */
  async renderProspectIssueSummaryPrompt(
    prospectId: string,
    input: { blocks?: ComposeBlock[]; campaignFilter?: string | null } = {},
  ): Promise<{ renderedPrompt: string }> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/prospects/${encodeURIComponent(prospectId)}/issue-summary/render`,
      { method: 'POST', body: JSON.stringify(input) },
      `mkt-ops-prospect-issue-summary-render-${prospectId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to render issue summary prompt');
    }
    const data = result.data?.data ?? result.data;
    return { renderedPrompt: data?.renderedPrompt ?? '' };
  }

  /** External lane: validate and import the external LLM's JSON result. */
  async importProspectIssueSummary(
    prospectId: string,
    input: { rawOutput: string },
  ): Promise<IssueSummaryResult> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/prospects/${encodeURIComponent(prospectId)}/issue-summary/import`,
      { method: 'POST', body: JSON.stringify(input) },
      `mkt-ops-prospect-issue-summary-import-${prospectId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to import issue summary');
    }
    return result.data?.data ?? result.data;
  }

  // ─── GTM Prospect Dashboard (spec: GTM_PROSPECT_DASHBOARD_SPEC.md) ──────

  async getGtmDashboard(params: Record<string, string | number | undefined> = {}): Promise<GtmDashboardResponse> {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    }
    const query = qs.toString();
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/gtm/dashboard${query ? `?${query}` : ''}`,
      {},
      `mkt-ops-gtm-dashboard-${query}`,
      0, // no cache — live operational worklist
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to load GTM dashboard');
    }
    return result.data?.data ?? result.data;
  }

  async getGtmTrends(days = 30): Promise<GtmTrendPoint[]> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/gtm/dashboard/trends?days=${encodeURIComponent(String(days))}`,
      {},
      `mkt-ops-gtm-trends-${days}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to load GTM trends');
    }
    const data = result.data?.data ?? result.data;
    return Array.isArray(data) ? data : [];
  }

  gtmDashboardExportUrl(params: Record<string, string | number | undefined> = {}): string {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    }
    const query = qs.toString();
    return `${BASE_URL}/gtm/dashboard/export${query ? `?${query}` : ''}`;
  }

  async logInboundTouch(prospectId: string, input: LogInboundTouchInput): Promise<any> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/prospects/${encodeURIComponent(prospectId)}/inbound-touches`,
      { method: 'POST', body: JSON.stringify(input) },
      `mkt-ops-inbound-touch-${prospectId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to log inbound touch');
    }
    await this.invalidateCachePattern('mkt-ops-prospect-timeline');
    await this.invalidateCachePattern('mkt-ops-gtm-dashboard');
    return result.data?.data ?? result.data;
  }

  async updateProspectQueue(id: string, patch: ProspectQueuePatch): Promise<ProspectQueueEntry> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/prospect-queue/${id}`,
      { method: 'PATCH', body: JSON.stringify(patch) },
      `mkt-ops-prospect-queue-update-${id}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to update queue entry');
    }
    await this.invalidateCachePattern('mkt-ops-prospect-queue');
    return result.data?.data ?? result.data;
  }

  async createCampaignFromQueue(id: string): Promise<{ campaign: Campaign; created: boolean; queueEntry: ProspectQueueEntry }> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/prospect-queue/${id}/create-campaign`,
      { method: 'POST', body: JSON.stringify({}) },
      `mkt-ops-prospect-queue-create-${id}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to create campaign from queue');
    }
    // Invalidate both the queue and the campaign list — the new campaign
    // appears in the list, and the queue entry graduates to campaign_created.
    await this.invalidateCachePattern('mkt-ops-prospect-queue');
    await this.invalidateCachePattern('mkt-ops-campaigns-list');
    return {
      campaign: result.data?.data ?? result.data,
      created: result.data?.created ?? true,
      queueEntry: result.data?.queueEntry ?? (result.data?.data?.queueEntry ?? null),
    };
  }

  // ─── Any-business intel report (ANY_BUSINESS_INTEL_REPORT_SPEC) ───────

  async resolveReportRequest(id: string): Promise<{
    campaignId: string;
    prospectId: string;
    campaignCreated: boolean;
    source: string;
    queueEntryId?: string;
    seedId?: string | null;
    availableChapters: string[];
    latestAuditAt: string | null;
    reportReady: boolean;
  }> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/report-requests/${id}/resolve`,
      { method: 'POST', body: JSON.stringify({}) },
      `mkt-ops-report-request-resolve-${id}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to resolve report request');
    }
    await this.invalidateCachePattern('mkt-ops-prospect-queue');
    await this.invalidateCachePattern('mkt-ops-campaigns-list');
    return result.data?.data ?? result.data;
  }

  /**
   * POST /report-subjects/resolve — resolve any subject ref (seed / queue /
   * tenant / bare business) to the prospect-report triad + readiness.
   */
  async resolveReportSubject(input: {
    seedId?: string;
    queueEntryId?: string;
    tenantId?: string;
    business?: {
      business_name: string;
      category?: string;
      city?: string;
      state?: string;
      phone?: string;
      email?: string;
      website_url?: string;
    };
  }): Promise<{
    prospectId: string | null;
    campaignId: string | null;
    seedId?: string | null;
    tenantId?: string | null;
    availableChapters?: string[];
    latestAuditAt?: string | null;
    reportReady?: boolean;
  }> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/report-subjects/resolve`,
      { method: 'POST', body: JSON.stringify(input) },
      'mkt-ops-report-subject-resolve',
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to resolve report subject');
    }
    return result.data?.data ?? result.data;
  }

  /**
   * POST /prospects/:prospectId/owner-report/grant — operator grant of the
   * full owner diagnostic ("free when the platform is asked to fix a
   * pain"). Writes market_intel_unlocks(owner_claim) under the family's
   * claimed tenant — or any operator-chosen tenant via `opts.tenantId`
   * (`opts.customerId` overrides the owner-linked customer attribution).
   */
  async grantOwnerReport(prospectId: string, opts?: { tenantId?: string; customerId?: string }): Promise<{
    granted: boolean;
    tenantId: string;
    url: string | null;
  }> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/prospects/${encodeURIComponent(prospectId)}/owner-report/grant`,
      { method: 'POST', body: JSON.stringify(opts ?? {}) },
      `mkt-ops-owner-report-grant-${prospectId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Grant failed');
    }
    return result.data?.data ?? result.data;
  }

  async seedReportSubject(input: { campaignId: string; queueEntryId?: string; publish?: boolean }): Promise<{
    created: boolean;
    seedId: string;
    slug?: string;
    publicUrl?: string;
  }> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/report-subjects/seed`,
      { method: 'POST', body: JSON.stringify(input) },
      'mkt-ops-report-subject-seed',
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to seed subject');
    }
    await this.invalidateCachePattern('mkt-ops-prospect-queue');
    return result.data?.data ?? result.data;
  }

  async dismissProspectQueue(id: string, reason?: ProspectDismissReason): Promise<ProspectQueueEntry> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/prospect-queue/${id}/dismiss`,
      { method: 'POST', body: JSON.stringify({ reason }) },
      `mkt-ops-prospect-queue-dismiss-${id}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to dismiss queue entry');
    }
    await this.invalidateCachePattern('mkt-ops-prospect-queue');
    return result.data?.data ?? result.data;
  }

  // ─── Queue-list PG initiation (Migration 282) ─────────────────────────

  async groupIntoProvingGround(input: {
    queueEntryIds: string[];
    // Migration 283 — explicit add-to-existing target; when set, the anchor
    // fields are ignored and the PG's domain auto-expands to cover the rows.
    provingGroundId?: string;
    title?: string;
    scope?: 'city' | 'category';
    category?: string;
    city?: string;
    state?: string;
  }): Promise<{
    provingGround: Campaign;
    reusedExisting: boolean;
    stamped: number;
    notFound: string[];
    domainExpanded?: { categories: string[]; geos: Array<{ city: string; state: string | null }> };
  }> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/prospect-queue/group-into-proving-ground`,
      { method: 'POST', body: JSON.stringify(input) },
      'mkt-ops-prospect-queue-group-pg',
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to group entries into proving ground');
    }
    await this.invalidateCachePattern('mkt-ops-prospect-queue');
    await this.invalidateCachePattern('mkt-ops-campaigns-list');
    return result.data?.data ?? result.data;
  }

  /**
   * Graduate an 'intake' queue entry out of the unvetted staging lane
   * (Migration 310) — 'queued' accepts it into the normal queue,
   * 'verify_then_outreach' routes it through the phone-verification gate.
   */
  async graduateProspectQueue(id: string, target: 'queued' | 'verify_then_outreach'): Promise<ProspectQueueEntry> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/prospect-queue/${id}/graduate`,
      { method: 'POST', body: JSON.stringify({ target }) },
      `mkt-ops-prospect-queue-graduate-${id}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to graduate queue entry');
    }
    await this.invalidateCachePattern('mkt-ops-prospect-queue');
    return result.data?.data ?? result.data;
  }

  // ─── Verify-then-outreach (Migration 255) ──────────────────────────────

  async requestVerification(id: string): Promise<ProspectQueueEntry> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/prospect-queue/${id}/request-verification`,
      { method: 'POST', body: JSON.stringify({}) },
      `mkt-ops-prospect-queue-verify-${id}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to request verification');
    }
    await this.invalidateCachePattern('mkt-ops-prospect-queue');
    return result.data?.data ?? result.data;
  }

  async resolveVerification(id: string, input: VerificationResolutionInput): Promise<{ queueEntry: ProspectQueueEntry; campaign: Campaign | null; created: boolean }> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/prospect-queue/${id}/resolve-verification`,
      { method: 'POST', body: JSON.stringify(input) },
      `mkt-ops-prospect-queue-resolve-${id}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to resolve verification');
    }
    await this.invalidateCachePattern('mkt-ops-prospect-queue');
    await this.invalidateCachePattern('mkt-ops-campaigns-list');
    const data = result.data?.data ?? result.data;
    return {
      queueEntry: data?.queueEntry ?? data,
      campaign: data?.campaign ?? null,
      created: data?.created ?? false,
    };
  }

  /**
   * POST /api/admin/marketing-ops/:id/resolve-verification — record verification
   * against an EXISTING campaign (the campaign-scoped counterpart of the queue
   * resolve). Verified NAP is written to the campaign record — the canonical the
   * Identity Packet reads — and the capture is recorded as attributed owner
   * evidence. The queue-only `nextAction` is not part of this input.
   */
  async resolveCampaignVerification(
    id: string,
    input: Omit<VerificationResolutionInput, 'nextAction'> & {
      verifiedOwnerPhone?: string;
      verifiedOwnerEmail?: string;
      reason?: string;
    },
  ): Promise<Campaign> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${id}/resolve-verification`,
      { method: 'POST', body: JSON.stringify(input) },
      `mkt-ops-campaign-verification-resolve-${id}`,
      0,
    );
    if (!result.success) {
      throw new Error(
        typeof result.error === 'string' ? result.error : 'Failed to resolve campaign verification',
      );
    }
    await this.invalidateCachePattern('mkt-ops-campaigns-list');
    return (result.data?.data ?? result.data) as Campaign;
  }

  // ─── Proving Ground (Migration 262) ────────────────────────────────────

  /** POST /prospect-queue/:id/log-touch — canonical seed touch + cadence
   *  advance + seed write-through (spec §4.7–§4.8). */
  async logProspectTouch(id: string, input: {
    channel: 'call' | 'email' | 'sms' | 'whatsapp' | 'messenger' | 'mail' | 'form' | 'referral' | 'social_dm' | 'other';
    outcome?: 'connected' | 'no_response' | 'no_answer' | 'no_reply' | 'voicemail'
      | 'bad_number' | 'bounce' | 'unread' | 'read_no_reply' | 'form_submitted'
      | 'referral_asked' | 'claimed' | 'not_interested';
    notes?: string;
    recording_url?: string;
    recording_duration_seconds?: number;
    recording_provider?: string;
    verification_results?: Array<Record<string, any>>;
    recon?: {
      contact_reached_role?: 'owner' | 'manager' | 'staffer' | 'answering_service' | 'none' | null;
      phone_reachability?: 'answered_live' | 'voicemail' | 'dead_air' | 'wrong_number' | 'disconnected' | null;
      owner_presence_timing?: string | null;
      can_act_at_floor?: boolean | null;
      owner_contact_hint?: string | null;
      gatekeeper_relationship?: 'ally' | 'neutral' | 'blocker' | 'unknown' | null;
      gatekeeper_name?: string | null;
      contact_digital_literacy?: 'low' | 'moderate' | 'high' | 'unknown' | null;
      preferred_contact_channel?: string | null;
    };
  }): Promise<{
    touchId: string;
    queueEntryId: string;
    status: string;
    currentChannelIndex: number;
    nextTouchAt: string | null;
    channelSequence: any[];
  }> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/prospect-queue/${id}/log-touch`,
      { method: 'POST', body: JSON.stringify(input) },
      `mkt-ops-prospect-queue-touch-${id}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to log touch');
    }
    await this.invalidateCachePattern('mkt-ops-prospect-queue');
    return result.data?.data ?? result.data;
  }

  /** POST /:id/children — attach an intelligence campaign under a proving
   *  ground (409 on wrong parent/child or already parented). */
  async attachProvingGroundChild(parentId: string, childId: string): Promise<Campaign> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${parentId}/children`,
      { method: 'POST', body: JSON.stringify({ child_campaign_id: childId }) },
      `mkt-ops-pg-attach-${parentId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to attach child campaign');
    }
    await this.invalidateCachePattern('mkt-ops-campaigns-list');
    await this.invalidateCachePattern(`mkt-ops-campaign-${parentId}`);
    return result.data?.data ?? result.data;
  }

  /**
   * Directory Enrichment lane — create an enrichment campaign for a market.
   *
   * kind='category' → scope='category' campaign targeting
   *   (category, city, state); pass city='__all__' for a national
   *   category packet.
   * kind='location' → scope='city' campaign targeting the
   *   ('__location__', city, state) row; the required `category` column is
   *   stamped with the '__location__' sentinel.
   *
   * When parentCampaignId (a proving_ground campaign) is provided, the new
   * campaign is attached as a child — the backend attach guard accepts
   * directory_enrichment children under proving-ground parents.
   */
  async createEnrichmentCampaign(input: {
    kind: 'category' | 'location';
    category?: string;
    city: string;
    state?: string;
    title?: string;
    parentCampaignId?: string;
  }): Promise<{ campaign: Campaign; created: boolean }> {
    const isLocation = input.kind === 'location';
    const isNational = input.city.trim().toLowerCase() === '__all__';
    const title = input.title?.trim() || (isLocation
      ? `Location Enrichment - ${isNational ? 'National' : `${input.city}${input.state ? `, ${input.state}` : ''}`}`
      : `Category Enrichment - ${input.category ?? 'Category'} - ${isNational ? 'National' : `${input.city}${input.state ? `, ${input.state}` : ''}`}`);

    let campaign: Campaign;
    let created = true;
    try {
      campaign = await this.createCampaign({
        scope: isLocation ? 'city' : 'category',
        campaign_category: 'directory_enrichment',
        category: isLocation ? '__location__' : (input.category ?? ''),
        city: input.city,
        state: input.state,
        title,
        parent_campaign_id: input.parentCampaignId,
      });
    } catch (err: any) {
      // Structural-duplicate 409 — the signature holder already exists.
      // Surface it (callers hotlink to it) instead of failing; the id is
      // stamped on the thrown error by createCampaign above.
      if (!err?.existingCampaignId) throw err;
      created = false;
      try {
        campaign = await this.getCampaign(err.existingCampaignId);
      } catch {
        campaign = { id: err.existingCampaignId, title: null } as unknown as Campaign;
      }
    }

    if (input.parentCampaignId) {
      // Belt-and-suspenders: attach via the guarded endpoint too so the
      // child relationship is validated even if the passthrough is removed.
      // Runs on the already-exists path too — the endpoint 409s (ignored) if
      // the holder is parented elsewhere.
      try {
        await this.attachProvingGroundChild(input.parentCampaignId, campaign.id);
      } catch {
        // Already parented via the create passthrough — ignore.
      }
    }
    return { campaign, created };
  }

  /** POST /:id/enrich-sweep — PG shelf coverage sweep. First-fills every
   *  uncovered (category × market) in the PG's declared + discovered domain
   *  via the deterministic path, then spawns one directory_enrichment child
   *  carrying every market that lacks a campaign-applied (composer_version=2)
   *  row — needsAi is the set payload (category_set_enrichment schema). */
  async enrichShelfSweep(provingGroundId: string, opts?: { createCampaign?: boolean; queueEntryIds?: string[] }): Promise<{
    provingGroundId: string;
    domain: { categories: string[]; geos: { city: string; state: string | null }[] };
    categoryMarkets: Array<{ category: string; categoryKey: string; city: string; state: string; status: string; detail?: string; listingsEnriched?: number }>;
    locationMarkets: Array<{ city: string; state: string; status: string; detail?: string }>;
    /** Refresh outcome for the national ('__all__') location row — runs every sweep. */
    nationalLocation?: { city: string; state: string; status: string; detail?: string } | null;
    needsAi: Array<{ category: string; categoryKey: string; city: string; state: string }>;
    sweepCampaign: {
      id: string;
      created: boolean;
      marketCount: number;
      mergedMarkets?: number;
      consolidated?: boolean;
      existing?: boolean;
      migrated?: boolean;
      closedCampaignIds?: string[];
    } | null;
  }> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${provingGroundId}/enrich-sweep`,
      { method: 'POST', body: JSON.stringify({ create_campaign: opts?.createCampaign ?? true, queue_entry_ids: opts?.queueEntryIds }) },
      `mkt-ops-pg-sweep-${provingGroundId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Shelf sweep failed');
    }
    await this.invalidateCachePattern('mkt-ops-campaigns-list');
    await this.invalidateCachePattern(`mkt-ops-campaign-${provingGroundId}`);
    return result.data?.data ?? result.data;
  }

  /** DELETE /:id/children/:childId — release a child (breadcrumbs-only). */
  async detachProvingGroundChild(parentId: string, childId: string): Promise<Campaign> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${parentId}/children/${childId}`,
      { method: 'DELETE' },
      `mkt-ops-pg-detach-${parentId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to detach child campaign');
    }
    await this.invalidateCachePattern('mkt-ops-campaigns-list');
    await this.invalidateCachePattern(`mkt-ops-campaign-${parentId}`);
    return result.data?.data ?? result.data;
  }

  /**
   * POST /:campaignId/promote-to-proving-ground — flip an intelligence
   * discovery campaign into a proving-ground tree in one action (Migration
   * 262, spec §7). Creates the city-scope parent or merges into the
   * existing active proving ground for the same city+category.
   */
  async promoteToProvingGround(sourceId: string, input: {
    title?: string;
    category?: string;
    city?: string;
    state?: string;
    mergeCampaignIds?: string[];
  } = {}): Promise<{
    provingGround: Campaign;
    reusedExisting: boolean;
    attached: string[];
    skipped: { id: string; reason: string }[];
  }> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${sourceId}/promote-to-proving-ground`,
      { method: 'POST', body: JSON.stringify(input) },
      `mkt-ops-pg-promote-${sourceId}`,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to promote to proving ground');
    }
    await this.invalidateCachePattern('mkt-ops-campaigns-list');
    return result.data?.data ?? result.data;
  }

  // ─── Customer Alerts (§8.3) ──────────────────────────────────────────────

  async sendClaimInvite(campaignId: string): Promise<{ claimUrl: string; emailSent: boolean; campaignCount: number }> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/marketing-ops/campaigns/${campaignId}/send-claim-invite`,
      { method: 'POST' },
    );
    if (!result.success) throw new Error(typeof result.error === 'string' ? result.error : 'Failed to send claim invite');
    return result.data?.data ?? result.data;
  }

  /**
   * Resolve the QR landing URL for a mailer — backs the composer's
   * "Design QR" step. Resolving mints/reuses the destination token exactly
   * like generate() does, so the URL returned here is what the PDF encodes.
   */
  async resolveMailerQrTarget(
    campaignId: string,
    qrDestination: MailerQrDestination,
    customUrl?: string,
    galleryTokenId?: string,
  ): Promise<MailerQrTarget> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/marketing-ops/campaigns/${campaignId}/mailer/qr-target`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          qrDestination,
          ...(customUrl ? { customUrl } : {}),
          ...(galleryTokenId ? { galleryTokenId } : {}),
        }),
      },
    );
    if (!result.success) {
      const message = typeof result.error === 'string' ? result.error : result.error?.message;
      throw new Error(message || 'Failed to resolve QR target');
    }
    return result.data?.data ?? result.data;
  }

  /** POST /:campaignId/confirm-page-token — mint the Four-Act confirm page
   *  token with the desk-picked fact in its metadata. */
  async mintConfirmPage(
    campaignId: string,
    fact: {
      field?: string;
      label?: string;
      expected?: string;
      actual?: string;
      sources?: string[];
    },
  ): Promise<{ token: string; shortCode: string | null; url: string; qrUrl: string }> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/marketing-ops/campaigns/${campaignId}/confirm-page-token`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fact }),
      },
    );
    if (!result.success) {
      const message = typeof result.error === 'string' ? result.error : result.error?.message;
      throw new Error(message || 'Failed to mint the confirm page');
    }
    return result.data?.data ?? result.data;
  }

  async generateMailer(
    campaignId: string,
    options?: {
      headline?: string;
      body?: string;
      qrDestination?: MailerQrDestination;
      customUrl?: string;
      /** Pin the QR to a specific existing gallery link (token row id). */
      galleryTokenId?: string;
      /** Styled QR PNG data URL from the QR designer — embedded verbatim. */
      qrDataUrl?: string;
      /** Replaces the opener prompt's "[your name]" sign-off placeholder. */
      operatorName?: string;
    },
  ): Promise<{ success: boolean; pdfUrl?: string; error?: string }> {
    try {
      const requestOptions: RequestInit = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(options ?? {}),
      };
      const result = await this.makeDefaultRequest<Blob>(
        `/api/admin/marketing-ops/campaigns/${campaignId}/mailer`,
        requestOptions,
        `mkt-ops-mailer-${campaignId}`,
        0,
        { responseType: ResponseType.BLOB },
      );
      if (!result.success) {
        const message = typeof result.error === 'string' ? result.error : result.error?.message;
        return { success: false, error: message || 'Failed to generate mailer PDF' };
      }
      const pdfUrl = URL.createObjectURL(result.data!);
      return { success: true, pdfUrl };
    } catch (error) {
      clientLogger.error('Error generating mailer PDF:', { detail: error });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to generate mailer PDF',
      };
    }
  }

  /** GET /:campaignId/offer-ladder — the prospect's ladder standing, offers,
   *  evidence, and effective priority (operator preference applied). */
  async getOfferLadder(campaignId: string): Promise<OfferLadder> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/marketing-ops/campaigns/${campaignId}/offer-ladder`,
      { method: 'GET' },
    );
    if (!result.success) {
      const message = typeof result.error === 'string' ? result.error : result.error?.message;
      throw new Error(message || 'Failed to load offer ladder');
    }
    return result.data?.data ?? result.data;
  }

  /** PUT /:campaignId/offer-ladder — save operator priority/exclusions. */
  async updateOfferLadder(
    campaignId: string,
    input: { priority?: string[]; excluded?: string[]; reset?: boolean },
  ): Promise<OfferLadder> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/marketing-ops/campaigns/${campaignId}/offer-ladder`,
      { method: 'PUT', body: JSON.stringify(input) },
    );
    if (!result.success) {
      const message = typeof result.error === 'string' ? result.error : result.error?.message;
      throw new Error(message || 'Failed to save offer ladder');
    }
    return result.data?.data ?? result.data;
  }

  /** POST /:campaignId/packet/preview — the packet's sections (demand rollup
   *  + brief summary + offer ladder) without minting the QR or calling the model. */
  async previewMailerPacket(campaignId: string): Promise<MailerPacketPreview> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/marketing-ops/campaigns/${campaignId}/packet/preview`,
      { method: 'POST' },
    );
    if (!result.success) {
      const message = typeof result.error === 'string' ? result.error : result.error?.message;
      throw new Error(message || 'Failed to load packet preview');
    }
    return result.data?.data ?? result.data;
  }

  /** GET /:campaignId/seed-artifacts — which seed-side QR/print artifacts
   *  exist for the campaign's linked seed (claim kit + report kit). */
  async getCampaignSeedArtifacts(campaignId: string): Promise<SeedArtifactsSummary | null> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/marketing-ops/campaigns/${campaignId}/seed-artifacts`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return null;
    return (result.data?.data ?? result.data) as SeedArtifactsSummary | null;
  }

  /** POST /:campaignId/packet — the letter-size merchant packet (cover
   *  letter + Search-Console demand report + brief findings report). */
  async generateMailerPacket(
    campaignId: string,
    options?: {
      headline?: string;
      body?: string;
      qrDestination?: MailerQrDestination;
      customUrl?: string;
      galleryTokenId?: string;
      qrDataUrl?: string;
      /** Replaces the opener prompt's "[your name]" sign-off placeholder. */
      operatorName?: string;
    },
  ): Promise<{ success: boolean; pdfUrl?: string; error?: string }> {
    try {
      const requestOptions: RequestInit = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(options ?? {}),
      };
      const result = await this.makeDefaultRequest<Blob>(
        `/api/admin/marketing-ops/campaigns/${campaignId}/packet`,
        requestOptions,
        `mkt-ops-packet-${campaignId}`,
        0,
        { responseType: ResponseType.BLOB },
      );
      if (!result.success) {
        const message = typeof result.error === 'string' ? result.error : result.error?.message;
        return { success: false, error: message || 'Failed to generate packet PDF' };
      }
      const pdfUrl = URL.createObjectURL(result.data!);
      return { success: true, pdfUrl };
    } catch (error) {
      clientLogger.error('Error generating packet PDF:', { detail: error });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to generate packet PDF',
      };
    }
  }

  async listMarketingAlertCustomers(search?: string): Promise<MarketingAlertCustomer[]> {
    const qs = search ? `?search=${encodeURIComponent(search)}` : '';
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/marketing-ops/alerts/customers${qs}`,
      { method: 'GET' },
    );
    if (!result.success) throw new Error('Failed to load marketing customers');
    return result.data?.data ?? result.data;
  }

  async getAlertRecipientCount(params: { type: string; customerId?: string; campaignId?: string }): Promise<number> {
    const qs = new URLSearchParams({
      type: params.type,
      ...(params.customerId && { customerId: params.customerId }),
      ...(params.campaignId && { campaignId: params.campaignId }),
    }).toString();
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/marketing-ops/alerts/recipient-count?${qs}`,
      { method: 'GET' },
    );
    if (!result.success) throw new Error('Failed to count recipients');
    return (result.data?.data ?? result.data)?.count ?? 0;
  }

  async createMarketingAlert(data: {
    type: 'mkt_direct' | 'mkt_broadcast' | 'mkt_campaign';
    alertType?: string;
    title: string;
    body?: string;
    icon?: string;
    customerId?: string;
    campaignId?: string;
    ctaLabel?: string;
    ctaHref?: string;
  }): Promise<{ id: string; createdAt: string }> {
    const result = await this.makeDefaultRequest<any>(
      '/api/admin/marketing-ops/alerts',
      { method: 'POST', body: JSON.stringify(data) },
    );
    if (!result.success) throw new Error(typeof result.error === 'string' ? result.error : 'Failed to create alert');
    return result.data?.data ?? result.data;
  }

  async listMarketingAlerts(page?: number): Promise<{ alerts: MarketingAlertHistory[]; total: number; totalPages: number }> {
    const qs = page ? `?page=${page}` : '';
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/marketing-ops/alerts${qs}`,
      { method: 'GET' },
    );
    if (!result.success) throw new Error('Failed to load alerts');
    const unwrapped = result.data?.data ?? result.data;
    return { alerts: unwrapped?.data ?? unwrapped ?? [], total: unwrapped?.total ?? 0, totalPages: unwrapped?.totalPages ?? 0 };
  }

  // ─── Outreach Intelligence Prep (Sprint 1) ──────────────────────────────

  async getOutreachIntelligence(campaignId: string): Promise<OutreachIntelligenceResult | null> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/outreach-intelligence`,
      { method: 'GET' },
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to fetch outreach intelligence');
    }
    return result.data?.data ?? result.data ?? null;
  }

  /**
   * GET /:campaignId/outreach-intelligence/identity-prefill
   *
   * Suggested worksheet values built from the campaign's Identity evidence
   * ledger. Read-only — the operator reviews the suggestions in the form and
   * saves through the normal upsert, which keeps the worksheet's
   * business-published-only gate human-enforced.
   */
  async getOutreachIntelligenceIdentityPrefill(campaignId: string): Promise<WorksheetPrefill> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/outreach-intelligence/identity-prefill`,
      { method: 'GET' },
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to build prefill');
    }
    return result.data?.data ?? result.data;
  }

  async upsertOutreachIntelligence(
    campaignId: string,
    payload: OutreachIntelligenceInput,
  ): Promise<OutreachIntelligenceResult> {    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/outreach-intelligence`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
    );
    if (!result.success) {
      const msg = typeof result.error === 'string'
        ? result.error
        : (result.error as any)?.details?.[0]?.message
          ?? 'Failed to save outreach intelligence';
      throw new Error(msg);
    }
    await this.invalidateCachePattern(`mkt-ops-campaign-${campaignId}`);
    return result.data?.data ?? result.data;
  }

  async deleteOutreachIntelligence(campaignId: string): Promise<void> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/outreach-intelligence`,
      { method: 'DELETE' },
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to delete outreach intelligence');
    }
    await this.invalidateCachePattern(`mkt-ops-campaign-${campaignId}`);
  }

  // ─── Website Pitch Email (PB-08 / A7 — WEBSITE_PITCH_EMAIL_SPEC) ────────

  /**
   * GET /:campaignId/website-gap/pitch-email/draft — the simplified-pitch
   * email draft. Prefers the latest website_pitch_draft analyst artifact
   * over the deterministic spec copy.
   */
  async getWebsitePitchEmailDraft(campaignId: string): Promise<WebsitePitchEmailDraft> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/website-gap/pitch-email/draft`,
      { method: 'GET' },
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to build the website pitch draft');
    }
    return result.data?.data ?? result.data;
  }

  /**
   * POST /:campaignId/website-gap/pitch-email/send — operator send. Test
   * sends carry a [TEST] subject prefix and skip the outreach ledger.
   */
  async sendWebsitePitchEmail(
    campaignId: string,
    input: { to: string; subject: string; body: string; test?: boolean },
  ): Promise<{ sent: boolean; test?: boolean; to?: string; error?: string }> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/website-gap/pitch-email/send`,
      { method: 'POST', body: JSON.stringify(input) },
    );
    if (!result.success) {
      const msg = typeof result.error === 'string'
        ? result.error
        : (result.error as any)?.details?.[0]?.message
          ?? 'Failed to send the website pitch email';
      throw new Error(msg);
    }
    return result.data?.data ?? result.data;
  }

  // ─── Hook Suggestions (Sprint 2 — Light-Score Hook Library) ─────────────

  async getHookSuggestions(campaignId: string): Promise<HookSuggestionResult> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/hook-suggestions`,
      { method: 'GET' },
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to fetch hook suggestions');
    }
    return result.data?.data ?? result.data;
  }

  // ─── Cold Call Script (Sprint 1 — Cold Call Channel) ───────────────────

  async getCallScript(campaignId: string, angle?: string, anchorId?: string): Promise<AssembledCallScript> {
    const params = new URLSearchParams();
    if (angle) params.set('angle', angle);
    if (anchorId) params.set('anchorId', anchorId);
    const qs = params.toString();
    const url = `${BASE_URL}/${campaignId}/call-script${qs ? `?${qs}` : ''}`;
    const result = await this.makeDefaultRequest<any>(url, { method: 'GET' });
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to fetch call script');
    }
    return result.data?.data ?? result.data;
  }

  /**
   * GET /:campaignId/call-script?kind=recon — the four-stage recon call
   * script (TOUCH LADDER §3): authority mapping before the reveal. Intel
   * asks arrive gap-labeled from the worksheet.
   */
  async getReconScript(campaignId: string): Promise<AssembledReconScript> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/call-script?kind=recon`,
      { method: 'GET' },
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to fetch recon script');
    }
    return result.data?.data ?? result.data;
  }

  /**
   * GET /:campaignId/ground-truth-status?level= — cache state + estimated
   * credit cost for the google_maps_ground_truth workspace knob (§14.1a).
   */
  async getGroundTruthStatus(
    campaignId: string,
    level: 'latest' | 'deep',
  ): Promise<GroundTruthStatus | null> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/ground-truth-status?level=${level}`,
      { method: 'GET' },
    );
    if (!result.success) return null;
    return result.data?.data ?? result.data ?? null;
  }

  // ─── Outreach Anchors — campaign-scoped (spec §11, §12.4) ────────────

  async listCampaignAnchors(campaignId: string): Promise<CampaignOutreachAnchor[]> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/outreach-anchors`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return [];
    const data = result.data?.data ?? result.data;
    return Array.isArray(data) ? data : [];
  }

  async recordAnchorContact(
    campaignId: string,
    anchorId: string,
    payload: {
      callResult: string;
      channel?: string;
      seedId?: string;
      verificationResults?: Array<{
        type: string;
        field?: string;
        value?: unknown;
        previous_value?: unknown;
        new_value?: unknown;
        confidence?: string;
        owner_response?: string;
      }>;
      notes?: string;
    },
  ): Promise<{ touchId: string | null; eventId: string | null }> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/outreach-anchors/${encodeURIComponent(anchorId)}/contact`,
      { method: 'POST', body: JSON.stringify(payload) },
      undefined,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to record anchor contact');
    }
    return result.data?.data ?? result.data;
  }

  async createCampaignAnchor(
    campaignId: string,
    input: {
      anchorType: string;
      title: string;
      operatorThesis: string;
      observedIssue?: string;
      evidenceSummary?: string;
      verificationQuestion: string;
      painQuestion?: string;
      recommendedTransition?: string;
      expectedVerification?: string;
      seedId?: string;
    },
  ): Promise<CampaignOutreachAnchor> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/outreach-anchors`,
      { method: 'POST', body: JSON.stringify(input) },
      undefined,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to create anchor');
    }
    return result.data?.data ?? result.data;
  }

  // ─── Manual Outreach Scripts (Manual tab — producer lane) ─────────────

  async listManualScripts(campaignId: string): Promise<ManualScript[]> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/manual-script`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return [];
    const data = result.data?.data ?? result.data;
    return Array.isArray(data) ? data : [];
  }

  async listManualScriptTemplates(campaignId: string): Promise<ManualTemplateListItem[]> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/manual-script-templates`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return [];
    const data = result.data?.data ?? result.data;
    return Array.isArray(data) ? data : [];
  }

  async saveManualScript(
    campaignId: string,
    input: {
      template_key: string;
      title?: string;
      fields?: Record<string, string>;
      script_body?: string;
      promoted_opener_id?: string | null;
      promoted_anchor_id?: string | null;
      promoted_header_id?: string | null;
      promoted_closer_id?: string | null;
    },
  ): Promise<ManualScript> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/manual-script`,
      { method: 'PUT', body: JSON.stringify(input) },
      undefined,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to save manual script');
    }
    return result.data?.data ?? result.data;
  }

  async getManualScriptMergeContext(campaignId: string): Promise<Record<string, string>> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/manual-script-merge-context`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return {};
    const data = result.data?.data ?? result.data;
    return data && typeof data === 'object' ? data : {};
  }

  // ─── Manual Play Templates (operator-authored — "Save as template") ────

  async listOperatorManualTemplates(): Promise<ManualPlayTemplateRow[]> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/manual-script-templates`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return [];
    const data = result.data?.data ?? result.data;
    return Array.isArray(data) ? data : [];
  }

  async createManualTemplate(input: ManualPlayTemplateInput): Promise<ManualPlayTemplateRow> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/manual-script-templates`,
      { method: 'POST', body: JSON.stringify(input) },
      undefined,
      0,
    );
    if (!result.success) {
      const err = result.error as any;
      const msg = err?.details?.[0]?.message ?? (typeof err === 'string' ? err : 'Failed to create template');
      throw Object.assign(new Error(msg), { code: err?.error, status: (result as any).status });
    }
    return result.data?.data ?? result.data;
  }

  async updateManualTemplate(key: string, input: Partial<ManualPlayTemplateInput>): Promise<ManualPlayTemplateRow> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/manual-script-templates/${encodeURIComponent(key)}`,
      { method: 'PUT', body: JSON.stringify(input) },
      undefined,
      0,
    );
    if (!result.success) {
      const err = result.error as any;
      const msg = err?.details?.[0]?.message ?? (typeof err === 'string' ? err : 'Failed to update template');
      throw Object.assign(new Error(msg), { code: err?.error, status: (result as any).status });
    }
    return result.data?.data ?? result.data;
  }

  async archiveManualTemplate(key: string): Promise<ManualPlayTemplateRow> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/manual-script-templates/${encodeURIComponent(key)}`,
      { method: 'DELETE' },
      undefined,
      0,
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to archive template');
    }
    return result.data?.data ?? result.data;
  }

  async logCallContact(
    campaignId: string,
    payload: {
      contact_date: string;
      outcome: string;
      contact_channel: 'phone';
      call_details: CallDetails;
      update_worksheet?: boolean;
      follow_up_date?: string;
      notes?: string;
      verification_results?: Array<Record<string, any>>;
    },
  ): Promise<any> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/outreach`,
      { method: 'POST', body: JSON.stringify(payload) },
      `mkt-ops-call-log-${campaignId}`,
      0,
    );
    if (!result.success) {
      const msg = typeof result.error === 'string'
        ? result.error
        : (result.error as any)?.details?.[0]?.message
          ?? 'Failed to log call';
      throw new Error(msg);
    }
    await this.invalidateCachePattern(`mkt-ops-campaign-${campaignId}`);
    return result.data?.data ?? result.data;
  }

  // ─── Dead-Number Data-Quality Loop (Sprint 2 — §13.3) ──────────────────

  async getDeadNumberStatus(campaignId: string): Promise<{
    hasDeadNumber: boolean;
    logs: Array<{
      id: string;
      contact_date: string;
      outcome: 'wrong_number' | 'disconnected_number';
      contact_channel: string | null;
    }>;
  }> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/dead-number-status`,
      { method: 'GET' },
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to check dead-number status');
    }
    return result.data?.data ?? result.data;
  }

  async confirmDeadNumber(campaignId: string, logId: string): Promise<{ success: boolean }> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/dead-number/confirm`,
      { method: 'POST', body: JSON.stringify({ log_id: logId }) },
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to confirm dead number');
    }
    await this.invalidateCachePattern(`mkt-ops-campaign-${campaignId}`);
    return result.data?.data ?? result.data;
  }

  async keepNumber(campaignId: string, logId: string): Promise<{ success: boolean }> {
    const result = await this.makeDefaultRequest<any>(
      `${BASE_URL}/${campaignId}/dead-number/keep`,
      { method: 'POST', body: JSON.stringify({ log_id: logId }) },
    );
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Failed to acknowledge dead number');
    }
    await this.invalidateCachePattern(`mkt-ops-campaign-${campaignId}`);
    return result.data?.data ?? result.data;
  }
}

export interface CascadeStatus {
  campaignId: string;
  cascadeEnabled: boolean;
  cascadeConfig: any;
  stepsFired: number;
  stepsRemaining: number;
  totalSteps: number;
  contacts: Array<{
    id: string;
    contactDate: string;
    channel: string;
    outcome: string;
    notes: string;
  }>;
}

// ─── Deliverable Construction Types ──────────────────────────────────────

export interface OwnerVoiceProfile {
  id: string;
  campaignId: string;
  person: string | null;
  formality: string | null;
  humor: string | null;
  apologyStyle: string | null;
  signoffStyle: string | null;
  signature: string | null;
  inferredFromCount: number;
  inferredSample: string | null;
  operatorOverrides: Record<string, any> | null;
  createdAt: string;
  updatedAt: string;
}

export interface OwnerVoiceInput {
  person?: string;
  formality?: string;
  humor?: string;
  apologyStyle?: string;
  signoffStyle?: string;
  signature?: string;
}

export interface VoiceInferenceResult {
  person: string;
  formality: string;
  humor: string;
  apologyStyle: string;
  signoffStyle: string;
  signature: string | null;
  inferredFromCount: number;
  inferredSample: string;
}

export interface ReviewSlot {
  id: string;
  deliverableId: string | null;
  campaignId: string;
  platform: string | null;
  reviewText: string | null;
  reviewRating: number | null;
  reviewDate: string | null;
  reviewAuthor: string | null;
  sentiment: string | null;
  theme: string | null;
  isNegativeFirst: boolean;
  responseText: string | null;
  responseSource: string | null;
  responseAiProvider: string | null;
  responseAiModel: string | null;
  responseTokensUsed: number;
  qualityGatePassed: boolean | null;
  qualityGateIssues: string[] | null;
  status: string;
  slotIndex: number;
  createdAt: string;
  updatedAt: string;
}

export interface DeliverableSection {
  id: string;
  deliverableId: string | null;
  campaignId: string;
  sectionType: string | null;
  title: string | null;
  content: string | null;
  source: string | null;
  qualityGatePassed: boolean | null;
  qualityGateIssues: string[] | null;
  status: string;
  sectionIndex: number;
  createdAt: string;
  updatedAt: string;
}

export interface AssemblyStatus {
  ready: boolean;
  totalSlots: number;
  approvedSlots: number;
  draftSlots: number;
  skippedSlots: number;
  totalSections: number;
  approvedSections: number;
  draftSections: number;
  skippedSections: number;
  missingApprovals: string[];
}

export interface RenderResult {
  deliverableId: string;
  pdfPath: string;
  txtPath: string;
  fileName: string;
  fileSize: number;
}

export interface MarketingAlertCustomer {
  id: string;
  email: string;
  name: string;
  customerNumber: string;
  campaignCount: number;
  lastBusinessName: string | null;
}

export interface MarketingAlertHistory {
  id: string;
  type: string;
  title: string;
  body: string | null;
  icon: string | null;
  targetType: 'mkt_direct' | 'mkt_broadcast' | 'mkt_campaign';
  customerId: string | null;
  campaignId: string | null;
  createdAt: string;
  readCount: number;
  dismissedCount: number;
  recipientCount: number;
}

// ====================
// DIAGNOSTIC GALLERY (§12 Sprint 6)
// ====================

export interface GalleryTokenParams {
  expiryDays?: number;
  galleryTitle?: string;
  gallerySubtitle?: string;
  frictionSummary?: Record<string, any>;
  ctaLabel?: string;
}

/**
 * Pre-flight for the Diagnostic Gallery tab: whether a gallery token can be
 * minted, and if not, why. `action` is the operator's next step.
 */
export interface GalleryEligibility {
  eligible: boolean;
  stage: string;
  stageOk: boolean;
  screenshotCount: number;
  hasBusinessAnalysisAudit: boolean;
  hasAcceptedTriage: boolean;
  archetype: string | null;
  reason: 'invalid_stage' | 'no_screenshots' | 'no_business_analysis_audit' | 'archetype_unresolved' | null;
  action: string | null;
}

export interface GalleryToken {
  id: string;
  token: string;
  token_type: string;
  campaign_id: string;
  expires_at: string | null;
  viewed_at: string | null;
  converted_at: string | null;
  gallery_archetype: string | null;
  gallery_title: string | null;
  gallery_subtitle: string | null;
  friction_summary: Record<string, any> | null;
  cta_label: string | null;
  cta_amount_cents: number | null;
  created_at: string;
  short_code?: string | null;
  shortUrl?: string | null;
}

/**
 * Operator-picked QR landing for the postcard composer (Outreach Kit tab).
 * 'auto' keeps the stage-based precedence (claim → portal → gallery → site).
 */
export type MailerQrDestination =
  | 'auto'
  | 'diagnostic_gallery'
  | 'cascade_gallery'
  | 'cascade_confirm'
  | 'claim'
  | 'portal'
  | 'site'
  | 'custom';

/** Resolved QR landing for a mailer — the URL the styled QR encodes. */
export interface MailerQrTarget {
  qrUrl: string;
  qrDestination: Exclude<MailerQrDestination, 'auto'> | 'none';
  ctaLabel: string;
  token: string | null;
  tokenExpiresAt: string | null;
}

/** Sections the letter-size merchant packet would carry — the preview
 *  endpoint's response (no QR mint, no model call). */
export interface MailerPacketPreview {
  demand: {
    campaignId: string;
    impressions28d: number;
    clicks28d: number;
    impressions90d: number;
    queryCount: number;
    topQueries: {
      query: string;
      impressions28d: number;
      clicks28d: number;
      position28d: number | null;
      topPage: string | null;
    }[];
    topPage: string | null;
  } | null;
  brief: {
    pains: { consequence: string; severity: string | null; fix: string | null }[];
    capabilityFits: { capability: string; whyItFits: string; confidence: string }[];
    benefits: string[];
  } | null;
  offers: PacketOffer[];
  offerLadder: OfferLadder;
}

/** Resolved offer on the postcard/packet offer ladder. */
export type OfferTier = 1 | 2 | 3 | 4;
export type OfferTerms = 'free' | 'one_time' | 'monthly' | 'scoped';
export type OfferTierStatus = 'satisfied' | 'eligible' | 'blocked' | 'not_evidenced';

export interface OfferEvidence {
  kind: 'pain' | 'fit' | 'campaign' | 'gate';
  ref: string | null;
  label: string;
}

export interface ResolvedOffer {
  id: string;
  tier: OfferTier;
  name: string;
  priceLabel: string;
  terms: OfferTerms;
  blurb: string;
  postcardLine: string;
  linkPath: string;
  siteCareLabel?: string | null;
  eligible: boolean;
  excluded: boolean;
  blockedReason: string | null;
  score: number;
  evidence: OfferEvidence[];
}

export interface OfferTierRow {
  tier: OfferTier;
  label: string;
  status: OfferTierStatus;
  offers: ResolvedOffer[];
}

export interface OfferLadder {
  tiers: OfferTierRow[];
  offers: ResolvedOffer[];
  recommendedOfferId: string | null;
  effectivePriority: string[];
  savedPriority: string[] | null;
  excluded: string[];
  generatedAt: string;
}

export interface PacketOffer {
  id: string;
  tier: OfferTier;
  name: string;
  priceLabel: string;
  terms: OfferTerms;
  blurb: string;
  postcardLine: string;
  linkPath: string;
  siteCareLabel?: string | null;
}

/** Seed-side artifact inventory for the campaign's linked seed — the
 *  awareness card on the Outreach Kit tab. Kits are absent when their
 *  gate fails (no active claim token / no published report). */
export interface SeedArtifactsSummary {
  seedId: string;
  businessName: string | null;
  placeSlug: string | null;
  seedStatus: string | null;
  claimKit: {
    claimUrl: string;
    shortClaimUrl: string | null;
    expiresAt: string | null;
    variants: { variant: 'mail' | 'walkin' | 'social' | 'email'; qrUrl: string }[];
  } | null;
  reportKit: {
    reportPreviewUrl: string;
    reportVersion: number;
    claimUrl: string;
    channels: { channel: 'phone' | 'email' | 'social' | 'in_person' | 'text'; qrUrl: string }[];
  } | null;
}

/**
 * The `token` payload returned by POST /campaigns/:id/gallery-token —
 * camelCase minted-token view (distinct from the snake_case GalleryToken
 * row shape used by listGalleryTokens).
 */
export interface GeneratedGalleryToken {
  id: string;
  token: string;
  tokenType: string;
  galleryUrl: string;
  shortUrl: string | null;
  shortCode: string | null;
  expiresAt: string;
  createdAt: string;
  archetype: string | null;
  galleryTitle: string | null;
  gallerySubtitle: string | null;
  ctaLabel: string | null;
  ctaAmountCents: number | null;
  screenshotCount: number;
}

export interface GalleryAnalytics {
  campaignId: string;
  totalTokens: number;
  viewedTokens: number;
  totalOpens: number;
  uniqueSessions: number;
  ctaClicks: number;
  ctaCtr: number;
  perToken: Array<{
    tokenId: string;
    archetype: string | null;
    createdAt: string;
    viewedAt: string | null;
    convertedAt: string | null;
    expiresAt: string | null;
    totalEvents: number;
    totalOpens: number;
    uniqueSessions: number;
    totalScreenshotViews: number;
    totalCarouselNavs: number;
    ctaClicks: number;
    ctaHovers: number;
    avgSessionDurationMs: number;
    mobileViews: number;
    desktopViews: number;
    tabletViews: number;
  }>;
}

export interface GalleryDashboard {
  period: { daysBack: number; since: string };
  funnel: {
    totalTokens: number;
    viewedTokens: number;
    convertedTokens: number;
    viewRate: number;
    conversionRate: number;
  };
  totalEvents: number;
  byArchetype: Array<{
    archetype: string;
    totalTokens: number;
    viewedTokens: number;
    convertedTokens: number;
    viewRate: number;
    conversionRate: number;
  }>;
}

// ─── Gallery methods (added to the prototype) ────────────────────────────

// ====================
// INTELLIGENCE PROFILE + RUN TYPES (Sprint 2 — Seek Intelligence Scope)
// ====================

export type IntelligenceFocus = 'emerging' | 'competitive' | 'gold_standards' | 'bronze_standards' | 'proving_ground';
export type IntelligenceCampaignKind = 'discovery' | 'establishment';

// ─── Bronze Reason Catalog (Bronze Standard System — spec §3.5) ──────────

export interface BronzeReason {
  reason_key: string;
  label: string;
  definition: string;
  signals: string[];
  expected_vectors: string[];
  priority: number;
  scope_category_key: string | null;
  scope_city: string | null;
  scope_state: string | null;
  scope_platform: string | null;
  provenance: 'derived' | 'operator_authored';
  introduced_in_revision: number;
  revised_in_revision: number | null;
  deprecated_in_revision: number | null;
  deprecated_reason: string | null;
  superseded_by: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface BronzeReasonInput {
  label: string;
  definition: string;
  signals?: string[];
  expected_vectors?: string[];
  priority?: number;
  scope_category_key?: string | null;
  scope_city?: string | null;
  scope_state?: string | null;
  scope_platform?: 'google' | 'yelp' | 'facebook' | 'bbb' | 'apple_maps' | 'bing' | null;
}

export interface BronzeReasonListResponse {
  reasons: BronzeReason[];
  catalog_revision: number;
}

export interface BronzeUncoveredReason {
  reason_key: string;
  label: string;
  gap_kind: 'never_covered' | 'revised_since_authored';
}

export interface BronzeTestScanResult {
  mode: 'render' | 'validate';
  prompt?: string;
  catalog_revision?: number;
  reason_key?: string;
  covered?: boolean;
  coverage?: Record<string, any> | null;
  profiles_written?: number;
}

export interface BronzeExternalFillSlot {
  business_name: string;
  address?: string | null;
  observed_platform?: 'google' | 'yelp' | 'facebook' | 'bbb' | 'apple_maps' | 'bing' | null;
  category_fit_evidence?: string;
  operational_evidence?: string;
  operational_status?: 'active' | 'likely_active' | 'unable_to_verify' | null;
  discovered_by: 'operator_self_discovery' | 'business_audit';
  discovered_via?: string | null;
  evidence_urls?: string[];
  digital_quality?: 'low' | 'very_low';
  platform_presence?: Record<string, string>;
}
export type IntelligenceMode = 'profile' | 'none';
export type ProfileStatus = 'draft' | 'active' | 'retired';

export interface IntelligenceProfile {
  id: string;
  category_key: string;
  category_name: string;
  version: number;
  intelligence_focus: IntelligenceFocus;
  reference_city: string | null;
  reference_state: string | null;
  reference_platform: string | null;
  configuration_json: Record<string, any>;
  status: ProfileStatus;
  created_at: string;
  updated_at: string;
  /**
   * Draft lists only (`listIntelligenceProfileDrafts`). False when an ACTIVE
   * profile already covers this draft's scope — the row is then a candidate
   * pool / next-version draft from a later scan, not a profile awaiting its
   * first activation. Absent (undefined) on every other read path, so callers
   * must treat `!== false` as "awaiting activation".
   */
  awaiting_activation?: boolean;
}

export interface IntelligenceProfileWithVersions extends IntelligenceProfile {
  versions: IntelligenceProfile[];
}

export interface CoverageSlot {
  // 'enrichment' is coverage-only (directory_enrichment campaigns + rows) —
  // it is not a selectable intelligence_focus on the campaign form.
  focus: IntelligenceFocus | 'enrichment';
  city: string | null;
  state: string | null;
  platform: string | null;
  // Establishment dimension (the top chip of the stacked pair):
  // 'pending'  — no campaign, no profile yet (profile_id is empty).
  // 'inflight' — establishment campaign exists but has not produced a
  //              draft/active profile yet (profile_id holds the campaign id).
  // 'draft'    — draft profile exists (profile_id holds the profile id).
  // 'active'   — active profile exists (profile_id holds the profile id).
  status: 'active' | 'draft' | 'inflight' | 'pending';
  profile_id: string;
  version: number;
  // The establishment campaign covering this position (newest wins) — the
  // completed/draft establishment chip deep-links to it. For bronze city
  // positions it holds the discovery-kind scan that produced the city
  // profile. Null when no campaign is recorded for the position.
  establishment_campaign_id: string | null;
  // Discovery dimension (the bottom chip of the stacked pair):
  // 'pending'  — no discovery campaign yet.
  // 'inflight' — discovery campaign exists but has not executed.
  // 'executed' — discovery campaign has a completed execution and/or an
  //              imported audit (gold_standard_scan / intelligence_discovery).
  discovery_status: 'pending' | 'inflight' | 'executed';
  discovery_campaign_id: string | null;
  // Enrichment provenance (focus='enrichment' only) — when/how the
  // directory_category_enrichment row was written, so a filled chip can be
  // verified against the rendered packet instead of trusted on row
  // existence. trigger_source ∈ campaign_run | manual | on_demand |
  // profile_activated | pg_sweep; rows written outside a campaign run carry
  // a null profile_id/discovery_campaign_id.
  enrichment_at?: string | null;
  enrichment_trigger?: string | null;
  discovery_at?: string | null;
  discovery_trigger?: string | null;
}

export interface CoverageCategory {
  category_key: string;
  category_name: string;
  slots: CoverageSlot[];
}

export interface IntelligenceCoverage {
  categories: CoverageCategory[];
  cities: string[];
}

export interface IntelligenceRun {
  id: string;
  campaign_id: string;
  execution_id: string | null;
  profile_id: string | null;
  profile_version: number | null;
  intelligence_mode: string;
  focus: string;
  prompt_version: number | null;
  prompt_body_hash: string | null;
  candidate_count: number;
  qualifying_count: number;
  hold_count: number;
  metadata: Record<string, any> | null;
  created_at: string;
  updated_at: string;
}

export interface PromptResolution {
  profile_id: string | null;
  profile_version: number | null;
  intelligence_mode: IntelligenceMode;
}

interface MarketingOpsService {
  generateGalleryToken(campaignId: string, params: GalleryTokenParams): Promise<GeneratedGalleryToken>;
  getGalleryEligibility(campaignId: string): Promise<GalleryEligibility>;
  generateMultiGalleryToken(prospectId: string, expiryDays?: number): Promise<GalleryToken>;
  listGalleryTokens(campaignId: string): Promise<GalleryToken[]>;
  getGalleryAnalytics(campaignId: string): Promise<GalleryAnalytics>;
  getGalleryDashboard(daysBack?: number): Promise<GalleryDashboard>;
  uploadDiagnosticScreenshot(
    campaignId: string,
    file: File,
    briefingTopic?: BriefingTopicRef | null,
  ): Promise<MarketingFile>;
  listDiagnosticScreenshots(campaignId: string): Promise<DiagnosticScreenshot[]>;
  updateFileBriefingTopic(
    campaignId: string,
    fileId: string,
    briefingTopic: BriefingTopicRef | null,
  ): Promise<MarketingFile>;
  // Intelligence Profile + Run methods (Sprint 2 — Seek Intelligence Scope)
  listIntelligenceProfiles(focus?: IntelligenceFocus): Promise<IntelligenceProfile[]>;
  listIntelligenceProfileDrafts(focus?: IntelligenceFocus): Promise<IntelligenceProfile[]>;
  getIntelligenceCoverage(): Promise<IntelligenceCoverage>;
  getIntelligenceProfile(id: string): Promise<IntelligenceProfileWithVersions>;
  getIntelligenceProfileVersion(id: string, version: number): Promise<IntelligenceProfile>;
  resolveIntelligenceProfile(category: string, focus?: IntelligenceFocus, city?: string, platform?: string, state?: string): Promise<IntelligenceProfile | null>;
  createIntelligenceProfile(input: {
    categoryKey: string;
    categoryName: string;
    configurationJson: Record<string, any>;
    status?: ProfileStatus;
    intelligenceFocus?: IntelligenceFocus;
    referenceCity?: string | null;
    referenceState?: string | null;
    referencePlatform?: string | null;
  }): Promise<IntelligenceProfile>;
  publishIntelligenceProfile(id: string, input: {
    configurationJson: Record<string, any>;
    categoryName?: string;
  }): Promise<IntelligenceProfile>;
  activateIntelligenceProfileDraft(id: string, version: number): Promise<IntelligenceProfile>;
  updateIntelligenceProfileDraft(id: string, version: number, input: {
    configurationJson: Record<string, any>;
    categoryName?: string;
  }): Promise<IntelligenceProfile>;
  deleteIntelligenceProfileDraft(id: string, version: number): Promise<void>;
  addGoldStandardCandidate(id: string, input: {
    candidate: Record<string, any>;
    platform: string;
    scope?: { city?: string | null; state?: string | null };
  }): Promise<IntelligenceProfile>;
  removeGoldStandardCandidate(id: string, input: {
    businessName: string;
    platform: string;
  }): Promise<IntelligenceProfile>;
  listIntelligenceRuns(campaignId: string): Promise<IntelligenceRun[]>;
  getIntelligenceRun(runId: string): Promise<IntelligenceRun | null>;
  // Bronze Reason Catalog (Bronze Standard System)
  listBronzeReasons(filters?: {
    categoryKey?: string;
    city?: string;
    state?: string;
    platform?: string;
    includeDeprecated?: boolean;
  }): Promise<BronzeReasonListResponse>;
  listUncoveredBronzeReasons(input: {
    categoryKey: string;
    city?: string;
    state?: string;
    platform?: string;
    profileId?: string;
    catalogRevision?: number;
  }): Promise<{ uncovered: BronzeUncoveredReason[]; profile_catalog_revision: number }>;
  createBronzeReason(reasonKey: string, input: BronzeReasonInput): Promise<BronzeReason>;
  updateBronzeReason(reasonKey: string, input: Partial<BronzeReasonInput>): Promise<BronzeReason>;
  deprecateBronzeReason(reasonKey: string, input: {
    deprecated_reason?: string | null;
    superseded_by?: string | null;
  }): Promise<BronzeReason>;
  testScanBronzeReason(reasonKey: string, input: {
    mode: 'render' | 'validate';
    rawOutput?: string;
  }): Promise<BronzeTestScanResult>;
  recordBronzeExternalFill(profileId: string, input: {
    reason_key: string;
    slot: BronzeExternalFillSlot;
  }): Promise<IntelligenceProfile>;
  // Bronze discovery slot fill — direct commit to the ACTIVE profile
  // (version bump per fill), the bronze mirror of gold's /candidates
  // promote/remove. Distinct from recordBronzeExternalFill, which writes a
  // draft-gated §7.3 out-of-loop fill.
  addBronzeReasonFill(profileId: string, input: {
    reason_key: string;
    slot: BronzeExternalFillSlot;
  }): Promise<IntelligenceProfile>;
  removeBronzeReasonFill(profileId: string, input: {
    reason_key: string;
    business_name: string;
    address?: string | null;
  }): Promise<IntelligenceProfile>;
}

MarketingOpsService.prototype.generateGalleryToken = async function (
  this: MarketingOpsService,
  campaignId: string,
  params: GalleryTokenParams,
): Promise<GeneratedGalleryToken> {
  // The API schema (galleryTokenCreateSchema) is snake_case — the params
  // interface is camelCase, so translate here or every field is silently
  // dropped and the archetype defaults apply.
  const result = await this.makeDefaultRequest<any>(
    `${BASE_URL}/campaigns/${campaignId}/gallery-token`,
    {
      method: 'POST',
      body: JSON.stringify({
        expires_in_days: params.expiryDays,
        gallery_title: params.galleryTitle,
        gallery_subtitle: params.gallerySubtitle,
        friction_summary: params.frictionSummary,
        cta_label: params.ctaLabel,
      }),
    },
    undefined,
    0,
  );
  if (!result.success) {
    throw new Error(typeof result.error === 'string' ? result.error : 'Failed to generate gallery token');
  }
  await this.invalidateCachePattern(`mkt-ops-campaign-${campaignId}`);
  // The pay-links list powers listGalleryTokens — clear its cached entry or
  // the post-generate refetch serves a stale list and the new token never
  // appears in the panel.
  await this.invalidateCachePattern(`mkt-ops-gallery-tokens-${campaignId}`);
  const body = result.data?.data ?? result.data;
  return body?.token ?? body;
};

MarketingOpsService.prototype.getGalleryEligibility = async function (
  this: MarketingOpsService,
  campaignId: string,
): Promise<GalleryEligibility> {
  // ttl 0 — eligibility reflects live audit/screenshot state.
  const result = await this.makeDefaultRequest<any>(
    `${BASE_URL}/campaigns/${campaignId}/gallery-eligibility`,
    { method: 'GET' },
    undefined,
    0,
  );
  if (!result.success) {
    throw new Error(typeof result.error === 'string' ? result.error : 'Failed to resolve gallery eligibility');
  }
  return result.data?.data ?? result.data;
};

// ─── Multi-Diagnostic Gallery (Sprint 2 — Multi-Archetype) ───────────────

MarketingOpsService.prototype.generateMultiGalleryToken = async function (
  this: MarketingOpsService,
  prospectId: string,
  expiryDays: number = 7,
): Promise<GalleryToken> {
  const result = await this.makeDefaultRequest<any>(
    `${BASE_URL}/prospects/${prospectId}/multi-gallery-token`,
    { method: 'POST', body: JSON.stringify({ expires_in_days: expiryDays }) },
    undefined,
    0,
  );
  if (!result.success) {
    throw new Error(typeof result.error === 'string' ? result.error : 'Failed to generate multi-gallery token');
  }
  return result.data?.data ?? result.data;
};

MarketingOpsService.prototype.listGalleryTokens = async function (
  this: MarketingOpsService,
  campaignId: string,
): Promise<GalleryToken[]> {
  // Reuse the existing pay-links list endpoint, filtered client-side by token_type.
  // The endpoint responds { success, campaign, tokens } with camelCase rows —
  // map them into the snake_case GalleryToken shape the panel renders.
  const result = await this.makeDefaultRequest<any>(
    `${BASE_URL}/campaigns/${campaignId}/pay-links`,
    {},
    `mkt-ops-gallery-tokens-${campaignId}`,
    this.cacheTTL,
  );
  if (!result.success) {
    throw new Error(typeof result.error === 'string' ? result.error : 'Failed to fetch gallery tokens');
  }
  const body = result.data?.data ?? result.data;
  const rows = Array.isArray(body) ? body : Array.isArray(body?.tokens) ? body.tokens : [];
  return rows
    .filter((t: any) => (t.tokenType ?? t.token_type) === 'diagnostic_gallery')
    .map((t: any): GalleryToken => ({
      id: t.id,
      token: t.token,
      token_type: t.tokenType ?? t.token_type,
      campaign_id: campaignId,
      expires_at: t.expiresAt ?? t.expires_at ?? null,
      viewed_at: t.viewedAt ?? t.viewed_at ?? null,
      converted_at: t.convertedAt ?? t.converted_at ?? null,
      gallery_archetype: t.galleryArchetype ?? t.gallery_archetype ?? null,
      gallery_title: t.galleryTitle ?? t.gallery_title ?? null,
      gallery_subtitle: t.gallerySubtitle ?? t.gallery_subtitle ?? null,
      friction_summary: t.frictionSummary ?? t.friction_summary ?? null,
      cta_label: t.ctaLabel ?? t.cta_label ?? null,
      cta_amount_cents: t.ctaAmountCents ?? t.cta_amount_cents ?? null,
      created_at: t.createdAt ?? t.created_at,
      short_code: t.shortCode ?? t.short_code ?? null,
      shortUrl: t.shortUrl ?? null,
    }));
};

MarketingOpsService.prototype.getGalleryAnalytics = async function (
  this: MarketingOpsService,
  campaignId: string,
): Promise<GalleryAnalytics> {
  const result = await this.makeDefaultRequest<any>(
    `${BASE_URL}/campaigns/${campaignId}/gallery-analytics`,
    {},
    `mkt-ops-gallery-analytics-${campaignId}`,
    0,
  );
  if (!result.success) {
    throw new Error(typeof result.error === 'string' ? result.error : 'Failed to fetch gallery analytics');
  }
  return result.data?.data ?? result.data;
};

MarketingOpsService.prototype.getGalleryDashboard = async function (
  this: MarketingOpsService,
  daysBack: number = 30,
): Promise<GalleryDashboard> {
  const result = await this.makeDefaultRequest<any>(
    `${BASE_URL}/gallery-analytics/dashboard?daysBack=${daysBack}`,
    {},
    `mkt-ops-gallery-dashboard-${daysBack}`,
    0,
  );
  if (!result.success) {
    throw new Error(typeof result.error === 'string' ? result.error : 'Failed to fetch gallery dashboard');
  }
  return result.data?.data ?? result.data;
};

/** Read a File into a base64 data URL — the fallback when the canvas pass fails. */
function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

/**
 * Encode a picked screenshot for upload — the same shape the seed-page /
 * directory photo flows send: a canvas re-encode carried as a base64 dataUrl
 * in a JSON body rather than a multipart file part.
 *
 * The browser declares file.type from the extension, so a JPEG renamed .png
 * arrives mislabeled; the canvas pass produces honest bytes, strips EXIF, and
 * caps dimensions. On any processing failure we fall back to the raw bytes as
 * a dataUrl and let the API's magic-byte sniff keep the stored metadata honest.
 */
async function encodeScreenshotPayload(
  file: File,
): Promise<{ dataUrl: string; contentType: string; fileName: string }> {
  if (typeof document !== 'undefined') {
    try {
      const result = await uploadImage(file, ImageUploadPresets.diagnostic);
      if (!result.error && result.dataUrl) {
        const ext = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp' }[result.contentType] || '';
        const baseName = file.name.replace(/\.[^.]+$/, '') || 'screenshot';
        return { dataUrl: result.dataUrl, contentType: result.contentType, fileName: `${baseName}${ext}` };
      }
    } catch {
      // fall through to the raw read
    }
  }
  return {
    dataUrl: await readFileAsDataUrl(file),
    contentType: file.type || 'application/octet-stream',
    fileName: file.name || 'screenshot',
  };
}

MarketingOpsService.prototype.uploadDiagnosticScreenshot = async function (
  this: MarketingOpsService,
  campaignId: string,
  file: File,
  briefingTopic?: BriefingTopicRef | null,
): Promise<MarketingFile> {
  const payload = await encodeScreenshotPayload(file);

  const result = await this.makeDefaultRequest<any>(
    `${BASE_URL}/${campaignId}/files/upload`,
    {
      method: 'POST',
      body: JSON.stringify(briefingTopic ? { ...payload, briefingTopic } : payload),
    },
    undefined,
    0,
  );
  if (!result.success) {
    throw new Error(typeof result.error === 'string' ? result.error : 'Failed to upload screenshot');
  }
  await this.invalidateCachePattern(`mkt-ops-files-${campaignId}`);
  await this.invalidateCachePattern(`mkt-ops-campaign-${campaignId}`);
  return result.data?.data ?? result.data;
};

MarketingOpsService.prototype.updateFileBriefingTopic = async function (
  this: MarketingOpsService,
  campaignId: string,
  fileId: string,
  briefingTopic: BriefingTopicRef | null,
): Promise<MarketingFile> {
  const result = await this.makeDefaultRequest<any>(
    `${BASE_URL}/${campaignId}/files/${fileId}/topic`,
    {
      method: 'PATCH',
      body: JSON.stringify({ briefingTopic }),
    },
    undefined,
    0,
  );
  if (!result.success) {
    throw new Error(typeof result.error === 'string' ? result.error : 'Failed to update screenshot topic');
  }
  await this.invalidateCachePattern(`mkt-ops-files-${campaignId}`);
  await this.invalidateCachePattern(`mkt-ops-campaign-${campaignId}`);
  return result.data?.data ?? result.data;
};

MarketingOpsService.prototype.listDiagnosticScreenshots = async function (
  this: MarketingOpsService,
  campaignId: string,
): Promise<DiagnosticScreenshot[]> {
  // ttl 0 — signed URLs expire after 5 min, so this must never be cached.
  const result = await this.makeDefaultRequest<any>(
    `${BASE_URL}/${campaignId}/files/diagnostic-screenshots`,
    {},
    undefined,
    0,
  );
  if (!result.success) {
    throw new Error(typeof result.error === 'string' ? result.error : 'Failed to fetch screenshots');
  }
  const data = result.data?.data ?? result.data;
  return Array.isArray(data) ? data : [];
};

// ─── Intelligence Profile Methods (Sprint 2 — Seek Intelligence Scope) ────

MarketingOpsService.prototype.listIntelligenceProfiles = async function (focus?: IntelligenceFocus): Promise<IntelligenceProfile[]> {
  const query = focus ? `?focus=${focus}` : '';
  const cacheKey = focus ? `mkt-ops-intel-profiles-${focus}` : 'mkt-ops-intel-profiles';
  const result = await this.makeDefaultRequest<any>(
    `${BASE_URL}/intelligence-profiles${query}`,
    {},
    cacheKey,
    this.cacheTTL,
  );
  if (!result.success) {
    throw new Error(typeof result.error === 'string' ? result.error : 'Failed to list intelligence profiles');
  }
  const data = result.data?.data ?? result.data;
  return Array.isArray(data) ? data : (data?.items ?? []);
};

MarketingOpsService.prototype.listIntelligenceProfileDrafts = async function (focus?: IntelligenceFocus): Promise<IntelligenceProfile[]> {
  const query = focus ? `?focus=${focus}` : '';
  const cacheKey = focus ? `mkt-ops-intel-profile-drafts-${focus}` : 'mkt-ops-intel-profile-drafts';
  const result = await this.makeDefaultRequest<any>(
    `${BASE_URL}/intelligence-profiles/drafts${query}`,
    {},
    cacheKey,
    this.cacheTTL,
  );
  if (!result.success) {
    throw new Error(typeof result.error === 'string' ? result.error : 'Failed to list intelligence profile drafts');
  }
  const data = result.data?.data ?? result.data;
  return Array.isArray(data) ? data : (data?.items ?? []);
};

MarketingOpsService.prototype.getIntelligenceCoverage = async function (): Promise<IntelligenceCoverage> {
  const result = await this.makeDefaultRequest<any>(
    `${BASE_URL}/intelligence-profiles/coverage`,
    {},
    'mkt-ops-intel-coverage',
    0,
  );
  if (!result.success) {
    throw new Error(typeof result.error === 'string' ? result.error : 'Failed to load intelligence coverage');
  }
  return result.data?.data ?? result.data;
};

MarketingOpsService.prototype.getIntelligenceProfile = async function (id: string): Promise<IntelligenceProfileWithVersions> {
  const result = await this.makeDefaultRequest<any>(
    `${BASE_URL}/intelligence-profiles/${id}`,
    {},
    `mkt-ops-intel-profile-${id}`,
    this.cacheTTL,
  );
  if (!result.success) {
    throw new Error(typeof result.error === 'string' ? result.error : 'Failed to fetch intelligence profile');
  }
  return result.data?.data ?? result.data;
};

MarketingOpsService.prototype.getIntelligenceProfileVersion = async function (id: string, version: number): Promise<IntelligenceProfile> {
  const result = await this.makeDefaultRequest<any>(
    `${BASE_URL}/intelligence-profiles/${id}/${version}`,
    {},
    `mkt-ops-intel-profile-${id}-v${version}`,
    this.cacheTTL,
  );
  if (!result.success) {
    throw new Error(typeof result.error === 'string' ? result.error : 'Failed to fetch intelligence profile version');
  }
  return result.data?.data ?? result.data;
};

MarketingOpsService.prototype.resolveIntelligenceProfile = async function (category: string, focus?: IntelligenceFocus, city?: string, platform?: string, state?: string): Promise<IntelligenceProfile | null> {
  const params = new URLSearchParams();
  if (focus) params.set('focus', focus);
  if (city) params.set('city', city);
  if (state) params.set('state', state);
  if (platform) params.set('platform', platform);
  const query = params.toString() ? `?${params.toString()}` : '';
  const result = await this.makeDefaultRequest<any>(
    `${BASE_URL}/intelligence-profiles/resolve/${encodeURIComponent(category)}${query}`,
    {},
    `mkt-ops-intel-profile-resolve-${category}-${focus ?? 'any'}-${city ?? 'any'}-${state ?? 'any'}-${platform ?? 'any'}`,
    0,
  );
  if (!result.success) {
    throw new Error(typeof result.error === 'string' ? result.error : 'Failed to resolve intelligence profile');
  }
  // The resolve endpoint wraps as { success, data: profile | null }.
  // When no profile is found, data is explicitly null. The standard
  // `result.data?.data ?? result.data` unwrap would fall back to the
  // wrapper object (truthy but no id/version), causing the panel to
  // render a phantom profile. Use explicit null-coalescing instead.
  return result.data?.data ?? null;
};

MarketingOpsService.prototype.createIntelligenceProfile = async function (input: {
  categoryKey: string;
  categoryName: string;
  configurationJson: Record<string, any>;
  status?: ProfileStatus;
  intelligenceFocus?: IntelligenceFocus;
  referenceCity?: string | null;
  referenceState?: string | null;
  referencePlatform?: string | null;
}): Promise<IntelligenceProfile> {
  const result = await this.makeDefaultRequest<any>(
    `${BASE_URL}/intelligence-profiles`,
    { method: 'POST', body: JSON.stringify(input) },
    'mkt-ops-intel-profile-create',
    0,
  );
  if (!result.success) {
    throw new Error(typeof result.error === 'string' ? result.error : 'Failed to create intelligence profile');
  }
  await this.invalidateCachePattern('mkt-ops-intel-profile');
  return result.data?.data ?? result.data;
};

MarketingOpsService.prototype.publishIntelligenceProfile = async function (id: string, input: {
  configurationJson: Record<string, any>;
  categoryName?: string;
}): Promise<IntelligenceProfile> {
  const result = await this.makeDefaultRequest<any>(
    `${BASE_URL}/intelligence-profiles/${id}/publish`,
    { method: 'POST', body: JSON.stringify(input) },
    'mkt-ops-intel-profile-publish',
    0,
  );
  if (!result.success) {
    throw new Error(typeof result.error === 'string' ? result.error : 'Failed to publish intelligence profile');
  }
  await this.invalidateCachePattern('mkt-ops-intel-profile');
  return result.data?.data ?? result.data;
};

MarketingOpsService.prototype.activateIntelligenceProfileDraft = async function (id: string, version: number): Promise<IntelligenceProfile> {
  const result = await this.makeDefaultRequest<any>(
    `${BASE_URL}/intelligence-profiles/${id}/${version}/activate`,
    { method: 'POST', body: '{}' },
    'mkt-ops-intel-profile-activate',
    0,
  );
  if (!result.success) {
    throw new Error(typeof result.error === 'string' ? result.error : 'Failed to activate intelligence profile draft');
  }
  await this.invalidateCachePattern('mkt-ops-intel-profile');
  return result.data?.data ?? result.data;
};

MarketingOpsService.prototype.updateIntelligenceProfileDraft = async function (id: string, version: number, input: {
  configurationJson: Record<string, any>;
  categoryName?: string;
}): Promise<IntelligenceProfile> {
  const result = await this.makeDefaultRequest<any>(
    `${BASE_URL}/intelligence-profiles/${id}/${version}`,
    { method: 'PATCH', body: JSON.stringify(input) },
    `mkt-ops-intel-profile-update-${id}-${version}`,
    0,
  );
  if (!result.success) {
    throw new Error(typeof result.error === 'string' ? result.error : 'Failed to update intelligence profile draft');
  }
  await this.invalidateCachePattern('mkt-ops-intel-profile');
  return result.data?.data ?? result.data;
};

MarketingOpsService.prototype.deleteIntelligenceProfileDraft = async function (id: string, version: number): Promise<void> {
  const result = await this.makeDefaultRequest<any>(
    `${BASE_URL}/intelligence-profiles/${id}/${version}`,
    { method: 'DELETE' },
    `mkt-ops-intel-profile-delete-${id}-${version}`,
    0,
  );
  if (!result.success) {
    throw new Error(typeof result.error === 'string' ? result.error : 'Failed to delete intelligence profile draft');
  }
  await this.invalidateCachePattern('mkt-ops-intel-profile');
};

MarketingOpsService.prototype.addGoldStandardCandidate = async function (id: string, input: {
  candidate: Record<string, any>;
  platform: string;
  scope?: { city?: string | null; state?: string | null };
}): Promise<IntelligenceProfile> {
  const result = await this.makeDefaultRequest<any>(
    `${BASE_URL}/intelligence-profiles/${id}/candidates`,
    { method: 'POST', body: JSON.stringify(input) },
    'mkt-ops-intel-profile-add-candidate',
    0,
  );
  if (!result.success) {
    throw new Error(typeof result.error === 'string' ? result.error : 'Failed to promote gold-standard candidate');
  }
  await this.invalidateCachePattern('mkt-ops-intel-profile');
  return result.data?.data ?? result.data;
};

MarketingOpsService.prototype.removeGoldStandardCandidate = async function (id: string, input: {
  businessName: string;
  platform: string;
}): Promise<IntelligenceProfile> {
  const params = new URLSearchParams({
    businessName: input.businessName,
    platform: input.platform,
  });
  const result = await this.makeDefaultRequest<any>(
    `${BASE_URL}/intelligence-profiles/${id}/candidates?${params.toString()}`,
    { method: 'DELETE' },
    'mkt-ops-intel-profile-remove-candidate',
    0,
  );
  if (!result.success) {
    throw new Error(typeof result.error === 'string' ? result.error : 'Failed to remove gold-standard candidate');
  }
  await this.invalidateCachePattern('mkt-ops-intel-profile');
  return result.data?.data ?? result.data;
};

// ─── Intelligence Run Methods ─────────────────────────────────────────────

MarketingOpsService.prototype.listIntelligenceRuns = async function (campaignId: string): Promise<IntelligenceRun[]> {
  const result = await this.makeDefaultRequest<any>(
    `${BASE_URL}/intelligence-runs?campaignId=${encodeURIComponent(campaignId)}`,
    {},
    `mkt-ops-intel-runs-${campaignId}`,
    0,
  );
  if (!result.success) {
    throw new Error(typeof result.error === 'string' ? result.error : 'Failed to list intelligence runs');
  }
  const data = result.data?.data ?? result.data;
  return Array.isArray(data) ? data : (data?.items ?? []);
};

MarketingOpsService.prototype.getIntelligenceRun = async function (runId: string): Promise<IntelligenceRun | null> {
  const result = await this.makeDefaultRequest<any>(
    `${BASE_URL}/intelligence-runs/${runId}`,
    {},
    `mkt-ops-intel-run-${runId}`,
    this.cacheTTL,
  );
  if (!result.success) {
    throw new Error(typeof result.error === 'string' ? result.error : 'Failed to fetch intelligence run');
  }
  return result.data?.data ?? result.data;
};

// ─── Bronze Reason Catalog Methods (Bronze Standard System) ──────────────

MarketingOpsService.prototype.listBronzeReasons = async function (
  this: MarketingOpsService,
  filters: {
    categoryKey?: string;
    city?: string;
    state?: string;
    platform?: string;
    includeDeprecated?: boolean;
  } = {},
): Promise<BronzeReasonListResponse> {
  const params = new URLSearchParams();
  if (filters.categoryKey) params.set('categoryKey', filters.categoryKey);
  if (filters.city) params.set('city', filters.city);
  if (filters.state) params.set('state', filters.state);
  if (filters.platform) params.set('platform', filters.platform);
  if (filters.includeDeprecated) params.set('includeDeprecated', 'true');
  const query = params.toString() ? `?${params.toString()}` : '';
  const result = await this.makeDefaultRequest<any>(
    `${BASE_URL}/bronze-reasons${query}`,
    {},
    `mkt-ops-bronze-reasons-${params.toString()}`,
    0,
  );
  if (!result.success) {
    throw new Error(typeof result.error === 'string' ? result.error : 'Failed to list bronze reasons');
  }
  const data = result.data?.data ?? result.data;
  return { reasons: data?.reasons ?? [], catalog_revision: data?.catalog_revision ?? 0 };
};

MarketingOpsService.prototype.listUncoveredBronzeReasons = async function (
  this: MarketingOpsService,
  input: {
    categoryKey: string;
    city?: string;
    state?: string;
    platform?: string;
    profileId?: string;
    catalogRevision?: number;
  },
): Promise<{ uncovered: BronzeUncoveredReason[]; profile_catalog_revision: number }> {
  const params = new URLSearchParams({ categoryKey: input.categoryKey });
  if (input.city) params.set('city', input.city);
  if (input.state) params.set('state', input.state);
  if (input.platform) params.set('platform', input.platform);
  if (input.profileId) params.set('profileId', input.profileId);
  if (input.catalogRevision !== undefined) params.set('catalogRevision', String(input.catalogRevision));
  const result = await this.makeDefaultRequest<any>(
    `${BASE_URL}/bronze-reasons/uncovered?${params.toString()}`,
    {},
    `mkt-ops-bronze-uncovered-${params.toString()}`,
    0,
  );
  if (!result.success) {
    throw new Error(typeof result.error === 'string' ? result.error : 'Failed to list uncovered bronze reasons');
  }
  const data = result.data?.data ?? result.data;
  return { uncovered: data?.uncovered ?? [], profile_catalog_revision: data?.profile_catalog_revision ?? 0 };
};

MarketingOpsService.prototype.createBronzeReason = async function (
  this: MarketingOpsService,
  reasonKey: string,
  input: BronzeReasonInput,
): Promise<BronzeReason> {
  const result = await this.makeDefaultRequest<any>(
    `${BASE_URL}/bronze-reasons`,
    { method: 'POST', body: JSON.stringify({ reason_key: reasonKey, ...input }) },
    undefined,
    0,
  );
  if (!result.success) {
    throw new Error(
      typeof result.error === 'string' ? result.error : (result.error?.message ?? 'Failed to create bronze reason'),
    );
  }
  await this.invalidateCachePattern('mkt-ops-bronze-reasons');
  return result.data?.data ?? result.data;
};

MarketingOpsService.prototype.updateBronzeReason = async function (
  this: MarketingOpsService,
  reasonKey: string,
  input: Partial<BronzeReasonInput>,
): Promise<BronzeReason> {
  const result = await this.makeDefaultRequest<any>(
    `${BASE_URL}/bronze-reasons/${encodeURIComponent(reasonKey)}`,
    { method: 'PUT', body: JSON.stringify(input) },
    undefined,
    0,
  );
  if (!result.success) {
    throw new Error(typeof result.error === 'string' ? result.error : 'Failed to update bronze reason');
  }
  await this.invalidateCachePattern('mkt-ops-bronze-reasons');
  return result.data?.data ?? result.data;
};

MarketingOpsService.prototype.deprecateBronzeReason = async function (
  this: MarketingOpsService,
  reasonKey: string,
  input: { deprecated_reason?: string | null; superseded_by?: string | null },
): Promise<BronzeReason> {
  const result = await this.makeDefaultRequest<any>(
    `${BASE_URL}/bronze-reasons/${encodeURIComponent(reasonKey)}/deprecate`,
    { method: 'POST', body: JSON.stringify(input) },
    undefined,
    0,
  );
  if (!result.success) {
    throw new Error(typeof result.error === 'string' ? result.error : 'Failed to deprecate bronze reason');
  }
  await this.invalidateCachePattern('mkt-ops-bronze-reasons');
  return result.data?.data ?? result.data;
};

MarketingOpsService.prototype.testScanBronzeReason = async function (
  this: MarketingOpsService,
  reasonKey: string,
  input: { mode: 'render' | 'validate'; rawOutput?: string },
): Promise<BronzeTestScanResult> {
  const result = await this.makeDefaultRequest<any>(
    `${BASE_URL}/bronze-reasons/${encodeURIComponent(reasonKey)}/test-scan`,
    { method: 'POST', body: JSON.stringify(input) },
    undefined,
    0,
  );
  if (!result.success) {
    const errMsg = typeof result.error === 'string' ? result.error : 'Bronze test scan failed';
    const err = new Error(errMsg) as any;
    err.issues = (result.data as any)?.issues ?? (result as any).issues;
    throw err;
  }
  return result.data?.data ?? result.data;
};

MarketingOpsService.prototype.recordBronzeExternalFill = async function (
  this: MarketingOpsService,
  profileId: string,
  input: { reason_key: string; slot: BronzeExternalFillSlot },
): Promise<IntelligenceProfile> {
  const result = await this.makeDefaultRequest<any>(
    `${BASE_URL}/intelligence-profiles/${encodeURIComponent(profileId)}/bronze-fill`,
    { method: 'POST', body: JSON.stringify(input) },
    undefined,
    0,
  );
  if (!result.success) {
    throw new Error(typeof result.error === 'string' ? result.error : 'Failed to record bronze external fill');
  }
  await this.invalidateCachePattern('mkt-ops-intel-profiles');
  return result.data?.data ?? result.data;
};

MarketingOpsService.prototype.addBronzeReasonFill = async function (
  this: MarketingOpsService,
  profileId: string,
  input: { reason_key: string; slot: BronzeExternalFillSlot },
): Promise<IntelligenceProfile> {
  const result = await this.makeDefaultRequest<any>(
    `${BASE_URL}/intelligence-profiles/${encodeURIComponent(profileId)}/bronze-slots`,
    { method: 'POST', body: JSON.stringify(input) },
    undefined,
    0,
  );
  if (!result.success) {
    throw new Error(typeof result.error === 'string' ? result.error : 'Failed to fill bronze reason slot');
  }
  await this.invalidateCachePattern('mkt-ops-intel-profiles');
  return result.data?.data ?? result.data;
};

MarketingOpsService.prototype.removeBronzeReasonFill = async function (
  this: MarketingOpsService,
  profileId: string,
  input: { reason_key: string; business_name: string; address?: string | null },
): Promise<IntelligenceProfile> {
  const params = new URLSearchParams({ reason_key: input.reason_key, business_name: input.business_name });
  if (input.address) params.set('address', input.address);
  const result = await this.makeDefaultRequest<any>(
    `${BASE_URL}/intelligence-profiles/${encodeURIComponent(profileId)}/bronze-slots?${params.toString()}`,
    { method: 'DELETE' },
    undefined,
    0,
  );
  if (!result.success) {
    throw new Error(typeof result.error === 'string' ? result.error : 'Failed to remove bronze reason slot');
  }
  await this.invalidateCachePattern('mkt-ops-intel-profiles');
  return result.data?.data ?? result.data;
};

const marketingOpsService = MarketingOpsService.getInstance();
export { marketingOpsService, MarketingOpsService };
export default marketingOpsService;

// ─── Cascade status (consumed by CascadePanel) ────────────────────────────

export interface CascadeStatus {
  campaignId: string;
  cascadeEnabled: boolean;
  cascadeConfig: any;
  stepsFired: number;
  stepsRemaining: number;
  totalSteps: number;
  contacts: Array<{
    id: string;
    contactDate: string;
    channel: string;
    outcome: string;
    notes: string;
  }>;
}

// ─── Signal registry + triage methods (Sprint 3.5) ───────────────────────

export interface SignalRegistryEntry {
  id: string;
  code: string;
  family: string;
  label: string;
  description?: string | null;
  detectionSource: 'model_emitted' | 'derived' | 'operator_input';
  /** Playbook code whose `any` evidence pool this signal joins (migration 308). */
  primaryPlaybook?: string | null;
  /** Declared fallback playbook when no playbook's rules match. */
  secondaryPlaybook?: string | null;
  isActive: boolean;
}

// ─── Signal capture inventory (migration 384) ────────────────────────────

/** Operator action taxonomy — duplicated from the API route constant
 *  (SIGNAL_ACTION_CATEGORIES in marketing-ops.ts); the API module isn't
 *  importable from web. Keep in sync. */
export const SIGNAL_ACTION_CATEGORIES = [
  'outreach_sent',
  'pitch_material',
  'fix_in_progress',
  'fix_verified',
  'monitoring',
  'not_actionable',
  'other',
] as const;
export type SignalActionCategory = (typeof SIGNAL_ACTION_CATEGORIES)[number];

export const SIGNAL_ACTION_CATEGORY_LABELS: Record<SignalActionCategory, string> = {
  outreach_sent: 'Outreach sent',
  pitch_material: 'Used in pitch',
  fix_in_progress: 'Fix in progress',
  fix_verified: 'Fix verified',
  monitoring: 'Monitoring',
  not_actionable: 'Not actionable',
  other: 'Other',
};

export interface SignalCaptureEvidence {
  narrative: string | null;
  opportunity: string | null;
  evidence_citation: string | null;
  platforms: string[] | null;
  mechanical: {
    website_url?: string;
    host_class?: string;
    issue_texts?: string[];
    conversion_opportunities?: string[];
    checklist_evidence?: string;
    review_metrics?: Record<string, unknown>;
    negative_review_examples?: unknown[];
    nap_excerpt?: Record<string, unknown>;
    platform_excerpts?: Record<string, unknown>;
    gap_descriptions?: string[];
    market_opportunities?: string[];
    outreach_evidence?: string[];
    [key: string]: unknown;
  };
  context_quality: 'authored' | 'mechanical' | 'bare';
  /** Sighting history — one entry per audit import that detected this signal.
   *  Empty on rows captured before occurrence tracking shipped. */
  occurrences?: SignalOccurrence[];
}

export interface SignalOccurrence {
  audit_id: string;
  seen_at: string;
  quality: string;
  lane: string;
}

export interface HostRegistryRow {
  id: string;
  host: string;
  host_class: 'builder_subdomain' | 'social_platform';
  active: boolean;
  notes: string | null;
  first_seen_campaign_id: string | null;
  added_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface SignalCaptureRow {
  id: string;
  signal_code: string;
  campaign_id: string;
  audit_id: string | null;
  business_prospect_id: string | null;
  source: 'model_emitted' | 'derived';
  subject_url: string | null;
  evidence: SignalCaptureEvidence | null;
  context_quality: 'authored' | 'mechanical' | 'bare';
  first_seen_at: string;
  last_seen_at: string;
  last_audit_id: string | null;
  audit_count: number;
  status: 'open' | 'stale';
  acted_at: string | null;
  acted_by: string | null;
  action_category: SignalActionCategory | null;
  action_note: string | null;
  mkt_campaigns_list?: {
    id: string;
    business_name: string | null;
    city: string | null;
    state: string | null;
    category: string | null;
    business_prospect_id: string | null;
  } | null;
}

export interface DetectedSignal {
  code: string;
  label: string;
  family: string;
  contributedToRule: boolean;
  /** 'discovery_scan' = translated from Category Discovery evidence
   *  (partial-verdict lane); absent = audit/campaign-field extraction. */
  origin?: 'discovery_scan';
}

export interface TriageSourceAudit {
  id: string;
  platform: string;
  createdAt: string;
  /** audit_metadata.source for stub audits ('discovery_scan',
   *  'manual_queue', 'queue_promotion', 'derived_from_parent'); null on
   *  real audit imports. */
  auditSource: string | null;
}

export interface TriageResult {
  id: string;
  campaignId: string;
  recommendedPlaybook: {
    id: string;
    code: string;
    name: string;
    category: string;
    archetype: string;
    archetypeLabel: string;
    fitdOfferTitle: string;
    fitdDefaultFeeCents: number;
    retainerPitchTitle: string;
    retainerFeeCents: number;
    previewDeliverableType?: string | null;
  };
  overriddenPlaybook: TriageResult['recommendedPlaybook'] | null;
  confidenceScore: number;
  triageReasoning: string;
  detectedSignals: DetectedSignal[];
  isOperatorAccepted: boolean | null;
  evaluatedAt: string;
  /** Two-lane triage: 'full' = evaluated from a real business_analysis audit;
   *  'partial' = evaluated from a stub audit (discovery scan, queue
   *  promotion, derive) or campaign fields only. */
  verdict: 'partial' | 'full';
  sourceAudit: TriageSourceAudit | null;
}

// ─── Playbook catalog types (Sprint 4) ───────────────────────────────────

export interface MatchingRules {
  any: string[];
  all: string[];
  none: string[];
  dual: { groupA: string[]; groupB: string[] } | null;
  confidence: number;
}

export interface PlaybookCatalogEntry {
  id: string;
  code: string;
  name: string;
  category: string;
  archetype: string;
  archetypeLabel: string;
  description: string | null;
  matchingRules: MatchingRules;
  priorityRank: number;
  fitdOfferTitle: string;
  fitdDefaultFeeCents: number;
  retainerPitchTitle: string;
  retainerFeeCents: number;
  openerPromptTemplateId: string | null;
  previewDeliverableType: string | null;
  isActive: boolean;
}

export interface PlaybookCreateInput {
  code: string;
  name: string;
  category: string;
  archetype: string;
  description?: string;
  matching_rules?: MatchingRules;
  priority_rank?: number;
  fitd_offer_title: string;
  fitd_default_fee_cents: number;
  retainer_pitch_title: string;
  retainer_fee_cents: number;
  opener_prompt_template_id?: string;
  preview_deliverable_type?: string;
  is_active?: boolean;
}

// ─── Playbook checklist types (Operator Checklist Sprint) ────────────────

export const CHECKLIST_STEP_TYPES = ['manual', 'url_check', 'internal_link', 'ai_prompt', 'deliverable', 'outreach', 'credentials'] as const;
export type ChecklistStepType = (typeof CHECKLIST_STEP_TYPES)[number];

// ─── Internal-link named target registry (bridge sprint) ────────────────
// Must match PlaybookChecklistService.INTERNAL_LINK_TARGETS on the backend.

export const INTERNAL_LINK_TARGETS = [
  'openers_workspace',
  'deliverables',
  'gallery',
  'campaign_tab',
  'recovery_detail',
  'intake_form',
  // Migration 262 — proving-ground cockpit surfaces (spec §4.3)
  'proving_ground_worklist',
  'seed_claim_kit',
  // Generic PG cockpit section link (params.section picks the panel)
  'proving_ground_section',
] as const;
export type InternalLinkTarget = (typeof INTERNAL_LINK_TARGETS)[number];

export const INTERNAL_LINK_TARGET_LABELS: Record<InternalLinkTarget, string> = {
  openers_workspace: 'Openers Workspace',
  deliverables: 'Deliverable Construction',
  gallery: 'Diagnostic Gallery',
  campaign_tab: 'Campaign Tab',
  recovery_detail: 'Recovery Detail',
  intake_form: 'Intake Form',
  proving_ground_worklist: 'Proving Ground Worklist',
  seed_claim_kit: 'Seed Claim Kit / Worklist',
  proving_ground_section: 'Proving Ground Section',
};

// ─── Outreach kind (bridge sprint) ───────────────────────────────────────

export const OUTREACH_KINDS = ['generic', 'opener', 'follow_up', 'pitch', 'contact_log'] as const;
export type OutreachKind = (typeof OUTREACH_KINDS)[number];

export const OUTREACH_KIND_LABELS: Record<OutreachKind, string> = {
  generic: 'Generic (manual only)',
  opener: 'Opener',
  follow_up: 'Follow-up',
  pitch: 'Pitch',
  contact_log: 'Contact Log',
};

export const SUGGESTION_KINDS = ['add', 'modify', 'remove'] as const;
export type SuggestionKind = (typeof SUGGESTION_KINDS)[number];

export const SUGGESTION_POSITIONS = ['before', 'after', 'supersede'] as const;
export type SuggestionPosition = (typeof SUGGESTION_POSITIONS)[number];

/**
 * Stage tags — which campaign stage a checklist step belongs to (migration 175).
 * The checklist is visible at every stage; the tag shows what each stage
 * expects. Steps tagged at or before the campaign's current stage feed the
 * transition soft gate; later-stage and null-tagged steps do not restrict
 * early transitions (null = untagged, always gates).
 */
export const CHECKLIST_STAGE_TAGS = [
  'seek',
  'seed',
  'preview_built',
  'shown',
  'paid',
  'delivered',
  'retainer_pitched',
  'retainer_won',
  'lost',
  'dead',
  'tenant_onboarded',
] as const;
export type ChecklistStageTag = (typeof CHECKLIST_STAGE_TAGS)[number];

export const CHECKLIST_STAGE_TAG_LABELS: Record<ChecklistStageTag, string> = {
  seek: 'Seek',
  seed: 'Seed',
  preview_built: 'Preview Built',
  shown: 'Shown',
  paid: 'Paid',
  delivered: 'Delivered',
  retainer_pitched: 'Retainer Pitched',
  retainer_won: 'Retainer Won',
  lost: 'Lost',
  dead: 'Dead',
  tenant_onboarded: 'Tenant Onboarded',
};

export interface ChecklistStepInput {
  title: string;
  instructions?: string;
  stepType: ChecklistStepType;
  actionConfig?: Record<string, any>;
  isRequired?: boolean;
  isActive?: boolean;
  stageTag?: ChecklistStageTag | null;
}

export interface PlaybookChecklistStep {
  id: string;
  playbookId: string;
  stepOrder: number;
  title: string;
  instructions: string | null;
  stepType: ChecklistStepType;
  actionConfig: Record<string, any>;
  isRequired: boolean;
  isActive: boolean;
  stageTag: ChecklistStageTag | null;
  createdAt: string;
  updatedAt: string;
}

export interface ChecklistStepView extends PlaybookChecklistStep {
  progress: {
    completedAt: string | null;
    completedBy: string | null;
    note: string | null;
  } | null;
  /** Outreach step enrichment — present when stepType='outreach' and the
   *  bridge service detected the artifact. Null when not applicable. */
  outreachStatus?: {
    satisfied: boolean;
    artifactId: string | null;
    artifactDate: string | null;
    deepLink: string | null;
    kind: string;
  } | null;
  /** Internal-link step enrichment — present when stepType='internal_link'.
   *  The resolvedUrl is computed by the bridge service using the campaign ID. */
  internalLink?: {
    target: string;
    params: Record<string, any> | null;
    resolvedUrl: string;
  } | null;
}

export interface CampaignChecklistView {
  playbook: {
    id: string;
    code: string;
    name: string;
    category: string;
    isOverride: boolean;
  } | null;
  steps: ChecklistStepView[];
  completedCount: number;
  requiredTotal: number;
  requiredCompleted: number;
}

// ─── Outreach state (bridge sprint) ──────────────────────────────────────

export interface OutreachState {
  openerCount: number;
  followupCount: number;
  pitchCount: number;
  contactLogCount: number;
  latestOpenerAt: string | null;
  daysSinceOpener: number;
  latestFollowupAt: string | null;
  hasOpener: boolean;
  hasFollowup: boolean;
  hasPitch: boolean;
  hasContactLog: boolean;
  noReplyAfterOpener: boolean;
  noReplyAfterFollowupN: boolean;
  signals: string[];
}

export interface ChecklistSuggestionInput {
  stepId?: string | null;
  suggestionKind: SuggestionKind;
  position?: SuggestionPosition | null;
  proposedStep: Record<string, any>;
  rationale: string;
}

export interface PlaybookChecklistSuggestion {
  id: string;
  playbookId: string;
  campaignId: string;
  stepId: string | null;
  suggestionKind: SuggestionKind;
  position: SuggestionPosition | null;
  proposedStep: Record<string, any>;
  rationale: string;
  status: 'pending' | 'accepted' | 'rejected';
  submittedBy: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  createdAt: string;
  updatedAt: string;
}

// ─── Outreach Intelligence Prep (Sprint 1) ──────────────────────────────

export type SourceConfidence = 'confirmed' | 'inferred_low_risk' | 'unavailable';
export type TeamSignalValue = 'sole_owner' | 'family_team' | 'small_staff' | 'unknown';

export interface SourcedField {
  value: string | null;
  source: string | null;
  source_confidence: SourceConfidence;
}

export interface TeamSignalField {
  value: TeamSignalValue;
  quoted_description: string | null;
  source: string | null;
  source_confidence: SourceConfidence;
}

export interface OutreachIntelligenceInput {
  linked_audit_reference?: string | null;
  prepared_by: string;
  research_date: string;
  owner_name: SourcedField;
  business_email: SourcedField;
  team_signal: TeamSignalField;
  preferred_contact_channel: SourcedField;
  researcher_notes: string;
}

/**
 * Suggested worksheet values built from the campaign's Identity evidence ledger
 * (`GET /:campaignId/outreach-intelligence/identity-prefill`). Read-only
 * suggestions — the operator reviews them and saves through the normal upsert.
 * A field whose `source_confidence` is `unavailable` carries no suggestion and
 * must not overwrite anything the operator already entered.
 */
export interface WorksheetPrefill {
  owner_name: SourcedField;
  business_email: SourcedField;
  preferred_contact_channel: SourcedField;
  researcher_notes_lines: string[];
  evidence_ids: string[];
  available_channels: Array<'email' | 'phone'>;
}

/**
 * Recon intel block (TOUCH LADDER §7) — authority-map fields captured by
 * recon calls and visits, stored inside the worksheet payload (no
 * denormalized columns). can_act_at_floor stores 'true'|'false' strings.
 */
export interface ReconWorksheetPayload {
  contact_reached_role?: SourcedField;
  phone_reachability?: SourcedField;
  owner_presence_timing?: SourcedField;
  can_act_at_floor?: SourcedField;
  owner_contact_hint?: SourcedField;
  gatekeeper_relationship?: SourcedField;
  gatekeeper_name?: SourcedField;
  contact_digital_literacy?: SourcedField;
  preferred_contact_channel?: SourcedField;
  authority_reached?: boolean;
  recon_completed_at?: string | null;
}

export interface OutreachIntelligencePayload extends OutreachIntelligenceInput {
  business_name: string;
  address: string | null;
  recommended_salutation: string;
  recon?: ReconWorksheetPayload;
}

export interface OutreachIntelligenceResult {
  id: string;
  campaign_id: string;
  owner_name: string | null;
  owner_name_confidence: SourceConfidence;
  business_email: string | null;
  business_email_confidence: SourceConfidence;
  team_signal: TeamSignalValue;
  preferred_contact_channel: string | null;
  recommended_salutation: string;
  research_date: string | null;
  prepared_by: string | null;
  payload: OutreachIntelligencePayload;
  created_at: string;
  updated_at: string;
  inherited?: boolean;
  sourceCampaignId?: string;
}

// ─── Website pitch email (PB-08 / A7 — WEBSITE_PITCH_EMAIL_SPEC) ──────────

export type WebsitePitchState =
  | 'no_website'
  | 'social_page'
  | 'hijacked'
  | 'broken'
  | 'parked'
  | 'builder_subdomain'
  | 'no_audit';

export interface WebsitePitchEmailDraft {
  subject: string;
  previewText: string;
  body: string;
  state: WebsitePitchState;
  stateLine: string;
  salutation: string;
  senderName: string;
  /** 'analyst' when a website_pitch_draft artifact audit supplied the copy. */
  source: 'analyst' | 'deterministic';
  artifactAuditId?: string;
  suggestedTo: string | null;
}

// ─── Project plan contract (spec §12 — mirrors apps/api) ─────────────────

export type ProjectPhaseKey = 'foundation' | 'claim' | 'findability' | 'trust' | 'expansion';
export type PhaseStatus = 'not_started' | 'in_progress' | 'complete' | 'blocked';
export type PhaseConfidence = 'verified' | 'suggested';
export type PlanLane = 'full' | 'partial' | 'none';
export type SeedFidelity = 'aligned' | 'thin' | 'misaligned' | 'unknown';
export type SeedStatus = 'draft' | 'published' | 'invited' | 'claimed' | 'suppressed';
export type SuppressedReason = 'pain_tier_cap' | 'capability_disabled' | 'not_triggered';

export interface ProjectPhase {
  key: ProjectPhaseKey;
  name: string;
  goal: string;
  confidence: PhaseConfidence;
  severity: number;
  triggerSignals: string[];
  triggeredByDomainRequest?: boolean;
  contributingCampaignIds: string[];
  evidence: {
    campaignId: string;
    field: string;
    value: string;
    signalCode?: string;
    isQuote?: boolean;
    attribution?: string;
  }[];
  actions: { text: string; ownerAction: boolean }[];
  capability: { required: string[]; enabled: boolean };
  status: PhaseStatus;
  exitCriterion: { copy: string; predicate?: string };
  suppressedReason?: SuppressedReason;
}

export interface ProjectPhasePlan {
  businessProspectId: string | null;
  engagementCycle: number;
  estimatedTier: 'tier_1' | 'tier_2' | 'tier_3' | null;
  predicateSeedVersion: number;
  lane: PlanLane;
  signals: string[];
  signalLanes: Record<string, 'full' | 'partial'>;
  sourceAuditId: string | null;
  /** Migration 333 — true when the source audit is the operator-pinned
   *  controlling audit rather than the latest-wins pick. */
  sourceAuditPinned?: boolean;
  seedClaim: {
    seedId: string;
    status: SeedStatus;
    placeUrl: string | null;
    claimUrl: string | null;
    fidelity: SeedFidelity;
  } | null;
  publicSurfaces: {
    campaignId: string;
    seed: { seedId: string; status: SeedStatus; placeUrl: string; fidelity?: SeedFidelity } | null;
    /** Suppressed linked seeds — operator audit history, not live surfaces. */
    retiredSeeds: { seedId: string; status: SeedStatus; placeUrl: string }[];
    demoStorefrontUrl: string | null;
  }[];
  phases: ProjectPhase[];
  generatedAt: string;
}

export interface ProjectPhaseGateResult {
  passed: boolean;
  issues: string[];
}

export interface ProjectPhasePlanResponse {
  plan: ProjectPhasePlan;
  gate: ProjectPhaseGateResult;
}

/** Campaign-scoped Four-Act execution view (Project Plan `#execution`). */
export interface CampaignCascadeResponse {
  seedId: string | null;
  seed: {
    seedBatch: string | null;
    status: string;
    publishedAt: string | null;
  } | null;
  cascade: SeedCascadeSummary | null;
  announce: {
    scheduledAt: string | null;
    deliveredAt: string | null;
    channel: string | null;
    inQueue: boolean;
  };
  /** Pipeline-stage readiness hint — derived server-side from the same
   *  predicates the transition route enforces. Null for non-business scopes. */
  stageAdvice: StageAdvice | null;
  reason?: 'no_primary_seed';
}

export type StageAdviceReadiness = 'ready' | 'ready_with_ack' | 'blocked' | 'terminal';

export interface StageAdviceCheck {
  key: string;
  label: string;
  met: boolean;
  advisory: boolean;
}

export interface StageAdviceBlocker {
  code: string;
  message: string;
  hard: boolean;
  actionLabel?: string | null;
}

export interface StageAdvice {
  campaignId: string;
  currentStage: string | null;
  nextStage: string | null;
  readiness: StageAdviceReadiness;
  checks: StageAdviceCheck[];
  blockers: StageAdviceBlocker[];
  tip: string | null;
  acknowledgeRequired: boolean;
}
