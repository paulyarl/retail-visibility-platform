'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Sparkles, ArrowRight } from 'lucide-react';
import directoryPresenceUpgradeService, {
  type UpgradeTierOption,
} from '@/services/DirectoryPresenceUpgradeService';
import type { SurfacePolicyReadout } from '@/lib/policy-copy';
import { CONNECT_GATE_COPY, FALLBACK_PACKAGE_RUNGS, PACKAGE_UNLOCK_COPY, GATEWAY_UPGRADE_SOLUTIONS, sortPackageRungs } from '@/lib/package-ladder';

interface TierUpgradeCardProps {
  tenantId: string;
  /** True when the tenant is on the free directory_presence tier */
  isDirectoryPresence: boolean;
  /** True when the tenant has at least one inventory item (State B). Unknown → State A copy. */
  hasInventory?: boolean;
}

/**
 * Shown on the dashboard for directory_presence tenants to surface the
 * upgrade path. Hidden for all other tiers.
 *
 * Copy aligned with the claim success screen (claim handoff spec follow-up):
 * the same package rungs from the shared package-ladder copy —
 * live display names + prices from the upgrade options endpoint when an
 * Auth0 session resolves them, the shared static fallback otherwise.
 */
export default function TierUpgradeCard({ tenantId, isDirectoryPresence, hasInventory }: TierUpgradeCardProps) {
  const [options, setOptions] = useState<UpgradeTierOption[] | null>(null);
  const [surfacePolicy, setSurfacePolicy] = useState<SurfacePolicyReadout | null>(null);

  useEffect(() => {
    if (!isDirectoryPresence) return;
    let cancelled = false;
    directoryPresenceUpgradeService.getUpgradeOptions(tenantId).then((opts) => {
      if (!cancelled && Array.isArray(opts?.upgradeOptions) && opts.upgradeOptions.length > 0) {
        setOptions(opts.upgradeOptions);
        setSurfacePolicy(opts.surfacePolicy ?? null);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [tenantId, isDirectoryPresence]);

  if (!isDirectoryPresence) return null;

  const isLive = Array.isArray(options) && options.length > 0;
  const modes = sortPackageRungs(isLive ? options : FALLBACK_PACKAGE_RUNGS);
  // CONNECT_LADDER_COPY_SPEC §5 — connection is a state, not a tier. When the
  // connection state is unknown, State A is the safe default: "connect" is
  // never wrong advice for a tenant with no catalog.
  const connected = hasInventory === true;
  const copy = connected ? CONNECT_GATE_COPY.stateB : CONNECT_GATE_COPY.stateA;
  const href = connected
    ? `/t/${tenantId}/settings/subscription/upgrade`
    : `/t/${tenantId}/items/create`;

  return (
    <Link
      href={href}
      className="block rounded-xl p-6 border border-neutral-200 bg-white hover:border-blue-400 transition-colors"
    >
      <div className="flex items-start gap-4">
        <div className="w-10 h-10 rounded-lg border border-neutral-200 bg-neutral-50 flex items-center justify-center flex-shrink-0">
          <Sparkles className="w-5 h-5 text-blue-600" />
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="text-lg font-bold text-neutral-900">{copy.heading}</h3>
          <p className="text-sm text-neutral-600 mt-1">{copy.body}</p>
          {connected ? (
            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              {modes.map((mode) => (
                <div key={mode.tierKey} className="rounded-lg border border-neutral-200 bg-neutral-50 p-3">
                  <div className="text-sm font-semibold text-neutral-900 flex items-center gap-1.5 flex-wrap">
                    {mode.tagline || mode.displayName || mode.name}
                    {mode.isPrimary && (
                      <span className="text-[10px] uppercase tracking-wide bg-blue-50 text-blue-700 rounded px-1.5 py-0.5">
                        Recommended
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-blue-700 font-medium mt-0.5">
                    {mode.displayName || mode.name} ·{' '}
                    {isLive ? `$${mode.priceMonthly}/mo` : `from $${mode.priceMonthly}/mo`}
                  </div>
                  <p className="text-xs text-neutral-600 mt-1">
                    {PACKAGE_UNLOCK_COPY[mode.tierKey] ?? ''}
                  </p>
                  {/* §3.2 — annotate Google-flavored upsell for regulated
                      tenants; the surface can't carry their catalog. */}
                  {surfacePolicy?.tenantRegulated && mode.surfaceKey === 'google' && (
                    <p className="text-xs text-amber-700 mt-1">
                      Not available for your catalog category — Google restricts these product listings.
                    </p>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-3 text-xs text-neutral-600">
              Upgrade paths once your inventory is connected — products on Google, your own
              storefront, checkout and pickup, or multi-location.
            </p>
          )}
          <p className="mt-3 text-xs text-neutral-500">
            Runs on the register you already have —{' '}
            {GATEWAY_UPGRADE_SOLUTIONS.map((s) => s.label).join(' and ')} sync your real catalog
            as add-ons.
          </p>
          <div className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-blue-700">
            {connected ? copy.secondary : copy.cta} <ArrowRight className="w-4 h-4" />
          </div>
        </div>
      </div>
    </Link>
  );
}
