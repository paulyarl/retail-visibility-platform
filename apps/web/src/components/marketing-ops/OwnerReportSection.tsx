'use client';

/**
 * OwnerReportSection — the campaign-panel home of the Business Visibility
 * Report (spec §5.5a). Lives on the campaign because each sibling is
 * self-aware of its own chapter — seeds are not.
 *
 * Controls per spec §5.4:
 *   - Composite preview — renders exactly what the recipient will see for
 *     the current chapter/tier/page-plan selection
 *   - Chapter checkboxes — default = THIS campaign's chapter; siblings one
 *     click away
 *   - Include-detailed-page-plan toggle — default off (signed into the link)
 *   - Per-channel share — one mkt_prospect_report_links row per click:
 *     Email / Text / Social / Print QR (in_person)
 *   - Copy link / Copy text / Download PDF — reuse the minted code
 *
 * A free-tier link leads with the selected chapter list but renders only
 * chapter 1 + locked teasers — "the rest is in the full assessment" is the
 * upsell surface, not a panel surprise.
 */

import { useEffect, useRef, useState } from 'react';
import {
  Copy,
  Download,
  EyeOff,
  Flame,
  Loader2,
  Mail,
  MessageSquare,
  Printer,
  RefreshCw,
  Share2,
  Smartphone,
} from 'lucide-react';
import marketingOpsService, {
  Audit,
  CampaignDetail,
  ProspectReportChannel,
  ProspectReportShare,
} from '@/services/MarketingOpsService';
import { ProspectReport } from '@/services/ProspectReportPublicService';
import ProspectReportView from './ProspectReportView';
import CollapsiblePanel from './CollapsiblePanel';

interface OwnerReportSectionProps {
  campaign: CampaignDetail;
}

// Reportable-audit gate — mirrors the server's auditIsReportable:
// only business_analysis / website_positioning rows can produce chapters,
// and derivation/queue stubs (audit_metadata.source) are triage signal
// carriers, not audits. The detail payload's `audits` already covers the
// visible surface — getCampaign includes this campaign's own rows plus the
// primary sibling's (inherited) for empty secondary siblings.
const REPORTABLE_AUDIT_PLATFORMS = new Set(['business_analysis', 'website_positioning']);
const STUB_AUDIT_SOURCES = new Set([
  'manual_queue',
  'queue_promotion',
  'derived_from_parent',
  'derived_from_city_scan',
  'discovery_scan',
]);

export function surfaceHasReportableAudit(
  audits: CampaignDetail['audits'],
): boolean {
  return (audits ?? []).some(
    (a) =>
      REPORTABLE_AUDIT_PLATFORMS.has(a.platform) &&
      a.audit_data != null &&
      typeof a.audit_data === 'object' &&
      !STUB_AUDIT_SOURCES.has(a.audit_data?.audit_metadata?.source),
  );
}

/**
 * Fetch gate — the /prospect-report probe is only skippable when the payload
 * proves no chapter can be produced. The server-stamped flags are decisive:
 * a reportable audit ANYWHERE in the prospect group (hasAudit own rows,
 * siblingHasAudit group-wide) means a sibling can produce a chapter → probe
 * regardless of which sibling it lives on; both explicitly false → the 404
 * is certain → skip. When the flags are absent (older payload, probe
 * failure, non-business scope) fall back to the visible audit rows: stub-only
 * + a complete surface (no prospect group or hasSiblings === false) → skip,
 * otherwise probe.
 */
export function canSkipProspectReportProbe(
  campaign: Pick<
    CampaignDetail,
    'audits' | 'businessProspectId' | 'hasSiblings' | 'hasAudit' | 'siblingHasAudit'
  >,
): boolean {
  if (campaign.hasAudit === true || campaign.siblingHasAudit === true) return false;
  if (campaign.hasAudit === false && campaign.siblingHasAudit === false) return true;
  if (campaign.audits === undefined) return false;
  if (surfaceHasReportableAudit(campaign.audits)) return false;
  return !campaign.businessProspectId || campaign.hasSiblings === false;
}

