'use client';

import { useEffect, useRef, useState } from 'react';
import { Star, MessageSquare, ExternalLink, Quote, ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import curatedPublicReviewsService, {
  CuratedPublicReviewsData,
  CuratedReviewSurface,
} from '@/services/CuratedPublicReviewsService';
import { reviewDateLabel } from '@/lib/review-date';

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
  const [paused, setPaused] = useState(false);
  const trackRef = useRef<HTMLDivElement>(null);
  const hoverRef = useRef(false);
  const reviewCount = data?.reviews.length ?? 0;

  useEffect(() => {
    let cancelled = false;
    curatedPublicReviewsService.getPublicReviews(slug, surface).then((d) => {
      if (!cancelled) setData(d);
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => { cancelled = true; };
  }, [slug, surface]);

  useEffect(() => {
    if (paused || reviewCount <= 1) return;
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const id = window.setInterval(() => {
      if (hoverRef.current) return;
      const el = trackRef.current;
      if (!el) return;
      const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 8;
      el.scrollTo({ left: atEnd ? 0 : el.scrollLeft + el.clientWidth, behavior: 'smooth' });
    }, 8000);
    return () => window.clearInterval(id);
  }, [paused, reviewCount]);

  if (loading || !data || !data.enabled || data.reviews.length === 0) {
    return null;
  }

  const scrollBy = (dir: -1 | 1) => {
    const el = trackRef.current;
    if (el) el.scrollBy({ left: dir * el.clientWidth, behavior: 'smooth' });
  };

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-5 h-5 text-gray-700 dark:text-gray-300" />
          <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100">
            Customer Reviews
          </h2>
          <span className="text-xs text-gray-400 ml-1">curated from public sources</span>
        </div>
        {data.reviews.length > 1 && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              aria-label={paused ? 'Resume auto-scroll' : 'Pause auto-scroll'}
              aria-pressed={paused}
              className="p-1.5 rounded border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
            >
              {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => scrollBy(-1)}
              aria-label="Previous reviews"
              className="p-1.5 rounded border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollBy(1)}
              aria-label="Next reviews"
              className="p-1.5 rounded border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      <div
        ref={trackRef}
        onMouseEnter={() => { hoverRef.current = true; }}
        onMouseLeave={() => { hoverRef.current = false; }}
        className="flex gap-4 overflow-x-auto snap-x snap-mandatory pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {data.reviews.map((review) => (
          <article
            key={review.id}
            className="snap-start shrink-0 w-full sm:w-[calc(50%-8px)] bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-4 flex flex-col"
          >
            <div className="flex items-start justify-between mb-3">
              <Quote className="w-6 h-6 text-blue-700 dark:text-blue-400 fill-blue-700 dark:fill-blue-400" />
              <div className="w-8 h-8 rounded-full bg-gray-200 dark:bg-gray-700 flex items-center justify-center text-sm font-medium text-gray-600 dark:text-gray-400">
                {review.authorName?.charAt(0)?.toUpperCase() || '?'}
              </div>
            </div>

            <p className="text-sm text-gray-700 dark:text-gray-300 mb-3">{review.reviewText}</p>

            {review.ownerResponse && (
              <div className="mb-3 pl-3 border-l-2 border-gray-200 dark:border-gray-600">
                <p className="text-xs text-gray-500 mb-1">
                  Response from {businessName || 'the owner'}
                </p>
                <p className="text-sm text-gray-600 dark:text-gray-400">{review.ownerResponse}</p>
              </div>
            )}

            <div className="mt-auto">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">
                  {review.authorName || 'Customer review'}
                </span>
                {review.rating !== null && (
                  <div className="flex shrink-0">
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
              <div className="flex items-center justify-between mt-1.5">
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
                {(() => {
                  const label = reviewDateLabel(review.reviewDate, review.reviewDateLabel);
                  return label ? <p className="text-xs text-gray-400">{label}</p> : <span />;
                })()}
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

export default CuratedPublicReviewsSection;
