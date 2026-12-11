"use client";

/**
 * SurfacePicker — the wizard's one-screen tier choice.
 *
 * Replaces the 8-slide benefit deck for entrants who arrive without a
 * `?tier=`/`?lane=` param. Mirrors FeaturesShowcase's information architecture:
 * the free-claim gateway row, then the Entry Presence triad rendered as three
 * peer modes (not ladder rungs), then the growth ladder as compact rows.
 *
 * Triad copy mirrors ENTRY_PRESENCE_MODES (via FALLBACK_PRESENCE_MODES +
 * MODE_UNLOCK_COPY in lib/presence-modes.ts) — the same source the claim
 * screen and TierUpgradeCard read. Prices come from TIER_PRICING, never
 * hand-typed.
 */
import { TIER_DISPLAY_NAMES, TIER_PRICING } from '@/lib/tiers/tier-features';
import { FALLBACK_PRESENCE_MODES, MODE_UNLOCK_COPY } from '@/lib/presence-modes';

const LADDER = [
  {
    tier: 'commitment',
    blurb: 'Deposit-backed reservations that turn online item search into committed walk-in visits',
  },
  {
    tier: 'ecommerce',
    blurb: 'Full online checkout for counter pickup and local orders, no marketplace commissions',
  },
  {
    tier: 'omnichannel',
    blurb: 'Unified commerce — counter pickup, deposit reservations, and real-time in-store inventory sync',
  },
  {
    tier: 'enterprise',
    blurb: 'Multi-location store network with centralized inventory, API access, and dedicated onboarding',
  },
];

export default function SurfacePicker({ onPick }: { onPick: (tier: string) => void }) {
  return (
    <div className="vs-picker">
      <div className="text-center mb-8">
        <h2 className="text-2xl font-bold mb-2">Pick the surface that fits</h2>
        <p className="text-neutral-600">
          All three paid modes start with connecting your inventory. Choose where your
          customers already look. The rest is a step up from here, not a replacement.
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
            Already listed? Get 5 free product slots.
          </span>
        </span>
        <span className="vs-pick-gateway-cta">Claim your free listing</span>
      </button>

      <div className="vs-pick-triad">
        {FALLBACK_PRESENCE_MODES.map(mode => (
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
            <span className="vs-pick-desc">{MODE_UNLOCK_COPY[mode.tierKey]}</span>
            <span className="vs-pick-price">${TIER_PRICING[mode.tierKey]}/mo</span>
          </button>
        ))}
      </div>

      <div className="vs-pick-ladder">
        <p className="vs-pick-ladder-title">Or start higher on the ladder</p>
        {LADDER.map(item => (
          <button
            key={item.tier}
            type="button"
            onClick={() => onPick(item.tier)}
            className="vs-pick-row focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:scale-[0.99] disabled:opacity-50"
          >
            <span className="vs-pick-name">{TIER_DISPLAY_NAMES[item.tier]}</span>
            <span className="vs-pick-row-price">${TIER_PRICING[item.tier]}/mo</span>
            <span className="vs-pick-desc">{item.blurb}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
