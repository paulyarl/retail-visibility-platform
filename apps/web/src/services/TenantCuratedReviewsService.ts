/**
 * TenantCuratedReviewsService — merchant lane for curated testimonials.
 * Extends TenantApiSingleton (authenticated, tenant-scoped).
 *
 * Wraps:
 *   - GET    /api/tenants/:tenantId/curated-reviews/candidates
 *   - GET    /api/tenants/:tenantId/curated-reviews
 *   - POST   /api/tenants/:tenantId/curated-reviews
 *   - PATCH  /api/tenants/:tenantId/curated-reviews/:id
 *   - DELETE /api/tenants/:tenantId/curated-reviews/:id
 *
 * Gated server-side by the `testimonial_display` capability.
 */
import { TenantApiSingleton } from '../providers/base/TenantApiSingleton';
import { clientLogger } from '@/lib/client-logger';
import type { CuratedPublicReview } from './CuratedPublicReviewsService';

export interface TenantReviewCandidate {
  candidateKey: string;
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
  accessedAt: string | null;
  alreadyPersisted: boolean;
}

export interface TenantCuratedReviewRow extends CuratedPublicReview {
  campaignId?: string | null;
  showOnPublic: boolean;
  surfaces: string[];
  displayOrder: number;
}

const JSON_HEADERS = { 'Content-Type': 'application/json' };

class TenantCuratedReviewsService extends TenantApiSingleton {
  private static instance: TenantCuratedReviewsService;

  private constructor() {
    super('tenant-curated-reviews');
    this.cacheTTL = 2 * 60 * 1000;
  }

  public getServiceCachePatterns(): string[] {
    return ['tenant-curated-reviews*', 'curated-*'];
  }

  public async invalidateServiceCaches(): Promise<void> {
    await this.invalidateCachePattern('tenant-curated-reviews*');
    await this.invalidateCachePattern('curated-*');
  }

  public static getInstance(): TenantCuratedReviewsService {
    if (!TenantCuratedReviewsService.instance) {
      TenantCuratedReviewsService.instance = new TenantCuratedReviewsService();
    }
    return TenantCuratedReviewsService.instance;
  }

  async getCandidates(tenantId: string): Promise<{ candidates: TenantReviewCandidate[]; persistedCount: number } | null> {
    const result = await this.makeDefaultRequest<{ success: boolean; data: any }>(
      `/api/tenants/${tenantId}/curated-reviews/candidates`,
      {},
      `curated-candidates-${tenantId}`,
      this.cacheTTL,
    );
    if (!result.success) {
      clientLogger.error('[TenantCuratedReviewsService] getCandidates failed:', { detail: result.error });
      return null;
    }
    return result.data?.data ?? null;
  }

  async listReviews(tenantId: string): Promise<TenantCuratedReviewRow[]> {
    const result = await this.makeDefaultRequest<{ success: boolean; data: { reviews: TenantCuratedReviewRow[] } }>(
      `/api/tenants/${tenantId}/curated-reviews`,
      {},
      `curated-list-${tenantId}`,
      this.cacheTTL,
    );
    if (!result.success) {
      clientLogger.error('[TenantCuratedReviewsService] listReviews failed:', { detail: result.error });
      return [];
    }
    return result.data?.data?.reviews ?? [];
  }

  async persistSelection(
    tenantId: string,
    reviews: TenantReviewCandidate[],
  ): Promise<{ inserted: number; skipped: number } | null> {
    const result = await this.makeDefaultRequest<{ success: boolean; data: any }>(
      `/api/tenants/${tenantId}/curated-reviews`,
      {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify({ reviews }),
      },
      `curated-persist-${tenantId}`,
      0,
    );
    if (!result.success) {
      clientLogger.error('[TenantCuratedReviewsService] persistSelection failed:', { detail: result.error });
      return null;
    }
    await this.invalidateCachePattern('curated-*');
    return result.data?.data ?? null;
  }

  async updateReview(
    tenantId: string,
    reviewId: string,
    patch: { showOnPublic?: boolean; displayOrder?: number; surfaces?: string[]; sourceUrl?: string | null },
  ): Promise<boolean> {
    const result = await this.makeDefaultRequest<{ success: boolean }>(
      `/api/tenants/${tenantId}/curated-reviews/${reviewId}`,
      {
        method: 'PATCH',
        headers: JSON_HEADERS,
        body: JSON.stringify(patch),
      },
      `curated-update-${reviewId}`,
      0,
    );
    if (!result.success) {
      clientLogger.error('[TenantCuratedReviewsService] updateReview failed:', { detail: result.error });
      return false;
    }
    await this.invalidateCachePattern('curated-*');
    return true;
  }

  async removeReview(tenantId: string, reviewId: string): Promise<boolean> {
    const result = await this.makeDefaultRequest<{ success: boolean }>(
      `/api/tenants/${tenantId}/curated-reviews/${reviewId}`,
      { method: 'DELETE', headers: JSON_HEADERS },
      `curated-delete-${reviewId}`,
      0,
    );
    if (!result.success) {
      clientLogger.error('[TenantCuratedReviewsService] removeReview failed:', { detail: result.error });
      return false;
    }
    await this.invalidateCachePattern('curated-*');
    return true;
  }
}

export default TenantCuratedReviewsService.getInstance();
