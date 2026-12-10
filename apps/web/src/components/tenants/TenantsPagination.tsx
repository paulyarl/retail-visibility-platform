'use client';

import { Pagination } from '@mantine/core';

interface TenantsPaginationProps {
  currentPage: number;
  setCurrentPage: (p: number) => void;
  pageSize: number;
  setPageSize: (s: number) => void;
  filteredCount: number;
}

export function TenantsPagination({
  currentPage,
  setCurrentPage,
  pageSize,
  setPageSize,
  filteredCount,
}: TenantsPaginationProps) {
  const totalPages = Math.ceil(filteredCount / pageSize);
  const startIdx = (currentPage - 1) * pageSize + 1;
  const endIdx = Math.min(currentPage * pageSize, filteredCount);

  if (filteredCount === 0) return null;

  return (
    <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-4">
      <p className="text-sm text-neutral-500 dark:text-neutral-400 order-2 sm:order-1">
        Showing{' '}
        <span className="font-medium tabular-nums text-neutral-900 dark:text-neutral-100">
          {startIdx}-{endIdx}
        </span>{' '}
        of{' '}
        <span className="font-medium tabular-nums text-neutral-900 dark:text-neutral-100">
          {filteredCount}
        </span>{' '}
        locations
      </p>
      <Pagination
        value={currentPage}
        onChange={setCurrentPage}
        total={totalPages}
        color="blue"
        className="order-1 sm:order-2"
      />
      <select
        value={pageSize}
        onChange={(e) => setPageSize(Number(e.target.value))}
        className="order-3 h-9 rounded-lg border border-neutral-200 bg-white px-2 text-sm text-neutral-700 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300"
      >
        <option value={10}>10 / page</option>
        <option value={25}>25 / page</option>
        <option value={50}>50 / page</option>
        <option value={100}>100 / page</option>
      </select>
    </div>
  );
}
