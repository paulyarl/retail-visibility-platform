'use client';

import { resolveStatusVisual, type StoreStatus } from '@/lib/store-status';

interface HoursStatusMessageProps {
  status: { status?: StoreStatus['status'] | null; label?: string; occasion?: StoreStatus['occasion'] } | null | undefined;
  className?: string;
  /** Wrap the label to two lines instead of truncating — shelf cards pass
   *  this so the message never ellipsizes (CATEGORY_PAGE_LAYOUT_-
   *  RESTRUCTURE_SPEC.md R5). */
  wrap?: boolean;
}

// Mantine color names in STATUS_CONFIG/OCCASION_CONFIG → subtle tailwind tints.
const TONES: Record<string, string> = {
  green: 'bg-green-50 border-green-200 text-green-800 dark:bg-green-950/40 dark:border-green-900 dark:text-green-300',
  red: 'bg-red-50 border-red-200 text-red-800 dark:bg-red-950/40 dark:border-red-900 dark:text-red-300',
  orange: 'bg-orange-50 border-orange-200 text-orange-800 dark:bg-orange-950/40 dark:border-orange-900 dark:text-orange-300',
  blue: 'bg-blue-50 border-blue-200 text-blue-800 dark:bg-blue-950/40 dark:border-blue-900 dark:text-blue-300',
  grape: 'bg-violet-50 border-violet-200 text-violet-800 dark:bg-violet-950/40 dark:border-violet-900 dark:text-violet-300',
  teal: 'bg-teal-50 border-teal-200 text-teal-800 dark:bg-teal-950/40 dark:border-teal-900 dark:text-teal-300',
  indigo: 'bg-indigo-50 border-indigo-200 text-indigo-800 dark:bg-indigo-950/40 dark:border-indigo-900 dark:text-indigo-300',
  pink: 'bg-pink-50 border-pink-200 text-pink-800 dark:bg-pink-950/40 dark:border-pink-900 dark:text-pink-300',
  dark: 'bg-neutral-100 border-neutral-300 text-neutral-700 dark:bg-neutral-800 dark:border-neutral-600 dark:text-neutral-300',
  gray: 'bg-neutral-50 border-neutral-200 text-neutral-600 dark:bg-neutral-800 dark:border-neutral-700 dark:text-neutral-400',
};

const TONE_DEFAULT =
  'bg-neutral-50 border-neutral-200 text-neutral-600 dark:bg-neutral-800 dark:border-neutral-700 dark:text-neutral-400';

/**
 * Descriptive companion to HoursStatusBadge — the full status message the
 * badge abbreviates ("Opening soon • Opens at 9:00 AM CST"). Rides the same
 * cached StoreStatus returned by useStoreStatus / hoursStatusService and
 * renders nothing until the status resolves. The line is tinted and carries
 * the resolved emoji — state dots for plain statuses, the occasion icon for
 * holidays — so it reads as a signal, not plain text. Reduced size plus
 * single-line truncation keep the message inside card chrome; the full
 * text stays on the title tooltip.
 */
export function HoursStatusMessage({ status, className = '', wrap = false }: HoursStatusMessageProps) {
  const label = status?.label;
  if (!status?.status || !label) return null;

  const visual = resolveStatusVisual(status);
  const tone = TONES[visual?.config.color ?? ''] ?? TONE_DEFAULT;

  return (
    <span className={`block max-w-full ${className}`}>
      <span
        className={`inline-flex max-w-full items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] leading-snug ${tone}`}
        title={label}
      >
        {visual?.config.emoji && (
          <span aria-hidden="true" className="flex-shrink-0 leading-none">
            {visual.config.emoji}
          </span>
        )}
        <span className={wrap ? 'line-clamp-2' : 'truncate'}>{label}</span>
      </span>
    </span>
  );
}

export default HoursStatusMessage;
