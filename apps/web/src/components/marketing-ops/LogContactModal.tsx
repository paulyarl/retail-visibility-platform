'use client';

import { useState, useEffect } from 'react';
import { X, Sparkles, RefreshCw, Link2 } from 'lucide-react';
import ProspectChannelTargets from './ProspectChannelTargets';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/Tabs';
import type { Campaign, ContactChannel, ContactOutcome, FreshSnapshot, CallResult, CallDetails, ContactResult, OtherSubtype, OutreachIntelligenceResult } from '@/services/MarketingOpsService';
import { marketingOpsService } from '@/services/MarketingOpsService';

const CHANNEL_OPTIONS: { value: ContactChannel; label: string }[] = [
  { value: 'phone', label: 'Phone' },
  { value: 'email', label: 'Email' },
  { value: 'website', label: 'Website' },
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'messenger', label: 'Messenger' },
  { value: 'social_dm', label: 'Social Media DM' },
  { value: 'in_person', label: 'In Person' },
  { value: 'other', label: 'Other' },
];

// ─── Per-channel contact result options (non-phone) ─────────────────────
// Each result auto-maps to an outcome (mirrors backend CONTACT_RESULT_TO_OUTCOME).
const EMAIL_RESULT_OPTIONS: { value: ContactResult; label: string; outcome: ContactOutcome }[] = [
  { value: 'replied', label: 'Replied', outcome: 'interested' },
  { value: 'sent_no_reply', label: 'Sent — no reply yet', outcome: 'reached' },
  { value: 'bounced', label: 'Bounced', outcome: 'wrong_number' },
  { value: 'unsubscribed', label: 'Unsubscribed', outcome: 'not_interested' },
  { value: 'marked_spam', label: 'Marked as spam', outcome: 'not_interested' },
  { value: 'failed_to_send', label: 'Failed to send', outcome: 'other' },
];

const WEBSITE_RESULT_OPTIONS: { value: ContactResult; label: string; outcome: ContactOutcome }[] = [
  { value: 'form_submitted', label: 'Form submitted', outcome: 'reached' },
  { value: 'awaiting_response', label: 'Awaiting response', outcome: 'no_answer' },
  { value: 'form_error', label: 'Form error', outcome: 'other' },
  { value: 'no_contact_form', label: 'No contact form', outcome: 'wrong_number' },
  { value: 'page_not_found', label: 'Page not found', outcome: 'wrong_number' },
];

const SOCIAL_RESULT_OPTIONS: { value: ContactResult; label: string; outcome: ContactOutcome }[] = [
  { value: 'replied', label: 'Replied', outcome: 'interested' },
  { value: 'sent_no_reply', label: 'Sent — no reply yet', outcome: 'no_answer' },
  { value: 'comment_left', label: 'Comment left', outcome: 'left_message' },
  { value: 'profile_not_found', label: 'Profile not found', outcome: 'wrong_number' },
  { value: 'no_dm_access', label: 'No DM access', outcome: 'other' },
];

const WHATSAPP_RESULT_OPTIONS: { value: ContactResult; label: string; outcome: ContactOutcome }[] = [
  { value: 'replied', label: 'Replied', outcome: 'interested' },
  { value: 'sent_no_reply', label: 'Sent — no reply yet', outcome: 'reached' },
  { value: 'bad_contact_info', label: 'Bad WhatsApp number', outcome: 'wrong_number' },
];

const IN_PERSON_RESULT_OPTIONS: { value: ContactResult; label: string; outcome: ContactOutcome }[] = [
  { value: 'met_owner', label: 'Met owner', outcome: 'reached' },
  { value: 'met_staff', label: 'Met staff', outcome: 'reached' },
  { value: 'not_available', label: 'Not available', outcome: 'no_answer' },
  { value: 'left_message_with_staff', label: 'Left message with staff', outcome: 'left_message' },
  { value: 'refused', label: 'Refused to talk', outcome: 'not_interested' },
  { value: 'closed_permanently', label: 'Closed permanently', outcome: 'disconnected_number' },
  { value: 'wrong_location', label: 'Wrong location', outcome: 'wrong_number' },
];

const OTHER_RESULT_OPTIONS: { value: ContactResult; label: string; outcome: ContactOutcome }[] = [
  { value: 'replied', label: 'Replied', outcome: 'interested' },
  { value: 'sent_no_reply', label: 'Sent — no reply yet', outcome: 'reached' },
  { value: 'bad_contact_info', label: 'Bad contact info', outcome: 'wrong_number' },
  { value: 'refused', label: 'Refused', outcome: 'not_interested' },
  { value: 'failed_to_send', label: 'Failed to send', outcome: 'other' },
];

const OTHER_SUBTYPE_OPTIONS: { value: OtherSubtype; label: string }[] = [
  { value: 'dm', label: 'DM' },
  { value: 'text', label: 'Text / SMS' },
  { value: 'email', label: 'Email' },
  { value: 'fax_mail', label: 'Fax / Mail' },
];

