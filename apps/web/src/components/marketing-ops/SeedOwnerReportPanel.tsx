'use client';

/**
 * SeedOwnerReportPanel — the operator's Owner Report surface on the seed
 * detail page (WEBSITE_GAP_OWNER_REPORT_SPEC §5.5a + §5.7 preview).
 *
 * Resolves the seed's campaign family (POST /report-subjects/resolve —
 * family-wide, never primary-only) and mounts the same OwnerReportSection
 * the campaign page carries: composite preview, chapter checkboxes,
 * per-channel share. The claimed-owner banner offer mints itself
 * server-side; this panel is the operator's preview/mint door to it.
 *
 * Self-hides when the seed has no linked campaign family or no reportable
 * audit anywhere in it — the partial lane.
 */

import { useEffect, useState } from 'react';
import { FileText, Loader2, Gift } from 'lucide-react';
import marketingOpsService, { CampaignDetail } from '@/services/MarketingOpsService';
import OwnerReportSection from './OwnerReportSection';

interface SeedOwnerReportPanelProps {
  seedId: string;
}

export default function SeedOwnerReportPanel({ seedId }: SeedOwnerReportPanelProps) {
  const [campaign, setCampaign] = useState<CampaignDetail | null>(null);
  const [resolved, setResolved] = useState<{ prospectId: string | null } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [granting, setGranting] = useState(false);
  const [grantResult, setGrantResult] = useState<{ url: string | null; error?: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const subject = await marketingOpsService.resolveReportSubject({ seedId });
        if (cancelled) return;
        setResolved({ prospectId: subject.prospectId });
        if (!subject.campaignId) {
          setLoading(false);
          return;
        }
        const detail = await marketingOpsService.getCampaign(subject.campaignId);
        if (!cancelled) setCampaign(detail);
      } catch (e: any) {
        if (!cancelled) setError(e?.message || 'Failed to resolve the report family');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [seedId]);

  if (loading) {
    return (
      <section className="bg-white rounded-2xl border border-gray-200 p-6">
        <div className="flex items-center gap-2 text-sm text-gray-500">
          <Loader2 className="w-4 h-4 animate-spin" />
          Resolving the owner report family…
        </div>
      </section>
    );
  }

  if (error) {
    return (
      <section className="bg-white rounded-2xl border border-gray-200 p-6">
        <p className="text-sm text-gray-500">{error}</p>
      </section>
    );
  }

  if (!campaign) return null;

  return (
    <section className="bg-white rounded-2xl border border-gray-200 p-6 space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">Business Visibility Report</h2>
          <p className="text-xs text-gray-500 mt-1">
            The owner-facing fix diagnostic across this seed&apos;s campaign family —
            the same panel each sibling campaign carries. The free tier is the
            claimed owner&apos;s teaser (chapter one + locked chapters); the full
            diagnostic is the $29 owner unlock. Banner scans attribute to
            prospect_report_banner, unlocks to prospect_report_unlock.
            {resolved?.prospectId && (
              <span className="block mt-0.5 font-mono text-[10px] text-gray-400">
                prospect: {resolved.prospectId}
              </span>
            )}
          </p>
        </div>
        <FileText className="w-5 h-5 text-gray-400 shrink-0" />
      </div>

      {/* Engage-to-fix fulfillment — when the owner asked the platform to
          fix a pain (intel_report_request), grant the full diagnostic free:
          a permanent owner_claim unlock under the claimed seed's tenant. */}
      {resolved?.prospectId && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={async () => {
              setGranting(true);
              setGrantResult(null);
              try {
                const res = await marketingOpsService.grantOwnerReport(resolved.prospectId!);
                setGrantResult({ url: res.url });
              } catch (e: any) {
                setGrantResult({ url: null, error: e?.message || 'Grant failed' });
              } finally {
                setGranting(false);
              }
            }}
            disabled={granting}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 text-white rounded-lg text-xs font-medium hover:bg-emerald-700 disabled:opacity-50"
            title="Free full report for engage-to-fix — writes a permanent owner_claim unlock the owner's banner/access surfaces pick up"
          >
            <Gift className="w-3.5 h-3.5" />
            {granting ? 'Granting…' : 'Grant free full report'}
          </button>
          {grantResult?.url && (
            <a
              href={grantResult.url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-emerald-700 hover:underline"
            >
              Granted — open the full report link ↗
            </a>
          )}
          {grantResult?.error && (
            <span className="text-xs text-red-600">{grantResult.error}</span>
          )}
        </div>
      )}
      <div className="border-t border-gray-100 pt-4">
        <OwnerReportSection campaign={campaign} />
      </div>
    </section>
  );
}
