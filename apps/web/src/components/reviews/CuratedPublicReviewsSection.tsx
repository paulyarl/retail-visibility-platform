'use client';

import { useEffect, useState } from 'react';
import { Star, MessageSquare, ExternalLink } from 'lucide-react';
import curatedPublicReviewsService, {
  CuratedPublicReviewsData,
  CuratedReviewSurface,
} from '@/services/CuratedPublicReviewsService';

const PLATFORM_LABELS: Record<string, string> = {
  google: 'Google',
  yelp: 'Yelp',
  facebook: 'Facebook',
  nextdoor: 'Nextdoor',
  bbb: 'BBB',
  tripadvisor: 'Tripadvisor',
  trustpilot: 'Trustpilot',
};

function platformLabel(platform: string): string {
  const key = (platform || '').toLowerCase();
  return PLATFORM_LABELS[key] ?? (platform ? platform.charAt(0).toUpperCase() + platform.slice(1) : 'Review');
}

interface CuratedPublicReviewsSectionProps {
  slug: string;
  surface: CuratedReviewSurface;
  /** Optional business name used in the "Response from …" line. */
  businessName?: string | null;
}

export function CuratedPublicReviewsSection({
  slug,
  surface,
  businessName,
}: CuratedPublicReviewsSectionProps) {
  const [data, setData] = useState<CuratedPublicReviewsData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    curatedPublicReviewsService.getPublicReviews(slug, surface).then((d) => {
      if (!cancelled) setData(d);
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => { cancelled = true; };
  }, [slug, surface]);

  if (loading || !data || !data.enabled || data.reviews.length === 0) {
    return null;
  }

  return (
    <section className="space-y-4">
      <div className="flex items-center gap-2">
        <MessageSquare className="w-5 h-5 text-gray-700 dark:text-gray-300" />
        <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100">
          Customer Reviews
        </h2>
        <span className="text-xs text-gray-400 ml-1">curated from public sources</span>
      </div>

      <div className="space-y-3">
        {data.reviews.map((review) => (
          <div
            key={review.id}
            className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-4"
          >
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-gray-200 dark:bg-gray-700 flex items-center justify-center text-sm font-medium text-gray-600 dark:text-gray-400">
                  {review.authorName?.charAt(0)?.toUpperCase() || '?'}
                </div>
                <span className="text-sm font-medium text-gray-900 dark:text-gray-100">
                  {review.authorName || 'Customer review'}
                </span>
              </div>
              {review.rating !== null && (
                <div className="flex">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <Star
                      key={star}
                      className={`w-3.5 h-3.5 ${
                        star <= Math.round(review.rating!)
                          ? 'text-yellow-400 fill-yellow-400'
                          : 'text-gray-300 dark:text-gray-600'
                      }`}
                    />
                  ))}
                </div>
              )}
            </div>

            <p className="text-sm text-gray-700 dark:text-gray-300 mb-2">{review.reviewText}</p>

            {review.ownerResponse && (
              <div className="mt-2 pl-3 border-l-2 border-gray-200 dark:border-gray-600">
                <p className="text-xs text-gray-500 mb-1">
                  Response from {businessName || 'the owner'}
                </p>
                <p className="text-sm text-gray-600 dark:text-gray-400">{review.ownerResponse}</p>
              </div>
            )}

            <div className="flex items-center justify-between mt-2">
              {review.reviewDate ? (
                <p className="text-xs text-gray-400">{review.reviewDate}</p>
              ) : (
                <span />
              )}
              <span className="inline-flex items-center gap-1 text-[11px] text-gray-500 dark:text-gray-400">
                <span className="px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-700 border border-gray-200 dark:border-gray-600">
                  {platformLabel(review.platform)}
                </span>
                {review.sourceUrl && (
                  <a
                    href={review.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-0.5 text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    source
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </span>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export default CuratedPublicReviewsSection;
