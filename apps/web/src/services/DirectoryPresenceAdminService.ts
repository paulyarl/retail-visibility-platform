/**
 * DirectoryPresenceAdminService — admin service for managing directory
 * presence seeds. Extends AdminApiSingleton (requires platform admin auth).
 *
 * Wraps:
 *   - GET    /api/admin/directory-presence/presence-seeds
 *   - GET    /api/admin/directory-presence/presence-seeds/:id
 *   - POST   /api/admin/directory-presence/presence-seeds
 *   - POST   /api/admin/directory-presence/presence-seeds/:id/publish
 *   - POST   /api/admin/directory-presence/presence-seeds/:id/invite
 *   - PATCH  /api/admin/directory-presence/presence-seeds/:id/fields
 *   - PATCH  /api/admin/directory-presence/presence-seeds/:id/status
 *   - DELETE /api/admin/directory-presence/presence-seeds/:id
 *   - POST   /api/admin/directory-presence/presence-seeds/:id/tokens/:tokenId/revoke
 */
import { AdminApiSingleton } from '@/providers/base/AdminApiSingleton';
import { directoryListingService } from '@/services/DirectoryListingSingletonService';
import type { OutreachProblem, AssembledReconScript } from '@/services/MarketingOpsService';
import type { PersistedQrStyle } from '@/lib/qr-engine';

/** A row from directory_photos, as served by /api/directory/:id/photos. */
export interface DirectoryListingPhoto {
  id: string;
  url: string;
  position: number;
  alt?: string | null;
  caption?: string | null;
}

/** Four-Act cascade per-prospect summary (seed detail / queue drill-down). */
export type CascadeActStatus = 'not_started' | 'in_progress' | 'done' | 'blocked';

export interface CascadeAct {
  act: 1 | 2 | 3 | 4;
  name: string;
  status: CascadeActStatus;
  detail: string;
  lastEventAt: string | null;
}

export interface CascadeTimelineEvent {
  id: string;
  source: 'seed_touch' | 'campaign_log' | 'gallery_event' | 'qr_scan';
  at: string;
  channel: string | null;
  outcome: string | null;
  label: string;
  notes: string | null;
}

export interface CascadeAct1Component {
  done: boolean;
  evidence: string | null;
}

export interface CascadePainCandidate {
  label: string;
  evidence: string | null;
  source: 'outreach_problem' | 'detected_signal';
  campaignId: string;
}

export interface CascadeAct1Readiness {
  c1: CascadeAct1Component;
  c2: CascadeAct1Component;
  c3: CascadeAct1Component;
  c4: CascadeAct1Component;
  painCandidates: CascadePainCandidate[];
  audit: { auditId: string; campaignId: string; createdAt: string | null } | null;
  deskFact: {
    label: string | null;
    field: string | null;
    expected: string | null;
    actual: string | null;
    campaignId: string;
  } | null;
  scriptCampaignId: string | null;
}

export interface SeedCascadeSummary {
  seedId: string;
  businessName: string | null;
  seedStatus: string;
  outreachState: string;
  publishedAt: string | null;
  announceScheduledAt: string | null;
  announceDeliveredAt: string | null;
  announceChannel: string | null;
  /** Latest tracked signal (claim_invite / cascade scan) after the announce. */
  trackedSignalAt: string | null;
  /** §2.1 silence rule — announce + window when delivered with no signal and
   *  no follow-up sent yet; null when suppressed or no announce. */
  announceFollowUpDueAt: string | null;
  ownerPhone: string | null;
  ownerEmail: string | null;
  listingPhone: string | null;
  listingEmail: string | null;
  listingWhatsapp: string | null;
  acts: CascadeAct[];
  /** Present on fresh responses; absent from pre-act1 payloads. */
  act1?: CascadeAct1Readiness;
  gate: {
    act1Cleared: boolean;
    act3Cleared: boolean;
    gateCleared: boolean;
    reason: string;
    galleryOpenedAt: string | null;
    galleryTaggedScanAt: string | null;
    confirmScanAt: string | null;
    missing: string[];
  };
  linkedCampaigns: Array<{
    id: string;
    displayId: string | null;
    businessName: string | null;
    stage: string | null;
    linkRole: string;
  }>;
  timeline: CascadeTimelineEvent[];
}

/** Four-Act cascade cohort funnel row. */
export interface CascadeCohortRow {
  seedId: string;
  businessName: string | null;
  seedBatch: string | null;
  status: string;
  act1Verified: boolean;
  act2Aware: boolean;
  act3Cleared: boolean;
  act4Scheduled: boolean;
  act4Done: boolean;
  claimed: boolean;
  organicClaim: boolean;
  announceScheduledAt: string | null;
  announceDeliveredAt: string | null;
  ageDays: number | null;
}

export interface CascadeCohortSummary {
  cohort: { seedBatch: string | null; seedIds: string[] | null };
  totals: {
    seeds: number;
    act1Verified: number;
    act2Aware: number;
    act3Cleared: number;
    act4Scheduled: number;
    act4Done: number;
    claimed: number;
    organicClaims: number;
  };
  rates: {
    act1Verified: number;
    act2Aware: number;
    act3Cleared: number;
    act4Scheduled: number;
    claimed: number;
  };
  rows: CascadeCohortRow[];
}

/** Four-Act cascade announce queue row (migration 348). */
export interface DirectoryAnnounceQueueRow {
  seedId: string;
  tenantId: string;
  status: string;
  businessName: string | null;
  category: string;
  city: string;
  state: string;
  publishedAt: string | null;
  ageDays: number | null;
  announceScheduledAt: string | null;
  announceDeliveredAt?: string | null;
  touchCount?: number;
  lastTouchOutcome?: string | null;
  channel: string | null;
  claimUrl: string | null;
  placeUrl: string | null;
  ownerPhone: string | null;
  ownerEmail: string | null;
  listingPhone: string | null;
  listingEmail: string | null;
  listingWhatsapp: string | null;
  /** Prospect queue entry id — deep-link anchor for the communications hub. */
  queueEntryId?: string | null;
}

/** A city/state market facet for the announce queue filter dropdown. */
export interface DirectoryAnnounceQueueMarket {
  city: string;
  state: string;
  label: string;
}

/** Paginated announce queue response: rows + filtered total + filter facets. */
export interface DirectoryAnnounceQueueResult {
  rows: DirectoryAnnounceQueueRow[];
  total: number;
  categories: string[];
  markets: DirectoryAnnounceQueueMarket[];
}

// ─── Identity Packet (source-scored seed decision) ───────────────────────
export type IdentitySourceTier =
  | 'authoritative'
  | 'first_party'
  | 'major_aggregator'
  | 'secondary_aggregator'
  | 'inferred';
export type IdentityFieldKey =
  | 'name'
  | 'address'
  | 'phone'
  | 'whatsapp'
  | 'website'
  | 'hours'
  | 'primary_category'
  | 'snap_ebt'
  | 'attributes';
export type IdentityRecommendationBand = 'ready' | 'review' | 'blocked';
export type IdentityEvidenceState =
  | 'confirmed'
  | 'observed'
  | 'probable'
  | 'conflicting'
  | 'not_found_during_discovery'
  | 'not_checked'
  | 'owner_confirmed'
  | 'owner_corrected'
  | 'owner_disputed';

/** Operator-entered ledger source (mkt_identity_evidence). */
export interface IdentityEvidenceRow {
  id: string;
  campaignId: string | null;
  businessProspectId: string | null;
  sourceName: string;
  sourceUrl: string | null;
  tier: IdentitySourceTier;
  independenceGroup: string;
  evidenceState: IdentityEvidenceState;
  corroborates: IdentityFieldKey[];
  ownerName: string | null;
  ownerPhone: string | null;
  ownerEmail: string | null;
  accessedAt: string | null;
  notes: string | null;
  createdBy: string | null;
  createdAt: string;
  /** Captured on a sibling campaign in the same business prospect group. */
  shared: boolean;
}

export interface IdentityOwnerContact {
  name: string | null;
  phone: string | null;
  email: string | null;
  sourceName: string;
  evidenceId: string;
  capturedAt: string | null;
}

export interface IdentityEvidenceInput {
  campaignId: string;
  sourceName: string;
  sourceUrl?: string | null;
  tier?: IdentitySourceTier;
  evidenceState?: IdentityEvidenceState;
  corroborates?: IdentityFieldKey[];
  ownerName?: string | null;
  ownerPhone?: string | null;
  ownerEmail?: string | null;
  accessedAt?: string | null;
  notes?: string | null;
}

export interface IdentityPacketSourceRef {
  name: string;
  tier: IdentitySourceTier;
  independenceGroup: string;
  agrees: boolean;
  evidenceState?: string | null;
  url?: string | null;
  accessedAt?: string | null;
  manual?: boolean;
  /** Authority class (eligibility axis) — which dimension this source testifies on. */
  authorityClass?: string | null;
  /** The evidence dimension; null for the owner axis. */
  dimension?: string | null;
  /** True when this source came from discovery provenance (partial lane). */
  discovery?: boolean;
}

export interface IdentityPacketFieldScore {
  field: IdentityFieldKey;
  value: string | null;
  required: boolean;
  score: number;
  agreementWeight: number;
  /** Authoritative disagreement weight — material (drives the veto). */
  conflictWeight: number;
  /** Corroborator disagreement weight — NAP drift (reportable, never a veto). */
  driftWeight?: number;
  /** True when operator authority evidence adjudicated this field's conflict. */
  adjudicated?: boolean;
  /** The operator source that adjudicated, when `adjudicated`. */
  adjudicatedBy?: string | null;
  independentSources: number;
  sources: IdentityPacketSourceRef[];
}

export interface IdentityPacketLedgerEntry {
  name: string;
  tier: IdentitySourceTier;
  independenceGroup: string;
  url: string | null;
  accessedAt: string | null;
  fields: IdentityFieldKey[];
  /** True when an operator-entered source contributed to this row. */
  manual: boolean;
}

export interface IdentityPacket {
  campaignId: string;
  businessName: string | null;
  /** Resolved business city/state for the Verify record prefill (not scored fields). */
  addressCity: string | null;
  addressState: string | null;
  addressZip: string | null;
  /** Raw business_hours day-map from the campaign record (Verify modal
   *  prefill); the scored `hours` field carries a display summary. */
  businessHours: Record<string, any> | null;
  /** Campaign-record contact + profile lists (Verify modal prefill — the
   *  modal re-submits them verbatim and the campaign write replaces the
   *  columns, so they must round-trip). */
  email: string | null;
  /** Campaign-record business WhatsApp number (Verify record prefill). */
  whatsapp: string | null;
  socialProfiles: Array<{ platform: string; url: string }>;
  directoryProfiles: Array<{
    platform: string;
    url: string;
    claim_status?: 'claimed' | 'unclaimed' | 'unknown';
    star_rating?: number | null;
    review_count?: number | null;
    category?: string;
  }>;
  identityStatus: 'confirmed' | 'ambiguous' | 'mismatched';
  operationalStatus: 'active' | 'likely_active' | 'inactive' | 'unable_to_verify';
  callConfirmed: boolean | null;
  snapSourced: boolean;
  fields: Array<{ field: IdentityFieldKey; value: string | null; sources: IdentityPacketSourceRef[] }>;
  ledger: IdentityPacketLedgerEntry[];
  /** Operator-entered sources visible here (own campaign + prospect siblings). */
  manualEvidence: IdentityEvidenceRow[];
  /** Newest captured owner contact, or null when none captured yet. */
  ownerContact: IdentityOwnerContact | null;
  score: {
    identityScore: number;
    operationalScore: number;
    band: IdentityRecommendationBand;
    pushRecommended: boolean;
    vetoes: Array<{ code: string; message: string }>;
    qcSignals: Array<{ code: string; severity: 'info' | 'warn' | 'error'; message: string; field?: IdentityFieldKey }>;
    fields: IdentityPacketFieldScore[];
    /** The dimension gate — the seed decision (spec §2). */
    gate?: {
      decision: 'guaranteed' | 'earned' | 'rescued' | 'blocked';
      satisfiedCount: number;
      /** Sum of the four dimension strengths (presence + citations). */
      dimensionStrength: number;
      /** Proven recent activity (reviews / ratings / recency axis) — not a dimension. */
      supportingStrength: number;
      /** dimensionStrength + supportingStrength. */
      totalStrength: number;
      earned: boolean;
      guaranteed: boolean;
      ownerOverRule: boolean;
      /** Discovery doubt markers capped a depth-qualified gate at 'earned'. */
      doubtCapped?: boolean;
      blockers: string[];
      dimensions: Array<{
        dimension: string;
        satisfied: boolean;
        strength: number;
        sourceCount: number;
      }>;
    };
  };
  seed: { id: string; status: string; publicUrl: string | null; isPublished: boolean } | null;
  /** Persisted operator seed decision ('wait'), or null when none recorded. */
  seedDecision: { decision: string; at: string; by: string | null } | null;
  /**
   * Qualification lane — 'partial' when the packet scored on discovery
   * evidence (no real business_analysis audit), 'full' when an audit drove
   * the evidence model. Mirrors triage's two-lane verdict.
   */
  lane?: 'full' | 'partial';
  /** Discovery seed-confidence meter (partial lane only). */
  seedConfidence?: {
    score: number;
    band: 'high' | 'medium' | 'low' | 'insufficient';
    factors: Array<{ label: string; delta: number }>;
  } | null;
  generatedAt: string;
}

export interface DirectoryPresenceSeedSummary {
  id: string;
  tenantId: string;
  listingId: string;
  businessName: string;
  category: string;
  city: string;
  state: string;
  status: string;
  identityConfidence: string;
  categoryFit: string;
  seedBatch: string;
  snapEbtReported: boolean;
  snapEbtAsOf: string | null;
  snapEbtSource: string | null;
  snapEbtSourceName: string | null;
  /** OQ1 — listing fulfillment columns (migration 337), tri-state. */
  deliveryOffered: boolean | null;
  pickupOffered: boolean | null;
  fulfillmentAsOf: string | null;
  fulfillmentSource: string | null;
  fulfillmentSourceName: string | null;
  hasClaimToken: boolean;
  claimTokenExpiresAt: string | null;
  createdAt: string;
  publishedAt: string | null;
  invitedAt: string | null;
  claimedAt: string | null;
  outreachState?: string;
  outreachStateEnteredAt?: string | null;
  outreachScheduledAt?: string | null;
  /** Owner-typed category labels awaiting operator accept/reject
   *  (migration 274 — see the seed detail's Owner Verification section). */
  pendingOwnerProposals?: number;
}

/** A linked campaign on the templated-description worklist row. */
export interface TemplatedSeedCampaign {
  id: string;
  displayId: string | null;
  title: string | null;
  scope: string | null;
  linkRole: 'primary' | 'sibling' | 'recovery';
  stage: string | null;
  /** True when a non-stub business_analysis audit exists on the campaign. */
  hasRealAudit: boolean;
}

export interface TemplatedDescriptionSeed {
  id: string;
  tenantId: string;
  listingId: string;
  slug: string | null;
  businessName: string;
  category: string;
  city: string;
  state: string;
  status: string;
  seedBatch: string;
  description: string;
  descriptionSource: string | null;
  descriptionSourceAt: string | null;
  campaigns: TemplatedSeedCampaign[];
  createdAt: string;
  publishedAt: string | null;
}

export interface DirectoryPresenceSeedDetail {
  seed: any;
  listing: any;
  /** Producing prospect-queue entry (newest by created_at). Present while a
   *  verify_then_outreach resolution is pending — the seed detail renders the
   *  shared ResolveVerificationModal against this row. Structural
   *  VerificationEntryLike shape plus queue status/verification. */
  producingQueueEntry: {
    id: string;
    business_name: string | null;
    title: string | null;
    category: string | null;
    city: string | null;
    state: string | null;
    status: string | null;
    business_snapshot: Record<string, any> | null;
    verification: Record<string, any> | null;
  } | null;
  provenance: Array<{
    id: string;
    fieldKey: string;
    value: string | null;
    sourceName: string | null;
    sourceUrl: string | null;
    accessedAt: string | null;
    confidence: string;
    showOnPublic: boolean;
  }>;
  claimTokens: Array<{
    id: string;
    token: string;
    shortCode: string | null;
    expiresAt: string;
    consumedAt: string | null;
    consumedBy: string | null;
    createdAt: string;
  }>;
}

export interface CreateSeedRequest {
  businessName: string;
  address: string;
  city: string;
  state: string;
  zipCode?: string;
  phone?: string;
  website?: string;
  primaryCategory: string;
  secondaryCategories?: string[];
  latitude?: number;
  longitude?: number;
  snapEbtReported?: boolean;
  snapEbtAsOf?: string;
  snapEbtSource?: string;
  snapEbtSourceName?: string;
  deliveryOffered?: boolean | null;
  pickupOffered?: boolean | null;
  fulfillmentAsOf?: string;
  fulfillmentSource?: string;
  fulfillmentSourceName?: string;
  attributes?: DirectoryListingAttribute[];
  seedBatch: string;
  identityConfidence: 'high' | 'medium';
  categoryFit: 'verified' | 'probable';
  notes?: string;
  slug?: string;
  businessHours?: any;
  /** SEO enrichment fields (prefilled from the campaign seo-preview). */
  description?: string;
  keywords?: string[];
  sameAs?: string[];
  seoEnrichment?: any;
  provenance?: Array<{
    fieldKey: string;
    value?: string;
    sourceName?: string;
    sourceUrl?: string;
    accessedAt?: string;
    confidence?: 'high' | 'medium' | 'low';
    showOnPublic?: boolean;
  }>;
}

