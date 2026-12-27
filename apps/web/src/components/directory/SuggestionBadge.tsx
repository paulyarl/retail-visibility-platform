'use client';

import { Sparkles } from 'lucide-react';

/**
 * SuggestionBadge — provenance chip for listings that arrived through a
 * visitor's public suggestion (listing_origin='public_suggestion') rather
 * than platform seeding. Community-sourced listings get celebrated, not
 * just filed — rendered alongside the claim-state badge.
 *
 * listing_origin flips to 'claimed' on claim-accept, so post-claim the pick
 * is carried server-side by communitySuggested (seed batch + the suggestion
 * row's link, which dedupe re-points at the surviving seed) — pass both.
 *
 * variant: 'light' (default) for cards on light surfaces; 'onDark' for the
 * entry-hero bands where the chip sits on a gradient/dark background.
 */
export default function SuggestionBadge({
  listingOrigin,
  communitySuggested,
  variant = 'light',
  className = '',
}: {
  listingOrigin?: string | null;
  communitySuggested?: boolean;
  variant?: 'light' | 'onDark';
  className?: string;
}) {
  if (listingOrigin !== 'public_suggestion' && !communitySuggested) return null;

  const tone = variant === 'onDark'
    ? 'bg-fuchsia-500/20 border-fuchsia-500/40 text-fuchsia-200'
    : 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200 dark:bg-fuchsia-900/20 dark:text-fuchsia-300 dark:border-fuchsia-800';
  const size = variant === 'onDark' ? 'gap-1.5 px-3 py-1 text-sm' : 'gap-1 px-2 py-0.5 text-xs';
  const icon = variant === 'onDark' ? 'w-3.5 h-3.5' : 'w-3 h-3';

  return (
    <span
      className={`inline-flex items-center rounded-full font-medium border ${size} ${tone} ${className}`}
      title="Suggested by a community member"
    >
      <Sparkles className={icon} aria-hidden="true" />
      Community pick
    </span>
  );
}
