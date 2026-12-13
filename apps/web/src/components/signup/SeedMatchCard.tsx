"use client";

/**
 * SeedMatchCard — "already listed" claim card for a confident seed match.
 *
 * Claim-first: the primary action routes to the seed's place page, which
 * resolves the right claim path itself (/c/{shortCode} vs #claim-inquiry).
 * The package preview below is what claiming activates — a claimed seed IS a
 * directory_presence tenant whose upgrade surface is the published package
 * ladder (merchant-communication pivot: the Entry Presence triad retired).
 * "Not my business" dismisses back to the generic form.
 */
import { FALLBACK_PACKAGE_RUNGS } from '@/lib/package-ladder';
import { TIER_PRICING } from '@/lib/tiers/tier-features';
import type { SeedMatch } from '@/lib/signup/useSeedMatch';

export default function SeedMatchCard({
  match,
  onClaim,
  onDismiss,
}: {
  match: SeedMatch;
  onClaim: () => void;
  onDismiss: () => void;
}) {
  return (
    <div className="vs-match-card">
      <p className="vs-match-kicker">We found a listing that may be yours</p>
      <div className="vs-match-evi">
        <span className="vs-match-logo">
          {match.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={match.logoUrl} alt={`${match.businessName} logo`} />
          ) : (
            <span className="vs-match-logo-empty">no photo yet</span>
          )}
        </span>
        <span className="vs-match-evi-body">
          <span className="vs-match-name">{match.businessName}</span>
          <span className="vs-match-addr">
            {match.address ? `${match.address}, ` : ''}
            {match.city}
            {match.state ? `, ${match.state}` : ''}
          </span>
          {(match.category || match.snapEbtReported) && (
            <span className="vs-match-chips">
              {match.category && <span className="vs-match-chip">{match.category}</span>}
              {match.snapEbtReported && <span className="vs-match-chip vs-match-chip--ok">SNAP/EBT reported</span>}
            </span>
          )}
        </span>
      </div>
      {match.description && (
        <p className="vs-match-desc">{match.description}</p>
      )}
      <p className="vs-match-note">Listed from public information. Unclaimed.</p>

      <a href={`/place/${match.slug}`} onClick={onClaim} className="vs-match-cta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:scale-[0.99] disabled:opacity-50">
        Claim your free listing
      </a>
      <p className="vs-match-verify">
        We’ll verify it’s your business. Usually a quick call or a document.
      </p>

      <div className="vs-match-packages">
        <p className="vs-match-packages-title">Claiming opens your upgrade paths:</p>
        {FALLBACK_PACKAGE_RUNGS.map(mode => (
          <div key={mode.tierKey} className="vs-match-packages-row">
            <span className="vs-match-packages-name">
              {mode.displayName}
              {mode.isPrimary ? ' (recommended)' : ''}
            </span>
            <span className="vs-match-packages-tag">{mode.tagline}</span>
            <span className="vs-match-packages-price">${TIER_PRICING[mode.tierKey]}/mo</span>
          </div>
        ))}
      </div>

      <button type="button" onClick={onDismiss} className="vs-match-dismiss focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:scale-[0.99] disabled:opacity-50">
        Not my business
      </button>
    </div>
  );
}
