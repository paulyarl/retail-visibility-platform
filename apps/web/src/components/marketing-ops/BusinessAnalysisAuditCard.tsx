'use client';

import { useEffect, useState } from 'react';
import { Flame, Globe, AlertTriangle, ShieldCheck, ShieldAlert, Copy, RefreshCw, CheckCircle2, MapPin, ExternalLink, Phone } from 'lucide-react';
import type { Audit } from '@/services/MarketingOpsService';
import marketingOpsService from '@/services/MarketingOpsService';
import directoryPresenceAdminService from '@/services/DirectoryPresenceAdminService';
import recoveryOpsService from '@/services/RecoveryOpsService';
import AuditImportMetadataBadge from './AuditImportMetadataBadge';
import OutreachProblemsSection from './OutreachProblemsSection';

// ─── Helpers (shared with CityAnalysisAuditCard — duplicated for isolation) ───

function scoreColor(score: number): string {
  if (score <= 3) return 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300';
  if (score <= 6) return 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300';
  if (score <= 8) return 'bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300';
  return 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300';
}

function confidenceColor(conf: string): string {
  if (conf === 'high') return 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300';
  if (conf === 'medium') return 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300';
  return 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300';
}

function tierColor(tier: string): string {
  if (tier === 'tier_1') return 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300';
  if (tier === 'tier_2') return 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300';
  return 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300';
}

function profileStatusColor(status: string): string {
  const s = status.toLowerCase();
  if (s === 'claimed') return 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300';
  if (s === 'likely_claimed') return 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300';
  if (s === 'unclaimed' || s === 'likely_unclaimed') return 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300';
  return 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300';
}

function websiteStatusColor(status: string): string {
  const s = status.toLowerCase();
  if (s === 'working') return 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300';
  if (s === 'broken') return 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300';
  if (s === 'none_found') return 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300';
  return 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300';
}

function operationalStatusColor(status: string): string {
  const s = status.toLowerCase();
  if (s === 'active') return 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300';
  if (s === 'inactive') return 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300';
  return 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300';
}

function identityColor(status: string): string {
  if (status === 'confirmed') return 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300';
  if (status === 'ambiguous') return 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300';
  return 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300';
}

