"use client";

/**
 * TierRecap — slim chosen-surface summary shown above the signup form.
 * The picker's selection IS preferredTier; "Change" is the only path back.
 */
import { TIER_DISPLAY_NAMES, TIER_PRICING } from '@/lib/tiers/tier-features';

export default function TierRecap({ tier, onChange }: { tier: string; onChange: () => void }) {
  const name = TIER_DISPLAY_NAMES[tier] ?? tier;
  const price = TIER_PRICING[tier];
  const priceLine = tier === 'directory_presence'
    ? 'Free'
    : price != null
      ? `$${price}/mo`
      : '';

  return (
    <div className="vs-recap">
      <div>
        <p className="vs-recap-label">Your surface</p>
        <p className="vs-recap-value">
          {name}
          {priceLine ? <span className="vs-recap-price">{priceLine}</span> : null}
        </p>
      </div>
      <button type="button" onClick={onChange} className="vs-recap-change focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:scale-[0.99] disabled:opacity-50">
        Change
      </button>
    </div>
  );
}