export interface InviteResult {
  token: string;
  shortCode: string | null;
  expiresAt: string;
  /** §7.2 — present when the seed sits in a volunteered group: the action
   *  minted tokens for all unclaimed members and sent one grouped email. */
  grouped?: boolean;
  emailedTo?: string;
  minted?: Array<{ seedId: string; businessName: string; city: string | null; state: string | null; claimUrl: string }>;
}

/** A sourced attribute chip stored on the listing (migration 267). */
export interface DirectoryListingAttribute {
  key: string;
  label: string;
  sourcePlatform?: string;
  sourceUrl?: string;
  asOf?: string;
  ownerConfirmed?: boolean;
}

/** SEO packet composed from a campaign's audits (SeedSeoComposer) —
 *  full lane = business_analysis; partial lane = category_identification. */
export interface SeedSeoPreview {
  hasAudit: boolean;
  hasCategoryIdAudit: boolean;
  businessName: string;
  metaTitle: string;
  description: string;
  keywords: string[];
  secondaryCategories: string[];
  sameAs: string[];
  schemaTypeHint: string | null;
  seoEnrichment: Record<string, unknown> | null;
}

/** A predefined attribute chip from the category-aware picker (migration 268). */
export interface DirectoryAttributeDefinition {
  attributeKey: string;
  label: string;
  groupKey: string;
  defaultSourcePlatform?: string | null;
  sortOrder: number;
}

/** An attribute suggestion mined from intelligence audits (scan/audit-sourced). */
export interface DirectoryAttributeSuggestion {
  key: string;
  label: string;
  sourcePlatform?: string | null;
  sourceUrl?: string | null;
  asOf?: string | null;
  origin: string;
  matchedDefinitionKey: string | null;
}

/** On-page report-banner QR design — the snake_case projection of a
 *  tenant_storefront_qr_settings row, written by the operator designer and
 *  read back as designer prefill. The public listing carries the camelCase
 *  PersistedQrStyle projection (@/lib/qr-engine). */
export interface BannerQrStyleUpdate {
  /** Enable flags — applying a banner design also activates styled QR on the
   *  tenant row so the design survives claim (tier gates apply post-claim). */
  qr_enabled?: boolean;
  qr_styled_enabled?: boolean;
  qr_directory?: boolean;
  qr_dot_type?: string;
  qr_corner_type?: string;
  qr_corner_dot_type?: string;
  qr_dot_color?: string;
  qr_corner_color?: string;
  qr_corner_dot_color?: string;
  qr_bg_color?: string;
  qr_custom_colors_enabled?: boolean;
  qr_gradient_enabled?: boolean;
  qr_gradient_start?: string;
  qr_gradient_end?: string;
  qr_gradient_on_dots?: boolean;
  qr_gradient_on_corners?: boolean;
  qr_gradient_on_corner_dots?: boolean;
  qr_logo?: boolean;
  qr_logo_shape?: string;
}

/** An advisory attribute recommendation from a business audit's
 *  recommended_attributes — NOT a sourced observation (no evidence). */
export interface DirectoryAttributeRecommendation {
  key: string;
  label: string;
  platform?: string | null;
  basis?: string | null;
  rationale?: string | null;
  currentState?: string | null;
  matchedDefinitionKey: string | null;
}

/** A full attribute-definition row (management view — includes id + active flag). */
export interface DirectoryAttributeDefinitionRow extends DirectoryAttributeDefinition {
  id: string;
  appliesToCategories: string[] | null;
  isActive: boolean;
}

// ============================
// Directory Traffic (Layer 1 readout — user_behavior_simple)
// docs/LocalBiz/directory_presence_traffic_surface_sprint_plan.md §3, §8
// ============================

export interface SeedTrafficSummary {
  seedId: string;
  tenantId: string;
  listingId: string;
  businessName: string | null;
  slug: string | null;
  category: string;
  city: string;
  state: string;
  status: string;
  seedBatch: string;
  views: number;
  uniqueSessions: number;
  views7d: number;
  views30d: number;
}

export interface TrafficTimeseriesPoint {
  day: string;
  views: number;
  uniqueSessions: number;
}

export interface SurfaceBreakdownRow {
  surface: string;
  views: number;
  uniqueSessions: number;
}

/** A category / location / home shelf browse surface (non-entry). */
export interface ShelfTrafficRow {
  pageType: string;
  entityId: string;
  label: string;
  surface: string | null;
  views: number;
  uniqueSessions: number;
}

/** Entry views attributed back to the shelf that referred them. */
export interface ShelfReferralRow {
  shelf: string;
  views: number;
  uniqueSessions: number;
}

/** Entry views grouped by source/channel (`qr`, `shelf`, or a `utm_source`). */
export interface EntrySourceRow {
  source: string;
  views: number;
  uniqueSessions: number;
}

export interface DirectoryTrafficDashboard {
  daysBack: number;
  surface: string | null;
  totals: {
    views: number;
    uniqueSessions: number;
    seedsWithTraffic: number;
    totalSeeds: number;
  };
  topSeeds: SeedTrafficSummary[];
  categoryBreakdown: Array<{
    category: string;
    views: number;
    uniqueSessions: number;
    seeds: number;
  }>;
  daily: TrafficTimeseriesPoint[];
  surfaceBreakdown: SurfaceBreakdownRow[];
  /** Shelf surfaces (category / location / home). Computed with daysBack +
   *  surface only — entry filters do not apply. */
  shelves: ShelfTrafficRow[];
  /** Entry views grouped by referring shelf (respects entry filters). */
  shelfReferrals: ShelfReferralRow[];
  /** Entry views grouped by source/channel — `qr`, `shelf`, `utm_source`
   *  (respects entry filters; organic/direct views are unattributed). */
  entrySources: EntrySourceRow[];
  /** Distinct seed category/city/state across all seeds — filter dropdown
   *  options. Unfiltered by design so the list stays stable. */
  facets: {
    categories: string[];
    cities: string[];
    states: string[];
  };
}

export interface SeedTrafficDetail {
  seedId: string;
  tenantId: string;
  listingId: string;
  businessName: string | null;
  slug: string | null;
  category: string;
  city: string;
  state: string;
  status: string;
  seedBatch: string;
  daysBack: number;
  surface: string | null;
  views: number;
  uniqueSessions: number;
  views7d: number;
  views30d: number;
  views90d: number;
  avgDurationSeconds: number;
  daily: TrafficTimeseriesPoint[];
  topReferrers: Array<{ referrer: string; views: number }>;
  deviceSplit: Array<{ deviceType: string; views: number }>;
  surfaceBreakdown: SurfaceBreakdownRow[];
}

// ============================
// Directory Engagement (Layer 3 — directory_presence_events)
// ============================

export interface DirectoryPresenceRecentEvent {
  id: string;
  eventType: string;
  sessionId: string | null;
  deviceType: string | null;
  dwellMs: number | null;
  referrer: string | null;
  createdAt: string;
}

export interface DirectoryEngagementSummary {
  tenantId: string;
  daysBack: number;
  views: number;
  claimClicks: number;
  callClicks: number;
  directionsClicks: number;
  storefrontClicks: number;
  qrScans: number;
  uniqueSessions: number;
  avgDwellMs: number;
  eventCounts: Array<{ eventType: string; events: number; sessions: number }>;
  deviceSplit: Array<{ deviceType: string; events: number }>;
}

export interface DirectoryClaimFunnel {
  views: number;
  viewSessions: number;
  claimClicks: number;
  claimsAccepted: number;
  viewToClickRate: number | null;
  clickToAcceptRate: number | null;
  viewToAcceptRate: number | null;
}

export interface DirectoryEngagementDashboard {
  daysBack: number;
  totals: {
    views: number;
    claimClicks: number;
    callClicks: number;
    directionsClicks: number;
    storefrontClicks: number;
    qrScans: number;
    uniqueSessions: number;
    avgDwellMs: number;
  };
  eventCounts: Array<{ eventType: string; events: number; sessions: number }>;
  topSeeds: Array<{
    seedId: string;
    businessName: string | null;
    slug: string | null;
    category: string;
    city: string;
    state: string;
    views: number;
    claimClicks: number;
    sessions: number;
  }>;
  funnel: DirectoryClaimFunnel;
}

/** Per-surface engagement rollup spanning entries AND shelves (migration 295). */
export interface SurfaceEngagementRow {
  surface: string;
  views: number;
  sessions: number;
  clickThroughs: number;
  ctaClicks: number;
  filters: number;
  avgDwellMs: number;
  clickThroughRate: number | null;
}

// ============================
// Seed Funnel Analytics (W3 UI — spec §6, §10)
// ============================

export interface CohortFunnelMetrics {
  seeds: number;
  contactable: number;
  invited: number;
  claimed: number;
  claimed30d: number;
  napVerified: number;
  ownerCorrected: number;
  converted: number;
  retention90d: number;
  paid: number;
  touches: number;
  cacEstimate: number | null;
  inviteScans: number;
  inviteScanRate: number | null;
  inviteScansMail: number;
  inviteScansWalkin: number;
  inviteScansSocial: number;
  inviteScansEmail: number;
  inviteScanRateMail: number | null;
  inviteScanRateWalkin: number | null;
  inviteScanRateSocial: number | null;
  inviteScanRateEmail: number | null;
  /** Spec §5.7 — report-delivery QR scans (report_delivery_* surfaces). */
  reportScans: number;
  reportScanRate: number | null;
  reportScansPhone: number;
  reportScansEmail: number;
  reportScansSocial: number;
  reportScansInPerson: number;
  reportScansText: number;
  reportScanRatePhone: number | null;
  reportScanRateEmail: number | null;
  reportScanRateSocial: number | null;
  reportScanRateInPerson: number | null;
  reportScanRateText: number | null;
  /** Banner-served report QR scans (`report_banner`) — self-serve, so counted
   *  outside `reportScans` (the delivery rate stays delivery-only). */
  reportScansBanner: number;
  reportScanRateBanner: number | null;
}

export interface ConversionScoreBreakdown {
  s1: number;
  s2: number;
  s3: number;
  s4: number;
  w1: number;
  w2: number;
  w3: number;
  w4: number;
  converted: number;
  threshold: number;
}

export interface GateResult {
  gate: string;
  description: string;
  value: number | null;
  threshold: number;
  pass: boolean | null;
}

export type CohortGrade = 'directional' | 'decision_grade';

export interface ScalingReadiness {
  citiesPassing: string[];
  categoriesPassing: string[];
  ruleMet: boolean;
  note: string;
}

export interface PotentialDuplicateSeed {
  seedIds: string[];
  matchKey: 'phone' | 'address_city' | 'name_city';
  names: string[];
}

export interface CohortFunnelReport {
  cohortKey: string;
  campaignId?: string | null;
  displayId?: string | null;
  category?: string | null;
  city?: string | null;
  state?: string | null;
  focus?: string | null;
  /** 'proving_ground' when the cohort is a PG workspace. */
  campaignCategory?: string | null;
  metrics: CohortFunnelMetrics;
  gates: GateResult[];
  grade: CohortGrade;
  deferredGates: Array<{ gate: string; reason: string }>;
  conversionScoreBreakdown?: ConversionScoreBreakdown;
  medianDaysToClaim?: number | null;
  scalingReadiness?: ScalingReadiness;
}

export interface SeedBatchSummary {
  seedBatch: string;
  totalSeeds: number;
  publishedSeeds: number;
  claimedSeeds: number;
  invitedSeeds: number;
  cities: string[];
  categories: string[];
  /** Modal city ("City, ST") — what the cohort mostly is, not what sorts first. */
  topCity: string | null;
  /** Modal shelf — same rationale as topCity. */
  topCategory: string | null;
  /** MIN(created_at) across the batch's seeds — the cohort's birth date. */
  createdAt: string | null;
  /** Proving grounds this batch's seeds are linked to (usually 0 or 1). */
  provingGrounds: Array<{ id: string; displayId: string | null }>;
  /** Source campaign parsed from a convention label (from-campaign-{id}). */
  sourceCampaigns: Array<{ id: string; displayId: string | null }>;
  /** Seek batches these seeds' prospects came from (queue lineage). */
  seekBatches: Array<{ id: string; batchSlug: string | null; intelligenceFocus: string | null }>;
  /** Lens(es) this cohort traces to — via seek batch, linked campaign, or
   *  the campaign encoded in a convention label. */
  focuses: string[];
}

export interface SeedBatchFilters {
  seedBatch?: string;
  city?: string;
  category?: string;
  dateFrom?: string;
  dateTo?: string;
  focus?: string;
  seekBatch?: string;
}

export interface SeekBatchFilters {
  batch?: string;
  city?: string;
  category?: string;
  focus?: string;
  status?: string;
  dateFrom?: string;
  dateTo?: string;
}

export interface CategoryRollup {
  category: string;
  metrics: CohortFunnelMetrics;
  gates: GateResult[];
  grade: CohortGrade;
  conversionScoreBreakdown: ConversionScoreBreakdown;
}

export interface CohortFunnelResponse {
  generatedAt: string;
  filters: Record<string, unknown>;
  cohorts: CohortFunnelReport[];
  combined: CohortFunnelReport;
  categoryRollups: CategoryRollup[];
  medianDaysToClaim: number | null;
  scalingReadiness: ScalingReadiness;
  potentialDuplicateSeeds: PotentialDuplicateSeed[];
  duplicateSeedCount: number;
  /** Distinct campaign category/city/state across funnel cohorts — filter
   *  dropdown options. Unfiltered by design so the list stays stable. */
  facets: {
    categories: string[];
    cities: string[];
    states: string[];
  };
}

export interface OutreachTouch {
  id: string;
  seedId: string;
  channel: string;
  outcome: string | null;
  notes: string | null;
  operatorId: string | null;
  occurredAt: string;
  createdAt: string;
  // Migration 295 — call recording (pre-campaign touches).
  recording_url?: string | null;
  recording_duration_seconds?: number | null;
  recording_provider?: string | null;
  recording_attached_at?: string | null;
  recording_attached_by?: string | null;
}

export interface ClaimInviteQrKitMeta {
  seedId: string;
  token: string;
  shortCode: string | null;
  qrUrl: string;
  qrUrlWalkin: string;
  qrUrlSocial: string;
  qrUrlEmail: string;
  claimUrl: string;
  shortClaimUrl: string | null;
  businessName: string;
  addressLines: string[];
  expiresAt: string | null;
}

export interface ReEngagementSuggestion {
  suggested: boolean;
  reasons: string[];
  delta: {
    prior_version: number | null;
    meaningful: boolean;
    changes: string[];
    new_sources: string[];
    identity_changes: string[];
    new_owner_verifications: number;
    status_changed: boolean;
    claim_newly_available: boolean;
    new_signals: string[];
  } | null;
  priorVersion: number | null;
  currentVersion: number | null;
  lastDeliveryAt: string | null;
  priorViewed: boolean;
  seedClaimed: boolean;
}

export interface ReportDeliveryQrKitMeta {
  seedId: string;
  reportVersion: number;
  reportStatus: string;
  token: string;
  shortCode: string | null;
  qrUrlPhone: string;
  qrUrlEmail: string;
  qrUrlSocial: string;
  qrUrlInPerson: string;
  qrUrlText: string;
  reportPreviewUrl: string;
  claimUrl: string;
  businessName: string;
  expiresAt: string | null;
}

// ── Outreach Anchors ────────────────────────────────────────────────────

export type ManualAnchorType =
  | 'identity_verification'
  | 'address_verification'
  | 'hours_verification'
  | 'operating_status_verification'
  | 'website_or_profile_claim'
  | 'category_verification'
  | 'service_verification'
  | 'customer_discovery_problem'
  | 'listing_accuracy'
  | 'seed_claim_invitation'
  | 'owner_reported_pain'
  | 'custom';

export interface ManualOutreachAnchor {
  id: string;
  seed_id: string | null;
  campaign_id: string | null;
  business_prospect_id: string | null;
  anchor_type: ManualAnchorType;
  status: 'draft' | 'active' | 'used' | 'retired';
  title: string;
  operator_thesis: string;
  observed_issue: string | null;
  evidence_summary: string | null;
  evidence_refs: any[];
  verification_question: string;
  pain_question: string | null;
  recommended_transition: string | null;
  expected_verification: string;
  created_by: string;
  activated_by: string | null;
  created_at: string;
  activated_at: string | null;
  retired_at: string | null;
}

export interface CreateAnchorInput {
  anchorType: ManualAnchorType;
  title: string;
  operatorThesis: string;
  observedIssue?: string;
  evidenceSummary?: string;
  verificationQuestion: string;
  painQuestion?: string;
  recommendedTransition?: string;
  expectedVerification?: string;
}

export interface UpdateAnchorInput {
  title?: string;
  operatorThesis?: string;
  observedIssue?: string;
  evidenceSummary?: string;
  verificationQuestion?: string;
  painQuestion?: string;
  recommendedTransition?: string;
  expectedVerification?: string;
}

