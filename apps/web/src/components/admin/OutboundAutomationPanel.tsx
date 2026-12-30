'use client';

/**
 * OutboundAutomationPanel — the operator control plane for automated
 * outgoing messages (spec: docs/LocalBiz/OUTBOUND_AUTOMATION_CONTROL_SPEC.md).
 *
 * Inventory of every automated/semi-automated sender with its triggers; an
 * enabled gate per wired sender; a review stamp (approved_at/by) so enabled
 * never means uninspected; and the announce-flow convention for inspection —
 * draft preview + [TEST] send — before a sender is left enabled.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  outboundAutomationAdminService,
  type OutboundSender,
  type SenderDraft,
  type SeedCandidate,
} from '@/services/OutboundAutomationAdminService';

const CATEGORY_STYLES: Record<string, string> = {
  automated: 'bg-violet-100 text-violet-800 border-violet-200',
  transactional: 'bg-sky-100 text-sky-800 border-sky-200',
  operator: 'bg-neutral-100 text-neutral-700 border-neutral-200',
};

function fmtWhen(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}

export default function OutboundAutomationPanel() {
  const [senders, setSenders] = useState<OutboundSender[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [previewFor, setPreviewFor] = useState<OutboundSender | null>(null);
  const [testFor, setTestFor] = useState<OutboundSender | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    const rows = await outboundAutomationAdminService.listSenders();
    setSenders(rows);
    setLoading(false);
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const replace = (s: OutboundSender | null) => {
    if (!s) return;
    setSenders((prev) => prev.map((p) => (p.key === s.key ? s : p)));
  };

  const toggle = async (s: OutboundSender) => {
    setBusyKey(s.key);
    replace(await outboundAutomationAdminService.setEnabled(s.key, !s.enabled));
    setBusyKey(null);
  };

  const review = async (s: OutboundSender) => {
    setBusyKey(s.key);
    replace(await outboundAutomationAdminService.markReviewed(s.key));
    setBusyKey(null);
  };

  const unreviewed = useMemo(() => senders.filter((s) => s.gated && !s.approvedAt).length, [senders]);

  if (loading) {
    return <div className="py-16 text-center text-sm text-neutral-500">Loading sender inventory…</div>;
  }
  if (error) {
    return <div className="py-16 text-center text-sm text-red-600">{error}</div>;
  }

  return (
    <div className="space-y-4">
      {unreviewed > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          {unreviewed} gated sender{unreviewed === 1 ? ' is' : 's are'} enabled but unreviewed — preview the copy,
          send yourself a test, then stamp the review.
        </div>
      )}

      <div className="space-y-3">
        {senders.map((s) => (
          <div key={s.key} className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold text-neutral-900">{s.label}</h3>
                  <code className="rounded bg-neutral-100 px-1.5 py-0.5 text-[11px] text-neutral-600">{s.key}</code>
                  <span className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${CATEGORY_STYLES[s.category]}`}>
                    {s.category}
                  </span>
                  {s.gated && s.approvedAt && (
                    <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                      Reviewed · {fmtWhen(s.approvedAt)}
                    </span>
                  )}
                  {s.gated && !s.approvedAt && (
                    <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">
                      Unreviewed
                    </span>
                  )}
                  {s.suppressedCount > 0 && (
                    <span className="rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-700">
                      {s.suppressedCount} suppressed · last {fmtWhen(s.lastSuppressedAt)}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-neutral-600">{s.description}</p>
                <details className="mt-2">
                  <summary className="cursor-pointer text-[11px] font-medium uppercase tracking-wide text-neutral-400 hover:text-neutral-600">
                    Triggers ({s.triggers.length})
                  </summary>
                  <ul className="mt-1 list-inside list-disc space-y-0.5 text-xs text-neutral-500">
                    {s.triggers.map((t) => (
                      <li key={t}>{t}</li>
                    ))}
                  </ul>
                </details>
              </div>

              <div className="flex shrink-0 flex-col items-end gap-2">
                {s.gated ? (
                  <label className="flex cursor-pointer items-center gap-2">
                    <span className={`text-xs font-medium ${s.enabled ? 'text-emerald-700' : 'text-neutral-500'}`}>
                      {s.enabled ? 'Enabled' : 'Disabled'}
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={s.enabled}
                      disabled={busyKey === s.key}
                      onClick={() => void toggle(s)}
                      className={`relative h-6 w-11 rounded-full transition-colors disabled:opacity-50 ${
                        s.enabled ? 'bg-emerald-500' : 'bg-neutral-300'
                      }`}
                    >
                      <span
                        className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${
                          s.enabled ? 'left-[22px]' : 'left-0.5'
                        }`}
                      />
                    </button>
                  </label>
                ) : (
                  <span className="text-[11px] italic text-neutral-400">gate not wired</span>
                )}

                <div className="flex flex-wrap justify-end gap-2">
                  {s.capabilities.draft && (
                    <button
                      type="button"
                      onClick={() => setPreviewFor(s)}
                      className="rounded-md border border-neutral-300 px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
                    >
                      Preview draft
                    </button>
                  )}
                  {s.capabilities.testSend && (
                    <button
                      type="button"
                      onClick={() => setTestFor(s)}
                      className="rounded-md border border-neutral-300 px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
                    >
                      Send test
                    </button>
                  )}
                  {s.gated && !s.approvedAt && (
                    <button
                      type="button"
                      disabled={busyKey === s.key}
                      onClick={() => void review(s)}
                      className="rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      Mark reviewed
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {previewFor && <PreviewModal sender={previewFor} onClose={() => setPreviewFor(null)} />}
      {testFor && <TestSendModal sender={testFor} onClose={() => setTestFor(null)} />}
    </div>
  );
}

function SeedPicker({
  seedId,
  onPick,
}: {
  seedId: string;
  onPick: (id: string) => void;
}) {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<SeedCandidate[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    let live = true;
    setSearching(true);
    const t = setTimeout(async () => {
      const r = await outboundAutomationAdminService.seedCandidates(q);
      if (live) {
        setRows(r);
        setSearching(false);
      }
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q]);

  return (
    <div>
      <input
        type="text"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search seeds by business name or city…"
        className="w-full rounded-md border border-neutral-300 px-3 py-1.5 text-sm"
      />
      <div className="mt-2 max-h-44 overflow-y-auto rounded-md border border-neutral-200">
        {searching && <div className="px-3 py-2 text-xs text-neutral-400">Searching…</div>}
        {!searching && rows.length === 0 && (
          <div className="px-3 py-2 text-xs text-neutral-400">No seeds with a resolvable email contact match.</div>
        )}
        {rows.map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => onPick(r.id)}
            className={`flex w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-neutral-50 ${
              seedId === r.id ? 'bg-indigo-50' : ''
            }`}
          >
            <span className="truncate">
              <span className="font-medium text-neutral-800">{r.businessName}</span>
              <span className="text-neutral-500">
                {' '}
                — {r.city}
                {r.state ? `, ${r.state}` : ''} · {r.contactEmail ?? r.ownerEmail}
              </span>
            </span>
            <span className="ml-2 shrink-0 text-neutral-400">{r.status}</span>
          </button>
        ))}
      </div>
      <input
        type="text"
        value={seedId}
        onChange={(e) => onPick(e.target.value)}
        placeholder="…or paste a seed ID"
        className="mt-2 w-full rounded-md border border-neutral-300 px-3 py-1.5 font-mono text-xs"
      />
    </div>
  );
}

function PreviewModal({ sender, onClose }: { sender: OutboundSender; onClose: () => void }) {
  const [seedId, setSeedId] = useState('');
  const [draft, setDraft] = useState<SenderDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = async (id: string) => {
    if (!id) {
      setDraft(null);
      return;
    }
    setBusy(true);
    setErr(null);
    const r = await outboundAutomationAdminService.preview(sender.key, id);
    setDraft(r.draft ?? null);
    setErr(r.draft ? null : r.error ?? 'preview_failed');
    setBusy(false);
  };

  return (
    <ModalShell title={`Preview — ${sender.label}`} onClose={onClose} wide>
      <SeedPicker
        seedId={seedId}
        onPick={(id) => {
          setSeedId(id);
          if (id.length > 8) void load(id);
        }}
      />
      {busy && <div className="mt-3 text-xs text-neutral-400">Composing…</div>}
      {err && !busy && <div className="mt-3 text-xs text-red-600">{err}</div>}
      {draft && (
        <div className="mt-3">
          <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-600">
            <span>
              <strong>Subject:</strong> {draft.subject}
            </span>
            {draft.to && (
              <span>
                <strong>Would go to:</strong> {draft.to}
              </span>
            )}
          </div>
          <iframe
            title="email-preview"
            sandbox=""
            srcDoc={draft.html}
            className="h-[420px] w-full rounded-md border border-neutral-200 bg-white"
          />
        </div>
      )}
    </ModalShell>
  );
}

function TestSendModal({ sender, onClose }: { sender: OutboundSender; onClose: () => void }) {
  const [seedId, setSeedId] = useState('');
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  const send = async () => {
    setBusy(true);
    setResult(null);
    const r = await outboundAutomationAdminService.testSend(sender.key, { to, seedId });
    setResult(r.sent ? `Sent — "${r.subject}"` : `Failed — ${r.error ?? 'send_failed'}`);
    setBusy(false);
  };

  return (
    <ModalShell title={`Send test — ${sender.label}`} onClose={onClose}>
      <p className="mb-3 text-xs text-neutral-500">
        Sends the real composed email to your inbox with a <code>[TEST]</code> subject prefix. No idempotency
        stamps, no markers — the seed state is untouched.
      </p>
      <SeedPicker seedId={seedId} onPick={setSeedId} />
      <input
        type="email"
        value={to}
        onChange={(e) => setTo(e.target.value)}
        placeholder="Send to (your inbox)"
        className="mt-3 w-full rounded-md border border-neutral-300 px-3 py-1.5 text-sm"
      />
      <div className="mt-3 flex items-center justify-between">
        <button
          type="button"
          disabled={busy || !seedId || !to.includes('@')}
          onClick={() => void send()}
          className="rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          {busy ? 'Sending…' : 'Send [TEST] email'}
        </button>
        {result && <span className="text-xs text-neutral-600">{result}</span>}
      </div>
    </ModalShell>
  );
}

function ModalShell({
  title,
  children,
  onClose,
  wide,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div
        className={`max-h-[90vh] w-full overflow-y-auto rounded-xl bg-white p-5 shadow-xl ${wide ? 'max-w-3xl' : 'max-w-lg'}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-neutral-900">{title}</h3>
          <button type="button" onClick={onClose} className="text-neutral-400 hover:text-neutral-600">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
