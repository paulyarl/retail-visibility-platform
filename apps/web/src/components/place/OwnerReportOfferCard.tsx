'use client';

/**
 * OwnerReportOfferCard — the claimed-owner offer for the Business
 * Visibility Report (WEBSITE_GAP_OWNER_REPORT_SPEC §5.7).
 *
 * Distinct from the seed report (free on claim, audit evidence): this is
 * the sibling-archetype fix diagnostic — what's costing customers and
 * the fix — with an honest free preview. The card leads with verified
 * positives (the report's already-working/benefits lines), then names
 * the finding areas at category level + true counts; narrative pain
 * detail stays inside the free chapter rather than airing a named
 * business's specifics to anonymous listing visitors.
 *
 * Two ways in: the free chapter → $29 full diagnostic, or "ask us to fix
 * a pain" — engage the platform on a fix and the report comes free
 * (operator grants it from the request queue).
 *
 * Visible to everyone — the free chapter and honest pain summary are the
 * pitch. The PAID rung is gated on verified ownership: `verifiedOwner`
 * viewers get the unlock path; everyone else gets a "verify you're the
 * owner" CTA (claim verification — free, no membership — is the gate a
 * competitor can't pass).
 */

import { useState } from 'react';
import { Lock, ArrowRight, Check } from 'lucide-react';
import type { ProspectReportOffer } from '@/services/ProspectReportCustomerService';
import RequestReportModal from '@/components/prospect-report/RequestReportModal';

/** Same labels as OwnerReportSection.CHAPTER_LABELS — owner-facing names. */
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

interface OwnerReportOfferCardProps {
  offer: ProspectReportOffer;
  /** Seed context for the engage-to-fix ask. */
  seedId?: string;
  /** Where the "verify you're the owner" CTA goes (claim-verify path). */
  verifyHref?: string;
}

