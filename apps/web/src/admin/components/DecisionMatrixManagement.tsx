'use client';

/**
 * DecisionMatrixManagement — Slice 6.5 admin UI.
 *
 * Draft/edit the surface × mode working set, preview compatibility, publish
 * immutable releases, rollback, and review the audit trail. Publish runs
 * server-side validation against tier/feature truth — a 422 surfaces issues
 * here verbatim.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  adminDecisionMatrixService,
  type MatrixSurface,
  type MatrixMode,
  type MatrixCell,
  type MatrixRelease,
  type MatrixAuditEntry,
  type PublishIssue,
} from '@/services/AdminDecisionMatrixService';

const COMPAT_STYLES: Record<string, string> = {
  compatible: 'bg-green-100 text-green-800 border-green-300',
  unsupported: 'bg-amber-100 text-amber-800 border-amber-300',
  hidden: 'bg-neutral-100 text-neutral-500 border-neutral-300',
};

interface CellDraft {
  compatibility: 'compatible' | 'unsupported' | 'hidden';
  tier_key: string;
  feature_key: string;
  cta_label: string;
  cta_href: string;
  notes: string;
}

function cellDraft(cell: MatrixCell | undefined): CellDraft {
  return {
    compatibility: cell?.compatibility ?? 'hidden',
    tier_key: cell?.tier_key ?? '',
    feature_key: cell?.feature_key ?? '',
    cta_label: cell?.cta_label ?? '',
    cta_href: cell?.cta_href ?? '',
    notes: cell?.notes ?? '',
  };
}

export default function DecisionMatrixManagement() {
  const [surfaces, setSurfaces] = useState<MatrixSurface[]>([]);
  const [modes, setModes] = useState<MatrixMode[]>([]);
  const [cells, setCells] = useState<MatrixCell[]>([]);
  const [releases, setReleases] = useState<MatrixRelease[]>([]);
  const [audit, setAudit] = useState<MatrixAuditEntry[]>([]);
  const [latestRelease, setLatestRelease] = useState<MatrixRelease | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [issues, setIssues] = useState<PublishIssue[]>([]);
  const [editing, setEditing] = useState<string | null>(null); // `${surface_key}×${mode_key}`
  const [draft, setDraft] = useState<CellDraft>(cellDraft(undefined));
  const [publishNotes, setPublishNotes] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ws, rels, aud] = await Promise.all([
        adminDecisionMatrixService.getWorkingSet(),
        adminDecisionMatrixService.listReleases(),
        adminDecisionMatrixService.listAudit(),
      ]);
      setSurfaces(ws.surfaces);
      setModes(ws.modes);
      setCells(ws.cells);
      setLatestRelease(ws.latestRelease);
      setReleases(rels);
      setAudit(aud);
    } catch (e: any) {
      setError(e?.message || 'Failed to load decision matrix');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const cellFor = useCallback(
    (surfaceKey: string, modeKey: string) =>
      cells.find((c) => c.surface_key === surfaceKey && c.mode_key === modeKey),
    [cells],
  );

  const openEditor = (surfaceKey: string, modeKey: string) => {
    const key = `${surfaceKey}×${modeKey}`;
    setEditing(key);
    setDraft(cellDraft(cellFor(surfaceKey, modeKey)));
  };

  const saveCell = async () => {
    if (!editing) return;
    const [surfaceKey, modeKey] = editing.split('×');
    setBusy(true);
    setError(null);
    try {
      await adminDecisionMatrixService.upsertCell({
        surface_key: surfaceKey,
        mode_key: modeKey,
        compatibility: draft.compatibility,
        tier_key: draft.tier_key || null,
        feature_key: draft.feature_key || null,
        cta_label: draft.cta_label || null,
        cta_href: draft.cta_href || null,
        notes: draft.notes || null,
      });
      setEditing(null);
      setNotice('Cell saved.');
      await load();
    } catch (e: any) {
      setError(e?.message || 'Cell save failed');
    } finally {
      setBusy(false);
    }
  };

  const doPublish = async () => {
    setBusy(true);
    setError(null);
    setIssues([]);
    setNotice(null);
    try {
      const res = await adminDecisionMatrixService.publish(publishNotes || undefined);
      setNotice(`Published release v${res.release.version}.`);
      setPublishNotes('');
      await load();
    } catch (e: any) {
      const payload = e?.payload;
      if (Array.isArray(payload?.issues)) {
        setIssues(payload.issues);
        setError('Publish blocked by validation — see issues below.');
      } else {
        setError(e?.message || 'Publish failed');
      }
    } finally {
      setBusy(false);
    }
  };

  const doRollback = async (version: number) => {
    if (!window.confirm(`Rollback public matrix to release v${version}?`)) return;
    setBusy(true);
    try {
      await adminDecisionMatrixService.rollback(version);
      setNotice(`Rolled back to v${version}.`);
      await load();
    } catch (e: any) {
      setError(e?.message || 'Rollback failed');
    } finally {
      setBusy(false);
    }
  };

  const sortedCells = useMemo(() => cells, [cells]);

  if (loading) return <div className="p-6 text-sm text-neutral-500">Loading decision matrix…</div>;

  return (
    <div className="space-y-6">
      {/* Status + publish bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-neutral-200 bg-white p-4">
        <div className="text-sm">
          <span className="font-semibold">Published:</span>{' '}
          {latestRelease ? `v${latestRelease.version} (${latestRelease.status}) by ${latestRelease.published_by ?? '—'}` : 'nothing yet — public falls back to contract matrix'}
        </div>
        <div className="flex items-center gap-2">
          <input
            value={publishNotes}
            onChange={(e) => setPublishNotes(e.target.value)}
            placeholder="Release notes (optional)"
            className="w-56 rounded border border-neutral-300 px-2 py-1 text-sm"
          />
          <button
            onClick={doPublish}
            disabled={busy}
            className="rounded bg-neutral-900 px-4 py-1.5 text-sm font-semibold text-white hover:bg-neutral-700 disabled:opacity-50"
          >
            Publish
          </button>
        </div>
      </div>

      {error && <div className="rounded border border-red-300 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {notice && <div className="rounded border border-green-300 bg-green-50 p-3 text-sm text-green-800">{notice}</div>}

      {issues.length > 0 && (
        <div className="rounded border border-amber-300 bg-amber-50 p-3">
          <div className="mb-1 text-sm font-semibold text-amber-900">Validation issues</div>
          <ul className="list-disc pl-5 text-sm text-amber-900">
            {issues.map((i, idx) => (
              <li key={idx}><code>{i.surface_key}×{i.mode_key}</code> — {i.message} <span className="text-amber-700">({i.code})</span></li>
            ))}
          </ul>
        </div>
      )}

      {/* Matrix grid */}
      <div className="overflow-x-auto rounded-lg border border-neutral-200 bg-white">
        <table className="min-w-full text-sm">
          <thead>
            <tr className="border-b border-neutral-200 bg-neutral-50">
              <th className="px-3 py-2 text-left font-semibold text-neutral-600">Surface \ Mode</th>
              {modes.map((m) => (
                <th key={m.id} className="px-3 py-2 text-left font-semibold text-neutral-700">
                  {m.label}
                  {!m.is_operational && <span className="ml-1 text-xs text-amber-600">(non-op)</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {surfaces.map((s) => (
              <tr key={s.id} className="border-b border-neutral-100 align-top">
                <td className="px-3 py-2 font-medium text-neutral-800">
                  {s.label}
                  <div className="text-xs font-normal text-neutral-500">{s.key}</div>
                </td>
                {modes.map((m) => {
                  const cell = cellFor(s.key, m.key);
                  const key = `${s.key}×${m.key}`;
                  const isEditing = editing === key;
                  return (
                    <td key={m.id} className="px-2 py-2">
                      {isEditing ? (
                        <div className="w-56 space-y-1 rounded border border-blue-300 bg-blue-50 p-2">
                          <select
                            value={draft.compatibility}
                            onChange={(e) => setDraft({ ...draft, compatibility: e.target.value as CellDraft['compatibility'] })}
                            className="w-full rounded border border-neutral-300 px-1 py-0.5 text-xs"
                          >
                            <option value="hidden">hidden</option>
                            <option value="unsupported">unsupported</option>
                            <option value="compatible">compatible</option>
                          </select>
                          <input value={draft.tier_key} onChange={(e) => setDraft({ ...draft, tier_key: e.target.value })} placeholder="tier_key (sub/free)" className="w-full rounded border border-neutral-300 px-1 py-0.5 text-xs" />
                          <input value={draft.feature_key} onChange={(e) => setDraft({ ...draft, feature_key: e.target.value })} placeholder="feature_key (one-time)" className="w-full rounded border border-neutral-300 px-1 py-0.5 text-xs" />
                          <input value={draft.cta_label} onChange={(e) => setDraft({ ...draft, cta_label: e.target.value })} placeholder="CTA label" className="w-full rounded border border-neutral-300 px-1 py-0.5 text-xs" />
                          <input value={draft.cta_href} onChange={(e) => setDraft({ ...draft, cta_href: e.target.value })} placeholder="CTA href" className="w-full rounded border border-neutral-300 px-1 py-0.5 text-xs" />
                          <input value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} placeholder="notes" className="w-full rounded border border-neutral-300 px-1 py-0.5 text-xs" />
                          <div className="flex gap-1">
                            <button onClick={saveCell} disabled={busy} className="rounded bg-neutral-900 px-2 py-0.5 text-xs text-white">Save</button>
                            <button onClick={() => setEditing(null)} className="rounded border border-neutral-300 px-2 py-0.5 text-xs">Cancel</button>
                          </div>
                        </div>
                      ) : (
                        <button
                          onClick={() => openEditor(s.key, m.key)}
                          className={`w-full rounded border px-2 py-1 text-left text-xs ${COMPAT_STYLES[cell?.compatibility ?? 'hidden']}`}
                        >
                          <div className="font-semibold">{cell?.compatibility ?? 'hidden'}</div>
                          <div className="truncate text-neutral-600">
                            {cell?.tier_key ?? cell?.feature_key ?? '—'}
                          </div>
                        </button>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-neutral-500">
        Click a cell to edit. Compatible cells need exactly one offer ref (tier_key for free/subscription, feature_key for one_time/assisted) + CTA label. Publish validates against live tier/feature truth.
      </p>

      {/* Releases */}
      <div className="rounded-lg border border-neutral-200 bg-white p-4">
        <h3 className="mb-2 text-sm font-semibold">Releases</h3>
        <table className="min-w-full text-sm">
          <thead>
            <tr className="border-b border-neutral-200 text-left text-xs text-neutral-500">
              <th className="py-1">Version</th><th>Status</th><th>Published by</th><th>At</th><th>Notes</th><th></th>
            </tr>
          </thead>
          <tbody>
            {releases.map((r) => (
              <tr key={r.id} className="border-b border-neutral-100">
                <td className="py-1 font-medium">v{r.version}</td>
                <td>{r.status}</td>
                <td>{r.published_by ?? '—'}</td>
                <td>{r.published_at ? new Date(r.published_at).toLocaleString() : '—'}</td>
                <td className="max-w-48 truncate">{r.notes ?? '—'}</td>
                <td>
                  {r.status !== 'published' && r.status !== 'draft' && (
                    <button onClick={() => doRollback(r.version)} disabled={busy} className="text-xs text-blue-700 hover:underline">rollback</button>
                  )}
                </td>
              </tr>
            ))}
            {releases.length === 0 && <tr><td colSpan={6} className="py-2 text-neutral-500">No releases yet.</td></tr>}
          </tbody>
        </table>
      </div>

      {/* Audit */}
      <div className="rounded-lg border border-neutral-200 bg-white p-4">
        <h3 className="mb-2 text-sm font-semibold">Audit trail</h3>
        <ul className="space-y-1 text-xs text-neutral-600">
          {audit.slice(0, 25).map((a) => (
            <li key={a.id}>
              <span className="text-neutral-400">{new Date(a.created_at).toLocaleString()}</span>{' '}
              <span className="font-medium">{a.action}</span>{' '}
              {a.entity_key && <code>{a.entity_key}</code>}{' '}
              <span className="text-neutral-400">by {a.actor ?? 'system'}</span>
            </li>
          ))}
          {audit.length === 0 && <li className="text-neutral-500">No audit entries.</li>}
        </ul>
      </div>
    </div>
  );
}
