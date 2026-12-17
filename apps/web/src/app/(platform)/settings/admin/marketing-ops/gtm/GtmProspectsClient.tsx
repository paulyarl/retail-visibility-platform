'use client';

/**
 * GtmProspectsClient — GTM prospect dashboard
 * (docs/LocalBiz/GTM_PROSPECT_DASHBOARD_SPEC.md).
 *
 * Summary cards + server-filtered/sorted/paged prospect table + timeline
 * drawer (shared ProspectTimelineEvents rows) + inbound-touch capture via
 * the shared ProspectTouchLogModal (inbound direction).
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import {
  RefreshCw, Download, AlertTriangle, Loader2, Eye, Inbox,
  ChevronUp, ChevronDown, X, ExternalLink,
} from 'lucide-react';
import marketingOpsService, {
  type GtmDashboardResponse,
  type GtmProspectRow,
  type GtmSummary,
  type ProspectStatus,
  type ProspectTimeline,
} from '@/services/MarketingOpsService';
import ProspectTouchLogModal, { type ProspectTouchEntry } from '@/components/marketing-ops/ProspectTouchLogModal';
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

const SORT_COLUMNS: { key: string; label: string; className?: string }[] = [
  { key: 'business_name', label: 'Business' },
  { key: 'category', label: 'Category', className: 'hidden lg:table-cell' },
  { key: 'city', label: 'City/State', className: 'hidden md:table-cell' },
  { key: 'source_kind', label: 'Source', className: 'hidden md:table-cell' },
  { key: 'status', label: 'Status' },
  { key: 'last_contact_at', label: 'Last Touch' },
  { key: 'next_touch_at', label: 'Next Action' },
  { key: 'claim_status', label: 'Claim Stage', className: 'hidden md:table-cell' },
  { key: 'views_30d', label: 'Views 30d', className: 'hidden lg:table-cell' },
];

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

export default function GtmProspectsClient() {
  const [data, setData] = useState<GtmDashboardResponse | null>(null);
  const [needsOutreach, setNeedsOutreach] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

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

  // Timeline drawer
  const [drawerRow, setDrawerRow] = useState<GtmProspectRow | null>(null);
  const [timeline, setTimeline] = useState<ProspectTimeline | null>(null);
  const [timelineLoading, setTimelineLoading] = useState(false);
  const [timelineError, setTimelineError] = useState<string | null>(null);
  const [expandedEventId, setExpandedEventId] = useState<string | null>(null);

  // Inbound modal
  const [inboundEntry, setInboundEntry] = useState<ProspectTouchEntry | null>(null);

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
      const [res, needsRes] = await Promise.all([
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
      ]);
      setData(res);
      setNeedsOutreach(needsRes?.pagination?.total ?? 0);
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
  }, [rangeDays, sourceKind, status, claimStatus, assignedTo, preset, search, pageSize, sort, order]);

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
  };

  const summary: GtmSummary | null = data?.summary ?? null;
  const rows = useMemo(() => {
    const all = data?.prospects ?? [];
    return inboundOnly ? all.filter((r) => r.inbound_touches_total > 0) : all;
  }, [data, inboundOnly]);

  const exportUrl = marketingOpsService.gtmDashboardExportUrl({
    ...baseParams,
    sort,
    order,
  });

  const channelLabel = (ch: string | null) => (ch ? CHANNEL_LABELS[ch] ?? ch : '—');

  return (
    <div className="space-y-4">
      {/* Header actions */}
      <div className="flex flex-wrap items-center justify-end gap-2">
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
              <span className="block text-[10px] font-medium text-gray-500 dark:text-gray-400 mb-1">Search</span>
              <input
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
          {(sourceKind || status || claimStatus || assignedTo || preset || search || inboundOnly || rangeDays !== 30) && (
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

      {/* Table */}
      <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-xs">
            <thead>
              <tr className="border-b border-gray-200 dark:border-neutral-700 text-left text-gray-500 dark:text-gray-400">
                {SORT_COLUMNS.map((c) => (
                  <th key={c.key} className={`px-3 py-2 font-medium whitespace-nowrap ${c.className ?? ''}`}>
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
                  <td colSpan={SORT_COLUMNS.length + 1} className="px-3 py-10 text-center">
                    <Loader2 className="h-5 w-5 animate-spin text-gray-400 mx-auto" />
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={SORT_COLUMNS.length + 1} className="px-3 py-10 text-center text-gray-500">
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
                    <td className="px-3 py-2 hidden lg:table-cell text-gray-600 dark:text-gray-400">{r.category ?? '—'}</td>
                    <td className="px-3 py-2 hidden md:table-cell text-gray-600 dark:text-gray-400">
                      {[r.city, r.state].filter(Boolean).join(', ') || '—'}
                    </td>
                    <td className="px-3 py-2 hidden md:table-cell">
                      <span className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-medium ${SOURCE_CHIP[r.source_kind] ?? 'bg-gray-100 text-gray-700 dark:bg-neutral-700 dark:text-gray-300'}`}>
                        {SOURCE_LABELS[r.source_kind] ?? r.source_kind}
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      <span className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-medium ${STATUS_CHIP[r.status] ?? STATUS_CHIP.queued}`}>
                        {STATUS_LABELS[r.status] ?? r.status}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-gray-600 dark:text-gray-400 whitespace-nowrap">
                      {r.last_contact_at ? (
                        <>
                          <div>{formatDate(r.last_contact_at)}</div>
                          <div className="text-[10px] text-gray-500">{channelLabel(r.last_contact_channel)}</div>
                        </>
                      ) : '—'}
                    </td>
                    <td className={`px-3 py-2 whitespace-nowrap ${overdue ? 'text-red-600 dark:text-red-400 font-medium' : 'text-gray-600 dark:text-gray-400'}`}>
                      {r.next_touch_at ? formatDate(r.next_touch_at) : '—'}
                    </td>
                    <td className="px-3 py-2 hidden md:table-cell">
                      {r.claim_status ? (
                        <span className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-medium ${CLAIM_CHIP[r.claim_status] ?? CLAIM_CHIP.withdrawn}`}>
                          {r.claim_status}
                        </span>
                      ) : <span className="text-gray-400">—</span>}
                    </td>
                    <td className="px-3 py-2 hidden lg:table-cell text-gray-600 dark:text-gray-400">{fmtNumber(r.views_30d)}</td>
                    <td className="px-3 py-2 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); openTimeline(r); }}
                          className="inline-flex items-center gap-1 px-1.5 py-1 text-[10px] font-medium text-gray-600 dark:text-gray-300 border border-gray-300 dark:border-neutral-600 rounded hover:bg-gray-50 dark:hover:bg-neutral-700"
                          title="Open timeline"
                        >
                          <Eye className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setInboundEntry({
                              id: r.prospect_id,
                              business_name: r.business_name,
                              title: r.title,
                              seed_id: r.seed_id,
                              business_snapshot: { phone: r.phone, email: r.email, website: r.website },
                            });
                          }}
                          className="inline-flex items-center gap-1 px-1.5 py-1 text-[10px] font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-900/30 border border-blue-200 dark:border-blue-700 rounded hover:bg-blue-100 dark:hover:bg-blue-900/50"
                          title="Log inbound reply"
                        >
                          <Inbox className="h-3 w-3" />
                          Log inbound
                        </button>
                        <Link
                          href={`/settings/admin/marketing-ops/communications?prospect=${encodeURIComponent(r.prospect_id)}`}
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 px-1.5 py-1 text-[10px] font-medium text-gray-600 dark:text-gray-300 border border-gray-300 dark:border-neutral-600 rounded hover:bg-gray-50 dark:hover:bg-neutral-700"
                          title="Open in Prospect Communications (log outbound contact)"
                        >
                          <ExternalLink className="h-3 w-3" />
                        </Link>
                      </div>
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

      {/* Timeline drawer */}
      {drawerRow && (
        <div className="fixed inset-0 z-40 flex justify-end bg-black/30" onClick={() => setDrawerRow(null)}>
          <aside
            className="w-full sm:w-[560px] h-full bg-white dark:bg-neutral-800 border-l border-gray-200 dark:border-neutral-700 overflow-y-auto p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 mb-3">
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-gray-900 dark:text-white truncate">
                  {drawerRow.business_name || drawerRow.title || 'Untitled prospect'}
                </h2>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                  {[drawerRow.category, drawerRow.city, drawerRow.state].filter(Boolean).join(' · ')}
                </p>
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                <button
                  type="button"
                  onClick={() => setInboundEntry({
                    id: drawerRow.prospect_id,
                    business_name: drawerRow.business_name,
                    title: drawerRow.title,
                    seed_id: drawerRow.seed_id,
                    business_snapshot: { phone: drawerRow.phone, email: drawerRow.email, website: drawerRow.website },
                  })}
                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-900/30 border border-blue-200 dark:border-blue-700 rounded hover:bg-blue-100 dark:hover:bg-blue-900/50"
                >
                  <Inbox className="h-3 w-3" />
                  Log inbound
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerRow(null)}
                  className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
                >
                  <X className="h-4 w-4" />
                </button>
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
