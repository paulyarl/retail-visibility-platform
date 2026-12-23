'use client';

import Link from 'next/link';
import {
  ArrowLeft,
  RefreshCw,
  Plus,
  Search,
  Building2,
  Network,
  Store,
  CheckCircle,
} from 'lucide-react';
import type {
  ChainFilterValue,
  StatusFilterValue,
} from './types';

const FOCUS_VISIBLE = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600';

interface StatChipProps {
  icon: React.ReactNode;
  value: number;
  label: string;
  accent?: boolean;
  loading: boolean;
  onClick: () => void;
}

function StatChip({ icon, value, label, accent, loading, onClick }: StatChipProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`${FOCUS_VISIBLE} flex min-h-10 items-center gap-2 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-700 transition-colors hover:border-blue-300 hover:bg-blue-50 active:bg-blue-100 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:border-blue-700 dark:hover:bg-neutral-800 dark:active:bg-neutral-700 ${
        accent ? 'text-emerald-700' : ''
      }`}
    >
      <span className={accent ? 'text-emerald-600' : 'text-neutral-500'}>{icon}</span>
      {loading ? (
        <span className="h-4 w-6 rounded bg-neutral-100 animate-pulse dark:bg-neutral-800 motion-reduce:animate-none" aria-hidden="true" />
      ) : (
        <span className="font-semibold tabular-nums text-neutral-900 dark:text-neutral-100">{value}</span>
      )}
      <span>{label}</span>
    </button>
  );
}

interface TenantsHeroProps {
  totalCount: number;
  chainCount: number;
  standaloneCount: number;
  activeCount: number;
  loading: boolean;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  onRefresh: () => void;
  onCreateClick: () => void;
  setChainFilter: (v: ChainFilterValue) => void;
  setStatusFilter: (v: StatusFilterValue) => void;
  resetFilters: () => void;
}

export function TenantsHero({
  totalCount,
  chainCount,
  standaloneCount,
  activeCount,
  loading,
  searchQuery,
  setSearchQuery,
  onRefresh,
  onCreateClick,
  setChainFilter,
  setStatusFilter,
  resetFilters,
}: TenantsHeroProps) {
  return (
    <section className="border-b border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6">
        {/* Title row */}
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-neutral-950 dark:text-neutral-50">Locations</h1>
            <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
              Manage your stores and business locations
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/dashboard"
              className={`${FOCUS_VISIBLE} inline-flex h-9 items-center gap-2 rounded-lg border border-neutral-300 bg-white px-3 text-sm font-medium text-neutral-700 transition-colors hover:bg-neutral-50 active:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800`}
            >
              <ArrowLeft className="w-4 h-4" /> Dashboard
            </Link>
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className={`${FOCUS_VISIBLE} inline-flex h-9 items-center gap-2 rounded-lg border border-neutral-300 bg-white px-3 text-sm font-medium text-neutral-700 transition-colors hover:bg-neutral-50 active:bg-neutral-100 disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800`}
            >
              <RefreshCw className="w-4 h-4" />{' '}
              {loading ? 'Loading…' : 'Refresh'}
            </button>
            <button
              type="button"
              onClick={onCreateClick}
              className={`${FOCUS_VISIBLE} inline-flex h-9 items-center gap-2 rounded-lg bg-blue-600 px-3 text-sm font-semibold text-white transition-colors hover:bg-blue-700 active:bg-blue-800`}
            >
              <Plus className="w-4 h-4" /> Add Location
            </button>
          </div>
        </div>

        {/* Search */}
        <div className="mt-5 flex flex-col gap-3 2xl:flex-row 2xl:items-center 2xl:justify-between">
          <div className="relative w-full max-w-xl">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
            <input
              type="text"
              placeholder="Search by name or ID..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className={`focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 h-10 w-full rounded-lg border border-neutral-300 bg-white pl-10 pr-4 text-sm text-neutral-900 placeholder:text-neutral-400 transition-colors hover:border-neutral-400 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100`}
            />
          </div>

          {/* Stat chips */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 2xl:flex 2xl:flex-wrap 2xl:items-center">
            <StatChip
              icon={<Building2 className="w-4 h-4" />}
              value={totalCount}
              label="total"
              loading={loading}
              onClick={resetFilters}
            />
            <StatChip
              icon={<Network className="w-4 h-4" />}
              value={chainCount}
              label="chain"
              loading={loading}
              onClick={() => setChainFilter('chain')}
            />
            <StatChip
              icon={<Store className="w-4 h-4" />}
              value={standaloneCount}
              label="standalone"
              loading={loading}
              onClick={() => setChainFilter('standalone')}
            />
            <StatChip
              icon={<CheckCircle className="w-4 h-4" />}
              value={activeCount}
              label="active"
              accent
              loading={loading}
              onClick={() => setStatusFilter('active')}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
