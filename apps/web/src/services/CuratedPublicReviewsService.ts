/**
 * CuratedPublicReviewsService — analyst-curated verbatim public reviews.
 * Extends PublicApiSingleton (no auth required).
 *
 * Wraps:
 *   - GET /api/public/directory/:slug/public-reviews?surface=place|directory|storefront
 *
 * Spec: docs/LocalBiz/CURATED_PUBLIC_REVIEWS_PROJECTION_SPEC.md
 */
import { PublicApiSingleton } from '../providers/base/PublicApiSingleton';

export type CuratedReviewSurface = 'place' | 'directory' | 'storefront';

export interface CuratedPublicReview {
  id: string;
  platform: string;
  authorName: string | null;
  rating: number | null;
  reviewText: string;
  reviewDate: string | null;
  reviewDateLabel: string | null;
  ownerResponse: string | null;
  sourceUrl: string | null;
  accessedAt: string;
}

export interface CuratedPublicReviewsData {
  enabled: boolean;
  surface: CuratedReviewSurface;
  reviews: CuratedPublicReview[];
}

class CuratedPublicReviewsService extends PublicApiSingleton {
  private static instance: CuratedPublicReviewsService;

  private constructor() {
    super('curated-public-reviews', { ttl: 5 * 60 * 1000 });
  }

  public static getInstance(): CuratedPublicReviewsService {
    if (!CuratedPublicReviewsService.instance) {
      CuratedPublicReviewsService.instance = new CuratedPublicReviewsService();
    }
    return CuratedPublicReviewsService.instance;
  }

  /** GET /api/public/directory/:slug/public-reviews */
  async getPublicReviews(
    slug: string,
    surface: CuratedReviewSurface,
  ): Promise<CuratedPublicReviewsData | null> {
    try {
      const result = await this.makeDefaultRequest<any>(
        `/api/public/directory/${encodeURIComponent(slug)}/public-reviews?surface=${surface}`,
        { method: 'GET' }
      );
      if (!result.success) return null;
      return result.data?.data ?? result.data;
    } catch {
      return null;
    }
  }
}

const curatedPublicReviewsService = CuratedPublicReviewsService.getInstance();
export default curatedPublicReviewsService;
