'use client';

import type { ReactNode } from 'react';
import {
  PackageSearch,
  X,
  Plus,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';
import { TenantCardV2 } from './TenantCardV2';
import { TenantListRow } from './TenantListRow';
import {
  type TenantItem,
  type TenantsViewMode,
  type SortByValue,
  type SortDirValue,
} from './types';

interface TenantsResultsProps {
  tenants: TenantItem[];
  viewMode: TenantsViewMode;
  loading: boolean;
  hasActiveFilters: boolean;
  hasTenants: boolean;
  sortBy: SortByValue;
  sortDir: SortDirValue;
  onSort: (field: SortByValue) => void;
  onClearFilters: () => void;
  onCreateClick: () => void;
  getPermissions: (tenantId: string) => {
    canEdit: boolean;
    canDelete: boolean;
    canRename: boolean;
  };
  onSelect: (tenant: TenantItem) => void;
  onViewItems: (tenant: TenantItem) => void;
  onEditProfile: (tenant: TenantItem) => void;
  onViewStorefront: (tenant: TenantItem) => void;
  onStatusChange: (tenant: TenantItem) => void;
  onRename: (id: string, newName: string) => Promise<void>;
  onDelete: (tenant: TenantItem) => void;
}

function SkeletonCard() {
  return (
    <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
      <div className="h-24 bg-neutral-100 animate-pulse motion-reduce:animate-none dark:bg-neutral-800" />
      <div className="space-y-3 p-4">
        <div className="h-5 w-3/4 rounded bg-neutral-100 animate-pulse motion-reduce:animate-none dark:bg-neutral-800" />
        <div className="h-4 w-20 rounded bg-neutral-100 animate-pulse motion-reduce:animate-none dark:bg-neutral-800" />
        <div className="flex gap-3">
          <div className="h-4 w-24 rounded bg-neutral-100 animate-pulse motion-reduce:animate-none dark:bg-neutral-800" />
          <div className="h-4 w-20 rounded bg-neutral-100 animate-pulse motion-reduce:animate-none dark:bg-neutral-800" />
        </div>
      </div>
      <div className="h-12 border-t border-neutral-100 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-800/50" />
    </div>
  );
}

function SkeletonTableRows() {
  const widths = ['w-44', 'w-16', 'w-14', 'w-8', 'w-8', 'w-8'];

  return (
    <>
      {Array.from({ length: 8 }).map((_, row) => (
        <tr key={row} className="border-b border-neutral-200 last:border-b-0 dark:border-neutral-800">
          {widths.map((width, cell) => (
            <td key={cell} className="px-4 py-3">
              <div
                className={`h-4 rounded bg-neutral-100 animate-pulse motion-reduce:animate-none dark:bg-neutral-800 ${width} ${cell === 0 ? '' : 'mx-auto'}`}
              />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

function SortButton({
  field,
  sortBy,
  sortDir,
  onSort,
  children,
  className = '',
}: {
  field: SortByValue;
  sortBy: SortByValue;
  sortDir: SortDirValue;
  onSort: (field: SortByValue) => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={() => onSort(field)}
      className={`inline-flex items-center gap-1 rounded transition-colors hover:text-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:text-blue-700 dark:hover:text-neutral-100 ${className}`}
    >
      {children}
      {sortBy === field &&
        (sortDir === 'asc' ? (
          <ArrowUp className="w-3 h-3" />
        ) : (
          <ArrowDown className="w-3 h-3" />
        ))}
    </button>
  );
}

function ariaSort(field: SortByValue, sortBy: SortByValue, sortDir: SortDirValue) {
  if (sortBy !== field) return 'none' as const;
  return sortDir === 'asc' ? ('ascending' as const) : ('descending' as const);
}

export function TenantsResults({
  tenants,
  viewMode,
  loading,
  hasActiveFilters,
  hasTenants,
  sortBy,
  sortDir,
  onSort,
  onClearFilters,
  onCreateClick,
  getPermissions,
  onSelect,
  onViewItems,
  onEditProfile,
  onViewStorefront,
  onStatusChange,
  onRename,
  onDelete,
}: TenantsResultsProps) {
  if (loading) {
    if (viewMode === 'list') {
      return (
        <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse text-sm">
              <tbody>
                <SkeletonTableRows />
              </tbody>
            </table>
          </div>
        </div>
      );
    }
    return (
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <SkeletonCard key={i} />
        ))}
      </div>
    );
  }

  if (tenants.length === 0) {
    const message = hasActiveFilters
      ? 'Try adjusting your filters'
      : hasTenants
        ? 'Try a different search term'
        : 'Get started by creating your first location';

    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-neutral-200 bg-white py-20 text-center dark:border-neutral-800 dark:bg-neutral-900">
        <PackageSearch className="w-16 h-16 text-neutral-300 dark:text-neutral-600 mb-4" />
        <h3 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100 mb-2">
          No locations found
        </h3>
        <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-6">
          {message}
        </p>
        <button
          type="button"
          onClick={hasActiveFilters ? onClearFilters : onCreateClick}
          className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-lg bg-blue-600 px-4 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:bg-blue-800"
        >
          {hasActiveFilters ? (
            <>
              <X className="w-4 h-4" /> Clear filters
            </>
          ) : (
            <>
              <Plus className="w-4 h-4" /> Add Location
            </>
          )}
        </button>
      </div>
    );
  }

  if (viewMode === 'list') {
    return (
      <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse text-sm">
            <thead className="border-b border-neutral-200 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-800/50">
              <tr>
                <th
                  scope="col"
                  aria-sort={ariaSort('name', sortBy, sortDir)}
                  className="px-4 py-3 text-left text-sm font-medium text-neutral-600 dark:text-neutral-400"
                >
                  <SortButton field="name" sortBy={sortBy} sortDir={sortDir} onSort={onSort}>
                    Name
                  </SortButton>
                </th>
                <th scope="col" className="w-24 px-3 py-3 text-center text-sm font-medium text-neutral-600 dark:text-neutral-400">
                  Tier
                </th>
                <th scope="col" className="w-28 px-3 py-3 text-center text-sm font-medium text-neutral-600 dark:text-neutral-400">
                  Status
                </th>
                <th
                  scope="col"
                  aria-sort={ariaSort('items', sortBy, sortDir)}
                  className="w-24 px-3 py-3 text-center text-sm font-medium text-neutral-600 dark:text-neutral-400"
                >
                  <SortButton field="items" sortBy={sortBy} sortDir={sortDir} onSort={onSort} className="justify-center">
                    Products
                  </SortButton>
                </th>
                <th
                  scope="col"
                  aria-sort={ariaSort('users', sortBy, sortDir)}
                  className="w-20 px-3 py-3 text-center text-sm font-medium text-neutral-600 dark:text-neutral-400"
                >
                  <SortButton field="users" sortBy={sortBy} sortDir={sortDir} onSort={onSort} className="justify-center">
                    Users
                  </SortButton>
                </th>
                <th scope="col" className="w-14 px-3 py-3 text-right text-sm font-medium text-neutral-600 dark:text-neutral-400">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {tenants.map((tenant, index) => {
                const perms = getPermissions(tenant.id);
                return (
                  <TenantListRow
                    key={tenant.id}
                    tenant={tenant}
                    index={index}
                    canEdit={perms.canEdit}
                    canDelete={perms.canDelete}
                    canRename={perms.canRename}
                    onSelect={() => onSelect(tenant)}
                    onViewItems={() => onViewItems(tenant)}
                    onEditProfile={() => onEditProfile(tenant)}
                    onViewStorefront={() => onViewStorefront(tenant)}
                    onStatusChange={onStatusChange}
                    onRename={onRename}
                    onDelete={() => onDelete(tenant)}
                  />
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {tenants.map((tenant, index) => {
        const perms = getPermissions(tenant.id);
        return (
          <TenantCardV2
            key={tenant.id}
            tenant={tenant}
            index={index}
            canEdit={perms.canEdit}
            canDelete={perms.canDelete}
            canRename={perms.canRename}
            onSelect={() => onSelect(tenant)}
            onViewItems={() => onViewItems(tenant)}
            onEditProfile={() => onEditProfile(tenant)}
            onViewStorefront={() => onViewStorefront(tenant)}
            onStatusChange={onStatusChange}
            onRename={onRename}
            onDelete={() => onDelete(tenant)}
          />
        );
      })}
    </div>
  );
}
