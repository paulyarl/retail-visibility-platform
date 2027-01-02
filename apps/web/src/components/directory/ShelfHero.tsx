/**
 * ShelfHero — the shared compact header band for every shelf surface
 * (spec: CATEGORY_PAGE_LAYOUT_RESTRUCTURE_SPEC.md R1): one breadcrumb row,
 * one H1 (with the optional icon tile), one meta line, one nav action, and
 * a slot for the lede + shelf chips. Server-safe.
 */
export default function ShelfHero({
  breadcrumb,
  icon,
  title,
  meta,
  action,
  children,
  containerClass = 'container mx-auto px-4',
}: {
  /** Contents of the breadcrumb <nav> row (links + separators). */
  breadcrumb: React.ReactNode;
  /** Optional icon tile rendered left of the title block. */
  icon?: React.ReactNode;
  title: React.ReactNode;
  /** The single meta line under the title. */
  meta?: React.ReactNode;
  /** Right-aligned "All X" affordance — at most one. */
  action?: React.ReactNode;
  /** Lede + chip rows + hop links. */
  children?: React.ReactNode;
  containerClass?: string;
}) {
  return (
    <div className="bg-white dark:bg-neutral-800 border-b border-neutral-200 dark:border-neutral-700">
      <div className={`${containerClass} py-6`}>
        <nav className="mb-3 flex items-center gap-2 text-sm text-neutral-600 dark:text-neutral-400">
          {breadcrumb}
        </nav>
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            {icon}
            <div className="min-w-0">
              <h1 className="text-2xl sm:text-3xl font-bold text-neutral-900 dark:text-white">
                {title}
              </h1>
              {meta && (
                <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">{meta}</p>
              )}
            </div>
          </div>
          {action}
        </div>
        {children}
      </div>
    </div>
  );
}
