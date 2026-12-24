'use client';

/**
 * ProspectCommunicationsClient — prospect-scoped communication history.
 *
 * Patterned after the openers / follow-ups workspaces: pick a prospect from
 * the selector, then read the full communication timeline. Unlike those
 * workspaces the timeline is prospect-scoped, not campaign-scoped, so it
 * spans the whole relationship — pre-campaign seed touches (calls made
 * before a campaign exists) through campaign outreach log rows, including
 * sibling campaigns.
 *
 * Read-only. Logging still happens on the campaign's Outreach card and the
 * queue's Log touch modal; this page is the at-a-glance history.
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import dynamic from 'next/dynamic';
import {
  RefreshCw, Phone, Mail, MessageSquare, MessageCircle, MapPin, Globe, Share2,
  Calendar, CheckCircle2, ChevronDown, ChevronRight, Clock, AlertTriangle,
  PlayCircle, Loader2, ShieldCheck, ClipboardList, PhoneCall, X, Filter, Plus,
} from 'lucide-react';
import Link from 'next/link';
import marketingOpsService, {
  ProspectSummary,
  ProspectTimeline,
  ProspectCommunicationEvent,
  Campaign,
} from '@/services/MarketingOpsService';
import ResolveVerificationModal from '@/components/marketing-ops/ResolveVerificationModal';
import VerificationBadge from '@/components/marketing-ops/VerificationBadge';
import LogContactModal from '@/components/marketing-ops/LogContactModal';
import ProspectComposerDrawer from '@/components/marketing-ops/ProspectComposerDrawer';

// Framework workspaces are heavy and campaign-scoped — mount them lazily
// (spec §3.5) so the timeline stays the fast default view.
const OpenerWorkspaceClient = dynamic(
  () => import('../openers/OpenerWorkspaceClient'),
  { ssr: false, loading: () => <div className="py-10 text-center text-xs text-gray-500">Loading openers workspace…</div> },
);
const FollowUpWorkspaceClient = dynamic(
  () => import('../follow-ups/FollowUpWorkspaceClient'),
  { ssr: false, loading: () => <div className="py-10 text-center text-xs text-gray-500">Loading follow-ups workspace…</div> },
);
import {
  CHANNEL_LABELS,
  CHANNEL_CHIP,
  channelIcon,
  formatDateTime,
  formatDate,
  formatDuration,
  EventRow,
} from '@/components/marketing-ops/ProspectTimelineEvents';
import ProspectTouchLogModal from '@/components/marketing-ops/ProspectTouchLogModal';
import SeedAnnounceEmailAction from '@/components/marketing-ops/SeedAnnounceEmailAction';
import TenantCommsActions from '@/components/crm/TenantCommsActions';
import directoryPresenceAdminService, {
  type SeedCascadeSummary,
} from '@/services/DirectoryPresenceAdminService';
import BusinessHoursEditor from '@/components/business-hours/BusinessHoursEditor';
import SelectorToolbar from '@/components/marketing-ops/SelectorToolbar';
import {
  sortProspects,
  PROSPECT_SORT_OPTIONS,
  type ProspectSortKey,
} from '@/lib/prospect-sort';
import {
  filterProspects,
  statusRank,
  type CampaignLinkage,
  type PgLens,
} from '@/lib/prospect-filters';
import {
  DAYS,
  type DayHours,
  EMPTY_HOURS,
  inferTimezoneFromState,
  parseHours,
  formatHoursForDisplay,
} from '@/lib/business-hours';

// ─── Labels ──────────────────────────────────────────────────────────────

const STATUS_LABELS: Record<string, string> = {
  intake: 'Intake',
  queued: 'Queued',
  verify_then_outreach: 'Verify',
  campaign_created: 'Campaign',
  dismissed: 'Dismissed',
  hold: 'Hold',
  in_thread: 'In thread',
};

const STATUS_CHIP: Record<string, string> = {
  queued: 'bg-gray-100 text-gray-700 dark:bg-neutral-700 dark:text-gray-300',
  verify_then_outreach: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300',
  campaign_created: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300',
  dismissed: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300',
  hold: 'bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300',
  in_thread: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300',
};

function prospectLabel(p: ProspectSummary): string {
  const name = p.business_name || p.title || 'Untitled prospect';
  const loc = [p.city, p.state].filter(Boolean).join(', ');
  return loc ? `${name} — ${loc}` : name;
}

// ─── Component ───────────────────────────────────────────────────────────

interface Props {
  /** Deep-link prefill (?prospect=<queueEntryId>). */
  initialProspectId?: string;
  /** Deep-link resolution (?seed=<seedId>) — resolves the queue-entry anchor. */
  initialSeedId?: string;
  /** Deep-link resolution (?campaign=<campaignId>) — resolves the anchor via
   *  processed campaign / seed link / siblings. */
  initialCampaignId?: string;
  /** Deep-link auto-open (?compose=1) — opens the Composer drawer once the
   *  prospect is resolved. */
  initialCompose?: boolean;
}

