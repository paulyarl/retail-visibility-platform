'use client';

/**
 * Shared prospect communication timeline rendering — used by the
 * communications page and the GTM prospect dashboard timeline drawer.
 * Extracted from ProspectCommunicationsClient so both surfaces render the
 * same event rows (incl. inbound touches, claim lifecycle and analytics
 * events from the extended timeline contract).
 */

import {
  Phone, Mail, MessageSquare, MessageCircle, MapPin, Globe, Share2,
  Calendar, CheckCircle2, ChevronDown, ChevronRight, Clock, PlayCircle,
} from 'lucide-react';
import type { ProspectCommunicationEvent } from '@/services/MarketingOpsService';

// ─── Labels ──────────────────────────────────────────────────────────────

export const CHANNEL_LABELS: Record<string, string> = {
  phone: 'Phone',
  email: 'Email',
  sms: 'SMS',
  mail: 'Mail',
  form: 'Form',
  referral: 'Referral',
  in_person: 'In person',
  website: 'Website',
  social: 'Social Media DM',
  whatsapp: 'WhatsApp',
  messenger: 'Messenger',
  social_dm: 'Social Media DM',
  claim: 'Claim',
  analytics: 'Engagement',
  other: 'Other',
};

export const CHANNEL_CHIP: Record<string, string> = {
  phone: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300',
  email: 'bg-sky-100 text-sky-800 dark:bg-sky-900/30 dark:text-sky-300',
  sms: 'bg-violet-100 text-violet-800 dark:bg-violet-900/30 dark:text-violet-300',
  mail: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300',
  form: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-900/30 dark:text-cyan-300',
  referral: 'bg-pink-100 text-pink-800 dark:bg-pink-900/30 dark:text-pink-300',
  in_person: 'bg-teal-100 text-teal-800 dark:bg-teal-900/30 dark:text-teal-300',
  website: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300',
  social: 'bg-fuchsia-100 text-fuchsia-800 dark:bg-fuchsia-900/30 dark:text-fuchsia-300',
  whatsapp: 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300',
  messenger: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/30 dark:text-indigo-300',
  social_dm: 'bg-fuchsia-100 text-fuchsia-800 dark:bg-fuchsia-900/30 dark:text-fuchsia-300',
  claim: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300',
  analytics: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  other: 'bg-gray-100 text-gray-700 dark:bg-neutral-700 dark:text-gray-300',
};

export function channelIcon(channel: string) {
  switch (channel) {
    case 'phone': return <Phone className="h-3.5 w-3.5" />;
    case 'email': return <Mail className="h-3.5 w-3.5" />;
    case 'sms': return <MessageSquare className="h-3.5 w-3.5" />;
    case 'mail': return <Mail className="h-3.5 w-3.5" />;
    case 'in_person': return <MapPin className="h-3.5 w-3.5" />;
    case 'website': return <Globe className="h-3.5 w-3.5" />;
    case 'social': return <Share2 className="h-3.5 w-3.5" />;
    case 'social_dm': return <Share2 className="h-3.5 w-3.5" />;
    case 'whatsapp': return <MessageCircle className="h-3.5 w-3.5" />;
    case 'messenger': return <MessageCircle className="h-3.5 w-3.5" />;
    default: return <MessageSquare className="h-3.5 w-3.5" />;
  }
}

export function formatDateTime(s: string | null | undefined): string {
  if (!s) return '—';
  try {
    return new Date(s).toLocaleString(undefined, {
      year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
    });
  } catch {
    return s;
  }
}

export function formatDate(s: string | null | undefined): string {
  if (!s) return '—';
  try {
    return new Date(s).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  } catch {
    return s;
  }
}

