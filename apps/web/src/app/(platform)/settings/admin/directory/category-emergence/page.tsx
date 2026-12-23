'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import PageHeader from '@/components/PageHeader';
import { adminAnalyticsService, CategoryEmergenceRow } from '@/services/AdminAnalyticsService';
import { clientLogger } from '@/lib/client-logger';
import { BarChart3, RotateCcw } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default function CategoryEmergencePage() {
  const [rows, setRows] = useState<CategoryEmergenceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilters] = useState({
    state: '',
    city: '',
    category: '',
    minCount: '',
    kind: '' as '' | 'primary' | 'secondary',
  });
  const [optionRows, setOptionRows] = useState<CategoryEmergenceRow[]>([]);

  const fetchOptions = useCallback(async () => {
    try {
      const data = await adminAnalyticsService.getCategoryEmergence();
      setOptionRows(data || []);
    } catch (err) {
      clientLogger.error('Failed to load category emergence filter options:', { detail: err });
    }
  }, []);

  const stateOptions = useMemo(
    () => [...new Set(optionRows.map((r) => r.state))].sort(),
    [optionRows]
  );
  const cityOptions = useMemo(() => {
    const rows = filters.state
      ? optionRows.filter((r) => r.state.toLowerCase() === filters.state.toLowerCase())
      : optionRows;
    return [...new Set(rows.map((r) => r.city))].sort();
  }, [optionRows, filters.state]);
  const categoryOptions = useMemo(
    () => [...new Set(optionRows.map((r) => r.category))].sort(),
    [optionRows]
  );

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await adminAnalyticsService.getCategoryEmergence({
        state: filters.state || undefined,
        city: filters.city || undefined,
        category: filters.category || undefined,
        minCount: filters.minCount ? Number(filters.minCount) : undefined,
        kind: filters.kind || undefined,
      });
      setRows(data || []);
    } catch (err) {
      clientLogger.error('Failed to load category emergence:', { detail: err });
      setError(err instanceof Error ? err.message : 'Failed to load category emergence');
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    fetchOptions();
  }, [fetchOptions]);

  const updateFilter = (key: keyof typeof filters, value: string) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
  };

  const updateState = (value: string) => {
    setFilters((prev) => {
      const validCities = new Set(
        (value
          ? optionRows.filter((r) => r.state.toLowerCase() === value.toLowerCase())
          : optionRows
        ).map((r) => r.city)
      );
      return { ...prev, state: value, city: validCities.has(prev.city) ? prev.city : '' };
    });
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <PageHeader
        title="Category Emergence"
        description="See how many published listings and businesses in the campaign pipeline fall into each category, per served location — listings are shelves already populated, businesses are pipeline demand."
        icon={<BarChart3 className="w-6 h-6 text-blue-600" />}
        backLink={{ href: '/settings/admin/directory', label: 'Back to Directory' }}
        actions={
          <button
            onClick={() => {
              fetchData();
              fetchOptions();
            }}
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50"
          >
            <RotateCcw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        }
      />

      <div className="mb-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <select
          value={filters.state}
          onChange={(e) => updateState(e.target.value)}
          className="px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm dark:bg-gray-800 dark:text-white"
        >
          <option value="">All states</option>
          {stateOptions.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select
          value={filters.city}
          onChange={(e) => updateFilter('city', e.target.value)}
          className="px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm dark:bg-gray-800 dark:text-white"
        >
          <option value="">All cities</option>
          {cityOptions.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          value={filters.category}
          onChange={(e) => updateFilter('category', e.target.value)}
          className="px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm dark:bg-gray-800 dark:text-white"
        >
          <option value="">All categories</option>
          {categoryOptions.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <input
          type="number"
          min={1}
          placeholder="Min count"
          value={filters.minCount}
          onChange={(e) => updateFilter('minCount', e.target.value)}
          className="px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm dark:bg-gray-800 dark:text-white"
        />
        <select
          value={filters.kind}
          onChange={(e) => updateFilter('kind', e.target.value as '' | 'primary' | 'secondary')}
          className="px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm dark:bg-gray-800 dark:text-white"
        >
          <option value="">All kinds</option>
          <option value="primary">Primary</option>
          <option value="secondary">Secondary</option>
        </select>
      </div>

      {error && (
        <div className="mb-6 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg p-4">
          <p className="text-red-800 dark:text-red-200">{error}</p>
        </div>
      )}

      {loading ? (
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow p-12">
          <div className="animate-pulse space-y-4">
            {[...Array(8)].map((_, i) => (
              <div key={i} className="h-12 bg-gray-200 dark:bg-gray-700 rounded" />
            ))}
          </div>
        </div>
      ) : (
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow border border-gray-200 dark:border-gray-700 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
              <thead className="bg-gray-50 dark:bg-gray-900/50">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                    Location
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                    Category
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                    Kind
                  </th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                    Listings
                  </th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                    Businesses
                  </th>
                </tr>
              </thead>
              <tbody className="bg-white dark:bg-gray-800 divide-y divide-gray-200 dark:divide-gray-700">
                {rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-6 py-12 text-center text-sm text-gray-500 dark:text-gray-400"
                    >
                      No category emergence data matches the current filters.
                    </td>
                  </tr>
                ) : (
                  rows.map((row, index) => (
                    <tr
                      key={`${row.state}-${row.city}-${row.category}-${row.kind}-${index}`}
                      className="hover:bg-gray-50 dark:hover:bg-gray-700/50"
                    >
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900 dark:text-white">
                        {row.city}, {row.state}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900 dark:text-white">
                        {row.category}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                            row.kind === 'primary'
                              ? 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300'
                              : 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300'
                          }`}
                        >
                          {row.kind}
                        </span>
                      </td>
                      <td className={`px-6 py-4 whitespace-nowrap text-sm text-right font-semibold ${
                        row.listingCount > 0
                          ? 'text-gray-900 dark:text-white'
                          : 'text-gray-400 dark:text-gray-500'
                      }`}>
                        {row.listingCount}
                      </td>
                      <td className={`px-6 py-4 whitespace-nowrap text-sm text-right font-semibold ${
                        row.businessCount > 0
                          ? 'text-violet-700 dark:text-violet-300'
                          : 'text-gray-400 dark:text-gray-500'
                      }`}>
                        {row.businessCount}
                        {row.businessCount > 0 && row.listingCount === 0 && (
                          <span className="ml-1.5 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-300" title="Businesses in the pipeline carry this category but no published listing sits on it yet">
                            pipeline only
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
