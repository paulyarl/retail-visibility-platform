'use client';

import { useState } from 'react';
import { X, PhoneCall, Loader2 } from 'lucide-react';
import { marketingOpsService, type LogInboundTouchInput } from '@/services/MarketingOpsService';
import directoryPresenceAdminService, { type CascadePainCandidate } from '@/services/DirectoryPresenceAdminService';
import ProspectChannelTargets from './ProspectChannelTargets';
import { resolveProspectChannels, type ProspectChannelSource } from '@/lib/prospect-channels';

/**
 * ProspectTouchLogModal — the canonical pre-campaign touch log
 * (logProspectTouch / ProvingGroundCadenceService.logTouch). One modal shared
 * by the queue worklist, the prospect communications page, and the PG
 * cockpit communications panel.
 *
 * Shows the prospect's known channels up front — the resolved phone (call +
 * text links), email, website, and socials from the queue snapshot (verified
 * NAP first, then the discovery scan's raw evidence) plus the channel ladder
 * when the cadence built one — so the operator can dial/copy without
 * leaving the modal.
 */

/** Channel union accepted by the canonical seed-touch log (logProspectTouch). */
type TouchChannel = 'call' | 'email' | 'sms' | 'whatsapp' | 'messenger' | 'mail' | 'form' | 'referral' | 'visit' | 'social_dm' | 'other';

const TOUCH_CHANNEL_LABELS: Record<string, string> = {
  call: 'call',
  email: 'email',
  sms: 'sms',
  whatsapp: 'WhatsApp',
  messenger: 'Messenger',
  mail: 'mail',
  form: 'form',
  referral: 'referral',
  visit: 'visit (walk-in)',
  social_dm: 'Social Media DM',
  other: 'other',
};

function touchChannelLabel(channel: string): string {
  return TOUCH_CHANNEL_LABELS[channel] ?? channel.replace(/_/g, ' ');
}

const RUNG_CHIP: Record<string, string> = {
  call: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300',
  email: 'bg-sky-100 text-sky-800 dark:bg-sky-900/30 dark:text-sky-300',
  sms: 'bg-violet-100 text-violet-800 dark:bg-violet-900/30 dark:text-violet-300',
  whatsapp: 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300',
  messenger: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/30 dark:text-indigo-300',
  mail: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300',
  form: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-900/30 dark:text-cyan-300',
  referral: 'bg-pink-100 text-pink-800 dark:bg-pink-900/30 dark:text-pink-300',
  social_dm: 'bg-fuchsia-100 text-fuchsia-800 dark:bg-fuchsia-900/30 dark:text-fuchsia-300',
  other: 'bg-gray-100 text-gray-700 dark:bg-neutral-700 dark:text-gray-300',
};

export interface ProspectTouchEntry extends ProspectChannelSource {
  /** Queue entry id — the log-touch endpoint key. */
  id: string;
  business_name?: string | null;
  title?: string | null;
  /** Linked seed (when the queue entry has one) — enables the C2 marker in
   *  queue-entry mode. */
  seed_id?: string | null;
}

interface ProspectTouchLogModalProps {
  entry: ProspectTouchEntry;
  onClose: () => void;
  onLogged: () => void | Promise<void>;
  /** Seed-scoped mode: log against the seed touch ledger instead of the
   *  queue entry. Used by the announce queue for campaign-less seeds. */
  seedId?: string;
  /** Anchor provenance (spec §5 row 9) — delegates the submit to
   *  recordContactWithAnchor (dual-write with anchor_snapshot) instead of
   *  the plain touch write. Requires seedId. */
  anchorId?: string;
  /** Initial direction for the outbound/inbound toggle (default 'outbound'). */
  initialDirection?: 'outbound' | 'inbound';
  /** Act-1 desk pre-check candidates (the cascade page supplies them from
   *  summary.act1.painCandidates). When present and Pain ≠ Not asked, a
   *  selector names the fact the result applies to — persisted as
   *  verification_results field/value so a disputed fact is identifiable. */
  painCandidates?: CascadePainCandidate[];
}

const INBOUND_CHANNEL_OPTIONS: { value: LogInboundTouchInput['channel']; label: string }[] = [
  { value: 'phone', label: 'Phone' },
  { value: 'email', label: 'Email' },
  { value: 'sms', label: 'SMS' },
  { value: 'form', label: 'Form' },
  { value: 'website', label: 'Website' },
  { value: 'social', label: 'Social' },
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'messenger', label: 'Messenger' },
  { value: 'other', label: 'Other' },
];

