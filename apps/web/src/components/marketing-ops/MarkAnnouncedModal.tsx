'use client';

import { useState } from 'react';
import { Loader2, Megaphone, X } from 'lucide-react';

export type AnnounceChannelChoice = 'call' | 'email' | 'other';

interface MarkAnnouncedModalProps {
  businessName: string | null;
  /** Pre-select the channel the seed/campaign already implies. */
  defaultChannel?: string | null;
  busy?: boolean;
  error?: string | null;
  onClose: () => void;
  onConfirm: (channel: AnnounceChannelChoice) => void | Promise<void>;
}

/**
 * Confirmation modal for the one-click "Mark announced" action. Writes the
 * announce_delivered marker immediately, so it must never fire straight from
 * a button click — the operator confirms here and picks the channel used.
 */
export default function MarkAnnouncedModal({
  businessName,
  defaultChannel,
  busy = false,
  error,
  onClose,
  onConfirm,
}: MarkAnnouncedModalProps) {
  const [channel, setChannel] = useState<AnnounceChannelChoice>(() =>
    defaultChannel === 'email' ? 'email' : defaultChannel === 'other' ? 'other' : 'call',
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={() => !busy && onClose()}
    >
      <div
        className="w-full max-w-md rounded-xl border border-gray-200 bg-white p-5 shadow-xl dark:border-neutral-700 dark:bg-neutral-800"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start gap-3">
          <Megaphone className="mt-0.5 h-5 w-5 flex-shrink-0 text-emerald-600" />
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Mark announced</h3>
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
              Record that the announce was delivered{businessName ? ` for ${businessName}` : ''} without
              sending an email. This writes the <code>announce_delivered</code> marker immediately.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="text-gray-400 hover:text-gray-600 disabled:opacity-50 dark:hover:text-gray-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="mb-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-300">
            {error}
          </div>
        )}

        <label className="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300">
          Announced via
        </label>
        <select
          value={channel}
          onChange={(e) => setChannel(e.target.value as AnnounceChannelChoice)}
          disabled={busy}
          className="mb-3 w-full rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-xs text-gray-900 disabled:opacity-60 dark:border-neutral-600 dark:bg-neutral-900 dark:text-white"
        >
          <option value="call">Call</option>
          <option value="email">Email</option>
          <option value="other">Other (visit, in person, social, etc.)</option>
        </select>

        <p className="mb-4 rounded-md bg-amber-50 px-3 py-2 text-[11px] text-amber-800 dark:bg-amber-900/20 dark:text-amber-300">
          Check this carefully — an accidental mark is not automatically reversible.
        </p>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-lg px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-100 disabled:opacity-50 dark:text-gray-300 dark:hover:bg-neutral-700"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onConfirm(channel)}
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Megaphone className="h-3.5 w-3.5" />}
            {busy ? 'Saving…' : 'Confirm announced'}
          </button>
        </div>
      </div>
    </div>
  );
}
