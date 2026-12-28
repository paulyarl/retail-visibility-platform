import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import FeaturesShowcase, { type ShowcaseMode } from './FeaturesShowcase';
import { TIER_PRICING } from '@/lib/tiers/tier-features';

const render = (mode: ShowcaseMode) =>
  renderToStaticMarkup(createElement(FeaturesShowcase, { mode }));

const MODES: ShowcaseMode[] = ['hybrid', 'tabs', 'grid', 'slider'];

// The published package ladder, in claim-upgrade order, with the surface
// labels DirectoryPresenceUpgradeOptionsService returns in
// GATEWAY_PACKAGE_RUNGS (merchant-communication pivot — the Entry Presence
// triad was retired; presence/commitment/ecommerce demoted).
const PACKAGES = [
  { id: 'discovery', surface: 'Google Search, Shopping, and Maps' },
  { id: 'storefront', surface: 'Visible Shelf storefront' },
  { id: 'omnichannel', surface: 'Storefront + checkout' },
  { id: 'professional', surface: 'Everything included' },
];

describe('FeaturesShowcase', () => {
  it.each(MODES)('leads with the free directory gateway in %s mode', (mode) => {
    const html = render(mode);
    expect(html).toContain('Claim your free listing');
    expect(html).toContain('Get Found — Free');
    expect(html).toContain('/directory/add-business');
  });

  it.each(MODES)('never starts the ladder at a paid rung in %s mode', (mode) => {
    const html = render(mode);
    const gateway = html.indexOf('Claim your free listing');
    const firstPaid = html.indexOf(`$${TIER_PRICING.discovery}/mo`);
    expect(gateway).toBeGreaterThan(-1);
    expect(firstPaid).toBeGreaterThan(gateway);
  });

  it.each(['hybrid', 'grid'] as ShowcaseMode[])('renders the package row as a picker in %s mode', (mode) => {
    const html = render(mode);
    expect(html).toContain('Pick the package that fits');
    // The free gateway is a real card in the picker grid, not only the
    // dilemma strip above it — 'Claim your free listing' renders twice.
    expect(html.match(/Claim your free listing/g) ?? []).toHaveLength(2);
    expect(html).toContain('Free directory listing');
    expect(html).toContain('Recommended');
    expect(html).toContain('Clover register');
    expect(html).toContain('Google Shopping feed');
    expect(html).toContain('Add-ons that run on what you already have');
    for (const { id, surface } of PACKAGES) {
      expect(html).toContain(surface);
      expect(html).toContain(`$${TIER_PRICING[id]}/mo`);
    }
    // Non-subscription published packages render as a second row.
    expect(html).toContain('Get Established');
    expect(html).toContain('$249 once');
    // The free chain rung — chains are welcome to the free packages.
    expect(html).toContain('Get Found Chain');
    // Its CTA is the suggest form — one submission carries the whole chain.
    expect(html).toContain('Suggest your chain');
    expect(html).toContain('/directory/suggest?source=/features');
    expect(html).toContain('Every location, listed — free');
    expect(html).toContain('Get Chain');
    expect(html).toContain('Get Franchised');
    expect(html).toContain('Per-location pricing');
    expect(html).toContain('Talk to us');
  });

  it('renders one card per package and no growth-ladder cards while org/enterprise stay unpublished', () => {
    const html = render('grid');
    // GridFeatureCard emits a "Mindset Shift" block per growth tier; the
    // packages render as TriadCard ("Retailer Growth Mindset") instead —
    // The free gateway card + 5 subscription rungs + the 4 published
    // non-subscription packages (Get Established, Get Found Chain, the Get
    // Chain metals card, Get Franchised).
    expect(html.match(/Mindset Shift/g) ?? []).toHaveLength(0);
    expect(html.match(/Retailer Growth Mindset/g)).toHaveLength(10);
  });

  it('reads prices from TIER_PRICING rather than hardcoded strings', () => {
    const html = render('grid');
    for (const id of [
      'discovery',
      'storefront',
      'omnichannel',
      'professional',
    ]) {
      expect(html).toContain(`$${TIER_PRICING[id]}/mo`);
    }
  });

  it('never sells a demoted or unpublished tier', () => {
    const html = render('grid');
    for (const retired of ['Storefront+', 'Commitment', 'E-commerce', 'Enterprise', 'Omnichannel']) {
      expect(html).not.toContain(retired);
    }
  });

  it('uses the canonical package names, not the retired marketing labels', () => {
    const html = render('hybrid');
    expect(html).toContain('Get Found');
    expect(html).toContain('Get Seen');
    expect(html).toContain('Get Nearby');
    expect(html).toContain('Get Sales');
    expect(html).toContain('Get Scale');
    expect(html).not.toContain('DISCOVERY');
  });

  it('drops the unkeepable claims', () => {
    const html = render('hybrid');
    expect(html).not.toContain('guarantee');
    expect(html).not.toContain('instantly');
  });
});
