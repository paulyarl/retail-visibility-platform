'use client';

/**
 * ProspectReportClient — public owner-facing report page.
 *
 * The signed token in the URL IS the capability: fetch the public DTO and
 * render the shared ProspectReportView. The view carries the platform
 * masthead/branding (same source as the PDF receipts); this page adds the
 * public PoweredByFooter chrome under the report card.
 *
 * Paid ladder (spec §5.6): when the viewer is the authenticated claimed
 * owner of a free-tier report, an unlock strip sits on top of the card —
 * "first chapter free, unlock the full diagnostic for $29" →
 * ProspectReportPaywall → the confirm mints a tier=full 'unlock' link and
 * the page redirects to it. An owner who already unlocked gets a
 * "view your full report" shortcut instead. Non-owner/anonymous viewers
 * keep the report's own claim/contact/upgrade CTA untouched.
 */

import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import prospectReportPublicService, {
  ProspectReport,
} from '@/services/ProspectReportPublicService';
import prospectReportCustomerService, {
  ProspectReportAccess,
} from '@/services/ProspectReportCustomerService';
import ProspectReportView from '@/components/marketing-ops/ProspectReportView';
import ProspectReportPaywall from '@/components/prospect-report/ProspectReportPaywall';
import RequestReportModal from '@/components/prospect-report/RequestReportModal';
import { PoweredByFooter } from '@/components/PoweredByFooter';
import { useCustomerAuth } from '@/contexts/CustomerAuthContext';

export default function ProspectReportClient() {
  const params = useParams();
  const token = typeof params?.token === 'string' ? params.token : '';
  const { isAuthenticated } = useCustomerAuth();

  const [report, setReport] = useState<ProspectReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [invalid, setInvalid] = useState(false);
  const [access, setAccess] = useState<ProspectReportAccess | null>(null);
  const [paywallOpen, setPaywallOpen] = useState(false);
  const [requestOpen, setRequestOpen] = useState(false);
  const [fixOpen, setFixOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!token) {
        setInvalid(true);
        setLoading(false);
        return;
      }
      const data = await prospectReportPublicService.getReport(token);
      if (cancelled) return;
      if (data) {
        setReport(data);
      } else {
        setInvalid(true);
      }
      setLoading(false);
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [token]);

  // Paid-ladder probe — owner check lives server-side; anonymous viewers
  // (401) and non-owners (403) get null and the strip never renders.
  useEffect(() => {
    if (!isAuthenticated || !report?.business_prospect_id) return;
    let cancelled = false;
    prospectReportCustomerService
      .getAccess(report.business_prospect_id, report.subject_seed_id)
      .then((data) => {
        if (!cancelled && data) setAccess(data);
      });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, report?.business_prospect_id, report?.subject_seed_id]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <p className="text-gray-500">Loading report...</p>
      </div>
    );
  }

  if (invalid || !report) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center max-w-md px-4">
          <h1 className="text-lg font-semibold text-gray-900">Report not available</h1>
          <p className="text-sm text-gray-600 mt-2">
            This report link is invalid or no longer active. If you were sent this
            link, please contact the person who shared it with you.
          </p>
        </div>
      </div>
    );
  }

  const isFreeTier = report.tier === 'free';
  const showUnlockStrip =
    isFreeTier && access?.isOwner && !access.unlocked && report.locked_chapters.length > 0;
  const showUnlockedStrip = isFreeTier && access?.unlocked && !!access.fullUrl;
  const price = `$${((access?.priceCents ?? 2900) / 100).toFixed(0)}`;

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-neutral-950 flex flex-col">
      <div className="flex-1 py-8">
        <div className="mx-auto max-w-3xl px-4 sm:px-0 space-y-4">
          {/* Claimed-owner paid rung — the free chapter is the credible
              preview; the locked teasers inside are the upsell surface. */}
          {showUnlockStrip && (
            <div className="rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 px-4 py-3">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm text-blue-900 dark:text-blue-200">
                  You&apos;re reading the free chapter. Unlock all{' '}
                  {report.chapters.length + report.locked_chapters.length} chapters — every
                  finding and the fix plan.
                </p>
                <button
                  onClick={() => setPaywallOpen(true)}
                  className="shrink-0 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors"
                >
                  Unlock — {price}
                </button>
              </div>
              <p className="mt-1.5 text-xs text-blue-700 dark:text-blue-300">
                Or{' '}
                <button
                  onClick={() => setFixOpen(true)}
                  className="font-medium hover:underline"
                >
                  ask us to fix a pain
                </button>
                {' '}— the full report is free when we&apos;re engaged on a fix.
              </p>
            </div>
          )}
          {showUnlockedStrip && (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 flex items-center justify-between gap-3">
              <p className="text-sm text-emerald-900 dark:text-emerald-200">
                You&apos;ve unlocked the full diagnostic.
              </p>
              <a
                href={`${access!.fullUrl!}${report.subject_seed_id ? `${access!.fullUrl!.includes('?') ? '&' : '?'}seed=${encodeURIComponent(report.subject_seed_id)}` : ''}`}
                className="shrink-0 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors"
              >
                View full report →
              </a>
            </div>
          )}

          <div className="rounded-xl border border-gray-200 dark:border-neutral-800 overflow-hidden shadow-sm">
            <ProspectReportView report={report} />
          </div>

          {/* The any-business intake — a viewer whose business isn't in the
              system can request their own report by proving their business
              info (spec §4/M2). */}
          <p className="text-center text-xs text-gray-500 dark:text-gray-400">
            Want one of these for your own business?{' '}
            <button
              onClick={() => setRequestOpen(true)}
              className="font-medium text-sky-700 dark:text-sky-400 hover:underline"
            >
              Request a Business Visibility Report
            </button>
          </p>
        </div>
      </div>
      <PoweredByFooter />

      {access?.isOwner && (
        <ProspectReportPaywall
          prospectId={report.business_prospect_id}
          subjectSeedId={report.subject_seed_id}
          lockedCount={report.locked_chapters.length}
          priceCents={access.priceCents}
          open={paywallOpen}
          onClose={() => setPaywallOpen(false)}
          onUnlocked={(url) => {
            if (url) {
              window.location.href = url;
            } else {
              window.location.reload();
            }
          }}
        />
      )}
      <RequestReportModal open={requestOpen} onClose={() => setRequestOpen(false)} />
      {/* Engage-to-fix — the free lane for the claimed owner: describe the
          pain and the platform is asked to fix it; the report comes free
          with the engagement. */}
      <RequestReportModal
        open={fixOpen}
        onClose={() => setFixOpen(false)}
        mode="fix"
        prospectId={report.business_prospect_id}
        prefillBusinessName={report.business_name}
        prefillWebsiteUrl={report.website_url ?? undefined}
      />
    </div>
  );
}
