'use client';

/**
 * OutreachIntelligenceTab — Manual research worksheet for business-scope campaigns
 *
 * Captures business-published contact context (owner name, business email,
 * team signal, preferred channel) gathered by a human operator after the
 * Business Audit and before outreach begins. The server-computed
 * recommended_salutation is shown as a live preview.
 *
 * Guardrails (visible inline):
 *   - Only business-published information may be recorded.
 *   - Do not guess email formats or infer owner names from unlinked personal profiles.
 *   - Do not record personal phone numbers, home addresses, or unrelated personal info.
 *   - If a field cannot be supported by an acceptable source, leave it blank.
 *
 * Sibling behavior:
 *   - Non-primary siblings inherit the primary sibling's worksheet (read-only).
 *   - Writes are rejected on non-primary siblings — edit the primary's worksheet.
 *
 * "Prefill from identity evidence" pulls suggestions from the campaign's
 * Identity evidence ledger (mkt_identity_evidence) — owner/contact name,
 * business-published email, and a derived preferred channel, each with a
 * citation and a confidence. It fills the form only; the operator reviews and
 * saves through the normal path, so the business-published-only gate and the
 * confirmed-requires-a-citation rule stay human-enforced. Owner phone is never
 * copied (the worksheet forbids personal phone numbers).
 *
 * Spec: docs/LocalBiz/marketing_ops_outreach_intelligence_prep_sprint_plan.md
 */

import { useState, useEffect, useCallback } from 'react';
import { Save, Trash2, AlertCircle, Info, User, Mail, Users, MessageSquare, ExternalLink, Wand2, Loader2 } from 'lucide-react';
import marketingOpsService, {
  type Campaign,
  type OutreachIntelligenceResult,
  type OutreachIntelligenceInput,
  type SourcedField,
  type TeamSignalField,
  type SourceConfidence,
  type TeamSignalValue,
} from '@/services/MarketingOpsService';
import ProspectChannelTargets from '@/components/marketing-ops/ProspectChannelTargets';
import SeedAnnounceEmailAction from '@/components/marketing-ops/SeedAnnounceEmailAction';
import OutreachArtifactsPanel from '@/components/marketing-ops/OutreachArtifactsPanel';
import WebsitePitchEmailPanel from '@/components/marketing-ops/WebsitePitchEmailPanel';
import ProspectComposerDrawer from '@/components/marketing-ops/ProspectComposerDrawer';
import { isWebsiteGapCampaign } from '@/components/marketing-ops/repairCampaignGate';

interface Props {
  campaignId: string;
  campaignName?: string | null;
  // The campaign record, when the caller has it (CampaignDetailClient does).
  // Renders the reachable contact channels — the same block the Log Contact
  // modal shows — so the worksheet is prepared against the channels the
  // prospect can actually be reached on.
  campaign?: Campaign | null;
  // The campaign's linked presence seed — enables the announce-queue send
  // email action on the reachable-channels card.
  announceSeed?: { seedId: string; businessName?: string | null } | null;
  // Reloads the campaign record — called after an artifact run/import lands
  // so the Outreach Artifacts lanes pick up the new audit row.
  onRefresh?: () => void;
}

const CONFIDENCE_OPTIONS: { value: SourceConfidence; label: string }[] = [
  { value: 'unavailable', label: 'Unavailable' },
  { value: 'inferred_low_risk', label: 'Inferred (low-risk)' },
  { value: 'confirmed', label: 'Confirmed' },
];

const TEAM_SIGNAL_OPTIONS: { value: TeamSignalValue; label: string }[] = [
  { value: 'unknown', label: 'Unknown' },
  { value: 'sole_owner', label: 'Sole owner' },
  { value: 'family_team', label: 'Family team' },
  { value: 'small_staff', label: 'Small staff' },
];

const emptySourcedField: SourcedField = { value: null, source: null, source_confidence: 'unavailable' };
const emptyTeamSignal: TeamSignalField = { value: 'unknown', quoted_description: null, source: null, source_confidence: 'unavailable' };

function todayStr(): string {
  return new Date().toISOString().split('T')[0];
}