export type AnchorVerificationResultType =
  | 'not_attempted'
  | 'unreachable'
  | 'identity_confirmed'
  | 'identity_not_confirmed'
  | 'fact_confirmed'
  | 'fact_corrected'
  | 'fact_disputed'
  | 'pain_confirmed'
  | 'pain_not_present'
  | 'pain_discovered'
  | 'claim_accepted'
  | 'claim_declined'
  | 'follow_up_requested'
  | 'other';

export interface AnchorVerificationResult {
  type: AnchorVerificationResultType;
  field?: string;
  value?: unknown;
  previous_value?: unknown;
  new_value?: unknown;
  confidence?: string;
  owner_response?: string;
}

/** Seed-side verification call script (spec §13.3 seed path). */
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
  anchor: {
    id: string;
    anchor_type: string;
    title: string;
    verification_question: string;
    pain_question: string | null;
    recommended_transition: string | null;
    operator_thesis: string;
  } | null;
  callContext: {
    phone: string | null;
    business_name: string | null;
    address: string | null;
    city: string | null;
    report_url: string;
    claim_url: string | null;
    claim_short_url: string | null;
  };
  /**
   * Verbatim outreach ammunition resolved through the seed's primary-linked
   * campaign → latest business_analysis audit (outreach_problems contract).
   * Empty for unlinked or unaudited seeds.
   */
  ammunition: OutreachProblem[];
  /**
   * The same audit's `benefits` lines — the upside counterpart to
   * ammunition. Empty for unlinked or unaudited seeds.
   */
  benefits: string[];
}

export interface DemoWindow {
  id: string;
  demo_window_started_at: string;
  demo_window_expected_end_at: string;
  demo_window_ended_at: string | null;
  demo_window_started_by: string | null;
}

export interface DemoWindowState {
  active: DemoWindow | null;
  windows: DemoWindow[];
}

// Seed-preview storefront (docs/LocalBiz/SEED_PREVIEW_STOREFRONT_SPEC.md)
export interface SeedPreviewInfo {
  tenantId: string;
  slug: string;
  storefrontUrl: string;
  expiresAt: string | null;
  createdAt: string;
  extensionsUsed: number;
  pageViews: number;
}

export interface SeedPreviewStatus {
  eligible: boolean;
  preview: SeedPreviewInfo | null;
}

export type SeedPreviewGenerateResult =
  | { ok: true; tenantId: string; slug: string; storefrontUrl: string; productsCreated: number; expiresAt: string; existing: boolean }
  | { ok: false; error: string };

export type SeedPreviewExtendResult =
  | { ok: true; expiresAt: string; extensionsUsed: number }
  | { ok: false; error: string; extensionsUsed: number; expiresAt: string | null };

// ── Owner-request triage (migration 322) ──────────────────────────────
// Anonymous claim/takedown requests resolved to this seed. sla_due_at is
// set only for intent='remove' — the privileged action carries the clock.

export type SeedOwnerRequestIntent = 'claim' | 'remove' | 'question';
export type SeedOwnerRequestStatus =
  | 'open' | 'acknowledged' | 'actioned'
  | 'dismissed_spam' | 'dismissed_not_credible';
export type SeedOwnerRequestTriageAction =
  | 'acknowledge' | 'actioned' | 'dismiss_spam' | 'dismiss_not_credible';

export interface SeedOwnerRequest {
  id: string;
  inquiry_id: string | null;
  intent: SeedOwnerRequestIntent;
  requester_role: string | null;
  credibility: string | null;
  sender_name: string | null;
  sender_email: string | null;
  sender_phone: string | null;
  sender_social: string | null;
  subject: string | null;
  sla_due_at: string | null;
  status: SeedOwnerRequestStatus;
  triaged_at: string | null;
  triaged_by: string | null;
  triage_note: string | null;
  created_at: string;
}

/** Owner-aware proactive ask — derived from seed state (contact on file,
 *  verification, outreach window, proposed shelves) so the requests panel
 *  isn't blind to what the seed already knows. */
export interface SeedOwnerSuggestion {
  key: string;
  title: string;
  detail?: string;
}

/** Public directory suggestion tied to a seed — 'minted' created it,
 *  'linked' was chain-tagged by an operator, 'possible' is a pending
 *  name+city match awaiting the link gesture. */
export interface SeedPublicSuggestion {
  id: string;
  business_name: string;
  city: string | null;
  state: string | null;
  submitter_email: string | null;
  submitter_comment: string | null;
  source_page: string | null;
  status: string;
  created_at: string;
  link_kind: 'minted' | 'linked' | 'possible';
  from_owner_contact: boolean;
}

export class DirectoryPresenceAdminService extends AdminApiSingleton {
  private static instance: DirectoryPresenceAdminService;

  private constructor() {
    super('directory-presence-admin');
  }

  public static getInstance(): DirectoryPresenceAdminService {
    if (!DirectoryPresenceAdminService.instance) {
      DirectoryPresenceAdminService.instance = new DirectoryPresenceAdminService();
    }
    return DirectoryPresenceAdminService.instance;
  }

  async listSeeds(filters?: {
    seedBatch?: string;
    status?: string;
    city?: string;
    state?: string;
    category?: string;
    identityConfidence?: string;
    categoryFit?: string;
    hasClaimToken?: string;
    outreachState?: string;
  }): Promise<DirectoryPresenceSeedSummary[]> {
    const params = new URLSearchParams();
    if (filters?.seedBatch) params.set('seedBatch', filters.seedBatch);
    if (filters?.status) params.set('status', filters.status);
    if (filters?.city) params.set('city', filters.city);
    if (filters?.state) params.set('state', filters.state);
    if (filters?.category) params.set('category', filters.category);
    if (filters?.identityConfidence) params.set('identityConfidence', filters.identityConfidence);
    if (filters?.categoryFit) params.set('categoryFit', filters.categoryFit);
    if (filters?.hasClaimToken) params.set('hasClaimToken', filters.hasClaimToken);
    if (filters?.outreachState) params.set('outreachState', filters.outreachState);
    const qs = params.toString();
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds${qs ? `?${qs}` : ''}`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return [];
    const data = result.data?.data ?? result.data;
    return (data as any)?.seeds ?? [];
  }

  /** GET /api/admin/directory-presence/presence-seeds/templated-descriptions
   *  Worklist of live seeds still showing the composer's template
   *  description — enrich by spawning a business-scope campaign (spawnCampaignFromSeed)
   *  and running a business_analysis audit on it. */
  async listTemplatedDescriptionSeeds(filters?: {
    status?: string;
    city?: string;
    state?: string;
    category?: string;
    seedBatch?: string;
    pgCampaignId?: string;
  }): Promise<TemplatedDescriptionSeed[]> {
    const params = new URLSearchParams();
    if (filters?.status) params.set('status', filters.status);
    if (filters?.city) params.set('city', filters.city);
    if (filters?.state) params.set('state', filters.state);
    if (filters?.category) params.set('category', filters.category);
    if (filters?.seedBatch) params.set('seedBatch', filters.seedBatch);
    if (filters?.pgCampaignId) params.set('pgCampaignId', filters.pgCampaignId);
    const qs = params.toString();
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/templated-descriptions${qs ? `?${qs}` : ''}`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return [];
    const data = result.data?.data ?? result.data;
    return (data as any)?.seeds ?? [];
  }

