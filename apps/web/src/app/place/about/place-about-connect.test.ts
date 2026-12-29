/**
 * /place/about — the pre-claim surface must carry the connect ladder
 * (CONNECT_LADDER_COPY_SPEC §2/§4.3): claim your page → connect your catalog
 * → see it live. The triad is three destinations reached through one step,
 * never three unrelated purchases.
 */
import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import PlaceAboutClient from './PlaceAboutClient';
import { AuthProvider } from '@/contexts/AuthContext';
import { MantineProvider } from '@mantine/core';
import { CONNECT_CONNECTIVE_LINE } from '@/lib/package-ladder';

const html = renderToStaticMarkup(
  createElement(MantineProvider, null, createElement(AuthProvider, {
    initialUser: null,
    children: createElement(PlaceAboutClient),
  }))
);

describe('/place/about connect ladder', () => {
  it('names the ladder as a sequence', () => {
    expect(html).toContain('Claim your page. Connect your inventory. See it live.');
  });

  it('connects the triad to the one step it starts from', () => {
    expect(html).toContain(CONNECT_CONNECTIVE_LINE);
  });

  it('names every connect path without replacing the verb', () => {
    expect(html).toContain('approve the Clover or Square connection, send your NRS pricebook, or add your items by hand');
    expect(html).toContain('Connect Your Inventory');
  });

  it('unlocks the free 5 slots with one path, not all four', () => {
    expect(html).toContain('connect on whichever you have — Clover, Square, NRS pricebook or manual entry');
    expect(html).toContain('your first 5 slots are free');
  });

  it('treats the item wizard and a self-curated CSV as manual paths, not POS-only features', () => {
    expect(html).toContain('the item wizard walks you through name, price, variants, photos and categories');
    expect(html).toContain('manual entry (item wizard, or your own CSV)');
  });

  it('frames the first five products as the outcome of connecting, not a standalone offer', () => {
    expect(html).toContain('Step 2 — Connect Preview');
    expect(html).toContain('This is what connecting looks like.');
  });

  it('keeps the connect preview visually anchored in all three ladder steps', () => {
    expect(html).toContain('Step 1 — Claim your page');
    expect(html).toContain('Step 2 — Connect Preview');
    expect(html).toContain('Step 3 — See it live');
    expect(html).toContain('aria-current="step"');
  });

  it('keeps page-live and Google-live as two moments', () => {
    expect(html).toContain('On our product map instantly');
  });

  it('surfaces merchant-controlled claim benefits before inventory', () => {
    expect(html).toContain('Take control before you connect inventory');
    expect(html).toContain('Confirm what you carry');
    expect(html).toContain('Confirm how your store operates');
    expect(html).toContain('Describe your store in your words');
    expect(html).toContain('Choose your store categories');
  });

  it('frames product-line confirmation as useful detail before inventory', () => {
    expect(html).toContain('before you connect inventory');
    expect(html).toContain('without implying live stock');
  });

  it('frames category shelves as owner control rather than a placement unlock', () => {
    expect(html).toContain('secondary categories already assigned');
    expect(html).toContain('confirm, correct, or remove');
    expect(html).toContain('Choose your primary category');
  });

  it('threads the store-status story from public hours to the live answer', () => {
    expect(html).toContain('powered by the hours public sources publish');
    expect(html).toContain('the animated open-or-closed answer on every listing that has them on file');
    expect(html).toContain('correct the hours and the open-or-closed answer follows');
    expect(html).toContain('Own the hours behind the answer');
    expect(html).toContain('your timezone, and special or holiday hours');
  });

  it('shows add-ons after the main packages', () => {
    expect(html.indexOf('Pick the package that fits')).toBeLessThan(html.indexOf('Add-ons that run on what you already have'));
    expect(html.indexOf('Choose Get Seen')).toBeLessThan(html.indexOf('Add-ons that run on what you already have'));
  });

  it('renders the canonical package ladder — free, one-time, and every subscription rung', () => {
    expect(html).toContain('Free. No cost, always.');
    expect(html).toContain('$249 once');
    expect(html).toContain('$29/mo');
    expect(html).toContain('$49/mo');
    expect(html).toContain('Take deposits without the full checkout');
    expect(html).toContain('$99/mo');
    expect(html).toContain('$149/mo');
    expect(html).toContain('$199/mo');
    expect(html).toContain('Claim your free listing');
    expect(html).toContain('Get Found Chain');
    // The free chain rung's CTA is the suggest form — it carries all
    // locations in one submission (migration 453 sibling grouping).
    expect(html).toContain('Suggest your chain');
    expect(html).toContain('/directory/suggest?source=/place/about');
    expect(html).toContain('Up to 5 claimed locations');
    expect(html).toContain('Chains are welcome to the free packages');
    expect(html).toContain('Get Chain Bronze');
    expect(html).toContain('Get Chain Silver');
    expect(html).toContain('Get Chain Gold');
    expect(html).toContain('Get Franchised');
    expect(html).toContain('Per-location pricing');
    expect(html).toContain('Talk to us');
  });

  it('shows the real animated status badge as an illustrative example', () => {
    expect(html).toContain('vs-hours-badge');
    expect(html).toContain('Open now • Closes at 9:00 PM EST');
    expect(html).toContain('Illustrative — the live answer follows the hours on file.');
  });

  it('surfaces directory store-status awareness with every state and a link to hours', () => {
    expect(html).toContain('The directory shows the answer before anyone clicks');
    expect(html).toContain('Opening soon • Opens at 9:00 AM EST');
    expect(html).toContain('Closing soon • Closes at 9:00 PM EST');
    expect(html).toContain('Closed • Opens tomorrow at 9:00 AM EST');
    expect(html).toContain('Hours not listed yet');
    expect(html).toContain('Illustrative states from the shared status engine');
    expect(html).toContain('href="/features/hours"');
    expect(html).toContain('See how hours work');
  });

  it('gives every section the same kicker-above-heading anatomy', () => {
    for (const [kicker, heading] of [
      ['How it works', 'Claim your page. Connect your inventory. See it live.'],
      ['Why it happens', 'Why local shoppers walk past your store to buy online'],
      ['Included free', 'Take control before you connect inventory'],
      ['On the card', 'The directory shows the answer before anyone clicks'],
      ['Connect your inventory', 'This is what connecting looks like.'],
      ['Where listings come from', 'How listings stay useful and current'],
      ['Why pickup works', 'Your store is already built for pickup.'],
      ['What it costs', 'Pick the package that fits'],
      ['Free to claim', 'How to claim your listing'],
      ['Get started', 'Ready to bring your physical shelves online?'],
    ]) {
      const kickerIndex = html.indexOf(kicker);
      const headingIndex = html.indexOf(heading);
      expect(kickerIndex, kicker).toBeGreaterThanOrEqual(0);
      expect(headingIndex, heading).toBeGreaterThan(kickerIndex);
    }
  });

  it('keeps the narrative order: model → problem → benefits → package → claim', () => {
    const order = [
      'Claim your page. Connect your inventory. See it live.',
      'Why local shoppers walk past your store to buy online',
      'Take control before you connect inventory',
      'The directory shows the answer before anyone clicks',
      'This is what connecting looks like.',
      'How listings stay useful and current',
      'Your store is already built for pickup.',
      'Pick the package that fits',
      'How to claim your listing',
    ];
    let last = -1;
    for (const heading of order) {
      const index = html.indexOf(heading);
      expect(index, heading).toBeGreaterThan(last);
      last = index;
    }
  });

  it('avoids internal packaging and catalog jargon in merchant-facing copy', () => {
    expect(html).not.toContain('pre-inventory layer');
    expect(html).not.toContain('non-product attributes');
    expect(html).not.toContain('free gateway');
    expect(html).not.toContain('platform subdomain');
    expect(html).not.toContain('fulfillment center');
    expect(html).not.toContain('pre-seeded place page');
    expect(html).not.toContain('stock-status claim');
    expect(html).not.toContain('merchant-managed middle layer');
  });
});
