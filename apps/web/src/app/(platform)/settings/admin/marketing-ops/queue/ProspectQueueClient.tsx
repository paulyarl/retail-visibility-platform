'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  RefreshCw, Plus, Loader2, Flag, Star, MapPin, Flame, Inbox, X,
  Pencil, Check, ExternalLink, UserPlus, UserX, Table as TableIcon, LayoutGrid,
  Phone, FlaskConical,
} from 'lucide-react';
import Link from 'next/link';
import marketingOpsService, {
  ProspectQueueEntry, ProspectStatus, ProspectPriority, ProspectDismissReason,
  AddToQueueInput, AddToQueueResult, CampaignScope, Campaign, verificationClearsCampaign,
} from '@/services/MarketingOpsService';
import { useStaffUsers, staffDisplayName } from '@/components/marketing-ops/PlatformUserSelect';
import ProspectQueueBoard from '@/components/marketing-ops/ProspectQueueBoard';
import ProspectTouchLogModal from '@/components/marketing-ops/ProspectTouchLogModal';
import ResolveVerificationModal from '@/components/marketing-ops/ResolveVerificationModal';
import VerificationBadge from '@/components/marketing-ops/VerificationBadge';

// ─── Constants ───────────────────────────────────────────────────────────

const CRISIS_SIGNALS = ['RA_BBB_GRADE_SUPPRESSION', 'RA_UNANSWERED_COMPLAINTS'];

const SIGNAL_FAMILY_COLORS: Record<string, string> = {
  RA: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300',
  DS: 'bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300',
  WC: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300',
  CP: 'bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300',
  VP: 'bg-teal-100 text-teal-800 dark:bg-teal-900/30 dark:text-teal-300',
  INT: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/30 dark:text-indigo-300',
};

const SOURCE_KIND_LABELS: Record<string, string> = {
  category_analysis: 'Category Analysis',
  city_category_audit: 'City Category Audit',
  scan_unmatched: 'Scan Unmatched',
  manual: 'Manual',
  intelligence_seek: 'Intelligence Seek',
  category_identification: 'Category Identification',
  directory_lead_gen: 'Get Listed (Lead Gen)',
  public_suggestion: 'Public Suggestion',
  owner_submission: 'Owner Submission',
  gold_standard_candidate: 'Gold Standard Discovery',
  search_batch: 'Search Demand',
  partner_referral: 'Partner Referral',
};

const DISMISS_REASONS: ProspectDismissReason[] = ['already_customer', 'bad_fit', 'duplicate', 'unverified_closed', 'other'];

// 'all'-tab row order — actionable statuses lead, terminal rows sink.
const STATUS_ORDER: Record<string, number> = {
  intake: 0, verify_then_outreach: 1, queued: 2, in_thread: 3, hold: 4,
  campaign_created: 5, dismissed: 6,
};

/** Shared list/board status selector — 'all' shows every status. */
type QueueTab = 'all' | ProspectStatus;

const SCOPE_LABELS: Record<string, string> = {
  business: 'Business',
  category: 'Category',
  city: 'City',
  intelligence: 'Intelligence',
};

const SCOPE_BADGE_COLORS: Record<string, string> = {
  business: 'bg-gray-100 text-gray-600 dark:bg-neutral-700 dark:text-gray-300',
  category: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300',
  city: 'bg-cyan-100 text-cyan-700 dark:bg-cyan-900/40 dark:text-cyan-300',
  intelligence: 'bg-fuchsia-100 text-fuchsia-700 dark:bg-fuchsia-900/40 dark:text-fuchsia-300',
};

// ─── Helpers ─────────────────────────────────────────────────────────────

function relativeTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  const now = new Date();
  const diffMs = now.getTime() - d.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  const diffHr = Math.floor(diffMin / 60);
  const diffDay = Math.floor(diffHr / 24);
  if (diffMin < 1) return 'just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  if (diffHr < 24) return `${diffHr}h ago`;
  if (diffDay === 1) return 'yesterday';
  if (diffDay < 7) return `${diffDay}d ago`;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function hasCrisis(signals: string[] | undefined): boolean {
  return !!signals?.some((s) => CRISIS_SIGNALS.includes(s));
}

/** next_touch_at → "due now" / "in Nd" label (proving-ground worklist). */
function dueLabel(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const diffMs = new Date(iso).getTime() - Date.now();
  if (diffMs <= 0) return 'due now';
  const d = Math.floor(diffMs / 86400000);
  if (d === 0) return 'today';
  return `in ${d}d`;
}

// Status chip colors — used on 'all'-tab rows (the tab no longer labels the
// row, so the status needs its own marker). Mirrors the board lane colors.
const STATUS_CHIP: Record<string, string> = {
  intake: 'bg-sky-100 text-sky-800 dark:bg-sky-900/30 dark:text-sky-300',
  queued: 'bg-violet-100 text-violet-800 dark:bg-violet-900/30 dark:text-violet-300',
  verify_then_outreach: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300',
  in_thread: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300',
  hold: 'bg-slate-100 text-slate-700 dark:bg-slate-700/40 dark:text-slate-300',
  campaign_created: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300',
  dismissed: 'bg-gray-100 text-gray-500 dark:bg-neutral-700 dark:text-gray-500',
};

const STATUS_CHIP_LABEL: Record<string, string> = {
  intake: 'Intake',
  queued: 'Queued',
  verify_then_outreach: 'Verify',
  in_thread: 'In Thread',
  hold: 'Hold',
  campaign_created: 'Created',
  dismissed: 'Dismissed',
};

const CHANNEL_CHIP: Record<string, string> = {
  call: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300',
  email: 'bg-sky-100 text-sky-800 dark:bg-sky-900/30 dark:text-sky-300',
  sms: 'bg-violet-100 text-violet-800 dark:bg-violet-900/30 dark:text-violet-300',
  mail: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300',
  form: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-900/30 dark:text-cyan-300',
  referral: 'bg-pink-100 text-pink-800 dark:bg-pink-900/30 dark:text-pink-300',
  other: 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300',
};

function rowBorderClass(entry: ProspectQueueEntry): string {
  if (entry.status !== 'queued') return 'border-gray-200 dark:border-neutral-700';
  const signals = entry.detected_signals ?? [];
  if (hasCrisis(signals)) return 'border-red-300 dark:border-red-800';
  if (signals.length > 0) return 'border-amber-200 dark:border-amber-800';
  return 'border-gray-200 dark:border-neutral-700';
}

// ─── Component ───────────────────────────────────────────────────────────

