'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { RefreshCw, Check, X, AlertCircle, CheckCircle, Wrench, Edit3, Save, Star, ExternalLink, Sprout, Target, Trash2 } from 'lucide-react';
import marketingOpsService, {
  FilterFlag,
  FilterFlagStatus,
  FavoriteDetail,
  FavoriteEntityType,
  MktFavorite,
} from '@/services/MarketingOpsService';
import { useMktFavorites } from '@/hooks/useMktFavorites';

const STATUS_LABELS: Record<FilterFlagStatus, string> = {
  pending: 'Pending',
  fixed: 'Fixed',
  approved_as_is: 'Approved As-Is',
};

const STATUS_COLORS: Record<FilterFlagStatus, string> = {
  pending: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400',
  fixed: 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400',
  approved_as_is: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400',
};

type PageTab = 'favorites' | 'flags';

function favoriteOptionLabel(f: MktFavorite): string {
  const meta = f.meta;
  const bits = [
    f.label ?? f.entity_id,
    meta?.city ? [meta.city, meta.state].filter(Boolean).join(', ') : null,
    meta?.stage ?? meta?.status ?? null,
  ].filter(Boolean);
  return bits.join(' — ');
}

// ─── Favorites tab (migration 435) ──────────────────────────────────────
// Pick a starred seed or business campaign; the detail resolves the record
// and its seed ↔ campaign cross-links with Open actions.

