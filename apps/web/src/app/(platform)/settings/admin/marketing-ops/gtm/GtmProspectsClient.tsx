'use client';

/**
 * GtmProspectsClient — GTM prospect dashboard
 * (docs/LocalBiz/GTM_PROSPECT_DASHBOARD_SPEC.md).
 *
 * Summary cards + trend sparklines + server-filtered/sorted/paged prospect
 * table (desktop) / card stack (mobile) + timeline drawer (shared
 * ProspectTimelineEvents rows) + inbound/bulk touch capture via the shared
 * ProspectTouchLogModal + saved views / column picker / keyboard shortcuts.
 */

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import Link from 'next/link';
import {
  RefreshCw, Download, AlertTriangle, Loader2, Eye, Inbox,
  ChevronUp, ChevronDown, X, ExternalLink, SlidersHorizontal, Bookmark, Clock, Check,
} from 'lucide-react';
import marketingOpsService, {
  type FollowUpWorklistResult,
  type GtmDashboardResponse,
  type GtmProspectRow,
  type GtmSummary,
  type GtmTrendPoint,
  type ProspectStatus,
  type ProspectTimeline,
} from '@/services/MarketingOpsService';
import ProspectTouchLogModal, { type ProspectTouchEntry } from '@/components/marketing-ops/ProspectTouchLogModal';
import SeedAnnounceEmailAction from '@/components/marketing-ops/SeedAnnounceEmailAction';
import { EventRow, formatDate, CHANNEL_LABELS } from '@/components/marketing-ops/ProspectTimelineEvents';

// ─── Vocabularies ─────────────────────────────────────────────────────────

const SOURCE_OPTIONS: { value: string; label: string }[] = [
  { value: 'intelligence_seek', label: 'Intelligence Seek' },
  { value: 'public_suggestion', label: 'Public Suggestion' },
  { value: 'owner_submission', label: 'Owner Submission' },
  { value: 'manual', label: 'Manual' },
  { value: 'category_analysis', label: 'Category Analysis' },
  { value: 'city_category_audit', label: 'City Category Audit' },
  { value: 'scan_unmatched', label: 'Scan Unmatched' },
  { value: 'directory_lead_gen', label: 'Directory Lead Gen' },
  { value: 'category_identification', label: 'Category Identification' },
  { value: 'gold_standard_candidate', label: 'Gold Standard Candidate' },
  { value: 'partner_referral', label: 'Partner Referral' },
];

const STATUS_OPTIONS: { value: ProspectStatus; label: string }[] = [
  { value: 'intake', label: 'Intake' },
  { value: 'queued', label: 'Queued' },
  { value: 'verify_then_outreach', label: 'Verify' },
  { value: 'in_thread', label: 'In thread' },
  { value: 'hold', label: 'Hold' },
  { value: 'campaign_created', label: 'Campaign' },
  { value: 'dismissed', label: 'Dismissed' },
];

const CLAIM_OPTIONS: { value: string; label: string }[] = [
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'withdrawn', label: 'Withdrawn' },
];

const PRESET_OPTIONS: { value: string; label: string }[] = [
  { value: 'needs_outreach', label: 'Needs Outreach' },
  { value: 'stale_7d', label: 'Stale (>7d)' },
  { value: 'hot_claims', label: 'Hot Claims' },
  { value: 'no_campaign', label: 'No Campaign' },
  { value: 'engaged_no_claim', label: 'Engaged No Claim' },
];

const STATUS_CHIP: Record<string, string> = {
  intake: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-900/30 dark:text-cyan-300',
  queued: 'bg-gray-100 text-gray-700 dark:bg-neutral-700 dark:text-gray-300',
  verify_then_outreach: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300',
  campaign_created: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300',
  dismissed: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300',
  hold: 'bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300',
  in_thread: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300',
};

const STATUS_LABELS: Record<string, string> = Object.fromEntries(
  STATUS_OPTIONS.map((o) => [o.value, o.label]),
);

const SOURCE_LABELS: Record<string, string> = Object.fromEntries(
  SOURCE_OPTIONS.map((o) => [o.value, o.label]),
);

const SOURCE_CHIP: Record<string, string> = {
  partner_referral: 'bg-violet-100 text-violet-800 dark:bg-violet-900/30 dark:text-violet-300',
  intelligence_seek: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/30 dark:text-indigo-300',
  public_suggestion: 'bg-sky-100 text-sky-800 dark:bg-sky-900/30 dark:text-sky-300',
  owner_submission: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300',
};

const CLAIM_CHIP: Record<string, string> = {
  pending: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300',
  approved: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300',
  rejected: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300',
  withdrawn: 'bg-gray-100 text-gray-600 dark:bg-neutral-700 dark:text-gray-400',
};

const COLUMN_DEFS: { key: string; label: string; optional?: boolean }[] = [
  { key: 'business_name', label: 'Business' },
  { key: 'category', label: 'Category', optional: true },
  { key: 'city', label: 'City/State', optional: true },
  { key: 'source_kind', label: 'Source', optional: true },
  { key: 'status', label: 'Status' },
  { key: 'last_contact_at', label: 'Last Touch', optional: true },
  { key: 'next_touch_at', label: 'Next Action', optional: true },
  { key: 'claim_status', label: 'Claim Stage', optional: true },
  { key: 'views_30d', label: 'Views 30d', optional: true },
];

const DEFAULT_VISIBLE_COLS: Record<string, boolean> = Object.fromEntries(
  COLUMN_DEFS.map((c) => [c.key, true]),
);

type SavedFilters = {
  rangeDays: number;
  sourceKind: string;
  status: string;
  claimStatus: string;
  assignedTo: string;
  preset: string;
  search: string;
  sort: string;
  order: 'asc' | 'desc';
  pageSize: number;
};

type SavedView = { name: string; state: SavedFilters };

const SAVED_VIEWS_KEY = 'gtm-prospect-saved-views-v1';

function fmtNumber(n: number | null | undefined): string {
  if (n == null) return '—';
  return n.toLocaleString();
}

function fmtCurrencyCents(cents: number): string {
  return `$${(cents / 100).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
}

function fmtDwell(seconds: number | null | undefined): string {
  if (seconds == null) return '—';
  if (seconds < 60) return `${Math.round(seconds)}s`;
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}m ${String(s).padStart(2, '0')}s`;
}

