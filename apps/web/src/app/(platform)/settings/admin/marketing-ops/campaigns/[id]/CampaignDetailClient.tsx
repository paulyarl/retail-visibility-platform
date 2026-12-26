'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { RefreshCw, Pencil, Trash2, ChevronRight, FileText, Download, Send, Sparkles, Store, Link2, Copy, ExternalLink, Flame, ArrowRight, Circle, Phone, AlertTriangle, FlaskConical, MapPin, MessageSquare, Network, Megaphone } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import marketingOpsService, { Campaign, CampaignDetail, CampaignStage, PipelineStage, Audit, MarketingFile, StageHistory, Deliverable, DeliverableType, DeliverableTemplate, DemoStorefrontResult, MarketingRevenue, PromptTemplate, PromptType, TriageResult, PromptExecution, OperatingStatusOutcome } from '@/services/MarketingOpsService';
import marketingPayPublicService from '@/services/MarketingPayPublicService';
import { tenantDirectoryManagementService } from '@/services/TenantDirectoryManagementService';
import type { DirectoryListing } from '@/hooks/directory/useDirectoryListing';
import { getDirectoryListingUrl } from '@/utils/slug';
import directoryPresenceAdminService from '@/services/DirectoryPresenceAdminService';
import { StageBadge, STAGE_LABELS, RECOVERY_STAGES } from '@/components/marketing-ops/StageBadge';
import { pipelineForCampaign } from '@/components/marketing-ops/prospectQueueStageMaps';
import ArchetypeBadge from '@/components/marketing-ops/ArchetypeBadge';
import { useStaffUsers, staffDisplayName } from '@/components/marketing-ops/PlatformUserSelect';
import CategoryAnalysisAuditCard from '@/components/marketing-ops/CategoryAnalysisAuditCard';
import CityCategoryAnalysisAuditCard from '@/components/marketing-ops/CityCategoryAnalysisAuditCard';
import CityAnalysisAuditCard from '@/components/marketing-ops/CityAnalysisAuditCard';
import BusinessAnalysisAuditCard from '@/components/marketing-ops/BusinessAnalysisAuditCard';
import WebsitePositioningAuditCard from '@/components/marketing-ops/WebsitePositioningAuditCard';
import EngagementBriefAuditCard from '@/components/marketing-ops/EngagementBriefAuditCard';
import WebsiteGapBriefingPanel from '@/components/marketing-ops/WebsiteGapBriefingPanel';
import WebsiteBuildExecutionCard from '@/components/marketing-ops/WebsiteBuildExecutionCard';
import ArchetypeBriefingPanel from '@/components/marketing-ops/ArchetypeBriefingPanel';
import OwnerReportSection from '@/components/marketing-ops/OwnerReportSection';
import { isWebsiteGapCampaign } from '@/components/marketing-ops/repairCampaignGate';
import IntelligenceDiscoveryAuditCard from '@/components/marketing-ops/IntelligenceDiscoveryAuditCard';
import EnrichmentAuditCard from '@/components/marketing-ops/EnrichmentAuditCard';
import OutreachArtifactAuditCard from '@/components/marketing-ops/OutreachArtifactAuditCard';
import CategoryIdentificationAuditCard from '@/components/marketing-ops/CategoryIdentificationAuditCard';
import SuggestedCategoryChips from '@/components/marketing-ops/SuggestedCategoryChips';
import IntelligenceEstablishmentPanel from '@/components/marketing-ops/IntelligenceEstablishmentPanel';
import GoldStandardDiscoveryPanel from '@/components/marketing-ops/GoldStandardDiscoveryPanel';
import BronzeStandardDiscoveryPanel from '@/components/marketing-ops/BronzeStandardDiscoveryPanel';
import AuditImportMetadataBadge from '@/components/marketing-ops/AuditImportMetadataBadge';
import EngagementBriefPanel from '@/components/marketing-ops/EngagementBriefPanel';
import AuditRunPanel from '@/components/marketing-ops/AuditRunPanel';
import SyncReportCard from '@/components/marketing-ops/SyncReportCard';
import CategoryOverviewSection from '@/components/marketing-ops/CategoryOverviewSection';
import CityOverviewSection from '@/components/marketing-ops/CityOverviewSection';
import BusinessContactCard from '@/components/marketing-ops/BusinessContactCard';
import OutreachFollowUpCard from '@/components/marketing-ops/OutreachFollowUpCard';
import ReviewResponsePipelineCard from '@/components/marketing-ops/ReviewResponsePipelineCard';
import CuratedPublicReviewsPanel from '@/components/marketing-ops/CuratedPublicReviewsPanel';
import CascadePanel from '@/components/marketing-ops/CascadePanel';
import ChannelReadinessWidget from '@/components/marketing-ops/ChannelReadinessWidget';
import RepairTrackPanel from '@/components/marketing-ops/RepairTrackPanel';
import RepairBriefingCard from '@/components/marketing-ops/RepairBriefingCard';
import RepairExecutionCard from '@/components/marketing-ops/RepairExecutionCard';
import LaneDeliveryModePanel from '@/components/marketing-ops/LaneDeliveryModePanel';
import IntelligentTriageCard from '@/components/marketing-ops/IntelligentTriageCard';
import CampaignChecklistTab from './CampaignChecklistTab';
import GalleryPanel from './GalleryPanel';
import GalleryAnalyticsTab from './GalleryAnalyticsTab';
import MailerPanel from './MailerPanel';
import SiblingsTab from './SiblingsTab';
import ProjectPlanTab from '@/components/marketing-ops/ProjectPlanTab';
import OutreachIntelligenceTab from './OutreachIntelligenceTab';
import IdentityPacketCard from '@/components/marketing-ops/IdentityPacketCard';
import surfacePolicyAdminService, { isCategoryRegulated, RegulatedCategory } from '@/services/SurfacePolicyAdminService';
import SeedAnnounceEmailAction from '@/components/marketing-ops/SeedAnnounceEmailAction';
import ExternalPromptLane from '@/components/deliverable/ExternalPromptLane';
import FavoriteStar from '@/components/marketing-ops/FavoriteStar';
import { useMktFavorites } from '@/hooks/useMktFavorites';

type Tab = 'overview' | 'identity' | 'audits' | 'files' | 'deliverables' | 'prompts' | 'checklist' | 'outreach-prep' | 'history' | 'lineage' | 'cascade' | 'gallery' | 'siblings' | 'plan';

// Valid tab keys for deep-link validation (e.g. ?tab=checklist from the
// openers workspace Next Steps). Invalid values fall back to 'overview'.
const PIPELINE_TABS: readonly string[] = [
  'overview', 'identity', 'audits', 'files', 'deliverables', 'prompts', 'checklist',
  'outreach-prep', 'history', 'lineage', 'cascade', 'gallery', 'siblings', 'plan',
] as const;

const PIPELINE_STAGES: CampaignStage[] = ['seek', 'seed', 'preview_built', 'shown', 'paid', 'delivered', 'retainer_pitched', 'retainer_won', 'lost', 'dead', 'tenant_onboarded'];

/**
 * Stage → prompt_type mapping used by the Prompts tab to surface only
 * stage-relevant prompts for the current campaign.
 *
 * - seek / preview_built / shown: discovery & audit prompts (seek), plus the
 *   scope-specific analysis prompt (category_analysis for category scope,
 *   city_analysis for city scope).
 * - paid / delivered: fulfillment prompts (fulfill), with filter available for
 *   QA on generated responses.
 * - retainer_pitched / retainer_won: retainer prompts.
 * - filter is always available (QA pass on any generated output).
 * - lost / dead / tenant_onboarded: no stage-specific prompts — show all
 *   scope-matching prompts so the operator can still run ad-hoc work.
 */
const STAGE_PROMPT_TYPES: Record<CampaignStage, PromptType[]> = {
  seek: ['seek', 'category_analysis', 'city_analysis', 'enrichment', 'filter'],
  // Seed-stage campaigns run the same seek/audit prompts — the business
  // audit feeds the seed's SEO packet.
  seed: ['seek', 'category_analysis', 'city_analysis', 'enrichment', 'filter'],
  preview_built: ['seek', 'category_analysis', 'city_analysis', 'enrichment', 'filter'],
  shown: ['seek', 'category_analysis', 'city_analysis', 'enrichment', 'filter'],
  paid: ['fulfill', 'enrichment', 'filter'],
  delivered: ['fulfill', 'enrichment', 'filter'],
  retainer_pitched: ['retainer', 'enrichment', 'filter'],
  retainer_won: ['retainer', 'enrichment', 'filter'],
  lost: [],
  dead: [],
  tenant_onboarded: [],
};

const PROMPT_TYPE_LABELS: Record<PromptType, string> = {
  seek: 'Seek',
  fulfill: 'Fulfill',
  filter: 'Filter',
  retainer: 'Retainer',
  category_analysis: 'Category Analysis',
  city_analysis: 'City Analysis',
  enrichment: 'Enrichment',
  fragment: 'Fragment',
};

// ─── Intelligence-lane schema compat ─────────────────────────────────────
// A template is compatible with an intelligence campaign only when its
// output_schema belongs to the campaign's focus+kind lane. This keeps the
// shared e/c `intelligence_profile` establishment templates (focus NULL —
// they wildcard-match via include_null_focus_kind) out of gold/bronze
// lists, where running them would import a category profile into the
// standards lane. Schema-less templates (operator-authored) stay — they
// carry no import contract to violate.
const INTELLIGENCE_SCHEMA_BY_LANE: Record<string, string[]> = {
  'gold_standards:establishment': ['gold_standard_scan'],
  'gold_standards:discovery': ['gold_standard_scan'],
  'bronze_standards:establishment': ['bronze_standard_scan'],
  'bronze_standards:discovery': ['bronze_standard_scan'],
  'emerging:establishment': ['intelligence_profile'],
  'emerging:discovery': ['intelligence_discovery'],
  'competitive:establishment': ['intelligence_profile'],
  'competitive:discovery': ['intelligence_discovery'],
};

// Group labels for the intelligence lane — all intelligence templates are
// category-null (the category is a {{variable}}), so the generic
// category-grouping collapses them under "Uncategorized". Schema is the
// meaningful axis there.
const INTELLIGENCE_SCHEMA_GROUP_LABELS: Record<string, string> = {
  gold_standard_scan: 'Gold Standard Scan',
  bronze_standard_scan: 'Bronze Standard Scan',
  intelligence_profile: 'Category Intelligence Profile',
  intelligence_discovery: 'Intelligence Discovery',
};

// resolvePrompt auto-swaps this variant in when the campaign is '__all__'
// (NATIONAL_ESTABLISHMENT_TEMPLATE_ID in MarketingExecutionService). It must
// never appear as a list choice — opening it on a city campaign renders the
// national body with a market's variables.
const NATIONAL_ESTABLISHMENT_TEMPLATE_ID = 'mpt-seed-intel-profile-establishment-national-001';

// '__all__' is the national scope marker — never display text. And 'all' as
// a platform title segment is the implicit default, so stored titles get a
// display-time strip ("- All Platforms" adds no information).
const isNationalGeoPart = (v?: string | null) => !v?.trim() || v.trim().toLowerCase() === '__all__';
const displayCampaignTitle = (v?: string | null) =>
  (v ?? '')
    .replace(/__all__/gi, 'National')
    .replace(/\s*-\s*All Platforms\b/gi, '')
    .replace(/\s*-\s*$/,'')
    .trim();
// Blank geo reads as "National" only on intelligence scope — a business
// campaign missing city/state is just missing data, not a national run.
const displayGeoPair = (city?: string | null, state?: string | null, nationalBlank = false) => {
  if (isNationalGeoPart(city) && isNationalGeoPart(state)) {
    const explicit = (v?: string | null) => (v ?? '').trim().toLowerCase() === '__all__';
    return explicit(city) || explicit(state) || nationalBlank ? 'National' : '';
  }
  return [city, state]
    .map((s) => s?.trim() ?? '')
    .filter((s) => s && s.toLowerCase() !== '__all__')
    .join(', ');
};

// ─── Triage → Prompt recommendation mapping ──────────────────────────────
//
// When triage is decided (accepted or overridden), the detected signals +
// effective playbook category drive a "Recommended by Triage" section at
// the top of the Compatible Prompts tab. This helps the operator pick the
// top workspaces quickly without reading every card body.
//
// Two layers of matching:
//   1. Signal-based (precise): specific signals map to specific prompts by
//      name pattern. E.g. CP_NAP_* → "Profile Repair — NAP Drift Audit".
//   2. Category-based (broader fallback): the playbook's category maps to
//      prompt template categories. E.g. profile_repair → profile_repair.
//
// Signal-based matches rank higher than category-based matches. Each
// recommended prompt carries a short reason string (shown as a badge).

interface TriagePromptMatch {
  template: PromptTemplate;
  reasons: string[];
}

const SIGNAL_PROMPT_MATCHERS: { signalPattern: RegExp; nameTest: RegExp; reason: string }[] = [
  // NAP drift signals → NAP Drift Audit
  { signalPattern: /^CP_NAP_/, nameTest: /nap/i, reason: 'NAP drift detected' },
  // Unclaimed profile → Unclaimed Profile Audit
  { signalPattern: /DS_CLAIMED_STATUS/, nameTest: /unclaimed/i, reason: 'Unclaimed profile detected' },
  // Missing/broken profile → Platform Gap Audit
  { signalPattern: /DS_MISSING_PROFILE|DS_BROKEN_PROFILE_LINK/, nameTest: /platform gap/i, reason: 'Platform gap detected' },
  // Website signals → Business Audit (business_analysis schema)
  { signalPattern: /^WC_/, nameTest: /business audit/i, reason: 'Website issues detected' },
  // Review signals → Business Audit (business_analysis schema)
  { signalPattern: /RA_REVIEW_DROUGHT|RA_LOW_REVIEW_VOLUME|RA_UNADDRESSED_NEGATIVE_BACKLOG|RA_UNADDRESSED_POSITIVE_BACKLOG/, nameTest: /business audit/i, reason: 'Review gap detected' },
];

const PLAYBOOK_CATEGORY_TO_PROMPT_CATEGORIES: Record<string, string[]> = {
  profile_repair: ['profile_repair'],
  review_management: ['Digital Audit', 'Review Response'],
  recovery_management: ['Digital Audit'],
  triage_management: ['profile_repair', 'Digital Audit'],
};

// Queue-promotion placeholder audits carry detected_signals only — they are
// seeded at queue/promotion time so triage can run pre-audit, and must not
// render as a business_analysis audit card.
const STUB_AUDIT_SOURCES = new Set(['manual_queue', 'queue_promotion', 'derived_from_parent', 'discovery_scan']);
function isStubBusinessAnalysisAudit(audit: Audit): boolean {
  if (audit.platform !== 'business_analysis') return false;
  const source = (audit.audit_data as any)?.audit_metadata?.source;
  return typeof source === 'string' && STUB_AUDIT_SOURCES.has(source);
}

/**
 * Compute triage-based prompt recommendations from the triage result +
 * the stage-relevant prompt templates. Returns matched templates (with
 * reasons) sorted by match strength (signal-based first, then category).
 */
function computeTriageRecommendations(
  triage: TriageResult,
  templates: PromptTemplate[],
): TriagePromptMatch[] {
  const effective = triage.overriddenPlaybook ?? triage.recommendedPlaybook;
  if (!effective) return [];

  const signalCodes = triage.detectedSignals.map((s) => s.code);
  const playbookCategory = effective.category;
  const matches = new Map<string, TriagePromptMatch>();

  // Layer 1: Signal-based matching (precise)
  for (const matcher of SIGNAL_PROMPT_MATCHERS) {
    const hasSignal = signalCodes.some((code) => matcher.signalPattern.test(code));
    if (!hasSignal) continue;
    for (const t of templates) {
      if (matcher.nameTest.test(t.name)) {
        const existing = matches.get(t.id);
        if (existing) {
          if (!existing.reasons.includes(matcher.reason)) existing.reasons.push(matcher.reason);
        } else {
          matches.set(t.id, { template: t, reasons: [matcher.reason] });
        }
      }
    }
  }

  // Layer 2: Playbook category → prompt category matching (broader fallback)
  const promptCategories = PLAYBOOK_CATEGORY_TO_PROMPT_CATEGORIES[playbookCategory] ?? [];
  for (const t of templates) {
    if (matches.has(t.id)) continue; // Already matched by signal (higher rank)
    if (t.category && promptCategories.includes(t.category)) {
      matches.set(t.id, { template: t, reasons: [`${playbookCategory.replace(/_/g, ' ')} playbook`] });
    }
  }

  // Sort: signal-matched (multiple reasons) first, then by name
  return [...matches.values()].sort((a, b) => {
    if (a.reasons.length !== b.reasons.length) return b.reasons.length - a.reasons.length;
    return a.template.name.localeCompare(b.template.name);
  });
}