function FavoritesPanel() {
  const { favorites, loaded, refresh, toggle, isFavorite, error: favError } = useMktFavorites();
  const [selectedKey, setSelectedKey] = useState('');
  const [detail, setDetail] = useState<FavoriteDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const seedFavorites = favorites.filter((f) => f.entity_type === 'seed');
  const campaignFavorites = favorites.filter((f) => f.entity_type === 'campaign');

  const loadDetail = useCallback(async (key: string) => {
    if (!key) {
      setDetail(null);
      return;
    }
    const [entityType, entityId] = key.split(':') as [FavoriteEntityType, string];
    setDetailLoading(true);
    setError(null);
    try {
      setDetail(await marketingOpsService.getFavorite(entityType, entityId));
    } catch (err: any) {
      setDetail(null);
      setError(err.message || 'Failed to load favorite');
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const handleSelect = (key: string) => {
    setSelectedKey(key);
    loadDetail(key);
  };

  const handleUnfavorite = async () => {
    if (!detail) return;
    await toggle(detail.entity.kind, detail.entity.id);
    setDetail(null);
    setSelectedKey('');
  };

  const entity = detail?.entity;
  const related = detail?.related;

  return (
    <div>
      <div className="flex items-center gap-3 mb-6">
        <select
          value={selectedKey}
          onChange={(e) => handleSelect(e.target.value)}
          className="min-w-[20rem] px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white dark:bg-neutral-800 dark:border-neutral-700 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="">
            {favorites.length === 0 ? 'No favorites yet' : 'Select a favorite…'}
          </option>
          {seedFavorites.length > 0 && (
            <optgroup label="Seeds">
              {seedFavorites.map((f) => (
                <option key={f.id} value={`${f.entity_type}:${f.entity_id}`}>
                  {favoriteOptionLabel(f)}{f.missing ? ' (deleted)' : ''}
                </option>
              ))}
            </optgroup>
          )}
          {campaignFavorites.length > 0 && (
            <optgroup label="Campaigns">
              {campaignFavorites.map((f) => (
                <option key={f.id} value={`${f.entity_type}:${f.entity_id}`}>
                  {favoriteOptionLabel(f)}{f.missing ? ' (deleted)' : ''}
                </option>
              ))}
            </optgroup>
          )}
        </select>
        <button
          onClick={refresh}
          className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 dark:bg-neutral-800 dark:text-gray-200 dark:border-neutral-700 dark:hover:bg-neutral-700"
        >
          <RefreshCw className={`w-4 h-4 ${!loaded ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {(error || favError) && (
        <div className="mb-6 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 p-4">
          <p className="text-sm text-red-700 dark:text-red-400">{error || favError}</p>
        </div>
      )}

      {!loaded ? (
        <div className="flex items-center justify-center py-20">
          <RefreshCw className="w-8 h-8 animate-spin text-gray-500" />
        </div>
      ) : favorites.length === 0 ? (
        <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-12 text-center">
          <Star className="w-12 h-12 text-gray-300 dark:text-neutral-600 mx-auto mb-3" />
          <p className="text-gray-500 dark:text-gray-500">
            No favorites yet. Star a seed or a business campaign — from the
            campaign list, a seed or campaign detail page, or the prospect
            queue — and it appears here.
          </p>
        </div>
      ) : !selectedKey ? (
        <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-12 text-center">
          <Star className="w-12 h-12 text-gray-300 dark:text-neutral-600 mx-auto mb-3" />
          <p className="text-gray-500 dark:text-gray-500">
            {favorites.length} favorite{favorites.length !== 1 ? 's' : ''} on the shared list — pick one above to load it.
          </p>
        </div>
      ) : detailLoading ? (
        <div className="flex items-center justify-center py-20">
          <RefreshCw className="w-8 h-8 animate-spin text-gray-500" />
        </div>
      ) : entity ? (
        <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-5">
          <div className="flex items-start justify-between gap-4 mb-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                {entity.kind === 'seed' ? (
                  <Sprout className="w-4 h-4 text-green-600 flex-shrink-0" />
                ) : (
                  <Target className="w-4 h-4 text-blue-600 flex-shrink-0" />
                )}
                <p className="text-base font-semibold text-gray-900 dark:text-white break-words">
                  {entity.label}
                </p>
                <span className="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium bg-gray-100 text-gray-700 dark:bg-neutral-700 dark:text-gray-300 uppercase">
                  {entity.kind}
                </span>
                {entity.kind === 'campaign' && entity.stage && (
                  <span className="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400">
                    {entity.stage.replace(/_/g, ' ')}
                  </span>
                )}
                {entity.kind === 'seed' && entity.status && (
                  <span className="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400">
                    {entity.status}
                  </span>
                )}
              </div>
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-500">
                {[
                  entity.business_name && entity.business_name !== entity.label ? entity.business_name : null,
                  entity.category,
                  [entity.city, entity.state].filter(Boolean).join(', ') || null,
                  entity.display_id,
                ].filter(Boolean).join(' · ')}
              </p>
            </div>
            <button
              onClick={handleUnfavorite}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 dark:bg-neutral-800 dark:text-red-400 dark:border-red-800 dark:hover:bg-red-900/20"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Unfavorite
            </button>
          </div>

          {/* Open actions — the favorited entity itself plus everything it
              links to (seed ↔ campaign). */}
          <div className="flex flex-wrap items-center gap-2 mt-4">
            {entity.kind === 'seed' && (
              <Link
                href={`/settings/admin/directory/presence-seeds/${entity.id}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-green-600 rounded-lg hover:bg-green-700"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open Seed
              </Link>
            )}
            {entity.kind === 'campaign' && (
              <Link
                href={`/settings/admin/marketing-ops/campaigns/${entity.id}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open Campaign
              </Link>
            )}
            {related?.campaigns.map((c) => (
              <Link
                key={c.id}
                href={`/settings/admin/marketing-ops/campaigns/${c.id}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 dark:bg-blue-900/20 dark:text-blue-300 dark:border-blue-800 dark:hover:bg-blue-900/40"
                title={`${c.stage}${c.display_id ? ` · ${c.display_id}` : ''}`}
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Campaign: {c.title || c.business_name || c.display_id || c.id.slice(0, 10)}
              </Link>
            ))}
            {related?.seeds.map((s) => (
              <Link
                key={s.id}
                href={`/settings/admin/directory/presence-seeds/${s.id}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-green-700 bg-green-50 border border-green-200 rounded-lg hover:bg-green-100 dark:bg-green-900/20 dark:text-green-300 dark:border-green-800 dark:hover:bg-green-900/40"
                title={`${s.status} · ${s.category} · ${s.city}, ${s.state}`}
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Seed: {s.business_name || s.id}
              </Link>
            ))}
          </div>

          {isFavorite(entity.kind, entity.id) && (
            <p className="mt-3 text-xs text-gray-400 dark:text-gray-500">
              Favorited {detail?.favorite?.created_at ? new Date(detail.favorite.created_at).toLocaleDateString() : ''}
              {detail?.favorite?.created_by ? ` by ${detail.favorite.created_by}` : ''}
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}

// ─── Page ───────────────────────────────────────────────────────────────

export default function FilterReviewClient() {
  const [tab, setTab] = useState<PageTab>('favorites');

  const [flags, setFlags] = useState<FilterFlag[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<FilterFlagStatus | ''>('pending');
  const [updating, setUpdating] = useState<string | null>(null);
  const [batchProcessing, setBatchProcessing] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');

  const fetchFlags = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await marketingOpsService.listFilterFlags({
        status: statusFilter || undefined,
      });
      setFlags(data);
    } catch (err: any) {
      setError(err.message || 'Failed to load filter flags');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    if (tab === 'flags') fetchFlags();
  }, [tab, fetchFlags]);

  const handleUpdate = async (id: string, status: FilterFlagStatus, override?: string) => {
    setUpdating(id);
    try {
      await marketingOpsService.updateFilterFlag(id, { status, human_override: override });
      await fetchFlags();
    } catch (err: any) {
      setError(err.message || 'Failed to update flag');
    } finally {
      setUpdating(null);
    }
  };

  const handleBatchAction = async (status: FilterFlagStatus) => {
    const pendingFlags = flags.filter((f) => f.status === 'pending');
    if (pendingFlags.length === 0) return;
    setBatchProcessing(true);
    setError(null);
    try {
      await Promise.all(
        pendingFlags.map((f) =>
          marketingOpsService.updateFilterFlag(f.id, { status })
        )
      );
      await fetchFlags();
    } catch (err: any) {
      setError(err.message || 'Failed to batch update flags');
    } finally {
      setBatchProcessing(false);
    }
  };

  const handleStartEdit = (flag: FilterFlag) => {
    setEditingId(flag.id);
    setEditValue(flag.human_override || flag.suggested_fix || '');
  };

  const handleSaveEdit = async (id: string) => {
    setUpdating(id);
    try {
      await marketingOpsService.updateFilterFlag(id, {
        status: 'fixed',
        human_override: editValue,
      });
      setEditingId(null);
      await fetchFlags();
    } catch (err: any) {
      setError(err.message || 'Failed to save override');
    } finally {
      setUpdating(null);
    }
  };

  const pendingCount = flags.filter((f) => f.status === 'pending').length;
  const fixedCount = flags.filter((f) => f.status === 'fixed').length;
  const approvedCount = flags.filter((f) => f.status === 'approved_as_is').length;
  const passRate = flags.length > 0
    ? ((fixedCount + approvedCount) / flags.length) * 100
    : 0;

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-neutral-900">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
              {tab === 'favorites' ? 'Favorites' : 'Filter Review'}
            </h1>
            <p className="text-sm text-gray-500 dark:text-gray-500 mt-1">
              {tab === 'favorites'
                ? 'Shared shortlist of starred seeds and business campaigns.'
                : `${pendingCount} pending review${pendingCount !== 1 ? 's' : ''} · ${flags.length} total · ${passRate.toFixed(0)}% pass rate`}
            </p>
          </div>
          {tab === 'flags' && (
            <button
              onClick={fetchFlags}
              disabled={loading}
              className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 dark:bg-neutral-800 dark:text-gray-200 dark:border-neutral-700 dark:hover:bg-neutral-700"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          )}
        </div>

        {/* Tabs — Favorites is the day-to-day surface; Flag Review keeps the
            original prompt-filter triage. */}
        <div className="flex items-center gap-2 mb-6">
          {([
            { key: 'favorites', label: 'Favorites' },
            { key: 'flags', label: 'Flag Review' },
          ] as Array<{ key: PageTab; label: string }>).map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`rounded-full px-4 py-1.5 text-sm font-medium ${
                tab === t.key
                  ? 'bg-blue-600 text-white'
                  : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50 dark:bg-neutral-800 dark:text-gray-300 dark:border-neutral-700 dark:hover:bg-neutral-700'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'favorites' ? (
          <FavoritesPanel />
        ) : (
          <>
        {/* Batch Actions */}
        {pendingCount > 0 && (
          <div className="flex items-center gap-3 mb-6 p-4 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-xl">
            <span className="text-sm font-medium text-amber-800 dark:text-amber-400">
              {pendingCount} pending flag{pendingCount !== 1 ? 's' : ''} awaiting review
            </span>
            <div className="flex-1" />
            <button
              onClick={() => handleBatchAction('fixed')}
              disabled={batchProcessing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-green-600 rounded-lg hover:bg-green-700 disabled:opacity-50"
            >
              <Wrench className="w-3.5 h-3.5" />
              Fix All
            </button>
            <button
              onClick={() => handleBatchAction('approved_as_is')}
              disabled={batchProcessing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50"
            >
              <CheckCircle className="w-3.5 h-3.5" />
              Approve All
            </button>
          </div>
        )}

        <div className="flex items-center gap-3 mb-6">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as FilterFlagStatus | '')}
            className="px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white dark:bg-neutral-800 dark:border-neutral-700 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">All Statuses</option>
            <option value="pending">Pending</option>
            <option value="fixed">Fixed</option>
            <option value="approved_as_is">Approved As-Is</option>
          </select>
        </div>

        {error && (
          <div className="mb-6 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 p-4">
            <p className="text-sm text-red-700 dark:text-red-400">{error}</p>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <RefreshCw className="w-8 h-8 animate-spin text-gray-500" />
          </div>
        ) : flags.length === 0 ? (
          <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-12 text-center">
            <AlertCircle className="w-12 h-12 text-gray-300 dark:text-neutral-600 mx-auto mb-3" />
            <p className="text-gray-500 dark:text-gray-500">No filter flags to review.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {flags.map((flag) => (
              <div key={flag.id} className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-5">
                <div className="flex items-start justify-between mb-3">
                  <div>
                    <p className="text-sm font-medium text-gray-900 dark:text-white">
                      Execution: {flag.execution_id.slice(0, 12)}...
                    </p>
                    {flag.response_number != null && (
                      <p className="text-xs text-gray-500 dark:text-gray-500 mt-0.5">Response #{flag.response_number}</p>
                    )}
                  </div>
                  <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_COLORS[flag.status]}`}>
                    {STATUS_LABELS[flag.status]}
                  </span>
                </div>

                {flag.failed_checks && (
                  <div className="mb-3">
                    <p className="text-xs font-medium text-gray-500 dark:text-gray-500 mb-1">Failed Checks</p>
                    <pre className="text-xs text-gray-600 dark:text-gray-500 font-mono bg-gray-50 dark:bg-neutral-900/50 rounded p-2">
                      {typeof flag.failed_checks === 'string'
                        ? flag.failed_checks
                        : JSON.stringify(flag.failed_checks, null, 2)}
                    </pre>
                  </div>
                )}

                {flag.suggested_fix && (
                  <div className="mb-3">
                    <p className="text-xs font-medium text-gray-500 dark:text-gray-500 mb-1">Suggested Fix</p>
                    <p className="text-sm text-gray-600 dark:text-gray-300">{flag.suggested_fix}</p>
                  </div>
                )}

                {flag.human_override && (
                  <div className="mb-3">
                    <p className="text-xs font-medium text-gray-500 dark:text-gray-500 mb-1">Human Override</p>
                    <p className="text-sm text-gray-600 dark:text-gray-300">{flag.human_override}</p>
                  </div>
                )}

                {flag.status === 'pending' && (
                  <div className="mt-3">
                    {editingId === flag.id ? (
                      <div className="space-y-2">
                        <textarea
                          value={editValue}
                          onChange={(e) => setEditValue(e.target.value)}
                          rows={3}
                          className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white dark:bg-neutral-900 dark:border-neutral-700 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                          placeholder="Enter corrected output..."
                        />
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => handleSaveEdit(flag.id)}
                            disabled={updating === flag.id}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-green-600 rounded-lg hover:bg-green-700 disabled:opacity-50"
                          >
                            <Save className="w-3.5 h-3.5" />
                            Save & Mark Fixed
                          </button>
                          <button
                            onClick={() => setEditingId(null)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 dark:bg-neutral-800 dark:text-gray-200 dark:border-neutral-700"
                          >
                            <X className="w-3.5 h-3.5" />
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => handleUpdate(flag.id, 'fixed')}
                          disabled={updating === flag.id}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-green-600 rounded-lg hover:bg-green-700 disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Mark Fixed
                        </button>
                        <button
                          onClick={() => handleUpdate(flag.id, 'approved_as_is')}
                          disabled={updating === flag.id}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50"
                        >
                          <CheckCircle className="w-3.5 h-3.5" />
                          Approve As-Is
                        </button>
                        <button
                          onClick={() => handleStartEdit(flag)}
                          disabled={updating === flag.id}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 dark:bg-neutral-800 dark:text-gray-200 dark:border-neutral-700"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Edit Override
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
          </>
        )}
      </div>
    </div>
  );
}
