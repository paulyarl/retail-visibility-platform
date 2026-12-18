'use client';

/**
 * PackageSelector — the public package picker (merchant-communication pivot,
 * Phase 1). Renders the five subscription rungs + the Get Established
 * one-time card, all driven by PUBLIC_PACKAGES / PUBLIC_FEATURES — copy and
 * prices can't drift from the pricing source of truth.
 *
 * Get Established renders visually distinct (one-time badge, dashed frame):
 * it is a BSaaS design grant on the free tier, not a subscription (D5).
 */
import Link from 'next/link';
import { Check, Sparkles } from 'lucide-react';
import {
  MERCHANT_PACKAGES,
  PUBLIC_FEATURES,
  type PublicPackage,
  type PublicPackageKey,
} from '@/lib/tiers/public-pricing';
import { trackPublicEvent } from '@/lib/analytics';

interface PackageSelectorProps {
  /** Analytics surface label for cta_click events. */
  source: string;
  /** Render the Get Established one-time card (default true). */
  showEstablished?: boolean;
  /** Package to highlight as "Popular" (default 'seen'). Pass null for none. */
  highlight?: PublicPackageKey | null;
  className?: string;
}

const CARD =
  'relative flex flex-col rounded-2xl border bg-white p-5 shadow-sm transition-all duration-200 hover:shadow-md hover:border-teal-400';
const NORMAL_BORDER = 'border-slate-200';
const HIGHLIGHT_BORDER = 'border-teal-500 ring-1 ring-teal-500';
const ONETIME_BORDER = 'border-dashed border-amber-300 bg-amber-50/40';

function PackageCard({
  pkg,
  source,
  highlighted,
}: {
  pkg: PublicPackage;
  source: string;
  highlighted: boolean;
}) {
  const isOneTime = pkg.billing === 'one-time';
  const features = PUBLIC_FEATURES[pkg.key] ?? [];

  return (
    <div
      className={`${CARD} ${isOneTime ? ONETIME_BORDER : highlighted ? HIGHLIGHT_BORDER : NORMAL_BORDER}`}
    >
      {highlighted && !isOneTime && (
        <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-teal-600 px-3 py-0.5 text-xs font-semibold text-white">
          Popular
        </span>
      )}
      {isOneTime && (
        <span className="absolute -top-3 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full bg-amber-500 px-3 py-0.5 text-xs font-semibold text-white">
          <Sparkles className="h-3 w-3" aria-hidden="true" />
          One-time payment
        </span>
      )}
      <h3 className="text-lg font-semibold text-slate-900">{pkg.displayName}</h3>
      <p className="mt-1 text-2xl font-bold text-slate-900">{pkg.priceLabel}</p>
      <p className="mt-2 text-sm text-slate-600">{pkg.promise}</p>
      <ul className="mt-4 flex-1 space-y-1.5">
        {features.map((f) => (
          <li key={f} className="flex items-start gap-2 text-sm text-slate-700">
            <Check className="mt-0.5 h-4 w-4 flex-shrink-0 text-teal-600" aria-hidden="true" />
            <span>{f}</span>
          </li>
        ))}
      </ul>
      <Link
        href={pkg.cta.href}
        onClick={() =>
          trackPublicEvent('cta_click', {
            page: source,
            label: `package_${pkg.key}`,
            destination: pkg.cta.href,
          })
        }
        className={`mt-5 inline-flex w-full items-center justify-center rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors ${
          isOneTime
            ? 'border border-amber-400 text-amber-800 hover:bg-amber-50'
            : highlighted
              ? 'bg-teal-600 text-white hover:bg-teal-700'
              : 'border border-slate-300 text-slate-800 hover:bg-slate-50'
        }`}
      >
        {pkg.cta.label}
      </Link>
    </div>
  );
}

export default function PackageSelector({
  source,
  showEstablished = true,
  highlight = 'seen',
  className = '',
}: PackageSelectorProps) {
  const packages = MERCHANT_PACKAGES.filter((p) => showEstablished || p.key !== 'established');

  return (
    <div
      className={`grid gap-5 sm:grid-cols-2 lg:grid-cols-3 ${className}`}
      role="list"
      aria-label="Packages"
    >
      {packages.map((pkg) => (
        <div key={pkg.key} role="listitem" className="pt-3">
          <PackageCard pkg={pkg} source={source} highlighted={pkg.key === highlight} />
        </div>
      ))}
    </div>
  );
}