export default function CampaignDetailClient({
  campaignId,
  initialTab,
  focusStage,
}: {
  campaignId: string;
  // Optional deep-link target tab (e.g. "checklist" from the openers
  // workspace Next Steps). Validated against the Tab union; invalid values
  // fall back to 'overview'.
  initialTab?: string;
  // Optional pipeline stage to focus on mount (e.g. "preview_built" from
  // the openers workspace Next Steps). Scrolls the pipeline bar into view
  // and briefly highlights the matching stage button so the operator sees
  // exactly which action to take next.
  focusStage?: string;
}) {
  const router = useRouter();
  const [campaign, setCampaign] = useState<CampaignDetail | null>(null);
  // §3.2 — regulated-category badge on the campaign header; fetched once
  // and reused for the membership test.
  const [regulatedCategories, setRegulatedCategories] = useState<RegulatedCategory[]>([]);
  const staffUsers = useStaffUsers();
  const { isFavorite, isBusy: favBusy, toggle: toggleFavorite } = useMktFavorites();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const validInitialTab = (initialTab && (PIPELINE_TABS as readonly string[]).includes(initialTab) ? initialTab : 'overview') as Tab;
  const [activeTab, setActiveTab] = useState<Tab>(validInitialTab);
  const [transitioning, setTransitioning] = useState(false);
  const [deliverables, setDeliverables] = useState<Deliverable[]>([]);
  const [deliverableTemplates, setDeliverableTemplates] = useState<DeliverableTemplate[]>([]);
  const [promptTemplates, setPromptTemplates] = useState<PromptTemplate[]>([]);
  const [promptsLoading, setPromptsLoading] = useState(false);
  // Triage result for the prompts tab — when triage is decided (accepted or
  // overridden), the detected signals + effective playbook category drive
  // prompt recommendations at the top of the Compatible Prompts list.
  const [triageForPrompts, setTriageForPrompts] = useState<TriageResult | null>(null);
  const [showGenerateModal, setShowGenerateModal] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [generatingDemo, setGeneratingDemo] = useState(false);
  const [demoResult, setDemoResult] = useState<DemoStorefrontResult | null>(null);
  const [linkingTenant, setLinkingTenant] = useState(false);
  const [copied, setCopied] = useState(false);
  const [napCopied, setNapCopied] = useState(false);
  const [revenue, setRevenue] = useState<MarketingRevenue[]>([]);
  const [readinessDialog, setReadinessDialog] = useState<{ toStage: PipelineStage } | null>(null);
  const [readinessChecking, setReadinessChecking] = useState(false);
  const [readinessEnriching, setReadinessEnriching] = useState(false);
  // Operating status verification — operator phone-verifies a prospect when
  // an audit / Google surfaces a "permanently closed" label. On
  // confirmed_closed the campaign transitions to `dead`; other outcomes
  // only record a timestamped note.
  const [showVerifyStatus, setShowVerifyStatus] = useState(false);
  const [verifyOutcome, setVerifyOutcome] = useState<OperatingStatusOutcome | ''>('');
  const [verifySourceUrl, setVerifySourceUrl] = useState('');
  const [verifyNotes, setVerifyNotes] = useState('');
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  // Soft gate for incomplete required checklist steps — operator may acknowledge and proceed.
  const [checklistIncompleteDialog, setChecklistIncompleteDialog] = useState<{
    toStage: PipelineStage;
    incompleteSteps: { id: string; title: string; stage_tag?: string | null }[];
  } | null>(null);
  // Hard gates for preview_built: (a) no resolvable archetype (no
  // business_analysis audit and no accepted triage), (b) archetype resolved
  // only from the audit fallback while triage is still undecided and no
  // playbook lane is declared. Both strand the campaign — openers, headers,
  // gallery defaults and deliverable sections all derive from the declared
  // lane, and there is no back-edge to seed.
  const [missingAuditDialog, setMissingAuditDialog] = useState<{
    toStage: PipelineStage;
    message: string;
    action?: string;
    title?: string;
    ctaLabel?: string;
    ctaTarget?: 'prompts' | 'triage';
  } | null>(null);
  const [contactReadiness, setContactReadiness] = useState<{ hasPhone: boolean; hasEmail: boolean; hasWebsite: boolean; hasSocial: boolean; complete: boolean } | null>(null);
  // Ref to the stage pipeline bar — used by the focusStage deep-link
  // (e.g. ?focus=preview_built from the openers workspace) to scroll the
  // pipeline into view and briefly highlight the target stage button.
  const pipelineRef = useRef<HTMLDivElement | null>(null);
  // Ref to the triage card — the triage_decision_required dialog's CTA
  // scrolls it into view so the operator lands on the decision panel.
  const triageCardRef = useRef<HTMLDivElement | null>(null);
  const [focusedStage, setFocusedStage] = useState<PipelineStage | null>(null);
  // Sprint 5: latest city_analysis execution for SyncReportCard
  const [cityScanExecutionId, setCityScanExecutionId] = useState<string | null>(null);
  // Latest per-issue repair seek execution for RepairBriefingCard (§3).
  // Filtered by output_schema.name === 'profile_repair_audit' so any present
  // or future per-issue seek template is covered without hardcoding IDs.
  const [repairExecution, setRepairExecution] = useState<PromptExecution | null>(null);
  // Proving-ground promotion (Migration 262, spec §7) — flip an intelligence
  // discovery campaign into a city-scope proving_ground parent in one action,
  // optionally folding in sibling discovery runs for the same market.
  const [pgModalOpen, setPgModalOpen] = useState(false);
  const [pgForm, setPgForm] = useState<{ title: string; category: string; city: string; state: string }>({
    title: '', category: '', city: '', state: '',
  });
  const [pgCandidates, setPgCandidates] = useState<Campaign[]>([]);
  const [pgMergeIds, setPgMergeIds] = useState<Set<string>>(new Set());
  const [pgLoading, setPgLoading] = useState(false);
  const [pgSubmitting, setPgSubmitting] = useState(false);
  const [pgError, setPgError] = useState<string | null>(null);
  const [genForm, setGenForm] = useState<{ templateId: string; deliverableType: DeliverableType; isPreview: boolean; content: string; executionId: string }>({
    templateId: '',
    deliverableType: 'review_responses',
    isPreview: true,
    content: '',
    executionId: '',
  });
  // W6c — completed fulfill executions for the citation_repair_package
  // execution picker. Loaded lazily when that type is selected.
  const [fulfillExecutions, setFulfillExecutions] = useState<PromptExecution[]>([]);
  // Deliverable source material — signal-derived eligible types + readiness.
  // Spec: docs/LocalBiz/marketing_ops_deliverable_source_material_spec.md
  const [eligibleTypes, setEligibleTypes] = useState<DeliverableType[] | null>(null);
  const [gatedTypes, setGatedTypes] = useState<{ type: string; owner_playbook: string; owner_campaign_id: string | null }[]>([]);
  const [sourceMaterialReady, setSourceMaterialReady] = useState<boolean | null>(null);
  const [sourceMaterialBusy, setSourceMaterialBusy] = useState(false);
  // Dual-execution lanes for source material (same pattern as
  // WebsiteGapBriefingPanel): 'ai' = internal run, 'external' = render →
  // paste into an external LLM → import validated JSON. The external lane
  // needs no platform AI credits.
  const [sourceMaterialMode, setSourceMaterialMode] = useState<'ai' | 'external'>('ai');
  const [smRenderedPrompt, setSmRenderedPrompt] = useState<string | null>(null);
  const [smSnapshotHash, setSmSnapshotHash] = useState<string | null>(null);
  const [smPastedOutput, setSmPastedOutput] = useState('');
  const [smCopied, setSmCopied] = useState(false);
  const [reviewIntakeText, setReviewIntakeText] = useState('');
  const [reviewIntakeBusy, setReviewIntakeBusy] = useState(false);
  const [modalNotice, setModalNotice] = useState<{ text: string; tone: 'ok' | 'warn' | 'err' } | null>(null);
  // The Generate modal splits two tasks across tabs: 'deliverable' is the
  // generation form; 'source' is the analyst-input workshop that feeds it.
  const [genModalTab, setGenModalTab] = useState<'deliverable' | 'source'>('deliverable');

  // review_responses has a dedicated construction workflow — the route
  // hard-400s without explicit content, so the primary action is disabled
  // rather than left to fail.
  const reviewResponsesNeedsContent =
    genForm.deliverableType === 'review_responses' && !genForm.content.trim();

  const fetchCampaign = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await marketingOpsService.getCampaign(campaignId);
      setCampaign(data);
      marketingOpsService.getCampaignRevenue(campaignId).then(setRevenue).catch(() => {});
      // Pre-fetch contact readiness so the warning dot can render on the
      // preview_built pipeline button before the operator clicks it.
      if (data.stage === 'seek' || data.stage === 'seed') {
        marketingOpsService.getContactReadiness(campaignId).then(setContactReadiness).catch(() => {});
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load campaign');
    } finally {
      setLoading(false);
    }
  }, [campaignId]);

  useEffect(() => {
    fetchCampaign();
  }, [fetchCampaign]);

  // Migration 333 — operator pin for the plan's controlling audit.
  // Prospect-scoped: the pin overrides latest-wins in
  // resolveProspectSignals; null clears back to latest. Busy flag is keyed
  // by audit id so concurrent clicks can't double-fire.
  const [controllingAuditBusy, setControllingAuditBusy] = useState<string | null>(null);
  const setControllingAudit = async (auditId: string | null) => {
    if (!campaign) return;
    setControllingAuditBusy(auditId ?? '__clear__');
    try {
      const prospectKey = campaign.businessProspectId ?? campaign.id;
      await marketingOpsService.setControllingAudit(
        prospectKey,
        auditId,
        campaign.businessProspectId ? undefined : campaign.id,
      );
      await fetchCampaign();
    } catch (err: any) {
      setError(err.message || 'Failed to set controlling audit');
    } finally {
      setControllingAuditBusy(null);
    }
  };

  // Purge an audit outright — DELETE /audits/:id already exists API-side
  // (triage snapshots keep their signals via ON DELETE SET NULL; a pinned
  // audit's pin dies with the row, reverting the plan to latest-wins).
  const [purgingAudit, setPurgingAudit] = useState<string | null>(null);
  const purgeAudit = async (audit: Audit) => {
    if (
      !confirm(
        `Purge audit ${audit.id}? Its signals will stop feeding the project plan and every other latest-audit consumer. Persisted triage snapshots keep their signals. This cannot be undone.`,
      )
    ) return;
    setPurgingAudit(audit.id);
    try {
      await marketingOpsService.deleteAudit(audit.id);
    } catch (err: any) {
      setError(err.message || 'Failed to purge audit');
    } finally {
      // Refetch on success AND failure — a failed purge can mean the row was
      // already gone (stale card), and the refetch clears the phantom.
      await fetchCampaign();
      setPurgingAudit(null);
    }
  };

  // Directory entry for the linked tenant — resolves the public listing slug
  // so the operator can open the place/directory preview from here. Claimed
  // tenants have no seed row, so the seed page's preview link is unavailable.
  const linkedTenantId = campaign?.tenant_id;
  const [linkedListing, setLinkedListing] = useState<DirectoryListing | null>(null);
  useEffect(() => {
    if (!linkedTenantId) {
      setLinkedListing(null);
      return;
    }
    let cancelled = false;
    tenantDirectoryManagementService
      .getDirectoryListing(linkedTenantId)
      .then((listing) => { if (!cancelled) setLinkedListing(listing); })
      .catch(() => { if (!cancelled) setLinkedListing(null); });
    return () => { cancelled = true; };
  }, [linkedTenantId]);

  // Spawned place listings — directory presence seeds created from this
  // campaign (via the audit tab's "Add to place listing" action or the
  // proving-ground seeding flow). Linked through directory_seed_campaign_links.
  // Surfaced on the overview tab so the operator can re-open a seed on a later
  // visit — the audit card only shows the seed link during the initial create.
  const [spawnedSeeds, setSpawnedSeeds] = useState<Array<{
    seedId: string;
    listingId: string;
    tenantId: string;
    slug: string | null;
    businessName: string | null;
    status: string;
    linkRole: 'primary' | 'sibling' | 'recovery';
    napMatchConfidence: string;
    publicUrl: string | null;
    isPublished: boolean;
    claimedAt: string | null;
    publishedAt: string | null;
    createdAt: string;
  }>>([]);
  useEffect(() => {
    if (!campaign) {
      setSpawnedSeeds([]);
      return;
    }
    let cancelled = false;
    directoryPresenceAdminService
      .listSeedsForCampaign(campaign.id)
      .then((seeds) => { if (!cancelled) setSpawnedSeeds(seeds ?? []); })
      .catch(() => { if (!cancelled) setSpawnedSeeds([]); });
    return () => { cancelled = true; };
  }, [campaign?.id]);

  // §3.2 — the regulated-category membership list is stable for the page
  // lifetime; one fetch on mount feeds the header badge.
  useEffect(() => {
    let cancelled = false;
    surfacePolicyAdminService
      .listRegulatedCategories()
      .then((cats) => { if (!cancelled) setRegulatedCategories(cats ?? []); })
      .catch(() => { if (!cancelled) setRegulatedCategories([]); });
    return () => { cancelled = true; };
  }, []);

  // The campaign's working seed for the announce-email action — primary
  // first, then any still-live seed (claimed/suppressed seeds have no
  // announce left to send). The announce queue only lists seeds carrying the
  // announce_scheduled marker, so the send action is offered on the campaign
  // surfaces too (Channel Readiness, Identity Packet, Reachable channels).
  const announceSeed = (() => {
    const eligible = spawnedSeeds.filter(
      (s) => !s.claimedAt && s.status !== 'claimed' && s.status !== 'suppressed',
    );
    return eligible.find((s) => s.linkRole === 'primary') ?? eligible[0] ?? null;
  })();

  // §7.3 entry point 4 — the marketing surface READS the chain association:
  // a linked seed's chain group renders as a Locations card (siblings +
  // claim state + "Build sibling campaigns" when the group has members
  // without campaigns yet). The marketing surface never creates the
  // association — that's the seed-detail panel / suggestions cluster.
  type ChainGroupView = {
    chainGroupId: string;
    displayName: string | null;
    status: string;
    members: Array<{ seedId: string; businessName: string; city: string | null; state: string | null; claimed: boolean; status: string }>;
  };
  const [chainGroups, setChainGroups] = useState<ChainGroupView[]>([]);
  const [buildingChainCampaigns, setBuildingChainCampaigns] = useState<string | null>(null);
  useEffect(() => {
    if (!spawnedSeeds.length) {
      setChainGroups([]);
      return;
    }
    let cancelled = false;
    (async () => {
      const groups = new Map<string, ChainGroupView>();
      for (const seed of spawnedSeeds) {
        try {
          const data = await directoryPresenceAdminService.getChainCandidates(seed.seedId);
          const g = data.seed?.group;
          if (g && !groups.has(g.chainGroupId)) {
            groups.set(g.chainGroupId, {
              chainGroupId: g.chainGroupId,
              displayName: g.displayName,
              status: g.status,
              members: g.members ?? [],
            });
          }
        } catch {
          // non-fatal — the card is supplemental
        }
      }
      if (!cancelled) setChainGroups([...groups.values()]);
    })();
    return () => { cancelled = true; };
  }, [spawnedSeeds]);

  const handleBuildChainCampaigns = async (chainGroupId: string) => {
    setBuildingChainCampaigns(chainGroupId);
    try {
      await directoryPresenceAdminService.buildChainCampaigns(chainGroupId);
      // Re-fetch the campaign so the grouped siblings render.
      fetchCampaign();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to build sibling campaigns');
    } finally {
      setBuildingChainCampaigns(null);
    }
  };

  // Focus-stage deep-link (e.g. ?focus=preview_built from the openers
  // workspace Next Steps). Once the campaign is loaded, scroll the pipeline
  // bar into view and briefly highlight the target stage button so the
  // operator sees exactly which action to take next. The highlight clears
  // after 4s or on the first stage transition.
  useEffect(() => {
    if (!campaign || !focusStage) return;
    const onRecoveryPipeline = pipelineForCampaign(campaign.campaign_category ?? null, campaign.repair_track ?? null) === 'recovery';
    const validStages = (onRecoveryPipeline ? RECOVERY_STAGES : PIPELINE_STAGES) as readonly string[];
    if (!validStages.includes(focusStage)) return;
    setFocusedStage(focusStage as PipelineStage);
    // Scroll after the next paint so the pipeline bar is rendered.
    const t = setTimeout(() => {
      pipelineRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 100);
    const clear = setTimeout(() => setFocusedStage(null), 4000);
    return () => { clearTimeout(t); clearTimeout(clear); };
  }, [campaign, focusStage]);

  // Sprint 5: for city-scope campaigns, find the latest execution with a
  // sync_report so the SyncReportCard can render it.
  useEffect(() => {
    if (campaign?.scope !== 'city') {
      setCityScanExecutionId(null);
      return;
    }
    marketingOpsService
      .listExecutions({ campaignId })
      .then((execs) => {
        // Find the latest execution that has a sync_report (i.e. syncFromExecution ran).
        const withSync = execs
          .filter((e) => e.sync_report != null)
          .sort((a, b) => (b.executed_at || '').localeCompare(a.executed_at || ''));
        setCityScanExecutionId(withSync[0]?.id ?? null);
      })
      .catch(() => setCityScanExecutionId(null));
  }, [campaign?.scope, campaignId]);

  // Fetch the latest per-issue repair seek execution for this campaign.
  // Filtered by output_schema.name === 'profile_repair_audit' so any present
  // or future per-issue seek template is covered without hardcoding IDs.
  // Uses ttl: 0 via listExecutions to avoid stale cache after a new seek run.
  //
  // The list endpoint excludes raw_output (lightweight projection), but
  // RepairBriefingCard parses execution.raw_output to render the briefing.
  // Without the follow-up getExecution(:id) call, raw_output is undefined,
  // parseBriefing returns null, and the card renders nothing for every
  // campaign — even when a valid profile_repair_audit execution exists.
  // The detail fetch is only fired for the single latest matching execution
  // so we don't pull raw_output for every execution on the campaign.
  useEffect(() => {
    if (campaign?.campaign_category !== 'profile_repair') {
      setRepairExecution(null);
      return;
    }
    marketingOpsService
      .listExecutions({ campaignId })
      .then(async (execs) => {
        const latest = execs
          .filter(
            (e) =>
              e.output_schema?.name === 'profile_repair_audit' &&
              !(e.template_id || '').startsWith('mpt-archetype-briefing-'),
          )
          .sort((a, b) => (b.executed_at || '').localeCompare(a.executed_at || ''))[0];
        if (!latest) {
          setRepairExecution(null);
          return;
        }
        // Fetch the full execution (includes raw_output) so
        // RepairBriefingCard can parse the briefing payload.
        try {
          const full = await marketingOpsService.getExecution(latest.id);
          setRepairExecution(full ?? latest);
        } catch {
          setRepairExecution(latest);
        }
      })
      .catch(() => setRepairExecution(null));
  }, [campaign?.campaign_category, campaignId, campaign?.stage]);

  const fetchDeliverables = useCallback(async () => {
    try {
      const [delivs, templates] = await Promise.all([
        marketingOpsService.listDeliverables(campaignId),
        marketingOpsService.listDeliverableTemplates({ is_active: true }),
      ]);
      setDeliverables(delivs);
      setDeliverableTemplates(templates);
    } catch {
      // silent fail — deliverables tab will show empty state
    }
  }, [campaignId]);

  useEffect(() => {
    if (activeTab === 'deliverables') {
      fetchDeliverables();
    }
  }, [activeTab, fetchDeliverables]);

  // ?tab=audits#audit-<id> deep links (signal inventory detection history)
  // — audits render after the client-side fetch, so the fragment can't
  // scroll natively; do it once the tab's cards exist.
  useEffect(() => {
    if (activeTab !== 'audits' || !campaign) return;
    const hash = window.location.hash;
    if (!hash.startsWith('#audit-')) return;
    document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' });
  }, [activeTab, campaign]);

  // Generate Deliverable modal — resolve signal-derived eligible types and
  // source-material readiness on open (spec §8, §9.1).
  useEffect(() => {
    if (!showGenerateModal) return;
    let cancelled = false;
    setModalNotice(null);
    setGenModalTab('deliverable');
    (async () => {
      try {
        const [elig, material] = await Promise.all([
          marketingOpsService.getEligibleDeliverableTypes(campaignId),
          marketingOpsService.getDeliverableSourceMaterial(campaignId),
        ]);
        if (cancelled) return;
        setEligibleTypes(elig?.types ?? null);
        setGatedTypes(elig?.gated_types ?? []);
        setSourceMaterialReady(Boolean(material));
        if (elig?.types?.length) {
          setGenForm((f) => (elig.types.includes(f.deliverableType) ? f : { ...f, deliverableType: elig.types[0] }));
        }
      } catch {
        if (!cancelled) setEligibleTypes(null);
      }
    })();
    return () => { cancelled = true; };
  }, [showGenerateModal, campaignId]);

  // W6c — when the citation package type is selected, list the campaign's
  // completed fulfill executions so the operator picks which import renders.
  useEffect(() => {
    if (!showGenerateModal || genForm.deliverableType !== 'citation_repair_package') {
      setFulfillExecutions([]);
      return;
    }
    let cancelled = false;
    marketingOpsService
      .listExecutions({ campaignId, status: 'completed' })
      .then((execs) => {
        if (cancelled) return;
        const fulfill = execs
          .filter((e) => e.prompt_type === 'fulfill' || e.output_schema?.name === 'citation_repair_package')
          .sort((a, b) => (b.executed_at || '').localeCompare(a.executed_at || ''));
        setFulfillExecutions(fulfill);
        if (fulfill.length > 0) {
          setGenForm((f) => (f.executionId ? f : { ...f, executionId: fulfill[0].id }));
        }
      })
      .catch(() => { if (!cancelled) setFulfillExecutions([]); });
    return () => { cancelled = true; };
  }, [showGenerateModal, genForm.deliverableType, campaignId]);

  // Auto-select the default layout template once per deliverable type (G-8).
  // Fires only when the type changes — so an explicit "No template" choice is
  // not immediately overridden.
  const lastAutoTemplateTypeRef = useRef<string | null>(null);
  useEffect(() => {
    if (!showGenerateModal) return;
    if (lastAutoTemplateTypeRef.current === genForm.deliverableType) return;
    const forType = deliverableTemplates.filter((t) => t.deliverable_type === genForm.deliverableType);
    if (forType.length === 0) return;
    const def = forType.find((t) => t.is_default) ?? forType[0];
    lastAutoTemplateTypeRef.current = genForm.deliverableType;
    setGenForm((f) => ({ ...f, templateId: def.id }));
  }, [showGenerateModal, genForm.deliverableType, deliverableTemplates]);

  // Prompts tab: fetch scope-matching prompt templates. Stage filtering is
  // applied client-side via STAGE_PROMPT_TYPES so the operator sees only
  // stage-relevant prompts for this campaign. Intelligence-scope campaigns
  // additionally filter by focus + kind (Migration 203) with a NULL fallback
  // so legacy/untyped templates remain visible.
  useEffect(() => {
    if (activeTab !== 'prompts' || !campaign) return;
    setPromptsLoading(true);
    const isIntelligence = campaign.scope === 'intelligence';
    const focus = campaign.intelligence_focus ?? undefined;
    const kind = campaign.intelligence_campaign_kind ?? undefined;
    // Fetch prompt templates + triage result in parallel. The triage result
    // (when decided) drives a "Recommended by Triage" section at the top of
    // the Compatible Prompts list — its detected signals map to specific
    // seek prompts (NAP drift → NAP Drift Audit, etc.) and its playbook
    // category maps to prompt template categories for broader fallback.
    const promptsPromise = marketingOpsService
      .listPromptTemplates({
        scope: campaign.scope,
        is_active: true,
        ...(isIntelligence && focus ? { intelligence_focus: focus } : {}),
        ...(isIntelligence && kind ? { intelligence_campaign_kind: kind } : {}),
        ...(isIntelligence && (focus || kind) ? { include_null_focus_kind: true } : {}),
      })
      .catch(() => [] as PromptTemplate[]);
    // Triage is a business-scope-only funnel — skip the fetch entirely for
    // category/city/intelligence scopes (the backend has no triage row for
    // them, so the request would always 404).
    const triagePromise = campaign.scope === 'business'
      ? marketingOpsService.getTriage(campaign.id).catch(() => null)
      : Promise.resolve(null);
    Promise.all([promptsPromise, triagePromise])
      .then(([templates, triage]) => {
        setPromptTemplates(templates);
        setTriageForPrompts(triage);
      })
      .finally(() => setPromptsLoading(false));
  }, [activeTab, campaign]);

  const handleSetHotProspect = async (isHot: boolean) => {
    try {
      await marketingOpsService.setHotProspect(campaignId, { isHot });
      await fetchCampaign();
    } catch (err: any) {
      setError(err.message || 'Failed to update hot prospect status');
    }
  };

  const handleClearDeprioritized = async () => {
    try {
      await marketingOpsService.clearDeprioritized(campaignId);
      await fetchCampaign();
    } catch (err: any) {
      setError(err.message || 'Failed to clear deprioritization');
    }
  };

  // ─── Proving-ground promotion ─────────────────────────────────────────
  // Opens the promote modal: pre-fills the PG signature from this campaign
  // and loads merge candidates — unparented intelligence campaigns in the
  // same market (same city+state, any category — the PG umbrella can span
  // ethnic sub-categories per spec §4.1).
  const openPromoteModal = async () => {
    if (!campaign) return;
    const pgLoc = campaign.city ? `${campaign.city}${campaign.state ? `, ${campaign.state}` : ''}` : '';
    setPgForm({
      title: [pgLoc, campaign.category, 'Proving Ground'].filter(Boolean).join(' '),
      category: campaign.category || '',
      city: campaign.city || '',
      state: campaign.state || '',
    });
    setPgMergeIds(new Set());
    setPgError(null);
    setPgModalOpen(true);
    setPgLoading(true);
    try {
      const { items } = await marketingOpsService.listCampaigns({ scope: 'intelligence', limit: 200 });
      const norm = (v?: string | null) => (v ?? '').trim().toLowerCase();
      setPgCandidates(
        items.filter((c) =>
          c.id !== campaign.id &&
          !c.parent_campaign_id &&
          // Only discovery prospect runs can merge — the server rejects
          // establishment runs (child_not_discovery_prospect_run): they
          // produce the market's profile, not prospects, so attaching one
          // would add a child no cockpit surface reads.
          (c.intelligence_campaign_kind ?? 'discovery') === 'discovery' &&
          ['emerging', 'competitive'].includes(c.intelligence_focus ?? 'emerging') &&
          norm(c.city) === norm(campaign.city) &&
          norm(c.state) === norm(campaign.state)
        ),
      );
    } catch {
      setPgCandidates([]);
    } finally {
      setPgLoading(false);
    }
  };

  const handlePromoteToProvingGround = async () => {
    if (!campaign) return;
    setPgSubmitting(true);
    setPgError(null);
    try {
      const res = await marketingOpsService.promoteToProvingGround(campaign.id, {
        title: pgForm.title || undefined,
        category: pgForm.category || undefined,
        city: pgForm.city || undefined,
        state: pgForm.state || undefined,
        mergeCampaignIds: [...pgMergeIds],
      });
      router.push(`/settings/admin/marketing-ops/proving-grounds/${res.provingGround.id}`);
    } catch (err: any) {
      setPgError(err.message || 'Failed to promote to proving ground');
      setPgSubmitting(false);
    }
  };

  const handleTransition = async (toStage: PipelineStage) => {
    // Scope guard: only business-scope campaigns may advance through pipeline
    // stages. Category/city/intelligence-scope campaigns are aggregate scans
    // and must not move through the sales pipeline. The backend enforces the
    // same guard (returns 400 validation_error); this client-side check
    // prevents the round-trip and surfaces an immediate message.
    if (campaign?.scope && campaign.scope !== 'business') {
      setError(`Stage transitions are only allowed for business-scope campaigns. This campaign has scope "${campaign.scope}". Manage it from the Non-Business Campaigns table on the Intelligence Profiles page.`);
      return;
    }
    // Soft stage-gate: seed → preview_built with incomplete contact data
    // prompts the operator to enrich or proceed. Cancel aborts the
    // transition. (The seed-stage sprint moved this edge — seek → seed
    // relies on the backend's best-effort GBP enrichment instead.)
    if (campaign?.stage === 'seed' && toStage === 'preview_built') {
      setReadinessChecking(true);
      try {
        const readiness = await marketingOpsService.getContactReadiness(campaignId);
        setContactReadiness(readiness);
        if (!readiness.complete) {
          setReadinessDialog({ toStage });
          return; // Wait for operator decision.
        }
      } catch {
        // Readiness check failed — proceed with transition (soft gate).
      } finally {
        setReadinessChecking(false);
      }
    }
    await runTransition(toStage);
  };

  const runTransition = async (toStage: PipelineStage, acknowledgeIncomplete = false) => {
    setTransitioning(true);
    try {
      await marketingOpsService.transitionStage(campaignId, {
        to_stage: toStage,
        trigger_type: 'manual',
        acknowledge_incomplete: acknowledgeIncomplete,
      });
      await fetchCampaign();
    } catch (err: any) {
      // Soft gate: required checklist steps incomplete — surface the list and
      // let the operator acknowledge and proceed (never hard-blocks).
      if (err?.code === 'checklist_incomplete' && Array.isArray(err?.incompleteSteps)) {
        setChecklistIncompleteDialog({ toStage, incompleteSteps: err.incompleteSteps });
      } else if (err?.code === 'business_analysis_required') {
        // Hard gate: preview_built needs a resolvable archetype, and there is no
        // back-edge (preview_built → seed is invalid) — so this is terminal
        // until the business analysis runs.
        setMissingAuditDialog({ toStage, message: err.message, action: err.action });
      } else if (err?.code === 'triage_decision_required') {
        // Hard gate: the audit fallback resolved an archetype but triage is
        // still undecided and no playbook lane is declared — the operator must
        // accept/override before Preview Built locks the lane in.
        setMissingAuditDialog({
          toStage,
          message: err.message,
          action: err.action,
          title: 'Blocked: triage not decided',
          ctaLabel: 'Decide triage',
          ctaTarget: 'triage',
        });
      } else {
        setError(err.message || 'Failed to transition stage');
      }
    } finally {
      setTransitioning(false);
      setReadinessDialog(null);
    }
  };

  const handleAcknowledgeIncomplete = async () => {
    if (!checklistIncompleteDialog) return;
    await runTransition(checklistIncompleteDialog.toStage, true);
    setChecklistIncompleteDialog(null);
  };

  const handleVerifyOperatingStatus = async () => {
    if (!verifyOutcome) {
      setVerifyError('Select a call outcome.');
      return;
    }
    setVerifyBusy(true);
    setVerifyError(null);
    try {
      await marketingOpsService.verifyOperatingStatus(campaignId, {
        outcome: verifyOutcome,
        source_url: verifySourceUrl.trim() || undefined,
        notes: verifyNotes.trim() || undefined,
      });
      setShowVerifyStatus(false);
      setVerifyOutcome('');
      setVerifySourceUrl('');
      setVerifyNotes('');
      await fetchCampaign();
    } catch (err: any) {
      setVerifyError(err.message || 'Failed to record operating status verification');
    } finally {
      setVerifyBusy(false);
    }
  };

  const handleEnrichFromDialog = async () => {
    setReadinessEnriching(true);
    try {
      await marketingOpsService.enrichContact(campaignId, { force: false });
      await fetchCampaign();
      // Re-check readiness after enrichment.
      const readiness = await marketingOpsService.getContactReadiness(campaignId);
      setContactReadiness(readiness);
      if (readiness.complete) {
        // Auto-proceed once enriched.
        setReadinessDialog(null);
        await runTransition('preview_built');
      }
    } catch (err: any) {
      setError(err.message || 'GBP enrichment failed');
    } finally {
      setReadinessEnriching(false);
    }
  };

  const handleGenerateDemo = async () => {
    setGeneratingDemo(true);
    try {
      const result = await marketingOpsService.generateDemoStorefront(campaignId);
      setDemoResult(result);
      await fetchCampaign();
    } catch (err: any) {
      setError(err.message || 'Failed to generate demo storefront');
    } finally {
      setGeneratingDemo(false);
    }
  };

  const handleLinkTenant = async () => {
    const tenantId = prompt('Enter the tenant ID to link this campaign to:');
    if (!tenantId?.trim()) return;
    setLinkingTenant(true);
    try {
      await marketingOpsService.linkTenant(campaignId, tenantId.trim());
      await fetchCampaign();
    } catch (err: any) {
      setError(err.message || 'Failed to link tenant');
    } finally {
      setLinkingTenant(false);
    }
  };

  const handleCopyDemoUrl = async () => {
    if (!demoResult) return;
    try {
      await navigator.clipboard.writeText(demoResult.demoUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard unavailable
    }
  };

  // Search-sweep copy — a Google-ready NAP query: exact-match business name
  // + full structured address + phone. One click and the operator can paste
  // it into a browser search to sweep listings for this business.
  const napSearchString = (() => {
    if (!campaign) return '';
    const street = [campaign.address_line1, campaign.address_line2].filter(Boolean).join(', ');
    const locality = [
      [campaign.address_city || campaign.city, campaign.address_state || campaign.state]
        .map((s) => s?.trim() ?? '')
        .filter((s) => s && s.toLowerCase() !== '__all__')
        .join(', '),
      campaign.address_zip,
    ]
      .filter(Boolean)
      .join(' ');
    const name = campaign.business_name || campaign.title;
    return [
      name ? `"${name}"` : null,
      [street, locality].filter(Boolean).join(', ') || null,
      campaign.phone,
    ]
      .filter(Boolean)
      .join(' ');
  })();

  const handleCopyNapSearch = async () => {
    if (!napSearchString) return;
    try {
      await navigator.clipboard.writeText(napSearchString);
      setNapCopied(true);
      setTimeout(() => setNapCopied(false), 2000);
    } catch {
      // clipboard unavailable
    }
  };

  const handleDelete = async () => {
    if (!confirm('Are you sure you want to delete this campaign?')) return;
    try {
      await marketingOpsService.deleteCampaign(campaignId);
      window.location.href = '/settings/admin/marketing-ops/campaigns';
    } catch (err: any) {
      setError(err.message || 'Failed to delete campaign');
    }
  };

  const formatCurrency = (cents: number | null) => cents != null ? `$${(cents / 100).toLocaleString()}` : '—';
  const formatDate = (date: string | null) => date ? new Date(date).toLocaleDateString() : '—';

  // Tabs fall into two groups — actionable surfaces first (work happens
  // here: enrich, verify, run, upload, generate), read-only views last
  // (navigation only). Overview leads because it's the landing tab and
  // carries actions; Project Plan heads the read-only group as the
  // prospect-level summary that links out to everything else.
  const actionableTabs: { key: Tab; label: string; count?: number }[] = [
    { key: 'overview', label: 'Overview' },
    { key: 'checklist', label: 'Checklist' },
    // Identity Packet — source-scored evidence ledger behind the seed
    // decision; actionable (seed create/verify). Business-scope only.
    ...((campaign?.scope === 'business') ? [{ key: 'identity' as Tab, label: 'Identity' }] : []),
    { key: 'prompts', label: 'Prompts' },
    { key: 'audits', label: 'Audits', count: campaign?.audits?.length },
    // Outreach Prep — business-scope campaigns only (Sprint 1).
    ...((campaign?.scope === 'business') ? [{ key: 'outreach-prep' as Tab, label: 'Outreach Prep' }] : []),
    // Outreach Kit tab — diagnostic gallery (screenshots + token + analytics)
    // plus the postal mailer composer (the gallery's print front-end).
    // Visible for all campaigns (operator can upload screenshots at preview_built+).
    { key: 'gallery', label: 'Outreach Kit' },
    // Cascade tab is review-pipeline only (Track A yes, Track B no).
    // Recovery-pipeline campaigns use RecoveryCascadeService instead.
    ...((campaign as any)?.pipeline === 'review' ? [{ key: 'cascade' as Tab, label: 'Cascade' }] : []),
    // Siblings tab — multi-archetype sibling campaigns (Sprint 3);
    // actionable (create sibling, cycle engagement).
    { key: 'siblings', label: 'Siblings' },
    { key: 'deliverables', label: 'Deliverables', count: deliverables.length },
  ];
  const readOnlyTabs: { key: Tab; label: string; count?: number }[] = [
    // Project Plan — the prospect-keyed cockpit (spec §13). Same plan for
    // every sibling; null-prospect campaigns show a singleton group.
    { key: 'plan', label: 'Project Plan' },
    { key: 'history', label: 'Stage History', count: campaign?.stage_history?.length },
    { key: 'lineage', label: 'Derived Campaigns', count: campaign?.children?.length },
    { key: 'files', label: 'Files', count: campaign?.files?.length },
  ];

  // Pipeline-aware stage stepper — recovery campaigns walk the recovery
  // machine (audit_identified → … → resolved_and_closed), not the review
  // funnel. Mirrors the API's pipelineFor(category, repair_track) dispatch.
  const isRecoveryPipeline =
    !!campaign && pipelineForCampaign(campaign.campaign_category ?? null, campaign.repair_track ?? null) === 'recovery';
  const stepperStages: readonly PipelineStage[] = isRecoveryPipeline ? RECOVERY_STAGES : PIPELINE_STAGES;

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-neutral-900">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {error && (
          <div className="mb-6 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 p-4">
            <p className="text-sm text-red-700 dark:text-red-400">{error}</p>
          </div>
        )}

        {/* Stage-gate readiness dialog — seek → preview_built with no phone/website */}
        {readinessDialog && (
          <div className="mb-6 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 p-4">
            <h3 className="text-sm font-semibold text-amber-800 dark:text-amber-300">Contact incomplete</h3>
            <p className="mt-1 text-sm text-amber-700 dark:text-amber-400">
              This campaign has no phone or website on file. Enriching from Google Business Profile now gives you the
              right outreach channel before building a preview. You can also proceed anyway.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleEnrichFromDialog}
                disabled={readinessEnriching}
                className="inline-flex items-center gap-1 rounded-md bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-700 disabled:opacity-50"
              >
                {readinessEnriching ? <RefreshCw className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
                Enrich from GBP
              </button>
              <button
                type="button"
                onClick={() => runTransition('preview_built')}
                disabled={transitioning}
                className="rounded-md bg-white dark:bg-neutral-700 px-3 py-1.5 text-xs font-medium text-gray-700 dark:text-gray-200 border border-gray-300 dark:border-neutral-600 hover:bg-gray-50 dark:hover:bg-neutral-600 disabled:opacity-50"
              >
                Proceed anyway
              </button>
              <button
                type="button"
                onClick={() => setReadinessDialog(null)}
                className="rounded-md px-3 py-1.5 text-xs font-medium text-gray-500 dark:text-gray-500 hover:text-gray-700 dark:hover:text-gray-200"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {checklistIncompleteDialog && (
          <div className="mb-6 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 p-4">
            <h3 className="text-sm font-semibold text-amber-800 dark:text-amber-300">
              Required checklist steps incomplete
            </h3>
            <p className="mt-1 text-sm text-amber-700 dark:text-amber-400">
              The campaign's playbook has required checklist steps that haven't been checked off yet.
              You can complete them on the Checklist tab, or acknowledge and proceed with the transition.
            </p>
            <ul className="mt-2 space-y-1">
              {checklistIncompleteDialog.incompleteSteps.map((s) => (
                <li key={s.id} className="text-xs text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                  <Circle className="w-3 h-3" /> {s.title}
                  {s.stage_tag && (
                    <span className="text-[9px] text-amber-600 dark:text-amber-400">({s.stage_tag.replace(/_/g, ' ')})</span>
                  )}
                </li>
              ))}
            </ul>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => { setActiveTab('checklist'); setChecklistIncompleteDialog(null); }}
                className="rounded-md bg-white dark:bg-neutral-700 px-3 py-1.5 text-xs font-medium text-gray-700 dark:text-gray-200 border border-gray-300 dark:border-neutral-600 hover:bg-gray-50 dark:hover:bg-neutral-600"
              >
                Go to Checklist
              </button>
              <button
                type="button"
                onClick={handleAcknowledgeIncomplete}
                disabled={transitioning}
                className="inline-flex items-center gap-1 rounded-md bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-700 disabled:opacity-50"
              >
                {transitioning ? <RefreshCw className="h-3 w-3 animate-spin" /> : null}
                Acknowledge &amp; proceed
              </button>
              <button
                type="button"
                onClick={() => setChecklistIncompleteDialog(null)}
                className="rounded-md px-3 py-1.5 text-xs font-medium text-gray-500 dark:text-gray-500 hover:text-gray-700 dark:hover:text-gray-200"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {missingAuditDialog && (
          <div className="mb-6 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 p-4">
            <h3 className="text-sm font-semibold text-red-800 dark:text-red-300">
              {missingAuditDialog.title ?? 'Blocked: no campaign archetype'}
            </h3>
            <p className="mt-1 text-sm text-red-700 dark:text-red-400">{missingAuditDialog.message}</p>
            {missingAuditDialog.action && (
              <p className="mt-1 text-xs text-red-700 dark:text-red-400">{missingAuditDialog.action}</p>
            )}
            <p className="mt-1 text-xs text-red-700 dark:text-red-400">
              preview_built has no route back to seed, so this must be fixed forward.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  if (missingAuditDialog.ctaTarget === 'triage') {
                    triageCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  } else {
                    setActiveTab('prompts');
                  }
                  setMissingAuditDialog(null);
                }}
                className="rounded-md bg-white dark:bg-neutral-700 px-3 py-1.5 text-xs font-medium text-gray-700 dark:text-gray-200 border border-gray-300 dark:border-neutral-600 hover:bg-gray-50 dark:hover:bg-neutral-600"
              >
                {missingAuditDialog.ctaLabel ?? 'Go to Prompts'}
              </button>
              <button
                type="button"
                onClick={() => setMissingAuditDialog(null)}
                className="rounded-md px-3 py-1.5 text-xs font-medium text-gray-500 dark:text-gray-500 hover:text-gray-700 dark:hover:text-gray-200"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <RefreshCw className="w-8 h-8 animate-spin text-gray-500" />
          </div>
        ) : campaign ? (
          <>
            {/* Header */}
            <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4 mb-6">
              <div className="min-w-0 grow basis-80">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 mb-1">
                  <h1 className="min-w-0 break-words text-2xl font-bold text-gray-900 dark:text-white">{displayCampaignTitle(campaign.title || campaign.business_name || campaign.category || campaign.city)}</h1>
                  {campaign.scope === 'business' && (
                    <FavoriteStar
                      active={isFavorite('campaign', campaign.id)}
                      busy={favBusy('campaign', campaign.id)}
                      onToggle={() => toggleFavorite('campaign', campaign.id)}
                      title={isFavorite('campaign', campaign.id) ? 'Remove from favorites' : 'Add to favorites'}
                    />
                  )}
                  <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-700 dark:bg-neutral-700 dark:text-gray-300 uppercase">
                    {campaign.scope}
                  </span>
                  {isCategoryRegulated(campaign.category, regulatedCategories) && (
                    <span
                      title="Regulated category — Google commerce surfaces are gated for this catalog; directory and storefront are unaffected"
                      className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300"
                    >
                      Regulated surface
                    </span>
                  )}
                  {campaign.scope === 'intelligence' && (campaign.intelligence_focus || campaign.intelligence_campaign_kind) && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-indigo-100 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-300">
                      {[campaign.intelligence_focus, campaign.intelligence_campaign_kind].filter(Boolean).join(' · ')}
                    </span>
                  )}
                  {campaign.seek_batch_id && (
                    <Link
                      href={`/settings/admin/directory/batches/${campaign.seek_batch_id}`}
                      title={`Seek batch ${campaign.seek_batch_id}`}
                      className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-sky-100 text-sky-700 dark:bg-sky-900/30 dark:text-sky-300 hover:bg-sky-200 dark:hover:bg-sky-900/50"
                    >
                      Batch
                    </Link>
                  )}
                  {campaign.archetype && (
                    <ArchetypeBadge archetype={campaign.archetype} showLabel />
                  )}
                  {campaign.isPrimarySibling === false && campaign.businessProspectId && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300">
                      Sibling
                    </span>
                  )}
                  <StageBadge stage={campaign.stage} size="md" />
                  {campaign.is_hot_prospect && !campaign.hot_prospect_deprioritized && (
                    <span
                      title={campaign.hot_prospect_reason ? `Hot prospect: ${campaign.hot_prospect_reason}${campaign.hot_prospect_set_at ? `\nSet: ${new Date(campaign.hot_prospect_set_at).toLocaleString()}` : ''}` : 'Hot prospect'}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-400"
                    >
                      <Flame className="w-3 h-3" />
                      Hot Prospect
                    </span>
                  )}
                  {campaign.hot_prospect_deprioritized && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-gray-200 text-gray-600 dark:bg-gray-700 dark:text-gray-500">
                      Deprioritized
                    </span>
                  )}
                  {campaign.demo_tenant_id && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-teal-100 text-teal-800 dark:bg-teal-900/30 dark:text-teal-400">
                      <Store className="w-3 h-3" />
                      Demo Active
                    </span>
                  )}
                </div>
                {campaign.title && (campaign.business_name || campaign.category || campaign.city) && (
                  <p className="break-words text-sm font-medium text-gray-700 dark:text-gray-300 mb-0.5">
                    {displayCampaignTitle(campaign.business_name || campaign.category || campaign.city)}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <p className="min-w-0 break-words text-sm text-gray-500 dark:text-gray-500">
                    {/* Canonical NAP display — structured business address fields
                        first, market scope as the fallback (non-business scopes
                        carry no address_* columns). */}
                    {campaign.scope} · {campaign.category} · {displayGeoPair(campaign.address_city || campaign.city, campaign.address_state || campaign.state, campaign.scope === 'intelligence')}{campaign.address_zip ? ` ${campaign.address_zip}` : ''}{campaign.neighborhood ? ` · ${campaign.neighborhood}` : ''}
                    {campaign.display_id && ` · ${campaign.display_id}`}
                  </p>
                  {napSearchString && (
                    <button
                      type="button"
                      onClick={handleCopyNapSearch}
                      title={`Copy a search-ready NAP query:\n${napSearchString}`}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] text-gray-500 dark:text-gray-500 border border-transparent hover:border-gray-300 dark:hover:border-neutral-600 hover:text-gray-600 dark:hover:text-gray-300"
                    >
                      <Copy className="w-3 h-3" />
                      {napCopied ? 'Copied!' : 'Copy search'}
                    </button>
                  )}
                </div>
                {(campaign.secondary_categories?.length ?? 0) > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                    <span className="text-xs text-gray-500 dark:text-gray-500">Secondary categories:</span>
                    {(campaign.secondary_categories ?? []).map((cat) => (
                      <span
                        key={cat}
                        className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-violet-50 text-violet-700 dark:bg-violet-900/30 dark:text-violet-300 border border-violet-200 dark:border-violet-800"
                      >
                        {cat}
                      </span>
                    ))}
                  </div>
                )}
                {campaign.parent_campaign && (
                  <p className="text-xs text-gray-500 dark:text-gray-500 mt-1">
                    Derived from{' '}
                    <Link
                      href={`/settings/admin/marketing-ops/campaigns/${campaign.parent_campaign.id}`}
                      className="text-violet-600 dark:text-violet-400 hover:underline"
                    >
                      {campaign.parent_campaign.title || campaign.parent_campaign.business_name || campaign.parent_campaign.category || campaign.parent_campaign.id}
                    </Link>
                    {' '}(parent · {campaign.parent_campaign.scope})
                  </p>
                )}
              </div>
              <div className="flex min-w-0 flex-wrap items-center gap-2 whitespace-nowrap">
                <button
                  onClick={handleGenerateDemo}
                  disabled={generatingDemo}
                  className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium text-teal-700 bg-white border border-teal-300 rounded-lg hover:bg-teal-50 dark:bg-neutral-800 dark:text-teal-400 dark:border-teal-800 dark:hover:bg-teal-900/20 disabled:opacity-50"
                >
                  <Store className={`w-4 h-4 ${generatingDemo ? 'animate-pulse' : ''}`} />
                  {generatingDemo ? 'Generating...' : campaign.demo_tenant_id ? 'Get Demo Link' : 'Demo Storefront'}
                </button>
                <Link
                  href={`/settings/admin/marketing-ops/communications?campaign=${encodeURIComponent(campaign.id)}`}
                  className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium text-violet-700 bg-white border border-violet-300 rounded-lg hover:bg-violet-50 dark:bg-neutral-800 dark:text-violet-400 dark:border-violet-800 dark:hover:bg-violet-900/20"
                  title="Open the Prospect Communications hub preloaded with this campaign's prospect"
                >
                  <MessageSquare className="w-4 h-4" />
                  Communications
                </Link>
                <Link
                  href="/settings/admin/marketing-ops/prompts"
                  className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium text-indigo-700 bg-white border border-indigo-300 rounded-lg hover:bg-indigo-50 dark:bg-neutral-800 dark:text-indigo-400 dark:border-indigo-800 dark:hover:bg-indigo-900/20"
                >
                  <FileText className="w-4 h-4" />
                  Prompt Library
                </Link>
                {/* Only discovery prospect runs (emerging / competitive focus)
                    may originate a proving ground — establishment and
                    gold-standards runs produce profiles, not prospects. */}
                {campaign.scope === 'intelligence' && !campaign.parent_campaign_id
                  && (campaign.intelligence_campaign_kind ?? 'discovery') === 'discovery'
                  && ['emerging', 'competitive'].includes(campaign.intelligence_focus ?? 'emerging') && (
                  <button
                    onClick={openPromoteModal}
                    title="Create (or merge into) a proving ground from this discovery run"
                    className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium text-violet-700 bg-white border border-violet-300 rounded-lg hover:bg-violet-50 dark:bg-neutral-800 dark:text-violet-400 dark:border-violet-800 dark:hover:bg-violet-900/20"
                  >
                    <FlaskConical className="w-4 h-4" />
                    Proving Ground
                  </button>
                )}
                {campaign.scope === 'intelligence' && campaign.parent_campaign &&
                  (campaign.parent_campaign.scope === 'city' || campaign.parent_campaign.scope === 'category') && (
                  <Link
                    href={`/settings/admin/marketing-ops/proving-grounds/${campaign.parent_campaign.id}`}
                    title="This discovery run is attached to a proving ground"
                    className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium text-violet-700 bg-violet-50 border border-violet-300 rounded-lg hover:bg-violet-100 dark:bg-violet-900/20 dark:text-violet-300 dark:border-violet-800"
                  >
                    <FlaskConical className="w-4 h-4" />
                    View Proving Ground
                  </Link>
                )}
                {/* Business-scope campaigns created from a prospect in a PG
                    promotion queue (Migration 262) — surface the same "View
                    Proving Ground" link as discovery runs. The backend resolves
                    the PG via the prospect queue entry's source_campaign_id. */}
                {campaign.scope === 'business' && campaign.proving_ground && (
                  <Link
                    href={`/settings/admin/marketing-ops/proving-grounds/${campaign.proving_ground.id}`}
                    title="This business was promoted from a proving ground worklist"
                    className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium text-violet-700 bg-violet-50 border border-violet-300 rounded-lg hover:bg-violet-100 dark:bg-violet-900/20 dark:text-violet-300 dark:border-violet-800"
                  >
                    <FlaskConical className="w-4 h-4" />
                    View Proving Ground
                  </Link>
                )}
                {!campaign.tenant_id && (
                  <button
                    onClick={handleLinkTenant}
                    disabled={linkingTenant}
                    className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 dark:bg-neutral-800 dark:text-gray-200 dark:border-neutral-700 dark:hover:bg-neutral-700 disabled:opacity-50"
                  >
                    <Link2 className="w-4 h-4" />
                    {linkingTenant ? 'Linking...' : 'Link Tenant'}
                  </button>
                )}
                <Link
                  href={`/settings/admin/marketing-ops/campaigns/${campaignId}/edit`}
                  className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 dark:bg-neutral-800 dark:text-gray-200 dark:border-neutral-700 dark:hover:bg-neutral-700"
                >
                  <Pencil className="w-4 h-4" />
                  Edit
                </Link>
                <button
                  onClick={handleDelete}
                  className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium text-red-600 bg-white border border-red-300 rounded-lg hover:bg-red-50 dark:bg-neutral-800 dark:border-red-800 dark:hover:bg-red-900/20"
                >
                  <Trash2 className="w-4 h-4" />
                  Delete
                </button>
                <button
                  onClick={fetchCampaign}
                  disabled={loading}
                  className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 dark:bg-neutral-800 dark:text-gray-200 dark:border-neutral-700 dark:hover:bg-neutral-700"
                >
                  <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            {/* Demo Storefront Result */}
            {demoResult && (
              <div className="bg-teal-50 dark:bg-teal-900/20 rounded-xl border border-teal-200 dark:border-teal-800 p-4 mb-6">
                <div className="flex items-center justify-between flex-wrap gap-3">
                  <div>
                    <p className="text-sm font-semibold text-teal-900 dark:text-teal-300">
                      Demo Storefront Active — {demoResult.template.replace(/_/g, ' ')} template
                    </p>
                    <p className="text-xs text-teal-700 dark:text-teal-400 mt-0.5">
                      Expires {new Date(demoResult.expiresAt).toLocaleDateString()} · share the demo URL with the prospect
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={handleCopyDemoUrl}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-800 bg-white border border-teal-300 rounded-lg hover:bg-teal-100 dark:bg-neutral-800 dark:text-teal-300 dark:border-teal-700"
                    >
                      <Copy className="w-3 h-3" />
                      {copied ? 'Copied!' : 'Copy Demo URL'}
                    </button>
                    <a
                      href={demoResult.demoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-600 rounded-lg hover:bg-teal-700"
                    >
                      <ExternalLink className="w-3 h-3" />
                      Open Demo
                    </a>
                    <Link
                      href={`/settings/admin/marketing-ops/campaigns/${campaignId}/demo`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-800 bg-white border border-teal-300 rounded-lg hover:bg-teal-100 dark:bg-neutral-800 dark:text-teal-300 dark:border-teal-700"
                    >
                      Preview
                    </Link>
                  </div>
                </div>
              </div>
            )}

            {/* Stage Pipeline — business-scope campaigns only.
                Non-business scopes (category/city/intelligence) are aggregate
                scans that don't move through the sales pipeline. Show an
                informational banner instead of the pipeline buttons. */}
            <div ref={pipelineRef} className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-4 mb-6 scroll-mt-4">
              {campaign.scope === 'business' ? (
                <>
                <div className="flex items-center gap-1 overflow-x-auto">
                  {stepperStages.map((stage, idx) => {
                    const currentIdx = stepperStages.indexOf(campaign.stage);
                    const isPast = idx < currentIdx;
                    const isCurrent = idx === currentIdx;
                    // Warning dot on preview_built when contact readiness is incomplete.
                    const showReadinessDot = stage === 'preview_built'
                      && (campaign.stage === 'seek' || campaign.stage === 'seed')
                      && contactReadiness != null
                      && !contactReadiness.complete;
                    // Focus-stage highlight (from ?focus=preview_built deep-link).
                    // Adds a pulsing ring so the operator sees which button to click.
                    const isFocused = focusedStage === stage;
                    return (
                      <div key={stage} className="flex items-center flex-shrink-0">
                        <button
                          onClick={() => handleTransition(stage)}
                          disabled={transitioning || isCurrent || readinessChecking}
                          className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors relative ${
                            isCurrent
                              ? 'bg-blue-600 text-white'
                              : isPast
                              ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 cursor-pointer hover:bg-blue-200'
                              : 'bg-gray-100 text-gray-600 dark:bg-neutral-700 dark:text-gray-300 cursor-pointer hover:bg-gray-200 dark:hover:bg-neutral-600'
                          } ${isFocused ? 'ring-2 ring-amber-400 ring-offset-1 dark:ring-offset-neutral-800 animate-pulse' : ''}`}
                        >
                          {STAGE_LABELS[stage]}
                          {showReadinessDot && (
                            <span
                              title="Contact data incomplete — stage-gate will prompt"
                              className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-amber-500 ring-1 ring-white dark:ring-neutral-800"
                            />
                          )}
                        </button>
                        {idx < stepperStages.length - 1 && (
                          <ChevronRight className="w-4 h-4 text-gray-300 dark:text-neutral-600 mx-0.5" />
                        )}
                      </div>
                    );
                  })}
                </div>
                {isRecoveryPipeline && (
                  <p className="mt-2 text-xs text-gray-500 dark:text-gray-500">
                    Recovery pipeline — manage owner intake, the resolution draft &amp; delivery in the{' '}
                    <Link
                      href={`/settings/admin/marketing-ops/recovery/${campaignId}`}
                      className="text-blue-600 dark:text-blue-400 hover:underline font-medium"
                    >
                      Recovery workspace
                    </Link>
                    . The owner intake link is minted automatically on Outreach Dispatched.
                  </p>
                )}
                </>
              ) : (
                <div className="flex items-center gap-3 text-sm text-gray-500 dark:text-gray-500">
                  <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-600 dark:bg-neutral-700 dark:text-gray-300 uppercase">
                    {campaign.scope} scope
                  </span>
                  <span>
                    Aggregate-scope campaigns don&apos;t move through the sales pipeline.
                    Manage this campaign from the{' '}
                    <Link
                      href="/settings/admin/marketing-ops/intelligence-profiles"
                      className="text-blue-600 dark:text-blue-400 hover:underline font-medium"
                    >
                      Non-Business Campaigns
                    </Link>{' '}
                    table.
                  </span>
                </div>
              )}
            </div>

            {/* Intelligent Triage Card — above the tabs, for seek/seed-stage
                business-scope campaigns. Triage is a per-business funnel
                (re-categorize + FITD fee + playbook); category/city-scope
                campaigns are aggregate scans with no single business to
                triage, so the card must not surface there. The backend
                evaluate path enforces the same scope guard.
                `seed` is included because the proving-ground preflight queue
                graduation can auto-advance seek → seed seconds after creation
                — before the operator ever sees the card — leaving a pending
                triage decision stranded (seed → seek is not a valid
                transition). Triage may still be decided during the seed
                wedge; once accepted/overridden the card shows the decided
                state. */}
            {(campaign.stage === 'seek' || campaign.stage === 'seed') && campaign.scope === 'business' && (
              <div ref={triageCardRef} className="scroll-mt-4">
                <IntelligentTriageCard campaign={campaign} onRefresh={fetchCampaign} />
              </div>
            )}

            {/* Tabs — two groups: actionables first, read-onlys last (a
                divider marks the split). Small screens get a grouped
                section dropdown; the md+ underline strip scrolls within
                itself instead of widening the page. */}
            <div className="mb-4">
              <select
                value={activeTab}
                onChange={(e) => setActiveTab(e.target.value as Tab)}
                aria-label="Campaign section"
                className="md:hidden w-full rounded-md border border-gray-300 dark:border-neutral-600 bg-white dark:bg-neutral-800 px-3 py-2 text-sm text-gray-900 dark:text-gray-100"
              >
                <optgroup label="Actions">
                  {actionableTabs.map((tab) => (
                    <option key={tab.key} value={tab.key}>
                      {tab.label}
                      {tab.count != null && tab.count > 0 ? ` (${tab.count})` : ''}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Read-only">
                  {readOnlyTabs.map((tab) => (
                    <option key={tab.key} value={tab.key}>
                      {tab.label}
                      {tab.count != null && tab.count > 0 ? ` (${tab.count})` : ''}
                    </option>
                  ))}
                </optgroup>
              </select>
              <div className="hidden md:flex items-center gap-1 border-b border-gray-200 dark:border-neutral-700 overflow-x-auto">
                {[...actionableTabs, null, ...readOnlyTabs].map((tab) =>
                  tab === null ? (
                    <div
                      key="group-divider"
                      aria-hidden="true"
                      className="mx-1 h-5 w-px shrink-0 self-center bg-gray-300 dark:bg-neutral-600"
                    />
                  ) : (
                    <button
                      key={tab.key}
                      onClick={() => setActiveTab(tab.key)}
                      className={`shrink-0 whitespace-nowrap px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
                        activeTab === tab.key
                          ? 'border-blue-600 text-blue-600 dark:text-blue-400 dark:border-blue-400'
                          : 'border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-500 dark:hover:text-gray-200'
                      }`}
                    >
                      {tab.label}
                      {tab.count != null && tab.count > 0 && (
                        <span className="ml-1.5 text-xs text-gray-500">({tab.count})</span>
                      )}
                    </button>
                  ),
                )}
              </div>
            </div>

            {/* Tab Content */}
            {activeTab === 'overview' && (
              <div className="space-y-4">
                {/* Business Contact card — visible before preview_built so the
                    operator has the right outreach channel at hand. */}
                <BusinessContactCard campaign={campaign} onEnriched={fetchCampaign} />
                {/* Operating Status Verification — surfaces when an audit /
                    Google reports the business as "permanently closed" and the
                    analyst couldn't verify. Operator calls the phone number on
                    file, records the outcome, and on "confirmed closed" the
                    campaign transitions to `dead`. Only shown for business-scope
                    campaigns in pre-paid stages (a paid campaign that turns out
                    to be closed needs a refund flow, not a kill switch). */}
                {campaign.scope === 'business'
                  && ['seek', 'seed', 'preview_built', 'shown'].includes(campaign.stage)
                  && (
                  <div className="rounded-xl border border-amber-200 dark:border-amber-900/40 bg-amber-50/40 dark:bg-amber-900/10 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
                        <div>
                          <h4 className="text-sm font-semibold text-amber-800 dark:text-amber-300">
                            Operating Status Verification
                          </h4>
                          <p className="mt-0.5 text-xs text-amber-700 dark:text-amber-400">
                            Use when an audit or Google reports this business as &quot;permanently closed.&quot; Call the phone number to verify before proceeding.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowVerifyStatus((v) => !v)}
                        className="shrink-0 inline-flex items-center gap-1.5 rounded-md bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-700"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        Verify Operating Status
                      </button>
                    </div>
                    {showVerifyStatus && (
                      <div className="mt-3 border-t border-amber-200 dark:border-amber-900/40 pt-3 space-y-3">
                        {campaign.phone ? (
                          <p className="text-xs text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                            <Phone className="w-3.5 h-3.5" />
                            Call:
                            <a href={`tel:${campaign.phone}`} className="font-mono font-semibold underline">
                              {campaign.phone}
                            </a>
                          </p>
                        ) : (
                          <p className="text-xs text-red-600 dark:text-red-400">
                            No phone number on file. Enrich from GBP on the Business Contact card above, or verify via another channel and record the outcome below.
                          </p>
                        )}
                        <div>
                          <span className="text-xs font-medium text-amber-800 dark:text-amber-300">Call outcome</span>
                          <div className="mt-1 flex flex-wrap gap-2">
                            {([
                              { value: 'confirmed_closed', label: 'Confirmed permanently closed', hint: 'Transitions campaign to Dead and silences linked seeds' },
                              { value: 'still_open', label: 'Still open (Google label wrong)', hint: 'Records a note only' },
                              { value: 'no_answer', label: 'No answer', hint: 'Records a note only' },
                            ] as { value: OperatingStatusOutcome; label: string; hint: string }[]).map((opt) => (
                              <button
                                key={opt.value}
                                type="button"
                                onClick={() => setVerifyOutcome(opt.value)}
                                title={opt.hint}
                                className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                                  verifyOutcome === opt.value
                                    ? 'bg-amber-600 text-white border-amber-600'
                                    : 'bg-white dark:bg-neutral-800 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/30'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <label className="block">
                            <span className="text-xs font-medium text-amber-800 dark:text-amber-300">Source URL (optional)</span>
                            <input
                              type="url"
                              value={verifySourceUrl}
                              onChange={(e) => setVerifySourceUrl(e.target.value)}
                              placeholder="https://www.google.com/maps/place/..."
                              className="mt-0.5 w-full px-2 py-1.5 text-sm border border-amber-300 dark:border-amber-800 rounded-md bg-white dark:bg-neutral-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-amber-500"
                            />
                          </label>
                          <label className="block">
                            <span className="text-xs font-medium text-amber-800 dark:text-amber-300">Notes (optional)</span>
                            <input
                              type="text"
                              value={verifyNotes}
                              onChange={(e) => setVerifyNotes(e.target.value)}
                              placeholder="e.g. Voicemail full, neighbor confirmed closed"
                              className="mt-0.5 w-full px-2 py-1.5 text-sm border border-amber-300 dark:border-amber-800 rounded-md bg-white dark:bg-neutral-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-amber-500"
                            />
                          </label>
                        </div>
                        {verifyError && (
                          <p className="text-xs text-red-600 dark:text-red-400">{verifyError}</p>
                        )}
                        {verifyOutcome === 'confirmed_closed' && (
                          <p className="text-xs text-amber-800 dark:text-amber-300">
                            This will transition the campaign to <strong>Dead</strong>, suppress any linked directory seeds (unpublishing their listings), and dismiss the prospect-queue row. Claimed seeds are left untouched. The campaign can be resurrected later if the business reopens.
                          </p>
                        )}
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={handleVerifyOperatingStatus}
                            disabled={verifyBusy || !verifyOutcome}
                            className="inline-flex items-center gap-1.5 rounded-md bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-700 disabled:opacity-50"
                          >
                            {verifyBusy ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Phone className="w-3.5 h-3.5" />}
                            Record outcome
                          </button>
                          <button
                            type="button"
                            onClick={() => { setShowVerifyStatus(false); setVerifyError(null); }}
                            className="rounded-md px-3 py-1.5 text-xs font-medium text-amber-700 dark:text-amber-400 hover:text-amber-900 dark:hover:text-amber-200"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
                {/* Channel Readiness — shows email/phone/social/website availability
                    + cascade readiness indicator with status CTAs (Cascade tab
                    jump for review pipeline; enrich/edit actions when degraded). */}
                <ChannelReadinessWidget
                  campaignId={campaign.id}
                  campaign={campaign}
                  onOpenCascade={
                    (campaign as any)?.pipeline === 'review'
                      ? () => setActiveTab('cascade')
                      : undefined
                  }
                  onEnriched={fetchCampaign}
                  onContactLogged={fetchCampaign}
                  announceSeed={announceSeed}
                  onAnnounceEmailSent={fetchCampaign}
                />
                {/* Repair Track Panel — only for profile_repair campaigns.
                    Shows triage status + Switch Track action. */}
                <RepairTrackPanel campaign={campaign} onRefresh={fetchCampaign} />
                {/* Repair Briefing Card — per-issue seek execution rendered as
                    a structured briefing (scope, impact, pitch, risks). Only
                    renders when a profile_repair_audit execution exists. */}
                {repairExecution && (
                  <RepairBriefingCard execution={repairExecution} campaignId={campaignId} />
                )}
                {/* Website Gap Briefing Panel — the PB-08 / A7 counterpart of
                    RepairTrackPanel. Dual execution (AI run / external bridge)
                    for the Website Positioning Audit plus the audit rendered
                    as the briefing body. Gates itself on isWebsiteGapCampaign —
                    PB-08 shares campaign_category='profile_repair' but has no
                    repair track. */}
                <WebsiteGapBriefingPanel campaign={campaign} onRefresh={fetchCampaign} />
                {/* Website Build Execution — the PB-08 post-decision tracker,
                    the counterpart of RepairExecutionCard for the website-gap
                    motion. Renders once a build scope is confirmed: delivery
                    mode (dfy/diy, scope-gated), linked seed + sibling-attach
                    path, preview storefront, website_build intake, checklist
                    progress. Self-gates on isWebsiteGapCampaign + decision. */}
                <WebsiteBuildExecutionCard campaign={campaign} onRefresh={fetchCampaign} />
                {/* Archetype Briefing — the routed sibling's briefing home.
                    Composes a profile_repair_audit-shaped seek from the
                    deterministic archetype extract of the shared
                    business_analysis audit (the same facts this sibling's
                    report chapter renders). Self-silences unless the declared
                    archetype maps to a briefing template — A5/A7 keep
                    RepairTrackPanel / WebsiteGapBriefingPanel. */}
                <ArchetypeBriefingPanel campaign={campaign} onRefresh={fetchCampaign} />
                {/* Engagement Brief — the Pass-2 spine's inline home (the
                    play: hook, pains, assets, capability fits, gates). Dual
                    execution like ArchetypeBriefingPanel; the landed
                    engagement_brief audit renders through the same card the
                    Audits tab uses. Self-silences off business scope. */}
                <EngagementBriefPanel campaign={campaign} onRefresh={fetchCampaign} />
                {/* Owner Report — the shareable Business Visibility Report
                    home (§5.5a). Standalone on the overview so EVERY business
                    sibling gets it regardless of stage — a Seed-stage A5 with
                    no visible triage UI still has its report. Self-silences
                    when no sibling audit can produce a chapter; defaults to
                    this campaign's own chapter via chapter_campaigns. */}
                {campaign.scope === 'business' && (
                  <OwnerReportSection campaign={campaign} />
                )}
                {/* Website Positioning Briefing — the PB-08 / A7 audit rendered
                    as a briefing (presence verdict, conversion-framed issues,
                    recommended build, outreach ammunition). Reuses the same
                    card as the Audits tab so both surfaces read identically.
                    Only renders when a website_positioning audit exists on a
                    NON-website-gap campaign — on PB-08 the audit renders inside
                    WebsiteGapBriefingPanel above. */}
                {(() => {
                  if (isWebsiteGapCampaign(campaign)) return null;
                  const websiteAudit = (campaign.audits ?? []).find(
                    (a: Audit) => a.platform === 'website_positioning' && a.audit_data,
                  );
                  return websiteAudit ? (
                    <WebsitePositioningAuditCard audit={websiteAudit} campaignId={campaignId} />
                  ) : null;
                })()}
                {/* Repair Execution Card — Track A package configuration +
                    per-platform verification tracking (W2/W7). Only renders
                    for profile_repair campaigns. */}
                <RepairExecutionCard campaign={campaign} onRefresh={fetchCampaign} />
                {/* Delivery lane — the DFY/DIY fork for the review (PB-02) and
                    recovery (PB-04) motions. `campaign.pipeline` picks the lane;
                    the website lane keeps its own home (WebsiteBuildExecutionCard,
                    scope-gated). Self-silences outside a business-scope lane. */}
                <LaneDeliveryModePanel campaign={campaign} onRefresh={fetchCampaign} />
                {/* Outreach & Follow-Up card — only for business-scope campaigns
                    in outreach stages (preview_built/shown/paid). */}
                {campaign.scope === 'business'
                  && ['preview_built', 'shown', 'paid'].includes(campaign.stage)
                  && (
                    <OutreachFollowUpCard campaign={campaign} onLogged={fetchCampaign} />
                  )}
                {/* Review Response Pipeline — per-platform review response tracking
                    with staged progression (Google → Yelp → Facebook) and follow-up gating. */}
                {campaign.scope === 'business' && (
                  <ReviewResponsePipelineCard campaignId={campaign.id} onRefresh={fetchCampaign} />
                )}
                {/* Curated Public Reviews — analyst/AI curation of verbatim
                    third-party reviews projected onto the linked seed's place,
                    directory, and storefront surfaces. */}
                {campaign.scope === 'business' && (
                  <CuratedPublicReviewsPanel
                    campaignId={campaign.id}
                    onNotice={(text, tone) => setModalNotice({ text, tone })}
                  />
                )}
                {/* Deliverable Construction link — visible once the campaign is paid.
                    Opens the post-payment workspace: owner voice calibration, batch
                    review response generation, recovery playbook, and render. */}
                {campaign.scope === 'business'
                  && ['paid', 'delivered'].includes(campaign.stage)
                  && (
                    <Link
                      href={`/settings/admin/marketing-ops/deliverables/${campaign.id}`}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-md border border-indigo-300 text-indigo-700 dark:border-indigo-700 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/20"
                    >
                      Deliverable Construction →
                    </Link>
                  )}
                {/* Hot-prospect override controls (Sprint 3) */}
                {campaign.scope === 'business' && (
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      onClick={() => handleSetHotProspect(!campaign.is_hot_prospect)}
                      className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-md border ${
                        campaign.is_hot_prospect
                          ? 'border-orange-300 text-orange-700 dark:border-orange-700 dark:text-orange-400 hover:bg-orange-50 dark:hover:bg-orange-900/20'
                          : 'border-gray-300 text-gray-600 dark:border-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800'
                      }`}
                    >
                      <Flame className="w-3 h-3" />
                      {campaign.is_hot_prospect ? 'Mark not hot' : 'Mark hot'}
                    </button>
                    {campaign.hot_prospect_deprioritized && (
                      <button
                        onClick={handleClearDeprioritized}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-md border border-blue-300 text-blue-700 dark:border-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/20"
                      >
                        Resume auto-follow-ups
                      </button>
                    )}
                  </div>
                )}
                <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-6">
                {/* Scope-conditional primary content */}
                {campaign.scope === 'category' ? (
                  <CategoryOverviewSection campaign={campaign} />
                ) : campaign.scope === 'city' ? (
                  <>
                    <CityOverviewSection campaign={campaign} />
                    {cityScanExecutionId && (
                      <div className="mt-4">
                        <SyncReportCard
                          executionId={cityScanExecutionId}
                          campaignId={campaignId}
                          onRefresh={fetchCampaign}
                        />
                      </div>
                    )}
                  </>
                ) : campaign.scope === 'intelligence' && campaign.intelligence_campaign_kind === 'establishment' ? (
                  <IntelligenceEstablishmentPanel campaign={campaign} />
                ) : campaign.scope === 'intelligence' && campaign.intelligence_focus === 'gold_standards' ? (
                  <div className="space-y-4">
                    <GoldStandardDiscoveryPanel campaign={campaign} audits={campaign.audits ?? []} />
                  </div>
                ) : campaign.scope === 'intelligence' && campaign.intelligence_focus === 'bronze_standards' ? (
                  <div className="space-y-4">
                    <BronzeStandardDiscoveryPanel campaign={campaign} />
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    <DetailField label="Contact Method" value={campaign.contact_method} />
                    <DetailField label="Contact Info" value={campaign.contact_info} />
                    <DetailField label="Assigned To" value={staffDisplayName(staffUsers, campaign.assigned_to)} />
                    <DetailField label="GBP Claimed" value={campaign.gbp_claimed != null ? (campaign.gbp_claimed ? 'Yes' : 'No') : null} />
                    <DetailField label="Unaddressed Reviews" value={campaign.unaddressed_reviews?.toString()} />
                    <DetailField label="Last Review Date" value={formatDate(campaign.last_review_date)} />
                    <DetailField label="Has Website" value={campaign.has_website} />
                    <DetailField label="NAP Consistent" value={campaign.nap_consistent != null ? (campaign.nap_consistent ? 'Yes' : 'No') : null} />
                    <DetailField label="Pain Score" value={campaign.pain_score?.toString()} />
                    <DetailField label="Estimated Tier" value={campaign.estimated_tier} />
                    <DetailField label="Estimated Fee" value={formatCurrency(campaign.estimated_fee_cents)} />
                    <DetailField label="Amount Paid" value={formatCurrency(campaign.amount_paid_cents)} />
                    <DetailField label="Retainer Status" value={campaign.retainer_status} />
                    <DetailField label="Retainer Amount" value={formatCurrency(campaign.retainer_amount_cents)} />
                    <DetailField label="Retainer Start" value={formatDate(campaign.retainer_start_date)} />
                    <DetailField label="Package Delivered" value={campaign.package_delivered} />
                    <DetailField label="Date Entered" value={formatDate(campaign.date_entered)} />
                    <DetailField label="Date Paid" value={formatDate(campaign.date_paid)} />
                  </div>
                )}

                {/* Pricing & Payment — business scope always; non-business only when tenant-linked */}
                {(campaign.scope === 'business' || campaign.tenant_id) && (
                <div className="mt-6 pt-4 border-t border-gray-200 dark:border-neutral-700">
                  <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">Pricing & Payment</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    <DetailField label="Package Price" value={formatCurrency(campaign.package_price_cents ?? null)} />
                    <DetailField label="Service Category" value={campaign.service_category?.replace(/_/g, ' ') ?? null} />
                    <DetailField label="Coupon Code" value={campaign.coupon_code ?? null} />
                    <DetailField label="Subscription Tier ID" value={campaign.subscription_tier_id ?? null} />
                  </div>
                  {revenue.length > 0 && (
                    <div className="mt-4">
                      <h4 className="text-xs font-medium text-gray-500 dark:text-gray-500 mb-2">Revenue Records</h4>
                      <div className="space-y-2">
                        {revenue.map((rev) => (
                          <div key={rev.id} className="flex items-center justify-between border border-gray-200 dark:border-neutral-700 rounded-lg p-3">
                            <div className="flex items-center gap-3">
                              <span className="text-sm font-medium text-gray-900 dark:text-white">{formatCurrency(rev.amount_cents)}</span>
                              {rev.discount_cents > 0 && (
                                <span className="text-xs text-green-600 dark:text-green-400">-{formatCurrency(rev.discount_cents)} discount</span>
                              )}
                              <span className="text-xs text-gray-500">{rev.gateway_type}</span>
                              {rev.service_category && (
                                <span className="text-xs text-gray-500">{rev.service_category.replace(/_/g, ' ')}</span>
                              )}
                            </div>
                            <div className="flex items-center gap-3">
                              <span className="text-xs text-gray-500">{new Date(rev.recorded_at).toLocaleDateString()}</span>
                              <a
                                href={marketingPayPublicService.getReceiptUrl(campaignId)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs text-blue-600 dark:text-blue-400 hover:underline"
                              >
                                <Download className="w-3 h-3" />
                                Receipt
                              </a>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
                )}

                {/* Customer Account (§8.2) — claimed customer + send alert action */}
                <div className="mt-6 pt-4 border-t border-gray-200 dark:border-neutral-700">
                  <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">Customer Account</h3>
                  {campaign.customer_id ? (
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 text-sm text-green-700 dark:text-green-400">
                          <Circle className="w-2 h-2 fill-current" />
                          Claimed
                        </span>
                        <span className="text-xs text-gray-500 font-mono">{campaign.customer_id}</span>
                      </div>
                      <a
                        href={`/settings/admin/crm/broadcast/marketing`}
                        className="inline-flex items-center gap-1.5 text-xs text-blue-600 dark:text-blue-400 hover:underline"
                        onClick={(e) => {
                          e.preventDefault();
                          // Quick send: pre-fill campaign target via the broadcast page
                          window.location.href = `/settings/admin/crm/broadcast/marketing?campaignId=${campaignId}&businessName=${encodeURIComponent(campaign.business_name || '')}`;
                        }}
                      >
                        <Send className="w-3 h-3" />
                        Send Alert
                      </a>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-gray-500 dark:text-gray-500">
                        {campaign.date_paid ? 'Payment received — no account yet' : 'No customer account (not claimed)'}
                      </span>
                      {campaign.date_paid && (
                        <button
                          onClick={async () => {
                            try {
                              await marketingOpsService.sendClaimInvite(campaignId);
                              alert('Claim invite sent to ' + (campaign.email || 'the campaign email'));
                            } catch (err) {
                              alert('Failed to send claim invite: ' + (err instanceof Error ? err.message : 'unknown error'));
                            }
                          }}
                          className="inline-flex items-center gap-1.5 text-xs text-blue-600 dark:text-blue-400 hover:underline"
                        >
                          <Send className="w-3 h-3" />
                          Send Claim Invite
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Conversion (Tenant Prospecting Channel) */}
                <div className="mt-6 pt-4 border-t border-gray-200 dark:border-neutral-700">
                  <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">Conversion</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    <DetailField label="Campaign Origin" value={campaign.campaign_origin ?? 'prospect'} />
                    <DetailField label="First Touch" value={campaign.first_touch_source?.replace(/_/g, ' ')} />
                    <DetailField label="Last Touch" value={campaign.last_touch_source?.replace(/_/g, ' ')} />
                    <DetailField label="Tenant Onboarded" value={formatDate(campaign.date_tenant_onboarded ?? null)} />
                    <div>
                      <dt className="text-xs font-medium text-gray-500 dark:text-gray-500">Linked Tenant</dt>
                      <dd className="text-sm mt-0.5">
                        {campaign.tenant_id ? (
                          <div className="flex flex-col gap-0.5">
                            <Link href={`/t/${campaign.tenant_id}/settings/tenant`} className="text-teal-600 dark:text-teal-400 hover:underline">
                              {campaign.tenant_id}
                            </Link>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                              {linkedListing?.slug && (
                                <>
                                  <Link
                                    href={getDirectoryListingUrl(linkedListing)}
                                    className="inline-flex items-center gap-1 text-teal-600 dark:text-teal-400 hover:underline"
                                  >
                                    <ExternalLink className="w-3 h-3" />
                                    Place preview
                                  </Link>
                                  <span className="text-gray-300 dark:text-neutral-600">·</span>
                                </>
                              )}
                              <Link href={`/t/${campaign.tenant_id}/settings/directory`} className="text-blue-600 dark:text-blue-400 hover:underline">
                                Directory categories
                              </Link>
                              <span className="text-gray-300 dark:text-neutral-600">·</span>
                              <Link href={`/t/${campaign.tenant_id}/settings/hours`} className="text-blue-600 dark:text-blue-400 hover:underline">
                                Hours
                              </Link>
                              <span className="text-gray-300 dark:text-neutral-600">·</span>
                              <Link href={`/t/${campaign.tenant_id}/settings/branding`} className="text-blue-600 dark:text-blue-400 hover:underline">
                                Branding
                              </Link>
                            </div>
                          </div>
                        ) : (
                          <span className="text-gray-900 dark:text-white">—</span>
                        )}
                      </dd>
                    </div>
                    <DetailField label="Demo Tenant" value={campaign.demo_tenant_id ?? null} />
                  </div>
                </div>

                {/* Spawned Place Listings — directory presence seeds created
                    from this campaign (audit tab "Add to place listing" or the
                    proving-ground seeding flow). The audit card only surfaces the
                    seed link during the initial create; this section makes it
                    reachable on every later visit, like siblings / derived
                    campaigns. */}
                {spawnedSeeds.length > 0 && (
                  <div className="mt-6 pt-4 border-t border-gray-200 dark:border-neutral-700">
                    <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3 flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-green-500" />
                      Spawned Place Listings
                    </h3>
                    <div className="space-y-2">
                      {spawnedSeeds.map((seed) => {
                        const claimed = !!seed.claimedAt;
                        const published = !!seed.publishedAt;
                        const statusLabel = claimed
                          ? 'Claimed'
                          : published
                            ? 'Published'
                            : (seed.status || 'pending').replace(/_/g, ' ');
                        return (
                          <div
                            key={seed.seedId}
                            className="flex items-center justify-between gap-3 rounded-lg border border-gray-200 dark:border-neutral-700 p-3"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="flex-shrink-0 w-8 h-8 rounded-lg bg-green-50 dark:bg-green-900/20 flex items-center justify-center">
                                <MapPin className="w-4 h-4 text-green-600 dark:text-green-400" />
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-medium text-sm text-gray-900 dark:text-white truncate">
                                    {seed.businessName || 'Unnamed listing'}
                                  </span>
                                  <span className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                    claimed
                                      ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300'
                                      : published
                                        ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300'
                                        : 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300'
                                  }`}>
                                    {statusLabel}
                                  </span>
                                  {seed.linkRole !== 'primary' && (
                                    <span className="inline-block rounded px-1.5 py-0.5 text-[10px] font-medium bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300">
                                      {seed.linkRole}
                                    </span>
                                  )}
                                  {seed.napMatchConfidence && seed.napMatchConfidence !== 'none' && (
                                    <span className="text-[10px] text-gray-500">
                                      NAP: {seed.napMatchConfidence}
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-2 mt-0.5 text-xs">
                                  <Link
                                    href={`/settings/admin/directory/presence-seeds/${seed.seedId}`}
                                    className="text-gray-500 hover:text-gray-700 dark:text-gray-500 dark:hover:text-gray-200 hover:underline"
                                  >
                                    seed
                                  </Link>
                                  {/* Public preview only for live seeds — a
                                      suppressed (retired) child is kept off,
                                      and an unpublished listing 404s. */}
                                  {seed.publicUrl && seed.isPublished && seed.status !== 'suppressed' && (
                                    <>
                                      <span className="text-gray-300 dark:text-neutral-600">·</span>
                                      <a
                                        href={seed.publicUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-0.5 text-teal-600 dark:text-teal-400 hover:underline"
                                      >
                                        <ExternalLink className="w-3 h-3" />
                                        Place preview
                                      </a>
                                    </>
                                  )}
                                  {/* Seed-report preview — the claim-funnel
                                      report the owner sees. Report-published
                                      ≠ listing-published, so the link shows
                                      whenever the seed exists. */}
                                  <span className="text-gray-300 dark:text-neutral-600">·</span>
                                  <a
                                    href={`/seed-report/${seed.seedId}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-0.5 text-sky-600 dark:text-sky-400 hover:underline"
                                  >
                                    <ExternalLink className="w-3 h-3" />
                                    Report
                                  </a>
                                  <span className="text-gray-300 dark:text-neutral-600">·</span>
                                  <Link
                                    href={`/settings/admin/directory/presence-seeds/${seed.seedId}?sync=${campaign.id}`}
                                    className="inline-flex items-center gap-0.5 text-blue-600 dark:text-blue-400 hover:underline"
                                  >
                                    <RefreshCw className="w-3 h-3" />
                                    Sync
                                  </Link>
                                  {/* Send email — the announce-queue action,
                                      per seed, for seeds that never reach the
                                      queue (no announce_scheduled marker). */}
                                  {!claimed && seed.status !== 'suppressed' && (
                                    <>
                                      <span className="text-gray-300 dark:text-neutral-600">·</span>
                                      <SeedAnnounceEmailAction
                                        seedId={seed.seedId}
                                        businessName={seed.businessName}
                                        variant="link"
                                      />
                                    </>
                                  )}
                                  <span className="text-gray-300 dark:text-neutral-600">·</span>
                                  <span className="text-gray-500">
                                    {new Date(seed.createdAt).toLocaleDateString()}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* §7.3 — chain Locations card: a linked seed's chain group,
                    read-only on the marketing surface. "Build sibling
                    campaigns" groups every location's campaign under one
                    business_prospect_id for outreach. */}
                {chainGroups.map((g) => {
                  const linkedSeedIds = new Set(spawnedSeeds.map((s) => s.seedId));
                  const siblingsWithoutCampaign = g.members.filter((m) => !linkedSeedIds.has(m.seedId));
                  return (
                    <div key={g.chainGroupId} className="mt-6 pt-4 border-t border-gray-200 dark:border-neutral-700">
                      <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3 flex items-center gap-1.5">
                        <Network className="w-3.5 h-3.5 text-indigo-500" />
                        Locations — {g.displayName || 'chain group'} ({g.members.length})
                        <span className={`ml-1 inline-block rounded px-1.5 py-0.5 text-[10px] font-medium ${
                          g.status === 'org_linked'
                            ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300'
                            : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-300'
                        }`}>
                          {g.status.replace(/_/g, ' ')}
                        </span>
                      </h3>
                      <div className="space-y-2">
                        {g.members.map((m) => (
                          <div
                            key={m.seedId}
                            className="flex items-center justify-between gap-3 rounded-lg border border-gray-200 dark:border-neutral-700 p-3"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="flex-shrink-0 w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-900/20 flex items-center justify-center">
                                <MapPin className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-medium text-sm text-gray-900 dark:text-white truncate">
                                    {m.businessName}
                                  </span>
                                  {linkedSeedIds.has(m.seedId) && (
                                    <span className="inline-block rounded px-1.5 py-0.5 text-[10px] font-medium bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300">
                                      this campaign
                                    </span>
                                  )}
                                  <span className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                    m.claimed
                                      ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300'
                                      : 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300'
                                  }`}>
                                    {m.claimed ? 'claimed' : m.status.replace(/_/g, ' ')}
                                  </span>
                                </div>
                                <div className="text-xs text-gray-500 mt-0.5">
                                  {m.city}{m.state ? `, ${m.state}` : ''}
                                  {' · '}
                                  <Link
                                    href={`/settings/admin/directory/presence-seeds/${m.seedId}`}
                                    className="hover:underline text-gray-500 hover:text-gray-700 dark:hover:text-gray-200"
                                  >
                                    seed
                                  </Link>
                                </div>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                      {siblingsWithoutCampaign.length > 0 && (
                        <div className="mt-3">
                          <button
                            onClick={() => handleBuildChainCampaigns(g.chainGroupId)}
                            disabled={buildingChainCampaigns === g.chainGroupId}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-700 rounded-lg hover:bg-indigo-50 dark:hover:bg-indigo-900/30 disabled:opacity-50"
                            title="Create a sibling campaign for every location without one, grouped under this prospect"
                          >
                            <Megaphone className="w-3.5 h-3.5" />
                            {buildingChainCampaigns === g.chainGroupId
                              ? 'Building…'
                              : `Build sibling campaigns (${siblingsWithoutCampaign.length} location${siblingsWithoutCampaign.length === 1 ? '' : 's'} without)`}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
                {campaign.notes && (
                  <div className="mt-6 pt-4 border-t border-gray-200 dark:border-neutral-700">
                    <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">Notes</h3>
                    <p className="text-sm text-gray-600 dark:text-gray-500 whitespace-pre-wrap">{campaign.notes}</p>
                  </div>
                )}
                </div>
              </div>
            )}

            {activeTab === 'audits' && (() => {
              const audits = campaign.audits ?? [];
              // Foundation lanes — the two most critical prompts are runnable
              // in place on this tab; the run controls live on the LATEST real
              // audit of each platform (queue-promotion stub rows don't count),
              // or on an empty-state lane when the platform has no audit yet.
              const latestRealBusinessAuditId = audits.find(
                (a: Audit) => a.platform === 'business_analysis' && a.audit_data && !isStubBusinessAnalysisAudit(a),
              )?.id ?? null;
              const latestCategoryIdAuditId = audits.find(
                (a: Audit) => a.platform === 'category_identification' && a.audit_data,
              )?.id ?? null;
              const isBusinessScope = campaign.scope === 'business';
              return (
              <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-6">
                {isBusinessScope && (
                  <div className="mb-4 space-y-3">
                    {!latestRealBusinessAuditId && (
                      <AuditRunPanel
                        campaign={campaign}
                        templateId="mpt-seed-seek-001"
                        schemaName="business_analysis"
                        icon={<FileText className="w-5 h-5 text-indigo-500" />}
                        title="Business Audit"
                        subtitle="No audit yet — the foundation every downstream prompt reads from."
                        emptyCopy="Run the audit or import an external result to land the first business_analysis audit row."
                        showRunControls
                        onRefresh={fetchCampaign}
                      />
                    )}
                    {!latestCategoryIdAuditId && (
                      <AuditRunPanel
                        campaign={campaign}
                        templateId="mpt-seed-category-identification-001"
                        schemaName="category_identification"
                        icon={<Sparkles className="w-5 h-5 text-cyan-500" />}
                        title="Category Identification"
                        subtitle="No audit yet — identifies the categories this business should rank under."
                        emptyCopy="Run the audit or import an external result to land the first category_identification audit row."
                        showRunControls
                        onRefresh={fetchCampaign}
                      />
                    )}
                  </div>
                )}
                {(campaign.audits ?? []).some((a: Audit) => a.inherited) && (
                  <div className="mb-4 rounded-lg border border-purple-200 dark:border-purple-800 bg-purple-50 dark:bg-purple-900/20 p-3">
                    <p className="text-xs text-purple-700 dark:text-purple-300">
                      This is a non-primary sibling. Audits marked &ldquo;inherited&rdquo; come from
                      the primary sibling campaign — both share the same business prospect. Audits
                      without the mark were generated on this campaign.
                    </p>
                  </div>
                )}
                {(campaign.audits ?? []).length === 0 ? (
                  // On business scope the foundation lanes above already say
                  // "no audit yet" with a run path — the bare line would repeat it.
                  !isBusinessScope && <p className="text-center text-gray-500 py-8">No audits recorded yet.</p>
                ) : (
                  <div className="space-y-3">
                    {(campaign.audits ?? []).map((audit: Audit) => (
                      <div key={audit.id} id={`audit-${audit.id}`}
                        className="scroll-mt-4 rounded-lg [:target]:p-2 [:target]:ring-2 [:target]:ring-blue-400/70">
                        {audit.inherited && (
                          <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-purple-600 dark:text-purple-400">
                            Inherited from primary sibling
                          </p>
                        )}
                        <div className="mb-1 flex items-center justify-between">
                          {audit.platform === 'business_analysis' ? (
                            audit.is_controlling ? (
                              <span className="inline-flex items-center gap-1 rounded bg-teal-50 dark:bg-teal-900/30 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-teal-700 dark:text-teal-300">
                                Controlling audit — feeds the project plan
                              </span>
                            ) : (
                              <span className="text-[10px] text-gray-500 dark:text-gray-500">
                                Newest audit feeds the project plan by default
                              </span>
                            )
                          ) : (
                            <span />
                          )}
                          <div className="flex items-center gap-3">
                            {audit.platform === 'business_analysis' && (
                              <button
                                type="button"
                                disabled={controllingAuditBusy !== null}
                                onClick={() => setControllingAudit(audit.is_controlling ? null : audit.id)}
                                className="text-[10px] font-medium text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-50"
                              >
                                {audit.is_controlling ? 'Clear override' : 'Set as controlling'}
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={purgingAudit !== null}
                              onClick={() => purgeAudit(audit)}
                              className="text-[10px] font-medium text-red-500 dark:text-red-400 hover:underline disabled:opacity-50"
                            >
                              {purgingAudit === audit.id ? 'Purging…' : 'Purge'}
                            </button>
                          </div>
                        </div>
                        {audit.platform === 'city_category_analysis' && audit.audit_data ? (
                        <CityCategoryAnalysisAuditCard key={audit.id} audit={audit} campaignId={campaignId} />
                      ) : audit.platform === 'category_analysis' && audit.audit_data ? (
                        <CategoryAnalysisAuditCard key={audit.id} audit={audit} campaignId={campaignId} />
                      ) : audit.platform === 'business_analysis' && isStubBusinessAnalysisAudit(audit) ? (
                        <div key={audit.id} className="border border-dashed border-gray-200 dark:border-neutral-700 rounded-lg p-3 bg-gray-50/50 dark:bg-neutral-800/40">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-medium text-gray-500 dark:text-gray-500">Queue placeholder — not a business audit</span>
                            <span className="text-[10px] text-gray-500">{new Date(audit.created_at).toLocaleDateString()}</span>
                          </div>
                          <p className="mt-1 text-xs text-gray-500 dark:text-gray-500">
                            {(audit.audit_data as any)?.summary ?? 'Detected signals seeded at queue promotion.'}
                          </p>
                          {Array.isArray((campaign as any).discovery_context?.suggested_categories) && (
                            <SuggestedCategoryChips
                              campaignId={campaignId}
                              businessName={campaign.business_name ?? ''}
                              suggestions={(campaign as any).discovery_context.suggested_categories}
                              currentCategory={campaign.category}
                              currentSecondaryCategories={campaign.secondary_categories ?? []}
                              onSynced={fetchCampaign}
                            />
                          )}
                        </div>
                      ) : audit.platform === 'business_analysis' && audit.audit_data ? (
                        <AuditRunPanel
                          key={audit.id}
                          campaign={campaign}
                          templateId="mpt-seed-seek-001"
                          schemaName="business_analysis"
                          icon={<FileText className="w-5 h-5 text-indigo-500" />}
                          title="Business Audit"
                          titleExtra={
                            <span className="inline-flex items-center gap-2">
                              <AuditImportMetadataBadge audit={audit} />
                              <span className="text-[10px] font-normal text-gray-400">
                                {new Date(audit.created_at).toLocaleDateString()}
                              </span>
                            </span>
                          }
                          showRunControls={audit.id === latestRealBusinessAuditId}
                          latestArtifactAt={audit.id === latestRealBusinessAuditId ? audit.created_at : undefined}
                          onRefresh={fetchCampaign}
                        >
                          <BusinessAnalysisAuditCard audit={audit} campaignId={campaignId} onSynced={fetchCampaign} isNonPrimarySibling={campaign.isPrimarySibling === false && !!campaign.businessProspectId} />
                        </AuditRunPanel>
                      ) : audit.platform === 'website_positioning' && audit.audit_data ? (
                        <WebsitePositioningAuditCard key={audit.id} audit={audit} campaignId={campaignId} />
                      ) : audit.platform === 'city_analysis' && audit.audit_data ? (
                        <CityAnalysisAuditCard key={audit.id} audit={audit} />
                      ) : audit.platform === 'intelligence_discovery' && audit.audit_data ? (
                        <IntelligenceDiscoveryAuditCard key={audit.id} audit={audit} campaignId={campaignId} siblingAudits={campaign.audits ?? []} />
                      ) : audit.platform === 'category_identification' && audit.audit_data ? (
                        <AuditRunPanel
                          key={audit.id}
                          campaign={campaign}
                          templateId="mpt-seed-category-identification-001"
                          schemaName="category_identification"
                          icon={<Sparkles className="w-5 h-5 text-cyan-500" />}
                          title="Category Identification"
                          titleExtra={
                            <span className="inline-flex items-center gap-2">
                              <AuditImportMetadataBadge audit={audit} />
                              <span className="text-[10px] font-normal text-gray-400">
                                {new Date(audit.created_at).toLocaleDateString()}
                              </span>
                            </span>
                          }
                          showRunControls={audit.id === latestCategoryIdAuditId}
                          latestArtifactAt={audit.id === latestCategoryIdAuditId ? audit.created_at : undefined}
                          onRefresh={fetchCampaign}
                        >
                          <CategoryIdentificationAuditCard
                            audit={audit}
                            campaignId={campaignId}
                            currentCategory={campaign.category}
                            currentSecondaryCategories={campaign.secondary_categories ?? []}
                            campaignScope={campaign.scope}
                            onSynced={fetchCampaign}
                          />
                        </AuditRunPanel>
                      ) : audit.platform === 'engagement_brief' && audit.audit_data ? (
                        <EngagementBriefAuditCard key={audit.id} audit={audit} campaignId={campaignId} />
                      ) : audit.platform === 'gold_standard_scan' && audit.audit_data ? (
                        <div key={audit.id} className="border border-amber-200 dark:border-amber-700 rounded-lg p-4 bg-amber-50/50 dark:bg-amber-900/10">
                          <div className="flex items-center justify-between mb-2">
                            <span className="font-medium text-amber-900 dark:text-amber-300">Gold Standard Scan</span>
                            <AuditImportMetadataBadge audit={audit} />
                          </div>
                          <div className="text-xs text-gray-600 dark:text-gray-500">
                            {(audit.audit_data as any)?.candidates?.length ?? 0} candidates evaluated.
                            {(audit.audit_data as any)?.scan_metadata?.platform_focus && (
                              <span className="ml-2">Platform: {(audit.audit_data as any).scan_metadata.platform_focus}</span>
                            )}
                          </div>
                        </div>
                      ) : audit.platform === 'city_analysis_summary' ? (
                        <div key={audit.id} className="border border-blue-200 dark:border-blue-700 rounded-lg p-4 bg-blue-50/50 dark:bg-blue-900/10">
                          <div className="flex items-center justify-between mb-2">
                            <span className="font-medium text-blue-900 dark:text-blue-300">City Pain Scan — Summary</span>
                            <div className="flex items-center gap-2">
                              <AuditImportMetadataBadge audit={audit} />
                              <span className="text-xs text-gray-500">{new Date(audit.created_at).toLocaleDateString()}</span>
                            </div>
                          </div>
                          {audit.audit_data?.summary && (
                            <p className="text-sm text-gray-700 dark:text-gray-300">{audit.audit_data.summary}</p>
                          )}
                          {audit.audit_data?.category_rankings?.length > 0 && (
                            <details className="mt-2">
                              <summary className="cursor-pointer text-xs text-blue-600 dark:text-blue-400">Category rankings ({audit.audit_data.category_rankings.length})</summary>
                              <pre className="mt-1 text-[10px] text-gray-500 dark:text-gray-500 overflow-auto max-h-40">{JSON.stringify(audit.audit_data.category_rankings, null, 2)}</pre>
                            </details>
                          )}
                          {audit.audit_data?.city_metrics && (
                            <details className="mt-1">
                              <summary className="cursor-pointer text-xs text-blue-600 dark:text-blue-400">City metrics</summary>
                              <pre className="mt-1 text-[10px] text-gray-500 dark:text-gray-500 overflow-auto max-h-40">{JSON.stringify(audit.audit_data.city_metrics, null, 2)}</pre>
                            </details>
                          )}
                        </div>
                      ) : (audit.platform === 'call_script' || audit.platform === 'outreach_hooks' || audit.platform === 'announce_draft') && audit.audit_data ? (
                        <OutreachArtifactAuditCard key={audit.id} audit={audit} />
                      ) : audit.platform === 'category_set_enrichment' && Array.isArray(audit.audit_data?.markets) ? (
                        // PG shelf sweep — one packet card per market entry;
                        // each renders with its OWN market coordinates (the
                        // campaign's category/city/state only name the anchor).
                        <div key={audit.id} className="space-y-3">
                          {audit.audit_data.markets.map((m: any, i: number) => (
                            <EnrichmentAuditCard
                              key={`${audit.id}-${i}`}
                              audit={{ ...audit, platform: 'category_enrichment', audit_data: m }}
                              campaignCategory={m.category_name ?? m.category_key}
                              campaignCity={m.city}
                              campaignState={m.state}
                            />
                          ))}
                        </div>
                      ) : (audit.platform === 'category_enrichment' || audit.platform === 'location_enrichment') && audit.audit_data ? (
                        <EnrichmentAuditCard
                          key={audit.id}
                          audit={audit}
                          campaignCategory={campaign.category}
                          campaignCity={campaign.city}
                          campaignState={campaign.state}
                        />
                      ) : (
                        <div key={audit.id} className="border border-gray-200 dark:border-neutral-700 rounded-lg p-4">
                          <div className="flex items-center justify-between mb-2">
                            <span className="font-medium text-gray-900 dark:text-white">{audit.platform}</span>
                            <div className="flex items-center gap-2">
                              <AuditImportMetadataBadge audit={audit} />
                              <span className="text-xs text-gray-500">{new Date(audit.created_at).toLocaleDateString()}</span>
                            </div>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-sm">
                            {audit.review_count != null && <DetailField label="Reviews" value={audit.review_count.toString()} />}
                            {audit.average_rating != null && <DetailField label="Avg Rating" value={audit.average_rating.toString()} />}
                            {audit.unaddressed_reviews != null && <DetailField label="Unaddressed" value={audit.unaddressed_reviews.toString()} />}
                            {audit.photo_count != null && <DetailField label="Photos" value={audit.photo_count.toString()} />}
                          </div>
                        </div>
                      )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
              );
            })()}

            {activeTab === 'files' && (
              <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-6">
                {(campaign.files ?? []).length === 0 ? (
                  <p className="text-center text-gray-500 py-8">No files attached yet.</p>
                ) : (
                  <div className="space-y-2">
                    {(campaign.files ?? []).map((file: MarketingFile) => (
                      <div key={file.id} className="flex items-center justify-between border border-gray-200 dark:border-neutral-700 rounded-lg p-3">
                        <div>
                          <p className="text-sm font-medium text-gray-900 dark:text-white">{file.file_name}</p>
                          <p className="text-xs text-gray-500 dark:text-gray-500">{file.file_type} · {file.mime_type ?? 'unknown'}</p>
                        </div>
                        <span className="text-xs text-gray-500">{new Date(file.uploaded_at).toLocaleDateString()}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'deliverables' && (
              <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-6">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300">Generated Deliverables</h3>
                  <button
                    onClick={() => setShowGenerateModal(true)}
                    className="flex items-center gap-2 px-3 py-1.5 text-xs rounded-lg bg-blue-600 text-white hover:bg-blue-700"
                  >
                    <Sparkles className="w-3 h-3" />
                    Generate New
                  </button>
                </div>

                {deliverables.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-8 text-center">
                    <FileText className="w-10 h-10 text-gray-300 mb-2" />
                    <p className="text-sm text-gray-500">No deliverables generated yet.</p>
                    <button
                      onClick={() => setShowGenerateModal(true)}
                      className="mt-3 flex items-center gap-2 px-3 py-1.5 text-xs rounded-lg bg-blue-600 text-white hover:bg-blue-700"
                    >
                      <Sparkles className="w-3 h-3" />
                      Generate First Deliverable
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {deliverables.map((deliv) => (
                      <div key={deliv.id} className="flex items-center justify-between border border-gray-200 dark:border-neutral-700 rounded-lg p-3">
                        <div className="flex items-center gap-3">
                          <FileText className="w-5 h-5 text-gray-500" />
                          <div>
                            <p className="text-sm font-medium text-gray-900 dark:text-white">{deliv.file_name}</p>
                            <p className="text-xs text-gray-500 dark:text-gray-500">
                              {deliv.deliverable_type.replace(/_/g, ' ')} · {deliv.status}
                              {deliv.is_watermarked && ' · watermarked'}
                              {deliv.sent_at && ` · sent via ${deliv.sent_method}`}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <a
                            href={marketingOpsService.getDeliverableDownloadUrl(deliv.id)}
                            className="flex items-center gap-1 px-2 py-1 text-xs rounded-lg border border-gray-200 hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-800"
                          >
                            <Download className="w-3 h-3" />
                            Download
                          </a>
                          {!deliv.sent_at && (
                            <button
                              onClick={async () => {
                                const method = prompt('Send method (email, sms, hand_delivery, portal_download, other):', 'email');
                                if (!method) return;
                                try {
                                  await marketingOpsService.sendDeliverable(deliv.id, method);
                                  await fetchDeliverables();
                                } catch (err: any) {
                                  setError(err.message || 'Failed to mark as sent');
                                }
                              }}
                              className="flex items-center gap-1 px-2 py-1 text-xs rounded-lg border border-gray-200 hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-800"
                            >
                              <Send className="w-3 h-3" />
                              Mark Sent
                            </button>
                          )}
                          <button
                            onClick={async () => {
                              if (!confirm(`Delete "${deliv.file_name}"?${deliv.sent_at ? ' This deliverable was already marked sent — deleting removes that record too.' : ''}`)) return;
                              try {
                                await marketingOpsService.deleteDeliverable(deliv.id);
                                await fetchDeliverables();
                              } catch (err: any) {
                                setError(err.message || 'Failed to delete deliverable');
                              }
                            }}
                            title="Delete deliverable"
                            aria-label="Delete deliverable"
                            className="flex items-center gap-1 px-2 py-1 text-xs rounded-lg border border-red-200 text-red-600 hover:bg-red-50 dark:border-red-800 dark:text-red-400 dark:hover:bg-red-900/20"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'prompts' && campaign && (
              <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-6">
                <div className="flex items-start justify-between mb-4 gap-3 flex-wrap">
                  <div>
                    <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300">Compatible Prompts</h3>
                    <p className="text-xs text-gray-500 dark:text-gray-500 mt-1">
                      Filtered by scope <span className="font-medium uppercase">{campaign.scope}</span>
                      {campaign.scope === 'intelligence' && (campaign.intelligence_focus || campaign.intelligence_campaign_kind) && (
                        <>
                          {' '}· focus <span className="font-medium">{campaign.intelligence_focus ?? '—'}</span>
                          {' '}· kind <span className="font-medium">{campaign.intelligence_campaign_kind ?? '—'}</span>
                        </>
                      )}
                      {' '}and stage <span className="font-medium">{campaign.stage}</span>. Opening a workspace pre-selects this campaign.
                    </p>
                    {campaign.scope === 'business' && !campaign.category && (
                      <p className="text-xs text-amber-600 dark:text-amber-400 mt-1.5">
                        This campaign has no category yet. Prompts that require a category input (e.g., business audit) are hidden — run the Category Identification prompt first, then spawn a campaign with the identified category to access them.
                      </p>
                    )}
                  </div>
                  <Link
                    href={`/settings/admin/marketing-ops/prompts?campaignId=${campaignId}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-indigo-700 bg-white border border-indigo-300 rounded-lg hover:bg-indigo-50 dark:bg-neutral-800 dark:text-indigo-400 dark:border-indigo-800 dark:hover:bg-indigo-900/20"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Browse all prompts
                  </Link>
                </div>

                {promptsLoading ? (
                  <div className="flex items-center justify-center py-10">
                    <RefreshCw className="w-6 h-6 animate-spin text-gray-500" />
                  </div>
                ) : (() => {
                  const allowedTypes = STAGE_PROMPT_TYPES[campaign.stage] ?? [];
                  let stageRelevant = allowedTypes.length
                    ? promptTemplates.filter((t) => allowedTypes.includes(t.prompt_type))
                    : promptTemplates;
                  // Category-guard: a business-scope campaign without a category
                  // (i.e., a category-identification campaign) cannot run prompts
                  // that require a `category` input variable — those prompts
                  // (business audit, category analysis, etc.) need the category
                  // to be known. Only the category-identification prompt itself
                  // (which deliberately omits `category` from its variables) and
                  // other category-free prompts are compatible. The spawned
                  // child campaigns WILL have a category and can run those prompts.
                  const isCategorylessBusiness =
                    campaign.scope === 'business' && !campaign.category;
                  if (isCategorylessBusiness) {
                    stageRelevant = stageRelevant.filter((t) => {
                      const vars = Array.isArray(t.variables) ? t.variables : [];
                      return !vars.includes('category');
                    });
                  }
                  // Intelligence lane: schema compat + hide the auto-swapped
                  // national establishment variant (see module constants).
                  if (campaign.scope === 'intelligence') {
                    const laneKey = `${campaign.intelligence_focus ?? ''}:${campaign.intelligence_campaign_kind ?? ''}`;
                    const allowedSchemas = INTELLIGENCE_SCHEMA_BY_LANE[laneKey];
                    if (allowedSchemas) {
                      stageRelevant = stageRelevant.filter((t) => {
                        const schema = t.output_schema?.name;
                        return !schema || allowedSchemas.includes(schema);
                      });
                    }
                    stageRelevant = stageRelevant.filter((t) => t.id !== NATIONAL_ESTABLISHMENT_TEMPLATE_ID);
                  }
                  if (stageRelevant.length === 0) {
                    return (
                      <div className="flex flex-col items-center justify-center py-10 text-center">
                        <FileText className="w-10 h-10 text-gray-300 dark:text-neutral-600 mb-2" />
                        <p className="text-sm text-gray-500">
                          No active {campaign.scope}-scope prompts for the <span className="font-medium">{campaign.stage}</span> stage.
                        </p>
                        <Link
                          href={`/settings/admin/marketing-ops/prompts?campaignId=${campaignId}`}
                          className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg bg-blue-600 text-white hover:bg-blue-700"
                        >
                          <Sparkles className="w-3 h-3" />
                          Create a prompt
                        </Link>
                      </div>
                    );
                  }
                  // ─── Triage recommendations ─────────────────────────────
                  // When triage is decided (accepted or overridden), compute
                  // signal-based + category-based prompt recommendations and
                  // pin them at the top. The remaining prompts follow in
                  // category groups below.
                  const triageDecided = triageForPrompts && (triageForPrompts.isOperatorAccepted === true || triageForPrompts.overriddenPlaybook != null);
                  const triageRecs = triageDecided ? computeTriageRecommendations(triageForPrompts!, stageRelevant) : [];
                  const recommendedIds = new Set(triageRecs.map((r) => r.template.id));
                  const unrecommended = stageRelevant.filter((t) => !recommendedIds.has(t.id));

                  // ─── Organization: group by category → sort by output_schema,
                  //     with is_default pinned first within each group. This
                  //     replaces the flat grid so the operator can scan by
                  //     intent (profile_repair vs Digital Audit vs outreach)
                  //     rather than reading every card body.
                  const UNCATEGORIZED = 'Uncategorized';
                  const NO_SCHEMA = 'No schema';
                  const isIntelligenceScope = campaign.scope === 'intelligence';
                  const grouped = (() => {
                    const map = new Map<string, typeof unrecommended>();
                    for (const t of unrecommended) {
                      // Intelligence templates are all category-null — group
                      // by output schema instead so groups carry meaning.
                      const key = isIntelligenceScope
                        ? (INTELLIGENCE_SCHEMA_GROUP_LABELS[t.output_schema?.name ?? ''] ?? t.output_schema?.name ?? UNCATEGORIZED)
                        : (t.category?.trim() || UNCATEGORIZED);
                      const arr = map.get(key) ?? [];
                      arr.push(t);
                      map.set(key, arr);
                    }
                    // Sort templates within each category: default first, then
                    // by output_schema, then by name.
                    for (const [, arr] of map) {
                      arr.sort((a, b) => {
                        if (!!a.is_default !== !!b.is_default) return a.is_default ? -1 : 1;
                        const sa = a.output_schema?.name ?? NO_SCHEMA;
                        const sb = b.output_schema?.name ?? NO_SCHEMA;
                        if (sa !== sb) return sa.localeCompare(sb);
                        return a.name.localeCompare(b.name);
                      });
                    }
                    // Sort category groups: Uncategorized last, otherwise alpha.
                    return [...map.entries()].sort((a, b) => {
                      if (a[0] === UNCATEGORIZED) return 1;
                      if (b[0] === UNCATEGORIZED) return -1;
                      return a[0].localeCompare(b[0]);
                    });
                  })();

                  return (
                    <div className="space-y-6">
                      {/* Triage Recommended section — only when triage is decided */}
                      {triageRecs.length > 0 && (() => {
                        const effective = triageForPrompts!.overriddenPlaybook ?? triageForPrompts!.recommendedPlaybook;
                        return (
                          <div className="rounded-xl border border-green-300 dark:border-green-800 bg-green-50/50 dark:bg-green-900/10 p-4">
                            <div className="flex items-center gap-2 mb-3">
                              <Sparkles className="w-4 h-4 text-green-600 dark:text-green-400" />
                              <h4 className="text-sm font-semibold text-green-800 dark:text-green-300">
                                Recommended by Triage
                              </h4>
                              <span className="text-xs text-green-600 dark:text-green-400">
                                {effective.code} · {effective.category.replace(/_/g, ' ')}
                              </span>
                              <div className="flex-1 border-t border-green-200 dark:border-green-800" />
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                              {triageRecs.map((rec) => {
                                const t = rec.template;
                                const isIntelligenceAware =
                                  t.prompt_type === 'seek' &&
                                  (t.scope ?? 'business').toLowerCase() === 'business';
                                return (
                                  <div key={t.id} className="border border-green-200 dark:border-green-800 rounded-xl p-4 flex flex-col bg-white dark:bg-neutral-800">
                                    <div className="flex items-start justify-between gap-2 mb-2">
                                      <h4 className="font-semibold text-gray-900 dark:text-white text-sm">{t.name}</h4>
                                      <span className="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium bg-gray-100 text-gray-700 dark:bg-neutral-700 dark:text-gray-300">
                                        {PROMPT_TYPE_LABELS[t.prompt_type]}
                                      </span>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1.5 mb-2">
                                      {rec.reasons.map((reason) => (
                                        <span key={reason} className="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300">
                                          {reason}
                                        </span>
                                      ))}
                                      {t.is_default && (
                                        <span className="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300">
                                          Default
                                        </span>
                                      )}
                                      {isIntelligenceAware && (
                                        <span className="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-300" title="Receives intelligence-profile amplification at runtime when the campaign category has an active profile">
                                          Intelligence-aware
                                        </span>
                                      )}
                                      {t.output_schema?.name && (
                                        <span className="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium bg-gray-100 text-gray-600 dark:bg-neutral-700 dark:text-gray-500">
                                          {t.output_schema.name}
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-xs text-gray-500 dark:text-gray-500 font-mono bg-gray-50 dark:bg-neutral-900/50 rounded p-2 line-clamp-3 flex-1">
                                      {t.body.slice(0, 160)}{t.body.length > 160 ? '...' : ''}
                                    </p>
                                    <Link
                                      href={`/settings/admin/marketing-ops/prompts/${t.id}?campaignId=${campaignId}`}
                                      className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-green-600 rounded-lg hover:bg-green-700 self-start"
                                    >
                                      Open Workspace
                                      <ArrowRight className="w-3.5 h-3.5" />
                                    </Link>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })()}

                      {/* Separator when triage recommendations are shown */}
                      {triageRecs.length > 0 && grouped.length > 0 && (
                        <div className="flex items-center gap-2 pt-2">
                          <h4 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-500">
                            All Prompts
                          </h4>
                          <div className="flex-1 border-t border-gray-200 dark:border-neutral-700" />
                        </div>
                      )}

                      {/* Category-grouped prompts (excluding triage-recommended) */}
                      {grouped.map(([categoryLabel, items]) => (
                        <div key={categoryLabel}>
                          <div className="flex items-center gap-2 mb-3">
                            <h4 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-500">
                              {categoryLabel}
                            </h4>
                            <span className="text-xs text-gray-500 dark:text-gray-500">
                              {items.length} {items.length === 1 ? 'prompt' : 'prompts'}
                            </span>
                            <div className="flex-1 border-t border-gray-200 dark:border-neutral-700" />
                          </div>
                          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                            {items.map((t) => {
                              const isIntelligenceAware =
                                t.prompt_type === 'seek' &&
                                (t.scope ?? 'business').toLowerCase() === 'business';
                              return (
                                <div key={t.id} className={`border rounded-xl p-4 flex flex-col ${t.is_default ? 'border-blue-300 dark:border-blue-700 ring-1 ring-blue-200 dark:ring-blue-900/40' : 'border-gray-200 dark:border-neutral-700'}`}>
                                  <div className="flex items-start justify-between gap-2 mb-2">
                                    <h4 className="font-semibold text-gray-900 dark:text-white text-sm">{t.name}</h4>
                                    <span className="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium bg-gray-100 text-gray-700 dark:bg-neutral-700 dark:text-gray-300">
                                      {PROMPT_TYPE_LABELS[t.prompt_type]}
                                    </span>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-1.5 mb-2">
                                    {t.is_default && (
                                      <span className="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300">
                                        Default
                                      </span>
                                    )}
                                    {isIntelligenceAware && (
                                      <span className="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-300" title="Receives intelligence-profile amplification at runtime when the campaign category has an active profile">
                                        Intelligence-aware
                                      </span>
                                    )}
                                    {t.output_schema?.name && (
                                      <span className="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium bg-gray-100 text-gray-600 dark:bg-neutral-700 dark:text-gray-500">
                                        {t.output_schema.name}
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-xs text-gray-500 dark:text-gray-500 font-mono bg-gray-50 dark:bg-neutral-900/50 rounded p-2 line-clamp-3 flex-1">
                                    {t.body.slice(0, 160)}{t.body.length > 160 ? '...' : ''}
                                  </p>
                                  <Link
                                    href={`/settings/admin/marketing-ops/prompts/${t.id}?campaignId=${campaignId}`}
                                    className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 self-start"
                                  >
                                    Open Workspace
                                    <ArrowRight className="w-3.5 h-3.5" />
                                  </Link>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>
            )}

            {activeTab === 'checklist' && campaign && (
              <CampaignChecklistTab
                campaignId={campaign.id}
                currentStage={campaign.stage}
                onGoToTriage={() => setActiveTab('overview')}
              />
            )}

            {activeTab === 'outreach-prep' && campaign && (
              <OutreachIntelligenceTab
                campaignId={campaign.id}
                campaignName={campaign.business_name}
                campaign={campaign}
                announceSeed={announceSeed}
                onRefresh={fetchCampaign}
              />
            )}

            {activeTab === 'identity' && campaign && (
              <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-6">
                <IdentityPacketCard
                  campaignId={campaign.id}
                  onSeedCreated={fetchCampaign}
                  onVerified={fetchCampaign}
                  isNonPrimarySibling={campaign.isPrimarySibling === false && !!campaign.businessProspectId}
                />
              </div>
            )}

            {activeTab === 'history' && (
              <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-6">
                {(campaign.stage_history ?? []).length === 0 ? (
                  <p className="text-center text-gray-500 py-8">No stage transitions recorded.</p>
                ) : (
                  <div className="space-y-3">
                    {(campaign.stage_history ?? []).map((hist: StageHistory) => (
                      <div key={hist.id} className="flex items-center gap-3">
                        <div className="flex items-center gap-2">
                          {hist.from_stage && <StageBadge stage={hist.from_stage} />}
                          <ChevronRight className="w-4 h-4 text-gray-300 dark:text-neutral-600" />
                          <StageBadge stage={hist.to_stage} />
                        </div>
                        <span className="text-xs text-gray-500 ml-auto">{new Date(hist.changed_at).toLocaleString()}</span>
                        {hist.notes && <span className="text-xs text-gray-500 dark:text-gray-500">· {hist.notes}</span>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'lineage' && (
              <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-6">
                {/* Parent */}
                {campaign.parent_campaign ? (
                  <div className="mb-6">
                    <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">Parent Campaign</h3>
                    <Link
                      href={`/settings/admin/marketing-ops/campaigns/${campaign.parent_campaign.id}`}
                      className="inline-flex items-center gap-2 px-3 py-2 text-sm border border-gray-200 dark:border-neutral-700 rounded-lg hover:bg-gray-50 dark:hover:bg-neutral-700"
                    >
                      <span className="font-medium text-gray-900 dark:text-white">
                        {campaign.parent_campaign.title || campaign.parent_campaign.business_name || campaign.parent_campaign.category || campaign.parent_campaign.id}
                      </span>
                      <span className="text-xs text-gray-500 uppercase">{campaign.parent_campaign.scope}</span>
                      <StageBadge stage={campaign.parent_campaign.stage} size="sm" />
                    </Link>
                  </div>
                ) : (
                  <p className="text-xs text-gray-500 mb-4">This campaign has no parent (it is a top-level campaign).</p>
                )}

                {/* Children */}
                <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">Derived Campaigns</h3>
                {(campaign.children ?? []).length === 0 ? (
                  <p className="text-center text-gray-500 py-8">
                    No derived campaigns yet. Use the &ldquo;Campaign&rdquo; button on a competitor in the Audits tab
                    (category analysis) to spawn a business-scope child campaign.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {(campaign.children ?? []).map((child) => (
                      <Link
                        key={child.id}
                        href={`/settings/admin/marketing-ops/campaigns/${child.id}`}
                        className="flex items-center justify-between px-3 py-2 border border-gray-200 dark:border-neutral-700 rounded-lg hover:bg-gray-50 dark:hover:bg-neutral-700"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-medium text-gray-900 dark:text-white truncate">
                            {child.business_name ?? child.id}
                          </span>
                          <span className="text-xs text-gray-500 uppercase flex-shrink-0">{child.scope}</span>
                        </div>
                        <div className="flex items-center gap-2 flex-shrink-0">
                          <StageBadge stage={child.stage} size="sm" />
                          {child.created_at && (
                            <span className="text-xs text-gray-500">{new Date(child.created_at).toLocaleDateString()}</span>
                          )}
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'cascade' && campaign && (
              <CascadePanel campaignId={campaign.id} />
            )}

            {activeTab === 'gallery' && campaign && (
              <GalleryPanel campaignId={campaign.id} campaign={campaign} onRefresh={fetchCampaign} />
            )}

            {activeTab === 'gallery' && campaign && (
              <MailerPanel campaignId={campaign.id} campaign={campaign} />
            )}

            {activeTab === 'gallery' && campaign && (
              <GalleryAnalyticsTab campaignId={campaign.id} />
            )}

            {activeTab === 'siblings' && campaign && (
              <SiblingsTab campaignId={campaign.id} campaign={campaign} onRefresh={fetchCampaign} />
            )}

            {activeTab === 'plan' && campaign && (
              <ProjectPlanTab campaign={campaign} onStageChanged={fetchCampaign} />
            )}
          </>
        ) : (
          <div className="text-center py-20">
            <p className="text-gray-500">Campaign not found.</p>
          </div>
        )}
      </div>

      {showGenerateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white dark:bg-gray-900 rounded-xl shadow-xl max-w-lg w-full max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between p-6 border-b border-gray-200 dark:border-gray-700">
              <h2 className="text-lg font-bold text-gray-900 dark:text-white">Generate Deliverable</h2>
              <button
                onClick={() => setShowGenerateModal(false)}
                className="text-gray-500 hover:text-gray-600 dark:hover:text-gray-200"
              >
                ✕
              </button>
            </div>

            {/* Two tasks, two tabs — 'deliverable' is the generation form;
                'source' is the analyst-input workshop (internal AI run, or
                external render → import) that feeds it (spec §9.1). */}
            <div className="flex border-b border-gray-200 dark:border-gray-700 px-6">
              {([
                ['deliverable', 'Deliverable'],
                ['source', 'Source material'],
              ] as const).map(([tab, label]) => (
                <button
                  key={tab}
                  onClick={() => setGenModalTab(tab)}
                  className={`px-3 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
                    genModalTab === tab
                      ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                      : 'border-transparent text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="p-6 space-y-4 overflow-y-auto">
              {modalNotice && (
                <p
                  className={`text-xs ${
                    modalNotice.tone === 'ok'
                      ? 'text-green-600 dark:text-green-400'
                      : modalNotice.tone === 'err'
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {modalNotice.text}
                </p>
              )}

              {genModalTab === 'source' ? (
                <>
                  {/* Source-material readiness (spec §9.1) — dual-execution lanes:
                      internal AI run, or render → external LLM → validated import. */}
                  <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50 p-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="text-sm">
                    <span className="font-medium text-gray-700 dark:text-gray-300">Source material:</span>{' '}
                    {sourceMaterialReady === null
                      ? <span className="text-gray-500">checking…</span>
                      : sourceMaterialReady
                        ? <span className="text-green-600 dark:text-green-400">ready</span>
                        : <span className="text-amber-600 dark:text-amber-400">not generated — will run on Generate</span>}
                  </div>
                  <div className="inline-flex rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-neutral-800 p-0.5 shrink-0">
                    <button
                      onClick={() => setSourceMaterialMode('ai')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                        sourceMaterialMode === 'ai'
                          ? 'bg-gray-700 text-white dark:bg-gray-200 dark:text-gray-900'
                          : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'
                      }`}
                    >
                      <Sparkles className="w-3 h-3" />
                      AI Run
                    </button>
                    <button
                      onClick={() => setSourceMaterialMode('external')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                        sourceMaterialMode === 'external'
                          ? 'bg-gray-700 text-white dark:bg-gray-200 dark:text-gray-900'
                          : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'
                      }`}
                    >
                      <Copy className="w-3 h-3" />
                      External
                    </button>
                  </div>
                </div>

                {sourceMaterialMode === 'ai' && (
                  <div className="mt-2 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-medium text-gray-600 dark:text-gray-300">Step 1 — Generate source material</p>
                      <button
                        onClick={async () => {
                          setSourceMaterialBusy(true);
                          setModalNotice(null);
                          try {
                            const r = await marketingOpsService.generateDeliverableSourceMaterial(campaignId);
                            setSourceMaterialReady(Boolean(r?.sourceMaterial));
                            if (!r?.sourceMaterial) setModalNotice({ text: 'Source material ran but returned no content.', tone: 'warn' });
                          } catch (err: any) {
                            setModalNotice({ text: err.message || 'Failed to generate source material', tone: 'err' });
                          } finally {
                            setSourceMaterialBusy(false);
                          }
                        }}
                        disabled={sourceMaterialBusy}
                        className="px-3 py-1.5 text-xs rounded-lg border border-gray-300 dark:border-gray-600 hover:bg-white dark:hover:bg-gray-800 disabled:opacity-50"
                      >
                        {sourceMaterialBusy ? 'Generating…' : 'Generate Source Material'}
                      </button>
                    </div>
                  </div>
                )}

                {sourceMaterialMode === 'external' && (
                  <div className="mt-2 space-y-3">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-medium text-gray-600 dark:text-gray-300">Step 1 — Render prompt</p>
                        <button
                          onClick={async () => {
                            setSourceMaterialBusy(true);
                            setModalNotice(null);
                            try {
                              const r = await marketingOpsService.renderDeliverableSourceMaterialPrompt(campaignId);
                              setSmRenderedPrompt(r.renderedPrompt);
                              setSmSnapshotHash(r.snapshotHash);
                            } catch (err: any) {
                              setModalNotice({ text: err.message || 'Failed to render source material prompt', tone: 'err' });
                            } finally {
                              setSourceMaterialBusy(false);
                            }
                          }}
                          disabled={sourceMaterialBusy}
                          className="px-2.5 py-1 text-xs font-medium rounded-lg border border-gray-300 dark:border-gray-600 hover:bg-white dark:hover:bg-gray-800 disabled:opacity-50"
                        >
                          {sourceMaterialBusy ? 'Rendering…' : smRenderedPrompt ? 'Re-render' : 'Render Prompt'}
                        </button>
                      </div>
                      {smRenderedPrompt ? (
                        <div className="space-y-1">
                          <div className="flex justify-end">
                            <button
                              onClick={async () => {
                                try {
                                  await navigator.clipboard.writeText(smRenderedPrompt);
                                  setSmCopied(true);
                                  setTimeout(() => setSmCopied(false), 2000);
                                } catch {
                                  // Clipboard may be unavailable; the textarea is selectable as fallback
                                }
                              }}
                              className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-gray-600 dark:text-gray-300 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 rounded-md transition-colors"
                            >
                              <Copy className="w-3 h-3" />
                              {smCopied ? 'Copied!' : 'Copy'}
                            </button>
                          </div>
                          <textarea
                            readOnly
                            value={smRenderedPrompt}
                            rows={6}
                            className="w-full text-xs font-mono bg-white dark:bg-neutral-900 border border-gray-200 dark:border-gray-700 rounded-lg p-2.5 text-gray-700 dark:text-gray-300 resize-y"
                          />
                          <p className="text-[11px] text-gray-500 dark:text-gray-500">
                            Copy this prompt into any external LLM, then paste the JSON response below.
                          </p>
                        </div>
                      ) : (
                        <p className="text-[11px] text-gray-500 dark:text-gray-500">
                          Render the analyst prompt with this campaign's audit + signals, run it in any external LLM, then import the output — no platform AI credits needed.
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5 border-t border-gray-200/60 dark:border-gray-700/60 pt-2">
                      <p className="text-xs font-medium text-gray-600 dark:text-gray-300">Step 2 — Paste external output & import</p>
                      <textarea
                        value={smPastedOutput}
                        onChange={(e) => setSmPastedOutput(e.target.value)}
                        rows={5}
                        placeholder='Paste the external LLM JSON output here (must contain "deliverable_sources")...'
                        className="w-full text-xs font-mono bg-white dark:bg-neutral-900 border border-gray-300 dark:border-neutral-600 rounded-lg p-2.5 text-gray-700 dark:text-gray-300 resize-y focus:ring-2 focus:ring-gray-400"
                      />
                      <div className="flex justify-end">
                        <button
                          onClick={async () => {
                            if (!smPastedOutput.trim()) {
                              setModalNotice({ text: 'Paste the external LLM output before importing', tone: 'warn' });
                              return;
                            }
                            setSourceMaterialBusy(true);
                            setModalNotice(null);
                            try {
                              const r = await marketingOpsService.importDeliverableSourceMaterial(
                                campaignId,
                                smPastedOutput,
                                smSnapshotHash ?? undefined,
                              );
                              setSourceMaterialReady(Boolean(r?.sourceMaterial));
                              setSmPastedOutput('');
                              if (!r?.sourceMaterial) setModalNotice({ text: 'Import accepted but produced no source material content.', tone: 'warn' });
                            } catch (err: any) {
                              setModalNotice({ text: err.message || 'Failed to import source material', tone: 'err' });
                            } finally {
                              setSourceMaterialBusy(false);
                            }
                          }}
                          disabled={sourceMaterialBusy || !smPastedOutput.trim()}
                          className="px-3 py-1.5 text-xs font-medium rounded-lg border border-gray-300 dark:border-gray-600 hover:bg-white dark:hover:bg-gray-800 disabled:opacity-50"
                        >
                          {sourceMaterialBusy ? 'Importing…' : 'Import Result'}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {eligibleTypes && (
                  <p className="mt-1 text-xs text-gray-500 dark:text-gray-500">
                    Signal-derived types: {eligibleTypes.length ? eligibleTypes.join(', ') : 'none — showing all'}
                  </p>
                )}
                {gatedTypes.length > 0 && (
                  <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">
                    Owned by another playbook lane: {gatedTypes.map((g) =>
                      `${g.type} (${g.owner_playbook}${g.owner_campaign_id ? ` → sibling ${g.owner_campaign_id}` : ''})`
                    ).join(', ')}
                  </p>
                )}
              </div>

              {/* Review intake — verbatim reviews parsed by mpt-review-intake
                  into review_intake source material (feeds testimonial_cards
                  and the review_responses construction workspace). */}
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Paste reviews (source)</label>
                <textarea
                  rows={3}
                  value={reviewIntakeText}
                  onChange={(e) => setReviewIntakeText(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 dark:bg-gray-800 text-gray-900 dark:text-white"
                  placeholder="Paste reviews verbatim from Google/Yelp/Facebook. These are parsed into source material."
                />
                <button
                  onClick={async () => {
                    setReviewIntakeBusy(true);
                    setModalNotice(null);
                    try {
                      const r = await marketingOpsService.ingestReviewIntake(campaignId, reviewIntakeText);
                      const n = r?.intake?.reviews?.length ?? 0;
                      setModalNotice({ text: `Parsed ${n} review(s). Re-generate source material to apply.`, tone: 'ok' });
                      setReviewIntakeText('');
                    } catch (err: any) {
                      setModalNotice({ text: err.message || 'Failed to parse reviews', tone: 'err' });
                    } finally {
                      setReviewIntakeBusy(false);
                    }
                  }}
                  disabled={reviewIntakeBusy || !reviewIntakeText.trim()}
                  className="mt-2 px-3 py-1.5 text-xs rounded-lg border border-gray-300 dark:border-gray-600 hover:bg-white dark:hover:bg-gray-800 disabled:opacity-50"
                >
                  {reviewIntakeBusy ? 'Parsing…' : 'Parse & save reviews'}
                </button>
                {/* External lane — same mpt-review-intake analyst, run in an
                    external LLM; output imports through the validated
                    execution path and feeds getReviewIntake identically. */}
                <div className="mt-2">
                  <ExternalPromptLane
                    fetchPrompt={() => {
                      if (!reviewIntakeText.trim()) {
                        return Promise.reject(new Error('Paste the reviews above first — the prompt embeds the verbatim text.'));
                      }
                      return marketingOpsService.renderPrompt('mpt-review-intake', campaignId, { raw_reviews: reviewIntakeText });
                    }}
                    onApply={async (output) => {
                      await marketingOpsService.createExternalExecution({
                        campaign_id: campaignId,
                        template_id: 'mpt-review-intake',
                        raw_output: output,
                        source: 'external',
                      });
                      setModalNotice({ text: 'External review intake imported. Re-generate source material to apply.', tone: 'ok' });
                    }}
                    applyLabel="Import intake"
                    outputHint="expects the review_intake JSON"
                    outputPlaceholder='{"reviews": [...], "testimonials": [...]}'
                  />
                </div>
              </div>
                </>
              ) : (
                <>
                  {/* Compact readiness banner — the workshop is one tab over. */}
                  <div className="text-sm">
                    <span className="font-medium text-gray-700 dark:text-gray-300">Source material:</span>{' '}
                    {sourceMaterialReady === null
                      ? <span className="text-gray-500">checking…</span>
                      : sourceMaterialReady
                        ? <span className="text-green-600 dark:text-green-400">ready</span>
                        : <span className="text-amber-600 dark:text-amber-400">not generated</span>}
                    {' · '}
                    <button
                      onClick={() => setGenModalTab('source')}
                      className="text-xs text-blue-600 dark:text-blue-400 underline"
                    >
                      {sourceMaterialReady ? 'regenerate / import' : 'generate it'}
                    </button>
                  </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Deliverable type</label>
                <select
                  value={genForm.deliverableType}
                  onChange={(e) => setGenForm({ ...genForm, deliverableType: e.target.value as DeliverableType })}
                  className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 dark:bg-gray-800 text-gray-900 dark:text-white"
                >
                  {([
                    ['review_responses', 'Review Responses'],
                    ['service_menu', 'Service Menu'],
                    ['gbp_audit', 'GBP Audit Report'],
                    ['testimonial_cards', 'Testimonial Cards'],
                    ['nap_report', 'NAP Consistency Report'],
                    ['seo_content', 'SEO Content'],
                    ['lead_magnet', 'Lead Magnet'],
                    ['product_visibility_preview', 'Product Visibility Preview'],
                    ['website_mockup', 'Website Mockup'],
                    // PB-08 — platform-centric build package: the delivery
                    // artifact behind the mockup (site map, copy spec,
                    // domain/hosting, QA/launch checklist, profile cutover).
                    ['website_build_package', 'Website Build Package'],
                    // PB-09 — profile presence & build plan: the flagship
                    // A8 artifact (education + repair-vs-build order).
                    ['profile_presence_plan', 'Profile Presence & Build Plan'],
                    // W6c/W8 — execution-driven (imported fulfill output) and
                    // assembled (platform_status grid) types, neither
                    // signal-gated. Offered on profile_repair campaigns —
                    // excluding PB-08 website-gap campaigns, which share the
                    // category but have no repair track/fulfillment.
                    ...(campaign?.campaign_category === 'profile_repair' && !isWebsiteGapCampaign(campaign)
                      ? [
                          ['citation_repair_package', 'Citation & Profile Repair Package'] as [DeliverableType, string],
                          ['repair_completion_report', 'Repair Completion Report'] as [DeliverableType, string],
                        ]
                      : []),
                  ] as [DeliverableType, string][])
                    .filter(([v]) => v === 'citation_repair_package' || v === 'repair_completion_report' || !eligibleTypes || eligibleTypes.length === 0 || eligibleTypes.includes(v))
                    .map(([v, label]) => <option key={v} value={v}>{label}</option>)}
                </select>
                {genForm.deliverableType === 'citation_repair_package' && (
                  <div className="mt-3">
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Fulfill execution (source content)</label>
                    {fulfillExecutions.length === 0 ? (
                      <p className="text-xs text-amber-600 dark:text-amber-400">
                        No completed fulfill executions — run the citation-package fulfill prompt and import the analyst output first.
                      </p>
                    ) : (
                      <select
                        value={genForm.executionId}
                        onChange={(e) => setGenForm({ ...genForm, executionId: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 dark:bg-gray-800 text-gray-900 dark:text-white"
                      >
                        {fulfillExecutions.map((e) => (
                          <option key={e.id} value={e.id}>
                            {(e.executed_at || '').slice(0, 10)} · {e.ai_model || 'external'} · {e.id.slice(0, 12)}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                )}
                {genForm.deliverableType === 'review_responses' && (
                  <p className="mt-1 text-xs text-gray-500 dark:text-gray-500">
                    Review responses are built in the{' '}
                    <a className="underline" href={`/settings/admin/marketing-ops/deliverables/${campaignId}`}>
                      Deliverable Construction workspace
                    </a>{' '}
                    so owner-voice calibration is applied.
                  </p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Template (optional)</label>
                <select
                  value={genForm.templateId}
                  onChange={(e) => setGenForm({ ...genForm, templateId: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 dark:bg-gray-800 text-gray-900 dark:text-white"
                >
                  <option value="">No template (use default layout)</option>
                  {deliverableTemplates
                    .filter((t) => t.deliverable_type === genForm.deliverableType)
                    .map((t) => (
                      <option key={t.id} value={t.id}>{t.name}{t.is_default ? ' (default)' : ''}</option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Content (optional — overrides source material)</label>
                <textarea
                  rows={4}
                  value={genForm.content}
                  onChange={(e) => setGenForm({ ...genForm, content: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 dark:bg-gray-800 text-gray-900 dark:text-white"
                  placeholder="Custom content for the deliverable. Leave empty to build from source material."
                />
                <p className="mt-1 text-[11px] text-gray-500 dark:text-gray-500">
                  Pasted content renders verbatim — it skips analyst generation, formatting, and the claim CTA.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="is_preview"
                  checked={genForm.isPreview}
                  onChange={(e) => setGenForm({ ...genForm, isPreview: e.target.checked })}
                  className="rounded border-gray-300"
                />
                <label htmlFor="is_preview" className="text-sm text-gray-700 dark:text-gray-300">
                  Generate as preview (watermarked)
                </label>
              </div>
                </>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 p-6 border-t border-gray-200 dark:border-gray-700">
              {reviewResponsesNeedsContent && (
                <p className="mr-auto text-xs text-amber-600 dark:text-amber-400">
                  Review Responses generate in the construction workspace — paste finished responses above to override.
                </p>
              )}
              <button
                onClick={() => setShowGenerateModal(false)}
                className="px-4 py-2 text-sm rounded-lg border border-gray-200 hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-800"
              >
                Cancel
              </button>
              <button
                onClick={async () => {
                  setGenerating(true);
                  try {
                    await marketingOpsService.generateDeliverable(campaignId, {
                      templateId: genForm.templateId || undefined,
                      executionId: genForm.deliverableType === 'citation_repair_package'
                        ? genForm.executionId || undefined
                        : undefined,
                      deliverableType: genForm.deliverableType,
                      isPreview: genForm.isPreview,
                      content: genForm.content || undefined,
                    });
                    setShowGenerateModal(false);
                    await fetchDeliverables();
                  } catch (err: any) {
                    setError(err.message || 'Failed to generate deliverable');
                  } finally {
                    setGenerating(false);
                  }
                }}
                disabled={generating || sourceMaterialBusy || reviewResponsesNeedsContent}
                title={
                  reviewResponsesNeedsContent
                    ? 'Review Responses are generated in the Deliverable Construction workspace'
                    : sourceMaterialBusy
                      ? 'Wait for the source-material run to finish — Generate uses the last committed material'
                      : undefined
                }
                className="px-4 py-2 text-sm rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {generating ? 'Generating...' : 'Generate PDF'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Promote to Proving Ground — flip this discovery run into a city-scope
          proving_ground workspace (or merge into the existing one). */}
      {pgModalOpen && campaign && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white dark:bg-gray-900 rounded-xl shadow-xl max-w-lg w-full max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-6 border-b border-gray-200 dark:border-gray-700">
              <div>
                <h2 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
                  <FlaskConical className="w-5 h-5 text-violet-500" />
                  Promote to Proving Ground
                </h2>
                <p className="text-xs text-gray-500 dark:text-gray-500 mt-1">
                  Creates a city-scope workspace and attaches this discovery run. If an active
                  proving ground already exists for the same city + category, this run merges into it.
                </p>
              </div>
              <button
                onClick={() => setPgModalOpen(false)}
                className="text-gray-500 hover:text-gray-600 dark:hover:text-gray-200"
              >
                ✕
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Title</label>
                <input
                  type="text"
                  value={pgForm.title}
                  onChange={(e) => setPgForm({ ...pgForm, title: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 dark:bg-gray-800 text-gray-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Category</label>
                  <input
                    type="text"
                    value={pgForm.category}
                    onChange={(e) => setPgForm({ ...pgForm, category: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 dark:bg-gray-800 text-gray-900 dark:text-white"
                  />
                  <p className="text-[10px] text-gray-500 mt-1">Umbrella value (e.g. Grocery) when merging sub-categories.</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">City</label>
                  <input
                    type="text"
                    value={pgForm.city}
                    onChange={(e) => setPgForm({ ...pgForm, city: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 dark:bg-gray-800 text-gray-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">State</label>
                  <input
                    type="text"
                    value={pgForm.state}
                    onChange={(e) => setPgForm({ ...pgForm, state: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 dark:bg-gray-800 text-gray-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <p className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Merge other discovery runs in this market
                </p>
                {pgLoading ? (
                  <p className="text-xs text-gray-500 flex items-center gap-1.5">
                    <RefreshCw className="w-3 h-3 animate-spin" /> Loading candidates…
                  </p>
                ) : pgCandidates.length === 0 ? (
                  <p className="text-xs text-gray-500">
                    No other unparented discovery runs in {[campaign.city, campaign.state].filter(Boolean).join(', ') || 'this market'}.
                  </p>
                ) : (
                  <ul className="space-y-1.5 max-h-48 overflow-y-auto rounded-lg border border-gray-200 dark:border-gray-700 p-2">
                    {pgCandidates.map((c) => (
                      <li key={c.id}>
                        <label className="flex items-center gap-2 text-xs text-gray-700 dark:text-gray-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={pgMergeIds.has(c.id)}
                            onChange={(e) => {
                              setPgMergeIds((prev) => {
                                const next = new Set(prev);
                                if (e.target.checked) next.add(c.id); else next.delete(c.id);
                                return next;
                              });
                            }}
                            className="rounded border-gray-300"
                          />
                          <span className="flex-1 truncate">
                            {c.title || c.business_name || `${c.category ?? ''} · ${c.city ?? ''}`}
                          </span>
                          <span className="text-[10px] text-gray-500">
                            {[c.category, c.intelligence_focus, c.intelligence_campaign_kind].filter(Boolean).join(' · ')}
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
                {pgMergeIds.size > 0 && (
                  <p className="text-[10px] text-violet-600 dark:text-violet-400 mt-1">
                    {pgMergeIds.size + 1} campaign{pgMergeIds.size > 0 ? 's' : ''} will attach to the proving ground.
                  </p>
                )}
              </div>

              {pgError && (
                <div className="rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 px-3 py-2 text-xs text-red-700 dark:text-red-400">
                  {pgError}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 p-6 border-t border-gray-200 dark:border-gray-700">
              <button
                onClick={() => setPgModalOpen(false)}
                className="px-4 py-2 text-sm rounded-lg border border-gray-200 hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-800"
              >
                Cancel
              </button>
              <button
                onClick={handlePromoteToProvingGround}
                disabled={pgSubmitting || !pgForm.category.trim() || !pgForm.city.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm rounded-lg bg-violet-600 text-white hover:bg-violet-700 disabled:opacity-50"
              >
                {pgSubmitting ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <FlaskConical className="w-3.5 h-3.5" />}
                {pgSubmitting ? 'Promoting…' : pgMergeIds.size > 0 ? `Promote + merge ${pgMergeIds.size}` : 'Promote'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function DetailField({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div>
      <dt className="text-xs font-medium text-gray-500 dark:text-gray-500">{label}</dt>
      <dd className="text-sm text-gray-900 dark:text-white mt-0.5">{value ?? '—'}</dd>
    </div>
  );
}