function contactResultOptionsForChannel(channel: ContactChannel): { value: ContactResult; label: string; outcome: ContactOutcome }[] {
  switch (channel) {
    case 'email': return EMAIL_RESULT_OPTIONS;
    case 'website': return WEBSITE_RESULT_OPTIONS;
    case 'social': return SOCIAL_RESULT_OPTIONS;
    case 'social_dm': return SOCIAL_RESULT_OPTIONS;
    case 'messenger': return SOCIAL_RESULT_OPTIONS;
    case 'whatsapp': return WHATSAPP_RESULT_OPTIONS;
    case 'in_person': return IN_PERSON_RESULT_OPTIONS;
    case 'other': return OTHER_RESULT_OPTIONS;
    default: return [];
  }
}

const OUTCOME_OPTIONS: { value: ContactOutcome; label: string }[] = [
  { value: 'reached', label: 'Reached' },
  { value: 'no_answer', label: 'No Answer' },
  { value: 'left_message', label: 'Left Message' },
  { value: 'interested', label: 'Interested' },
  { value: 'not_interested', label: 'Not Interested' },
  { value: 'callback_scheduled', label: 'Callback Scheduled' },
  { value: 'wrong_number', label: 'Wrong Number' },
  { value: 'disconnected_number', label: 'Disconnected Number' },
  { value: 'other', label: 'Other' },
];

const CALL_RESULT_OPTIONS: { value: CallResult; label: string; outcome: ContactOutcome }[] = [
  { value: 'connected', label: 'Connected', outcome: 'reached' },
  { value: 'voicemail', label: 'Voicemail', outcome: 'left_message' },
  { value: 'no_answer', label: 'No Answer', outcome: 'no_answer' },
  { value: 'wrong_number', label: 'Wrong Number', outcome: 'wrong_number' },
  { value: 'disconnected_number', label: 'Disconnected', outcome: 'disconnected_number' },
];

const TEAM_SIGNAL_OPTIONS = [
  { value: 'sole_owner', label: 'Sole owner' },
  { value: 'family_team', label: 'Family team' },
  { value: 'small_staff', label: 'Small staff' },
  { value: 'unknown', label: 'Unknown' },
];

// TOUCH LADDER §7 — recon intel chip vocabularies. Values match the
// worksheet payload enums written by CallScriptService.applyCallConfirmations.
const RECON_REACHED_ROLE_OPTIONS = [
  { value: 'owner', label: 'Owner' },
  { value: 'manager', label: 'Manager' },
  { value: 'staffer', label: 'Staffer' },
  { value: 'answering_service', label: 'Answering svc' },
  { value: 'none', label: 'No one' },
];

const RECON_PHONE_REACH_OPTIONS = [
  { value: 'answered_live', label: 'Live' },
  { value: 'voicemail', label: 'Voicemail' },
  { value: 'dead_air', label: 'Dead air' },
  { value: 'wrong_number', label: 'Wrong #', },
  { value: 'disconnected', label: 'Disconnected' },
];

const RECON_GATEKEEPER_OPTIONS = [
  { value: 'ally', label: 'Ally' },
  { value: 'neutral', label: 'Neutral' },
  { value: 'blocker', label: 'Blocker' },
];

const RECON_LITERACY_OPTIONS = [
  { value: 'low', label: 'Low' },
  { value: 'moderate', label: 'Moderate' },
  { value: 'high', label: 'High' },
];

function todayISO(): string {
  return new Date().toISOString().split('T')[0];
}

interface LogContactModalProps {
  campaign: Campaign;
  onClose: () => void;
  onLogged: () => void;
  // Optional pre-fill for the phone-mode "Angle used" field. The Call
  // Script tab passes the operator's selected hook angle so it's recorded
  // on the outreach log without retyping.
  initialAngleUsed?: string;
  /** TOUCH LADDER §13.2 — which script the touch ran. 'recon'/'visit'
   *  surfaces the Recon intel block and stamps call_details.script_kind. */
  initialScriptKind?: 'pitch' | 'recon' | 'visit';
  // Optional tab to open on. Radix TabsContent unmounts inactive panels, so
  // the write-back panel (and its prefilled fields) is not in the markup
  // unless it is the active tab — same test hook as ResolveVerificationModal's
  // initialTab / initialOutcome.
  initialTab?: LogContactTab;
  // The campaign's Outreach Prep worksheet, when the caller already has it.
  // Prefills the confirmed-fields trio so the operator confirms/amends instead
  // of retyping what the worksheet already holds. When omitted, the modal
  // fetches it on open (best-effort).
  initialWorksheet?: OutreachIntelligenceResult | null;
}

// Channel, contact date, and outcome stay pinned above the tab strip — the
// channel drives which fields the Details panel renders, and outcome is
// auto-derived from the channel's result picker inside it.
type LogContactTab = 'details' | 'writeback' | 'notes';

