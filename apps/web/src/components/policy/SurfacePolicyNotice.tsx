'use client';

/**
 * SurfacePolicyNotice (docs/REGULATED_SURFACE_POLICY_GATING_SPEC.md §3.2)
 *
 * Takes the §3.1 readout DTO and renders the standard copy block +
 * per-surface chips. Never silent: any surface that *would* let the
 * merchant push products to a gated channel shows this *before* the
 * action, not after a 422.
 *
 * Two shapes:
 *   - `readout`         — tenant-level (GMC connect, product surfaces,
 *                         cockpit cards, upgrade options)
 *   - `categoryReadout` — pre-tenant (claim page, seed form)
 */
import {
  CATEGORY_POLICY_NOTICE,
  REGULATED_CATALOG_NOTICE,
  SurfacePolicyCategoryReadout,
  SurfacePolicyReadout,
} from '../../lib/policy-copy';

interface SurfacePolicyNoticeProps {
  readout?: SurfacePolicyReadout | null;
  categoryReadout?: SurfacePolicyCategoryReadout | null;
  /** Compact mode renders chips + one-line notice (queue rows, cards). */
  compact?: boolean;
}

const SURFACE_LABELS: Record<keyof SurfacePolicyReadout['surfaces'], string> = {
  gmc_products: 'Google Shopping',
  swis_local: 'See What\u2019s In Store',
  meta_feed: 'Meta catalog',
  tiktok_feed: 'TikTok catalog',
  checkout: 'Checkout',
};

const STATE_CHIP: Record<string, { label: string; className: string }> = {
  eligible: { label: 'Available', className: 'bg-green-100 text-green-800' },
  items_gated: { label: 'Some items gated', className: 'bg-amber-100 text-amber-800' },
  ineligible_tenant: { label: 'Not available', className: 'bg-red-100 text-red-800' },
  reserve_only: { label: 'Pickup reservations only', className: 'bg-amber-100 text-amber-800' },
  partial_reserve: { label: 'Some items pickup-only', className: 'bg-amber-100 text-amber-800' },
};

export default function SurfacePolicyNotice({
  readout,
  categoryReadout,
  compact = false,
}: SurfacePolicyNoticeProps) {
  // Pre-tenant surface — the category-level readout. Informational only.
  if (!readout && categoryReadout) {
    if (!categoryReadout.policies.length) return null;
    const names = categoryReadout.policies.map((p) => p.name ?? p.id).join(', ');
    return (
      <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
        <p>{CATEGORY_POLICY_NOTICE}</p>
        {!compact && (
          <p className="mt-1 text-xs text-amber-700">
            Applies under: {names}
            {categoryReadout.ageTags.length > 0 &&
              ` · Age-restricted (${categoryReadout.ageTags.join(', ')})`}
          </p>
        )}
      </div>
    );
  }

  if (!readout) return null;
  const { tenantRegulated, flaggedItemCount, surfaces } = readout;

  // Nothing gated — render nothing (the notice exists to warn, not reassure).
  const anythingGated =
    tenantRegulated ||
    flaggedItemCount > 0 ||
    Object.values(surfaces).some((s) => s !== 'eligible');
  if (!anythingGated) return null;

  return (
    <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
      {tenantRegulated ? (
        <p>{REGULATED_CATALOG_NOTICE}</p>
      ) : (
        <p>
          {flaggedItemCount} item{flaggedItemCount === 1 ? ' is' : 's are'} restricted on gated
          commerce surfaces by surface policy and cannot be listed there.
        </p>
      )}

      <div className="mt-2 flex flex-wrap gap-2">
        {(Object.keys(SURFACE_LABELS) as (keyof SurfacePolicyReadout['surfaces'])[]).map((key) => {
          const state = surfaces[key];
          const chip = STATE_CHIP[state];
          if (!chip) return null;
          return (
            <span
              key={key}
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${chip.className}`}
            >
              {SURFACE_LABELS[key]}: {chip.label}
            </span>
          );
        })}
      </div>

      {!compact && !tenantRegulated && flaggedItemCount > 0 && (
        <p className="mt-2 text-xs text-amber-700">
          Flagged items stay on your storefront — they just can&apos;t be pushed to the gated
          surface.
        </p>
      )}
    </div>
  );
}
