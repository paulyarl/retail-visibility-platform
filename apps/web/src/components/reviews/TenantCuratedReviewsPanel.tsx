'use client';

import { useCallback, useEffect, useState } from 'react';
import { Star, Quote, Trash2, Eye, EyeOff, RefreshCw } from 'lucide-react';
import tenantCuratedReviewsService, {
  TenantReviewCandidate,
  TenantCuratedReviewRow,
} from '@/services/TenantCuratedReviewsService';
import { reviewDateLabel } from '@/lib/review-date';

const PLATFORM_LABELS: Record<string, string> = {
  google: 'Google',
  yelp: 'Yelp',
  facebook: 'Facebook',
  nextdoor: 'Nextdoor',
  bbb: 'BBB',
  tripadvisor: 'Tripadvisor',
  trustpilot: 'Trustpilot',
};

function platformLabel(p: string): string {
  const k = (p || '').toLowerCase();
  return PLATFORM_LABELS[k] ?? (p ? p.charAt(0).toUpperCase() + p.slice(1) : 'Review');
}

function Stars({ rating }: { rating: number | null }) {
  if (rating === null) return null;
  return (
    <span className="flex">
      {[1, 2, 3, 4, 5].map((s) => (
        <Star
          key={s}
          className={`w-3.5 h-3.5 ${s <= rating ? 'text-yellow-400 fill-yellow-400' : 'text-gray-300 dark:text-gray-600'}`}
        />
      ))}
    </span>
  );
}

export default function TenantCuratedReviewsPanel({ tenantId }: { tenantId: string }) {
  const [reviews, setReviews] = useState<TenantCuratedReviewRow[]>([]);
  const [candidates, setCandidates] = useState<TenantReviewCandidate[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [candidatesOpen, setCandidatesOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const rows = await tenantCuratedReviewsService.listReviews(tenantId);
    setReviews(rows);
    setLoading(false);
  }, [tenantId]);

  useEffect(() => { load(); }, [load]);

  const loadCandidates = async () => {
    setCandidatesOpen(true);
    const data = await tenantCuratedReviewsService.getCandidates(tenantId);
    setCandidates(data?.candidates ?? []);
  };

  const toggle = (key: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  };

  const persist = async () => {
    const picks = candidates.filter((c) => selected.has(c.candidateKey));
    if (picks.length === 0) return;
    setBusy(true);
    const result = await tenantCuratedReviewsService.persistSelection(tenantId, picks);
    setBusy(false);
    if (result) {
      setNotice(`Added ${result.inserted} testimonial${result.inserted === 1 ? '' : 's'}${result.skipped ? ` (${result.skipped} already present)` : ''}.`);
      setSelected(new Set());
      await load();
      await loadCandidates();
    } else {
      setNotice('Failed to save testimonials. Please try again.');
    }
  };

  const toggleVisibility = async (r: TenantCuratedReviewRow) => {
    const ok = await tenantCuratedReviewsService.updateReview(tenantId, r.id, { showOnPublic: !r.showOnPublic });
    if (ok) setReviews((prev) => prev.map((x) => x.id === r.id ? { ...x, showOnPublic: !x.showOnPublic } : x));
  };

  const remove = async (r: TenantCuratedReviewRow) => {
    const ok = await tenantCuratedReviewsService.removeReview(tenantId, r.id);
    if (ok) setReviews((prev) => prev.filter((x) => x.id !== r.id));
  };

  return (
    <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-5 space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Quote className="w-5 h-5 text-blue-600" />
          <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Curated Testimonials</h2>
        </div>
        <button
          type="button"
          onClick={loadCandidates}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-700 rounded-md hover:bg-blue-50 dark:hover:bg-blue-900/30 transition-colors"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Add from public reviews
        </button>
      </div>
      <p className="text-sm text-gray-500 dark:text-gray-400">
        Pick verbatim reviews from your public profiles (Yelp, Facebook, Nextdoor, …) to display as
        testimonials on your storefront and directory pages.
      </p>

      {notice && (
        <p className="text-sm text-emerald-700 dark:text-emerald-400">{notice}</p>
      )}

      {/* Persisted testimonials */}
      {loading ? (
        <p className="text-sm text-gray-400">Loading…</p>
      ) : reviews.length === 0 ? (
        <p className="text-sm text-gray-400">No curated testimonials yet.</p>
      ) : (
        <div className="space-y-2">
          {reviews.map((r) => (
            <div
              key={r.id}
              className={`flex items-start justify-between gap-3 rounded-md border border-gray-200 dark:border-gray-600 p-3 ${r.showOnPublic ? '' : 'opacity-60'}`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-xs px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-700 border border-gray-200 dark:border-gray-600 text-gray-600 dark:text-gray-300">
                    {platformLabel(r.platform)}
                  </span>
                  <Stars rating={r.rating} />
                  <span className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">
                    {r.authorName || 'Customer review'}
                  </span>
                  {r.campaignId && (
                    <span className="text-[10px] uppercase tracking-wide text-gray-400">operator</span>
                  )}
                </div>
                <p className="text-sm text-gray-700 dark:text-gray-300 line-clamp-2">{r.reviewText}</p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => toggleVisibility(r)}
                  title={r.showOnPublic ? 'Hide from public pages' : 'Show on public pages'}
                  className="p-1.5 text-gray-500 hover:text-gray-700 dark:hover:text-gray-300"
                >
                  {r.showOnPublic ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                </button>
                {!r.campaignId && (
                  <button
                    type="button"
                    onClick={() => remove(r)}
                    title="Remove testimonial"
                    className="p-1.5 text-gray-500 hover:text-red-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Candidate picker */}
      {candidatesOpen && (
        <div className="border-t border-gray-200 dark:border-gray-600 pt-4 space-y-3">
          <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-200">Public review candidates</h3>
          {candidates.length === 0 ? (
            <p className="text-sm text-gray-400">
              No public reviews found yet. Candidates appear after your business listings gather
              public review data.
            </p>
          ) : (
            <>
              <div className="space-y-2 max-h-72 overflow-y-auto">
                {candidates.filter((c) => !c.alreadyPersisted).map((c) => (
                  <label
                    key={c.candidateKey}
                    className="flex items-start gap-3 rounded-md border border-gray-200 dark:border-gray-600 p-3 cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-700/40"
                  >
                    <input
                      type="checkbox"
                      checked={selected.has(c.candidateKey)}
                      onChange={() => toggle(c.candidateKey)}
                      className="mt-1"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-xs px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-700 border border-gray-200 dark:border-gray-600 text-gray-600 dark:text-gray-300">
                          {platformLabel(c.platform)}
                        </span>
                        <Stars rating={c.rating} />
                        <span className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">
                          {c.authorName || 'Customer review'}
                        </span>
                        {reviewDateLabel(c.reviewDate, c.reviewDateLabel) && (
                          <span className="text-xs text-gray-400">
                            {reviewDateLabel(c.reviewDate, c.reviewDateLabel)}
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-gray-700 dark:text-gray-300 line-clamp-2">{c.reviewText}</p>
                    </div>
                  </label>
                ))}
              </div>
              <button
                type="button"
                onClick={persist}
                disabled={selected.size === 0 || busy}
                className="px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-gray-300 dark:disabled:bg-gray-600 rounded-md transition-colors"
              >
                {busy ? 'Saving…' : `Add ${selected.size || ''} selected as testimonials`}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
