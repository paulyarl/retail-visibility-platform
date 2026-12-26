/**
 * SeedReportPreviewService — public client for the seed intelligence
 * report preview.
 *
 * Extends PublicApiSingleton (no auth required). 5-min cache — the
 * preview is stable between report versions.
 *
 * Wraps:
 *   GET /api/public/marketing/seed/:seedId/report/preview
 *   (only lint-passed published reports are served)
 */
import { PublicApiSingleton } from '../providers/base/PublicApiSingleton';
import { AppContext, CacheIsolation } from '../utils/contextCacheManager';
import { clientLogger } from '../lib/client-logger';

/** Claimed — the complete section payload. `access` is absent on responses
 *  cached before the claim gate shipped; those are full-shape too. */
export interface FullReportPreview {
  access?: 'full';
  report_id: string;
  seed_id: string;
  version: number;
  status: string;
  generated_at: string;
  /** Report lane — 'full' only when a real (non-stub) business_analysis
   *  audit backs the seed's campaign chain; 'partial' = discovery/cat-id
   *  only (the free-report banner stays hidden until the BA lands).
   *  Absent on responses cached before the field shipped → treated as
   *  'partial' by seedReportPromotable. */
  audit_lane?: 'full' | 'partial';
  business_identity: {
    business_name: { value: string; state: string };
    address: { value: string; state: string };
    phone: { value: string | null; state: string };
    city: { value: string; state: string };
    state: { value: string; state: string };
    website: { value: string | null; state: string };
  };
  narrative?: {
    public_narrative: string | null;
    market_summary: string | null;
    metro_context?: string | null;
    notable_areas?: string[];
  } | null;
  source_summary: {
    sources_checked_count: number;
    sources_with_evidence_count: number;
    source_types: Array<{ source_type: string; source_name: string; label?: string; role: string; observation_count: number; filed_fields?: string[] }>;
    name_variants_count: number;
    address_variants_count: number;
    discovery_attribution?: Array<{ reason_key: string; basis: string | null; label?: string | null }>;
  };
  identity_reconciliation: {
    canonical_candidate: {
      business_name: string;
      address: string;
      city: string;
      state: string;
      phone: string | null;
      confidence: string;
    } | null;
    identity_confidence: string;
  };
  market_classification: {
    category: string | null;
    subcategory: string | null;
    category_fit: string;
    location_status: string;
    category_profile_context?: string | null;
    operational_signals?: string[];
    recommended_categories?: Array<{
      category: string;
      confidence: string;
      subcategory: string | null;
      basis: string | null;
    }>;
  };
  /** Live listing facts surfaced as a claim preview — the seed's stored
   *  secondary shelf filings are claim-gated on /directory (primary-only
   *  projection while unclaimed); the free report lists them so the owner
   *  sees the shelves claiming unlocks. Empty/absent when the report's CTA
   *  gate is closed. */
  listing_preview?: {
    secondary_categories: string[];
  };
  /** Merchant-facing audit highlights — live from the priority BA audit
   *  (growth opportunities teaser + signal checklist). Null/absent without
   *  a real audit or when the CTA gate is closed. */
  audit_highlights?: {
    growth_opportunities: {
      total: number;
      items: Array<{ title: string; description: string | null; impact: string | null }>;
      locked_count: number;
    };
    signal_checklist: {
      met: number;
      total: number;
      signals: Array<{ signal: string; met: boolean | null; evidence: string | null }>;
    } | null;
  } | null;
  platform_presence?: {
    platforms: Array<{
      platform: string;
      presence: string;
      claimed_status: string | null;
      source_url: string | null;
    }>;
  };
  intelligence_signals: {
    signals: Array<{ code: string; label: string; basis: string }>;
  };
  claim_summary: {
    claim_status: string;
    claim_benefits: string[];
  };
  next_actions: {
    primary_cta: string | null;
    cta_eligible: boolean;
    cta_disabled_reason: string | null;
  };
  /** Report lane — 'partial' means the deeper business audit hasn't run.
   *  requested_at carries the prospect's "request the full audit"
   *  hand-raise (part of the claim pitch). */
  full_audit?: {
    lane: 'full' | 'partial' | null;
    requested_at: string | null;
  } | null;
  /** Gold-standard-ladder visibility read, computed live — the grade
   *  doubles as the signal for which package rung applies. */
  visibility_grade?: {
    key: 'strong' | 'established' | 'emerging' | 'hidden';
    label: string;
    caption: string;
    provisional: boolean;
    improvement?: { offering: string; pitch: string } | null;
  } | null;
}

