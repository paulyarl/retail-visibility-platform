/**
 * Marketing Ops Routes
 *
 * All routes require authenticateToken + requirePlatformAdmin.
 * Zod validation on all mutation endpoints.
 *
 * Routes:
 *   Campaigns:
 *     GET    /              — list campaigns (filters: stage, category, city, assignedTo, search)
 *     GET    /dashboard     — dashboard stats
 *     GET    /:id           — get campaign with audits, files, stage history
 *     POST   /              — create campaign
 *     PUT    /:id           — update campaign
 *     DELETE /:id           — delete campaign
 *     POST   /:id/transition — transition campaign stage
 *
 *   Audits:
 *     GET    /:campaignId/audits        — list audits for campaign
 *     POST   /:campaignId/audits        — create audit
 *     PUT    /audits/:id                — update audit
 *     DELETE /audits/:id                — delete audit
 *
 *   Outreach Intelligence (Sprint 1 — Outreach Intelligence Prep):
 *     GET    /:campaignId/outreach-intelligence  — fetch worksheet (with sibling inheritance)
 *     PUT    /:campaignId/outreach-intelligence  — upsert (validates + computes salutation)
 *     DELETE /:campaignId/outreach-intelligence  — remove worksheet
 *
 *   Hook Suggestions (Sprint 2 — Light-Score Hook Library):
 *     GET    /:campaignId/hook-suggestions  — ranked hooks with merge fields resolved
 *
 *   Cold Call Script (Sprint 1 — Cold Call Channel):
 *     GET    /:campaignId/call-script       — assembled five-stage script (Verify → Hook → Bridge → Ask → Close)
 *
 *   Files:
 *     GET    /:campaignId/files         — list files for campaign
 *     POST   /:campaignId/files         — create file metadata
 *     DELETE /files/:id                 — delete file
 *
 *   Prompt Templates:
 *     GET    /prompts/templates         — list templates
 *     POST   /prompts/templates         — create template
 *     PUT    /prompts/templates/:id     — update template
 *     DELETE /prompts/templates/:id     — delete template
 *     GET    /prompts/templates/:id/render — resolve template against campaign (no AI call)
 *
 *   Prompt Executions:
 *     GET    /prompts/executions        — list executions (filter: campaignId)
 *     GET    /prompts/executions/:id    — get execution with filter flags
 *     POST   /prompts/executions        — create single execution
 *     POST   /prompts/executions/batch  — batch execution
 *     PUT    /prompts/executions/:id    — update execution (raw output, status, etc.)
 *
 *   Filter Flags:
 *     GET    /prompts/filter-flags      — list filter flags (filter: executionId, status)
 *     PUT    /prompts/filter-flags/:id  — update filter flag (review, override)
 *
 *   Favorites (Migration 435 — shared operator shortlist):
 *     GET    /favorites                        — list starred seeds/campaigns (resolved labels)
 *     POST   /favorites                        — star an entity { entity_type, entity_id }
 *     GET    /favorites/:entityType/:entityId  — favorite + entity + cross-links (open actions)
 *     DELETE /favorites/:entityType/:entityId  — unstar an entity
 *
 *   Scorecards:
 *     GET    /scorecards                — list scorecards
 *     POST   /scorecards                — upsert scorecard
 *     DELETE /scorecards/:id            — delete scorecard
 *
 *   Deliverable Templates:
 *     GET    /deliverable-templates         — list templates
 *     POST   /deliverable-templates         — create template
 *     PUT    /deliverable-templates/:id     — update template
 *     DELETE /deliverable-templates/:id     — delete template
 *
 *   Deliverables:
 *     GET    /:campaignId/deliverables      — list deliverables for campaign
 *     POST   /:campaignId/deliverables      — create deliverable
 *     POST   /:campaignId/deliverables/generate — generate PDF deliverable
 *     GET    /deliverables/:id/download     — download deliverable PDF
 *     POST   /deliverables/:id/send         — mark deliverable as sent
 *     PUT    /deliverables/:id              — update deliverable
 *     DELETE /deliverables/:id              — delete deliverable
 *
 *   Branding:
 *     GET    /branding                  — list branding configs
 *     GET    /branding/active           — get active branding config
 *     POST   /branding                  — create branding config
 *     PUT    /branding/:id              — update branding config
 *     DELETE /branding/:id              — delete branding config
 *
 *   Export:
 *     GET    /export                    — export campaigns as CSV
 *
 *   Outreach Openers:
 *     GET    /openers                   — list openers (filter: campaignId)
 *     GET    /openers/resolve           — resolve archetype + prompt for a campaign (no AI call)
 *     POST   /openers/execute           — Path 1: generate opener via AI
 *     POST   /openers/import            — Path 2: import externally-generated opener
 *     GET    /openers/:id               — get single opener
 *
 *   Outreach Pitch — Headers:
 *     GET    /openers/headers           — list header variants (filter: campaignId)
 *     GET    /openers/headers/resolve   — resolve header prompt for a campaign (no AI call)
 *     POST   /openers/headers/execute   — Path 1: generate header via AI
 *     POST   /openers/headers/import    — Path 2: import externally-generated header
 *     GET    /openers/headers/:id       — get single header
 *
 *   Outreach Pitch — Closers:
 *     GET    /openers/closers           — list closer variants (filter: campaignId)
 *     GET    /openers/closers/resolve   — resolve closer prompt + default template (no AI call)
 *     POST   /openers/closers/execute   — Path 1: generate closer via AI
 *     POST   /openers/closers/import    — Path 2: import externally-generated/template-edited closer
 *     GET    /openers/closers/:id       — get single closer
 *
 *   Outreach Pitch — Contacts (optional footer, no AI):
 *     GET    /openers/contacts          — list contact variants (filter: campaignId)
 *     POST   /openers/contacts          — create contact variant
 *     PUT    /openers/contacts/:id      — update contact variant
 *     DELETE /openers/contacts/:id      — delete contact variant
 *     GET    /openers/contacts/:id      — get single contact
 *
 *   Outreach Pitch — Review Response Drafts (no persistence — returns draft for slot):
 *     POST   /openers/review-responses/generate — Path 1: AI draft owner response using campaign tone
 *     POST   /openers/review-responses/import   — Path 2: validate externally-drafted owner response
 *     POST   /openers/preview-slots/generate    — Archetype-aware slot draft (A3 listing fix, A4 CTA fix, A6 visibility fix; A1/A2/A5 → review response)
 *
 *   Outreach Pitch — Assembly:
 *     GET    /openers/pitches           — list assembled pitches (filter: campaignId)
 *     POST   /openers/pitches           — assemble + persist a full pitch from variant IDs + review pairs
 *     GET    /openers/pitches/:id       — get single assembled pitch
 *
 *   Playbook Catalog (Sprint 3 — Triage Engine):
 *     GET    /playbooks                 — list playbooks (filter: category, archetype, is_active)
 *     GET    /playbooks/:id             — get single playbook
 *     POST   /playbooks                 — create playbook
 *     PUT    /playbooks/:id             — update playbook
 *     DELETE /playbooks/:id             — delete playbook
 *
 *   Campaign Triage (Sprint 3 — Triage Engine):
 *     POST   /:campaignId/triage/evaluate  — run the cascade, upsert triage result (no campaign mutation)
 *     GET    /:campaignId/triage           — read the latest stored triage result
 *     POST   /:campaignId/triage/accept    — accept recommendation (re-categorize campaign + apply FITD fee)
 *     POST   /:campaignId/triage/override  — override with a different playbook (re-categorize + apply FITD fee)
 */

import { Router, Response } from 'express';
import { z } from 'zod';
import * as fs from 'fs';
import multer from 'multer';
import { authenticateToken, requirePlatformAdmin } from '../middleware/auth';
import { HttpError, ConflictError } from '../middleware/errorHandler';
import { logger } from '../logger';
import type { RequestCtx } from '../context';
import MarketingCampaignService from '../services/MarketingCampaignService';
import { MarketingOutreachService } from '../services/MarketingOutreachService';
import { SeedOutreachStateSync } from '../services/SeedOutreachStateSync';
import { MarketingHotProspectService } from '../services/MarketingHotProspectService';
import MarketingAuditService from '../services/MarketingAuditService';
import MarketingPromptService, { extractJsonCandidates, normalizeExternalJsonText, stripLlmJsonArtifacts } from '../services/MarketingPromptService';
import { bronzeStandardScanSchema } from '../validators/bronze-standard-scan.schema';
import { validateDiscoveryContext, type DiscoveryContext } from '../validators/intelligence-discovery.schema';
import MarketingExecutionService from '../services/MarketingExecutionService';
import MarketingScorecardService from '../services/MarketingScorecardService';
import MarketingDailyDigestService from '../services/MarketingDailyDigestService';
import MarketingFileService from '../services/MarketingFileService';
import MarketingDeliverableService from '../services/MarketingDeliverableService';
import ConfirmPageService from '../services/ConfirmPageService';
import CampaignCascadeService from '../services/CampaignCascadeService';
import MarketingBrandingService from '../services/MarketingBrandingService';
import { buildProjectPhasePlanForKey } from '../services/triage/project-phase-resolution';
import { setControllingAuditForProspect } from '../services/triage/controlling-audit';
import { runProjectPhaseGate } from '../services/outreach-openers/project-phase-gate';
import MarketingCategoryToneService from '../services/MarketingCategoryToneService';
import MarketingServiceCategoryService from '../services/MarketingServiceCategoryService';
import CategoryVocabularyService from '../services/CategoryVocabularyService';
import { ReviewResponseService } from '../services/ReviewResponseService';
import { OutreachOpenerService } from '../services/OutreachOpenerService';
import type { ArchetypeCode } from '../services/outreach-openers/archetype-selection';
import { resolveGalleryTheme } from '../services/marketing/gallery-theme';
import { resolveGalleryArchetypeDefaults } from '../services/marketing/GalleryArchetypeDefaults';
import galleryAnalyticsService from '../services/GalleryAnalyticsService';
import { GalleryMultiService } from '../services/marketing/GalleryMultiService';
import HeaderService from '../services/outreach-pitch/HeaderService';
import CloserService from '../services/outreach-pitch/CloserService';
import ContactService from '../services/outreach-pitch/ContactService';
import ReviewResponseDraftService from '../services/outreach-pitch/ReviewResponseDraftService';
import PitchService from '../services/outreach-pitch/PitchService';
import OwnerVoiceService from '../services/deliverable/OwnerVoiceService';
import ReviewSlotService from '../services/deliverable/ReviewSlotService';
import DeliverableSectionService from '../services/deliverable/DeliverableSectionService';
import DeliverableAssemblyService from '../services/deliverable/DeliverableAssemblyService';
import DeliverableRenderService from '../services/deliverable/DeliverableRenderService';
import DeliverableSourceService from '../services/deliverable/DeliverableSourceService';
import CuratedPublicReviewsService, { CURATED_REVIEW_SURFACES } from '../services/CuratedPublicReviewsService';
import RecoveryResolutionService from '../services/RecoveryResolutionService';
import ProfileRepairPromptService, {
  PROFILE_REPAIR_TRIAGE_TEMPLATE_ID,
  PROFILE_REPAIR_RESOLUTION_TEMPLATE_ID,
} from '../services/ProfileRepairPromptService';
import disputeIntakeService from '../services/DisputeIntakeService';
import ReviewCascadeService from '../services/ReviewCascadeService';
import MarketingPlaybookCatalogService from '../services/MarketingPlaybookCatalogService';
import MarketingSignalRegistryService from '../services/MarketingSignalRegistryService';
import { SignalCaptureService } from '../services/SignalCaptureService';
import { HostClassRegistryService, HOST_CLASSES } from '../services/HostClassRegistryService';
import PlaybookChecklistService from '../services/PlaybookChecklistService';
import CampaignTriageService from '../services/CampaignTriageService';
import { BusinessProspectService } from '../services/BusinessProspectService';
import prospectReportService from '../services/ProspectReportService';
import { MarketIntelAccessService } from '../services/MarketIntelAccessService';
import reportSubjectService from '../services/ReportSubjectService';
import type {
  ProspectReportChapterId,
  ProspectReportTier,
} from '../validators/prospect-report-dto.schema';
import MarketingProspectQueueService from '../services/MarketingProspectQueueService';
import ProspectCommunicationService, {
  INBOUND_CHANNELS,
  INBOUND_OUTCOMES,
} from '../services/ProspectCommunicationService';
import MarketingFavoritesService from '../services/MarketingFavoritesService';
import GtmDashboardService from '../services/marketing/GtmDashboardService';
import ProvingGroundCadenceService from '../services/ProvingGroundCadenceService';
import OutreachIntelligenceService, {
  UpsertInput,
  mapEvidenceToWorksheetPrefill,
} from '../services/OutreachIntelligenceService';
import IdentityEvidenceService from '../services/IdentityEvidenceService';
import HookSuggestionService from '../services/HookSuggestionService';
import CallScriptService from '../services/CallScriptService';
import WebsitePitchEmailService from '../services/WebsitePitchEmailService';
import ManualOutreachScriptService from '../services/ManualOutreachScriptService';
import { IntelligenceProfileService, type IntelligenceProfile } from '../services/intelligence/IntelligenceProfileService';
import { BronzeReasonCatalogService } from '../services/intelligence/BronzeReasonCatalogService';
import { IntelligenceRunService } from '../services/intelligence/IntelligenceRunService';
import { HOOK_ANGLE_KEYS, isValidHookAngle } from '../services/outreach-openers/hook-library';
import { MarketingCustomerService } from '../services/MarketingCustomerService';
import { MarketingReceiptEmailService } from '../services/marketing/MarketingReceiptEmailService';
import PostalMailerService from '../services/marketing/PostalMailerService';
import { generatePostcardPdf } from '../services/marketing/PostalMailerPdfService';
import PostalPacketService from '../services/marketing/PostalPacketService';
import { generatePacketPdf } from '../services/marketing/PostalPacketPdfService';
import { resolveOfferLadder } from '../services/marketing/offer-registry';
import { getCampaignSeedArtifacts } from '../services/marketing/seed-artifacts';
import GalleryEligibilityService, { type GalleryEligibility } from '../services/marketing/GalleryEligibilityService';
import { unifiedConfig } from '../config/unifiedConfig';
import { prisma } from '../prisma';
import {
  resolveBriefingTopicSnapshot,
  type BriefingTopicSnapshot,
} from '../lib/briefing-topics';
import { isStubBusinessAnalysisAudit } from '../lib/marketing-audits';
import { PLATFORM_SCOPE } from '../lib/platform-scope';
import { normalizeRepairIssueType } from '../lib/repair-issue-type';

const router = Router();

// All routes require auth + platform admin
router.use(authenticateToken);
router.use(requirePlatformAdmin);

// ====================
// ZOD SCHEMAS
// ====================

// Migration 296 — opening hours shape, shared by the campaign create/update
// body, the queue patch, and the verify-then-outreach resolve body. Mirrors
// directory_listings_list.business_hours.
const dayHoursSchema = z.object({
  open: z.string().max(5),
  close: z.string().max(5),
  closed: z.boolean(),
});
const businessHoursSchema = z.object({
  monday: dayHoursSchema.optional(),
  tuesday: dayHoursSchema.optional(),
  wednesday: dayHoursSchema.optional(),
  thursday: dayHoursSchema.optional(),
  friday: dayHoursSchema.optional(),
  saturday: dayHoursSchema.optional(),
  sunday: dayHoursSchema.optional(),
  timezone: z.string().max(64).optional(),
});

const campaignBaseSchema = z.object({
  scope: z.enum(['business', 'category', 'city', 'intelligence']).optional(),
  // Migration 262 — 'proving_ground' allows direct creation of the
  // city/category-scope operator workspace (spec §4.1). Business-scope
  // categories are still normally assigned by triage.
  campaign_category: z.enum([
    'review_management', 'recovery_management', 'profile_repair',
    'triage_management', 'proving_ground', 'directory_enrichment',
  ]).optional(),
  // Migration 262 — proving-ground children normally attach via the guarded
  // POST /:campaignId/children endpoint; this passthrough exists for explicit
  // creation flows only.
  parent_campaign_id: z.string().max(255).optional(),
  title: z.string().max(255).optional(),
  business_name: z.string().max(255).optional(),
  // Category is optional for business-scope campaigns — a category-identification
  // campaign is created without knowing the category (the prompt identifies it).
  // The create schema's refine below enforces category for non-business scopes.
  category: z.string().max(100).optional(),
  // Migration 271 — secondary categories (operator-managed on the create/edit
  // form; also populated by the category-identification act flow when the
  // campaign already exists). Mirrors the seed create/edit pattern (max 9).
  secondary_categories: z.array(z.string().max(100)).max(9).optional(),
  // City is optional in the base schema so gold_standards campaigns
  // (which are city-agnostic / nationwide) can omit it. The create
  // schema's refine below enforces city for non-gold_standards campaigns.
  city: z.string().max(100).optional(),
  state: z.string().max(100).optional(),
  neighborhood: z.string().max(100).optional(),
  contact_method: z.string().max(50).optional(),
  contact_info: z.string().max(255).optional(),
  phone: z.string().max(40).optional(),
  whatsapp_number: z.string().max(40).optional(),
  email: z.string().max(255).optional(),
  website_url: z.string().max(500).optional(),
  social_profiles: z.array(z.object({ platform: z.string().max(500), url: z.string().max(500) })).optional(),
  owner_names: z.array(z.string().max(255)).optional(),
  phones: z.array(z.object({ label: z.string().max(50), number: z.string().max(40) })).optional(),
  address_line1: z.string().max(255).optional(),
  address_line2: z.string().max(255).optional(),
  address_city: z.string().max(100).optional(),
  address_state: z.string().max(50).optional(),
  address_zip: z.string().max(20).optional(),
  address_country: z.string().max(2).optional(),
  // Migration 296 — opening hours (verified on the call / edited by the
  // operator). Flows onto the seed listing at "Add to place listing".
  business_hours: businessHoursSchema.nullable().optional(),
  directory_profiles: z.array(z.object({
    platform: z.string().max(50),
    url: z.string().max(500),
    claim_status: z.enum(['claimed', 'unclaimed', 'unknown']),
    star_rating: z.number().min(0).max(5).nullable().optional(),
    review_count: z.number().int().min(0).nullable().optional(),
    category: z.string().max(100).optional(),
  })).optional(),
  display_id: z.string().max(20).optional(),
  gbp_claimed: z.boolean().optional(),
  unaddressed_reviews: z.number().int().optional(),
  last_review_date: z.string().datetime().optional(),
  has_website: z.string().max(20).optional(),
  nap_consistent: z.boolean().optional(),
  estimated_tier: z.string().max(20).optional(),
  estimated_fee_cents: z.number().int().optional(),
  pain_score: z.number().int().optional(),
  tone: z.string().max(50).optional(),
  retainer: z.enum(['Fast', 'Medium', 'Slow']).optional(),
  attributes: z.array(z.string()).optional(),
  assigned_to: z.string().optional(),
  notes: z.string().optional(),
  // Intelligence scope fields (Sprint 3 — Migration 200)
  intelligence_focus: z.enum(['emerging', 'competitive', 'gold_standards', 'bronze_standards']).optional(),
  intelligence_zip_codes: z.string().max(500).optional(),
  intelligence_search_radius_miles: z.number().min(0).max(500).optional(),
  // Migration 201 — discriminator for intelligence-scope campaigns
  intelligence_campaign_kind: z.enum(['discovery', 'establishment']).optional(),
  // Migration 234 — platform focus for gold-standard campaigns
  intelligence_platform: z.string().max(20).nullable().optional(),
  // Migration 204 — diaspora / heritage-origin categorization
  business_origin_country: z.string().max(100).optional(),
  business_origin_region: z.string().max(100).optional(),
});

// Exported for unit tests (bronze-standard refine semantics — sprint plan
// Phase 10). Not part of the route's public API.
export const campaignCreateSchema = campaignBaseSchema
  .refine((data) => data.scope !== 'business' || (data.business_name && data.business_name.trim().length > 0), {
    message: 'business_name is required for business-scoped campaigns',
    path: ['business_name'],
  })
  .refine((data) => !data.scope || data.scope === 'business' || (data.category && data.category.trim().length > 0), {
    message: 'category is required for non-business-scoped campaigns',
    path: ['category'],
  })
  // Geo-exempt focuses: gold_standards campaigns are nationwide-only, and a
  // bronze_standards ESTABLISHMENT campaign is the national stage-1 run
  // (BRONZE_STANDARD_SPEC §6.1). Bronze DISCOVERY campaigns are the city-scoped
  // stage-2 run and require city/state like emerging/competitive.
  .refine((data) => {
    if (data.scope !== 'intelligence') return true;
    if (data.intelligence_focus === 'gold_standards') return true;
    if (data.intelligence_focus === 'bronze_standards' && (data.intelligence_campaign_kind ?? 'discovery') === 'establishment') return true;
    return !!(data.state && data.state.trim().length > 0);
  }, {
    message: 'state is required for intelligence-scoped campaigns (except gold_standards and national bronze establishment)',
    path: ['state'],
  })
  .refine((data) => {
    if (data.scope !== 'intelligence') return true;
    if (data.intelligence_focus === 'gold_standards') return true;
    if (data.intelligence_focus === 'bronze_standards' && (data.intelligence_campaign_kind ?? 'discovery') === 'establishment') return true;
    return !!(data.city && data.city.trim().length > 0);
  }, {
    message: 'city is required for intelligence-scoped campaigns (except gold_standards and national bronze establishment)',
    path: ['city'],
  })
  .refine((data) => data.scope !== 'intelligence' || data.intelligence_focus !== 'gold_standards' || (data.intelligence_platform && data.intelligence_platform.trim().length > 0), {
    message: 'intelligence_platform is required for gold_standards campaigns',
    path: ['intelligence_platform'],
  })
  // Gold standards + bronze establishment accept an OPTIONAL market: blank
  // city/state = nationwide profile, filled = market-scoped profile (the
  // import seams stamp reference_city/reference_state). Half-scoped input
  // (city without state, or vice versa) is rejected — it would write a
  // profile slot the resolver never reads meaningfully.
  .refine((data) => {
    if (data.scope !== 'intelligence') return true;
    const optionalGeo =
      data.intelligence_focus === 'gold_standards'
      || (data.intelligence_focus === 'bronze_standards' && (data.intelligence_campaign_kind ?? 'discovery') === 'establishment');
    if (!optionalGeo) return true;
    const hasCity = !!(data.city && data.city.trim().length > 0);
    const hasState = !!(data.state && data.state.trim().length > 0);
    return hasCity === hasState;
  }, {
    message: 'city and state must be set together (or both blank for nationwide)',
    path: ['state'],
  });

const campaignUpdateSchema = campaignBaseSchema.partial().extend({
  // NOTE: `stage` is intentionally NOT updatable here. Stage moves through the
  // transition route (POST /:id/transition) so the checklist and preview_built
  // archetype guards apply. Previously the field was accepted here and then
  // dropped by MarketingCampaignService.updateCampaign, which made the edit
  // form's Stage dropdown a silent no-op.
  tone: z.string().max(50).optional(),
  retainer: z.enum(['Fast', 'Medium', 'Slow']).nullable().optional(),
  attributes: z.array(z.string()).optional(),
  retainer_status: z.enum(['not_pitched', 'pitched', 'won', 'declined']).nullable().optional(),
  retainer_amount_cents: z.number().int().optional(),
  retainer_start_date: z.string().datetime().nullable().optional(),
  amount_paid_cents: z.number().int().optional(),
  package_delivered: z.string().optional(),
  campaign_origin: z.enum(['prospect', 'upsell']).optional(),
  last_review_date: z.string().datetime().nullable().optional(),
}).refine((data) => !data.scope || data.scope !== 'business' || (data.business_name && data.business_name.trim().length > 0), {
  message: 'business_name is required for business-scoped campaigns',
  path: ['business_name'],
}).refine((data) => !data.scope || data.scope === 'business' || !data.category || data.category.trim().length > 0, {
  message: 'category cannot be empty for non-business-scoped campaigns',
  path: ['category'],
}).refine((data) => !data.scope || data.scope !== 'intelligence' || (data.state && data.state.trim().length > 0), {
  message: 'state is required for intelligence-scoped campaigns',
  path: ['state'],
});

const stageTransitionSchema = z.object({
  // Includes the recovery-pipeline stages (recoveryStages.ts). The enum is
  // only a shape gate — the authoritative check is the category-aware
  // transition map inside MarketingCampaignService.transitionStage().
  to_stage: z.enum([
    'seek', 'seed', 'preview_built', 'shown', 'paid', 'delivered',
    'retainer_pitched', 'retainer_won', 'lost', 'dead', 'tenant_onboarded',
    'audit_identified', 'framework_preview_generated', 'outreach_dispatched',
    'awaiting_owner_intake', 'intake_submitted', 'final_resolution_drafted',
    'owner_approved', 'resolved_and_closed',
  ]),
  notes: z.string().optional(),
  trigger_type: z.enum(['manual', 'automated', 'system']).optional(),
  acknowledge_incomplete: z.boolean().optional(),
});

const linkTenantSchema = z.object({
  tenant_id: z.string().min(1),
});

// Outreach log schemas (Sprint 2)
const contactChannelEnum = z.enum(['phone', 'email', 'website', 'social', 'social_dm', 'whatsapp', 'messenger', 'in_person', 'other']);
const contactOutcomeEnum = z.enum(['reached', 'no_answer', 'left_message', 'interested', 'not_interested', 'callback_scheduled', 'other', 'auto_follow_up_scheduled', 'wrong_number', 'disconnected_number', 'seed_outreach_scheduled', 'freshness_verified', 'freshness_failed']);

// ─── Call details schema (Sprint 1 — Cold Call Channel) ────────────────
const callResultEnum = z.enum(['connected', 'voicemail', 'no_answer', 'wrong_number', 'disconnected_number']);

// Per-channel contact results for non-phone channels (§Log Contact — Result options).
const contactResultEnum = z.enum([
  // shared
  'replied', 'sent_no_reply', 'refused', 'failed_to_send', 'bad_contact_info',
  // email
  'bounced', 'unsubscribed', 'marked_spam',
  // website
  'form_submitted', 'awaiting_response', 'form_error', 'no_contact_form', 'page_not_found',
  // social
  'comment_left', 'profile_not_found', 'no_dm_access',
  // in_person
  'met_owner', 'met_staff', 'not_available', 'left_message_with_staff', 'closed_permanently', 'wrong_location',
]);

// Subtype for the "other" channel.
const otherSubtypeEnum = z.enum(['dm', 'text', 'email', 'fax_mail']);

// Maps a contact_result → required ContactOutcome (mirrors the frontend
// CONTACT_RESULT_OPTIONS outcome mapping).
const CONTACT_RESULT_TO_OUTCOME: Record<string, string> = {
  replied: 'interested',
  sent_no_reply: 'reached',
  refused: 'not_interested',
  failed_to_send: 'other',
  bad_contact_info: 'wrong_number',
  bounced: 'wrong_number',
  unsubscribed: 'not_interested',
  marked_spam: 'not_interested',
  form_submitted: 'reached',
  awaiting_response: 'no_answer',
  form_error: 'other',
  no_contact_form: 'wrong_number',
  page_not_found: 'wrong_number',
  comment_left: 'left_message',
  profile_not_found: 'wrong_number',
  no_dm_access: 'other',
  met_owner: 'reached',
  met_staff: 'reached',
  not_available: 'no_answer',
  left_message_with_staff: 'left_message',
  closed_permanently: 'freshness_failed',
  wrong_location: 'freshness_failed',
};

// Per-channel allowed contact_result values.
const CHANNEL_CONTACT_RESULTS: Record<string, string[]> = {
  email: ['replied', 'sent_no_reply', 'bounced', 'unsubscribed', 'marked_spam', 'failed_to_send'],
  website: ['form_submitted', 'awaiting_response', 'form_error', 'no_contact_form', 'page_not_found'],
  social: ['replied', 'sent_no_reply', 'comment_left', 'profile_not_found', 'no_dm_access'],
  social_dm: ['replied', 'sent_no_reply', 'comment_left', 'profile_not_found', 'no_dm_access'],
  whatsapp: ['replied', 'sent_no_reply', 'bad_contact_info'],
  messenger: ['replied', 'sent_no_reply', 'comment_left', 'profile_not_found', 'no_dm_access'],
  in_person: ['met_owner', 'met_staff', 'not_available', 'left_message_with_staff', 'refused', 'closed_permanently', 'wrong_location'],
  other: ['replied', 'sent_no_reply', 'bad_contact_info', 'refused', 'failed_to_send'],
};

const callDetailsSchema = z.object({
  call_result: callResultEnum.optional(),
  contact_result: contactResultEnum.nullable().default(null),
  other_subtype: otherSubtypeEnum.nullable().default(null),
  identity_verified: z.boolean().nullable().default(null),
  operating_status_confirmed: z.boolean().nullable().default(null),
  angle_used: z.string().max(40).nullable().default(null),
  hook_response_notes: z.string().max(2000).nullable().default(null),
  objections_raised: z.array(z.string().max(120)).max(10).default([]),
  email_obtained: z.boolean().nullable().default(null),
  email_value: z.string().email().nullable().default(null),
  callback_number_left: z.boolean().nullable().default(null),
  owner_name_confirmed: z.string().max(255).nullable().default(null),
  team_signal_confirmed: z.enum(['sole_owner', 'family_team', 'small_staff', 'unknown']).nullable().default(null),
  preferred_channel_confirmed: z.string().max(50).nullable().default(null),
  // Seed-outreach trigger fields
  seed_outreach: z.boolean().nullable().default(null),
  seed_id: z.string().max(60).nullable().default(null),
  claim_url: z.string().max(500).nullable().default(null),
  place_url: z.string().max(500).nullable().default(null),
  hook_angle: z.string().max(60).nullable().default(null),
  trigger_source: z.string().max(60).nullable().default(null),
  profile_quality_findings: z.array(z.object({
    signal: z.string().max(80),
    severity: z.string().max(20),
    label: z.string().max(200),
  })).nullable().default(null),
  // Four-Act cascade C2 — the announce was actually delivered (not voicemail).
  announce_delivered: z.boolean().nullable().default(null),
  // TOUCH LADDER §3/§7 — which script the touch ran + recon intel fields.
  // Without these the schema silently strips the authority-map debrief.
  script_kind: z.enum(['pitch', 'recon', 'visit']).nullable().default(null),
  recon_contact_reached_role: z.enum(['owner', 'manager', 'staffer', 'answering_service', 'none']).nullable().default(null),
  recon_phone_reachability: z.enum(['answered_live', 'voicemail', 'dead_air', 'wrong_number', 'disconnected']).nullable().default(null),
  recon_owner_presence_timing: z.string().max(255).nullable().default(null),
  recon_can_act_at_floor: z.boolean().nullable().default(null),
  recon_owner_contact_hint: z.string().max(255).nullable().default(null),
  recon_gatekeeper_relationship: z.enum(['ally', 'neutral', 'blocker', 'unknown']).nullable().default(null),
  recon_gatekeeper_name: z.string().max(255).nullable().default(null),
  recon_contact_digital_literacy: z.enum(['low', 'moderate', 'high', 'unknown']).nullable().default(null),
});

// Structured verification result for manual outreach anchors (§11.6, §13.4)
const verificationResultSchema = z.object({
  type: z.enum([
    'not_attempted',
    'unreachable',
    'identity_confirmed',
    'identity_not_confirmed',
    'fact_confirmed',
    'fact_corrected',
    'fact_disputed',
    'pain_confirmed',
    'pain_not_present',
    'pain_discovered',
    'claim_invitation_accepted',
    'claim_declined',
    'follow_up_requested',
    'other',
  ]),
  field: z.string().optional(),
  value: z.unknown().optional(),
  previous_value: z.unknown().optional(),
  new_value: z.unknown().optional(),
  confidence: z.string().optional(),
  owner_response: z.string().optional(),
});

const outreachLogBaseSchema = z.object({
  contact_channel: contactChannelEnum,
  contact_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'contact_date must be YYYY-MM-DD'),
  outcome: contactOutcomeEnum,
  follow_up_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'follow_up_date must be YYYY-MM-DD').optional(),
  notes: z.string().optional(),
  message_snapshot: z.string().optional(),
  message_subject: z.string().max(255).optional(),
  preview_token: z.string().max(255).optional(),
  // Cold-call channel (Sprint 1)
  call_details: callDetailsSchema.nullable().optional(),
  update_worksheet: z.boolean().optional(),
  // Manual outreach anchor (§13.4) — snapshot + structured verification
  // results are recorded on the same outreach-log row.
  anchor_id: z.string().max(255).optional(),
  verification_results: z.array(verificationResultSchema).optional(),
});

const outreachLogSchema = outreachLogBaseSchema.superRefine((data, ctx) => {
  // Coherence validation (§5.3)
  if (data.call_details) {
    const cd = data.call_details;
    const isPhone = data.contact_channel === 'phone';

    // ─── Channel/result field gating ───────────────────────────────────
    // call_result is phone-only; contact_result is non-phone-only.
    if (cd.call_result != null && !isPhone) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'call_result requires contact_channel = "phone"',
        path: ['call_details', 'call_result'],
      });
    }
    if (cd.contact_result != null && isPhone) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'contact_result requires a non-phone contact_channel',
        path: ['call_details', 'contact_result'],
      });
    }
    // other_subtype is only valid for the "other" channel.
    if (cd.other_subtype != null && data.contact_channel !== 'other') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'other_subtype requires contact_channel = "other"',
        path: ['call_details', 'other_subtype'],
      });
    }

    // ─── Phone-mode call_result validation (existing) ──────────────────
    if (isPhone) {
      const cr = cd.call_result;
      if (cr === undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'call_result is required when contact_channel = "phone"',
          path: ['call_details', 'call_result'],
        });
      }
      // call_result: 'connected' ⇒ outcome ∈ human-contact set
      if (cr === 'connected' && !['reached', 'interested', 'not_interested', 'callback_scheduled', 'other'].includes(data.outcome)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'call_result "connected" requires a human-contact outcome (reached, interested, not_interested, callback_scheduled, other)',
          path: ['outcome'],
        });
      }
      if (cr === 'wrong_number' && data.outcome !== 'wrong_number') {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'call_result "wrong_number" requires outcome "wrong_number"', path: ['outcome'] });
      }
      if (cr === 'disconnected_number' && data.outcome !== 'disconnected_number') {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'call_result "disconnected_number" requires outcome "disconnected_number"', path: ['outcome'] });
      }
      if (cr === 'no_answer' && data.outcome !== 'no_answer') {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'call_result "no_answer" requires outcome "no_answer"', path: ['outcome'] });
      }
      if (cr === 'voicemail' && data.outcome !== 'left_message') {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'call_result "voicemail" requires outcome "left_message"', path: ['outcome'] });
      }
      // Write-back fields require call_result: 'connected'
      const writeBackFields = [cd.owner_name_confirmed, cd.team_signal_confirmed, cd.preferred_channel_confirmed];
      const hasWriteBack = writeBackFields.some((v) => v !== null && v !== undefined && v !== '');
      if (hasWriteBack && cr !== 'connected') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Confirmation fields (owner_name_confirmed, team_signal_confirmed, preferred_channel_confirmed) require call_result "connected"',
          path: ['call_details'],
        });
      }
    }

    // ─── Non-phone-mode contact_result validation ──────────────────────
    if (!isPhone && cd.contact_result != null) {
      const cr = cd.contact_result;
      const allowed = CHANNEL_CONTACT_RESULTS[data.contact_channel];
      if (allowed && !allowed.includes(cr)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `contact_result "${cr}" is not valid for contact_channel "${data.contact_channel}"`,
          path: ['call_details', 'contact_result'],
        });
      }
      // Outcome must match the contact_result mapping (auto-mapped in UI).
      const expectedOutcome = CONTACT_RESULT_TO_OUTCOME[cr];
      if (expectedOutcome && data.outcome !== expectedOutcome) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `contact_result "${cr}" requires outcome "${expectedOutcome}"`,
          path: ['outcome'],
        });
      }
    }

    // ─── Shared: email_obtained ⇒ email_value ──────────────────────────
    if (cd.email_obtained === true && !cd.email_value) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'email_obtained = true requires email_value',
        path: ['call_details', 'email_value'],
      });
    }
  }
});

const outreachEditSchema = outreachLogBaseSchema.partial();

// Review-response pipeline schemas (Sprint 5 — Option B)
const reviewPlatformEnum = z.enum(['google', 'yelp', 'facebook', 'other']);
const reviewPipelineStageEnum = z.enum(['backlog', 'responding', 'follow_up', 'closed', 'monitoring']);
const responseTypeEnum = z.enum(['first_response', 'follow_up', 'acknowledgment']);

const reviewPipelineCreateSchema = z.object({
  platform: reviewPlatformEnum,
  total_reviews: z.number().int().optional(),
  unanswered_count: z.number().int().optional(),
  response_rate: z.number().int().min(0).max(100).optional(),
  average_rating: z.number().min(0).max(5).optional(),
  metadata: z.any().optional(),
});

const reviewPipelineMetricsSchema = z.object({
  total_reviews: z.number().int().optional(),
  unanswered_count: z.number().int().optional(),
  response_rate: z.number().int().min(0).max(100).optional(),
  average_rating: z.number().min(0).max(5).optional(),
  metadata: z.any().optional(),
});

const reviewResponseLogSchema = z.object({
  platform_review_id: z.string().max(255).optional(),
  response_text: z.string().optional(),
  response_type: responseTypeEnum,
  notes: z.string().optional(),
});

const reviewScheduleFollowUpSchema = z.object({
  scheduled_for: z.string().datetime(),
  notes: z.string().optional(),
});

const reviewCompleteFollowUpSchema = z.object({
  response_text: z.string().optional(),
  outcome: z.enum(['converted_paid', 'customer_responded', 'no_response', 'duplicate', 'out_of_scope', 'other']).optional(),
});

const reviewUpdateFollowUpSchema = z.object({
  scheduled_for: z.string().datetime().optional(),
  notes: z.string().optional(),
});

const reviewSkipFollowUpSchema = z.object({
  reason: z.string().max(500).optional(),
  outcome: z.enum(['converted_paid', 'customer_responded', 'no_response', 'duplicate', 'out_of_scope', 'other']).optional(),
});

// Hot-prospect override schema (Sprint 3)
const hotProspectOverrideSchema = z.object({
  isHot: z.boolean(),
  reason: z.string().max(255).optional(),
});

const auditCreateSchema = z.object({
  platform: z.string().min(1).max(50),
  review_count: z.number().int().optional(),
  average_rating: z.number().optional(),
  unaddressed_reviews: z.number().int().optional(),
  owner_response_rate: z.number().int().optional(),
  photo_count: z.number().int().optional(),
  claimed: z.boolean().optional(),
  active_page: z.boolean().optional(),
  has_booking: z.boolean().optional(),
  has_contact_form: z.boolean().optional(),
  mobile_friendly: z.boolean().optional(),
  audit_data: z.any().optional(),
});

const auditUpdateSchema = auditCreateSchema.partial();

const fileCreateSchema = z.object({
  file_type: z.string().min(1).max(50),
  file_name: z.string().min(1).max(255),
  storage_path: z.string().min(1).max(500),
  file_size: z.number().int().optional(),
  mime_type: z.string().max(100).optional(),
});

const promptTemplateCreateSchema = z.object({
  name: z.string().min(1).max(100),
  prompt_type: z.enum(['seek', 'fulfill', 'filter', 'retainer', 'category_analysis', 'city_analysis', 'enrichment']),
  scope: z.enum(['business', 'category', 'city', 'intelligence']).optional(),
  category: z.string().max(100).optional(),
  tone: z.string().max(50).optional(),
  body: z.string().min(1),
  variables: z.any().optional(),
  output_schema: z.any().optional(),
  is_default: z.boolean().optional(),
  intelligence_focus: z.enum(['emerging', 'competitive', 'gold_standards', 'bronze_standards']).nullable().optional(),
  intelligence_campaign_kind: z.enum(['discovery', 'establishment']).nullable().optional(),
});

const promptTemplateUpdateSchema = promptTemplateCreateSchema.partial();

const promptTemplateCloneSchema = z.object({
  name: z.string().max(100).optional(),
});

const executionCreateSchema = z.object({
  campaign_id: z.string().min(1),
  template_id: z.string().optional(),
  variables_used: z.any().optional(),
});

const executionUpdateSchema = z.object({
  raw_output: z.string().optional(),
  filtered_output: z.string().optional(),
  pass_rate: z.number().int().optional(),
  flagged_count: z.number().int().optional(),
  status: z.string().optional(),
  ai_provider: z.string().optional(),
  ai_model: z.string().optional(),
  tokens_used: z.number().int().optional(),
  cost_cents: z.number().int().optional(),
});

const batchExecutionSchema = z.object({
  campaign_ids: z.array(z.string().min(1)).min(1),
  template_id: z.string().min(1),
  variables: z.any().optional(),
});

const externalExecutionCreateSchema = z.object({
  campaign_id: z.string().min(1),
  template_id: z.string().min(1),
  raw_output: z.string().min(1),
  source: z.string().max(100).optional(),
  cost_cents: z.number().int().optional(),
  // Free-form metadata recorded on the audit so operators can tell apart
  // which AI model produced an imported audit. Conventionally:
  //   { model, provider, run_id, notes }
  metadata: z.object({
    model: z.string().max(200).optional(),
    provider: z.string().max(100).optional(),
    run_id: z.string().max(200).optional(),
    notes: z.string().max(1000).optional(),
  }).passthrough().optional(),
  // Discovery Scan Contract (v1.3): operator-supplied category members diffed
  // against the candidate set by the import gate (INV-7 reconciliation).
  // intelligence_discovery imports only — ignored by other schemas.
  operator_supplied_members: z.array(z.string().max(300)).max(200).optional(),
});

const filterFlagUpdateSchema = z.object({
  human_override: z.string().optional(),
  status: z.enum(['pending', 'fixed', 'approved_as_is']).optional(),
});

const scorecardUpsertSchema = z.object({
  user_id: z.string().min(1),
  date: z.string().datetime(),
  category_focus: z.string().max(100).optional(),
  neighborhood_focus: z.string().max(100).optional(),
  scope_focus: z.enum(['business', 'category', 'city', 'intelligence']).optional(),
  stage_focus: z.string().max(50).optional(),
  previews_built: z.number().int().optional(),
  previews_shown: z.number().int().optional(),
  packages_paid: z.number().int().optional(),
  packages_delivered: z.number().int().optional(),
  revenue_collected_cents: z.number().int().optional(),
  retainers_pitched: z.number().int().optional(),
  retainers_won: z.number().int().optional(),
  notes: z.string().optional(),
});

const scorecardUpdateSchema = z.object({
  user_id: z.string().min(1).optional(),
  date: z.string().datetime().optional(),
  category_focus: z.string().max(100).optional(),
  neighborhood_focus: z.string().max(100).optional(),
  scope_focus: z.enum(['business', 'category', 'city', 'intelligence']).optional(),
  stage_focus: z.string().max(50).optional(),
  previews_built: z.number().int().optional(),
  previews_shown: z.number().int().optional(),
  packages_paid: z.number().int().optional(),
  packages_delivered: z.number().int().optional(),
  revenue_collected_cents: z.number().int().optional(),
  retainers_pitched: z.number().int().optional(),
  retainers_won: z.number().int().optional(),
  notes: z.string().optional(),
});

// ─── Playbook Catalog + Triage schemas (Sprint 3) ───────────────────────
const playbookCodeEnum = z.enum(['PB-01', 'PB-02', 'PB-03', 'PB-04', 'PB-05', 'PB-06', 'PB-07', 'PB-08', 'PB-09']);
const playbookCategoryEnum = z.enum(['review_management', 'recovery_management', 'profile_repair', 'triage_management']);
const archetypeEnum = z.enum(['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8']);

// ─── Matching rules DSL schema (§6.4) ────────────────────────────────────
// Structured validation for the any/all/none/dual set-membership DSL.
const matchingRulesSchema = z.object({
  any: z.array(z.string()).default([]),
  all: z.array(z.string()).default([]),
  none: z.array(z.string()).default([]),
  dual: z.object({
    groupA: z.array(z.string()),
    groupB: z.array(z.string()),
  }).nullable().default(null),
  confidence: z.number().min(0).max(1).default(0.85),
});

const playbookCreateSchema = z.object({
  code: playbookCodeEnum,
  name: z.string().min(1).max(255),
  category: playbookCategoryEnum,
  archetype: archetypeEnum,
  description: z.string().optional(),
  matching_rules: matchingRulesSchema.optional(),
  priority_rank: z.number().int().min(0).max(999).optional(),
  fitd_offer_title: z.string().min(1).max(255),
  fitd_default_fee_cents: z.number().int().min(0),
  retainer_pitch_title: z.string().min(1).max(255),
  retainer_fee_cents: z.number().int().min(0),
  opener_prompt_template_id: z.string().max(255).optional(),
  preview_deliverable_type: z.string().max(50).optional(),
  is_active: z.boolean().optional(),
});

const playbookUpdateSchema = z.object({
  name: z.string().min(1).max(255).optional(),
  category: playbookCategoryEnum.optional(),
  archetype: archetypeEnum.optional(),
  description: z.string().nullable().optional(),
  matching_rules: matchingRulesSchema.optional(),
  priority_rank: z.number().int().min(0).max(999).optional(),
  fitd_offer_title: z.string().min(1).max(255).optional(),
  fitd_default_fee_cents: z.number().int().min(0).optional(),
  retainer_pitch_title: z.string().min(1).max(255).optional(),
  retainer_fee_cents: z.number().int().min(0).optional(),
  opener_prompt_template_id: z.string().max(255).nullable().optional(),
  preview_deliverable_type: z.string().max(50).nullable().optional(),
  is_active: z.boolean().optional(),
});

// ─── Signal registry schemas (Sprint 3) ──────────────────────────────────

const signalCodePattern = /^[A-Z]{2,}_[A-Z0-9_]+$/;
const detectionSourceEnum = z.enum(['model_emitted', 'derived', 'operator_input']);

const signalCreateSchema = z.object({
  code: z.string().regex(signalCodePattern, 'Must match FAMILY_UPPER_SNAKE (e.g. RA_REVIEW_DROUGHT)'),
  family: z.string().min(2).max(10),
  label: z.string().min(1).max(255),
  description: z.string().optional(),
  detection_source: detectionSourceEnum.optional(),
  derived_rule: z.object({
    field: z.string(),
    op: z.string(),
    threshold: z.union([z.number(), z.boolean()]),
  }).nullable().optional(),
  // Triage pre-wiring (migration 308) — playbook codes validated against
  // mkt_playbook_catalog by the service, not here (existence, not shape).
  primary_playbook: z.string().max(20).nullable().optional(),
  secondary_playbook: z.string().max(20).nullable().optional(),
  is_active: z.boolean().optional(),
});

const signalUpdateSchema = z.object({
  family: z.string().min(2).max(10).optional(),
  label: z.string().min(1).max(255).optional(),
  description: z.string().nullable().optional(),
  detection_source: detectionSourceEnum.optional(),
  derived_rule: z.object({
    field: z.string(),
    op: z.string(),
    threshold: z.union([z.number(), z.boolean()]),
  }).nullable().optional(),
  primary_playbook: z.string().max(20).nullable().optional(),
  secondary_playbook: z.string().max(20).nullable().optional(),
  is_active: z.boolean().optional(),
});

const signalActivateSchema = z.object({
  is_active: z.boolean(),
});

// ─── Playbook reorder schema (Sprint 3 — cascade reorder affordance) ─────

const playbookReorderSchema = z.object({
  rankings: z.array(z.object({
    id: z.string().min(1),
    priority_rank: z.number().int().min(0).max(999),
  })).min(1),
});

// ─── Checklist step schemas (Operator Checklist Sprint) ───────────────────

const checklistStepTypeEnum = z.enum(['manual', 'url_check', 'ai_prompt', 'deliverable', 'outreach', 'credentials']);

const checklistStageTagEnum = z.enum([
  'seek', 'seed', 'preview_built', 'shown', 'paid', 'delivered',
  'retainer_pitched', 'retainer_won', 'lost', 'dead', 'tenant_onboarded',
]);

const checklistStepCreateSchema = z.object({
  title: z.string().min(1).max(255),
  instructions: z.string().optional(),
  step_type: checklistStepTypeEnum.optional(),
  action_config: z.record(z.string(), z.any()).optional(),
  is_required: z.boolean().optional(),
  is_active: z.boolean().optional(),
  stage_tag: checklistStageTagEnum.nullable().optional(),
});

const checklistStepUpdateSchema = z.object({
  title: z.string().min(1).max(255).optional(),
  instructions: z.string().nullable().optional(),
  step_type: checklistStepTypeEnum.optional(),
  action_config: z.record(z.string(), z.any()).optional(),
  is_required: z.boolean().optional(),
  is_active: z.boolean().optional(),
  step_order: z.number().int().min(0).optional(),
  stage_tag: checklistStageTagEnum.nullable().optional(),
});

const checklistReorderSchema = z.object({
  rankings: z.array(z.object({
    id: z.string().min(1),
    step_order: z.number().int().min(0),
  })).min(1),
});

const checklistProgressToggleSchema = z.object({
  completed: z.boolean(),
  note: z.string().nullable().optional(),
});

const checklistSuggestionKindEnum = z.enum(['add', 'modify', 'remove']);
const checklistSuggestionPositionEnum = z.enum(['before', 'after', 'supersede']);

const checklistSuggestionSubmitSchema = z.object({
  step_id: z.string().min(1).nullable().optional(),
  suggestion_kind: checklistSuggestionKindEnum,
  position: checklistSuggestionPositionEnum.nullable().optional(),
  proposed_step: z.record(z.string(), z.any()),
  rationale: z.string().min(1, 'Rationale is required — a suggestion without a why is unreviewable'),
});

const checklistSuggestionAcceptSchema = z.object({
  proposed_step: z.record(z.string(), z.any()).optional(),
});

const checklistSuggestionRejectSchema = z.object({
  review_note: z.string().nullable().optional(),
});

const triageEvaluateSchema = z.object({
  bbb: z.object({
    bbb_grade: z.string().max(5).optional(),
    unanswered_bbb_complaints: z.number().int().min(0).optional(),
  }).optional(),
  operator_added_signals: z.array(z.string()).optional(),
  operator_removed_signals: z.array(z.string()).optional(),
});

const triageOverrideSchema = z.object({
  playbook_code: playbookCodeEnum,
  reason: z.string().max(500).optional(),
});

// ─── Multi-archetype sibling + cycling schemas ───────────────────────────

const createSiblingSchema = z.object({
  archetype: archetypeEnum,
  playbook_code: playbookCodeEnum.optional(),
  campaign_category: playbookCategoryEnum.optional(),
  repair_track: z.enum(['standard', 'escalated']).optional(),
  repair_issue_type: z
    .string()
    .max(200)
    .optional()
    .transform((value) => normalizeRepairIssueType(value) ?? undefined),
  assigned_to: z.string().max(255).optional(),
  notes: z.string().max(2000).optional(),
}).refine(
  (data) => data.playbook_code || data.campaign_category,
  { message: 'At least one of playbook_code or campaign_category must be provided' },
);

const cycleEngagementSchema = z.object({
  reset_to_stage: z.enum(['seek', 'seed', 'preview_built']).optional(),
  notes: z.string().max(2000).optional(),
});

const deliverableTemplateCreateSchema = z.object({
  name: z.string().min(1).max(100),
  deliverable_type: z.enum(['review_responses', 'service_menu', 'gbp_audit', 'testimonial_cards', 'nap_report', 'seo_content', 'lead_magnet', 'product_visibility_preview', 'website_mockup', 'website_build_package', 'citation_repair_package', 'repair_completion_report']),
  category: z.string().max(100).optional(),
  layout_spec: z.any(),
  page_size: z.string().max(20).optional(),
  orientation: z.string().max(20).optional(),
  is_default: z.boolean().optional(),
});

const deliverableTemplateUpdateSchema = deliverableTemplateCreateSchema.partial();

const deliverableCreateSchema = z.object({
  execution_id: z.string().optional(),
  template_id: z.string().optional(),
  deliverable_type: z.enum(['review_responses', 'service_menu', 'gbp_audit', 'testimonial_cards', 'nap_report', 'seo_content', 'lead_magnet', 'product_visibility_preview', 'website_mockup', 'website_build_package', 'citation_repair_package', 'repair_completion_report']),
  status: z.enum(['preview', 'paid', 'archived']),
  file_name: z.string().min(1).max(255),
  storage_path: z.string().min(1).max(500),
  file_size: z.number().int().optional(),
  mime_type: z.string().max(100).optional(),
  is_watermarked: z.boolean().optional(),
  branding_applied: z.any().optional(),
  sent_at: z.string().datetime().optional(),
  sent_method: z.string().max(50).optional(),
});

const deliverableUpdateSchema = deliverableCreateSchema.partial().extend({
  status: z.enum(['preview', 'paid', 'archived']).optional(),
});

const brandingCreateSchema = z.object({
  operator_name: z.string().min(1).max(255),
  operator_logo_url: z.string().optional(),
  primary_color: z.string().max(20).optional(),
  accent_color: z.string().max(20).optional(),
  text_color: z.string().max(20).optional(),
  font_family: z.string().max(100).optional(),
  footer_disclaimer: z.string().optional(),
  is_active: z.boolean().optional(),
});

const brandingUpdateSchema = brandingCreateSchema.partial();

// ====================
// HELPER
// ====================

function getCtx(req: any): RequestCtx {
  return {
    region: 'us-east-1',
    userId: req.user?.id,
    correlationId: req.headers['x-correlation-id'],
  };
}

function handleServiceError(res: Response, error: unknown, ctx?: RequestCtx): void {
  // Typed HTTP errors (NotFoundError, ConflictError, ValidationError, ...)
  // carry their own statusCode + code and must NOT be collapsed into 500.
  // 500 is reserved for truly unexpected backend failures that need fixing.
  if (error instanceof HttpError) {
    res.status(error.statusCode).json({ success: false, error: error.code, message: error.message });
    return;
  }
  const message = error instanceof Error ? error.message : 'Unknown error';
  if (
    message.includes('not found') ||
    message.includes('Invalid stage transition') ||
    // Campaigns without a business_analysis audit are a client/selection
    // problem, not an internal failure — return 400, not 500.
    message.includes('no business_analysis audit')
  ) {
    res.status(400).json({ success: false, error: message });
  } else {
    res.status(500).json({ success: false, error: 'internal_error', message });
  }
}

// ====================
// CAMPAIGN ROUTES
// ====================

router.get('/', async (req: any, res: Response) => {
  try {
    const result = await MarketingCampaignService.listCampaigns({
      stage: req.query.stage,
      scope: req.query.scope,
      campaignCategory: req.query.campaignCategory,
      category: req.query.category,
      city: req.query.city,
      assignedTo: req.query.assignedTo,
      tone: req.query.tone,
      retainer: req.query.retainer,
      attributes: req.query.attributes ? String(req.query.attributes).split(',') : undefined,
      search: req.query.search,
      page: parseInt(req.query.page) || 1,
      limit: parseInt(req.query.limit) || 50,
      intelligenceCampaignKind: req.query.intelligence_campaign_kind,
      intelligenceFocus: req.query.intelligence_focus,
      intelligencePlatform: req.query.intelligence_platform,
      state: req.query.state,
      // Proving-ground drill-down: business campaigns in this PG's tree
      // (queue-graduated + direct parent-linked).
      provingGroundId: req.query.proving_ground_id as string | undefined,
    }, getCtx(req));
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

router.get('/dashboard', async (req: any, res: Response) => {
  try {
    const stats = await MarketingCampaignService.getDashboardStats(getCtx(req));
    res.json({ success: true, data: stats });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

router.get('/export', async (req: any, res: Response) => {
  try {
    const result = await MarketingCampaignService.listCampaigns({
      stage: req.query.stage,
      scope: req.query.scope,
      category: req.query.category,
      city: req.query.city,
      limit: 10000,
    }, getCtx(req));

    const headers = 'id,display_id,scope,title,business_name,category,city,stage,date_entered,date_paid,amount_paid_cents,retainer_status\n';
    const rows = result.items.map((c: any) =>
      `${c.id},${c.display_id || ''},${c.scope},${(c.title || '').replace(/,/g, ';')},${c.business_name || ''},${c.category},${c.city},${c.stage},${c.date_entered?.toISOString() || ''},${c.date_paid?.toISOString() || ''},${c.amount_paid_cents},${c.retainer_status}`
    ).join('\n');

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename=marketing-campaigns.csv');
    res.send(headers + rows);
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// NOTE: /conversion-stats must be registered BEFORE /:id (single-segment catch-all)
router.get('/conversion-stats', async (req: any, res: Response) => {
  try {
    const stats = await MarketingCampaignService.getConversionStats(getCtx(req));
    res.json({ success: true, data: stats });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

router.post('/', async (req: any, res: Response) => {
  try {
    const parsed = campaignCreateSchema.parse(req.body);
    const campaign = await MarketingCampaignService.createCampaign({
      scope: parsed.scope,
      campaignCategory: parsed.campaign_category,
      parentCampaignId: parsed.parent_campaign_id,
      title: parsed.title,
      businessName: parsed.business_name,
      category: parsed.category,
      secondaryCategories: parsed.secondary_categories,
      city: parsed.city,
      state: parsed.state,
      neighborhood: parsed.neighborhood,
      contactMethod: parsed.contact_method,
      contactInfo: parsed.contact_info,
      phone: parsed.phone,
      whatsappNumber: parsed.whatsapp_number,
      email: parsed.email,
      websiteUrl: parsed.website_url,
      socialProfiles: parsed.social_profiles,
      ownerNames: parsed.owner_names,
      phones: parsed.phones,
      addressLine1: parsed.address_line1,
      addressLine2: parsed.address_line2,
      addressCity: parsed.address_city,
      addressState: parsed.address_state,
      addressZip: parsed.address_zip,
      addressCountry: parsed.address_country,
      businessHours: parsed.business_hours ?? undefined,
      directoryProfiles: parsed.directory_profiles,
      displayId: parsed.display_id,
      gbpClaimed: parsed.gbp_claimed,
      unaddressedReviews: parsed.unaddressed_reviews,
      lastReviewDate: parsed.last_review_date ? new Date(parsed.last_review_date) : undefined,
      hasWebsite: parsed.has_website,
      napConsistent: parsed.nap_consistent,
      estimatedTier: parsed.estimated_tier,
      estimatedFeeCents: parsed.estimated_fee_cents,
      painScore: parsed.pain_score,
      tone: parsed.tone,
      retainer: parsed.retainer,
      attributes: parsed.attributes,
      assignedTo: parsed.assigned_to,
      notes: parsed.notes,
      intelligenceFocus: parsed.intelligence_focus,
      intelligenceZipCodes: parsed.intelligence_zip_codes,
      intelligenceSearchRadiusMiles: parsed.intelligence_search_radius_miles,
      intelligenceCampaignKind: parsed.intelligence_campaign_kind,
      intelligencePlatform: parsed.intelligence_platform,
      businessOriginCountry: parsed.business_origin_country,
      businessOriginRegion: parsed.business_origin_region,
    }, getCtx(req));
    res.status(201).json({ success: true, data: campaign });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// ====================
// PROVING GROUND — CHILD ATTACHMENT (Migration 262, spec §4.2)
// ====================
// Guarded attach/detach: parent must be campaign_category='proving_ground',
// child must be scope='intelligence', one parent per child (409 on second
// attach). Direct parent_campaign_id on create is a low-level passthrough;
// this endpoint is the governed path.

const attachChildSchema = z.object({
  child_campaign_id: z.string().min(1),
});

router.post('/:campaignId/children', async (req: any, res: Response) => {
  try {
    const parsed = attachChildSchema.parse(req.body);
    const result = await MarketingCampaignService.attachChildCampaign(
      req.params.campaignId,
      parsed.child_campaign_id,
      getCtx(req),
    );
    res.json({ success: true, data: result });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

router.delete('/:campaignId/children/:childId', async (req: any, res: Response) => {
  try {
    const result = await MarketingCampaignService.detachChildCampaign(
      req.params.childId,
      getCtx(req),
    );
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// POST /:campaignId/promote-to-proving-ground — flip an intelligence
// discovery campaign into a proving-ground tree in one action (spec §7:
// Create + Attach). Creates the city-scope proving_ground parent, or
// attaches to the existing active one when the city+category signature
// already has one (the multi-discovery merge case). mergeCampaignIds are
// additional unparented intelligence campaigns folded in under the same
// parent.
const promoteToProvingGroundSchema = z.object({
  title: z.string().max(255).optional(),
  scope: z.enum(['city', 'category']).optional(),
  category: z.string().max(100).optional(),
  city: z.string().max(100).optional(),
  state: z.string().max(100).optional(),
  mergeCampaignIds: z.array(z.string().min(1)).max(50).optional(),
});

router.post('/:campaignId/promote-to-proving-ground', async (req: any, res: Response) => {
  try {
    const parsed = promoteToProvingGroundSchema.parse(req.body ?? {});
    const result = await MarketingCampaignService.promoteToProvingGround(
      req.params.campaignId,
      parsed,
      getCtx(req),
    );
    res.json({ success: true, data: result });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// GET /:campaignId/stage-distribution — read-only stage roll-up for a
// proving ground (PG stage-culture fit §6.2). Gated to
// campaign_category='proving_ground' inside the service.
router.get('/:campaignId/stage-distribution', async (req: any, res: Response) => {
  try {
    const result = await MarketingCampaignService.getProvingGroundStageDistribution(
      req.params.campaignId,
      getCtx(req),
    );
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// POST /:campaignId/enrich-sweep — PG shelf coverage sweep. Computes the
// proving ground's full category × market domain (declared category ∪
// secondary_categories over declared geos, plus each queue prospect's own
// categories × its market), then for every uncovered market:
//   1. enrichMarket() — free deterministic path when a profile exists
//   2. enrichLocation() — deterministic baseline per uncovered city
//   3. the residual (no profile) goes into ONE spawned directory_enrichment
//      child campaign whose discovery_context.shelf_sweep carries the set —
//      the category_set_enrichment output schema turns one execution into a
//      packet per market.
// Idempotent: existing enrichment rows and markets already covered by an
// active enrichment campaign are never touched.
const enrichSweepSchema = z.object({
  create_campaign: z.boolean().optional(),
  // Selective sweep (mirrors "promote selected"): limit the prospect-
  // discovered markets to these queue entries. Still intersected with the
  // PG tree linkage server-side — the selection can only narrow, never
  // reach outside the tree.
  queue_entry_ids: z.array(z.string().min(1)).max(500).optional(),
});

router.post('/:campaignId/enrich-sweep', async (req: any, res: Response) => {
  try {
    const parsed = enrichSweepSchema.parse(req.body ?? {});
    const { default: sweepService } = await import('../services/ProvingGroundShelfSweepService');
    const report = await sweepService.sweep(
      req.params.campaignId,
      {
        createCampaign: parsed.create_campaign,
        enrichedBy: (req.user as any)?.id ?? null,
        queueEntryIds: parsed.queue_entry_ids,
      },
      getCtx(req),
    );
    res.json({ success: true, data: report });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// POST /:id/gap-log — append a mid-run gap entry (Migration 262, spec §4.5).
// Append-only chronological record; the server stamps timestamp + logged_by.
const gapLogEntrySchema = z.object({
  field: z.string().min(1).max(120),
  description: z.string().min(1).max(2000),
  severity: z.enum(['critical', 'important', 'minor']),
  resolver: z.enum(['self', 'staff', 'developer']),
});

router.post('/:id/gap-log', async (req: any, res: Response) => {
  try {
    const parsed = gapLogEntrySchema.parse(req.body);
    const result = await MarketingCampaignService.appendGapLog(req.params.id, parsed, getCtx(req));
    res.json({ success: true, data: result });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

router.put('/:id', async (req: any, res: Response) => {
  try {
    // Stage is not editable via the generic update — see campaignUpdateSchema.
    // Fail loudly instead of silently dropping the value.
    if (req.body?.stage !== undefined) {
      return res.status(400).json({
        success: false,
        error: 'stage_not_editable',
        message: 'Stage is not editable here. Use the stage pipeline (POST /:id/transition) so transition guards apply.',
      });
    }
    const parsed = campaignUpdateSchema.parse(req.body);
    const campaign = await MarketingCampaignService.updateCampaign(req.params.id, {
      scope: parsed.scope,
      title: parsed.title,
      businessName: parsed.business_name,
      category: parsed.category,
      secondaryCategories: parsed.secondary_categories,
      city: parsed.city,
      state: parsed.state,
      neighborhood: parsed.neighborhood,
      contactMethod: parsed.contact_method,
      contactInfo: parsed.contact_info,
      phone: parsed.phone,
      whatsappNumber: parsed.whatsapp_number,
      email: parsed.email,
      websiteUrl: parsed.website_url,
      socialProfiles: parsed.social_profiles,
      ownerNames: parsed.owner_names,
      phones: parsed.phones,
      addressLine1: parsed.address_line1,
      addressLine2: parsed.address_line2,
      addressCity: parsed.address_city,
      addressState: parsed.address_state,
      addressZip: parsed.address_zip,
      addressCountry: parsed.address_country,
      businessHours: parsed.business_hours ?? undefined,
      directoryProfiles: parsed.directory_profiles,
      gbpClaimed: parsed.gbp_claimed,
      unaddressedReviews: parsed.unaddressed_reviews,
      lastReviewDate: parsed.last_review_date === null ? null : parsed.last_review_date ? new Date(parsed.last_review_date) : undefined,
      hasWebsite: parsed.has_website,
      napConsistent: parsed.nap_consistent,
      estimatedTier: parsed.estimated_tier,
      estimatedFeeCents: parsed.estimated_fee_cents,
      painScore: parsed.pain_score,
      tone: parsed.tone,
      retainer: parsed.retainer,
      attributes: parsed.attributes,
      assignedTo: parsed.assigned_to,
      notes: parsed.notes,
      retainerStatus: parsed.retainer_status,
      retainerAmountCents: parsed.retainer_amount_cents,
      retainerStartDate: parsed.retainer_start_date === null ? null : parsed.retainer_start_date ? new Date(parsed.retainer_start_date) : undefined,
      amountPaidCents: parsed.amount_paid_cents,
      packageDelivered: parsed.package_delivered,
      campaignOrigin: parsed.campaign_origin,
      intelligenceFocus: parsed.intelligence_focus,
      intelligenceZipCodes: parsed.intelligence_zip_codes,
      intelligenceSearchRadiusMiles: parsed.intelligence_search_radius_miles,
      intelligenceCampaignKind: parsed.intelligence_campaign_kind,
      intelligencePlatform: parsed.intelligence_platform,
      businessOriginCountry: parsed.business_origin_country,
      businessOriginRegion: parsed.business_origin_region,
    }, getCtx(req));
    res.json({ success: true, data: campaign });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

router.delete('/:id', async (req: any, res: Response) => {
  try {
    await MarketingCampaignService.deleteCampaign(req.params.id, getCtx(req));
    res.json({ success: true });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

router.post('/:id/transition', async (req: any, res: Response) => {
  try {
    const parsed = stageTransitionSchema.parse(req.body);

    // Soft gate: if the campaign has an effective playbook with incomplete
    // required checklist steps at or before the campaign's current stage,
    // warn unless acknowledge_incomplete is true. Steps tagged with later
    // stages (e.g. fulfillment work) do not gate early pre-sale transitions.
    // Never hard-blocks — the operator may acknowledge and proceed.
    if (!parsed.acknowledge_incomplete) {
      const incomplete = await PlaybookChecklistService.getIncompleteRequiredSteps(req.params.id, getCtx(req));
      if (incomplete.length > 0) {
        return res.status(409).json({
          success: false,
          error: 'checklist_incomplete',
          incomplete_steps: incomplete.map((s) => ({ id: s.id, title: s.title, stage_tag: s.stageTag })),
        });
      }
    }

    // Hard gate: entering preview_built without a resolvable archetype strands
    // the campaign — every downstream consumer (openers, headers, closers,
    // gallery defaults, deliverable sections) derives from it, and the
    // transition map has no back-edge (preview_built → seed is invalid), so the
    // operator cannot undo it. Block at the door instead.
    if (parsed.to_stage === 'preview_built') {
      const source = await GalleryEligibilityService.resolveArchetypeSource(req.params.id, getCtx(req));
      if (!source.archetype) {
        return res.status(409).json({
          success: false,
          error: 'business_analysis_required',
          message:
            'No archetype can be resolved: this campaign has no business_analysis audit and no accepted triage. ' +
            'Run the seek-stage business analysis before entering preview_built.',
          action: 'Run the seek-stage business analysis from the Prompts tab.',
          has_business_analysis_audit: source.hasBusinessAnalysisAudit,
          has_accepted_triage: source.hasAcceptedTriage,
        });
      }

      // Hard gate: the archetype must come from an operator DECLARATION — an
      // accepted/overridden triage or a declared playbook lane
      // (playbook_code, e.g. a sibling created FOR a playbook). An
      // audit-fallback archetype alone is not enough: the proving-ground
      // preflight can auto-advance seek → seed seconds after creation, so a
      // campaign reaches this edge with triage still pending — entering
      // preview_built would lock in the default category and no FITD lane,
      // with no back-edge to fix it.
      if (!source.hasAcceptedTriage && !source.hasDeclaredPlaybook) {
        return res.status(409).json({
          success: false,
          error: 'triage_decision_required',
          message:
            'Triage has not been decided: accept the recommendation or override it in the Intelligent Triage card ' +
            'before entering preview_built. An audit-derived archetype alone does not choose the campaign lane.',
          action: 'Accept or override the triage recommendation in the Intelligent Triage card.',
          has_business_analysis_audit: source.hasBusinessAnalysisAudit,
          has_accepted_triage: source.hasAcceptedTriage,
        });
      }
    }

    const campaign = await MarketingCampaignService.transitionStage({
      campaignId: req.params.id,
      toStage: parsed.to_stage,
      notes: parsed.notes,
      triggerType: parsed.trigger_type,
      changedBy: req.user?.id,
    }, getCtx(req));
    res.json({ success: true, data: campaign });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// Operating status verification — operator phone-verifies a prospect's
// operating status when an audit / Google surfaces a "permanently closed"
// label. On confirmed_closed the campaign transitions to `dead` with a
// timestamped note; still_open / no_answer only record a note.
const verifyOperatingStatusSchema = z.object({
  outcome: z.enum(['confirmed_closed', 'still_open', 'no_answer']),
  source_url: z.string().url().optional(),
  notes: z.string().optional(),
});

router.post('/:id/verify-operating-status', async (req: any, res: Response) => {
  try {
    const parsed = verifyOperatingStatusSchema.parse(req.body);
    const campaign = await MarketingCampaignService.verifyOperatingStatus({
      campaignId: req.params.id,
      outcome: parsed.outcome,
      sourceUrl: parsed.source_url,
      notes: parsed.notes,
      changedBy: req.user?.id,
    }, getCtx(req));
    res.json({ success: true, data: campaign });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// ─── Profile Repair Fulfillment (Sprint W1d/W2/W7) ──────────────────────

// W1d — top-5 seed-link suggestions for this campaign (NAP-match scored).
router.get('/:id/seed-link-suggestions', async (req: any, res: Response) => {
  try {
    const { default: DirectorySeedCampaignLinkService } = await import('../services/DirectorySeedCampaignLinkService.js');
    const suggestions = await DirectorySeedCampaignLinkService.suggestSeedLinks(req.params.id);
    res.json({ success: true, data: suggestions });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// W7 — execution read model for the RepairExecutionCard.
router.get('/:id/repair-execution', async (req: any, res: Response) => {
  try {
    const { default: RepairFulfillmentService } = await import('../services/RepairFulfillmentService.js');
    const data = await RepairFulfillmentService.getRepairExecution(req.params.id, getCtx(req));
    res.json({ success: true, data });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// W2 — operator package configuration (tier / mode / platforms / SLA).
const repairFulfillmentPatchSchema = z.object({
  tier: z.enum(['standard', 'plus', 'premium']).optional(),
  mode: z.enum(['diy', 'dfy']).optional(),
  platforms: z.array(z.string().min(1)).optional(),
  sla_hours: z.number().int().min(1).max(720).optional(),
});

router.patch('/:id/repair-fulfillment', async (req: any, res: Response) => {
  try {
    const parsed = repairFulfillmentPatchSchema.parse(req.body ?? {});
    const { default: RepairFulfillmentService } = await import('../services/RepairFulfillmentService.js');
    const result = await RepairFulfillmentService.updateRepairFulfillment(
      req.params.id,
      parsed,
      getCtx(req),
    );
    res.json({ success: true, data: result });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// W7 — per-platform verification status update.
const platformStatusPatchSchema = z.object({
  status: z.enum([
    'awaiting_access', 'access_granted', 'in_progress', 'verified', 'done',
    'blocked', 'not_applicable', 'customer_pending', 'customer_reported', 'escalated',
  ]),
  note: z.string().max(2000).optional(),
});

router.patch('/:id/repair-fulfillment/platforms/:platform', async (req: any, res: Response) => {
  try {
    const parsed = platformStatusPatchSchema.parse(req.body ?? {});
    const { default: RepairFulfillmentService } = await import('../services/RepairFulfillmentService.js');
    const result = await RepairFulfillmentService.updatePlatformStatus(
      req.params.id,
      req.params.platform,
      parsed,
      getCtx(req),
    );
    res.json({ success: true, data: result });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// W7 — escalate a platform to a Track B sibling campaign (atomic).
const platformEscalateSchema = z.object({
  issue_type: z
    .string()
    .min(1, 'issue_type is required')
    .max(200)
    .transform((value) => normalizeRepairIssueType(value))
    .refine((value): value is string => value !== null, {
      message: 'issue_type must contain at least one alphanumeric character',
    }),
  notes: z.string().max(2000).optional(),
});

router.post('/:id/repair-fulfillment/platforms/:platform/escalate', async (req: any, res: Response) => {
  try {
    const parsed = platformEscalateSchema.parse(req.body ?? {});
    const { default: RepairFulfillmentService } = await import('../services/RepairFulfillmentService.js');
    const result = await RepairFulfillmentService.escalatePlatform(
      req.params.id,
      req.params.platform,
      { issueType: parsed.issue_type, notes: parsed.notes, changedBy: req.user?.id },
      getCtx(req),
    );
    res.json({ success: true, data: result });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// Profile Repair — switch track (standard ↔ escalated) with stage remap
const switchTrackSchema = z.object({
  to_track: z.enum(['standard', 'escalated']),
  // Free-form in the triage briefing ("listing_hygiene (nap_drift + ...)").
  // Normalized to the canonical triage token before it reaches the
  // VarChar(40) column; unrecognizable input is dropped rather than rejected
  // so the track switch itself still succeeds.
  issue_type: z
    .string()
    .max(200)
    .optional()
    .transform((value) => normalizeRepairIssueType(value) ?? undefined),
  reason: z.string().min(1, 'Reason is required'),
});

router.post('/:id/switch-track', async (req: any, res: Response) => {
  try {
    const parsed = switchTrackSchema.parse(req.body);
    const campaign = await MarketingCampaignService.switchRepairTrack({
      campaignId: req.params.id,
      toTrack: parsed.to_track,
      issueType: parsed.issue_type,
      reason: parsed.reason,
      changedBy: req.user?.id,
    }, getCtx(req));
    res.json({ success: true, data: campaign });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// Website Gap (PB-08 / A7) — confirm the build-scope decision. The analog of
// track confirmation: the positioning audit's build_scope.recommended is
// advisory; this commits the operator's choice to website_gap_decision.
const buildScopeSchema = z.object({
  scope: z.enum(['new_build', 'rebuild', 'repair', 'secure_and_refresh']),
  reason: z.string().min(1, 'Reason is required'),
  delivery_mode: z.enum(['dfy', 'diy']).optional(),
});

router.post('/:id/website-gap/confirm-scope', async (req: any, res: Response) => {
  try {
    const parsed = buildScopeSchema.parse(req.body);
    const campaign = await MarketingCampaignService.confirmWebsiteBuildScope({
      campaignId: req.params.id,
      scope: parsed.scope,
      reason: parsed.reason,
      deliveryMode: parsed.delivery_mode,
      changedBy: req.user?.id,
    }, getCtx(req));
    res.json({ success: true, data: campaign });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// Website Gap (PB-08) — set the delivery mode on the confirmed decision.
// The analog of the repair package's diy/dfy mode; scope-gated server-side
// via BUILD_SCOPE_MODES.
const deliveryModeSchema = z.object({
  delivery_mode: z.enum(['dfy', 'diy']),
});

router.patch('/:id/website-gap/delivery-mode', async (req: any, res: Response) => {
  try {
    const parsed = deliveryModeSchema.parse(req.body);
    const { default: websiteBuildExecutionService } = await import('../services/WebsiteBuildExecutionService.js');
    const campaign = await websiteBuildExecutionService.updateDeliveryMode(
      req.params.id,
      parsed.delivery_mode,
      req.user?.id,
      getCtx(req),
    );
    res.json({ success: true, data: campaign });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// Website Gap (PB-08 / A7) — the simplified-pitch email ("the layouts are
// already built — setup only; just say yes"). Draft/preview read prefers the
// website_pitch_draft analyst artifact over WebsitePitchEmailService's
// deterministic spec copy; send mirrors sendAnnounceEmail (test sends carry
// a [TEST] prefix and skip the outreach ledger).
router.get('/:id/website-gap/pitch-email/draft', async (req: any, res: Response) => {
  try {
    const draft = await WebsitePitchEmailService.getWebsitePitchEmailDraft(
      req.params.id,
      getCtx(req),
    );
    res.json({ success: true, data: draft });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

const websitePitchEmailSendSchema = z.object({
  to: z.string().trim().email(),
  subject: z.string().trim().min(1).max(300),
  body: z.string().trim().min(1).max(10000),
  test: z.boolean().optional(),
});

router.post('/:id/website-gap/pitch-email/send', async (req: any, res: Response) => {
  try {
    const parsed = websitePitchEmailSendSchema.parse(req.body ?? {});
    const result = await WebsitePitchEmailService.sendWebsitePitchEmail(
      req.params.id,
      parsed,
      getCtx(req),
    );
    res.json({ success: true, data: result });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// Review lane (PB-02 / A1) — the delivery mode for review responses. Same
// dfy/diy vocabulary as the repair package and PB-08, but the division of
// labour is the review lane's own: DIY = the platform drafts the responses and
// the OWNER posts them; DFY = the platform posts on the owner's behalf on
// delegated access. Reuses the website-gap mode schema — same two-value enum.
router.patch('/:id/review-delivery-mode', async (req: any, res: Response) => {
  try {
    const parsed = deliveryModeSchema.parse(req.body);
    const campaign = await MarketingCampaignService.setReviewDeliveryMode(
      req.params.id,
      parsed.delivery_mode,
      req.user?.id,
      getCtx(req),
    );
    res.json({ success: true, data: campaign });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// Recovery lane (PB-04 / A2) — the delivery mode for resolution/appeal
// packages. Same shape as the review lane one step further along: the platform
// produces the written case either way; the fork is who FILES it.
// DIY = the owner submits; DFY = the platform files on delegated access.
router.patch('/:id/recovery-delivery-mode', async (req: any, res: Response) => {
  try {
    const parsed = deliveryModeSchema.parse(req.body);
    const campaign = await MarketingCampaignService.setRecoveryDeliveryMode(
      req.params.id,
      parsed.delivery_mode,
      req.user?.id,
      getCtx(req),
    );
    res.json({ success: true, data: campaign });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// Website Gap (PB-08) — execution read model for the WebsiteBuildExecutionCard.
router.get('/:id/website-build-execution', async (req: any, res: Response) => {
  try {
    const { default: websiteBuildExecutionService } = await import('../services/WebsiteBuildExecutionService.js');
    const data = await websiteBuildExecutionService.getWebsiteBuildExecution(req.params.id, getCtx(req));
    res.json({ success: true, data });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// ─── Prospect (Business Visibility) Report ────────────────────────────────
// Owner-facing report per WEBSITE_GAP_OWNER_REPORT_SPEC §5.3 — the public
// artifact is keyed on business_prospect_id; each sibling's panel shares
// its own chapter by default and can widen to the full diagnostic.

const PROSPECT_REPORT_CHANNELS = new Set([
  'email', 'text', 'social', 'phone', 'in_person', 'banner',
]);

/**
 * GET /campaigns/:id/prospect-report[?chapters=…&tier=…&includePagePlan=…]
 * Panel preview — assembles the recipient view for the requested selection;
 * defaults to every buildable chapter at tier=full so the panel can render
 * the complete diagnostic. Response carries available_chapters so the
 * chapter checkboxes reflect what can actually be shared.
 */
router.get('/campaigns/:id/prospect-report', async (req: any, res: Response) => {
  try {
    const ctx = getCtx(req);
    const prospectId = await prospectReportService.resolveProspectIdForCampaign(req.params.id, ctx);
    // The campaign being viewed names the location — a chain member's
    // panel previews ITS location's report, not the merged chain one.
    const subjectSeedId =
      (await prospectReportService.resolveSubjectSeedForCampaign(req.params.id)) ?? undefined;

    const available = await prospectReportService.listAvailableChapters(prospectId, ctx, subjectSeedId);
    if (available.length === 0) {
      return res.status(404).json({ success: false, error: 'not_found', message: 'No reportable audit on any sibling' });
    }

    const requested = typeof req.query.chapters === 'string' && req.query.chapters
      ? (req.query.chapters.split(',') as ProspectReportChapterId[]).filter((c) => available.includes(c))
      : available;
    const tier: ProspectReportTier = req.query.tier === 'free' ? 'free' : 'full';
    const includePagePlan = req.query.includePagePlan === 'true';

    const report = await prospectReportService.assembleReport(
      prospectId, requested, tier, { includePagePlan, subjectSeedId }, ctx,
    );
    if (!report) {
      return res.status(404).json({ success: false, error: 'not_found', message: 'No reportable audit on any sibling' });
    }

    const chapterCampaigns = await prospectReportService.listChapterSources(prospectId, ctx, subjectSeedId);

    res.json({ success: true, data: { report, available_chapters: available, chapter_campaigns: chapterCampaigns, prospect_id: prospectId } });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

/**
 * GET /prospects/:prospectId/project-plan
 *
 * The computed-on-read project plan (spec §13). Internal operator view —
 * full signal/provenance detail; the owner-facing projection lives on the
 * gallery side. Empty or unknown prospect → 200 with an all-`not_triggered`
 * plan, never 404. Entirely read-only: no prospect initialization, no seed
 * creation, no token minting, no stage advancement, no plan persistence.
 *
 * `:prospectId` may also be a campaign id — a campaign with no
 * business_prospect_id is a singleton group and is its own primary.
 * `?campaignId=` supplies that fallback explicitly.
 */
router.get('/prospects/:prospectId/project-plan', async (req: any, res: Response) => {
  try {
    const ctx = getCtx(req);
    const plan = await buildProjectPhasePlanForKey(
      {
        prospectId: req.params.prospectId,
        campaignId: typeof req.query.campaignId === 'string' ? req.query.campaignId : undefined,
      },
      ctx,
    );
    const gate = runProjectPhaseGate(plan);
    res.json({ success: true, data: { plan, gate } });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

/**
 * PUT /prospects/:prospectId/controlling-audit
 *
 * Operator pin for the plan's source audit (migration 333). Body:
 * `{ auditId: string | null }` — null clears the pin. The audit must be a
 * `business_analysis` audit on a campaign in the prospect group. Exactly
 * one audit per prospect is controlling at a time: the clear + set run in
 * one transaction. Plan-scoped — only resolveProspectSignals consults the
 * pin; every other latest-audit consumer keeps latest-wins.
 *
 * `:prospectId` / `?campaignId=` resolve like the plan route — a campaign
 * id or a null-prospect campaign is a singleton group.
 */
const controllingAuditSchema = z.object({ auditId: z.string().nullable() });

router.put('/prospects/:prospectId/controlling-audit', async (req: any, res: Response) => {
  try {
    const parsed = controllingAuditSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: 'validation_error', details: parsed.error.issues });
    }
    const result = await setControllingAuditForProspect({
      prospectId: req.params.prospectId,
      campaignId: typeof req.query.campaignId === 'string' ? req.query.campaignId : null,
      auditId: parsed.data.auditId,
    });
    if (!result.ok) {
      return res.status(result.status).json({ success: false, error: result.error, message: result.message });
    }
    res.json({ success: true, data: { controlling_audit_id: result.controllingAuditId } });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

/**
 * GET /campaigns/:id/prospect-report/share?chapters=…&tier=…&channel=…[&includePagePlan=true]
 * Mints ONE signed token + ONE mkt_prospect_report_links row for the
 * requested channel — one call per share action (§5.2a). The panel loops
 * channels for its per-channel share buttons.
 */
const prospectReportShareSchema = z.object({
  chapters: z.string().min(1),
  tier: z.enum(['free', 'full']),
  channel: z.string().min(1),
  includePagePlan: z.string().optional(),
  preview: z.string().optional(),
});

router.get('/campaigns/:id/prospect-report/share', async (req: any, res: Response) => {
  try {
    const parsed = prospectReportShareSchema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: 'validation_error', details: parsed.error.issues });
    }
    const ctx = getCtx(req);
    const { chapters, tier, channel } = parsed.data;

    if (!PROSPECT_REPORT_CHANNELS.has(channel)) {
      return res.status(400).json({ success: false, error: 'invalid_channel' });
    }

    const prospectId = await prospectReportService.resolveProspectIdForCampaign(req.params.id, ctx);
    const subjectSeedId =
      (await prospectReportService.resolveSubjectSeedForCampaign(req.params.id)) ?? undefined;
    const available = await prospectReportService.listAvailableChapters(prospectId, ctx, subjectSeedId);

    const requested = chapters
      .split(',')
      .map((c) => c.trim())
      .filter((c): c is ProspectReportChapterId => available.includes(c as ProspectReportChapterId));
    if (requested.length === 0) {
      return res.status(404).json({ success: false, error: 'not_found', message: 'No reportable audit on any sibling' });
    }

    const includePagePlan = parsed.data.includePagePlan === 'true';
    const token = prospectReportService.mintToken({
      prospectId, tier, chapters: requested, includePagePlan, subjectSeedId,
    });
    if (!token) {
      return res.status(500).json({ success: false, error: 'token_unavailable', message: 'PROSPECT_REPORT_TOKEN_SECRET is not configured' });
    }

    const preview = parsed.data.preview === 'true';
    const code = await prospectReportService.mintLinkCode({
      prospectId,
      campaignId: req.params.id,
      token,
      tier,
      chapters: requested,
      channel,
      createdBy: req.user?.id ?? null,
      preview,
    }, ctx);
    if (!code) {
      return res.status(500).json({ success: false, error: 'link_mint_failed' });
    }

    const baseUrl = unifiedConfig.frontendUrl || unifiedConfig.webUrl;
    res.json({
      success: true,
      data: {
        channel,
        code,
        preview,
        url: `${baseUrl}/r/pr/${code}`,
        pdf_url: `/api/public/marketing/prospect-report/${token}/pdf?qr=${code}`,
        qr_url: `${baseUrl}/r/pr/${code}`,
      },
    });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

/**
 * POST /prospects/:prospectId/owner-report/grant
 *
 * Operator grant of the full owner diagnostic — "the report is free when
 * the platform is asked to fix a pain" (the engage-to-fix lane beside the
 * $29 self-serve unlock, spec §5.6). Records a permanent
 * market_intel_unlocks(owner_claim) row under the family's claimed tenant
 * and returns the minted tier=full /r/pr/{code} link so the operator can
 * also hand the owner the URL directly. The operator may instead grant
 * under ANY tenant of choice via body { tenantId, customerId? } — the
 * customer defaults to that tenant's OWNER-linked customer. 422 when no
 * tenant/customer can be resolved for the grant.
 */
router.post('/prospects/:prospectId/owner-report/grant', async (req: any, res: Response) => {
  try {
    const { prospectId } = req.params;
    const accessService = MarketIntelAccessService.getInstance();

    // The owning tenant defaults to the family's claimed seed tenant, but
    // the operator may grant under any tenant of choice — e.g. an
    // administratively assigned owner before the seed is claimed.
    const overrideTenantId = typeof req.body?.tenantId === 'string' ? req.body.tenantId : null;
    const overrideCustomerId = typeof req.body?.customerId === 'string' ? req.body.customerId : null;

    let tenantId: string | null = null;
    let customerId: string | null = overrideCustomerId;

    if (overrideTenantId) {
      const tenant = await prisma.tenants.findUnique({
        where: { id: overrideTenantId },
        select: { id: true },
      });
      if (!tenant) {
        return res.status(422).json({ success: false, error: 'tenant_not_found' });
      }
      tenantId = tenant.id;
      if (!customerId) {
        const ownerRow = await prisma.user_tenants.findFirst({
          where: { tenant_id: tenantId, role: 'OWNER' },
          select: { user_id: true },
        });
        const cust = ownerRow
          ? await prisma.customers.findFirst({
              where: { linked_user_id: ownerRow.user_id },
              select: { id: true },
            })
          : null;
        customerId = cust?.id ?? null;
      }
    } else {
      const claimed = await accessService.resolveProspectClaimedTenant(prospectId);
      if (!claimed) {
        return res.status(422).json({
          success: false,
          error: 'no_claimed_seed',
          message: 'No claimed seed in this prospect family — nothing to attribute the grant to.',
        });
      }
      tenantId = claimed.tenantId;
      customerId = claimed.customerId;
    }

    if (!customerId) {
      return res.status(422).json({
        success: false,
        error: 'no_owner_customer',
        message: "The grant tenant has no owner-linked customer to grant access to.",
      });
    }

    await accessService.recordUnlock({
      tenantId,
      customerId,
      surfaceType: 'prospect_report',
      surfaceKey: prospectId,
      unlockType: 'owner_claim',
    });

    const subjectSeedId = await prospectReportService.resolveSubjectSeedId(prospectId, {
      tenantId,
    });
    const full = await prospectReportService.findOrMintFullUnlockLink(
      prospectId,
      getCtx(req),
      { subjectSeedId: subjectSeedId ?? undefined },
    );
    res.json({ success: true, data: { granted: true, tenantId, url: full?.url ?? null } });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Enrich campaign contact fields from Google Places API (opt-in, 72h cache)
router.post('/:id/enrich-contact', async (req: any, res: Response) => {
  try {
    const force = req.body?.force === true;
    const { MarketingGbpEnhancerService } = await import('../services/MarketingGbpEnhancerService.js');
    const result = await MarketingGbpEnhancerService.getInstance().populateContactFields(
      req.params.id,
      getCtx(req),
      { force },
    );
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Contact readiness for stage-gate UI check
router.get('/:id/contact-readiness', async (req: any, res: Response) => {
  try {
    const readiness = await MarketingCampaignService.getContactReadiness(req.params.id, getCtx(req));
    res.json({ success: true, data: readiness });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// ─── Outreach log (Sprint 2) ────────────────────────────────────────────
const outreachService = MarketingOutreachService.getInstance();

// Log a contact attempt (creates log + fresh-data snapshot + rollup update)
router.post('/:id/outreach', async (req: any, res: Response) => {
  try {
    const parsed = outreachLogSchema.parse(req.body);
    // §13.4: when an anchor is attached, validate it BEFORE creating the
    // log row so a bad anchor_id doesn't leave an orphan contact record.
    if (parsed.anchor_id) {
      const { default: manualOutreachAnchorService } = await import(
        '../services/intelligence/ManualOutreachAnchorService.js'
      );
      await manualOutreachAnchorService.getAnchor(parsed.anchor_id, getCtx(req));
    }
    const log = await outreachService.logContact({
      campaignId: req.params.id,
      contactChannel: parsed.contact_channel,
      contactDate: parsed.contact_date,
      outcome: parsed.outcome,
      followUpDate: parsed.follow_up_date,
      notes: parsed.notes,
      messageSnapshot: parsed.message_snapshot,
      messageSubject: parsed.message_subject,
      previewToken: parsed.preview_token,
      contactedBy: req.user?.id,
      callDetails: parsed.call_details ?? null,
      updateWorksheet: parsed.update_worksheet ?? false,
    }, getCtx(req));
    // §13.4: back-fill the anchor snapshot + verification results onto the
    // created log row, write the canonical seed touch, process NAP
    // verification write-back, and mark the anchor used. Best-effort —
    // the contact log itself must not fail if anchor attachment does.
    if (parsed.anchor_id) {
      try {
        const { default: manualOutreachAnchorService } = await import(
          '../services/intelligence/ManualOutreachAnchorService.js'
        );
        await manualOutreachAnchorService.attachAnchorToOutreachLog({
          logId: log.id,
          anchorId: parsed.anchor_id,
          verificationResults: parsed.verification_results,
          callResult: parsed.call_details?.call_result ?? parsed.outcome,
          channel: parsed.contact_channel,
        }, getCtx(req));
      } catch (anchorErr) {
        logger.warn('Outreach log anchor attachment failed (swallowed)', getCtx(req), {
          logId: log.id,
          anchorId: parsed.anchor_id,
          error: anchorErr instanceof Error ? anchorErr.message : String(anchorErr),
        });
      }
    }
    // ★ Seed Outreach Courtesy Window: sync seed outreach_state from the
    // logged outcome. Fire-and-forget — errors are logged but do not
    // affect the 201 response.
    try {
      await SeedOutreachStateSync.getInstance().syncFromLog({
        campaignId: req.params.id,
        outcome: parsed.outcome,
        callDetails: parsed.call_details ?? null,
        ctx: getCtx(req),
      });
    } catch (syncErr) {
      logger.warn('SeedOutreachStateSync.syncFromLog failed', undefined, {
        campaignId: req.params.id,
        error: syncErr instanceof Error ? syncErr.message : String(syncErr),
      });
    }
    // Four-Act cascade (migration 348): C2 delivered writes the announce
    // marker the queue reads. A voicemail/no-answer log never ticks the flag.
    if (parsed.call_details?.announce_delivered === true) {
      try {
        const { default: announceService } = await import('../services/SeedAnnounceService.js');
        const channel =
          parsed.contact_channel === 'phone'
            ? 'call'
            : parsed.contact_channel === 'email'
              ? 'email'
              : 'other';
        await announceService.markDeliveredForCampaign(
          req.params.id,
          {
            channel,
            notes: parsed.notes,
            verificationResults: parsed.verification_results,
          },
          {
            actorId: (req as any).user?.userId || (req as any).user?.id,
            actorType: 'user',
            ip: req.ip,
            userAgent: req.get('User-Agent'),
          },
        );
      } catch (announceErr) {
        logger.warn('SeedAnnounceService.markDeliveredForCampaign failed (swallowed)', getCtx(req), {
          campaignId: req.params.id,
          error: announceErr instanceof Error ? announceErr.message : String(announceErr),
        });
      }
    }
    res.status(201).json({ success: true, data: log });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

/**
 * GET /campaigns/cascade-batch?campaignIds=a,b,c
 *
 * Batch campaign cascades for the PG VAST board — resolves campaign-linked
 * seeds whose queue row has no direct `seed_id`.
 */
router.get('/campaigns/cascade-batch', async (req: any, res: Response) => {
  try {
    const campaignIds = (req.query.campaignIds as string | undefined)
      ?.split(',')
      .map((id) => id.trim())
      .filter(Boolean);
    if (!campaignIds || campaignIds.length === 0) {
      return res.status(400).json({ success: false, error: 'campaign_ids_required' });
    }
    const cascades = await CampaignCascadeService.getForCampaigns(campaignIds, getCtx(req));
    res.json({ success: true, cascades });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

/**
 * GET /campaigns/:id/cascade
 *
 * Campaign-scoped Four-Act execution view for the Project Plan tab's
 * `#execution` surface. Resolves the campaign's primary seed and returns the
 * same per-prospect summary the seed page uses, plus announce queue state.
 */
router.get('/campaigns/:id/cascade', async (req: any, res: Response) => {
  try {
    const data = await CampaignCascadeService.getForCampaign(req.params.id, getCtx(req));
    res.json({ success: true, data });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

const confirmPageMintSchema = z.object({
  fact: z.object({
    field: z.string().max(80).optional(),
    label: z.string().max(300).optional(),
    expected: z.string().max(500).optional(),
    actual: z.string().max(500).optional(),
    sources: z.array(z.string().max(500)).max(10).optional(),
  }),
});

/**
 * POST /campaigns/:campaignId/confirm-page-token
 *
 * Mint the Four-Act dual-role confirm page token with the desk-picked fact in
 * its metadata. Supersedes prior unconverted confirm tokens for the campaign.
 */
router.post('/campaigns/:campaignId/confirm-page-token', async (req: any, res: Response) => {
  try {
    const parsed = confirmPageMintSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: 'validation_error', details: parsed.error.issues });
    }
    const result = await ConfirmPageService.mintForCampaign(
      req.params.campaignId,
      parsed.data.fact,
      {
        actorId: (req as any).user?.userId || (req as any).user?.id,
        actorType: 'user',
      },
    );
    res.status(201).json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// List the outreach log for a campaign
router.get('/:id/outreach', async (req: any, res: Response) => {
  try {
    const log = await outreachService.listLog(req.params.id, getCtx(req));
    res.json({ success: true, data: log });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Dispatch a pending (or failed) outreach draft — the operator send path
// for recovery cascade steps and the resolution delivery email. Email rows
// send via emailService; phone/social rows mark an operator-confirmed
// manual send. Optional body overrides ({to, subject, body}) let the
// operator edit before sending — the log row records what actually went out.
router.post('/:campaignId/outreach/:logId/send', async (req: any, res: Response) => {
  try {
    const { campaignId, logId } = req.params;
    const result = await RecoveryResolutionService.sendPendingDelivery(logId, {
      campaignId,
      to: typeof req.body?.to === 'string' ? req.body.to : undefined,
      subject: typeof req.body?.subject === 'string' ? req.body.subject : undefined,
      body: typeof req.body?.body === 'string' ? req.body.body : undefined,
    }, getCtx(req));
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Get a fresh-data snapshot for the contact message composer (pre-send)
router.get('/:id/fresh-snapshot', async (req: any, res: Response) => {
  try {
    const snapshot = await outreachService.buildFreshSnapshot(req.params.id, getCtx(req));
    res.json({ success: true, data: snapshot });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Edit a log entry
router.put('/outreach/:logId', async (req: any, res: Response) => {
  try {
    const parsed = outreachEditSchema.parse(req.body);
    const updated = await outreachService.editLog(req.params.logId, {
      contactChannel: parsed.contact_channel,
      contactDate: parsed.contact_date,
      outcome: parsed.outcome,
      followUpDate: parsed.follow_up_date,
      notes: parsed.notes,
      messageSnapshot: parsed.message_snapshot,
      messageSubject: parsed.message_subject,
      previewToken: parsed.preview_token,
    }, getCtx(req));
    res.json({ success: true, data: updated });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// Delete a log entry
router.delete('/outreach/:logId', async (req: any, res: Response) => {
  try {
    await outreachService.deleteLog(req.params.logId, getCtx(req));
    res.json({ success: true });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Mark a follow-up as completed
router.post('/outreach/:logId/complete', async (req: any, res: Response) => {
  try {
    const updated = await outreachService.completeFollowUp(req.params.logId, getCtx(req));
    res.json({ success: true, data: updated });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Unified follow-up worklist — campaign rollups + queue cadence + cascade
// announce silence (Four-Act §2.1), bucketed overdue / due today / upcoming.
router.get('/follow-ups/worklist', async (req: any, res: Response) => {
  try {
    const upcomingDays = Math.min(Number(req.query.upcoming_days) || 7, 30);
    const result = await outreachService.getFollowUpsWorklist({ upcomingDays }, getCtx(req));
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Dashboard: follow-ups due (overdue / due today / this week)
router.get('/follow-ups-due', async (req: any, res: Response) => {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const weekOut = new Date(today);
    weekOut.setDate(weekOut.getDate() + 7);
    const result = await outreachService.getFollowUpsDue({
      from: today,
      to: weekOut,
      assignedTo: req.query.assigned_to as string | undefined,
    }, getCtx(req));
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// ─── Hot-prospect (Sprint 3) ────────────────────────────────────────────
const hotProspectService = MarketingHotProspectService.getInstance();

// List hot prospects (dashboard view)
router.get('/hot-prospects', async (req: any, res: Response) => {
  try {
    const prospects = await hotProspectService.listHotProspects({
      stage: req.query.stage as string | undefined,
      city: req.query.city as string | undefined,
      state: req.query.state as string | undefined,
      category: req.query.category as string | undefined,
    }, getCtx(req));
    res.json({ success: true, data: { prospects } });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Operator override: mark hot / not hot
router.put('/:id/hot-prospect', async (req: any, res: Response) => {
  try {
    const parsed = hotProspectOverrideSchema.parse(req.body);
    const campaign = parsed.isHot
      ? await hotProspectService.setHot(req.params.id, parsed.reason || 'Operator marked hot', getCtx(req))
      : await hotProspectService.setNotHot(req.params.id, getCtx(req));
    res.json({ success: true, data: campaign });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// Clear deprioritization (resume auto-follow-ups)
router.post('/:id/clear-deprioritized', async (req: any, res: Response) => {
  try {
    const campaign = await hotProspectService.clearDeprioritized(req.params.id, getCtx(req));
    res.json({
      success: true,
      data: {
        is_hot_prospect: campaign.is_hot_prospect,
        hot_prospect_deprioritized: campaign.hot_prospect_deprioritized,
        auto_followup_count: campaign.auto_followup_count,
      },
    });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Sprint 4: manually sync a business_analysis audit onto its campaign.
// The write always targets the audit's owning campaign; :id must be that
// campaign or a sibling inheriting the audit (then the primary is written
// and the report flags syncedToPrimary).
router.post('/:id/audits/:auditId/sync', async (req: any, res: Response) => {
  try {
    const report = await hotProspectService.syncFromAudit(req.params.auditId, getCtx(req), {
      requestedCampaignId: req.params.id,
    });
    res.json({ success: true, data: report });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Sprint 5: retrieve persisted sync report for an execution
router.get('/executions/:executionId/sync-report', async (req: any, res: Response) => {
  try {
    const report = await hotProspectService.getSyncReport(req.params.executionId, getCtx(req));
    res.json({ success: true, data: report });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Sprint 5: create a business-scope child campaign from an unmatched scan business
router.post('/:id/derive-from-scan', async (req: any, res: Response) => {
  try {
    const business = req.body?.business;
    if (!business || typeof business !== 'object' || !business.business_name) {
      return res.status(400).json({ success: false, error: 'validation_error', details: [{ message: 'business.business_name is required' }] });
    }
    const result = await hotProspectService.deriveBusinessCampaignFromScanBusiness(
      req.params.id,
      business,
      getCtx(req),
    );
    res.status(result.created ? 201 : 200).json({ success: true, data: result.campaign, created: result.created });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Sprint 5: bulk create business-scope children for all unmatched businesses in a sync report
const deriveAllUnmatchedSchema = z.object({
  executionId: z.string().min(1),
});

router.post('/:id/derive-all-unmatched', async (req: any, res: Response) => {
  try {
    const parsed = deriveAllUnmatchedSchema.parse(req.body);
    const report = await hotProspectService.getSyncReport(parsed.executionId, getCtx(req));
    if (!report || !report.unmatched?.length) {
      return res.json({ success: true, data: { created: [], failed: [], message: 'No unmatched businesses in sync report' } });
    }

    // Load the execution to get the raw output for the full business JSON.
    // The sync report's unmatched entries only have {businessName, reason} —
    // we need the full business objects to seed the child campaigns.
    const execution = await MarketingPromptService.getExecution(parsed.executionId, getCtx(req));
    if (!execution) {
      return res.status(404).json({ success: false, error: 'not_found', message: 'Execution not found' });
    }
    const parsedJson = hotProspectService.parseOutputJson(execution.raw_output);
    if (!parsedJson) {
      return res.status(400).json({ success: false, error: 'parse_error', message: 'Could not parse execution output' });
    }
    const businesses: any[] = parsedJson.businesses ?? [];
    const unmatchedNames = new Set(report.unmatched.map((u: any) => (u.businessName || '').toLowerCase().trim()));
    const unmatchedBusinesses = businesses.filter((b) => unmatchedNames.has((b.business_name || '').toLowerCase().trim()));

    const created: Array<{ campaignId: string; businessName: string }> = [];
    const failed: Array<{ businessName: string; error: string }> = [];

    for (const business of unmatchedBusinesses) {
      try {
        const result = await hotProspectService.deriveBusinessCampaignFromScanBusiness(
          req.params.id,
          business,
          getCtx(req),
        );
        created.push({ campaignId: result.campaign.id, businessName: business.business_name });
      } catch (err: any) {
        failed.push({ businessName: business.business_name ?? '', error: err.message ?? 'Unknown error' });
      }
    }

    res.json({ success: true, data: { created, failed } });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// Manual campaign→tenant link (sets last_touch_source='manual', fires conversion notification)
router.post('/:id/link-tenant', async (req: any, res: Response) => {
  try {
    const parsed = linkTenantSchema.parse(req.body);
    const campaign = await MarketingCampaignService.linkTenant({
      campaignId: req.params.id,
      tenantId: parsed.tenant_id,
      conversionSource: 'manual',
      changedBy: req.user?.id,
    }, getCtx(req));
    res.json({ success: true, data: campaign });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// Derive a business-scope child campaign from a discovered competitor.
// Seeds business_name + estimated_tier from the payload; inherits category,
// city, neighborhood, tone, attributes from the parent. Child starts at `seek`.
// `rating` accepts either scale: GBP's 0–5 (e.g. from google.rating) or the
// intelligence-discovery audit's 0–10. Values > 5 are normalized to 0–5
// (divided by 2) before reaching the service, whose tier inference + notes
// display assume a 0–5 scale.
const deriveBusinessSchema = z.object({
  business_name: z.string().min(1).max(255),
  rating: z.number().min(0).max(10).optional(),
  review_count: z.number().int().min(0).optional(),
  location: z.string().max(500).optional(),
  detected_signals: z.array(z.string()).optional(),
  assigned_to: z.string().optional(),
  // NAP handoff (Migration 253 — GAP-E4): discovery audits surface these
  // per discovered business; forward them so the derived campaign is born
  // with the discovery pass's NAP instead of just business_name.
  phone: z.string().max(100).optional(),
  email: z.string().max(320).optional(),
  website: z.string().max(2000).optional(),
  gbp_url: z.string().max(2000).optional(),
  // Analyst-written public description from the discovery scan. Capped at the
  // listing's own limit (500) — the disclosure sentence is appended downstream.
  description: z.string().max(500).optional(),
  address: z.string().max(500).optional(),
  address_line1: z.string().max(500).optional(),
  address_line2: z.string().max(500).optional(),
  address_city: z.string().max(200).optional(),
  address_state: z.string().max(100).optional(),
  address_zip: z.string().max(40).optional(),
  address_country: z.string().max(100).optional(),
  // Category identification overrides: when spawning from a category-ID
  // campaign, the identified category/city/state may differ from the parent's.
  category_override: z.string().max(255).optional(),
  city_override: z.string().max(255).optional(),
  state_override: z.string().max(255).optional(),
  // Two-lane triage (GAP-E3 + discovery verdict): the discovery candidate's
  // assessment context — validated + normalized by validateDiscoveryContext
  // at the boundary (invalid → dropped, never blocks). Carries INT_* signals,
  // provenance, fit/confidence, bronze attribution, competitive weaknesses —
  // the partial-verdict evidence that seeds the campaign's stub audit.
  discovery_context: z.record(z.string(), z.any()).optional(),
  intelligence_run_id: z.string().max(100).optional(),
});

router.post('/:id/derive-business', async (req: any, res: Response) => {
  try {
    const parsed = deriveBusinessSchema.parse(req.body);
    const normalizedRating =
      parsed.rating == null ? undefined : parsed.rating > 5 ? parsed.rating / 2 : parsed.rating;
    const campaign = await MarketingCampaignService.deriveBusinessCampaign({
      parentId: req.params.id,
      businessName: parsed.business_name,
      rating: normalizedRating,
      reviewCount: parsed.review_count,
      location: parsed.location,
      detectedSignals: parsed.detected_signals,
      assignedTo: parsed.assigned_to ?? req.user?.id,
      // NAP handoff — prefer explicit structured address fields, fall back
      // to the flat `address` string into addressLine1 so a discovery
      // payload that only carries a single address line still seeds NAP.
      phone: parsed.phone,
      email: parsed.email,
      websiteUrl: parsed.website,
      gbpUrl: parsed.gbp_url,
      description: parsed.description,
      addressLine1: parsed.address_line1 ?? parsed.address,
      addressLine2: parsed.address_line2,
      addressCity: parsed.address_city,
      addressState: parsed.address_state,
      addressZip: parsed.address_zip,
      addressCountry: parsed.address_country,
      categoryOverride: parsed.category_override,
      cityOverride: parsed.city_override,
      stateOverride: parsed.state_override,
      // Migration 253 — GAP-E3 discovery context handoff (validation boundary
      // is at the route: malformed context drops to null, never blocks).
      discoveryContext: parsed.discovery_context
        ? validateDiscoveryContext(parsed.discovery_context)
        : undefined,
      intelligenceRunId: parsed.intelligence_run_id,
    }, getCtx(req));
    res.status(201).json({ success: true, data: campaign });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// ====================
// CATEGORY IDENTIFICATION — composite action
// ====================
// When an operator identifies a business's category from a category-ID audit,
// this endpoint performs the full sequenced action in one request:
//   1. If the category is new (is_known=false), register it in the service
//      category vocab so it appears in future campaign forms.
//   2. Route the business to the chosen destination:
//      - "queue"   → addToQueue with source_kind='category_identification'
//      - "verify"  → addToQueue with initial_status='verify_then_outreach'
//      - "campaign" → deriveBusinessCampaign with category/city/state overrides
//      - "secondary" → registerIdentifiedCategory on THIS campaign — fills the
//        primary slot when empty, otherwise appends to secondary_categories
//      - "primary"   → promoteIdentifiedCategory on THIS campaign — swaps the
//        label into the primary slot and demotes the incumbent primary into
//        secondary_categories (prospect keeps every shelf + its enrichments)
// The operator never has to think "add category first, then queue" — the
// destination action absorbs vocab registration as a precondition step.

const categoryIdentificationActSchema = z.object({
  category_label: z.string().min(1).max(255),
  is_known: z.boolean(),
  destination: z.enum(['queue', 'verify', 'campaign', 'secondary', 'primary']),
  business_name: z.string().min(1).max(255),
  city: z.string().max(255).optional(),
  state: z.string().max(255).optional(),
  confidence: z.enum(['high', 'medium', 'low']).optional(),
});

router.post('/:id/category-identification/act', async (req: any, res: Response) => {
  try {
    const parsed = categoryIdentificationActSchema.parse(req.body);
    const ctx = getCtx(req);
    const campaignId = req.params.id;

    // Load the parent campaign to inherit city/state if not provided in the payload.
    const parent = await MarketingCampaignService.getCampaign(campaignId, ctx);
    if (!parent) {
      return res.status(404).json({ success: false, error: 'campaign_not_found' });
    }

    const categoryLabel = parsed.category_label.trim();
    const categorySlug = categoryLabel.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    const city = parsed.city ?? parent.city ?? undefined;
    const state = parsed.state ?? parent.state ?? undefined;

    // Load the most recent category_identification audit on this campaign
    // to extract the structured NAP block. The NAP is forwarded to the
    // spawned campaign / queue entry so the operator doesn't have to re-key
    // contact info that the analyst already surfaced.
    const latestCatIdAudit = await prisma.mkt_audits_list.findFirst({
      where: { campaign_id: campaignId, platform: 'category_identification' },
      orderBy: { created_at: 'desc' },
      take: 1,
    });
    const auditNap = (latestCatIdAudit?.audit_data as any)?.nap ?? {};
    const auditDigitalFootprint = (latestCatIdAudit?.audit_data as any)?.digital_footprint ?? {};

    // NAP source priority mirrors syncFromCategoryIdentificationAudit:
    //   business_name : nap.canonical_name → parsed.business_name
    //   phone         : nap.phone
    //   website       : nap.website → digital_footprint.website_url
    //   address       : nap.address_line1 (structured)
    const napBusinessName = auditNap.canonical_name ?? parsed.business_name;
    const napPhone = auditNap.phone ?? null;
    const napWebsite = auditNap.website ?? auditDigitalFootprint.website_url ?? null;
    const napAddressLine1 = auditNap.address_line1 ?? null;
    const napDirectoryProfiles = (auditNap.directory_profile_urls ?? []).map((d: any) => ({
      platform: d.platform,
      url: d.url,
      claim_status: 'unknown' as const,
      star_rating: null,
      review_count: null,
    }));

    // Social profiles ride the same handoff — the analyst emits them under
    // digital_footprint.social_profiles ({platform,url}); entries with no URL
    // carry nothing the campaign can use.
    const auditSocialProfiles = (Array.isArray(auditDigitalFootprint.social_profiles)
      ? auditDigitalFootprint.social_profiles
      : [])
      .filter((s: any) => s && typeof s.platform === 'string' && typeof s.url === 'string' && s.url.trim())
      .map((s: any) => ({ platform: s.platform, url: s.url }));

    // Dual-lane attribution carry (COMPETITIVE_WEAKNESS_ATTRIBUTION_SPEC §8):
    // a prospect found by both discovery lanes carries merged attribution on
    // its queue row. Category identification re-routes the same business
    // under a different category — the queue dedup triple (name+city+
    // category) can't see across categories, so look up the prior row by
    // name (+city/state when present) and re-emit its discovery attribution.
    // The new queue row / spawned campaign then keeps both lanes' evidence
    // instead of starting attribution-free.
    let priorAttributionEntry: any = null;
    try {
      const priorWhere: any = {
        status: { in: ['queued', 'verify_then_outreach', 'hold', 'in_thread', 'campaign_created'] },
        OR: [
          { business_name: { equals: napBusinessName, mode: 'insensitive' } },
          { title: { equals: napBusinessName, mode: 'insensitive' } },
        ],
      };
      if (city) priorWhere.city = { equals: city, mode: 'insensitive' };
      if (state) priorWhere.state = { equals: state, mode: 'insensitive' };
      const priorCandidates = await prisma.mkt_prospect_queue.findMany({ where: priorWhere });
      const attributionRichness = (e: any): number => {
        const snap = (e.business_snapshot as any) ?? {};
        return (Array.isArray(snap.bronze_attribution) ? snap.bronze_attribution.length : 0)
          + (Array.isArray(snap.competitive_weaknesses) ? snap.competitive_weaknesses.length : 0)
          + (Array.isArray(e.discovery_provenance) ? e.discovery_provenance.length : 0)
          + (Array.isArray(e.discovery_signals) ? e.discovery_signals.length : 0);
      };
      priorAttributionEntry = priorCandidates
        .filter((e) => attributionRichness(e) > 0)
        .sort((a, b) => attributionRichness(b) - attributionRichness(a))[0] ?? null;
    } catch (lookupError) {
      logger.warn('category-identification/act: prior-attribution lookup failed (non-fatal)', ctx, {
        error: (lookupError as Error).message,
      });
    }
    const priorSnapshot = (priorAttributionEntry?.business_snapshot as Record<string, any>) ?? {};
    // The snapshot keys mergeAttributionOnDedup unions on a dedup hit —
    // re-emitted verbatim so a same-category re-queue merges idempotently.
    const priorSnapshotAttribution = {
      bronze_attribution: Array.isArray(priorSnapshot.bronze_attribution) ? priorSnapshot.bronze_attribution : undefined,
      competitive_weaknesses: Array.isArray(priorSnapshot.competitive_weaknesses) ? priorSnapshot.competitive_weaknesses : undefined,
      // This row files under the IDENTIFIED category, so the origin scan's
      // category context must ride the snapshot to survive promotion
      // (createCampaignFromQueue reads it as discovery source_category).
      source_category: (priorAttributionEntry?.category as string | null) ?? undefined,
    };
    const priorIntelligenceColumns = priorAttributionEntry ? {
      category_fit: priorAttributionEntry.category_fit ?? undefined,
      identity_confidence: priorAttributionEntry.identity_confidence ?? undefined,
      location_status: priorAttributionEntry.location_status ?? undefined,
      discovery_provenance: (priorAttributionEntry.discovery_provenance as any) ?? undefined,
      discovery_signals: (priorAttributionEntry.discovery_signals as any) ?? undefined,
      business_seek_priority: priorAttributionEntry.business_seek_priority ?? undefined,
      intelligence_run_id: priorAttributionEntry.intelligence_run_id ?? undefined,
    } : {};

    // Rebuild the discovery context for the direct-to-campaign destination —
    // mirrors createCampaignFromQueue's intelligence_seek block so the
    // spawned campaign gets the same partial verdict + attribution a queue
    // promotion would produce (spec §8).
    let priorDiscoveryContext: DiscoveryContext | undefined;
    const priorRunId = priorIntelligenceColumns.intelligence_run_id;
    if (priorAttributionEntry) {
      let focus: 'emerging' | 'competitive' | undefined;
      if (priorRunId) {
        const run = await prisma.mkt_intelligence_runs
          .findUnique({ where: { id: priorRunId }, select: { focus: true } })
          .catch(() => null);
        if (run?.focus === 'emerging' || run?.focus === 'competitive') focus = run.focus;
      }
      priorDiscoveryContext = validateDiscoveryContext({
        focus,
        discovered_at: priorAttributionEntry.created_at?.toISOString?.() ?? undefined,
        business_seek_priority: priorAttributionEntry.business_seek_priority ?? undefined,
        category_fit: priorAttributionEntry.category_fit ?? undefined,
        identity_confidence: priorAttributionEntry.identity_confidence ?? undefined,
        location_status: priorAttributionEntry.location_status ?? undefined,
        seek_batch_id: priorAttributionEntry.seek_batch_id ?? undefined,
        source_category: (priorAttributionEntry.category as string | null) ?? undefined,
        discovery_signals: (priorAttributionEntry.discovery_signals as any) ?? [],
        discovery_provenance: (priorAttributionEntry.discovery_provenance as any) ?? [],
        bronze_attribution: priorSnapshotAttribution.bronze_attribution,
        competitive_weaknesses: priorSnapshotAttribution.competitive_weaknesses,
      }) ?? undefined;
    }

    // Step 1: Register the category in vocab if it's new. The analyst's
    // is_known flag is advisory — membership in the operator-selectable union
    // (platform_categories ∪ mkt_service_categories_list) is a server-side
    // fact, so a stale audit or a false negative cannot mint a duplicate row
    // (CATEGORY_IDENTIFICATION_VOCAB_INJECTION_SPEC §4.6). Lookup failure
    // fails open to the flag-driven behaviour — the backstop can only
    // prevent writes, never add failure modes to the destination action.
    let categoryAdded = false;
    if (!parsed.is_known) {
      let alreadyKnown: boolean | null = null;
      try {
        alreadyKnown = await CategoryVocabularyService.isKnownLabel(categoryLabel, ctx);
      } catch {
        // Vocabulary lookup failed — fall back to trusting the flag.
      }
      if (alreadyKnown === true) {
        logger.info('Skipped vocab registration — label already in category vocabulary', ctx, {
          campaignId,
          categoryLabel,
        });
      } else {
        // Warn when the slug collides with an existing vocab value under a
        // different label — the upsert would overwrite that row's label.
        const collision = await CategoryVocabularyService.findRegisteredValue(categorySlug, ctx).catch(() => null);
        if (collision && collision.label.trim().toLowerCase() !== categoryLabel.toLowerCase()) {
          logger.warn('Vocab value collision — slug exists under a different label', ctx, {
            campaignId,
            value: categorySlug,
            existingLabel: collision.label,
            newLabel: categoryLabel,
          });
        }
        await MarketingServiceCategoryService.upsertCategory({
          value: categorySlug || categoryLabel,
          label: categoryLabel,
          isActive: true,
        }, ctx);
        categoryAdded = true;
      }
    }

    // Shelf mint runs regardless of vocabulary membership — a label that is
    // already "known" via the campaign/enrichment supplement can still lack
    // a platform_categories row, and the mv shelf endpoints resolve
    // platform_categories only. ensurePlatformShelf is idempotent and never
    // throws.
    await CategoryVocabularyService.ensurePlatformShelf(categoryLabel, ctx);

    // Step 2: Route to the chosen destination.
    if (parsed.destination === 'campaign') {
      // Spawn a business-scope child campaign with the identified category.
      // NAP handoff: forward the audit's nap block so the child is born with
      // phone / website / address / directory profiles — the operator should
      // never have to spawn a campaign without the business's NAP.
      let child: any;
      try {
        child = await MarketingCampaignService.deriveBusinessCampaign({
          parentId: campaignId,
          businessName: napBusinessName,
          categoryOverride: categoryLabel,
          cityOverride: city,
          stateOverride: state,
          assignedTo: req.user?.id,
          note: `Category identified via category-ID campaign. Category: ${categoryLabel} (confidence: ${parsed.confidence ?? 'unknown'}).`,
          // NAP handoff from the category-identification audit
          phone: napPhone ?? undefined,
          websiteUrl: napWebsite ?? undefined,
          addressLine1: napAddressLine1 ?? undefined,
          addressLine2: auditNap.address_line2 ?? undefined,
          addressCity: auditNap.city ?? undefined,
          addressState: auditNap.state ?? undefined,
          addressZip: auditNap.postal_code ?? undefined,
          addressCountry: auditNap.country_code ?? undefined,
          directoryProfiles: napDirectoryProfiles.length > 0 ? napDirectoryProfiles : undefined,
          socialProfiles: auditSocialProfiles.length > 0 ? auditSocialProfiles : undefined,
          // Carried dual-lane discovery attribution (spec §8) — the spawned
          // campaign is born with the merged evidence + partial verdict a
          // queue promotion would produce, not attribution-free.
          discoveryContext: priorDiscoveryContext,
          intelligenceRunId: priorRunId,
        }, ctx);
      } catch (deriveErr) {
        // Migration 271 — structural-duplicate guardrail: an active campaign
        // for this business already exists. Instead of surfacing a bare 409,
        // register the identified category on the existing campaign (primary
        // slot when empty, otherwise secondary) and report it the same way
        // the queue path does.
        if (deriveErr instanceof ConflictError && (deriveErr as any).existingCampaignId) {
          const existingId: string = (deriveErr as any).existingCampaignId;
          const registration = await MarketingCampaignService.registerIdentifiedCategory(
            existingId,
            categoryLabel,
            ctx,
          );
          return res.status(201).json({
            success: true,
            data: {
              kind: 'campaign_exists',
              id: existingId,
              campaignId: existingId,
              category_added: categoryAdded,
              category_label: categoryLabel,
              registered_as: registration.registeredAs,
            },
          });
        }
        throw deriveErr;
      }
      return res.status(201).json({
        success: true,
        data: {
          kind: 'campaign_created',
          id: child.id,
          campaign: child,
          category_added: categoryAdded,
          category_label: categoryLabel,
        },
      });
    }

    if (parsed.destination === 'primary') {
      // Promote the candidate to this campaign's primary category — the
      // incumbent primary demotes into secondary_categories so the prospect
      // retains every shelf assignment (and its enrichments), not just the
      // newly promoted one. Business-scope only: on an aggregate scan
      // campaign the category is the scan context, not a prospect shelf.
      if (parent.scope !== 'business') {
        return res.status(400).json({
          success: false,
          error: 'primary_promotion_requires_business_scope',
        });
      }
      const promotion = await MarketingCampaignService.promoteIdentifiedCategory(
        campaignId,
        categoryLabel,
        ctx,
      );

      // Post-seed propagation — RETIRE-AND-REPLACE, not co-visible siblings:
      // a seed is a child of the campaign, but exactly ONE child is live per
      // campaign so seed claim has a single source. When the campaign is
      // already seeded, the prior child is suppressed (terminal — off every
      // public surface, still linked for audit) and a successor seed is born
      // under the new primary, mirroring the outgoing seed's publish state.
      // Owner-facing seeds are left entirely alone: 'claimed' means the
      // listing has an owner, 'invited' means a live claim token is in the
      // wild — in both cases the prospect keeps its current filing.
      let replacementSeed: { seedId: string; listingId: string; slug: string } | null = null;
      let retiredSeedIds: string[] = [];
      if (promotion.registeredAs === 'primary') {
        try {
          const linked = await prisma.$queryRaw<{ seed_id: string; status: string | null }[]>`
            SELECT dscl.seed_id, dps.status
            FROM directory_seed_campaign_links dscl
            JOIN directory_presence_seeds dps ON dps.id = dscl.seed_id
            WHERE dscl.campaign_id = ${campaignId}
              AND dscl.link_role = 'primary'
          `;
          const ownerFacing = linked.some(
            (s) => s.status === 'claimed' || s.status === 'invited',
          );
          if (linked.length > 0 && !ownerFacing) {
            const { default: DirectoryPresenceSeedService } =
              await import('../services/DirectoryPresenceSeedService.js');
            const seedCtx = {
              actorType: 'user' as const,
              actorId: (req as any).user?.userId || (req as any).user?.id,
              ip: req.ip,
              userAgent: req.get('User-Agent'),
            };
            // createFromCampaign's idempotency is shelf-aware AND ignores
            // suppressed children: it only returns an existing seed when a
            // LIVE linked listing already covers the campaign's current
            // primary — otherwise it births the successor (created: true).
            const created = await DirectoryPresenceSeedService.createFromCampaign(
              campaignId,
              { publish: linked.some((s) => s.status === 'published' || s.status === 'invited') },
              seedCtx,
            );
            if (created.created) {
              replacementSeed = {
                seedId: created.seedId,
                listingId: created.listingId,
                slug: created.slug,
              };
              for (const s of linked) {
                if (s.status !== 'suppressed') {
                  await DirectoryPresenceSeedService.updateStatus(
                    s.seed_id,
                    'suppressed',
                    seedCtx,
                  );
                  retiredSeedIds.push(s.seed_id);
                }
              }
            }
          }
        } catch (seedErr) {
          // Non-fatal — the promotion already committed; the operator can
          // re-seed through the normal "Add to place listing" path.
          logger.warn('category-identification/act: seed replacement failed (non-fatal)', ctx, {
            error: (seedErr as Error).message,
            campaignId,
            categoryLabel,
          });
        }
      }

      return res.status(201).json({
        success: true,
        data: {
          kind: 'primary_promoted',
          id: campaignId,
          campaignId,
          category_added: categoryAdded,
          category_label: categoryLabel,
          registered_as: promotion.registeredAs,
          demoted_primary: promotion.demotedPrimary,
          replacement_seed: replacementSeed,
          retired_seed_ids: retiredSeedIds,
          campaign: promotion.campaign,
        },
      });
    }

    if (parsed.destination === 'secondary') {
      // Register the candidate directly on the campaign hosting this audit —
      // primary slot when empty, otherwise appended to secondary_categories
      // (case-insensitive dedup → already_present). Same slot-resolution the
      // queue/spawn paths use when the business campaign already exists.
      const registration = await MarketingCampaignService.registerIdentifiedCategory(
        campaignId,
        categoryLabel,
        ctx,
      );
      return res.status(201).json({
        success: true,
        data: {
          kind: 'secondary_registered',
          id: campaignId,
          campaignId,
          category_added: categoryAdded,
          category_label: categoryLabel,
          registered_as: registration.registeredAs,
        },
      });
    }

    // Queue or verify — both go through addToQueue.
    // NAP handoff: include flat NAP fields in business_snapshot so the
    // queue→campaign derive path (createCampaignFromQueue) can forward
    // them to the spawned campaign without re-keying.
    // Secondary handoff: the audit's other candidate categories ride along so
    // the PG shelf sweep (ProvingGroundShelfSweepService) can enrich every
    // shelf this business sits on — primary-only enrichment leaves the
    // secondary public category pages bare.
    const auditCandidates = (latestCatIdAudit?.audit_data as any)?.candidate_categories;
    const snapshotSecondaries = (Array.isArray(auditCandidates) ? auditCandidates : [])
      .map((c: any) => String(c?.category ?? '').trim())
      .filter((c: string, i: number, arr: string[]) =>
        c.length > 0
        && c.toLowerCase() !== categoryLabel.toLowerCase()
        && arr.findIndex((x) => x.toLowerCase() === c.toLowerCase()) === i,
      )
      .slice(0, 9);
    const queueResult = await MarketingProspectQueueService.addToQueue({
      business_name: napBusinessName,
      title: napBusinessName,
      category: categoryLabel,
      city,
      state,
      source_kind: 'category_identification',
      source_campaign_id: campaignId,
      source_audit_id: latestCatIdAudit?.id,
      business_snapshot: {
        identified_category: categoryLabel,
        confidence: parsed.confidence,
        category_added: categoryAdded,
        secondary_categories: snapshotSecondaries,
        // Flat NAP fields — read by createCampaignFromQueue's derive path
        phone: napPhone,
        website: napWebsite,
        address: napAddressLine1,
        address_city: auditNap.city ?? null,
        address_state: auditNap.state ?? null,
        address_zip: auditNap.postal_code ?? null,
        address_country: auditNap.country_code ?? null,
        // Structured NAP block for downstream consumers / UI display
        nap: auditNap,
        // Social profiles from the audit's digital_footprint — read by
        // createCampaignFromQueue as verifiedSocialProfiles and written to
        // the promoted campaign's social_profiles.
        social_profiles: auditSocialProfiles.length > 0 ? auditSocialProfiles : undefined,
        // Carried dual-lane attribution (spec §8) — keeps the merged
        // discovery evidence on the new category's row so promotion
        // produces the same discovery_context + partial verdict.
        ...priorSnapshotAttribution,
      },
      ...priorIntelligenceColumns,
      priority: parsed.confidence === 'high' ? 'high' : 'normal',
      initial_status: parsed.destination === 'verify' ? 'verify_then_outreach' : 'queued',
      queuedBy: req.user?.id,
    }, ctx);

    // Migration 271 — when the prospect's campaign already exists, the
    // identified category had nowhere to land (only the service-category vocab
    // was updated, so the campaign detail showed nothing). Register it on the
    // campaign itself: primary slot when empty, otherwise secondary.
    let registeredAs: 'primary' | 'secondary' | 'already_present' | undefined;
    if (queueResult.kind === 'campaign_exists') {
      const registration = await MarketingCampaignService.registerIdentifiedCategory(
        queueResult.campaignId,
        categoryLabel,
        ctx,
      );
      registeredAs = registration.registeredAs;
    } else if (
      // The audit lives on the business's own campaign (business-scope, same
      // business_name) — the campaign-exists check inside addToQueue excludes
      // the source campaign and never runs when a queue row already exists,
      // so the identified category would only land in the vocab and the
      // operator would see nothing after refresh. Register it here too.
      parent.scope === 'business'
      && parent.business_name
      && parent.business_name.trim().toLowerCase() === napBusinessName.trim().toLowerCase()
    ) {
      const registration = await MarketingCampaignService.registerIdentifiedCategory(
        campaignId,
        categoryLabel,
        ctx,
      );
      registeredAs = registration.registeredAs;
    }

    // addToQueue returns { kind: 'created' | 'already_queued' | 'campaign_exists' }
    return res.status(201).json({
      success: true,
      data: {
        kind: queueResult.kind,
        id: queueResult.kind === 'campaign_exists' ? queueResult.campaignId : queueResult.entry?.id,
        entry: queueResult.kind !== 'campaign_exists' ? queueResult.entry : undefined,
        campaignId: queueResult.kind === 'campaign_exists' ? queueResult.campaignId : undefined,
        category_added: categoryAdded,
        category_label: categoryLabel,
        registered_as: registeredAs,
      },
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// Generate or retrieve demo storefront for a campaign (idempotent — reuses live demo)
router.get('/:id/demo-storefront', async (req: any, res: Response) => {
  try {
    const result = await MarketingCampaignService.generateDemoStorefront(req.params.id, getCtx(req));
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// ====================
// AUDIT ROUTES
// ====================

router.get('/:campaignId/audits', async (req: any, res: Response) => {
  try {
    const audits = await MarketingAuditService.getAuditsByCampaign(req.params.campaignId, getCtx(req));
    res.json({ success: true, data: audits });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

router.post('/:campaignId/audits', async (req: any, res: Response) => {
  try {
    const parsed = auditCreateSchema.parse(req.body);
    const audit = await MarketingAuditService.createAudit({
      campaignId: req.params.campaignId,
      ...parsed,
    }, getCtx(req));
    res.status(201).json({ success: true, data: audit });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

router.put('/audits/:id', async (req: any, res: Response) => {
  try {
    const parsed = auditUpdateSchema.parse(req.body);
    const audit = await MarketingAuditService.updateAudit(req.params.id, parsed, getCtx(req));
    res.json({ success: true, data: audit });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

router.delete('/audits/:id', async (req: any, res: Response) => {
  try {
    await MarketingAuditService.deleteAudit(req.params.id, getCtx(req));
    res.json({ success: true });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// ====================
// OUTREACH INTELLIGENCE ROUTES (Sprint 1 — Outreach Intelligence Prep)
// ====================
// Two-segment /:campaignId/outreach-intelligence routes — safe from the
// GET /:id catch-all (Express only matches /:id against a single segment).
// Registered here alongside the other /:campaignId/* routes (audits, files).

const confidenceEnum = z.enum(['confirmed', 'inferred_low_risk', 'unavailable']);
const sourcedFieldSchema = z.object({
  value: z.string().max(500).nullable(),
  source: z.string().max(500).nullable(),
  source_confidence: confidenceEnum,
});
const teamSignalFieldSchema = z.object({
  value: z.enum(['sole_owner', 'family_team', 'small_staff', 'unknown']),
  quoted_description: z.string().max(500).nullable(),
  source: z.string().max(500).nullable(),
  source_confidence: confidenceEnum,
});

const outreachIntelligenceSchema = z.object({
  linked_audit_reference: z.string().max(255).nullish(),
  prepared_by: z.string().max(255),
  research_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'must be YYYY-MM-DD'),
  owner_name: sourcedFieldSchema,
  business_email: sourcedFieldSchema.refine(
    (f) => !f.value || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.value),
    'business_email must be a valid email when provided',
  ),
  team_signal: teamSignalFieldSchema,
  preferred_contact_channel: sourcedFieldSchema,
  researcher_notes: z.string().max(4000).default(''),
}).superRefine((data, ctx) => {
  // Guardrail: confirmed requires a source citation
  for (const [fieldName, field] of [
    ['owner_name', data.owner_name],
    ['business_email', data.business_email],
    ['preferred_contact_channel', data.preferred_contact_channel],
  ] as const) {
    if (field.source_confidence === 'confirmed' && (!field.source || field.source.trim().length === 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [fieldName, 'source'],
        message: 'A confirmed field must include a source citation',
      });
    }
    // Guardrail: unavailable requires null value
    if (field.source_confidence === 'unavailable' && field.value != null && field.value.trim().length > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [fieldName, 'value'],
        message: 'An unavailable field must have a null value',
      });
    }
  }
  // team_signal source_confidence guardrail (same rules, value can be 'unknown')
  const ts = data.team_signal;
  if (ts.source_confidence === 'confirmed' && (!ts.source || ts.source.trim().length === 0)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['team_signal', 'source'],
      message: 'A confirmed field must include a source citation',
    });
  }
});

// GET /:campaignId/outreach-intelligence — fetch worksheet (with sibling inheritance)
router.get('/:campaignId/outreach-intelligence', async (req: any, res: Response) => {
  try {
    const result = await OutreachIntelligenceService.getForCampaign(req.params.campaignId, getCtx(req));
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// GET /:campaignId/outreach-intelligence/identity-prefill — suggested worksheet
// values built from the campaign's Identity evidence ledger (mkt_identity_evidence).
//
// READ-ONLY: it computes and returns suggestions; nothing is written. The
// operator reviews them in the form and uses the normal PUT to save, so the
// worksheet's "business-published sources only" gate and its
// confirmed-requires-a-citation rule stay human-enforced. Declared before the
// /:id catch-all; three segments, so no /:campaignId/:x route can shadow it.
router.get('/:campaignId/outreach-intelligence/identity-prefill', async (req: any, res: Response) => {
  try {
    const evidence = await IdentityEvidenceService.listForCampaign(req.params.campaignId);
    res.json({ success: true, data: mapEvidenceToWorksheetPrefill(evidence) });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// PUT /:campaignId/outreach-intelligence — upsert (validates + computes salutation)
router.put('/:campaignId/outreach-intelligence', async (req: any, res: Response) => {
  try {
    const parsed = outreachIntelligenceSchema.parse(req.body);
    const result = await OutreachIntelligenceService.upsert(
      req.params.campaignId,
      { payload: { ...parsed, linked_audit_reference: parsed.linked_audit_reference ?? null } as UpsertInput['payload'] },
      getCtx(req),
    );
    res.json({ success: true, data: result });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// DELETE /:campaignId/outreach-intelligence — remove worksheet
router.delete('/:campaignId/outreach-intelligence', async (req: any, res: Response) => {
  try {
    await OutreachIntelligenceService.delete(req.params.campaignId, getCtx(req));
    res.json({ success: true });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// ====================
// HOOK SUGGESTION ROUTES (Sprint 2 — Light-Score Hook Library)
// ====================
// Two-segment /:campaignId/hook-suggestions — safe from the GET /:id
// catch-all (Express only matches /:id against a single segment).

// GET /:campaignId/hook-suggestions — ranked hooks with merge fields resolved
router.get('/:campaignId/hook-suggestions', async (req: any, res: Response) => {
  try {
    const result = await HookSuggestionService.suggestForCampaign(
      req.params.campaignId,
      getCtx(req),
    );
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// ====================
// COLD CALL SCRIPT ROUTES (Sprint 1 — Cold Call Channel)
// ====================
// Two-segment /:campaignId/call-script — safe from the GET /:id
// catch-all (Express only matches /:id against a single segment).

// GET /:campaignId/call-script?angle=&anchorId=&kind= — assembled script.
// anchorId is optional — when present, the anchor's verification question
// and recommended transition are included in the script output (spec §11).
// kind='recon' returns the four-stage recon script (TOUCH LADDER §3) —
// authority mapping before the reveal; default ('pitch') is the
// five-stage cold-call script.
router.get('/:campaignId/call-script', async (req: any, res: Response) => {
  try {
    if (req.query.kind === 'recon') {
      const recon = await CallScriptService.assembleReconForCampaign(
        req.params.campaignId,
        getCtx(req),
      );
      return res.json({ success: true, data: recon });
    }
    const result = await CallScriptService.assembleForCampaign(
      req.params.campaignId,
      req.query.angle as string | undefined,
      getCtx(req),
      req.query.anchorId as string | undefined,
    );
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// GET /:campaignId/ground-truth-status?level= — cache state + estimated
// credit cost for the `google_maps_ground_truth` workspace knob
// (TOUCH LADDER §14.1a). The spend decision is made looking at this number.
router.get('/:campaignId/ground-truth-status', async (req: any, res: Response) => {
  try {
    const { default: HasDataGroundTruthService } = await import('../services/HasDataGroundTruthService.js');
    const level = req.query.level === 'deep' ? 'deep' : 'latest';
    const status = await HasDataGroundTruthService.getPacketStatus(req.params.campaignId, level);
    res.json({ success: true, data: status });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// ====================
// MANUAL OUTREACH SCRIPTS (Manual tab — operator playground / producer)
// ====================
// Two-segment routes — safe from the GET /:id catch-all.

// GET /:campaignId/manual-script — all saved manual docs for the campaign,
// merge-resolved (resolved_fields + resolved_body).
router.get('/:campaignId/manual-script', async (req: any, res: Response) => {
  try {
    const result = await ManualOutreachScriptService.listForCampaign(
      req.params.campaignId,
      getCtx(req),
    );
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// GET /:campaignId/manual-script-templates — template catalog annotated
// with suggested (detected signal fired) + saved (doc exists) flags.
router.get('/:campaignId/manual-script-templates', async (req: any, res: Response) => {
  try {
    const result = await ManualOutreachScriptService.listTemplatesForCampaign(
      req.params.campaignId,
      getCtx(req),
    );
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

const manualScriptPutSchema = z.object({
  template_key: z.string().min(1).max(80),
  title: z.string().min(1).max(255).optional(),
  fields: z.record(z.string(), z.string()).optional(),
  script_body: z.string().min(1).optional(),
  promoted_opener_id: z.string().max(64).nullable().optional(),
  promoted_anchor_id: z.string().max(255).nullable().optional(),
  promoted_header_id: z.string().max(64).nullable().optional(),
  promoted_closer_id: z.string().max(64).nullable().optional(),
});

// PUT /:campaignId/manual-script — upsert the doc for (campaign, template).
// Also stamps promoted_* row ids back after the panel promotes a slot into
// the shared pipeline (importOpener / importHeader / importCloser /
// createCampaignAnchor).
router.put('/:campaignId/manual-script', async (req: any, res: Response) => {
  try {
    const parsed = manualScriptPutSchema.parse(req.body);
    const result = await ManualOutreachScriptService.upsert(
      req.params.campaignId,
      parsed,
      getCtx(req),
    );
    res.json({ success: true, data: result });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// GET /:campaignId/manual-script-merge-context — the global merge values
// (business/city/claim_url/…) used to resolve {{placeholders}} in doc
// reads. Powers the Manual tab's Construction Variables panel + live
// preview without a save round-trip.
router.get('/:campaignId/manual-script-merge-context', async (req: any, res: Response) => {
  try {
    const result = await ManualOutreachScriptService.mergeContextForCampaign(
      req.params.campaignId,
      getCtx(req),
    );
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// ====================
// MANUAL PLAY TEMPLATES (operator-authored — "Save as template")
// ====================
// Single-segment GET — MUST stay before the GET /:id catch-all at the
// end of this file. Spec: docs/LocalBiz/MANUAL_PLAY_TEMPLATE_AUTHORING_SPEC.md

const manualPlayFieldSchema = z.object({
  key: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/),
  label: z.string().min(1).max(120),
  role: z.enum(['opener', 'header', 'closer', 'thesis', 'note']),
  placeholder: z.string().max(500),
  defaultValue: z.string().max(20000),
});

const manualTemplateCreateSchema = z.object({
  key: z.string().regex(/^op_[a-z0-9][a-z0-9_]{1,76}$/).optional(),
  label: z.string().min(1).max(255),
  description: z.string().max(2000),
  anchor_type: z.string().max(40).optional(),
  hook_angle: z.string().max(80).nullable().optional(),
  suggested_when_signal: z.string().max(80).nullable().optional(),
  fields: z.array(manualPlayFieldSchema).min(1).max(40),
  script_body: z.string().min(1).max(50000),
  created_from_campaign_id: z.string().max(255).nullable().optional(),
  created_from_template_key: z.string().max(80).nullable().optional(),
});

const manualTemplateUpdateSchema = manualTemplateCreateSchema
  .omit({ key: true, created_from_campaign_id: true, created_from_template_key: true })
  .partial()
  .extend({ status: z.enum(['active', 'archived']).optional() });

// GET /manual-script-templates — all operator-authored templates (incl.
// archived) for the manage list + modal key-availability check. Catalog
// templates are code-managed and not included.
router.get('/manual-script-templates', async (req: any, res: Response) => {
  try {
    const result = await ManualOutreachScriptService.listOperatorTemplates();
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// POST /manual-script-templates — create an operator template from the
// "Save as template" capture. Key optional (server-slugged op_<slug>).
router.post('/manual-script-templates', async (req: any, res: Response) => {
  try {
    const parsed = manualTemplateCreateSchema.parse(req.body);
    const result = await ManualOutreachScriptService.createTemplate(parsed, getCtx(req));
    res.status(201).json({ success: true, data: result });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// PUT /manual-script-templates/:key — update an operator template.
// Catalog keys → 400 (code-managed). Key is immutable.
router.put('/manual-script-templates/:key', async (req: any, res: Response) => {
  try {
    const parsed = manualTemplateUpdateSchema.parse(req.body);
    const result = await ManualOutreachScriptService.updateTemplate(
      req.params.key,
      parsed,
      getCtx(req),
    );
    res.json({ success: true, data: result });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// DELETE /manual-script-templates/:key — soft archive (status='archived').
// No hard delete: campaign docs reference the key and must stay resolvable.
router.delete('/manual-script-templates/:key', async (req: any, res: Response) => {
  try {
    const result = await ManualOutreachScriptService.archiveTemplate(
      req.params.key,
      getCtx(req),
    );
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// ====================
// DEAD-NUMBER DATA-QUALITY LOOP (Sprint 2 — §13.3)
// ====================
// Two-segment routes — safe from the GET /:id catch-all.

// GET /:campaignId/dead-number-status — check for un-acked dead-number logs
router.get('/:campaignId/dead-number-status', async (req: any, res: Response) => {
  try {
    const result = await outreachService.hasDeadNumber(
      req.params.campaignId,
      getCtx(req),
    );
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// POST /:campaignId/dead-number/confirm — null the phone + audit
const deadNumberConfirmSchema = z.object({
  log_id: z.string().min(1),
});
router.post('/:campaignId/dead-number/confirm', async (req: any, res: Response) => {
  try {
    const parsed = deadNumberConfirmSchema.parse(req.body);
    const result = await outreachService.confirmDeadNumber(
      req.params.campaignId,
      parsed.log_id,
      getCtx(req),
    );
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// POST /:campaignId/dead-number/keep — ack the log without nulling phone
router.post('/:campaignId/dead-number/keep', async (req: any, res: Response) => {
  try {
    const parsed = deadNumberConfirmSchema.parse(req.body);
    const result = await outreachService.keepNumber(
      req.params.campaignId,
      parsed.log_id,
      getCtx(req),
    );
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// ====================
// FILE ROUTES
// ====================

router.get('/:campaignId/files', async (req: any, res: Response) => {
  try {
    const files = await MarketingFileService.getFilesByCampaign(req.params.campaignId, getCtx(req));
    res.json({ success: true, data: files });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

router.post('/:campaignId/files', async (req: any, res: Response) => {
  try {
    const parsed = fileCreateSchema.parse(req.body);
    const file = await MarketingFileService.createFile({
      campaignId: req.params.campaignId,
      fileType: parsed.file_type,
      fileName: parsed.file_name,
      storagePath: parsed.storage_path,
      fileSize: parsed.file_size,
      mimeType: parsed.mime_type,
      uploadedBy: req.user?.id,
    }, getCtx(req));
    res.status(201).json({ success: true, data: file });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// Multipart upload config for diagnostic screenshots — memory storage, 10MB cap.
const diagnosticScreenshotUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: unifiedConfig.recoveryMaxAttachmentBytes },
});

/**
 * Magic-byte MIME sniff — the browser declares file.type from the extension,
 * so a JPEG renamed .png arrives as "image/png" with JPEG bytes. Sniff the
 * actual content so storage contentType + mkt_files_list.mime_type (and the
 * render route's Content-Type) reflect what's really in the object.
 */
function sniffImageMimeType(buf: Buffer): string | null {
  if (buf.length >= 4 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return 'image/png';
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    return 'image/webp';
  }
  return null;
}

/**
 * Decode a base64 image data URL into bytes — the server half of the
 * canvas-encoded upload contract the seed/directory photo flows use (the client
 * re-encodes through a canvas so EXIF is stripped before the bytes leave the
 * browser). Same shape as DirectoryPresenceSeedService.uploadSeedLogo.
 */
function decodeImageDataUrl(dataUrl: string): { buffer: Buffer; mime: string } | null {
  const match = /^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/.exec(dataUrl.trim());
  if (!match) return null;
  try {
    return { mime: match[1], buffer: Buffer.from(match[2], 'base64') };
  } catch {
    return null;
  }
}

/**
 * Parse + resolve the optional briefing-topic ref carried with a screenshot
 * upload or retag. The client sends a REF — { auditId, kind, index } (an
 * object on the JSON path, a JSON string on multipart) — and the API resolves
 * it into a snapshot so the stored tag survives audit re-runs.
 *
 * Returns:
 *   undefined — no tag supplied (an untagged "General" screenshot)
 *   null      — a tag was supplied but is malformed or unresolvable → 400
 *   snapshot  — resolved briefing-topic snapshot to persist
 *
 * The referenced audit must belong to this campaign OR to a sibling in the
 * same business prospect group — non-primary siblings inherit the primary's
 * briefing, and the UI offers those inherited topics too.
 */
async function resolveBriefingTopicParam(
  campaignId: string,
  campaignProspectId: string | null | undefined,
  raw: unknown,
): Promise<BriefingTopicSnapshot | null | undefined> {
  if (raw == null) return undefined;
  let ref: any = raw;
  if (typeof raw === 'string') {
    try {
      ref = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  const auditId = ref?.auditId;
  if (typeof auditId !== 'string' || !auditId) return null;

  const audit = await prisma.mkt_audits_list.findUnique({
    where: { id: auditId },
    select: { id: true, campaign_id: true, platform: true, audit_data: true },
  });
  if (!audit) return null;

  if (audit.campaign_id !== campaignId) {
    if (!campaignProspectId) return null;
    const owner = await prisma.mkt_campaigns_list.findUnique({
      where: { id: audit.campaign_id },
      select: { business_prospect_id: true },
    });
    if (!owner?.business_prospect_id || owner.business_prospect_id !== campaignProspectId) {
      return null;
    }
  }

  return resolveBriefingTopicSnapshot(audit, ref);
}

/**
 * POST /:campaignId/files/upload
 *
 * One-step upload for diagnostic screenshots. Accepts either shape:
 *   - multipart/form-data with a single "file" field (curl / legacy callers)
 *   - application/json { dataUrl, contentType?, fileName? } — the canvas-encoded
 *     path the seed/directory photo flows use, so the client can strip EXIF
 *     before the bytes leave the browser
 * Uploads to the Supabase disputes bucket and creates an mkt_files_list record
 * with file_type='diagnostic_screenshot'.
 *
 * Optional `briefingTopic` ({auditId, kind, index} | JSON string) anchors the
 * screenshot to one briefing topic — an issue, positioning gap, outreach
 * ammunition entry, or benefit — so the tag can surface on the admin panel
 * and the prospect gallery. Omit for an untagged "General" screenshot.
 *
 * Mirrors the DisputeIntakeService upload pattern (line 588).
 */
router.post('/:campaignId/files/upload', diagnosticScreenshotUpload.single('file'), async (req: any, res: Response) => {
  try {
    const { campaignId } = req.params;

    // Normalize both payload shapes down to bytes + declared metadata.
    let buffer: Buffer;
    let declaredMime: string;
    let fileName: string;

    if (req.file) {
      buffer = req.file.buffer;
      declaredMime = req.file.mimetype;
      fileName = req.file.originalname;
    } else if (typeof req.body?.dataUrl === 'string') {
      const decoded = decodeImageDataUrl(req.body.dataUrl);
      if (!decoded) {
        return res.status(400).json({
          success: false,
          error: 'invalid_payload',
          message: 'dataUrl must be a base64 image data URL (data:<mime>;base64,<bytes>).',
        });
      }
      buffer = decoded.buffer;
      declaredMime = typeof req.body.contentType === 'string' && req.body.contentType ? req.body.contentType : decoded.mime;
      fileName = typeof req.body.fileName === 'string' && req.body.fileName.trim() ? req.body.fileName : 'screenshot';
    } else {
      return res.status(400).json({
        success: false,
        error: 'no_file',
        message: 'A multipart "file" field or a JSON dataUrl is required.',
      });
    }

    // multer caps the multipart body; the JSON path is bounded only by the body
    // parser, so enforce the same ceiling for both.
    if (buffer.length > unifiedConfig.recoveryMaxAttachmentBytes) {
      return res.status(413).json({
        success: false,
        error: 'file_too_large',
        message: `Screenshots are capped at ${Math.round(unifiedConfig.recoveryMaxAttachmentBytes / (1024 * 1024))}MB.`,
      });
    }

    // Validate MIME type — screenshots only (PNG, JPEG, WebP)
    const ALLOWED_MIME = ['image/png', 'image/jpeg', 'image/webp'];
    if (!ALLOWED_MIME.includes(declaredMime)) {
      return res.status(400).json({
        success: false,
        error: 'invalid_file_type',
        message: `Only PNG, JPEG, and WebP screenshots are accepted (got: ${declaredMime}).`,
      });
    }

    // Verify campaign exists
    const campaign = await prisma.mkt_campaigns_list.findUnique({
      where: { id: campaignId },
      select: { id: true, business_prospect_id: true },
    });
    if (!campaign) {
      return res.status(404).json({ success: false, error: 'not_found', message: 'Campaign not found' });
    }

    // Resolve the optional briefing-topic tag BEFORE uploading — a tag that
    // doesn't resolve fails fast, no orphaned storage object.
    const briefingTopic = await resolveBriefingTopicParam(
      campaignId,
      campaign.business_prospect_id,
      req.body?.briefingTopic,
    );
    if (briefingTopic === null) {
      return res.status(400).json({
        success: false,
        error: 'invalid_briefing_topic',
        message: 'briefingTopic must be { auditId, kind, index } resolving to a briefing topic on this campaign\'s audits (or its prospect group\'s).',
      });
    }

    // Upload to Supabase disputes bucket
    const { createClient } = await import('@supabase/supabase-js');
    const { StorageBuckets } = await import('../storage-config');
    const supabaseUrl = unifiedConfig.supabaseUrl;
    const supabaseKey = unifiedConfig.supabaseServiceRoleKey;
    if (!supabaseUrl || !supabaseKey) {
      return res.status(500).json({ success: false, error: 'storage_not_configured' });
    }

    const supabase = createClient(supabaseUrl, supabaseKey);
    const pathKey = `diagnostic-${campaignId}/${Date.now()}-${fileName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;

    const sniffedMime = sniffImageMimeType(buffer);
    if (sniffedMime && sniffedMime !== declaredMime) {
      logger.warn('Diagnostic screenshot declared MIME differs from content', getCtx(req), {
        campaignId,
        declared: declaredMime,
        detected: sniffedMime,
        fileName,
      });
    }
    const effectiveMime = sniffedMime ?? declaredMime;

    const { error: uploadError } = await supabase.storage
      .from(StorageBuckets.DISPUTES.name)
      .upload(pathKey, buffer, {
        contentType: effectiveMime,
        upsert: false,
      });

    if (uploadError) {
      logger.error('Diagnostic screenshot upload failed', getCtx(req), { error: uploadError.message, campaignId });
      return res.status(500).json({ success: false, error: 'upload_failed', message: uploadError.message });
    }

    // Create mkt_files_list record
    const fileRecord = await MarketingFileService.createFile({
      campaignId,
      fileType: 'diagnostic_screenshot',
      fileName,
      storagePath: pathKey,
      fileSize: buffer.length,
      mimeType: effectiveMime,
      uploadedBy: req.user?.id,
      briefingTopic: briefingTopic ?? null,
    }, getCtx(req));

    logger.info('Diagnostic screenshot uploaded', getCtx(req), { campaignId, fileId: fileRecord.id, fileName, briefingTopicKind: briefingTopic?.kind ?? null });

    return res.status(201).json({ success: true, data: fileRecord });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

/**
 * GET /:campaignId/files/diagnostic-screenshots
 *
 * Diagnostic screenshots for a campaign with short-lived (5 min) Supabase
 * signed URLs so the admin Diagnostic Gallery tab can render thumbnails and
 * offer downloads. The disputes bucket is private, so a signed URL is required;
 * mirrors the public gallery endpoint in marketing-ops-public.ts.
 *
 * Signed URLs expire, so callers must not cache this response.
 */
router.get('/:campaignId/files/diagnostic-screenshots', async (req: any, res: Response) => {
  try {
    const { campaignId } = req.params;
    const files = await prisma.mkt_files_list.findMany({
      where: { campaign_id: campaignId, file_type: 'diagnostic_screenshot' },
      orderBy: { uploaded_at: 'asc' },
      select: {
        id: true,
        file_name: true,
        storage_path: true,
        mime_type: true,
        file_size: true,
        uploaded_at: true,
        briefing_topic: true,
      },
    });

    const { createClient } = await import('@supabase/supabase-js');
    const { StorageBuckets } = await import('../storage-config');
    const supabaseUrl = unifiedConfig.supabaseUrl;
    const supabaseKey = unifiedConfig.supabaseServiceRoleKey;
    const supabase = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;

    const data = await Promise.all(
      files.map(async (f) => {
        let signedUrl: string | null = null;
        if (supabase) {
          const { data: signed, error } = await supabase.storage
            .from(StorageBuckets.DISPUTES.name)
            .createSignedUrl(f.storage_path, 300);
          if (!error && signed) signedUrl = signed.signedUrl;
        }
        // Signed URLs always carry ?token=…, so the download param appends with &.
        const downloadUrl = signedUrl
          ? `${signedUrl}&download=${encodeURIComponent(f.file_name)}`
          : null;
        return {
          id: f.id,
          file_name: f.file_name,
          signed_url: signedUrl,
          download_url: downloadUrl,
          mime_type: f.mime_type,
          file_size: f.file_size,
          uploaded_at: f.uploaded_at,
          briefing_topic: f.briefing_topic ?? null,
        };
      })
    );

    res.json({ success: true, data });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

/**
 * GET /:campaignId/files/:fileId/render
 *
 * Platform-fronted render/download for a diagnostic screenshot. Streams the
 * bytes from the private disputes bucket through the API so the admin UI can
 * link to a platform URL instead of a raw Supabase signed URL. The web app's
 * same-origin route handler proxies this with the operator's session, so the
 * URL the browser sees stays on the platform domain.
 *
 * ?download=1 forces Content-Disposition: attachment.
 */
router.get('/:campaignId/files/:fileId/render', async (req: any, res: Response) => {
  try {
    const { campaignId, fileId } = req.params;
    const file = await prisma.mkt_files_list.findFirst({
      where: { id: fileId, campaign_id: campaignId, file_type: 'diagnostic_screenshot' },
      select: { file_name: true, storage_path: true, mime_type: true },
    });
    if (!file) {
      return res.status(404).json({ success: false, error: 'not_found', message: 'File not found' });
    }

    const { createClient } = await import('@supabase/supabase-js');
    const { StorageBuckets } = await import('../storage-config');
    const supabaseUrl = unifiedConfig.supabaseUrl;
    const supabaseKey = unifiedConfig.supabaseServiceRoleKey;
    if (!supabaseUrl || !supabaseKey) {
      return res.status(500).json({ success: false, error: 'storage_not_configured' });
    }

    const supabase = createClient(supabaseUrl, supabaseKey);
    const { data, error: downloadError } = await supabase.storage
      .from(StorageBuckets.DISPUTES.name)
      .download(file.storage_path);

    if (downloadError || !data) {
      logger.error('Diagnostic screenshot render failed', getCtx(req), { error: downloadError?.message, campaignId, fileId });
      return res.status(502).json({ success: false, error: 'storage_download_failed', message: downloadError?.message || 'no data' });
    }

    const buffer = Buffer.from(await data.arrayBuffer());
    const isDownload = req.query.download === '1' || req.query.download === 'true';

    res.setHeader('Content-Type', file.mime_type || 'application/octet-stream');
    res.setHeader('Content-Disposition', `${isDownload ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(file.file_name)}`);
    res.setHeader('Content-Length', buffer.length);
    res.setHeader('Cache-Control', 'private, max-age=300');
    return res.send(buffer);
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

/**
 * PATCH /:campaignId/files/:fileId/topic
 *
 * Re-tag (or clear) a diagnostic screenshot's briefing-topic link. Body:
 *   { briefingTopic: { auditId, kind, index } }  — tag to a briefing topic
 *   { briefingTopic: null }                      — clear back to "General"
 * The ref resolves the same way the upload path does (audit on this campaign
 * or its prospect group), and the resolved snapshot replaces the stored tag.
 */
router.patch('/:campaignId/files/:fileId/topic', async (req: any, res: Response) => {
  try {
    const { campaignId, fileId } = req.params;
    const raw = req.body?.briefingTopic;

    const file = await prisma.mkt_files_list.findFirst({
      where: { id: fileId, campaign_id: campaignId, file_type: 'diagnostic_screenshot' },
      select: { id: true },
    });
    if (!file) {
      return res.status(404).json({ success: false, error: 'not_found', message: 'File not found' });
    }

    let topic: BriefingTopicSnapshot | null = null;
    if (raw != null) {
      const campaign = await prisma.mkt_campaigns_list.findUnique({
        where: { id: campaignId },
        select: { business_prospect_id: true },
      });
      const resolved = await resolveBriefingTopicParam(campaignId, campaign?.business_prospect_id, raw);
      if (resolved == null) {
        return res.status(400).json({
          success: false,
          error: 'invalid_briefing_topic',
          message: 'briefingTopic must be { auditId, kind, index } resolving to a briefing topic on this campaign\'s audits (or its prospect group\'s).',
        });
      }
      topic = resolved;
    }

    const updated = await MarketingFileService.setBriefingTopic(fileId, topic, getCtx(req));
    res.json({ success: true, data: updated });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

/**
 * DELETE /files/:id
 *
 * Removes an mkt_files_list row — backs the Outreach Kit tab's screenshot
 * delete. The stored object goes first: a row without its object is a broken
 * thumbnail, an object without its row is unreachable garbage. Storage cleanup
 * is best-effort — an unreachable storage backend must not leave the operator
 * stuck with a screenshot they can't remove.
 */
router.delete('/files/:id', async (req: any, res: Response) => {
  try {
    const { id } = req.params;
    const file = await prisma.mkt_files_list.findUnique({
      where: { id },
      select: { storage_path: true },
    });

    if (file?.storage_path) {
      try {
        const { createClient } = await import('@supabase/supabase-js');
        const { StorageBuckets } = await import('../storage-config');
        const supabaseUrl = unifiedConfig.supabaseUrl;
        const supabaseKey = unifiedConfig.supabaseServiceRoleKey;
        if (supabaseUrl && supabaseKey) {
          const supabase = createClient(supabaseUrl, supabaseKey);
          const { error: removeError } = await supabase.storage
            .from(StorageBuckets.DISPUTES.name)
            .remove([file.storage_path]);
          if (removeError) {
            logger.warn('Marketing file storage cleanup failed', getCtx(req), { fileId: id, error: removeError.message });
          }
        }
      } catch (storageError) {
        logger.warn('Marketing file storage cleanup threw', getCtx(req), { fileId: id, error: (storageError as Error).message });
      }
    }

    await MarketingFileService.deleteFile(id, getCtx(req));
    res.json({ success: true });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// ====================
// PROMPT TEMPLATE ROUTES
// ====================

router.get('/prompts/templates', async (req: any, res: Response) => {
  try {
    const intelligenceFocus = req.query.intelligence_focus as string | undefined;
    const intelligenceCampaignKind = req.query.intelligence_campaign_kind as string | undefined;
    const templates = await MarketingPromptService.listTemplates({
      promptType: req.query.prompt_type,
      scope: req.query.scope,
      category: req.query.category,
      isActive: req.query.is_active === 'true' ? true : req.query.is_active === 'false' ? false : undefined,
      intelligenceFocus: (intelligenceFocus === 'emerging' || intelligenceFocus === 'competitive' || intelligenceFocus === 'gold_standards' || intelligenceFocus === 'bronze_standards') ? intelligenceFocus : undefined,
      intelligenceCampaignKind: (intelligenceCampaignKind === 'discovery' || intelligenceCampaignKind === 'establishment') ? intelligenceCampaignKind : undefined,
      includeNullFocusKind: req.query.include_null_focus_kind === 'true',
    }, getCtx(req));
    res.json({ success: true, data: templates });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

router.post('/prompts/templates', async (req: any, res: Response) => {
  try {
    const parsed = promptTemplateCreateSchema.parse(req.body);
    const template = await MarketingPromptService.createTemplate({
      name: parsed.name,
      promptType: parsed.prompt_type,
      scope: parsed.scope,
      category: parsed.category,
      tone: parsed.tone,
      body: parsed.body,
      variables: parsed.variables,
      outputSchema: parsed.output_schema,
      isDefault: parsed.is_default,
      createdBy: req.user?.id,
      intelligenceFocus: parsed.intelligence_focus,
      intelligenceCampaignKind: parsed.intelligence_campaign_kind,
    }, getCtx(req));
    res.status(201).json({ success: true, data: template });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

router.put('/prompts/templates/:id', async (req: any, res: Response) => {
  try {
    const parsed = promptTemplateUpdateSchema.parse(req.body);
    const template = await MarketingPromptService.updateTemplate(req.params.id, {
      name: parsed.name,
      promptType: parsed.prompt_type,
      scope: parsed.scope,
      category: parsed.category,
      tone: parsed.tone,
      body: parsed.body,
      variables: parsed.variables,
      outputSchema: parsed.output_schema,
      isDefault: parsed.is_default,
      intelligenceFocus: parsed.intelligence_focus,
      intelligenceCampaignKind: parsed.intelligence_campaign_kind,
    }, getCtx(req));
    res.json({ success: true, data: template });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

router.delete('/prompts/templates/:id', async (req: any, res: Response) => {
  try {
    await MarketingPromptService.deleteTemplate(req.params.id, getCtx(req));
    res.json({ success: true });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

router.post('/prompts/templates/:id/clone', async (req: any, res: Response) => {
  try {
    const parsed = promptTemplateCloneSchema.parse(req.body);
    const template = await MarketingPromptService.cloneTemplate(req.params.id, {
      name: parsed.name,
      createdBy: req.user?.id,
    }, getCtx(req));
    res.status(201).json({ success: true, data: template });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

router.get('/prompts/templates/:id/render', async (req: any, res: Response) => {
  try {
    const campaignId = req.query.campaignId as string;
    if (!campaignId) {
      return res.status(400).json({ success: false, error: 'campaignId query parameter is required' });
    }
    let variables: Record<string, any> | undefined;
    if (req.query.variables) {
      try {
        variables = JSON.parse(req.query.variables as string);
      } catch {
        return res.status(400).json({ success: false, error: 'Invalid variables JSON' });
      }
    }
    const rendered = await MarketingExecutionService.renderPrompt({
      templateId: req.params.id,
      campaignId,
      variables,
    }, getCtx(req));
    res.json({ success: true, data: { rendered_prompt: rendered } });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// ====================
// PROMPT EXECUTION ROUTES
// ====================

const executionListQuerySchema = z.object({
  campaign_id: z.string().min(1).optional(),
  template_id: z.string().min(1).optional(),
  status: z.string().min(1).max(50).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});

router.get('/prompts/executions', async (req: any, res: Response) => {
  try {
    const parsed = executionListQuerySchema.parse(req.query);
    const executions = await MarketingPromptService.listExecutions({
      campaignId: parsed.campaign_id,
      templateId: parsed.template_id,
      status: parsed.status,
      limit: parsed.limit,
      offset: parsed.offset,
    }, getCtx(req));
    res.json({ success: true, data: executions });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// POST /prompts/executions/external — import an external agent's JSON result
// Must be registered BEFORE /:id to avoid the catch-all.
router.post('/prompts/executions/external', async (req: any, res: Response) => {
  try {
    const parsed = externalExecutionCreateSchema.parse(req.body);
    const result = await MarketingPromptService.importExternalResult({
      campaignId: parsed.campaign_id,
      templateId: parsed.template_id,
      rawOutput: parsed.raw_output,
      source: parsed.source,
      costCents: parsed.cost_cents,
      metadata: parsed.metadata,
      executedBy: req.user?.id,
      operatorSuppliedMembers: parsed.operator_supplied_members,
    }, getCtx(req));
    res.status(201).json({ success: true, data: result });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    // Scope mismatches and validation failures are 400s, not 500s.
    const msg = (error as Error).message || '';
    if (/scope .* is not compatible/i.test(msg) || /out-of-scope variables/i.test(msg)) {
      return res.status(400).json({ success: false, error: 'scope_mismatch', message: msg });
    }
    if (/not valid JSON/i.test(msg) || /does not match .* output schema/i.test(msg) || /does not declare a recognized output_schema/i.test(msg)) {
      return res.status(400).json({ success: false, error: 'validation_error', message: msg });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

router.get('/prompts/executions/:id', async (req: any, res: Response) => {
  try {
    const execution = await MarketingPromptService.getExecution(req.params.id, getCtx(req));
    if (!execution) {
      return res.status(404).json({ success: false, error: 'Execution not found' });
    }
    res.json({ success: true, data: execution });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

router.post('/prompts/executions', async (req: any, res: Response) => {
  try {
    const parsed = executionCreateSchema.parse(req.body);
    const execution = await MarketingExecutionService.executeSingle({
      campaignId: parsed.campaign_id,
      templateId: parsed.template_id || '',
      variables: parsed.variables_used,
      executedBy: req.user?.id,
    }, getCtx(req));
    res.status(201).json({ success: true, data: execution });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

router.post('/prompts/executions/batch', async (req: any, res: Response) => {
  try {
    const parsed = batchExecutionSchema.parse(req.body);
    const results = await MarketingExecutionService.executeBatch({
      campaignIds: parsed.campaign_ids,
      templateId: parsed.template_id,
      variables: parsed.variables,
      executedBy: req.user?.id,
    }, getCtx(req));
    res.json({ success: true, data: results });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

router.put('/prompts/executions/:id', async (req: any, res: Response) => {
  try {
    const parsed = executionUpdateSchema.parse(req.body);
    const execution = await MarketingPromptService.updateExecution(req.params.id, {
      rawOutput: parsed.raw_output,
      filteredOutput: parsed.filtered_output,
      passRate: parsed.pass_rate,
      flaggedCount: parsed.flagged_count,
      status: parsed.status,
      aiProvider: parsed.ai_provider,
      aiModel: parsed.ai_model,
      tokensUsed: parsed.tokens_used,
      costCents: parsed.cost_cents,
    }, getCtx(req));
    res.json({ success: true, data: execution });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// ====================
// FILTER FLAG ROUTES
// ====================

router.get('/prompts/filter-flags', async (req: any, res: Response) => {
  try {
    const flags = await MarketingPromptService.listFilterFlags(req.query.execution_id, req.query.status, getCtx(req));
    res.json({ success: true, data: flags });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

router.put('/prompts/filter-flags/:id', async (req: any, res: Response) => {
  try {
    const parsed = filterFlagUpdateSchema.parse(req.body);
    const flag = await MarketingPromptService.updateFilterFlag(req.params.id, {
      humanOverride: parsed.human_override,
      status: parsed.status,
      reviewedBy: req.user?.id,
    }, getCtx(req));
    res.json({ success: true, data: flag });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// ====================
// FAVORITES ROUTES (Migration 435 — shared operator shortlist)
// ====================

const favoriteCreateSchema = z.object({
  entity_type: z.enum(['seed', 'campaign']),
  entity_id: z.string().min(1).max(255),
});

const favoriteEntityTypeSchema = z.enum(['seed', 'campaign']);

router.get('/favorites', async (req: any, res: Response) => {
  try {
    const favorites = await MarketingFavoritesService.list(getCtx(req));
    res.json({ success: true, data: favorites });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

router.post('/favorites', async (req: any, res: Response) => {
  try {
    const parsed = favoriteCreateSchema.parse(req.body);
    const favorite = await MarketingFavoritesService.add(parsed.entity_type, parsed.entity_id, req.user?.id, getCtx(req));
    res.status(201).json({ success: true, data: favorite });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

router.get('/favorites/:entityType/:entityId', async (req: any, res: Response) => {
  try {
    const entityType = favoriteEntityTypeSchema.parse(req.params.entityType);
    const detail = await MarketingFavoritesService.detail(entityType, req.params.entityId, getCtx(req));
    res.json({ success: true, data: detail });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

router.delete('/favorites/:entityType/:entityId', async (req: any, res: Response) => {
  try {
    const entityType = favoriteEntityTypeSchema.parse(req.params.entityType);
    const result = await MarketingFavoritesService.remove(entityType, req.params.entityId, getCtx(req));
    res.json({ success: true, data: result });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// ====================
// SCORECARD ROUTES
// ====================

router.get('/scorecards', async (req: any, res: Response) => {
  try {
    const scorecards = await MarketingScorecardService.listScorecards({
      userId: req.query.user_id,
      startDate: req.query.start_date ? new Date(req.query.start_date) : undefined,
      endDate: req.query.end_date ? new Date(req.query.end_date) : undefined,
      scopeFocus: req.query.scope,
      stageFocus: req.query.stage,
    }, getCtx(req));
    res.json({ success: true, data: scorecards });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Derived module-wide activity for a single day — the scorecard's automated
// half. Composed from the existing motion sources (funnel, batches, outreach,
// report delivery, queue, revenue); nothing is written. Registered before the
// scorecard CRUD routes so the path stays unambiguous.
router.get('/scorecards/daily-summary', async (req: any, res: Response) => {
  try {
    const digest = await MarketingDailyDigestService.getDailyDigest(req.query.date, getCtx(req));
    res.json({ success: true, data: digest });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

router.post('/scorecards', async (req: any, res: Response) => {
  try {
    const parsed = scorecardUpsertSchema.parse(req.body);
    const scorecard = await MarketingScorecardService.upsertScorecard({
      userId: parsed.user_id,
      date: new Date(parsed.date),
      categoryFocus: parsed.category_focus,
      neighborhoodFocus: parsed.neighborhood_focus,
      scopeFocus: parsed.scope_focus,
      stageFocus: parsed.stage_focus,
      previewsBuilt: parsed.previews_built,
      previewsShown: parsed.previews_shown,
      packagesPaid: parsed.packages_paid,
      packagesDelivered: parsed.packages_delivered,
      revenueCollectedCents: parsed.revenue_collected_cents,
      retainersPitched: parsed.retainers_pitched,
      retainersWon: parsed.retainers_won,
      notes: parsed.notes,
    }, getCtx(req));
    res.json({ success: true, data: scorecard });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

router.put('/scorecards/:id', async (req: any, res: Response) => {
  try {
    const parsed = scorecardUpdateSchema.parse(req.body);
    const scorecard = await MarketingScorecardService.updateScorecard(req.params.id, {
      userId: parsed.user_id,
      date: parsed.date ? new Date(parsed.date) : undefined,
      categoryFocus: parsed.category_focus,
      neighborhoodFocus: parsed.neighborhood_focus,
      scopeFocus: parsed.scope_focus,
      stageFocus: parsed.stage_focus,
      previewsBuilt: parsed.previews_built,
      previewsShown: parsed.previews_shown,
      packagesPaid: parsed.packages_paid,
      packagesDelivered: parsed.packages_delivered,
      revenueCollectedCents: parsed.revenue_collected_cents,
      retainersPitched: parsed.retainers_pitched,
      retainersWon: parsed.retainers_won,
      notes: parsed.notes,
    }, getCtx(req));
    res.json({ success: true, data: scorecard });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

router.delete('/scorecards/:id', async (req: any, res: Response) => {
  try {
    await MarketingScorecardService.deleteScorecard(req.params.id, getCtx(req));
    res.json({ success: true });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// ====================
// DELIVERABLE TEMPLATE ROUTES
// ====================

router.get('/deliverable-templates', async (req: any, res: Response) => {
  try {
    const templates = await MarketingDeliverableService.listTemplates({
      deliverableType: req.query.deliverable_type,
      category: req.query.category,
      isActive: req.query.is_active === 'true' ? true : req.query.is_active === 'false' ? false : undefined,
    }, getCtx(req));
    res.json({ success: true, data: templates });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

router.post('/deliverable-templates', async (req: any, res: Response) => {
  try {
    const parsed = deliverableTemplateCreateSchema.parse(req.body);
    const template = await MarketingDeliverableService.createTemplate({
      name: parsed.name,
      deliverableType: parsed.deliverable_type,
      category: parsed.category,
      layoutSpec: parsed.layout_spec,
      pageSize: parsed.page_size,
      orientation: parsed.orientation,
      isDefault: parsed.is_default,
      createdBy: req.user?.id,
    }, getCtx(req));
    res.status(201).json({ success: true, data: template });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

router.put('/deliverable-templates/:id', async (req: any, res: Response) => {
  try {
    const parsed = deliverableTemplateUpdateSchema.parse(req.body);
    const template = await MarketingDeliverableService.updateTemplate(req.params.id, {
      name: parsed.name,
      deliverableType: parsed.deliverable_type,
      category: parsed.category,
      layoutSpec: parsed.layout_spec,
      pageSize: parsed.page_size,
      orientation: parsed.orientation,
      isDefault: parsed.is_default,
    }, getCtx(req));
    res.json({ success: true, data: template });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

router.delete('/deliverable-templates/:id', async (req: any, res: Response) => {
  try {
    await MarketingDeliverableService.deleteTemplate(req.params.id, getCtx(req));
    res.json({ success: true });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// ====================
// DELIVERABLE ROUTES
// ====================

router.get('/:campaignId/deliverables', async (req: any, res: Response) => {
  try {
    const deliverables = await MarketingDeliverableService.listDeliverables({
      campaignId: req.params.campaignId,
      status: req.query.status,
      deliverableType: req.query.deliverable_type,
    }, getCtx(req));
    res.json({ success: true, data: deliverables });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

router.post('/:campaignId/deliverables', async (req: any, res: Response) => {
  try {
    const parsed = deliverableCreateSchema.parse(req.body);
    const deliverable = await MarketingDeliverableService.createDeliverable({
      campaignId: req.params.campaignId,
      executionId: parsed.execution_id,
      templateId: parsed.template_id,
      deliverableType: parsed.deliverable_type,
      status: parsed.status,
      fileName: parsed.file_name,
      storagePath: parsed.storage_path,
      fileSize: parsed.file_size,
      mimeType: parsed.mime_type,
      isWatermarked: parsed.is_watermarked,
      brandingApplied: parsed.branding_applied,
      sentAt: parsed.sent_at ? new Date(parsed.sent_at) : undefined,
      sentMethod: parsed.sent_method,
      generatedBy: req.user?.id,
    }, getCtx(req));
    res.status(201).json({ success: true, data: deliverable });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

router.put('/deliverables/:id', async (req: any, res: Response) => {
  try {
    const parsed = deliverableUpdateSchema.parse(req.body);
    const deliverable = await MarketingDeliverableService.updateDeliverable(req.params.id, {
      executionId: parsed.execution_id,
      templateId: parsed.template_id,
      deliverableType: parsed.deliverable_type,
      status: parsed.status,
      fileName: parsed.file_name,
      storagePath: parsed.storage_path,
      fileSize: parsed.file_size,
      mimeType: parsed.mime_type,
      isWatermarked: parsed.is_watermarked,
      brandingApplied: parsed.branding_applied,
      sentAt: parsed.sent_at ? new Date(parsed.sent_at) : undefined,
      sentMethod: parsed.sent_method,
    }, getCtx(req));
    res.json({ success: true, data: deliverable });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

router.delete('/deliverables/:id', async (req: any, res: Response) => {
  try {
    await MarketingDeliverableService.deleteDeliverable(req.params.id, getCtx(req));
    res.json({ success: true });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// ====================
// BRANDING ROUTES
// ====================

router.get('/branding', async (req: any, res: Response) => {
  try {
    const configs = await MarketingBrandingService.listConfigs(getCtx(req));
    res.json({ success: true, data: configs });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

router.get('/branding/active', async (req: any, res: Response) => {
  try {
    const config = await MarketingBrandingService.getActiveConfig(getCtx(req));
    res.json({ success: true, data: config });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

router.post('/branding', async (req: any, res: Response) => {
  try {
    const parsed = brandingCreateSchema.parse(req.body);
    const config = await MarketingBrandingService.createConfig({
      operatorName: parsed.operator_name,
      operatorLogoUrl: parsed.operator_logo_url,
      primaryColor: parsed.primary_color,
      accentColor: parsed.accent_color,
      textColor: parsed.text_color,
      fontFamily: parsed.font_family,
      footerDisclaimer: parsed.footer_disclaimer,
      isActive: parsed.is_active,
    }, getCtx(req));
    res.status(201).json({ success: true, data: config });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

router.put('/branding/:id', async (req: any, res: Response) => {
  try {
    const parsed = brandingUpdateSchema.parse(req.body);
    const config = await MarketingBrandingService.updateConfig(req.params.id, {
      operatorName: parsed.operator_name,
      operatorLogoUrl: parsed.operator_logo_url,
      primaryColor: parsed.primary_color,
      accentColor: parsed.accent_color,
      textColor: parsed.text_color,
      fontFamily: parsed.font_family,
      footerDisclaimer: parsed.footer_disclaimer,
      isActive: parsed.is_active,
    }, getCtx(req));
    res.json({ success: true, data: config });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

router.delete('/branding/:id', async (req: any, res: Response) => {
  try {
    await MarketingBrandingService.deleteConfig(req.params.id, getCtx(req));
    res.json({ success: true });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// ====================
// DELIVERABLE GENERATION ROUTES
// ====================

const deliverableGenerateSchema = z.object({
  template_id: z.string().optional(),
  execution_id: z.string().optional(),
  deliverable_type: z.enum(['review_responses', 'service_menu', 'gbp_audit', 'testimonial_cards', 'nap_report', 'seo_content', 'lead_magnet', 'product_visibility_preview', 'website_mockup', 'website_build_package', 'citation_repair_package', 'repair_completion_report']),
  is_preview: z.boolean().default(true),
  content: z.string().optional(),
  // G-6: platform-staff override for a type whose governing signals did not fire.
  allow_override: z.boolean().default(false),
});

const deliverableSendSchema = z.object({
  sent_method: z.enum(['email', 'sms', 'hand_delivery', 'portal_download', 'other']),
});

router.post('/:campaignId/deliverables/generate', async (req: any, res: Response) => {
  try {
    const parsed = deliverableGenerateSchema.parse(req.body);
    const ctx = getCtx(req);

    // G-4: review_responses has a dedicated construction workflow (owner voice +
    // review slots). The generic path must not bypass voice calibration.
    if (parsed.deliverable_type === 'review_responses' && !parsed.content) {
      return res.status(400).json({
        success: false,
        error: 'review_responses_requires_workspace',
        message: 'Generate review responses in the Deliverable Construction workspace so owner-voice calibration is applied.',
      });
    }

    // W6c — execution-driven types (citation_repair_package) source content
    // from the picked fulfill execution, not from signals/source material.
    // Skip the eligibility gate and the G-15 source resolution entirely —
    // extractContentFromExecution composes the imported analyst output.
    const executionDriven = Boolean(parsed.execution_id);

    // W8 — repair_completion_report is assembled deterministically from
    // repair_fulfillment + checklist progress (spec §5.3). Not signal-gated
    // and not a fulfill execution — the grid IS the content source.
    const assembledReport = parsed.deliverable_type === 'repair_completion_report';

    // G-6: enforce signal-derived eligibility unless the caller overrides.
    if (!parsed.content && !parsed.allow_override && !executionDriven && !assembledReport) {
      const eligibility = await DeliverableSourceService.resolveEligibleTypes(req.params.campaignId, ctx);
      if (!eligibility.types.includes(parsed.deliverable_type as any)) {
        // A flagship type owned by another playbook points at the sibling
        // campaign that should carry it (multi-archetype model).
        const gated = (eligibility.gated_types ?? []).find((g) => g.type === parsed.deliverable_type);
        return res.status(400).json({
          success: false,
          error: gated ? 'type_owned_by_sibling' : 'type_not_eligible',
          message: gated
            ? `"${parsed.deliverable_type}" belongs to the ${gated.owner_playbook} lane${gated.owner_campaign_id ? ` — generate it on sibling campaign ${gated.owner_campaign_id}` : ''}. Pass allow_override: true to force it here.`
            : `No governing signal fired for "${parsed.deliverable_type}". Pass allow_override: true to force it.`,
          signals: eligibility.signals,
          eligible_types: eligibility.types,
          gated_types: eligibility.gated_types,
          owner_campaign_id: gated?.owner_campaign_id ?? null,
        });
      }
    }

    // G-15: resolve content from source material in the caller (not inside
    // MarketingDeliverableService), keeping the base service prompt-agnostic.
    const { default: RepairFulfillmentService } = await import('../services/RepairFulfillmentService.js');

    let content = parsed.content;
    let warnings: string[] = [];
    let remainingActions: string[] = [];
    if (!content && !executionDriven && !assembledReport) {
      const resolved = await DeliverableSourceService.resolveDeliverableContent(
        req.params.campaignId, parsed.deliverable_type as any, ctx,
      );
      content = resolved.content ?? undefined;
      // Gates surface as warnings, not hard blocks (§7.4).
      warnings = [...resolved.qualityGate.issues, ...resolved.repetitionGate.issues];
      // No imported/generated source block → the layout's body renders empty.
      // Warn so the operator knows the PDF is a shell, not silently blank.
      if (!content) {
        warnings.push(`no_source_material: no source block for "${parsed.deliverable_type}" — generate or import source material first, or the deliverable body is empty`);
      }
    } else if (!content && assembledReport) {
      const report = await RepairFulfillmentService.buildCompletionReport(
        req.params.campaignId, ctx,
      );
      content = report.content;
      remainingActions = report.remaining_actions;
    }

    const deliverable = await MarketingDeliverableService.generateDeliverable({
      campaignId: req.params.campaignId,
      templateId: parsed.template_id,
      executionId: parsed.execution_id,
      deliverableType: parsed.deliverable_type,
      isPreview: parsed.is_preview,
      content,
      generatedBy: req.user?.id,
    }, ctx);

    // W8 — stamp repair_fulfillment.completion so the execution card and
    // retainer handoff can read the report linkage (best-effort).
    if (assembledReport && deliverable?.id) {
      await RepairFulfillmentService.stampCompletionReport(
        req.params.campaignId, deliverable.id, remainingActions, ctx,
      );
    }

    // Spec §4 — DIY mode seeds customer_pending per platform when the
    // package deliverable is generated (DFY rows come from the access
    // intake adapter; the method no-ops for mode='dfy').
    if (parsed.deliverable_type === 'citation_repair_package' && deliverable?.id) {
      await RepairFulfillmentService.seedPlatformStatusesOnPackageGeneration(
        req.params.campaignId, ctx,
      );
    }

    res.status(201).json({ success: true, data: deliverable, warnings });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

router.get('/deliverables/:id/download', async (req: any, res: Response) => {
  try {
    const fileInfo = await MarketingDeliverableService.getDeliverableFilePath(req.params.id, getCtx(req));
    if (!fileInfo) {
      return res.status(404).json({ success: false, error: 'Deliverable file not found' });
    }
    const pdfBuffer = fs.readFileSync(fileInfo.filePath);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(fileInfo.fileName)}`);
    res.setHeader('Content-Length', pdfBuffer.length);
    res.send(pdfBuffer);
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

router.post('/deliverables/:id/send', async (req: any, res: Response) => {
  try {
    const parsed = deliverableSendSchema.parse(req.body);
    const deliverable = await MarketingDeliverableService.markAsSent(req.params.id, parsed.sent_method, getCtx(req));
    res.json({ success: true, data: deliverable });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// NOTE: /:id must be registered AFTER all static single-segment GET routes
// (e.g. /scorecards, /deliverable-templates, /branding) to avoid being shadowed

// ====================
// PRICING (Payment Collection Sprint)
// ====================

router.get('/pricing/service-categories', async (req: any, res: Response) => {
  try {
    const categories = await MarketingServiceCategoryService.listCategories(req.ctx);
    res.json({ success: true, data: categories });
  } catch (error) {
    logger.error('Failed to list service categories', req.ctx, { error: (error as Error).message });
    res.status(500).json({ success: false, error: 'failed_to_list_service_categories' });
  }
});

const createServiceCategorySchema = z.object({
  value: z.string().min(1, 'value is required'),
  label: z.string().min(1, 'label is required'),
  isActive: z.boolean().optional(),
});

router.post('/pricing/service-categories', async (req: any, res: Response) => {
  try {
    const parsed = createServiceCategorySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: 'invalid_payload', details: parsed.error.flatten() });
    }
    const category = await MarketingServiceCategoryService.upsertCategory(parsed.data, req.ctx);
    res.status(201).json({ success: true, data: category });
  } catch (error) {
    logger.error('Failed to create service category', req.ctx, { error: (error as Error).message });
    res.status(500).json({ success: false, error: 'failed_to_create_service_category' });
  }
});

const updatePricingSchema = z.object({
  packagePriceCents: z.number().int().min(0).optional(),
  subscriptionTierId: z.string().optional(),
  couponCode: z.string().optional(),
  serviceCategory: z.string().optional(),
});

router.put('/:id/pricing', async (req: any, res: Response) => {
  try {
    const parsed = updatePricingSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: 'invalid_payload', details: parsed.error.flatten() });
    }
    const updated = await MarketingCampaignService.updateCampaign(req.params.id, parsed.data, getCtx(req));
    res.json({ success: true, data: updated });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

router.get('/:id/revenue', async (req: any, res: Response) => {
  try {
    const revenue = await MarketingCampaignService.getCampaignRevenue(req.params.id, getCtx(req));
    res.json({ success: true, data: revenue });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// GET /:id/outreach-problems — verbatim problem → solution pairs for the
// pitch-construction preview slots. The analyst emits these on the campaign's
// triage briefing (the "AI Triage Briefing" panel source) and on its
// per-platform audits (outreach_problems contract, Triage & Repair Outreach
// Problems spec §5). Aggregated + deduped by problem text: the triage variant
// first, then the latest audit per platform. Empty when no briefing or audit
// carries the contract.
router.get('/:id/outreach-problems', async (req: any, res: Response) => {
  try {
    const ctx = getCtx(req);
    const campaignId = req.params.id;

    const campaign = await prisma.mkt_campaigns_list.findUnique({
      where: { id: campaignId },
      select: { repair_triage_briefing: true },
    });

    const problems: Array<{
      problem: string;
      regular: string;
      hook: string;
      solution: string;
      evidence: string;
      outreach_use: string;
    }> = [];
    const seen = new Set<string>();
    const norm = (v: unknown) => (typeof v === 'string' ? v.trim().toLowerCase() : '');
    const asString = (v: unknown) => (typeof v === 'string' ? v : '');
    const push = (p: any) => {
      if (!p || typeof p !== 'object' || !norm(p.problem)) return;
      const key = norm(p.problem);
      if (seen.has(key)) return;
      seen.add(key);
      problems.push({
        problem: asString(p.problem),
        regular: asString(p.regular),
        hook: asString(p.hook),
        solution: asString(p.solution),
        evidence: asString(p.evidence),
        outreach_use: asString(p.outreach_use),
      });
    };

    // 0. Engagement-brief spine FIRST (OQ7 migration): the ranked play —
    //    pains in this sibling's overlay order — leads the aggregate so the
    //    pitch-construction slots fill from the spine, not a flat fragment
    //    pull. Triage briefing + audit problems follow as dedupe'd extras.
    try {
      const { loadBriefSpine, applyArchetypeOverlay, spineToAmmunition } = await import(
        '../services/engagement-brief/brief-spine'
      );
      const { resolveDeclaredArchetype } = await import('../services/OutreachOpenerService');
      const pack = await loadBriefSpine(prisma, campaignId);
      if (pack) {
        const declared = await resolveDeclaredArchetype(campaignId, ctx).catch(() => null);
        const spine = declared?.archetype
          ? applyArchetypeOverlay(pack.spine, declared.archetype)
          : pack.spine;
        for (const p of spineToAmmunition(spine)) {
          push({ ...p, outreach_use: p.outreach_use });
        }
      }
    } catch {
      // best-effort — fragment sources below still serve the list
    }

    // 1. Triage briefing variant (persisted by the triage/repair seek runs).
    const brief = (campaign?.repair_triage_briefing as any) ?? null;
    for (const p of Array.isArray(brief?.outreach_problems) ? brief.outreach_problems : []) push(p);

    // 2. Latest audit per platform. A non-primary sibling inherits the
    //    primary's business_analysis audit, so fall back to that when the
    //    sibling has no business_analysis audit of its own.
    const audits = (await prisma.mkt_audits_list.findMany({
      where: { campaign_id: campaignId },
      orderBy: { created_at: 'desc' },
      select: { platform: true, audit_data: true },
    })) as any[];
    const latest = new Map<string, any>();
    for (const a of audits) if (!latest.has(a.platform)) latest.set(a.platform, a);
    if (!latest.has('business_analysis')) {
      const BusinessContextService = (await import('../services/deliverable/BusinessContextService')).default;
      const inherited = await BusinessContextService.getLatestAuditData(campaignId, ctx).catch(() => null);
      if (inherited?.auditData) latest.set('business_analysis', { audit_data: inherited.auditData });
    }
    for (const a of latest.values()) {
      for (const p of Array.isArray(a.audit_data?.outreach_problems) ? a.audit_data.outreach_problems : []) push(p);
    }

    res.json({ success: true, data: problems });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// POST /:id/engagement-brief/gates/:gateIndex/resolve — write a gate's
// resolution state onto the campaign's latest persisted engagement brief
// (4.4b: the communications lane resolves verification gates). The gate is
// addressed by array index — the card lists gates in spine order.
router.post('/:id/engagement-brief/gates/:gateIndex/resolve', async (req: any, res: Response) => {
  try {
    const ctx = getCtx(req);
    const gateIndex = Number(req.params.gateIndex);
    const { status, resolution_note } = req.body ?? {};
    const allowed = ['pending', 'answered', 'skipped', 'needs_reconfirmation'];
    if (!Number.isInteger(gateIndex) || gateIndex < 0) {
      return res.status(400).json({ success: false, error: 'gateIndex must be a non-negative integer' });
    }
    if (!allowed.includes(status)) {
      return res.status(400).json({ success: false, error: `status must be one of ${allowed.join(', ')}` });
    }
    const { resolveBriefGate } = await import('../services/engagement-brief/brief-spine');
    const result = await resolveBriefGate(prisma, req.params.id, gateIndex, status, resolution_note);
    if (!result) {
      return res.status(404).json({
        success: false,
        error: 'No persisted engagement brief (or gate index out of range) — run or import the brief first.',
      });
    }
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// ─── Outreach Openers ───────────────────────────────────────────────────
// IMPORTANT: These routes MUST be declared before router.get('/:id', ...) below,
// otherwise Express matches /openers as a campaign ID param and returns 404.
// Dual execution path mirroring the Prompt Workspace:
//   Path 1 (execute): deterministic archetype selection + LLM + quality gate
//   Path 2 (import):  quality gate on externally-pasted opener text
const outreachOpenerService = OutreachOpenerService.getInstance();

// Zod schemas for opener endpoints
const openerExecuteSchema = z.object({
  campaign_id: z.string().min(1),
  close_variant: z.enum(['soft', 'direct_paid']).optional(),
  operator_name: z.string().max(120).optional(),
});

const openerImportSchema = z.object({
  campaign_id: z.string().min(1),
  opener_text: z.string().min(1),
  close_variant: z.enum(['soft', 'direct_paid']).optional(),
  operator_name: z.string().max(120).optional(),
  // Hook angle attribution (Sprint 2 — Light-Score Hook Library).
  // Validated against HOOK_LIBRARY keys; unknown → 400.
  hook_angle: z.enum(HOOK_ANGLE_KEYS as any as [string, ...string[]]).optional().nullable(),
});

// GET /openers/eligible-campaigns — business campaigns that are safe to
// select in the Openers workspace: they have a real business_analysis audit
// (openers resolve an archetype from it). Stub audits (queue promotion /
// derived-from-parent placeholders) don't count. A non-primary sibling with
// no own audit is eligible when a sibling in the same prospect group has one
// — mirroring getCampaign's sibling audit inheritance, so the list never
// offers a campaign that would 500 on resolve.
//
// Declared before `GET /openers` and `GET /openers/:id` (Express matches in
// order; this is a two-segment path so `:id` never shadows it anyway).
router.get('/openers/eligible-campaigns', async (req: any, res: Response) => {
  try {
    const ctx = getCtx(req);
    const result = await MarketingCampaignService.listCampaigns(
      { scope: 'business', limit: 500 },
      ctx,
    );
    const candidates: any[] = result.items ?? [];
    const ids = candidates.map((c) => c.id).filter(Boolean);

    let ownEligible = new Set<string>();
    if (ids.length > 0) {
      const auditRows = await prisma.mkt_audits_list.findMany({
        where: { campaign_id: { in: ids }, platform: 'business_analysis' },
        select: { campaign_id: true, audit_data: true },
      });
      ownEligible = new Set(
        auditRows
          .filter((a: any) => !isStubBusinessAnalysisAudit({
            platform: 'business_analysis',
            audit_data: a.audit_data,
          }))
          .map((a: any) => a.campaign_id),
      );
    }

    // Prospect groups where at least one sibling is eligible — a non-primary
    // sibling inherits the primary's audit at read time.
    const eligibleProspects = new Set<string>();
    for (const c of candidates) {
      if (ownEligible.has(c.id) && c.business_prospect_id) {
        eligibleProspects.add(c.business_prospect_id);
      }
    }

    const items = candidates.filter(
      (c) =>
        ownEligible.has(c.id) ||
        (c.business_prospect_id && eligibleProspects.has(c.business_prospect_id)),
    );

    res.json({
      success: true,
      data: { ...result, items, total: items.length },
    });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// List openers (filter: campaignId)
router.get('/openers', async (req: any, res: Response) => {
  try {
    const openers = await outreachOpenerService.listOpeners(
      req.query.campaignId as string | undefined,
      getCtx(req),
    );
    res.json({ success: true, data: openers });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Resolve archetype + extracted fields + prompt for a campaign (no AI call)
// Used by the workspace UI to display the detected archetype + resolved prompt
// before the user clicks Execute (Path 1) or copies the prompt for external use (Path 2).
router.get('/openers/resolve', async (req: any, res: Response) => {
  try {
    const campaignId = req.query.campaignId as string;
    if (!campaignId) {
      return res.status(400).json({ success: false, error: 'campaignId query parameter is required' });
    }
    const closeVariant = req.query.close_variant as 'soft' | 'direct_paid' | undefined;
    const operatorName = req.query.operator_name as string | undefined;
    const result = await outreachOpenerService.resolveOpener(campaignId, closeVariant, getCtx(req), operatorName);
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Path 1: Execute opener generation via AI
router.post('/openers/execute', async (req: any, res: Response) => {
  try {
    const parsed = openerExecuteSchema.parse(req.body);
    const result = await outreachOpenerService.executeOpener({
      campaignId: parsed.campaign_id,
      closeVariant: parsed.close_variant,
      executedBy: req.user?.id,
      operatorName: parsed.operator_name,
    }, getCtx(req));
    res.status(201).json({ success: true, data: result });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// Path 2: Import externally-generated opener
router.post('/openers/import', async (req: any, res: Response) => {
  try {
    const parsed = openerImportSchema.parse(req.body);
    const result = await outreachOpenerService.importOpener({
      campaignId: parsed.campaign_id,
      openerText: parsed.opener_text,
      closeVariant: parsed.close_variant,
      executedBy: req.user?.id,
      operatorName: parsed.operator_name,
      hookAngle: parsed.hook_angle ?? null,
    }, getCtx(req));
    res.status(201).json({ success: true, data: result });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// Path 3: Create opener from AI briefing hook (triage or per-issue seek)
// Thin variant of import — source='ai_briefing', hook_angle=null, provenance
// in extracted_fields. Placed before the catch-all GET /:id route.
const openerFromBriefingSchema = z.object({
  campaign_id: z.string().min(1),
  opener_text: z.string().min(10, 'opener_text must be at least 10 characters'),
  primary_angle: z.string().max(500).optional(),
  operator_name: z.string().max(120).optional(),
  source_briefing: z.enum(['triage', 'issue_audit', 'business_audit', 'website_audit']),
  execution_id: z.string().optional(),
});

router.post('/openers/from-briefing', async (req: any, res: Response) => {
  try {
    const parsed = openerFromBriefingSchema.parse(req.body);
    const result = await outreachOpenerService.createFromBriefing({
      campaignId: parsed.campaign_id,
      openerText: parsed.opener_text,
      primaryAngle: parsed.primary_angle ?? null,
      executedBy: req.user?.id,
      operatorName: parsed.operator_name,
      sourceBriefing: parsed.source_briefing,
      executionId: parsed.execution_id,
    }, getCtx(req));
    res.status(201).json({ success: true, data: result });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// Split-test analytics — cohort comparison by close_variant
router.get('/openers/split-tests', async (req: any, res: Response) => {
  try {
    const result = await outreachOpenerService.getSplitTestStats(getCtx(req));
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// ─── Outreach Follow-Ups ─────────────────────────────────────────────────
// Follow-up messages for prospects who didn't reply to the opener.
// Stored in the same table (mkt_outreach_openers_list) with
// message_type='follow_up'. Inherits the opener's close_variant.

import { OutreachFollowUpService } from '../services/OutreachFollowUpService';
const outreachFollowUpService = OutreachFollowUpService.getInstance();

const followUpExecuteSchema = z.object({
  campaign_id: z.string().min(1),
  close_variant: z.enum(['soft', 'direct_paid']).optional(),
  operator_name: z.string().max(120).optional(),
});

const followUpImportSchema = z.object({
  campaign_id: z.string().min(1),
  followup_text: z.string().min(1),
  close_variant: z.enum(['soft', 'direct_paid']).optional(),
  followup_type: z.enum(['doing', 'telling']).optional(),
  operator_name: z.string().max(120).optional(),
});

// List follow-ups (filter: campaignId)
router.get('/follow-ups', async (req: any, res: Response) => {
  try {
    const followUps = await outreachFollowUpService.listFollowUps(
      req.query.campaignId as string | undefined,
      getCtx(req),
    );
    res.json({ success: true, data: followUps });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Resolve follow-up: find opener, re-pull fresh data, diff, auto-select
// doing/telling branch, build the prompt. No LLM call.
router.get('/follow-ups/resolve', async (req: any, res: Response) => {
  try {
    const campaignId = req.query.campaignId as string;
    if (!campaignId) {
      return res.status(400).json({ success: false, error: 'campaignId query parameter is required' });
    }
    const closeVariant = req.query.close_variant as 'soft' | 'direct_paid' | undefined;
    const operatorName = req.query.operator_name as string | undefined;
    const result = await outreachFollowUpService.resolveFollowUp(
      { campaignId, closeVariant, operatorName },
      getCtx(req),
    );
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Path 1: Execute follow-up generation via AI
router.post('/follow-ups/execute', async (req: any, res: Response) => {
  try {
    const parsed = followUpExecuteSchema.parse(req.body);
    const result = await outreachFollowUpService.executeFollowUp({
      campaignId: parsed.campaign_id,
      closeVariant: parsed.close_variant,
      executedBy: req.user?.id,
      operatorName: parsed.operator_name,
    }, getCtx(req));
    res.status(201).json({ success: true, data: result });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// Path 2: Import externally-generated follow-up
router.post('/follow-ups/import', async (req: any, res: Response) => {
  try {
    const parsed = followUpImportSchema.parse(req.body);
    const result = await outreachFollowUpService.importFollowUp({
      campaignId: parsed.campaign_id,
      followUpText: parsed.followup_text,
      closeVariant: parsed.close_variant,
      followUpType: parsed.followup_type,
      executedBy: req.user?.id,
      operatorName: parsed.operator_name,
    }, getCtx(req));
    res.status(201).json({ success: true, data: result });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// ─── Outreach Pitch — Headers ────────────────────────────────────────────
// IMPORTANT: These routes MUST be declared before router.get('/openers/:id', ...)
// below, otherwise Express matches /openers/headers as :id='headers' and returns 404.
// The /openers/:id route has been moved to after all pitch sub-routes.
const headerExecuteSchema = z.object({
  campaign_id: z.string().min(1),
});
const headerImportSchema = z.object({
  campaign_id: z.string().min(1),
  header_text: z.string().min(1),
});

// List header variants (filter: campaignId)
router.get('/openers/headers', async (req: any, res: Response) => {
  try {
    const headers = await HeaderService.listHeaders(
      req.query.campaignId as string | undefined,
      getCtx(req),
    );
    res.json({ success: true, data: headers });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Resolve header prompt for a campaign (no AI call) — for Path 2 prompt display
router.get('/openers/headers/resolve', async (req: any, res: Response) => {
  try {
    const campaignId = req.query.campaignId as string;
    if (!campaignId) {
      return res.status(400).json({ success: false, error: 'campaignId query parameter is required' });
    }
    const result = await HeaderService.resolveHeader(campaignId, getCtx(req));
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Path 1: Execute header generation via AI
router.post('/openers/headers/execute', async (req: any, res: Response) => {
  try {
    const parsed = headerExecuteSchema.parse(req.body);
    const result = await HeaderService.executeHeader({
      campaignId: parsed.campaign_id,
      executedBy: req.user?.id,
    }, getCtx(req));
    res.status(201).json({ success: true, data: result });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// Path 2: Import externally-generated header
router.post('/openers/headers/import', async (req: any, res: Response) => {
  try {
    const parsed = headerImportSchema.parse(req.body);
    const result = await HeaderService.importHeader({
      campaignId: parsed.campaign_id,
      headerText: parsed.header_text,
      executedBy: req.user?.id,
    }, getCtx(req));
    res.status(201).json({ success: true, data: result });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// Get a single header by ID
router.get('/openers/headers/:id', async (req: any, res: Response) => {
  try {
    const header = await HeaderService.getHeader(req.params.id, getCtx(req));
    if (!header) {
      return res.status(404).json({ success: false, error: 'Header not found' });
    }
    res.json({ success: true, data: header });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// ─── Outreach Pitch — Closers ────────────────────────────────────────────
const closerExecuteSchema = z.object({
  campaign_id: z.string().min(1),
});
const closerImportSchema = z.object({
  campaign_id: z.string().min(1),
  closer_text: z.string().min(1),
});

// List closer variants (filter: campaignId)
router.get('/openers/closers', async (req: any, res: Response) => {
  try {
    const closers = await CloserService.listClosers(
      req.query.campaignId as string | undefined,
      getCtx(req),
    );
    res.json({ success: true, data: closers });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Resolve closer prompt + default template for a campaign (no AI call)
router.get('/openers/closers/resolve', async (req: any, res: Response) => {
  try {
    const campaignId = req.query.campaignId as string;
    if (!campaignId) {
      return res.status(400).json({ success: false, error: 'campaignId query parameter is required' });
    }
    const result = await CloserService.resolveCloser(campaignId, getCtx(req));
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Path 1: Execute closer generation via AI
router.post('/openers/closers/execute', async (req: any, res: Response) => {
  try {
    const parsed = closerExecuteSchema.parse(req.body);
    const result = await CloserService.executeCloser({
      campaignId: parsed.campaign_id,
      executedBy: req.user?.id,
    }, getCtx(req));
    res.status(201).json({ success: true, data: result });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// Path 2: Import externally-generated or template-edited closer
router.post('/openers/closers/import', async (req: any, res: Response) => {
  try {
    const parsed = closerImportSchema.parse(req.body);
    const result = await CloserService.importCloser({
      campaignId: parsed.campaign_id,
      closerText: parsed.closer_text,
      executedBy: req.user?.id,
    }, getCtx(req));
    res.status(201).json({ success: true, data: result });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// Get a single closer by ID
router.get('/openers/closers/:id', async (req: any, res: Response) => {
  try {
    const closer = await CloserService.getCloser(req.params.id, getCtx(req));
    if (!closer) {
      return res.status(404).json({ success: false, error: 'Closer not found' });
    }
    res.json({ success: true, data: closer });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// ─── Outreach Pitch — Contacts (optional footer, no AI) ──────────────────
const contactCreateSchema = z.object({
  campaign_id: z.string().min(1),
  contact_text: z.string().min(1),
  label: z.string().max(100).optional(),
});
const contactUpdateSchema = z.object({
  contact_text: z.string().min(1).optional(),
  label: z.string().max(100).optional(),
});

// List contact variants (filter: campaignId)
router.get('/openers/contacts', async (req: any, res: Response) => {
  try {
    const contacts = await ContactService.listContacts(
      req.query.campaignId as string | undefined,
      getCtx(req),
    );
    res.json({ success: true, data: contacts });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Create contact variant
router.post('/openers/contacts', async (req: any, res: Response) => {
  try {
    const parsed = contactCreateSchema.parse(req.body);
    const contact = await ContactService.createContact({
      campaignId: parsed.campaign_id,
      contactText: parsed.contact_text,
      label: parsed.label,
      createdBy: req.user?.id,
    }, getCtx(req));
    res.status(201).json({ success: true, data: contact });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// Update contact variant
router.put('/openers/contacts/:id', async (req: any, res: Response) => {
  try {
    const parsed = contactUpdateSchema.parse(req.body);
    const contact = await ContactService.updateContact(req.params.id, {
      contactText: parsed.contact_text,
      label: parsed.label,
    }, getCtx(req));
    res.json({ success: true, data: contact });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// Delete contact variant
router.delete('/openers/contacts/:id', async (req: any, res: Response) => {
  try {
    await ContactService.deleteContact(req.params.id, getCtx(req));
    res.json({ success: true });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Get a single contact by ID
router.get('/openers/contacts/:id', async (req: any, res: Response) => {
  try {
    const contact = await ContactService.getContact(req.params.id, getCtx(req));
    if (!contact) {
      return res.status(404).json({ success: false, error: 'Contact not found' });
    }
    res.json({ success: true, data: contact });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// ─── Outreach Pitch — Review Response Drafts (no persistence) ────────────
// Returns a draft for one preview slot. The caller (UI) collects 3 drafts
// and passes them to POST /openers/pitches for assembly + persistence.
const reviewResponseGenerateSchema = z.object({
  campaign_id: z.string().min(1),
  review_text: z.string().min(1),
});
const reviewResponseImportSchema = z.object({
  campaign_id: z.string().min(1),
  review_text: z.string().min(1),
  response_text: z.string().min(1),
});

// Path 1: AI draft owner response using campaign tone
router.post('/openers/review-responses/generate', async (req: any, res: Response) => {
  try {
    const parsed = reviewResponseGenerateSchema.parse(req.body);
    const draft = await ReviewResponseDraftService.generateResponse({
      campaignId: parsed.campaign_id,
      reviewText: parsed.review_text,
    }, getCtx(req));
    res.status(200).json({ success: true, data: draft });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// Path 2: Import externally-drafted owner response (validate non-empty)
router.post('/openers/review-responses/import', async (req: any, res: Response) => {
  try {
    const parsed = reviewResponseImportSchema.parse(req.body);
    const draft = await ReviewResponseDraftService.importResponse({
      campaignId: parsed.campaign_id,
      reviewText: parsed.review_text,
      responseText: parsed.response_text,
    }, getCtx(req));
    res.status(200).json({ success: true, data: draft });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// ─── Outreach Pitch — Preview-Slot Drafts (archetype-aware) ──────────────
// Generalizes the review-response draft path to archetype-aware preview
// slots. A1/A2 draft owner responses (legacy behavior); A3 drafts corrected
// listing entries; A4 drafts CTA fixes; A6 drafts product-visibility fixes.
// The wire format (ReviewResponseDraft) is reused so the assemble path is
// unchanged. The frontend picks this endpoint when the campaign archetype is
// anything other than A1/A2/A5.
const previewSlotGenerateSchema = z.object({
  campaign_id: z.string().min(1),
  evidence_text: z.string().min(1),
  archetype: z.string().min(1),
  slot_label: z.string().optional(),
});

router.post('/openers/preview-slots/generate', async (req: any, res: Response) => {
  try {
    const parsed = previewSlotGenerateSchema.parse(req.body);
    const draft = await ReviewResponseDraftService.generateSlotFix({
      campaignId: parsed.campaign_id,
      evidenceText: parsed.evidence_text,
      archetype: parsed.archetype,
      slotLabel: parsed.slot_label,
    }, getCtx(req));
    res.status(200).json({ success: true, data: draft });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// ─── Outreach Pitch — Assembly ───────────────────────────────────────────
const pitchAssembleSchema = z.object({
  campaign_id: z.string().min(1),
  opener_id: z.string().min(1),
  header_id: z.string().nullable().optional(),
  closer_id: z.string().nullable().optional(),
  contact_id: z.string().nullable().optional(),
  review_pairs: z.array(
    z.object({
      // Free-text evidence/fix (required for non-footprint archetypes;
      // optional when structured footprint fields are supplied instead).
      review_text: z.string().optional(),
      response_text: z.string().optional(),
      response_source: z.enum(['ai', 'external']),
      response_ai_provider: z.string().nullable().optional(),
      response_ai_model: z.string().nullable().optional(),
      response_tokens_used: z.number().optional(),
      is_negative_first: z.boolean(),
      // Archetype-aware preview-slot labels (additive, optional). When
      // present, the renderer uses them instead of the review-centric
      // defaults so the assembled pitch reads appropriately for the
      // campaign's archetype.
      evidence_label: z.string().optional(),
      fix_label: z.string().optional(),
      slot_label: z.string().optional(),
      slot_label_prefix: z.string().optional(),
      section_title: z.string().optional(),
      first_slot_label: z.string().optional(),
      // Briefing regular/hook spoken lines (additive, optional). Captured
      // verbatim from the campaign's outreach_problems briefing so the slot
      // is architecture-aware of the regular → hook → fix pattern.
      regular: z.string().optional(),
      hook: z.string().optional(),
      // ── Structured footprint fields (A5 Multi-Signal, A3 Listing, A8 Presence) ──
      // When platform_name + focus_attribute are present, the renderer
      // emits a structured Current State → Proposed Fix block and the
      // free-text review_text/response_text are ignored. Stored in the
      // review_pairs JSON column; queryable via the footprint-diff
      // endpoint for before/after reporting on completed work.
      platform_name: z.string().optional(),
      profile_url: z.string().optional(),
      focus_attribute: z.enum([
        'name', 'address', 'phone', 'website', 'claim_status',
        'category', 'reviews', 'hours', 'photos', 'description',
        'products', 'cta', 'presence', 'suspended', 'other',
      ]).optional(),
      current_value: z.string().optional(),
      correct_value: z.string().optional(),
      summary: z.string().optional(),
    }),
  ).min(1),
});

// List assembled pitches (filter: campaignId)
router.get('/openers/pitches', async (req: any, res: Response) => {
  try {
    const pitches = await PitchService.listPitches(
      req.query.campaignId as string | undefined,
      getCtx(req),
    );
    res.json({ success: true, data: pitches });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Assemble + persist a full pitch from variant IDs + review pairs
router.post('/openers/pitches', async (req: any, res: Response) => {
  try {
    const parsed = pitchAssembleSchema.parse(req.body);
    const result = await PitchService.assemblePitch({
      campaignId: parsed.campaign_id,
      openerId: parsed.opener_id,
      headerId: parsed.header_id,
      closerId: parsed.closer_id,
      contactId: parsed.contact_id,
      reviewPairs: parsed.review_pairs,
      createdBy: req.user?.id,
    }, getCtx(req));
    res.status(201).json({ success: true, data: result });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// Get a single assembled pitch by ID
router.get('/openers/pitches/:id', async (req: any, res: Response) => {
  try {
    const pitch = await PitchService.getPitch(req.params.id, getCtx(req));
    if (!pitch) {
      return res.status(404).json({ success: false, error: 'Pitch not found' });
    }
    res.json({ success: true, data: pitch });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Footprint before/after diff — structured platform/profile/focus pairs
// from a persisted pitch's review_pairs JSON. Used for completed-work
// reporting (A5 Multi-Signal Footprint, A3 Listing Inconsistency). Returns
// only the pairs that carry structured footprint fields; free-text-only
// pairs are omitted.
router.get('/openers/pitches/:id/footprint-diff', async (req: any, res: Response) => {
  try {
    const diff = await PitchService.getFootprintDiff(req.params.id, getCtx(req));
    if (!diff) {
      return res.status(404).json({ success: false, error: 'Pitch not found' });
    }
    res.json({ success: true, data: diff });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Get a single opener by ID — MUST be declared after all /openers/* sub-routes
// (headers, closers, contacts, review-responses, pitches) to avoid Express
// matching /openers/headers as :id='headers'. See route ordering comment above.
router.get('/openers/:id', async (req: any, res: Response) => {
  try {
    const opener = await outreachOpenerService.getOpener(req.params.id, getCtx(req));
    if (!opener) {
      return res.status(404).json({ success: false, error: 'Opener not found' });
    }
    res.json({ success: true, data: opener });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// ====================
// PLAYBOOK CATALOG ROUTES (Sprint 3 — Triage Engine)
// ====================
// IMPORTANT: These routes MUST be declared before router.get('/:id', ...) below,
// otherwise Express matches /playbooks as a campaign ID param and returns 404.
// Same hazard as /openers above.

router.get('/playbooks', async (req: any, res: Response) => {
  try {
    const playbooks = await MarketingPlaybookCatalogService.listPlaybooks({
      category: req.query.category,
      archetype: req.query.archetype,
      isActive: req.query.is_active === 'true' ? true : req.query.is_active === 'false' ? false : undefined,
    }, getCtx(req));
    res.json({ success: true, data: playbooks });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

router.get('/playbooks/:id', async (req: any, res: Response) => {
  try {
    const playbook = await MarketingPlaybookCatalogService.getPlaybook(req.params.id, getCtx(req));
    res.json({ success: true, data: playbook });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

router.post('/playbooks', async (req: any, res: Response) => {
  try {
    const parsed = playbookCreateSchema.parse(req.body);
    const playbook = await MarketingPlaybookCatalogService.createPlaybook({
      code: parsed.code,
      name: parsed.name,
      category: parsed.category,
      archetype: parsed.archetype,
      description: parsed.description,
      matchingRules: parsed.matching_rules,
      priorityRank: parsed.priority_rank,
      fitdOfferTitle: parsed.fitd_offer_title,
      fitdDefaultFeeCents: parsed.fitd_default_fee_cents,
      retainerPitchTitle: parsed.retainer_pitch_title,
      retainerFeeCents: parsed.retainer_fee_cents,
      openerPromptTemplateId: parsed.opener_prompt_template_id,
      previewDeliverableType: parsed.preview_deliverable_type,
      isActive: parsed.is_active,
    }, getCtx(req));
    res.status(201).json({ success: true, data: playbook });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// Bulk priority_rank reorder — must be BEFORE /:id to avoid shadowing.
// Reordering IS retuning the cascade (Sprint 3 route + Sprint 4 UI).
router.put('/playbooks/reorder', async (req: any, res: Response) => {
  try {
    const parsed = playbookReorderSchema.parse(req.body);
    const updated = await MarketingPlaybookCatalogService.reorderPlaybooks(
      parsed.rankings.map((r) => ({ id: r.id, priorityRank: r.priority_rank })),
      getCtx(req),
    );
    res.json({ success: true, data: updated });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

router.put('/playbooks/:id', async (req: any, res: Response) => {
  try {
    const parsed = playbookUpdateSchema.parse(req.body);
    const playbook = await MarketingPlaybookCatalogService.updatePlaybook(req.params.id, {
      name: parsed.name,
      category: parsed.category,
      archetype: parsed.archetype,
      description: parsed.description,
      matchingRules: parsed.matching_rules,
      priorityRank: parsed.priority_rank,
      fitdOfferTitle: parsed.fitd_offer_title,
      fitdDefaultFeeCents: parsed.fitd_default_fee_cents,
      retainerPitchTitle: parsed.retainer_pitch_title,
      retainerFeeCents: parsed.retainer_fee_cents,
      openerPromptTemplateId: parsed.opener_prompt_template_id,
      previewDeliverableType: parsed.preview_deliverable_type,
      isActive: parsed.is_active,
    }, getCtx(req));
    res.json({ success: true, data: playbook });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

router.delete('/playbooks/:id', async (req: any, res: Response) => {
  try {
    await MarketingPlaybookCatalogService.deletePlaybook(req.params.id, getCtx(req));
    res.json({ success: true });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// ====================
// SIGNAL REGISTRY ROUTES (Sprint 3 — Triage Engine)
// ====================
// IMPORTANT: These routes MUST be declared before router.get('/:id', ...)
// below, otherwise Express matches /signals as a campaign ID param.
// Same hazard as /playbooks and /openers above.

router.get('/signals', async (req: any, res: Response) => {
  try {
    const signals = await MarketingSignalRegistryService.listSignals({
      family: req.query.family,
      isActive: req.query.is_active === 'true' ? true : req.query.is_active === 'false' ? false : undefined,
      detectionSource: req.query.detection_source,
    }, getCtx(req));
    res.json({ success: true, data: signals });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

router.get('/signals/:id', async (req: any, res: Response) => {
  try {
    const signal = await MarketingSignalRegistryService.getSignal(req.params.id, getCtx(req));
    res.json({ success: true, data: signal });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// ─── Signal capture inventory (migration 384) ────────────────────────────
// Running inventory of detected signals captured automatically at audit
// import. Operator workflow: acted checkbox + optional note + filterable
// action category. Spec: docs/LocalBiz/SIGNAL_CAPTURE_INVENTORY_SPRINT_PLAN.md

export const SIGNAL_ACTION_CATEGORIES = [
  'outreach_sent',
  'pitch_material',
  'fix_in_progress',
  'fix_verified',
  'monitoring',
  'not_actionable',
  'other',
] as const;

const signalCaptureActionSchema = z.object({
  acted: z.boolean(),
  action_category: z.enum(SIGNAL_ACTION_CATEGORIES).nullable().optional(),
  action_note: z.string().max(4000).nullable().optional(),
});

// ─── Host classification registry (migration 385) ────────────────────────
// Operator-extensible builder/social host sets — newly discovered hosts are
// registered as found and classify without a deploy.

const hostRegisterSchema = z.object({
  host: z.string().min(3).max(255),
  host_class: z.enum(HOST_CLASSES),
  notes: z.string().max(2000).nullable().optional(),
  first_seen_campaign_id: z.string().max(255).nullable().optional(),
});

router.get('/host-registry', async (req: any, res: Response) => {
  try {
    const rows = await HostClassRegistryService.getInstance().listHosts(getCtx(req));
    res.json({ success: true, data: rows });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

router.post('/host-registry', async (req: any, res: Response) => {
  try {
    const parsed = hostRegisterSchema.parse(req.body ?? {});
    const row = await HostClassRegistryService.getInstance().registerHost({
      host: parsed.host,
      host_class: parsed.host_class,
      notes: parsed.notes,
      first_seen_campaign_id: parsed.first_seen_campaign_id,
      added_by: req.user?.id ?? null,
    }, getCtx(req));
    res.status(201).json({ success: true, data: row });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'Validation failed', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

router.patch('/host-registry/:id', async (req: any, res: Response) => {
  try {
    const active = z.boolean().parse((req.body ?? {}).active);
    const row = await HostClassRegistryService.getInstance().setActive(req.params.id, active, getCtx(req));
    res.json({ success: true, data: row });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'Validation failed', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

router.get('/signal-captures', async (req: any, res: Response) => {
  try {
    const { rows, total } = await SignalCaptureService.getInstance().listCaptures({
      signal_code: req.query.signal_code as string | undefined,
      family: req.query.family as string | undefined,
      status: req.query.status as string | undefined,
      acted: req.query.acted as 'acted' | 'unacted' | undefined,
      action_category: req.query.action_category as string | undefined,
      business_prospect_id: req.query.business_prospect_id as string | undefined,
      campaign_id: req.query.campaign_id as string | undefined,
      context_quality: req.query.context_quality as string | undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
      offset: req.query.offset ? Number(req.query.offset) : undefined,
    }, getCtx(req));
    res.json({ success: true, data: rows, total });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

router.patch('/signal-captures/:id', async (req: any, res: Response) => {
  try {
    const parsed = signalCaptureActionSchema.parse(req.body ?? {});
    const updated = await SignalCaptureService.getInstance().recordAction({
      id: req.params.id,
      acted: parsed.acted,
      action_category: parsed.action_category,
      action_note: parsed.action_note,
      actorId: req.user?.id ?? null,
    }, getCtx(req));
    res.json({ success: true, data: updated });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'Validation failed', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

router.post('/signals', async (req: any, res: Response) => {
  try {
    const parsed = signalCreateSchema.parse(req.body);
    const signal = await MarketingSignalRegistryService.createSignal({
      code: parsed.code,
      family: parsed.family,
      label: parsed.label,
      description: parsed.description,
      detectionSource: parsed.detection_source,
      derivedRule: parsed.derived_rule as { field: string; op: string; threshold: number | boolean } | null | undefined,
      primaryPlaybook: parsed.primary_playbook,
      secondaryPlaybook: parsed.secondary_playbook,
      isActive: parsed.is_active,
    }, getCtx(req));
    res.status(201).json({ success: true, data: signal });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

router.put('/signals/:id', async (req: any, res: Response) => {
  try {
    const parsed = signalUpdateSchema.parse(req.body);
    const signal = await MarketingSignalRegistryService.updateSignal(req.params.id, {
      family: parsed.family,
      label: parsed.label,
      description: parsed.description,
      detectionSource: parsed.detection_source,
      derivedRule: parsed.derived_rule as { field: string; op: string; threshold: number | boolean } | null | undefined,
      primaryPlaybook: parsed.primary_playbook,
      secondaryPlaybook: parsed.secondary_playbook,
      isActive: parsed.is_active,
    }, getCtx(req));
    res.json({ success: true, data: signal });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

router.delete('/signals/:id', async (req: any, res: Response) => {
  try {
    await MarketingSignalRegistryService.deleteSignal(req.params.id, getCtx(req));
    res.json({ success: true });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

router.post('/signals/:id/activate', async (req: any, res: Response) => {
  try {
    const parsed = signalActivateSchema.parse(req.body);
    const signal = await MarketingSignalRegistryService.setSignalActive(
      req.params.id,
      parsed.is_active,
      getCtx(req),
    );
    res.json({ success: true, data: signal });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// ====================
// PLAYBOOK CHECKLIST ROUTES (Operator Checklist Sprint)
// ====================
// IMPORTANT: These routes MUST be declared before router.get('/:id', ...)
// below, otherwise Express matches /playbooks as a campaign ID param.
// Same hazard as /signals and /playbooks above.

// ─── Step template CRUD (builder tab) ─────────────────────────────────────

router.get('/playbooks/:id/checklist', async (req: any, res: Response) => {
  try {
    const includeInactive = req.query.include_inactive === 'true';
    const steps = includeInactive
      ? await PlaybookChecklistService.listAllSteps(req.params.id, getCtx(req))
      : await PlaybookChecklistService.listSteps(req.params.id, getCtx(req));
    res.json({ success: true, data: steps });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

router.post('/playbooks/:id/checklist', async (req: any, res: Response) => {
  try {
    const parsed = checklistStepCreateSchema.parse(req.body);
    const step = await PlaybookChecklistService.createStep(req.params.id, {
      title: parsed.title,
      instructions: parsed.instructions,
      stepType: parsed.step_type ?? 'manual',
      actionConfig: parsed.action_config,
      isRequired: parsed.is_required,
      isActive: parsed.is_active,
      stageTag: parsed.stage_tag,
    }, getCtx(req));
    res.status(201).json({ success: true, data: step });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

router.put('/playbooks/:id/checklist/reorder', async (req: any, res: Response) => {
  try {
    const parsed = checklistReorderSchema.parse(req.body);
    const updated = await PlaybookChecklistService.reorderSteps(
      req.params.id,
      parsed.rankings.map((r) => ({ id: r.id, stepOrder: r.step_order })),
      getCtx(req),
    );
    res.json({ success: true, data: updated });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

router.put('/checklist-steps/:id', async (req: any, res: Response) => {
  try {
    const parsed = checklistStepUpdateSchema.parse(req.body);
    const step = await PlaybookChecklistService.updateStep(req.params.id, {
      title: parsed.title,
      instructions: parsed.instructions,
      stepType: parsed.step_type,
      actionConfig: parsed.action_config,
      isRequired: parsed.is_required,
      isActive: parsed.is_active,
      stepOrder: parsed.step_order,
      stageTag: parsed.stage_tag,
    }, getCtx(req));
    res.json({ success: true, data: step });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

router.delete('/checklist-steps/:id', async (req: any, res: Response) => {
  try {
    await PlaybookChecklistService.deleteStep(req.params.id, getCtx(req));
    res.json({ success: true });
  } catch (error: any) {
    if (error?.code === 'step_has_progress' || error?.statusCode === 409) {
      return res.status(409).json({ success: false, error: error.code ?? 'step_has_progress', message: error.message });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// ─── Campaign checklist (resolved view + progress toggle) ─────────────────

router.get('/:id/checklist', async (req: any, res: Response) => {
  try {
    const view = await PlaybookChecklistService.getCampaignChecklist(req.params.id, getCtx(req));
    res.json({ success: true, data: view });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

router.put('/:id/checklist/:stepId', async (req: any, res: Response) => {
  try {
    const parsed = checklistProgressToggleSchema.parse(req.body);
    const actor = req.user?.id || req.user?.email || 'unknown';
    const view = await PlaybookChecklistService.setStepProgress(
      req.params.id,
      req.params.stepId,
      parsed.completed,
      parsed.note,
      actor,
      getCtx(req),
    );
    res.json({ success: true, data: view });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    if ((error as any)?.code === 'no_effective_playbook' || (error as any)?.code === 'stale_step' || (error as any)?.statusCode === 409) {
      return res.status(409).json({ success: false, error: (error as any).code, message: (error as any).message });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// ─── Outreach state (bridge sprint) ──────────────────────────────────────

router.get('/:id/outreach-state', async (req: any, res: Response) => {
  try {
    const { default: bridgeService } = await import('../services/OutreachChecklistBridgeService');
    const state = await bridgeService.getOutreachState(req.params.id, getCtx(req));
    res.json({ success: true, data: state });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// ─── Suggestions (operator feedback loop) ─────────────────────────────────

router.post('/:id/checklist/suggestions', async (req: any, res: Response) => {
  try {
    const parsed = checklistSuggestionSubmitSchema.parse(req.body);
    const actor = req.user?.id || req.user?.email || 'unknown';
    const suggestion = await PlaybookChecklistService.submitSuggestion(
      req.params.id,
      {
        stepId: parsed.step_id,
        suggestionKind: parsed.suggestion_kind,
        position: parsed.position,
        proposedStep: parsed.proposed_step,
        rationale: parsed.rationale,
      },
      actor,
      getCtx(req),
    );
    res.status(201).json({ success: true, data: suggestion });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    if ((error as any)?.code === 'no_effective_playbook' || (error as any)?.statusCode === 409) {
      return res.status(409).json({ success: false, error: (error as any).code, message: (error as any).message });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

router.get('/:id/checklist/suggestions', async (req: any, res: Response) => {
  try {
    const suggestions = await PlaybookChecklistService.listCampaignSuggestions(req.params.id, getCtx(req));
    res.json({ success: true, data: suggestions });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

router.get('/playbooks/:id/checklist/suggestions', async (req: any, res: Response) => {
  try {
    const status = req.query.status as 'pending' | 'accepted' | 'rejected' | undefined;
    const suggestions = await PlaybookChecklistService.listPlaybookSuggestions(req.params.id, status, getCtx(req));
    res.json({ success: true, data: suggestions });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

router.post('/checklist-suggestions/:id/accept', async (req: any, res: Response) => {
  try {
    const parsed = checklistSuggestionAcceptSchema.parse(req.body);
    const reviewer = req.user?.id || req.user?.email || 'unknown';
    const suggestion = await PlaybookChecklistService.acceptSuggestion(
      req.params.id,
      parsed.proposed_step,
      reviewer,
      getCtx(req),
    );
    res.json({ success: true, data: suggestion });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    if ((error as any)?.code === 'suggestion_stale' || (error as any)?.statusCode === 409) {
      return res.status(409).json({
        success: false,
        error: (error as any).code ?? 'suggestion_stale',
        message: (error as any).message,
        currentValues: (error as any).currentValues,
      });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

router.post('/checklist-suggestions/:id/reject', async (req: any, res: Response) => {
  try {
    const parsed = checklistSuggestionRejectSchema.parse(req.body);
    const reviewer = req.user?.id || req.user?.email || 'unknown';
    const suggestion = await PlaybookChecklistService.rejectSuggestion(
      req.params.id,
      parsed.review_note,
      reviewer,
      getCtx(req),
    );
    res.json({ success: true, data: suggestion });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// ====================
// PROSPECT QUEUE ROUTES (Add to Queue Sprint)
// ====================
// IMPORTANT: These routes MUST be declared before router.get('/:id', ...) below,
// otherwise Express matches /prospect-queue against /:id. All /prospect-queue
// routes are single-segment literals and are matched before the catch-all.

const prospectQueueAddSchema = z.object({
  // business_name is required only for business-scope entries (enforced in
  // superRefine below). Optional for category/city-scope entries.
  business_name: z.string().max(255).optional(),
  // Title is required — it is the primary dedup key for the campaign-exists
  // check (title + city + state) and prevents false positives where different
  // businesses in the same city+category would match each other.
  title: z.string().min(1).max(255),
  category: z.string().max(255).optional(),
  city: z.string().max(255).optional(),
  state: z.string().max(255).optional(),
  source_kind: z.enum(['category_analysis', 'city_category_audit', 'scan_unmatched', 'manual', 'intelligence_seek', 'directory_lead_gen', 'category_identification', 'public_suggestion', 'owner_submission', 'gold_standard_candidate', 'search_batch', 'partner_referral', 'intel_report_request']),
  // source_campaign_id is required for audit-derived entries; optional for
  // manual + public_suggestion + owner_submission + gold_standard_candidate
  // entries (no parent campaign — the originating surface is a
  // profile/scan/public form, not a campaign).
  source_campaign_id: z.string().min(1).optional(),
  source_audit_id: z.string().optional(),
  source_execution_id: z.string().optional(),
  audit_date: z.string().datetime().optional(),
  business_snapshot: z.record(z.string(), z.any()).default({}),
  priority: z.enum(['high', 'normal']).default('normal'),
  note: z.string().max(2000).optional(),
  // Operator-chosen campaign scope for manual entries (default 'business').
  // Ignored for audit-derived entries (scope inherited from parent campaign).
  scope: z.enum(['business', 'category', 'city', 'intelligence']).optional(),
  // ─── Intelligence discovery fields (Sprint §5.10) ───────────────────
  // Populated when source_kind = 'intelligence_seek'. Stored on the
  // dedicated intelligence columns for denormalized queue rendering.
  category_fit: z.enum(['verified', 'probable', 'insufficient']).optional(),
  identity_confidence: z.enum(['high', 'medium', 'low']).optional(),
  location_status: z.enum(['inside_city', 'adjacent_city', 'metro_area', 'outside_market']).optional(),
  discovery_provenance: z.array(z.record(z.string(), z.any())).optional(),
  discovery_signals: z.array(z.string()).optional(),
  business_seek_priority: z.enum(['high', 'medium', 'low', 'hold']).optional(),
  intelligence_run_id: z.string().max(64).optional(),
  // When 'verify_then_outreach', the entry is created directly in the
  // verification state (skipping 'queued'). Used by discovery surfaces where
  // the audit already flagged NAP/digital presence as unable_to_verify.
  // 'intake' parks unvetted public-sourced records in the staging lane until
  // an operator graduates or dismisses them (Migration 310).
  initial_status: z.enum(['intake', 'queued', 'verify_then_outreach']).optional(),
  // Pre-linked seed — owner-submission intake mirrors carry the draft seed.
  seed_id: z.string().max(60).optional(),
}).superRefine((data, ctx) => {
  // manual + public_suggestion + owner_submission + gold_standard_candidate
  // are parentless kinds — no source campaign.
  if (!['manual', 'public_suggestion', 'owner_submission', 'gold_standard_candidate', 'search_batch', 'partner_referral', 'intel_report_request'].includes(data.source_kind) && !data.source_campaign_id) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['source_campaign_id'],
      message: 'source_campaign_id is required for audit-derived source kinds',
    });
  }
  // business_name is required for business-scope parentless entries. For
  // audit-derived entries the scope is inherited from the parent campaign, so
  // we can't validate here — the service enforces it after resolving scope.
  const resolvedScope = !data.source_campaign_id
    ? (data.scope ?? 'business')
    : null;
  if (resolvedScope === 'business' && !(data.business_name && data.business_name.trim())) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['business_name'],
      message: 'business_name is required for business-scope entries',
    });
  }
});

// POST /prospect-queue — add a business to the queue (no navigation).
router.post('/prospect-queue', async (req: any, res: Response) => {
  try {
    const parsed = prospectQueueAddSchema.parse(req.body);
    const result = await MarketingProspectQueueService.addToQueue({
      business_name: parsed.business_name,
      title: parsed.title,
      category: parsed.category,
      city: parsed.city,
      state: parsed.state,
      source_kind: parsed.source_kind,
      source_campaign_id: parsed.source_campaign_id,
      source_audit_id: parsed.source_audit_id,
      source_execution_id: parsed.source_execution_id,
      audit_date: parsed.audit_date ? new Date(parsed.audit_date) : undefined,
      business_snapshot: parsed.business_snapshot,
      priority: parsed.priority,
      note: parsed.note,
      queuedBy: req.user?.id,
      scope: parsed.scope,
      // Intelligence discovery fields (Sprint §5.10)
      category_fit: parsed.category_fit,
      identity_confidence: parsed.identity_confidence,
      location_status: parsed.location_status,
      discovery_provenance: parsed.discovery_provenance,
      discovery_signals: parsed.discovery_signals,
      business_seek_priority: parsed.business_seek_priority,
      intelligence_run_id: parsed.intelligence_run_id,
      initial_status: parsed.initial_status,
      seed_id: parsed.seed_id,
    }, getCtx(req));

    if (result.kind === 'campaign_exists') {
      // 200 with a kind discriminator — the operation succeeded in
      // determining the prospect is already in the pipeline. (We avoid 409
      // because the web client's makeDefaultRequest discards the body on
      // non-2xx, which would lose the campaignId link.)
      return res.status(200).json({
        success: true,
        data: { kind: 'campaign_exists', campaignId: result.campaignId },
        created: false,
      });
    }
    res.status(result.created ? 201 : 200).json({
      success: true,
      data: result.entry,
      created: result.created,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// GET /prospect-queue — list entries (filters: status, category, city,
// source_kind, assigned_to, limit, include). status accepts comma-separated
// values (e.g. ?status=queued,campaign_created for the board view).
router.get('/prospect-queue', async (req: any, res: Response) => {
  try {
    const statusRaw = req.query.status as string | undefined;
    const status = statusRaw
      ? (statusRaw.split(',').map((s) => s.trim()).filter(Boolean) as any)
      : undefined;
    const assignedTo = req.query.assigned_to as string | undefined;
    // 'me' resolves to the caller's id and includes unassigned entries
    // (matches the "Assigned to me + unassigned" checkbox label);
    // 'unassigned' → null filter; any other value is a literal user id.
    const isMeFilter = assignedTo === 'me';
    const resolvedAssignedTo =
      isMeFilter ? req.user?.id :
      assignedTo === 'unassigned' ? 'unassigned' :
      assignedTo;

    // Migration 262 — proving-ground tree scope: comma-separated
    // source_campaign_ids filters rows to the parent's intelligence children.
    const sourceCampaignIdsRaw = req.query.source_campaign_ids as string | undefined;
    const sourceCampaignIds = sourceCampaignIdsRaw
      ? sourceCampaignIdsRaw.split(',').map((s) => s.trim()).filter(Boolean)
      : undefined;

    const result = await MarketingProspectQueueService.list({
      status,
      category: req.query.category as string | undefined,
      city: req.query.city as string | undefined,
      source_kind: req.query.source_kind as any,
      source_campaign_ids: sourceCampaignIds,
      // Migration 282 — direct PG membership for queue-list-initiated PGs.
      // Tree-aware server-side: the PG's children fold into the source
      // clause, so a bare id scopes to the whole tree.
      proving_ground_id: req.query.proving_ground_id as string | undefined,
      // Queue-page PG lens: 'any' = affiliated with any PG tree,
      // 'none' = ungrouped (group-into-PG candidates).
      pg_membership: req.query.pg_membership === 'any' || req.query.pg_membership === 'none'
        ? req.query.pg_membership
        : undefined,
      assigned_to: resolvedAssignedTo,
      include_unassigned: isMeFilter,
      limit: req.query.limit ? parseInt(req.query.limit as string, 10) : undefined,
      includeCampaigns: (req.query.include as string | undefined)?.split(',').includes('campaigns') ?? false,
      // 'enrichment' decorates each entry with shelf_enriched (+ covered/total
      // counts) — whether its sweep markets already carry campaign-applied
      // enrichment. Used by the cockpit promote panel's enriched badge.
      includeEnrichment: (req.query.include as string | undefined)?.split(',').includes('enrichment') ?? false,
    }, getCtx(req));

    // Spec §5.8 — surface the mail rung's at-due QR-scan decision (scanned →
    // second postcard / in_thread; no_scan → advance the rung) so the worklist
    // drives it instead of the operator. Only rows whose current rung is 'mail'
    // need the lookup; the resolver batches them into three queries.
    const mailRungSeedIds = result.entries
      .filter((e: any) => e.seed_id && e.channel_sequence?.[e.current_channel_index ?? 0]?.channel === 'mail')
      .map((e: any) => e.seed_id as string);
    const mailOutcomes = await ProvingGroundCadenceService.getMailScanOutcomes(mailRungSeedIds);
    const entries = result.entries.map((e: any) => ({
      ...e,
      mail_scan_outcome: e.seed_id ? (mailOutcomes.get(e.seed_id) ?? null) : null,
    }));

    res.json({ success: true, data: entries, queuedCount: result.queuedCount, intakeCount: result.intakeCount, statusCounts: result.statusCounts });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// POST /prospect-queue/group-into-proving-ground — queue-list PG initiation
// (Migration 282, culture-fit §5.5): group selected queue entries directly
// into a proving ground without an intelligence intermediary. Creates or
// reuses the PG campaign and stamps proving_ground_id on the entries.
const groupIntoProvingGroundSchema = z.object({
  queueEntryIds: z.array(z.string().min(1)).min(1).max(200),
  // Migration 283 — explicit add-to-existing target for populated-PG adds.
  // When set, the anchor fields are ignored (the PG keeps its declared
  // domain; out-of-domain entries auto-expand it).
  provingGroundId: z.string().min(1).optional(),
  title: z.string().max(255).optional(),
  scope: z.enum(['city', 'category']).optional(),
  category: z.string().max(100).optional(),
  city: z.string().max(100).optional(),
  state: z.string().max(100).optional(),
});

router.post('/prospect-queue/group-into-proving-ground', async (req: any, res: Response) => {
  try {
    const parsed = groupIntoProvingGroundSchema.parse(req.body ?? {});
    const result = await MarketingCampaignService.groupQueueEntriesIntoProvingGround(
      parsed,
      getCtx(req),
    );
    res.json({ success: true, data: result });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

const prospectQueuePatchSchema = z.object({
  priority: z.enum(['high', 'normal']).optional(),
  note: z.string().max(2000).nullable().optional(),
  assigned_to: z.string().min(1).nullable().optional(),
  // Migration 296 — opening hours captured/edited on the queue entry
  // (business_snapshot.hours). Null clears them.
  hours: businessHoursSchema.nullable().optional(),
  // Migration 262 — account-family grouping (one owner → one operator/thread).
  account_family: z.string().max(120).nullable().optional(),
  // Operator "contacted" flag — drives the communications panel's
  // contacted/not-contacted grouping for queue-only prospects (no campaign
  // outreach log or seed touch to derive the signal from).
  contacted: z.boolean().optional(),
});

// PATCH /prospect-queue/:id — update priority / note / assigned_to (claim semantics)
// / account_family (identity — also editable on hold/in_thread).
router.patch('/prospect-queue/:id', async (req: any, res: Response) => {
  try {
    const parsed = prospectQueuePatchSchema.parse(req.body);
    const updated = await MarketingProspectQueueService.update(req.params.id, {
      priority: parsed.priority,
      note: parsed.note,
      assigned_to: parsed.assigned_to,
      account_family: parsed.account_family,
      hours: parsed.hours,
      contacted: parsed.contacted,
    }, getCtx(req));
    res.json({ success: true, data: updated });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// POST /prospect-queue/:id/log-touch — log an outreach outcome for a seeded
// proving-ground prospect (Migration 262, spec §4.7–§4.8). The canonical
// record is the seed touch; the cadence engine advances the ladder, stamps
// next_touch_at, enforces the 3-touches/30d cap (→ hold +60d), writes through
// to the seed outreach_state machine, and mirrors to mkt_outreach_log once
// the prospect has graduated (processed_campaign_id set).
const logTouchSchema = z.object({
  channel: z.enum(['call', 'email', 'sms', 'whatsapp', 'messenger', 'mail', 'form', 'referral', 'social_dm', 'other']),
  outcome: z.enum([
    'connected', 'no_response', 'no_answer', 'no_reply', 'voicemail',
    'bad_number', 'bounce', 'unread', 'read_no_reply', 'form_submitted',
    'referral_asked', 'claimed', 'not_interested',
  ]).optional(),
  notes: z.string().max(2000).optional(),
  // Migration 295 — optional call recording captured with the touch.
  recording_url: z.string().max(2000).optional(),
  recording_duration_seconds: z.number().int().nonnegative().optional(),
  recording_provider: z.string().max(40).optional(),
  // Four-Act cascade — C3 pain / C4 permission as structured verification
  // results (stored on the seed touch metadata).
  verification_results: z.array(z.record(z.string(), z.any())).optional(),
  // TOUCH LADDER §7.5 recon intel — flattened onto metadata.recon_* keys
  // (same shape the seed-scoped touch route accepts).
  recon: z.object({
    contact_reached_role: z.enum(['owner', 'manager', 'staffer', 'answering_service', 'none']).nullable().optional(),
    phone_reachability: z.enum(['answered_live', 'voicemail', 'dead_air', 'wrong_number', 'disconnected']).nullable().optional(),
    owner_presence_timing: z.string().max(255).nullable().optional(),
    can_act_at_floor: z.boolean().nullable().optional(),
    owner_contact_hint: z.string().max(255).nullable().optional(),
    gatekeeper_relationship: z.enum(['ally', 'neutral', 'blocker', 'unknown']).nullable().optional(),
    gatekeeper_name: z.string().max(255).nullable().optional(),
    contact_digital_literacy: z.enum(['low', 'moderate', 'high', 'unknown']).nullable().optional(),
    preferred_contact_channel: z.string().max(50).nullable().optional(),
  }).optional(),
});

router.post('/prospect-queue/:id/log-touch', async (req: any, res: Response) => {
  try {
    const parsed = logTouchSchema.parse(req.body);
    const result = await ProvingGroundCadenceService.logTouch(req.params.id, {
      channel: parsed.channel,
      outcome: parsed.outcome,
      notes: parsed.notes,
      recordingUrl: parsed.recording_url,
      recordingDurationSeconds: parsed.recording_duration_seconds,
      recordingProvider: parsed.recording_provider,
      verificationResults: parsed.verification_results,
      recon: parsed.recon,
    }, getCtx(req));
    res.json({ success: true, data: result });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// POST /prospect-queue/:id/create-campaign — replay snapshot through the
// existing derive services; idempotent on repeat calls.
router.post('/prospect-queue/:id/create-campaign', async (req: any, res: Response) => {
  try {
    const result = await MarketingProspectQueueService.createCampaignFromQueue({
      queueEntryId: req.params.id,
      actingUserId: req.user?.id,
    }, getCtx(req));
    res.status(result.created ? 201 : 200).json({
      success: true,
      data: result.campaign,
      created: result.created,
      queueEntry: result.queueEntry,
    });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

const prospectQueueDismissSchema = z.object({
  reason: z.enum(['already_customer', 'bad_fit', 'duplicate', 'unverified_closed', 'other']).optional(),
});

const prospectQueueGraduateSchema = z.object({
  target: z.enum(['queued', 'verify_then_outreach']),
});

// POST /prospect-queue/:id/graduate — promote an 'intake' entry out of the
// unvetted staging lane (Migration 310). 'queued' accepts it into the normal
// queue; 'verify_then_outreach' routes it through the phone-verification
// gate. 409 on any other current status. A linked directory suggestion flips
// to 'under_review'.
router.post('/prospect-queue/:id/graduate', async (req: any, res: Response) => {
  try {
    const parsed = prospectQueueGraduateSchema.parse(req.body ?? {});
    const updated = await MarketingProspectQueueService.graduate({
      queueEntryId: req.params.id,
      target: parsed.target,
      actingUserId: req.user?.id,
    }, getCtx(req));
    res.json({ success: true, data: updated });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// POST /prospect-queue/:id/dismiss — mark entry dismissed (idempotent).
router.post('/prospect-queue/:id/dismiss', async (req: any, res: Response) => {
  try {
    const parsed = prospectQueueDismissSchema.parse(req.body ?? {});
    const updated = await MarketingProspectQueueService.dismiss({
      queueEntryId: req.params.id,
      reason: parsed.reason,
    }, getCtx(req));
    res.json({ success: true, data: updated });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// ─── Verify-then-outreach (Migration 255) ───────────────────────────────
// Prospects with unverified NAP + zero live listings are gated behind a
// human phone call. The operator requests verification (moves the entry to
// verify_then_outreach), calls the business, then resolves with the outcome
// + verified NAP. Resolution branches to requeue / create_campaign / dismiss.

// POST /prospect-queue/:id/request-verification — gate the entry behind a
// phone call. Only callable from 'queued' status.
router.post('/prospect-queue/:id/request-verification', async (req: any, res: Response) => {
  try {
    const updated = await MarketingProspectQueueService.requestVerification({
      queueEntryId: req.params.id,
      actingUserId: req.user?.id,
    }, getCtx(req));
    res.json({ success: true, data: updated });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Authoritative identity enrichment captured on the verification call —
// social + directory profile URLs. claim_status/rating default downstream.
const verifiedSocialProfileSchema = z.object({
  platform: z.string().min(1).max(100),
  url: z.string().min(1).max(1000),
});
const verifiedDirectoryProfileSchema = z.object({
  platform: z.string().min(1).max(100),
  url: z.string().min(1).max(1000),
  claim_status: z.enum(['claimed', 'unclaimed', 'unknown']).optional(),
  star_rating: z.number().nullable().optional(),
  review_count: z.number().nullable().optional(),
  category: z.string().max(255).optional(),
});

// Migration 296 — opening hours pasted from the GBP listing on the call.
// Shape mirrors directory_listings_list.business_hours (shared schema).
const verificationResolveSchema = z.object({
  outcome: z.enum(['operational', 'closed', 'closed_temporarily', 'relocated', 'unreachable', 'wrong_business']),
  verifiedName: z.string().max(255).optional(),
  verifiedPhone: z.string().max(50).optional(),
  verifiedWhatsapp: z.string().max(50).optional(),
  verifiedAddress: z.string().max(500).optional(),
  verifiedCity: z.string().max(255).optional(),
  verifiedState: z.string().max(255).optional(),
  verifiedZip: z.string().max(20).optional(),
  verifiedWebsite: z.string().max(500).optional(),
  verifiedEmail: z.string().max(255).optional(),
  verifiedCategory: z.string().max(255).optional(),
  verifiedOwnerName: z.string().max(255).optional(),
  verifiedHours: businessHoursSchema.optional(),
  verifiedSocialProfiles: z.array(verifiedSocialProfileSchema).max(20).optional(),
  verifiedDirectoryProfiles: z.array(verifiedDirectoryProfileSchema).max(20).optional(),
  ownerReceptivity: z.enum(['interested', 'neutral', 'defensive', 'no_answer']).optional(),
  callNotes: z.string().max(2000).optional(),
  nextAction: z.enum(['requeue', 'create_campaign', 'dismiss']),
});

// POST /prospect-queue/:id/resolve-verification — resolve after the phone
// call. Branches on nextAction: requeue (back to queued with verified NAP),
// create_campaign (stamp + graduate), or dismiss (unverified_closed).
router.post('/prospect-queue/:id/resolve-verification', async (req: any, res: Response) => {
  try {
    const parsed = verificationResolveSchema.parse(req.body ?? {});
    const result = await MarketingProspectQueueService.resolveVerification({
      queueEntryId: req.params.id,
      outcome: parsed.outcome,
      verifiedName: parsed.verifiedName,
      verifiedPhone: parsed.verifiedPhone,
      verifiedWhatsapp: parsed.verifiedWhatsapp,
      verifiedAddress: parsed.verifiedAddress,
      verifiedCity: parsed.verifiedCity,
      verifiedState: parsed.verifiedState,
      verifiedZip: parsed.verifiedZip,
      verifiedWebsite: parsed.verifiedWebsite,
      verifiedEmail: parsed.verifiedEmail,
      verifiedCategory: parsed.verifiedCategory,
      verifiedOwnerName: parsed.verifiedOwnerName,
      verifiedHours: parsed.verifiedHours,
      verifiedSocialProfiles: parsed.verifiedSocialProfiles,
      verifiedDirectoryProfiles: parsed.verifiedDirectoryProfiles,
      ownerReceptivity: parsed.ownerReceptivity,
      callNotes: parsed.callNotes,
      nextAction: parsed.nextAction,
      actingUserId: req.user?.id,
    }, getCtx(req));
    res.json({ success: true, data: result });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// ====================
// ANY-BUSINESS INTEL REPORT — request ledger + subject resolution
// (ANY_BUSINESS_INTEL_REPORT_SPEC M1). The prospect queue is the unified
// request worklist (source_kind='intel_report_request'); resolve promotes a
// row to the report triad (campaign + business_prospect_id) and returns
// readiness for the generate-vs-serve decision.
// ====================

const reportRequestSchema = z.object({
  seedId: z.string().min(1).optional(),
  tenantId: z.string().min(1).optional(),
  business: z.object({
    business_name: z.string().min(1).max(255),
    category: z.string().max(255).optional(),
    city: z.string().max(255).optional(),
    state: z.string().max(255).optional(),
    phone: z.string().max(50).optional(),
    email: z.string().max(255).optional(),
    website_url: z.string().max(500).optional(),
    contact_info: z.string().max(500).optional(),
    note: z.string().max(2000).optional(),
  }).partial().optional(),
  priority: z.enum(['high', 'normal']).optional(),
  note: z.string().max(2000).optional(),
});

// POST /report-requests — record an intel-report request on the queue.
// business is optional when seedId/tenantId resolves the subject identity.
router.post('/report-requests', async (req: any, res: Response) => {
  try {
    const parsed = reportRequestSchema.parse(req.body ?? {});
    const result = await reportSubjectService.recordRequest({
      seedId: parsed.seedId,
      tenantId: parsed.tenantId,
      business: parsed.business,
      priority: parsed.priority,
      note: parsed.note,
    }, getCtx(req));
    if (result.kind === 'campaign_exists') {
      return res.status(200).json({ success: true, data: { kind: 'campaign_exists', campaignId: result.campaignId }, created: false });
    }
    res.status(result.created ? 201 : 200).json({ success: true, data: result.entry, created: result.created });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// GET /report-requests — the intel-report request worklist (queue rows with
// source_kind='intel_report_request'; same filters as the queue list).
router.get('/report-requests', async (req: any, res: Response) => {
  try {
    const result = await MarketingProspectQueueService.list({
      status: req.query.status as any,
      source_kind: 'intel_report_request',
      assigned_to: req.query.assigned_to as string | undefined,
      includeCampaigns: true,
      limit: req.query.limit ? parseInt(req.query.limit as string, 10) : 100,
    }, getCtx(req));
    res.json({ success: true, ...result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// POST /report-requests/:id/resolve — promote a request row to the triad:
// campaign (reuse or mint) + business_prospect_id + report readiness
// (available chapters, latest audit timestamp). Idempotent.
router.post('/report-requests/:id/resolve', async (req: any, res: Response) => {
  try {
    const result = await reportSubjectService.resolveRequest(req.params.id, getCtx(req));
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// POST /report-subjects/resolve — resolve any subject ref to the triad
// without a request row (seed / queue entry / tenant / bare business).
const reportSubjectResolveSchema = z.object({
  seedId: z.string().min(1).optional(),
  queueEntryId: z.string().min(1).optional(),
  tenantId: z.string().min(1).optional(),
  business: reportRequestSchema.shape.business.unwrap().required({ business_name: true }).optional(),
}).refine(
  (d) => d.seedId || d.queueEntryId || d.tenantId || d.business,
  { message: 'one of seedId, queueEntryId, tenantId, business is required' },
);

router.post('/report-subjects/resolve', async (req: any, res: Response) => {
  try {
    const parsed = reportSubjectResolveSchema.parse(req.body ?? {});
    const ref = parsed.seedId
      ? { kind: 'seed' as const, seedId: parsed.seedId }
      : parsed.queueEntryId
        ? { kind: 'queue' as const, queueEntryId: parsed.queueEntryId }
        : parsed.tenantId
          ? { kind: 'tenant' as const, tenantId: parsed.tenantId }
          : { kind: 'business' as const, business: parsed.business! };
    const resolved = await reportSubjectService.resolveSubject(ref, getCtx(req));
    const readiness = await reportSubjectService.readiness(resolved.prospectId, resolved.campaignId, getCtx(req));
    res.json({ success: true, data: { ...resolved, ...readiness } });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// POST /report-subjects/seed — "Seed this business" (spec §5). Mints a
// directory seed from a resolved subject's campaign via createFromCampaign
// (manual lane). Idempotent — a family seed returns {created:false}. The
// next report version converges into the funnel lane: seed-linked requests
// resolve through the seed's campaign family and the seed report's
// claim-shaped sections can populate.
const reportSubjectSeedSchema = z.object({
  campaignId: z.string().min(1),
  queueEntryId: z.string().min(1).optional(),
  publish: z.boolean().optional(),
});

router.post('/report-subjects/seed', async (req: any, res: Response) => {
  try {
    const parsed = reportSubjectSeedSchema.parse(req.body ?? {});
    const result = await reportSubjectService.seedSubject(parsed, getCtx(req));
    res.status(result.created ? 201 : 200).json({ success: true, data: result });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    if (error?.message === 'non_primary_sibling') {
      return res.status(409).json({
        success: false,
        error: 'non_primary_sibling',
        primaryCampaignId: error.primaryCampaignId ?? null,
        primaryCampaignDisplayId: error.primaryCampaignDisplayId ?? null,
      });
    }
    if (error?.message === 'campaign_not_found') {
      return res.status(404).json({ success: false, error: 'campaign_not_found' });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// POST /:id/resolve-verification — record verification against an EXISTING
// campaign (the campaign-scoped counterpart of the queue route above). Same
// verified-record fields; the queue-only nextAction is absent because the
// campaign already exists. The verified NAP is written to the campaign record —
// the canonical the Identity Packet reads — and the capture is recorded as
// attributed owner evidence. See MarketingCampaignService.resolveCampaignVerification.
const campaignVerificationResolveSchema = z.object({
  outcome: z.enum(['operational', 'closed', 'closed_temporarily', 'relocated', 'unreachable', 'wrong_business']),
  verifiedName: z.string().max(255).optional(),
  verifiedPhone: z.string().max(50).optional(),
  verifiedWhatsapp: z.string().max(50).optional(),
  verifiedAddress: z.string().max(500).optional(),
  verifiedCity: z.string().max(255).optional(),
  verifiedState: z.string().max(255).optional(),
  verifiedZip: z.string().max(20).optional(),
  verifiedWebsite: z.string().max(500).optional(),
  verifiedEmail: z.string().max(255).optional(),
  verifiedCategory: z.string().max(255).optional(),
  verifiedOwnerName: z.string().max(255).optional(),
  verifiedOwnerPhone: z.string().max(50).optional(),
  verifiedOwnerEmail: z.string().max(255).optional(),
  verifiedHours: businessHoursSchema.optional(),
  verifiedSocialProfiles: z.array(verifiedSocialProfileSchema).max(20).optional(),
  verifiedDirectoryProfiles: z.array(verifiedDirectoryProfileSchema).max(20).optional(),
  ownerReceptivity: z.enum(['interested', 'neutral', 'defensive', 'no_answer']).optional(),
  callNotes: z.string().max(2000).optional(),
  reason: z.string().max(500).optional(),
  sourceName: z.string().max(255).optional(),
});

router.post('/:id/resolve-verification', async (req: any, res: Response) => {
  try {
    const parsed = campaignVerificationResolveSchema.parse(req.body ?? {});
    const campaign = await MarketingCampaignService.resolveCampaignVerification(
      req.params.id,
      parsed,
      getCtx(req),
    );
    res.json({ success: true, data: campaign });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// ====================
// PROSPECT COMMUNICATION ROUTES
// ====================
// Prospect-scoped communication history (read-only). Anchored on the queue
// entry — the prospect registry — and folds in pre-campaign seed touches
// (directory_seed_outreach_touches) plus campaign outreach log rows
// (mkt_outreach_log) across the processed campaign and its siblings.
// Declared before the catch-all router.get('/:id', ...) below.

// GET /prospects — list prospects for the communications picker.
router.get('/prospects', async (req: any, res: Response) => {
  try {
    const statusRaw = req.query.status as string | undefined;
    const status = statusRaw
      ? statusRaw.split(',').map((s) => s.trim()).filter(Boolean)
      : undefined;
    const prospects = await ProspectCommunicationService.listProspects({
      status,
      category: req.query.category as string | undefined,
      city: req.query.city as string | undefined,
      search: req.query.search as string | undefined,
      seedId: req.query.seed_id as string | undefined,
      campaignId: req.query.campaign_id as string | undefined,
      limit: req.query.limit ? parseInt(req.query.limit as string, 10) : undefined,
    }, getCtx(req));
    res.json({ success: true, data: prospects });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// GET /prospects/:id/timeline — unified communication timeline for one prospect.
// ?include=claims,engagement appends claim lifecycle / analytics events
// (inbound touches are always included).
router.get('/prospects/:id/timeline', async (req: any, res: Response) => {
  try {
    const includeRaw = req.query.include as string | undefined;
    const include = includeRaw
      ? includeRaw.split(',').map((s) => s.trim()).filter(Boolean)
      : undefined;
    const timeline = await ProspectCommunicationService.getTimeline(
      req.params.id,
      getCtx(req),
      { include },
    );
    res.json({ success: true, data: timeline });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// ── Prospect Composer (docs/LocalBiz/PROSPECT_COMMUNICATIONS_HUB_SPEC.md §4.2) ──
const composeCanonicalChannelEnum = z.enum([
  'phone', 'email', 'sms', 'whatsapp', 'messenger', 'social',
  'in_person', 'mail', 'form', 'website', 'referral', 'other',
]);
const composeBlockSchema = z.object({
  kind: z.string().min(1).max(60),
  ref: z.string().max(500).optional(),
  text: z.string().min(1).max(20000),
});
const composeMessageSchema = z.object({
  blocks: z.array(composeBlockSchema).min(1).max(100),
  channel: composeCanonicalChannelEnum,
  subject: z.string().max(255).optional(),
  mode: z.enum(['draft', 'send_now']).optional(),
  outcome: z.string().max(40).optional(),
});
const patchComposedMessageSchema = z.object({
  blocks: z.array(composeBlockSchema).min(1).max(100).optional(),
  channel: composeCanonicalChannelEnum.optional(),
  subject: z.string().max(255).nullable().optional(),
  outcome: z.string().max(40).optional(),
});
const sendComposedMessageSchema = z.object({
  to: z.string().max(255).optional(),
  subject: z.string().max(255).optional(),
  body: z.string().max(20000).optional(),
  outcome: z.string().max(40).optional(),
});
const testComposedMessageSchema = z.object({
  blocks: z.array(composeBlockSchema).min(1).max(100),
  subject: z.string().max(255).optional(),
  to: z.string().email(),
});
const issueSummaryBlockSchema = z.object({
  kind: z.string().min(1).max(60),
  ref: z.string().max(500).optional(),
  text: z.string().max(20000),
});
const issueSummaryInputSchema = z.object({
  blocks: z.array(issueSummaryBlockSchema).max(100).optional(),
  campaignFilter: z.string().max(255).nullish(),
});
const issueSummaryImportSchema = z.object({
  rawOutput: z.string().min(1).max(50000),
});

// GET /prospects/:id/fragments — composer fragment inventory (§3.3).
router.get('/prospects/:id/fragments', async (req: any, res: Response) => {
  try {
    const kindsRaw = typeof req.query.kinds === 'string' ? req.query.kinds : '';
    const kinds = kindsRaw ? kindsRaw.split(',').map((s: string) => s.trim()).filter(Boolean) : undefined;
    const { default: composeService } = await import('../services/ProspectComposeService.js');
    const result = await composeService.listFragments(req.params.id, kinds, getCtx(req));
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// POST /prospects/:id/issue-summary/render — external lane: render the
// analyst prompt with the prospect's composed blocks + analyst artifacts.
router.post('/prospects/:id/issue-summary/render', async (req: any, res: Response) => {
  try {
    const parsed = issueSummaryInputSchema.parse(req.body ?? {});
    const { default: composeService } = await import('../services/ProspectComposeService.js');
    const result = await composeService.renderIssueSummaryPrompt(
      req.params.id,
      parsed as any,
      getCtx(req),
    );
    res.json({ success: true, data: result });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// POST /prospects/:id/issue-summary/run — AI lane: merge the message copy +
// analyst artifacts into a prioritized issue summary.
router.post('/prospects/:id/issue-summary/run', async (req: any, res: Response) => {
  try {
    const parsed = issueSummaryInputSchema.parse(req.body ?? {});
    const { default: composeService } = await import('../services/ProspectComposeService.js');
    const result = await composeService.runIssueSummary(
      req.params.id,
      parsed as any,
      getCtx(req),
    );
    res.json({ success: true, data: result });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// POST /prospects/:id/issue-summary/import — external lane: validate pasted
// JSON output against the prospect_issue_summary schema.
router.post('/prospects/:id/issue-summary/import', async (req: any, res: Response) => {
  try {
    const parsed = issueSummaryImportSchema.parse(req.body ?? {});
    const { default: composeService } = await import('../services/ProspectComposeService.js');
    const result = await composeService.importIssueSummary(
      req.params.id,
      parsed as any,
      getCtx(req),
    );
    res.json({ success: true, data: result });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// POST /prospects/:id/messages — compose → pending draft on the primary campaign.
// mode='send_now': campaign → compose + dispatch; seed-only → email send-now.
router.post('/prospects/:id/messages', async (req: any, res: Response) => {
  try {
    const parsed = composeMessageSchema.parse(req.body ?? {});
    const { default: composeService } = await import('../services/ProspectComposeService.js');
    if (parsed.mode === 'send_now') {
      const result = await composeService.sendNow(req.params.id, parsed as any, getCtx(req));
      return res.status(201).json({ success: true, data: result });
    }
    const draft = await composeService.compose(req.params.id, parsed as any, getCtx(req));
    res.status(201).json({ success: true, data: { draft } });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// POST /prospects/:id/messages/test-send — [TEST] copy to an operator-entered
// recipient; writes nothing (mirrors the announce modal's Test send).
router.post('/prospects/:id/messages/test-send', async (req: any, res: Response) => {
  try {
    const parsed = testComposedMessageSchema.parse(req.body ?? {});
    const { default: composeService } = await import('../services/ProspectComposeService.js');
    const result = await composeService.testSend(req.params.id, parsed as any, getCtx(req));
    res.json({ success: true, data: result });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// PATCH /prospects/:id/messages/:draftId — edit a pending/failed draft.
router.patch('/prospects/:id/messages/:draftId', async (req: any, res: Response) => {
  try {
    const parsed = patchComposedMessageSchema.parse(req.body ?? {});
    const { default: composeService } = await import('../services/ProspectComposeService.js');
    const draft = await composeService.updateDraft(req.params.id, req.params.draftId, parsed as any, getCtx(req));
    res.json({ success: true, data: { draft } });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// POST /prospects/:id/messages/:draftId/send — operator-confirmed dispatch.
router.post('/prospects/:id/messages/:draftId/send', async (req: any, res: Response) => {
  try {
    const parsed = sendComposedMessageSchema.parse(req.body ?? {});
    const { default: composeService } = await import('../services/ProspectComposeService.js');
    const result = await composeService.sendDraft(req.params.id, req.params.draftId, parsed as any, getCtx(req));
    res.json({ success: true, data: result });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// ====================
// GTM PROSPECT DASHBOARD ROUTES
// ====================
// Spec: docs/LocalBiz/GTM_PROSPECT_DASHBOARD_SPEC.md. Read-only aggregator
// over the prospect queue + touches/claims/engagement, plus manual inbound
// touch capture (mkt_inbound_touches). Admin-only via router-level middleware.

const gtmDashboardQuerySchema = z.object({
  date_from: z.string().optional(),
  date_to: z.string().optional(),
  source_kind: z.string().max(30).optional(),
  status: z.string().optional(),
  claim_status: z.enum(['pending', 'approved', 'rejected', 'withdrawn']).optional(),
  assigned_to: z.string().max(255).optional(),
  preset: z.enum(['needs_outreach', 'stale_7d', 'hot_claims', 'no_campaign', 'engaged_no_claim']).optional(),
  search: z.string().max(255).optional(),
  page: z.coerce.number().int().min(1).optional(),
  page_size: z.coerce.number().int().min(1).max(200).optional(),
  sort: z.string().max(40).optional(),
  order: z.enum(['asc', 'desc']).optional(),
});

function parseGtmDashboardParams(req: any) {
  const parsed = gtmDashboardQuerySchema.parse({
    date_from: req.query.date_from,
    date_to: req.query.date_to,
    source_kind: req.query.source_kind,
    status: req.query.status,
    claim_status: req.query.claim_status,
    assigned_to: req.query.assigned_to,
    preset: req.query.preset,
    search: req.query.search,
    page: req.query.page,
    page_size: req.query.page_size,
    sort: req.query.sort,
    order: req.query.order,
  });
  const statusRaw = parsed.status as string | undefined;
  const status = statusRaw
    ? statusRaw.split(',').map((s) => s.trim()).filter(Boolean)
    : undefined;
  return {
    date_from: parsed.date_from,
    date_to: parsed.date_to,
    source_kind: parsed.source_kind,
    status,
    claim_status: parsed.claim_status,
    assigned_to: parsed.assigned_to,
    caller_id: req.user?.id,
    preset: parsed.preset,
    search: parsed.search,
    page: parsed.page,
    page_size: parsed.page_size,
    sort: parsed.sort,
    order: parsed.order,
  };
}

// GET /gtm/dashboard — GTM prospect dashboard (summary + paginated rows).
router.get('/gtm/dashboard', async (req: any, res: Response) => {
  try {
    const params = parseGtmDashboardParams(req);
    const data = await GtmDashboardService.getDashboard(params, getCtx(req));
    res.json({ success: true, data });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// GET /gtm/dashboard/export — CSV export (same filters, capped at 10k rows).
router.get('/gtm/dashboard/export', async (req: any, res: Response) => {
  try {
    const params = parseGtmDashboardParams(req);
    const csv = await GtmDashboardService.exportCsv(params, getCtx(req));
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename=gtm-prospects.csv');
    res.send(csv);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

const gtmTrendsQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(365).optional(),
});

// GET /gtm/dashboard/trends — daily snapshot series for trend charts.
router.get('/gtm/dashboard/trends', async (req: any, res: Response) => {
  try {
    const parsed = gtmTrendsQuerySchema.parse({ days: req.query.days });
    const data = await GtmDashboardService.getTrends(parsed.days ?? 30, getCtx(req));
    res.json({ success: true, data });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

const gtmInboundTouchSchema = z.object({
  channel: z.enum(INBOUND_CHANNELS as unknown as [string, ...string[]]),
  outcome: z.enum(INBOUND_OUTCOMES as unknown as [string, ...string[]]),
  occurred_at: z.string().datetime().optional(),
  contact_name: z.string().max(200).nullable().optional(),
  contact_email: z.string().max(255).nullable().optional(),
  contact_phone: z.string().max(40).nullable().optional(),
  message: z.string().max(5000).nullable().optional(),
});

// POST /prospects/:id/inbound-touches — manual inbound touch capture (MVP create-only).
router.post('/prospects/:id/inbound-touches', async (req: any, res: Response) => {
  try {
    const parsed = gtmInboundTouchSchema.parse(req.body ?? {});
    const touch = await ProspectCommunicationService.logInboundTouch(
      req.params.id,
      parsed as any,
      getCtx(req),
    );
    res.status(201).json({ success: true, data: touch });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// ====================
// CATEGORY-TONE PRESET ROUTES
// IMPORTANT: These routes MUST be declared before router.get('/:id', ...) below,
// otherwise Express will match /category-tone-presets against /:id.
// ====================

const categoryTonePresetCreateSchema = z.object({
  category: z.string().min(1).max(100),
  tone: z.string().min(1).max(50),
  description: z.string().optional(),
  is_active: z.boolean().optional(),
});

const categoryTonePresetUpdateSchema = categoryTonePresetCreateSchema.partial();

router.get('/category-tone-presets', async (req: any, res: Response) => {
  try {
    const presets = await MarketingCategoryToneService.listPresets(getCtx(req));
    res.json({ success: true, data: presets });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

router.post('/category-tone-presets', async (req: any, res: Response) => {
  try {
    const parsed = categoryTonePresetCreateSchema.parse(req.body);
    const preset = await MarketingCategoryToneService.upsertPreset({
      category: parsed.category,
      tone: parsed.tone,
      description: parsed.description,
      isActive: parsed.is_active,
      createdBy: req.user?.id,
    }, getCtx(req));
    res.status(201).json({ success: true, data: preset });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

router.put('/category-tone-presets/:id', async (req: any, res: Response) => {
  try {
    const parsed = categoryTonePresetUpdateSchema.parse(req.body);
    const preset = await MarketingCategoryToneService.upsertPreset({
      category: parsed.category || '',
      tone: parsed.tone || '',
      description: parsed.description,
      isActive: parsed.is_active,
      createdBy: req.user?.id,
    }, getCtx(req));
    res.json({ success: true, data: preset });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

router.delete('/category-tone-presets/:id', async (req: any, res: Response) => {
  try {
    await MarketingCategoryToneService.deletePreset(req.params.id, getCtx(req));
    res.json({ success: true });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// NOTE: router.get('/:id') was moved to the END of this file to avoid shadowing
// static 1-segment GET routes (e.g. /alerts, /category-tone-presets, /signals).
// All static GET routes must be declared before it.

// ====================
// (category-tone preset routes moved above where router.get('/:id', ...) used to be)
// ====================

// ─── Review-response pipeline (Sprint 5 — Option B) ─────────────────────
const reviewResponseService = ReviewResponseService.getInstance();

// Create a pipeline for a (campaign, platform) pair (idempotent)
router.post('/:id/review-response/pipelines', async (req: any, res: Response) => {
  try {
    const parsed = reviewPipelineCreateSchema.parse(req.body);
    const pipeline = await reviewResponseService.createPipeline({
      campaignId: req.params.id,
      platform: parsed.platform,
      totalReviews: parsed.total_reviews,
      unansweredCount: parsed.unanswered_count,
      responseRate: parsed.response_rate,
      averageRating: parsed.average_rating,
      metadata: parsed.metadata,
    }, getCtx(req));
    res.status(201).json({ success: true, data: pipeline });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// List all pipelines for a campaign (ordered by priority)
router.get('/:id/review-response/pipelines', async (req: any, res: Response) => {
  try {
    const pipelines = await reviewResponseService.listPipelines(req.params.id, getCtx(req));
    res.json({ success: true, data: pipelines });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Get a single pipeline
router.get('/review-response/pipelines/:pipelineId', async (req: any, res: Response) => {
  try {
    const pipeline = await reviewResponseService.getPipeline(req.params.pipelineId, getCtx(req));
    res.json({ success: true, data: pipeline });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Update platform metrics on a pipeline (e.g., after a sync)
router.put('/review-response/pipelines/:pipelineId/metrics', async (req: any, res: Response) => {
  try {
    const parsed = reviewPipelineMetricsSchema.parse(req.body);
    const updated = await reviewResponseService.updateMetrics(req.params.pipelineId, {
      totalReviews: parsed.total_reviews,
      unansweredCount: parsed.unanswered_count,
      responseRate: parsed.response_rate,
      averageRating: parsed.average_rating,
      metadata: parsed.metadata,
    }, getCtx(req));
    res.json({ success: true, data: updated });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// Check gate criteria for a pipeline (returns gate result without mutating stage)
router.get('/review-response/pipelines/:pipelineId/gate', async (req: any, res: Response) => {
  try {
    const result = await reviewResponseService.checkGate(req.params.pipelineId, getCtx(req));
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Advance a pipeline to the next stage (refuses if gate not met unless ?force=true)
router.post('/review-response/pipelines/:pipelineId/advance', async (req: any, res: Response) => {
  try {
    const force = req.query.force === 'true';
    const updated = await reviewResponseService.advanceStage(req.params.pipelineId, force, getCtx(req));
    res.json({ success: true, data: updated });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Log a review response (first response, follow-up, or acknowledgment)
router.post('/review-response/pipelines/:pipelineId/log', async (req: any, res: Response) => {
  try {
    const parsed = reviewResponseLogSchema.parse(req.body);
    const log = await reviewResponseService.logResponse({
      pipelineId: req.params.pipelineId,
      platformReviewId: parsed.platform_review_id,
      responseText: parsed.response_text,
      responseType: parsed.response_type,
      respondedBy: req.user?.id,
      notes: parsed.notes,
    }, getCtx(req));
    res.status(201).json({ success: true, data: log });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// List the response log for a pipeline (newest first)
router.get('/review-response/pipelines/:pipelineId/log', async (req: any, res: Response) => {
  try {
    const log = await reviewResponseService.listLog(req.params.pipelineId, getCtx(req));
    res.json({ success: true, data: log });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Mark a customer reply on a log entry (creates an open follow-up thread)
router.post('/review-response/log/:logId/customer-reply', async (req: any, res: Response) => {
  try {
    const updated = await reviewResponseService.markCustomerReply(req.params.logId, undefined, getCtx(req));
    res.json({ success: true, data: updated });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Close a follow-up thread
router.post('/review-response/log/:logId/close', async (req: any, res: Response) => {
  try {
    const updated = await reviewResponseService.closeThread(req.params.logId, getCtx(req));
    res.json({ success: true, data: updated });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Schedule a future follow-up at a predetermined time (e.g., 48h, 1 week)
router.post('/review-response/pipelines/:pipelineId/schedule-follow-up', async (req: any, res: Response) => {
  try {
    const parsed = reviewScheduleFollowUpSchema.parse(req.body);
    const log = await reviewResponseService.scheduleFollowUp({
      pipelineId: req.params.pipelineId,
      scheduledFor: parsed.scheduled_for,
      notes: parsed.notes,
      respondedBy: req.user?.id,
    }, getCtx(req));
    res.status(201).json({ success: true, data: log });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// Complete a scheduled follow-up (operator sent the follow-up)
router.post('/review-response/log/:logId/complete', async (req: any, res: Response) => {
  try {
    const parsed = reviewCompleteFollowUpSchema.parse(req.body || {});
    const updated = await reviewResponseService.completeScheduledFollowUp(req.params.logId, parsed.response_text, getCtx(req), parsed.outcome);
    res.json({ success: true, data: updated });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// Update a scheduled follow-up's time and/or notes (only status='scheduled')
router.put('/review-response/log/:logId', async (req: any, res: Response) => {
  try {
    const parsed = reviewUpdateFollowUpSchema.parse(req.body);
    const updated = await reviewResponseService.updateScheduledFollowUp(req.params.logId, {
      scheduledFor: parsed.scheduled_for,
      notes: parsed.notes,
    }, getCtx(req));
    res.json({ success: true, data: updated });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// Skip a scheduled follow-up (operator decided no further action needed)
router.post('/review-response/log/:logId/skip', async (req: any, res: Response) => {
  try {
    const parsed = reviewSkipFollowUpSchema.parse(req.body || {});
    const updated = await reviewResponseService.skipScheduledFollowUp(req.params.logId, parsed.reason, getCtx(req), parsed.outcome);
    res.json({ success: true, data: updated });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// Dashboard: review-response follow-ups due (overdue / due this week)
router.get('/review-response/follow-ups-due', async (req: any, res: Response) => {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const weekOut = new Date(today);
    weekOut.setDate(weekOut.getDate() + 7);
    const result = await reviewResponseService.getFollowUpsDue({
      from: today,
      to: weekOut,
    }, getCtx(req));
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// ─── Deliverable Construction ───────────────────────────────────────────
// Post-payment deliverable: owner voice calibration, batch review response
// generation, recovery playbook, listing corrections, CTA fixes, and render.
// See: docs/LocalBiz/marketing_ops_deliverable_construction_sprint_plan.md

// Zod schemas
const voiceUpsertSchema = z.object({
  person: z.enum(['first_person', 'third_person', 'we']).optional(),
  formality: z.enum(['casual', 'professional', 'formal']).optional(),
  humor: z.enum(['none', 'light', 'witty']).optional(),
  apologyStyle: z.enum(['direct_apology', 'fix_first', 'acknowledge_and_pivot']).optional(),
  signoffStyle: z.enum(['first_name', 'full_name', 'title', 'team', 'none']).optional(),
  signature: z.string().max(100).optional(),
});

const slotUpdateSchema = z.object({
  response_text: z.string().min(1),
});

const sectionUpdateSchema = z.object({
  content: z.string().min(1),
});

// ─── Owner Voice ─────────────────────────────────────────

// Get voice profile for a campaign
router.get('/deliverable/voice/:campaignId', async (req: any, res: Response) => {
  try {
    const profile = await OwnerVoiceService.getProfile(req.params.campaignId, getCtx(req));
    res.json({ success: true, data: profile });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// AI infer voice from existing owner responses
router.post('/deliverable/voice/:campaignId/infer', async (req: any, res: Response) => {
  try {
    const result = await OwnerVoiceService.inferVoice(req.params.campaignId, getCtx(req));
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// External lane — render the voice-inference prompt with the same
// server-assembled variables /infer uses (copy/paste into an external LLM)
router.get('/deliverable/voice/:campaignId/render-prompt', async (req: any, res: Response) => {
  try {
    const renderedPrompt = await OwnerVoiceService.renderInferencePrompt(req.params.campaignId, getCtx(req));
    res.json({ success: true, data: { rendered_prompt: renderedPrompt, template_id: 'mpt-owner-voice-inference' } });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// External lane — apply the latest completed mpt-owner-voice-inference
// execution (imported via POST /prompts/executions/external) to the profile
router.post('/deliverable/voice/:campaignId/apply-execution', async (req: any, res: Response) => {
  try {
    const result = await OwnerVoiceService.applyVoiceExecution(req.params.campaignId, getCtx(req));
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Create or update voice profile (manual entry or operator override)
router.post('/deliverable/voice/:campaignId', async (req: any, res: Response) => {
  try {
    const parsed = voiceUpsertSchema.parse(req.body || {});
    const profile = await OwnerVoiceService.upsertProfile(req.params.campaignId, {
      person: parsed.person,
      formality: parsed.formality,
      humor: parsed.humor,
      apologyStyle: parsed.apologyStyle,
      signoffStyle: parsed.signoffStyle,
      signature: parsed.signature,
    }, getCtx(req));
    res.json({ success: true, data: profile });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// ─── Review Slots ─────────────────────────────────────────

// List all slots for a campaign
router.get('/deliverable/:campaignId/slots', async (req: any, res: Response) => {
  try {
    const slots = await ReviewSlotService.listSlots(req.params.campaignId, getCtx(req));
    res.json({ success: true, data: slots });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Ingest all unanswered reviews from audit
router.post('/deliverable/:campaignId/slots/ingest', async (req: any, res: Response) => {
  try {
    const result = await ReviewSlotService.ingestReviews(req.params.campaignId, getCtx(req));
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Batch generate responses for all draft slots
router.post('/deliverable/:campaignId/slots/generate', async (req: any, res: Response) => {
  try {
    const result = await ReviewSlotService.generateAllResponses(req.params.campaignId, getCtx(req));
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Re-generate a single slot's response
router.post('/deliverable/slots/:slotId/regenerate', async (req: any, res: Response) => {
  try {
    const slot = await ReviewSlotService.regenerateSlot(req.params.slotId, getCtx(req));
    res.json({ success: true, data: slot });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// External lane — render this slot's response-draft prompt for an external
// LLM; the external answer is written back via PUT /deliverable/slots/:slotId
router.get('/deliverable/slots/:slotId/render-prompt', async (req: any, res: Response) => {
  try {
    const renderedPrompt = await ReviewSlotService.renderSlotPrompt(req.params.slotId, getCtx(req));
    res.json({ success: true, data: { rendered_prompt: renderedPrompt, template_id: 'mpt-review-response-draft' } });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Edit a slot's response text
router.put('/deliverable/slots/:slotId', async (req: any, res: Response) => {
  try {
    const parsed = slotUpdateSchema.parse(req.body);
    const slot = await ReviewSlotService.updateSlotResponse(req.params.slotId, parsed.response_text, getCtx(req));
    res.json({ success: true, data: slot });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// Approve a slot
router.post('/deliverable/slots/:slotId/approve', async (req: any, res: Response) => {
  try {
    const slot = await ReviewSlotService.approveSlot(req.params.slotId, getCtx(req));
    res.json({ success: true, data: slot });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Skip a slot
router.post('/deliverable/slots/:slotId/skip', async (req: any, res: Response) => {
  try {
    const slot = await ReviewSlotService.skipSlot(req.params.slotId, getCtx(req));
    res.json({ success: true, data: slot });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// ─── Deliverable Sections ─────────────────────────────────

// List all sections for a campaign
router.get('/deliverable/:campaignId/sections', async (req: any, res: Response) => {
  try {
    const sections = await DeliverableSectionService.listSections(req.params.campaignId, getCtx(req));
    res.json({ success: true, data: sections });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Generate all sections (playbook, corrections, CTA based on audit)
router.post('/deliverable/:campaignId/sections/generate', async (req: any, res: Response) => {
  try {
    const result = await DeliverableSectionService.generateAllSections(req.params.campaignId, getCtx(req));
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// External lane — render a section's prompt for an external LLM; the
// external answer is written back via PUT /deliverable/sections/:sectionId
router.get('/deliverable/:campaignId/sections/:sectionType/render-prompt', async (req: any, res: Response) => {
  try {
    const renderedPrompt = await DeliverableSectionService.renderSectionPrompt(
      req.params.campaignId,
      req.params.sectionType,
      getCtx(req),
    );
    res.json({ success: true, data: { rendered_prompt: renderedPrompt } });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Edit a section's content
router.put('/deliverable/sections/:sectionId', async (req: any, res: Response) => {
  try {
    const parsed = sectionUpdateSchema.parse(req.body);
    const section = await DeliverableSectionService.updateSection(req.params.sectionId, parsed.content, getCtx(req));
    res.json({ success: true, data: section });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// Approve a section
router.post('/deliverable/sections/:sectionId/approve', async (req: any, res: Response) => {
  try {
    const section = await DeliverableSectionService.approveSection(req.params.sectionId, getCtx(req));
    res.json({ success: true, data: section });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Skip a section
router.post('/deliverable/sections/:sectionId/skip', async (req: any, res: Response) => {
  try {
    const section = await DeliverableSectionService.skipSection(req.params.sectionId, getCtx(req));
    res.json({ success: true, data: section });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// ─── Render ───────────────────────────────────────────────

// Check render readiness
router.get('/deliverable/:campaignId/render/status', async (req: any, res: Response) => {
  try {
    const status = await DeliverableAssemblyService.getAssemblyStatus(req.params.campaignId, getCtx(req));
    res.json({ success: true, data: status });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Render deliverable (PDF + TXT)
router.post('/deliverable/:campaignId/render', async (req: any, res: Response) => {
  try {
    const result = await DeliverableRenderService.renderDeliverable(req.params.campaignId, getCtx(req));
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// ─── Deliverable Source Material ──────────────────────────
// Spec: docs/LocalBiz/marketing_ops_deliverable_source_material_spec.md

const reviewIntakeSchemaBody = z.object({
  raw_reviews: z.string().min(1),
});

// Signal-derived eligible deliverable types for this campaign
router.get('/deliverable/:campaignId/eligible-types', async (req: any, res: Response) => {
  try {
    const result = await DeliverableSourceService.resolveEligibleTypes(req.params.campaignId, getCtx(req));
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Cached source material (or null)
router.get('/deliverable/:campaignId/source-material', async (req: any, res: Response) => {
  try {
    const data = await DeliverableSourceService.getSourceMaterial(req.params.campaignId, getCtx(req));
    res.json({ success: true, data });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Run the post-audit analyst prompt (synchronous, idempotent by audit + signals)
router.post('/deliverable/:campaignId/source-material/generate', async (req: any, res: Response) => {
  try {
    const result = await DeliverableSourceService.generateSourceMaterial(req.params.campaignId, getCtx(req));
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// External lane: render the analyst prompt with the same server-assembled
// variables the internal run uses — copy/paste bridge for external LLMs.
router.get('/deliverable/:campaignId/source-material/render', async (req: any, res: Response) => {
  try {
    const result = await DeliverableSourceService.renderSourceMaterialPrompt(req.params.campaignId, getCtx(req));
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// External lane: import an external LLM's JSON output (schema-validated
// inside importExternalResult; execution stamped with the render's
// evidence_snapshot_hash so the generate lane's §7.1 cache recognizes it).
const sourceMaterialImportSchema = z.object({
  raw_output: z.string().min(1),
  source: z.string().max(100).optional(),
  snapshot_hash: z.string().max(128).optional(),
});
router.post('/deliverable/:campaignId/source-material/import', async (req: any, res: Response) => {
  try {
    const parsed = sourceMaterialImportSchema.parse(req.body);
    const result = await DeliverableSourceService.importSourceMaterial(req.params.campaignId, {
      rawOutput: parsed.raw_output,
      source: parsed.source,
      snapshotHash: parsed.snapshot_hash,
    }, getCtx(req));
    res.status(201).json({ success: true, data: result });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    const msg = (error as Error).message || '';
    if (/scope .* is not compatible|out-of-scope variables/i.test(msg)) {
      return res.status(400).json({ success: false, error: 'scope_mismatch', message: msg });
    }
    if (/does not match .* output schema|does not declare a recognized output_schema|not valid JSON|no valid JSON found/i.test(msg)) {
      return res.status(400).json({ success: false, error: 'validation_error', message: msg });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// Operator-pasted review intake (G-1 Option D)
router.post('/deliverable/:campaignId/review-intake', async (req: any, res: Response) => {
  try {
    const parsed = reviewIntakeSchemaBody.parse(req.body || {});
    const result = await DeliverableSourceService.ingestReviewIntake(
      req.params.campaignId, parsed.raw_reviews, getCtx(req),
    );
    res.json({ success: true, data: result });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// ─── Curated Public Reviews (spec: CURATED_PUBLIC_REVIEWS_PROJECTION_SPEC) ────
// Read-only candidate aggregation — verbatim reviews from the latest
// review_intake execution + the campaign's business_analysis audit payload,
// plus linked-seed status and already-persisted flags.
router.get('/campaigns/:campaignId/review-candidates', async (req: any, res: Response) => {
  try {
    const data = await CuratedPublicReviewsService.listCandidates(req.params.campaignId, getCtx(req));
    res.json({ success: true, data });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

const curatedReviewInputSchema = z.object({
  platform: z.string().min(1).max(40),
  authorName: z.string().max(255).nullish(),
  rating: z.number().min(1).max(5).nullish(),
  reviewText: z.string().min(1),
  reviewDate: z.string().max(40).nullish(),
  reviewDateLabel: z.string().max(80).nullish(),
  ownerResponse: z.string().nullish(),
  sourceKind: z.enum(['review_intake', 'audit_payload', 'analyst_entry']),
  sourceUrl: z.string().url().max(2000).nullish().or(z.literal(null)),
  sourceExecutionId: z.string().max(255).nullish(),
  sourceAuditId: z.string().max(255).nullish(),
  accessedAt: z.string().max(40).nullish(),
  displayOrder: z.number().int().min(0).optional(),
});

const curatedReviewsPersistSchema = z.object({
  seedId: z.string().max(60).optional(),
  tenantId: z.string().max(255).optional(),
  surfaces: z.array(z.enum(['place', 'directory', 'storefront'])).min(1).optional(),
  reviews: z.array(curatedReviewInputSchema).min(1).max(50),
});

// Persist selected candidates + project to the linked seed/tenant.
router.post('/campaigns/:campaignId/curated-reviews', async (req: any, res: Response) => {
  try {
    const parsed = curatedReviewsPersistSchema.parse(req.body || {});
    const result = await CuratedPublicReviewsService.persist(req.params.campaignId, parsed, getCtx(req));
    res.status(201).json({ success: true, data: result });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// List persisted curated reviews for the campaign.
router.get('/campaigns/:campaignId/curated-reviews', async (req: any, res: Response) => {
  try {
    const data = await CuratedPublicReviewsService.listForCampaign(req.params.campaignId);
    res.json({ success: true, data });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Render the mpt-curated-review-selection prompt with candidate_reviews
// assembled server-side — the AI curation lane (CURATED_PUBLIC_REVIEWS
// spec §3.2). The admin UI uses this for both execution paths:
//   - internal: POST /prompts/executions with variables_used={candidate_reviews}
//     → post-run hook in executeSingle() persists the selection;
//   - external: copy rendered prompt → paste output → POST /prompts/executions/external
//     → post-import hook in importExternalResult() persists the selection.
const CURATED_SELECTION_TEMPLATE_ID = 'mpt-curated-review-selection';
router.get('/campaigns/:campaignId/curated-reviews/render-prompt', async (req: any, res: Response) => {
  try {
    const candidates = await CuratedPublicReviewsService.listCandidates(req.params.campaignId, getCtx(req));
    const candidateReviews = JSON.stringify(
      (candidates.candidates ?? []).map((c: any, i: number) => ({
        index: i,
        platform: c.platform,
        author: c.authorName ?? null,
        rating: c.rating ?? null,
        text: c.reviewText,
        date: c.reviewDate ?? c.reviewDateLabel ?? null,
        owner_response: c.ownerResponse ?? null,
        source_url: c.sourceUrl ?? null,
        already_persisted: c.alreadyPersisted ?? false,
      })),
      null,
      2,
    );
    const rendered = await MarketingExecutionService.renderPrompt({
      templateId: CURATED_SELECTION_TEMPLATE_ID,
      campaignId: req.params.campaignId,
      variables: { candidate_reviews: candidateReviews },
    }, getCtx(req));
    res.json({
      success: true,
      data: {
        rendered_prompt: rendered,
        template_id: CURATED_SELECTION_TEMPLATE_ID,
        candidate_reviews: candidateReviews,
        candidate_count: (candidates.candidates ?? []).length,
      },
    });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// ─── Recovery Management Admin Endpoints ──────────────────────────────────
// Sprint 4 — Recovery Management Engine.
// All routes are admin-authed (mounted at /api/admin/marketing-ops).

// List recovery-pipeline campaigns grouped by stage.
// Includes recovery_management campaigns AND profile_repair/escalated campaigns.
router.get('/recovery/campaigns', async (req: any, res: Response) => {
  try {
    const campaigns = await prisma.mkt_campaigns_list.findMany({
      where: {
        OR: [
          { campaign_category: 'recovery_management' },
          { campaign_category: 'profile_repair', repair_track: 'escalated' },
        ],
      },
      orderBy: { stage_entered_at: 'desc' },
      select: {
        id: true,
        display_id: true,
        business_name: true,
        category: true,
        city: true,
        stage: true,
        stage_entered_at: true,
        notes: true,
        assigned_to: true,
        created_at: true,
        campaign_category: true,
        repair_track: true,
        repair_issue_type: true,
      },
    });

    // Group by stage
    const byStage: Record<string, any[]> = {};
    for (const c of campaigns) {
      if (!byStage[c.stage]) byStage[c.stage] = [];
      byStage[c.stage].push(c);
    }

    res.json({ success: true, data: { campaigns, byStage, total: campaigns.length } });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Get full intake + attachments for a campaign.
// Returns all intakes for the campaign (composite unique on campaign_id + intake_kind
// means a campaign can have multiple intakes of different kinds).
router.get('/recovery/:campaignId/intake', async (req: any, res: Response) => {
  try {
    const { campaignId } = req.params;
    const intakeKind = req.query.intakeKind as string | undefined;
    if (intakeKind) {
      // Specific kind — return the single matching intake
      const intake = await prisma.mkt_dispute_intake.findFirst({
        where: { campaign_id: campaignId, intake_kind: intakeKind },
        include: { mkt_dispute_attachments: true },
      });
      if (!intake) {
        return res.status(404).json({ success: false, error: 'No intake found for this campaign + kind' });
      }
      return res.json({ success: true, data: intake });
    }
    // No kind filter — return all intakes for the campaign
    const intakes = await prisma.mkt_dispute_intake.findMany({
      where: { campaign_id: campaignId },
      include: { mkt_dispute_attachments: true },
      orderBy: { created_at: 'asc' },
    });
    if (intakes.length === 0) {
      return res.status(404).json({ success: false, error: 'No dispute intake found for this campaign' });
    }
    res.json({ success: true, data: intakes });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Download an intake attachment (admin/operator) — streams bytes from Supabase.
// Auth: authenticateToken + requirePlatformAdmin (applied at router top).
router.get('/recovery/:campaignId/intake/attachments/:id', async (req: any, res: Response) => {
  try {
    const { campaignId, id } = req.params;
    const intakeKind = req.query.intakeKind as string | undefined;
    const result = await disputeIntakeService.downloadAttachmentByCampaign(campaignId, id, intakeKind, getCtx(req));
    if (!result) {
      return res.status(404).json({ success: false, error: 'Attachment not found for this campaign' });
    }

    const contentTypeMap: Record<string, string> = {
      pdf: 'application/pdf',
      png: 'image/png',
      jpeg: 'image/jpeg',
    };
    const contentType = contentTypeMap[result.fileType] || 'application/octet-stream';

    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `inline; filename="${result.fileName}"`);
    return res.send(result.buffer);
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Reissue the intake link for a campaign (admin/operator). Mints a fresh
// access_token + URL to share with the business owner. Auth: router-level
// authenticateToken + requirePlatformAdmin.
router.post('/recovery/:campaignId/reissue-link', async (req: any, res: Response) => {
  try {
    const { campaignId } = req.params;
    const intakeKind = (req.body?.intakeKind as string) || 'dispute';
    const result = await disputeIntakeService.reissueLink(campaignId, intakeKind, getCtx(req));
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Get current resolution draft + sections
router.get('/recovery/:campaignId/draft', async (req: any, res: Response) => {
  try {
    const { campaignId } = req.params;
    const deliverable = await prisma.mkt_deliverables_list.findFirst({
      where: {
        campaign_id: campaignId,
        deliverable_type: 'recovery_resolution',
        status: { in: ['drafted', 'approved'] },
      },
      orderBy: { generated_at: 'desc' },
      include: {
        mkt_deliverable_section: { orderBy: { section_index: 'asc' } },
      },
    });

    if (!deliverable) {
      return res.status(404).json({ success: false, error: 'No recovery resolution draft found' });
    }

    res.json({ success: true, data: deliverable });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Edit draft sections (response_draft / submission_guide)
const recoveryDraftEditSchema = z.object({
  responseDraft: z.string().optional(),
  submissionGuide: z.string().optional(),
});

router.patch('/recovery/:campaignId/draft', async (req: any, res: Response) => {
  try {
    const parsed = recoveryDraftEditSchema.parse(req.body);
    const { campaignId } = req.params;

    const deliverable = await prisma.mkt_deliverables_list.findFirst({
      where: {
        campaign_id: campaignId,
        deliverable_type: 'recovery_resolution',
        status: 'drafted',
      },
      orderBy: { generated_at: 'desc' },
    });

    if (!deliverable) {
      return res.status(404).json({ success: false, error: 'No editable recovery resolution draft found' });
    }

    // Update sections
    if (parsed.responseDraft !== undefined) {
      const section = await prisma.mkt_deliverable_section.findFirst({
        where: { deliverable_id: deliverable.id, section_type: 'response_draft' },
      });
      if (section) {
        await prisma.mkt_deliverable_section.update({
          where: { id: section.id },
          data: { content: parsed.responseDraft, source: 'operator_edit', status: 'edited' },
        });
      }
    }

    if (parsed.submissionGuide !== undefined) {
      const section = await prisma.mkt_deliverable_section.findFirst({
        where: { deliverable_id: deliverable.id, section_type: 'submission_guide' },
      });
      if (section) {
        await prisma.mkt_deliverable_section.update({
          where: { id: section.id },
          data: { content: parsed.submissionGuide, source: 'operator_edit', status: 'edited' },
        });
      }
    }

    res.json({ success: true, data: { deliverableId: deliverable.id, updated: true } });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// Approve draft → resolved_and_closed (single action, two-step transition)
router.post('/recovery/:campaignId/approve', async (req: any, res: Response) => {
  try {
    const { campaignId } = req.params;
    const result = await RecoveryResolutionService.approveDraft(campaignId, getCtx(req));
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Regenerate draft (re-run the agent)
router.post('/recovery/:campaignId/regenerate', async (req: any, res: Response) => {
  try {
    const { campaignId } = req.params;
    const result = await RecoveryResolutionService.regenerate(campaignId, getCtx(req));
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// ─── Recovery Dual-Mode AI Surface (mirrors review pipeline) ──────────────

// Render prompt text for copy-paste bridge (external AI)
router.get('/recovery/:campaignId/prompt-text', async (req: any, res: Response) => {
  try {
    const { campaignId } = req.params;
    const result = await RecoveryResolutionService.renderPromptText(campaignId, getCtx(req));
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Import external AI result (copy-paste bridge)
const importResultSchema = z.object({
  raw_output: z.string().min(10, 'raw_output must be at least 10 characters'),
});

router.post('/recovery/:campaignId/import-result', async (req: any, res: Response) => {
  try {
    const parsed = importResultSchema.parse(req.body || {});
    const { campaignId } = req.params;
    const result = await RecoveryResolutionService.importExternalResult(
      campaignId,
      parsed.raw_output,
      getCtx(req),
    );
    res.json({ success: true, data: result });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// Direct execute via API (enqueue + run immediately)
router.post('/recovery/:campaignId/execute', async (req: any, res: Response) => {
  try {
    const { campaignId } = req.params;
    const result = await RecoveryResolutionService.executeDirect(campaignId, getCtx(req));
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Get delivery status for a recovery campaign (outreach log + deliverable)
router.get('/recovery/:campaignId/delivery-status', async (req: any, res: Response) => {
  try {
    const { campaignId } = req.params;

    // Find the most recent delivery-related outreach log entry
    const deliveryLog = await prisma.mkt_outreach_log.findFirst({
      where: {
        campaign_id: campaignId,
        notes: { contains: 'Recovery resolution delivery' },
      },
      orderBy: { created_at: 'desc' },
      select: {
        id: true,
        delivery_status: true,
        delivery_attempts: true,
        last_delivery_error: true,
        retry_after: true,
        created_at: true,
        notes: true,
      },
    });

    // Find the approved deliverable
    const deliverable = await prisma.mkt_deliverables_list.findFirst({
      where: {
        campaign_id: campaignId,
        deliverable_type: 'recovery_resolution',
        status: 'approved',
      },
      select: {
        id: true,
        delivery_status: true,
        delivered_at: true,
      },
    });

    res.json({
      success: true,
      data: {
        deliveryLog,
        deliverable,
      },
    });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Manually resend a failed delivery
router.post('/recovery/:campaignId/resend-delivery', async (req: any, res: Response) => {
  try {
    const { campaignId } = req.params;
    const result = await RecoveryResolutionService.resendDelivery(campaignId, getCtx(req));
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// ─── Multi-Channel Cascade (Review Campaigns) ─────────────────────────────
// Operator opts-in a review campaign to the email → SMS → DM cascade.

// Enable cascade for a campaign (with optional custom step config)
const cascadeEnableSchema = z.object({
  cascade_config: z.any().optional(),
});

router.post('/:campaignId/cascade/enable', async (req: any, res: Response) => {
  try {
    const parsed = cascadeEnableSchema.parse(req.body || {});
    const { campaignId } = req.params;
    const result = await ReviewCascadeService.enableCascade(
      campaignId,
      parsed.cascade_config,
      getCtx(req),
    );
    res.json({ success: true, data: result });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// Disable cascade for a campaign
router.post('/:campaignId/cascade/disable', async (req: any, res: Response) => {
  try {
    const { campaignId } = req.params;
    const result = await ReviewCascadeService.disableCascade(campaignId, getCtx(req));
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Get cascade status for a campaign
router.get('/:campaignId/cascade/status', async (req: any, res: Response) => {
  try {
    const { campaignId } = req.params;
    const result = await ReviewCascadeService.getCascadeStatus(campaignId, getCtx(req));
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// ====================
// CAMPAIGN TRIAGE ROUTES (Sprint 3 — Triage Engine)
// ====================
// These use /:campaignId/triage/* (multi-segment) so they are NOT shadowed
// by router.get('/:id', ...) above — Express only matches /:id against a
// single path segment. Safe to declare at the end.

// Evaluate the triage cascade for a campaign. Upserts the triage result row
// but does NOT mutate the campaign — accept/override is a separate step.
router.post('/:campaignId/triage/evaluate', async (req: any, res: Response) => {
  try {
    const parsed = triageEvaluateSchema.parse(req.body ?? {});
    const result = await CampaignTriageService.evaluateTriageForCampaign({
      campaignId: req.params.campaignId,
      bbb: parsed.bbb ? {
        bbbGrade: parsed.bbb.bbb_grade,
        unansweredBbbComplaints: parsed.bbb.unanswered_bbb_complaints,
      } : undefined,
      operatorAddedSignals: parsed.operator_added_signals,
      operatorRemovedSignals: parsed.operator_removed_signals,
    }, getCtx(req));
    res.json({ success: true, data: result });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// Read the latest stored triage result for a campaign.
// businessScopeOnly: triage is a per-business funnel — category/city/
// intelligence-scope campaigns have no triage row, so they 404 here without
// touching the triage table (mirrors the evaluate/accept/override guard).
router.get('/:campaignId/triage', async (req: any, res: Response) => {
  try {
    const result = await CampaignTriageService.getTriageResult(req.params.campaignId, getCtx(req), { businessScopeOnly: true });
    if (!result) {
      return res.status(404).json({ success: false, error: 'No triage result found — call /triage/evaluate first' });
    }
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Accept the recommended playbook. Re-categorizes the campaign + applies FITD fee.
router.post('/:campaignId/triage/accept', async (req: any, res: Response) => {
  try {
    const result = await CampaignTriageService.acceptTriage({
      campaignId: req.params.campaignId,
    }, getCtx(req));
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// Override the recommendation with a different playbook.
router.post('/:campaignId/triage/override', async (req: any, res: Response) => {
  try {
    const parsed = triageOverrideSchema.parse(req.body);
    const result = await CampaignTriageService.overrideTriage({
      campaignId: req.params.campaignId,
      playbookCode: parsed.playbook_code,
      reason: parsed.reason,
    }, getCtx(req));
    res.json({ success: true, data: result });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// ====================
// MULTI-ARCHETYPE SIBLING + CYCLING ROUTES
// ====================
// These use /:campaignId/{siblings,cycle,triage/alternatives} (multi-segment)
// so they are NOT shadowed by router.get('/:id', ...) below.

// GET /:campaignId/triage/alternatives — list all matching playbooks for sibling creation
router.get('/:campaignId/triage/alternatives', async (req: any, res: Response) => {
  try {
    const result = await CampaignTriageService.evaluateAllForCampaign({
      campaignId: req.params.campaignId,
    }, getCtx(req));
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// POST /:campaignId/siblings — create a sibling campaign from a chosen archetype
router.post('/:campaignId/siblings', async (req: any, res: Response) => {
  try {
    const parsed = createSiblingSchema.parse(req.body ?? {});
    const sibling = await BusinessProspectService.getInstance().createSiblingCampaign({
      sourceCampaignId: req.params.campaignId,
      archetype: parsed.archetype,
      playbookCode: parsed.playbook_code,
      campaignCategory: parsed.campaign_category,
      repairTrack: parsed.repair_track,
      repairIssueType: parsed.repair_issue_type,
      assignedTo: parsed.assigned_to,
      notes: parsed.notes,
    }, getCtx(req));
    // If the prospect family already has a primary-linked seed, attach the
    // new sibling to it with link_role='sibling' — Linked Campaigns shows
    // the whole family, not just the seed owner. Non-fatal.
    const prospectId = (sibling as any).business_prospect_id;
    if (prospectId) {
      try {
        const { default: DirectorySeedCampaignLinkService } = await import('../services/DirectorySeedCampaignLinkService.js');
        await DirectorySeedCampaignLinkService.ensureSeedLinksForProspect(prospectId, {
          actorType: 'user',
          actorId: (req as any).user?.userId || (req as any).user?.id,
          ip: req.ip,
          userAgent: req.get('User-Agent'),
        });
      } catch (err) {
        logger.warn('ensureSeedLinksForProspect failed on sibling creation (non-fatal)', getCtx(req), {
          prospectId,
          error: (err as Error).message,
        });
      }
    }
    res.status(201).json({ success: true, data: sibling });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// GET /:campaignId/siblings — list sibling campaigns for this prospect
router.get('/:campaignId/siblings', async (req: any, res: Response) => {
  try {
    const campaign = await MarketingCampaignService.getCampaign(req.params.campaignId, getCtx(req));
    if (!campaign) {
      return res.status(404).json({ success: false, error: 'Campaign not found' });
    }
    const prospectId = (campaign as any).business_prospect_id;
    if (!prospectId) {
      return res.json({ success: true, data: [] });
    }
    const siblings = await BusinessProspectService.getInstance().listSiblings(prospectId, getCtx(req));
    res.json({ success: true, data: siblings });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// POST /:campaignId/cycle — cycle to next engagement (sequential)
router.post('/:campaignId/cycle', async (req: any, res: Response) => {
  try {
    const parsed = cycleEngagementSchema.parse(req.body ?? {});
    const updated = await BusinessProspectService.getInstance().cycleToNextEngagement({
      campaignId: req.params.campaignId,
      resetToStage: parsed.reset_to_stage,
      notes: parsed.notes,
      changedBy: (req as any).user?.id,
    }, getCtx(req));
    res.json({ success: true, data: updated });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// ====================
// PAYMENT LINK PANEL (§8.1) + SEND CLAIM INVITE (§8.2)
// ====================

const payLinkCreateSchema = z.object({
  token_type: z.enum(['deliverable', 'demo_storefront']).default('deliverable'),
  deliverable_id: z.string().optional(),
  expires_in_days: z.number().int().min(1).max(365).default(30),
});

/**
 * GET /campaigns/:id/pay-links
 *
 * Returns all preview tokens for the campaign with status fields + resolved
 * pay URLs. Powers the Payment Link panel (§8.1).
 */
router.get('/campaigns/:id/pay-links', async (req: any, res: Response) => {
  try {
    const { id } = req.params;

    const campaign = await prisma.mkt_campaigns_list.findUnique({
      where: { id },
      select: { id: true, business_name: true, package_price_cents: true },
    });
    if (!campaign) {
      return res.status(404).json({ success: false, error: 'not_found', message: 'Campaign not found' });
    }

    const tokens = await prisma.mkt_deliverable_preview_tokens.findMany({
      where: { campaign_id: id },
      orderBy: { created_at: 'desc' },
    });

    const baseUrl = unifiedConfig.frontendUrl || unifiedConfig.webUrl;
    const data = tokens.map((t: any) => {
      const now = new Date();
      const isExpired = t.expires_at && t.expires_at < now;
      const isPaid = !!t.paid_at;
      const isConverted = !!t.converted_at;
      // Lifecycle status: created → viewed → paid (or expired/converted)
      let lifecycleStatus: 'created' | 'viewed' | 'paid' | 'expired' | 'converted' = 'created';
      if (isPaid) lifecycleStatus = 'paid';
      else if (isConverted) lifecycleStatus = 'converted';
      else if (isExpired) lifecycleStatus = 'expired';
      else if (t.viewed_at) lifecycleStatus = 'viewed';

      return {
        id: t.id,
        token: t.token,
        tokenType: t.token_type,
        deliverableId: t.deliverable_id || null,
        payUrl: `${baseUrl}/marketing/pay?ptoken=${t.token}`,
        qrPayload: `${baseUrl}/marketing/pay?ptoken=${t.token}`,
        shortCode: t.short_code || null,
        shortUrl: t.short_code ? `${baseUrl}/g/${t.short_code}` : null,
        lifecycleStatus,
        viewedAt: t.viewed_at || null,
        paidAt: t.paid_at || null,
        convertedAt: t.converted_at || null,
        expiresAt: t.expires_at,
        createdAt: t.created_at,
        isExpired: !!isExpired,
        isPaid,
        // Gallery metadata (diagnostic_gallery tokens) — powers the admin
        // Gallery Links list (archetype badge, title, CTA).
        galleryTitle: t.gallery_title || null,
        gallerySubtitle: t.gallery_subtitle || null,
        galleryArchetype: t.gallery_archetype || null,
        frictionSummary: t.friction_summary || null,
        ctaLabel: t.cta_label || null,
        ctaAmountCents: t.cta_amount_cents ?? null,
      };
    });

    return res.json({
      success: true,
      campaign: {
        id: campaign.id,
        businessName: campaign.business_name,
        packagePriceCents: campaign.package_price_cents,
        hasPrice: campaign.package_price_cents != null && campaign.package_price_cents > 0,
      },
      tokens: data,
    });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

/**
 * POST /campaigns/:id/pay-links
 *
 * Mint/regenerate a preview token. Returns the new URL + QR payload.
 * Per §8.1: supersedes expired tokens (marks them converted) so only one
 * active token per type remains.
 */
router.post('/campaigns/:id/pay-links', async (req: any, res: Response) => {
  try {
    const parsed = payLinkCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: 'validation_error', details: parsed.error.issues });
    }
    const { id } = req.params;
    const { token_type, deliverable_id, expires_in_days } = parsed.data;

    const campaign = await prisma.mkt_campaigns_list.findUnique({
      where: { id },
      select: { id: true, package_price_cents: true },
    });
    if (!campaign) {
      return res.status(404).json({ success: false, error: 'not_found', message: 'Campaign not found' });
    }

    // Price guard (§8.1): warn but still allow minting (operator may have a
    // custom-priced follow-on). The frontend panel hides the link when unset.
    // Supersede prior unconverted tokens of the same type for this campaign
    // so only one active token per type remains.
    await prisma.mkt_deliverable_preview_tokens.updateMany({
      where: {
        campaign_id: id,
        token_type: token_type,
        converted_at: null,
        paid_at: null,
      },
      data: { converted_at: new Date() },
    });

    const token = await MarketingDeliverableService.generateCampaignToken(
      id,
      token_type,
      deliverable_id,
      expires_in_days,
      getCtx(req),
    );

    const baseUrl = unifiedConfig.frontendUrl || unifiedConfig.webUrl;
    const payUrl = `${baseUrl}/marketing/pay?ptoken=${token.token}`;

    return res.status(201).json({
      success: true,
      token: {
        id: token.id,
        token: token.token,
        tokenType: token.token_type,
        deliverableId: token.deliverable_id || null,
        payUrl,
        qrPayload: payUrl,
        expiresAt: token.expires_at,
        createdAt: token.created_at,
      },
      priceWarning: campaign.package_price_cents == null || campaign.package_price_cents <= 0,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// ====================
// DIAGNOSTIC GALLERY TOKEN (§12 Sprint 2)
// ====================

const galleryTokenCreateSchema = z.object({
  gallery_title: z.string().max(255).optional(),
  gallery_subtitle: z.string().optional(),
  friction_summary: z.any().optional(),
  cta_label: z.string().max(255).optional(),
  cta_amount_cents: z.number().int().min(0).optional(),
  expires_in_days: z.number().int().min(1).max(365).default(7),
});

function galleryEligibilityMessage(eligibility: GalleryEligibility): string {
  switch (eligibility.reason) {
    case 'invalid_stage':
      return `Gallery tokens can only be generated for campaigns at the preview_built or shown stage (current: ${eligibility.stage}).`;
    case 'no_screenshots':
      return 'Upload at least one screenshot before generating a gallery token.';
    default:
      return 'Could not resolve campaign archetype. Ensure a business_analysis audit exists or triage is accepted.';
  }
}

/**
 * GET /campaigns/:id/gallery-eligibility
 *
 * Pre-flight for the Diagnostic Gallery tab: resolves whether this campaign can
 * mint a gallery token, and if not, why (invalid_stage | no_screenshots |
 * no_business_analysis_audit | archetype_unresolved) plus the next action.
 * Lets the UI warn and disable Generate instead of surfacing a 400 on click.
 */
router.get('/campaigns/:id/gallery-eligibility', async (req: any, res: Response) => {
  try {
    const eligibility = await GalleryEligibilityService.resolveEligibility(req.params.id, getCtx(req));
    res.json({ success: true, data: eligibility });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

/**
 * POST /campaigns/:id/gallery-token
 *
 * Mint a diagnostic gallery token for a campaign at the preview_built or
 * shown stage. The token doubles as the pay token (Option A in spec §4.4) —
 * the pay endpoint resolves the campaign from the token regardless of type.
 *
 * Stage gate: only preview_built + shown can generate gallery tokens.
 * Screenshot gate: campaign must have at least 1 file with file_type='screenshot'.
 * Archetype: resolved via resolveCampaignArchetype (honors operator-accepted
 * triage). For A2, the theme is re-extracted via selectArchetype so the
 * gallery title can include it. Defaults are archetype-aware (§5).
 *
 * Supersedes prior unconverted diagnostic_gallery tokens for this campaign
 * (marks them converted_at = now()) so only one active gallery token remains.
 */
router.post('/campaigns/:id/gallery-token', async (req: any, res: Response) => {
  try {
    const parsed = galleryTokenCreateSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: 'validation_error', details: parsed.error.issues });
    }
    const { id } = req.params;
    const ctx = getCtx(req);

    // 1. Load campaign (pricing + response payload)
    const campaign = await prisma.mkt_campaigns_list.findUnique({
      where: { id },
      select: { id: true, package_price_cents: true },
    });
    if (!campaign) {
      return res.status(404).json({ success: false, error: 'not_found', message: 'Campaign not found' });
    }

    // 2. Stage + screenshot + archetype gates. The eligibility service returns a
    // machine-readable reason + action so callers render the next step instead
    // of string-matching the message.
    const eligibility = await GalleryEligibilityService.resolveEligibility(id, ctx);
    if (!eligibility.eligible) {
      const errorCode =
        eligibility.reason === 'invalid_stage'
          ? 'invalid_stage'
          : eligibility.reason === 'no_screenshots'
          ? 'no_screenshots'
          : 'archetype_unresolved';
      return res.status(400).json({
        success: false,
        error: errorCode,
        reason: eligibility.reason,
        action: eligibility.action,
        eligibility,
        message: galleryEligibilityMessage(eligibility),
      });
    }
    const archetype = eligibility.archetype as string;

    // For A2, re-run selectArchetype to get the theme (HeaderService pattern).
    // resolveCampaignArchetype does not return the theme field.
    const theme = await resolveGalleryTheme(id, archetype as ArchetypeCode, ctx);

    // 4. Build archetype-aware defaults
    const defaults = resolveGalleryArchetypeDefaults(archetype as any, theme);

    // 5. Merge operator overrides (if any) with defaults
    const galleryMeta = {
      galleryTitle: parsed.data.gallery_title ?? defaults.galleryTitle,
      gallerySubtitle: parsed.data.gallery_subtitle ?? defaults.gallerySubtitle,
      frictionSummary: parsed.data.friction_summary ?? defaults.frictionSummary,
      ctaLabel: parsed.data.cta_label ?? defaults.ctaLabel,
      ctaAmountCents: parsed.data.cta_amount_cents ?? campaign.package_price_cents ?? undefined,
      galleryArchetype: archetype,
    };

    // 6. Supersede prior unconverted diagnostic_gallery tokens
    await prisma.mkt_deliverable_preview_tokens.updateMany({
      where: {
        campaign_id: id,
        token_type: 'diagnostic_gallery',
        converted_at: null,
        paid_at: null,
      },
      data: { converted_at: new Date() },
    });

    // 7. Mint the new token
    const token = await MarketingDeliverableService.generateCampaignToken(
      id,
      'diagnostic_gallery',
      undefined,
      parsed.data.expires_in_days,
      ctx,
      galleryMeta,
    );

    const baseUrl = unifiedConfig.frontendUrl || unifiedConfig.webUrl;
    const galleryUrl = `${baseUrl}/preview/${token.token}`;
    const shortCode = token.short_code as string | null;
    const shortUrl = shortCode ? `${baseUrl}/g/${shortCode}` : null;

    logger.info('Gallery token generated', ctx, {
      campaignId: id,
      archetype,
      screenshotCount: eligibility.screenshotCount,
      expiresAt: token.expires_at,
      shortCode,
    });

    return res.status(201).json({
      success: true,
      token: {
        id: token.id,
        token: token.token,
        tokenType: token.token_type,
        galleryUrl,
        shortUrl,
        shortCode,
        expiresAt: token.expires_at,
        createdAt: token.created_at,
        archetype,
        galleryTitle: galleryMeta.galleryTitle,
        gallerySubtitle: galleryMeta.gallerySubtitle,
        ctaLabel: galleryMeta.ctaLabel,
        ctaAmountCents: galleryMeta.ctaAmountCents ?? null,
        screenshotCount: eligibility.screenshotCount,
      },
      priceWarning: campaign.package_price_cents == null || campaign.package_price_cents <= 0,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// ====================
// MULTI-DIAGNOSTIC GALLERY TOKEN (Sprint 2 — Multi-Archetype)
// ====================

const multiGalleryTokenSchema = z.object({
  expires_in_days: z.number().int().min(1).max(365).default(7),
});

/**
 * POST /prospects/:prospectId/multi-gallery-token
 *
 * Issue a multi-diagnostic gallery token for a business prospect. The token
 * references the primary sibling campaign and stores the prospect ID +
 * sibling campaign IDs in the metadata JSONB column.
 *
 * Gates:
 * - At least 1 sibling must be at preview_built/shown stage
 * - At least 1 sibling must have diagnostic screenshots
 *
 * The public API (GET /api/public/gallery/multi/:token) assembles the full
 * multi-gallery data from all eligible siblings at view time.
 */
router.post('/prospects/:prospectId/multi-gallery-token', async (req: any, res: Response) => {
  try {
    const { prospectId } = req.params;
    const parsed = multiGalleryTokenSchema.parse(req.body ?? {});
    const ctx = getCtx(req);

    // 1. Check eligibility — at least 1 sibling at preview_built/shown with screenshots
    const eligibility = await GalleryMultiService.getInstance().checkEligibility(prospectId, ctx);
    if (!eligibility.eligible) {
      return res.status(400).json({
        success: false,
        error: 'no_eligible_siblings',
        message: `No siblings at preview_built/shown stage with diagnostic screenshots. Total siblings: ${eligibility.siblingCount}, eligible: ${eligibility.eligibleCount}`,
      });
    }

    // 2. Load the primary sibling campaign (token references it)
    const { BusinessProspectService } = await import('../services/BusinessProspectService.js');
    const primarySibling = await BusinessProspectService.getInstance().getPrimarySibling(prospectId, ctx);
    if (!primarySibling) {
      return res.status(404).json({ success: false, error: 'prospect_not_found', message: 'No campaigns found for this prospect' });
    }

    // 3. Load all sibling campaign IDs for metadata
    const siblings = await BusinessProspectService.getInstance().listSiblings(prospectId, ctx);
    const siblingCampaignIds = siblings.map((s) => s.id);

    // 4. Supersede prior multi-gallery tokens for this prospect
    await prisma.mkt_deliverable_preview_tokens.updateMany({
      where: {
        token_type: 'multi_diagnostic_gallery',
        converted_at: null,
        expires_at: { gt: new Date() },
      } as any,
      data: { converted_at: new Date() },
    });

    // 5. Mint the multi-gallery token (references primary sibling campaign)
    const token = await MarketingDeliverableService.generateCampaignToken(
      primarySibling.id,
      'multi_diagnostic_gallery',
      undefined,
      parsed.expires_in_days,
      ctx,
    );

    // 6. Store metadata (prospect ID + sibling campaign IDs)
    await prisma.mkt_deliverable_preview_tokens.update({
      where: { id: token.id },
      data: {
        metadata: {
          business_prospect_id: prospectId,
          sibling_campaign_ids: siblingCampaignIds,
        } as any,
      } as any,
    });

    logger.info('Multi-gallery token issued', ctx, {
      prospectId,
      primaryCampaignId: primarySibling.id,
      siblingCount: siblingCampaignIds.length,
      tokenId: token.id,
    });

    const baseUrl = unifiedConfig.frontendUrl || unifiedConfig.webUrl;
    const multiGalleryUrl = `${baseUrl}/preview/${token.token}?prospect=true`;
    const shortCode = token.short_code as string | null;
    const shortUrl = shortCode ? `${baseUrl}/g/${shortCode}` : null;

    res.status(201).json({
      success: true,
      data: {
        ...token,
        galleryUrl: multiGalleryUrl,
        shortUrl,
        shortCode,
      },
    });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// ====================
// DIAGNOSTIC GALLERY — ADMIN ANALYTICS (§12 Sprint 4)
// ====================

/**
 * GET /campaigns/:id/gallery-analytics
 *
 * Per-campaign gallery analytics summary with per-token breakdown.
 * Admin auth required.
 */
router.get('/campaigns/:id/gallery-analytics', async (req: any, res: Response) => {
  try {
    const { id } = req.params;
    const ctx = getCtx(req);

    const campaign = await prisma.mkt_campaigns_list.findUnique({
      where: { id },
      select: { id: true, business_name: true, stage: true },
    });
    if (!campaign) {
      return res.status(404).json({ success: false, error: 'not_found', message: 'Campaign not found' });
    }

    const analytics = await galleryAnalyticsService.getCampaignAnalytics(id, ctx);
    return res.json({ success: true, data: { ...analytics, businessName: campaign.business_name, stage: campaign.stage } });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

/**
 * GET /gallery-analytics/dashboard
 *
 * Cross-campaign dashboard with byArchetype breakdown.
 * Admin auth required. Optional ?daysBack= query param (default 30).
 */
router.get('/gallery-analytics/dashboard', async (req: any, res: Response) => {
  try {
    const daysBack = parseInt(req.query.daysBack as string, 10);
    const validDaysBack = Number.isFinite(daysBack) && daysBack > 0 && daysBack <= 365 ? daysBack : 30;

    const dashboard = await galleryAnalyticsService.getDashboardAnalytics({ daysBack: validDaysBack }, getCtx(req));
    return res.json({ success: true, data: dashboard });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

/**
 * POST /campaigns/:id/send-claim-invite
 *
 * Operator "Send claim invite" action (§8.2). Triggers the Path B claim email
 * to campaign.email. Only allowed when the campaign is paid but unclaimed
 * (no customer_id). Returns 400 if already claimed or unpaid.
 */
router.post('/campaigns/:id/send-claim-invite', async (req: any, res: Response) => {
  try {
    const { id } = req.params;

    const campaign = await prisma.mkt_campaigns_list.findUnique({
      where: { id },
      select: { id: true, email: true, customer_id: true, date_paid: true, business_name: true },
    });
    if (!campaign) {
      return res.status(404).json({ success: false, error: 'not_found', message: 'Campaign not found' });
    }

    if (campaign.customer_id) {
      return res.status(400).json({
        success: false,
        error: 'already_claimed',
        message: 'This campaign is already linked to a customer account.',
      });
    }

    if (!campaign.date_paid) {
      return res.status(400).json({
        success: false,
        error: 'not_paid',
        message: 'Cannot send a claim invite for an unpaid campaign.',
      });
    }

    const email = (campaign.email || '').toLowerCase().trim();
    if (!email) {
      return res.status(400).json({
        success: false,
        error: 'no_email',
        message: 'This campaign has no email address on file.',
      });
    }

    // Issue a claim token (voids prior unclaimed tokens for this email) and
    // send the invite email. Uses the same Path B plumbing as the public
    // /claim/request endpoint so the operator-driven invite records path
    // 'operator_invite' in the audit log via claimAllEligible when the
    // customer eventually completes the claim.
    const issued = await MarketingCustomerService.issueClaimToken(email);
    if (!issued) {
      // No eligible campaigns — shouldn't happen since we checked above, but
      // guard against races.
      return res.status(409).json({
        success: false,
        error: 'no_eligible_campaigns',
        message: 'No unclaimed paid campaigns found for this email.',
      });
    }

    const emailResult = await MarketingReceiptEmailService.sendClaimInviteEmail(email, issued.token);

    // Audit the operator-initiated invite
    try {
      const { audit } = await import('../audit');
      await audit({
        tenantId: 'platform',
        actor: req.user?.id || 'unknown',
        actorType: 'system',
        action: 'create',
        payload: {
          entity_type: 'other',
          id: issued.token,
          campaign_id: id,
          action_description: 'operator_send_claim_invite',
          email,
          campaigns_linked: issued.campaignIds.length,
        },
      });
    } catch (e) {
      logger.error('[marketing-ops] send-claim-invite audit failed', getCtx(req), { error: (e as Error).message });
    }

    logger.info('[marketing-ops] Operator sent claim invite', getCtx(req), {
      campaignId: id,
      email,
      campaignIds: issued.campaignIds.length,
      emailSent: emailResult.sent,
    });

    return res.json({
      success: true,
      message: emailResult.sent
        ? `Claim invite sent to ${email}.`
        : `Claim link generated, but the email could not be sent (${emailResult.error || 'unknown error'}). Share the link manually.`,
      emailSent: emailResult.sent,
      campaignCount: issued.campaignIds.length,
    });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

const MAILER_QR_DESTINATIONS = ['auto', 'diagnostic_gallery', 'claim', 'portal', 'site', 'custom'] as const;

/**
 * POST /campaigns/:id/mailer/qr-target
 *
 * Resolve the QR landing URL for a mailer without generating the PDF.
 * Backs the composer's "Design QR" step — the styled QR is rendered
 * client-side, so the destination URL must be settled first. Resolving
 * mints/reuses the token just like generate() does, so the URL returned
 * here is the same one the PDF encodes.
 *
 * Body: { qrDestination?: 'auto'|'diagnostic_gallery'|'claim'|'portal'|'site'|'custom', customUrl? }
 */
router.post('/campaigns/:id/mailer/qr-target', async (req: any, res: Response) => {
  try {
    const { id } = req.params;
    const ctx = getCtx(req);
    const qrDestination = req.body?.qrDestination as string | undefined;
    const customUrl = req.body?.customUrl as string | undefined;
    const galleryTokenId = req.body?.galleryTokenId as string | undefined;
    if (qrDestination && !MAILER_QR_DESTINATIONS.includes(qrDestination as any)) {
      return res.status(400).json({ success: false, error: 'invalid_qr_destination' });
    }

    const target = await PostalMailerService.getInstance().resolveQrTarget(
      id,
      { destination: qrDestination as any, customUrl, galleryTokenId },
      ctx,
    );
    res.json({ success: true, data: target });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

/**
 * POST /campaigns/:id/mailer
 *
 * Generate a 4x6" triage-aware postcard PDF for a campaign.
 * Dual path (mirrors opener execute/import):
 *   - Path 1 (execute): no headline/body → platform AI generates copy.
 *   - Path 2 (import): body { headline, body } → uses operator-provided copy.
 * QR bundle options:
 *   - qrDestination: operator-picked landing (auto = stage-based precedence)
 *   - customUrl: required when qrDestination === 'custom'
 *   - qrDataUrl: styled QR PNG data URL from the QR designer — embedded
 *     verbatim instead of a classic B/W code (same contract as the seed
 *     QR-kit postcards).
 * If platform AI is unavailable, Path 1 returns 503 with code `ai_unavailable`.
 */
router.post('/campaigns/:id/mailer', async (req: any, res: Response) => {
  try {
    const { id } = req.params;
    const ctx = getCtx(req);
    const headline = req.body?.headline as string | undefined;
    const body = req.body?.body as string | undefined;
    const importCopy = headline && body ? { headline, body } : undefined;
    const qrDestination = req.body?.qrDestination as string | undefined;
    const customUrl = req.body?.customUrl as string | undefined;
    if (qrDestination && !MAILER_QR_DESTINATIONS.includes(qrDestination as any)) {
      return res.status(400).json({ success: false, error: 'invalid_qr_destination' });
    }
    const qrDataUrl = typeof req.body?.qrDataUrl === 'string' ? req.body.qrDataUrl : undefined;
    if (qrDataUrl && (!qrDataUrl.startsWith('data:image/png;base64,') || qrDataUrl.length > 8_000_000)) {
      return res.status(400).json({ success: false, error: 'invalid_qr_data_url' });
    }

    const galleryTokenId = req.body?.galleryTokenId as string | undefined;
    const operatorName =
      typeof req.body?.operatorName === 'string' ? req.body.operatorName.trim().slice(0, 120) : undefined;
    const payload = await PostalMailerService.getInstance().generate(
      id,
      ctx,
      importCopy,
      { destination: qrDestination as any, customUrl, galleryTokenId },
      qrDataUrl,
      operatorName || undefined,
    );
    const { pdfBuffer, filename } = await generatePostcardPdf(payload);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    res.setHeader('Content-Length', pdfBuffer.length);
    res.send(pdfBuffer);
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

/**
 * GET /campaigns/:id/offer-ladder
 *
 * Resolve the prospect's standing on the offer ladder (claim → website →
 * most painful → growth), evidence, effective priority, and recommended offer.
 */
router.get('/campaigns/:id/offer-ladder', async (req: any, res: Response) => {
  try {
    const data = await resolveOfferLadder(req.params.id);
    res.json({ success: true, data });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

const offerLadderUpdateSchema = z.object({
  priority: z.array(z.string().min(1)).optional(),
  excluded: z.array(z.string().min(1)).optional(),
  reset: z.boolean().optional(),
});

/**
 * PUT /campaigns/:id/offer-ladder
 *
 * Save operator priority / exclusions for the postcard + packet offer
 * resolver. Only currently eligible offers can be prioritized; excluded
 * offers stay out of effectivePriority. `reset: true` clears the preference.
 */
router.put('/campaigns/:id/offer-ladder', async (req: any, res: Response) => {
  try {
    const parsed = offerLadderUpdateSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: 'invalid_payload', details: parsed.error.flatten() });
    }
    const current = await resolveOfferLadder(req.params.id);
    const knownIds = new Set(current.offers.map((o) => o.id));
    const eligibleIds = new Set(current.offers.filter((o) => o.eligible).map((o) => o.id));
    const { priority, excluded, reset } = parsed.data;
    for (const id of priority ?? []) {
      if (!knownIds.has(id)) {
        return res.status(400).json({ success: false, error: `unknown_offer:${id}` });
      }
      if (!eligibleIds.has(id)) {
        return res.status(400).json({ success: false, error: `ineligible_offer:${id}` });
      }
    }
    for (const id of excluded ?? []) {
      if (!knownIds.has(id)) {
        return res.status(400).json({ success: false, error: `unknown_offer:${id}` });
      }
    }
    const nextExcluded = excluded ?? current.excluded;
    const nextPriority = (priority ?? current.savedPriority ?? []).filter(
      (id) => eligibleIds.has(id) && !nextExcluded.includes(id),
    );
    const ctx = getCtx(req);
    const pref = reset
      ? null
      : {
          priority: nextPriority,
          excluded: nextExcluded,
          updated_by: (ctx as any)?.userId ?? null,
          updated_at: new Date().toISOString(),
        };
    await prisma.mkt_campaigns_list.update({
      where: { id: req.params.id },
      data: { offer_ladder: pref as any },
    });
    const ladder = await resolveOfferLadder(req.params.id);
    res.json({ success: true, data: ladder });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

/**
 * POST /campaigns/:id/packet/preview
 *
 * Sections-only read for the composer's "what's inside" line — the demand
 * rollup + brief summary + offer ladder the packet would carry, without
 * resolving the QR (no token mint) or calling the model.
 */
router.post('/campaigns/:id/packet/preview', async (req: any, res: Response) => {
  try {
    const data = await PostalPacketService.getInstance().preview(req.params.id);
    res.json({ success: true, data });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

/**
 * POST /campaigns/:id/packet
 *
 * Generate the letter-size merchant packet PDF — the postcard's cover copy
 * and QR bundle plus two structured sections: a Search-Console demand
 * report (what customers searched) and the engagement-brief findings +
 * capability-fits report. Same body contract as /mailer; the mailer gate
 * (business scope, seek/seed/preview_built, mailing address) applies.
 */
router.post('/campaigns/:id/packet', async (req: any, res: Response) => {
  try {
    const { id } = req.params;
    const ctx = getCtx(req);
    const headline = req.body?.headline as string | undefined;
    const body = req.body?.body as string | undefined;
    const importCopy = headline && body ? { headline, body } : undefined;
    const qrDestination = req.body?.qrDestination as string | undefined;
    const customUrl = req.body?.customUrl as string | undefined;
    if (qrDestination && !MAILER_QR_DESTINATIONS.includes(qrDestination as any)) {
      return res.status(400).json({ success: false, error: 'invalid_qr_destination' });
    }
    const qrDataUrl = typeof req.body?.qrDataUrl === 'string' ? req.body.qrDataUrl : undefined;
    if (qrDataUrl && (!qrDataUrl.startsWith('data:image/png;base64,') || qrDataUrl.length > 8_000_000)) {
      return res.status(400).json({ success: false, error: 'invalid_qr_data_url' });
    }

    const galleryTokenId = req.body?.galleryTokenId as string | undefined;
    const operatorName =
      typeof req.body?.operatorName === 'string' ? req.body.operatorName.trim().slice(0, 120) : undefined;
    const payload = await PostalPacketService.getInstance().generate(
      id,
      ctx,
      importCopy,
      { destination: qrDestination as any, customUrl, galleryTokenId },
      qrDataUrl,
      operatorName || undefined,
    );
    const { pdfBuffer, filename } = await generatePacketPdf(payload);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    res.setHeader('Content-Length', pdfBuffer.length);
    res.send(pdfBuffer);
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

/**
 * GET /campaigns/:id/seed-artifacts
 *
 * Awareness read for the Outreach Kit tab: resolves the seed linked to this
 * campaign (directory_seed_campaign_links) and reports which seed-side
 * artifacts exist — the claim-invite QR kit (mail/walkin/social/email
 * variants, gated on an active claim token) and the report-delivery QR kit
 * (5 channels, gated on a published report). Null when no seed is linked.
 */
router.get('/campaigns/:id/seed-artifacts', async (req: any, res: Response) => {
  try {
    const data = await getCampaignSeedArtifacts(req.params.id);
    res.json({ success: true, data });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// ─── Customer Alerts (§8.3) ──────────────────────────────────────────────
// Operator composer for targeted / broadcast / campaign-scoped alerts to
// marketing customers. Alerts are stored as crm_alerts with tenant_id =
// PLATFORM_SCOPE; the customer-side reader (marketing-customer.ts /alerts)
// filters by metadata.customer_id / metadata.campaign_id at read time.

const alertCreateSchema = z.object({
  type: z.enum(['mkt_direct', 'mkt_broadcast', 'mkt_campaign']),
  alertType: z.string().default('info'),
  title: z.string().min(1).max(255),
  body: z.string().optional(),
  icon: z.string().max(10).optional(),
  customerId: z.string().optional(),
  campaignId: z.string().optional(),
  ctaLabel: z.string().optional(),
  ctaHref: z.string().optional(),
});

/**
 * GET /api/admin/marketing-ops/alerts/customers
 * List marketing customers (customers with ≥1 claimed campaign) for the
 * recipient picker. Returns id, email, name, customer_number, claimed
 * campaign count, last campaign business name.
 */
router.get('/alerts/customers', async (req: any, res: Response) => {
  try {
    const search = (req.query.search as string) || '';
    // Customers with at least one claimed campaign (customer_id IS NOT NULL)
    const customers = await prisma.customers.findMany({
      where: search
        ? {
            OR: [
              { email: { contains: search, mode: 'insensitive' } },
              { first_name: { contains: search, mode: 'insensitive' } },
              { last_name: { contains: search, mode: 'insensitive' } },
              { customer_number: { contains: search, mode: 'insensitive' } },
            ],
          }
        : undefined,
      select: {
        id: true,
        email: true,
        first_name: true,
        last_name: true,
        customer_number: true,
        mkt_campaigns_list: {
          where: { customer_id: { not: null } },
          select: { id: true, business_name: true, stage: true },
        },
      },
      take: 500,
      orderBy: { created_at: 'desc' },
    });

    // Filter to only customers with claimed campaigns (platform context)
    const marketingCustomers = customers
      .filter((c) => c.mkt_campaigns_list.length > 0)
      .map((c) => {
        const campaigns = c.mkt_campaigns_list;
        const lastCampaign = campaigns[0];
        return {
          id: c.id,
          email: c.email,
          name: [c.first_name, c.last_name].filter(Boolean).join(' ') || c.email,
          customerNumber: c.customer_number,
          campaignCount: campaigns.length,
          lastBusinessName: lastCampaign?.business_name || null,
        };
      });

    res.json({ success: true, data: marketingCustomers });
  } catch (error: any) {
    logger.error('[marketing-ops] GET /alerts/customers error', getCtx(req), { error: error.message });
    res.status(500).json({ success: false, error: 'Failed to load marketing customers' });
  }
});

/**
 * GET /api/admin/marketing-ops/alerts/recipient-count
 * Pre-send recipient estimate for the confirmation dialog.
 * Query params: type=mkt_broadcast | mkt_campaign (with campaignId)
 */
router.get('/alerts/recipient-count', async (req: any, res: Response) => {
  try {
    const type = (req.query.type as string) || 'mkt_broadcast';
    const campaignId = req.query.campaignId as string | undefined;

    if (type === 'mkt_direct') {
      // Single customer — count is 1 if customer has platform context
      const customerId = req.query.customerId as string;
      if (!customerId) return res.json({ success: true, data: { count: 0 } });
      const campaigns = await prisma.mkt_campaigns_list.count({
        where: { customer_id: customerId },
      });
      return res.json({ success: true, data: { count: campaigns > 0 ? 1 : 0 } });
    }

    if (type === 'mkt_campaign' && campaignId) {
      // Count customers who have claimed this specific campaign
      const campaign = await prisma.mkt_campaigns_list.findUnique({
        where: { id: campaignId },
        select: { customer_id: true },
      });
      if (!campaign?.customer_id) {
        return res.json({ success: true, data: { count: 0 } });
      }
      return res.json({ success: true, data: { count: 1 } });
    }

    // Broadcast: all customers with ≥1 claimed campaign
    const count = await prisma.mkt_campaigns_list.groupBy({
      by: ['customer_id'],
      where: { customer_id: { not: null } },
      _count: { id: true },
    });
    res.json({ success: true, data: { count: count.length } });
  } catch (error: any) {
    logger.error('[marketing-ops] GET /alerts/recipient-count error', getCtx(req), { error: error.message });
    res.status(500).json({ success: false, error: 'Failed to count recipients' });
  }
});

/**
 * POST /api/admin/marketing-ops/alerts
 * Create a targeted / broadcast / campaign-scoped alert for marketing customers.
 *
 * - mkt_direct: requires customerId (a platform-context customer)
 * - mkt_campaign: requires campaignId (campaign with a claimed customer)
 * - mkt_broadcast: no target — all platform-context customers see it
 *
 * Alerts are informational only — no payment demands or card-link phishing (§9).
 */
router.post('/alerts', async (req: any, res: Response) => {
  try {
    const parsed = alertCreateSchema.parse(req.body);
    const actorId = req.user?.userId || req.user?.user_id || 'unknown';

    // Validate target per type
    if (parsed.type === 'mkt_direct') {
      if (!parsed.customerId) {
        return res.status(400).json({ success: false, error: 'invalid_input', message: 'customerId is required for mkt_direct' });
      }
      const hasCampaigns = await prisma.mkt_campaigns_list.count({
        where: { customer_id: parsed.customerId },
      });
      if (hasCampaigns === 0) {
        return res.status(400).json({ success: false, error: 'no_platform_context', message: 'Customer has no claimed marketing campaigns' });
      }
    } else if (parsed.type === 'mkt_campaign') {
      if (!parsed.campaignId) {
        return res.status(400).json({ success: false, error: 'invalid_input', message: 'campaignId is required for mkt_campaign' });
      }
      const campaign = await prisma.mkt_campaigns_list.findUnique({
        where: { id: parsed.campaignId },
        select: { customer_id: true },
      });
      if (!campaign) {
        return res.status(404).json({ success: false, error: 'not_found', message: 'Campaign not found' });
      }
      if (!campaign.customer_id) {
        return res.status(400).json({ success: false, error: 'not_claimed', message: 'Campaign has no claimed customer' });
      }
    }

    // Build metadata for read-time targeting (§7.9)
    const metadata: Record<string, any> = {};
    if (parsed.type === 'mkt_direct' && parsed.customerId) {
      metadata.customer_id = parsed.customerId;
    }
    if (parsed.type === 'mkt_campaign' && parsed.campaignId) {
      metadata.campaign_id = parsed.campaignId;
    }
    if (parsed.ctaLabel) {
      metadata.cta_label = parsed.ctaLabel;
      metadata.cta_href = parsed.ctaHref || undefined;
    }

    const alert = await prisma.crm_alerts.create({
      data: {
        tenant_id: PLATFORM_SCOPE,
        type: parsed.alertType,
        title: parsed.title,
        body: parsed.body || null,
        icon: parsed.icon || null,
        metadata,
      },
    });

    // Audit
    const { audit } = await import('../audit');
    await audit({
      tenantId: PLATFORM_SCOPE,
      actor: actorId,
      actorType: 'user',
      action: 'create',
      payload: {
        entity_type: 'mkt_customer_alert',
        id: alert.id,
        alert_type: parsed.type,
        title: parsed.title,
        customer_id: parsed.customerId,
        campaign_id: parsed.campaignId,
      },
    });

    res.json({ success: true, data: { id: alert.id, createdAt: alert.created_at } });
  } catch (error: any) {
    if (error.name === 'ZodError') {
      return res.status(400).json({ success: false, error: 'invalid_input', message: error.message });
    }
    logger.error('[marketing-ops] POST /alerts error', getCtx(req), { error: error.message });
    res.status(500).json({ success: false, error: 'Failed to create alert' });
  }
});

/**
 * GET /api/admin/marketing-ops/alerts
 * List sent platform-scope alerts with recipient/read/dismissed counts.
 */
router.get('/alerts', async (req: any, res: Response) => {
  try {
    const page = parseInt(req.query.page as string) || 1;
    const limit = 20;
    const offset = (page - 1) * limit;

    const [alerts, total] = await Promise.all([
      prisma.crm_alerts.findMany({
        where: { tenant_id: PLATFORM_SCOPE },
        orderBy: { created_at: 'desc' },
        take: limit,
        skip: offset,
        include: {
          crm_customer_alert_states: true,
        },
      }),
      prisma.crm_alerts.count({ where: { tenant_id: PLATFORM_SCOPE } }),
    ]);

    // Compute recipient/read/dismissed counts per alert
    const result = alerts.map((alert) => {
      const meta = alert.metadata as any;
      const targetType = !meta || Object.keys(meta).length === 0
        ? 'mkt_broadcast'
        : meta.customer_id
          ? 'mkt_direct'
          : meta.campaign_id
            ? 'mkt_campaign'
            : 'mkt_broadcast';

      const states = alert.crm_customer_alert_states || [];
      const readCount = states.filter((s) => s.read_at).length;
      const dismissedCount = states.filter((s) => s.dismissed_at).length;

      return {
        id: alert.id,
        type: alert.type,
        title: alert.title,
        body: alert.body,
        icon: alert.icon,
        targetType,
        customerId: meta?.customer_id || null,
        campaignId: meta?.campaign_id || null,
        createdAt: alert.created_at,
        readCount,
        dismissedCount,
        recipientCount: states.length,
      };
    });

    res.json({ success: true, data: result, total, page, totalPages: Math.ceil(total / limit) });
  } catch (error: any) {
    logger.error('[marketing-ops] GET /alerts error', getCtx(req), { error: error.message });
    res.status(500).json({ success: false, error: 'Failed to load alerts' });
  }
});

// ====================
// INTELLIGENCE PROFILES (Sprint 1 — Seek Intelligence Scope)
// ====================

const intelligenceProfileCreateSchema = z.object({
  id: z.string().max(64).optional(),
  categoryKey: z.string().min(1).max(100),
  categoryName: z.string().min(1).max(100),
  configurationJson: z.record(z.string(), z.any()),
  status: z.enum(['draft', 'active', 'retired']).optional(),
  intelligenceFocus: z.enum(['emerging', 'competitive', 'gold_standards', 'bronze_standards']).default('emerging'),
  referenceCity: z.string().max(100).nullable().optional(),
  referenceState: z.string().max(50).nullable().optional(),
  referencePlatform: z.string().max(20).nullable().optional(),
});

const intelligenceProfilePublishSchema = z.object({
  categoryName: z.string().min(1).max(100).optional(),
  configurationJson: z.record(z.string(), z.any()),
});

// Schema for promoting a discovered candidate into a gold-standard profile's
// per-platform slot. The candidate is the full scan-output object; the platform
// specifies which slot to flip is_gold_standard on.
const intelligenceProfileAddCandidateSchema = z.object({
  candidate: z.object({
    business_name: z.string().min(1).max(200),
    city: z.string().optional(),
    state: z.string().optional(),
    nap: z.object({
      name: z.string().nullable().optional(),
      address: z.string().nullable().optional(),
      phone: z.string().nullable().optional(),
    }).optional(),
    ownership_type: z.enum(['independent', 'small_group', 'franchise', 'chain']).optional(),
    location_count_estimate: z.number().nullable().optional(),
    independence_rationale: z.string().nullable().optional(),
    platform_evaluations: z.array(z.object({
      platform: z.string().min(1),
      profile_url: z.string().nullable().optional(),
      quality_score: z.number().nullable().optional(),
      quality_rationale: z.string().nullable().optional(),
      is_gold_standard: z.boolean().nullable().optional(),
      branding_artifacts: z.record(z.string(), z.any()).nullable().optional(),
      platform_config: z.record(z.string(), z.any()).nullable().optional(),
      quality_gates_passed: z.array(z.string()).optional(),
      quality_gates_failed: z.array(z.string()).optional(),
    })).optional(),
    category_notes: z.string().nullable().optional(),
  }),
  platform: z.string().min(1).max(20),
  // Optional geographic scope — when provided, the candidate is promoted
  // into a city/state-scoped profile (auto-created from the nationwide
  // profile if it doesn't exist yet) instead of the nationwide profile.
  scope: z.object({
    city: z.string().nullable().optional(),
    state: z.string().nullable().optional(),
  }).optional(),
});

// ====================
// BRONZE REASON CATALOG (Bronze Standard System — spec §3.5)
// ====================

const BRONZE_REASON_KEY_PATTERN = /^[a-z][a-z0-9_]{1,79}$/;

const bronzeReasonBaseSchema = z.object({
  label: z.string().min(1).max(255),
  definition: z.string().min(1),
  signals: z.array(z.string().min(1)).optional(),
  expected_vectors: z.array(z.string().min(1)).optional(),
  priority: z.number().int().min(1).max(5).optional(),
  scope_category_key: z.string().max(255).nullable().optional(),
  scope_city: z.string().max(100).nullable().optional(),
  scope_state: z.string().max(50).nullable().optional(),
  scope_platform: z.enum(['google', 'yelp', 'facebook', 'bbb', 'apple_maps', 'bing']).nullable().optional(),
});

const bronzeReasonCreateSchema = bronzeReasonBaseSchema.extend({
  reason_key: z.string().regex(
    BRONZE_REASON_KEY_PATTERN,
    'reason_key must be snake_case (lowercase letters, digits, underscores; 2-80 chars, starting with a letter)',
  ),
});

const bronzeReasonUpdateSchema = bronzeReasonBaseSchema.partial();

const bronzeReasonDeprecateSchema = z.object({
  deprecated_reason: z.string().max(2000).nullable().optional(),
  superseded_by: z.string().regex(BRONZE_REASON_KEY_PATTERN).nullable().optional(),
});

// §7.3 — record an out-of-loop fill (business audit / operator self-discovery)
// as a new DRAFT version of a bronze profile's reason_coverage.
const bronzeExternalFillSchema = z.object({
  reason_key: z.string().regex(BRONZE_REASON_KEY_PATTERN),
  slot: z.object({
    business_name: z.string().min(1).max(200),
    address: z.string().max(300).nullable().optional(),
    observed_platform: z.enum(['google', 'yelp', 'facebook', 'bbb', 'apple_maps', 'bing']).nullable().optional(),
    category_fit_evidence: z.string().optional(),
    operational_evidence: z.string().optional(),
    operational_status: z.enum(['active', 'likely_active', 'unable_to_verify']).nullable().optional(),
    discovered_by: z.enum(['operator_self_discovery', 'business_audit']),
    discovered_via: z.string().max(500).nullable().optional(),
    evidence_urls: z.array(z.string()).optional(),
    digital_quality: z.enum(['low', 'very_low']).optional(),
    platform_presence: z.record(z.string(), z.string()).optional(),
  }).passthrough(),
});

// Bronze discovery slot fill — an operator promotes a discovery-scan
// exemplar into a reason slot on the ACTIVE bronze profile (direct version
// bump, the gold /candidates promote pattern — not the draft-gated
// /bronze-fill path). Provenance stays operator/audit: the operator's click
// IS the confirmation, so the fill is ground truth that survives re-scans.
const bronzeSlotFillSchema = z.object({
  reason_key: z.string().regex(BRONZE_REASON_KEY_PATTERN),
  slot: z.object({
    business_name: z.string().min(1).max(200),
    address: z.string().max(300).nullable().optional(),
    observed_platform: z.enum(['google', 'yelp', 'facebook', 'bbb', 'apple_maps', 'bing']).nullable().optional(),
    category_fit_evidence: z.string().optional(),
    operational_evidence: z.string().optional(),
    operational_status: z.enum(['active', 'likely_active', 'unable_to_verify']).nullable().optional(),
    discovered_by: z.enum(['operator_self_discovery', 'business_audit']),
    discovered_via: z.string().max(500).nullable().optional(),
    evidence_urls: z.array(z.string()).optional(),
    digital_quality: z.enum(['low', 'very_low']).optional(),
    platform_presence: z.record(z.string(), z.string()).optional(),
  }).passthrough(),
});

// Single-reason test scan (sprint plan D3) — two modes, NEITHER persists a
// profile. 'render' returns the single-reason prompt for an external agent;
// 'validate' checks pasted output against the bronze scan schema.
const bronzeTestScanSchema = z.object({
  mode: z.enum(['render', 'validate']),
  rawOutput: z.string().optional(),
});

// GET /intelligence-profiles — list active profiles (optional ?focus= filter)
router.get('/intelligence-profiles', async (req, res) => {
  try {
    const focus = req.query.focus as 'emerging' | 'competitive' | 'gold_standards' | 'bronze_standards' | undefined;
    const profiles = await IntelligenceProfileService.getInstance().listActive(focus, getCtx(req));
    res.json({ success: true, data: profiles });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// GET /intelligence-profiles/drafts — list draft profiles awaiting activation (optional ?focus= filter)
router.get('/intelligence-profiles/drafts', async (req, res) => {
  try {
    const focus = req.query.focus as 'emerging' | 'competitive' | 'gold_standards' | 'bronze_standards' | undefined;
    const profiles = await IntelligenceProfileService.getInstance().listDrafts(focus, getCtx(req));
    res.json({ success: true, data: profiles });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// GET /intelligence-profiles/coverage — aggregated coverage map of active + draft
// profiles grouped by category, plus distinct cities from intelligence campaigns.
// Used by the Coverage admin page to show which profile slots are filled, in
// progress, or missing. NOTE: Must be registered BEFORE /:id/:version (same as
// /resolve and /drafts — literal segments must precede param routes).
router.get('/intelligence-profiles/coverage', async (req, res) => {
  try {
    const coverage = await IntelligenceProfileService.getInstance().getCoverage(getCtx(req));
    res.json({ success: true, data: coverage });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// GET /intelligence-profiles/resolve/:category?focus=emerging|competitive&city=...&state=...&platform=...
// NOTE: Must be registered BEFORE /:id/:version, otherwise the literal "resolve"
// segment is captured as :id and the category is parsed as :version (→ "Invalid version").
// When focus=gold_standards, delegates to resolveGoldStandard (city→state→nationwide cascade).
router.get('/intelligence-profiles/resolve/:category', async (req, res) => {
  try {
    const focus = req.query.focus as 'emerging' | 'competitive' | 'gold_standards' | 'bronze_standards' | undefined;
    const rawCity = typeof req.query.city === 'string' ? req.query.city : undefined;
    const rawState = typeof req.query.state === 'string' ? req.query.state : undefined;
    const platform = typeof req.query.platform === 'string' ? req.query.platform : undefined;
    // National sentinel → the national profile slot (reference_city NULL).
    const city = rawCity?.trim().toLowerCase() === '__all__' ? undefined : rawCity;
    const state = rawCity?.trim().toLowerCase() === '__all__'
      ? undefined
      : rawState;
    let profile: IntelligenceProfile | null;
    if (focus === 'gold_standards') {
      profile = await IntelligenceProfileService.getInstance().resolveGoldStandard(
        req.params.category,
        platform ?? null,
        city ?? null,
        state ?? null,
        getCtx(req),
      );
    } else if (focus === 'bronze_standards') {
      profile = await IntelligenceProfileService.getInstance().resolveBronzeStandard(
        req.params.category,
        platform ?? null,
        city ?? null,
        state ?? null,
        getCtx(req),
      );
    } else {
      profile = await IntelligenceProfileService.getInstance().resolve(
        req.params.category,
        focus,
        city,
        platform,
        getCtx(req),
      );
    }
    res.json({ success: true, data: profile });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// GET /intelligence-profiles/:id — get profile with all versions
router.get('/intelligence-profiles/:id', async (req, res) => {
  try {
    const profiles = await IntelligenceProfileService.getInstance().getProfileWithVersions(req.params.id, getCtx(req));
    if (profiles.length === 0) {
      return res.status(404).json({ success: false, error: 'Profile not found' });
    }
    res.json({ success: true, data: profiles });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// GET /intelligence-profiles/:id/:version — get specific version
router.get('/intelligence-profiles/:id/:version', async (req, res) => {
  try {
    const version = parseInt(req.params.version, 10);
    if (isNaN(version)) {
      return res.status(400).json({ success: false, error: 'Invalid version' });
    }
    const profile = await IntelligenceProfileService.getInstance().getVersion(req.params.id, version, getCtx(req));
    if (!profile) {
      return res.status(404).json({ success: false, error: 'Profile version not found' });
    }
    res.json({ success: true, data: profile });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// POST /intelligence-profiles — create a new profile (draft by default)
router.post('/intelligence-profiles', async (req, res) => {
  try {
    const parsed = intelligenceProfileCreateSchema.parse(req.body);
    const profile = await IntelligenceProfileService.getInstance().createProfile({
      id: parsed.id,
      categoryKey: parsed.categoryKey,
      categoryName: parsed.categoryName,
      configurationJson: parsed.configurationJson,
      status: parsed.status,
      intelligenceFocus: parsed.intelligenceFocus,
      referenceCity: parsed.referenceCity,
      referenceState: parsed.referenceState,
      referencePlatform: parsed.referencePlatform,
    }, getCtx(req));
    res.status(201).json({ success: true, data: profile });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// POST /intelligence-profiles/:id/publish — publish a new active version
router.post('/intelligence-profiles/:id/publish', async (req, res) => {
  try {
    const parsed = intelligenceProfilePublishSchema.parse(req.body);
    const profile = await IntelligenceProfileService.getInstance().publishVersion(req.params.id, {
      categoryName: parsed.categoryName,
      configurationJson: parsed.configurationJson,
    }, getCtx(req));
    res.status(201).json({ success: true, data: profile });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// POST /intelligence-profiles/:id/candidates — promote a discovered candidate
// into a specific platform's gold-standard slot on the active profile.
// Creates a new active version with the candidate upserted and the target
// platform's is_gold_standard flag set to true.
router.post('/intelligence-profiles/:id/candidates', async (req, res) => {
  try {
    const parsed = intelligenceProfileAddCandidateSchema.parse(req.body);
    const profile = await IntelligenceProfileService.getInstance().addGoldStandardCandidate(
      req.params.id,
      {
        candidate: parsed.candidate,
        platform: parsed.platform,
        scope: parsed.scope,
      },
      getCtx(req),
    );
    // Audit the operator-initiated slot promotion
    try {
      const { audit } = await import('../audit');
      await audit({
        tenantId: PLATFORM_SCOPE,
        actor: req.user?.id || 'unknown',
        actorType: 'user',
        action: 'update',
        payload: {
          entity_type: 'other',
          id: `${profile.id}@${profile.version}`,
          action_description: 'operator_promote_gold_standard_candidate',
          profile_id: profile.id,
          profile_version: profile.version,
          candidate_name: parsed.candidate.business_name,
          platform: parsed.platform,
        },
      });
    } catch (e) {
      logger.error('[marketing-ops] gold-standard candidate promotion audit failed', getCtx(req), { error: (e as Error).message });
    }
    res.status(201).json({ success: true, data: profile });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// DELETE /intelligence-profiles/:id/candidates — remove a candidate from a
// specific platform's gold-standard slot. Frees up a slot so a new discovery
// can be promoted. Flips is_gold_standard to false on the target platform;
// the candidate row stays in the profile (may still be gold-standard on
// other platforms).
router.delete('/intelligence-profiles/:id/candidates', async (req, res) => {
  try {
    const businessName = typeof req.query.businessName === 'string' ? req.query.businessName : '';
    const platform = typeof req.query.platform === 'string' ? req.query.platform : '';
    if (!businessName || !platform) {
      return res.status(400).json({ success: false, error: 'businessName and platform query params are required' });
    }
    const profile = await IntelligenceProfileService.getInstance().removeGoldStandardCandidate(
      req.params.id,
      { businessName, platform },
      getCtx(req),
    );
    try {
      const { audit } = await import('../audit');
      await audit({
        tenantId: PLATFORM_SCOPE,
        actor: req.user?.id || 'unknown',
        actorType: 'user',
        action: 'update',
        payload: {
          entity_type: 'other',
          id: `${profile.id}@${profile.version}`,
          action_description: 'operator_remove_gold_standard_candidate',
          profile_id: profile.id,
          profile_version: profile.version,
          candidate_name: businessName,
          platform,
        },
      });
    } catch (e) {
      logger.error('[marketing-ops] gold-standard candidate removal audit failed', getCtx(req), { error: (e as Error).message });
    }
    res.json({ success: true, data: profile });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// POST /intelligence-profiles/:id/:version/activate — activate a draft version
router.post('/intelligence-profiles/:id/:version/activate', async (req, res) => {
  try {
    const version = parseInt(req.params.version, 10);
    if (isNaN(version)) {
      return res.status(400).json({ success: false, error: 'Invalid version' });
    }
    const profile = await IntelligenceProfileService.getInstance().activateDraft(req.params.id, version, getCtx(req));
    res.json({ success: true, data: profile });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// PATCH /intelligence-profiles/:id/:version — update a draft's configuration_json
// Allows operators to correct or supplement scan output (fix hallucinated URLs,
// add missing info, adjust gate results) before activating. Only drafts can be
// edited; active/retired versions are immutable.
router.patch('/intelligence-profiles/:id/:version', async (req, res) => {
  try {
    const version = parseInt(req.params.version, 10);
    if (isNaN(version)) {
      return res.status(400).json({ success: false, error: 'Invalid version' });
    }
    const parsed = intelligenceProfilePublishSchema.parse(req.body);
    const profile = await IntelligenceProfileService.getInstance().updateDraftConfiguration(
      req.params.id,
      version,
      { configurationJson: parsed.configurationJson, categoryName: parsed.categoryName },
      getCtx(req),
    );
    res.json({ success: true, data: profile });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// DELETE /intelligence-profiles/:id/bronze-slots — remove an exemplar from a
// bronze reason slot on the ACTIVE profile (frees the slot for a new
// discovery). Mirrors DELETE /:id/candidates for gold standards.
// IMPORTANT: must be registered BEFORE /:id/:version below — Express matches
// in registration order and ':version' would shadow 'bronze-slots'.
router.delete('/intelligence-profiles/:id/bronze-slots', async (req, res) => {
  try {
    const reasonKey = typeof req.query.reason_key === 'string' ? req.query.reason_key : '';
    const businessName = typeof req.query.business_name === 'string' ? req.query.business_name : '';
    const address = typeof req.query.address === 'string' ? req.query.address : undefined;
    if (!reasonKey || !businessName) {
      return res.status(400).json({ success: false, error: 'reason_key and business_name query params are required' });
    }
    const profile = await IntelligenceProfileService.getInstance().removeBronzeReasonFill(
      req.params.id,
      { reason_key: reasonKey, business_name: businessName, address },
      getCtx(req),
    );
    try {
      const { audit } = await import('../audit');
      await audit({
        tenantId: PLATFORM_SCOPE,
        actor: req.user?.id || 'unknown',
        actorType: 'user',
        action: 'update',
        payload: {
          entity_type: 'other',
          id: `${profile.id}@${profile.version}`,
          action_description: 'operator_remove_bronze_reason_slot',
          profile_id: profile.id,
          profile_version: profile.version,
          reason_key: reasonKey,
          business_name: businessName,
        },
      });
    } catch (e) {
      logger.error('[marketing-ops] bronze slot removal audit failed', getCtx(req), { error: (e as Error).message });
    }
    res.json({ success: true, data: profile });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// DELETE /intelligence-profiles/:id/:version — delete a draft version
// Only drafts may be deleted; active/retired versions are immutable history.
router.delete('/intelligence-profiles/:id/:version', async (req, res) => {
  try {
    const version = parseInt(req.params.version, 10);
    if (isNaN(version)) {
      return res.status(400).json({ success: false, error: 'Invalid version' });
    }
    const result = await IntelligenceProfileService.getInstance().deleteDraft(req.params.id, version, getCtx(req));
    // Audit the operator-initiated draft deletion
    try {
      const { audit } = await import('../audit');
      await audit({
        tenantId: PLATFORM_SCOPE,
        actor: req.user?.id || 'unknown',
        actorType: 'user',
        action: 'delete',
        payload: {
          entity_type: 'other',
          id: `${result.id}@${result.version}`,
          action_description: 'operator_delete_intelligence_profile_draft',
          profile_id: result.id,
          profile_version: result.version,
        },
      });
    } catch (e) {
      logger.error('[marketing-ops] intelligence-profile draft delete audit failed', getCtx(req), { error: (e as Error).message });
    }
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// ====================
// BRONZE REASON CATALOG (Bronze Standard System — spec §3.5/§7.3)
// ====================
//
// Operator authoring surface for the discovery-blind-spot reason catalog.
// The catalog is additive: writes bump mkt_bronze_catalog_meta.catalog_revision
// in the same transaction (inside BronzeReasonCatalogService), reason keys are
// immutable, and retirement is deprecate-only — never delete.

// GET /bronze-reasons?categoryKey=&city=&state=&platform=&includeDeprecated=
router.get('/bronze-reasons', async (req, res) => {
  try {
    const service = BronzeReasonCatalogService.getInstance();
    const [reasons, catalogRevision] = await Promise.all([
      service.listReasons({
        categoryKey: typeof req.query.categoryKey === 'string' ? req.query.categoryKey : undefined,
        city: typeof req.query.city === 'string' ? req.query.city : undefined,
        state: typeof req.query.state === 'string' ? req.query.state : undefined,
        platform: typeof req.query.platform === 'string' ? req.query.platform : undefined,
        includeDeprecated: req.query.includeDeprecated === 'true',
      }, getCtx(req)),
      service.currentRevision(),
    ]);
    res.json({ success: true, data: { reasons, catalog_revision: catalogRevision } });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// GET /bronze-reasons/uncovered?categoryKey=&city=&state=&platform=&profileId=|catalogRevision=
// §3.5.3 staleness query — reasons a profile stamped at an older
// catalog_revision has never covered (or covers against a stale definition).
// NOTE: registered BEFORE /bronze-reasons/:reasonKey so 'uncovered' is not
// captured as a reason key.
router.get('/bronze-reasons/uncovered', async (req, res) => {
  try {
    const categoryKey = z.string().min(1).parse(req.query.categoryKey);
    let profileCatalogRevision: number;
    if (typeof req.query.catalogRevision === 'string' && req.query.catalogRevision.trim() !== '') {
      profileCatalogRevision = parseInt(req.query.catalogRevision, 10);
      if (isNaN(profileCatalogRevision)) {
        return res.status(400).json({ success: false, error: 'Invalid catalogRevision' });
      }
    } else if (typeof req.query.profileId === 'string' && req.query.profileId.trim() !== '') {
      const profiles = await IntelligenceProfileService.getInstance()
        .getProfileWithVersions(req.query.profileId, getCtx(req));
      const active = profiles.find((p: any) => p.status === 'active') ?? profiles[0];
      const stamped = (active?.configuration_json as any)?.catalog_revision;
      if (typeof stamped !== 'number') {
        return res.status(400).json({
          success: false,
          error: `Profile ${req.query.profileId} does not stamp catalog_revision — pass catalogRevision explicitly`,
        });
      }
      profileCatalogRevision = stamped;
    } else {
      return res.status(400).json({ success: false, error: 'Pass profileId or catalogRevision' });
    }
    const uncovered = await BronzeReasonCatalogService.getInstance().uncoveredReasons({
      categoryKey,
      city: typeof req.query.city === 'string' ? req.query.city : undefined,
      state: typeof req.query.state === 'string' ? req.query.state : undefined,
      platform: typeof req.query.platform === 'string' ? req.query.platform : undefined,
      profileCatalogRevision,
    }, getCtx(req));
    res.json({ success: true, data: { uncovered, profile_catalog_revision: profileCatalogRevision } });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// POST /bronze-reasons — author a new reason (live immediately; bumps revision)
router.post('/bronze-reasons', async (req, res) => {
  try {
    const parsed = bronzeReasonCreateSchema.parse(req.body);
    const { reason_key, ...input } = parsed;
    const reason = await BronzeReasonCatalogService.getInstance().createReason(reason_key, input, getCtx(req));
    res.status(201).json({ success: true, data: reason });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// PUT /bronze-reasons/:reasonKey — edit content/scope (key is immutable;
// every write stamps revised_in_revision)
router.put('/bronze-reasons/:reasonKey', async (req, res) => {
  try {
    const parsed = bronzeReasonUpdateSchema.parse(req.body);
    const reason = await BronzeReasonCatalogService.getInstance().updateReason(
      req.params.reasonKey, parsed, getCtx(req),
    );
    res.json({ success: true, data: reason });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// POST /bronze-reasons/:reasonKey/deprecate — retire a reason (additive
// catalog: never delete). Optional superseded_by for duplicate retirement.
router.post('/bronze-reasons/:reasonKey/deprecate', async (req, res) => {
  try {
    const parsed = bronzeReasonDeprecateSchema.parse(req.body);
    const reason = await BronzeReasonCatalogService.getInstance().deprecateReason(
      req.params.reasonKey,
      { deprecatedReason: parsed.deprecated_reason, supersededBy: parsed.superseded_by },
      getCtx(req),
    );
    res.json({ success: true, data: reason });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// POST /bronze-reasons/:reasonKey/test-scan — single-reason probe (D3).
// mode 'render':   return the single-reason prompt text for an external agent.
// mode 'validate': validate pasted agent output against bronze_standard_scan
//                  and report the coverage entry for this reason.
// NEITHER mode writes a profile — test scans never persist (spec §10.3).
router.post('/bronze-reasons/:reasonKey/test-scan', async (req, res) => {
  try {
    const parsed = bronzeTestScanSchema.parse(req.body);
    const service = BronzeReasonCatalogService.getInstance();
    const reason = await service.getReason(req.params.reasonKey, getCtx(req));
    if (!reason) {
      return res.status(404).json({ success: false, error: `bronze reason "${req.params.reasonKey}" not found` });
    }

    if (parsed.mode === 'render') {
      const revision = await service.currentRevision();
      const catalogBlock = service.serializeCatalogBlock([reason], revision);
      const prompt = catalogBlock
        + '\n=== TEST SCAN INSTRUCTIONS ===\n'
        + 'This is a SINGLE-REASON test scan. Hunt ONLY the reason above: execute its\n'
        + 'expected vectors in your target market and report the result as a\n'
        + 'bronze_standard_scan payload with exactly one reason_coverage entry for\n'
        + `"${reason.reason_key}". Fill up to 2 slots, or report the correct empty\n`
        + 'status with the vector execution outcome. Do NOT write profiles — this\n'
        + 'is a catalog-coverage probe.\n';
      return res.json({ success: true, data: { mode: 'render', prompt, catalog_revision: revision } });
    }

    // mode === 'validate'
    const raw = parsed.rawOutput ?? '';
    if (!raw.trim()) {
      return res.status(400).json({ success: false, error: 'rawOutput is required for mode=validate' });
    }
    let candidateJson: any = null;
    for (const candidate of extractJsonCandidates(normalizeExternalJsonText(raw))) {
      try {
        candidateJson = JSON.parse(stripLlmJsonArtifacts(candidate));
        break;
      } catch { /* try next candidate */ }
    }
    if (!candidateJson) {
      return res.status(400).json({ success: false, error: 'No valid JSON found in rawOutput' });
    }
    const result = bronzeStandardScanSchema.safeParse(candidateJson);
    if (!result.success) {
      return res.status(422).json({
        success: false,
        error: 'Output does not match the bronze_standard_scan schema',
        issues: result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
      });
    }
    const coverage = (result.data.reason_coverage ?? []).find((e: any) => e.reason_key === reason.reason_key) ?? null;
    res.json({
      success: true,
      data: {
        mode: 'validate',
        reason_key: reason.reason_key,
        covered: !!coverage,
        coverage,
        catalog_revision: result.data.catalog_revision,
        profiles_written: 0,
      },
    });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// POST /intelligence-profiles/:id/bronze-fill — §7.3 external fill
// (operator self-discovery / business audit). Appends the slot under the
// given reason as a NEW DRAFT version of the bronze profile — never mutates
// the active version. Returns 404 when the profile id has no active
// bronze_standard version.
router.post('/intelligence-profiles/:id/bronze-fill', async (req, res) => {
  try {
    const parsed = bronzeExternalFillSchema.parse(req.body);
    const draft = await IntelligenceProfileService.getInstance().recordBronzeExternalFill(
      req.params.id, parsed.reason_key, parsed.slot, getCtx(req),
    );
    if (!draft) {
      return res.status(404).json({
        success: false,
        error: `No active bronze-standard profile at id ${req.params.id} — a bronze exemplar without a bronze profile is noted, not written`,
      });
    }
    res.status(201).json({ success: true, data: draft });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// POST /intelligence-profiles/:id/bronze-slots — promote a discovery-scan
// exemplar into a bronze reason slot on the ACTIVE profile. Direct commit
// (retire current active → new active version), the bronze mirror of
// POST /:id/candidates for gold standards.
router.post('/intelligence-profiles/:id/bronze-slots', async (req, res) => {
  try {
    const parsed = bronzeSlotFillSchema.parse(req.body);
    const profile = await IntelligenceProfileService.getInstance().addBronzeReasonFill(
      req.params.id,
      { reason_key: parsed.reason_key, slot: parsed.slot },
      getCtx(req),
    );
    try {
      const { audit } = await import('../audit');
      await audit({
        tenantId: PLATFORM_SCOPE,
        actor: req.user?.id || 'unknown',
        actorType: 'user',
        action: 'update',
        payload: {
          entity_type: 'other',
          id: `${profile.id}@${profile.version}`,
          action_description: 'operator_fill_bronze_reason_slot',
          profile_id: profile.id,
          profile_version: profile.version,
          reason_key: parsed.reason_key,
          business_name: parsed.slot.business_name,
        },
      });
    } catch (e) {
      logger.error('[marketing-ops] bronze slot fill audit failed', getCtx(req), { error: (e as Error).message });
    }
    res.status(201).json({ success: true, data: profile });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// ====================
// INTELLIGENCE RUNS (Sprint 2 — Seek Intelligence Scope)
// ====================

// GET /intelligence-runs?campaignId= — list runs for a campaign
router.get('/intelligence-runs', async (req, res) => {
  try {
    const campaignId = z.string().parse(req.query.campaignId);
    const runs = await IntelligenceRunService.getInstance().listRunsForCampaign(campaignId, getCtx(req));
    res.json({ success: true, data: runs });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// GET /intelligence-runs/:id — get single run
router.get('/intelligence-runs/:id', async (req, res) => {
  try {
    const run = await IntelligenceRunService.getInstance().getRun(req.params.id, getCtx(req));
    if (!run) {
      return res.status(404).json({ success: false, error: 'Run not found' });
    }
    res.json({ success: true, data: run });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

// ============================================================================
// PROFILE REPAIR PROMPTS & TRIAGE (§4.5)
// ============================================================================

const repairTriageInputSchema = z.object({
  templateId: z.string().optional(),
  // TOUCH LADDER §14.1a — explicit opt-in knob; 'latest'|'deep' spends
  // HasData credits (cache-first). Absent/null → byte-identical render.
  google_maps_ground_truth: z.enum(['latest', 'deep']).nullable().optional(),
});

const repairTriageImportSchema = z.object({
  templateId: z.string().optional(),
  raw_output: z.string().min(10, 'raw_output must be at least 10 characters'),
});

const repairResolutionInputSchema = z.object({
  intakeId: z.string().optional(),
});

// Run Triage Analysis synchronously (executeSeekSync)
const handleRepairTriage = async (req: any, res: Response) => {
  try {
    const campaignId = req.params.id || req.params.campaignId;
    const parsed = repairTriageInputSchema.parse(req.body || {});
    const result = await ProfileRepairPromptService.executeSeekSync(
      campaignId,
      parsed.templateId,
      getCtx(req),
      parsed.google_maps_ground_truth
        ? { google_maps_ground_truth: parsed.google_maps_ground_truth }
        : undefined,
    );
    res.json({ success: true, data: result });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
};
router.post('/campaigns/:id/repair-triage', handleRepairTriage);
router.post('/:id/repair-triage', handleRepairTriage);

// Render Triage Prompt Text (Copy-Paste Bridge)
const handleRepairTriageRender = async (req: any, res: Response) => {
  try {
    const campaignId = req.params.id || req.params.campaignId;
    const templateId = req.body?.templateId || req.query?.templateId || PROFILE_REPAIR_TRIAGE_TEMPLATE_ID;
    const parsed = repairTriageInputSchema.parse(req.body || {});
    const result = await ProfileRepairPromptService.renderPromptText(
      campaignId,
      templateId,
      getCtx(req),
      parsed.google_maps_ground_truth
        ? { google_maps_ground_truth: parsed.google_maps_ground_truth }
        : undefined,
    );
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
};
router.post('/campaigns/:id/repair-triage/render', handleRepairTriageRender);
router.post('/:id/repair-triage/render', handleRepairTriageRender);

// Import External Triage Result
const handleRepairTriageImport = async (req: any, res: Response) => {
  try {
    const campaignId = req.params.id || req.params.campaignId;
    const parsed = repairTriageImportSchema.parse(req.body || {});
    const targetTemplateId = parsed.templateId || PROFILE_REPAIR_TRIAGE_TEMPLATE_ID;
    const result = await ProfileRepairPromptService.importExternalResult(
      campaignId,
      targetTemplateId,
      parsed.raw_output,
      getCtx(req),
    );
    res.json({ success: true, data: result });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
};
router.post('/campaigns/:id/repair-triage/import', handleRepairTriageImport);
router.post('/:id/repair-triage/import', handleRepairTriageImport);

// Enqueue Track B Resolution (Async)
const handleRepairResolution = async (req: any, res: Response) => {
  try {
    const campaignId = req.params.id || req.params.campaignId;
    const parsed = repairResolutionInputSchema.parse(req.body || {});

    let intakeId = parsed.intakeId;
    if (!intakeId) {
      const intake = await prisma.mkt_dispute_intake.findFirst({
        where: { campaign_id: campaignId, intake_kind: 'profile_repair' },
        orderBy: { created_at: 'desc' },
      });
      if (!intake) {
        return res.status(400).json({ success: false, error: 'no_intake_found', message: 'No profile repair intake found for this campaign' });
      }
      intakeId = intake.id;
    }

    const result = await ProfileRepairPromptService.enqueueResolution(
      campaignId,
      intakeId,
      getCtx(req),
    );
    res.json({ success: true, data: result });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
};
router.post('/campaigns/:id/repair-resolution', handleRepairResolution);
router.post('/:id/repair-resolution', handleRepairResolution);

// Render Resolution Prompt Text (Copy-Paste Bridge)
const handleRepairResolutionRender = async (req: any, res: Response) => {
  try {
    const campaignId = req.params.id || req.params.campaignId;
    const result = await ProfileRepairPromptService.renderPromptText(
      campaignId,
      PROFILE_REPAIR_RESOLUTION_TEMPLATE_ID,
      getCtx(req),
    );
    res.json({ success: true, data: result });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
};
router.post('/campaigns/:id/repair-resolution/render', handleRepairResolutionRender);
router.post('/:id/repair-resolution/render', handleRepairResolutionRender);

// ─── Outreach Anchors — campaign-scoped (spec §11, §12.4) ───────────────

/** GET /api/admin/marketing-ops/:campaignId/outreach-anchors — list anchors for a campaign. */
router.get('/:campaignId/outreach-anchors', async (req: any, res: Response) => {
  try {
    const { default: manualOutreachAnchorService } = await import(
      '../services/intelligence/ManualOutreachAnchorService.js'
    );
    const anchors = await manualOutreachAnchorService.listAnchorsForCampaign(req.params.campaignId, getCtx(req));
    res.json({ success: true, data: anchors });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

/** POST /api/admin/marketing-ops/:campaignId/outreach-anchors — create a campaign-scoped anchor. */
router.post('/:campaignId/outreach-anchors', async (req: any, res: Response) => {
  try {
    const { default: manualOutreachAnchorService } = await import(
      '../services/intelligence/ManualOutreachAnchorService.js'
    );
    const anchor = await manualOutreachAnchorService.createAnchor(
      { ...req.body, campaignId: req.params.campaignId },
      getCtx(req),
    );
    res.status(201).json({ success: true, data: anchor });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

const recordContactSchema = z.object({
  callResult: z.string().min(1).max(80),
  channel: z.string().max(40).optional(),
  verificationResults: z.array(verificationResultSchema).default([]),
  seedId: z.string().optional(),
  contactEventId: z.string().optional(),
  notes: z.string().optional(),
});

/**
 * POST /api/admin/marketing-ops/:campaignId/outreach-anchors/:anchorId/contact
 * Record a contact event that used an anchor. Writes the anchor snapshot +
 * verification results to mkt_outreach_log and, when seedId is provided,
 * to directory_seed_outreach_touches + directory_seed_nap_verifications
 * for corrected facts (§11.6, §12.5).
 */
router.post('/:campaignId/outreach-anchors/:anchorId/contact', async (req: any, res: Response) => {
  try {
    const parsed = recordContactSchema.parse(req.body);
    const { default: manualOutreachAnchorService } = await import(
      '../services/intelligence/ManualOutreachAnchorService.js'
    );
    const result = await manualOutreachAnchorService.recordContactWithAnchor(
      {
        anchorId: req.params.anchorId,
        campaignId: req.params.campaignId,
        seedId: parsed.seedId,
        channel: parsed.channel,
        callResult: parsed.callResult,
        verificationResults: parsed.verificationResults,
        contactEventId: parsed.contactEventId,
        notes: parsed.notes,
      },
      getCtx(req),
    );
    res.status(201).json({ success: true, data: result });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'validation_error', details: error.issues });
    }
    handleServiceError(res, error, getCtx(req));
  }
});

// ====================
// CATCH-ALL: GET /:id
// IMPORTANT: This MUST be the last GET route in this file. It matches any
// 1-segment GET path, so any static 1-segment GET route declared after it
// (e.g. /alerts, /category-tone-presets, /signals) would be shadowed.
// Multi-segment /:id/... routes (e.g. /:id/review-response/pipelines) are
// not affected by ordering relative to this route.
// ====================
router.get('/:id', async (req: any, res: Response) => {
  try {
    const campaign = await MarketingCampaignService.getCampaign(req.params.id, getCtx(req));
    if (!campaign) {
      return res.status(404).json({ success: false, error: 'Campaign not found' });
    }
    res.json({ success: true, data: campaign });
  } catch (error) {
    handleServiceError(res, error, getCtx(req));
  }
});

export default router;
