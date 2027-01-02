/**
 * ShelfPagination — the shared compact pagination for every shelf surface
 * (spec: CATEGORY_PAGE_LAYOUT_RESTRUCTURE_SPEC.md R6):
 *   [Prev]   {page} / {totalPages}   [Next]
 *
 * Prev/Next are always crawlable <a href>s (each surface supplies
 * hrefForPage so live params like ?sort/?view survive); both sides keep a
 * fixed slot so the indicator stays centered when a direction is absent.
 * Server-safe.
 */
export default function ShelfPagination({
  page,
  totalPages,
  hrefForPage,
  className = '',
}: {
  page: number;
  totalPages: number;
  hrefForPage: (page: number) => string;
  className?: string;
}) {
  if (totalPages <= 1) return null;

  const link =
    'inline-flex min-h-11 items-center justify-center rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-4 text-sm font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:bg-neutral-100 dark:active:bg-neutral-600 motion-safe:transition-colors';

  return (
    <nav aria-label="Pagination" className={`mt-8 flex items-center justify-center gap-3 ${className}`}>
      <span className="inline-flex w-28 justify-start">
        {page > 1 && (
          <a href={hrefForPage(page - 1)} className={link}>
            Prev
          </a>
        )}
      </span>
      <span aria-current="page" className="text-sm text-neutral-600 dark:text-neutral-400">
        {page} / {totalPages}
      </span>
      <span className="inline-flex w-28 justify-end">
        {page < totalPages && (
          <a href={hrefForPage(page + 1)} className={link}>
            Next
          </a>
        )}
      </span>
    </nav>
  );
}
