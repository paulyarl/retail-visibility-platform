'use client';

import { LayoutGrid, List } from 'lucide-react';
import type { TenantsViewMode } from './types';

interface TenantsToolbarProps {
  filteredCount: number;
  loading: boolean;
  currentPage: number;
  pageSize: number;
  viewMode: TenantsViewMode;
  setViewMode: (m: TenantsViewMode) => void;
}

export function TenantsToolbar({
  filteredCount,
  loading,
  currentPage,
  pageSize,
  viewMode,
  setViewMode,
}: TenantsToolbarProps) {
  const startIdx = (currentPage - 1) * pageSize + 1;
  const endIdx = Math.min(currentPage * pageSize, filteredCount);

  return (
    <div className="flex items-center justify-between mb-4">
      {loading ? (
        <div
          className="h-4 w-40 rounded bg-neutral-100 animate-pulse motion-reduce:animate-none dark:bg-neutral-800"
          role="status"
          aria-label="Loading locations"
        />
      ) : (
        <p className="text-sm text-neutral-500 dark:text-neutral-400">
          Showing{' '}
          <span className="font-medium tabular-nums text-neutral-900 dark:text-neutral-100">
            {filteredCount > 0 ? startIdx : 0}-{endIdx}
          </span>{' '}
          of{' '}
          <span className="font-medium tabular-nums text-neutral-900 dark:text-neutral-100">
            {filteredCount}
          </span>{' '}
          locations
        </p>
      )}
      <div className="flex items-center rounded-lg border border-neutral-200 dark:border-neutral-700 overflow-hidden">
        <button
          onClick={() => setViewMode('grid')}
          className={`flex h-9 w-9 items-center justify-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-blue-600 ${
            viewMode === 'grid'
              ? 'bg-blue-600 text-white hover:bg-blue-700 active:bg-blue-800'
              : 'text-neutral-500 hover:bg-neutral-100 active:bg-neutral-200 dark:hover:bg-neutral-800'
          }`}
          aria-label="Gallery view"
        >
          <LayoutGrid className="w-4 h-4" />
        </button>
        <button
          onClick={() => setViewMode('list')}
          className={`flex h-9 w-9 items-center justify-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-blue-600 ${
            viewMode === 'list'
              ? 'bg-blue-600 text-white hover:bg-blue-700 active:bg-blue-800'
              : 'text-neutral-500 hover:bg-neutral-100 active:bg-neutral-200 dark:hover:bg-neutral-800'
          }`}
          aria-label="Table view"
        >
          <List className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