/** Unclaimed — the free teaser: name/locale to confirm the business is
 *  theirs, the signal count, one unlocked opportunity, and the
 *  locked_sections manifest naming what claiming unlocks. The full
 *  report read is the claim incentive. */
export interface LockedReportPreview {
  access: 'preview';
  report_id: string;
  seed_id: string;
  version: number;
  status: string;
  generated_at: string;
  audit_lane?: 'full' | 'partial';
  claim_token: string | null;
  claim_short_code: string | null;
  business_identity: {
    business_name: { value: string };
    city: { value: string };
    state: { value: string };
  };
  teaser: {
    sources_checked: number;
    signal_count: number;
    signal: { label: string; basis: string } | null;
    category: string | null;
    pending_shelves: string[];
    opportunity: { title: string; description: string | null; impact: string | null } | null;
  };
  locked_sections: Array<{ key: string; title: string; blurb: string }>;
  claim_summary: {
    claim_status: string;
    claim_benefits: string[];
  };
  next_actions: {
    primary_cta: string | null;
    cta_eligible: boolean;
    cta_disabled_reason: string | null;
  };
  /** Same lane/hand-raise payload as the full shape. */
  full_audit?: {
    lane: 'full' | 'partial' | null;
    requested_at: string | null;
  } | null;
  /** Same live visibility-grade read as the full shape. */
  visibility_grade?: {
    key: 'strong' | 'established' | 'emerging' | 'hidden';
    label: string;
    caption: string;
    provisional: boolean;
    improvement?: { offering: string; pitch: string } | null;
  } | null;
}

export type ReportPreviewData = FullReportPreview | LockedReportPreview;

/**
 * The free-report banner gate — the promotion is reserved for the full
 * lane: a published report exists AND the seed's campaign chain carries a
 * real business_analysis audit. Partial-lane seeds (discovery signals /
 * cat-id only) never display the banner or its report CTA.
 */
export function seedReportPromotable(data: ReportPreviewData | null): boolean {
  return data != null && data.audit_lane === 'full';
}

class SeedReportPreviewService extends PublicApiSingleton {
  protected defaultContext: AppContext = AppContext.SHOP;
  protected defaultIsolation: CacheIsolation = CacheIsolation.SHOP;

  private static instance: SeedReportPreviewService;

  private constructor() {
    super('seed-report-preview-service');
  }

  public static getInstance(): SeedReportPreviewService {
    if (!SeedReportPreviewService.instance) {
      SeedReportPreviewService.instance = new SeedReportPreviewService();
    }
    return SeedReportPreviewService.instance;
  }

  async getReportPreview(seedId: string): Promise<ReportPreviewData | null> {
    try {
      const result = await this.makeDefaultRequest<any>(
        `/api/public/marketing/seed/${encodeURIComponent(seedId)}/report/preview`,
        {},
        `report-preview-${seedId}`,
        300_000, // 5-min cache
        { context: AppContext.SHOP, isolation: CacheIsolation.SHOP },
      );
      if (!result.success) return null;
      return (result.data?.data ?? result.data) ?? null;
    } catch (error) {
      clientLogger.error('[SeedReportPreviewService] Failed to load report preview:', { detail: error });
      return null;
    }
  }
}

const seedReportPreviewService = SeedReportPreviewService.getInstance();
export default seedReportPreviewService;