const CHAPTER_LABELS: Record<string, string> = {
  website: 'Website story',
  repair: 'Public profiles',
  drift: 'Listing consistency',
  cta: 'Calls to action',
  reviews: 'Reviews',
  recovery: 'Review recovery',
  products: 'Product visibility',
  presence: 'Profile presence',
};



const CHANNEL_BUTTONS: { channel: ProspectReportChannel; label: string; icon: typeof Mail }[] = [
  { channel: 'email', label: 'Email', icon: Mail },
  { channel: 'text', label: 'Text', icon: Smartphone },
  { channel: 'social', label: 'Social', icon: Share2 },
  { channel: 'in_person', label: 'Print QR', icon: Printer },
];

export default function OwnerReportSection({ campaign }: OwnerReportSectionProps) {
  const [preview, setPreview] = useState<{ report: ProspectReport; available: string[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [chapters, setChapters] = useState<string[]>(['website']);
  const [tier, setTier] = useState<'free' | 'full' | 'internal'>('free');
  const [includePagePlan, setIncludePagePlan] = useState(false);
  const [shares, setShares] = useState<Partial<Record<ProspectReportChannel, ProspectReportShare>>>({});
  const [sharingChannel, setSharingChannel] = useState<ProspectReportChannel | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const available = preview?.available ?? ['website'];

  // The latest real business_analysis audit on the visible surface —
  // controlling pin first, then newest (resolveProspectSignals' ordering).
  // Source of the internal score strip; 'internal' preview mode only.
  const scoredAudit = [...(campaign.audits ?? [])]
    .filter(
      (a) =>
        a.platform === 'business_analysis' &&
        a.audit_data != null &&
        typeof a.audit_data === 'object' &&
        !STUB_AUDIT_SOURCES.has(a.audit_data?.audit_metadata?.source),
    )
    .sort((a, b) =>
      (b.is_controlling ? 1 : 0) - (a.is_controlling ? 1 : 0) ||
      b.created_at.localeCompare(a.created_at),
    )[0];

  // 'internal' requests the full report — the score strip is appended
  // around the recipient frame, never inside the sent payload.
  const apiTier = tier === 'free' ? 'free' : 'full';

  const loadPreview = async (sel = chapters, t = tier, pp = includePagePlan) => {
    setLoading(true);
    setError(null);
    const res = await marketingOpsService.getProspectReport(campaign.id, {
      chapters: sel,
      tier: t === 'free' ? 'free' : 'full',
      includePagePlan: pp,
    });
    if (!res) {
      setError('No reportable audit on file yet — run the positioning audit first.');
      setPreview(null);
    } else {
      setPreview({ report: res.report, available: res.available_chapters });
    }
    setLoading(false);
  };

  // Initial load — defaults reflect what CAN be shared (available_chapters).
  useEffect(() => {
    void (async () => {
      // The detail payload usually knows the answer already — a stub-only /
      // audit-less surface with no sibling blind spot means /prospect-report
      // 404s by design, so skip the doomed probe (see canSkipProspectReportProbe).
      if (canSkipProspectReportProbe(campaign)) {
        setLoading(false);
        return;
      }
      setLoading(true);
      const res = await marketingOpsService.getProspectReport(campaign.id, {
        tier: tier === 'free' ? 'free' : 'full',
      });
      if (res) {
        setPreview({ report: res.report, available: res.available_chapters });
        // Default = THIS campaign's own chapter(s) — the audit rows it
        // produced (chapter_campaigns attribution; §5.5a). A campaign with
        // no chapter-owning audit (e.g. a derived sibling) falls back to
        // every available chapter so the section is still useful.
        const own = res.available_chapters.filter(
          (c) => res.chapter_campaigns[c] === campaign.id,
        );
        setChapters(own.length > 0 ? own : res.available_chapters);
      }
      // No reportable audit → section renders nothing (silent).
      setLoading(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaign.id, campaign.audits, campaign.hasSiblings, campaign.hasAudit, campaign.siblingHasAudit]);

  // Selection changes re-render the recipient view — the preview always
  // shows exactly what the signed link will render (§5.4).
  const firstSelectionChange = useRef(true);
  const selectionKey = `${chapters.join(',')}|${tier}|${includePagePlan}`;
  useEffect(() => {
    if (firstSelectionChange.current) {
      firstSelectionChange.current = false;
      return;
    }
    void loadPreview(chapters, tier, includePagePlan);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectionKey]);

  const refreshPreview = () => loadPreview();

  const share = async (channel: ProspectReportChannel) => {
    setSharingChannel(channel);
    setError(null);
    try {
      const res = await marketingOpsService.getProspectReportShare(campaign.id, {
        chapters,
        // 'internal' is a preview-only lens — a share minted while viewing
        // it sends the full diagnostic, never the scores.
        tier: tier === 'free' ? 'free' : 'full',
        channel,
        includePagePlan,
      });
      setShares((prev) => ({ ...prev, [channel]: res }));
    } catch (e: any) {
      setError(e?.message || 'Failed to create share link');
    }
    setSharingChannel(null);
  };

  // Preview PDF — mints a preview-flagged link row (the QR resolves so the
  // artifact is exact) but never counts as delivery: scans attribute to the
  // prospect_report_preview surface and tenant ready-detection skips it.
  const previewPdf = async () => {
    setSharingChannel('in_person');
    setError(null);
    try {
      const res = await marketingOpsService.getProspectReportShare(campaign.id, {
        chapters,
        tier: tier === 'free' ? 'free' : 'full',
        channel: 'in_person',
        includePagePlan,
        preview: true,
      });
      window.open(res.pdf_url, '_blank', 'noopener,noreferrer');
    } catch (e: any) {
      setError(e?.message || 'Failed to build preview PDF');
    }
    setSharingChannel(null);
  };

  const copy = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  const copyText = async (shareUrl: string) => {
    const lead = preview?.report.short_version.lead;
    const name = preview?.report.business_name || campaign.business_name;
    const text = `${name ?? 'Your business'} — we put together a report on your web presence. ${lead ? `${lead} ` : ''}See the full picture here: ${shareUrl}`;
    await copy('text', text);
  };

  const emailShare = shares.email;
  const qrShare = shares.in_person;

  // Silent when nothing reportable exists yet — the card appears on the
  // overview the moment any sibling audit can produce a chapter (§5.5a —
  // mounted stage-independently; a Seed-stage A5 with no visible triage UI
  // still has its report home here).
  if (!preview) return null;

  return (
    <CollapsiblePanel
      icon={<MessageSquare className="w-5 h-5 text-sky-500" />}
      title="Owner Report"
      subtitle="The shareable Business Visibility Report — what the owner sees for the selected chapters."
      headerRight={
        <button
          onClick={refreshPreview}
          disabled={loading}
          className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-sky-700 dark:text-sky-300 hover:bg-sky-100/70 dark:hover:bg-sky-900/30 rounded-md disabled:opacity-50"
        >
          {loading ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
          Refresh preview
        </button>
      }
    >
      <div className="space-y-3">
      {/* Selection controls */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          {available.map((c) => (
            <label key={c} className="inline-flex items-center gap-1 text-xs text-gray-700 dark:text-gray-300">
              <input
                type="checkbox"
                checked={chapters.includes(c)}
                onChange={(e) => {
                  const next = e.target.checked
                    ? [...chapters, c]
                    : chapters.filter((x) => x !== c);
                  setChapters(next);
                }}
                className="rounded border-gray-300"
              />
              {CHAPTER_LABELS[c] ?? c}
            </label>
          ))}
        </div>
        <label className="inline-flex items-center gap-1.5 text-xs text-gray-700 dark:text-gray-300">
          <input
            type="checkbox"
            checked={includePagePlan}
            onChange={(e) => setIncludePagePlan(e.target.checked)}
            className="rounded border-gray-300"
          />
          Include detailed page plan
        </label>
        <select
          value={tier}
          onChange={(e) => setTier(e.target.value as 'free' | 'full')}
          className="px-2 py-0.5 text-xs rounded-md border border-gray-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-gray-800 dark:text-gray-200"
        >
          <option value="free">Free tier (chapter 1 + teasers)</option>
          <option value="full">Full diagnostic</option>
          <option value="internal">Internal view (scores)</option>
        </select>
      </div>

      {/* Share row — one code per click per channel */}
      <div className="flex flex-wrap items-center gap-2">
        {CHANNEL_BUTTONS.map(({ channel, label, icon: Icon }) => (
          <button
            key={channel}
            onClick={() => share(channel)}
            disabled={!preview || chapters.length === 0 || sharingChannel !== null}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-sky-700 dark:text-sky-300 bg-white dark:bg-neutral-800 border border-sky-300 dark:border-sky-800/60 hover:bg-sky-50 dark:hover:bg-sky-900/20 rounded-md disabled:opacity-50"
          >
            {sharingChannel === channel ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Icon className="w-3 h-3" />
            )}
            {label}
          </button>
        ))}
        {/* Preview PDF — flagged mint (prospect_report_preview surface),
            never a delivery row for the tenant card or channel stats. */}
        <button
          onClick={previewPdf}
          disabled={!preview || chapters.length === 0 || sharingChannel !== null}
          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-gray-600 dark:text-gray-300 bg-white dark:bg-neutral-800 border border-dashed border-gray-300 dark:border-neutral-600 hover:bg-gray-50 dark:hover:bg-neutral-800/70 rounded-md disabled:opacity-50"
          title="Preview the PDF artifact — mints a preview-flagged link that never counts as delivery"
        >
          {sharingChannel === 'in_person' ? (
            <Loader2 className="w-3 h-3 animate-spin" />
          ) : (
            <Download className="w-3 h-3" />
          )}
          Preview PDF
        </button>
      </div>

      {/* Minted links — copy + pdf reuse the same code */}
      {(emailShare || qrShare) && (
        <div className="space-y-1.5">
          {emailShare && (
            <div className="flex items-center gap-2">
              <code className="flex-1 truncate rounded bg-white dark:bg-neutral-900 border border-sky-200 dark:border-sky-800/60 px-2 py-1 text-[11px] text-gray-700 dark:text-gray-300">
                {emailShare.url}
              </code>
              <button
                onClick={() => copy('link', emailShare.url)}
                className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-sky-700 dark:text-sky-300 hover:bg-sky-100/70 dark:hover:bg-sky-900/30 rounded-md"
              >
                <Copy className="w-3 h-3" />
                {copiedKey === 'link' ? 'Copied!' : 'Copy link'}
              </button>
              <button
                onClick={() => copyText(emailShare.url)}
                className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-sky-700 dark:text-sky-300 hover:bg-sky-100/70 dark:hover:bg-sky-900/30 rounded-md"
              >
                <Copy className="w-3 h-3" />
                {copiedKey === 'text' ? 'Copied!' : 'Copy text'}
              </button>
            </div>
          )}
          {qrShare && (
            <div className="flex items-center gap-2">
              <code className="flex-1 truncate rounded bg-white dark:bg-neutral-900 border border-sky-200 dark:border-sky-800/60 px-2 py-1 text-[11px] text-gray-700 dark:text-gray-300">
                {qrShare.qr_url}
              </code>
              <a
                href={qrShare.pdf_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-sky-700 dark:text-sky-300 hover:bg-sky-100/70 dark:hover:bg-sky-900/30 rounded-md"
              >
                <Download className="w-3 h-3" />
                Download PDF
              </a>
            </div>
          )}
        </div>
      )}

      {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}

      {/* Composite preview — recipient view for the current selection */}
      {loading && !preview && (
        <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          Assembling owner report…
        </div>
      )}
      {preview && (
        <div className="rounded-lg border border-gray-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 overflow-hidden">
          {tier === 'internal' && <InternalScoreStrip audit={scoredAudit} />}
          <ProspectReportView report={preview.report} />
        </div>
      )}
      </div>
    </CollapsiblePanel>
  );
}

// ─── Internal score strip ────────────────────────────────────────────────

function intScoreColor(score: number): string {
  if (score <= 3) return 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300';
  if (score <= 6) return 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300';
  if (score <= 8) return 'bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300';
  return 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300';
}

function intTierColor(tier: string): string {
  if (tier === 'tier_1') return 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300';
  if (tier === 'tier_2') return 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300';
  return 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300';
}

function intFormatFee(fee: { minimum?: number | null; maximum?: number | null; currency?: string }): string {
  if (fee.minimum == null && fee.maximum == null) return '—';
  const cur = fee.currency || '$';
  if (fee.minimum != null && fee.maximum != null) return `${cur}${fee.minimum}–${cur}${fee.maximum}`;
  return `${cur}${fee.minimum ?? fee.maximum}`;
}

/**
 * InternalScoreStrip — the operator-only scoring read prepended to the
 * report preview in "Internal view" mode. Everything here is what
 * assembleReport deliberately strips from the owner-facing DTO
 * (digital_opportunity_score, recommended_tier, fee, high_attention) —
 * framed in a dashed block so it can never be mistaken for report content.
 */
function InternalScoreStrip({ audit }: { audit?: Audit }) {
  const d = audit?.audit_data ?? {};
  const dos = d.digital_opportunity_score;
  const components = dos?.components ?? {};
  const highAttention = d.high_attention === true;
  const reasons: string[] = d.high_attention_reasons ?? [];
  const tierLabel: string = d.recommended_tier ?? '';
  const fee = d.estimated_monthly_service_fee ?? {};
  const signals: string[] = Array.isArray(d.detected_signals) ? d.detected_signals : [];

  return (
    <div className="m-4 mb-0 rounded-lg border border-dashed border-amber-300 dark:border-amber-700 bg-amber-50/60 dark:bg-amber-900/10 p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400">
          <EyeOff className="w-3.5 h-3.5" />
          Operator view — not in the sent report
        </span>
        {audit && (
          <span className="text-[10px] text-amber-600 dark:text-amber-500">
            business_analysis · {new Date(audit.created_at).toLocaleDateString()}
            {audit.is_controlling ? ' · controlling' : ''}
          </span>
        )}
      </div>

      {!audit ? (
        <p className="text-xs text-amber-700 dark:text-amber-400">
          No business_analysis audit on file — nothing scored yet.
        </p>
      ) : (
        <>
          <div className="flex items-center gap-3 flex-wrap">
            <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold ${intScoreColor(dos?.score ?? 0)}`}>
              Opportunity {dos?.score ?? '—'}/10
            </span>
            {dos?.classification && (
              <span className="text-xs text-gray-600 dark:text-gray-400">{dos.classification}</span>
            )}
            {tierLabel && (
              <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium ${intTierColor(tierLabel)}`}>
                {tierLabel.replace(/_/g, ' ')}
              </span>
            )}
            {(fee.minimum != null || fee.maximum != null) && (
              <span className="text-[11px] text-gray-600 dark:text-gray-400">Fee {intFormatFee(fee)}/mo</span>
            )}
            {highAttention && (
              <span
                title={reasons.join('\n')}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300"
              >
                <Flame className="w-3 h-3" /> High attention
              </span>
            )}
          </div>

          {Object.keys(components).length > 0 && (
            <div className="space-y-1">
              {Object.entries(components).map(([key, val]) => (
                <div key={key} className="flex items-center gap-2 text-[11px]">
                  <span className="text-gray-500 dark:text-gray-400 capitalize w-44 truncate">
                    {key.replace(/_/g, ' ')}:
                  </span>
                  <div className="flex-1 h-1.5 rounded-full bg-gray-200 dark:bg-gray-700 overflow-hidden">
                    <div className="h-full bg-blue-500" style={{ width: `${Math.min(100, (val as number) * 10)}%` }} />
                  </div>
                  <span className="text-gray-600 dark:text-gray-400 w-6 text-right">{String(val)}</span>
                </div>
              ))}
            </div>
          )}

          {dos?.rationale && (
            <p className="text-[11px] text-gray-500 dark:text-gray-400">{dos.rationale}</p>
          )}
          {reasons.length > 0 && (
            <ul className="text-[11px] text-gray-500 dark:text-gray-400 list-disc list-inside">
              {reasons.map((r, i) => <li key={i}>{r}</li>)}
            </ul>
          )}
          {signals.length > 0 && (
            <p className="text-[11px] text-gray-400 dark:text-gray-500">
              Signals: {signals.join(' · ')}
            </p>
          )}
        </>
      )}
    </div>
  );
}
