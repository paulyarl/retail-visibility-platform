'use client';

/**
 * OwnerReportOfferCard — the claimed-owner offer for the Business
 * Visibility Report (WEBSITE_GAP_OWNER_REPORT_SPEC §5.7).
 *
 * Distinct from the seed report (free on claim, audit evidence): this is
 * the sibling-archetype fix diagnostic — what's costing you customers and
 * the fix — with an honest free preview: real pain headlines and true
 * locked-chapter counts, promising the full report documents each pain
 * and its fix.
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
import { Lock, ArrowRight } from 'lucide-react';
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

  return (
    <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4">
      <p className="text-sm font-semibold text-gray-900 dark:text-gray-100">
        Your Business Visibility Report
      </p>
      <p className="mt-1 text-xs text-gray-600 dark:text-gray-400">
        Beyond how we found you — what each gap is costing you in customers,
        and the fix for it. Your first chapter is free.
      </p>

      {/* The honest pain preview — real headlines from the audit, not
          marketing copy; the full report documents each one and its fix. */}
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
          {locked.length === 0 && chapters.length > 1 && (
            <p className="text-xs text-gray-500">
              {chapters.map((c) => CHAPTER_LABELS[c] ?? c).join(' · ')}
            </p>
          )}
        </div>
      )}
      {locked.length === 0 && chapters.length > 0 && (
        <p className="mt-3 text-xs text-gray-500">
          {chapters.map((c) => CHAPTER_LABELS[c] ?? c).join(' · ')}
        </p>
      )}

      {alreadyUnlocked ? (
        <a
          href={offer.fullUrl!}
          className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-blue-600 dark:text-blue-400 hover:underline"
        >
          Read your full report
          <ArrowRight className="w-4 h-4" />
        </a>
      ) : (
        <a
          href={offer.url}
          className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-blue-600 dark:text-blue-400 hover:underline"
        >
          Read the free chapter{chapters.length > 1 ? ` — full detail for $29 if your own team fixes it` : ''}
          <ArrowRight className="w-4 h-4" />
        </a>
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