function Badge({ children, cls }: { children: React.ReactNode; cls: string }) {
  return <span className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-medium ${cls}`}>{children}</span>;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="border-t border-gray-100 dark:border-gray-700 py-3">
      <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">{title}</h4>
      {children}
    </div>
  );
}

// Website fields arrive as tri-state strings ('yes'|'no'|'unable_to_verify')
// in the V2 audit schema — a raw truthiness check would render
// 'unable_to_verify' as "Yes". Normalize first.
function triState(v: boolean | string | null | undefined): 'yes' | 'no' | 'unknown' | null {
  if (v == null) return null;
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  const s = v.toLowerCase();
  if (s === 'yes' || s === 'true' || s === 'present') return 'yes';
  if (s === 'no' || s === 'false' || s === 'absent' || s === 'missing') return 'no';
  return 'unknown';
}

function YesNo({ v, label }: { v: boolean | string | null | undefined; label: string }) {
  const t = triState(v);
  if (t == null) return null;
  if (t === 'unknown') {
    return <Badge cls="bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300">{label}: {String(v).replace(/_/g, ' ')}</Badge>;
  }
  return <Badge cls={t === 'yes' ? 'bg-green-50 text-green-700 dark:bg-green-900/20 dark:text-green-400' : 'bg-red-50 text-red-700 dark:bg-red-900/20 dark:text-red-400'}>{label}: {t === 'yes' ? 'Yes' : 'No'}</Badge>;
}

function formatFee(fee: { minimum?: number | null; maximum?: number | null; currency?: string }): string {
  if (fee.minimum == null && fee.maximum == null) return '—';
  const cur = fee.currency || '$';
  if (fee.minimum != null && fee.maximum != null) return `${cur}${fee.minimum}–${cur}${fee.maximum}`;
  return `${cur}${fee.minimum ?? fee.maximum}`;
}

// ─── Component ──────────────────────────────────────────────────────────

interface BusinessAnalysisAuditCardProps {
  audit: Audit;
  campaignId: string;
  onSynced?: () => void;
  /** Non-primary sibling campaigns never seed — one seed per prospect lives
   *  on the primary sibling (the 'sibling' link role attaches this campaign
   *  to that seed). Disables the "Add to place listing" action. */
  isNonPrimarySibling?: boolean;
}

export default function BusinessAnalysisAuditCard({ audit, campaignId, onSynced, isNonPrimarySibling }: BusinessAnalysisAuditCardProps) {
  const [copied, setCopied] = useState(false);
  const [narrativeCopied, setNarrativeCopied] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState<string | null>(null);
  const [addingToPlace, setAddingToPlace] = useState(false);
  const [placeResult, setPlaceResult] = useState<{ publicUrl: string; seedId: string; created: boolean; seoEnriched: boolean; published: boolean } | null>(null);
  const [placeError, setPlaceError] = useState<string | null>(null);
  const [attrVerifyLoading, setAttrVerifyLoading] = useState(false);
  const [attrVerifyUrl, setAttrVerifyUrl] = useState<string | null>(null);
  const [attrVerifyError, setAttrVerifyError] = useState<string | null>(null);
  const [attrVerifyCopied, setAttrVerifyCopied] = useState(false);
  // Latest logged-call verdict on operating status. The Log Contact phone
  // flow records call_details.operating_status_confirmed; the log returns
  // newest-first so the first entry carrying a verdict wins — a live call
  // is fresher evidence than the audit's inferred status, either direction.
  const [opCallVerdict, setOpCallVerdict] = useState<boolean | null>(null);
  useEffect(() => {
    let cancelled = false;
    marketingOpsService.listOutreach(campaignId)
      .then((entries) => {
        if (cancelled) return;
        const latest = entries.find(
          (e) => e.call_details?.operating_status_confirmed === true
            || e.call_details?.operating_status_confirmed === false,
        );
        if (latest) setOpCallVerdict(latest.call_details!.operating_status_confirmed!);
      })
      .catch(() => { /* soft-fail — the audit-status gate still applies */ });
    return () => { cancelled = true; };
  }, [campaignId]);

  const d = (audit.audit_data ?? {}) as any;
  const meta = d.audit_metadata ?? {};
  const requested = meta.requested_business ?? {};
  const matched = meta.matched_business ?? {};
  const identityStatus = meta.identity_status ?? 'unknown';
  const identityConfidence = meta.identity_confidence ?? 'unknown';
  const limitations = meta.limitations ?? [];

  const google = d.platforms?.google ?? {};
  const yelp = d.platforms?.yelp ?? {};
  const facebook = d.platforms?.facebook ?? {};
  const reviewMetrics = d.combined_review_metrics ?? {};
  const website = d.website ?? {};
  const nap = d.nap_consistency ?? {};
  const themes = d.negative_review_themes ?? [];
  const examples = d.unanswered_negative_review_examples ?? [];
  const score = d.digital_opportunity_score?.score ?? 0;
  const classification = d.digital_opportunity_score?.classification ?? '';
  const components = d.digital_opportunity_score?.components ?? {};
  const highAttention = d.high_attention === true;
  const tier = d.recommended_tier ?? '';
  const fee = d.estimated_monthly_service_fee ?? {};
  // Platform Availability Verification — render-control records + coverage
  // (AUDIT_PLATFORM_AVAILABILITY_CONTROL_SPEC §7.4). `render_control_coverage`
  // is stamped server-side by applyRenderControlCoverageGate; fall back to
  // computing it here for audits imported before that gate shipped.
  const renderControls: any[] = Array.isArray(d.render_controls) ? d.render_controls : [];
  const coverage: { attempted: number; rendered: number; rate: number; tier_suppressed: boolean } | null = (() => {
    if (d.render_control_coverage) return d.render_control_coverage;
    if (renderControls.length === 0) return null;
    const attempted = renderControls.length;
    const rendered = renderControls.filter((rc: any) => rc?.control_rendered === true).length;
    return { attempted, rendered, rate: rendered / attempted, tier_suppressed: false };
  })();
  const dq = d.data_quality ?? {};
  const sources = d.sources ?? [];
  const operational = d.operational_status ?? {};
  const opStatus = operational.status ?? 'unable_to_verify';
  const opPhones = nap.phone_variations?.length
    ? nap.phone_variations
    : matched.phone
      ? [matched.phone]
      : requested.phone
        ? [requested.phone]
        : [];
  // 'active' and 'likely_active' both unblock seeding — likely_active means
  // the audit found operational evidence but nothing inside the recency
  // window, which is common for thin-footprint businesses. 'inactive' and
  // 'unable_to_verify' stay blocked pending phone verification — a logged
  // call with operating_status_confirmed overrides the audit either way.
  const auditStatusBlocked = opStatus === 'inactive' || opStatus === 'unable_to_verify';
  const isOperationalBlocked = opCallVerdict === true
    ? false
    : opCallVerdict === false
      ? true
      : auditStatusBlocked;

  // Sourced attribute chips (observed on profiles) + advisory recommendations
  const recAttrs: any[] = Array.isArray(d.recommended_attributes) ? d.recommended_attributes : [];
  const sourcedAttrs: { platform: string; label: string }[] = [];
  for (const [plat, block] of Object.entries((d.platforms ?? {}) as Record<string, any>)) {
    const attrs = (block as any)?.attributes;
    if (Array.isArray(attrs)) {
      for (const a of attrs) {
        const label = typeof a === 'string' ? a : a?.label ?? a?.key;
        if (label) sourcedAttrs.push({ platform: plat, label });
      }
    }
  }

  const attrStateColor = (state: string) => {
    if (state === 'not_observed') return 'bg-amber-50 text-amber-700 dark:bg-amber-900/20 dark:text-amber-300';
    if (state === 'verify_with_owner') return 'bg-purple-50 text-purple-700 dark:bg-purple-900/20 dark:text-purple-300';
    return 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300'; // unverifiable
  };

  const determinationColor = (det: string) => {
    if (det === 'business_specific_failure') return 'bg-red-50 text-red-700 dark:bg-red-900/20 dark:text-red-300';
    if (det === 'platform_available') return 'bg-green-50 text-green-700 dark:bg-green-900/20 dark:text-green-400';
    return 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-400';
  };

  const handleCopySummary = () => {
    const text = d.summary ?? `${requested.business_name ?? 'Business'} seek audit — score ${score}/10, tier ${tier}`;
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSync = async () => {
    setSyncing(true);
    setSyncResult(null);
    try {
      const report = await marketingOpsService.syncAuditToCampaign(campaignId, audit.id);
      if (report.skipped) {
        setSyncResult(`Skipped: ${report.skipReason ?? 'identity mismatch'}`);
      } else {
        const parts = [];
        if (report.fieldsSynced.length) parts.push(`${report.fieldsSynced.length} fields`);
        if (report.contactsSynced.length) parts.push(`${report.contactsSynced.length} contacts`);
        if (report.hotProspectMarked) parts.push('hot prospect');
        const target = report.syncedToPrimary ? ` to primary sibling ${report.campaignId}` : '';
        setSyncResult(`Synced${target}: ${parts.join(', ') || 'no changes'}`);
        onSynced?.();
      }
    } catch (e: any) {
      setSyncResult(`Error: ${e.message}`);
    } finally {
      setSyncing(false);
    }
  };

  const handleAddToPlace = async () => {
    setAddingToPlace(true);
    setPlaceResult(null);
    setPlaceError(null);
    try {
      const result = await directoryPresenceAdminService.createSeedFromCampaign(campaignId);
      setPlaceResult(result);
    } catch (e: any) {
      setPlaceError(e.message || 'Failed to add place listing');
    } finally {
      setAddingToPlace(false);
    }
  };

  // Mint (or reissue) the owner-facing attribute_verification intake link.
  // The owner picks which recommended attributes actually apply; confirmed
  // keys write onto the seed listing stamped as owner-intake sourced.
  const handleAttributeVerification = async () => {
    setAttrVerifyLoading(true);
    setAttrVerifyUrl(null);
    setAttrVerifyError(null);
    try {
      const result = await recoveryOpsService.reissueLink(campaignId, 'attribute_verification');
      setAttrVerifyUrl(result.url);
    } catch (e: any) {
      setAttrVerifyError(e.message || 'Failed to generate attribute verification link');
    } finally {
      setAttrVerifyLoading(false);
    }
  };

  return (
    <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 overflow-hidden">
      {/* Header: identity verification */}
      <div className="p-4 bg-gray-50 dark:bg-neutral-700/30">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
              {matched.business_name ?? requested.business_name ?? 'Business'}
            </h3>
            <Badge cls={identityColor(identityStatus)}>
              {identityStatus === 'confirmed' && <ShieldCheck className="inline h-2.5 w-2.5" />}
              {identityStatus === 'mismatched' && <ShieldAlert className="inline h-2.5 w-2.5" />}
              {' '}
              {identityStatus}
            </Badge>
            <span className="text-[10px] text-gray-400">confidence: {identityConfidence}</span>
            <AuditImportMetadataBadge audit={audit} />
          </div>
          <div className="flex items-center gap-1">
            <button onClick={handleCopySummary} className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-neutral-700">
              <Copy className="h-3 w-3" /> {copied ? 'Copied!' : 'Copy summary'}
            </button>
            <button
              onClick={handleSync}
              disabled={syncing}
              title={audit.inherited ? `Inherited audit — syncs onto the primary sibling campaign (${audit.campaign_id}), not this one` : undefined}
              className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-900/20 disabled:opacity-50"
            >
              {syncing ? <RefreshCw className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />} {audit.inherited ? 'Sync to primary' : 'Sync to campaign'}
            </button>
            <button
              onClick={handleAddToPlace}
              disabled={addingToPlace || identityStatus === 'mismatched' || placeResult != null || isOperationalBlocked || isNonPrimarySibling}
              title={
                isNonPrimarySibling
                  ? 'Cannot seed: this is a secondary sibling — the prospect\'s listing graduates from the primary sibling campaign (its secondary categories cover this sibling\'s shelf)'
                  : isOperationalBlocked
                  ? opCallVerdict === false
                    ? 'Cannot seed: a verification call reported the business as not operating'
                    : `Cannot seed: audit reports '${opStatus.replace(/_/g, ' ')}' — log a verification call (Log Contact → phone → operating status confirmed) first`
                  : placeResult != null
                    ? 'Already added to place listing'
                    : identityStatus === 'mismatched'
                      ? 'Cannot seed: identity mismatch'
                      : 'Create place listing (draft for review)'
              }
              className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-green-600 hover:bg-green-50 dark:text-green-400 dark:hover:bg-green-900/20 disabled:opacity-50 disabled:cursor-default"
            >
              {addingToPlace ? (
                <RefreshCw className="h-3 w-3 animate-spin" />
              ) : placeResult != null ? (
                <CheckCircle2 className="h-3 w-3" />
              ) : (
                <MapPin className="h-3 w-3" />
              )}
              {addingToPlace ? 'Adding...' : placeResult != null ? 'Added to place listing' : 'Add to place listing'}
            </button>
          </div>
        </div>
        {syncResult && (
          <p className="mt-2 text-xs text-gray-600 dark:text-gray-400">{syncResult}</p>
        )}
        {placeResult && (
          <p className="mt-2 text-xs text-green-600 dark:text-green-400 flex items-center gap-2 flex-wrap">
            <CheckCircle2 className="h-3 w-3" />
            {placeResult.created ? 'Added' : 'Already linked'}{placeResult.seoEnriched ? ' (SEO enriched)' : ''}:
            {placeResult.published && (
              <a href={placeResult.publicUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 underline hover:text-green-700">
                <ExternalLink className="h-3 w-3" /> {placeResult.publicUrl}
              </a>
            )}
            <a href={`/settings/admin/directory/presence-seeds/${placeResult.seedId}`} target="_blank" rel="noopener noreferrer" className="text-gray-500 hover:text-gray-700 underline ml-1">
              seed
            </a>
            {!placeResult.published && (
              <span className="text-amber-600 dark:text-amber-400 ml-1">
                · draft — review then publish
              </span>
            )}
          </p>
        )}
        {placeError && (
          <p className="mt-2 text-xs text-red-600 dark:text-red-400">{placeError}</p>
        )}
        <div className="mt-2 text-xs text-gray-500 dark:text-gray-400">
          <span className="text-gray-400">Requested:</span> {requested.business_name} · {requested.city}, {requested.state} · {requested.category}
        </div>
        {matched.business_name && matched.business_name !== requested.business_name && (
          <div className="mt-1 text-xs text-gray-500 dark:text-gray-400">
            <span className="text-gray-400">Matched:</span> {matched.business_name}
            {matched.category && ` · ${matched.category}`}
          </div>
        )}
      </div>

      {/* Identity warning banners */}
      {identityStatus === 'ambiguous' && (
        <div className="px-4 py-2 bg-amber-50 dark:bg-amber-900/20 border-b border-amber-200 dark:border-amber-700 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
          <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-0.5" />
          <span>The AI found multiple businesses matching this name. Verify this audit is about the correct business before relying on its data.</span>
        </div>
      )}
      {identityStatus === 'mismatched' && (
        <div className="px-4 py-2 bg-red-50 dark:bg-red-900/20 border-b border-red-200 dark:border-red-700 text-xs text-red-800 dark:text-red-300 flex items-start gap-2">
          <ShieldAlert className="h-4 w-4 flex-shrink-0 mt-0.5" />
          <span>This audit appears to be about a different business. Field sync was skipped.</span>
        </div>
      )}

      <div className="px-4 pb-4">
        {/* Detected Signals (Triage Engine Mapping) */}
        {Array.isArray(d.detected_signals) && d.detected_signals.length > 0 && (
          <Section title={`Detected Signals (${d.detected_signals.length})`}>
            <div className="flex flex-wrap gap-1.5">
              {d.detected_signals.map((entry: any) => {
                // Entries may be bare strings or contract-upgrade objects
                // ({code, narrative, …}) — migration 384 union schema.
                const code: string = typeof entry === 'string' ? entry : entry?.code ?? '';
                const narrative: string | null = typeof entry === 'object' && entry ? (entry.narrative ?? null) : null;
                const family = code.split('_')[0];
                const familyColors: Record<string, string> = {
                  RA: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300',
                  DS: 'bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300',
                  WC: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300',
                  CP: 'bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300',
                  VP: 'bg-teal-100 text-teal-800 dark:bg-teal-900/30 dark:text-teal-300',
                };
                return (
                  <span
                    key={code}
                    className={`inline-block rounded px-2 py-0.5 text-[10px] font-mono font-medium ${familyColors[family] ?? 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300'}`}
                    title={narrative ? `${code} — ${narrative}` : code}
                  >
                    {code}
                  </span>
                );
              })}
            </div>
            <p className="mt-1.5 text-[10px] text-gray-400">
              These signals feed the triage engine to auto-assign a playbook, archetype, and FITD offer.
            </p>
          </Section>
        )}

        {/* 2. Summary */}
        {d.summary && (
          <Section title="Summary">
            <p className="text-sm text-gray-700 dark:text-gray-300">{d.summary}</p>
          </Section>
        )}

        {/* 2b. Public Narrative (customer-facing description) */}
        {d.public_narrative && (
          <Section title="Public Narrative">
            <div className="flex items-start justify-between gap-2">
              <p className="text-sm text-gray-700 dark:text-gray-300 italic">{d.public_narrative}</p>
              <button
                onClick={() => {
                  navigator.clipboard.writeText(d.public_narrative);
                  setNarrativeCopied(true);
                  setTimeout(() => setNarrativeCopied(false), 2000);
                }}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-neutral-700 flex-shrink-0"
                title="Copy public narrative"
              >
                <Copy className="h-3 w-3" /> {narrativeCopied ? 'Copied!' : 'Copy'}
              </button>
            </div>
            <p className="mt-1 text-[10px] text-gray-400">Customer-facing description suitable for listings, receipts, and outreach.</p>
          </Section>
        )}

        {/* 2c. Operating Status Verification */}
        <Section title="Operating Status Verification">
          <div className="flex items-center gap-2 flex-wrap text-xs">
            <Badge cls={operationalStatusColor(opStatus)}>{opStatus.replace(/_/g, ' ')}</Badge>
            {operational.last_activity_date && (
              <span className="text-gray-500 dark:text-gray-400">Last evidence: {operational.last_activity_date}</span>
            )}
          </div>
          {operational.last_activity_evidence && (
            <p className="mt-1 text-xs text-gray-600 dark:text-gray-400">{operational.last_activity_evidence}</p>
          )}
          {(opStatus === 'inactive' || opStatus === 'unable_to_verify') && (
            <div className="mt-2 rounded bg-amber-50 dark:bg-amber-900/20 p-2 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-0.5" />
              <span>Do not proceed with listing or outreach work until operating status is confirmed by phone.</span>
            </div>
          )}
          {opPhones.length > 0 ? (
            <div className="mt-2">
              <span className="text-[10px] text-gray-400">Call to verify:</span>
              <div className="mt-1 flex flex-wrap gap-2">
                {opPhones.map((phone: string, i: number) => (
                  <a
                    key={i}
                    href={`tel:${phone.replace(/\D/g, '')}`}
                    className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs bg-blue-50 text-blue-700 hover:bg-blue-100 dark:bg-blue-900/20 dark:text-blue-300"
                    title={`Call ${phone}`}
                  >
                    <Phone className="h-3 w-3" /> {phone}
                  </a>
                ))}
              </div>
            </div>
          ) : (
            <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">No phone number available to verify operating status.</p>
          )}
        </Section>

        {/* 3. Platform ratings */}
        <Section title="Platform Ratings">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-gray-400">
                <th className="text-left py-1">Platform</th>
                <th className="text-left">Rating</th>
                <th className="text-left">Reviews</th>
                <th className="text-left">Response</th>
                <th className="text-left">Unanswered</th>
                <th className="text-left">Data</th>
              </tr>
            </thead>
            <tbody className="text-gray-700 dark:text-gray-300">
              {[
                { name: 'Google', p: google },
                { name: 'Yelp', p: yelp },
                { name: 'Facebook', p: facebook },
              ].map(({ name, p }) => (
                <tr key={name} className="border-t border-gray-50 dark:border-gray-700/50">
                  <td className="py-1 font-medium">{name}</td>
                  <td>{p.rating ?? '—'}</td>
                  <td>{p.total_reviews ?? '—'}</td>
                  <td>{p.observable_response_rate_percent != null ? `${p.observable_response_rate_percent}%` : '—'}</td>
                  <td>{p.observable_unanswered_reviews ?? '—'}</td>
                  <td>{p.data_status ? <Badge cls="bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-400">{p.data_status}</Badge> : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>

        {/* 3b. Platform availability — render-control outcomes.
             A platform is only marked unavailable when a gold-standard control
             rendered on it and the business's profile did not; otherwise the
             outcome is unable_to_verify with no signal. Surfacing this lets the
             operator see whether "not found" means "absent" or "couldn't load". */}
        {renderControls.length > 0 && (
          <Section title="Platform Availability (render control)">
            {coverage && (
              <div className="mb-2 flex items-center gap-2 flex-wrap text-xs">
                <Badge
                  cls={
                    coverage.tier_suppressed
                      ? 'bg-amber-50 text-amber-700 dark:bg-amber-900/20 dark:text-amber-300'
                      : 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-400'
                  }
                >
                  Coverage {coverage.rendered}/{coverage.attempted}
                </Badge>
                <span className="text-gray-600 dark:text-gray-400">
                  {coverage.tier_suppressed
                    ? 'Too few control profiles rendered to assess this business — tier suppressed.'
                    : `${Math.round(coverage.rate * 100)}% of control profiles rendered.`}
                </span>
              </div>
            )}
            <table className="w-full text-xs">
              <thead>
                <tr className="text-gray-400">
                  <th className="text-left py-1">Platform</th>
                  <th className="text-left">Business</th>
                  <th className="text-left">Control</th>
                  <th className="text-left">Determination</th>
                </tr>
              </thead>
              <tbody className="text-gray-700 dark:text-gray-300">
                {renderControls.map((rc: any, i: number) => (
                  <tr key={`${rc.platform}-${i}`} className="border-t border-gray-50 dark:border-gray-700/50">
                    <td className="py-1 font-medium">{rc.platform}</td>
                    <td>{rc.business_rendered ? 'rendered' : 'not rendered'}</td>
                    <td className="text-gray-500 dark:text-gray-400">
                      {rc.control_business
                        ? `${rc.control_business} — ${rc.control_rendered ? 'rendered' : 'not rendered'}`
                        : 'no control'}
                    </td>
                    <td>
                      <Badge cls={determinationColor(rc.determination)}>
                        {String(rc.determination ?? '').replace(/_/g, ' ')}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {renderControls.some((rc: any) => rc.access_barrier && rc.access_barrier !== 'none') && (
              <p className="mt-1 text-[10px] text-gray-400">
                Access barriers:{' '}
                {Array.from(
                  new Set(
                    renderControls
                      .filter((rc: any) => rc.access_barrier && rc.access_barrier !== 'none')
                      .map((rc: any) => `${rc.platform}=${rc.access_barrier}`),
                  ),
                ).join(', ')}
              </p>
            )}
          </Section>
        )}

        {/* 4. GBP assessment (Google-specific fields) */}
        <Section title="Google Business Profile">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {google.profile_status && <Badge cls={profileStatusColor(google.profile_status)}>{google.profile_status.replace(/_/g, ' ')}</Badge>}
            {google.primary_category && <Badge cls="bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-400">{google.primary_category}</Badge>}
          </div>
          {google.additional_categories?.length > 0 && (
            <div className="mt-1 flex flex-wrap gap-1">
              {google.additional_categories.map((c: string, i: number) => <Badge key={i} cls="bg-gray-50 text-gray-500 dark:bg-gray-700/50 dark:text-gray-400">{c}</Badge>)}
            </div>
          )}
          {(google.displayed_name || google.displayed_address || google.displayed_phone || google.displayed_website) && (
            <div className="mt-2 text-xs text-gray-600 dark:text-gray-400 space-y-0.5">
              {google.displayed_name && <div><span className="text-gray-400">Displayed:</span> {google.displayed_name}</div>}
              {google.displayed_address && <div><span className="text-gray-400">Address:</span> {google.displayed_address}</div>}
              {google.displayed_phone && <div><span className="text-gray-400">Phone:</span> {google.displayed_phone}</div>}
              {google.displayed_website && <div><span className="text-gray-400">Website:</span> {google.displayed_website}</div>}
            </div>
          )}
          {google.profile_issues?.length > 0 && (
            <ul className="mt-1 text-xs text-amber-700 dark:text-amber-400 list-disc list-inside">
              {google.profile_issues.map((issue: string, i: number) => <li key={i}>{issue}</li>)}
            </ul>
          )}
        </Section>

        {/* 4b. Profile attributes — sourced chips + advisory recommendations */}
        {(sourcedAttrs.length > 0 || recAttrs.length > 0) && (
          <Section title="Profile Attributes">
            {sourcedAttrs.length > 0 && (
              <div className="mb-2">
                <span className="text-[10px] text-gray-400">Observed on profiles (owner-selected):</span>
                <div className="mt-1 flex flex-wrap gap-1">
                  {sourcedAttrs.map((a, i) => (
                    <Badge key={i} cls="bg-green-50 text-green-700 dark:bg-green-900/20 dark:text-green-400">
                      {a.label} <span className="text-gray-400">· {a.platform}</span>
                    </Badge>
                  ))}
                </div>
              </div>
            )}
            {recAttrs.length > 0 && (
              <div>
                <span className="text-[10px] text-gray-400">Recommended (advisory — not evidence the chip is enabled):</span>
                <div className="mt-1 space-y-1.5">
                  {recAttrs.map((r: any, i: number) => (
                    <div key={i} className="flex items-center gap-2 flex-wrap text-xs">
                      <Badge cls="bg-blue-50 text-blue-700 dark:bg-blue-900/20 dark:text-blue-300">{r.label ?? r.key}</Badge>
                      {r.platform && <span className="text-gray-400">{r.platform}</span>}
                      {r.current_state && <Badge cls={attrStateColor(r.current_state)}>{r.current_state.replace(/_/g, ' ')}</Badge>}
                      {r.basis && <span className="text-[10px] text-gray-400">{r.basis.replace(/_/g, ' ')}</span>}
                      {r.rationale && <span className="text-gray-500 dark:text-gray-400">{r.rationale}</span>}
                    </div>
                  ))}
                </div>
                <div className="mt-2 flex items-center gap-2 flex-wrap">
                  <button
                    onClick={handleAttributeVerification}
                    disabled={attrVerifyLoading}
                    className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-purple-700 hover:bg-purple-50 dark:text-purple-300 dark:hover:bg-purple-900/20 disabled:opacity-50"
                    title="Mint an owner-facing intake link — the owner confirms which recommended attributes apply"
                  >
                    {attrVerifyLoading ? <RefreshCw className="h-3 w-3 animate-spin" /> : <ShieldCheck className="h-3 w-3" />}
                    Send attribute verification link
                  </button>
                  {attrVerifyUrl && (
                    <>
                      <a href={attrVerifyUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 text-xs text-blue-600 dark:text-blue-400 underline">
                        <ExternalLink className="h-3 w-3" /> owner link
                      </a>
                      <button
                        onClick={() => {
                          navigator.clipboard.writeText(attrVerifyUrl);
                          setAttrVerifyCopied(true);
                          setTimeout(() => setAttrVerifyCopied(false), 2000);
                        }}
                        className="inline-flex items-center gap-1 text-xs text-gray-500 hover:text-gray-700 dark:text-gray-400"
                      >
                        <Copy className="h-3 w-3" /> {attrVerifyCopied ? 'Copied!' : 'Copy'}
                      </button>
                    </>
                  )}
                  {attrVerifyError && <span className="text-xs text-red-600 dark:text-red-400">{attrVerifyError}</span>}
                </div>
                <p className="mt-1 text-[10px] text-gray-400">
                  Owner confirms which apply — confirmed attributes are written to the seed listing as owner-intake sourced. Recommendations also surface in the seed editor&apos;s attribute picker.
                </p>
              </div>
            )}
          </Section>
        )}

        {/* 5. Website assessment */}
        <Section title="Website">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {website.status && <Badge cls={websiteStatusColor(website.status)}>{website.status.replace(/_/g, ' ')}</Badge>}
            {website.mobile_friendly && <Badge cls="bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300">Mobile: {website.mobile_friendly}</Badge>}
            <YesNo v={website.https} label="HTTPS" />
            <YesNo v={website.contact_information_visible} label="Contact info" />
            <YesNo v={website.click_to_call_available} label="Click-to-call" />
            <YesNo v={website.call_to_action_present} label="CTA" />
            <YesNo v={website.service_information_present} label="Service info" />
            <YesNo v={website.location_information_present} label="Location info" />
          </div>
          {website.url && (
            <a href={website.url} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs text-blue-600 dark:text-blue-400 hover:underline">
              <Globe className="h-3 w-3" /> {website.url}
            </a>
          )}
          {website.issues?.length > 0 && (
            <ul className="mt-1 text-xs text-gray-500 dark:text-gray-400 list-disc list-inside">
              {website.issues.map((issue: string, i: number) => <li key={i}>{issue}</li>)}
            </ul>
          )}
          {website.conversion_opportunities?.length > 0 && (
            <div className="mt-1">
              <span className="text-[10px] text-gray-400">Conversion opportunities:</span>
              <ul className="text-xs text-gray-600 dark:text-gray-400 list-disc list-inside">
                {website.conversion_opportunities.map((opp: string, i: number) => <li key={i}>{opp}</li>)}
              </ul>
            </div>
          )}
        </Section>

        {/* 6. NAP consistency */}
        <Section title="NAP Consistency">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {nap.overall_status && <Badge cls={nap.overall_status === 'consistent' ? 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300' : 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300'}>{nap.overall_status.replace(/_/g, ' ')}</Badge>}
          </div>
          {(nap.canonical_name || nap.canonical_address || nap.canonical_phone) && (
            <div className="mt-2 text-xs text-gray-600 dark:text-gray-400 space-y-0.5">
              {nap.canonical_name && <div><span className="text-gray-400">Canonical name:</span> {nap.canonical_name}</div>}
              {nap.canonical_address && <div><span className="text-gray-400">Canonical address:</span> {nap.canonical_address}</div>}
              {nap.canonical_phone && <div><span className="text-gray-400">Canonical phone:</span> {nap.canonical_phone}</div>}
            </div>
          )}
          {(nap.name_variations?.length || nap.address_variations?.length || nap.phone_variations?.length) ? (
            <details className="mt-1">
              <summary className="cursor-pointer text-xs text-blue-600 dark:text-blue-400">Variations</summary>
              <div className="mt-1 text-xs text-gray-600 dark:text-gray-400 space-y-0.5">
                {nap.name_variations?.length > 0 && <div><span className="text-gray-400">Name:</span> {nap.name_variations.join('; ')}</div>}
                {nap.address_variations?.length > 0 && <div><span className="text-gray-400">Address:</span> {nap.address_variations.join('; ')}</div>}
                {nap.phone_variations?.length > 0 && <div><span className="text-gray-400">Phone:</span> {nap.phone_variations.join('; ')}</div>}
              </div>
            </details>
          ) : null}
          {nap.material_issues?.length > 0 && (
            <ul className="mt-1 text-xs text-amber-700 dark:text-amber-400 list-disc list-inside">
              {nap.material_issues.map((issue: string, i: number) => <li key={i}>{issue}</li>)}
            </ul>
          )}
        </Section>

        {/* 7. Combined review metrics */}
        <Section title="Combined Review Metrics">
          <div className="flex flex-wrap gap-3 text-xs text-gray-700 dark:text-gray-300">
            <span>Total: {reviewMetrics.observable_total_reviews ?? '—'}</span>
            <span>With response: {reviewMetrics.observable_reviews_with_response ?? '—'}</span>
            <span>Unanswered: {reviewMetrics.observable_unanswered_reviews ?? '—'}</span>
            <span>Neg unanswered: {reviewMetrics.observable_unanswered_negative_reviews ?? '—'}</span>
            <span>Response rate: {reviewMetrics.observable_response_rate_percent != null ? `${reviewMetrics.observable_response_rate_percent}%` : '—'}</span>
            <span>Unanswered rate: {reviewMetrics.observable_unanswered_rate_percent != null ? `${reviewMetrics.observable_unanswered_rate_percent}%` : '—'}</span>
            {reviewMetrics.counts_complete != null && <Badge cls="bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-400">Counts: {reviewMetrics.counts_complete ? 'complete' : 'partial'}</Badge>}
          </div>
        </Section>

        {/* 8. Unanswered negative review examples */}
        {examples.length > 0 && (
          <Section title="Unanswered Negative Review Examples">
            <div className="space-y-1.5">
              {examples.slice(0, 3).map((ex: any, i: number) => (
                <div key={i} className="rounded border border-gray-100 dark:border-gray-700 p-2 text-xs">
                  <div className="flex items-center gap-2 text-gray-500 dark:text-gray-400">
                    <span>{ex.platform}</span>
                    <span>·</span>
                    <span>{ex.rating}★</span>
                    {ex.date && <><span>·</span><span>{ex.date}</span></>}
                  </div>
                  <p className="mt-1 text-gray-700 dark:text-gray-300">{ex.complaint_summary}</p>
                  <div className="mt-1 text-[10px] text-gray-400">
                    Response: {ex.response_status ?? '—'} · Verification: {ex.verification_status ?? '—'}
                  </div>
                </div>
              ))}
            </div>
          </Section>
        )}

        {/* 9. Negative review themes */}
        {themes.length > 0 && (
          <Section title="Negative Review Themes">
            <div className="space-y-1">
              {themes.map((t: any, i: number) => (
                <div key={i} className="text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-gray-700 dark:text-gray-300">{t.theme}</span>
                    {t.observed_frequency && <Badge cls="bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-400">{t.observed_frequency}</Badge>}
                    {t.supporting_review_count != null && <span className="text-[10px] text-gray-400">({t.supporting_review_count} reviews)</span>}
                  </div>
                  {t.summary && <p className="text-gray-500 dark:text-gray-400">{t.summary}</p>}
                </div>
              ))}
            </div>
          </Section>
        )}

        {/* 10. Digital opportunity score */}
        <Section title="Digital Opportunity Score">
          <div className="flex items-center gap-3">
            <Badge cls={scoreColor(score)}>{score}/10</Badge>
            <span className="text-xs text-gray-600 dark:text-gray-400">{classification}</span>
          </div>
          {components && Object.keys(components).length > 0 && (
            <div className="mt-2 space-y-1">
              {Object.entries(components).map(([key, val]) => (
                <div key={key} className="flex items-center gap-2 text-xs">
                  <span className="text-gray-500 dark:text-gray-400 capitalize w-44 truncate">{key.replace(/_/g, ' ')}:</span>
                  <div className="flex-1 h-1.5 rounded-full bg-gray-200 dark:bg-gray-700 overflow-hidden">
                    <div className="h-full bg-blue-500" style={{ width: `${Math.min(100, (val as number) * 10)}%` }} />
                  </div>
                  <span className="text-gray-600 dark:text-gray-400 w-6 text-right">{val as number}</span>
                </div>
              ))}
            </div>
          )}
          {d.digital_opportunity_score?.rationale && (
            <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">{d.digital_opportunity_score.rationale}</p>
          )}
        </Section>

        {/* 11. High-attention */}
        <Section title="High Attention">
          {highAttention ? (
            <span title={(d.high_attention_reasons ?? []).join('\n')} className="inline-flex items-center gap-1">
              <Badge cls="bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300">
                <Flame className="inline h-2.5 w-2.5" /> High Attention
              </Badge>
            </span>
          ) : (
            <span className="text-xs text-gray-400">Not flagged</span>
          )}
          {d.high_attention_reasons?.length > 0 && (
            <ul className="mt-1 text-xs text-gray-500 dark:text-gray-400 list-disc list-inside">
              {d.high_attention_reasons.map((r: string, i: number) => <li key={i}>{r}</li>)}
            </ul>
          )}
        </Section>

        {/* 12. Recommended tier */}
        <Section title="Recommended Tier">
          <div className="flex items-center gap-2 flex-wrap text-xs">
            {tier ? (
              <>
                <Badge cls={tierColor(tier)}>{tier.replace(/_/g, ' ')}</Badge>
                <span className="text-gray-600 dark:text-gray-400">Fee: {formatFee(fee)}</span>
              </>
            ) : (
              // §6.4 — the tier/fee are suppressed when the render-control
              // coverage is too low for the assessment to be meaningful.
              <span className="text-amber-700 dark:text-amber-400">
                Tier suppressed
                {coverage
                  ? ` — only ${coverage.rendered}/${coverage.attempted} control profiles rendered`
                  : ' — not emitted by the audit'}
                .
              </span>
            )}
          </div>
          {d.tier_rationale && <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{d.tier_rationale}</p>}
          {d.recommended_services?.length > 0 && (
            <div className="mt-1 flex flex-wrap gap-1">
              {d.recommended_services.map((s: string, i: number) => <Badge key={i} cls="bg-blue-50 text-blue-700 dark:bg-blue-900/20 dark:text-blue-300">{s}</Badge>)}
            </div>
          )}
        </Section>

        {/* 12b. Outreach ammunition — problem → solution pairs from the audit.
             Present on audits produced under the outreach_problems contract
             (Triage & Repair Outreach Problems spec §5.2). Per-line "Use as
             opener" seeds the Openers workspace with the problem as
             primary_angle. */}
        {Array.isArray(d.outreach_problems) && d.outreach_problems.length > 0 && (
          <Section title="Outreach Ammunition">
            <OutreachProblemsSection
              problems={d.outreach_problems}
              onUseAsOpener={async (line, problem) => {
                const result = await marketingOpsService.createOpenerFromBriefing({
                  campaign_id: campaignId,
                  opener_text: line,
                  primary_angle: problem,
                  source_briefing: 'business_audit',
                  execution_id: (audit as any).execution_id ?? undefined,
                });
                const issues = (result as any)?.qualityGate?.issues ?? (result as any)?.quality_gate_issues;
                return { warnings: Array.isArray(issues) && issues.length > 0 ? issues : undefined };
              }}
            />
          </Section>
        )}

        {/* 12c. Benefits — the upside counterpart to the outreach ammunition;
             owner-speakable benefit lines from the audit's Operator Benefits
             directive. Same level as Outreach Ammunition in the briefing. */}
        {Array.isArray(d.benefits) && d.benefits.length > 0 && (
          <Section title="Benefits">
            <ul className="text-xs text-gray-600 dark:text-gray-400 list-disc list-inside space-y-0.5">
              {d.benefits.map((b: string, i: number) => <li key={i}>{b}</li>)}
            </ul>
          </Section>
        )}

        {/* 13. Data quality */}
        <Section title="Data Quality">
          <div className="flex items-center gap-2 mb-2">
            {dq.confidence && <Badge cls={confidenceColor(dq.confidence)}>Confidence: {dq.confidence}</Badge>}
          </div>
          {dq.verified_fields?.length > 0 && (
            <div className="mb-1">
              <span className="text-[10px] text-green-600 dark:text-green-400">Verified:</span>
              <div className="flex flex-wrap gap-1 mt-0.5">
                {dq.verified_fields.map((f: string) => <Badge key={f} cls="bg-green-50 text-green-700 dark:bg-green-900/20 dark:text-green-400">{f}</Badge>)}
              </div>
            </div>
          )}
          {dq.unavailable_fields?.length > 0 && (
            <div className="mb-1">
              <span className="text-[10px] text-red-600 dark:text-red-400">Unavailable:</span>
              <div className="flex flex-wrap gap-1 mt-0.5">
                {dq.unavailable_fields.map((f: string) => <Badge key={f} cls="bg-red-50 text-red-700 dark:bg-red-900/20 dark:text-red-400">{f}</Badge>)}
              </div>
            </div>
          )}
          {dq.conflicts?.length > 0 && (
            <div className="mb-1">
              <span className="text-[10px] text-amber-600 dark:text-amber-400">Conflicts:</span>
              <ul className="text-xs text-amber-700 dark:text-amber-400 list-disc list-inside">
                {dq.conflicts.map((c: string, i: number) => <li key={i}>{c}</li>)}
              </ul>
            </div>
          )}
          {dq.limitations?.length > 0 && (
            <ul className="mt-1 text-xs text-gray-500 dark:text-gray-400 list-disc list-inside">
              {dq.limitations.map((l: string, i: number) => <li key={i}>{l}</li>)}
            </ul>
          )}
        </Section>

        {/* 14. Sources */}
        {sources.length > 0 && (
          <Section title="Sources">
            <div className="space-y-0.5">
              {sources.map((s: any, i: number) => (
                <div key={i} className="text-xs text-gray-600 dark:text-gray-400">
                  <span className="font-medium">{s.platform}</span>
                  {s.source_type && <span className="text-gray-400"> · {s.source_type}</span>}
                  {s.url && <a href={s.url} target="_blank" rel="noopener noreferrer" className="ml-1 text-blue-600 dark:text-blue-400 hover:underline">{s.url}</a>}
                  {s.accessed_date && <span className="text-gray-400"> · {s.accessed_date}</span>}
                </div>
              ))}
            </div>
          </Section>
        )}

        {/* Audit metadata limitations */}
        {limitations.length > 0 && (
          <Section title="Audit Limitations">
            <ul className="text-xs text-gray-500 dark:text-gray-400 list-disc list-inside">
              {limitations.map((l: string, i: number) => <li key={i}>{l}</li>)}
            </ul>
          </Section>
        )}

        {/* Footer */}
        <div className="border-t border-gray-100 dark:border-gray-700 pt-2 text-[10px] text-gray-400">
          Audit created: {new Date(audit.created_at).toLocaleString()} · Platform: {audit.platform}
        </div>
      </div>
    </div>
  );
}