  async sendOwnerInvite(seedId: string): Promise<{ fired: boolean; reason: string } | null> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/send-owner-invite`,
      { method: 'POST', body: JSON.stringify({}) },
      undefined, 0,
    );
    return result.success ? ((result.data?.data ?? result.data) as any) : null;
  }

  async sweepOwnerInvites(scope: { batchId?: string; campaignId?: string }, limit = 200): Promise<{ evaluated: number; fired: number; results: Array<{ seedId: string; fired: boolean; reason: string }> } | null> {
    const result = await this.makeDefaultRequest<any>(
      '/api/admin/directory-presence/presence-seeds/owner-invite-sweep',
      { method: 'POST', body: JSON.stringify({ ...scope, limit }) },
      undefined, 0,
    );
    return result.success ? ((result.data?.data ?? result.data) as any) : null;
  }

  async getOwnerInviteStatus(scope: { seedId?: string; batchId?: string; campaignId?: string }): Promise<{ summary: any; rows: any[] } | null> {
    const qs = new URLSearchParams(Object.entries(scope).filter(([, v]) => v) as [string, string][]).toString();
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/owner-invite-status?${qs}`,
      { method: 'GET' },
      undefined, 0,
    );
    return result.success ? ((result.data?.data ?? result.data) as any) : null;
  }

  async getSeed(id: string): Promise<DirectoryPresenceSeedDetail | null> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(id)}`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return null;
    const data = result.data?.data ?? result.data;
    return (data as any) ?? null;
  }

  /** GET /api/admin/directory-presence/attribute-definitions?category=<name> — picker view (active, category-scoped) */
  async listAttributeDefinitions(category?: string): Promise<DirectoryAttributeDefinition[]> {
    const params = new URLSearchParams();
    if (category) params.set('category', category);
    const qs = params.toString();
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/attribute-definitions${qs ? `?${qs}` : ''}`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return [];
    const data = result.data?.data ?? result.data;
    return (data as any)?.definitions ?? [];
  }

  /** GET /api/admin/directory-presence/attribute-definitions?all=true — management view */
  async listAllAttributeDefinitions(): Promise<DirectoryAttributeDefinitionRow[]> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/attribute-definitions?all=true`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return [];
    const data = result.data?.data ?? result.data;
    return (data as any)?.definitions ?? [];
  }

  /** POST /api/admin/directory-presence/attribute-definitions — create/reactivate a preset */
  async createAttributeDefinition(input: {
    attributeKey: string;
    label: string;
    groupKey: string;
    appliesToCategories?: string[] | null;
    defaultSourcePlatform?: string | null;
    sortOrder?: number;
  }): Promise<DirectoryAttributeDefinitionRow | null> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/attribute-definitions`,
      { method: 'POST', body: JSON.stringify(input) },
      undefined,
      0,
    );
    const data = result.data?.data ?? result.data;
    return (data as any)?.definition ?? null;
  }

  /** PATCH /api/admin/directory-presence/attribute-definitions/:id */
  async updateAttributeDefinition(
    id: string,
    fields: {
      label?: string;
      groupKey?: string;
      appliesToCategories?: string[] | null;
      defaultSourcePlatform?: string | null;
      sortOrder?: number;
      isActive?: boolean;
    },
  ): Promise<void> {
    await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/attribute-definitions/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(fields) },
      undefined,
      0,
    );
  }

  /** DELETE /api/admin/directory-presence/attribute-definitions/:id */
  async deleteAttributeDefinition(id: string): Promise<void> {
    await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/attribute-definitions/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      undefined,
      0,
    );
  }

  /** GET /api/admin/directory-presence/presence-seeds/:id/attribute-suggestions */
  async listAttributeSuggestions(seedId: string): Promise<{
    suggestions: DirectoryAttributeSuggestion[];
    recommendations: DirectoryAttributeRecommendation[];
  }> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/attribute-suggestions`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return { suggestions: [], recommendations: [] };
    const data = result.data?.data ?? result.data;
    return {
      suggestions: (data as any)?.suggestions ?? [],
      recommendations: (data as any)?.recommendations ?? [],
    };
  }

  async createSeed(input: CreateSeedRequest): Promise<DirectoryPresenceSeedSummary> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds`,
      { method: 'POST', body: JSON.stringify(input) },
      undefined,
      0,
    );
    const data = result.data?.data ?? result.data;
    return (data as any)?.seed;
  }

  /**
   * GET /api/admin/directory-presence/presence-seeds/seo-preview?campaignId=<id>
   * — SEO packet (description, keywords, same_as, secondary categories, meta
   * title) composed from the campaign's latest business_analysis audit. Used
   * by the Create Seed form to prefill its SEO Enrichment section when the
   * operator loads a campaign prospect.
   */
  async getSeoPreview(campaignId: string): Promise<SeedSeoPreview | null> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/seo-preview?campaignId=${encodeURIComponent(campaignId)}`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return null;
    const data = result.data?.data ?? result.data;
    return (data as any) ?? null;
  }

  async publishSeed(id: string): Promise<void> {
    await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(id)}/publish`,
      { method: 'POST', body: JSON.stringify({}) },
      undefined,
      0,
    );
  }

  /** GET /api/admin/directory-presence/presence-seeds/announce-queue
   *  Four-Act cascade: published/invited seeds with a scheduled announce and
   *  no delivered marker, oldest-first. Category/city/usState filter
   *  server-side so filters search the whole queue, not just the page. */
  async listAnnounceQueue(options?: {
    limit?: number;
    offset?: number;
    state?: 'pending' | 'announced' | 'all';
    category?: string;
    city?: string;
    usState?: string;
  }): Promise<DirectoryAnnounceQueueResult> {
    const params = new URLSearchParams();
    if (options?.limit != null) params.set('limit', String(options.limit));
    if (options?.offset != null) params.set('offset', String(options.offset));
    if (options?.state) params.set('state', options.state);
    if (options?.category) params.set('category', options.category);
    if (options?.city) params.set('city', options.city);
    if (options?.usState) params.set('usState', options.usState);
    const qs = params.toString();
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/announce-queue${qs ? `?${qs}` : ''}`,
      { method: 'GET', cache: 'no-store' },
      undefined,
      0,
    );
    if (!result.success) return { rows: [], total: 0, categories: [], markets: [] };
    const data = result.data?.data ?? result.data;
    const rows = (data?.queue ?? []) as DirectoryAnnounceQueueRow[];
    return {
      rows,
      total: Number(data?.total ?? rows.length),
      categories: (data?.categories ?? []) as string[],
      markets: (data?.markets ?? []) as DirectoryAnnounceQueueMarket[],
    };
  }

  /** POST /api/admin/directory-presence/presence-seeds/:id/announce-delivered
   *  Writes the `announce_delivered` marker; `verification_results` carries the
   *  C3/C4 capture for campaign-less seeds. */
  async markAnnounceDelivered(
    id: string,
    input: {
      channel?:
        | 'call' | 'email' | 'sms' | 'whatsapp' | 'messenger' | 'mail'
        | 'form' | 'referral' | 'visit' | 'social_dm' | 'other';
      notes?: string;
      verification_results?: Array<Record<string, any>>;
    } = {},
  ): Promise<{ delivered: boolean; reason?: string; channel?: string }> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(id)}/announce-delivered`,
      { method: 'POST', body: JSON.stringify(input) },
      undefined,
      0,
    );
    if (!result.success) {
      throw new Error(
        typeof result.error === 'string' ? result.error : 'Failed to mark announce delivered',
      );
    }
    return (result.data?.data ?? result.data) as { delivered: boolean; reason?: string; channel?: string };
  }

  /** GET /api/admin/directory-presence/presence-seeds/:id/announce-email-draft */
  async getAnnounceEmailDraft(id: string): Promise<{
    seedId: string;
    businessName: string;
    category: string;
    city: string;
    state: string;
    status: string;
    announceDeliveredAt?: string | null;
    isFollowUp?: boolean;
    /** Subject/body came from the campaign's analyst announce_draft artifact. */
    analystCopy?: boolean;
    to: string;
    subject: string;
    body: string;
    claimUrl: string | null;
    placeUrl: string | null;
    /** Profile-website pitch angle — present when the seed's evidence
     *  shows a GBP/Facebook/Instagram profile website field missing,
     *  broken, or hijacked. The pitch paragraph is already woven into the
     *  body and offered as the `profile_website_pitch` rail fragment. */
    profileWebsite?: {
      pitch: string | null;
      spokenPitch: string | null;
      findings: Array<{
        platform: 'google' | 'facebook' | 'instagram';
        condition: 'missing' | 'broken' | 'hijacked';
        confidence: 'observed' | 'inferred';
        basis: string | null;
      }>;
    } | null;
    fragments?: Array<{ key: string; label: string; text: string }>;
    contacts: {
      phone: string | null;
      email: string | null;
      website: string | null;
      whatsapp: string | null;
      business_snapshot: Record<string, any> | null;
    };
    /** The seed's confirmed location group — sibling storefronts, the
     *  shared bound owner email, and live claim links (null when the
     *  seed isn't grouped). */
    chain?: {
      groupId: string;
      groupName: string;
      memberCount: number;
      sharedEmail: string | null;
      members: Array<{
        seedId: string;
        businessName: string;
        city: string | null;
        state: string | null;
        status: string;
        claimed: boolean;
        isSubject: boolean;
        ownerEmail: string | null;
        placeUrl: string | null;
        claimUrl: string | null;
      }>;
    } | null;
  }> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(id)}/announce-email-draft`,
      { method: 'GET', cache: 'no-store' },
      undefined,
      0,
    );
    if (!result.success) {
      throw new Error(
        typeof result.error === 'string' ? result.error : 'Failed to load announce email draft',
      );
    }
    const data = result.data?.data ?? result.data;
    return data?.draft ?? data;
  }

  /** POST /api/admin/directory-presence/presence-seeds/:id/announce-email */
  async sendAnnounceEmail(
    id: string,
    input: { to: string; subject: string; body: string; test?: boolean; followUp?: boolean },
  ): Promise<{ sent: boolean; delivered: boolean; test?: boolean; followUp?: boolean; to?: string }> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(id)}/announce-email`,
      { method: 'POST', body: JSON.stringify(input) },
      undefined,
      0,
    );
    if (!result.success) {
      throw new Error(
        typeof result.error === 'string' ? result.error : 'Failed to send announce email',
      );
    }
    return (result.data?.data ?? result.data) as {
      sent: boolean;
      delivered: boolean;
      test?: boolean;
      to?: string;
    };
  }

  /** GET /api/admin/directory-presence/presence-seeds/:id/cascade
   *  Per-prospect four-act position + act-3 gate summary. */
  async getSeedCascade(id: string): Promise<SeedCascadeSummary | null> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(id)}/cascade`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return null;
    const data = result.data?.data ?? result.data;
    return (data?.cascade ?? data ?? null) as SeedCascadeSummary | null;
  }

  /** GET /api/admin/directory-presence/presence-seeds/cascade-batch?seedIds=…
   *  Batch summaries for the PG VAST board. */
  async getSeedCascadeBatch(
    seedIds: string[],
  ): Promise<Record<string, SeedCascadeSummary | null>> {
    const ids = [...new Set(seedIds.filter(Boolean))];
    if (ids.length === 0) return {};
    const params = new URLSearchParams({ seedIds: ids.join(',') });
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/cascade-batch?${params.toString()}`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return {};
    const data = result.data?.data ?? result.data;
    return (data?.summaries ?? data ?? {}) as Record<string, SeedCascadeSummary | null>;
  }

  /** GET /api/admin/directory-presence/presence-seeds/cascade-cohort
   *  Cohort funnel measurement (seed batch or explicit seed ids). */
  async getCascadeCohort(options?: {
    seedBatch?: string;
    seedIds?: string[];
  }): Promise<CascadeCohortSummary | null> {
    const params = new URLSearchParams();
    if (options?.seedBatch) params.set('seedBatch', options.seedBatch);
    if (options?.seedIds?.length) params.set('seedIds', options.seedIds.join(','));
    const qs = params.toString();
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/cascade-cohort${qs ? `?${qs}` : ''}`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return null;
    const data = result.data?.data ?? result.data;
    return (data?.cohort ?? data ?? null) as CascadeCohortSummary | null;
  }

  // ─── Seed listing photos (walk-in capture) ─────────────────────────────
  //
  // Wraps /api/directory/:listingId/photos. The identifier may be a tenant id,
  // a directory listing id, or a slug — a seed tenant has tenants.slug = null,
  // so its listing row is resolved by the listing's own slug. Reads are public;
  // writes require platform staff, which AdminApiSingleton satisfies by adding
  // the x-auth0-id / x-auth0-email headers authenticateToken reads.
  //
  // Uploads are sent as JSON dataUrls rather than multipart so the browser can
  // re-encode each shot through a canvas first — that is what strips EXIF,
  // which is what the stored exif_removed flag asserts.

  async listSeedListingPhotos(listingId: string): Promise<DirectoryListingPhoto[]> {
    const result = await this.makeDefaultRequest<any>(
      `/api/directory/${encodeURIComponent(listingId)}/photos`,
      { method: 'GET' },
      `seed-listing-photos-${listingId}`,
      0,
    );
    if (!result.success) return [];
    return Array.isArray(result.data) ? result.data : [];
  }

  async uploadSeedListingPhoto(
    listingId: string,
    photo: {
      dataUrl: string;
      contentType?: string | null;
      caption?: string | null;
      alt?: string | null;
      width?: number;
      height?: number;
    },
  ): Promise<DirectoryListingPhoto | null> {
    const result = await this.makeDefaultRequest<any>(
      `/api/directory/${encodeURIComponent(listingId)}/photos`,
      {
        method: 'POST',
        body: JSON.stringify({ ...photo, exifRemoved: true }),
      },
      undefined,
      0,
    );
    if (!result.success) {
      const message =
        typeof result.error === 'string'
          ? result.error
          : result.error?.message || 'Photo upload failed';
      throw new Error(message);
    }
    // Bust the public photo list. Must go through the DIRECTORY-context
    // singleton — see invalidateDirectoryPhotosCache.
    await directoryListingService.invalidateDirectoryPhotosCache();
    return result.data ?? null;
  }

  async deleteSeedListingPhoto(listingId: string, photoId: string): Promise<void> {
    await this.makeDefaultRequest<any>(
      `/api/directory/${encodeURIComponent(listingId)}/photos/${encodeURIComponent(photoId)}`,
      { method: 'DELETE' },
      undefined,
      0,
    );
    // Without this the deleted photo keeps rendering on the public place page
    // for the life of the cached entry (persistent, ~10 minutes).
    await directoryListingService.invalidateDirectoryPhotosCache();
  }

  /**
   * PUT /api/directory/:listingId/photos/:photoId — patch alt, caption, or
   * position. The server swaps positions with whatever occupies the target
   * slot, so passing a neighbor's position performs an adjacent move and
   * position 0 is "set primary".
   */
  async updateSeedListingPhoto(
    listingId: string,
    photoId: string,
    patch: { alt?: string | null; caption?: string | null; position?: number },
  ): Promise<DirectoryListingPhoto | null> {
    const result = await this.makeDefaultRequest<any>(
      `/api/directory/${encodeURIComponent(listingId)}/photos/${encodeURIComponent(photoId)}`,
      { method: 'PUT', body: JSON.stringify(patch) },
      undefined,
      0,
    );
    if (!result.success) {
      const message =
        typeof result.error === 'string'
          ? result.error
          : result.error?.message || 'Photo update failed';
      throw new Error(message);
    }
    await directoryListingService.invalidateDirectoryPhotosCache();
    return result.data ?? null;
  }

  /**
   * POST /api/admin/directory-presence/presence-seeds/:id/resolve-verification
   * — the seed-scoped record verification the shared ResolveVerificationModal
   * submits in mode 'seed'. Verified NAP lands on the seed's provenance ledger
   * and listing; social/directory profile URLs merge into the listing's
   * same_as; owner contact feeds the claim-invite binding; the call logs a
   * touch.
   */
  async resolveSeedVerification(
    seedId: string,
    input: {
      outcome:
        | 'operational' | 'closed' | 'closed_temporarily'
        | 'relocated' | 'unreachable' | 'wrong_business';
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
      verifiedHours?: Record<string, any>;
      verifiedSocialProfiles?: Array<{ platform: string; url: string }>;
      verifiedDirectoryProfiles?: Array<{ platform: string; url: string; [k: string]: any }>;
      verifiedOwnerName?: string;
      verifiedOwnerPhone?: string;
      verifiedOwnerEmail?: string;
      ownerReceptivity?: 'interested' | 'neutral' | 'defensive' | 'no_answer';
      callNotes?: string;
      reason?: string;
      channel?: 'call' | 'email' | 'sms' | 'visit' | 'other';
      /** Variant A — the contact also announced the listing (writes the
       *  announce_delivered marker; idempotent). */
      announced?: boolean;
      /** C3 — pain fact asked on the contact. */
      painOutcome?: 'not_asked' | 'confirmed' | 'disputed';
      painFactField?: string;
      painFactValue?: string;
      /** C4 — follow-up permission on the contact. */
      followUpPermission?: 'not_asked' | 'yes' | 'no';
    },
  ): Promise<void> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/resolve-verification`,
      { method: 'POST', body: JSON.stringify(input) },
      undefined,
      0,
    );
    if (!result.success) {
      const message =
        typeof result.error === 'string'
          ? result.error
          : result.error?.message || 'Verification resolve failed';
      throw new Error(message);
    }
  }

  async inviteSeed(id: string, expiresInDays?: number): Promise<InviteResult> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(id)}/invite`,
      { method: 'POST', body: JSON.stringify({ expiresInDays }) },
      undefined,
      0,
    );
    const data = result.data?.data ?? result.data;
    return {
      token: (data as any)?.token,
      shortCode: (data as any)?.shortCode ?? null,
      expiresAt: (data as any)?.expiresAt,
      grouped: (data as any)?.grouped,
      emailedTo: (data as any)?.emailedTo,
      minted: (data as any)?.minted,
    };
  }

  // ============================
  // Funnel analytics (W3 UI)
  // ============================

  /** GET /api/admin/directory-presence/presence-seeds/funnel/cohorts */
  async getCohortFunnel(filters?: {
    campaignIds?: string[];
    category?: string;
    city?: string;
    state?: string;
    focus?: string;
  }): Promise<CohortFunnelResponse | null> {
    const params = new URLSearchParams();
    if (filters?.campaignIds?.length) params.set('campaignIds', filters.campaignIds.join(','));
    if (filters?.category) params.set('category', filters.category);
    if (filters?.city) params.set('city', filters.city);
    if (filters?.state) params.set('state', filters.state);
    if (filters?.focus) params.set('focus', filters.focus);
    const qs = params.toString();
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/funnel/cohorts${qs ? `?${qs}` : ''}`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return null;
    const data = result.data?.data ?? result.data;
    // The endpoint spreads the report at the top level: { success, cohorts, combined, ... }
    return (data as any) ?? null;
  }

  // ============================
  // Directory Traffic (Layer 1 readout)
  // ============================

  /** GET /api/admin/directory-presence/traffic — cross-seed traffic rollup */
  async getTrafficDashboard(filters?: {
    daysBack?: number;
    seedBatch?: string;
    status?: string;
    category?: string;
    city?: string;
    state?: string;
    surface?: 'place' | 'directory';
  }): Promise<DirectoryTrafficDashboard | null> {
    const params = new URLSearchParams();
    if (filters?.daysBack) params.set('daysBack', String(filters.daysBack));
    if (filters?.seedBatch) params.set('seedBatch', filters.seedBatch);
    if (filters?.status) params.set('status', filters.status);
    if (filters?.category) params.set('category', filters.category);
    if (filters?.city) params.set('city', filters.city);
    if (filters?.state) params.set('state', filters.state);
    if (filters?.surface) params.set('surface', filters.surface);
    const qs = params.toString();
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/traffic${qs ? `?${qs}` : ''}`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return null;
    const data = result.data?.data ?? result.data;
    return (data as any) ?? null;
  }

  /** GET /api/admin/directory-presence/presence-seeds/:id/traffic — per-seed traffic */
  async getSeedTraffic(
    seedId: string,
    daysBack?: number,
    surface?: 'place' | 'directory',
  ): Promise<SeedTrafficDetail | null> {
    const params = new URLSearchParams();
    if (daysBack) params.set('daysBack', String(daysBack));
    if (surface) params.set('surface', surface);
    const qs = params.toString();
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/traffic${qs ? `?${qs}` : ''}`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return null;
    const data = result.data?.data ?? result.data;
    return (data as any)?.traffic ?? null;
  }

  // ============================
  // Directory Engagement (Layer 3)
  // ============================

  /** GET /api/admin/directory-presence/engagement — cross-seed Layer 3 rollup */
  async getEngagementDashboard(daysBack?: number): Promise<DirectoryEngagementDashboard | null> {
    const qs = daysBack ? `?daysBack=${daysBack}` : '';
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/engagement${qs}`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return null;
    const data = result.data?.data ?? result.data;
    return (data as any) ?? null;
  }

  /** GET /api/admin/directory-presence/presence-seeds/:id/engagement */
  async getSeedEngagement(
    seedId: string,
    daysBack?: number,
  ): Promise<(DirectoryEngagementSummary & { recentEvents: DirectoryPresenceRecentEvent[] }) | null> {
    const qs = daysBack ? `?daysBack=${daysBack}` : '';
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/engagement${qs}`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return null;
    const data = result.data?.data ?? result.data;
    return (data as any)?.engagement ?? null;
  }

  /** GET /api/admin/directory-presence/presence-seeds/:id/funnel */
  async getSeedFunnel(seedId: string, daysBack?: number): Promise<DirectoryClaimFunnel | null> {
    const qs = daysBack ? `?daysBack=${daysBack}` : '';
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/funnel${qs}`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return null;
    const data = result.data?.data ?? result.data;
    return (data as any)?.funnel ?? null;
  }

  /** GET /api/admin/directory-presence/surface-engagement — per-surface rollup
   *  spanning entries AND shelves. */
  async getSurfaceEngagement(daysBack?: number): Promise<SurfaceEngagementRow[]> {
    const qs = daysBack ? `?daysBack=${daysBack}` : '';
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/surface-engagement${qs}`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return [];
    const data = result.data?.data ?? result.data;
    return (data as any)?.surfaces ?? [];
  }

  // ============================
  // Outreach touches (W1)
  // ============================

  /** POST /api/admin/directory-presence/presence-seeds/:id/touches */
  async addOutreachTouch(
    seedId: string,
    input: {
      channel: 'call' | 'email' | 'sms' | 'whatsapp' | 'messenger' | 'mail' | 'form' | 'referral' | 'visit' | 'social_dm' | 'other';
      outcome?:
        | 'connected' | 'no_response' | 'no_answer' | 'no_reply' | 'voicemail'
        | 'bad_number' | 'bounce' | 'unread' | 'read_no_reply' | 'form_submitted'
        | 'referral_asked' | 'claimed' | 'not_interested';
      notes?: string;
      occurredAt?: string;
      recordingUrl?: string;
      recordingDurationSeconds?: number;
      recordingProvider?: string;
      verification_results?: Array<Record<string, any>>;
      /** TOUCH LADDER §7.5 — recon intel captured on the touch; the API
       *  persists it as metadata.recon_* keys. */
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
    },
  ): Promise<{ touchId: string } | null> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/touches`,
      { method: 'POST', body: JSON.stringify(input) },
      undefined,
      0,
    );
    if (!result.success) return null;
    const data = result.data?.data ?? result.data;
    return { touchId: (data as any)?.touchId };
  }

  /** POST /api/admin/directory/presence-seeds/:id/touches/:touchId/recording
   *  Attach (or replace) a call recording on an existing touch (migration 295). */
  async attachTouchRecording(
    seedId: string,
    touchId: string,
    input: { recordingUrl: string; recordingDurationSeconds?: number; recordingProvider?: string },
  ): Promise<boolean> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/touches/${encodeURIComponent(touchId)}/recording`,
      { method: 'POST', body: JSON.stringify(input) },
      undefined,
      0,
    );
    return !!result.success;
  }

  /** GET /api/admin/directory-presence/presence-seeds/:id/touches */
  async listOutreachTouches(seedId: string): Promise<OutreachTouch[]> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/touches`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return [];
    const data = result.data?.data ?? result.data;
    return (data as any)?.touches ?? [];
  }

  // ============================
  // In-store demo window (migration 317)
  // ============================

  /** GET /api/admin/directory-presence/presence-seeds/:id/demo-window */
  async getDemoWindow(seedId: string): Promise<DemoWindowState> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/demo-window`,
      { method: 'GET' },
      undefined,
      0,
    );
    const data = result.data?.data ?? result.data;
    return { active: (data as any)?.active ?? null, windows: (data as any)?.windows ?? [] };
  }

  /** POST /api/admin/directory-presence/presence-seeds/:id/demo-window */
  async startDemoWindow(seedId: string, durationMinutes: number): Promise<boolean> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/demo-window`,
      { method: 'POST', body: JSON.stringify({ durationMinutes }) },
      undefined,
      0,
    );
    return !!result.success;
  }

  /** POST /api/admin/directory-presence/presence-seeds/:id/demo-window/stop */
  async stopDemoWindow(seedId: string): Promise<boolean> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/demo-window/stop`,
      { method: 'POST' },
      undefined,
      0,
    );
    return !!result.success;
  }

  // ============================
  // Seed-preview storefront (spec docs/LocalBiz/SEED_PREVIEW_STOREFRONT_SPEC.md)
  // ============================

  /** GET /api/admin/directory-presence/presence-seeds/:id/demo-storefront */
  async getSeedPreviewStatus(seedId: string): Promise<SeedPreviewStatus | null> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/demo-storefront`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return null;
    const data = result.data?.data ?? result.data;
    return {
      eligible: !!data?.eligible,
      preview: data?.preview ?? null,
    };
  }

  /** POST /api/admin/directory-presence/presence-seeds/:id/demo-storefront */
  async generateSeedPreview(seedId: string): Promise<SeedPreviewGenerateResult> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/demo-storefront`,
      { method: 'POST' },
      undefined,
      0,
    );
    if (!result.success) {
      return { ok: false, error: result.data?.error || result.error || 'generate_failed' };
    }
    const data = result.data?.data ?? result.data;
    return { ok: true, ...data };
  }

  /** POST /api/admin/directory-presence/presence-seeds/:id/demo-storefront/extend */
  async extendSeedPreview(seedId: string): Promise<SeedPreviewExtendResult> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/demo-storefront/extend`,
      { method: 'POST' },
      undefined,
      0,
    );
    const data = result.data?.data ?? result.data;
    if (!result.success) {
      return { ok: false, error: data?.error || 'extend_failed', extensionsUsed: data?.extensionsUsed ?? 0, expiresAt: data?.expiresAt ?? null };
    }
    return { ok: true, expiresAt: data?.expiresAt, extensionsUsed: data?.extensionsUsed ?? 0 };
  }

  /** POST /api/admin/directory-presence/presence-seeds/:id/demo-storefront/expire */
  async expireSeedPreview(seedId: string): Promise<boolean> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/demo-storefront/expire`,
      { method: 'POST' },
      undefined,
      0,
    );
    return !!result.success;
  }

  // ============================
  // Owner-request triage (migration 322)
  // ============================

  /** GET /api/admin/directory-presence/presence-seeds/:id/owner-requests */
  async listOwnerRequests(seedId: string): Promise<{
    requests: SeedOwnerRequest[];
    suggestions: SeedOwnerSuggestion[];
    publicSuggestions: SeedPublicSuggestion[];
    takedownSlaHours: number;
  }> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/owner-requests`,
      { method: 'GET' },
      undefined,
      0,
    );
    const data = result.data?.data ?? result.data;
    return {
      requests: (data as any)?.requests ?? [],
      suggestions: (data as any)?.suggestions ?? [],
      publicSuggestions: (data as any)?.publicSuggestions ?? [],
      takedownSlaHours: (data as any)?.takedownSlaHours ?? 48,
    };
  }

  /** PATCH /api/admin/directory-presence/suggestions/:id/chain-tag —
   *  point a pending public suggestion at this seed (migration 441). */
  async linkSuggestionToSeed(suggestionId: string, seedId: string): Promise<boolean> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/suggestions/${encodeURIComponent(suggestionId)}/chain-tag`,
      { method: 'PATCH', body: JSON.stringify({ seedId }) },
      undefined,
      0,
    );
    return !!result.success;
  }

  /** GET /api/admin/directory-presence/suggestions/:id/reply-draft — §7.4.
   *  Operator-editable reply draft for the compose modal: recipient,
   *  subject, body, claim/report/listing links, pending siblings, and the
   *  insertable fragments. Nothing is sent. Throws on resolution errors
   *  (no_consenting_email / seed_claimed / seed_not_live / …). */
  async getSuggestionReplyDraft(suggestionId: string, seedId?: string): Promise<{
    suggestionId: string;
    suggestionStatus: string;
    submitterEmail: string | null;
    seedId: string;
    businessName: string;
    city: string | null;
    state: string | null;
    category: string | null;
    to: string;
    subject: string;
    body: string;
    claimUrl: string | null;
    reportUrl: string | null;
    listingUrl: string | null;
    pendingSiblings: Array<{ id: string; businessName: string; city: string | null }>;
    fragments: Array<{ key: string; label: string; text: string }>;
  }> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/suggestions/${encodeURIComponent(suggestionId)}/reply-draft${seedId ? `?seedId=${encodeURIComponent(seedId)}` : ''}`,
      { method: 'GET', cache: 'no-store' },
      undefined,
      0,
    );
    if (!result.success) {
      const data = result.data ?? result;
      throw new Error(
        (data as any)?.error || (typeof result.error === 'string' ? result.error : 'Failed to load reply draft'),
      );
    }
    const data = result.data?.data ?? result.data;
    return data?.draft ?? data;
  }

  /** POST /api/admin/directory-presence/suggestions/:id/respond — §7.4.
   *  The seed-base reply: emails the consenting submitter that their
   *  suggestion is listed, with the listing + claim + report links. The
   *  compose modal posts the operator-edited to/subject/body; `test` sends
   *  a [TEST] copy without resolving the suggestion or stamping the seed. */
  async respondToSuggestion(
    suggestionId: string,
    opts: { seedId?: string; to?: string; subject?: string; body?: string; test?: boolean } = {},
  ): Promise<{
    success: boolean;
    emailedTo?: string;
    seedId?: string;
    claimUrl?: string;
    reportUrl?: string | null;
    listingUrl?: string;
    test?: boolean;
    error?: string;
  }> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/suggestions/${encodeURIComponent(suggestionId)}/respond`,
      { method: 'POST', body: JSON.stringify(opts) },
      undefined,
      0,
    );
    const data = result.data ?? result;
    if (!result.success && !data?.success) {
      return { success: false, error: data?.error || 'respond_failed' };
    }
    return { success: true, emailedTo: data?.emailedTo, seedId: data?.seedId, claimUrl: data?.claimUrl, reportUrl: data?.reportUrl ?? null, listingUrl: data?.listingUrl, test: data?.test };
  }

  /** POST /api/admin/directory-presence/presence-seeds/:id/owner-requests/:requestId/triage */
  async triageOwnerRequest(
    seedId: string,
    requestId: string,
    action: SeedOwnerRequestTriageAction,
    note?: string,
  ): Promise<boolean> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/owner-requests/${encodeURIComponent(requestId)}/triage`,
      { method: 'POST', body: JSON.stringify({ action, note }) },
      undefined,
      0,
    );
    return !!result.success;
  }

  // ============================
  // Claim-invite QR kit (W10)
  // ============================

  /** GET /api/admin/directory-presence/presence-seeds/:id/qr-kit */
  async getClaimInviteQrKit(seedId: string): Promise<ClaimInviteQrKitMeta | null> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/qr-kit`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return null;
    const data = result.data?.data ?? result.data;
    return (data as any) ?? null;
  }

  /** GET /api/admin/directory-presence/presence-seeds/:id/qr-kit/png — returns a Blob.
   *  variant selects the tracked URL surface (claim_invite / _walkin / _social / _email). */
  async downloadClaimInvitePng(
    seedId: string,
    variant: 'mail' | 'walkin' | 'social' | 'email' = 'mail',
  ): Promise<Blob | null> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/qr-kit/png${variant === 'mail' ? '' : `?variant=${variant}`}`,
      { method: 'GET' },
      undefined,
      0,
      { responseType: 'blob' as any },
    );
    if (!result.success) return null;
    return (result.data as unknown as Blob) ?? null;
  }

  /** GET /api/admin/directory-presence/presence-seeds/:id/qr-kit/postcard — returns a Blob.
   *  variant selects the tracked URL + printed badge for that channel. */
  async downloadClaimInvitePostcard(
    seedId: string,
    variant: 'mail' | 'walkin' | 'social' | 'email' = 'mail',
  ): Promise<Blob | null> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/qr-kit/postcard${variant === 'mail' ? '' : `?variant=${variant}`}`,
      { method: 'GET' },
      undefined,
      0,
      { responseType: 'blob' as any },
    );
    if (!result.success) return null;
    return (result.data as unknown as Blob) ?? null;
  }

  /** POST /api/admin/directory-presence/presence-seeds/:id/qr-kit/postcard — styled variant.
   *  Sends a client-rendered QR data URL (from the ClaimQrDesignerModal shared
   *  qr-engine) so the printed postcard embeds the styled code instead of the
   *  classic B/W render. */
  async downloadClaimInvitePostcardStyled(
    seedId: string,
    variant: 'mail' | 'walkin' | 'social' | 'email',
    qrDataUrl: string,
  ): Promise<Blob | null> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/qr-kit/postcard`,
      { method: 'POST', body: JSON.stringify({ variant, qrDataUrl }) },
      undefined,
      0,
      { responseType: 'blob' as any },
    );
    if (!result.success) return null;
    return (result.data as unknown as Blob) ?? null;
  }

  // ============================
  // Report-delivery QR kit (Phase 5)
  // ============================

  /** GET /api/admin/directory-presence/presence-seeds/:id/report-qr-kit */
  async getReportQrKit(seedId: string): Promise<ReportDeliveryQrKitMeta | null> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/report-qr-kit`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return null;
    const data = result.data?.data ?? result.data;
    return (data as any) ?? null;
  }

  /** GET /api/admin/directory-presence/presence-seeds/:id/report-qr-kit/png — returns a Blob.
   *  channel selects the tracked URL surface. */
  async downloadReportPng(
    seedId: string,
    channel: 'phone' | 'email' | 'social' | 'in_person' | 'text' = 'in_person',
  ): Promise<Blob | null> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/report-qr-kit/png?channel=${channel}`,
      { method: 'GET' },
      undefined,
      0,
      { responseType: 'blob' as any },
    );
    if (!result.success) return null;
    return (result.data as unknown as Blob) ?? null;
  }

  /** GET /api/admin/directory-presence/presence-seeds/:id/report-qr-kit/postcard — returns a Blob.
   *  channel selects the tracked URL + printed badge. */
  async downloadReportPostcard(
    seedId: string,
    channel: 'phone' | 'email' | 'social' | 'in_person' | 'text' = 'in_person',
  ): Promise<Blob | null> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/report-qr-kit/postcard?channel=${channel}`,
      { method: 'GET' },
      undefined,
      0,
      { responseType: 'blob' as any },
    );
    if (!result.success) return null;
    return (result.data as unknown as Blob) ?? null;
  }

  /** POST /api/admin/directory-presence/presence-seeds/:id/report-qr-kit/postcard — styled variant.
   *  Sends a client-rendered QR data URL so the printed postcard embeds the
   *  styled code instead of the classic B/W render. */
  async downloadReportPostcardStyled(
    seedId: string,
    channel: 'phone' | 'email' | 'social' | 'in_person' | 'text',
    qrDataUrl: string,
  ): Promise<Blob | null> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/report-qr-kit/postcard`,
      { method: 'POST', body: JSON.stringify({ channel, qrDataUrl }) },
      undefined,
      0,
      { responseType: 'blob' as any },
    );
    if (!result.success) return null;
    return (result.data as unknown as Blob) ?? null;
  }

  /** GET /api/admin/directory-presence/presence-seeds/:id/banner-qr-style
   *  The on-page banner QR design — persisted on the seed's tenant in
   *  tenant_storefront_qr_settings (same row the tenant storefront-QR
   *  designer writes). */
  async getBannerQrStyle(seedId: string): Promise<BannerQrStyleUpdate | null> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/banner-qr-style`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return null;
    return (result.data?.style ?? null) as BannerQrStyleUpdate | null;
  }

  /** PUT /api/admin/directory-presence/presence-seeds/:id/banner-qr-style */
  async updateBannerQrStyle(seedId: string, style: BannerQrStyleUpdate): Promise<boolean> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/banner-qr-style`,
      { method: 'PUT', body: JSON.stringify(style) },
      undefined,
      0,
    );
    return !!result.success;
  }

  /** GET /api/admin/directory-presence/presence-seeds/:id/report-qr-style
   *  The shared report-delivery QR design (camelCase PersistedQrStyle) — the
   *  Report QR Kit card previews and each card's PNG/postcard downloads render
   *  it. Null = no design saved (cards fall back to classic B/W). */
  async getReportQrStyle(seedId: string): Promise<PersistedQrStyle | null> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/report-qr-style`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return null;
    return (result.data?.style ?? null) as PersistedQrStyle | null;
  }

  /** PUT /api/admin/directory-presence/presence-seeds/:id/report-qr-style */
  async updateReportQrStyle(seedId: string, style: PersistedQrStyle): Promise<boolean> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/report-qr-style`,
      { method: 'PUT', body: JSON.stringify(style) },
      undefined,
      0,
    );
    return !!result.success;
  }

  /** GET /api/admin/directory-presence/presence-seeds/:id/claim-qr-style
   *  The shared claim-invite QR design (camelCase PersistedQrStyle) — the Claim
   *  QR Kit card previews and each variant card's PNG/postcard downloads render
   *  it. Null = no design saved (cards fall back to classic B/W). */
  async getClaimQrStyle(seedId: string): Promise<PersistedQrStyle | null> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/claim-qr-style`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return null;
    return (result.data?.style ?? null) as PersistedQrStyle | null;
  }

  /** PUT /api/admin/directory-presence/presence-seeds/:id/claim-qr-style */
  async updateClaimQrStyle(seedId: string, style: PersistedQrStyle): Promise<boolean> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/claim-qr-style`,
      { method: 'PUT', body: JSON.stringify(style) },
      undefined,
      0,
    );
    return !!result.success;
  }

  /** POST /api/admin/directory-presence/presence-seeds/:id/logo — upload the
   *  seed tenant's logo (same tenant_business_profiles_list.logo_url write a
   *  tenant's own logo upload performs). Returns the stored public URL — QR
   *  surfaces and the listing pick it up from there. */
  async uploadSeedLogo(seedId: string, dataUrl: string, contentType: string): Promise<string | null> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/logo`,
      { method: 'POST', body: JSON.stringify({ dataUrl, contentType }) },
      undefined,
      0,
    );
    if (!result.success) return null;
    return (result.data?.url ?? null) as string | null;
  }

  /** GET /api/admin/directory-presence/presence-seeds/:id/report-pdf — downloadable report PDF (spec §14.2).
   *  Pass version to render a specific report version; omit for latest published.
   *  mode 'preview' renders the locked teaser the unclaimed recipient sees. */
  async downloadReportPdf(
    seedId: string,
    opts?: { version?: number; mode?: 'preview' | 'full' },
  ): Promise<Blob | null> {
    const params = new URLSearchParams();
    if (opts?.version !== undefined) params.set('version', String(opts.version));
    if (opts?.mode) params.set('mode', opts.mode);
    const qs = params.toString() ? `?${params.toString()}` : '';
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/report-pdf${qs}`,
      { method: 'GET' },
      undefined,
      0,
      { responseType: 'blob' as any },
    );
    if (!result.success) return null;
    return (result.data as unknown as Blob) ?? null;
  }

  /** GET /api/admin/directory-presence/presence-seeds/:id/report/reengagement — §5.4 suggestion. */
  async getReEngagementSuggestion(seedId: string): Promise<ReEngagementSuggestion | null> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/report/reengagement`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return null;
    return (result.data?.data ?? result.data) ?? null;
  }

  // ── Outreach Anchors (spec §11, §12.4) ──────────────────────────────

  async listOutreachAnchors(seedId: string): Promise<ManualOutreachAnchor[]> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/outreach-anchors`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return [];
    const data = result.data?.data ?? result.data;
    return Array.isArray(data) ? data : [];
  }

  async createOutreachAnchor(seedId: string, input: CreateAnchorInput): Promise<ManualOutreachAnchor | null> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/outreach-anchors`,
      { method: 'POST', body: JSON.stringify(input) },
      undefined,
      0,
    );
    if (!result.success) return null;
    return (result.data?.data ?? result.data) ?? null;
  }

  /**
   * Sibling-aware variant anchors: drafts one anchor per outreach_problems
   * entry found across every campaign linked to the seed (primary/sibling/
   * recovery). Dual-scoped drafts land in the Anchors list for review.
   */
  async suggestOutreachAnchors(seedId: string): Promise<{ created: ManualOutreachAnchor[]; skipped: number } | null> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/outreach-anchors/suggest`,
      { method: 'POST' },
      undefined,
      0,
    );
    if (!result.success) return null;
    return (result.data?.data ?? result.data) ?? null;
  }

  async getOutreachAnchor(anchorId: string): Promise<ManualOutreachAnchor | null> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/outreach-anchors/${encodeURIComponent(anchorId)}`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return null;
    return (result.data?.data ?? result.data) ?? null;
  }

  async updateOutreachAnchor(anchorId: string, input: UpdateAnchorInput): Promise<ManualOutreachAnchor | null> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/outreach-anchors/${encodeURIComponent(anchorId)}`,
      { method: 'PATCH', body: JSON.stringify(input) },
      undefined,
      0,
    );
    if (!result.success) return null;
    return (result.data?.data ?? result.data) ?? null;
  }

  async activateOutreachAnchor(anchorId: string): Promise<ManualOutreachAnchor | null> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/outreach-anchors/${encodeURIComponent(anchorId)}/activate`,
      { method: 'POST' },
      undefined,
      0,
    );
    if (!result.success) return null;
    return (result.data?.data ?? result.data) ?? null;
  }

  async retireOutreachAnchor(anchorId: string): Promise<ManualOutreachAnchor | null> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/outreach-anchors/${encodeURIComponent(anchorId)}/retire`,
      { method: 'POST' },
      undefined,
      0,
    );
    if (!result.success) return null;
    return (result.data?.data ?? result.data) ?? null;
  }

  /**
   * Operator-initiated report refresh (spec §5.1, §13.1). Idempotent —
   * the API reuses the latest version when inputs are unchanged.
   */
  async refreshReport(seedId: string): Promise<{
    report_id: string;
    version: number;
    status: string;
    report_mode: string;
    published: boolean;
    lint_passed: boolean;
    lint_findings: Array<{ rule: string; severity: string; message: string }>;
    reused: boolean;
  } | null> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/report/refresh`,
      { method: 'POST' },
      undefined,
      0,
    );
    if (!result.success) return null;
    return (result.data?.data ?? result.data) ?? null;
  }

  async listReportVersions(seedId: string): Promise<Array<{
    version: number;
    status: string;
    generated_at: string | null;
    published_at: string | null;
    evidence_count: number;
  }>> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/report/versions`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return [];
    const data = result.data?.data ?? result.data;
    return Array.isArray(data) ? data : [];
  }

  /**
   * Assemble the seed-side verification call script (spec §13.3 seed path).
   * When anchorId is provided, the anchor's verification question, pain
   * probe, and recommended transition drive the middle stages.
   */
  async getSeedCallScript(
    seedId: string,
    anchorId?: string,
  ): Promise<AssembledSeedCallScript | null> {
    const qs = anchorId ? `?anchorId=${encodeURIComponent(anchorId)}` : '';
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/call-script${qs}`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return null;
    return (result.data?.data ?? result.data) ?? null;
  }

  /**
   * Assemble the seed-side recon call script (TOUCH LADDER §3/§7.5) —
   * pre-campaign authority mapping; gap state aggregated from the seed's
   * touch metadata (recon_* keys).
   */
  async getSeedReconScript(seedId: string): Promise<AssembledReconScript | null> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/call-script?kind=recon`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return null;
    return (result.data?.data ?? result.data) ?? null;
  }

  /**
   * Record a seed-scoped contact event that used an anchor (spec §11.6, §12.5).
   * Verification results are persisted on the outreach log; corrected facts
   * also write a directory_seed_nap_verifications row (owner_corrected=true).
   */
  async recordAnchorContact(
    anchorId: string,
    input: {
      seedId: string;
      callResult: string;
      channel?: string;
      verificationResults?: AnchorVerificationResult[];
      contactEventId?: string;
      notes?: string;
    },
  ): Promise<{ touchId: string | null; eventId: string | null } | null> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/outreach-anchors/${encodeURIComponent(anchorId)}/contact`,
      { method: 'POST', body: JSON.stringify(input) },
      undefined,
      0,
    );
    if (!result.success) return null;
    return (result.data?.data ?? result.data) ?? null;
  }

  async updateFields(
    id: string,
    fields: {
      snapEbtReported?: boolean;
      snapEbtAsOf?: string | null;
      snapEbtSource?: string | null;
      snapEbtSourceName?: string | null;
      deliveryOffered?: boolean | null;
      pickupOffered?: boolean | null;
      fulfillmentAsOf?: string | null;
      fulfillmentSource?: string | null;
      fulfillmentSourceName?: string | null;
      attributes?: DirectoryListingAttribute[] | null;
      phone?: string;
      whatsapp?: string;
      website?: string;
      businessHours?: any;
      description?: string | null;
      primaryCategory?: string | null;
      secondaryCategories?: string[];
      address?: string;
      city?: string;
      state?: string;
      zipCode?: string | null;
      latitude?: number | null;
      longitude?: number | null;
      slug?: string | null;
    },
    provenanceUpdates?: Array<{
      fieldKey: string;
      value?: string;
      sourceName?: string;
      sourceUrl?: string;
      accessedAt?: string;
      confidence?: 'high' | 'medium' | 'low';
      showOnPublic?: boolean;
    }>
  ): Promise<void> {
    await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(id)}/fields`,
      { method: 'PATCH', body: JSON.stringify({ ...fields, provenanceUpdates }) },
      undefined,
      0,
    );
  }

  async updateStatus(id: string, status: string): Promise<void> {
    await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(id)}/status`,
      { method: 'PATCH', body: JSON.stringify({ status }) },
      undefined,
      0,
    );
  }

  /** POST /api/admin/directory-presence/presence-seeds/:id/test-claim —
   *  testing-only switch that flips the full claimed state
   *  (org_standing_mode + listing_origin + claim grants) without a claim
   *  token or owner; `claimed:false` reverts a test claim. */
  async setTestClaimed(
    id: string,
    claimed: boolean,
  ): Promise<{ seedId: string; tenantId: string; claimed: boolean; claimGrants: string[] }> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(id)}/test-claim`,
      { method: 'POST', body: JSON.stringify({ claimed }) },
      undefined,
      0,
    );
    const data = result.data?.data ?? result.data;
    return data;
  }

  /** PATCH /api/admin/directory-presence/presence-seeds/:id/community-pick —
   *  operator "community pick" switch (migration 451). */
  async setCommunityPick(id: string, enabled: boolean): Promise<void> {
    await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(id)}/community-pick`,
      { method: 'PATCH', body: JSON.stringify({ enabled }) },
      undefined,
      0,
    );
  }

  /** POST /api/admin/directory-presence/presence-seeds/:id/proposed-categories/decision
   *  Operator accept/reject of an owner-proposed category (migration 274). */
  async decideProposedCategory(
    id: string,
    label: string,
    decision: 'accepted' | 'rejected',
  ): Promise<{ label: string; role: string; status: string }> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(id)}/proposed-categories/decision`,
      { method: 'POST', body: JSON.stringify({ label, decision }) },
      undefined,
      0,
    );
    const data = result.data?.data ?? result.data;
    return data;
  }

  /** DELETE /api/admin/directory-presence/presence-seeds/:id — permanently delete a seed and its tenant.
   *  Returns the backend verdict: { deleted: true } or { deleted: false, reason } (e.g. 'seed_already_claimed'). */
  async deleteSeed(id: string): Promise<{ deleted: boolean; reason?: string }> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      undefined,
      0,
    );
    const data = result.data?.data ?? result.data;
    return data ?? { deleted: true };
  }

  async revokeToken(id: string, tokenId: string): Promise<void> {
    await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(id)}/tokens/${encodeURIComponent(tokenId)}/revoke`,
      { method: 'POST', body: JSON.stringify({}) },
      undefined,
      0,
    );
  }

  /** PATCH /api/admin/directory-presence/presence-seeds/:id/outreach */
  async updateOutreach(
    id: string,
    input: {
      status: string;
      notes?: string | null;
      ownerName?: string | null;
      ownerEmail?: string | null;
      ownerPhone?: string | null;
    },
  ): Promise<void> {
    await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(id)}/outreach`,
      { method: 'PATCH', body: JSON.stringify(input) },
      undefined,
      0,
    );
  }

  /** POST /api/admin/directory-presence/presence-seeds/:id/enrichment-token */
  async generateEnrichmentToken(
    id: string,
  ): Promise<{ token: string; tokenId: string; expiresAt: string }> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(id)}/enrichment-token`,
      { method: 'POST', body: JSON.stringify({}) },
      undefined,
      0,
    );
    const data = result.data?.data ?? result.data;
    return data as { token: string; tokenId: string; expiresAt: string };
  }

  /** POST /api/admin/directory-presence/presence-seeds/batch-create */
  async batchCreateSeeds(
    queueEntryIds: string[],
    seedBatch: string,
  ): Promise<{
    created: string[];
    skipped: Array<{ queueEntryId: string; reason: string }>;
    failed: Array<{ queueEntryId: string; error: string }>;
  }> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/batch-create`,
      { method: 'POST', body: JSON.stringify({ queueEntryIds, seedBatch }) },
      undefined,
      0,
    );
    const data = result.data?.data ?? result.data;
    return data;
  }

  /** POST /api/admin/directory-presence/presence-seeds/batch-publish */
  async batchPublishSeeds(
    seedIds: string[],
  ): Promise<{
    published: string[];
    skipped: Array<{ seedId: string; reason: string }>;
    failed: Array<{ seedId: string; error: string }>;
  }> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/batch-publish`,
      { method: 'POST', body: JSON.stringify({ seedIds }) },
      undefined,
      0,
    );
    const data = result.data?.data ?? result.data;
    return data;
  }

  /** POST /api/admin/directory-presence/presence-seeds/batch-invite */
  async batchInviteSeeds(
    seedIds: string[],
    expiresInDays?: number,
  ): Promise<{
    invited: Array<{ seedId: string; token: string }>;
    skipped: Array<{ seedId: string; reason: string }>;
    failed: Array<{ seedId: string; error: string }>;
  }> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/batch-invite`,
      { method: 'POST', body: JSON.stringify({ seedIds, expiresInDays }) },
      undefined,
      0,
    );
    const data = result.data?.data ?? result.data;
    return data;
  }

  /** POST /api/admin/directory-presence/presence-seeds/proving-ground-seed
   *  (Migration 262, spec §4.4) — seed + publish + link + claim-token +
   *  queue.seed_id stamp; rows stay 'queued'. */
  async provingGroundSeed(
    queueEntryIds: string[],
    seedBatch: string,
  ): Promise<{
    created: Array<{ queueEntryId: string; seedId: string; claimToken: string | null }>;
    skipped: Array<{ queueEntryId: string; reason: string }>;
    failed: Array<{ queueEntryId: string; error: string }>;
  }> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/proving-ground-seed`,
      { method: 'POST', body: JSON.stringify({ queueEntryIds, seedBatch }) },
      undefined,
      0,
    );
    const data = result.data?.data ?? result.data;
    return data;
  }

  /** POST /api/admin/directory-presence/presence-seeds/dedup-verdicts
   *  (Migration 262, spec §4.9) — record a group verdict; same_entity merges
   *  identity into mergeInto; distinct_chain (Migration 359) links the group
   *  into the chain prospecting feed. Returns { verdict, chainGroup }. */
  async recordDedupVerdict(input: {
    seedIds: string[];
    matchKey: 'phone' | 'address_city' | 'name_city';
    verdict: 'same_entity' | 'distinct' | 'distinct_chain';
    mergeInto?: string;
    rationale?: string;
  }): Promise<any> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/dedup-verdicts`,
      { method: 'POST', body: JSON.stringify(input) },
      undefined,
      0,
    );
    const data = result.data?.data ?? result.data;
    return data?.verdict
      ? { verdict: data.verdict, chainGroup: data.chainGroup ?? null, chainError: data.chainError ?? null }
      : data;
  }

  /** GET /api/admin/directory-presence/presence-seeds/:id/chain-candidates
   *  (§7.3) — "Find siblings": fragment-matched candidates labelled
   *  chain_candidate vs same_entity, plus this seed's group membership. */
  async getChainCandidates(seedId: string): Promise<{
    seed: {
      seedId: string;
      businessName: string;
      city: string | null;
      state: string | null;
      group: {
        chainGroupId: string;
        displayName: string | null;
        status: string;
        memberSeedIds: string[];
        members?: Array<{ seedId: string; businessName: string; city: string | null; state: string | null; claimed: boolean; status: string }>;
      } | null;
    };
    candidates: Array<{
      seedId: string;
      businessName: string;
      address: string | null;
      city: string | null;
      state: string | null;
      phone: string | null;
      ownerEmail: string | null;
      status: string;
      claimed: boolean;
      label: 'chain_candidate' | 'same_entity';
      alreadyGrouped: boolean;
      match: { nameTokens: string[]; email: boolean; phone: boolean; address: boolean; domain: boolean };
      confidence: 'chain_confirmed' | 'chain_probable' | null;
    }>;
  }> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/chain-candidates`,
      { method: 'GET' },
      undefined,
      0,
    );
    const data = result.data?.data ?? result.data;
    return { seed: data?.seed, candidates: data?.candidates ?? [] };
  }

  /** POST /api/admin/directory-presence/presence-seeds/:id/spawn-seed
   *  (§7.3) — "Add chain location": create sibling seed + distinct_chain
   *  verdict + linkFromVerdict in one gesture. */
  async spawnChainSeed(seedId: string, input: {
    address: string;
    city: string;
    state: string;
    zipCode?: string;
    phone?: string;
    whatsapp?: string;
    latitude?: number;
    longitude?: number;
    businessName?: string;
    notes?: string;
  }): Promise<any> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/spawn-seed`,
      { method: 'POST', body: JSON.stringify(input) },
      undefined,
      0,
    );
    return result.data?.data ?? result.data;
  }

  /** DELETE /api/admin/directory-presence/presence-seeds/:id/chain-members/:memberSeedId —
   *  "Remove from group": detach a member from the chain group(s) shared
   *  with seed :id. No verdict/suppression — wrong-link repair. */
  async removeChainMember(seedId: string, memberSeedId: string): Promise<{ groupsDismissed?: string[] }> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/chain-members/${encodeURIComponent(memberSeedId)}`,
      { method: 'DELETE' },
      undefined,
      0,
    );
    if (!result.success) {
      const payload = result.data?.data ?? result.data;
      const errorMessage =
        typeof result.error === 'string' ? result.error : (result.error?.message ?? (payload as any)?.error);
      throw new Error(errorMessage || 'remove_chain_member_failed');
    }
    return (result.data?.data ?? result.data) as { groupsDismissed?: string[] };
  }

  /** GET /api/admin/directory-presence/presence-seeds/chain-groups —
   *  the chain prospecting feed (Migration 359, spec §5.2). */
  async listChainGroups(): Promise<any[]> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/chain-groups`,
      { method: 'GET' },
      undefined,
      0,
    );
    const data = result.data?.data ?? result.data;
    return data?.chainGroups ?? [];
  }

  /** POST /api/admin/directory-presence/presence-seeds/dedup-groups/request-verification —
   *  "needs a call" action on an open duplicate group: routes each member's
   *  queue entry into verify_then_outreach. Defers the verdict — records none. */
  async requestGroupVerification(seedIds: string[]): Promise<{
    results: Array<{ seedId: string; status: 'requested' | 'already_pending' | 'skipped'; reason?: string }>;
  }> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/dedup-groups/request-verification`,
      { method: 'POST', body: JSON.stringify({ seedIds }) },
      undefined,
      0,
    );
    return result.data?.data ?? result.data;
  }

  /** POST /api/admin/directory-presence/presence-seeds/chain-groups/:id/campaigns —
   *  the §7.2 1-click prospect build: promotes each member's queue entry,
   *  groups the campaigns under one business_prospect_id, and seed-links
   *  each member. Idempotent — re-runs report 'existing'. */
  async buildChainCampaigns(chainGroupId: string): Promise<{
    chainGroupId: string;
    businessProspectId: string | null;
    prospectConflict: string[] | null;
    members: Array<{
      seedId: string;
      status: 'created' | 'existing' | 'skipped' | 'failed';
      campaignId?: string;
      reason?: string;
      linked?: boolean;
    }>;
  }> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/chain-groups/${encodeURIComponent(chainGroupId)}/campaigns`,
      { method: 'POST' },
      undefined,
      0,
    );
    return result.data?.data ?? result.data;
  }

  /** GET /api/admin/directory-presence/presence-seeds/dedup-verdicts */
  async listDedupVerdicts(): Promise<any[]> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/dedup-verdicts`,
      { method: 'GET' },
      undefined,
      0,
    );
    const data = result.data?.data ?? result.data;
    return data?.verdicts ?? [];
  }

  /** GET /api/admin/directory-presence/seek-batches */
  async listSeekBatches(filters?: SeekBatchFilters): Promise<any[]> {
    const params = new URLSearchParams();
    if (filters) {
      for (const [k, v] of Object.entries(filters)) {
        if (v) params.set(k, v);
      }
    }
    const qs = params.toString();
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/seek-batches${qs ? `?${qs}` : ''}`,
      { method: 'GET', cache: 'no-store' },
      undefined,
      0,
    );
    const data = result.data?.data ?? result.data;
    return data?.batches ?? [];
  }

  /** GET /api/admin/directory-presence/seek-batches/:id */
  async getSeekBatch(id: string): Promise<any> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/seek-batches/${encodeURIComponent(id)}`,
      { method: 'GET' },
      undefined,
      0,
    );
    const data = result.data?.data ?? result.data;
    return data?.batch ?? null;
  }

  /** POST /api/admin/directory-presence/seek-batches */
  async createSeekBatch(input: {
    profileId: string;
    profileVersion?: number;
    nicheCategory: string;
    intelligenceFocus?: string;
    cities: string[];
    state?: string;
    /** Queue-based entries: one tightly-coupled (profile, city, category, focus) tuple per entry.
     *  When provided, entries are the source of truth — one campaign per entry at launch time. */
    entries?: Array<{
      profileId: string;
      profileVersion?: number;
      nicheCategory: string;
      city: string;
      state?: string;
      intelligenceFocus?: string;
    }>;
  }): Promise<any> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/seek-batches`,
      { method: 'POST', body: JSON.stringify(input) },
      undefined,
      0,
    );
    const data = result.data?.data ?? result.data;
    return data?.batch ?? null;
  }

  /** POST /api/admin/directory-presence/seek-batches/:id/launch */
  async launchSeekBatch(id: string): Promise<{ campaignIds: string[] }> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/seek-batches/${encodeURIComponent(id)}/launch`,
      { method: 'POST', body: JSON.stringify({}) },
      undefined,
      0,
    );
    const data = result.data?.data ?? result.data;
    return data;
  }

  /** DELETE /api/admin/directory-presence/seek-batches/:id */
  async deleteSeekBatch(id: string): Promise<{
    deleted: boolean;
    unlinked: { campaigns: number; queueEntries: number; seeds: number };
  }> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/seek-batches/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      undefined,
      0,
    );
    const data = result.data?.data ?? result.data;
    return data;
  }

  /** DELETE /api/admin/directory-presence/seed-batches/:label — dissolve cohort (clears the label; seeds untouched) */
  async unbatchSeeds(seedBatch: string): Promise<{ unbatched: number }> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/seed-batches/${encodeURIComponent(seedBatch)}`,
      { method: 'DELETE' },
      undefined,
      0,
    );
    const data = result.data?.data ?? result.data;
    return data;
  }

  /** GET /api/admin/directory-presence/seed-batches */
  async listSeedBatches(filters?: SeedBatchFilters): Promise<SeedBatchSummary[]> {
    const params = new URLSearchParams();
    if (filters) {
      for (const [k, v] of Object.entries(filters)) {
        if (v) params.set(k, v);
      }
    }
    const qs = params.toString();
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/seed-batches${qs ? `?${qs}` : ''}`,
      { method: 'GET', cache: 'no-store' },
      undefined,
      0,
    );
    const data = result.data?.data ?? result.data;
    return data?.batches ?? [];
  }

  // ============================
  // Seed ↔ Campaign links (Migration 230)
  // ============================

  /** GET /api/admin/directory-presence/presence-seeds/:id/campaign-links */
  async listCampaignLinks(seedId: string): Promise<DirectorySeedCampaignLink[]> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/campaign-links`,
      { method: 'GET' },
      undefined,
      0,
    );
    const data = result.data?.data ?? result.data;
    return (data as any)?.links ?? [];
  }

  /** GET /api/admin/directory-presence/presence-seeds/:id/campaign-candidates?query= */
  async findCampaignCandidates(
    seedId: string,
    query?: string,
    limit?: number,
  ): Promise<DirectoryCampaignCandidate[]> {
    const params = new URLSearchParams();
    if (query) params.set('query', query);
    if (limit) params.set('limit', String(limit));
    const qs = params.toString();
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/campaign-candidates${qs ? `?${qs}` : ''}`,
      { method: 'GET' },
      undefined,
      0,
    );
    const data = result.data?.data ?? result.data;
    return (data as any)?.campaigns ?? [];
  }

  /** GET /api/admin/directory-presence/presence-seeds/:id/campaign-links/:campaignId/diff */
  async getCampaignDiff(
    seedId: string,
    campaignId: string,
  ): Promise<DirectoryCampaignDiffEntry[]> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/campaign-links/${encodeURIComponent(campaignId)}/diff`,
      { method: 'GET' },
      undefined,
      0,
    );
    const data = result.data?.data ?? result.data;
    return (data as any)?.diff ?? [];
  }

  /** POST /api/admin/directory-presence/presence-seeds/:id/campaign-links */
  async linkCampaign(
    seedId: string,
    campaignId: string,
    role: 'primary' | 'sibling' | 'recovery' = 'primary',
  ): Promise<{
    link: DirectorySeedCampaignLink;
    autoProjected: boolean;
    napMatch: any;
  }> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/campaign-links`,
      { method: 'POST', body: JSON.stringify({ campaignId, role }) },
      undefined,
      0,
    );
    if (!result.success) {
      const err = result.error as any;
      const message = typeof err === 'string' ? err : err?.message || err?.error;
      throw new Error(message || 'Failed to link campaign');
    }
    const data = result.data?.data ?? result.data;
    return data;
  }

  /** DELETE /api/admin/directory-presence/presence-seeds/:id/campaign-links/:campaignId */
  async unlinkCampaign(seedId: string, campaignId: string): Promise<void> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/campaign-links/${encodeURIComponent(campaignId)}`,
      { method: 'DELETE' },
      undefined,
      0,
    );
    if (!result.success) {
      const err = result.error as any;
      const message = typeof err === 'string' ? err : err?.message || err?.error;
      throw new Error(message || 'Failed to unlink campaign');
    }
  }

  /** POST /api/admin/directory-presence/presence-seeds/:id/campaign-links/:campaignId/sync */
  async syncFromCampaign(
    seedId: string,
    campaignId: string,
    fields: string[],
  ): Promise<{ projected: string[]; skipped: string[] }> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/campaign-links/${encodeURIComponent(campaignId)}/sync`,
      { method: 'POST', body: JSON.stringify({ fields }) },
      undefined,
      0,
    );
    if (!result.success) {
      const err = result.error as any;
      const message = typeof err === 'string' ? err : err?.message || err?.error;
      throw new Error(message || 'Failed to sync from campaign');
    }
    const data = result.data?.data ?? result.data;
    return data;
  }

  /** POST /api/admin/directory-presence/presence-seeds/from-campaign/:campaignId
   *  `lane: 'guarded'` evaluates the seed gate server-side (the Identity tab's
   *  Push). Omit for the manual lane (raw capability, deliberately unguarded). */
  async createSeedFromCampaign(
    campaignId: string,
    publish = false,
    lane?: 'guarded' | 'manual',
  ): Promise<{ seedId: string; listingId: string; tenantId: string; slug: string; publicUrl: string; created: boolean; seoEnriched: boolean; published: boolean }> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/from-campaign/${encodeURIComponent(campaignId)}`,
      { method: 'POST', body: JSON.stringify(lane ? { publish, lane } : { publish }) },
      undefined,
      0,
    );
    if (!result.success) {
      const err = result.error as any;
      const message = typeof err === 'string' ? err : err?.message;
      throw new Error(message || 'Failed to create seed from campaign');
    }
    const data = result.data?.data ?? result.data;
    return data as { seedId: string; listingId: string; tenantId: string; slug: string; publicUrl: string; created: boolean; seoEnriched: boolean; published: boolean };
  }

  /** GET /api/admin/directory-presence/presence-seeds/identity-packet?campaignId=<id>
   *  Source-scored Identity Packet for a business-scope campaign. */
  async getIdentityPacket(campaignId: string): Promise<IdentityPacket> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/identity-packet?campaignId=${encodeURIComponent(campaignId)}`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) {
      const err = result.error as any;
      const message = typeof err === 'string' ? err : err?.message;
      throw new Error(message || 'Failed to load identity packet');
    }
    return (result.data?.packet ?? result.data) as IdentityPacket;
  }

  /** POST /api/admin/directory-presence/presence-seeds/identity-packet/decision
   *  Persist the operator's seed decision ('wait' | 'clear'). Returns the
   *  stored decision plus the re-assembled packet. */
  async setIdentityPacketDecision(
    campaignId: string,
    decision: 'wait' | 'clear',
  ): Promise<{ seedDecision: IdentityPacket['seedDecision']; packet: IdentityPacket }> {
    const result = await this.makeDefaultRequest<any>(
      '/api/admin/directory-presence/presence-seeds/identity-packet/decision',
      { method: 'POST', body: JSON.stringify({ campaignId, decision }) },
      undefined,
      0,
    );
    if (!result.success) {
      const err = result.error as any;
      const message = typeof err === 'string' ? err : err?.message;
      throw new Error(message || 'Failed to record decision');
    }
    const data = result.data?.data ?? result.data;
    return { seedDecision: data.seedDecision, packet: data.packet };
  }

  /** POST /api/admin/directory-presence/presence-seeds/identity-evidence
   *  Record an operator-entered source on the Identity Packet ledger. Returns
   *  the stored row plus the re-assembled packet, so the tab re-renders scores
   *  without a second round trip. */
  async addIdentityEvidence(
    input: IdentityEvidenceInput,
  ): Promise<{ evidence: IdentityEvidenceRow; packet: IdentityPacket }> {
    const result = await this.makeDefaultRequest<any>(
      '/api/admin/directory-presence/presence-seeds/identity-evidence',
      { method: 'POST', body: JSON.stringify(input) },
      undefined,
      0,
    );
    if (!result.success) {
      const err = result.error as any;
      const message = typeof err === 'string' ? err : err?.message;
      throw new Error(message || 'Failed to add evidence');
    }
    const data = result.data?.data ?? result.data;
    return { evidence: data.evidence, packet: data.packet };
  }

  /** DELETE /api/admin/directory-presence/presence-seeds/identity-evidence/:id
   *  Retract an operator-entered source (and the provenance rows it mirrored). */
  async removeIdentityEvidence(id: string, campaignId: string): Promise<IdentityPacket | null> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/identity-evidence/${encodeURIComponent(id)}?campaignId=${encodeURIComponent(campaignId)}`,
      { method: 'DELETE' },
      undefined,
      0,
    );
    if (!result.success) {
      const err = result.error as any;
      const message = typeof err === 'string' ? err : err?.message;
      throw new Error(message || 'Failed to remove evidence');
    }
    const data = result.data?.data ?? result.data;
    return (data.packet ?? null) as IdentityPacket | null;
  }

  /** GET /api/admin/directory-presence/presence-seeds/by-campaign/:campaignId
   *  Reverse lookup: list all presence seeds spawned from / linked to a
   *  campaign. Powers the campaign overview "Spawned Place Listings" section. */
  async listSeedsForCampaign(
    campaignId: string,
  ): Promise<Array<{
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
  }>> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/by-campaign/${encodeURIComponent(campaignId)}`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return [];
    const data = result.data?.data ?? result.data;
    return (data as any)?.seeds ?? [];
  }

  /** POST /api/admin/directory-presence/presence-seeds/:id/spawn-campaign
   *  Spawn a business-scope marketing campaign from the seed's NAP and link
   *  it. Returns the created campaign + link + NAP match result. */
  async spawnCampaignFromSeed(
    seedId: string,
    input: {
      category?: string;
      notes?: string;
      linkRole?: 'primary' | 'sibling' | 'recovery';
    },
  ): Promise<{
    campaign: any;
    link: DirectorySeedCampaignLink;
    autoProjected: boolean;
    napMatch: any;
  }> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/spawn-campaign`,
      { method: 'POST', body: JSON.stringify(input) },
      undefined,
      0,
    );
    if (!result.success) {
      const err = result.error as any;
      const message = typeof err === 'string' ? err : err?.message || err?.error;
      throw new Error(message || 'Failed to spawn campaign from seed');
    }
    const data = result.data?.data ?? result.data;
    return data as { campaign: any; link: DirectorySeedCampaignLink; autoProjected: boolean; napMatch: any };
  }

  // ============================
  // Claim Requests (Migration 246)
  // ============================

  /** GET /api/admin/directory-presence/claim-requests?status= */
  async listClaimRequests(status?: string): Promise<DirectoryClaimRequest[]> {
    const qs = status ? `?status=${encodeURIComponent(status)}` : '';
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/claim-requests${qs}`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return [];
    const data = result.data?.data ?? result.data;
    return (data as any)?.requests ?? [];
  }

  /** POST /api/admin/directory-presence/presence-seeds/:id/claim-requests — operator-filed
   *  claim request (operator presence: worksheet pre-satisfied via in_person/phone). */
  async fileClaimRequestForSeed(
    seedId: string,
    input: {
      method: 'in_person' | 'phone';
      notes?: string;
      customerEmail?: string;
      customerName?: string;
      customerPhone?: string;
    },
  ): Promise<{ success: boolean; requestId?: string; message?: string; error?: string }> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/claim-requests`,
      { method: 'POST', body: JSON.stringify(input) },
      undefined,
      0,
    );
    const error = typeof result.error === 'string' ? result.error : result.error?.message;
    const data = result.data?.data ?? result.data;
    return { success: result.success, requestId: data?.requestId, message: data?.message, error };
  }

  /** POST /api/admin/directory-presence/claim-requests/:id/approve */
  async approveClaimRequest(id: string): Promise<{ success: boolean; error?: string }> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/claim-requests/${encodeURIComponent(id)}/approve`,
      { method: 'POST', body: JSON.stringify({}) },
      undefined,
      0,
    );
    const error = typeof result.error === 'string' ? result.error : result.error?.message;
    return { success: result.success, error };
  }

  /** POST /api/admin/directory-presence/claim-requests/:id/reject */
  async rejectClaimRequest(id: string, reason?: string): Promise<{ success: boolean; error?: string }> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/claim-requests/${encodeURIComponent(id)}/reject`,
      { method: 'POST', body: JSON.stringify({ reason }) },
      undefined,
      0,
    );
    const error = typeof result.error === 'string' ? result.error : result.error?.message;
    return { success: result.success, error };
  }

  /** POST /api/admin/directory-presence/claim-requests/:id/link-customer */
  async linkCustomerToClaimRequest(id: string, customerId: string): Promise<{ success: boolean; error?: string }> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/claim-requests/${encodeURIComponent(id)}/link-customer`,
      { method: 'POST', body: JSON.stringify({ customerId }) },
      undefined,
      0,
    );
    const error = typeof result.error === 'string' ? result.error : result.error?.message;
    return { success: result.success, error };
  }

  /** POST /api/admin/directory-presence/claim-requests/:id/verify — save verification worksheet */
  async saveVerification(
    id: string,
    method: string,
    notes?: string,
  ): Promise<{ success: boolean; error?: string }> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/claim-requests/${encodeURIComponent(id)}/verify`,
      { method: 'POST', body: JSON.stringify({ method, notes }) },
      undefined,
      0,
    );
    const error = typeof result.error === 'string' ? result.error : result.error?.message;
    return { success: result.success, error };
  }

  /** GET /api/admin/directory-presence/claim-requests/:id/attachments — list proof attachments */
  async listClaimAttachments(
    requestId: string,
  ): Promise<Array<{ id: string; fileName: string; fileType: string; fileSize: number; uploadedAt: string }>> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/claim-requests/${encodeURIComponent(requestId)}/attachments`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return [];
    const data = result.data?.data ?? result.data;
    return Array.isArray(data) ? data : [];
  }

  // ============================
  // Category Market Enrichment (spec §6.3)
  // ============================

  /** POST /api/admin/directory/category-enrichment/markets */
  async enrichMarket(input: { category: string; city: string; state: string }): Promise<EnrichMarketResult> {
    const result = await this.makeDefaultRequest<any>(
      '/api/admin/directory/category-enrichment/markets',
      { method: 'POST', body: JSON.stringify(input) },
      undefined,
      0,
    );
    if (!result.success) {
      const errorMessage = typeof result.error === 'string' ? result.error : result.error?.message;
      throw new Error(errorMessage || 'enrich_market_failed');
    }
    const data = result.data?.data ?? result.data;
    return data?.result as EnrichMarketResult;
  }

  /** GET /api/admin/directory/category-enrichment/markets (first match) */
  async getMarket(filters: {
    category: string;
    city: string;
    state: string;
  }): Promise<EnrichedMarket | null> {
    const markets = await this.listMarkets(filters);
    return markets[0] ?? null;
  }

  /** GET /api/admin/directory/category-enrichment/markets */
  async listMarkets(filters?: {
    category?: string;
    city?: string;
    state?: string;
  }): Promise<EnrichedMarket[]> {
    const params = new URLSearchParams();
    if (filters?.category) params.set('category', filters.category);
    if (filters?.city) params.set('city', filters.city);
    if (filters?.state) params.set('state', filters.state);
    const qs = params.toString();
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory/category-enrichment/markets${qs ? `?${qs}` : ''}`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return [];
    const data = result.data?.data ?? result.data;
    return (data?.markets ?? []) as EnrichedMarket[];
  }

  /** PATCH /api/admin/directory/category-enrichment/markets/:categoryKey/:city/:state */
  async overrideMarket(
    categoryKey: string,
    city: string,
    state: string,
    input: {
      operator_override_description?: string;
      operator_override_meta_title?: string;
      operator_override_keywords?: string[];
      reset_description?: boolean;
      reset_meta_title?: boolean;
      reset_keywords?: boolean;
    },
  ): Promise<EnrichedMarket> {
    const encodedKey = encodeURIComponent(categoryKey);
    const encodedCity = encodeURIComponent(city);
    const encodedState = encodeURIComponent(state);
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory/category-enrichment/markets/${encodedKey}/${encodedCity}/${encodedState}`,
      { method: 'PATCH', body: JSON.stringify(input) },
      undefined,
      0,
    );
    if (!result.success) {
      const errorMessage = typeof result.error === 'string' ? result.error : result.error?.message;
      throw new Error(errorMessage || 'override_market_failed');
    }
    const data = result.data?.data ?? result.data;
    return data?.result as EnrichedMarket;
  }

  /**
   * GET /api/admin/directory/category-enrichment/locations/national/panel-lead
   * Which copy source leads the /place national band: 'live' (default,
   * live-computed coverage) or 'packet' (campaign-applied prose + measured
   * national coverage).
   */
  async getNationalPanelLead(): Promise<{
    panelCopyMode: 'packet' | 'live';
    enrichedAt: string | null;
    hasPacket: boolean;
  }> {
    const result = await this.makeDefaultRequest<any>(
      '/api/admin/directory/category-enrichment/locations/national/panel-lead',
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return { panelCopyMode: 'live', enrichedAt: null, hasPacket: false };
    const data = result.data?.data ?? result.data;
    const r = data?.result ?? data;
    return {
      panelCopyMode: r?.panelCopyMode === 'packet' ? 'packet' : 'live',
      enrichedAt: r?.enrichedAt ?? null,
      hasPacket: !!r?.hasPacket,
    };
  }

  /** PUT /api/admin/directory/category-enrichment/locations/national/panel-lead */
  async setNationalPanelLead(
    mode: 'packet' | 'live',
  ): Promise<{ panelCopyMode: 'packet' | 'live'; enrichedAt: string | null }> {
    const result = await this.makeDefaultRequest<any>(
      '/api/admin/directory/category-enrichment/locations/national/panel-lead',
      { method: 'PUT', body: JSON.stringify({ panel_copy_mode: mode }) },
      undefined,
      0,
    );
    if (!result.success) {
      const errorMessage = typeof result.error === 'string' ? result.error : result.error?.message;
      throw new Error(errorMessage || 'panel_lead_failed');
    }
    const data = result.data?.data ?? result.data;
    const r = data?.result ?? data;
    return { panelCopyMode: r?.panelCopyMode ?? mode, enrichedAt: r?.enrichedAt ?? null };
  }

  /** GET /api/admin/directory/listings/:tenantId/seo */
  async getTenantSeoState(tenantId: string): Promise<any> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory/listings/${encodeURIComponent(tenantId)}/seo`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) {
      const errorMessage = typeof result.error === 'string' ? result.error : result.error?.message;
      throw new Error(errorMessage || 'get_tenant_seo_failed');
    }
    const data = result.data?.data ?? result.data;
    return data?.state ?? data;
  }

  /** PATCH /api/admin/directory/listings/:tenantId/seo */
  async overrideTenantSeo(
    tenantId: string,
    input: {
      seo_description?: string;
      seo_keywords?: string[];
      reset_description?: boolean;
      reset_keywords?: boolean;
    },
  ): Promise<any> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory/listings/${encodeURIComponent(tenantId)}/seo`,
      { method: 'PATCH', body: JSON.stringify(input) },
      undefined,
      0,
    );
    if (!result.success) {
      const errorMessage = typeof result.error === 'string' ? result.error : result.error?.message;
      throw new Error(errorMessage || 'override_tenant_seo_failed');
    }
    const data = result.data?.data ?? result.data;
    return data?.state ?? data;
  }

  /** POST /api/admin/directory-presence/presence-seeds/:id/compose */
  async getSeedComposed(seedId: string): Promise<any> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/compose`,
      { method: 'POST' },
      undefined,
      0,
    );
    if (!result.success) {
      const errorMessage = typeof result.error === 'string' ? result.error : result.error?.message;
      throw new Error(errorMessage || 'compose_seed_failed');
    }
    const data = result.data?.data ?? result.data;
    return data?.result ?? data;
  }

  /** GET /api/admin/directory-presence/presence-seeds/cleanup-report?seedBatch=…
   *  Post-batch verification: duplicate groups (funnel-matched keys) +
   *  per-seed completeness. Omit seedBatch to report across all seeds. */
  async getCleanupReport(seedBatch?: string): Promise<SeedCleanupReport | null> {
    const params = new URLSearchParams();
    if (seedBatch) params.set('seedBatch', seedBatch);
    const qs = params.toString();
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/cleanup-report${qs ? `?${qs}` : ''}`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return null;
    const data = result.data?.data ?? result.data;
    return (data ?? null) as SeedCleanupReport | null;
  }

  /** POST /api/admin/directory-presence/presence-seeds/resolve-duplicates
   *  Keep one seed, suppress the losers, revoke their claim tokens, and
   *  record the same_entity verdict (merge_into = keeper). */
  async resolveDuplicateGroup(input: {
    keepSeedId: string;
    suppressSeedIds: string[];
    matchKey: 'phone' | 'address_city' | 'name_city';
    rationale?: string;
  }): Promise<ResolveDuplicateGroupResult> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/resolve-duplicates`,
      { method: 'POST', body: JSON.stringify(input) },
      undefined,
      0,
    );
    if (!result.success) {
      const payload = result.data?.data ?? result.data;
      const claimed = (payload as any)?.claimedSeedIds as string[] | undefined;
      const errorMessage =
        typeof result.error === 'string' ? result.error : (result.error?.message ?? (payload as any)?.error);
      const err = new Error(errorMessage || 'resolve_duplicates_failed') as Error & {
        claimedSeedIds?: string[];
      };
      if (claimed?.length) err.claimedSeedIds = claimed;
      throw err;
    }
    const data = result.data?.data ?? result.data;
    return data as ResolveDuplicateGroupResult;
  }

  /** POST /api/admin/directory-presence/presence-seeds/backfill-enrichment
   *  Fill-missing backfill: canonical provenance + queue-snapshot attributes
   *  + composed SEO packet (description/keywords/same_as/seo_enrichment). */
  async backfillSeedEnrichment(seedIds: string[]): Promise<BackfillEnrichmentResult> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/backfill-enrichment`,
      { method: 'POST', body: JSON.stringify({ seedIds }) },
      undefined,
      0,
    );
    if (!result.success) {
      const errorMessage = typeof result.error === 'string' ? result.error : result.error?.message;
      throw new Error(errorMessage || 'backfill_enrichment_failed');
    }
    const data = result.data?.data ?? result.data;
    return data as BackfillEnrichmentResult;
  }

  /** POST /api/admin/directory-presence/presence-seeds/recompose-enrichment
   *  Batch recompose: overwrite SEO copy for a filtered seed set. Backfill
   *  fills gaps; this replaces stale copy — an old disclosure sentence, or a
   *  narrative composed before the directives changed. */
  async recomposeSeedEnrichment(
    seedIds: string[],
  ): Promise<{ recomposed: number; skipped: Array<{ seedId: string; reason: string }> }> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/recompose-enrichment`,
      { method: 'POST', body: JSON.stringify({ seedIds }) },
      undefined,
      0,
    );
    if (!result.success) {
      const errorMessage = typeof result.error === 'string' ? result.error : result.error?.message;
      throw new Error(errorMessage || 'recompose_enrichment_failed');
    }
    const data = result.data?.data ?? result.data;
    return data as { recomposed: number; skipped: Array<{ seedId: string; reason: string }> };
  }

  /** POST /api/admin/directory-presence/presence-seeds/:id/reset */
  async resetSeedOverride(seedId: string): Promise<any> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/reset`,
      { method: 'POST' },
      undefined,
      0,
    );
    if (!result.success) {
      const errorMessage = typeof result.error === 'string' ? result.error : result.error?.message;
      throw new Error(errorMessage || 'reset_seed_failed');
    }
    const data = result.data?.data ?? result.data;
    return data?.result ?? data;
  }

  // ─── Curated Public Reviews (CURATED_PUBLIC_REVIEWS_PROJECTION_SPEC) ────
  // The campaign-side panel (MarketingOpsService) curates + persists; these
  // seed-side endpoints power the compact projected-reviews list on the Seed
  // Detail page — toggle visibility/surfaces and remove projections.

  async listCuratedReviewsForSeed(seedId: string): Promise<any[]> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/curated-reviews`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return [];
    const data = result.data?.data ?? result.data;
    return Array.isArray(data) ? data : (data?.reviews ?? []);
  }

  async updateCuratedReview(
    reviewId: string,
    patch: { showOnPublic?: boolean; surfaces?: string[]; displayOrder?: number },
  ): Promise<any> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/curated-reviews/${encodeURIComponent(reviewId)}`,
      { method: 'PATCH', body: JSON.stringify(patch) },
      undefined,
      0,
    );
    if (!result.success) {
      const errorMessage = typeof result.error === 'string' ? result.error : result.error?.message;
      throw new Error(errorMessage || 'curated_review_update_failed');
    }
    return result.data?.data ?? result.data;
  }

  async deleteCuratedReview(reviewId: string): Promise<void> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/curated-reviews/${encodeURIComponent(reviewId)}`,
      { method: 'DELETE' },
      undefined,
      0,
    );
    if (!result.success) {
      const errorMessage = typeof result.error === 'string' ? result.error : result.error?.message;
      throw new Error(errorMessage || 'curated_review_delete_failed');
    }
  }

  /** Seed-scoped candidate pool — linked campaign intake/audits + prospect snapshot. */
  async listCuratedReviewCandidatesForSeed(seedId: string): Promise<{ candidates: any[]; persistedCount: number }> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/curated-review-candidates`,
      { method: 'GET' },
      undefined,
      0,
    );
    if (!result.success) return { candidates: [], persistedCount: 0 };
    const data = result.data?.data ?? result.data;
    return { candidates: data?.candidates ?? [], persistedCount: data?.persistedCount ?? 0 };
  }

  /** Seed-scoped persist — the market-deployment dressing path. */
  async persistCuratedReviewsForSeed(seedId: string, reviews: any[]): Promise<{ inserted: number; skipped: number }> {
    const result = await this.makeDefaultRequest<any>(
      `/api/admin/directory-presence/presence-seeds/${encodeURIComponent(seedId)}/curated-reviews`,
      { method: 'POST', body: JSON.stringify({ reviews }) },
      undefined,
      0,
    );
    if (!result.success) {
      const errorMessage = typeof result.error === 'string' ? result.error : result.error?.message;
      throw new Error(errorMessage || 'curated_review_persist_failed');
    }
    const data = result.data?.data ?? result.data;
    return { inserted: data?.inserted ?? 0, skipped: data?.skipped ?? 0 };
  }
}

