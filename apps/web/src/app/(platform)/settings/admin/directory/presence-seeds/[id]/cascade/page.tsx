'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import PageHeader from '@/components/PageHeader';
import { MarketingOpsNavShell } from '@/components/marketing-ops/MarketingOpsPageShell';
import directoryPresenceAdminService, {
  type CascadeActStatus,
  type SeedCascadeSummary,
} from '@/services/DirectoryPresenceAdminService';
import ProspectTouchLogModal from '@/components/marketing-ops/ProspectTouchLogModal';
import SeedAnnounceEmailAction from '@/components/marketing-ops/SeedAnnounceEmailAction';
import MarkAnnouncedModal, { type AnnounceChannelChoice } from '@/components/marketing-ops/MarkAnnouncedModal';
import { CheckCircle2, Circle, Clock, ExternalLink, List, Megaphone, RefreshCw, XCircle } from 'lucide-react';

export const dynamic = 'force-dynamic';

const STATUS_STYLES: Record<CascadeActStatus, { chip: string; icon: typeof CheckCircle2 }> = {
  done: {
    chip: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300',
    icon: CheckCircle2,
  },
  in_progress: {
    chip: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300',
    icon: Clock,
  },
  not_started: {
    chip: 'bg-gray-100 text-gray-600 dark:bg-neutral-700 dark:text-gray-300',
    icon: Circle,
  },
  blocked: {
    chip: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300',
    icon: XCircle,
  },
};

function formatDate(value: string | null): string {
  if (!value) return '—';
  return new Date(value).toLocaleString();
}

