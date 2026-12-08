'use client';

import { useCallback, useEffect, useState } from 'react';
import directoryPresenceAdminService from '@/services/DirectoryPresenceAdminService';

/**
 * OwnerInviteModal — the shared operator surface for the automated owner
 * invite. Any of the three scopes can open it:
 *
 *   seed detail      → <OwnerInviteModal seedId={id} … />
 *   batch operations → <OwnerInviteModal batchId={batch} … />
 *   campaign cockpit → <OwnerInviteModal campaignId={id} … />
 *
 * Tracks status (who was sent what, what's blocking) and initiates firing —
 * single-seed mode fires one invite; batch/campaign mode runs the sweep.
 * All gating lives server-side in the evaluator; this renders outcomes.
 */

interface OwnerInviteModalProps {
  open: boolean;
  onClose: () => void;
  seedId?: string;
  batchId?: string;
  campaignId?: string;
  title?: string;
}

interface StatusRow {
  id: string;
  business_name: string;
  slug: string | null;
  status: string;
  owner_email: string | null;
  claimed_at: string | null;
  invite_email_sent_at: string | null;
  invite_email_sent_to: string | null;
  has_live_token: boolean;
}

function rowState(r: StatusRow): { label: string; tone: string } {
  if (r.claimed_at) return { label: 'Claimed', tone: 'text-emerald-700 bg-emerald-50' };
  if (r.invite_email_sent_at) return { label: `Sent ${new Date(r.invite_email_sent_at).toLocaleDateString()}`, tone: 'text-blue-700 bg-blue-50' };
  if (!r.owner_email) return { label: 'Needs contact hunting', tone: 'text-amber-700 bg-amber-50' };
  return { label: 'Ready to fire', tone: 'text-violet-700 bg-violet-50' };
}

export default function OwnerInviteModal({ open, onClose, seedId, batchId, campaignId, title }: OwnerInviteModalProps) {
  const scope = { seedId, batchId, campaignId };
  const isSingle = !!seedId;
  const [loading, setLoading] = useState(false);
  const [firing, setFiring] = useState(false);
  const [rows, setRows] = useState<StatusRow[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [lastRun, setLastRun] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    const data = await directoryPresenceAdminService.getOwnerInviteStatus(scope);
    if (data) {
      setRows(data.rows || []);
      setSummary(data.summary || null);
    }
    setLoading(false);
  }, [seedId, batchId, campaignId]);

  useEffect(() => {
    if (open) {
      setLastRun(null);
      refresh();
    }
  }, [open, refresh]);

  const fire = async () => {
    setFiring(true);
    if (isSingle && seedId) {
      const r = await directoryPresenceAdminService.sendOwnerInvite(seedId);
      setLastRun(r ? (r.fired ? 'Invite email sent.' : `Not fired — ${String(r.reason).replace(/_/g, ' ')}`) : 'Request failed');
    } else {
      const r = await directoryPresenceAdminService.sweepOwnerInvites({ batchId, campaignId });
      setLastRun(r ? `Evaluated ${r.evaluated} — fired ${r.fired}` : 'Sweep failed');
    }
    setFiring(false);
    refresh();
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div className="w-full max-w-2xl rounded-xl bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-neutral-200 px-5 py-4">
          <div>
            <h2 className="text-lg font-semibold text-neutral-900">{title || 'Owner invites'}</h2>
            <p className="text-xs text-neutral-500">One-shot claim invite emails — fires only where an owner email exists</p>
          </div>
          <button onClick={onClose} className="rounded-md p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-600">✕</button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto px-5 py-4">
          {summary && !isSingle && (
            <div className="mb-4 flex flex-wrap gap-2 text-xs">
              <span className="rounded-full bg-neutral-100 px-2.5 py-1 text-neutral-700">{summary.total} published</span>
              <span className="rounded-full bg-blue-50 px-2.5 py-1 text-blue-700">{summary.sent} sent</span>
              <span className="rounded-full bg-violet-50 px-2.5 py-1 text-violet-700">{summary.claimable} ready</span>
              <span className="rounded-full bg-amber-50 px-2.5 py-1 text-amber-700">{summary.noEmail} need hunting</span>
              <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-700">{summary.claimed} claimed</span>
            </div>
          )}

          {loading ? (
            <p className="py-6 text-center text-sm text-neutral-500">Loading…</p>
          ) : rows.length === 0 ? (
            <p className="py-6 text-center text-sm text-neutral-500">No published seeds in this scope.</p>
          ) : (
            <ul className="divide-y divide-neutral-100">
              {rows.map((r) => {
                const st = rowState(r);
                return (
                  <li key={r.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-neutral-900">{r.business_name}</p>
                      <p className="truncate text-xs text-neutral-500">
                        {r.invite_email_sent_to ? `sent to ${r.invite_email_sent_to}` : r.owner_email || 'no owner email'}
                        {r.has_live_token ? ' · live claim token' : ''}
                      </p>
                    </div>
                    <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${st.tone}`}>{st.label}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-neutral-200 px-5 py-4">
          <p className="text-xs text-neutral-500">{lastRun || ' '}</p>
          <div className="flex gap-2">
            <button onClick={onClose} className="rounded-lg border border-neutral-300 px-4 py-2 text-sm text-neutral-700 hover:bg-neutral-50">Close</button>
            <button
              onClick={fire}
              disabled={firing || loading}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {firing ? 'Working…' : isSingle ? 'Send invite' : 'Run sweep'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
