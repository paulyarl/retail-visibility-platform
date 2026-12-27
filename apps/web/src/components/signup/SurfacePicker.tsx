"use client";

/**
 * SurfacePicker — the wizard's one-screen package choice.
 *
 * Replaces the 8-slide benefit deck for entrants who arrive without a
 * `?tier=`/`?lane=` param. Mirrors the merchant-communication pivot package
 * model (D1/D5): the free Get Found claim row, the four published
 * subscription packages, the one-time Get Established design card, and a
 * "Talk to us" tail for org/enterprise.
 *
 * Package copy mirrors GATEWAY_PACKAGE_RUNGS (via FALLBACK_PACKAGE_RUNGS +
 * PACKAGE_UNLOCK_COPY in lib/package-ladder.ts) — the same source the claim
 * screen and TierUpgradeCard read. Prices come from TIER_PRICING /
 * ADDON_PRICING, never hand-typed.
 */
import Link from 'next/link';
import { TIER_DISPLAY_NAMES, TIER_PRICING } from '@/lib/tiers/tier-features';
import { ADDON_PRICING } from '@/lib/tiers/public-pricing';
import { FALLBACK_PACKAGE_RUNGS, PACKAGE_UNLOCK_COPY } from '@/lib/package-ladder';

export default function SurfacePicker({ onPick }: { onPick: (tier: string) => void }) {
  return (
    <div className="vs-picker">
      <div className="text-center mb-8">
        <h2 className="text-2xl font-bold mb-2">Pick the package that fits</h2>
        <p className="text-neutral-600">
          Every paid package starts with connecting your inventory — or pay once for a
          designed website and skip the catalog. The rest is a step up from here, not
          a replacement.
        </p>
      </div>

      <button
        type="button"
        onClick={() => onPick('directory_presence')}
        aria-label="Claim your free directory listing"
        className="vs-pick-gateway focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:scale-[0.99] disabled:opacity-50"
      >
        <span className="vs-pick-gateway-body">
          <span className="vs-pick-name">{TIER_DISPLAY_NAMES.directory_presence} (Free)</span>
          <span className="vs-pick-desc whitespace-nowrap">
            Already listed? Get 5 free product slots on the map and your own web address.
          </span>
        </span>
        <span className="vs-pick-gateway-cta">Claim your free listing</span>
      </button>

      <div className="vs-pick-packages">
        {FALLBACK_PACKAGE_RUNGS.map(mode => (
          <button
            key={mode.tierKey}
            type="button"
            onClick={() => onPick(mode.tierKey)}
            className="vs-pick-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:scale-[0.99] disabled:opacity-50"
            data-primary={mode.isPrimary || undefined}
          >
            <span className="vs-pick-card-top">
              <span className="vs-pick-name">{mode.displayName}</span>
              {mode.isPrimary && <span className="vs-pick-badge">Recommended</span>}
            </span>
            <span className="vs-pick-tagline">{mode.tagline}</span>
            <span className="vs-pick-desc">{PACKAGE_UNLOCK_COPY[mode.tierKey]}</span>
            <span className="vs-pick-price">${TIER_PRICING[mode.tierKey]}/mo</span>
          </button>
        ))}
      </div>

      {/* Get Established — the one-time design card (D5). Not a tier: the
          tenant is created on directory_presence and the BSaaS design grant
          is purchased post-signup. Rendered as a gateway strip like Get
          Found since it's an alternative entry path, not a monthly rung. */}
      <button
        type="button"
        onClick={() => onPick('directory_presence')}
        aria-label="Get a designed website — one-time setup"
        className="vs-pick-gateway focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:scale-[0.99] disabled:opacity-50 mt-3 mb-0"
      >
        <span className="vs-pick-gateway-body">
          <span className="vs-pick-name">Get Established (${ADDON_PRICING.established_storefront} once)</span>
          <span className="vs-pick-desc">
            A designed website, set up once — no catalog, no monthly bill.
          </span>
        </span>
        <span className="vs-pick-gateway-cta">Get a website</span>
      </button>

      <p className="text-center text-sm text-neutral-600 mt-6">
        Multiple locations or custom needs?{' '}
        <Link href="/contact?topic=multi-location" className="text-blue-700 font-medium hover:underline">
          Talk to us
        </Link>
      </p>
    </div>
  );
}
