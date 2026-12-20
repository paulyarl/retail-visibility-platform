import { describe, it, expect } from 'vitest';
import {
  resolveOfferLadderFromContext,
  effectiveOffers,
  needsWebsite,
  type ResolveOfferContext,
} from '../offer-registry';

const catalogRows = [
  { feature_key: 'established_storefront', price_cents: 24900, billing_cycle: 'one_time', is_active: true, is_private: false },
  { feature_key: 'established_storefront_annual', price_cents: 9900, billing_cycle: 'annual', is_active: true, is_private: false },
  { feature_key: 'managed_plus', price_cents: 9900, billing_cycle: 'monthly', is_active: true, is_private: false },
  { feature_key: 'launch_pack', price_cents: 29900, billing_cycle: 'one_time', is_active: true, is_private: false },
];

const websitePain = {
  ref_id: 'p1',
  business_consequence: 'The website link on your Google listing does not load.',
  severity: 'high',
  confidence: 'verified_on_surface',
  visibility: 'client_safe',
  domain: 'website',
};

const reviewPain = {
  ref_id: 'p2',
  business_consequence: 'Recent Google reviews are unanswered.',
  severity: 'high',
  confidence: 'verified_on_surface',
  visibility: 'client_safe',
  domain: 'review',
};

const catalogFit = {
  capability: 'product_catalog',
  why_it_fits: 'Shoppers search for the products.',
  confidence: 'high',
  visibility: 'client_safe',
  addresses_ref: 'p1',
};

const fullSpine = {
  pains: [websitePain, reviewPain],
  capability_fits: [catalogFit],
  verification_gates: [],
  benefits: ['Free page stays live'],
};

const ctx = (overrides: Partial<ResolveOfferContext> = {}): ResolveOfferContext => ({
  campaign: { gbp_claimed: false, customer_id: null, offer_ladder: null },
  spine: fullSpine,
  catalogRows,
  ...overrides,
});

describe('offer-registry ladder', () => {
  it('orders claim → website → most painful evidence-backed → growth', () => {
    const ladder = resolveOfferLadderFromContext(ctx());
    expect(ladder.tiers.map((t) => t.label)).toEqual([
      'Claim',
      'Website',
      'Most painful evidence-backed',
      'Growth',
    ]);
    expect(ladder.tiers[0].status).toBe('eligible');
    expect(ladder.tiers[1].status).toBe('eligible');
    expect(ladder.tiers[2].status).toBe('eligible');

    const established = ladder.offers.find((o) => o.id === 'get_established');
    expect(established?.eligible).toBe(true);
    expect(established?.priceLabel).toBe('$249 once');
    expect(established?.siteCareLabel).toBe('$99/yr');

    const managed = ladder.offers.find((o) => o.id === 'managed_plus');
    expect(managed?.eligible).toBe(true);
    expect(managed?.priceLabel).toBe('$99/mo');

    const nearby = ladder.offers.find((o) => o.id === 'get_nearby');
    expect(nearby?.eligible).toBe(true);
    expect(nearby?.priceLabel).toBe('$29/mo');

    // Default order: tier 1 claim, tier 2 website, then tier 3 by pain score.
    expect(ladder.effectivePriority.slice(0, 3)).toEqual([
      'get_found_claim',
      'get_established',
      'managed_plus',
    ]);
    expect(ladder.recommendedOfferId).toBe('get_found_claim');
    expect(effectiveOffers(ladder).map((o) => o.id)).toEqual(ladder.effectivePriority);
  });

  it('applies operator priority and exclusions over the default order', () => {
    const prioritized = resolveOfferLadderFromContext(
      ctx({
        campaign: {
          gbp_claimed: false,
          customer_id: null,
          offer_ladder: { priority: ['get_nearby', 'get_established'], excluded: [] },
        },
      }),
    );
    expect(prioritized.effectivePriority.slice(0, 2)).toEqual(['get_nearby', 'get_established']);
    expect(prioritized.recommendedOfferId).toBe('get_nearby');
    expect(prioritized.savedPriority).toEqual(['get_nearby', 'get_established']);

    const excluded = resolveOfferLadderFromContext(
      ctx({
        campaign: {
          gbp_claimed: false,
          customer_id: null,
          offer_ladder: { priority: ['get_established'], excluded: ['get_established'] },
        },
      }),
    );
    expect(excluded.effectivePriority).not.toContain('get_established');
    expect(excluded.offers.find((o) => o.id === 'get_established')?.excluded).toBe(true);
  });

  it('blocks offers whose evidence is behind an open verification gate', () => {
    const ladder = resolveOfferLadderFromContext(
      ctx({
        spine: {
          ...fullSpine,
          verification_gates: [
            { gate: 'Website status', blocks: 'p1', status: 'pending', who_can_answer: 'owner' },
          ],
        },
      }),
    );
    const established = ladder.offers.find((o) => o.id === 'get_established');
    expect(established?.eligible).toBe(false);
    expect(established?.blockedReason).toBe('open_verification_gate');
    expect(ladder.tiers[1].status).toBe('blocked');
  });

  it('marks tier 1 satisfied when the campaign is already claimed', () => {
    const ladder = resolveOfferLadderFromContext(
      ctx({ campaign: { gbp_claimed: true, customer_id: null, offer_ladder: null } }),
    );
    expect(ladder.tiers[0].status).toBe('satisfied');
    expect(ladder.offers.find((o) => o.id === 'get_found_claim')?.blockedReason).toBe('already_claimed');
    expect(ladder.recommendedOfferId).toBe('get_established');
  });

  it('requires pricing before an offer is eligible', () => {
    const ladder = resolveOfferLadderFromContext(ctx({ catalogRows: [] }));
    const established = ladder.offers.find((o) => o.id === 'get_established');
    expect(established?.eligible).toBe(false);
    expect(established?.blockedReason).toBe('pricing_unavailable');
  });

  it('needsWebsite respects confidence, visibility, and gates', () => {
    expect(needsWebsite(fullSpine)).toBe(true);
    expect(
      needsWebsite({
        pains: [{ ...websitePain, confidence: 'verify_with_owner' }],
        capability_fits: [],
      }),
    ).toBe(false);
    expect(
      needsWebsite({
        pains: [{ ...websitePain, visibility: 'internal' }],
        capability_fits: [],
      }),
    ).toBe(false);
    expect(
      needsWebsite({
        pains: [websitePain],
        capability_fits: [],
        verification_gates: [{ gate: 'Site', blocks: 'p1', status: 'pending' }],
      }),
    ).toBe(false);
  });
});
