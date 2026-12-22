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
import ResolveVerificationModal, {
  type VerificationEntryLike,
} from '@/components/marketing-ops/ResolveVerificationModal';
import { BellRing, CheckCircle2, Circle, Clock, ExternalLink, List, Megaphone, Phone, RefreshCw, XCircle } from 'lucide-react';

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

/**
 * Infer a platform label from a same_as URL for the Verify record modal's
 * social-profile rows — same helper the seed cockpit uses for its prefill.
 */
function platformFromUrl(url: string): string {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    const parts = host.split('.');
    return parts.length > 1 ? parts[parts.length - 2] : host;
  } catch {
    return '';
  }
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
  const [verifyEntry, setVerifyEntry] = useState<VerificationEntryLike | null>(null);
  const [verifyLoading, setVerifyLoading] = useState(false);

  const canAnnounce =
    !!summary &&
    (summary.seedStatus === 'published' || summary.seedStatus === 'invited');

  // Verify record — the one-call act-1 capture (C1 outcome + NAP/hours/owner,
  // C2 announce-by-call, C3 pain, C4 permission). The modal prefills from a
  // queue-style snapshot, so the listing + owner fields are shaped the same
  // way the seed cockpit builds them — fetched lazily on open.
  const handleOpenVerify = async () => {
    if (!seedId) return;
    setVerifyLoading(true);
    setActionError(null);
    try {
      const detail = await directoryPresenceAdminService.getSeed(seedId);
      const seed = detail?.seed as any;
      const listing = detail?.listing as any;
      setVerifyEntry({
        id: seedId,
        business_name: listing?.business_name ?? summary?.businessName ?? '',
        category: seed?.category ?? listing?.primary_category ?? null,
        city: listing?.city ?? seed?.city ?? null,
        state: listing?.state ?? seed?.state ?? null,
        business_snapshot: {
          verified_nap: {
            name: listing?.business_name ?? '',
            phone: listing?.phone ?? '',
            whatsapp: listing?.whatsapp_number ?? '',
            address: listing?.address ?? '',
            city: listing?.city ?? '',
            state: listing?.state ?? '',
            zip: listing?.zip_code ?? '',
            website: listing?.website ?? '',
            email: listing?.email ?? '',
            owner_name: seed?.owner_name ?? '',
            owner_phone: seed?.owner_phone ?? '',
            owner_email: seed?.owner_email ?? '',
          },
          hours: listing?.business_hours ?? null,
          social_profiles: (Array.isArray(listing?.same_as) ? listing.same_as : []).map(
            (url: string) => ({ platform: platformFromUrl(url), url }),
          ),
        },
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to load the seed record');
    } finally {
      setVerifyLoading(false);
    }
  };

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

          {/* Act-1 readiness — the spec §2.1 four components (C1→C4) with the
              desk pre-check inputs: audit pain candidates for C3, channels on
              file for C4, and the briefing links (call script, audit). */}
          {summary.act1 && (
            <section aria-label="Act 1 readiness">
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                Act 1 · Verification readiness
              </h2>
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                <div className="rounded-lg border border-gray-200 bg-white p-4 dark:border-neutral-700 dark:bg-neutral-800">
                  <ul className="space-y-2.5">
                    {(
                      [
                        {
                          key: 'C1',
                          label: 'Status — is the business operating?',
                          comp: summary.act1.c1,
                          hint: 'Verify record below — the call captures status plus the rest of act 1.',
                        },
                        {
                          key: 'C2',
                          label: 'Announce — owner told the listing is live',
                          comp: summary.act1.c2,
                          hint: 'Send the announce email or mark announced below.',
                        },
                        {
                          key: 'C3',
                          label: 'Pain — one desk-picked fact confirmed',
                          comp: summary.act1.c3,
                          hint: summary.act1.painCandidates.length
                            ? 'Pick ONE fact at right, ask it on the call, then Confirm in Verify record or Log announce.'
                            : summary.act1.audit
                              ? 'Log Pain: Confirmed on the next touch — or desk-confirm via a confirm page.'
                              : 'No business audit on the linked campaigns — run analysis first; the audit supplies the C3 fact.',
                        },
                        {
                          key: 'C4',
                          label: 'Channels — direct contact + follow-up OK',
                          comp: summary.act1.c4,
                          hint: 'Capture owner name, a direct channel, and follow-up permission on the call.',
                        },
                      ] as const
                    ).map((row) => (
                      <li key={row.key} className="flex items-start gap-2.5">
                        {row.comp.done ? (
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                        ) : (
                          <Circle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium text-gray-800 dark:text-gray-200">
                            <span className="mr-1.5 rounded bg-gray-100 px-1 py-0.5 text-[10px] font-semibold text-gray-600 dark:bg-neutral-700 dark:text-gray-300">
                              {row.key}
                            </span>
                            {row.label}
                          </p>
                          <p className="mt-0.5 text-[11px] text-gray-500 dark:text-gray-400">
                            {row.comp.evidence ?? (row.comp.done ? 'On record' : row.hint)}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                  {summary.announceFollowUpDueAt &&
                    new Date(summary.announceFollowUpDueAt).getTime() <= Date.now() && (
                      <div className="mt-3 flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-2 dark:border-amber-900/50 dark:bg-amber-950/30">
                        <BellRing className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                        <p className="text-[11px] text-amber-800 dark:text-amber-300">
                          <span className="font-semibold">Announce follow-up due.</span> No tracked
                          signal since the announce — re-send the email or DM the tracked social QR
                          (§2.1). Due {formatDate(summary.announceFollowUpDueAt)}.
                        </p>
                      </div>
                    )}
                  {summary.announceFollowUpDueAt &&
                    new Date(summary.announceFollowUpDueAt).getTime() > Date.now() && (
                      <p className="mt-3 text-[11px] text-gray-500 dark:text-gray-400">
                        Follow-up due {formatDate(summary.announceFollowUpDueAt)} if no tracked
                        signal arrives (§2.1).
                      </p>
                    )}
                  <div className="mt-3 border-t border-gray-100 pt-2 text-[11px] text-gray-500 dark:border-neutral-700 dark:text-gray-400">
                    <span className="font-medium text-gray-600 dark:text-gray-300">On file: </span>
                    {[
                      summary.ownerPhone && `owner ${summary.ownerPhone}`,
                      summary.ownerEmail && summary.ownerEmail,
                      summary.listingPhone && `listing ${summary.listingPhone}`,
                      summary.listingEmail && summary.listingEmail,
                      summary.listingWhatsapp && `whatsapp ${summary.listingWhatsapp}`,
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'no contact channels recorded'}
                  </div>
                </div>

                <div className="rounded-lg border border-gray-200 bg-white p-4 dark:border-neutral-700 dark:bg-neutral-800">
                  <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
                    Desk pre-check — the C3 fact
                  </h3>
                  {summary.act1.deskFact && (
                    <p className="mt-2 rounded-md border border-violet-200 bg-violet-50 px-2.5 py-1.5 text-[11px] text-violet-800 dark:border-violet-800 dark:bg-violet-900/20 dark:text-violet-300">
                      Confirm page carries the picked fact:{' '}
                      <span className="font-medium">
                        {summary.act1.deskFact.label ||
                          summary.act1.deskFact.field ||
                          'unnamed fact'}
                      </span>
                    </p>
                  )}
                  {summary.act1.painCandidates.length ? (
                    <ul className="mt-2 space-y-2">
                      {summary.act1.painCandidates.map((p, i) => (
                        <li key={i} className="text-xs">
                          <p className="font-medium text-gray-800 dark:text-gray-200">{p.label}</p>
                          {p.evidence && (
                            <p className="mt-0.5 text-[11px] text-gray-500 dark:text-gray-400">
                              {p.evidence}
                            </p>
                          )}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
                      {summary.act1.audit
                        ? 'The latest business audit carries no outreach problems — detected signals only.'
                        : 'No business audit found on the linked campaigns.'}
                    </p>
                  )}
                  <div className="mt-3 flex flex-wrap gap-2 border-t border-gray-100 pt-3 dark:border-neutral-700">
                    {summary.act1.scriptCampaignId && (
                      <Link
                        href={`/settings/admin/marketing-ops/openers?campaign=${summary.act1.scriptCampaignId}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-gray-300 bg-white px-2.5 py-1 text-[11px] font-medium text-gray-700 hover:bg-gray-50 dark:border-neutral-600 dark:bg-neutral-800 dark:text-gray-200 dark:hover:bg-neutral-700"
                      >
                        Call script
                        <ExternalLink className="h-3 w-3" />
                      </Link>
                    )}
                    {summary.act1.audit && (
                      <Link
                        href={`/settings/admin/marketing-ops/campaigns/${summary.act1.audit.campaignId}?tab=audits#audit-${summary.act1.audit.auditId}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-gray-300 bg-white px-2.5 py-1 text-[11px] font-medium text-gray-700 hover:bg-gray-50 dark:border-neutral-600 dark:bg-neutral-800 dark:text-gray-200 dark:hover:bg-neutral-700"
                      >
                        Audit
                        <ExternalLink className="h-3 w-3" />
                      </Link>
                    )}
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* Actions — every operator action for this seed, in boxes below the
              four acts (the same set the announce queue row carries, plus
              navigation). */}
          <section aria-label="Cascade actions">
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
              Actions
            </h2>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              <ActionBox
                title="Verify record"
                description="The verification call — C1 outcome + NAP, hours, owner contact, and the act-1 capture (C2 announce, C3 pain, C4 permission) in one save."
              >
                <button
                  type="button"
                  onClick={handleOpenVerify}
                  disabled={verifyLoading}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Phone className="w-3.5 h-3.5" />
                  {verifyLoading ? 'Loading…' : 'Verify record'}
                </button>
              </ActionBox>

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

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              <ActionBox
                title="Verify record"
                description="The verification call — C1 outcome + NAP, hours, owner contact, and the act-1 capture (C2 announce, C3 pain, C4 permission) in one save."
              >
                <button
                  type="button"
                  onClick={handleOpenVerify}
                  disabled={verifyLoading}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Phone className="w-3.5 h-3.5" />
                  {verifyLoading ? 'Loading…' : 'Verify record'}
                </button>
              </ActionBox>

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
                title={summary.announceDeliveredAt ? 'Log touch' : 'Log announce'}
                description={
                  summary.announceDeliveredAt
                    ? 'Record a follow-up or signal touch on the seed ledger (call, reply, visit…).'
                    : 'Record an announce or follow-up touch on the seed ledger (call, email, visit…).'
                }
              >
                <button
                  type="button"
                  onClick={() => setLogOpen(true)}
                  disabled={!canAnnounce}
                  title={canAnnounce ? 'Log an announce/touch against this seed' : 'Publish the seed first'}
                  className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-neutral-600 dark:bg-neutral-800 dark:text-gray-200 dark:hover:bg-neutral-700"
                >
                  <Megaphone className="w-3.5 h-3.5" />
                  {summary.announceDeliveredAt ? 'Log touch' : 'Log announce'}
                </button>
              </ActionBox>

              <ActionBox
                title="Mark announced"
                description={
                  summary.announceDeliveredAt
                    ? `Announce delivered ${formatDate(summary.announceDeliveredAt)}.`
                    : 'Write the announce_delivered marker without sending an email (announced by call, visit, or another channel).'
                }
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
          painCandidates={summary.act1?.painCandidates}
          onClose={() => setLogOpen(false)}
          onLogged={async () => {
            setLogOpen(false);
            await fetchSummary();
          }}
        />
      )}

      {verifyEntry && (
        <ResolveVerificationModal
          entry={verifyEntry}
          mode="seed"
          onClose={() => setVerifyEntry(null)}
          onResolved={async () => {
            setVerifyEntry(null);
            setActionSuccess('Record verified — touch, NAP, and cascade results saved.');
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