export interface DirectorySeedCampaignLink {
  id: string;
  seedId: string;
  campaignId: string;
  tenantId: string;
  linkRole: 'primary' | 'sibling' | 'recovery';
  napMatchConfidence: 'high' | 'medium' | 'low' | 'none';
  napMatchSummary: any | null;
  lastSyncedAt: string | null;
  lastSyncFields: string[];
  createdAt: string;
  updatedAt: string;
  campaign?: {
    id: string;
    displayId: string | null;
    businessName: string | null;
    category: string;
    city: string;
    state: string | null;
    stage: string;
    campaignCategory: string;
    playbookCode: string | null;
    playbookName: string | null;
    playbookArchetype: string | null;
  };
}

export interface DirectoryCampaignCandidate {
  id: string;
  displayId: string | null;
  businessName: string | null;
  category: string;
  city: string;
  state: string | null;
  stage: string;
  campaignCategory: string;
  playbookCode: string | null;
  playbookName: string | null;
  playbookArchetype: string | null;
  businessProspectId?: string | null;
  isPrimarySibling?: boolean | null;
  alreadyLinked: boolean;
}

export interface DirectoryCampaignDiffEntry {
  field: string;
  campaignValue: any;
  seedValue: any;
  changed: boolean;
}

// ============================
// Claim Requests (operator approval flow — Migration 246)
// ============================

