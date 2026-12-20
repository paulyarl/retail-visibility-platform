'use client';

/**
 * OfferLadderCard — the prospect's standing on the offer ladder and the
 * operator priority that drives the postcard/packet offer line.
 *
 * Tiers: 1 Claim · 2 Website · 3 Most painful evidence-backed · 4 Growth.
 * Ineligible offers stay visible with the reason but cannot be prioritized.
 * Saves priority/exclusions to the campaign's offer_ladder and refreshes the
 * mailer preview so generation picks up the operator's order.
 */

import { useEffect, useState } from 'react';
import marketingOpsService, {
  type OfferLadder,
  type ResolvedOffer,
  type OfferTierStatus,
} from '@/services/MarketingOpsService';

interface OfferLadderCardProps {
  campaignId: string;
  ladder: OfferLadder | null;
  onUpdated?: (ladder: OfferLadder) => void;
}

const REASON_LABELS: Record<string, string> = {
  already_claimed: 'Already claimed',
  open_verification_gate: 'Blocked by an open verification gate',
  no_verified_signal: 'No verified signal',
  pricing_unavailable: 'Pricing unavailable',
  needs_website_and_catalog: 'Needs both a website and catalog gap',
  needs_multiple_confirmed_gaps: 'Needs two or more confirmed gaps',
  no_multi_location_signal: 'No multi-location signal',
};

const TIER_BADGE: Record<number, string> = {
  1: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  2: 'bg-blue-50 text-blue-800 border-blue-200',
  3: 'bg-purple-50 text-purple-800 border-purple-200',
  4: 'bg-amber-50 text-amber-800 border-amber-200',
};

const STATUS_BADGE: Record<OfferTierStatus, string> = {
  eligible: 'bg-green-50 text-green-800 border-green-200',
  satisfied: 'bg-blue-50 text-blue-800 border-blue-200',
  blocked: 'bg-amber-50 text-amber-800 border-amber-200',
  not_evidenced: 'bg-gray-50 text-gray-600 border-gray-200',
};

const STATUS_LABEL: Record<OfferTierStatus, string> = {
  eligible: 'Eligible',
  satisfied: 'Satisfied',
  blocked: 'Blocked',
  not_evidenced: 'Not evidenced',
};

function reasonLabel(reason: string | null): string {
  if (!reason) return '';
  return REASON_LABELS[reason] ?? reason;
}

