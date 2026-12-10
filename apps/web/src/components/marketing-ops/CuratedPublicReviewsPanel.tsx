'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Star, RefreshCw, ExternalLink, Trash2, Sparkles } from 'lucide-react';
import marketingOpsService, {
  ReviewCandidate,
  CuratedReviewRow,
} from '@/services/MarketingOpsService';
import directoryPresenceAdminService from '@/services/DirectoryPresenceAdminService';
import ExternalPromptLane from '@/components/deliverable/ExternalPromptLane';

const PLATFORM_LABELS: Record<string, string> = {
  google: 'Google',
  yelp: 'Yelp',
  facebook: 'Facebook',
  nextdoor: 'Nextdoor',
  bbb: 'BBB',
  tripadvisor: 'Tripadvisor',
  trustpilot: 'Trustpilot',
};

const SURFACE_OPTIONS = [
  { value: 'place', label: 'Place page' },
  { value: 'directory', label: 'Directory' },
  { value: 'storefront', label: 'Storefront' },
] as const;

function platformLabel(platform: string): string {
  const key = (platform || '').toLowerCase();
  return PLATFORM_LABELS[key] ?? (platform ? platform.charAt(0).toUpperCase() + platform.slice(1) : 'Review');
}

function Stars({ rating }: { rating: number | null }) {
  if (rating === null) return null;
  return (
    <span className="inline-flex">
      {[1, 2, 3, 4, 5].map((s) => (
        <Star
          key={s}
          className={`w-3 h-3 ${s <= Math.round(rating) ? 'text-yellow-400 fill-yellow-400' : 'text-gray-300 dark:text-gray-600'}`}
        />
      ))}
    </span>
  );
}

interface CuratedPublicReviewsPanelProps {
  campaignId: string;
  onNotice?: (text: string, tone: 'ok' | 'err' | 'warn') => void;
}