export interface DirectoryClaimRequest {
  id: string;
  seedId: string;
  tenantId: string;
  tokenId: string;
  customerId: string | null;
  customerEmail: string | null;
  customerName: string | null;
  claimantFirstName: string | null;
  claimantMiddleName: string | null;
  claimantLastName: string | null;
  claimantPhone: string | null;
  claimantBusinessAddress: string | null;
  status: string;
  rejectionReason: string | null;
  submittedAt: string;
  reviewedAt: string | null;
  reviewedBy: string | null;
  verificationMethod: string | null;
  verificationNotes: string | null;
  verificationCompletedAt: string | null;
  verificationCompletedBy: string | null;
  businessName: string;
  category: string;
  address: string;
  businessPhone: string | null;
  website: string | null;
  city: string;
  state: string;
  /** Contact the operator bound at invite time — the verification target
   *  the claimant should be checked against. Null = unbound token. */
  boundEmail: string | null;
  boundPhone: string | null;
  attachmentCount: number;
  /** Heuristic claimant↔listing match signals ('match' | 'partial' |
   *  'mismatch' | null — null = insufficient data to compare). */
  signals: {
    phoneMatch: 'match' | 'mismatch' | null;
    addressMatch: 'match' | 'partial' | 'mismatch' | null;
    emailDomainMatch: 'match' | 'mismatch' | null;
    boundEmailMatch: 'match' | 'mismatch' | null;
  } | null;
  /** Claimant proof-of-inbox (migration 358). Null when the claimant's
   *  email was already account-verified or the request predates the gate. */
  claimantEmailVerifiedAt: string | null;
  claimVerificationEmail: string | null;
  claimVerificationSentAt: string | null;
}