/** mm:ss for a recording duration in seconds. */
export function formatDuration(seconds: number | null | undefined): string | null {
  if (seconds == null || Number.isNaN(seconds)) return null;
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

const SOURCE_LABELS: Record<string, string> = {
  campaign_outreach: 'Campaign outreach',
  seed_touch: 'Seed touch (pre-campaign)',
  inbound_touch: 'Inbound reply',
  claim_request: 'Claim event',
  analytics: 'Engagement',
  system: 'System',
};

const FRAGMENT_KIND_LABELS: Record<string, string> = {
  opener: 'Opener',
  pitch: 'Pitch',
  pitch_part: 'Pitch part',
  call_script_stage: 'Call script',
  manual_script: 'Manual play',
  anchor: 'Anchor',
  problem_pair: 'Problem pair',
  benefit: 'Benefit',
  hook: 'Hook',
  announce_draft: 'Announce draft',
  cascade_step: 'Cascade step',
  link: 'Link',
  qr_artifact: 'QR artifact',
};

export function EventRow({
  event,
  expanded,
  onToggle,
}: {
  event: ProspectCommunicationEvent;
  expanded: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="rounded-lg border border-gray-100 dark:border-neutral-700">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-gray-50 dark:hover:bg-neutral-700/50"
      >
        <div className="flex items-center gap-2 min-w-0">
          {expanded ? (
            <ChevronDown className="h-3.5 w-3.5 text-gray-500 flex-shrink-0" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 text-gray-500 flex-shrink-0" />
          )}
          <span className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium flex-shrink-0 ${CHANNEL_CHIP[event.channel] ?? CHANNEL_CHIP.other}`}>
            {channelIcon(event.channel)}
            {CHANNEL_LABELS[event.channel] ?? event.channel}
          </span>
          <span className="text-xs text-gray-500 dark:text-gray-500 flex-shrink-0">
            {formatDateTime(event.occurred_at)}
          </span>
          <span className="truncate text-xs text-gray-700 dark:text-gray-300">
            {event.outcome_label}
          </span>
          {event.direction === 'inbound' && (
            <span className="rounded bg-blue-50 px-1 py-0.5 text-[9px] font-medium uppercase tracking-wide text-blue-700 dark:bg-blue-900/30 dark:text-blue-300 flex-shrink-0">
              Inbound
            </span>
          )}
          {event.system_generated && (
            <span className="rounded bg-gray-100 px-1 py-0.5 text-[9px] font-medium uppercase tracking-wide text-gray-500 dark:bg-neutral-700 dark:text-gray-500 flex-shrink-0">
              System
            </span>
          )}
          {event.draft && (
            <span className="rounded bg-violet-100 px-1 py-0.5 text-[9px] font-medium uppercase tracking-wide text-violet-700 dark:bg-violet-900/30 dark:text-violet-300 flex-shrink-0">
              Draft
            </span>
          )}
          {event.source === 'seed_touch' && (
            <span className="rounded bg-cyan-50 px-1 py-0.5 text-[9px] font-medium uppercase tracking-wide text-cyan-700 dark:bg-cyan-900/30 dark:text-cyan-300 flex-shrink-0">
              Pre-campaign
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          {event.recording_url && (
            <span className="inline-flex items-center gap-0.5 text-[10px] text-violet-600 dark:text-violet-400">
              <PlayCircle className="h-3.5 w-3.5" />
              {formatDuration(event.recording_duration_seconds)}
            </span>
          )}
          {event.follow_up_date && !event.follow_up_completed_at && (
            <span className="inline-flex items-center gap-0.5 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-700 dark:bg-amber-900/30 dark:text-amber-300">
              <Calendar className="h-2.5 w-2.5" /> FU {formatDate(event.follow_up_date)}
            </span>
          )}
          {event.follow_up_completed_at && <CheckCircle2 className="h-3.5 w-3.5 text-green-500" />}
        </div>
      </button>

      {expanded && (
        <div className="border-t border-gray-100 dark:border-neutral-700 px-3 py-3 text-xs space-y-2">
          <div className="grid grid-cols-2 gap-2 text-gray-600 dark:text-gray-500">
            <div>
              <span className="text-gray-500">Method:</span> {CHANNEL_LABELS[event.channel] ?? event.channel}
              {event.raw_channel !== event.channel && (
                <span className="text-gray-500"> ({event.raw_channel})</span>
              )}
            </div>
            <div><span className="text-gray-500">Outcome:</span> {event.outcome_label}</div>
            <div><span className="text-gray-500">Logged by:</span> {event.contacted_by ?? '—'}</div>
            <div>
              <span className="text-gray-500">Source:</span>{' '}
              {SOURCE_LABELS[event.source] ?? event.source}
              {event.direction === 'inbound' && ' · inbound'}
            </div>
            {event.campaign_title && (
              <div className="col-span-2">
                <span className="text-gray-500">Campaign:</span> {event.campaign_title}
                {event.stage_at_time && <span className="text-gray-500"> · stage {event.stage_at_time}</span>}
              </div>
            )}
            {event.delivery_status && (
              <div><span className="text-gray-500">Delivery:</span> {event.delivery_status}</div>
            )}
          </div>

          {event.notes && (
            <div>
              <div className="mb-0.5 font-medium text-gray-500 dark:text-gray-500">Notes:</div>
              <p className="whitespace-pre-wrap text-gray-700 dark:text-gray-300">{event.notes}</p>
            </div>
          )}

          {event.message && (
            <div>
              <div className="mb-1 font-medium text-gray-500 dark:text-gray-500">Message sent:</div>
              {event.subject && <div className="text-gray-700 dark:text-gray-300">Subject: {event.subject}</div>}
              <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap rounded bg-gray-50 p-2 text-gray-700 dark:bg-neutral-900 dark:text-gray-300">
                {event.message}
              </pre>
            </div>
          )}

          {event.composition_refs && event.composition_refs.length > 0 && (
            <div>
              <div className="mb-0.5 font-medium text-gray-500 dark:text-gray-500">Built from:</div>
              <p className="text-xs text-gray-600 dark:text-gray-400">
                {event.composition_refs.map((r) => FRAGMENT_KIND_LABELS[r.kind] ?? r.kind).join(' · ')}
              </p>
            </div>
          )}

          {event.call_details && Object.keys(event.call_details).length > 0 && (
            <div>
              <div className="mb-1 font-medium text-gray-500 dark:text-gray-500">Call details:</div>
              <div className="flex flex-wrap gap-2 text-gray-600 dark:text-gray-500">
                {event.call_details.call_result && <span>Result: {event.call_details.call_result}</span>}
                {event.call_details.contact_result && <span>Result: {event.call_details.contact_result}</span>}
                {event.call_details.owner_name_confirmed && <span>Owner: {event.call_details.owner_name_confirmed}</span>}
                {event.call_details.team_signal_confirmed && <span>Team: {event.call_details.team_signal_confirmed}</span>}
                {event.call_details.preferred_channel_confirmed && (
                  <span>Preferred: {event.call_details.preferred_channel_confirmed}</span>
                )}
                {event.call_details.email_obtained && <span>Email obtained</span>}
              </div>
            </div>
          )}

          {event.recording_url ? (
            <a
              href={event.recording_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-violet-600 dark:text-violet-400 hover:underline"
            >
              <PlayCircle className="h-3.5 w-3.5" /> Play call recording
              {formatDuration(event.recording_duration_seconds) && (
                <span className="text-gray-500">({formatDuration(event.recording_duration_seconds)})</span>
              )}
            </a>
          ) : (
            event.channel === 'phone' && (
              <p className="text-[11px] text-gray-500">No recording attached.</p>
            )
          )}

          {event.verification_results && event.verification_results.length > 0 && (
            <div>
              <div className="mb-1 font-medium text-gray-500 dark:text-gray-500">Verification results:</div>
              <ul className="list-disc pl-4 text-gray-600 dark:text-gray-500">
                {event.verification_results.map((v, i) => (
                  <li key={i}>
                    {v.field ?? v.fact ?? 'field'}: {v.result ?? v.status ?? JSON.stringify(v)}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="text-[10px] text-gray-500">
            <Clock className="mr-1 inline h-2.5 w-2.5" />
            {formatDateTime(event.occurred_at)}
          </div>
        </div>
      )}
    </div>
  );
}