export default function ProspectQueueClient() {
  const [entries, setEntries] = useState<ProspectQueueEntry[]>([]);
  // Per-status tallies under the active non-status filters (the backend drops
  // only the status filter) — drive every tab badge so non-active lanes report
  // real counts within the filtered set, not just the loaded page.
  const [statusCounts, setStatusCounts] = useState<Record<string, number>>({});
  const queuedCount = statusCounts['queued'] ?? 0;
  const intakeCount = statusCounts['intake'] ?? 0;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // View mode — persists in localStorage so operators land on their preferred view.
  const [viewMode, setViewMode] = useState<'list' | 'board'>(() => {
    if (typeof window !== 'undefined') {
      return (localStorage.getItem('prospectQueueView') as 'list' | 'board') ?? 'list';
    }
    return 'list';
  });
  const toggleViewMode = (mode: 'list' | 'board') => {
    setViewMode(mode);
    if (typeof window !== 'undefined') localStorage.setItem('prospectQueueView', mode);
  };

  // Filters — shared by List and Board (the views render the same filtered
  // dataset). 'all' = every status; the tab can be deep-linked via ?status=
  // (e.g. from discovery surfaces that send a prospect straight to
  // verify_then_outreach).
  const initialStatus: QueueTab = (() => {
    if (typeof window === 'undefined') return 'all';
    const param = new URLSearchParams(window.location.search).get('status');
    if (param === 'all' || param === 'intake' || param === 'verify_then_outreach' || param === 'queued' || param === 'campaign_created' || param === 'dismissed' || param === 'in_thread' || param === 'hold') {
      return param as QueueTab;
    }
    return 'all';
  })();
  const [statusTab, setStatusTab] = useState<QueueTab>(initialStatus);
  const [assignedToMe, setAssignedToMe] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [cityFilter, setCityFilter] = useState('');
  // Proving-ground lens — '' = every prospect, 'any' = affiliated with a PG
  // tree, 'none' = ungrouped (group-into-PG candidates), otherwise the PG's
  // campaign id (tree-aware server-side).
  const [pgFilter, setPgFilter] = useState('');

  // Row-level action state
  const [creatingId, setCreatingId] = useState<string | null>(null);
  const [dismissingId, setDismissingId] = useState<string | null>(null);
  const [dismissReasonOpen, setDismissReasonOpen] = useState<string | null>(null);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [savingNoteId, setSavingNoteId] = useState<string | null>(null);
  const [togglingPriorityId, setTogglingPriorityId] = useState<string | null>(null);
  const [assigningId, setAssigningId] = useState<string | null>(null);

  // Verify-then-outreach (Migration 255)
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [resolveEntry, setResolveEntry] = useState<ProspectQueueEntry | null>(null);

  // Proving ground (Migration 262) — log-outcome modal state
  const [logModalEntry, setLogModalEntry] = useState<ProspectQueueEntry | null>(null);
  const [logModalDirection, setLogModalDirection] = useState<'outbound' | 'inbound'>('outbound');

  // Queue-list PG initiation (Migration 282) — multi-select + group action.
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [groupForm, setGroupForm] = useState({
    title: '',
    scope: '' as '' | 'city' | 'category',
    category: '',
    city: '',
    state: '',
  });
  const [grouping, setGrouping] = useState(false);
  const [groupResult, setGroupResult] = useState<{
    provingGroundId: string;
    stamped: number;
    reusedExisting: boolean;
    domainExpanded: { categories: string[]; geos: Array<{ city: string; state: string | null }> };
  } | null>(null);
  // Migration 283 — populated-PG adds: an explicit target picker lets the
  // operator confirm the PG's ID constraints before the add; off-domain rows
  // soft-warn (the domain auto-expands server-side).
  const [pgOptions, setPgOptions] = useState<Campaign[]>([]);
  const [groupTargetId, setGroupTargetId] = useState('');

  // "Add to Queue" modal — lets operators capture a hot prospect discovered
  // during a deep dive, outside the audit "Add to queue" context.
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addForm, setAddForm] = useState({
    business_name: '',
    title: '',
    category: '',
    city: '',
    state: '',
    priority: 'normal' as ProspectPriority,
    note: '',
    scope: 'business' as CampaignScope,
  });
  const [addingToQueue, setAddingToQueue] = useState(false);
  const [addFeedback, setAddFeedback] = useState<{ kind: 'created' | 'already' | 'exists'; campaignId?: string; message: string } | null>(null);

  const staffUsers = useStaffUsers();
  // The current user's id — used for "assign to me". We don't have a direct
  // hook here, so we fall back to the first staff user's id only as a last
  // resort for the assign action label; the backend uses req.user.id.
  const currentUserId = staffUsers[0]?.id ?? null;

  // PG list — powers the filter-bar lens and the group modal's target
  // picker. Loaded once at mount (not just on modal open) so the filter
  // works before any grouping.
  const refreshPgOptions = useCallback(async () => {
    try {
      const r = await marketingOpsService.listCampaigns({ campaignCategory: 'proving_ground', limit: 200 });
      setPgOptions(r.items);
    } catch {
      setPgOptions([]);
    }
  }, []);

  const fetchQueue = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // One filtered dataset drives both views — List slices it by the
      // active status tab, Board slices it into lanes. No status filter:
      // the status tab is a view concern (the tabs' counts come from
      // statusCounts), and view toggling stays instant (no refetch).
      const result = await marketingOpsService.listProspectQueue({
        assigned_to: assignedToMe ? 'me' : undefined,
        category: categoryFilter || undefined,
        city: cityFilter || undefined,
        proving_ground_id: pgFilter && pgFilter !== 'any' && pgFilter !== 'none' ? pgFilter : undefined,
        pg_membership: pgFilter === 'any' || pgFilter === 'none' ? pgFilter : undefined,
        limit: 500,
        includeCampaigns: true,
      });
      setEntries(result.entries);
      setStatusCounts(result.statusCounts ?? { queued: result.queuedCount ?? 0, intake: result.intakeCount ?? 0 });
    } catch (err: any) {
      setError(err.message || 'Failed to load prospect queue');
    } finally {
      setLoading(false);
    }
  }, [assignedToMe, categoryFilter, cityFilter, pgFilter]);

  useEffect(() => {
    fetchQueue();
  }, [fetchQueue]);

  useEffect(() => {
    refreshPgOptions();
  }, [refreshPgOptions]);

  // ─── Row actions ──────────────────────────────────────────────────────

  // ── Queue-list PG grouping (Migration 282) ────────────────────────────

  const toggleSelected = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    setSelectedIds((prev) =>
      prev.size === displayEntries.length ? new Set() : new Set(displayEntries.map((e) => e.id)));
  };

  const openGroupModal = () => {
    // Prefill with the modal values across the selection — a dominant
    // category/city is a good guess for the PG's domain; conflicting values
    // leave the field blank (mixed group).
    const picked = displayEntries.filter((e) => selectedIds.has(e.id));
    const modal = (vals: Array<string | null | undefined>) => {
      const uniq = new Set(vals.filter((v): v is string => !!v));
      return uniq.size === 1 ? [...uniq][0] : '';
    };
    setGroupForm({
      title: '',
      scope: '',
      category: modal(picked.map((e) => e.category)),
      city: modal(picked.map((e) => e.city)),
      state: modal(picked.map((e) => e.state)),
    });
    setGroupResult(null);
    setGroupTargetId('');
    setGroupModalOpen(true);
    // Refresh the PG list for the "add to populated PG" target picker — the
    // modal shows the target's ID constraints before the add.
    refreshPgOptions();
  };

  // Resolved target PG — explicit pick wins; otherwise a best-effort
  // signature match previews which existing PG the auto-reuse path would hit
  // (mirrors findDuplicateCampaign's scope+category+city+state signature).
  const normStr = (v?: string | null) => (v ?? '').trim().toLowerCase();
  const resolvedTargetPg: Campaign | null = (() => {
    if (groupTargetId) return pgOptions.find((p) => p.id === groupTargetId) ?? null;
    const cat = normStr(groupForm.category);
    if (!cat) return null;
    const city = normStr(groupForm.city);
    const st = normStr(groupForm.state);
    return (
      pgOptions.find(
        (p) => normStr(p.category) === cat && normStr(p.city) === city && normStr(p.state) === st,
      ) ?? null
    );
  })();

  // Proving ground (Migration 262, spec §4.6): seeded rows sort by
  // next_touch_at — the operator's "due today" worklist. Unseeded rows keep
  // queue order after the seeded block. The shared dataset is sliced by the
  // active status tab here (the fetch is status-agnostic); 'all' groups the
  // rows by status in funnel order.
  const displayEntries = useMemo(() => {
    const scoped = statusTab === 'all' ? entries : entries.filter((e) => e.status === statusTab);
    const seeded = scoped.filter((e) => e.seed_id);
    const unseeded = scoped.filter((e) => !e.seed_id);
    const touchAsc = (a: ProspectQueueEntry, b: ProspectQueueEntry) => {
      const ta = a.next_touch_at ? new Date(a.next_touch_at).getTime() : 0;
      const tb = b.next_touch_at ? new Date(b.next_touch_at).getTime() : 0;
      return ta - tb;
    };
    seeded.sort(touchAsc);
    if (statusTab === 'all') {
      const rank = (e: ProspectQueueEntry) => STATUS_ORDER[e.status] ?? 9;
      return [
        ...seeded.sort((a, b) => rank(a) - rank(b) || touchAsc(a, b)),
        ...unseeded.sort((a, b) => rank(a) - rank(b)),
      ];
    }
    return [...seeded, ...unseeded];
  }, [entries, statusTab]);

  // Off-domain check — asserted values that fall outside the target's
  // declared domain (blank entry fields don't count as violations).
  const offDomainEntries: ProspectQueueEntry[] = (() => {
    if (!resolvedTargetPg) return [];
    const domainCats = new Set(
      [resolvedTargetPg.category, ...(resolvedTargetPg.secondary_categories ?? [])]
        .map(normStr)
        .filter(Boolean),
    );
    const geoConstrained = !!normStr(resolvedTargetPg.city);
    const domainGeos = new Set(
      [
        { city: resolvedTargetPg.city, state: resolvedTargetPg.state },
        ...((resolvedTargetPg.member_geos ?? []) as Array<{ city?: string; state?: string | null }>),
      ].map((g) => `${normStr(g.city)}|${normStr(g.state)}`),
    );
    return displayEntries
      .filter((e) => selectedIds.has(e.id))
      .filter((e) => {
        const catMiss = !!normStr(e.category) && !domainCats.has(normStr(e.category));
        const geoMiss =
          geoConstrained &&
          !!normStr(e.city) &&
          !domainGeos.has(`${normStr(e.city)}|${normStr(e.state)}`);
        return catMiss || geoMiss;
      });
  })();

  const handleGroupIntoPg = async () => {
    setGrouping(true);
    setError(null);
    try {
      const res = await marketingOpsService.groupIntoProvingGround({
        provingGroundId: groupTargetId || undefined,
        title: groupForm.title.trim(),
        scope: groupForm.scope || undefined,
        category: groupForm.category.trim() || undefined,
        city: groupForm.city.trim() || undefined,
        state: groupForm.state.trim() || undefined,
        queueEntryIds: [...selectedIds],
      });
      setGroupResult({
        provingGroundId: res.provingGround.id,
        stamped: res.stamped,
        reusedExisting: res.reusedExisting,
        domainExpanded: res.domainExpanded ?? { categories: [], geos: [] },
      });
      await Promise.all([fetchQueue(), refreshPgOptions()]); // proving_ground_id now stamped on the rows
    } catch (err: any) {
      setError(err.message || 'Failed to group into proving ground');
    } finally {
      setGrouping(false);
    }
  };

  const handleCreateCampaign = async (id: string) => {
    setCreatingId(id);
    setError(null);
    try {
      await marketingOpsService.createCampaignFromQueue(id);
      // Refresh — the row will now show status=campaign_created with a link.
      await fetchQueue();
    } catch (err: any) {
      setError(err.message || 'Failed to create campaign');
    } finally {
      setCreatingId(null);
    }
  };

  const handleDismiss = async (id: string, reason?: ProspectDismissReason) => {
    setDismissingId(id);
    setError(null);
    try {
      await marketingOpsService.dismissProspectQueue(id, reason);
      await fetchQueue();
    } catch (err: any) {
      setError(err.message || 'Failed to dismiss entry');
    } finally {
      setDismissingId(null);
      setDismissReasonOpen(null);
    }
  };

  const handleTogglePriority = async (entry: ProspectQueueEntry) => {
    if (entry.status !== 'intake' && entry.status !== 'queued' && entry.status !== 'verify_then_outreach') return;
    setTogglingPriorityId(entry.id);
    try {
      const newPriority: ProspectPriority = entry.priority === 'high' ? 'normal' : 'high';
      await marketingOpsService.updateProspectQueue(entry.id, { priority: newPriority });
      setEntries((prev) => prev.map((e) => e.id === entry.id ? { ...e, priority: newPriority } : e));
    } catch (err: any) {
      setError(err.message || 'Failed to update priority');
    } finally {
      setTogglingPriorityId(null);
    }
  };

  const handleSaveNote = async (id: string) => {
    setSavingNoteId(id);
    try {
      await marketingOpsService.updateProspectQueue(id, { note: noteDraft || null });
      setEntries((prev) => prev.map((e) => e.id === id ? { ...e, note: noteDraft || null } : e));
      setEditingNoteId(null);
    } catch (err: any) {
      setError(err.message || 'Failed to save note');
    } finally {
      setSavingNoteId(null);
    }
  };

  const handleAssignToMe = async (entry: ProspectQueueEntry) => {
    if (!currentUserId || (entry.status !== 'intake' && entry.status !== 'queued' && entry.status !== 'verify_then_outreach')) return;
    setAssigningId(entry.id);
    try {
      await marketingOpsService.updateProspectQueue(entry.id, { assigned_to: currentUserId });
      setEntries((prev) => prev.map((e) => e.id === entry.id ? { ...e, assigned_to: currentUserId } : e));
    } catch (err: any) {
      setError(err.message || 'Failed to assign');
    } finally {
      setAssigningId(null);
    }
  };

  const handleUnassign = async (entry: ProspectQueueEntry) => {
    if (entry.status !== 'intake' && entry.status !== 'queued' && entry.status !== 'verify_then_outreach') return;
    setAssigningId(entry.id);
    try {
      await marketingOpsService.updateProspectQueue(entry.id, { assigned_to: null });
      setEntries((prev) => prev.map((e) => e.id === entry.id ? { ...e, assigned_to: null, assigned_at: null } : e));
    } catch (err: any) {
      setError(err.message || 'Failed to unassign');
    } finally {
      setAssigningId(null);
    }
  };

  // ─── Proving ground: log outcome (Migration 262, spec §4.7–§4.8) ──────
  // The modal is the shared ProspectTouchLogModal — it owns channel/outcome/
  // notes state, shows the prospect's resolved contact channels, and writes
  // the canonical seed touch via logProspectTouch.

  const openLogModal = (entry: ProspectQueueEntry, direction: 'outbound' | 'inbound' = 'outbound') => {
    setLogModalDirection(direction);
    setLogModalEntry(entry);
  };

  // Account family — identity patch (also allowed on hold/in_thread).
  const handleSetFamily = async (entry: ProspectQueueEntry) => {
    const next = window.prompt(
      'Account family — prospects sharing an owner share one operator and one thread (e.g. "Tairov"). Empty to clear.',
      entry.account_family ?? '',
    );
    if (next === null) return;
    const value = next.trim() || null;
    try {
      await marketingOpsService.updateProspectQueue(entry.id, { account_family: value });
      setEntries((prev) => prev.map((e) => e.id === entry.id ? { ...e, account_family: value } : e));
    } catch (err: any) {
      setError(err.message || 'Failed to set account family');
    }
  };

  // Intake graduation (Migration 310) — promote an unvetted public-sourced
  // record to the queue or verify lane; dismissal uses the shared handler.
  const handleGraduate = async (id: string, target: 'queued' | 'verify_then_outreach') => {
    setVerifyingId(id);
    setError(null);
    try {
      await marketingOpsService.graduateProspectQueue(id, target);
      await fetchQueue();
    } catch (err: any) {
      setError(err.message || 'Failed to graduate intake entry');
    } finally {
      setVerifyingId(null);
    }
  };

  // ─── Verify-then-outreach handlers (Migration 255) ──────────────────

  const handleRequestVerification = async (id: string) => {
    setVerifyingId(id);
    setError(null);
    try {
      await marketingOpsService.requestVerification(id);
      await fetchQueue();
    } catch (err: any) {
      setError(err.message || 'Failed to request verification');
    } finally {
      setVerifyingId(null);
    }
  };

  const openResolveModal = (entry: ProspectQueueEntry) => setResolveEntry(entry);

  const openAddModal = () => {
    setAddForm({
      business_name: '',
      title: '',
      category: '',
      city: '',
      state: '',
      priority: 'normal',
      note: '',
      scope: 'business',
    });
    setAddFeedback(null);
    setAddModalOpen(true);
  };

  const handleAddToQueue = async (keepOpen: boolean) => {
    const businessName = addForm.business_name.trim();
    // title is required for all entries (primary dedup key).
    if (!addForm.title.trim()) {
      setAddFeedback({ kind: 'exists', message: 'Title is required.' });
      return;
    }
    // business_name is required only for business-scope entries.
    if (addForm.scope === 'business' && !businessName) {
      setAddFeedback({ kind: 'exists', message: 'Business name is required for business-scope entries.' });
      return;
    }
    setAddingToQueue(true);
    setAddFeedback(null);
    try {
      const input: AddToQueueInput = {
        business_name: businessName || undefined,
        title: addForm.title.trim(),
        category: addForm.category.trim() || undefined,
        city: addForm.city.trim() || undefined,
        state: addForm.state.trim() || undefined,
        source_kind: 'manual',
        priority: addForm.priority,
        note: addForm.note.trim() || undefined,
        scope: addForm.scope,
        business_snapshot: {
          rating: null,
          review_count: null,
          location: [addForm.city, addForm.state].filter(Boolean).join(', ') || null,
        },
      };
      const result: AddToQueueResult = await marketingOpsService.addToQueue(input);
      if (result.kind === 'campaign_exists') {
        setAddFeedback({
          kind: 'exists',
          campaignId: result.campaignId,
          message: 'A campaign already exists for this prospect.',
        });
      } else if (result.kind === 'already_queued') {
        setAddFeedback({ kind: 'already', message: 'Already in the queue.' });
      } else {
        await fetchQueue();
        if (keepOpen) {
          // "Save and New" — clear the form, show brief confirmation, keep modal open.
          setAddForm({ business_name: '', title: '', category: '', city: '', state: '', priority: 'normal', note: '', scope: 'business' });
          setAddFeedback({ kind: 'created', message: 'Added to the queue. Add another?' });
        } else {
          // "Add to Queue" — close the modal immediately.
          setAddModalOpen(false);
        }
      }
    } catch (err: any) {
      setAddFeedback({ kind: 'exists', message: err.message || 'Failed to add to queue' });
    } finally {
      setAddingToQueue(false);
    }
  };

  // ─── Derived ──────────────────────────────────────────────────────────

  const categoryOptions = useMemo(
    () => Array.from(new Set(entries.map((e) => e.category).filter(Boolean))) as string[],
    [entries],
  );
  const cityOptions = useMemo(
    // National-discovery prospects carry their own real city; '__all__' is a
    // scope sentinel, not a market — exclude it if it ever lands on an entry.
    () => Array.from(new Set(entries.map((e) => e.city).filter((c) => c && c.trim().toLowerCase() !== '__all__'))) as string[],
    [entries],
  );

  const totalCount = Object.values(statusCounts).reduce((a, b) => a + b, 0);
  const statusTabs: { key: QueueTab; label: string; count: number }[] = [
    { key: 'all', label: 'All', count: totalCount },
    { key: 'intake', label: 'Intake', count: statusCounts['intake'] ?? 0 },
    { key: 'queued', label: 'Queued', count: statusCounts['queued'] ?? 0 },
    { key: 'verify_then_outreach', label: 'Verify', count: statusCounts['verify_then_outreach'] ?? 0 },
    { key: 'in_thread', label: 'In Thread', count: statusCounts['in_thread'] ?? 0 },
    { key: 'hold', label: 'Hold', count: statusCounts['hold'] ?? 0 },
    { key: 'campaign_created', label: 'Created', count: statusCounts['campaign_created'] ?? 0 },
    { key: 'dismissed', label: 'Dismissed', count: statusCounts['dismissed'] ?? 0 },
  ];

  // ─── Render ────────────────────────────────────────────────────────────

  return (
    <div>
      <div className="space-y-4">

        {/* Header — the shell owns the page title; this is the queue toolbar */}
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <p className="text-sm text-gray-500 dark:text-gray-500">
            {intakeCount > 0 && (
              <button
                onClick={() => { toggleViewMode('list'); setStatusTab('intake'); }}
                className="font-semibold text-sky-600 dark:text-sky-400 hover:underline"
                title="Unvetted public suggestions and owner-submitted businesses awaiting validation — show the Intake list"
              >
                {intakeCount} new intake{intakeCount !== 1 ? 's' : ''} ·{' '}
              </button>
            )}
            {queuedCount} queued prospect{queuedCount !== 1 ? 's' : ''} awaiting action
          </p>
          <div className="flex items-center gap-2 flex-wrap">
            {/* List / Board view toggle */}
            <div className="inline-flex rounded-lg border border-gray-200 dark:border-neutral-700 overflow-hidden">
              <button
                onClick={() => toggleViewMode('list')}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium ${
                  viewMode === 'list'
                    ? 'bg-violet-600 text-white'
                    : 'bg-white text-gray-700 hover:bg-gray-50 dark:bg-neutral-800 dark:text-gray-300 dark:hover:bg-neutral-700'
                }`}
                title="List view"
              >
                <TableIcon className="w-3.5 h-3.5" />
                List
              </button>
              <button
                onClick={() => toggleViewMode('board')}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium ${
                  viewMode === 'board'
                    ? 'bg-violet-600 text-white'
                    : 'bg-white text-gray-700 hover:bg-gray-50 dark:bg-neutral-800 dark:text-gray-300 dark:hover:bg-neutral-700'
                }`}
                title="Board view (mini kanban)"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                Board
              </button>
            </div>
            <button
              onClick={openAddModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-violet-600 rounded-lg hover:bg-violet-700"
              title="Manually add a prospect to the queue (outside an audit)"
            >
              <Plus className="w-3.5 h-3.5" />
              Add to Queue
            </button>
            <button
              onClick={fetchQueue}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 dark:bg-neutral-800 dark:text-gray-200 dark:border-neutral-700 dark:hover:bg-neutral-700"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
          </div>
        </div>

        {/* Filter bar — shared by both views (same dataset, two renderings).
            The status tab doubles as the board's lane focus. */}
        <div className="mb-4 flex flex-wrap items-center gap-2">
          {/* Status tabs */}
          <div className="flex flex-wrap rounded-lg border border-gray-200 dark:border-neutral-700 overflow-hidden">
            {statusTabs.map((tab) => (
              <button
                key={tab.key}
                onClick={() => setStatusTab(tab.key)}
                className={`px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                  statusTab === tab.key
                    ? 'bg-violet-600 text-white'
                    : 'bg-white text-gray-700 hover:bg-gray-50 dark:bg-neutral-800 dark:text-gray-300 dark:hover:bg-neutral-700'
                }`}
              >
                {tab.label} ({tab.count})
              </button>
            ))}
          </div>

          {/* Assigned to me toggle */}
          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded-lg cursor-pointer hover:bg-gray-50 dark:bg-neutral-800 dark:text-gray-200 dark:border-neutral-700 dark:hover:bg-neutral-700">
            <input
              type="checkbox"
              checked={assignedToMe}
              onChange={(e) => setAssignedToMe(e.target.checked)}
              className="rounded"
            />
            Assigned to me + unassigned
          </label>

          {/* Category filter */}
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-1.5 text-xs border border-gray-300 rounded-lg bg-white dark:bg-neutral-800 dark:border-neutral-700 text-gray-900 dark:text-white"
          >
            <option value="">All categories</option>
            {categoryOptions.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>

          {/* City filter */}
          <select
            value={cityFilter}
            onChange={(e) => setCityFilter(e.target.value)}
            className="px-3 py-1.5 text-xs border border-gray-300 rounded-lg bg-white dark:bg-neutral-800 dark:border-neutral-700 text-gray-900 dark:text-white"
          >
            <option value="">All cities</option>
            {cityOptions.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>

          {/* Proving ground filter — tree-aware: a specific PG catches its
              direct members AND rows sourced from its child campaigns. */}
          <select
            value={pgFilter}
            onChange={(e) => setPgFilter(e.target.value)}
            className="px-3 py-1.5 text-xs border border-gray-300 rounded-lg bg-white dark:bg-neutral-800 dark:border-neutral-700 text-gray-900 dark:text-white"
            title="Proving ground lens — scope the queue to a PG's whole tree, to every PG, or to ungrouped prospects"
          >
            <option value="">All proving grounds</option>
            <option value="any">In any proving ground</option>
            <option value="none">No proving ground</option>
            {pgOptions.map((pg) => (
              <option key={pg.id} value={pg.id}>
                {pg.title || [pg.category, pg.city].filter(Boolean).join(' · ') || 'Proving ground'}
              </option>
            ))}
          </select>
        </div>

        {/* Error */}
        {error && (
          <div className="mb-4 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-700 px-4 py-2 text-sm text-red-800 dark:text-red-300 flex items-center justify-between">
            <span>{error}</span>
            <button onClick={() => setError(null)} className="text-red-500 hover:text-red-700"><X className="w-4 h-4" /></button>
          </div>
        )}

        {/* Loading */}
        {loading && (
          <div className="flex items-center justify-center py-12 text-gray-500 dark:text-gray-500">
            <Loader2 className="w-5 h-5 animate-spin mr-2" /> Loading queue…
          </div>
        )}

        {/* Empty state — list view only */}
        {viewMode === 'list' && !loading && displayEntries.length === 0 && (
          <div className="text-center py-12">
            <Inbox className="w-12 h-12 mx-auto text-gray-300 dark:text-neutral-600 mb-3" />
            <p className="text-sm text-gray-500 dark:text-gray-500">
              {statusTab === 'all'
                ? 'No prospects match the current filters.'
                : statusTab === 'intake'
                ? 'No intake records. Public directory suggestions and owner-submitted businesses land here automatically — validate to graduate, or dismiss.'
                : statusTab === 'queued'
                ? 'No queued prospects. Use "Add to Queue" above or "Queue" on any audit card to capture prospects for later.'
                : statusTab === 'verify_then_outreach'
                  ? 'No prospects pending verification. Move a queued prospect to "Verify" when NAP is unverified and a phone call is needed before outreach.'
                  : `No ${statusTab === 'campaign_created' ? 'created' : statusTab === 'in_thread' ? 'in-thread' : statusTab === 'hold' ? 'held' : 'dismissed'} entries.`}
            </p>
          </div>
        )}

        {/* Selection action bar — group the checked rows into a PG
            (queue-list initiation, culture-fit §6.5). */}
        {viewMode === 'list' && selectedIds.size > 0 && (
          <div className="mb-4 flex items-center gap-3 rounded-lg border border-violet-200 dark:border-violet-800 bg-violet-50 dark:bg-violet-900/20 px-4 py-2">
            <span className="text-sm text-violet-800 dark:text-violet-200 font-medium">
              {selectedIds.size} selected
            </span>
            <button
              onClick={openGroupModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-violet-600 rounded-lg hover:bg-violet-700"
              title="Stamp these queue entries with a shared proving_ground_id — creates (or reuses) the PG campaign"
            >
              <Flag className="w-3.5 h-3.5" />
              Group into Proving Ground
            </button>
            <button
              onClick={() => setSelectedIds(new Set())}
              className="text-xs text-gray-500 dark:text-gray-500 hover:text-gray-700 dark:hover:text-gray-200"
            >
              Clear selection
            </button>
          </div>
        )}

        {/* Table — list view only */}
        {viewMode === 'list' && !loading && displayEntries.length > 0 && (
          <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 dark:bg-neutral-700/30 border-b border-gray-200 dark:border-neutral-700">
                  <tr className="text-left text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-500">
                    <th className="px-3 py-2 w-8">
                      <input
                        type="checkbox"
                        checked={displayEntries.length > 0 && selectedIds.size === displayEntries.length}
                        onChange={toggleSelectAll}
                        className="rounded"
                        title="Select all visible rows"
                      />
                    </th>
                    <th className="px-3 py-2">Business</th>
                    <th className="px-3 py-2">Signals</th>
                    <th className="px-3 py-2 hidden md:table-cell">Rating</th>
                    <th className="px-3 py-2 hidden xl:table-cell">Source</th>
                    <th className="px-3 py-2 hidden lg:table-cell">Queued</th>
                    <th className="px-3 py-2">Priority</th>
                    <th className="px-3 py-2 hidden xl:table-cell">Assigned</th>
                    <th className="px-3 py-2 hidden 2xl:table-cell">Note</th>
                    <th className="px-3 py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-neutral-700">
                  {displayEntries.map((entry) => {
                    const signals = entry.detected_signals ?? [];
                    const crisis = hasCrisis(signals);
                    const assigneeLabel = staffDisplayName(staffUsers, entry.assigned_to);
                    return (
                      <tr key={entry.id} className={`border-l-4 ${rowBorderClass(entry)} hover:bg-gray-50 dark:hover:bg-neutral-700/20`}>
                        {/* PG-group selection */}
                        <td className="px-3 py-2 align-top">
                          <input
                            type="checkbox"
                            checked={selectedIds.has(entry.id)}
                            onChange={() => toggleSelected(entry.id)}
                            className="rounded"
                            title="Select for grouping into a proving ground"
                          />
                        </td>
                        {/* Business / Title */}
                        <td className="px-3 py-2 align-top">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-medium text-gray-900 dark:text-white min-w-0 break-words">
                              {entry.title || entry.business_name || `${entry.category ?? ''} · ${entry.city ?? ''}`.trim().replace(/^·|·$/g, '').trim() || 'Untitled prospect'}
                            </span>
                            {entry.is_hot_prospect && <Flame className="w-3 h-3 text-orange-500 flex-shrink-0" />}
                            {statusTab === 'all' && (
                              <span className={`rounded px-1 py-0.5 text-[9px] font-medium flex-shrink-0 ${STATUS_CHIP[entry.status] ?? STATUS_CHIP.dismissed}`}>
                                {STATUS_CHIP_LABEL[entry.status] ?? entry.status}
                              </span>
                            )}
                          </div>
                          {entry.title && entry.business_name && (
                            <div className="text-xs text-gray-500 dark:text-gray-500 mt-0.5">{entry.business_name}</div>
                          )}
                          <div className="flex items-center gap-1 text-xs text-gray-500 dark:text-gray-500 mt-0.5">
                            <MapPin className="w-3 h-3" />
                            {[entry.city, entry.state].filter(Boolean).join(', ') || '—'}
                          </div>
                          {entry.verification && (
                            <div className="mt-1">
                              <VerificationBadge verification={entry.verification} />
                            </div>
                          )}
                          {/* Proving ground: channel ladder (Migration 262) */}
                          {entry.seed_id && entry.channel_sequence && entry.channel_sequence.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1 mt-1" title="Channel ladder — current rung highlighted">
                              {entry.channel_sequence.map((rung, i) => (
                                <span
                                  key={i}
                                  className={`inline-block rounded px-1 py-0.5 text-[9px] font-medium ${
                                    rung.status === 'dead'
                                      ? 'bg-gray-100 text-gray-500 line-through dark:bg-neutral-700 dark:text-gray-500'
                                      : i === (entry.current_channel_index ?? 0)
                                        ? (CHANNEL_CHIP[rung.channel] ?? CHANNEL_CHIP.other) + ' ring-1 ring-current'
                                        : 'bg-gray-100 text-gray-500 dark:bg-neutral-700 dark:text-gray-500'
                                  }`}
                                  title={`${rung.channel}${rung.contact ? ` · ${rung.contact}` : ''}${rung.status === 'dead' ? ' (dead)' : ''}`}
                                >
                                  {rung.channel}
                                </span>
                              ))}
                            </div>
                          )}
                          {/* Spec §5.8 — mail rung at-due QR-scan decision
                              (worklist-driven; only set for mail-rung rows). */}
                          {entry.seed_id && (() => {
                            const idx = entry.current_channel_index ?? 0;
                            const onMail = entry.channel_sequence?.[idx]?.channel === 'mail';
                            if (!onMail || !entry.mail_scan_outcome || entry.mail_scan_outcome === 'not_mailed') return null;
                            const scanned = entry.mail_scan_outcome === 'scanned';
                            return (
                              <div className="mt-1">
                                <span
                                  className={`inline-block rounded px-1.5 py-0.5 text-[9px] font-medium ${
                                    scanned
                                      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300'
                                      : 'bg-gray-100 text-gray-600 dark:bg-neutral-700 dark:text-gray-300'
                                  }`}
                                  title={scanned
                                    ? 'QR scanned without claiming — owner engaged: send a second postcard or move to in_thread'
                                    : 'No QR scan after the 10-day mail window — advance the rung (or hold)'}
                                >
                                  {scanned ? 'QR scanned → follow up' : 'no scan → advance'}
                                </span>
                              </div>
                            );
                          })()}
                          {/* Account family — one owner → one operator/thread
                              (Migration 262). Click to set/edit. */}
                          {(entry.account_family || entry.seed_id) && (
                            <button
                              onClick={() => handleSetFamily(entry)}
                              className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[9px] font-medium ${
                                entry.account_family
                                  ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-300'
                                  : 'bg-transparent text-gray-500 border border-dashed border-gray-300 dark:border-neutral-600'
                              }`}
                              title="Account family — prospects sharing an owner share one operator and one thread"
                            >
                              {entry.account_family ? `family: ${entry.account_family}` : '+ account family'}
                            </button>
                          )}
                          {/* Proving-ground membership — the PG this prospect
                              belongs to (direct stamp or via its source
                              campaign's tree). Links to the cockpit. */}
                          {entry.proving_ground && (
                            <div className="mt-1">
                              <Link
                                href={`/settings/admin/marketing-ops/proving-grounds/${entry.proving_ground.id}`}
                                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[9px] font-medium bg-teal-100 text-teal-800 dark:bg-teal-900/30 dark:text-teal-300 hover:bg-teal-200 dark:hover:bg-teal-900/50"
                                title={`Proving ground: ${entry.proving_ground.title ?? [entry.proving_ground.category, entry.proving_ground.city].filter(Boolean).join(' · ') ?? entry.proving_ground.id}`}
                              >
                                <FlaskConical className="w-2.5 h-2.5" />
                                {entry.proving_ground.title ?? [entry.proving_ground.category, entry.proving_ground.city].filter(Boolean).join(' · ') ?? 'Proving ground'}
                              </Link>
                            </div>
                          )}
                        </td>

                        {/* Signals */}
                        <td className="px-3 py-2 align-top">
                          {signals.length > 0 ? (
                            <div className="flex flex-wrap items-center gap-1 max-w-[180px]">
                              <span className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${
                                crisis
                                  ? 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300'
                                  : 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'
                              }`}>
                                {signals.length}
                              </span>
                              {signals.slice(0, 2).map((code) => {
                                const family = code.split('_')[0];
                                return (
                                  <span
                                    key={code}
                                    className={`inline-block rounded px-1 py-0.5 text-[9px] font-mono break-all ${SIGNAL_FAMILY_COLORS[family] ?? 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300'}`}
                                    title={code}
                                  >
                                    {code}
                                  </span>
                                );
                              })}
                              {signals.length > 2 && (
                                <span className="text-[9px] text-gray-500" title={signals.slice(2).join(', ')}>
                                  +{signals.length - 2}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-gray-500">—</span>
                          )}
                          {/* Intelligence discovery signals (Sprint 3) */}
                          {entry.discovery_signals && entry.discovery_signals.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1 mt-1 max-w-[180px]">
                              {entry.discovery_signals.slice(0, 3).map((code) => (
                                <span
                                  key={code}
                                  className="inline-block rounded px-1 py-0.5 text-[9px] font-mono break-all bg-indigo-100 text-indigo-800 dark:bg-indigo-900/30 dark:text-indigo-300"
                                  title={code}
                                >
                                  {code}
                                </span>
                              ))}
                              {entry.discovery_signals.length > 3 && (
                                <span className="text-[9px] text-gray-500" title={entry.discovery_signals.slice(3).join(', ')}>
                                  +{entry.discovery_signals.length - 3}
                                </span>
                              )}
                            </div>
                          )}
                          {/* Business Seek Priority badge (Sprint 3) */}
                          {entry.business_seek_priority && entry.business_seek_priority !== 'normal' && (
                            <div className="mt-1">
                              <span className={`inline-block rounded px-1.5 py-0.5 text-[9px] font-medium ${
                                entry.business_seek_priority === 'hold'
                                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300'
                                  : entry.business_seek_priority === 'high'
                                    ? 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300'
                                    : 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300'
                              }`} title="Business Seek priority from intelligence discovery">
                                {entry.business_seek_priority}
                              </span>
                            </div>
                          )}
                          {/* Provenance count + run link (Sprint 3) */}
                          {entry.discovery_provenance && entry.discovery_provenance.length > 0 && (
                            <div className="text-[9px] text-gray-500 mt-1" title={entry.discovery_provenance.map(p => `${p.source} (${p.role})`).join(', ')}>
                              {entry.discovery_provenance.length} source{entry.discovery_provenance.length !== 1 ? 's' : ''}
                              {entry.intelligence_run_id && (
                                <> · <a href={`/api/admin/marketing-ops/intelligence-runs/${entry.intelligence_run_id}`} className="text-blue-500 hover:underline">run</a></>
                              )}
                            </div>
                          )}
                          {/* Seed confidence meter — composite of identity
                              corroboration, category fit, location status,
                              provenance depth, NAP completeness, and
                              verification outcome (computed at read). */}
                          {entry.seed_confidence && (
                            <div className="mt-1">
                              <span
                                className={`inline-block rounded px-1.5 py-0.5 text-[9px] font-medium ${
                                  entry.seed_confidence.band === 'high'
                                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300'
                                    : entry.seed_confidence.band === 'medium'
                                      ? 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300'
                                      : entry.seed_confidence.band === 'low'
                                        ? 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300'
                                        : 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300'
                                }`}
                                title={
                                  `Seed confidence: ${entry.seed_confidence.band}\n` +
                                  entry.seed_confidence.factors.map((f) => `${f.delta > 0 ? '+' : ''}${f.delta} ${f.label}`).join('\n')
                                }
                              >
                                seed {entry.seed_confidence.score}
                              </span>
                            </div>
                          )}
                          {/* Bronze reason attribution (Bronze Standard §7.4) —
                              the catalog blind spot(s) that surfaced this
                              prospect; rides business_snapshot from the
                              discovery card's queue action. */}
                          {(() => {
                            const attribution = (entry.business_snapshot as any)?.bronze_attribution;
                            const weaknesses = (entry.business_snapshot as any)?.competitive_weaknesses;
                            const hasBronze = Array.isArray(attribution) && attribution.length > 0;
                            const hasWeaknesses = Array.isArray(weaknesses) && weaknesses.length > 0;
                            if (!hasBronze && !hasWeaknesses) return null;
                            const tip = [
                              ...(hasBronze ? attribution.map((a: any) => `bronze: ${a.reason_key}${a.basis ? ` — ${a.basis}` : ''}`) : []),
                              ...(hasWeaknesses ? weaknesses.map((w: any) => `weakness: ${w.weakness_key}${w.basis ? ` — ${w.basis}` : ''}`) : []),
                            ].join('\n');
                            return (
                              <div className="flex flex-wrap items-center gap-1 mt-1 max-w-[180px]">
                                {hasBronze && attribution.slice(0, 2).map((a: any) => (
                                  <span
                                    key={a.reason_key}
                                    className="inline-block rounded px-1 py-0.5 text-[9px] font-mono break-all bg-amber-50 text-amber-800 border border-amber-300 dark:bg-amber-900/20 dark:text-amber-300 dark:border-amber-700"
                                    title={a.basis ? `${a.reason_key} — ${a.basis}` : a.reason_key}
                                  >
                                    bronze:{a.reason_key}
                                  </span>
                                ))}
                                {hasBronze && attribution.length > 2 && (
                                  <span className="text-[9px] text-gray-500" title={tip}>
                                    +{attribution.length - 2}
                                  </span>
                                )}
                                {/* Competitive weaknesses (spec §7) — the
                                    incumbent's named exposures, merged onto
                                    the snapshot by the dual-lane dedup (§8). */}
                                {hasWeaknesses && weaknesses.slice(0, 2).map((w: any) => (
                                  <span
                                    key={w.weakness_key}
                                    className="inline-block rounded px-1 py-0.5 text-[9px] font-mono break-all bg-rose-50 text-rose-800 border border-rose-300 dark:bg-rose-900/20 dark:text-rose-300 dark:border-rose-700"
                                    title={w.basis ? `${w.weakness_key} — ${w.basis}` : w.weakness_key}
                                  >
                                    weakness:{w.weakness_key}
                                  </span>
                                ))}
                                {hasWeaknesses && weaknesses.length > 2 && (
                                  <span className="text-[9px] text-gray-500" title={tip}>
                                    +{weaknesses.length - 2}
                                  </span>
                                )}
                              </div>
                            );
                          })()}
                        </td>

                        {/* Rating */}
                        <td className="px-3 py-2 align-top text-xs text-gray-600 dark:text-gray-500 hidden md:table-cell">
                          {entry.rating != null ? (
                            <div className="flex items-center gap-0.5">
                              <Star className="w-3 h-3 text-amber-400" />
                              {Number(entry.rating).toFixed(1)}
                              {entry.review_count != null && <span className="text-gray-500 ml-1">· {entry.review_count}</span>}
                            </div>
                          ) : '—'}
                        </td>

                        {/* Source */}
                        <td className="px-3 py-2 align-top text-xs hidden xl:table-cell">
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="text-gray-600 dark:text-gray-500">{SOURCE_KIND_LABELS[entry.source_kind] ?? entry.source_kind}</span>
                            {entry.source_scope && entry.source_scope !== 'business' && (
                              <span
                                className={`rounded px-1 py-0.5 text-[9px] font-semibold ${SCOPE_BADGE_COLORS[entry.source_scope] ?? SCOPE_BADGE_COLORS.business}`}
                                title={`Campaign scope: ${entry.source_scope}`}
                              >
                                {SCOPE_LABELS[entry.source_scope] ?? entry.source_scope}
                              </span>
                            )}
                          </div>
                          {entry.source_campaign_id && (
                            <Link
                              href={`/settings/admin/marketing-ops/campaigns/${entry.source_campaign_id}`}
                              className="block text-[10px] text-blue-600 dark:text-blue-400 hover:underline"
                            >
                              parent campaign
                            </Link>
                          )}
                        </td>

                        {/* Queued */}
                        <td className="px-3 py-2 align-top text-xs text-gray-500 dark:text-gray-500 hidden lg:table-cell">
                          {relativeTime(entry.created_at)}
                          {entry.next_touch_at && (() => {
                            const label = dueLabel(entry.next_touch_at);
                            const due = new Date(entry.next_touch_at).getTime() <= Date.now();
                            return (
                              <div className={`text-[10px] mt-0.5 ${due ? 'text-amber-600 dark:text-amber-400 font-semibold' : 'text-gray-500'}`}>
                                {due ? '● due now' : `next: ${label}`}
                              </div>
                            );
                          })()}
                          {entry.queued_by && (
                            <div className="text-[10px] text-gray-500 break-all">
                              by {staffDisplayName(staffUsers, entry.queued_by) ?? entry.queued_by.slice(0, 8)}
                            </div>
                          )}
                        </td>

                        {/* Priority */}
                        <td className="px-3 py-2 align-top">
                          {(entry.status === 'intake' || entry.status === 'queued' || entry.status === 'verify_then_outreach') ? (
                            <button
                              onClick={() => handleTogglePriority(entry)}
                              disabled={togglingPriorityId === entry.id}
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs ${
                                entry.priority === 'high'
                                  ? 'text-red-700 bg-red-50 dark:bg-red-900/20 dark:text-red-300'
                                  : 'text-gray-500 hover:bg-gray-100 dark:hover:bg-neutral-700'
                              } disabled:opacity-50`}
                              title={entry.priority === 'high' ? 'High priority — click to lower' : 'Normal priority — click to raise'}
                            >
                              {togglingPriorityId === entry.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Flag className="w-3 h-3" />}
                              {entry.priority}
                            </button>
                          ) : (
                            <span className="text-xs text-gray-500">{entry.priority}</span>
                          )}
                        </td>

                        {/* Assigned */}
                        <td className="px-3 py-2 align-top text-xs hidden xl:table-cell">
                          {(entry.status === 'intake' || entry.status === 'queued' || entry.status === 'verify_then_outreach') ? (
                            <div className="flex items-center gap-1">
                              <span className={`${assigneeLabel ? 'text-gray-700 dark:text-gray-300' : 'text-gray-500'} break-all`}>
                                {assigneeLabel ?? 'Unassigned'}
                              </span>
                              {assigningId === entry.id ? (
                                <Loader2 className="w-3 h-3 animate-spin text-gray-500" />
                              ) : assigneeLabel ? (
                                <button
                                  onClick={() => handleUnassign(entry)}
                                  className="text-gray-500 hover:text-gray-600 dark:hover:text-gray-200"
                                  title="Unassign"
                                >
                                  <UserX className="w-3 h-3" />
                                </button>
                              ) : (
                                <button
                                  onClick={() => handleAssignToMe(entry)}
                                  className="text-blue-600 dark:text-blue-400 hover:underline"
                                  title="Assign to me"
                                >
                                  <UserPlus className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          ) : (
                            <span className="text-gray-500">{assigneeLabel ?? '—'}</span>
                          )}
                        </td>

                        {/* Note */}
                        <td className="px-3 py-2 align-top text-xs hidden 2xl:table-cell">
                          {editingNoteId === entry.id ? (
                            <div className="flex items-center gap-1">
                              <input
                                type="text"
                                value={noteDraft}
                                onChange={(e) => setNoteDraft(e.target.value)}
                                onKeyDown={(e) => { if (e.key === 'Enter') handleSaveNote(entry.id); if (e.key === 'Escape') setEditingNoteId(null); }}
                                placeholder="Add note…"
                                autoFocus
                                className="w-32 px-1.5 py-0.5 text-xs border border-gray-300 dark:border-neutral-600 rounded bg-white dark:bg-neutral-800 text-gray-900 dark:text-white"
                              />
                              <button onClick={() => handleSaveNote(entry.id)} disabled={savingNoteId === entry.id} className="text-green-600 hover:text-green-700">
                                {savingNoteId === entry.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                              </button>
                              <button onClick={() => setEditingNoteId(null)} className="text-gray-500 hover:text-gray-600"><X className="w-3 h-3" /></button>
                            </div>
                          ) : (
                            <button
                              onClick={() => { setEditingNoteId(entry.id); setNoteDraft(entry.note ?? ''); }}
                              className="flex items-center gap-1 text-gray-500 dark:text-gray-500 hover:text-gray-700 dark:hover:text-gray-200 max-w-[140px]"
                            >
                              {entry.note ? (
                                <span className="truncate" title={entry.note}>{entry.note}</span>
                              ) : (
                                <Pencil className="w-3 h-3 text-gray-500" />
                              )}
                            </button>
                          )}
                        </td>

                        {/* Actions */}
                        <td className="px-3 py-2 align-top text-right">
                          <div className="flex flex-wrap items-center justify-end gap-1">
                            {/* Proving ground: log-outcome action on seeded rows
                                (hold rows unlock when the hold date passes). */}
                            {entry.seed_id && (
                              entry.status === 'queued' || entry.status === 'in_thread' ||
                              (entry.status === 'hold' && entry.next_touch_at && new Date(entry.next_touch_at) <= new Date())
                            ) && (
                              <button
                                onClick={() => openLogModal(entry)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-900/30 border border-teal-200 dark:border-teal-700 rounded hover:bg-teal-100 dark:hover:bg-teal-900/50"
                                title="Log an outreach outcome — the cadence advances the ladder and schedules the next touch"
                              >
                                <Phone className="w-3 h-3" />
                                Log
                              </button>
                            )}
                            <button
                              onClick={() => openLogModal(entry, 'inbound')}
                              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-900/30 border border-blue-200 dark:border-blue-700 rounded hover:bg-blue-100 dark:hover:bg-blue-900/50"
                              title="Log an inbound reply (email, phone, SMS, form)"
                            >
                              Inbound
                            </button>
                            {entry.status === 'intake' ? (
                              <>
                                <button
                                  onClick={() => handleGraduate(entry.id, 'queued')}
                                  disabled={verifyingId === entry.id}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-white bg-violet-600 rounded hover:bg-violet-700 disabled:opacity-50"
                                  title="Accept — graduate this intake record into the prospect queue"
                                >
                                  {verifyingId === entry.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Plus className="w-3 h-3" />}
                                  Accept
                                </button>
                                <button
                                  onClick={() => handleGraduate(entry.id, 'verify_then_outreach')}
                                  disabled={verifyingId === entry.id}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-700 rounded hover:bg-amber-100 dark:hover:bg-amber-900/50 disabled:opacity-50"
                                  title="Verify — graduate into the phone-verification gate"
                                >
                                  {verifyingId === entry.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Phone className="w-3 h-3" />}
                                  Verify
                                </button>
                                {dismissReasonOpen === entry.id ? (
                                  <div className="inline-flex items-center gap-1">
                                    <select
                                      onChange={(e) => handleDismiss(entry.id, e.target.value as ProspectDismissReason)}
                                      value=""
                                      autoFocus
                                      className="text-xs px-1 py-1 border border-gray-300 dark:border-neutral-600 rounded bg-white dark:bg-neutral-800 text-gray-900 dark:text-white"
                                    >
                                      <option value="" disabled>Reason…</option>
                                      {DISMISS_REASONS.map((r) => <option key={r} value={r}>{r.replace(/_/g, ' ')}</option>)}
                                    </select>
                                    <button onClick={() => setDismissReasonOpen(null)} className="text-gray-500 hover:text-gray-600"><X className="w-3 h-3" /></button>
                                  </div>
                                ) : (
                                  <button
                                    onClick={() => setDismissReasonOpen(entry.id)}
                                    disabled={dismissingId === entry.id}
                                    className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-gray-600 hover:text-gray-800 dark:text-gray-500 dark:hover:text-gray-200 disabled:opacity-50"
                                  >
                                    {dismissingId === entry.id ? <Loader2 className="w-3 h-3 animate-spin" /> : null}
                                    Dismiss
                                  </button>
                                )}
                              </>
                            ) : entry.status === 'queued' ? (
                              <>
                                <button
                                  onClick={() => handleCreateCampaign(entry.id)}
                                  disabled={creatingId === entry.id || !verificationClearsCampaign(entry.verification?.outcome)}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-white bg-violet-600 rounded hover:bg-violet-700 disabled:opacity-50"
                                  title={!verificationClearsCampaign(entry.verification?.outcome)
                                    ? 'Blocked — this prospect failed verification (closed/unreachable). Re-verify as operational first.'
                                    : `Create a ${entry.source_scope ?? 'business'}-scope campaign from this prospect`}
                                >
                                  {creatingId === entry.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Plus className="w-3 h-3" />}
                                  Create
                                </button>
                                <button
                                  onClick={() => handleRequestVerification(entry.id)}
                                  disabled={verifyingId === entry.id}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-700 rounded hover:bg-amber-100 dark:hover:bg-amber-900/50 disabled:opacity-50"
                                  title="Gate outreach on a phone call to confirm operational status"
                                >
                                  {verifyingId === entry.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Phone className="w-3 h-3" />}
                                  Verify
                                </button>
                                {dismissReasonOpen === entry.id ? (
                                  <div className="inline-flex items-center gap-1">
                                    <select
                                      onChange={(e) => handleDismiss(entry.id, e.target.value as ProspectDismissReason)}
                                      value=""
                                      autoFocus
                                      className="text-xs px-1 py-1 border border-gray-300 dark:border-neutral-600 rounded bg-white dark:bg-neutral-800 text-gray-900 dark:text-white"
                                    >
                                      <option value="" disabled>Reason…</option>
                                      {DISMISS_REASONS.map((r) => <option key={r} value={r}>{r.replace(/_/g, ' ')}</option>)}
                                    </select>
                                    <button onClick={() => setDismissReasonOpen(null)} className="text-gray-500 hover:text-gray-600"><X className="w-3 h-3" /></button>
                                  </div>
                                ) : (
                                  <button
                                    onClick={() => setDismissReasonOpen(entry.id)}
                                    disabled={dismissingId === entry.id}
                                    className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-gray-600 hover:text-gray-800 dark:text-gray-500 dark:hover:text-gray-200 disabled:opacity-50"
                                  >
                                    {dismissingId === entry.id ? <Loader2 className="w-3 h-3 animate-spin" /> : null}
                                    Dismiss
                                  </button>
                                )}
                              </>
                            ) : entry.status === 'verify_then_outreach' ? (
                              <>
                                <button
                                  onClick={() => openResolveModal(entry)}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-white bg-amber-600 rounded hover:bg-amber-700"
                                  title="Resolve verification — record call outcome and verified NAP"
                                >
                                  <Phone className="w-3 h-3" />
                                  Resolve
                                </button>
                                {dismissReasonOpen === entry.id ? (
                                  <div className="inline-flex items-center gap-1">
                                    <select
                                      onChange={(e) => handleDismiss(entry.id, e.target.value as ProspectDismissReason)}
                                      value=""
                                      autoFocus
                                      className="text-xs px-1 py-1 border border-gray-300 dark:border-neutral-600 rounded bg-white dark:bg-neutral-800 text-gray-900 dark:text-white"
                                    >
                                      <option value="" disabled>Reason…</option>
                                      {DISMISS_REASONS.map((r) => <option key={r} value={r}>{r.replace(/_/g, ' ')}</option>)}
                                    </select>
                                    <button onClick={() => setDismissReasonOpen(null)} className="text-gray-500 hover:text-gray-600"><X className="w-3 h-3" /></button>
                                  </div>
                                ) : (
                                  <button
                                    onClick={() => setDismissReasonOpen(entry.id)}
                                    disabled={dismissingId === entry.id}
                                    className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-gray-600 hover:text-gray-800 dark:text-gray-500 dark:hover:text-gray-200 disabled:opacity-50"
                                  >
                                    {dismissingId === entry.id ? <Loader2 className="w-3 h-3 animate-spin" /> : null}
                                    Dismiss
                                  </button>
                                )}
                              </>
                            ) : entry.status === 'campaign_created' && entry.processed_campaign_id ? (
                              <Link
                                href={`/settings/admin/marketing-ops/campaigns/${entry.processed_campaign_id}`}
                                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                              >
                                <ExternalLink className="w-3 h-3" />
                                View campaign
                              </Link>
                            ) : (
                              <span className="text-xs text-gray-500">
                                {entry.status === 'in_thread'
                                  ? 'in thread'
                                  : entry.status === 'hold'
                                    ? `hold${entry.next_touch_at ? ` · ${dueLabel(entry.next_touch_at) ?? ''}` : ''}`
                                    : entry.dismissed_reason
                                      ? entry.dismissed_reason.replace(/_/g, ' ')
                                      : 'dismissed'}
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Board view — same filtered dataset; the status tab focuses the
            matching lane ('all' shows every lane). */}
        {viewMode === 'board' && !loading && (
          <ProspectQueueBoard
            entries={entries}
            statusFocus={statusTab}
            onRefresh={fetchQueue}
            onError={(msg) => setError(msg || null)}
          />
        )}
      </div>

      {/* Proving ground: Log outcome modal (Migration 262, spec §4.7) — the
          shared touch logger; shows the prospect's resolved channels and the
          cadence ladder, then writes the canonical seed touch. */}
      {logModalEntry && (
        <ProspectTouchLogModal
          entry={logModalEntry}
          initialDirection={logModalDirection}
          onClose={() => setLogModalEntry(null)}
          onLogged={async () => {
            setLogModalEntry(null);
            await fetchQueue();
          }}
        />
      )}

      {/* Group into Proving Ground modal — stamps proving_ground_id on the
          selected queue entries and creates (or reuses) the PG campaign.
          Queue-list initiation path from culture-fit §6.5. */}
      {groupModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => !grouping && setGroupModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-xl bg-white dark:bg-neutral-800 border border-gray-200 dark:border-neutral-700 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200 dark:border-neutral-700">
              <h2 className="text-sm font-semibold text-gray-900 dark:text-white">
                Group {selectedIds.size} prospect{selectedIds.size !== 1 ? 's' : ''} into a Proving Ground
              </h2>
              <button
                onClick={() => !grouping && setGroupModalOpen(false)}
                className="text-gray-500 hover:text-gray-600 dark:hover:text-gray-200"
                disabled={grouping}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-4 py-3 space-y-3">
              {groupResult ? (
                <div className="rounded-lg bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-700 px-3 py-2">
                  <p className="text-sm text-emerald-800 dark:text-emerald-200">
                    {groupResult.reusedExisting
                      ? `Reused the existing proving ground — ${groupResult.stamped} row${groupResult.stamped !== 1 ? 's' : ''} stamped.`
                      : `Proving ground created — ${groupResult.stamped} row${groupResult.stamped !== 1 ? 's' : ''} stamped.`}
                  </p>
                  {(groupResult.domainExpanded.categories.length > 0 ||
                    groupResult.domainExpanded.geos.length > 0) && (
                    <p className="text-xs text-emerald-700 dark:text-emerald-300 mt-1">
                      Domain expanded to cover the new rows:
                      {groupResult.domainExpanded.categories.length > 0 &&
                        ` +${groupResult.domainExpanded.categories.length} categor${groupResult.domainExpanded.categories.length !== 1 ? 'ies' : 'y'} (${groupResult.domainExpanded.categories.join(', ')})`}
                      {groupResult.domainExpanded.geos.length > 0 &&
                        ` +${groupResult.domainExpanded.geos.length} geo${groupResult.domainExpanded.geos.length !== 1 ? 's' : ''} (${groupResult.domainExpanded.geos.map((g) => g.city).join(', ')})`}
                    </p>
                  )}
                  <Link
                    href={`/settings/admin/marketing-ops/proving-grounds/${groupResult.provingGroundId}`}
                    className="inline-flex items-center gap-1 mt-1 text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:underline"
                  >
                    Open cockpit <ExternalLink className="w-3 h-3" />
                  </Link>
                </div>
              ) : (
                <>
                  <p className="text-xs text-gray-500 dark:text-gray-500">
                    Creates a proving-ground campaign and stamps <code className="font-mono">proving_ground_id</code> on
                    the selected rows. Leave city blank for a mixed (geography-free) PG — it can
                    attach business children directly.
                  </p>

                  {/* Target — add to a populated PG, or let the signature
                      decide create-vs-reuse. Picking a target shows its ID
                      constraints so the operator can confirm the match. */}
                  {pgOptions.length > 0 && (
                    <div>
                      <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                        Target
                      </label>
                      <select
                        value={groupTargetId}
                        onChange={(e) => setGroupTargetId(e.target.value)}
                        disabled={grouping}
                        className="w-full px-2.5 py-1.5 text-sm border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-violet-500"
                      >
                        <option value="">Auto — create or reuse by signature</option>
                        {pgOptions.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.title || [p.city, p.category].filter(Boolean).join(' ') || p.id}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Target ID card — the resolved PG's declared domain, plus
                      a soft-gate warning when selected rows fall outside it
                      (proceeding auto-expands the domain). */}
                  {resolvedTargetPg && (
                    <div className="rounded-lg border border-gray-200 dark:border-neutral-700 bg-gray-50/60 dark:bg-neutral-900/40 px-3 py-2 space-y-1.5">
                      <p className="text-[10px] font-medium uppercase tracking-wide text-gray-500 dark:text-gray-500">
                        {groupTargetId ? 'Target PG constraints' : 'Matches existing PG'}
                      </p>
                      <p className="text-xs text-gray-700 dark:text-gray-300">
                        <span className="font-medium">{resolvedTargetPg.title || 'Proving ground'}</span>
                        {' · '}
                        {[resolvedTargetPg.category, ...(resolvedTargetPg.secondary_categories ?? [])]
                          .filter(Boolean)
                          .join(', ')}
                        {' · '}
                        {resolvedTargetPg.city
                          ? [resolvedTargetPg.city, resolvedTargetPg.state].filter(Boolean).join(', ') +
                            ((resolvedTargetPg.member_geos?.length ?? 0) > 0
                              ? ` +${resolvedTargetPg.member_geos!.length}`
                              : '')
                          : 'nationwide'}
                        {' · '}
                        <span className={resolvedTargetPg.city ? '' : 'text-teal-700 dark:text-teal-300'}>
                          {resolvedTargetPg.city ? 'fixed' : 'mixed'}
                        </span>
                      </p>
                      {offDomainEntries.length > 0 ? (
                        <p className="text-xs text-amber-700 dark:text-amber-300">
                          {offDomainEntries.length} of {selectedIds.size} selected row
                          {selectedIds.size !== 1 ? 's are' : ' is'} outside this PG&apos;s domain
                          ({offDomainEntries
                            .slice(0, 3)
                            .map((e) => e.business_name || [e.city, e.category].filter(Boolean).join(' '))
                            .join(', ')}
                          {offDomainEntries.length > 3 ? `, +${offDomainEntries.length - 3} more` : ''}).
                          Consider a new PG — or proceed and the domain auto-expands.
                        </p>
                      ) : (
                        <p className="text-xs text-emerald-700 dark:text-emerald-300">
                          All selected rows match this PG&apos;s domain.
                        </p>
                      )}
                    </div>
                  )}

                  {!groupTargetId && (
                  <>
                  {/* Title */}
                  <div>
                    <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                      PG title <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={groupForm.title}
                      onChange={(e) => setGroupForm((f) => ({ ...f, title: e.target.value }))}
                      disabled={grouping}
                      className="w-full px-2.5 py-1.5 text-sm border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-violet-500"
                      placeholder="e.g. Homer Hills Fleet — Q3 Proving Ground"
                    />
                  </div>

                  {/* Domain scope — optional; omit both fields for mixed */}
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                        Category <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        value={groupForm.category}
                        onChange={(e) => setGroupForm((f) => ({ ...f, category: e.target.value }))}
                        disabled={grouping}
                        className="w-full px-2.5 py-1.5 text-sm border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-violet-500"
                        placeholder="e.g. Fleet Services"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                        City <span className="text-gray-500 font-normal">(optional)</span>
                      </label>
                      <input
                        type="text"
                        value={groupForm.city}
                        onChange={(e) => setGroupForm((f) => ({ ...f, city: e.target.value }))}
                        disabled={grouping}
                        className="w-full px-2.5 py-1.5 text-sm border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-violet-500"
                        placeholder="(mixed geography)"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">State</label>
                    <input
                      type="text"
                      value={groupForm.state}
                      onChange={(e) => setGroupForm((f) => ({ ...f, state: e.target.value }))}
                      disabled={grouping}
                      className="w-full px-2.5 py-1.5 text-sm border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-violet-500"
                      placeholder="(optional)"
                    />
                  </div>
                  {groupForm.city && (
                    <div>
                      <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                        Domain scope
                      </label>
                      <div className="inline-flex rounded-lg border border-gray-200 dark:border-neutral-700 overflow-hidden">
                        {(['', 'city', 'category'] as const).map((s) => (
                          <button
                            key={s || 'both'}
                            type="button"
                            onClick={() => setGroupForm((f) => ({ ...f, scope: s }))}
                            disabled={grouping}
                            className={`px-3 py-1.5 text-xs font-medium disabled:opacity-50 ${
                              groupForm.scope === s
                                ? 'bg-violet-600 text-white'
                                : 'bg-white text-gray-700 hover:bg-gray-50 dark:bg-neutral-900 dark:text-gray-300 dark:hover:bg-neutral-700'
                            }`}
                          >
                            {s === '' ? 'City + Category' : s === 'city' ? 'City only' : 'Category only'}
                          </button>
                        ))}
                      </div>
                      <p className="text-[10px] text-gray-500 dark:text-gray-500 mt-1">
                        Which domain axes this PG proves on. Only relevant when a city is set.
                      </p>
                    </div>
                  )}
                  </>
                  )}
                </>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-gray-200 dark:border-neutral-700">
              {groupResult ? (
                <button
                  onClick={() => { setGroupModalOpen(false); setSelectedIds(new Set()); }}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-violet-600 rounded-lg hover:bg-violet-700"
                >
                  Done
                </button>
              ) : (
                <>
                  <button
                    onClick={() => setGroupModalOpen(false)}
                    disabled={grouping}
                    className="px-3 py-1.5 text-xs font-medium text-gray-700 dark:text-gray-300 bg-white dark:bg-neutral-800 border border-gray-300 dark:border-neutral-600 rounded-lg hover:bg-gray-50 dark:hover:bg-neutral-700 disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleGroupIntoPg}
                    disabled={
                      grouping ||
                      (!groupTargetId && (!groupForm.title.trim() || !groupForm.category.trim()))
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-violet-600 rounded-lg hover:bg-violet-700 disabled:opacity-50"
                  >
                    {grouping ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Flag className="w-3.5 h-3.5" />}
                    {groupTargetId ? 'Add & stamp' : 'Create & stamp'}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Add to Queue modal — manual prospect capture */}
      {addModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => !addingToQueue && setAddModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-xl bg-white dark:bg-neutral-800 border border-gray-200 dark:border-neutral-700 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200 dark:border-neutral-700">
              <h2 className="text-sm font-semibold text-gray-900 dark:text-white">Add Prospect to Queue</h2>
              <button
                onClick={() => !addingToQueue && setAddModalOpen(false)}
                className="text-gray-500 hover:text-gray-600 dark:hover:text-gray-200"
                disabled={addingToQueue}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-4 py-3 space-y-3">
              <p className="text-xs text-gray-500 dark:text-gray-500">
                Capture a hot prospect discovered outside an audit. Source will be recorded as <span className="font-medium">Manual</span>.
              </p>

              {/* Campaign scope — determines what kind of campaign "Create" will build */}
              <div>
                <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Campaign scope
                </label>
                <div className="inline-flex rounded-lg border border-gray-200 dark:border-neutral-700 overflow-hidden w-full">
                  {(['business', 'category', 'city', 'intelligence'] as CampaignScope[]).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setAddForm((f) => ({ ...f, scope: s }))}
                      disabled={addingToQueue}
                      className={`flex-1 px-2 py-1.5 text-xs font-medium capitalize disabled:opacity-50 ${
                        addForm.scope === s
                          ? 'bg-violet-600 text-white'
                          : 'bg-white text-gray-700 hover:bg-gray-50 dark:bg-neutral-900 dark:text-gray-300 dark:hover:bg-neutral-700'
                      }`}
                      title={
                        s === 'business'
                          ? 'One campaign focused on this single business (default)'
                          : s === 'category'
                            ? 'A category-level campaign; this business is the triggering prospect'
                            : s === 'city'
                              ? 'A city-level campaign; this business is the triggering prospect'
                              : 'An intelligence-scope discovery campaign; this business is the triggering prospect'
                      }
                    >
                      {SCOPE_LABELS[s]}
                    </button>
                  ))}
                </div>
                <p className="text-[10px] text-gray-500 dark:text-gray-500 mt-1">
                  {addForm.scope === 'business'
                    ? 'Create will build a business-scope campaign for this one business.'
                    : `Create will build a ${addForm.scope}-scope campaign; a business name is optional.`}
                </p>
              </div>

              {/* Title — required, primary dedup key for campaign-exists check */}
              <div>
                <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Title <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={addForm.title}
                  onChange={(e) => setAddForm((f) => ({ ...f, title: e.target.value }))}
                  disabled={addingToQueue}
                  className="w-full px-2.5 py-1.5 text-sm border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-violet-500"
                  placeholder="e.g. Homer Hills Fleet Services — Review Recovery"
                />
                <p className="text-[10px] text-gray-500 dark:text-gray-500 mt-1">
                  Required. Used as the primary dedup key (title + city + state) to prevent false-positive campaign collisions. Forwarded to the campaign on Create.
                </p>
              </div>

              {/* Business name — required for business scope, optional otherwise */}
              <div>
                <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Business name
                  {addForm.scope === 'business'
                    ? <span className="text-red-500"> *</span>
                    : <span className="text-gray-500 font-normal"> (optional)</span>}
                </label>
                <input
                  type="text"
                  value={addForm.business_name}
                  onChange={(e) => setAddForm((f) => ({ ...f, business_name: e.target.value }))}
                  autoFocus={addForm.scope === 'business'}
                  disabled={addingToQueue}
                  className="w-full px-2.5 py-1.5 text-sm border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-violet-500"
                  placeholder="e.g. Joe's Pizza"
                />
              </div>

              {/* Category + City */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Category</label>
                  <input
                    type="text"
                    value={addForm.category}
                    onChange={(e) => setAddForm((f) => ({ ...f, category: e.target.value }))}
                    disabled={addingToQueue}
                    className="w-full px-2.5 py-1.5 text-sm border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-violet-500"
                    placeholder="restaurant"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">City</label>
                  <input
                    type="text"
                    value={addForm.city}
                    onChange={(e) => setAddForm((f) => ({ ...f, city: e.target.value }))}
                    disabled={addingToQueue}
                    className="w-full px-2.5 py-1.5 text-sm border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-violet-500"
                    placeholder="Austin"
                  />
                </div>
              </div>

              {/* State + Priority */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">State</label>
                  <input
                    type="text"
                    value={addForm.state}
                    onChange={(e) => setAddForm((f) => ({ ...f, state: e.target.value }))}
                    disabled={addingToQueue}
                    className="w-full px-2.5 py-1.5 text-sm border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-violet-500"
                    placeholder="TX"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Priority</label>
                  <select
                    value={addForm.priority}
                    onChange={(e) => setAddForm((f) => ({ ...f, priority: e.target.value as ProspectPriority }))}
                    disabled={addingToQueue}
                    className="w-full px-2.5 py-1.5 text-sm border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-violet-500"
                  >
                    <option value="normal">Normal</option>
                    <option value="high">High</option>
                  </select>
                </div>
              </div>

              {/* Note */}
              <div>
                <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Note</label>
                <textarea
                  value={addForm.note}
                  onChange={(e) => setAddForm((f) => ({ ...f, note: e.target.value }))}
                  disabled={addingToQueue}
                  rows={2}
                  className="w-full px-2.5 py-1.5 text-sm border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-violet-500"
                  placeholder="Optional context (e.g. discovered while auditing a competitor)"
                />
              </div>

              {/* Feedback */}
              {addFeedback && (
                <div className={`rounded-lg px-3 py-2 text-xs ${
                  addFeedback.kind === 'created'
                    ? 'bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-300 border border-green-200 dark:border-green-800'
                    : addFeedback.kind === 'already'
                      ? 'bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                      : 'bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800'
                }`}>
                  <span>{addFeedback.message}</span>
                  {addFeedback.kind === 'exists' && addFeedback.campaignId && (
                    <Link
                      href={`/settings/admin/marketing-ops/campaigns/${addFeedback.campaignId}`}
                      className="ml-1 underline hover:no-underline"
                    >
                      View campaign
                    </Link>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-gray-200 dark:border-neutral-700">
              <button
                onClick={() => setAddModalOpen(false)}
                disabled={addingToQueue}
                className="px-3 py-1.5 text-xs font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-neutral-700 rounded-lg"
              >
                Close
              </button>
              <button
                onClick={() => handleAddToQueue(true)}
                disabled={addingToQueue || !addForm.title.trim() || (addForm.scope === 'business' && !addForm.business_name.trim())}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-900/20 border border-violet-200 dark:border-violet-800 rounded-lg hover:bg-violet-100 dark:hover:bg-violet-900/30 disabled:opacity-50"
                title="Save and keep the modal open for another entry"
              >
                {addingToQueue ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                Save and New
              </button>
              <button
                onClick={() => handleAddToQueue(false)}
                disabled={addingToQueue || !addForm.title.trim() || (addForm.scope === 'business' && !addForm.business_name.trim())}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-violet-600 rounded-lg hover:bg-violet-700 disabled:opacity-50"
              >
                {addingToQueue ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                Add to Queue
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Verify-then-outreach resolution modal (shared) */}
      {resolveEntry && (
        <ResolveVerificationModal
          entry={resolveEntry}
          onClose={() => setResolveEntry(null)}
          onResolved={fetchQueue}
        />
      )}
    </div>
  );
}
