'use client';

import type { StoreStatus } from '@/lib/store-status';

interface HoursStatusMessageProps {
  status: { status?: StoreStatus['status'] | null; label?: string } | null | undefined;
  className?: string;
}

/**
 * Descriptive companion to HoursStatusBadge — the full status message the
 * badge abbreviates ("Opening soon • Opens at 9:00 AM CST"). Rides the same
 * cached StoreStatus returned by useStoreStatus / hoursStatusService and
 * renders nothing until the status resolves. Reduced size plus single-line
 * truncation keep the message inside card chrome; the full text stays on
 * the title tooltip.
 */
export function HoursStatusMessage({ status, className = '' }: HoursStatusMessageProps) {
  const label = status?.label;
  if (!status?.status || !label) return null;

  return (
    <span
      className={`block max-w-full truncate text-[11px] leading-snug text-neutral-500 dark:text-neutral-400 ${className}`}
      title={label}
    >
      {label}
    </span>
  );
}

export default HoursStatusMessage;