/** One operator action on the cascade page — title, what it does, the control. */
function ActionBox({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col justify-between gap-3 rounded-lg border border-gray-200 bg-white p-4 dark:border-neutral-700 dark:bg-neutral-800">
      <div>
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white">{title}</h3>
        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{description}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

function CascadeContent() {
  const params = useParams<{ id: string }>();
  const seedId = params?.id;
  const [summary, setSummary] = useState<SeedCascadeSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchSummary = useCallback(async () => {
    if (!seedId) return;
    try {
      setLoading(true);
      setError(null);
      setSummary(await directoryPresenceAdminService.getSeedCascade(seedId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load the cascade');
    } finally {
      setLoading(false);
    }
  }, [seedId]);

  useEffect(() => {
    fetchSummary();
  }, [fetchSummary]);

  const [logOpen, setLogOpen] = useState(false);
  const [announceBusy, setAnnounceBusy] = useState(false);
  const [confirmAnnounceOpen, setConfirmAnnounceOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const canAnnounce =
    !!summary &&
    (summary.seedStatus === 'published' || summary.seedStatus === 'invited');

  const handleMarkAnnounced = async (channel: AnnounceChannelChoice) => {
    if (!seedId || !summary) return;
    setAnnounceBusy(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      await directoryPresenceAdminService.markAnnounceDelivered(seedId, { channel });
      setConfirmAnnounceOpen(false);
      setActionSuccess('Announce marked delivered.');
      await fetchSummary();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to mark the announce delivered');
    } finally {
      setAnnounceBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={summary?.businessName ? `${summary.businessName} — Cascade` : 'Prospect cascade'}
        description="Four-act position derived from the seed touch ledger, linked campaign logs, gallery events, and tagged scans. Operator actions live in the boxes below the acts."
        icon={<Clock className="w-6 h-6" />}
      />

      {actionError && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {actionError}
        </div>
      )}
      {actionSuccess && (
        <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
          {actionSuccess}
        </div>
      )}
      {summary && !canAnnounce && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-700">
          {summary.seedStatus === 'claimed'
            ? 'This seed is claimed — the cascade is complete. Use Open seed for the claimed listing.'
            : summary.seedStatus === 'suppressed'
              ? 'This seed is suppressed — the cascade is paused.'
              : `This seed is ${summary.seedStatus}. Act 1 starts after the listing is published; use Open seed to finish QC and publish.`}
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-lg border border-gray-200 bg-white p-8 text-center text-sm text-gray-500 dark:border-neutral-700 dark:bg-neutral-800 dark:text-gray-400">
          Loading the cascade…
        </div>
      ) : !summary ? (
        <div className="rounded-lg border border-gray-200 bg-white p-8 text-center text-sm text-gray-500 dark:border-neutral-700 dark:bg-neutral-800 dark:text-gray-400">
          No cascade data for this seed.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
            {summary.acts.map((act) => {
              const style = STATUS_STYLES[act.status];
              const Icon = style.icon;
              return (
                <div
                  key={act.act}
                  id={`act-${act.act}`}
                  className="scroll-mt-4 rounded-lg border border-gray-200 bg-white p-4 dark:border-neutral-700 dark:bg-neutral-800"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
                      Act {act.act} · {act.name}
                    </h3>
                    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${style.chip}`}>
                      <Icon className="w-3 h-3" />
                      {act.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-gray-600 dark:text-gray-400">{act.detail}</p>
                  <p className="mt-2 text-[10px] text-gray-400">Last event: {formatDate(act.lastEventAt)}</p>
                </div>
              );
            })}
          </div>

          {/* Actions — every operator action for this seed, in boxes below the
              four acts (the same set the announce queue row carries, plus
              navigation). */}
          <section aria-label="Cascade actions">
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
              Actions
            </h2>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              <ActionBox
                title="Send email"
                description={
                  summary.announceDeliveredAt
                    ? 'Send a follow-up email to the business — logs an outreach touch.'
                    : 'Send the announce email; a live send marks the announce delivered.'
                }
              >
                {seedId && (
                  <SeedAnnounceEmailAction
                    seedId={seedId}
                    businessName={summary.businessName}
                    target={{
                      ownerEmail: summary.ownerEmail,
                      ownerPhone: summary.ownerPhone,
                      listingEmail: summary.listingEmail,
                      listingPhone: summary.listingPhone,
                      listingWhatsapp: summary.listingWhatsapp,
                      announceDeliveredAt: summary.announceDeliveredAt,
                    }}
                    disabled={!canAnnounce}
                    disabledTitle="Publish the seed first"
                    onSent={async (to) => {
                      setActionError(null);
                      setActionSuccess(
                        summary.announceDeliveredAt
                          ? `Follow-up email sent to ${to}.`
                          : `Announce email sent to ${to} — announce marked delivered.`,
                      );
                      await fetchSummary();
                    }}
                  />
                )}
              </ActionBox>

              <ActionBox
                title="Log announce"
                description="Record an announce or follow-up touch on the seed ledger (call, email, visit…)."
              >
                <button
                  type="button"
                  onClick={() => setLogOpen(true)}
                  disabled={!canAnnounce}
                  title={canAnnounce ? 'Log an announce/touch against this seed' : 'Publish the seed first'}
                  className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-neutral-600 dark:bg-neutral-800 dark:text-gray-200 dark:hover:bg-neutral-700"
                >
                  <Megaphone className="w-3.5 h-3.5" />
                  Log announce
                </button>
              </ActionBox>

              <ActionBox
                title="Mark announced"
                description="Write the announce_delivered marker without sending an email (announced by call, visit, or another channel)."
              >
                <button
                  type="button"
                  onClick={() => setConfirmAnnounceOpen(true)}
                  disabled={!canAnnounce || !!summary.announceDeliveredAt || announceBusy}
                  className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {announceBusy
                    ? 'Saving…'
                    : summary.announceDeliveredAt
                      ? 'Announced'
                      : 'Mark announced'}
                </button>
              </ActionBox>

              <ActionBox
                title="Open seed"
                description="QC fields, provenance, publish state, claim invites, and the seed's other panels."
              >
                <Link
                  href={seedId ? `/settings/admin/directory/presence-seeds/${seedId}` : '/settings/admin/directory/presence-seeds'}
                  className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-neutral-600 dark:bg-neutral-800 dark:text-gray-200 dark:hover:bg-neutral-700"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open seed
                </Link>
              </ActionBox>

              {seedId && (
                <ActionBox
                  title="Communications"
                  description="Full prospect timeline and Composer — preloaded with this seed's prospect."
                >
                  <Link
                    href={`/settings/admin/marketing-ops/communications?seed=${encodeURIComponent(seedId)}`}
                    className="inline-flex items-center gap-2 rounded-lg border border-violet-300 bg-white px-3 py-1.5 text-xs font-medium text-violet-700 hover:bg-violet-50 dark:border-violet-700 dark:bg-neutral-800 dark:text-violet-300 dark:hover:bg-violet-900/20"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Open communications
                  </Link>
                </ActionBox>
              )}

              <ActionBox
                title="Announce queue"
                description="The cohort worklist — every published seed still awaiting its announce, oldest first."
              >
                <Link
                  href="/settings/admin/directory/presence-seeds/announce-queue"
                  className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:border-neutral-600 dark:bg-neutral-800 dark:text-gray-200 dark:hover:bg-neutral-700"
                >
                  <List className="w-3.5 h-3.5" />
                  Announce queue
                </Link>
              </ActionBox>

              <ActionBox
                title="Refresh"
                description="Reload the four-act position, gate, and timeline from the ledgers."
              >
                <button
                  type="button"
                  onClick={fetchSummary}
                  disabled={loading}
                  className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-neutral-600 dark:bg-neutral-800 dark:text-gray-200 dark:hover:bg-neutral-700"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
              </ActionBox>
            </div>
          </section>

          <div className="rounded-lg border border-gray-200 bg-white p-4 dark:border-neutral-700 dark:bg-neutral-800">
            <div className="flex flex-wrap items-center gap-3">
              <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Walk-in gate</h3>
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${summary.gate.gateCleared ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-600'}`}>
                {summary.gate.gateCleared ? 'cleared' : 'not cleared'}
              </span>
            </div>
            <p className="mt-2 text-xs text-gray-600 dark:text-gray-400">{summary.gate.reason}</p>
            <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-[11px] text-gray-500 dark:text-gray-400">
              <span>Act 1: {summary.gate.act1Cleared ? 'cleared' : `missing ${summary.gate.missing.join(', ') || 'components'}`}</span>
              <span>Gallery opened: {formatDate(summary.gate.galleryOpenedAt)}</span>
              <span>Gallery-tagged scan: {formatDate(summary.gate.galleryTaggedScanAt)}</span>
              <span>Confirm-page scan: {formatDate(summary.gate.confirmScanAt)}</span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="rounded-lg border border-gray-200 bg-white p-4 lg:col-span-1 dark:border-neutral-700 dark:bg-neutral-800">
              <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Linked campaigns</h3>
              {summary.linkedCampaigns.length === 0 ? (
                <p className="mt-2 text-xs text-gray-500">No campaign link.</p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {summary.linkedCampaigns.map((c) => (
                    <li key={c.id} className="text-xs">
                      <Link
                        href={`/settings/admin/marketing-ops/campaigns/${c.id}`}
                        className="inline-flex items-center gap-1 font-medium text-blue-600 hover:underline dark:text-blue-400"
                      >
                        {c.displayId || c.businessName || c.id}
                        <ExternalLink className="w-3 h-3" />
                      </Link>
                      <span className="ml-2 text-gray-500">{c.linkRole} · {c.stage || '—'}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-lg border border-gray-200 bg-white p-4 lg:col-span-2 dark:border-neutral-700 dark:bg-neutral-800">
              <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Timeline</h3>
              {summary.timeline.length === 0 ? (
                <p className="mt-2 text-xs text-gray-500">No touches or events yet.</p>
              ) : (
                <ul className="mt-2 divide-y divide-gray-100 dark:divide-neutral-700">
                  {summary.timeline.map((event) => (
                    <li key={event.id} className="flex items-start gap-3 py-2 text-xs">
                      <span className="w-32 shrink-0 text-gray-400">{formatDate(event.at)}</span>
                      <span className="w-20 shrink-0 font-medium text-gray-600 dark:text-gray-300">{event.source.replace(/_/g, ' ')}</span>
                      <span className="min-w-0 flex-1 text-gray-800 dark:text-gray-200">
                        {event.label}
                        {event.notes ? <span className="ml-2 text-gray-400">{event.notes}</span> : null}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </>
      )}

      {confirmAnnounceOpen && summary && (
        <MarkAnnouncedModal
          businessName={summary.businessName}
          defaultChannel={summary.announceChannel}
          busy={announceBusy}
          error={actionError}
          onClose={() => !announceBusy && setConfirmAnnounceOpen(false)}
          onConfirm={handleMarkAnnounced}
        />
      )}

      {logOpen && seedId && summary && (
        <ProspectTouchLogModal
          entry={{
            id: seedId,
            business_name: summary.businessName,
            title: null,
            business_snapshot: {
              verified_nap: {
                phone: summary.ownerPhone || summary.listingPhone,
                email: summary.ownerEmail || summary.listingEmail,
                whatsapp: summary.listingWhatsapp,
              },
            },
          }}
          seedId={seedId}
          onClose={() => setLogOpen(false)}
          onLogged={async () => {
            setLogOpen(false);
            await fetchSummary();
          }}
        />
      )}
    </div>
  );
}

export default function SeedCascadePage() {
  return (
    <MarketingOpsNavShell>
      <CascadeContent />
    </MarketingOpsNavShell>
  );
}
