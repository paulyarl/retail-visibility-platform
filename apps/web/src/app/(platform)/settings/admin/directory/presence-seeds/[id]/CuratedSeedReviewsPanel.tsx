'use client';

import { useCallback, useEffect, useState } from 'react';
import { Star, RefreshCw, Trash2 } from 'lucide-react';
import directoryPresenceAdminService from '@/services/DirectoryPresenceAdminService';

const PLATFORM_LABELS: Record<string, string> = {
  google: 'Google',
  yelp: 'Yelp',
  facebook: 'Facebook',
  nextdoor: 'Nextdoor',
  bbb: 'BBB',
  tripadvisor: 'Tripadvisor',
  trustpilot: 'Trustpilot',
};

function platformLabel(platform: string): string {
  const key = (platform || '').toLowerCase();
  return PLATFORM_LABELS[key] ?? (platform ? platform.charAt(0).toUpperCase() + platform.slice(1) : 'Review');
}

/**
 * Compact seed-side view of projected curated reviews — the campaign's
 * CuratePublicReviewsPanel writes these; here the operator can toggle
 * public visibility, adjust surfaces, and remove projections.
 * Spec: docs/LocalBiz/CURATED_PUBLIC_REVIEWS_PROJECTION_SPEC.md
 */
export default function CuratedSeedReviewsPanel({ seedId }: { seedId: string }) {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rowBusy, setRowBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setRows(await directoryPresenceAdminService.listCuratedReviewsForSeed(seedId));
      setError(null);
    } catch (e: any) {
      setError(e.message || 'Failed to load curated reviews');
    } finally {
      setLoading(false);
    }
  }, [seedId]);

  useEffect(() => { load(); }, [load]);

  const togglePublic = async (row: any) => {
    setRowBusy(row.id);
    setError(null);
    try {
      await directoryPresenceAdminService.updateCuratedReview(row.id, { showOnPublic: !row.showOnPublic });
      setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, showOnPublic: !r.showOnPublic } : r)));
    } catch (e: any) {
      setError(e.message || 'Failed to update review');
    } finally {
      setRowBusy(null);
    }
  };

  const remove = async (row: any) => {
    setRowBusy(row.id);
    setError(null);
    try {
      await directoryPresenceAdminService.deleteCuratedReview(row.id);
      setRows((prev) => prev.filter((r) => r.id !== row.id));
    } catch (e: any) {
      setError(e.message || 'Failed to delete review');
    } finally {
      setRowBusy(null);
    }
  };

  return (
    <section className="rounded-xl border border-gray-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 p-4">
      <div className="flex items-center justify-between mb-3">
        <div>
          <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300">
            Curated Public Reviews <span className="font-normal text-gray-400">({rows.length})</span>
          </h3>
          <p className="text-[11px] text-gray-500 dark:text-gray-400">
            Verbatim third-party reviews projected from a linked campaign. Curation happens on the campaign's
            Curate Public Reviews panel.
          </p>
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="inline-flex items-center gap-1 text-xs text-gray-500 hover:text-gray-700 dark:text-gray-400 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="mb-3 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-900/20 dark:text-red-300">
          {error}
        </div>
      )}

      {rows.length === 0 ? (
        <p className="text-xs text-gray-400 dark:text-gray-500">
          {loading ? 'Loading…' : 'No projected reviews — curate from a linked campaign.'}
        </p>
      ) : (
        <div className="space-y-2">
          {rows.map((row) => (
            <div
              key={row.id}
              className={`flex items-start gap-3 rounded-lg border p-3 ${row.showOnPublic ? 'border-gray-200 dark:border-neutral-700' : 'border-dashed border-gray-300 dark:border-neutral-600 opacity-60'}`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 mb-1">
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-gray-100 dark:bg-neutral-700 text-gray-600 dark:text-gray-300">
                    {platformLabel(row.platform)}
                  </span>
                  {row.rating !== null && row.rating !== undefined && (
                    <span className="inline-flex">
                      {[1, 2, 3, 4, 5].map((s) => (
                        <Star
                          key={s}
                          className={`w-3 h-3 ${s <= Math.round(row.rating) ? 'text-yellow-400 fill-yellow-400' : 'text-gray-300 dark:text-gray-600'}`}
                        />
                      ))}
                    </span>
                  )}
                  {row.authorName && <span className="text-xs text-gray-500">{row.authorName}</span>}
                  {!row.showOnPublic && (
                    <span className="text-[10px] text-amber-600 dark:text-amber-400">hidden</span>
                  )}
                </div>
                <p className="text-xs text-gray-700 dark:text-gray-300 line-clamp-2">{row.reviewText}</p>
                <div className="mt-1 flex items-center gap-2 text-[10px] text-gray-400">
                  <span>{(row.surfaces ?? []).join(' · ')}</span>
                  {row.campaignId && <span>campaign {row.campaignId}</span>}
                  {row.sourceUrl && (
                    <a href={row.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-blue-500 hover:underline">source</a>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  onClick={() => togglePublic(row)}
                  disabled={rowBusy === row.id}
                  className="px-2 py-1 text-[11px] rounded border border-gray-300 dark:border-neutral-600 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-neutral-700 disabled:opacity-50"
                >
                  {row.showOnPublic ? 'Hide' : 'Show'}
                </button>
                <button
                  onClick={() => remove(row)}
                  disabled={rowBusy === row.id}
                  className="p-1 text-gray-400 hover:text-red-600 disabled:opacity-50"
                  title="Remove projection"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
