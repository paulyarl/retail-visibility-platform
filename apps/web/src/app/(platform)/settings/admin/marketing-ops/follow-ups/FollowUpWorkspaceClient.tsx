'use client';

/**
 * FollowUpWorkspaceClient — Follow-up message generation workspace
 *
 * Patterned after OpenerWorkspaceClient. Key differences:
 *   - Requires an opener to exist for the selected campaign (follow-ups
 *     build on the opener's archetype + close_variant)
 *   - Shows the doing/telling branch auto-selected by the fresh-snapshot
 *     diff, with the data diff displayed for transparency
 *   - The close variant is inherited from the opener (displayed as
 *     read-only, not selectable)
 *   - Shows the follow-up number (1, 2, 3...) in the sequence
 *
 * Workflow:
 *   1. Select a campaign (must have an opener)
 *   2. System re-pulls fresh data, diffs against opener, auto-selects
 *      doing/telling branch
 *   3. Operator reviews the resolved prompt + branch + diff
 *   4. Execute (AI generation) or Import (external paste)
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import { RefreshCw, Play, Copy, Upload, AlertTriangle, CheckCircle, XCircle, Mail, MailOpen } from 'lucide-react';
import Link from 'next/link';
import marketingOpsService, {
  Campaign,
  FollowUpResolution,
  FollowUpResult,
  FollowUpWorklistEntry,
  FollowUpWorklistResult,
  OutreachFollowUp,
  FollowUpType,
  CloseVariant,
} from '@/services/MarketingOpsService';
import SelectorToolbar from '@/components/marketing-ops/SelectorToolbar';
import { sortCampaigns, CAMPAIGN_SORT_OPTIONS, type CampaignSortKey } from '@/lib/campaign-sort';
import { searchCampaigns } from '@/lib/campaign-filters';

const CLOSE_VARIANT_LABELS: Record<CloseVariant, { label: string; hint: string }> = {
  soft: {
    label: 'Soft close',
    hint: `Ambiguity by design — "Full deliverable's ready within a day if any of it's useful." Optimized for response rate; introduce payment on the reply.`,
  },
  direct_paid: {
    label: 'Direct paid close',
    hint: `Commercial intent up front — "The full deliverable's a paid engagement, ready within a day if any of the previews land." Optimized for reply quality; filters freebie-seekers immediately.`,
  },
};

const FOLLOWUP_TYPE_LABELS: Record<FollowUpType, { label: string; color: string; bg: string; hint: string }> = {
  doing: {
    label: 'Doing',
    color: 'text-green-700 dark:text-green-300',
    bg: 'bg-green-100 dark:bg-green-900/30',
    hint: 'Footprint changed since opener — follow-up shows new proof (new reviews, new responses drafted). Aligns with the opener\'s showing-not-telling philosophy.',
  },
  telling: {
    label: 'Telling',
    color: 'text-gray-700 dark:text-gray-300',
    bg: 'bg-gray-100 dark:bg-neutral-700',
    hint: 'Footprint unchanged — follow-up reminds the prospect of existing previews. Fallback when there\'s nothing new to show.',
  },
};

const WORKLIST_KIND: Record<FollowUpWorklistEntry['kind'], { label: string; chip: string }> = {
  campaign: {
    label: 'Campaign',
    chip: 'bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-300',
  },
  queue: {
    label: 'Queue',
    chip: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300',
  },
  seed_announce: {
    label: 'Announce',
    chip: 'bg-teal-100 text-teal-700 dark:bg-teal-900/30 dark:text-teal-300',
  },
};

function worklistHref(e: FollowUpWorklistEntry): string {
  if (e.kind === 'campaign' && e.campaignId) {
    return `/settings/admin/marketing-ops/campaigns/${e.campaignId}`;
  }
  if (e.kind === 'seed_announce' && e.seedId) {
    return `/settings/admin/directory/presence-seeds/${e.seedId}/cascade`;
  }
  return '/settings/admin/marketing-ops/queue';
}

function fmtDue(value: string): string {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString();
}

function WorklistColumn({
  title,
  chipClass,
  entries,
  emptyText,
}: {
  title: string;
  chipClass: string;
  entries: FollowUpWorklistEntry[];
  emptyText: string;
}) {
  const shown = entries.slice(0, 10);
  return (
    <div>
      <div className="mb-2 flex items-center gap-2">
        <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${chipClass}`}>{title}</span>
        <span className="text-[10px] text-gray-400">{entries.length}</span>
      </div>
      {shown.length === 0 ? (
        <p className="text-xs text-gray-400 dark:text-gray-500">{emptyText}</p>
      ) : (
        <ul className="space-y-2">
          {shown.map((e) => (
            <li key={`${e.kind}-${e.id}`} className="text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <Link
                  href={worklistHref(e)}
                  className="font-medium text-blue-600 hover:underline dark:text-blue-400"
                >
                  {e.businessName ?? e.id}
                </Link>
                <span className={`rounded px-1 py-0.5 text-[9px] font-medium ${WORKLIST_KIND[e.kind].chip}`}>
                  {WORKLIST_KIND[e.kind].label}
                </span>
              </div>
              <p className="mt-0.5 text-[10px] text-gray-500 dark:text-gray-400">
                {e.reason} · due {fmtDue(e.dueAt)}
                {e.daysOverdue ? ` · ${e.daysOverdue}d late` : ''}
              </p>
            </li>
          ))}
        </ul>
      )}
      {entries.length > shown.length && (
        <p className="mt-1 text-[10px] text-gray-400">…and {entries.length - shown.length} more</p>
      )}
    </div>
  );
}

interface Props {
  /** Deep-link prefill (?campaign=<id>) — the openers pattern: selects the
   *  campaign once the list loads, which fires the existing resolution
   *  effect automatically. Used by the PG cockpit's artifact chips (§6.4). */
  initialCampaignId?: string;
  /** Host-supplied campaign context (communications page) — hide the
   *  in-workspace campaign selector so the operator doesn't face two pickers. */
  hideCampaignPicker?: boolean;
}

