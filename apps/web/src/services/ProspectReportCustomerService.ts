/**
 * ProspectReportCustomerService — authenticated customer client for the
 * Business Visibility Report's claimed-owner paid ladder
 * (WEBSITE_GAP_OWNER_REPORT_SPEC §5.6/§5.7).
 *
 * Extends CustomerApiSingleton (customer JWT auth).
 *
 * Wraps:
 *   GET  /api/customer/prospect-report/seed/:seedId/offer      — §5.7 offer
 *   GET  /api/customer/prospect-report/:prospectId/access       — paywall probe
 *   POST /api/customer/prospect-report/:prospectId/unlock       — create PI
 *   POST /api/customer/prospect-report/:prospectId/unlock/confirm — confirm
 */
import { CustomerApiSingleton } from '../providers/base/CustomerApiSingleton';

export interface ProspectReportOffer {
  available: boolean;
  /** '/r/pr/{code}' — the tier=free banner link. */
  url?: string;
  prospectId?: string;
  chapters?: string[];
  /** Honest preview — verified positives, category-level finding areas,
      and true locked-chapter counts from the assembled free report. */
  painSummary?: {
    /** Verified positives — the report's already-working + benefits
        lines. The card leads with these (never fabricated). */
    strengths?: string[];
    /** Narrative pain lines — free-chapter content. The public offer
        card does not render these to anonymous viewers. */
    headlines: string[];
    /** Category-level areas — chapter label + true count + lock state.
        The card's public-facing negatives. Unlocked chapters carry
        `fact` — their first real finding headline. */
    areas?: { title: string; fact?: string | null; findingCount: number; locked: boolean }[];
    findingCount: number;
    lockedChapters: { title: string; findingCount: number }[];
  };
  /** True when the viewer is the verified owner (claimed tenant OWNER or
      PLATFORM_ADMIN) — drives the card's unlock-vs-verify CTA. */
  verifiedOwner?: boolean;
  /** '/r/pr/{code}' — the tier=full link, present when already unlocked. */
  fullUrl?: string | null;
}

export interface ProspectReportAccess {
  isOwner: boolean;
  unlocked: boolean;
  priceCents: number;
  /** '/r/pr/{code}' — the tier=full link, present when unlocked. */
  fullUrl?: string | null;
}

export interface ProspectReportUnlockResult {
  clientSecret?: string;
  paymentIntentId?: string;
  amountCents?: number;
  tenantId?: string;
  alreadyUnlocked?: boolean;
  url?: string | null;
  error?: string;
}

export interface ProspectReportConfirmResult {
  unlocked: boolean;
  url?: string | null;
  error?: string;
}

/** Same dual-shape error normalization as MarketIntelCustomerService. */
function extractError(result: {
  error?: string | { status: number; message: string; code: string } | null;
  status?: number;
}): { status?: number; code?: string; message?: string } {
  const err = result.error;
  if (!err) return { status: result.status };
  if (typeof err === 'string') return { code: err, message: err, status: result.status };
  return { status: err.status ?? result.status, code: err.code, message: err.message };
}

class ProspectReportCustomerService extends CustomerApiSingleton {
  private static instance: ProspectReportCustomerService;

  private constructor() {
    super('prospect-report-customer', { ttl: 0 });
  }

  public static getInstance(): ProspectReportCustomerService {
    if (!ProspectReportCustomerService.instance) {
      ProspectReportCustomerService.instance = new ProspectReportCustomerService();
    }
    return ProspectReportCustomerService.instance;
  }

  getServiceCachePatterns(): string[] {
    return ['prospect-report-offer', 'prospect-report-access'];
  }

  async invalidateServiceCaches(): Promise<void> {
    for (const pattern of this.getServiceCachePatterns()) {
      await this.invalidateCache(pattern);
    }
  }

  /**
   * GET /api/customer/prospect-report/seed/:seedId/offer
   * Public — null on errors (caller hides the surface). `verifiedOwner`
   * says whether the viewer may purchase; anyone may read the teaser.
   */
  async getSeedOffer(seedId: string): Promise<ProspectReportOffer | null> {
    try {
      const result = await this.makeDefaultRequest<any>(
        `/api/customer/prospect-report/seed/${encodeURIComponent(seedId)}/offer`,
        { method: 'GET' },
        'prospect-report-offer',
      );
      if (!result.success) return null;
      return result.data?.data ?? result.data;
    } catch {
      return null;
    }
  }

  /**
   * GET /api/customer/prospect-report/:prospectId/access
   * null when unauthenticated — the free page then shows its default CTA.
   * `seedId` names the location on chain-shared prospects (the report's
   * `subject_seed_id`) so the returned fullUrl stays on this location.
   */
  async getAccess(prospectId: string, seedId?: string): Promise<ProspectReportAccess | null> {
    try {
      const result = await this.makeDefaultRequest<any>(
        `/api/customer/prospect-report/${encodeURIComponent(prospectId)}/access${seedId ? `?seed=${encodeURIComponent(seedId)}` : ''}`,
        { method: 'GET' },
        'prospect-report-access',
      );
      if (!result.success) return null;
      return result.data?.data ?? result.data;
    } catch {
      return null;
    }
  }

  /** POST /api/customer/prospect-report/:prospectId/unlock */
  async createUnlock(prospectId: string, seedId?: string): Promise<ProspectReportUnlockResult> {
    try {
      const result = await this.makeDefaultRequest<any>(
        `/api/customer/prospect-report/${encodeURIComponent(prospectId)}/unlock${seedId ? `?seed=${encodeURIComponent(seedId)}` : ''}`,
        { method: 'POST' },
        'prospect-report-unlock',
      );
      if (result.success) {
        return result.data?.data ?? result.data;
      }
      const err = extractError(result);
      return { error: err.code ?? err.message ?? 'Unlock failed' };
    } catch (e: any) {
      return { error: e?.message || 'Unlock failed' };
    }
  }

  /** POST /api/customer/prospect-report/:prospectId/unlock/confirm */
  async confirmUnlock(prospectId: string, paymentIntentId: string, seedId?: string): Promise<ProspectReportConfirmResult> {
    try {
      const result = await this.makeDefaultRequest<any>(
        `/api/customer/prospect-report/${encodeURIComponent(prospectId)}/unlock/confirm`,
        {
          method: 'POST',
          body: JSON.stringify({ paymentIntentId, seedId }),
        },
        'prospect-report-unlock-confirm',
      );
      if (result.success) {
        return result.data?.data ?? result.data;
      }
      const err = extractError(result);
      return { unlocked: false, error: err.message ?? err.code ?? 'Confirm failed' };
    } catch (e: any) {
      return { unlocked: false, error: e?.message || 'Confirm failed' };
    }
  }
}

const prospectReportCustomerService = ProspectReportCustomerService.getInstance();
export default prospectReportCustomerService;
