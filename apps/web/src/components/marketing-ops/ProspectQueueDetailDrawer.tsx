'use client';

/**
 * ProspectQueueDetailDrawer — right-side detail panel for a prospect queue
 * row (same shell pattern as ProspectComposerDrawer / the GTM timeline
 * drawer: backdrop + max-width slide-over).
 *
 * The list rows stay slim — every per-row action lives here instead: status
 * actions (accept/verify/create/resolve/dismiss), touch logging, priority,
 * assignment, account family, and the operator note. This keeps the queue
 * usable at narrow widths where an inline actions column would overflow.
 */

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import {
  X, Loader2, Flag, Star, MapPin, Flame, ExternalLink,
  UserPlus, UserX, Phone, FlaskConical, Plus, Radar, Sprout,
} from 'lucide-react';
import {
  ProspectQueueEntry, ProspectDismissReason, verificationClearsCampaign,
  marketingOpsService,
} from '@/services/MarketingOpsService';
import { staffDisplayName } from '@/components/marketing-ops/PlatformUserSelect';
import type { StaffUser } from '@/components/marketing-ops/PlatformUserSelect';
import VerificationBadge from '@/components/marketing-ops/VerificationBadge';
import {
  CHANNEL_CHIP, DISMISS_REASONS, SIGNAL_FAMILY_COLORS, SCOPE_BADGE_COLORS,
  SCOPE_LABELS, SOURCE_KIND_LABELS, STATUS_CHIP, STATUS_CHIP_LABEL,
  dueLabel, hasCrisis, relativeTime,
} from './prospectQueueShared';
import FavoriteStar from '@/components/marketing-ops/FavoriteStar';
import { useMktFavorites } from '@/hooks/useMktFavorites';

export interface QueueDrawerBusy {
  creating: boolean;
  dismissing: boolean;
  verifying: boolean;
  togglingPriority: boolean;
  assigning: boolean;
  savingNote: boolean;
}

interface Props {
  entry: ProspectQueueEntry;
  staffUsers: StaffUser[];
  busy: QueueDrawerBusy;
  onClose: () => void;
  onCreateCampaign: (id: string) => void;
  onDismiss: (id: string, reason?: ProspectDismissReason) => void;
  onTogglePriority: (entry: ProspectQueueEntry) => void;
  onAssignToMe: (entry: ProspectQueueEntry) => void;
  onUnassign: (entry: ProspectQueueEntry) => void;
  onSaveNote: (id: string, note: string) => void;
  onSetFamily: (entry: ProspectQueueEntry) => void;
  onGraduate: (id: string, target: 'queued' | 'verify_then_outreach') => void;
  onRequestVerification: (id: string) => void;
  onOpenResolve: (entry: ProspectQueueEntry) => void;
  onOpenLog: (entry: ProspectQueueEntry, direction?: 'outbound' | 'inbound') => void;
  /** Fires after the drawer's own actions mutate the row (report-request
   *  resolve/seed) — parent refreshes the list. */
  onChanged?: () => void;
}

function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <h3 className="text-[10px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-1.5">
      {children}
    </h3>
  );
}

