'use client';

/**
 * ShelfToolbar — the single sticky controls bar for a shelf surface (spec:
 * CATEGORY_PAGE_LAYOUT_RESTRUCTURE_SPEC.md R3). Renders only on shelves
 * that have on-shelf controls; every child control must navigate within
 * the shelf URL (never out to /directory).
 *
 *   children — the control row (search input, selects, view toggle)
 *   chips    — optional active-filter chips row (scroll-x under the bar)
 */
export default function ShelfToolbar({
  children,
  chips,
  containerClass = 'container mx-auto px-4',
}: {
  children: React.ReactNode;
  chips?: React.ReactNode;
  containerClass?: string;
}) {
  return (
    <div className="sticky top-0 z-20 border-b border-neutral-200 dark:border-neutral-800 bg-white/95 dark:bg-neutral-900/95 backdrop-blur">
      <div className={`${containerClass} py-2.5`}>
        <div className="flex flex-wrap items-center gap-2">{children}</div>
        {chips && (
          <div className="mt-2 flex gap-2 overflow-x-auto pb-1">{chips}</div>
        )}
      </div>
    </div>
  );
}