export default function LogContactModal({ campaign, onClose, onLogged, initialAngleUsed, initialScriptKind, initialTab, initialWorksheet }: LogContactModalProps) {
  // Pre-fill channel selector with channels the campaign actually has.
  // WhatsApp, Messenger, and Social Media DM are ALWAYS available: even when
  // the campaign's data-gathering phase did not capture those channels, the
  // operator may manually seek out additional channels during the prospect
  // communication phase. Do not gate them on campaign.whatsapp_number /
  // campaign.social_profiles.
  const availableChannels: ContactChannel[] = [];
  if (campaign.phone) availableChannels.push('phone');
  if (campaign.email) availableChannels.push('email');
  if (campaign.website_url) availableChannels.push('website');
  availableChannels.push('whatsapp', 'messenger', 'social_dm', 'in_person', 'other');

  const [channel, setChannel] = useState<ContactChannel>(availableChannels[0] ?? 'phone');

  // Contact targets are rendered by the shared ProspectChannelTargets block
  // (the same block the Outreach Prep tab uses), so the two surfaces cannot
  // drift. Clicking a row selects that channel in the form below.

  const [contactDate, setContactDate] = useState(todayISO());
  const [outcome, setOutcome] = useState<ContactOutcome>('reached');
  const [followUpDate, setFollowUpDate] = useState('');
  const [notes, setNotes] = useState('');
  const [messageSnapshot, setMessageSnapshot] = useState('');
  const [messageSubject, setMessageSubject] = useState('');
  const [snapshot, setSnapshot] = useState<FreshSnapshot | null>(null);
  const [snapshotLoading, setSnapshotLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [insertingLink, setInsertingLink] = useState(false);
  const [tab, setTab] = useState<LogContactTab>(initialTab ?? 'details');

  // ─── Phone-mode call details state (Sprint 1 — Cold Call Channel) ────
  const [callResult, setCallResult] = useState<CallResult>('connected');
  const [identityVerified, setIdentityVerified] = useState(false);
  const [operatingConfirmed, setOperatingConfirmed] = useState(false);
  // Four-Act cascade C2 — the operator actually said the listing is published
  // (not voicemail). Drives the announce_delivered marker.
  const [announceDelivered, setAnnounceDelivered] = useState(false);
  const [angleUsed, setAngleUsed] = useState<string>(initialAngleUsed ?? '');
  const [hookResponseNotes, setHookResponseNotes] = useState('');
  const [objectionsRaised, setObjectionsRaised] = useState<string[]>([]);
  const [emailObtained, setEmailObtained] = useState(false);
  const [emailValue, setEmailValue] = useState('');
  const [callbackNumberLeft, setCallbackNumberLeft] = useState(false);
  // Confirmed-fields trio — prefilled from the Outreach Prep worksheet so the
  // operator confirms or amends rather than retyping what the worksheet
  // already holds. Same parity the channel selector already has (the
  // campaign's contact channels prefill it). A worksheet `team_signal` of
  // 'unknown' is the absence of a signal, so it prefills nothing.
  const [ownerNameConfirmed, setOwnerNameConfirmed] = useState(initialWorksheet?.owner_name ?? '');
  const [teamSignalConfirmed, setTeamSignalConfirmed] = useState<string>(
    initialWorksheet?.team_signal && initialWorksheet.team_signal !== 'unknown'
      ? initialWorksheet.team_signal
      : '',
  );
  const [preferredChannelConfirmed, setPreferredChannelConfirmed] = useState(
    initialWorksheet?.preferred_contact_channel ?? '',
  );
  const [updateWorksheet, setUpdateWorksheet] = useState(true);

  // ─── Four-Act cascade — C3 pain + C4 permission (spec §2.1 / §11 B4) ──
  // Structured, not free-text: rides verification_results so the gate and
  // funnel are measurable. 'not_asked' is the absence of a result.
  const [painOutcome, setPainOutcome] = useState<'not_asked' | 'confirmed' | 'disputed'>('not_asked');
  const [followUpPermission, setFollowUpPermission] = useState<'not_asked' | 'yes' | 'no'>('not_asked');

  // ─── Non-phone-mode contact result + Other subtype state ─────────────
  const contactResultOptions = contactResultOptionsForChannel(channel);
  const [contactResult, setContactResult] = useState<ContactResult | null>(null);
  const [otherSubtype, setOtherSubtype] = useState<OtherSubtype | null>(null);

  const isPhoneMode = channel === 'phone';
  const isOtherChannel = channel === 'other';
  const isConnected = isPhoneMode && callResult === 'connected';
  const isDeadNumber = isPhoneMode && (callResult === 'wrong_number' || callResult === 'disconnected_number');

  // ─── Touch Ladder recon intel (§7/§13.2) ─────────────────────────────
  // Stamped by the surface that launched the debrief; visits (in_person)
  // always get the block — contact_reached_role/can_act_at_floor are often
  // best captured on foot (§7.3).
  const [scriptKind] = useState<'pitch' | 'recon' | 'visit'>(initialScriptKind ?? 'pitch');
  const [reconReachedRole, setReconReachedRole] = useState<string>('');
  const [reconPhoneReachability, setReconPhoneReachability] = useState<string>('');
  const [reconCanAct, setReconCanAct] = useState<'' | 'yes' | 'no'>('');
  const [reconGatekeeperRelationship, setReconGatekeeperRelationship] = useState<string>('');
  const [reconDigitalLiteracy, setReconDigitalLiteracy] = useState<string>('');
  const [reconOwnerTiming, setReconOwnerTiming] = useState('');
  const [reconContactHint, setReconContactHint] = useState('');
  const [reconGatekeeperName, setReconGatekeeperName] = useState('');
  const showReconIntel = scriptKind === 'recon' || scriptKind === 'visit' || channel === 'in_person';
  // Phone reachability auto-derives from the call result for phone recon
  // (§13.2 pre-fill); an explicit chip choice wins.
  const derivedPhoneReachability =
    reconPhoneReachability ||
    (isPhoneMode
      ? callResult === 'connected'
        ? 'answered_live'
        : callResult === 'voicemail'
          ? 'voicemail'
          : callResult === 'no_answer'
            ? 'dead_air'
            : callResult === 'wrong_number'
              ? 'wrong_number'
              : 'disconnected'
      : '');
  const hasReconFields =
    reconReachedRole !== '' ||
    derivedPhoneReachability !== '' ||
    reconCanAct !== '' ||
    reconGatekeeperRelationship !== '' ||
    reconDigitalLiteracy !== '' ||
    reconOwnerTiming.trim() !== '' ||
    reconContactHint.trim() !== '' ||
    reconGatekeeperName.trim() !== '';

  const hasWriteBackFields = (isConnected || showReconIntel) && (
    ownerNameConfirmed.trim() ||
    teamSignalConfirmed ||
    preferredChannelConfirmed.trim() ||
    (emailObtained && emailValue.trim()) ||
    (showReconIntel && hasReconFields)
  );

  // Fetch the worksheet when the caller didn't supply one, and prefill the
  // confirmed-fields trio. Best-effort by design: a worksheet that doesn't
  // exist yet is normal (it's created on first save), and a failed fetch must
  // never block logging a contact. Each field only fills while still empty, so
  // an operator edit always wins over the late-arriving fetch.
  // (`initialWorksheet === null` explicitly means "there is none" — skip.)
  useEffect(() => {
    if (initialWorksheet !== undefined) return;
    let cancelled = false;
    (async () => {
      try {
        const worksheet = await marketingOpsService.getOutreachIntelligence(campaign.id);
        if (cancelled || !worksheet) return;
        const teamSignal =
          worksheet.team_signal && worksheet.team_signal !== 'unknown' ? worksheet.team_signal : '';
        setOwnerNameConfirmed((prev) => prev || worksheet.owner_name || '');
        setTeamSignalConfirmed((prev) => prev || teamSignal);
        setPreferredChannelConfirmed((prev) => prev || worksheet.preferred_contact_channel || '');
      } catch {
        // No worksheet yet, or the fetch failed — the fields stay blank.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [campaign.id, initialWorksheet]);

  // When the channel changes, reset the contact_result to the first option
  // of the new channel's result list (so the dropdown always shows a valid
  // value and the outcome auto-maps correctly).
  useEffect(() => {
    if (!isPhoneMode) {
      const opts = contactResultOptionsForChannel(channel);
      if (opts.length > 0) {
        setContactResult(opts[0].value);
        setOutcome(opts[0].outcome);
      } else {
        setContactResult(null);
      }
    }
    // Reset Other subtype when leaving the "other" channel.
    if (channel !== 'other') {
      setOtherSubtype(null);
    } else if (otherSubtype === null) {
      setOtherSubtype(OTHER_SUBTYPE_OPTIONS[0].value);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channel]);

  // The Write-back panel exists only for a connected phone call. Leaving that
  // state while sitting on it unmounts both the trigger and the panel, so fall
  // back to Details rather than stranding the operator on an empty tab.
  useEffect(() => {
    if (tab === 'writeback' && !(isPhoneMode && isConnected)) setTab('details');
  }, [tab, isPhoneMode, isConnected]);

  useEffect(() => {
    let cancelled = false;
    setSnapshotLoading(true);
    marketingOpsService.getFreshSnapshot(campaign.id)
      .then((s) => { if (!cancelled) setSnapshot(s); })
      .catch(() => { /* soft-fail: snapshot is optional */ })
      .finally(() => { if (!cancelled) setSnapshotLoading(false); });
    return () => { cancelled = true; };
  }, [campaign.id]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      // Four-Act cascade — C3/C4 as structured verification results. The
      // campaign outreach route already accepts this array; the gate reads it.
      const verificationResults: Array<Record<string, any>> = [];
      if (painOutcome === 'confirmed') verificationResults.push({ type: 'pain_confirmed' });
      if (painOutcome === 'disputed') verificationResults.push({ type: 'fact_disputed' });
      if (followUpPermission === 'yes') verificationResults.push({ type: 'follow_up_requested' });
      if (followUpPermission === 'no') {
        verificationResults.push({
          type: 'other',
          field: 'follow_up_permission',
          value: 'no',
        });
      }

      if (isPhoneMode) {
        // Phone mode — send call_details via the phone-aware log endpoint
        const callDetails: CallDetails = {
          call_result: callResult,
          script_kind: scriptKind,
          identity_verified: isConnected ? identityVerified : null,
          operating_status_confirmed: isConnected ? operatingConfirmed : null,
          angle_used: angleUsed || null,
          hook_response_notes: hookResponseNotes || null,
          objections_raised: objectionsRaised,
          email_obtained: isConnected ? emailObtained : null,
          email_value: (isConnected && emailObtained && emailValue) ? emailValue.trim() : null,
          callback_number_left: isConnected ? callbackNumberLeft : null,
          owner_name_confirmed: isConnected && ownerNameConfirmed.trim() ? ownerNameConfirmed.trim() : null,
          team_signal_confirmed: isConnected && teamSignalConfirmed ? (teamSignalConfirmed as any) : null,
          preferred_channel_confirmed: isConnected && preferredChannelConfirmed.trim() ? preferredChannelConfirmed.trim() : null,
          announce_delivered: isConnected ? announceDelivered : null,
          recon_contact_reached_role: showReconIntel && reconReachedRole ? (reconReachedRole as any) : null,
          recon_phone_reachability: showReconIntel && derivedPhoneReachability ? (derivedPhoneReachability as any) : null,
          recon_can_act_at_floor: showReconIntel && reconCanAct !== '' ? reconCanAct === 'yes' : null,
          recon_gatekeeper_relationship: showReconIntel && reconGatekeeperRelationship ? (reconGatekeeperRelationship as any) : null,
          recon_contact_digital_literacy: showReconIntel && reconDigitalLiteracy ? (reconDigitalLiteracy as any) : null,
          recon_owner_presence_timing: showReconIntel && reconOwnerTiming.trim() ? reconOwnerTiming.trim() : null,
          recon_owner_contact_hint: showReconIntel && reconContactHint.trim() ? reconContactHint.trim() : null,
          recon_gatekeeper_name: showReconIntel && reconGatekeeperName.trim() ? reconGatekeeperName.trim() : null,
        };
        await marketingOpsService.logCallContact(campaign.id, {
          contact_channel: 'phone',
          contact_date: contactDate,
          outcome,
          call_details: callDetails,
          update_worksheet: hasWriteBackFields ? updateWorksheet : false,
          follow_up_date: followUpDate || undefined,
          notes: notes || undefined,
          verification_results: verificationResults.length > 0 ? verificationResults : undefined,
        });
      } else {
        await marketingOpsService.logContact(campaign.id, {
          contact_channel: channel,
          contact_date: contactDate,
          outcome,
          follow_up_date: followUpDate || undefined,
          notes: notes || undefined,
          message_snapshot: messageSnapshot || undefined,
          message_subject: channel === 'email' ? (messageSubject || undefined) : undefined,
          call_details: {
            contact_result: contactResult,
            other_subtype: isOtherChannel ? otherSubtype : null,
            script_kind: channel === 'in_person' ? 'visit' : scriptKind,
            recon_contact_reached_role: showReconIntel && reconReachedRole ? (reconReachedRole as any) : null,
            recon_can_act_at_floor: showReconIntel && reconCanAct !== '' ? reconCanAct === 'yes' : null,
            recon_gatekeeper_relationship: showReconIntel && reconGatekeeperRelationship ? (reconGatekeeperRelationship as any) : null,
            recon_contact_digital_literacy: showReconIntel && reconDigitalLiteracy ? (reconDigitalLiteracy as any) : null,
            recon_owner_presence_timing: showReconIntel && reconOwnerTiming.trim() ? reconOwnerTiming.trim() : null,
            recon_owner_contact_hint: showReconIntel && reconContactHint.trim() ? reconContactHint.trim() : null,
            recon_gatekeeper_name: showReconIntel && reconGatekeeperName.trim() ? reconGatekeeperName.trim() : null,
          },
          update_worksheet: hasReconFields ? updateWorksheet : undefined,
          verification_results: verificationResults.length > 0 ? verificationResults : undefined,
        });
      }
      onLogged();
    } catch (err: any) {
      setError(err.message || 'Failed to log contact');
    } finally {
      setSaving(false);
    }
  };

  const inputClass = 'w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm text-gray-900 focus:border-blue-500 focus:outline-none dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100';

  const handleInsertGalleryLink = async () => {
    setInsertingLink(true);
    setError(null);
    try {
      const tokens = await marketingOpsService.listGalleryTokens(campaign.id);
      // Find the most recent active (non-expired, non-converted) token
      const now = new Date();
      const activeToken = tokens
        .filter((t) => !t.converted_at && (!t.expires_at || new Date(t.expires_at) > now))
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0];

      if (!activeToken) {
        setError('No active gallery link found. Generate one in the Diagnostic Gallery tab first.');
        return;
      }

      const longGalleryUrl = `${window.location.origin}/preview/${activeToken.token}`;
      const shortGalleryUrl = activeToken.short_code ? `${window.location.origin}/g/${activeToken.short_code}` : null;
      const galleryUrl = shortGalleryUrl ?? longGalleryUrl;
      const linkText = `\n\nView your diagnostic report: ${galleryUrl}\n`;
      setMessageSnapshot((prev) => (prev ? prev + linkText : linkText.trim()));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch gallery link');
    } finally {
      setInsertingLink(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="max-h-[90vh] w-full max-w-lg overflow-auto rounded-lg bg-white p-5 shadow-xl dark:bg-gray-900">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-semibold text-gray-900 dark:text-gray-100">Log contact</h2>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200">
            <X className="h-5 w-5" />
          </button>
        </div>

        {error && (
          <div className="mb-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-900/30 dark:text-red-300">{error}</div>
        )}

        {/* Fresh-data snapshot badge */}
        <div className="mb-4 flex items-center gap-2 rounded-md bg-blue-50 px-3 py-2 text-xs text-blue-700 dark:bg-blue-900/30 dark:text-blue-300">
          {snapshotLoading ? (
            <><RefreshCw className="h-3 w-3 animate-spin" /> Fetching fresh data…</>
          ) : snapshot?.dataSnapshot ? (
            <>
              <Sparkles className="h-3 w-3" />
              Data freshness: fetched {snapshot.dataFreshAt ? new Date(snapshot.dataFreshAt).toLocaleTimeString() : 'just now'}
              {snapshot.dataSnapshot.review_count != null && <span className="ml-2">· {snapshot.dataSnapshot.review_count} reviews</span>}
              {snapshot.dataSnapshot.average_rating != null && <span className="ml-1">· {snapshot.dataSnapshot.average_rating}★</span>}
              {snapshot.dataSnapshot.unaddressed_reviews != null && <span className="ml-1">· {snapshot.dataSnapshot.unaddressed_reviews} unaddressed</span>}
            </>
          ) : (
            <><Sparkles className="h-3 w-3" /> No audit data available — snapshot will be empty.</>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          {/* Contact channels — the value behind each channel option. The
              action links reach the prospect in place; the row itself
              selects that channel for the log entry. */}
          <ProspectChannelTargets
            campaign={campaign}
            onSelect={(ch) => setChannel(ch === 'social' ? 'social_dm' : ch)}
            activeChannel={channel === 'social_dm' ? 'social' : channel}
          />

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400">Channel</span>
              <select value={channel} onChange={(e) => setChannel(e.target.value as ContactChannel)} className={inputClass}>
                {availableChannels.map((ch) => (
                  <option key={ch} value={ch}>{CHANNEL_OPTIONS.find((o) => o.value === ch)?.label ?? ch}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400">Contact date</span>
              <input type="date" value={contactDate} onChange={(e) => setContactDate(e.target.value)} className={inputClass} required />
            </label>
          </div>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400">Outcome</span>
            <select value={outcome} onChange={(e) => setOutcome(e.target.value as ContactOutcome)} className={inputClass}>
              {OUTCOME_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>

          <Tabs value={tab} onValueChange={(v) => setTab(v as LogContactTab)}>
            <TabsList aria-label="Contact details" className="h-auto w-full justify-start gap-1 overflow-x-auto">
              <TabsTrigger value="details" className="text-sm px-3 py-1.5">{isPhoneMode ? 'Call details' : 'Details'}</TabsTrigger>
              {isPhoneMode && isConnected && (
                <TabsTrigger value="writeback" className="text-sm px-3 py-1.5">Write-back</TabsTrigger>
              )}
              <TabsTrigger value="notes" className="text-sm px-3 py-1.5">Notes</TabsTrigger>
            </TabsList>

            <TabsContent value="details" className="mt-3 space-y-3">
              {/* ─── Non-phone-mode contact result + Other subtype ─────────── */}
              {!isPhoneMode && contactResultOptions.length > 0 && (
                <div className="space-y-3 rounded-md border border-gray-200 p-3 dark:border-gray-700">
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400">Contact result</span>
                    <select
                      value={contactResult ?? contactResultOptions[0].value}
                      onChange={(e) => {
                        const result = e.target.value as ContactResult;
                        setContactResult(result);
                        // Auto-set outcome to match contact_result (same pattern as phone Call result).
                        const mapping = contactResultOptions.find((o) => o.value === result);
                        if (mapping) setOutcome(mapping.outcome);
                      }}
                      className={inputClass}
                    >
                      {contactResultOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  </label>

                  {isOtherChannel && (
                    <label className="block">
                      <span className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400">Other type</span>
                      <select
                        value={otherSubtype ?? OTHER_SUBTYPE_OPTIONS[0].value}
                        onChange={(e) => setOtherSubtype(e.target.value as OtherSubtype)}
                        className={inputClass}
                      >
                        {OTHER_SUBTYPE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </select>
                    </label>
                  )}
                </div>
              )}

              {/* ─── Phone-mode call details (Sprint 1 — Cold Call Channel) ─── */}
              {isPhoneMode && (
                <div className="space-y-3 rounded-md border border-gray-200 p-3 dark:border-gray-700">
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400">Call result</span>
                    <select
                      value={callResult}
                      onChange={(e) => {
                        const result = e.target.value as CallResult;
                        setCallResult(result);
                        // Auto-set outcome to match call_result
                        const mapping = CALL_RESULT_OPTIONS.find((o) => o.value === result);
                        if (mapping) setOutcome(mapping.outcome);
                      }}
                      className={inputClass}
                    >
                      {CALL_RESULT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  </label>

                  {isConnected && (
                    <>
                      <div className="flex gap-4">
                        <label className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-400">
                          <input type="checkbox" checked={identityVerified} onChange={(e) => setIdentityVerified(e.target.checked)} className="rounded" />
                          Identity verified
                        </label>
                        <label className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-400">
                          <input type="checkbox" checked={operatingConfirmed} onChange={(e) => setOperatingConfirmed(e.target.checked)} className="rounded" />
                          Operating status confirmed
                        </label>
                        <label className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-400">
                          <input type="checkbox" checked={announceDelivered} onChange={(e) => setAnnounceDelivered(e.target.checked)} className="rounded" />
                          Announce delivered (C2 spoken)
                        </label>
                      </div>

                      <label className="block">
                        <span className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400">Angle used</span>
                        <input type="text" value={angleUsed} onChange={(e) => setAngleUsed(e.target.value)} placeholder="e.g. gbp_verification" className={inputClass} />
                      </label>

                      <label className="block">
                        <span className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400">Hook response notes</span>
                        <textarea value={hookResponseNotes} onChange={(e) => setHookResponseNotes(e.target.value)} rows={2} placeholder="What they said to the hook" className={inputClass} />
                      </label>

                      <div className="grid grid-cols-2 gap-3">
                        <label className="block">
                          <span className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400">Email obtained?</span>
                          <select value={emailObtained ? 'yes' : 'no'} onChange={(e) => setEmailObtained(e.target.value === 'yes')} className={inputClass}>
                            <option value="no">No</option>
                            <option value="yes">Yes</option>
                          </select>
                        </label>
                        {emailObtained && (
                          <label className="block">
                            <span className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400">Email value</span>
                            <input type="email" value={emailValue} onChange={(e) => setEmailValue(e.target.value)} placeholder="owner@business.com" className={inputClass} required={emailObtained} />
                          </label>
                        )}
                      </div>

                      <label className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-400">
                        <input type="checkbox" checked={callbackNumberLeft} onChange={(e) => setCallbackNumberLeft(e.target.checked)} className="rounded" />
                        Callback number left (declined-email fallback)
                      </label>
                    </>
                  )}

                  {isDeadNumber && (
                    <div className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-700 dark:bg-amber-900/30 dark:text-amber-300">
                      This won't change the campaign's phone number automatically. Review it in Business Contact Details.
                    </div>
                  )}
                </div>
              )}

              {/* Four-Act cascade — C3 pain + C4 permission. Structured so the
                  act-1 gate and the funnel are measurable; not a pitch. */}
              <div className="space-y-3 rounded-md border border-gray-200 p-3 dark:border-gray-700">
                <p className="text-xs font-semibold text-gray-700 dark:text-gray-300">Cascade (act 1)</p>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400">Pain (C3)</span>
                    <select
                      value={painOutcome}
                      onChange={(e) => setPainOutcome(e.target.value as 'not_asked' | 'confirmed' | 'disputed')}
                      className={inputClass}
                    >
                      <option value="not_asked">Not asked</option>
                      <option value="confirmed">Confirmed</option>
                      <option value="disputed">Disputed</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400">Follow-up permission (C4)</span>
                    <select
                      value={followUpPermission}
                      onChange={(e) => setFollowUpPermission(e.target.value as 'not_asked' | 'yes' | 'no')}
                      className={inputClass}
                    >
                      <option value="not_asked">Not asked</option>
                      <option value="yes">Granted</option>
                      <option value="no">Declined</option>
                    </select>
                  </label>
                </div>
              </div>

              {/* ─── Recon intel (TOUCH LADDER §13.2) ──────────────────
                  Rides the same call_details write-back as the confirmed-
                  fields trio. Single-tap chips for every enum — the whole
                  debrief must stay completable in ~15 seconds standing in
                  a parking lot. Identity fields (owner/gatekeeper name,
                  contact hint) are null-only writes on the worksheet. */}
              {showReconIntel && (
                <div className="space-y-3 rounded-md border border-gray-200 p-3 dark:border-gray-700">
                  <p className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                    Recon intel <span className="font-normal text-gray-400">— who can act (§7)</span>
                  </p>

                  <div>
                    <span className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400">Who answered</span>
                    <div className="flex flex-wrap gap-1">
                      {RECON_REACHED_ROLE_OPTIONS.map((o) => (
                        <button
                          key={o.value}
                          type="button"
                          onClick={() => setReconReachedRole(reconReachedRole === o.value ? '' : o.value)}
                          className={`rounded-full border px-2.5 py-1 text-xs transition ${
                            reconReachedRole === o.value
                              ? 'border-blue-600 bg-blue-600 text-white dark:border-blue-500 dark:bg-blue-500'
                              : 'border-gray-300 text-gray-600 hover:border-gray-400 dark:border-gray-600 dark:text-gray-400'
                          }`}
                        >
                          {o.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {isPhoneMode && (
                    <div>
                      <span className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400">Phone reachability</span>
                      <div className="flex flex-wrap gap-1">
                        {RECON_PHONE_REACH_OPTIONS.map((o) => (
                          <button
                            key={o.value}
                            type="button"
                            onClick={() => setReconPhoneReachability(reconPhoneReachability === o.value ? '' : o.value)}
                            className={`rounded-full border px-2.5 py-1 text-xs transition ${
                              derivedPhoneReachability === o.value
                                ? 'border-blue-600 bg-blue-600 text-white dark:border-blue-500 dark:bg-blue-500'
                                : 'border-gray-300 text-gray-600 hover:border-gray-400 dark:border-gray-600 dark:text-gray-400'
                            }`}
                          >
                            {o.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div>
                    <span className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400">Floor can act</span>
                    <div className="flex gap-1">
                      {([['yes', 'Can act'], ['no', 'Cannot act']] as const).map(([v, label]) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => setReconCanAct(reconCanAct === v ? '' : v)}
                          className={`rounded-full border px-2.5 py-1 text-xs transition ${
                            reconCanAct === v
                              ? 'border-blue-600 bg-blue-600 text-white dark:border-blue-500 dark:bg-blue-500'
                              : 'border-gray-300 text-gray-600 hover:border-gray-400 dark:border-gray-600 dark:text-gray-400'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <span className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400">Gatekeeper</span>
                      <div className="flex flex-wrap gap-1">
                        {RECON_GATEKEEPER_OPTIONS.map((o) => (
                          <button
                            key={o.value}
                            type="button"
                            onClick={() => setReconGatekeeperRelationship(reconGatekeeperRelationship === o.value ? '' : o.value)}
                            className={`rounded-full border px-2.5 py-1 text-xs transition ${
                              reconGatekeeperRelationship === o.value
                                ? 'border-blue-600 bg-blue-600 text-white dark:border-blue-500 dark:bg-blue-500'
                                : 'border-gray-300 text-gray-600 hover:border-gray-400 dark:border-gray-600 dark:text-gray-400'
                            }`}
                          >
                            {o.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <span className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400">Digital literacy</span>
                      <div className="flex flex-wrap gap-1">
                        {RECON_LITERACY_OPTIONS.map((o) => (
                          <button
                            key={o.value}
                            type="button"
                            onClick={() => setReconDigitalLiteracy(reconDigitalLiteracy === o.value ? '' : o.value)}
                            className={`rounded-full border px-2.5 py-1 text-xs transition ${
                              reconDigitalLiteracy === o.value
                                ? 'border-blue-600 bg-blue-600 text-white dark:border-blue-500 dark:bg-blue-500'
                                : 'border-gray-300 text-gray-600 hover:border-gray-400 dark:border-gray-600 dark:text-gray-400'
                            }`}
                          >
                            {o.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <label className="block">
                      <span className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400">Gatekeeper name</span>
                      <input type="text" value={reconGatekeeperName} onChange={(e) => setReconGatekeeperName(e.target.value)} placeholder="The ally (§3.2)" className={inputClass} />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400">Owner usually in</span>
                      <input type="text" value={reconOwnerTiming} onChange={(e) => setReconOwnerTiming(e.target.value)} placeholder="e.g. weekday mornings" className={inputClass} />
                    </label>
                  </div>
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400">Owner contact hint</span>
                    <input type="text" value={reconContactHint} onChange={(e) => setReconContactHint(e.target.value)} placeholder="Channel or handle the owner prefers" className={inputClass} />
                  </label>

                  {hasReconFields && (
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      Writes to the worksheet — observation fields stamp latest; names/hint fill null-only.
                    </p>
                  )}
                </div>
              )}

              {channel === 'email' && (
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400">Message subject</span>
                  <input type="text" value={messageSubject} onChange={(e) => setMessageSubject(e.target.value)} placeholder="Subject line sent to prospect" className={inputClass} />
                </label>
              )}

              {!isPhoneMode && (
                <label className="block">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="block text-xs font-medium text-gray-600 dark:text-gray-400">Message sent (optional)</span>
                    <button
                      type="button"
                      onClick={handleInsertGalleryLink}
                      disabled={insertingLink}
                      className="inline-flex items-center gap-1 text-xs text-blue-600 hover:text-blue-700 disabled:opacity-50 dark:text-blue-400"
                      title="Insert the active diagnostic gallery link into the message body"
                    >
                      {insertingLink ? <RefreshCw className="h-3 w-3 animate-spin" /> : <Link2 className="h-3 w-3" />}
                      Insert Gallery Link
                    </button>
                  </div>
                  <textarea value={messageSnapshot} onChange={(e) => setMessageSnapshot(e.target.value)} rows={4} placeholder="Paste the message body you sent to the prospect" className={inputClass} />
                </label>
              )}
            </TabsContent>

            <TabsContent value="writeback" className="mt-3 space-y-3">
              {isConnected && (
                <div className="space-y-3 rounded-md border border-gray-200 p-3 dark:border-gray-700">
                  <p className="text-xs font-medium text-gray-500 dark:text-gray-400">Confirmed fields (write-back candidates)</p>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block">
                      <span className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400">Owner name confirmed</span>
                      <input type="text" value={ownerNameConfirmed} onChange={(e) => setOwnerNameConfirmed(e.target.value)} placeholder="Spoken confirmation" className={inputClass} />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400">Team signal</span>
                      <select value={teamSignalConfirmed} onChange={(e) => setTeamSignalConfirmed(e.target.value)} className={inputClass}>
                        <option value="">—</option>
                        {TEAM_SIGNAL_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </select>
                    </label>
                  </div>
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400">Preferred channel confirmed</span>
                    <input type="text" value={preferredChannelConfirmed} onChange={(e) => setPreferredChannelConfirmed(e.target.value)} placeholder="phone, email, text, …" className={inputClass} />
                  </label>

                  {hasWriteBackFields && (
                    <label className="flex items-start gap-2 rounded-md bg-blue-50 p-2 text-xs text-blue-700 dark:bg-blue-900/30 dark:text-blue-300">
                      <input type="checkbox" checked={updateWorksheet} onChange={(e) => setUpdateWorksheet(e.target.checked)} className="mt-0.5 rounded" />
                      <span>Update Outreach Prep worksheet with confirmed fields. Writes to the primary sibling's worksheet as <code>confirmed</code> with source &ldquo;Phone call {contactDate}&rdquo;. Conflicting existing values are never overwritten.</span>
                    </label>
                  )}
                </div>
              )}
            </TabsContent>

            <TabsContent value="notes" className="mt-3 space-y-3">
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400">Follow-up date (optional)</span>
                <input type="date" value={followUpDate} onChange={(e) => setFollowUpDate(e.target.value)} className={inputClass} />
              </label>

              <label className="block">
                <span className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400">Notes</span>
                <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="What happened on the call/email?" className={inputClass} />
              </label>
            </TabsContent>
          </Tabs>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="rounded-md px-3 py-1.5 text-sm text-gray-600 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200">Cancel</button>
            <button type="submit" disabled={saving} className="rounded-md bg-blue-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
              {saving ? 'Saving…' : 'Log contact'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