export function OwnerReportOfferCard({ offer, seedId, verifyHref }: OwnerReportOfferCardProps) {
  // `?seed=` disambiguates the code server-side — a link row bound to a
  // different chain location reroutes to this seed's own code.
  const reportHref = (url: string) =>
    seedId ? `${url}${url.includes('?') ? '&' : '?'}seed=${encodeURIComponent(seedId)}` : url;
  const [fixOpen, setFixOpen] = useState(false);
  if (!offer.available || !offer.url) return null;
  const chapters = offer.chapters ?? [];
  const summary = offer.painSummary;
  const locked = summary?.lockedChapters ?? [];
  const headlines = summary?.headlines ?? [];
  // undefined (older payload) falls back to the owner lane — the unlock
  // endpoints 403 non-owners anyway, so the safe side of ambiguity is up.
  const verified = offer.verifiedOwner !== false;
  const alreadyUnlocked = !!offer.fullUrl;
  const strengths = summary?.strengths ?? [];
  const areas = summary?.areas;

  return (
    <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4">
      <p className="text-sm font-semibold text-gray-900 dark:text-gray-100">
        {verified ? 'Your Business Visibility Report' : 'This Business\u2019s Visibility Report'}
      </p>
      <p className="mt-1 text-xs text-gray-600 dark:text-gray-400">
        {verified
          ? 'Beyond how we found you — what each gap is costing you in customers, and the fix for it. Your first chapter is free.'
          : 'Beyond how this business was found — what each gap is costing it in customers, and the fix. The first chapter is free.'}
      </p>

      {/* Verified positives first — the audit's met-expectation and
          upside lines. They do double duty: honest about what the
          business has going for it, and the credibility base that makes
          the findings land. Absent when the audit verified nothing. */}
      {strengths.length > 0 && (
        <div className="mt-3">
          <p className="text-[11px] font-medium uppercase tracking-wide text-gray-400">
            What we verified
          </p>
          <ul className="mt-1.5 space-y-1">
            {strengths.map((s, i) => (
              <li key={i} className="flex items-start gap-2 text-xs text-gray-700 dark:text-gray-300">
                <Check className="w-3.5 h-3.5 shrink-0 mt-0.5 text-emerald-500" />
                {s}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Finding areas — every chapter's label + true count; the
          unlocked chapter also states its first real finding (a truth,
          not just a pointer at a focus). The rest of the detail stays
          inside the free chapter. */}
      {areas && areas.length > 0 && (
        <div className="mt-3">
          <p className="text-[11px] font-medium uppercase tracking-wide text-gray-400">
            {verified ? 'Where you\u2019re losing shoppers' : 'Where it\u2019s losing shoppers'}
          </p>
          <ul className="mt-1.5 space-y-1.5">
            {areas.map((a, i) => (
              <li key={i} className="flex items-start gap-2 text-xs">
                {a.locked ? (
                  <Lock className="w-3 h-3 text-gray-400 shrink-0 mt-0.5" />
                ) : (
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0 mt-1" />
                )}
                <span className={a.locked ? 'text-gray-500 dark:text-gray-400' : 'text-gray-700 dark:text-gray-300'}>
                  {a.title}
                  <span className="ml-1 text-gray-400">
                    · {a.findingCount} finding{a.findingCount !== 1 ? 's' : ''}
                  </span>
                  {!a.locked && a.fact && (
                    <span className="block mt-0.5 text-gray-500 dark:text-gray-400">
                      {a.fact}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Legacy payload fallback — pre-areas offers still render the old
          honest-pain preview rather than a bare card. */}
      {!areas && (
        <>
          {headlines.length > 0 && (
            <ul className="mt-3 space-y-1">
              {headlines.map((h, i) => (
                <li key={i} className="flex items-start gap-2 text-xs text-gray-700 dark:text-gray-300">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0 mt-1" />
                  {h}
                </li>
              ))}
            </ul>
          )}

          {/* Locked-chapter manifest — the promise: each carries a true
              finding count, content withheld until unlock. */}
          {locked.length > 0 && (
            <div className="mt-3 space-y-1">
              {locked.map((l) => (
                <div key={l.title} className="flex items-center gap-2 text-xs">
                  <Lock className="w-3 h-3 text-gray-400 shrink-0" />
                  <span className="text-gray-500 dark:text-gray-400">
                    {l.title}
                    <span className="ml-1 text-gray-400">· {l.findingCount} finding{l.findingCount !== 1 ? 's' : ''}</span>
                  </span>
                </div>
              ))}
            </div>
          )}
          {locked.length === 0 && chapters.length > 0 && (
            <p className="mt-3 text-xs text-gray-500">
              {chapters.map((c) => CHAPTER_LABELS[c] ?? c).join(' · ')}
            </p>
          )}
        </>
      )}

      {alreadyUnlocked ? (
        <a
          href={reportHref(offer.fullUrl!)}
          className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-blue-600 dark:text-blue-400 hover:underline"
        >
          Read your full report
          <ArrowRight className="w-4 h-4" />
        </a>
      ) : (
        <>
          <a
            href={reportHref(offer.url)}
            className="mt-3 flex w-fit items-center gap-1.5 text-sm font-medium text-blue-600 dark:text-blue-400 hover:underline"
          >
            <Check className="w-4 h-4 shrink-0 text-emerald-500" />
            Read the free chapter — it&apos;s free
            <ArrowRight className="w-4 h-4" />
          </a>

          {chapters.length > 1 && (
            <a
              href={reportHref(offer.url)}
              className="mt-1 flex w-fit items-center gap-1.5 text-xs font-medium text-gray-600 dark:text-gray-300 hover:underline"
            >
              <Lock className="w-3.5 h-3.5 shrink-0 text-gray-400" />
              Want the full diagnostic? {verified ? 'It\u2019s $29 if your team fixes it' : 'It\u2019s $29'}
              <ArrowRight className="w-3.5 h-3.5" />
            </a>
          )}
        </>
      )}

      {!alreadyUnlocked && !verified && (
        <p className="mt-1.5 text-[11px] text-gray-500 dark:text-gray-400">
          Own this business?{' '}
          <a
            href={verifyHref ?? '#claim-inquiry'}
            className="font-medium text-gray-700 dark:text-gray-200 hover:underline"
          >
            Verify you&apos;re the owner
          </a>
          {' '}to unlock the full diagnostic — verification is free, no membership needed.
        </p>
      )}

      <p className="mt-1.5 text-[11px] text-gray-400">
        Or{' '}
        <button
          type="button"
          onClick={() => setFixOpen(true)}
          className="font-medium text-gray-600 dark:text-gray-300 hover:underline"
        >
          ask us to fix it
        </button>
        {' '}— when we take the fix on, the full detail is free.
      </p>

      <RequestReportModal
        open={fixOpen}
        onClose={() => setFixOpen(false)}
        mode="fix"
        seedId={seedId}
        prospectId={offer.prospectId}
      />
    </div>
  );
}

export default OwnerReportOfferCard;