export default function CuratedPublicReviewsPanel({ campaignId, onNotice }: CuratedPublicReviewsPanelProps) {
  const [candidates, setCandidates] = useState<ReviewCandidate[]>([]);
  const [persisted, setPersisted] = useState<CuratedReviewRow[]>([]);
  const [linkedSeed, setLinkedSeed] = useState<{
    seedId: string; tenantId: string; slug: string | null; publicUrl: string | null;
    status: string; isPublished: boolean;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; tone: 'ok' | 'err' | 'warn' } | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [surfaces, setSurfaces] = useState<Set<string>>(new Set(['place', 'directory', 'storefront']));
  const [busy, setBusy] = useState<'persist' | 'ai' | 'row' | null>(null);
  const [rowBusy, setRowBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const [cand, rows] = await Promise.all([
        marketingOpsService.listReviewCandidates(campaignId),
        marketingOpsService.listCuratedReviews(campaignId),
      ]);
      setCandidates(cand?.candidates ?? []);
      setLinkedSeed(cand?.linkedSeed ?? null);
      setPersisted(rows);
      setError(null);
    } catch (e: any) {
      setError(e.message || 'Failed to load curated reviews');
    } finally {
      setLoading(false);
    }
  }, [campaignId]);

  useEffect(() => { load(); }, [load]);

  const unhandledCandidates = useMemo(
    () => candidates.filter((c) => !c.alreadyPersisted),
    [candidates],
  );

  const notify = (text: string, tone: 'ok' | 'err' | 'warn') => {
    setNotice({ text, tone });
    onNotice?.(text, tone);
  };

  const toggleCandidate = (key: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  };

  const toggleSurface = (s: string) => {
    setSurfaces((prev) => {
      const next = new Set(prev);
      if (next.has(s)) next.delete(s); else next.add(s);
      return next;
    });
  };

  const handlePersist = async () => {
    if (selected.size === 0 || surfaces.size === 0) return;
    setBusy('persist');
    setError(null);
    try {
      const chosen = unhandledCandidates.filter((c) => selected.has(c.candidateKey));
      const result = await marketingOpsService.persistCuratedReviews(campaignId, {
        seedId: linkedSeed?.seedId,
        surfaces: Array.from(surfaces) as Array<'place' | 'directory' | 'storefront'>,
        reviews: chosen.map((c, i) => ({
          platform: c.platform,
          authorName: c.authorName,
          rating: c.rating,
          reviewText: c.reviewText,
          reviewDate: c.reviewDate,
          ownerResponse: c.ownerResponse,
          sourceKind: c.sourceKind,
          sourceUrl: c.sourceUrl,
          sourceExecutionId: c.sourceExecutionId,
          sourceAuditId: c.sourceAuditId,
          accessedAt: c.accessedAt,
          displayOrder: persisted.length + i,
        })),
      });
      notify(`Projected ${result.inserted} review(s)${result.skipped ? ` (${result.skipped} duplicates skipped)` : ''}.`, 'ok');
      setSelected(new Set());
      await load();
    } catch (e: any) {
      setError(e.message || 'Failed to persist curated reviews');
    } finally {
      setBusy(null);
    }
  };

  // Internal AI lane — executeSingle → post-run hook validates + persists.
  const handleAiRun = async () => {
    setBusy('ai');
    setError(null);
    try {
      const rendered = await marketingOpsService.renderCuratedSelectionPrompt(campaignId);
      await marketingOpsService.createExecution({
        campaign_id: campaignId,
        template_id: rendered.template_id,
        variables_used: { candidate_reviews: rendered.candidate_reviews },
      });
      notify('AI selection completed — persisted reviews updated.', 'ok');
      await load();
    } catch (e: any) {
      setError(e.message || 'AI selection run failed');
    } finally {
      setBusy(null);
    }
  };

  const handleTogglePublic = async (row: CuratedReviewRow) => {
    setRowBusy(row.id);
    setError(null);
    try {
      await directoryPresenceAdminService.updateCuratedReview(row.id, { showOnPublic: !row.showOnPublic });
      setPersisted((prev) => prev.map((r) => (r.id === row.id ? { ...r, showOnPublic: !r.showOnPublic } : r)));
    } catch (e: any) {
      setError(e.message || 'Failed to update review');
    } finally {
      setRowBusy(null);
    }
  };

  const handleDelete = async (row: CuratedReviewRow) => {
    setRowBusy(row.id);
    setError(null);
    try {
      await directoryPresenceAdminService.deleteCuratedReview(row.id);
      setPersisted((prev) => prev.filter((r) => r.id !== row.id));
      await load();
    } catch (e: any) {
      setError(e.message || 'Failed to delete review');
    } finally {
      setRowBusy(null);
    }
  };

  return (
    <div className="rounded-xl border border-gray-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 p-4">
      <div className="flex items-center justify-between mb-3">
        <div>
          <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300">Curate Public Reviews</h3>
          <p className="text-[11px] text-gray-500 dark:text-gray-400">
            Select verbatim third-party reviews to project onto the public place, directory, and storefront pages.
          </p>
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="inline-flex items-center gap-1 text-xs text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {linkedSeed ? (
        <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
          <span className={`px-2 py-0.5 rounded-full ${linkedSeed.isPublished ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300' : 'bg-gray-100 text-gray-600 dark:bg-neutral-700 dark:text-gray-300'}`}>
            {linkedSeed.isPublished ? 'Published seed' : `Linked seed (${linkedSeed.status})`}
          </span>
          {linkedSeed.publicUrl && (
            <a
              href={linkedSeed.publicUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline"
            >
              View public page <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      ) : (
        <p className="mb-3 text-xs text-amber-600 dark:text-amber-400">
          No linked directory seed — projection persists rows but they have no public surface until the campaign links a seed.
        </p>
      )}

      {error && (
        <div className="mb-3 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-900/20 dark:text-red-300">
          {error}
        </div>
      )}
      {notice && (
        <div className={`mb-3 rounded-md px-3 py-2 text-xs ${
          notice.tone === 'ok'
            ? 'bg-green-50 text-green-700 dark:bg-green-900/20 dark:text-green-300'
            : notice.tone === 'warn'
              ? 'bg-amber-50 text-amber-700 dark:bg-amber-900/20 dark:text-amber-300'
              : 'bg-red-50 text-red-700 dark:bg-red-900/20 dark:text-red-300'
        }`}>
          {notice.text}
        </div>
      )}

      {/* Persisted projections */}
      <div className="mb-4">
        <p className="text-[11px] font-medium text-gray-500 dark:text-gray-400 mb-1.5">
          Projected reviews ({persisted.length})
        </p>
        {persisted.length === 0 ? (
          <p className="text-xs text-gray-400 dark:text-gray-500">None yet — select candidates below or run the AI selection.</p>
        ) : (
          <div className="space-y-2">
            {persisted.map((row) => (
              <div
                key={row.id}
                className={`flex items-start gap-3 rounded-lg border p-3 ${row.showOnPublic ? 'border-gray-200 dark:border-neutral-700' : 'border-dashed border-gray-300 dark:border-neutral-600 opacity-60'}`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-gray-100 dark:bg-neutral-700 text-gray-600 dark:text-gray-300">
                      {platformLabel(row.platform)}
                    </span>
                    <Stars rating={row.rating} />
                    {row.authorName && (
                      <span className="text-xs text-gray-500 dark:text-gray-400">{row.authorName}</span>
                    )}
                    {!row.showOnPublic && (
                      <span className="text-[10px] text-amber-600 dark:text-amber-400">hidden</span>
                    )}
                  </div>
                  <p className="text-xs text-gray-700 dark:text-gray-300 line-clamp-2">{row.reviewText}</p>
                  <div className="mt-1 flex items-center gap-2 text-[10px] text-gray-400">
                    <span>{row.surfaces.join(' · ')}</span>
                    {row.sourceUrl && (
                      <a href={row.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-blue-500 hover:underline">source</a>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() => handleTogglePublic(row)}
                    disabled={rowBusy === row.id}
                    className="px-2 py-1 text-[11px] rounded border border-gray-300 dark:border-neutral-600 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-neutral-700 disabled:opacity-50"
                  >
                    {row.showOnPublic ? 'Hide' : 'Show'}
                  </button>
                  <button
                    onClick={() => handleDelete(row)}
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
      </div>

      {/* Candidate selection */}
      <div className="mb-3">
        <p className="text-[11px] font-medium text-gray-500 dark:text-gray-400 mb-1.5">
          Candidates ({unhandledCandidates.length}{candidates.length !== unhandledCandidates.length ? ` · ${candidates.length - unhandledCandidates.length} already projected` : ''})
        </p>
        {unhandledCandidates.length === 0 ? (
          <p className="text-xs text-gray-400 dark:text-gray-500">
            No candidates — paste reviews via review intake or run a business audit first.
          </p>
        ) : (
          <div className="max-h-64 overflow-y-auto space-y-1.5 pr-1">
            {unhandledCandidates.map((c) => (
              <label
                key={c.candidateKey}
                className="flex items-start gap-2 rounded-lg border border-gray-200 dark:border-neutral-700 p-2.5 cursor-pointer hover:bg-gray-50 dark:hover:bg-neutral-700/40"
              >
                <input
                  type="checkbox"
                  checked={selected.has(c.candidateKey)}
                  onChange={() => toggleCandidate(c.candidateKey)}
                  className="mt-0.5"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 mb-0.5">
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-gray-100 dark:bg-neutral-700 text-gray-600 dark:text-gray-300">
                      {platformLabel(c.platform)}
                    </span>
                    <Stars rating={c.rating} />
                    {c.authorName && <span className="text-xs text-gray-500">{c.authorName}</span>}
                    <span className="text-[10px] text-gray-400">{c.sourceKind === 'review_intake' ? 'intake' : c.sourceKind === 'audit_payload' ? 'audit' : 'manual'}</span>
                  </div>
                  <p className="text-xs text-gray-700 dark:text-gray-300 line-clamp-2">{c.reviewText}</p>
                </div>
              </label>
            ))}
          </div>
        )}
      </div>

      {/* Surfaces + actions */}
      <div className="flex flex-wrap items-center gap-2 border-t border-gray-200 dark:border-neutral-700 pt-3">
        <span className="text-[11px] text-gray-500 dark:text-gray-400">Surfaces:</span>
        {SURFACE_OPTIONS.map((s) => (
          <label key={s.value} className="inline-flex items-center gap-1 text-xs text-gray-600 dark:text-gray-300">
            <input
              type="checkbox"
              checked={surfaces.has(s.value)}
              onChange={() => toggleSurface(s.value)}
            />
            {s.label}
          </label>
        ))}
        <div className="ml-auto flex items-center gap-2">
          <button
            onClick={handlePersist}
            disabled={busy !== null || selected.size === 0 || surfaces.size === 0}
            className="px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {busy === 'persist' ? 'Projecting…' : `Project ${selected.size || ''} selected`}
          </button>
          <button
            onClick={handleAiRun}
            disabled={busy !== null || unhandledCandidates.length === 0}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-violet-300 text-violet-700 dark:border-violet-700 dark:text-violet-300 hover:bg-violet-50 dark:hover:bg-violet-900/20 disabled:opacity-50"
            title="Run mpt-curated-review-selection internally — the validated selection auto-persists"
          >
            <Sparkles className="w-3 h-3" />
            {busy === 'ai' ? 'Running…' : 'Run AI selection'}
          </button>
        </div>
      </div>

      {/* External lane — copy rendered prompt → paste output → import persists */}
      <div className="mt-2">
        <ExternalPromptLane
          fetchPrompt={async () => {
            const r = await marketingOpsService.renderCuratedSelectionPrompt(campaignId);
            return r.rendered_prompt;
          }}
          onApply={async (output) => {
            await marketingOpsService.createExternalExecution({
              campaign_id: campaignId,
              template_id: 'mpt-curated-review-selection',
              raw_output: output,
              source: 'external',
            });
            notify('External selection imported and projected.', 'ok');
            await load();
          }}
          applyLabel="Import selection"
          outputHint="expects the curated_review_selection JSON"
          outputPlaceholder='{"selected_reviews": [{"platform": "google", "text": "...", ...}], "surfaces": ["place","directory","storefront"]}'
        />
      </div>
    </div>
  );
}
