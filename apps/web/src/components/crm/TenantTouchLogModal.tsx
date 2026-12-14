'use client';

import { useState } from 'react';
import { X, PhoneCall, Loader2 } from 'lucide-react';
import { crmAdminService } from '@/services/crm/CrmAdminService';

/**
 * TenantTouchLogModal — the tenant-side counterpart of ProspectTouchLogModal.
 * Writes a `touch` row to the tenant's crm_activities ledger with structured
 * channel/outcome metadata (the feed renders the composed content line).
 * Same shape as the seed logger minus the cascade act-1 panel — tenant comms
 * have no announce gate.
 */

type TenantTouchChannel = 'call' | 'email' | 'sms' | 'mail' | 'meeting' | 'other';

const CHANNEL_LABELS: Record<TenantTouchChannel, string> = {
  call: 'Call',
  email: 'Email',
  sms: 'Text / SMS',
  mail: 'Mail',
  meeting: 'Meeting',
  other: 'Other',
};

const OUTCOME_LABELS: Record<string, string> = {
  connected: 'connected',
  resolved: 'resolved',
  voicemail: 'voicemail / left message',
  no_answer: 'no answer',
  no_reply: 'no reply',
  bounce: 'bounce / bad contact',
};

interface TenantTouchLogModalProps {
  tenantId: string;
  tenantName?: string;
  onClose: () => void;
  onLogged: () => void | Promise<void>;
}

export default function TenantTouchLogModal({ tenantId, tenantName, onClose, onLogged }: TenantTouchLogModalProps) {
  const [channel, setChannel] = useState<TenantTouchChannel>('call');
  const [outcome, setOutcome] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async () => {
    setBusy(true);
    setError(null);
    try {
      const summary = `${CHANNEL_LABELS[channel]} touch${outcome ? ` — ${OUTCOME_LABELS[outcome] ?? outcome}` : ''}`;
      await crmAdminService.createActivity(tenantId, {
        activity_type: 'touch',
        content: notes.trim() ? `${summary}: ${notes.trim()}` : summary,
        is_internal: true,
        metadata: {
          channel,
          direction: 'outbound',
          ...(outcome ? { outcome } : {}),
        },
      });
      await onLogged();
    } catch (err: any) {
      setError(err.message || 'Failed to log touch');
      setBusy(false);
    }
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
        <div className="flex items-start gap-3 mb-4">
          <PhoneCall className="w-5 h-5 text-teal-500 flex-shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Log touch</h3>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 truncate">
              {tenantName || tenantId} · tenant communication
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

        <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Channel</label>
        <select
          value={channel}
          onChange={(e) => setChannel(e.target.value as TenantTouchChannel)}
          className="w-full mb-3 px-2 py-1.5 text-xs border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white"
        >
          {(Object.keys(CHANNEL_LABELS) as TenantTouchChannel[]).map((c) => (
            <option key={c} value={c}>{CHANNEL_LABELS[c]}</option>
          ))}
        </select>

        <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Outcome</label>
        <select
          value={outcome}
          onChange={(e) => setOutcome(e.target.value)}
          className="w-full mb-3 px-2 py-1.5 text-xs border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white"
        >
          <option value="">— logged only —</option>
          {Object.entries(OUTCOME_LABELS).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>

        <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Notes</label>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={3}
          placeholder="What happened…"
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
            onClick={handleSubmit}
            disabled={busy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-600 rounded-lg hover:bg-teal-700 disabled:opacity-50"
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <PhoneCall className="w-3.5 h-3.5" />}
            Log touch
          </button>
        </div>
      </div>
    </div>
  );
}
