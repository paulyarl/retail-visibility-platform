'use client';

/**
 * TrackedLink — next/link with a GA4 click event. Use on public marketing
 * surfaces where the destination matters to the funnel (Slice 4 follow-up).
 * Renders nothing extra when gtag is absent.
 */

import Link from 'next/link';
import React from 'react';
import { trackPublicEvent } from '@/lib/analytics';
import { trackBehaviorClient, TrackingData } from '@/utils/behaviorTracking';

interface TrackedLinkProps extends React.AnchorHTMLAttributes<HTMLAnchorElement> {
  href: string;
  event?: string;
  eventParams?: Record<string, string | number | boolean | undefined>;
  /** Also persist the click to user_behavior_simple (CTA funnel reporting). */
  behavior?: Omit<TrackingData, 'durationSeconds'>;
}

export default function TrackedLink({
  href,
  event = 'cta_click',
  eventParams,
  behavior,
  onClick,
  children,
  ...rest
}: TrackedLinkProps) {
  return (
    <Link
      href={href}
      onClick={(e) => {
        trackPublicEvent(event, { destination: href, ...eventParams });
        if (behavior) trackBehaviorClient(behavior);
        onClick?.(e);
      }}
      {...rest}
    >
      {children}
    </Link>
  );
}
