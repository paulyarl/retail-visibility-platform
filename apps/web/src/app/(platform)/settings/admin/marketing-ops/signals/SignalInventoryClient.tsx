'use client';

/**
 * SignalInventoryClient — operator actionable surface for the signal capture
 * inventory (migration 384).
 *
 * Running inventory of detected signals captured automatically at audit
 * import. Operator workflow per row:
 *   - checkbox: mark acted after acting on the item externally (PATCHes
 *     immediately); unchecking clears the acted mark but preserves the
 *     note/category history
 *   - optional action category dropdown + note, persisted for historical
 *     reference; the category is a first-class filter in the filter bar
 *   - evidence expander: authored narrative first, mechanical detail below
 *
 * Gap families (RA/DS/WC/CP/VP/OX) are problems-to-fix; INT_* codes are
 * assets-to-use in outreach — the family filter chip row separates the lens.
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  RefreshCw, ChevronDown, ChevronRight, ExternalLink, AlertCircle,
  CheckCircle2, Clock, StickyNote,
} from 'lucide-react';
import Link from 'next/link';
import marketingOpsService, {
  type SignalCaptureRow,
  type HostRegistryRow,
  SIGNAL_ACTION_CATEGORIES,
  SIGNAL_ACTION_CATEGORY_LABELS,
  type SignalActionCategory,
} from '@/services/MarketingOpsService';

const FAMILY_COLORS: Record<string, string> = {
  RA: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300',
  DS: 'bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300',
  WC: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300',
  CP: 'bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300',
  VP: 'bg-teal-100 text-teal-800 dark:bg-teal-900/30 dark:text-teal-300',
  OX: 'bg-pink-100 text-pink-800 dark:bg-pink-900/30 dark:text-pink-300',
  INT: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300',
};

const FAMILY_LABELS: Record<string, string> = {
  RA: 'Reputation',
  DS: 'Digital Surface',
  WC: 'Website & Conversion',
  CP: 'Cross-Platform',
  VP: 'Visual Proof',
  OX: 'Outreach Execution',
  INT: 'Intelligence Assets',
};

const QUALITY_BADGES: Record<string, { label: string; cls: string }> = {
  authored: { label: 'authored', cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300' },
  mechanical: { label: 'mechanical', cls: 'bg-sky-100 text-sky-800 dark:bg-sky-900/30 dark:text-sky-300' },
  bare: { label: 'bare', cls: 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300' },
};

function familyOf(code: string): string {
  return code.split('_')[0];
}

function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function humanize(code: string): string {
  return code.replace(/^(RA|DS|WC|CP|VP|OX|INT)_/, '').replace(/_/g, ' ').toLowerCase();
}

export default function SignalInventoryClient() {
  const [rows, setRows] = useState<SignalCaptureRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters — action_category is a first-class filter per the operator workflow.
  const [family, setFamily] = useState<string>('');
  const [status, setStatus] = useState<string>('open');
  const [acted, setActed] = useState<string>('');
  const [actionCategory, setActionCategory] = useState<string>('');
  const [quality, setQuality] = useState<string>('');
  const [signalCode, setSignalCode] = useState<string>('');

  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState<Set<string>>(new Set());
  // Local edit state for note/category per row (seeded from the row on expand).
  const [edits, setEdits] = useState<Record<string, { category: string; note: string }>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await marketingOpsService.listSignalCaptures({
        family: family || undefined,
        status: status || undefined,
        acted: (acted as 'acted' | 'unacted') || undefined,
        action_category: actionCategory || undefined,
        context_quality: quality || undefined,
        signal_code: signalCode || undefined,
        limit: 300,
      });
      setRows(res.rows);
      setTotal(res.total);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [family, status, acted, actionCategory, quality, signalCode]);

  useEffect(() => { load(); }, [load]);

  const patchRow = useCallback(async (row: SignalCaptureRow, patch: { acted: boolean; action_category?: string | null; action_note?: string | null }) => {
    setSaving((s) => new Set(s).add(row.id));
    try {
      const updated = await marketingOpsService.recordSignalCaptureAction(row.id, patch);
      setRows((rs) => rs.map((r) => (r.id === row.id ? { ...r, ...updated } : r)));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving((s) => { const n = new Set(s); n.delete(row.id); return n; });
    }
  }, []);

  const toggleActed = useCallback((row: SignalCaptureRow) => {
    const edit = edits[row.id];
    patchRow(row, {
      acted: !row.acted_at,
      action_category: edit?.category || undefined,
      action_note: edit?.note || undefined,
    });
  }, [edits, patchRow]);

  const saveDetails = useCallback((row: SignalCaptureRow) => {
    const edit = edits[row.id];
    if (!edit) return;
    patchRow(row, {
      acted: Boolean(row.acted_at),
      action_category: edit.category || null,
      action_note: edit.note || null,
    });
  }, [edits, patchRow]);

  const toggleExpand = useCallback((row: SignalCaptureRow) => {
    setExpanded((s) => {
      const n = new Set(s);
      if (n.has(row.id)) n.delete(row.id);
      else {
        n.add(row.id);
        // Seed edit state from the row on first expand.
        setEdits((e) => e[row.id] ? e : {
          ...e,
          [row.id]: { category: row.action_category ?? '', note: row.action_note ?? '' },
        });
      }
      return n;
    });
  }, []);

  // Distinct signal codes present in the current result set — powers the
  // code filter dropdown so operators can drill into e.g. WC_BUILDER_SUBDOMAIN.
  const distinctCodes = useMemo(() => {
    const set = new Set(rows.map((r) => r.signal_code));
    return Array.from(set).sort();
  }, [rows]);

  // Group rows by family for the gap/asset lens sections.
  const grouped = useMemo(() => {
    const byFamily = new Map<string, SignalCaptureRow[]>();
    for (const row of rows) {
      const fam = familyOf(row.signal_code);
      if (!byFamily.has(fam)) byFamily.set(fam, []);
      byFamily.get(fam)!.push(row);
    }
    return Array.from(byFamily.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [rows]);

  return (
    <div className="space-y-4">
      <HostRegistryPanel />

      {/* Filter bar */}
      <div className="flex flex-wrap items-center gap-2">
        <select value={family} onChange={(e) => setFamily(e.target.value)}
          className="rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1.5 text-sm">
          <option value="">All families</option>
          {Object.entries(FAMILY_LABELS).map(([k, v]) => <option key={k} value={k}>{k} — {v}</option>)}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)}
          className="rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1.5 text-sm">
          <option value="open">Open</option>
          <option value="stale">Stale</option>
          <option value="">All statuses</option>
        </select>
        <select value={acted} onChange={(e) => setActed(e.target.value)}
          className="rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1.5 text-sm">
          <option value="">Acted + unacted</option>
          <option value="unacted">Unacted</option>
          <option value="acted">Acted</option>
        </select>
        <select value={actionCategory} onChange={(e) => setActionCategory(e.target.value)}
          className="rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1.5 text-sm">
          <option value="">Any action category</option>
          {SIGNAL_ACTION_CATEGORIES.map((c) => <option key={c} value={c}>{SIGNAL_ACTION_CATEGORY_LABELS[c]}</option>)}
        </select>
        <select value={quality} onChange={(e) => setQuality(e.target.value)}
          className="rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1.5 text-sm">
          <option value="">Any context quality</option>
          <option value="authored">Authored</option>
          <option value="mechanical">Mechanical</option>
          <option value="bare">Bare</option>
        </select>
        <select value={signalCode} onChange={(e) => setSignalCode(e.target.value)}
          className="rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1.5 text-sm max-w-[220px]">
          <option value="">Any signal code</option>
          {distinctCodes.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <button onClick={load} disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-md border border-gray-300 dark:border-gray-600 px-2.5 py-1.5 text-sm hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-50">
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
        <span className="text-xs text-gray-500 dark:text-gray-400 ml-auto">
          {total} capture{total === 1 ? '' : 's'}
        </span>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 dark:bg-red-900/20 dark:border-red-800 px-3 py-2 text-sm text-red-700 dark:text-red-300">
          <AlertCircle size={15} /> {error}
        </div>
      )}

      {!loading && rows.length === 0 && !error && (
        <div className="rounded-md border border-dashed border-gray-300 dark:border-gray-600 px-6 py-10 text-center text-sm text-gray-500 dark:text-gray-400">
          No signal captures match these filters. Captures appear automatically when signal-bearing audits are imported.
        </div>
      )}

      {/* Family-grouped inventory */}
      {grouped.map(([fam, famRows]) => (
        <section key={fam} className="space-y-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-gray-700 dark:text-gray-200">
            <span className={`inline-flex items-center rounded px-1.5 py-0.5 text-xs font-medium ${FAMILY_COLORS[fam] ?? 'bg-gray-100 text-gray-700'}`}>{fam}</span>
            {FAMILY_LABELS[fam] ?? fam}
            {fam === 'INT' && <span className="text-xs font-normal text-gray-500">— outreach assets, not defects</span>}
            <span className="text-xs font-normal text-gray-400">({famRows.length})</span>
          </h2>
          <div className="divide-y divide-gray-200 dark:divide-gray-700 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/50">
            {famRows.map((row) => (
              <CaptureRow
                key={row.id}
                row={row}
                expanded={expanded.has(row.id)}
                saving={saving.has(row.id)}
                edit={edits[row.id]}
                onToggleExpand={() => toggleExpand(row)}
                onToggleActed={() => toggleActed(row)}
                onEditChange={(edit) => setEdits((e) => ({ ...e, [row.id]: edit }))}
                onSaveDetails={() => saveDetails(row)}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

// ─── Row ─────────────────────────────────────────────────────────────────

function CaptureRow({
  row, expanded, saving, edit, onToggleExpand, onToggleActed, onEditChange, onSaveDetails,
}: {
  row: SignalCaptureRow;
  expanded: boolean;
  saving: boolean;
  edit?: { category: string; note: string };
  onToggleExpand: () => void;
  onToggleActed: () => void;
  onEditChange: (edit: { category: string; note: string }) => void;
  onSaveDetails: () => void;
}) {
  const campaign = row.mkt_campaigns_list;
  const quality = QUALITY_BADGES[row.context_quality] ?? QUALITY_BADGES.bare;
  const actedOn = Boolean(row.acted_at);

  return (
    <div className={`px-3 py-2.5 ${actedOn ? 'opacity-70' : ''}`}>
      <div className="flex items-start gap-3">
        {/* Acted checkbox — the primary operator action */}
        <input
          type="checkbox"
          checked={actedOn}
          disabled={saving}
          onChange={onToggleActed}
          title={actedOn ? `Acted ${fmtDate(row.acted_at)} — uncheck to reopen` : 'Mark acted'}
          className="mt-1 h-4 w-4 rounded border-gray-300 accent-emerald-600 cursor-pointer disabled:cursor-wait"
        />

        {/* Signal + business summary */}
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-mono text-xs font-semibold text-gray-900 dark:text-gray-100">{row.signal_code}</span>
            <span className="text-xs text-gray-500 dark:text-gray-400">{humanize(row.signal_code)}</span>
            <span className={`inline-flex items-center rounded px-1 py-0.5 text-[10px] font-medium ${quality.cls}`}>{quality.label}</span>
            <span className={`inline-flex items-center rounded px-1 py-0.5 text-[10px] font-medium ${row.source === 'model_emitted' ? 'bg-violet-100 text-violet-800 dark:bg-violet-900/30 dark:text-violet-300' : 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300'}`}>
              {row.source === 'model_emitted' ? 'analyst' : 'derived'}
            </span>
            {row.status === 'stale' && (
              <span className="inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[10px] font-medium bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300">
                <Clock size={10} /> not in latest audit
              </span>
            )}
            {row.action_category && (
              <span className="inline-flex items-center rounded px-1 py-0.5 text-[10px] font-medium bg-indigo-100 text-indigo-800 dark:bg-indigo-900/30 dark:text-indigo-300">
                {SIGNAL_ACTION_CATEGORY_LABELS[row.action_category]}
              </span>
            )}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-gray-600 dark:text-gray-300">
            {campaign && (
              <Link href={`/settings/admin/marketing-ops/campaigns/${campaign.id}`}
                className="font-medium text-blue-600 dark:text-blue-400 hover:underline">
                {campaign.business_name ?? 'Unnamed'}{campaign.city ? ` · ${campaign.city}${campaign.state ? `, ${campaign.state}` : ''}` : ''}
              </Link>
            )}
            {campaign?.category && (
              <span className="inline-flex items-center rounded px-1 py-0.5 text-[10px] font-medium bg-teal-50 text-teal-700 dark:bg-teal-900/30 dark:text-teal-300"
                title={`Campaign ${campaign.id} — sibling campaigns for the same business are distinguished by this category`}>
                {humanize(campaign.category)}
              </span>
            )}
            {row.subject_url && (
              <a href={row.subject_url} target="_blank" rel="noreferrer"
                className="inline-flex items-center gap-0.5 text-gray-500 dark:text-gray-400 hover:text-blue-600 dark:hover:text-blue-400 truncate max-w-[280px]">
                <ExternalLink size={11} /> {row.subject_url.replace(/^https?:\/\//, '')}
              </a>
            )}
          </div>
        </div>

        {/* Timing + expand */}
        <div className="flex items-center gap-3 shrink-0">
          <div className="text-right text-[11px] leading-4 text-gray-500 dark:text-gray-400">
            <div>first {fmtDate(row.first_seen_at)}</div>
            <div title={`Detected in ${row.audit_count} audit import${row.audit_count === 1 ? '' : 's'} for this campaign`}>
              last {fmtDate(row.last_seen_at)} · {row.audit_count} audit{row.audit_count === 1 ? '' : 's'}
            </div>
          </div>
          <button onClick={onToggleExpand}
            className="rounded p-1 hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-500">
            {expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
          </button>
        </div>
      </div>

      {/* Expanded: evidence + action workflow */}
      {expanded && (
        <div className="mt-3 ml-7 grid gap-4 md:grid-cols-[1fr_260px]">
          <EvidencePanel row={row} />
          <div className="space-y-2 rounded-md border border-gray-200 dark:border-gray-700 p-3 bg-gray-50 dark:bg-gray-800">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-gray-700 dark:text-gray-200">
              <StickyNote size={13} /> Action record
            </div>
            <select
              value={edit?.category ?? ''}
              onChange={(e) => onEditChange({ category: e.target.value, note: edit?.note ?? '' })}
              className="w-full rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-2 py-1.5 text-xs">
              <option value="">No category</option>
              {SIGNAL_ACTION_CATEGORIES.map((c) => <option key={c} value={c}>{SIGNAL_ACTION_CATEGORY_LABELS[c]}</option>)}
            </select>
            <textarea
              value={edit?.note ?? ''}
              onChange={(e) => onEditChange({ category: edit?.category ?? '', note: e.target.value })}
              placeholder="Optional note — what was done, who was contacted, outcome…"
              rows={3}
              className="w-full rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-2 py-1.5 text-xs resize-y"
            />
            <button
              onClick={onSaveDetails}
              disabled={saving}
              className="w-full rounded-md bg-gray-900 dark:bg-gray-100 text-white dark:text-gray-900 px-2 py-1.5 text-xs font-medium hover:opacity-90 disabled:opacity-50">
              {saving ? 'Saving…' : 'Save action record'}
            </button>
            {row.acted_at && (
              <div className="flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 size={11} /> Acted {fmtDate(row.acted_at)}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Evidence panel — narrative first, mechanical detail below ───────────

function EvidencePanel({ row }: { row: SignalCaptureRow }) {
  const ev = row.evidence;
  if (!ev) {
    return <div className="text-xs text-gray-400 italic">No evidence captured — bare code emission.</div>;
  }
  const mech = ev.mechanical ?? {};
  return (
    <div className="space-y-2 text-xs">
      {ev.narrative && (
        <p className="text-gray-800 dark:text-gray-100 leading-relaxed">{ev.narrative}</p>
      )}
      {ev.opportunity && (
        <p className="text-emerald-700 dark:text-emerald-400"><span className="font-semibold">Opportunity:</span> {ev.opportunity}</p>
      )}
      {ev.evidence_citation && (
        <p className="text-gray-500 dark:text-gray-400"><span className="font-semibold">Cited:</span> {ev.evidence_citation}</p>
      )}
      {mech.checklist_evidence && (
        <p className="text-gray-700 dark:text-gray-300"><span className="font-semibold">Checklist evidence:</span> {mech.checklist_evidence}</p>
      )}
      {Array.isArray(mech.issue_texts) && mech.issue_texts.length > 0 && (
        <div>
          <div className="font-semibold text-gray-600 dark:text-gray-300">Website issues</div>
          <ul className="list-disc pl-4 text-gray-600 dark:text-gray-400">
            {mech.issue_texts.map((t, i) => <li key={i}>{t}</li>)}
          </ul>
        </div>
      )}
      {Array.isArray(mech.conversion_opportunities) && mech.conversion_opportunities.length > 0 && (
        <div>
          <div className="font-semibold text-gray-600 dark:text-gray-300">Conversion opportunities</div>
          <ul className="list-disc pl-4 text-gray-600 dark:text-gray-400">
            {mech.conversion_opportunities.map((t, i) => <li key={i}>{t}</li>)}
          </ul>
        </div>
      )}
      {mech.nap_excerpt && Array.isArray((mech.nap_excerpt as any).material_issues) && (
        <div>
          <div className="font-semibold text-gray-600 dark:text-gray-300">NAP material issues</div>
          <ul className="list-disc pl-4 text-gray-600 dark:text-gray-400">
            {((mech.nap_excerpt as any).material_issues as string[]).map((t, i) => <li key={i}>{t}</li>)}
          </ul>
        </div>
      )}
      {Array.isArray(mech.outreach_evidence) && mech.outreach_evidence.length > 0 && (
        <div>
          <div className="font-semibold text-gray-600 dark:text-gray-300">Outreach evidence</div>
          <ul className="list-disc pl-4 text-gray-600 dark:text-gray-400">
            {mech.outreach_evidence.map((t, i) => <li key={i}>{t}</li>)}
          </ul>
        </div>
      )}
      {Array.isArray(mech.market_opportunities) && mech.market_opportunities.length > 0 && (
        <div>
          <div className="font-semibold text-gray-600 dark:text-gray-300">Market opportunities</div>
          <ul className="list-disc pl-4 text-gray-600 dark:text-gray-400">
            {mech.market_opportunities.map((t, i) => <li key={i}>{t}</li>)}
          </ul>
        </div>
      )}
      {mech.review_metrics && Object.keys(mech.review_metrics).length > 0 && (
        <div className="text-gray-600 dark:text-gray-400">
          <span className="font-semibold text-gray-600 dark:text-gray-300">Review metrics: </span>
          {Object.entries(mech.review_metrics).map(([k, v]) => `${k.replace(/^observable_/, '').replace(/_/g, ' ')}: ${v}`).join(' · ')}
        </div>
      )}
      {Array.isArray(ev.occurrences) && ev.occurrences.length > 0 && (
        <div>
          <div className="font-semibold text-gray-600 dark:text-gray-300">
            Detection history — {ev.occurrences.length} audit{ev.occurrences.length === 1 ? '' : 's'}
          </div>
          <ul className="pl-1 text-gray-600 dark:text-gray-400 space-y-0.5">
            {[...ev.occurrences].reverse().map((o, i) => (
              <li key={`${o.audit_id}-${i}`} className="flex flex-wrap items-center gap-x-2">
                <span className="text-gray-500 dark:text-gray-400">{fmtDate(o.seen_at)}</span>
                {/* A capture row is per-campaign, so every sighting resolves to
                    this row's campaign — link straight to its Audits tab. */}
                {row.mkt_campaigns_list ? (
                  <Link
                    href={`/settings/admin/marketing-ops/campaigns/${row.campaign_id}?tab=audits#audit-${o.audit_id}`}
                    className="font-mono text-[10px] text-blue-600 dark:text-blue-400 hover:underline"
                    title={`Open audit ${o.audit_id} on this campaign's Audits tab`}>
                    {o.audit_id.slice(0, 18)}…
                  </Link>
                ) : (
                  <span className="font-mono text-[10px] text-gray-400 dark:text-gray-500" title="Audit id">{o.audit_id.slice(0, 18)}…</span>
                )}
                <span className="text-[10px] text-gray-400 dark:text-gray-500">{o.lane === 'model_emitted' ? 'analyst' : o.lane} · {o.quality}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {!ev.narrative && !mech.checklist_evidence && Object.keys(mech).length === 0 && (
        <div className="text-gray-400 italic">No extractable context — bare code emission.</div>
      )}
    </div>
  );
}

// ─── Host registry panel — operator-extensible host classification ───────
//
// Newly discovered builder/social hosts (the ueniweb.com case) are registered
// as found — active rows merge into the classifier cache so the next audit
// import derives the signal instead of depending on the model emitting it.

function HostRegistryPanel() {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<HostRegistryRow[]>([]);
  const [host, setHost] = useState('');
  const [hostClass, setHostClass] = useState<'builder_subdomain' | 'social_platform'>('builder_subdomain');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setRows(await marketingOpsService.listHostRegistry());
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => { if (open) load(); }, [open, load]);

  const submit = useCallback(async () => {
    if (!host.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await marketingOpsService.registerHost({ host: host.trim(), host_class: hostClass, notes: notes.trim() || null });
      setHost('');
      setNotes('');
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }, [host, hostClass, notes, load]);

  const toggleActive = useCallback(async (row: HostRegistryRow) => {
    try {
      await marketingOpsService.setHostRegistryActive(row.id, !row.active);
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  }, [load]);

  return (
    <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/50">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700/50 rounded-lg">
        {open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
        Host classification registry
        <span className="text-xs font-normal text-gray-500 dark:text-gray-400">
          — register new builder/social hosts as found in the wild; they classify without a deploy
        </span>
      </button>
      {open && (
        <div className="border-t border-gray-200 dark:border-gray-700 px-3 py-3 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={host}
              onChange={(e) => setHost(e.target.value)}
              placeholder="example.com or full URL"
              className="rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-2 py-1.5 text-xs w-52"
            />
            <select
              value={hostClass}
              onChange={(e) => setHostClass(e.target.value as 'builder_subdomain' | 'social_platform')}
              className="rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-2 py-1.5 text-xs">
              <option value="builder_subdomain">Builder subdomain</option>
              <option value="social_platform">Social platform</option>
            </select>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Notes — where seen, when (optional)"
              className="rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-2 py-1.5 text-xs flex-1 min-w-[180px]"
            />
            <button
              onClick={submit}
              disabled={busy || !host.trim()}
              className="rounded-md bg-gray-900 dark:bg-gray-100 text-white dark:text-gray-900 px-3 py-1.5 text-xs font-medium hover:opacity-90 disabled:opacity-50">
              {busy ? 'Registering…' : 'Register host'}
            </button>
          </div>
          {error && (
            <div className="flex items-center gap-2 text-xs text-red-600 dark:text-red-400">
              <AlertCircle size={13} /> {error}
            </div>
          )}
          {rows.length === 0 ? (
            <div className="text-xs text-gray-400 italic">No registry entries — the code constants are the floor.</div>
          ) : (
            <div className="grid gap-1">
              {rows.map((row) => (
                <div key={row.id} className={`flex items-center gap-3 text-xs ${row.active ? '' : 'opacity-50'}`}>
                  <span className="font-mono font-medium text-gray-800 dark:text-gray-100 w-52 truncate">{row.host}</span>
                  <span className={`inline-flex items-center rounded px-1 py-0.5 text-[10px] font-medium ${row.host_class === 'builder_subdomain' ? 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300' : 'bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300'}`}>
                    {row.host_class === 'builder_subdomain' ? 'builder' : 'social'}
                  </span>
                  {row.notes && <span className="text-gray-500 dark:text-gray-400 truncate flex-1">{row.notes}</span>}
                  <button
                    onClick={() => toggleActive(row)}
                    className="ml-auto rounded border border-gray-300 dark:border-gray-600 px-1.5 py-0.5 text-[10px] hover:bg-gray-100 dark:hover:bg-gray-700">
                    {row.active ? 'Deactivate' : 'Reactivate'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