export default function OfferLadderCard({ campaignId, ladder, onUpdated }: OfferLadderCardProps) {
  const [current, setCurrent] = useState<OfferLadder | null>(ladder);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setCurrent(ladder);
  }, [ladder]);

  useEffect(() => {
    let cancelled = false;
    marketingOpsService
      .getOfferLadder(campaignId)
      .then((next) => {
        if (!cancelled) setCurrent(next);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [campaignId]);

  const save = async (input: { priority?: string[]; excluded?: string[]; reset?: boolean }) => {
    setBusy(true);
    setError(null);
    try {
      const next = await marketingOpsService.updateOfferLadder(campaignId, input);
      setCurrent(next);
      onUpdated?.(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save offer priority');
    } finally {
      setBusy(false);
    }
  };

  if (!current) {
    return (
      <div className="rounded-lg border border-gray-200 dark:border-neutral-700 p-4">
        <h4 className="text-sm font-semibold text-gray-900 dark:text-white">Offer ladder</h4>
        <p className="mt-1 text-xs text-gray-500">Loading offers…</p>
      </div>
    );
  }

  const byId = new Map(current.offers.map((o) => [o.id, o]));
  const priority = current.effectivePriority
    .map((id) => byId.get(id))
    .filter((o): o is ResolvedOffer => !!o);
  const recommended = current.recommendedOfferId
    ? byId.get(current.recommendedOfferId) ?? null
    : null;
  const hasOverride = !!(current.savedPriority?.length || current.excluded?.length);

  const move = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= priority.length) return;
    const ids = priority.map((o) => o.id);
    [ids[index], ids[target]] = [ids[target], ids[index]];
    void save({ priority: ids });
  };

  const toggleExcluded = (offer: ResolvedOffer) => {
    const excluded = new Set(current.excluded);
    if (excluded.has(offer.id)) excluded.delete(offer.id);
    else excluded.add(offer.id);
    void save({ excluded: [...excluded] });
  };

  return (
    <div className="rounded-lg border border-gray-200 dark:border-neutral-700 p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-gray-900 dark:text-white">Offer ladder</h4>
          <p className="text-[11px] text-gray-500 dark:text-gray-400">
            Standing on the ladder and the offer a postcard/packet sent today would carry.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
              current.savedPriority?.length
                ? 'bg-purple-50 text-purple-800 border-purple-200'
                : 'bg-gray-50 text-gray-600 border-gray-200'
            }`}
          >
            {current.savedPriority?.length ? 'Operator priority' : 'Auto (recommended)'}
          </span>
          {hasOverride && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void save({ reset: true })}
              className="text-[11px] text-blue-600 hover:underline disabled:opacity-50"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Recommended offer if a postcard went out today */}
      <div className="rounded-md border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900 p-3">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-500">
          If a postcard went out today
        </p>
        {recommended ? (
          <>
            <p className="mt-1 text-sm font-semibold text-gray-900 dark:text-white">
              {recommended.name}{' '}
              <span className="font-normal text-gray-600 dark:text-gray-400">— {recommended.priceLabel}</span>
            </p>
            {recommended.evidence.length > 0 && (
              <p className="mt-0.5 text-[11px] text-gray-500 dark:text-gray-400">
                {recommended.evidence.map((e) => e.label).join(' · ')}
              </p>
            )}
          </>
        ) : (
          <p className="mt-1 text-xs text-gray-600 dark:text-gray-400">
            No offer confirmed — the postcard carries the free claim CTA only.
          </p>
        )}
      </div>

      {/* Effective priority — what the documents pick up */}
      <div>
        <div className="flex items-center justify-between">
          <p className="text-[11px] font-semibold text-gray-700 dark:text-gray-300">Mail priority</p>
          <span className="text-[10px] text-gray-400">Postcard = first · Packet = first two</span>
        </div>
        {priority.length === 0 ? (
          <p className="mt-1 text-[11px] text-gray-500">No eligible offers — nothing prints.</p>
        ) : (
          <ol className="mt-1.5 space-y-1.5">
            {priority.map((offer, index) => (
              <li
                key={offer.id}
                className="flex items-start gap-2 rounded border border-gray-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-2 py-1.5"
              >
                <div className="flex flex-col gap-0.5 pt-0.5">
                  <button
                    type="button"
                    aria-label={`Move ${offer.name} up`}
                    disabled={busy || index === 0}
                    onClick={() => move(index, -1)}
                    className="text-[10px] leading-none text-gray-500 hover:text-gray-900 disabled:opacity-30"
                  >
                    ▲
                  </button>
                  <button
                    type="button"
                    aria-label={`Move ${offer.name} down`}
                    disabled={busy || index === priority.length - 1}
                    onClick={() => move(index, 1)}
                    className="text-[10px] leading-none text-gray-500 hover:text-gray-900 disabled:opacity-30"
                  >
                    ▼
                  </button>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`text-[9px] font-semibold px-1.5 py-0.5 rounded border ${TIER_BADGE[offer.tier]}`}
                    >
                      T{offer.tier}
                    </span>
                    <span className="text-xs font-semibold text-gray-900 dark:text-white">{offer.name}</span>
                    <span className="text-[11px] text-gray-600 dark:text-gray-400">{offer.priceLabel}</span>
                  </div>
                  {offer.evidence.length > 0 && (
                    <p className="mt-0.5 text-[10px] text-gray-500 dark:text-gray-400 truncate">
                      {offer.evidence.map((e) => e.label).join(' · ')}
                    </p>
                  )}
                </div>
                <label className="flex items-center gap-1 text-[10px] text-gray-500 shrink-0">
                  <input
                    type="checkbox"
                    checked={false}
                    disabled={busy}
                    onChange={() => toggleExcluded(offer)}
                  />
                  Exclude
                </label>
              </li>
            ))}
          </ol>
        )}
      </div>

      {/* Standing on the ladder — all four tiers, including ineligible */}
      <div>
        <p className="text-[11px] font-semibold text-gray-700 dark:text-gray-300">Standing</p>
        <div className="mt-1.5 grid grid-cols-1 md:grid-cols-2 gap-2">
          {current.tiers.map((tier) => (
            <div
              key={tier.tier}
              className="rounded border border-gray-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 p-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold text-gray-900 dark:text-white">
                  Tier {tier.tier} · {tier.label}
                </p>
                <span
                  className={`text-[9px] font-semibold px-1.5 py-0.5 rounded border ${STATUS_BADGE[tier.status]}`}
                >
                  {STATUS_LABEL[tier.status]}
                </span>
              </div>
              <ul className="mt-1.5 space-y-1.5">
                {tier.offers.map((offer) => (
                  <li key={offer.id} className="text-[11px] leading-snug">
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className={
                          offer.eligible
                            ? 'font-semibold text-gray-900 dark:text-white'
                            : 'text-gray-500 dark:text-gray-400'
                        }
                      >
                        {offer.name}{' '}
                        <span className="font-normal text-gray-500">{offer.priceLabel}</span>
                      </span>
                      {offer.eligible && offer.excluded && (
                        <label className="flex items-center gap-1 text-[10px] text-gray-500 shrink-0">
                          <input
                            type="checkbox"
                            checked
                            disabled={busy}
                            onChange={() => toggleExcluded(offer)}
                          />
                          Excluded
                        </label>
                      )}
                    </div>
                    {offer.eligible ? (
                      offer.evidence.length > 0 ? (
                        <p className="text-[10px] text-gray-500 dark:text-gray-400">
                          {offer.evidence.map((e) => e.label).join(' · ')}
                        </p>
                      ) : null
                    ) : (
                      <p className="text-[10px] text-gray-400">
                        {reasonLabel(offer.blockedReason) || 'Not eligible'}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>

      {error && <p className="text-[11px] text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}
