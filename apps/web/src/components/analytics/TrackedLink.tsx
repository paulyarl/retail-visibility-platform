'use client';

/**
 * TrackedLink — next/link with a GA4 click event. Use on public marketing
 * surfaces where the destination matters to the funnel (Slice 4 follow-up).
 * Renders nothing extra when gtag is absent.
 */

import Link from 'next/link';
import React from 'react';
import { trackPublicEvent } from '@/lib/analytics';

interface TrackedLinkProps extends React.AnchorHTMLAttributes<HTMLAnchorElement> {
  href: string;
  event?: string;
  eventParams?: Record<string, string | number | boolean | undefined>;
}

export default function TrackedLink({
  href,
  event = 'cta_click',
  eventParams,
  onClick,
  children,
  ...rest
}: TrackedLinkProps) {
  return (
    <Link
      href={href}
      onClick={(e) => {
        trackPublicEvent(event, { destination: href, ...eventParams });
        onClick?.(e);
      }}
      {...rest}
    >
      {children}
    </Link>
  );
}