function emptyInput(): OutreachIntelligenceInput {
  return {
    linked_audit_reference: null,
    prepared_by: '',
    research_date: todayStr(),
    owner_name: { ...emptySourcedField },
    business_email: { ...emptySourcedField },
    team_signal: { ...emptyTeamSignal },
    preferred_contact_channel: { ...emptySourcedField },
    researcher_notes: '',
  };
}

export default function OutreachIntelligenceTab({ campaignId, campaignName, campaign, announceSeed, onRefresh }: Props) {
  const [data, setData] = useState<OutreachIntelligenceResult | null>(null);
  const [form, setForm] = useState<OutreachIntelligenceInput>(emptyInput());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [prefilling, setPrefilling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  // Compose drawer — the same composer the communications page opens,
  // keyed on this campaign's business prospect. `composerCampaigns` feeds
  // the sibling-aware fragment filter (fetched lazily on open).
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerCampaigns, setComposerCampaigns] = useState<{ id: string; title: string | null; stage: string | null; archetype?: string | null; archetype_label?: string | null }[]>([]);
  const [composerOpening, setComposerOpening] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await marketingOpsService.getOutreachIntelligence(campaignId);
      setData(result);
      if (result && !result.inherited && result.payload) {
        // Populate form from stored payload
        const p = result.payload;
        setForm({
          linked_audit_reference: p.linked_audit_reference,
          prepared_by: p.prepared_by,
          research_date: p.research_date,
          owner_name: p.owner_name,
          business_email: p.business_email,
          team_signal: p.team_signal,
          preferred_contact_channel: p.preferred_contact_channel,
          researcher_notes: p.researcher_notes,
        });
      }
    } catch (e: any) {
      setError(e?.message ?? 'Failed to load worksheet');
    } finally {
      setLoading(false);
    }
  }, [campaignId]);

  useEffect(() => {
    load();
  }, [load]);

  const isReadOnly = data?.inherited === true;

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const result = await marketingOpsService.upsertOutreachIntelligence(campaignId, form);
      setData(result);
      setSuccess('Worksheet saved. Salutation: ' + (result?.recommended_salutation ?? 'N/A'));
    } catch (e: any) {
      setError(e?.message ?? 'Failed to save worksheet');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!confirm('Delete this outreach intelligence worksheet? This cannot be undone.')) return;
    setDeleting(true);
    setError(null);
    setSuccess(null);
    try {
      await marketingOpsService.deleteOutreachIntelligence(campaignId);
      setData(null);
      setForm(emptyInput());
      setSuccess('Worksheet deleted.');
    } catch (e: any) {
      setError(e?.message ?? 'Failed to delete worksheet');
    } finally {
      setDeleting(false);
    }
  };

  const updateField = <K extends keyof OutreachIntelligenceInput>(
    key: K,
    value: OutreachIntelligenceInput[K],
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const updateSourcedField = (
    key: 'owner_name' | 'business_email' | 'preferred_contact_channel',
    patch: Partial<SourcedField>,
  ) => {
    setForm((prev) => ({ ...prev, [key]: { ...prev[key], ...patch } }));
  };

  const updateTeamSignal = (patch: Partial<TeamSignalField>) => {
    setForm((prev) => ({ ...prev, team_signal: { ...prev.team_signal, ...patch } }));
  };

  /** Open the compose drawer for this campaign's prospect — fetches the
   *  sibling campaign set first so the fragment filter renders complete. */
  const openComposer = async () => {
    const prospectId = campaign?.businessProspectId;
    if (!prospectId) return;
    setComposerOpening(true);
    try {
      const timeline = await marketingOpsService.getProspectTimeline(prospectId);
      setComposerCampaigns(timeline.campaigns ?? []);
    } catch {
      // Sibling labels are a nicety — the drawer works single-campaign.
      setComposerCampaigns([]);
    } finally {
      setComposerOpening(false);
      setComposerOpen(true);
    }
  };

  /**
   * Copy the Identity ledger's suggestions into the form — never straight to the
   * DB. A field whose prefill is `unavailable` carries no suggestion and is left
   * alone, so an existing operator entry is never blanked out.
   */
  const handlePrefill = async () => {
    setPrefilling(true);
    setError(null);
    setSuccess(null);
    try {
      const prefill = await marketingOpsService.getOutreachIntelligenceIdentityPrefill(campaignId);
      const applyField = (current: SourcedField, suggested: SourcedField): SourcedField =>
        suggested.source_confidence === 'unavailable' ? current : suggested;

      setForm((prev) => {
        const notesLines = prefill.researcher_notes_lines.filter(
          (line) => !prev.researcher_notes.includes(line),
        );
        return {
          ...prev,
          owner_name: applyField(prev.owner_name, prefill.owner_name),
          business_email: applyField(prev.business_email, prefill.business_email),
          preferred_contact_channel: applyField(
            prev.preferred_contact_channel,
            prefill.preferred_contact_channel,
          ),
          researcher_notes: notesLines.length
            ? [prev.researcher_notes.trim(), ...notesLines].filter(Boolean).join('\n')
            : prev.researcher_notes,
        };
      });
      const applied = [
        prefill.owner_name.source_confidence !== 'unavailable' ? 'owner name' : null,
        prefill.business_email.source_confidence !== 'unavailable' ? 'business email' : null,
        prefill.preferred_contact_channel.source_confidence !== 'unavailable' ? 'channel' : null,
      ].filter(Boolean);
      setSuccess(
        applied.length
          ? `Prefilled ${applied.join(', ')} from the Identity ledger. Review the citations, then save.`
          : 'The Identity ledger has no owner contact yet — add evidence on the Identity tab first.',
      );
    } catch (e: any) {
      setError(e?.message ?? 'Failed to build the prefill');
    } finally {
      setPrefilling(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-6">
        <p className="text-center text-gray-500 py-8">Loading outreach intelligence worksheet…</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Guardrail banner */}
      <div className="rounded-lg bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 p-4">
        <div className="flex items-start gap-2">
          <Info className="w-4 h-4 text-blue-600 dark:text-blue-400 mt-0.5 shrink-0" />
          <div className="text-xs text-blue-800 dark:text-blue-300 space-y-1">
            <p className="font-semibold">Business-published sources only</p>
            <ul className="list-disc list-inside space-y-0.5">
              <li>Only record information the business has published about itself.</li>
              <li>Do not guess email formats or infer owner names from unlinked personal profiles.</li>
              <li>Do not record personal phone numbers, home addresses, or unrelated personal information.</li>
              <li>If a field cannot be supported by an acceptable source, leave it blank (Unavailable).</li>
            </ul>
          </div>
        </div>
      </div>

      {/* Inherited worksheet banner */}
      {isReadOnly && data && (
        <div className="rounded-lg bg-purple-50 dark:bg-purple-900/20 border border-purple-200 dark:border-purple-800 p-4">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-purple-600 dark:text-purple-400 mt-0.5 shrink-0" />
            <div className="text-xs text-purple-800 dark:text-purple-300">
              <p className="font-semibold">Inherited worksheet (read-only)</p>
              <p>
                This campaign inherits its outreach intelligence from the primary sibling campaign
                {data.sourceCampaignId ? ` (${data.sourceCampaignId})` : ''}. Edit the worksheet on the primary sibling to make changes.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Reachable contact channels — the same block the Log Contact modal
          renders, so the worksheet is prepared against the channels the
          prospect can actually be reached on. Reference only: these are the
          campaign's business-published values, not the personal phone numbers
          the guardrail above forbids. */}
      {campaign && (
        <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">Reachable contact channels</h3>
              <p className="text-xs text-gray-500 dark:text-gray-500">
                The values behind each channel, from the campaign record — the same set the Log Contact modal shows.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {/* Compose message — the prospect fragment composer (hooks,
                  call-script stages, announce draft, readiness strip), the
                  same drawer the communications page opens. Requires the
                  campaign's business prospect. */}
              {campaign.businessProspectId && (
                <button
                  type="button"
                  onClick={openComposer}
                  disabled={composerOpening}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 px-3 py-1.5 text-xs font-medium text-white shadow-sm disabled:opacity-60"
                >
                  {composerOpening ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <MessageSquare className="h-3.5 w-3.5" />}
                  Compose message
                </button>
              )}
              {/* Announce email — the queue's send action against the linked
                  seed, so outreach prep doesn't depend on queue membership. */}
              {announceSeed && (
                <SeedAnnounceEmailAction
                  seedId={announceSeed.seedId}
                  businessName={announceSeed.businessName ?? campaign.business_name ?? null}
                />
              )}
            </div>
          </div>
          <ProspectChannelTargets campaign={campaign} />
        </div>
      )}

      {/* Website pitch email (PB-08 / A7) — draft/preview/send for the
          simplified "say yes" pitch; the same website_pitch_draft artifact
          the artifacts lane produces supplies the copy when present. */}
      {campaign && isWebsiteGapCampaign(campaign) && (
        <WebsitePitchEmailPanel campaign={campaign} onSent={onRefresh} />
      )}

      {/* Analyst-touch outreach artifacts (call script / hooks / announce
          draft) — inline run + import, no Prompts-tab detour. The lanes read
          the artifact audit rows the composer and announce send prefer. */}
      {campaign && (
        <OutreachArtifactsPanel campaign={campaign} onRefresh={onRefresh} />
      )}

      {/* Who can act — the authority map (TOUCH LADDER §13.3). Read-only:
          values are captured by recon/visit debriefs via the call_details
          write-back, not edited here. Renders only when recon data exists. */}
      {data?.payload?.recon && (() => {
        const r = data.payload.recon;
        const val = (f?: { value: string | null }) => (f?.value ? f.value : null);
        const reached = val(r.contact_reached_role);
        const timing = val(r.owner_presence_timing);
        const canAct = val(r.can_act_at_floor);
        const gkRel = val(r.gatekeeper_relationship);
        const gkName = val(r.gatekeeper_name);
        const hint = val(r.owner_contact_hint);
        const literacy = val(r.contact_digital_literacy);
        const reach = val(r.phone_reachability);
        // §8 routing derivation — one line, the action the map points at.
        const next =
          r.authority_reached || canAct === 'true'
            ? 'Pitch path — authority reachable: pitch call or Tell visit.'
            : hint
              ? `Remote lane — send the gallery link via ${hint}.`
              : gkRel === 'blocker'
                ? 'Mail-only sweep — call/visit rungs suppressed (blocker gatekeeper).'
                : reach === 'disconnected' || reach === 'wrong_number'
                  ? 'Dead phone — mail rung; the dead number is itself a finding.'
                  : timing && gkRel === 'ally'
                    ? `Owner-window visit — ${gkName ? `${gkName} relays; ` : ''}owner in ${timing}.`
                    : timing
                      ? `Visit during owner window — ${timing}.`
                      : 'Recon call — authority map still unknown.';
        const rows: [string, string | null][] = [
          ['Reached', reached],
          ['Can act at floor', canAct === 'true' ? 'yes' : canAct === 'false' ? 'no' : null],
          ['Owner usually in', timing],
          ['Gatekeeper', gkRel ? `${gkName ? `${gkName} — ` : ''}${gkRel}` : gkName],
          ['Owner contact hint', hint],
          ['Digital literacy', literacy],
          ['Phone reachability', reach],
        ];
        return (
          <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">Who can act</h3>
                <p className="text-xs text-gray-500 dark:text-gray-500">
                  Recon intel — captured by call/visit debriefs.
                  {r.recon_completed_at && ` Last recon ${new Date(r.recon_completed_at).toLocaleDateString()}.`}
                </p>
              </div>
              {r.authority_reached && (
                <span className="rounded bg-green-100 dark:bg-green-900/30 px-2 py-0.5 text-xs font-medium text-green-700 dark:text-green-300">
                  Authority reached
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2">
              {rows.filter(([, v]) => v).map(([k, v]) => (
                <div key={k} className="text-xs">
                  <span className="block text-gray-500 dark:text-gray-500">{k}</span>
                  <span className="font-medium text-gray-800 dark:text-gray-200">{v}</span>
                </div>
              ))}
            </div>
            <p className="text-xs border-t border-gray-100 dark:border-neutral-700 pt-2 text-gray-600 dark:text-gray-300">
              <span className="font-semibold">▸ Next:</span> {next}
            </p>
          </div>
        );
      })()}

      {/* Salutation preview */}
      {data?.recommended_salutation && (
        <div className="rounded-lg bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 p-4">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-green-600 dark:text-green-400 shrink-0" />
            <div className="text-sm">
              <span className="text-green-700 dark:text-green-300 font-semibold">Recommended salutation: </span>
              <code className="text-green-800 dark:text-green-200 bg-green-100 dark:bg-green-900/40 px-1.5 py-0.5 rounded">
                {data.recommended_salutation}
              </code>
              <span className="text-green-600 dark:text-green-400 text-xs ml-2">(server-computed)</span>
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 p-4">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 mt-0.5 shrink-0" />
            <p className="text-sm text-red-700 dark:text-red-400">{error}</p>
          </div>
        </div>
      )}

      {success && (
        <div className="rounded-lg bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 p-4">
          <p className="text-sm text-green-700 dark:text-green-400">{success}</p>
        </div>
      )}

      {/* Worksheet form */}
      <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-6 space-y-6">
        {/* Metadata */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-gray-600 dark:text-gray-500 mb-1">
              Prepared by
            </label>
            <input
              type="text"
              disabled={isReadOnly}
              value={form.prepared_by}
              onChange={(e) => updateField('prepared_by', e.target.value)}
              placeholder="Operator name"
              className="w-full rounded-md border border-gray-300 dark:border-neutral-600 bg-white dark:bg-neutral-700 px-3 py-2 text-sm text-gray-900 dark:text-gray-100 disabled:opacity-60"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 dark:text-gray-500 mb-1">
              Research date
            </label>
            <input
              type="date"
              disabled={isReadOnly}
              value={form.research_date}
              onChange={(e) => updateField('research_date', e.target.value)}
              className="w-full rounded-md border border-gray-300 dark:border-neutral-600 bg-white dark:bg-neutral-700 px-3 py-2 text-sm text-gray-900 dark:text-gray-100 disabled:opacity-60"
            />
          </div>
        </div>

        {/* Linked audit reference */}
        <div>
          <label className="block text-xs font-medium text-gray-600 dark:text-gray-500 mb-1">
            Linked audit reference (optional — defaults to latest business-analysis audit)
          </label>
          <input
            type="text"
            disabled={isReadOnly}
            value={form.linked_audit_reference ?? ''}
            onChange={(e) => updateField('linked_audit_reference', e.target.value || null)}
            placeholder="maud-…"
            className="w-full rounded-md border border-gray-300 dark:border-neutral-600 bg-white dark:bg-neutral-700 px-3 py-2 text-sm text-gray-900 dark:text-gray-100 disabled:opacity-60"
          />
        </div>

        {/* Owner name */}
        <SourcedFieldEditor
          icon={<User className="w-4 h-4" />}
          label="Owner / contact name"
          field={form.owner_name}
          disabled={isReadOnly}
          placeholder="e.g. Maria Garcia (from the business About page)"
          onChange={(patch) => updateSourcedField('owner_name', patch)}
        />

        {/* Business email */}
        <SourcedFieldEditor
          icon={<Mail className="w-4 h-4" />}
          label="Business-published email"
          field={form.business_email}
          disabled={isReadOnly}
          placeholder="e.g. contact@business.com (from the business Contact page)"
          onChange={(patch) => updateSourcedField('business_email', patch)}
        />

        {/* Team signal */}
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-gray-500 dark:text-gray-500" />
            <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Team signal</label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pl-6">
            <div>
              <label className="block text-xs font-medium text-gray-600 dark:text-gray-500 mb-1">Value</label>
              <select
                disabled={isReadOnly}
                value={form.team_signal.value}
                onChange={(e) => updateTeamSignal({ value: e.target.value as TeamSignalValue })}
                className="w-full rounded-md border border-gray-300 dark:border-neutral-600 bg-white dark:bg-neutral-700 px-3 py-2 text-sm text-gray-900 dark:text-gray-100 disabled:opacity-60"
              >
                {TEAM_SIGNAL_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 dark:text-gray-500 mb-1">Confidence</label>
              <select
                disabled={isReadOnly}
                value={form.team_signal.source_confidence}
                onChange={(e) => updateTeamSignal({ source_confidence: e.target.value as SourceConfidence })}
                className="w-full rounded-md border border-gray-300 dark:border-neutral-600 bg-white dark:bg-neutral-700 px-3 py-2 text-sm text-gray-900 dark:text-gray-100 disabled:opacity-60"
              >
                {CONFIDENCE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="pl-6">
            <label className="block text-xs font-medium text-gray-600 dark:text-gray-500 mb-1">Quoted description (optional)</label>
            <input
              type="text"
              disabled={isReadOnly}
              value={form.team_signal.quoted_description ?? ''}
              onChange={(e) => updateTeamSignal({ quoted_description: e.target.value || null })}
              placeholder={`e.g. "Family-owned and operated since 1998"`}
              className="w-full rounded-md border border-gray-300 dark:border-neutral-600 bg-white dark:bg-neutral-700 px-3 py-2 text-sm text-gray-900 dark:text-gray-100 disabled:opacity-60"
            />
          </div>
          {form.team_signal.source_confidence !== 'unavailable' && (
            <div className="pl-6">
              <label className="block text-xs font-medium text-gray-600 dark:text-gray-500 mb-1">Source citation</label>
              <input
                type="text"
                disabled={isReadOnly}
                value={form.team_signal.source ?? ''}
                onChange={(e) => updateTeamSignal({ source: e.target.value || null })}
                placeholder="e.g. About page, GBP description"
                className="w-full rounded-md border border-gray-300 dark:border-neutral-600 bg-white dark:bg-neutral-700 px-3 py-2 text-sm text-gray-900 dark:text-gray-100 disabled:opacity-60"
              />
            </div>
          )}
        </div>

        {/* Preferred contact channel */}
        <SourcedFieldEditor
          icon={<MessageSquare className="w-4 h-4" />}
          label="Preferred contact channel"
          field={form.preferred_contact_channel}
          disabled={isReadOnly}
          placeholder="e.g. email, contact form, GBP messaging"
          onChange={(patch) => updateSourcedField('preferred_contact_channel', patch)}
        />

        {/* Researcher notes */}
        <div>
          <label className="block text-xs font-medium text-gray-600 dark:text-gray-500 mb-1">
            Researcher notes
          </label>
          <textarea
            disabled={isReadOnly}
            value={form.researcher_notes}
            onChange={(e) => updateField('researcher_notes', e.target.value)}
            placeholder="Notes about where information was found, what was not found, etc."
            rows={3}
            className="w-full rounded-md border border-gray-300 dark:border-neutral-600 bg-white dark:bg-neutral-700 px-3 py-2 text-sm text-gray-900 dark:text-gray-100 disabled:opacity-60"
          />
        </div>

        {/* Actions */}
        {!isReadOnly && (
          <div className="flex items-center gap-3 pt-2 border-t border-gray-200 dark:border-neutral-700">
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || !form.prepared_by}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Saving…' : 'Save worksheet'}
            </button>
            {/* Suggestions only — copies owner/contact name, business-published
                email, and a derived channel out of the Identity ledger. Owner
                phone is deliberately never copied (the worksheet forbids
                personal phone numbers); team signal stays operator-entered. */}
            <button
              type="button"
              onClick={handlePrefill}
              disabled={prefilling}
              title="Suggest owner name, business email, and preferred channel from the Identity evidence ledger"
              className="inline-flex items-center gap-1.5 rounded-md border border-gray-300 dark:border-neutral-600 px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-neutral-700 disabled:opacity-50"
            >
              <Wand2 className="w-4 h-4" />
              {prefilling ? 'Reading ledger…' : 'Prefill from identity evidence'}
            </button>
            {data && (
              <button
                type="button"
                onClick={handleDelete}
                disabled={deleting}
                className="inline-flex items-center gap-1.5 rounded-md border border-red-300 dark:border-red-700 px-4 py-2 text-sm font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" />
                {deleting ? 'Deleting…' : 'Delete'}
              </button>
            )}
            {data?.payload?.linked_audit_reference && (
              <a
                href={`/settings/admin/marketing-ops/campaigns/${campaignId}?tab=audits`}
                className="ml-auto inline-flex items-center gap-1 text-xs text-blue-600 dark:text-blue-400 hover:underline"
              >
                <ExternalLink className="w-3 h-3" />
                View linked audit
              </a>
            )}
          </div>
        )}
      </div>

      {/* Compose drawer — full fragment composer (readiness strip, analyst
          vs floor badges, per-campaign filter) for this campaign's prospect.
          Saves/sends write the prospect's communication events, so the
          communications timeline stays the single record. */}
      {composerOpen && campaign?.businessProspectId && (
        <ProspectComposerDrawer
          prospectId={campaign.businessProspectId}
          campaignId={campaignId}
          campaigns={composerCampaigns}
          onClose={() => setComposerOpen(false)}
          onSaved={(msg) => {
            setComposerOpen(false);
            setSuccess(msg);
            onRefresh?.();
          }}
        />
      )}
    </div>
  );
}

// ─── SourcedFieldEditor sub-component ────────────────────────────────────

interface SourcedFieldEditorProps {
  icon: React.ReactNode;
  label: string;
  field: SourcedField;
  disabled?: boolean;
  placeholder?: string;
  onChange: (patch: Partial<SourcedField>) => void;
}

function SourcedFieldEditor({ icon, label, field, disabled, placeholder, onChange }: SourcedFieldEditorProps) {
  const showValue = field.source_confidence !== 'unavailable';
  const showSource = field.source_confidence !== 'unavailable';

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <span className="text-gray-500 dark:text-gray-500">{icon}</span>
        <label className="text-sm font-medium text-gray-700 dark:text-gray-300">{label}</label>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pl-6">
        <div>
          <label className="block text-xs font-medium text-gray-600 dark:text-gray-500 mb-1">Confidence</label>
          <select
            disabled={disabled}
            value={field.source_confidence}
            onChange={(e) => {
              const conf = e.target.value as SourceConfidence;
              if (conf === 'unavailable') {
                onChange({ source_confidence: conf, value: null, source: null });
              } else {
                onChange({ source_confidence: conf });
              }
            }}
            className="w-full rounded-md border border-gray-300 dark:border-neutral-600 bg-white dark:bg-neutral-700 px-3 py-2 text-sm text-gray-900 dark:text-gray-100 disabled:opacity-60"
          >
            {CONFIDENCE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>
        {showValue && (
          <div>
            <label className="block text-xs font-medium text-gray-600 dark:text-gray-500 mb-1">Value</label>
            <input
              type="text"
              disabled={disabled}
              value={field.value ?? ''}
              onChange={(e) => onChange({ value: e.target.value || null })}
              placeholder={placeholder}
              className="w-full rounded-md border border-gray-300 dark:border-neutral-600 bg-white dark:bg-neutral-700 px-3 py-2 text-sm text-gray-900 dark:text-gray-100 disabled:opacity-60"
            />
          </div>
        )}
      </div>
      {showSource && (
        <div className="pl-6">
          <label className="block text-xs font-medium text-gray-600 dark:text-gray-500 mb-1">
            Source citation
            {field.source && /^Phone call /.test(field.source) && (
              <span className="ml-2 inline-flex items-center gap-1 rounded bg-blue-100 px-1.5 py-0.5 text-xs text-blue-700 dark:bg-blue-900/30 dark:text-blue-300" title="Confirmed via phone call">
                <svg className="h-3 w-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" /></svg>
                Phone
              </span>
            )}
          </label>
          <input
            type="text"
            disabled={disabled}
            value={field.source ?? ''}
            onChange={(e) => onChange({ source: e.target.value || null })}
            placeholder="e.g. About page, Contact page, GBP description"
            className="w-full rounded-md border border-gray-300 dark:border-neutral-600 bg-white dark:bg-neutral-700 px-3 py-2 text-sm text-gray-900 dark:text-gray-100 disabled:opacity-60"
          />
          {field.source_confidence === 'confirmed' && (!field.source || field.source.trim().length === 0) && (
            <p className="text-xs text-red-600 dark:text-red-400 mt-1">A confirmed field must include a source citation.</p>
          )}
        </div>
      )}
    </div>
  );
}