// ============================
// Category Market Enrichment (spec §6.3)
// ============================

/** Analyst-facing context stored in the enrichment row's context JSONB.
 *  Shopper-facing taxonomy fields (category_overview, super/sub/adjacent
 *  categories) are merged into this same JSONB by the campaign applier —
 *  no dedicated columns. The analyst-facing fields (category_profile,
 *  category_signals, market_density, prospect_signals) are seed-only. */
export interface EnrichedMarketContext {
  // Shopper-facing taxonomy (merged by applier)
  category_overview?: string | null;
  super_categories?: string[] | null;
  sub_categories?: string[] | null;
  adjacent_categories?: string[] | null;
  // Analyst-facing (seed/audit only)
  category_summary?: string;
  keywords?: string[];
  secondary_categories?: string[];
  category_notes?: string;
  category_profile?: {
    business_model?: string;
    typical_products?: string;
    customer_base?: string;
    online_presence_pattern?: string;
    competitive_landscape?: string;
    typical_scale?: string;
  };
  category_signals?: string[];
  market_density?: string;
  prospect_signals?: string[];
  [key: string]: any;
}

export interface EnrichedMarketFaqEntry {
  question: string;
  answer: string;
}

export interface EnrichedMarket {
  id: string;
  categoryKey: string;
  categoryName: string;
  city: string;
  state: string;
  effective: {
    metaTitle: string;
    description: string;
    keywords: string[];
    secondaryCategories: string[];
    schemaTypeHint: string | null;
    synonyms: string[];
  };
  composed: {
    metaTitle: string;
    description: string;
    keywords: string[];
    secondaryCategories: string[];
    schemaTypeHint: string | null;
  };
  override: {
    description: string | null;
    metaTitle: string | null;
    keywords: string[] | null;
  };
  enrichedAt: string;
  enrichedBy: string | null;
  triggerSource: string;
  overrideBy: string | null;
  overrideAt: string | null;
  intelligenceProfileId: string | null;
  goldStandardProfileId: string | null;
  composerVersion: number;
  // Multi-task enrichment fields (migration 284 + campaign applier merge)
  bodyCopy: string | null;
  shopperGuide: string | null;
  faq: EnrichedMarketFaqEntry[] | null;
  context: EnrichedMarketContext | null;
}

