'use client';

/**
 * AddOnsStrip (merchant) — the public service add-on band (merchant-comm
 * pivot, Phase 1). Renders PUBLIC_ADDONS — Launch Pack, Managed+, Custom
 * Domain, Design Pack, Multi-Location — as a compact strip under the
 * package selector. Distinct from components/AddonsStrip, which renders
 * tenant-aware UpgradeSolution items inside the product.
 *
 * Multi-Location is owner-gated: it only renders for a signed-in owner
 * with an active tenant — it's the upgrade path from "one store" to
 * "a chain", not a public add-on. Hidden for everyone else (chains reach
 * the metal rungs through the package cards instead).
 */
import Link from 'next/link';
import { PUBLIC_ADDONS } from '@/lib/tiers/public-pricing';
import { useAuth } from '@/contexts/AuthContext';
import { Rocket, ShieldCheck, Globe, Palette, Building2, Zap, PlusCircle, type LucideIcon } from 'lucide-react';

interface AddOnsStripProps {
  className?: string;
}

/** ILL-02 — a distinct glyph per add-on so the cards read as services, not prices. */
const ADDON_ICONS: Record<string, LucideIcon> = {
  launch_pack: Rocket,
  managed_plus: ShieldCheck,
  custom_domain_addon: Globe,
  design_layouts_pack: Palette,
  multi_location: Building2,
  shelf_boost: Zap,
};

/** Keys that render only for an owner with an active tenant (upgrade paths). */
const OWNER_UPGRADE_ADDONS = new Set(['multi_location']);

const MULTI_LOCATION_HREF = '/contact?topic=sales';

export default function AddOnsStrip({ className = '' }: AddOnsStripProps) {
  const { user } = useAuth();
  const isOwnerWithTenant = (user?.tenants ?? []).some((t) => t.role === 'OWNER');

  const visibleAddons = PUBLIC_ADDONS.filter(
    (addon) => !OWNER_UPGRADE_ADDONS.has(addon.key) || isOwnerWithTenant,
  );

  return (
    <section className={className} aria-label="Service add-ons">
      <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
        Add it on — any package
      </h3>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {visibleAddons.map((addon) => {
          const Icon = ADDON_ICONS[addon.key] ?? PlusCircle;
          const isUpgradePath = addon.key === 'multi_location';
          const card = (
            <div
              className={`h-full rounded-xl border border-slate-200 bg-slate-50 p-4 transition-all duration-200 hover:border-teal-400 hover:shadow-md hover:bg-white ${isUpgradePath ? 'cursor-pointer' : ''}`}
            >
              <span className="mb-2 flex h-8 w-8 items-center justify-center rounded-lg bg-teal-100 text-teal-700">
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="flex items-baseline justify-between gap-2">
                <h4 className="text-sm font-semibold text-slate-900">{addon.displayName}</h4>
                <span className="whitespace-nowrap text-xs font-semibold text-teal-700">
                  {addon.priceLabel}
                </span>
              </div>
              <p className="mt-1.5 text-xs leading-snug text-slate-600">{addon.blurb}</p>
              {isUpgradePath && (
                <p className="mt-2 text-xs font-semibold text-teal-700">Talk to us →</p>
              )}
            </div>
          );
          return isUpgradePath ? (
            <Link key={addon.key} href={MULTI_LOCATION_HREF} className="block h-full">
              {card}
            </Link>
          ) : (
            <div key={addon.key}>{card}</div>
          );
        })}
      </div>
    </section>
  );
}
