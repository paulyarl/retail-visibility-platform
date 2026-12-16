'use client';

import { useEffect, useState } from 'react';
import { X, History, Loader2, Mail, PhoneCall, MessageSquare, MessageCircle, CheckCircle2, Clock } from 'lucide-react';
import directoryPresenceAdminService, {
  type DirectoryAnnounceQueueRow,
  type OutreachTouch,
  type SeedCascadeSummary,
} from '@/services/DirectoryPresenceAdminService';
import ProspectChannelTargets from './ProspectChannelTargets';
import { resolveProspectChannels } from '@/lib/prospect-channels';

interface SeedOutreachHistoryModalProps {
  row: DirectoryAnnounceQueueRow;
  onClose: () => void;
  onFollowUpEmail?: (row: DirectoryAnnounceQueueRow) => void;
  onLogTouch?: (row: DirectoryAnnounceQueueRow) => void;
}

const CHANNEL_ICON: Record<string, React.ReactNode> = {
  email: <Mail className="h-3.5 w-3.5 text-sky-600" />,
  call: <PhoneCall className="h-3.5 w-3.5 text-emerald-600" />,
  sms: <MessageSquare className="h-3.5 w-3.5 text-violet-600" />,
  whatsapp: <MessageCircle className="h-3.5 w-3.5 text-green-600" />,
};

export default function SeedOutreachHistoryModal({
  row,
  onClose,
  onFollowUpEmail,
  onLogTouch,
}: SeedOutreachHistoryModalProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [touches, setTouches] = useState<OutreachTouch[]>([]);
  const [cascade, setCascade] = useState<SeedCascadeSummary | null>(null);
  const [channelsSource, setChannelsSource] = useState(() =>
    resolveProspectChannels({
      listing_whatsapp_number: row.listingWhatsapp ?? null,
      business_snapshot: {
        verified_nap: {
          phone: row.ownerPhone || row.listingPhone,
          email: row.ownerEmail || row.listingEmail,
          whatsapp: row.listingWhatsapp,
        },
      },
    }),
  );

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    Promise.all([
      directoryPresenceAdminService.listOutreachTouches(row.seedId),
      directoryPresenceAdminService.getSeedCascade(row.seedId).catch(() => null),
      directoryPresenceAdminService.getAnnounceEmailDraft(row.seedId).catch(() => null),
    ])
      .then(([touchRows, cascadeSummary, draft]) => {
        if (!active) return;
        setTouches(touchRows);
        setCascade(cascadeSummary);
        if (draft) {
          setChannelsSource(
            resolveProspectChannels({
              listing_whatsapp_number: draft.contacts.whatsapp ?? null,
              business_snapshot: draft.contacts.business_snapshot ?? {
                verified_nap: {
                  phone: draft.contacts.phone,
                  email: draft.contacts.email,
                  website: draft.contacts.website,
                  whatsapp: draft.contacts.whatsapp,
                },
              },
            }),
          );
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load outreach history');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [row.seedId]);

  const formatTs = (iso?: string | null) => {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleString();
    } catch {
      return iso;
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-2xl rounded-xl border border-gray-200 bg-white shadow-xl dark:border-neutral-700 dark:bg-neutral-900">
        <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4 dark:border-neutral-700">
          <div className="flex items-center gap-2">
            <History className="h-5 w-5 text-blue-600" />
            <div>
              <h3 className="text-base font-semibold text-gray-900 dark:text-white">
                Outreach history — {row.businessName || 'Untitled seed'}
              </h3>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {row.category} · {row.city}, {row.state}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-neutral-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[75vh] space-y-4 overflow-y-auto p-5">
          <ProspectChannelTargets channels={channelsSource} />

          {cascade && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs dark:border-neutral-700 dark:bg-neutral-800">
              <span className="font-medium text-gray-700 dark:text-gray-200">
                Outreach state:
              </span>
              <span className="rounded-full bg-blue-100 px-2 py-0.5 font-medium text-blue-700 dark:bg-blue-900/30 dark:text-blue-300">
                {cascade.outreachState.replace(/_/g, ' ')}
              </span>
              {(cascade.announceDeliveredAt || row.announceDeliveredAt) && (
                <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Announced {formatTs(cascade.announceDeliveredAt || row.announceDeliveredAt)}
                </span>
              )}
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </div>
          )}

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-8 text-sm text-gray-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading outreach touches &amp; email history…
            </div>
          ) : touches.length === 0 ? (
            <div className="rounded-lg border border-dashed border-gray-300 p-6 text-center text-xs text-gray-500 dark:border-neutral-700 dark:text-gray-400">
              No outreach touches or emails logged for this seed yet.
            </div>
          ) : (
            <ul className="space-y-2.5">
              {touches.map((t) => {
                const isDelivered = t.outcome === 'announce_delivered';
                const isScheduled = t.outcome === 'announce_scheduled';
                return (
                  <li
                    key={t.id}
                    className="rounded-lg border border-gray-200 bg-white p-3 text-xs dark:border-neutral-700 dark:bg-neutral-800"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {CHANNEL_ICON[t.channel] ?? <Clock className="h-3.5 w-3.5 text-gray-400" />}
                        <span className="font-semibold uppercase tracking-wide text-gray-800 dark:text-gray-100">
                          {t.channel}
                        </span>
                        {t.outcome && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                              isDelivered
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300'
                                : isScheduled
                                  ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300'
                                  : 'bg-gray-100 text-gray-700 dark:bg-neutral-700 dark:text-gray-200'
                            }`}
                          >
                            {t.outcome.replace(/_/g, ' ')}
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-gray-500 dark:text-gray-400">
                        {formatTs(t.occurredAt)}
                      </span>
                    </div>
                    {t.notes && (
                      <p className="mt-1.5 whitespace-pre-wrap text-gray-700 dark:text-gray-300">
                        {t.notes}
                      </p>
                    )}
                    {t.recording_url && (
                      <a
                        href={t.recording_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1.5 inline-block text-blue-600 hover:underline dark:text-blue-400"
                      >
                        Listen to recording
                      </a>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-gray-200 px-5 py-3 dark:border-neutral-700">
          <div className="flex items-center gap-2">
            {onFollowUpEmail && (
              <button
                type="button"
                onClick={() => onFollowUpEmail(row)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
              >
                <Mail className="h-3.5 w-3.5" />
                {row.announceDeliveredAt ? 'Send follow-up email' : 'Send announce email'}
              </button>
            )}
            {onLogTouch && (
              <button
                type="button"
                onClick={() => onLogTouch(row)}
                className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-neutral-600 dark:bg-neutral-800 dark:text-gray-200"
              >
                Log touch
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-gray-300 bg-white px-4 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-neutral-600 dark:bg-neutral-800 dark:text-gray-200"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