export interface EnrichMarketResult {
  marketKey: { categoryKey: string; city: string; state: string };
  categoryEnrichmentId: string | null;
  listingsEnriched: number;
  listingsSkipped: number;
  skipReasons: Record<string, number>;
}

export interface CleanupSeedRef {
  seedId: string;
  businessName: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  phone: string | null;
  category: string | null;
  status: string;
  seedBatch: string | null;
  isPgBatch: boolean;
  slug: string | null;
  isPublished: boolean;
  hasActiveClaimToken: boolean;
  primaryCampaignId: string | null;
  /** Prospect-queue lane for the seed's producing entry —
   *  'verify_then_outreach' renders as "verify pending". */
  queueStatus: string | null;
  /** Thin/heavy signals for keeper picks — same columns the report
   *  already selects, surfaced so the card shows *why* one record is
   *  richer. */
  richness: {
    descLen: number;
    hasWebsite: boolean;
    hasHours: boolean;
    secondaryCats: number;
    attributes: number;
    keywords: number;
    seoEnrichment: boolean;
    identityConfidence: string | null;
  };
  /** Composite weight for a recommended-keeper hint (display only). */
  richnessScore: number;
}

export interface CleanupDuplicateGroup {
  matchKey: 'phone' | 'address_city' | 'name_city';
  seedIds: string[];
  seeds: CleanupSeedRef[];
  verdict: {
    verdict: string;
    mergeInto: string | null;
    resolvedBy: string | null;
    resolvedAt: string | null;
    rationale: string | null;
  } | null;
  /** Chain candidacy — phone groups only (Migration 359, spec §4.1). */
  chain: {
    confidence: 'chain_confirmed' | 'chain_probable';
    signals: string[];
    sharedPhone: string | null;
    nameTokenOverlap: string[];
    existingChainGroupId: string | null;
  } | null;
}

export interface ChainGroupFeedItem {
  chainGroupId: string;
  displayName: string;
  status: string;
  confidence: 'chain_confirmed' | 'chain_probable';
  sourceSignals: Record<string, unknown>;
  cities: string[];
  /** The shared business_prospect_id once the §7.2 build has run —
   *  source_signals first, member campaigns' own ids as fallback. */
  businessProspectId: string | null;
  /** Multiple member prospect ids — the build refused to merge them. */
  prospectConflict: string[] | null;
  contact: { phone: string | null; ownerEmail: string | null; ownerPhone: string | null };
  members: Array<{
    seedId: string;
    businessName: string | null;
    slug: string | null;
    city: string | null;
    state: string | null;
    status: string;
    isPublished: boolean;
    listingOrigin: string | null;
    hasActiveClaimToken: boolean;
    campaignId: string | null;
    campaignDisplayId: string | null;
    /** §2.3 — member regulated on Google commerce surfaces (tenant
     *  surface_policy.regulated, or pre-claim regulated primary category). */
    regulated?: boolean;
  }>;
  /** §2.3 — chain-level roll-up: "1 of 2 locations restricted". */
  regulated?: { flagged: number; total: number };
  claimProgress: { total: number; live: number; claimed: number; invited: number };
  pitchHooks: string[];
  createdAt: string | null;
}

export interface CleanupThinSeed {
  seedId: string;
  businessName: string | null;
  seedBatch: string | null;
  isPgBatch: boolean;
  status: string;
  missing: string[];
}

export interface CleanupOrphanTenant {
  tenantId: string;
  name: string | null;
  orgStandingMode: string | null;
  createdAt: string | null;
  listingId: string | null;
  slug: string | null;
  isPublished: boolean;
}

export interface SeedCleanupReport {
  generatedAt: string;
  seedBatch: string | null;
  batches: Array<{
    seedBatch: string;
    seedCount: number;
    isPgBatch: boolean;
    createdAt: string | null;
    topCategory: string | null;
    categoryCount: number;
    topPlace: string | null;
    placeCount: number;
  }>;
  duplicateGroups: CleanupDuplicateGroup[];
  completeness: {
    totalSeeds: number;
    thinSeeds: CleanupThinSeed[];
    summary: Record<string, number>;
  };
  orphanSeedTenants: CleanupOrphanTenant[];
}

export interface ResolveDuplicateGroupResult {
  suppressed: string[];
  alreadySuppressed: string[];
  tokensRevoked: number;
  verdictRecorded: boolean;
  /** True when the keeper was a previously-suppressed record — revived to
   *  'draft' by the resolve (republish goes through the seed page). */
  revived: boolean;
}

export interface BackfillEnrichmentResult {
  results: Array<{
    seedId: string;
    skipped?: string;
    provenanceWritten?: number;
    attributesWritten?: number;
    secondaryCategoriesWritten?: number;
    hoursWritten?: boolean;
    seoSharpened?: boolean;
  }>;
}

const directoryPresenceAdminService = DirectoryPresenceAdminService.getInstance();
export default directoryPresenceAdminService;
