'use client';

/**
 * DecisionMatrixManagement — Slice 6.5 admin UI, Slice 6.7 package-aware rework.
 *
 * Draft/edit the surface × mode working set with validated picklists (package
 * catalog → tier/feature → CTA), stacked offers per cell (slot), preview the
 * publish diff against the serving release, publish immutable releases,
 * rollback, manage surfaces/modes, and review the audit trail. Publish runs
 * server-side validation against tier/feature/package truth — a 422 surfaces
 * issues here verbatim.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  adminDecisionMatrixService,
  type MatrixSurface,
  type MatrixMode,
  type MatrixCell,
  type MatrixRelease,
  type MatrixAuditEntry,
  type MatrixOptions,
  type PublishIssue,
  type PublishPreview,
} from '@/services/AdminDecisionMatrixService';

const COMPAT_STYLES: Record<string, string> = {
  compatible: 'bg-green-100 text-green-800 border-green-300',
  unsupported: 'bg-amber-100 text-amber-800 border-amber-300',
  hidden: 'bg-neutral-100 text-neutral-500 border-neutral-300',
};

const JOURNEY_STAGES = ['awareness', 'consideration', 'decision', 'retention'];
const FULFILLMENT_KINDS = ['self_serve', 'human_crm', 'platform_ops'];

interface CellDraft {
  compatibility: 'compatible' | 'unsupported' | 'hidden';
  package_key: string;
  tier_key: string;
  feature_key: string;
  cta_label: string;
  cta_href: string;
  notes: string;
}

function cellDraft(cell: MatrixCell | undefined): CellDraft {
  return {
    compatibility: cell?.compatibility ?? 'hidden',
    package_key: cell?.package_key ?? '',
    tier_key: cell?.tier_key ?? '',
    feature_key: cell?.feature_key ?? '',
    cta_label: cell?.cta_label ?? '',
    cta_href: cell?.cta_href ?? '',
    notes: cell?.notes ?? '',
  };
}

interface SurfaceForm {
  key: string; label: string; description: string;
  journey_stage: string; sort_order: number; isNew: boolean;
}
interface ModeForm {
  key: string; label: string; description: string;
  is_operational: boolean; fulfillment_kind: string; sort_order: number; isNew: boolean;
}

const blankSurface: SurfaceForm = { key: '', label: '', description: '', journey_stage: 'decision', sort_order: 0, isNew: true };
const blankMode: ModeForm = { key: '', label: '', description: '', is_operational: true, fulfillment_kind: '', sort_order: 0, isNew: true };

const inputCls = 'w-full rounded border border-neutral-300 px-1 py-0.5 text-xs';
const labelCls = 'block text-[10px] font-medium uppercase tracking-wide text-neutral-400';

export default function DecisionMatrixManagement() {
  const [surfaces, setSurfaces] = useState<MatrixSurface[]>([]);
  const [modes, setModes] = useState<MatrixMode[]>([]);
  const [cells, setCells] = useState<MatrixCell[]>([]);
  const [releases, setReleases] = useState<MatrixRelease[]>([]);
  const [audit, setAudit] = useState<MatrixAuditEntry[]>([]);
  const [latestRelease, setLatestRelease] = useState<MatrixRelease | null>(null);
  const [options, setOptions] = useState<MatrixOptions | null>(null);
  const [preview, setPreview] = useState<PublishPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [issues, setIssues] = useState<PublishIssue[]>([]);
  const [editing, setEditing] = useState<string | null>(null); // `${surface_key}×${mode_key}×${slot}`
  const [draft, setDraft] = useState<CellDraft>(cellDraft(undefined));
  const [publishNotes, setPublishNotes] = useState('');
  const [manageOpen, setManageOpen] = useState(false);
  const [surfaceForm, setSurfaceForm] = useState<SurfaceForm>(blankSurface);
  const [modeForm, setModeForm] = useState<ModeForm>(blankMode);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ws, rels, aud, opts] = await Promise.all([
        adminDecisionMatrixService.getWorkingSet(true),
        adminDecisionMatrixService.listReleases(),
        adminDecisionMatrixService.listAudit(),
        adminDecisionMatrixService.getOptions(),
      ]);
      setSurfaces(ws.surfaces);
      setModes(ws.modes);
      setCells(ws.cells);
      setLatestRelease(ws.latestRelease);
      setReleases(rels);
      setAudit(aud);
      setOptions(opts);
    } catch (e: any) {
      setError(e?.message || 'Failed to load decision matrix');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const pkgByKey = useMemo(
    () => new Map((options?.packages ?? []).map((p) => [p.package_key, p])),
    [options],
  );
  const tierClassByKey = useMemo(
    () => new Map((options?.tiers ?? []).map((t) => [t.tier_key, t.tier_class])),
    [options],
  );

  const cellsFor = useCallback(
    (surfaceKey: string, modeKey: string) =>
      cells
        .filter((c) => c.surface_key === surfaceKey && c.mode_key === modeKey)
        .sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0) || a.sort_order - b.sort_order),
    [cells],
  );

  // ── Cell editing ────────────────────────────────────────────────────────

  const openEditor = (surfaceKey: string, modeKey: string, cell?: MatrixCell, slot?: number) => {
    const s = slot ?? cell?.slot ?? 0;
    setEditing(`${surfaceKey}×${modeKey}×${s}`);
    setDraft(cellDraft(cell));
    setPreview(null);
  };

  const onPackageChange = (packageKey: string) => {
    const pkg = packageKey ? pkgByKey.get(packageKey) : undefined;
    const modeKey = editing?.split('×')[1];
    const suggestedLabel = !pkg
      ? ''
      : pkg.scope === 'organization' || modeKey === 'assisted'
        ? 'Talk to us'
        : modeKey === 'free'
          ? 'Claim your free listing'
          : modeKey === 'one_time'
            ? 'Get started'
            : 'Start free trial';
    setDraft((d) => ({
      ...d,
      package_key: packageKey,
      // The package binding owns the tier — cleared for tier-null packages.
      tier_key: pkg?.expected_tier_key ?? '',
      cta_href:
        d.cta_href ||
        (pkg?.public_key
          ? `/auth/signup?package=${pkg.public_key}`
          : packageKey
            ? '/contact?topic=sales'
            : ''),
      cta_label: d.cta_label || suggestedLabel,
    }));
  };

  const saveCell = async () => {
    if (!editing) return;
    const [surfaceKey, modeKey, slotStr] = editing.split('×');
    setBusy(true);
    setError(null);
    try {
      await adminDecisionMatrixService.upsertCell({
        surface_key: surfaceKey,
        mode_key: modeKey,
        slot: Number(slotStr) || 0,
        compatibility: draft.compatibility,
        package_key: draft.package_key || null,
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

  // ── Publish / preview / rollback ────────────────────────────────────────

  const doPreview = async () => {
    setBusy(true);
    setError(null);
    try {
      setPreview(await adminDecisionMatrixService.preview());
    } catch (e: any) {
      setError(e?.message || 'Preview failed');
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
      setPreview(null);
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

  // ── Surfaces / modes management ─────────────────────────────────────────

  const saveSurface = async () => {
    setBusy(true);
    setError(null);
    try {
      await adminDecisionMatrixService.upsertSurface({
        key: surfaceForm.key.trim(),
        label: surfaceForm.label.trim(),
        description: surfaceForm.description || null,
        journey_stage: surfaceForm.journey_stage || null,
        sort_order: surfaceForm.sort_order,
      });
      setSurfaceForm(blankSurface);
      setNotice(`Surface '${surfaceForm.key}' saved.`);
      await load();
    } catch (e: any) {
      setError(e?.message || 'Surface save failed');
    } finally {
      setBusy(false);
    }
  };

  const saveMode = async () => {
    setBusy(true);
    setError(null);
    try {
      await adminDecisionMatrixService.upsertMode({
        key: modeForm.key.trim(),
        label: modeForm.label.trim(),
        description: modeForm.description || null,
        is_operational: modeForm.is_operational,
        fulfillment_kind: (modeForm.fulfillment_kind || null) as MatrixMode['fulfillment_kind'],
        sort_order: modeForm.sort_order,
      });
      setModeForm(blankMode);
      setNotice(`Mode '${modeForm.key}' saved.`);
      await load();
    } catch (e: any) {
      setError(e?.message || 'Mode save failed');
    } finally {
      setBusy(false);
    }
  };

  const toggleRow = async (kind: 'surface' | 'mode', row: MatrixSurface | MatrixMode) => {
    setBusy(true);
    try {
      if (kind === 'surface') {
        const s = row as MatrixSurface;
        await adminDecisionMatrixService.upsertSurface({
          key: s.key, label: s.label, description: s.description,
          journey_stage: s.journey_stage, sort_order: s.sort_order, is_active: !s.is_active,
        });
      } else {
        const m = row as MatrixMode;
        await adminDecisionMatrixService.upsertMode({
          key: m.key, label: m.label, description: m.description,
          is_operational: m.is_operational, fulfillment_kind: m.fulfillment_kind,
          sort_order: m.sort_order, is_active: !m.is_active,
        });
      }
      await load();
    } catch (e: any) {
      setError(e?.message || 'Toggle failed');
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <div className="p-6 text-sm text-neutral-500">Loading decision matrix…</div>;

  const activeSurfaces = surfaces.filter((s) => s.is_active);
  const activeModes = modes.filter((m) => m.is_active);
  const selectedPkg = draft.package_key ? pkgByKey.get(draft.package_key) : undefined;
  const pkgHasTier = Boolean(selectedPkg?.expected_tier_key);
  const diffEmpty =
    preview &&
    preview.diff.added.length === 0 &&
    preview.diff.removed.length === 0 &&
    preview.diff.changed.length === 0;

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
            onClick={doPreview}
            disabled={busy}
            className="rounded border border-neutral-300 px-4 py-1.5 text-sm font-semibold text-neutral-700 hover:bg-neutral-100 disabled:opacity-50"
          >
            Preview
          </button>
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

      {(issues.length > 0 || (preview && preview.issues.length > 0)) && (
        <div className="rounded border border-amber-300 bg-amber-50 p-3">
          <div className="mb-1 text-sm font-semibold text-amber-900">Validation issues</div>
          <ul className="list-disc pl-5 text-sm text-amber-900">
            {(issues.length > 0 ? issues : preview?.issues ?? []).map((i, idx) => (
              <li key={idx}><code>{i.surface_key}×{i.mode_key}</code> — {i.message} <span className="text-amber-700">({i.code})</span></li>
            ))}
          </ul>
        </div>
      )}

      {preview && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 p-4">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-blue-900">
              Publish preview — would become v{preview.nextVersion} (serving: {preview.currentSource === 'published' ? `v${preview.currentVersion}` : 'contract fallback'})
            </h3>
            <button onClick={() => setPreview(null)} className="text-xs text-blue-700 hover:underline">dismiss</button>
          </div>
          {diffEmpty ? (
            <p className="text-sm text-blue-900">No visible changes vs the serving matrix.</p>
          ) : (
            <div className="grid gap-3 text-sm text-blue-900 sm:grid-cols-3">
              {preview.diff.added.length > 0 && (
                <div>
                  <div className="text-xs font-semibold uppercase text-blue-700">Added</div>
                  <ul className="mt-1 space-y-1">
                    {preview.diff.added.map((c) => (
                      <li key={`${c.surface_key}×${c.mode_key}`}><code>{c.surface_key}×{c.mode_key}</code> — {c.offers.join(', ') || '—'}</li>
                    ))}
                  </ul>
                </div>
              )}
              {preview.diff.changed.length > 0 && (
                <div>
                  <div className="text-xs font-semibold uppercase text-blue-700">Changed</div>
                  <ul className="mt-1 space-y-1">
                    {preview.diff.changed.map((c) => (
                      <li key={`${c.surface_key}×${c.mode_key}`}>
                        <code>{c.surface_key}×{c.mode_key}</code> — {c.from.join(', ') || '—'} → {c.to.join(', ') || '—'}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {preview.diff.removed.length > 0 && (
                <div>
                  <div className="text-xs font-semibold uppercase text-blue-700">Removed</div>
                  <ul className="mt-1 space-y-1">
                    {preview.diff.removed.map((c) => (
                      <li key={`${c.surface_key}×${c.mode_key}`}><code>{c.surface_key}×{c.mode_key}</code> — {c.offers.join(', ') || '—'}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Matrix grid — stacked offers per cell (slot) */}
      <div className="overflow-x-auto rounded-lg border border-neutral-200 bg-white">
        <table className="min-w-full text-sm">
          <thead>
            <tr className="border-b border-neutral-200 bg-neutral-50">
              <th className="px-3 py-2 text-left font-semibold text-neutral-600">Surface \ Mode</th>
              {activeModes.map((m) => (
                <th key={m.id} className="px-3 py-2 text-left font-semibold text-neutral-700">
                  {m.label}
                  {!m.is_operational && <span className="ml-1 text-xs text-amber-600">(non-op)</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {activeSurfaces.map((s) => (
              <tr key={s.id} className="border-b border-neutral-100 align-top">
                <td className="px-3 py-2 font-medium text-neutral-800">
                  {s.label}
                  <div className="text-xs font-normal text-neutral-500">{s.key}</div>
                </td>
                {activeModes.map((m) => {
                  const group = cellsFor(s.key, m.key);
                  const nextSlot = group.length ? Math.max(...group.map((c) => c.slot ?? 0)) + 1 : 0;
                  return (
                    <td key={m.id} className="px-2 py-2">
                      <div className="flex w-56 flex-col gap-1">
                        {(group.length ? group : [undefined]).map((cell, i) => {
                          const slot = cell?.slot ?? 0;
                          const key = `${s.key}×${m.key}×${slot}`;
                          const isEditing = editing === key;
                          if (isEditing) {
                            return (
                              <div key={key} className="space-y-1 rounded border border-blue-300 bg-blue-50 p-2">
                                <select
                                  value={draft.compatibility}
                                  onChange={(e) => setDraft({ ...draft, compatibility: e.target.value as CellDraft['compatibility'] })}
                                  className={inputCls}
                                >
                                  <option value="hidden">hidden</option>
                                  <option value="unsupported">unsupported</option>
                                  <option value="compatible">compatible</option>
                                </select>
                                <select
                                  value={draft.package_key}
                                  onChange={(e) => onPackageChange(e.target.value)}
                                  className={inputCls}
                                >
                                  <option value="">(no package)</option>
                                  {(options?.packages ?? []).map((p) => (
                                    <option key={p.package_key} value={p.package_key}>
                                      {p.display_name ?? p.package_key}
                                      {p.scope === 'organization' ? ' · org' : ''}
                                      {p.expected_tier_key ? ` → ${p.expected_tier_key}` : ' · no tier'}
                                    </option>
                                  ))}
                                </select>
                                <select
                                  value={draft.tier_key}
                                  onChange={(e) => setDraft({ ...draft, tier_key: e.target.value })}
                                  disabled={Boolean(draft.package_key)}
                                  title={draft.package_key ? 'Owned by the package binding' : undefined}
                                  className={`${inputCls} disabled:bg-neutral-100 disabled:text-neutral-500`}
                                >
                                  <option value="">(no tier)</option>
                                  {(options?.tiers ?? []).map((t) => (
                                    <option key={t.tier_key} value={t.tier_key}>
                                      {t.display_name ?? t.tier_key}
                                      {t.tier_class === 'inactive_legacy' ? ' (legacy)' : ''}
                                    </option>
                                  ))}
                                </select>
                                <select
                                  value={draft.feature_key}
                                  onChange={(e) => setDraft({ ...draft, feature_key: e.target.value })}
                                  disabled={pkgHasTier}
                                  className={`${inputCls} disabled:bg-neutral-100 disabled:text-neutral-500`}
                                >
                                  <option value="">(no feature)</option>
                                  {(options?.features ?? []).map((f) => (
                                    <option key={f.feature_key} value={f.feature_key}>
                                      {f.marketing_name ?? f.feature_key}
                                      {f.billing_cycle ? ` · ${f.billing_cycle}` : ''}
                                    </option>
                                  ))}
                                </select>
                                <input value={draft.cta_label} onChange={(e) => setDraft({ ...draft, cta_label: e.target.value })} placeholder="CTA label" className={inputCls} />
                                <input value={draft.cta_href} onChange={(e) => setDraft({ ...draft, cta_href: e.target.value })} placeholder="CTA href (blank = derived from package)" className={inputCls} />
                                <input value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} placeholder="notes" className={inputCls} />
                                <div className="flex gap-1">
                                  <button onClick={saveCell} disabled={busy} className="rounded bg-neutral-900 px-2 py-0.5 text-xs text-white">Save</button>
                                  <button onClick={() => setEditing(null)} className="rounded border border-neutral-300 px-2 py-0.5 text-xs">Cancel</button>
                                </div>
                              </div>
                            );
                          }
                          const legacyTier = cell?.tier_key && tierClassByKey.get(cell.tier_key) === 'inactive_legacy';
                          return (
                            <button
                              key={cell?.id ?? `empty-${i}`}
                              onClick={() => openEditor(s.key, m.key, cell, slot)}
                              className={`w-full rounded border px-2 py-1 text-left text-xs ${COMPAT_STYLES[cell?.compatibility ?? 'hidden']}`}
                            >
                              <div className="flex items-center justify-between font-semibold">
                                <span>{cell?.compatibility ?? 'hidden'}</span>
                                <span className="flex gap-1">
                                  {group.length > 1 && <span className="rounded bg-neutral-200 px-1 text-neutral-600">#{slot}</span>}
                                  {legacyTier && <span className="rounded bg-amber-200 px-1 text-amber-800">legacy</span>}
                                </span>
                              </div>
                              <div className="truncate text-neutral-600">
                                {cell?.package_key
                                  ? (pkgByKey.get(cell.package_key)?.display_name ?? cell.package_key)
                                  : cell?.tier_key ?? cell?.feature_key ?? '—'}
                              </div>
                            </button>
                          );
                        })}
                        {group.length > 0 && editing !== `${s.key}×${m.key}×${nextSlot}` && (
                          <button
                            onClick={() => openEditor(s.key, m.key, undefined, nextSlot)}
                            className="w-full rounded border border-dashed border-neutral-300 px-2 py-0.5 text-left text-xs text-neutral-400 hover:border-neutral-500 hover:text-neutral-600"
                          >
                            + offer
                          </button>
                        )}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-neutral-500">
        Click a cell to edit; "+ offer" stacks another offer in the same surface×mode (slot). Compatible cells need exactly one offer path — a package (preferred), a tier (free/subscription), or a feature (one-time/assisted) — plus a CTA label. Package-bound cells derive the tier and CTA href from the catalog at publish. Publish validates against live tier/feature/package truth; inactive-legacy and sales-assisted tiers are rejected on self-serve modes.
      </p>

      {/* Surfaces & modes management */}
      <div className="rounded-lg border border-neutral-200 bg-white p-4">
        <button onClick={() => setManageOpen(!manageOpen)} className="flex w-full items-center justify-between text-left">
          <h3 className="text-sm font-semibold">Surfaces &amp; modes</h3>
          <span className="text-xs text-neutral-500">{manageOpen ? 'hide ▲' : 'manage ▼'}</span>
        </button>
        {manageOpen && (
          <div className="mt-3 grid gap-6 lg:grid-cols-2">
            <div>
              <h4 className="mb-1 text-xs font-semibold uppercase text-neutral-500">Surfaces (rows)</h4>
              <table className="min-w-full text-xs">
                <tbody>
                  {surfaces.map((s) => (
                    <tr key={s.id} className={`border-b border-neutral-100 ${s.is_active ? '' : 'opacity-50'}`}>
                      <td className="py-1 font-medium">{s.label}</td>
                      <td className="py-1 text-neutral-500">{s.key}</td>
                      <td className="py-1 text-neutral-500">{s.journey_stage ?? '—'}</td>
                      <td className="py-1 text-neutral-500">#{s.sort_order}</td>
                      <td className="py-1 text-right">
                        <button onClick={() => setSurfaceForm({ key: s.key, label: s.label, description: s.description ?? '', journey_stage: s.journey_stage ?? 'decision', sort_order: s.sort_order, isNew: false })} className="mr-2 text-blue-700 hover:underline">edit</button>
                        <button onClick={() => toggleRow('surface', s)} disabled={busy} className="text-blue-700 hover:underline">{s.is_active ? 'deactivate' : 'activate'}</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-2 grid grid-cols-2 gap-1">
                <input value={surfaceForm.key} onChange={(e) => setSurfaceForm({ ...surfaceForm, key: e.target.value })} placeholder="key (snake_case)" disabled={!surfaceForm.isNew} className={inputCls} />
                <input value={surfaceForm.label} onChange={(e) => setSurfaceForm({ ...surfaceForm, label: e.target.value })} placeholder="label" className={inputCls} />
                <input value={surfaceForm.description} onChange={(e) => setSurfaceForm({ ...surfaceForm, description: e.target.value })} placeholder="description" className={`${inputCls} col-span-2`} />
                <select value={surfaceForm.journey_stage} onChange={(e) => setSurfaceForm({ ...surfaceForm, journey_stage: e.target.value })} className={inputCls}>
                  {JOURNEY_STAGES.map((j) => <option key={j} value={j}>{j}</option>)}
                </select>
                <div className="flex gap-1">
                  <input type="number" value={surfaceForm.sort_order} onChange={(e) => setSurfaceForm({ ...surfaceForm, sort_order: Number(e.target.value) })} placeholder="sort" className={inputCls} />
                  <button onClick={saveSurface} disabled={busy || !surfaceForm.key || !surfaceForm.label} className="rounded bg-neutral-900 px-2 text-xs text-white disabled:opacity-50">{surfaceForm.isNew ? 'Add' : 'Save'}</button>
                  {!surfaceForm.isNew && <button onClick={() => setSurfaceForm(blankSurface)} className="rounded border border-neutral-300 px-2 text-xs">×</button>}
                </div>
              </div>
            </div>
            <div>
              <h4 className="mb-1 text-xs font-semibold uppercase text-neutral-500">Buying modes (columns)</h4>
              <table className="min-w-full text-xs">
                <tbody>
                  {modes.map((m) => (
                    <tr key={m.id} className={`border-b border-neutral-100 ${m.is_active ? '' : 'opacity-50'}`}>
                      <td className="py-1 font-medium">{m.label}</td>
                      <td className="py-1 text-neutral-500">{m.key}</td>
                      <td className="py-1 text-neutral-500">{m.is_operational ? 'operational' : 'non-op'}</td>
                      <td className="py-1 text-neutral-500">{m.fulfillment_kind ?? '—'}</td>
                      <td className="py-1 text-neutral-500">#{m.sort_order}</td>
                      <td className="py-1 text-right">
                        <button onClick={() => setModeForm({ key: m.key, label: m.label, description: m.description ?? '', is_operational: m.is_operational, fulfillment_kind: m.fulfillment_kind ?? '', sort_order: m.sort_order, isNew: false })} className="mr-2 text-blue-700 hover:underline">edit</button>
                        <button onClick={() => toggleRow('mode', m)} disabled={busy} className="text-blue-700 hover:underline">{m.is_active ? 'deactivate' : 'activate'}</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-2 grid grid-cols-2 gap-1">
                <input value={modeForm.key} onChange={(e) => setModeForm({ ...modeForm, key: e.target.value })} placeholder="key (snake_case)" disabled={!modeForm.isNew} className={inputCls} />
                <input value={modeForm.label} onChange={(e) => setModeForm({ ...modeForm, label: e.target.value })} placeholder="label" className={inputCls} />
                <input value={modeForm.description} onChange={(e) => setModeForm({ ...modeForm, description: e.target.value })} placeholder="description" className={`${inputCls} col-span-2`} />
                <select value={modeForm.fulfillment_kind} onChange={(e) => setModeForm({ ...modeForm, fulfillment_kind: e.target.value })} className={inputCls}>
                  <option value="">(no fulfillment kind)</option>
                  {FULFILLMENT_KINDS.map((f) => <option key={f} value={f}>{f}</option>)}
                </select>
                <label className="flex items-center gap-1 text-xs text-neutral-600">
                  <input type="checkbox" checked={modeForm.is_operational} onChange={(e) => setModeForm({ ...modeForm, is_operational: e.target.checked })} />
                  operational
                </label>
                <div className="col-span-2 flex gap-1">
                  <input type="number" value={modeForm.sort_order} onChange={(e) => setModeForm({ ...modeForm, sort_order: Number(e.target.value) })} placeholder="sort" className={inputCls} />
                  <button onClick={saveMode} disabled={busy || !modeForm.key || !modeForm.label} className="rounded bg-neutral-900 px-2 text-xs text-white disabled:opacity-50">{modeForm.isNew ? 'Add' : 'Save'}</button>
                  {!modeForm.isNew && <button onClick={() => setModeForm(blankMode)} className="rounded border border-neutral-300 px-2 text-xs">×</button>}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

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
