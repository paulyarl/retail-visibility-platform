'use client';

import { Sparkles } from 'lucide-react';

/**
 * SuggestionBadge — provenance chip for listings that arrived through a
 * visitor's public suggestion (listing_origin='public_suggestion') rather
 * than platform seeding. Community-sourced listings get celebrated, not
 * just filed — rendered alongside the claim-state badge (origin survives
 * the claim flip, so the pick stays visible post-claim).
 */
export default function SuggestionBadge({
  listingOrigin,
  className = '',
}: {
  listingOrigin?: string | null;
  className?: string;
}) {
  if (listingOrigin !== 'public_suggestion') return null;

  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-fuchsia-50 text-fuchsia-700 border border-fuchsia-200 dark:bg-fuchsia-900/20 dark:text-fuchsia-300 dark:border-fuchsia-800 ${className}`}
      title="Suggested by a community member"
    >
      <Sparkles className="w-3 h-3" aria-hidden="true" />
      Community pick
    </span>
  );
}