export default function FollowUpWorkspaceClient({ initialCampaignId, hideCampaignPicker }: Props) {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [followUps, setFollowUps] = useState<OutreachFollowUp[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedCampaignId, setSelectedCampaignId] = useState('');
  const [campaignSearch, setCampaignSearch] = useState('');
  const [campaignSortBy, setCampaignSortBy] = useState<CampaignSortKey>('name');

  const [resolution, setResolution] = useState<FollowUpResolution | null>(null);
  const [resolving, setResolving] = useState(false);
  const [resolveError, setResolveError] = useState<string | null>(null);

  const [operatorName, setOperatorName] = useState('');

  const [executing, setExecuting] = useState(false);
  const [executeError, setExecuteError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<FollowUpResult | null>(null);
  const [resultOpen, setResultOpen] = useState(false);

  const [importText, setImportText] = useState('');
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);

  const [copied, setCopied] = useState(false);

  // Unified follow-up worklist — campaign rollups + queue cadence + cascade
  // announce silence, independent of the generation picker below.
  const [worklist, setWorklist] = useState<FollowUpWorklistResult | null>(null);
  const [worklistLoading, setWorklistLoading] = useState(true);
  const [worklistError, setWorklistError] = useState<string | null>(null);

  // Eligible campaigns for follow-ups.
  // Follow-ups build on the review pipeline's opener (archetype +
  // close_variant) — any campaign that can carry an opener qualifies.
  // Recovery-pipeline campaigns are included (4.4a): sibling campaigns in
  // recovery/profile_repair lanes need manual follow-ups alongside the
  // automated Day 1/2/4 cascade — the operator decides when a manual touch
  // supplements the cascade.
  const reviewCampaigns = useMemo(
    () => campaigns.filter(
      (c) => (c as any).pipeline === 'review' || (c as any).pipeline === 'recovery',
    ),
    [campaigns],
  );

  // Search + sort over the review campaigns — the dropdown is otherwise in
  // workflow order, which reads as arbitrary when scanning by name or market.
  const displayCampaigns = useMemo(
    () => sortCampaigns(searchCampaigns(reviewCampaigns, campaignSearch), campaignSortBy),
    [reviewCampaigns, campaignSearch, campaignSortBy],
  );

  // ─── Data fetching ─────────────────────────────────────────────────────

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [campaignsData, followUpsData] = await Promise.all([
        marketingOpsService.listCampaigns(),
        marketingOpsService.listFollowUps(),
      ]);
      setCampaigns(campaignsData.items);
      setFollowUps(followUpsData);
    } catch (err: any) {
      setError(err.message || 'Failed to load data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const fetchWorklist = useCallback(async () => {
    setWorklistLoading(true);
    setWorklistError(null);
    try {
      setWorklist(await marketingOpsService.getFollowUpsWorklist(7));
    } catch (err: any) {
      setWorklistError(err.message || 'Failed to load the follow-ups worklist');
    } finally {
      setWorklistLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchWorklist();
  }, [fetchWorklist]);

  // Apply the ?campaign= URL param after campaigns load — mirrors
  // OpenerWorkspaceClient's appliedUrlParams effect. Setting
  // selectedCampaignId triggers fetchResolution + listFollowUps below, so
  // the deep link lands fully resolved.
  const [appliedUrlParams, setAppliedUrlParams] = useState(false);
  useEffect(() => {
    if (appliedUrlParams || loading) return;
    if (initialCampaignId && campaigns.some((c) => c.id === initialCampaignId)) {
      setSelectedCampaignId(initialCampaignId);
    }
    setAppliedUrlParams(true);
  }, [appliedUrlParams, loading, campaigns, initialCampaignId]);

  // Prefill operator name from branding config (same as opener workspace).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const active = await marketingOpsService.getActiveBrandingConfig();
        if (!cancelled && active?.operator_name && !operatorName) {
          setOperatorName(active.operator_name);
        }
      } catch {
        // Branding config is optional.
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Resolve follow-up when campaign is selected or operator name changes.
  const fetchResolution = useCallback(async () => {
    if (!selectedCampaignId) {
      setResolution(null);
      return;
    }
    setResolving(true);
    setResolveError(null);
    try {
      const res = await marketingOpsService.resolveFollowUp(
        selectedCampaignId,
        undefined, // close variant inherited from opener
        operatorName || undefined,
      );
      setResolution(res);
      // Also fetch existing follow-ups for this campaign.
      const existing = await marketingOpsService.listFollowUps(selectedCampaignId);
      setFollowUps(existing);
    } catch (err: any) {
      setResolution(null);
      setResolveError(err.message || 'Failed to resolve follow-up');
    } finally {
      setResolving(false);
    }
  }, [selectedCampaignId, operatorName]);

  useEffect(() => {
    fetchResolution();
  }, [fetchResolution]);

  // ─── Actions ───────────────────────────────────────────────────────────

  const handleExecute = async () => {
    if (!selectedCampaignId) return;
    setExecuting(true);
    setExecuteError(null);
    try {
      const result = await marketingOpsService.executeFollowUp(
        selectedCampaignId,
        resolution?.closeVariant,
        operatorName || undefined,
      );
      setLastResult(result);
      setResultOpen(true);
      // Refresh follow-ups list.
      const existing = await marketingOpsService.listFollowUps(selectedCampaignId);
      setFollowUps(existing);
    } catch (err: any) {
      setExecuteError(err.message || 'Failed to execute follow-up');
    } finally {
      setExecuting(false);
    }
  };

  const handleImport = async () => {
    if (!selectedCampaignId || !importText.trim()) return;
    setImporting(true);
    setImportError(null);
    setImportSuccess(null);
    try {
      const result = await marketingOpsService.importFollowUp(
        selectedCampaignId,
        importText.trim(),
        resolution?.closeVariant,
        resolution?.followUpType,
        operatorName || undefined,
      );
      setLastResult(result);
      setResultOpen(true);
      setImportSuccess(`Imported follow-up ${result.followUp.id}`);
      setImportText('');
      // Refresh follow-ups list.
      const existing = await marketingOpsService.listFollowUps(selectedCampaignId);
      setFollowUps(existing);
    } catch (err: any) {
      setImportError(err.message || 'Failed to import follow-up');
    } finally {
      setImporting(false);
    }
  };

  const handleCopy = () => {
    if (resolution?.resolvedPrompt) {
      navigator.clipboard.writeText(resolution.resolvedPrompt);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const hasResolution = !!resolution;
  const campaignFollowUps = followUps.filter((f) => f.campaign_id === selectedCampaignId);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <RefreshCw className="w-8 h-8 animate-spin text-gray-500" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 p-4">
        <p className="text-sm text-red-700 dark:text-red-400">{error}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* ─── Page header — Review Management only ──────────────────────── */}
      <div className="bg-blue-50 dark:bg-blue-900/20 rounded-xl border border-blue-200 dark:border-blue-800 p-4">
        <h1 className="text-base font-semibold text-gray-900 dark:text-white">Follow-Ups</h1>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-500">
          Follow-up messages for review-management campaigns that didn&apos;t reply to the opener.
          Recovery campaigns use their own outreach cycle (Day 1/2/4 cascade on the Recovery tab).
        </p>
      </div>

      {/* ─── Due & upcoming — the projected follow-up worklist across the
          three scheduling systems (campaign rollups, queue cadence, cascade
          announce silence). Generation happens per campaign below. ──────── */}
      <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300">Due &amp; upcoming</h2>
          <div className="flex items-center gap-3">
            {worklist && (
              <span className="text-xs text-gray-500 dark:text-gray-500">
                {worklist.counts.overdue} overdue · {worklist.counts.dueToday} today ·{' '}
                {worklist.counts.upcoming} upcoming
                {worklist.counts.silentAnnounces > 0 &&
                  ` · ${worklist.counts.silentAnnounces} silent announce${worklist.counts.silentAnnounces !== 1 ? 's' : ''}`}
              </span>
            )}
            <button
              type="button"
              onClick={fetchWorklist}
              disabled={worklistLoading}
              className="inline-flex items-center gap-1 text-xs text-gray-500 hover:text-gray-700 disabled:opacity-50 dark:text-gray-400 dark:hover:text-gray-200"
            >
              <RefreshCw className={`h-3 w-3 ${worklistLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>
        {worklistLoading && !worklist ? (
          <p className="text-xs text-gray-400 dark:text-gray-500">Loading the worklist…</p>
        ) : worklistError ? (
          <p className="text-xs text-red-600 dark:text-red-400">{worklistError}</p>
        ) : worklist ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <WorklistColumn
              title="Overdue"
              chipClass="bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300"
              entries={worklist.overdue}
              emptyText="Nothing overdue."
            />
            <WorklistColumn
              title="Due today"
              chipClass="bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300"
              entries={worklist.dueToday}
              emptyText="Nothing due today."
            />
            <WorklistColumn
              title="Upcoming · 7d"
              chipClass="bg-gray-100 text-gray-600 dark:bg-neutral-700 dark:text-gray-300"
              entries={worklist.upcoming}
              emptyText="Nothing scheduled in the next 7 days."
            />
          </div>
        ) : null}
      </div>

      {/* ─── Campaign Selector ──────────────────────────────────────────── */}
      {!hideCampaignPicker && (
      <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300">Select Campaign</h2>
          <span className="text-xs text-gray-500 dark:text-gray-500">
            {displayCampaigns.length} campaign{displayCampaigns.length !== 1 ? 's' : ''}
          </span>
        </div>
        <SelectorToolbar
          search={campaignSearch}
          onSearchChange={setCampaignSearch}
          searchPlaceholder="Search name, city, category…"
          sortBy={campaignSortBy}
          onSortChange={setCampaignSortBy}
          sortOptions={CAMPAIGN_SORT_OPTIONS}
        >
          <select
            value={selectedCampaignId}
            onChange={(e) => setSelectedCampaignId(e.target.value)}
            className="flex-1 px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white dark:bg-neutral-900 dark:border-neutral-700 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">— Select a campaign —</option>
            {displayCampaigns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title || c.business_name || `${c.category} · ${c.city}`}
                {c.archetype ? ` [${c.archetype}]` : ''} ({c.stage})
              </option>
            ))}
          </select>
        </SelectorToolbar>
        <p className="mt-2 text-xs text-gray-500 dark:text-gray-500">
          Follow-ups require an opener to exist for the selected campaign. The opener&apos;s archetype and close variant are inherited.
          Recovery campaigns use their own outreach cycle (Day 1/2/4 cascade on the Recovery tab).
        </p>
        {reviewCampaigns.length > 0 && displayCampaigns.length === 0 && (
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-500">No campaigns match your search.</p>
        )}
        {reviewCampaigns.length === 0 && campaigns.length > 0 && (
          <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">
            No review-management campaigns found. All current campaigns are recovery-management campaigns, which use the Day 1/2/4 cascade instead.
          </p>
        )}
      </div>
      )}

      {/* ─── Resolve Error ──────────────────────────────────────────────── */}
      {resolveError && selectedCampaignId && (
        <div className="rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 p-4 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" />
          <div>
            <p className="text-sm text-amber-700 dark:text-amber-400">{resolveError}</p>
            <p className="mt-1 text-xs text-amber-600 dark:text-amber-500">
              <Link href="/settings/admin/marketing-ops/openers" className="underline">
                Generate an opener first
              </Link>{' '}
              in the Opener Workspace, then return here to create a follow-up.
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left: Resolution + Execute + Import */}
        <div className="space-y-4">
          {/* Resolution Summary */}
          {hasResolution && resolution && (
            <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-5">
              <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">Resolution</h2>

              {/* Opener reference */}
              <div className="mb-3 flex items-center gap-2 text-xs">
                <Mail className="w-3.5 h-3.5 text-gray-500" />
                <span className="text-gray-500 dark:text-gray-500">Opener:</span>
                <span className="font-medium text-gray-700 dark:text-gray-300">{resolution.opener.archetype}</span>
                <span className="text-gray-500">·</span>
                <span className="text-gray-500 dark:text-gray-500">
                  {resolution.opener.close_variant ?? 'soft'}
                </span>
              </div>

              {/* Follow-up number */}
              <div className="mb-3 flex items-center gap-2 text-xs">
                <MailOpen className="w-3.5 h-3.5 text-blue-400" />
                <span className="text-gray-500 dark:text-gray-500">Follow-up #:</span>
                <span className="font-medium text-blue-600 dark:text-blue-400">{resolution.followUpNumber}</span>
              </div>

              {/* Branch selection (auto) */}
              <div className="mb-3">
                <span className="block text-xs font-medium text-gray-500 dark:text-gray-500 mb-1.5">
                  Branch (auto-selected from data diff)
                </span>
                <div className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold ${FOLLOWUP_TYPE_LABELS[resolution.followUpType].bg} ${FOLLOWUP_TYPE_LABELS[resolution.followUpType].color}`}>
                  {FOLLOWUP_TYPE_LABELS[resolution.followUpType].label}
                </div>
                <p className="mt-1.5 text-xs text-gray-500 dark:text-gray-500">
                  {FOLLOWUP_TYPE_LABELS[resolution.followUpType].hint}
                </p>
              </div>

              {/* Data diff (doing branch only) */}
              {resolution.dataDiff && (
                <div className="mb-3">
                  <span className="block text-xs font-medium text-gray-500 dark:text-gray-500 mb-1.5">
                    Data diff (what changed since opener)
                  </span>
                  <pre className="text-xs text-gray-600 dark:text-gray-500 font-mono whitespace-pre-wrap bg-gray-50 dark:bg-neutral-900/50 rounded-lg p-3 max-h-32 overflow-y-auto">
                    {JSON.stringify(resolution.dataDiff, null, 2)}
                  </pre>
                </div>
              )}

              {/* Close variant (inherited, read-only) */}
              <div className="mb-3">
                <span className="block text-xs font-medium text-gray-500 dark:text-gray-500 mb-1.5">
                  Close variant (inherited from opener)
                </span>
                <div className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold ${
                  resolution.closeVariant === 'direct_paid'
                    ? 'bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-300'
                    : 'bg-gray-100 text-gray-600 dark:bg-neutral-700 dark:text-gray-300'
                }`}>
                  {CLOSE_VARIANT_LABELS[resolution.closeVariant]?.label ?? resolution.closeVariant}
                </div>
              </div>
            </div>
          )}

          {/* Execute */}
          {selectedCampaignId && hasResolution && (
            <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-5">
              <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">Execute</h2>

              {/* Operator name */}
              <div className="mb-4">
                <label htmlFor="operator-name" className="block text-xs font-medium text-gray-500 dark:text-gray-500 mb-1.5">
                  Operator name
                </label>
                <input
                  id="operator-name"
                  type="text"
                  value={operatorName}
                  onChange={(e) => setOperatorName(e.target.value)}
                  placeholder="e.g. Alex"
                  maxLength={120}
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white dark:bg-neutral-900 dark:border-neutral-700 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <p className="mt-1.5 text-xs text-gray-500 dark:text-gray-500">
                  Substituted for &quot;[your name]&quot; in the signoff. Prefilled from your active branding config.
                </p>
              </div>

              <button
                onClick={handleExecute}
                disabled={executing || !hasResolution}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50"
              >
                <Play className="w-4 h-4" />
                {executing ? 'Generating...' : `Execute Follow-up #${resolution?.followUpNumber ?? ''}`}
              </button>
              {executeError && (
                <p className="mt-2 text-xs text-red-600 dark:text-red-400">{executeError}</p>
              )}
              <p className="mt-2 text-xs text-gray-500 dark:text-gray-500">
                Runs fresh-snapshot diff + AI generation + quality gate. The branch ({resolution?.followUpType}) is auto-selected from the data diff.
              </p>
            </div>
          )}

          {/* Import */}
          {selectedCampaignId && hasResolution && (
            <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-5">
              <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">Import (External Paste)</h2>
              <p className="mb-2 text-xs text-blue-600 dark:text-blue-400">
                Copy the resolved prompt → run in ChatGPT/Claude → paste the result here.
              </p>
              <textarea
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder="Paste the generated follow-up text here..."
                rows={6}
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white dark:bg-neutral-900 dark:border-neutral-700 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"
              />
              <button
                onClick={handleImport}
                disabled={importing || !importText.trim()}
                className="mt-2 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-50"
              >
                <Upload className="w-4 h-4" />
                {importing ? 'Importing...' : 'Import Follow-up'}
              </button>
              {importError && (
                <p className="mt-2 text-xs text-red-600 dark:text-red-400">{importError}</p>
              )}
              {importSuccess && (
                <p className="mt-2 text-xs text-emerald-600 dark:text-emerald-400">{importSuccess}</p>
              )}
            </div>
          )}
        </div>

        {/* Right: Resolved Prompt + Result + Existing Follow-Ups */}
        <div className="space-y-4">
          {/* Resolved Prompt */}
          {hasResolution && resolution && (
            <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300">Resolved Prompt</h2>
                <button
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1 text-xs text-gray-500 hover:text-gray-700 dark:text-gray-500 dark:hover:text-gray-200"
                >
                  <Copy className="w-3.5 h-3.5" />
                  {copied ? 'Copied!' : 'Copy'}
                </button>
              </div>
              <p className="mb-2 text-xs text-blue-600 dark:text-blue-400">
                Copy this prompt and run it in ChatGPT/Claude, then paste the result in the Import panel.
              </p>
              <pre className="text-xs text-gray-600 dark:text-gray-500 font-mono whitespace-pre-wrap bg-gray-50 dark:bg-neutral-900/50 rounded-lg p-3 max-h-96 overflow-y-auto">
                {resolution.resolvedPrompt}
              </pre>
            </div>
          )}

          {/* Result */}
          {resultOpen && lastResult && (
            <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300">Result</h2>
                <button
                  onClick={() => setResultOpen(false)}
                  className="text-xs text-gray-500 hover:text-gray-600 dark:hover:text-gray-300"
                >
                  Close
                </button>
              </div>

              {/* Quality gate */}
              <div className="mb-3 flex items-center gap-2">
                {lastResult.qualityGate.passed ? (
                  <CheckCircle className="w-4 h-4 text-green-500" />
                ) : (
                  <XCircle className="w-4 h-4 text-red-500" />
                )}
                <span className={`text-xs font-medium ${lastResult.qualityGate.passed ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                  Quality gate {lastResult.qualityGate.passed ? 'passed' : 'failed'}
                </span>
                {lastResult.qualityGate.issues.length > 0 && (
                  <span className="text-xs text-gray-500">({lastResult.qualityGate.issues.length} issues)</span>
                )}
              </div>
              {lastResult.qualityGate.issues.length > 0 && (
                <ul className="mb-3 text-xs text-red-600 dark:text-red-400 list-disc list-inside">
                  {lastResult.qualityGate.issues.map((issue, i) => (
                    <li key={i}>{issue}</li>
                  ))}
                </ul>
              )}

              {/* Follow-up text */}
              <div className="mb-3">
                <span className="block text-xs font-medium text-gray-500 dark:text-gray-500 mb-1">Follow-up text</span>
                <div className="text-sm text-gray-700 dark:text-gray-300 bg-gray-50 dark:bg-neutral-900/50 rounded-lg p-3 whitespace-pre-wrap border border-gray-100 dark:border-neutral-700">
                  {lastResult.followUp.opener_text}
                </div>
              </div>

              {/* Metadata */}
              <div className="flex items-center gap-2 text-xs">
                <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300">
                  {lastResult.selection.archetype}
                </span>
                <span className={`px-2 py-0.5 rounded ${FOLLOWUP_TYPE_LABELS[lastResult.followUpType].bg} ${FOLLOWUP_TYPE_LABELS[lastResult.followUpType].color}`}>
                  {FOLLOWUP_TYPE_LABELS[lastResult.followUpType].label}
                </span>
                <span className="px-2 py-0.5 rounded bg-gray-100 text-gray-600 dark:bg-neutral-700 dark:text-gray-300">
                  #{lastResult.followUp.followup_number}
                </span>
                {lastResult.followUp.operator_name && (
                  <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300">
                    operator: {lastResult.followUp.operator_name}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Existing Follow-Ups for This Campaign */}
          {selectedCampaignId && (
            <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-5">
              <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">
                Follow-Ups for This Campaign ({campaignFollowUps.length})
              </h2>
              {campaignFollowUps.length === 0 ? (
                <p className="text-xs text-gray-500 dark:text-gray-500">No follow-ups yet.</p>
              ) : (
                <div className="space-y-2">
                  {campaignFollowUps
                    .sort((a, b) => (a.followup_number ?? 0) - (b.followup_number ?? 0))
                    .map((fu) => (
                      <div key={fu.id} className="rounded-lg border border-gray-100 dark:border-neutral-700 p-3">
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-gray-700 dark:text-gray-300">
                              #{fu.followup_number}
                            </span>
                            <span className={`px-1.5 py-0.5 rounded text-xs font-medium ${
                              fu.followup_type === 'doing'
                                ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300'
                                : 'bg-gray-100 text-gray-600 dark:bg-neutral-700 dark:text-gray-300'
                            }`}>
                              {fu.followup_type}
                            </span>
                            <span className="text-xs text-gray-500">·</span>
                            <span className="text-xs text-gray-500 dark:text-gray-500">{fu.source}</span>
                            {fu.quality_gate_passed ? (
                              <CheckCircle className="w-3 h-3 text-green-500" />
                            ) : (
                              <XCircle className="w-3 h-3 text-red-500" />
                            )}
                          </div>
                          <span className="text-xs text-gray-500">
                            {new Date(fu.executed_at).toLocaleDateString()}
                          </span>
                        </div>
                        {fu.opener_text && (
                          <p className="text-xs text-gray-600 dark:text-gray-500 line-clamp-3">
                            {fu.opener_text}
                          </p>
                        )}
                      </div>
                    ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