export default function GtmProspectsClient({
  initialProspectId,
}: {
  initialProspectId?: string;
} = {}) {
  const [data, setData] = useState<GtmDashboardResponse | null>(null);
  const [worklist, setWorklist] = useState<FollowUpWorklistResult | null>(null);
  const [needsOutreach, setNeedsOutreach] = useState<number | null>(null);
  const [trends, setTrends] = useState<GtmTrendPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(false);

  // Filters
  const [rangeDays, setRangeDays] = useState(30);
  const [sourceKind, setSourceKind] = useState('');
  const [status, setStatus] = useState('');
  const [claimStatus, setClaimStatus] = useState('');
  const [assignedTo, setAssignedTo] = useState('');
  const [preset, setPreset] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [sort, setSort] = useState('next_touch_at');
  const [order, setOrder] = useState<'asc' | 'desc'>('asc');
  const [inboundOnly, setInboundOnly] = useState(false);
  // Client-side quick filters over the loaded page rows (options derived from loaded data).
  const [categoryFilter, setCategoryFilter] = useState('');
  const [cityFilter, setCityFilter] = useState('');

  // Table interaction state
  const [visibleCols, setVisibleCols] = useState<Record<string, boolean>>(DEFAULT_VISIBLE_COLS);
  const [colPickerOpen, setColPickerOpen] = useState(false);
  const [savedViews, setSavedViews] = useState<SavedView[]>([]);
  const [viewsMenuOpen, setViewsMenuOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkOpen, setBulkOpen] = useState(false);

  // Timeline drawer
  const [drawerRow, setDrawerRow] = useState<GtmProspectRow | null>(null);
  const [timeline, setTimeline] = useState<ProspectTimeline | null>(null);
  const [timelineLoading, setTimelineLoading] = useState(false);
  const [timelineError, setTimelineError] = useState<string | null>(null);
  const [expandedEventId, setExpandedEventId] = useState<string | null>(null);

  // Inbound modal
  const [inboundEntry, setInboundEntry] = useState<ProspectTouchEntry | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const initialDrawerOpenedRef = useRef(false);

  // Saved views — load once
  useEffect(() => {
    try {
      const raw = localStorage.getItem(SAVED_VIEWS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setSavedViews(parsed);
      }
    } catch {
      /* ignore malformed local storage */
    }
  }, []);

  const persistViews = (next: SavedView[]) => {
    setSavedViews(next);
    try {
      localStorage.setItem(SAVED_VIEWS_KEY, JSON.stringify(next));
    } catch {
      /* storage unavailable — keep in-memory */
    }
  };

  const baseParams = useMemo(() => {
    const now = Date.now();
    return {
      date_from: new Date(now - rangeDays * 24 * 60 * 60 * 1000).toISOString(),
      date_to: new Date(now).toISOString(),
      source_kind: sourceKind || undefined,
      status: status || undefined,
      claim_status: claimStatus || undefined,
      assigned_to: assignedTo || undefined,
      preset: preset || undefined,
      search: search || undefined,
    };
  }, [rangeDays, sourceKind, status, claimStatus, assignedTo, preset, search]);

  const fetchDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [res, needsRes, trendRes, followUpRes] = await Promise.all([
        marketingOpsService.getGtmDashboard({
          ...baseParams,
          page,
          page_size: pageSize,
          sort,
          order,
        }),
        marketingOpsService.getGtmDashboard({
          ...baseParams,
          preset: 'needs_outreach',
          page: 1,
          page_size: 1,
        }),
        marketingOpsService.getGtmTrends(30).catch(() => [] as GtmTrendPoint[]),
        marketingOpsService.getFollowUpsWorklist(7).catch(() => null),
      ]);
      setData(res);
      setNeedsOutreach(needsRes?.pagination?.total ?? 0);
      setTrends(trendRes ?? []);
      setWorklist(followUpRes);
    } catch (err: any) {
      setError(err?.message || 'Failed to load GTM dashboard');
    } finally {
      setLoading(false);
    }
  }, [baseParams, page, pageSize, sort, order]);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  // Reset to page 1 when filters/sort change (not when page itself changes).
  useEffect(() => {
    setPage(1);
    setSelectedIds(new Set());
  }, [rangeDays, sourceKind, status, claimStatus, assignedTo, preset, search, pageSize, sort, order]);

  // Clear row selection when paging.
  useEffect(() => {
    setSelectedIds(new Set());
  }, [page]);

  // Optional 60s auto-refresh
  useEffect(() => {
    if (!autoRefresh) return;
    const timer = setInterval(() => { fetchDashboard(); }, 60_000);
    return () => clearInterval(timer);
  }, [autoRefresh, fetchDashboard]);

  // Keyboard shortcuts: '/' focuses search, Escape closes overlays.
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = target && (
        target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' || target.isContentEditable
      );
      if (e.key === '/' && !typing) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
      if (e.key === 'Escape') {
        setColPickerOpen(false);
        setViewsMenuOpen(false);
        setBulkOpen(false);
        setDrawerRow(null);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  const openTimeline = useCallback(async (row: GtmProspectRow) => {
    setDrawerRow(row);
    setTimeline(null);
    setTimelineError(null);
    setExpandedEventId(null);
    setTimelineLoading(true);
    try {
      const tl = await marketingOpsService.getProspectTimeline(row.prospect_id, ['claims', 'engagement']);
      setTimeline(tl);
    } catch (err: any) {
      setTimelineError(err?.message || 'Failed to load timeline');
    } finally {
      setTimelineLoading(false);
    }
  }, []);

  const refreshTimeline = useCallback(async (prospectId: string) => {
    try {
      const tl = await marketingOpsService.getProspectTimeline(prospectId, ['claims', 'engagement']);
      setTimeline(tl);
    } catch {
      /* keep current timeline on refresh failure */
    }
  }, []);

  useEffect(() => {
    if (!initialProspectId || initialDrawerOpenedRef.current || !data) return;
    const match = data.prospects.find((p) => p.prospect_id === initialProspectId);
    initialDrawerOpenedRef.current = true;
    if (match) openTimeline(match);
  }, [initialProspectId, data, openTimeline]);

  // Keep the drawer's detail view in sync with refreshed dashboard rows.
  const drawerProspect = useMemo(
    () => (drawerRow ? data?.prospects.find((p) => p.prospect_id === drawerRow.prospect_id) ?? drawerRow : null),
    [drawerRow, data],
  );

  const handleSort = (key: string) => {
    if (sort === key) {
      setOrder(order === 'asc' ? 'desc' : 'asc');
    } else {
      setSort(key);
      setOrder('asc');
    }
  };

  const clearFilters = () => {
    setRangeDays(30);
    setSourceKind('');
    setStatus('');
    setClaimStatus('');
    setAssignedTo('');
    setPreset('');
    setSearchInput('');
    setSearch('');
    setInboundOnly(false);
    setCategoryFilter('');
    setCityFilter('');
  };

  const currentFilters = (): SavedFilters => ({
    rangeDays, sourceKind, status, claimStatus, assignedTo, preset, search, sort, order, pageSize,
  });

  const applyFilters = (s: SavedFilters) => {
    setRangeDays(s.rangeDays ?? 30);
    setSourceKind(s.sourceKind ?? '');
    setStatus(s.status ?? '');
    setClaimStatus(s.claimStatus ?? '');
    setAssignedTo(s.assignedTo ?? '');
    setPreset(s.preset ?? '');
    setSearchInput(s.search ?? '');
    setSearch(s.search ?? '');
    setSort(s.sort ?? 'next_touch_at');
    setOrder(s.order === 'desc' ? 'desc' : 'asc');
    setPageSize(s.pageSize ?? 50);
    setViewsMenuOpen(false);
  };

  const saveCurrentView = () => {
    const name = window.prompt('Save current filters as…');
    if (!name?.trim()) return;
    const next = [
      ...savedViews.filter((v) => v.name !== name.trim()),
      { name: name.trim(), state: currentFilters() },
    ];
    persistViews(next);
    setViewsMenuOpen(false);
  };

  const deleteView = (name: string) => {
    persistViews(savedViews.filter((v) => v.name !== name));
  };

  const summary: GtmSummary | null = data?.summary ?? null;

  // Category / City-State options derived from the loaded rows.
  const categoryOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of data?.prospects ?? []) if (r.category) set.add(r.category);
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [data]);

  const cityOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of data?.prospects ?? []) {
      if (!r.city && !r.state) continue;
      const key = `${r.city ?? ''}|${r.state ?? ''}`;
      map.set(key, [r.city, r.state].filter(Boolean).join(', '));
    }
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [data]);

  const rows = useMemo(() => {
    let all = data?.prospects ?? [];
    if (inboundOnly) all = all.filter((r) => r.inbound_touches_total > 0);
    if (categoryFilter) all = all.filter((r) => (r.category ?? '') === categoryFilter);
    if (cityFilter) {
      const [city, state] = cityFilter.split('|');
      all = all.filter((r) => (r.city ?? '') === city && (r.state ?? '') === state);
    }
    return all;
  }, [data, inboundOnly, categoryFilter, cityFilter]);

  const visibleSortColumns = useMemo(
    () => COLUMN_DEFS.filter((c) => !c.optional || visibleCols[c.key]),
    [visibleCols],
  );

  const selectedRows = useMemo(
    () => (data?.prospects ?? []).filter((r) => selectedIds.has(r.prospect_id)),
    [data, selectedIds],
  );

  const allPageSelected = rows.length > 0 && rows.every((r) => selectedIds.has(r.prospect_id));

  const toggleSelectAll = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allPageSelected) rows.forEach((r) => next.delete(r.prospect_id));
      else rows.forEach((r) => next.add(r.prospect_id));
      return next;
    });
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const exportUrl = marketingOpsService.gtmDashboardExportUrl({
    ...baseParams,
    sort,
    order,
  });

  const channelLabel = (ch: string | null) => (ch ? CHANNEL_LABELS[ch] ?? ch : '—');

  const openInboundModal = (r: GtmProspectRow) => {
    setInboundEntry({
      id: r.prospect_id,
      business_name: r.business_name,
      title: r.title,
      seed_id: r.seed_id,
      business_snapshot: { phone: r.phone, email: r.email, website: r.website },
    });
  };

  const sourceBreakdown = useMemo(() => {
    const entries = Object.entries(summary?.cohort.by_source_kind ?? {})
      .filter(([, n]) => n > 0)
      .sort((a, b) => b[1] - a[1]);
    return entries;
  }, [summary]);

  return (
    <div className="space-y-4">
      {/* Header actions */}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <label className="inline-flex items-center gap-1.5 text-xs text-gray-600 dark:text-gray-300 mr-1">
          <input
            type="checkbox"
            checked={autoRefresh}
            onChange={(e) => setAutoRefresh(e.target.checked)}
            className="rounded"
          />
          <Clock className="h-3.5 w-3.5" />
          Auto-refresh 60s
        </label>
        <div className="relative">
          <button
            type="button"
            onClick={() => { setColPickerOpen((v) => !v); setViewsMenuOpen(false); }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-gray-600 dark:text-gray-300 border border-gray-300 dark:border-neutral-600 rounded-lg hover:bg-gray-50 dark:hover:bg-neutral-700"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Columns
          </button>
          {colPickerOpen && (
            <div className="absolute right-0 mt-1 z-30 w-44 rounded-lg border border-gray-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 shadow-lg p-2 space-y-1">
              {COLUMN_DEFS.filter((c) => c.optional).map((c) => (
                <label key={c.key} className="flex items-center gap-2 text-xs text-gray-700 dark:text-gray-300">
                  <input
                    type="checkbox"
                    checked={!!visibleCols[c.key]}
                    onChange={(e) => setVisibleCols((prev) => ({ ...prev, [c.key]: e.target.checked }))}
                    className="rounded"
                  />
                  {c.label}
                </label>
              ))}
            </div>
          )}
        </div>
        <div className="relative">
          <button
            type="button"
            onClick={() => { setViewsMenuOpen((v) => !v); setColPickerOpen(false); }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-gray-600 dark:text-gray-300 border border-gray-300 dark:border-neutral-600 rounded-lg hover:bg-gray-50 dark:hover:bg-neutral-700"
          >
            <Bookmark className="h-3.5 w-3.5" />
            Views
          </button>
          {viewsMenuOpen && (
            <div className="absolute right-0 mt-1 z-30 w-56 rounded-lg border border-gray-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 shadow-lg p-2 space-y-1">
              {savedViews.length === 0 && (
                <p className="px-1 py-1 text-[11px] text-gray-500">No saved views yet.</p>
              )}
              {savedViews.map((v) => (
                <div key={v.name} className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => applyFilters(v.state)}
                    className="flex-1 text-left text-xs text-gray-700 dark:text-gray-300 hover:text-violet-600 dark:hover:text-violet-400 truncate"
                  >
                    {v.name}
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteView(v.name)}
                    className="text-gray-400 hover:text-red-500"
                    title="Delete view"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={saveCurrentView}
                className="w-full mt-1 px-2 py-1 text-xs font-medium text-white bg-violet-600 rounded hover:bg-violet-700"
              >
                Save current filters…
              </button>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => fetchDashboard()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-gray-600 dark:text-gray-300 border border-gray-300 dark:border-neutral-600 rounded-lg hover:bg-gray-50 dark:hover:bg-neutral-700 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
        <a
          href={exportUrl}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-violet-600 rounded-lg hover:bg-violet-700"
        >
          <Download className="h-3.5 w-3.5" />
          Export CSV
        </a>
      </div>

      {error && (
        <div className="rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 p-3 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 flex-shrink-0 mt-0.5" />
          <p className="text-sm text-red-700 dark:text-red-400">{error}</p>
        </div>
      )}

      {notice && (
        <div className="rounded-lg bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300 flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)}><X className="h-3.5 w-3.5" /></button>
        </div>
      )}

      {/* Summary cards — 8 primary, 2 rows of 4 */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <SummaryCard label="Prospects" value={fmtNumber(summary?.cohort.total_prospects)} />
        <SummaryCard
          label="Needs Outreach"
          value={needsOutreach == null ? '—' : fmtNumber(needsOutreach)}
          hint="due now"
          highlight={(needsOutreach ?? 0) > 0}
        />
        <SummaryCard
          label="Outbound"
          value={fmtNumber(summary?.activity.outbound_touches)}
          hint={`${rangeDays}d`}
        />
        <SummaryCard
          label="Calls"
          value={fmtNumber(summary?.activity.outbound_channels.phone)}
          hint={`${rangeDays}d`}
        />
        <SummaryCard
          label="Claims Pending"
          value={fmtNumber(summary?.cohort.claims_pending)}
        />
        <SummaryCard
          label="Claim→Conv Rate"
          value={summary?.claim_cohort.claim_to_converted_rate == null
            ? '—'
            : `${Math.round(summary.claim_cohort.claim_to_converted_rate * 100)}%`}
          hint="global cohort"
        />
        <SummaryCard
          label="Views"
          value={fmtNumber(summary?.activity.total_views)}
          hint={`${rangeDays}d`}
        />
        <SummaryCard
          label="CTR"
          value={summary?.activity.ctr_percent == null ? '—' : `${summary.activity.ctr_percent}%`}
          hint={`${rangeDays}d`}
        />
      </div>

      {/* Secondary strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
        <SecondaryStat
          label="Inbound"
          value={fmtNumber(summary?.activity.inbound_touches)}
          active={inboundOnly}
          onClick={() => setInboundOnly((v) => !v)}
          title="Click to show only rows with inbound touches on this page"
        />
        <SecondaryStat label="Emails" value={fmtNumber(summary?.activity.outbound_channels.email)} />
        <SecondaryStat label="SMS" value={fmtNumber(summary?.activity.outbound_channels.sms)} />
        <SecondaryStat label="WhatsApp" value={fmtNumber(summary?.activity.outbound_channels.whatsapp)} />
        <SecondaryStat label="Messenger" value={fmtNumber(summary?.activity.outbound_channels.messenger)} />
        <SecondaryStat label="Avg Dwell" value={fmtDwell(summary?.activity.avg_dwell_seconds)} />
        <SecondaryStat label="QR Scans" value={fmtNumber(summary?.activity.qr_scans)} />
        <SecondaryStat label="Active Campaigns" value={fmtNumber(summary?.pipeline.active_campaigns)} />
        <SecondaryStat label="Paid Subscriptions" value={fmtNumber(summary?.pipeline.paid_subscriptions)} />
        <SecondaryStat label="MRR" value={summary ? fmtCurrencyCents(summary.pipeline.mrr_cents) : '—'} />
      </div>

      {/* Follow-ups awareness — every owed next touch across the campaign
          rollups, the queue cadence, and the cascade announce-silence rule. */}
      {worklist && (
        <Link
          href="/settings/admin/marketing-ops/follow-ups"
          className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-gray-200 bg-white px-4 py-2.5 hover:border-blue-300 dark:border-neutral-700 dark:bg-neutral-800"
        >
          <span className="text-[10px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
            Follow-ups
          </span>
          <span className={`text-xs font-medium ${worklist.counts.overdue > 0 ? 'text-red-600 dark:text-red-400' : 'text-gray-600 dark:text-gray-300'}`}>
            {worklist.counts.overdue} overdue
          </span>
          <span className={`text-xs font-medium ${worklist.counts.dueToday > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-gray-600 dark:text-gray-300'}`}>
            {worklist.counts.dueToday} due today
          </span>
          <span className="text-xs text-gray-600 dark:text-gray-300">
            {worklist.counts.upcoming} upcoming · 7d
          </span>
          {worklist.counts.silentAnnounces > 0 && (
            <span className="text-xs text-teal-700 dark:text-teal-300">
              {worklist.counts.silentAnnounces} silent announce{worklist.counts.silentAnnounces !== 1 ? 's' : ''}
            </span>
          )}
          <span className="ml-auto inline-flex items-center gap-1 text-[10px] text-gray-400">
            Open worklist <ExternalLink className="h-3 w-3" />
          </span>
        </Link>
      )}

      {/* Trend strip + source attribution */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        <div className="lg:col-span-2 bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-3">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-xs font-semibold text-gray-700 dark:text-gray-300">30-day trend (daily snapshots)</h3>
            <span className="text-[10px] text-gray-400 dark:text-gray-500">updated 02:00 UTC</span>
          </div>
          {trends.length === 0 ? (
            <p className="text-[11px] text-gray-500 dark:text-gray-400 py-4 text-center">
              No snapshots yet — trend history builds daily at 02:00 UTC.
            </p>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <TrendSparkline label="Prospects" points={trends.map((t) => t.total_prospects)} color="#7c3aed" />
              <TrendSparkline label="Outbound" points={trends.map((t) => t.outbound_touches)} color="#0d9488" />
              <TrendSparkline label="Inbound" points={trends.map((t) => t.inbound_touches)} color="#2563eb" />
              <TrendSparkline label="Views" points={trends.map((t) => t.total_views)} color="#d97706" />
            </div>
          )}
        </div>
        <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-3">
          <h3 className="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-2">Source attribution</h3>
          {sourceBreakdown.length === 0 ? (
            <p className="text-[11px] text-gray-500 dark:text-gray-400">No prospects in scope.</p>
          ) : (
            <div className="space-y-1">
              {sourceBreakdown.map(([src, n]) => {
                const max = sourceBreakdown[0]?.[1] || 1;
                return (
                  <button
                    key={src}
                    type="button"
                    onClick={() => setSourceKind(sourceKind === src ? '' : src)}
                    className={`w-full text-left group ${sourceKind === src ? 'ring-1 ring-violet-400 rounded' : ''}`}
                    title="Filter by this source"
                  >
                    <div className="flex items-center justify-between text-[11px] text-gray-600 dark:text-gray-300">
                      <span>{SOURCE_LABELS[src] ?? src}</span>
                      <span className="font-medium">{n}</span>
                    </div>
                    <div className="h-1.5 rounded bg-gray-100 dark:bg-neutral-700 overflow-hidden">
                      <div
                        className="h-full bg-violet-500 group-hover:bg-violet-600"
                        style={{ width: `${Math.max(4, Math.round((n / max) * 100))}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Filter bar */}
      <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-3">
        <div className="flex flex-wrap items-end gap-2">
          <FilterSelect label="Date" value={String(rangeDays)} onChange={(v) => setRangeDays(Number(v) || 30)}>
            <option value="7">Last 7d</option>
            <option value="30">Last 30d</option>
            <option value="90">Last 90d</option>
          </FilterSelect>
          <FilterSelect label="Preset" value={preset} onChange={setPreset}>
            <option value="">All</option>
            {PRESET_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </FilterSelect>
          <FilterSelect label="Source" value={sourceKind} onChange={setSourceKind}>
            <option value="">All</option>
            {SOURCE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </FilterSelect>
          <FilterSelect label="Status" value={status} onChange={setStatus}>
            <option value="">All</option>
            {STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </FilterSelect>
          <FilterSelect label="Category" value={categoryFilter} onChange={setCategoryFilter}>
            <option value="">All</option>
            {categoryOptions.map((c) => <option key={c} value={c}>{c}</option>)}
          </FilterSelect>
          <FilterSelect label="City/State" value={cityFilter} onChange={setCityFilter}>
            <option value="">All</option>
            {cityOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </FilterSelect>
          <FilterSelect label="Claim" value={claimStatus} onChange={setClaimStatus}>
            <option value="">All</option>
            {CLAIM_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </FilterSelect>
          <FilterSelect label="Assigned" value={assignedTo} onChange={setAssignedTo}>
            <option value="">All</option>
            <option value="me">Me</option>
            <option value="unassigned">Unassigned</option>
          </FilterSelect>
          <form
            className="flex items-end gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              setSearch(searchInput.trim());
            }}
          >
            <label className="block">
              <span className="block text-[10px] font-medium text-gray-500 dark:text-gray-400 mb-1">
                Search <span className="text-gray-400">( / )</span>
              </span>
              <input
                ref={searchInputRef}
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Business, city, email, phone"
                className="w-44 px-2 py-1.5 text-xs border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white"
              />
            </label>
            <button
              type="submit"
              className="px-2.5 py-1.5 text-xs font-medium text-white bg-violet-600 rounded-lg hover:bg-violet-700"
            >
              Apply
            </button>
          </form>
          {(sourceKind || status || claimStatus || assignedTo || preset || search || inboundOnly || categoryFilter || cityFilter || rangeDays !== 30) && (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-gray-600 dark:text-gray-300 border border-gray-300 dark:border-neutral-600 rounded-lg hover:bg-gray-50 dark:hover:bg-neutral-700"
            >
              <X className="h-3.5 w-3.5" />
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Bulk action bar */}
      {selectedIds.size > 0 && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-violet-200 dark:border-violet-800 bg-violet-50 dark:bg-violet-900/20 px-3 py-2 text-xs text-violet-800 dark:text-violet-200">
          <span>{selectedIds.size} selected</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setBulkOpen(true)}
              className="px-2.5 py-1 text-xs font-medium text-white bg-violet-600 rounded hover:bg-violet-700"
            >
              Log touch for selected
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="px-2 py-1 text-xs text-violet-700 dark:text-violet-300 hover:underline"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Table (desktop) */}
      <div className="hidden md:block bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-gray-200 dark:border-neutral-700 text-left text-gray-500 dark:text-gray-400">
                <th className="px-2 py-2 w-8">
                  <input
                    type="checkbox"
                    checked={allPageSelected}
                    onChange={toggleSelectAll}
                    className="rounded"
                    title="Select all rows on this page"
                  />
                </th>
                {visibleSortColumns.map((c) => (
                  <th key={c.key} className="px-3 py-2 font-medium whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleSort(c.key)}
                      className="inline-flex items-center gap-1 hover:text-gray-800 dark:hover:text-gray-200"
                    >
                      {c.label}
                      {sort === c.key && (order === 'asc'
                        ? <ChevronUp className="h-3 w-3" />
                        : <ChevronDown className="h-3 w-3" />)}
                    </button>
                  </th>
                ))}
                <th className="px-3 py-2 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading && !data ? (
                <tr>
                  <td colSpan={visibleSortColumns.length + 2} className="px-3 py-10 text-center">
                    <Loader2 className="h-5 w-5 animate-spin text-gray-400 mx-auto" />
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={visibleSortColumns.length + 2} className="px-3 py-10 text-center text-gray-500">
                    No prospects match the current filters.
                  </td>
                </tr>
              ) : rows.map((r) => {
                const overdue = r.next_touch_at != null && new Date(r.next_touch_at) <= new Date();
                return (
                  <tr
                    key={r.prospect_id}
                    className="border-b border-gray-100 dark:border-neutral-700/70 hover:bg-gray-50 dark:hover:bg-neutral-700/30 cursor-pointer"
                    onClick={() => openTimeline(r)}
                  >
                    <td className="px-2 py-2" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={selectedIds.has(r.prospect_id)}
                        onChange={() => toggleSelect(r.prospect_id)}
                        className="rounded"
                      />
                    </td>
                    {visibleCols.business_name && (
                      <td className="px-3 py-2">
                        <div className="font-medium text-gray-900 dark:text-white">
                          {r.business_name || r.title || 'Untitled prospect'}
                        </div>
                        <div className="text-[10px] text-gray-500">
                          {r.inbound_touches_total > 0 && (
                            <span className="inline-flex items-center gap-0.5 text-blue-600 dark:text-blue-400 mr-2">
                              <Inbox className="h-3 w-3" /> {r.inbound_touches_total} inbound
                            </span>
                          )}
                          {r.sibling_count > 0 && <span>{r.sibling_count} sibling{r.sibling_count !== 1 ? 's' : ''}</span>}
                        </div>
                      </td>
                    )}
                    {visibleCols.category && (
                      <td className="px-3 py-2 text-gray-600 dark:text-gray-400">{r.category ?? '—'}</td>
                    )}
                    {visibleCols.city && (
                      <td className="px-3 py-2 text-gray-600 dark:text-gray-400">
                        {[r.city, r.state].filter(Boolean).join(', ') || '—'}
                      </td>
                    )}
                    {visibleCols.source_kind && (
                      <td className="px-3 py-2">
                        <span className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-medium ${SOURCE_CHIP[r.source_kind] ?? 'bg-gray-100 text-gray-700 dark:bg-neutral-700 dark:text-gray-300'}`}>
                          {SOURCE_LABELS[r.source_kind] ?? r.source_kind}
                        </span>
                      </td>
                    )}
                    {visibleCols.status && (
                      <td className="px-3 py-2">
                        <span className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-medium ${STATUS_CHIP[r.status] ?? STATUS_CHIP.queued}`}>
                          {STATUS_LABELS[r.status] ?? r.status}
                        </span>
                      </td>
                    )}
                    {visibleCols.last_contact_at && (
                      <td className="px-3 py-2 text-gray-600 dark:text-gray-400 whitespace-nowrap">
                        {r.last_contact_at ? (
                          <>
                            <div>{formatDate(r.last_contact_at)}</div>
                            <div className="text-[10px] text-gray-500">{channelLabel(r.last_contact_channel)}</div>
                          </>
                        ) : '—'}
                      </td>
                    )}
                    {visibleCols.next_touch_at && (
                      <td className={`px-3 py-2 whitespace-nowrap ${overdue ? 'text-red-600 dark:text-red-400 font-medium' : 'text-gray-600 dark:text-gray-400'}`}>
                        {r.next_touch_at ? formatDate(r.next_touch_at) : '—'}
                      </td>
                    )}
                    {visibleCols.claim_status && (
                      <td className="px-3 py-2">
                        {r.claim_status ? (
                          <span className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-medium ${CLAIM_CHIP[r.claim_status] ?? CLAIM_CHIP.withdrawn}`}>
                            {r.claim_status}
                          </span>
                        ) : <span className="text-gray-400">—</span>}
                      </td>
                    )}
                    {visibleCols.views_30d && (
                      <td className="px-3 py-2 text-gray-600 dark:text-gray-400">{fmtNumber(r.views_30d)}</td>
                    )}
                    <td className="px-3 py-2 text-right whitespace-nowrap">
                      <ProspectActionButtons
                        row={r}
                        showTimeline
                        onOpenTimeline={() => openTimeline(r)}
                        onLogInbound={() => openInboundModal(r)}
                        onEmailSent={async () => {
                          await fetchDashboard();
                          if (drawerRow?.prospect_id === r.prospect_id) await refreshTimeline(r.prospect_id);
                        }}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-t border-gray-200 dark:border-neutral-700 text-xs text-gray-600 dark:text-gray-400">
          <div>
            {data ? (
              <>
                Showing {data.prospects.length === 0 ? 0 : (data.pagination.page - 1) * data.pagination.page_size + 1}
                {'–'}
                {Math.min(data.pagination.page * data.pagination.page_size, data.pagination.total)}
                {' of '}
                {fmtNumber(data.pagination.total)}
              </>
            ) : '—'}
          </div>
          <div className="flex items-center gap-2">
            <label className="inline-flex items-center gap-1">
              Rows
              <select
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                className="px-1.5 py-1 text-xs border border-gray-300 dark:border-neutral-600 rounded bg-white dark:bg-neutral-900 text-gray-900 dark:text-white"
              >
                {[25, 50, 100, 200].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1}
              className="px-2 py-1 border border-gray-300 dark:border-neutral-600 rounded disabled:opacity-40"
            >
              Prev
            </button>
            <span>
              Page {data?.pagination.page ?? page} / {data?.pagination.total_pages ?? 1}
            </span>
            <button
              type="button"
              onClick={() => setPage((p) => p + 1)}
              disabled={!data || page >= data.pagination.total_pages}
              className="px-2 py-1 border border-gray-300 dark:border-neutral-600 rounded disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Mobile card stack */}
      <div className="md:hidden space-y-2">
        {rows.length === 0 ? (
          <p className="text-center text-xs text-gray-500 py-6">No prospects match the current filters.</p>
        ) : rows.map((r) => {
          const overdue = r.next_touch_at != null && new Date(r.next_touch_at) <= new Date();
          return (
            <div
              key={r.prospect_id}
              className="rounded-lg border border-gray-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 p-3"
              onClick={() => openTimeline(r)}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-medium text-sm text-gray-900 dark:text-white truncate">
                    {r.business_name || r.title || 'Untitled prospect'}
                  </div>
                  <div className="text-[10px] text-gray-500">
                    {[r.city, r.state].filter(Boolean).join(', ')}
                  </div>
                </div>
                <span className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-medium flex-shrink-0 ${STATUS_CHIP[r.status] ?? STATUS_CHIP.queued}`}>
                  {STATUS_LABELS[r.status] ?? r.status}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] text-gray-600 dark:text-gray-400">
                <span className={`rounded px-1.5 py-0.5 font-medium ${SOURCE_CHIP[r.source_kind] ?? 'bg-gray-100 text-gray-700 dark:bg-neutral-700 dark:text-gray-300'}`}>
                  {SOURCE_LABELS[r.source_kind] ?? r.source_kind}
                </span>
                {r.claim_status && (
                  <span className={`rounded px-1.5 py-0.5 font-medium ${CLAIM_CHIP[r.claim_status] ?? CLAIM_CHIP.withdrawn}`}>
                    {r.claim_status}
                  </span>
                )}
                {r.next_touch_at && (
                  <span className={overdue ? 'text-red-600 dark:text-red-400 font-medium' : ''}>
                    Next: {formatDate(r.next_touch_at)}
                  </span>
                )}
                {r.inbound_touches_total > 0 && (
                  <span className="text-blue-600 dark:text-blue-400">{r.inbound_touches_total} inbound</span>
                )}
              </div>
              <div className="mt-2 flex items-center gap-2">
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); openTimeline(r); }}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-medium text-gray-600 dark:text-gray-300 border border-gray-300 dark:border-neutral-600 rounded"
                >
                  <Eye className="h-3 w-3" /> Timeline
                </button>
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); openInboundModal(r); }}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-900/30 border border-blue-200 dark:border-blue-700 rounded"
                >
                  <Inbox className="h-3 w-3" /> Log inbound
                </button>
                {r.seed_id && (r.seed_status === 'published' || r.seed_status === 'invited') && (
                  <span onClick={(e) => e.stopPropagation()} className="inline-flex">
                    <SeedAnnounceEmailAction
                      seedId={r.seed_id}
                      businessName={r.business_name}
                      label="Email"
                      className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-medium text-gray-600 dark:text-gray-300 border border-gray-300 dark:border-neutral-600 rounded"
                      onSent={async () => {
                        await fetchDashboard();
                        if (drawerRow?.prospect_id === r.prospect_id) await refreshTimeline(r.prospect_id);
                      }}
                    />
                  </span>
                )}
              </div>
            </div>
          );
        })}
        {/* Mobile pagination */}
        <div className="flex items-center justify-between text-xs text-gray-600 dark:text-gray-400 pt-1">
          <button
            type="button"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page <= 1}
            className="px-2 py-1 border border-gray-300 dark:border-neutral-600 rounded disabled:opacity-40"
          >
            Prev
          </button>
          <span>Page {data?.pagination.page ?? page} / {data?.pagination.total_pages ?? 1}</span>
          <button
            type="button"
            onClick={() => setPage((p) => p + 1)}
            disabled={!data || page >= data.pagination.total_pages}
            className="px-2 py-1 border border-gray-300 dark:border-neutral-600 rounded disabled:opacity-40"
          >
            Next
          </button>
        </div>
      </div>

      {/* Timeline drawer */}
      {drawerProspect && (
        <div className="fixed inset-0 z-40 flex justify-end bg-black/30" onClick={() => setDrawerRow(null)}>
          <aside
            className="w-full sm:w-[560px] h-full bg-white dark:bg-neutral-800 border-l border-gray-200 dark:border-neutral-700 overflow-y-auto p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 mb-2">
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-gray-900 dark:text-white truncate">
                  {drawerProspect.business_name || drawerProspect.title || 'Untitled prospect'}
                </h2>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                  {[drawerProspect.category, drawerProspect.city, drawerProspect.state].filter(Boolean).join(' · ')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerRow(null)}
                className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 flex-shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Same actions as the row, in the detail view */}
            <div className="mb-3">
              <ProspectActionButtons
                row={drawerProspect}
                size="sm"
                onLogInbound={() => openInboundModal(drawerProspect)}
                onEmailSent={async () => {
                  await fetchDashboard();
                  if (drawerRow?.prospect_id === drawerProspect.prospect_id) {
                    await refreshTimeline(drawerProspect.prospect_id);
                  }
                }}
              />
            </div>

            {/* Prospect detail + claim funnel */}
            <div className="mb-3 rounded-lg border border-gray-200 dark:border-neutral-700 p-3 space-y-2">
              <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-gray-600 dark:text-gray-400">
                <div><span className="text-gray-400">Phone:</span> {drawerProspect.phone ?? '—'}</div>
                <div><span className="text-gray-400">Email:</span> {drawerProspect.email ?? '—'}</div>
                <div><span className="text-gray-400">Website:</span> {drawerProspect.website ?? '—'}</div>
                <div><span className="text-gray-400">Listing:</span> {drawerProspect.listing_slug ?? '—'}</div>
                <div><span className="text-gray-400">Campaign stage:</span> {drawerProspect.campaign_stage ?? '—'}</div>
                <div><span className="text-gray-400">Pipeline:</span> {drawerProspect.campaign_pipeline ?? '—'}</div>
                <div><span className="text-gray-400">Touches:</span> {drawerProspect.total_touches} ({drawerProspect.inbound_touches_total} inbound)</div>
                <div><span className="text-gray-400">Last inbound:</span> {drawerProspect.last_inbound_at ? formatDate(drawerProspect.last_inbound_at) : '—'}</div>
              </div>
              {/* Claim funnel */}
              <div className="pt-2 border-t border-gray-100 dark:border-neutral-700">
                <div className="text-[10px] font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-1">
                  Claim funnel
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                  <FunnelStep label="Token" done={!!drawerProspect.claim_token_created_at} at={drawerProspect.claim_token_created_at} />
                  <span className="text-gray-300 dark:text-neutral-600">→</span>
                  <FunnelStep label="Submitted" done={!!drawerProspect.claim_submitted_at} at={drawerProspect.claim_submitted_at} />
                  <span className="text-gray-300 dark:text-neutral-600">→</span>
                  <FunnelStep label="Approved" done={!!drawerProspect.claim_approved_at} at={drawerProspect.claim_approved_at} />
                  <span className="text-gray-300 dark:text-neutral-600">→</span>
                  <FunnelStep label="Claimed" done={!!drawerProspect.seed_claimed_at} at={drawerProspect.seed_claimed_at} />
                </div>
              </div>
            </div>

            {timelineLoading && (
              <div className="flex items-center justify-center py-12">
                <RefreshCw className="h-5 w-5 animate-spin text-gray-400" />
              </div>
            )}
            {timelineError && !timelineLoading && (
              <div className="rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 p-3 text-xs text-red-700 dark:text-red-400">
                {timelineError}
              </div>
            )}
            {timeline && !timelineLoading && (
              <>
                <div className="mb-3 flex flex-wrap gap-3 text-[11px] text-gray-500 dark:text-gray-400">
                  <span>Total contacts: <b className="text-gray-800 dark:text-gray-200">{timeline.summary.total_events}</b></span>
                  <span>Last contact: <b className="text-gray-800 dark:text-gray-200">{timeline.summary.last_contact_at ? formatDate(timeline.summary.last_contact_at) : 'Never'}</b></span>
                  {timeline.summary.next_follow_up_at && (
                    <span>Next follow-up: <b className="text-gray-800 dark:text-gray-200">{formatDate(timeline.summary.next_follow_up_at)}</b></span>
                  )}
                </div>
                {timeline.events.length === 0 ? (
                  <p className="py-8 text-center text-xs text-gray-500">No communications logged for this prospect yet.</p>
                ) : (
                  <div className="space-y-2">
                    {timeline.events.map((event) => (
                      <EventRow
                        key={`${event.source}-${event.id}`}
                        event={event}
                        expanded={expandedEventId === event.id}
                        onToggle={() => setExpandedEventId(expandedEventId === event.id ? null : event.id)}
                      />
                    ))}
                  </div>
                )}
              </>
            )}
          </aside>
        </div>
      )}

      {/* Inbound touch modal (shared ProspectTouchLogModal in inbound mode) */}
      {inboundEntry && (
        <ProspectTouchLogModal
          entry={inboundEntry}
          initialDirection="inbound"
          onClose={() => setInboundEntry(null)}
          onLogged={async () => {
            const prospectId = inboundEntry.id;
            setInboundEntry(null);
            setNotice('Inbound touch logged.');
            await fetchDashboard();
            if (drawerRow?.prospect_id === prospectId) await refreshTimeline(prospectId);
          }}
        />
      )}

      {/* Bulk log modal */}
      {bulkOpen && (
        <BulkLogModal
          rows={selectedRows}
          onClose={() => setBulkOpen(false)}
          onDone={(ok, failed) => {
            setBulkOpen(false);
            setSelectedIds(new Set());
            setNotice(failed > 0 ? `Logged ${ok} touch${ok !== 1 ? 'es' : ''}, ${failed} failed.` : `Logged ${ok} touch${ok !== 1 ? 'es' : ''}.`);
            fetchDashboard();
            if (drawerRow) refreshTimeline(drawerRow.prospect_id);
          }}
        />
      )}
    </div>
  );
}

// ─── Sub-components ──────────────────────────────────────────────────────

function SummaryCard({
  label,
  value,
  hint,
  highlight,
}: {
  label: string;
  value: string;
  hint?: string;
  highlight?: boolean;
}) {
  return (
    <div className="rounded-xl border border-gray-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-3 py-2.5">
      <div className="text-[10px] font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">{label}</div>
      <div className={`mt-0.5 text-lg font-semibold ${highlight ? 'text-amber-600 dark:text-amber-400' : 'text-gray-900 dark:text-white'}`}>
        {value}
      </div>
      {hint && <div className="text-[10px] text-gray-400 dark:text-gray-500">{hint}</div>}
    </div>
  );
}

function SecondaryStat({
  label,
  value,
  active,
  onClick,
  title,
}: {
  label: string;
  value: string;
  active?: boolean;
  onClick?: () => void;
  title?: string;
}) {
  const className = `rounded-lg border px-2.5 py-1.5 text-left ${
    active
      ? 'border-blue-400 bg-blue-50 dark:bg-blue-900/30'
      : 'border-gray-200 dark:border-neutral-700 bg-white dark:bg-neutral-800'
  } ${onClick ? 'hover:border-blue-300 cursor-pointer' : ''}`;
  const inner = (
    <>
      <div className="text-[9px] font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">{label}</div>
      <div className="text-sm font-semibold text-gray-900 dark:text-white">{value}</div>
    </>
  );
  return onClick ? (
    <button type="button" onClick={onClick} className={className} title={title}>{inner}</button>
  ) : (
    <div className={className}>{inner}</div>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="block text-[10px] font-medium text-gray-500 dark:text-gray-400 mb-1">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="px-2 py-1.5 text-xs border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white"
      >
        {children}
      </select>
    </label>
  );
}

function ProspectActionButtons({
  row,
  size = 'xs',
  showTimeline = false,
  onOpenTimeline,
  onLogInbound,
  onEmailSent,
}: {
  row: GtmProspectRow;
  size?: 'xs' | 'sm';
  showTimeline?: boolean;
  onOpenTimeline?: () => void;
  onLogInbound: () => void;
  onEmailSent: () => void | Promise<void>;
}) {
  const btn = size === 'sm'
    ? 'inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded border'
    : 'inline-flex items-center gap-1 px-1.5 py-1 text-[10px] font-medium rounded border';
  const neutral = 'text-gray-600 dark:text-gray-300 border-gray-300 dark:border-neutral-600 hover:bg-gray-50 dark:hover:bg-neutral-700';
  return (
    <div className="inline-flex flex-wrap items-center gap-1" onClick={(e) => e.stopPropagation()}>
      {showTimeline && (
        <button
          type="button"
          onClick={onOpenTimeline}
          className={`${btn} ${neutral}`}
          title="Open timeline"
        >
          <Eye className="h-3 w-3" />
        </button>
      )}
      <button
        type="button"
        onClick={onLogInbound}
        className={`${btn} text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-900/30 border-blue-200 dark:border-blue-700 hover:bg-blue-100 dark:hover:bg-blue-900/50`}
        title="Log inbound reply"
      >
        <Inbox className="h-3 w-3" />
        Log inbound
      </button>
      {row.seed_id && (row.seed_status === 'published' || row.seed_status === 'invited') && (
        <SeedAnnounceEmailAction
          seedId={row.seed_id}
          businessName={row.business_name}
          label="Email"
          className={`${btn} ${neutral}`}
          onSent={onEmailSent}
        />
      )}
      <Link
        href={`/settings/admin/marketing-ops/communications?prospect=${encodeURIComponent(row.prospect_id)}`}
        className={`${btn} ${neutral}`}
        title="Open in Prospect Communications (log outbound contact)"
      >
        <ExternalLink className="h-3 w-3" />
      </Link>
      <Link
        href={`/settings/admin/marketing-ops/communications?prospect=${encodeURIComponent(row.prospect_id)}&compose=1`}
        className={`${btn} text-violet-700 dark:text-violet-300 border-violet-300 dark:border-violet-700 hover:bg-violet-50 dark:hover:bg-violet-900/20`}
        title="Compose a message from this prospect's fragments"
      >
        Compose
      </Link>
    </div>
  );
}

function FunnelStep({ label, done, at }: { label: string; done: boolean; at: string | null }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 ${
        done
          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300'
          : 'bg-gray-100 text-gray-400 dark:bg-neutral-700 dark:text-gray-500'
      }`}
      title={at ? `${label}: ${new Date(at).toLocaleString()}` : `${label}: not yet`}
    >
      {done && <Check className="h-2.5 w-2.5" />}
      {label}
    </span>
  );
}

function TrendSparkline({ label, points, color }: { label: string; points: number[]; color: string }) {
  const w = 120;
  const h = 30;
  const latest = points.length ? points[points.length - 1] : null;
  const min = points.length ? Math.min(...points) : 0;
  const max = points.length ? Math.max(...points) : 1;
  const range = max - min || 1;
  const coords = points.map((p, i) => {
    const x = points.length <= 1 ? w : (i / (points.length - 1)) * w;
    const y = h - ((p - min) / range) * (h - 4) - 2;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
  return (
    <div>
      <div className="flex items-baseline justify-between text-[10px] text-gray-500 dark:text-gray-400">
        <span>{label}</span>
        <span className="font-semibold text-gray-800 dark:text-gray-200">{latest == null ? '—' : latest.toLocaleString()}</span>
      </div>
      {points.length < 2 ? (
        <div className="h-[30px] flex items-center text-[10px] text-gray-400">Need 2+ days</div>
      ) : (
        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-[30px]" preserveAspectRatio="none">
          <polyline
            fill="none"
            stroke={color}
            strokeWidth="1.5"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={coords}
          />
        </svg>
      )}
    </div>
  );
}

function BulkLogModal({
  rows,
  onClose,
  onDone,
}: {
  rows: GtmProspectRow[];
  onClose: () => void;
  onDone: (ok: number, failed: number) => void;
}) {
  const [direction, setDirection] = useState<'outbound' | 'inbound'>('outbound');
  const [outboundChannel, setOutboundChannel] = useState<'call' | 'email' | 'sms' | 'whatsapp' | 'other'>('call');
  const [outboundOutcome, setOutboundOutcome] = useState('');
  const [inboundChannel, setInboundChannel] = useState<'phone' | 'email' | 'sms' | 'form' | 'website' | 'social' | 'whatsapp' | 'messenger' | 'other'>('phone');
  const [inboundOutcome, setInboundOutcome] = useState<'interested' | 'not_interested' | 'question' | 'callback_requested' | 'opt_out' | 'spam' | 'other'>('interested');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (rows.length === 0) return;
    setBusy(true);
    setError(null);
    let ok = 0;
    let failed = 0;
    for (const r of rows) {
      try {
        if (direction === 'inbound') {
          await marketingOpsService.logInboundTouch(r.prospect_id, {
            channel: inboundChannel,
            outcome: inboundOutcome,
            message: notes.trim() || null,
          });
        } else {
          await marketingOpsService.logProspectTouch(r.prospect_id, {
            channel: outboundChannel,
            outcome: (outboundOutcome || undefined) as any,
            notes: notes.trim() || undefined,
          });
        }
        ok += 1;
      } catch {
        failed += 1;
      }
    }
    setBusy(false);
    onDone(ok, failed);
  };

  return (
    <div
      className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4"
      onClick={() => !busy && onClose()}
    >
      <div
        className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-6 max-w-md w-full max-h-[90vh] overflow-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 mb-3">
          <div>
            <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
              Log touch for {rows.length} selected
            </h3>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              Applies the same touch to every selected prospect.
            </p>
          </div>
          <button onClick={onClose} disabled={busy} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200">
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="mb-3 rounded-md bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 px-3 py-2 text-xs text-red-700 dark:text-red-400">
            {error}
          </div>
        )}

        <div className="mb-3 inline-flex rounded-lg border border-gray-300 dark:border-neutral-600 overflow-hidden">
          <button
            type="button"
            onClick={() => setDirection('outbound')}
            className={`px-2.5 py-1 text-xs font-medium ${direction === 'outbound' ? 'bg-teal-600 text-white' : 'text-gray-600 dark:text-gray-300'}`}
          >
            Outbound
          </button>
          <button
            type="button"
            onClick={() => setDirection('inbound')}
            className={`px-2.5 py-1 text-xs font-medium ${direction === 'inbound' ? 'bg-blue-600 text-white' : 'text-gray-600 dark:text-gray-300'}`}
          >
            Inbound
          </button>
        </div>

        {direction === 'outbound' ? (
          <>
            <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Channel</label>
            <select
              value={outboundChannel}
              onChange={(e) => setOutboundChannel(e.target.value as any)}
              className="w-full mb-3 px-2 py-1.5 text-xs border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white"
            >
              {(['call', 'email', 'sms', 'whatsapp', 'other'] as const).map((c) => (
                <option key={c} value={c}>{c === 'whatsapp' ? 'WhatsApp' : c}</option>
              ))}
            </select>
            <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Outcome</label>
            <select
              value={outboundOutcome}
              onChange={(e) => setOutboundOutcome(e.target.value)}
              className="w-full mb-3 px-2 py-1.5 text-xs border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white"
            >
              <option value="">— logged only —</option>
              <option value="connected">connected</option>
              <option value="no_answer">no answer</option>
              <option value="voicemail">voicemail</option>
              <option value="not_interested">not interested</option>
            </select>
          </>
        ) : (
          <>
            <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Channel</label>
            <select
              value={inboundChannel}
              onChange={(e) => setInboundChannel(e.target.value as any)}
              className="w-full mb-3 px-2 py-1.5 text-xs border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white"
            >
              {(['phone', 'email', 'sms', 'form', 'website', 'social', 'whatsapp', 'messenger', 'other'] as const).map((c) => (
                <option key={c} value={c}>{c === 'whatsapp' ? 'WhatsApp' : c}</option>
              ))}
            </select>
            <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Outcome</label>
            <select
              value={inboundOutcome}
              onChange={(e) => setInboundOutcome(e.target.value as any)}
              className="w-full mb-3 px-2 py-1.5 text-xs border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white"
            >
              {(['interested', 'not_interested', 'question', 'callback_requested', 'opt_out', 'spam', 'other'] as const).map((c) => (
                <option key={c} value={c}>{c.replace(/_/g, ' ')}</option>
              ))}
            </select>
          </>
        )}

        <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Notes</label>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={3}
          className="w-full mb-4 px-2 py-1.5 text-xs border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white"
        />

        <div className="flex justify-end gap-2">
          <button
            onClick={onClose}
            disabled={busy}
            className="px-3 py-1.5 text-xs font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-neutral-700 rounded-lg"
          >
            Cancel
          </button>
          <button
            onClick={submit}
            disabled={busy || rows.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-violet-600 rounded-lg hover:bg-violet-700 disabled:opacity-50"
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
            Log {rows.length}
          </button>
        </div>
      </div>
    </div>
  );
}