export default function ProspectQueueDetailDrawer({
  entry, staffUsers, busy, onClose,
  onCreateCampaign, onDismiss, onTogglePriority, onAssignToMe, onUnassign,
  onSaveNote, onSetFamily, onGraduate, onRequestVerification, onOpenResolve, onOpenLog, onChanged,
}: Props) {
  const [reasonOpen, setReasonOpen] = useState(false);
  const [noteDraft, setNoteDraft] = useState(entry.note ?? '');
  const { isFavorite, isBusy: favBusy, toggle: toggleFavorite } = useMktFavorites();

  const signals = entry.detected_signals ?? [];
  const crisis = hasCrisis(signals);
  const assigneeLabel = staffDisplayName(staffUsers, entry.assigned_to);
  const actionable =
    entry.status === 'intake' || entry.status === 'queued' || entry.status === 'verify_then_outreach';
  const seedLoggable =
    entry.seed_id &&
    (entry.status === 'queued' || entry.status === 'in_thread' ||
      (entry.status === 'hold' && !!entry.next_touch_at && new Date(entry.next_touch_at) <= new Date()));
  const bronzeAttribution = (entry.business_snapshot as any)?.bronze_attribution;
  const weaknesses = (entry.business_snapshot as any)?.competitive_weaknesses;

  const dismissControl = reasonOpen ? (
    <div className="inline-flex items-center gap-1">
      <select
        onChange={(e) => onDismiss(entry.id, e.target.value as ProspectDismissReason)}
        value=""
        autoFocus
        className="text-xs px-1.5 py-1.5 border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-800 text-gray-900 dark:text-white"
      >
        <option value="" disabled>Reason…</option>
        {DISMISS_REASONS.map((r) => <option key={r} value={r}>{r.replace(/_/g, ' ')}</option>)}
      </select>
      <button onClick={() => setReasonOpen(false)} className="text-gray-500 hover:text-gray-600">
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  ) : (
    <button
      onClick={() => setReasonOpen(true)}
      disabled={busy.dismissing}
      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-gray-600 hover:text-gray-800 dark:text-gray-500 dark:hover:text-gray-200 disabled:opacity-50"
    >
      {busy.dismissing ? <Loader2 className="w-3 h-3 animate-spin" /> : null}
      Dismiss
    </button>
  );

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/30" onClick={onClose} />
      <div className="relative z-10 flex h-full w-full max-w-xl flex-col overflow-hidden bg-white shadow-xl dark:bg-neutral-900">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-gray-200 px-5 py-3 dark:border-neutral-700">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h2 className="text-sm font-semibold text-gray-900 dark:text-white break-words">
                {entry.title || entry.business_name || 'Untitled prospect'}
              </h2>
              {entry.is_hot_prospect && <Flame className="w-3.5 h-3.5 text-orange-500 flex-shrink-0" />}
              <span className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${STATUS_CHIP[entry.status] ?? STATUS_CHIP.dismissed}`}>
                {STATUS_CHIP_LABEL[entry.status] ?? entry.status}
              </span>
            </div>
            <p className="mt-0.5 flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400">
              <MapPin className="w-3 h-3" />
              {[entry.category, entry.city, entry.state].filter(Boolean).join(' · ') || '—'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-gray-500 hover:bg-gray-100 dark:hover:bg-neutral-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {/* Identity */}
          <section>
            <SectionLabel>Business</SectionLabel>
            {entry.business_name && (
              <p className="text-sm text-gray-800 dark:text-gray-200">{entry.business_name}</p>
            )}
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
              {entry.rating != null && (
                <span className="inline-flex items-center gap-0.5">
                  <Star className="w-3 h-3 text-amber-400" />
                  {Number(entry.rating).toFixed(1)}
                  {entry.review_count != null && <span className="text-gray-500">· {entry.review_count} reviews</span>}
                </span>
              )}
              <VerificationBadge verification={entry.verification} />
            </div>
          </section>

          {/* Provenance */}
          <section>
            <SectionLabel>Source & queue</SectionLabel>
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-gray-700 dark:text-gray-300">
                {SOURCE_KIND_LABELS[entry.source_kind] ?? entry.source_kind}
              </span>
              {entry.source_scope && entry.source_scope !== 'business' && (
                <span className={`rounded px-1 py-0.5 text-[9px] font-semibold ${SCOPE_BADGE_COLORS[entry.source_scope] ?? SCOPE_BADGE_COLORS.business}`}>
                  {SCOPE_LABELS[entry.source_scope] ?? entry.source_scope}
                </span>
              )}
              {entry.source_campaign_id && (
                <Link
                  href={`/settings/admin/marketing-ops/campaigns/${entry.source_campaign_id}`}
                  className="text-blue-600 dark:text-blue-400 hover:underline"
                >
                  parent campaign
                </Link>
              )}
            </div>
            <div className="mt-1 text-xs text-gray-500 dark:text-gray-400">
              Queued {relativeTime(entry.created_at)}
              {entry.queued_by && (
                <span className="break-all"> by {staffDisplayName(staffUsers, entry.queued_by) ?? entry.queued_by.slice(0, 8)}</span>
              )}
              {entry.next_touch_at && (
                <span className={`block mt-0.5 ${new Date(entry.next_touch_at).getTime() <= Date.now() ? 'text-amber-600 dark:text-amber-400 font-semibold' : ''}`}>
                  {new Date(entry.next_touch_at).getTime() <= Date.now() ? '● due now' : `next touch: ${dueLabel(entry.next_touch_at)}`}
                </span>
              )}
            </div>
          </section>

          {/* Signals */}
          {(signals.length > 0 ||
            (entry.discovery_signals?.length ?? 0) > 0 ||
            (entry.discovery_provenance?.length ?? 0) > 0 ||
            entry.seed_confidence ||
            entry.business_seek_priority) && (
            <section>
              <SectionLabel>Signals</SectionLabel>
              {signals.length > 0 && (
                <div className="flex flex-wrap items-center gap-1">
                  <span className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${
                    crisis
                      ? 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300'
                      : 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'
                  }`}>
                    {signals.length}
                  </span>
                  {signals.map((code) => {
                    const family = code.split('_')[0];
                    return (
                      <span
                        key={code}
                        className={`inline-block rounded px-1 py-0.5 text-[9px] font-mono break-all ${SIGNAL_FAMILY_COLORS[family] ?? 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300'}`}
                        title={code}
                      >
                        {code}
                      </span>
                    );
                  })}
                </div>
              )}
              {(entry.discovery_signals?.length ?? 0) > 0 && (
                <div className="flex flex-wrap items-center gap-1 mt-1.5">
                  {entry.discovery_signals!.map((code) => (
                    <span
                      key={code}
                      className="inline-block rounded px-1 py-0.5 text-[9px] font-mono break-all bg-indigo-100 text-indigo-800 dark:bg-indigo-900/30 dark:text-indigo-300"
                      title={code}
                    >
                      {code}
                    </span>
                  ))}
                </div>
              )}
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                {entry.business_seek_priority && entry.business_seek_priority !== 'normal' && (
                  <span className={`inline-block rounded px-1.5 py-0.5 text-[9px] font-medium ${
                    entry.business_seek_priority === 'hold'
                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300'
                      : entry.business_seek_priority === 'high'
                        ? 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300'
                        : 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300'
                  }`} title="Business Seek priority from intelligence discovery">
                    {entry.business_seek_priority}
                  </span>
                )}
                {entry.seed_confidence && (
                  <span
                    className={`inline-block rounded px-1.5 py-0.5 text-[9px] font-medium ${
                      entry.seed_confidence.band === 'high'
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300'
                        : entry.seed_confidence.band === 'medium'
                          ? 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300'
                          : entry.seed_confidence.band === 'low'
                            ? 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300'
                            : 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300'
                    }`}
                    title={
                      `Seed confidence: ${entry.seed_confidence.band}\n` +
                      entry.seed_confidence.factors.map((f) => `${f.delta > 0 ? '+' : ''}${f.delta} ${f.label}`).join('\n')
                    }
                  >
                    seed {entry.seed_confidence.score}
                  </span>
                )}
                {(entry.discovery_provenance?.length ?? 0) > 0 && (
                  <span className="text-[10px] text-gray-500" title={entry.discovery_provenance!.map((p) => `${p.source} (${p.role})`).join(', ')}>
                    {entry.discovery_provenance!.length} source{entry.discovery_provenance!.length !== 1 ? 's' : ''}
                    {entry.intelligence_run_id && (
                      <> · <a href={`/api/admin/marketing-ops/intelligence-runs/${entry.intelligence_run_id}`} className="text-blue-500 hover:underline">run</a></>
                    )}
                  </span>
                )}
              </div>
            </section>
          )}

          {/* Bronze attribution / competitive weaknesses */}
          {((Array.isArray(bronzeAttribution) && bronzeAttribution.length > 0) ||
            (Array.isArray(weaknesses) && weaknesses.length > 0)) && (
            <section>
              <SectionLabel>Attribution</SectionLabel>
              <div className="flex flex-wrap items-center gap-1">
                {(bronzeAttribution ?? []).map((a: any) => (
                  <span
                    key={a.reason_key}
                    className="inline-block rounded px-1 py-0.5 text-[9px] font-mono break-all bg-amber-50 text-amber-800 border border-amber-300 dark:bg-amber-900/20 dark:text-amber-300 dark:border-amber-700"
                    title={a.basis ? `${a.reason_key} — ${a.basis}` : a.reason_key}
                  >
                    bronze:{a.reason_key}
                  </span>
                ))}
                {(weaknesses ?? []).map((w: any) => (
                  <span
                    key={w.weakness_key}
                    className="inline-block rounded px-1 py-0.5 text-[9px] font-mono break-all bg-rose-50 text-rose-800 border border-rose-300 dark:bg-rose-900/20 dark:text-rose-300 dark:border-rose-700"
                    title={w.basis ? `${w.weakness_key} — ${w.basis}` : w.weakness_key}
                  >
                    weakness:{w.weakness_key}
                  </span>
                ))}
              </div>
            </section>
          )}

          {/* Proving ground */}
          {(entry.proving_ground || entry.seed_id || entry.account_family) && (
            <section>
              <SectionLabel>Proving ground</SectionLabel>
              <div className="space-y-1.5">
                {entry.proving_ground && (
                  <div>
                    <Link
                      href={`/settings/admin/marketing-ops/proving-grounds/${entry.proving_ground.id}`}
                      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium bg-teal-100 text-teal-800 dark:bg-teal-900/30 dark:text-teal-300 hover:bg-teal-200 dark:hover:bg-teal-900/50"
                    >
                      <FlaskConical className="w-2.5 h-2.5" />
                      {entry.proving_ground.title ?? [entry.proving_ground.category, entry.proving_ground.city].filter(Boolean).join(' · ') ?? 'Proving ground'}
                    </Link>
                  </div>
                )}
                {entry.seed_id && entry.channel_sequence && entry.channel_sequence.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1" title="Channel ladder — current rung highlighted">
                    {entry.channel_sequence.map((rung, i) => (
                      <span
                        key={i}
                        className={`inline-block rounded px-1 py-0.5 text-[9px] font-medium ${
                          rung.status === 'dead'
                            ? 'bg-gray-100 text-gray-500 line-through dark:bg-neutral-700 dark:text-gray-500'
                            : i === (entry.current_channel_index ?? 0)
                              ? (CHANNEL_CHIP[rung.channel] ?? CHANNEL_CHIP.other) + ' ring-1 ring-current'
                              : 'bg-gray-100 text-gray-500 dark:bg-neutral-700 dark:text-gray-500'
                        }`}
                        title={`${rung.channel}${rung.contact ? ` · ${rung.contact}` : ''}${rung.status === 'dead' ? ' (dead)' : ''}`}
                      >
                        {rung.channel}
                      </span>
                    ))}
                  </div>
                )}
                <button
                  onClick={() => onSetFamily(entry)}
                  className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-medium ${
                    entry.account_family
                      ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-300'
                      : 'bg-transparent text-gray-500 border border-dashed border-gray-300 dark:border-neutral-600'
                  }`}
                  title="Account family — prospects sharing an owner share one operator and one thread"
                >
                  {entry.account_family ? `family: ${entry.account_family}` : '+ account family'}
                </button>
              </div>
            </section>
          )}

          {/* Any-business intel report request — resolve to the triad, then
              the optional "Seed this business" upsell (spec §4/§5). */}
          {entry.source_kind === 'intel_report_request' && (
            <IntelReportRequestSection entry={entry} onChanged={onChanged} />
          )}

          {/* Assignment + priority */}
          <section>
            <SectionLabel>Triage</SectionLabel>
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => onTogglePriority(entry)}
                disabled={!actionable || busy.togglingPriority}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs ${
                  entry.priority === 'high'
                    ? 'text-red-700 bg-red-50 dark:bg-red-900/20 dark:text-red-300'
                    : 'text-gray-500 hover:bg-gray-100 dark:hover:bg-neutral-700'
                } disabled:opacity-50`}
                title={entry.priority === 'high' ? 'High priority — click to lower' : 'Normal priority — click to raise'}
              >
                {busy.togglingPriority ? <Loader2 className="w-3 h-3 animate-spin" /> : <Flag className="w-3 h-3" />}
                {entry.priority} priority
              </button>
              <div className="flex items-center gap-1 text-xs">
                <span className="text-gray-500">Assigned:</span>
                <span className={assigneeLabel ? 'text-gray-700 dark:text-gray-300 break-all' : 'text-gray-500'}>
                  {assigneeLabel ?? 'Unassigned'}
                </span>
                {busy.assigning ? (
                  <Loader2 className="w-3 h-3 animate-spin text-gray-500" />
                ) : !actionable ? null : assigneeLabel ? (
                  <button
                    onClick={() => onUnassign(entry)}
                    className="text-gray-500 hover:text-gray-600 dark:hover:text-gray-200"
                    title="Unassign"
                  >
                    <UserX className="w-3 h-3" />
                  </button>
                ) : (
                  <button
                    onClick={() => onAssignToMe(entry)}
                    className="text-blue-600 dark:text-blue-400 hover:underline"
                    title="Assign to me"
                  >
                    <UserPlus className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* Note */}
          <section>
            <SectionLabel>Operator note</SectionLabel>
            <textarea
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              placeholder="Add a note for other operators…"
              rows={2}
              className="w-full px-2.5 py-1.5 text-xs border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-800 text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-violet-500"
            />
            {(noteDraft !== (entry.note ?? '')) && (
              <button
                onClick={() => onSaveNote(entry.id, noteDraft)}
                disabled={busy.savingNote}
                className="mt-1.5 inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-violet-600 rounded-lg hover:bg-violet-700 disabled:opacity-50"
              >
                {busy.savingNote && <Loader2 className="w-3 h-3 animate-spin" />}
                Save note
              </button>
            )}
          </section>
        </div>

        {/* Footer — open-related records on the left, the row's action set
            on the right. */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-gray-200 px-5 py-3 dark:border-neutral-700">
          <div className="flex flex-wrap items-center gap-1.5">
            {entry.processed_campaign_id && (
              <span className="inline-flex items-center gap-0.5">
                <Link
                  href={`/settings/admin/marketing-ops/campaigns/${entry.processed_campaign_id}`}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-900/30 border border-violet-200 dark:border-violet-700 rounded-lg hover:bg-violet-100 dark:hover:bg-violet-900/50"
                  title="Open the campaign created from this prospect"
                >
                  <ExternalLink className="w-3 h-3" />
                  Campaign
                </Link>
                <FavoriteStar
                  active={isFavorite('campaign', entry.processed_campaign_id)}
                  busy={favBusy('campaign', entry.processed_campaign_id)}
                  onToggle={() => toggleFavorite('campaign', entry.processed_campaign_id!)}
                  title={isFavorite('campaign', entry.processed_campaign_id) ? 'Remove campaign from favorites' : 'Favorite this campaign'}
                />
              </span>
            )}
            {entry.source_campaign_id && entry.source_campaign_id !== entry.processed_campaign_id && (entry.source_scope ?? 'business') === 'business' && (
              <span className="inline-flex items-center gap-0.5">
                <Link
                  href={`/settings/admin/marketing-ops/campaigns/${entry.source_campaign_id}`}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-gray-600 dark:text-gray-300 bg-white dark:bg-neutral-800 border border-gray-300 dark:border-neutral-600 rounded-lg hover:bg-gray-50 dark:hover:bg-neutral-700"
                  title="Open the campaign that sourced this prospect"
                >
                  <ExternalLink className="w-3 h-3" />
                  Parent
                </Link>
                <FavoriteStar
                  active={isFavorite('campaign', entry.source_campaign_id)}
                  busy={favBusy('campaign', entry.source_campaign_id)}
                  onToggle={() => toggleFavorite('campaign', entry.source_campaign_id!)}
                  title={isFavorite('campaign', entry.source_campaign_id) ? 'Remove parent campaign from favorites' : 'Favorite parent campaign'}
                />
              </span>
            )}
            {entry.seed_id && (
              <span className="inline-flex items-center gap-0.5">
                <Link
                  href={`/settings/admin/directory/presence-seeds/${entry.seed_id}`}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-gray-600 dark:text-gray-300 bg-white dark:bg-neutral-800 border border-gray-300 dark:border-neutral-600 rounded-lg hover:bg-gray-50 dark:hover:bg-neutral-700"
                  title="Open this prospect's seed page"
                >
                  <ExternalLink className="w-3 h-3" />
                  Seed
                </Link>
                <FavoriteStar
                  active={isFavorite('seed', entry.seed_id)}
                  busy={favBusy('seed', entry.seed_id)}
                  onToggle={() => toggleFavorite('seed', entry.seed_id!)}
                  title={isFavorite('seed', entry.seed_id) ? 'Remove seed from favorites' : 'Favorite this seed'}
                />
              </span>
            )}
            {entry.seed_campaign_id &&
              entry.seed_campaign_id !== entry.processed_campaign_id &&
              entry.seed_campaign_id !== entry.source_campaign_id && (
              <Link
                href={`/settings/admin/marketing-ops/campaigns/${entry.seed_campaign_id}`}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-gray-600 dark:text-gray-300 bg-white dark:bg-neutral-800 border border-gray-300 dark:border-neutral-600 rounded-lg hover:bg-gray-50 dark:hover:bg-neutral-700"
                title="Open the campaign this seed belongs to"
              >
                <ExternalLink className="w-3 h-3" />
                Seed campaign
              </Link>
            )}
            {entry.proving_ground && (
              <Link
                href={`/settings/admin/marketing-ops/proving-grounds/${entry.proving_ground.id}`}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-gray-600 dark:text-gray-300 bg-white dark:bg-neutral-800 border border-gray-300 dark:border-neutral-600 rounded-lg hover:bg-gray-50 dark:hover:bg-neutral-700"
                title="Open the proving-ground cockpit"
              >
                <FlaskConical className="w-3 h-3" />
                PG
              </Link>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-end gap-1.5">
          {seedLoggable && (
            <button
              onClick={() => onOpenLog(entry)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-900/30 border border-teal-200 dark:border-teal-700 rounded-lg hover:bg-teal-100 dark:hover:bg-teal-900/50"
              title="Log an outreach outcome — the cadence advances the ladder and schedules the next touch"
            >
              <Phone className="w-3 h-3" />
              Log
            </button>
          )}
          <button
            onClick={() => onOpenLog(entry, 'inbound')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-900/30 border border-blue-200 dark:border-blue-700 rounded-lg hover:bg-blue-100 dark:hover:bg-blue-900/50"
            title="Log an inbound reply (email, phone, SMS, form)"
          >
            Inbound
          </button>
          {entry.status === 'intake' && (
            <>
              <button
                onClick={() => onGraduate(entry.id, 'queued')}
                disabled={busy.verifying}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-violet-600 rounded-lg hover:bg-violet-700 disabled:opacity-50"
                title="Accept — graduate this intake record into the prospect queue"
              >
                {busy.verifying ? <Loader2 className="w-3 h-3 animate-spin" /> : <Plus className="w-3 h-3" />}
                Accept
              </button>
              <button
                onClick={() => onGraduate(entry.id, 'verify_then_outreach')}
                disabled={busy.verifying}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-700 rounded-lg hover:bg-amber-100 dark:hover:bg-amber-900/50 disabled:opacity-50"
                title="Verify — graduate into the phone-verification gate"
              >
                {busy.verifying ? <Loader2 className="w-3 h-3 animate-spin" /> : <Phone className="w-3 h-3" />}
                Verify
              </button>
              {dismissControl}
            </>
          )}
          {entry.status === 'queued' && (
            <>
              <button
                onClick={() => onCreateCampaign(entry.id)}
                disabled={busy.creating || !verificationClearsCampaign(entry.verification?.outcome)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-violet-600 rounded-lg hover:bg-violet-700 disabled:opacity-50"
                title={!verificationClearsCampaign(entry.verification?.outcome)
                  ? 'Blocked — this prospect failed verification (closed/unreachable). Re-verify as operational first.'
                  : `Create a ${entry.source_scope ?? 'business'}-scope campaign from this prospect`}
              >
                {busy.creating ? <Loader2 className="w-3 h-3 animate-spin" /> : <Plus className="w-3 h-3" />}
                Create
              </button>
              <button
                onClick={() => onRequestVerification(entry.id)}
                disabled={busy.verifying}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-700 rounded-lg hover:bg-amber-100 dark:hover:bg-amber-900/50 disabled:opacity-50"
                title="Gate outreach on a phone call to confirm operational status"
              >
                {busy.verifying ? <Loader2 className="w-3 h-3 animate-spin" /> : <Phone className="w-3 h-3" />}
                Verify
              </button>
              {dismissControl}
            </>
          )}
          {entry.status === 'verify_then_outreach' && (
            <>
              <button
                onClick={() => onOpenResolve(entry)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-amber-600 rounded-lg hover:bg-amber-700"
                title="Resolve verification — record call outcome and verified NAP"
              >
                <Phone className="w-3 h-3" />
                Resolve
              </button>
              {dismissControl}
            </>
          )}
          {(entry.status === 'in_thread' || entry.status === 'hold' || entry.status === 'dismissed') && (
            <span className="text-xs text-gray-500">
              {entry.status === 'in_thread'
                ? 'in thread'
                : entry.status === 'hold'
                  ? `hold${entry.next_touch_at ? ` · ${dueLabel(entry.next_touch_at) ?? ''}` : ''}`
                  : entry.dismissed_reason
                    ? entry.dismissed_reason.replace(/_/g, ' ')
                    : 'dismissed'}
            </span>
          )}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * IntelReportRequestSection — per-row panel for source_kind='intel_report_request'
 * rows (ANY_BUSINESS_INTEL_REPORT_SPEC §4). The operator flow:
 *   resolve → campaign + prospect + readiness (chapters, audit freshness)
 *   seed    → "Seed this business" (§5) on seedless subjects
 * Self-contained: calls the marketing-ops report routes directly and asks the
 * parent to refresh via onChanged.
 */
function IntelReportRequestSection({
  entry,
  onChanged,
}: {
  entry: ProspectQueueEntry;
  onChanged?: () => void;
}) {
  const [working, setWorking] = useState<'resolve' | 'seed' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resolved, setResolved] = useState<{
    campaignId: string;
    prospectId: string;
    seedId?: string | null;
    availableChapters: string[];
    latestAuditAt: string | null;
    reportReady: boolean;
  } | null>(null);
  const [seeded, setSeeded] = useState<{ seedId: string; slug?: string } | null>(null);

  const campaignId = resolved?.campaignId ?? entry.processed_campaign_id ?? null;
  const seedId = seeded?.seedId ?? resolved?.seedId ?? entry.seed_id ?? null;
  const tenantId = (entry.business_snapshot as any)?.tenant_id as string | undefined;

  const runResolve = async () => {
    setWorking('resolve');
    setError(null);
    try {
      const result = await marketingOpsService.resolveReportRequest(entry.id);
      setResolved(result);
      onChanged?.();
    } catch (e: any) {
      setError(e?.message ?? 'Resolve failed');
    } finally {
      setWorking(null);
    }
  };

  const runSeed = async () => {
    if (!campaignId) return;
    setWorking('seed');
    setError(null);
    try {
      const result = await marketingOpsService.seedReportSubject({
        campaignId,
        queueEntryId: entry.id,
      });
      setSeeded({ seedId: result.seedId, slug: result.slug });
      onChanged?.();
    } catch (e: any) {
      setError(e?.message ?? 'Seed failed');
    } finally {
      setWorking(null);
    }
  };

  return (
    <section>
      <SectionLabel>Intel report request</SectionLabel>
      <div className="space-y-1.5">
        <p className="text-xs text-gray-600 dark:text-gray-400">
          {tenantId ? 'A tenant asked' : 'Someone asked'} for this business&apos;s
          free intel report — resolve it to a campaign, run the audit, then
          serve the report link.
        </p>

        {resolved && (
          <p className="text-xs text-gray-600 dark:text-gray-400">
            {resolved.reportReady
              ? `Report-ready — ${resolved.availableChapters.length} chapter${resolved.availableChapters.length === 1 ? '' : 's'} buildable`
              : 'No reportable audit yet — run business_analysis on the campaign'}
            {resolved.latestAuditAt ? ` · audit ${relativeTime(resolved.latestAuditAt)}` : ''}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-1.5">
          {!resolved && entry.status !== 'campaign_created' && (
            <button
              onClick={runResolve}
              disabled={working !== null}
              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-50"
              title="Resolve to campaign + prospect — reuse-first, then readiness"
            >
              {working === 'resolve' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Radar className="w-3 h-3" />}
              Resolve request
            </button>
          )}

          {campaignId && (
            <Link
              href={`/settings/admin/marketing-ops/campaigns/${campaignId}`}
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300 hover:bg-blue-200 dark:hover:bg-blue-900/50"
            >
              <ExternalLink className="w-2.5 h-2.5" />
              Campaign
            </Link>
          )}

          {seedId ? (
            <>
              <Link
                href={`/settings/admin/directory/presence-seeds/${seedId}`}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium bg-teal-100 text-teal-800 dark:bg-teal-900/30 dark:text-teal-300 hover:bg-teal-200 dark:hover:bg-teal-900/50"
              >
                <ExternalLink className="w-2.5 h-2.5" />
                Seed
              </Link>
              {/* The claim-funnel report the owner sees — previewable
                  straight from the resolved row. */}
              <a
                href={`/seed-report/${seedId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium bg-sky-100 text-sky-800 dark:bg-sky-900/30 dark:text-sky-300 hover:bg-sky-200 dark:hover:bg-sky-900/50"
              >
                <ExternalLink className="w-2.5 h-2.5" />
                Report
              </a>
            </>
          ) : campaignId && (
            <button
              onClick={runSeed}
              disabled={working !== null}
              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-teal-700 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 disabled:opacity-50 dark:bg-teal-900/20 dark:text-teal-300 dark:border-teal-700 dark:hover:bg-teal-900/40"
              title="Seed this business — mints a directory listing from the resolved campaign and links it into the family"
            >
              {working === 'seed' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sprout className="w-3 h-3" />}
              Seed this business
            </button>
          )}
        </div>

        {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
      </div>
    </section>
  );
}