const INBOUND_OUTCOME_OPTIONS: { value: LogInboundTouchInput['outcome']; label: string }[] = [
  { value: 'interested', label: 'Interested' },
  { value: 'not_interested', label: 'Not interested' },
  { value: 'question', label: 'Question' },
  { value: 'callback_requested', label: 'Callback requested' },
  { value: 'opt_out', label: 'Opt out' },
  { value: 'spam', label: 'Spam' },
  { value: 'other', label: 'Other' },
];

export default function ProspectTouchLogModal({ entry, onClose, onLogged, seedId, anchorId, initialDirection, painCandidates }: ProspectTouchLogModalProps) {
  const [direction, setDirection] = useState<'outbound' | 'inbound'>(
    seedId ? 'outbound' : (initialDirection ?? 'outbound'),
  );
  const [inboundChannel, setInboundChannel] = useState<LogInboundTouchInput['channel']>('email');
  const [inboundOutcome, setInboundOutcome] = useState<LogInboundTouchInput['outcome']>('interested');
  const [inboundOccurredAt, setInboundOccurredAt] = useState('');
  const [inboundContactName, setInboundContactName] = useState('');
  const [inboundContactEmail, setInboundContactEmail] = useState('');
  const [inboundContactPhone, setInboundContactPhone] = useState('');
  const [inboundMessage, setInboundMessage] = useState('');
  const ladder = entry.channel_sequence ?? [];
  const [channel, setChannel] = useState<TouchChannel>(
    () => ladder[entry.current_channel_index ?? 0]?.channel ?? 'call',
  );
  const [outcome, setOutcome] = useState('');
  const [notes, setNotes] = useState('');
  const [painOutcome, setPainOutcome] = useState<'not_asked' | 'confirmed' | 'disputed'>('not_asked');
  // '' = nothing picked yet, 'other' = a fact not in the pre-check list.
  const [painFact, setPainFact] = useState('');
  const [followUpPermission, setFollowUpPermission] = useState<'not_asked' | 'yes' | 'no'>('not_asked');
  const [announceDelivered, setAnnounceDelivered] = useState(false);
  const [recordingUrl, setRecordingUrl] = useState('');
  const [recordingDuration, setRecordingDuration] = useState('');
  // TOUCH LADDER §7.5 recon intel — shared across queue + seed modes so the
  // seed page can drop its bespoke inline form (spec §5 row 1).
  const [reconRole, setReconRole] = useState('');
  const [reconGatekeeperName, setReconGatekeeperName] = useState('');
  const [reconOwnerTiming, setReconOwnerTiming] = useState('');
  const [reconContactHint, setReconContactHint] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const channels = resolveProspectChannels(entry);
  const name = entry.business_name || entry.title || 'Prospect';
  const announceSeedId = seedId ?? entry.seed_id ?? null;
  const canMarkAnnounced = !!announceSeedId;

  const handleSubmit = async () => {
    setBusy(true);
    setError(null);
    try {
      if (direction === 'inbound' && !seedId) {
        await marketingOpsService.logInboundTouch(entry.id, {
          channel: inboundChannel,
          outcome: inboundOutcome,
          occurred_at: inboundOccurredAt ? new Date(inboundOccurredAt).toISOString() : undefined,
          contact_name: inboundContactName.trim() || null,
          contact_email: inboundContactEmail.trim() || null,
          contact_phone: inboundContactPhone.trim() || null,
          message: inboundMessage.trim() || null,
        });
        await onLogged();
        return;
      }
      const verificationResults: Array<Record<string, any>> = [];
      // Fact identity for the C3 result — the desk-picked candidate, or the
      // confirm-page convention ('desk_fact') when disputed without a pick.
      const selectedCandidate =
        painFact && painFact !== 'other' ? painCandidates?.[Number(painFact)] ?? null : null;
      const factFields = selectedCandidate
        ? {
            field:
              selectedCandidate.source === 'detected_signal'
                ? selectedCandidate.label
                : 'desk_fact',
            value: selectedCandidate.label,
          }
        : {};
      if (painOutcome === 'confirmed') verificationResults.push({ type: 'pain_confirmed', ...factFields });
      if (painOutcome === 'disputed') {
        verificationResults.push({
          type: 'fact_disputed',
          ...(selectedCandidate ? factFields : { field: 'desk_fact' }),
        });
      }
      if (followUpPermission === 'yes') verificationResults.push({ type: 'follow_up_requested' });
      if (followUpPermission === 'no') {
        verificationResults.push({ type: 'other', field: 'follow_up_permission', value: 'no' });
      }

      const recon =
        reconRole || reconGatekeeperName.trim() || reconOwnerTiming.trim() || reconContactHint.trim()
          ? {
              contact_reached_role: (reconRole || null) as any,
              gatekeeper_name: reconGatekeeperName.trim() || null,
              owner_presence_timing: reconOwnerTiming.trim() || null,
              owner_contact_hint: reconContactHint.trim() || null,
            }
          : undefined;

      if (anchorId && seedId) {
        // Anchor provenance — delegate to recordContactWithAnchor (dual-write:
        // mkt_outreach_log.anchor_snapshot + seed-touch mirror). No new write
        // path is invented (spec §5 row 9).
        const anchorChannel =
          channel === 'call' ? 'phone'
            : channel === 'visit' ? 'in_person'
              : channel === 'form' ? 'website'
                : channel === 'referral' ? 'other'
                  : channel;
        const callResult =
          outcome === 'no_answer' ? 'no_answer'
            : outcome === 'voicemail' ? 'voicemail'
              : outcome === 'bad_number' ? 'wrong_number'
                : outcome === 'not_interested' ? 'refused'
                  : 'connected';
        const res = await directoryPresenceAdminService.recordAnchorContact(anchorId, {
          seedId,
          callResult,
          channel: anchorChannel,
          verificationResults: verificationResults as any,
          notes: notes || undefined,
        });
        if (!res) throw new Error('Failed to record contact');
        await onLogged();
        return;
      }

      if (seedId) {
        // Seed-scoped mode — campaign-less announce queue rows. The canonical
        // seed touch ledger is the anchor; the delivered marker is separate.
        await directoryPresenceAdminService.addOutreachTouch(seedId, {
          channel,
          outcome: (outcome || undefined) as any,
          notes: notes || undefined,
          verification_results: verificationResults.length > 0 ? verificationResults : undefined,
          recon,
        });
        if (announceDelivered && announceSeedId) {
          const announceChannel =
            channel === 'call' ? 'call' : channel === 'email' ? 'email' : 'other';
          await directoryPresenceAdminService.markAnnounceDelivered(announceSeedId, {
            channel: announceChannel,
            notes: notes || undefined,
            verification_results: verificationResults.length > 0 ? verificationResults : undefined,
          });
        }
      } else {
        await marketingOpsService.logProspectTouch(entry.id, {
          // Queue-mode dropdown never offers 'visit' (seed-scoped only).
          channel: channel as Exclude<TouchChannel, 'visit'>,
          outcome: (outcome || undefined) as any,
          notes: notes || undefined,
          recording_url: recordingUrl.trim() || undefined,
          recording_duration_seconds: recordingDuration.trim()
            ? Number(recordingDuration.trim())
            : undefined,
          verification_results: verificationResults.length > 0 ? verificationResults : undefined,
          recon,
        });
        if (announceDelivered && announceSeedId) {
          const announceChannel =
            channel === 'call' ? 'call' : channel === 'email' ? 'email' : 'other';
          await directoryPresenceAdminService.markAnnounceDelivered(announceSeedId, {
            channel: announceChannel,
            notes: notes || undefined,
            verification_results: verificationResults.length > 0 ? verificationResults : undefined,
          });
        }
      }
      await onLogged();
    } catch (err: any) {
      setError(err.message || 'Failed to log touch');
      setBusy(false);
    }
  };

  if (direction === 'inbound' && !seedId) {
    return (
      <div
        className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4"
        onClick={() => !busy && onClose()}
      >
        <div
          className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-6 max-w-md w-full max-h-[90vh] overflow-auto"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-start gap-3 mb-3">
            <PhoneCall className="w-5 h-5 text-blue-500 flex-shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Log inbound touch</h3>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 truncate">
                {name} · inbound reply
              </p>
            </div>
            <button onClick={onClose} disabled={busy} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="mb-3 inline-flex rounded-lg border border-gray-300 dark:border-neutral-600 overflow-hidden">
            <button
              type="button"
              onClick={() => setDirection('outbound')}
              className="px-2.5 py-1 text-xs font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-neutral-700"
            >
              Outbound touch
            </button>
            <button
              type="button"
              onClick={() => setDirection('inbound')}
              className="px-2.5 py-1 text-xs font-medium bg-blue-600 text-white"
            >
              Inbound reply
            </button>
          </div>

          {error && (
            <div className="mb-3 rounded-md bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 px-3 py-2 text-xs text-red-700 dark:text-red-400">
              {error}
            </div>
          )}

          <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Channel</label>
          <select
            value={inboundChannel}
            onChange={(e) => setInboundChannel(e.target.value as LogInboundTouchInput['channel'])}
            className="w-full mb-3 px-2 py-1.5 text-xs border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white"
          >
            {INBOUND_CHANNEL_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>

          <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Outcome</label>
          <select
            value={inboundOutcome}
            onChange={(e) => setInboundOutcome(e.target.value as LogInboundTouchInput['outcome'])}
            className="w-full mb-3 px-2 py-1.5 text-xs border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white"
          >
            {INBOUND_OUTCOME_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>

          <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
            Received at <span className="font-normal text-gray-400 dark:text-gray-500">— optional, defaults to now</span>
          </label>
          <input
            type="datetime-local"
            value={inboundOccurredAt}
            onChange={(e) => setInboundOccurredAt(e.target.value)}
            className="w-full mb-3 px-2 py-1.5 text-xs border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white"
          />

          <div className="grid grid-cols-2 gap-2 mb-3">
            <div>
              <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Contact name</label>
              <input
                type="text"
                value={inboundContactName}
                onChange={(e) => setInboundContactName(e.target.value)}
                placeholder="Owner name"
                className="w-full px-2 py-1.5 text-xs border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Contact phone</label>
              <input
                type="text"
                value={inboundContactPhone}
                onChange={(e) => setInboundContactPhone(e.target.value)}
                placeholder="Phone"
                className="w-full px-2 py-1.5 text-xs border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white"
              />
            </div>
          </div>

          <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Contact email</label>
          <input
            type="email"
            value={inboundContactEmail}
            onChange={(e) => setInboundContactEmail(e.target.value)}
            placeholder="owner@business.com"
            className="w-full mb-3 px-2 py-1.5 text-xs border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white"
          />

          <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Message</label>
          <textarea
            value={inboundMessage}
            onChange={(e) => setInboundMessage(e.target.value)}
            rows={3}
            placeholder="What did they say?"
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
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <PhoneCall className="w-3.5 h-3.5" />}
              Log inbound
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4"
      onClick={() => !busy && onClose()}
    >
      <div
        className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-6 max-w-md w-full max-h-[90vh] overflow-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3 mb-3">
          <PhoneCall className="w-5 h-5 text-teal-500 flex-shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Log touch</h3>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 truncate">
              {name} · pre-campaign
            </p>
          </div>
          <button onClick={onClose} disabled={busy} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200">
            <X className="w-4 h-4" />
          </button>
        </div>

        {!seedId && (
          <div className="mb-3 inline-flex rounded-lg border border-gray-300 dark:border-neutral-600 overflow-hidden">
            <button
              type="button"
              onClick={() => setDirection('outbound')}
              className="px-2.5 py-1 text-xs font-medium bg-teal-600 text-white"
            >
              Outbound touch
            </button>
            <button
              type="button"
              onClick={() => setDirection('inbound')}
              className="px-2.5 py-1 text-xs font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-neutral-700"
            >
              Inbound reply
            </button>
          </div>
        )}

        {error && (
          <div className="mb-3 rounded-md bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 px-3 py-2 text-xs text-red-700 dark:text-red-400">
            {error}
          </div>
        )}

        {/* Reachable contact channels — the same shared block as Log Contact
            and Outreach Prep. Clicking a row selects the touch channel. */}
        <div className="mb-3">
          <ProspectChannelTargets
            channels={channels}
            onSelect={(ch) =>
              setChannel(
                ch === 'phone'
                  ? 'call'
                  : ch === 'email'
                    ? 'email'
                    : ch === 'whatsapp'
                      ? 'whatsapp'
                      : ch === 'social'
                        ? 'social_dm'
                        : 'other',
              )
            }
            activeChannel={
              channel === 'call'
                ? 'phone'
                : channel === 'email'
                  ? 'email'
                  : channel === 'whatsapp'
                    ? 'whatsapp'
                    : channel === 'social_dm'
                      ? 'social'
                      : 'other'
            }
          />
        </div>

        {/* Channel ladder — the cadence's ordered rungs; current highlighted. */}
        {ladder.length > 0 && (
          <div className="mb-3 flex flex-wrap items-center gap-1" title="Channel ladder — current rung highlighted">
            {ladder.map((rung, i) => (
              <span
                key={i}
                className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-medium ${
                  rung.status === 'dead'
                    ? 'bg-gray-100 text-gray-400 line-through dark:bg-neutral-700 dark:text-gray-500'
                    : i === (entry.current_channel_index ?? 0)
                      ? (RUNG_CHIP[rung.channel] ?? RUNG_CHIP.other)
                      : 'bg-gray-100 text-gray-500 dark:bg-neutral-700 dark:text-gray-400'
                }`}
                title={`${touchChannelLabel(rung.channel)}${rung.contact ? ` · ${rung.contact}` : ''}${rung.status === 'dead' ? ' (dead)' : ''}`}
              >
                {touchChannelLabel(rung.channel)}
              </span>
            ))}
          </div>
        )}

        <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Channel</label>
        <select
          value={channel}
          onChange={(e) => setChannel(e.target.value as TouchChannel)}
          className="w-full mb-3 px-2 py-1.5 text-xs border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white"
        >
          {(seedId
            ? ['call', 'whatsapp', 'messenger', 'social_dm', 'email', 'sms', 'mail', 'form', 'referral', 'visit', 'other']
            : ['call', 'whatsapp', 'messenger', 'social_dm', 'email', 'sms', 'mail', 'form', 'referral', 'other']
          ).map((c) => (
            <option key={c} value={c}>{touchChannelLabel(c)}</option>
          ))}
        </select>

        <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Outcome</label>
        <select
          value={outcome}
          onChange={(e) => setOutcome(e.target.value)}
          className="w-full mb-1 px-2 py-1.5 text-xs border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white"
        >
          <option value="">— logged only (no signal) —</option>
          <optgroup label="Live contact">
            <option value="connected">connected (live reply → in thread)</option>
            <option value="claimed">claimed</option>
          </optgroup>
          <optgroup label="Retry / advance">
            <option value="no_answer">no answer (retry +1d, max 2)</option>
            <option value="voicemail">voicemail (next rung +3bd)</option>
            <option value="no_reply">no reply — email (next rung +5bd)</option>
            <option value="unread">unread — text/DM (abandon +2d)</option>
            <option value="read_no_reply">read, no reply (next rung +5d)</option>
            <option value="form_submitted">form submitted (+7d)</option>
            <option value="referral_asked">referral asked (+14d)</option>
          </optgroup>
          <optgroup label="Dead channel">
            <option value="bad_number">bad number / disconnected</option>
            <option value="bounce">bounce (email dead)</option>
          </optgroup>
          <optgroup label="Terminal">
            <option value="not_interested">not interested (dismiss)</option>
          </optgroup>
        </select>
        <p className="text-[10px] text-gray-400 dark:text-gray-500 mb-3">
          Dead channels don&apos;t consume a touch slot. Cap: 3 consuming touches / 30 days → hold 60d.
        </p>

        <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Call notes</label>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={3}
          placeholder="What happened…"
          className="w-full mb-4 px-2 py-1.5 text-xs border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white"
        />

        {/* Recon intel (§7.5/§13.2) — call touches only. Rides touch
            metadata.recon_* so the recon script's gap labels and the
            pre-campaign authority map fill before any worksheet exists. */}
        {channel === 'call' && (
          <div className="mb-4 space-y-2 rounded-md border border-gray-200 p-2 dark:border-neutral-700">
            <p className="text-[11px] font-semibold text-gray-700 dark:text-gray-300">Recon intel</p>
            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="mb-1 block text-[10px] font-medium text-gray-500 dark:text-gray-400">Who answered</span>
                <select
                  value={reconRole}
                  onChange={(e) => setReconRole(e.target.value)}
                  className="w-full px-2 py-1.5 text-xs border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white"
                >
                  <option value="">—</option>
                  <option value="owner">owner</option>
                  <option value="manager">manager</option>
                  <option value="staffer">staffer</option>
                  <option value="answering_service">answering service</option>
                  <option value="none">no one</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-medium text-gray-500 dark:text-gray-400">Gatekeeper name</span>
                <input
                  type="text"
                  value={reconGatekeeperName}
                  onChange={(e) => setReconGatekeeperName(e.target.value)}
                  placeholder="Name"
                  className="w-full px-2 py-1.5 text-xs border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-medium text-gray-500 dark:text-gray-400">Owner usually in</span>
                <input
                  type="text"
                  value={reconOwnerTiming}
                  onChange={(e) => setReconOwnerTiming(e.target.value)}
                  placeholder="e.g. weekday mornings"
                  className="w-full px-2 py-1.5 text-xs border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-medium text-gray-500 dark:text-gray-400">Owner contact hint</span>
                <input
                  type="text"
                  value={reconContactHint}
                  onChange={(e) => setReconContactHint(e.target.value)}
                  placeholder="e.g. ask for Sam"
                  className="w-full px-2 py-1.5 text-xs border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white"
                />
              </label>
            </div>
          </div>
        )}

        {/* Four-Act cascade — C3 pain + C4 permission. Structured so the
            act-1 gate and the funnel are measurable; not a pitch. */}
        <div className="mb-4 space-y-2 rounded-md border border-gray-200 p-2 dark:border-neutral-700">
          <p className="text-[11px] font-semibold text-gray-700 dark:text-gray-300">Cascade (act 1)</p>
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-[10px] font-medium text-gray-500 dark:text-gray-400">Pain (C3)</span>
              <select
                value={painOutcome}
                onChange={(e) => setPainOutcome(e.target.value as 'not_asked' | 'confirmed' | 'disputed')}
                className="w-full px-2 py-1.5 text-xs border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white"
              >
                <option value="not_asked">Not asked</option>
                <option value="confirmed">Confirmed</option>
                <option value="disputed">Disputed</option>
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-[10px] font-medium text-gray-500 dark:text-gray-400">Follow-up permission (C4)</span>
              <select
                value={followUpPermission}
                onChange={(e) => setFollowUpPermission(e.target.value as 'not_asked' | 'yes' | 'no')}
                className="w-full px-2 py-1.5 text-xs border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white"
              >
                <option value="not_asked">Not asked</option>
                <option value="yes">Granted</option>
                <option value="no">Declined</option>
              </select>
            </label>
          </div>
          {(painCandidates?.length ?? 0) > 0 && (
            <label className="block">
              <span className="mb-1 block text-[10px] font-medium text-gray-500 dark:text-gray-400">
                Which fact was asked (C3)
              </span>
              <select
                value={painFact}
                onChange={(e) => setPainFact(e.target.value)}
                disabled={painOutcome === 'not_asked'}
                title={painOutcome === 'not_asked' ? 'Set Pain (C3) to Confirmed or Disputed first' : undefined}
                className="w-full px-2 py-1.5 text-xs border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white disabled:opacity-50"
              >
                <option value="">— pick the desk-checked fact —</option>
                {(painCandidates ?? []).map((c, i) => (
                  <option key={i} value={String(i)}>
                    {c.label}
                  </option>
                ))}
                <option value="other">Other — not in the pre-check list</option>
              </select>
            </label>
          )}
          {canMarkAnnounced && (
            <label className="flex items-center gap-2 text-[11px] text-gray-600 dark:text-gray-400">
              <input
                type="checkbox"
                checked={announceDelivered}
                onChange={(e) => setAnnounceDelivered(e.target.checked)}
                className="rounded"
              />
              Announce delivered (C2)
            </label>
          )}
        </div>

        <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
          Recording <span className="font-normal text-gray-400 dark:text-gray-500">— optional link</span>
        </label>
        <div className="flex gap-2 mb-4">
          <input
            type="url"
            placeholder="https://… (recording URL)"
            value={recordingUrl}
            onChange={(e) => setRecordingUrl(e.target.value)}
            className="flex-1 min-w-0 px-2 py-1.5 text-xs border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white"
          />
          <input
            type="number"
            min={0}
            placeholder="sec"
            value={recordingDuration}
            onChange={(e) => setRecordingDuration(e.target.value)}
            className="w-20 px-2 py-1.5 text-xs border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white"
          />
        </div>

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