export default function ProspectCommunicationsClient({
  initialProspectId,
  initialSeedId,
  initialCampaignId,
  initialCompose,
}: Props) {
  const [prospects, setProspects] = useState<ProspectSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<ProspectSortKey>('name');
  // Segment filters — narrow the loaded list to the slice the operator wants
  // to work (a batch of prospects to read, and pick from, together).
  const [statusFilter, setStatusFilter] = useState('all');
  const [campaignFilter, setCampaignFilter] = useState<CampaignLinkage>('all');
  const [pgFilter, setPgFilter] = useState<PgLens>('');
  const [selectedId, setSelectedId] = useState('');

  const [timeline, setTimeline] = useState<ProspectTimeline | null>(null);
  const [timelineLoading, setTimelineLoading] = useState(false);
  const [timelineError, setTimelineError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // ─── Composer / drafts strip / framework tabs ────────────────────────
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerDraft, setComposerDraft] = useState<ProspectCommunicationEvent | null>(null);
  const [composerAutoOpened, setComposerAutoOpened] = useState(false);
  const [activeTab, setActiveTab] = useState<'timeline' | 'openers' | 'follow-ups'>('timeline');
  const [draftBusyId, setDraftBusyId] = useState<string | null>(null);

  // ─── Card actions — verify / resolve verification / log contact / log touch
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [resolveOpen, setResolveOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  // Campaign "Log contact" — the modal needs a full Campaign (contact channels
  // drive the available-channel list), so it's fetched on demand.
  const [logCampaign, setLogCampaign] = useState<Campaign | null>(null);
  const [logCampaignLoading, setLogCampaignLoading] = useState(false);

  // Pre-campaign "Log touch" — canonical seed touch (channel/outcome/notes),
  // via the shared ProspectTouchLogModal (shows the prospect's resolved
  // contact channels — phone, email, website, socials).
  const [touchOpen, setTouchOpen] = useState(false);

  // The prospect's linked seed — gates the announce-queue Send email action
  // (published/invited seeds only) and prefills the modal's delivered state
  // so the button reads Send vs Follow-up correctly.
  const [seedCascade, setSeedCascade] = useState<SeedCascadeSummary | null>(null);

  // A claimed seed graduates the prospect from announce emails to tenant
  // communications — the tenant's crm_activities ledger is the log from
  // then on. Resolved lazily (seed → tenant_id) only when the claim happened.
  const [claimedTenantId, setClaimedTenantId] = useState<string | null>(null);

  // Opening hours (migration 296) — the queue leg of the journey. Editable
  // while the row is open/enrichable; once it graduates, the campaign owns them.
  const [hoursOpen, setHoursOpen] = useState(false);
  const [editHours, setEditHours] = useState<Record<string, DayHours>>({ ...EMPTY_HOURS });
  const [editTimezone, setEditTimezone] = useState('America/New_York');
  const [savingHours, setSavingHours] = useState(false);

  const fetchProspects = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await marketingOpsService.listProspects({ limit: 300 });
      setProspects(list);
    } catch (err: any) {
      setError(err.message || 'Failed to load prospects');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchProspects();
  }, [fetchProspects]);

  // Apply the deep link once prospects load — ?prospect=<queueEntryId> directly,
  // or ?seed= / ?campaign= resolved through the filtered prospect list so
  // campaign and seed surfaces can link without knowing the queue-entry id.
  const [appliedUrlParams, setAppliedUrlParams] = useState(false);
  useEffect(() => {
    if (appliedUrlParams || loading) return;
    let cancelled = false;
    (async () => {
      try {
        if (initialProspectId) {
          if (prospects.some((p) => p.id === initialProspectId)) {
            if (!cancelled) setSelectedId(initialProspectId);
          }
        } else if (initialSeedId || initialCampaignId) {
          const matches = await marketingOpsService.listProspects(
            initialSeedId ? { seed_id: initialSeedId } : { campaign_id: initialCampaignId },
          );
          const match = matches[0];
          if (match && !cancelled) {
            setProspects((prev) => (prev.some((p) => p.id === match.id) ? prev : [match, ...prev]));
            setSelectedId(match.id);
          }
        }
      } catch {
        // Resolution is best-effort — the picker still works.
      } finally {
        if (!cancelled) setAppliedUrlParams(true);
      }
    })();
    return () => { cancelled = true; };
  }, [appliedUrlParams, loading, prospects, initialProspectId, initialSeedId, initialCampaignId]);

  const fetchTimeline = useCallback(async (id: string) => {
    setTimelineLoading(true);
    setTimelineError(null);
    try {
      const tl = await marketingOpsService.getProspectTimeline(id);
      setTimeline(tl);
    } catch (err: any) {
      setTimeline(null);
      setTimelineError(err.message || 'Failed to load communication history');
    } finally {
      setTimelineLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedId) {
      setExpandedId(null);
      setActionError(null);
      setActionNotice(null);
      fetchTimeline(selectedId);
    } else {
      setTimeline(null);
    }
  }, [selectedId, fetchTimeline]);

  // ?compose=1 deep-link — auto-open the Composer once the prospect resolves.
  useEffect(() => {
    if (!initialCompose || composerAutoOpened) return;
    if (!timeline || !selectedId) return;
    setComposerDraft(null);
    setComposerOpen(true);
    setComposerAutoOpened(true);
  }, [initialCompose, composerAutoOpened, timeline, selectedId]);

  const openComposer = (draft?: ProspectCommunicationEvent) => {
    setComposerDraft(draft ?? null);
    setComposerOpen(true);
  };

  const handleDraftSend = async (draft: ProspectCommunicationEvent) => {
    if (!selectedId) return;
    setDraftBusyId(draft.id);
    setActionError(null);
    setActionNotice(null);
    try {
      const res = await marketingOpsService.sendComposedMessage(selectedId, draft.id);
      if (!res.success) {
        setActionError(res.error || 'Send failed');
      } else {
        setActionNotice('Message marked sent.');
        await Promise.all([fetchTimeline(selectedId), fetchProspects()]);
      }
    } catch (err: any) {
      setActionError(err.message || 'Send failed');
    } finally {
      setDraftBusyId(null);
    }
  };

  // ─── Campaign verification gates (engagement-brief spine, 4.4b) ────────
  // When the prospect has a linked campaign with a persisted engagement
  // brief, its verification_gates render as a checklist here — a logged
  // touch can answer the gate in place instead of a second operator asking
  // the owner a question that was already resolved.
  const [briefGates, setBriefGates] = useState<{ gate: string; status: string; who_can_answer?: string; blocks?: string; resolution_note?: string }[] | null>(null);
  const [briefId, setBriefId] = useState<string | null>(null);
  const [gateBusy, setGateBusy] = useState<number | null>(null);

  useEffect(() => {
    const campaignId = timeline?.prospect?.campaign_id;
    setBriefGates(null);
    setBriefId(null);
    if (!campaignId) return;
    let cancelled = false;
    (async () => {
      try {
        const audits = await marketingOpsService.listAudits(campaignId);
        const brief = (audits ?? [])
          .filter((a: any) => a.platform === 'engagement_brief')
          .sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0];
        const gates = (brief?.audit_data as any)?.verification_gates;
        if (!cancelled && brief && Array.isArray(gates)) {
          setBriefGates(gates);
          setBriefId(brief.id);
        }
      } catch {
        // no brief / audit read failed — the gate block stays hidden
      }
    })();
    return () => { cancelled = true; };
  }, [timeline?.prospect?.campaign_id]);

  // Seed cascade — announce state + contact prefill for the Send email
  // action. Only fetched when the selected prospect actually has a seed.
  useEffect(() => {
    const seedId = timeline?.prospect?.seed_id;
    setSeedCascade(null);
    setClaimedTenantId(null);
    if (!seedId) return;
    let cancelled = false;
    directoryPresenceAdminService
      .getSeedCascade(seedId)
      .then(async (s) => {
        if (cancelled) return;
        setSeedCascade(s);
        // Claimed seed → resolve its tenant so the comms card can offer the
        // tenant-side actions (free-form email + touch log) instead of the
        // announce email, which no longer applies.
        if (s?.seedStatus === 'claimed') {
          try {
            const detail = await directoryPresenceAdminService.getSeed(seedId);
            if (!cancelled) setClaimedTenantId(detail?.seed?.tenant_id ?? null);
          } catch {
            if (!cancelled) setClaimedTenantId(null);
          }
        }
      })
      .catch(() => { if (!cancelled) setSeedCascade(null); });
    return () => { cancelled = true; };
  }, [timeline?.prospect?.seed_id]);

  const resolveBriefGate = async (idx: number, status: 'answered' | 'skipped') => {
    const campaignId = timeline?.prospect?.campaign_id;
    if (!campaignId) return;
    setGateBusy(idx);
    try {
      await marketingOpsService.resolveBriefGate(campaignId, idx, status);
      setBriefGates((prev) => prev && prev.map((g, i) => (i === idx ? { ...g, status } : g)));
    } catch (err: any) {
      setActionError(err.message || 'Failed to resolve gate');
    } finally {
      setGateBusy(null);
    }
  };

  // ─── Card actions ─────────────────────────────────────────────────────

  // Sync the hours editor from the loaded timeline (snapshot.hours, falling
  // back to the verified_nap provenance block).
  useEffect(() => {
    if (!timeline) return;
    const snapshot = timeline.prospect.business_snapshot ?? {};
    const raw = snapshot.hours ?? snapshot.verified_nap?.hours;
    setEditHours(raw && typeof raw === 'object' ? parseHours(raw) : { ...EMPTY_HOURS });
    setEditTimezone(
      (raw && typeof raw === 'object' && raw.timezone) ||
        inferTimezoneFromState(timeline.prospect.state) ||
        'America/New_York',
    );
  }, [timeline]);

  const handleSaveHours = async () => {
    if (!selectedId) return;
    setSavingHours(true);
    setActionError(null);
    setActionNotice(null);
    try {
      const hasOpen = DAYS.some((d) => !editHours[d].closed);
      await marketingOpsService.updateProspectQueue(selectedId, {
        hours: hasOpen ? { ...editHours, timezone: editTimezone } : null,
      });
      setActionNotice(hasOpen ? 'Opening hours saved.' : 'Opening hours cleared.');
      setHoursOpen(false);
      await Promise.all([fetchTimeline(selectedId), fetchProspects()]);
    } catch (err: any) {
      setActionError(err.message || 'Failed to save opening hours');
    } finally {
      setSavingHours(false);
    }
  };

  const handleVerify = async () => {
    if (!selectedId) return;
    setVerifyBusy(true);
    setActionError(null);
    setActionNotice(null);
    try {
      await marketingOpsService.requestVerification(selectedId);
      setActionNotice('Verification requested — the prospect is gated until the call is resolved.');
      await Promise.all([fetchTimeline(selectedId), fetchProspects()]);
    } catch (err: any) {
      setActionError(err.message || 'Failed to request verification');
    } finally {
      setVerifyBusy(false);
    }
  };

  const handleLogContactOpen = async () => {
    const campaignId = timeline?.prospect.campaign_id;
    if (!campaignId) return;
    setLogCampaignLoading(true);
    setActionError(null);
    try {
      setLogCampaign(await marketingOpsService.getCampaign(campaignId));
    } catch (err: any) {
      setActionError(err.message || 'Failed to load campaign');
    } finally {
      setLogCampaignLoading(false);
    }
  };

  // Status filter options — only the statuses actually present, funnel-ordered.
  const statusOptions = useMemo(
    () => Array.from(new Set(prospects.map((p) => p.status))).sort((a, b) => statusRank(a) - statusRank(b)),
    [prospects],
  );

  // Proving-ground filter options — the PGs present in the loaded list.
  const pgOptions = useMemo(() => {
    const byId = new Map<string, string>();
    for (const p of prospects) {
      if (!p.proving_ground) continue;
      const label =
        p.proving_ground.title ||
        [p.proving_ground.category, p.proving_ground.city].filter(Boolean).join(' · ') ||
        'Proving ground';
      byId.set(p.proving_ground.id, label);
    }
    return [...byId.entries()].map(([id, label]) => ({ id, label })).sort((a, b) => a.label.localeCompare(b.label));
  }, [prospects]);

  const filtersActive =
    statusFilter !== 'all' || campaignFilter !== 'all' || pgFilter !== '' || search.trim() !== '';

  const clearFilters = () => {
    setStatusFilter('all');
    setCampaignFilter('all');
    setPgFilter('');
    setSearch('');
  };

  const filteredProspects = useMemo(
    () =>
      sortProspects(
        filterProspects(prospects, {
          status: statusFilter,
          campaignLinkage: campaignFilter,
          pgLens: pgFilter,
          search,
        }),
        sortBy,
      ),
    [prospects, search, sortBy, statusFilter, campaignFilter, pgFilter],
  );

  const selected = prospects.find((p) => p.id === selectedId) ?? null;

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
      {/* ─── Page header ──────────────────────────────────────────────── */}
      <div className="bg-violet-50 dark:bg-violet-900/20 rounded-xl border border-violet-200 dark:border-violet-800 p-4">
        <h1 className="text-base font-semibold text-gray-900 dark:text-white">Prospect Communications</h1>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-500">
          Every logged communication with a prospect in one place — pre-campaign touches (calls,
          texts, walk-ins) through campaign outreach, including sibling campaigns.
        </p>
      </div>

      {/* ─── Prospect selector ────────────────────────────────────────── */}
      <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300">Select Prospect</h2>
          <span className="text-xs text-gray-500 dark:text-gray-500">
            {filtersActive
              ? `${filteredProspects.length} of ${prospects.length} prospect${prospects.length !== 1 ? 's' : ''}`
              : `${prospects.length} prospect${prospects.length !== 1 ? 's' : ''}`}
          </span>
        </div>

        <SelectorToolbar
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search name, city, category…"
          sortBy={sortBy}
          onSortChange={setSortBy}
          sortOptions={PROSPECT_SORT_OPTIONS}
        >
          <select
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            className="flex-1 px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white dark:bg-neutral-900 dark:border-neutral-700 dark:text-white focus:outline-none focus:ring-2 focus:ring-violet-500"
          >
            <option value="">— Select a prospect —</option>
            {filteredProspects.map((p) => (
              <option key={p.id} value={p.id}>
                {prospectLabel(p)} ({STATUS_LABELS[p.status] ?? p.status})
                {p.contact_count > 0 ? ` · ${p.contact_count} contact${p.contact_count !== 1 ? 's' : ''}` : ''}
              </option>
            ))}
          </select>
        </SelectorToolbar>

        {/* Segment filters — narrow the list to the slice of the registry to
            work together (status, campaign linkage, proving ground). */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 text-xs font-medium text-gray-500 dark:text-gray-500">
            <Filter className="h-3.5 w-3.5" />
            Filters
          </span>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 text-xs border border-gray-300 rounded-lg bg-white dark:bg-neutral-800 dark:border-neutral-700 text-gray-900 dark:text-white"
            title="Scope to a queue status"
          >
            <option value="all">All statuses</option>
            {statusOptions.map((s) => (
              <option key={s} value={s}>{STATUS_LABELS[s] ?? s}</option>
            ))}
          </select>
          <select
            value={campaignFilter}
            onChange={(e) => setCampaignFilter(e.target.value as CampaignLinkage)}
            className="px-3 py-1.5 text-xs border border-gray-300 rounded-lg bg-white dark:bg-neutral-800 dark:border-neutral-700 text-gray-900 dark:text-white"
            title="Scope by campaign linkage — graduated prospects vs those still in the queue"
          >
            <option value="all">Any campaign state</option>
            <option value="with_campaign">With campaign</option>
            <option value="queue_only">Queue only (no campaign)</option>
          </select>
          <select
            value={pgFilter}
            onChange={(e) => setPgFilter(e.target.value)}
            className="px-3 py-1.5 text-xs border border-gray-300 rounded-lg bg-white dark:bg-neutral-800 dark:border-neutral-700 text-gray-900 dark:text-white"
            title="Scope to a proving ground's whole tree, to every PG, or to ungrouped prospects"
          >
            <option value="">All proving grounds</option>
            <option value="any">In any proving ground</option>
            <option value="none">No proving ground</option>
            {pgOptions.map((pg) => (
              <option key={pg.id} value={pg.id}>{pg.label}</option>
            ))}
          </select>
          {filtersActive && (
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
        {filteredProspects.length === 0 && (
          <p className="mt-2 text-xs text-gray-500 dark:text-gray-500">No prospects match the current filters.</p>
        )}
      </div>

      {/* ─── Timeline ─────────────────────────────────────────────────── */}
      {!selectedId && (
        <div className="rounded-xl border border-dashed border-gray-300 dark:border-neutral-700 p-10 text-center">
          <p className="text-sm text-gray-500 dark:text-gray-500">
            Select a prospect to see their communication history.
          </p>
        </div>
      )}

      {selectedId && timelineLoading && (
        <div className="flex items-center justify-center py-16">
          <RefreshCw className="w-6 h-6 animate-spin text-gray-500" />
        </div>
      )}

      {selectedId && timelineError && !timelineLoading && (
        <div className="rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 p-4 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 flex-shrink-0 mt-0.5" />
          <p className="text-sm text-red-700 dark:text-red-400">{timelineError}</p>
        </div>
      )}

      {timeline && !timelineLoading && (
        <>
          {/* Prospect header + summary */}
          <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
                  {selected?.business_name || selected?.title || 'Untitled prospect'}
                </h2>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-gray-500 dark:text-gray-500">
                  {[selected?.category, selected?.city, selected?.state].filter(Boolean).length > 0 && (
                    <span>{[selected?.category, selected?.city, selected?.state].filter(Boolean).join(' · ')}</span>
                  )}
                  <span className={`rounded px-1.5 py-0.5 font-medium ${STATUS_CHIP[timeline.prospect.status] ?? STATUS_CHIP.queued}`}>
                    {STATUS_LABELS[timeline.prospect.status] ?? timeline.prospect.status}
                  </span>
                  <VerificationBadge verification={timeline.prospect.verification} />
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {/* Verify-then-outreach actions — mirrors the PG promote panel.
                    Queued prospects can be gated behind the verification call;
                    gated ones open the shared resolve modal (outcome + verified
                    NAP + call notes). */}
                {timeline.prospect.status === 'queued' && (
                  <button
                    type="button"
                    onClick={handleVerify}
                    disabled={verifyBusy}
                    className="inline-flex items-center gap-1 rounded-md border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/20 px-2.5 py-1 text-xs font-medium text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/40 disabled:opacity-50"
                    title="Gate outreach on a phone call — moves the prospect to Verify, then resolve with the verified NAP"
                  >
                    {verifyBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <ShieldCheck className="h-3 w-3" />}
                    Verify
                  </button>
                )}
                {timeline.prospect.status === 'verify_then_outreach' && (
                  <button
                    type="button"
                    onClick={() => setResolveOpen(true)}
                    className="inline-flex items-center gap-1 rounded-md bg-amber-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-amber-700"
                    title="Resolve the verification call — capture the outcome, verified NAP and call notes; they flow into the campaign on promotion"
                  >
                    <ShieldCheck className="h-3 w-3" />
                    Resolve verification
                  </button>
                )}

                {/* Compose — opens the Composer drawer (collect fragments →
                    combine → channel → dispatch). Primary action (spec §3.3). */}
                <button
                  type="button"
                  onClick={() => openComposer()}
                  className="inline-flex items-center gap-1 rounded-md bg-violet-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-violet-700"
                  title="Compose a message from the prospect's fragments"
                >
                  <Plus className="h-3 w-3" />
                  Compose message
                </button>

                {/* Log a communication — campaign outreach (full method/message/
                    outcome capture) once a campaign exists, otherwise the
                    canonical pre-campaign seed touch (call notes). */}
                {timeline.prospect.campaign_id ? (
                  <button
                    type="button"
                    onClick={handleLogContactOpen}
                    disabled={logCampaignLoading}
                    className="inline-flex items-center gap-1 rounded-md bg-violet-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-violet-700 disabled:opacity-50"
                  >
                    {logCampaignLoading ? <Loader2 className="h-3 w-3 animate-spin" /> : <ClipboardList className="h-3 w-3" />}
                    Log contact
                  </button>
                ) : timeline.prospect.seed_id && !['dismissed', 'campaign_created'].includes(timeline.prospect.status) ? (
                  <button
                    type="button"
                    onClick={() => setTouchOpen(true)}
                    className="inline-flex items-center gap-1 rounded-md bg-teal-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-teal-700"
                    title="Log a pre-campaign touch — call, text, mail or walk-in"
                  >
                    <PhoneCall className="h-3 w-3" />
                    Log touch
                  </button>
                ) : null}

                {/* Send email — the announce-queue action for this prospect's
                    seed, right on the comms card (the queue only lists seeds
                    carrying the announce_scheduled marker). Published/invited
                    seeds only, same gate as the cascade card. */}
                {timeline.prospect.seed_id &&
                  seedCascade &&
                  (seedCascade.seedStatus === 'published' || seedCascade.seedStatus === 'invited') && (
                  <SeedAnnounceEmailAction
                    seedId={timeline.prospect.seed_id}
                    businessName={selected?.business_name ?? seedCascade.businessName}
                    target={{
                      ownerEmail: seedCascade.ownerEmail,
                      ownerPhone: seedCascade.ownerPhone,
                      listingEmail: seedCascade.listingEmail,
                      listingPhone: seedCascade.listingPhone,
                      listingWhatsapp: seedCascade.listingWhatsapp,
                      announceDeliveredAt: seedCascade.announceDeliveredAt,
                    }}
                    className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                    onSent={async (to) => {
                      setActionNotice(`Email sent to ${to}.`);
                      await Promise.all([fetchTimeline(selectedId), fetchProspects()]);
                    }}
                  />
                )}

                {/* Tenant communications — once the seed is claimed, the
                    prospect is a tenant: free-form email + touch log write to
                    the tenant's crm_activities ledger. */}
                {claimedTenantId && (
                  <TenantCommsActions
                    tenantId={claimedTenantId}
                    tenantName={selected?.business_name ?? seedCascade?.businessName ?? undefined}
                    buttonClassName="inline-flex items-center gap-1 rounded-md bg-blue-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                    onActivity={async () => {
                      setActionNotice('Tenant communication logged.');
                      await fetchTimeline(selectedId);
                    }}
                  />
                )}

              </div>
            </div>

            {/* Related surfaces — the hub routes instead of hoarding (§3.6).
                Rendered from what the prospect actually has. */}
            <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-gray-100 pt-3 dark:border-neutral-700">
              <span className="mr-1 text-[10px] font-semibold uppercase tracking-wide text-gray-400">Related</span>
              {timeline.prospect.campaign_id && (
                <Link
                  href={`/settings/admin/marketing-ops/campaigns/${timeline.prospect.campaign_id}`}
                  className="rounded-md border border-gray-300 px-2 py-0.5 text-[11px] font-medium text-gray-700 hover:bg-gray-50 dark:border-neutral-600 dark:text-gray-300 dark:hover:bg-neutral-700"
                >
                  Open campaign →
                </Link>
              )}
              {timeline.prospect.seed_id && (
                <>
                  <Link
                    href={`/settings/admin/directory/presence-seeds/${timeline.prospect.seed_id}`}
                    className="rounded-md border border-gray-300 px-2 py-0.5 text-[11px] font-medium text-gray-700 hover:bg-gray-50 dark:border-neutral-600 dark:text-gray-300 dark:hover:bg-neutral-700"
                  >
                    Open seed →
                  </Link>
                  <Link
                    href={`/settings/admin/directory/presence-seeds/${timeline.prospect.seed_id}/cascade`}
                    className="rounded-md border border-gray-300 px-2 py-0.5 text-[11px] font-medium text-gray-700 hover:bg-gray-50 dark:border-neutral-600 dark:text-gray-300 dark:hover:bg-neutral-700"
                  >
                    Cascade →
                  </Link>
                </>
              )}
              <Link
                href={selectedId ? `/settings/admin/marketing-ops/gtm?prospect=${encodeURIComponent(selectedId)}` : `/settings/admin/marketing-ops/gtm`}
                className="rounded-md border border-gray-300 px-2 py-0.5 text-[11px] font-medium text-gray-700 hover:bg-gray-50 dark:border-neutral-600 dark:text-gray-300 dark:hover:bg-neutral-700"
              >
                GTM dashboard →
              </Link>
              <Link
                href={selectedId ? `/settings/admin/marketing-ops/queue?prospect=${encodeURIComponent(selectedId)}` : `/settings/admin/marketing-ops/queue`}
                className="rounded-md border border-gray-300 px-2 py-0.5 text-[11px] font-medium text-gray-700 hover:bg-gray-50 dark:border-neutral-600 dark:text-gray-300 dark:hover:bg-neutral-700"
              >
                Queue →
              </Link>
              {timeline.prospect.campaign_id && (
                <>
                  <Link
                    href={`/settings/admin/marketing-ops/openers?campaign=${encodeURIComponent(timeline.prospect.campaign_id)}`}
                    className="rounded-md border border-gray-300 px-2 py-0.5 text-[11px] font-medium text-gray-700 hover:bg-gray-50 dark:border-neutral-600 dark:text-gray-300 dark:hover:bg-neutral-700"
                  >
                    Openers →
                  </Link>
                  <Link
                    href={`/settings/admin/marketing-ops/follow-ups?campaign=${encodeURIComponent(timeline.prospect.campaign_id)}`}
                    className="rounded-md border border-gray-300 px-2 py-0.5 text-[11px] font-medium text-gray-700 hover:bg-gray-50 dark:border-neutral-600 dark:text-gray-300 dark:hover:bg-neutral-700"
                  >
                    Follow-ups →
                  </Link>
                  <Link
                    href={`/settings/admin/marketing-ops/campaigns/${timeline.prospect.campaign_id}?tab=gallery`}
                    className="rounded-md border border-gray-300 px-2 py-0.5 text-[11px] font-medium text-gray-700 hover:bg-gray-50 dark:border-neutral-600 dark:text-gray-300 dark:hover:bg-neutral-700"
                  >
                    Outreach kit / Mailer →
                  </Link>
                </>
              )}
              {timeline.prospect.campaign_id &&
                (timeline.drafts ?? []).some((d) =>
                  /Recovery cascade|Recovery resolution delivery/.test(d.notes ?? ''),
                ) && (
                  <Link
                    href={`/settings/admin/marketing-ops/recovery/${timeline.prospect.campaign_id}`}
                    className="rounded-md border border-gray-300 px-2 py-0.5 text-[11px] font-medium text-gray-700 hover:bg-gray-50 dark:border-neutral-600 dark:text-gray-300 dark:hover:bg-neutral-700"
                  >
                    Recovery detail →
                  </Link>
                )}
              {timeline.prospect.proving_ground?.id && (
                <Link
                  href={`/settings/admin/marketing-ops/proving-grounds/${timeline.prospect.proving_ground.id}`}
                  className="rounded-md border border-gray-300 px-2 py-0.5 text-[11px] font-medium text-gray-700 hover:bg-gray-50 dark:border-neutral-600 dark:text-gray-300 dark:hover:bg-neutral-700"
                >
                  PG cockpit →
                </Link>
              )}
            </div>

            {/* Verification gates — the campaign brief's open questions.
                Resolve them here while logging the touch; an answered gate
                doesn't get re-asked on the next call (4.4b). */}
            {briefGates && briefGates.some((g) => g.status !== 'answered' && g.status !== 'skipped') && (
              <div className="mt-3 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/50 dark:bg-blue-900/10 p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-blue-800 dark:text-blue-300">
                  Verification gates — campaign brief
                </p>
                <ul className="mt-2 space-y-1.5">
                  {briefGates.map((g, i) => {
                    const open = g.status !== 'answered' && g.status !== 'skipped';
                    return (
                      <li key={i} className={`flex items-start justify-between gap-2 text-xs ${open ? 'text-gray-800 dark:text-gray-200' : 'text-gray-500 dark:text-gray-500'}`}>
                        <span className="flex-1">
                          {g.gate}
                          {g.who_can_answer && <span className="ml-1 text-[10px] text-gray-500">(ask {g.who_can_answer.replace(/_/g, ' ')})</span>}
                        </span>
                        {open ? (
                          <span className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              disabled={gateBusy === i}
                              onClick={() => resolveBriefGate(i, 'answered')}
                              className="rounded px-1.5 py-0.5 text-[10px] text-green-700 hover:bg-green-100 dark:text-green-300 dark:hover:bg-green-900/20 disabled:opacity-50"
                            >
                              answered
                            </button>
                            <button
                              type="button"
                              disabled={gateBusy === i}
                              onClick={() => resolveBriefGate(i, 'skipped')}
                              className="rounded px-1.5 py-0.5 text-[10px] text-gray-500 hover:bg-gray-100 dark:hover:bg-neutral-700 disabled:opacity-50"
                            >
                              skip
                            </button>
                          </span>
                        ) : (
                          <span className="shrink-0 text-[10px] uppercase tracking-wide">{g.status}</span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {/* Action feedback */}
            {actionError && (
              <div className="mt-3 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 px-3 py-2 text-xs text-red-700 dark:text-red-400 flex items-start gap-2">
                <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
                <span className="flex-1">{actionError}</span>
                <button type="button" onClick={() => setActionError(null)} className="text-red-500 hover:text-red-700">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            {actionNotice && (
              <div className="mt-3 rounded-lg bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-400 flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
                <span className="flex-1">{actionNotice}</span>
                <button type="button" onClick={() => setActionNotice(null)} className="text-emerald-500 hover:text-emerald-700">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Summary stats */}
            <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div className="rounded-md bg-gray-50 px-3 py-2 dark:bg-neutral-900/50">
                <div className="text-gray-500 dark:text-gray-500">Contacts logged</div>
                <div className="text-gray-900 dark:text-gray-100 font-medium">{timeline.summary.total_events}</div>
              </div>
              <div className="rounded-md bg-gray-50 px-3 py-2 dark:bg-neutral-900/50">
                <div className="text-gray-500 dark:text-gray-500">Last contact</div>
                <div className="text-gray-900 dark:text-gray-100 font-medium">
                  {timeline.summary.last_contact_at ? formatDate(timeline.summary.last_contact_at) : 'Never'}
                  {timeline.summary.days_since_last_contact != null && (
                    <span className="text-gray-500 font-normal">
                      {' '}({timeline.summary.days_since_last_contact}d ago)
                    </span>
                  )}
                </div>
              </div>
              <div className="rounded-md bg-gray-50 px-3 py-2 dark:bg-neutral-900/50">
                <div className="text-gray-500 dark:text-gray-500">Last outcome</div>
                <div className="text-gray-900 dark:text-gray-100 font-medium">
                  {timeline.summary.last_outcome ?? '—'}
                </div>
              </div>
              <div className="rounded-md bg-gray-50 px-3 py-2 dark:bg-neutral-900/50">
                <div className="text-gray-500 dark:text-gray-500">Next follow-up</div>
                <div className="text-gray-900 dark:text-gray-100 font-medium">
                  {timeline.summary.next_follow_up_at ? formatDate(timeline.summary.next_follow_up_at) : 'None'}
                </div>
              </div>
            </div>

            {/* Channel breakdown */}
            {Object.keys(timeline.summary.by_channel).length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {Object.entries(timeline.summary.by_channel)
                  .sort((a, b) => b[1] - a[1])
                  .map(([ch, n]) => (
                    <span
                      key={ch}
                      className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium ${CHANNEL_CHIP[ch] ?? CHANNEL_CHIP.other}`}
                    >
                      {channelIcon(ch)}
                      {CHANNEL_LABELS[ch] ?? ch} · {n}
                    </span>
                  ))}
              </div>
            )}

            {timeline.campaigns.length > 1 && (
              <p className="mt-3 text-xs text-gray-500 dark:text-gray-500">
                Spans {timeline.campaigns.length} campaigns:{' '}
                {timeline.campaigns.map((c) => c.title ?? c.id).join(', ')}
              </p>
            )}

            {/* Opening hours — queue leg. Editable while the prospect is open;
                after graduation the campaign owns them (edit there). */}
            {(() => {
              const hasHours = DAYS.some((d) => !editHours[d].closed);
              const editable = ['queued', 'verify_then_outreach', 'hold', 'in_thread'].includes(
                timeline.prospect.status,
              );
              return (
                <div className="mt-4 border-t border-gray-100 dark:border-neutral-700 pt-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-gray-700 dark:text-gray-300">
                        Opening hours
                      </div>
                      <div className="mt-0.5 text-[11px] text-gray-500 dark:text-gray-500">
                        {hasHours ? formatHoursForDisplay(editHours) : 'Not captured'}
                      </div>
                    </div>
                    {editable ? (
                      <button
                        type="button"
                        onClick={() => setHoursOpen((v) => !v)}
                        className="flex-shrink-0 rounded-md border border-gray-300 dark:border-neutral-600 px-2.5 py-1 text-xs font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-neutral-700"
                      >
                        {hoursOpen ? 'Cancel' : hasHours ? 'Edit hours' : 'Add hours'}
                      </button>
                    ) : (
                      <span className="flex-shrink-0 text-[10px] text-gray-500">
                        {timeline.prospect.campaign_id ? 'Edit on the campaign' : 'Read-only'}
                      </span>
                    )}
                  </div>

                  {hoursOpen && editable && (
                    <div className="mt-3 rounded-lg border border-gray-200 dark:border-neutral-700 p-3">
                      <BusinessHoursEditor
                        compact
                        hours={editHours}
                        timezone={editTimezone}
                        onHoursChange={setEditHours}
                        onTimezoneChange={setEditTimezone}
                      />
                      <div className="mt-3 flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setHoursOpen(false)}
                          disabled={savingHours}
                          className="px-3 py-1.5 text-xs font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-neutral-700 rounded-lg"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={handleSaveHours}
                          disabled={savingHours}
                          className="inline-flex items-center gap-1 rounded-md bg-violet-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-violet-700 disabled:opacity-50"
                        >
                          {savingHours ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
                          Save hours
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>

          {/* Drafts strip — pending/failed/retrying rows across every linked
              campaign (§3.2). Same rows as the draft-flagged events. */}
          {(timeline.drafts ?? []).length > 0 && (
            <div className="rounded-xl border border-violet-200 bg-violet-50/40 p-4 dark:border-violet-800 dark:bg-violet-900/10">
              <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300">
                Drafts <span className="text-xs font-normal text-gray-500">({(timeline.drafts ?? []).length})</span>
              </h3>
              <div className="mt-2 space-y-2">
                {(timeline.drafts ?? []).map((d) => {
                  const isRecovery = /Recovery cascade|Recovery resolution delivery/.test(d.notes ?? '');
                  return (
                    <div key={d.id} className="rounded-lg border border-gray-200 bg-white p-2.5 dark:border-neutral-700 dark:bg-neutral-800">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium ${CHANNEL_CHIP[d.channel] ?? CHANNEL_CHIP.other}`}>
                              {channelIcon(d.channel)}
                              {CHANNEL_LABELS[d.channel] ?? d.channel}
                            </span>
                            <span className="rounded bg-violet-100 px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wide text-violet-700 dark:bg-violet-900/30 dark:text-violet-300">
                              {isRecovery ? 'recovery cascade' : 'composed'}
                            </span>
                            <span className="text-[10px] text-gray-400">{d.delivery_status ?? 'pending'}</span>
                          </div>
                          {d.subject && (
                            <div className="mt-1 truncate text-xs font-medium text-gray-800 dark:text-gray-200">{d.subject}</div>
                          )}
                          <div className="mt-0.5 line-clamp-2 text-[11px] text-gray-500 dark:text-gray-400">{d.message}</div>
                        </div>
                        <div className="flex flex-shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openComposer(d)}
                            className="rounded-md border border-gray-300 px-2 py-1 text-[11px] font-medium text-gray-700 hover:bg-gray-50 dark:border-neutral-600 dark:text-gray-300 dark:hover:bg-neutral-700"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDraftSend(d)}
                            disabled={draftBusyId === d.id}
                            title="Send (email via emailService; other channels operator-confirmed)"
                            className="rounded-md bg-violet-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {draftBusyId === d.id ? 'Sending…' : 'Send'}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* View tabs — Timeline is the default view (§3.3 glanceability);
              the framework workspaces mount below it (§3.5). */}
          <div className="flex flex-wrap items-center gap-1">
            {([
              { id: 'timeline', label: 'Timeline' },
              { id: 'openers', label: 'Openers' },
              { id: 'follow-ups', label: 'Follow-ups' },
            ] as const).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                  activeTab === t.id
                    ? 'bg-violet-600 text-white'
                    : 'border border-gray-300 text-gray-700 hover:bg-gray-50 dark:border-neutral-600 dark:text-gray-300 dark:hover:bg-neutral-700'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {activeTab === 'timeline' && (
            <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-5">
              <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">
                Communication history
              </h3>

              {timeline.events.length === 0 ? (
                <p className="py-8 text-center text-sm text-gray-500">
                  No communications logged for this prospect yet.
                </p>
              ) : (
                <div className="space-y-2">
                  {timeline.events.map((event) => (
                    <EventRow
                      key={`${event.source}-${event.id}`}
                      event={event}
                      expanded={expandedId === event.id}
                      onToggle={() => setExpandedId(expandedId === event.id ? null : event.id)}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'openers' && (
            timeline.prospect.campaign_id ? (
              <div className="rounded-xl border border-gray-200 bg-white p-4 dark:border-neutral-700 dark:bg-neutral-800">
                <OpenerWorkspaceClient
                  initialCampaignId={timeline.prospect.campaign_id}
                  hideCampaignPicker
                />
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-gray-300 p-8 text-center text-sm text-gray-500 dark:border-neutral-700">
                No campaign yet — create a campaign to generate openers.
              </div>
            )
          )}

          {activeTab === 'follow-ups' && (
            timeline.prospect.campaign_id ? (
              <div className="rounded-xl border border-gray-200 bg-white p-4 dark:border-neutral-700 dark:bg-neutral-800">
                <FollowUpWorkspaceClient
                  initialCampaignId={timeline.prospect.campaign_id}
                  hideCampaignPicker
                />
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-gray-300 p-8 text-center text-sm text-gray-500 dark:border-neutral-700">
                No campaign yet — create a campaign to generate follow-ups.
              </div>
            )
          )}
        </>
      )}

      {/* Verify-then-outreach resolution modal — shared with the queue page
          and the PG promote panel (outcome + verified NAP + call notes). */}
      {resolveOpen && timeline && (
        <ResolveVerificationModal
          entry={timeline.prospect}
          onClose={() => setResolveOpen(false)}
          onResolved={async () => {
            if (selectedId) await Promise.all([fetchTimeline(selectedId), fetchProspects()]);
            setActionNotice('Verification resolved.');
          }}
        />
      )}

      {/* Campaign outreach log — full method / message / outcome capture. */}
      {logCampaign && (
        <LogContactModal
          campaign={logCampaign}
          onClose={() => setLogCampaign(null)}
          onLogged={async () => {
            setLogCampaign(null);
            setActionNotice('Contact logged.');
            if (selectedId) await Promise.all([fetchTimeline(selectedId), fetchProspects()]);
          }}
        />
      )}

      {/* Pre-campaign seed touch — canonical call-notes capture via the
          shared modal (resolved channels visible: phone, email, website). */}
      {touchOpen && timeline && (
        <ProspectTouchLogModal
          entry={timeline.prospect}
          onClose={() => setTouchOpen(false)}
          onLogged={async () => {
            setTouchOpen(false);
            setActionNotice('Touch logged.');
            if (selectedId) await Promise.all([fetchTimeline(selectedId), fetchProspects()]);
          }}
        />
      )}

      {/* Composer drawer — collect fragments → combine → channel → dispatch. */}
      {composerOpen && timeline && selectedId && (
        <ProspectComposerDrawer
          prospectId={selectedId}
          campaignId={timeline.prospect.campaign_id}
          campaigns={timeline.campaigns}
          draft={composerDraft}
          onClose={() => {
            setComposerOpen(false);
            setComposerDraft(null);
          }}
          onSaved={async (msg) => {
            setComposerOpen(false);
            setComposerDraft(null);
            setActionNotice(msg);
            await Promise.all([fetchTimeline(selectedId), fetchProspects()]);
          }}
        />
      )}
    </div>
  );
}
