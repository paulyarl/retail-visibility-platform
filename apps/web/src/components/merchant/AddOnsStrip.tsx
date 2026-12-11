'use client';

/**
 * AddOnsStrip (merchant) — the public service add-on band (merchant-comm
 * pivot, Phase 1). Renders PUBLIC_ADDONS — Launch Pack, Managed+, Custom
 * Domain, Design Pack, Multi-Location — as a compact strip under the
 * package selector. Distinct from components/AddonsStrip, which renders
 * tenant-aware UpgradeSolution items inside the product.
 */
import { PUBLIC_ADDONS } from '@/lib/tiers/public-pricing';

interface AddOnsStripProps {
  className?: string;
}

export default function AddOnsStrip({ className = '' }: AddOnsStripProps) {
  return (
    <section className={className} aria-label="Service add-ons">
      <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
        Add it on — any package
      </h3>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {PUBLIC_ADDONS.map((addon) => (
          <div
            key={addon.key}
            className="rounded-xl border border-slate-200 bg-slate-50 p-4 transition-all duration-200 hover:border-teal-400 hover:shadow-md hover:bg-white"
          >
            <div className="flex items-baseline justify-between gap-2">
              <h4 className="text-sm font-semibold text-slate-900">{addon.displayName}</h4>
              <span className="whitespace-nowrap text-xs font-semibold text-teal-700">
                {addon.priceLabel}
              </span>
            </div>
            <p className="mt-1.5 text-xs leading-snug text-slate-600">{addon.blurb}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
