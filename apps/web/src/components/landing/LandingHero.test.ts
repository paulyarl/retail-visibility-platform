import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LandingHero, CAPABILITIES } from './LandingHero';
import { TIER_PRICING } from '@/lib/tiers/tier-features';

describe('LandingHero rotation', () => {
  it('includes the hours/store status signal in the hero cycle', () => {
    expect(CAPABILITIES).toContain("Show shoppers you're open — before they click.");
    expect(CAPABILITIES).toHaveLength(4);
  });

  it('names the package that pays for connecting inventory', () => {
    expect(CAPABILITIES[1]).toContain('Get Nearby');
    expect(CAPABILITIES[1]).toContain(`$${TIER_PRICING.discovery}/mo`);
  });
});

describe('LandingHero chrome ownership', () => {
  it('no longer embeds a second navigation system inside the hero', () => {
    const html = renderToStaticMarkup(createElement(LandingHero, { businessCount: 61 }));

    expect(html).not.toContain('<nav');
    expect(html).toContain('Your shelf, made visible.');
    expect(html).toContain('Start free — no card');
    expect(html).toContain('Claim your free listing');
    expect(html).toContain('See a live storefront');
    expect(html).toContain('How it works');
    expect(html).toContain('href="/features/hours"');
    expect(html).toContain('Hours &amp; live status');
  });

  it('renders the first capability at first paint and names Get Found in the subcopy', () => {
    const html = renderToStaticMarkup(createElement(LandingHero, { businessCount: 61 }));

    expect(html).toContain(CAPABILITIES[0]);
    expect(html).toContain('Get Found is free, no card');
  });

  it('makes the claim CTA the primary action and points it at unclaimed listings', () => {
    const html = renderToStaticMarkup(createElement(LandingHero, { businessCount: 61 }));
    const claim = html.indexOf('href="/directory?claim=unclaimed"');
    const signup = html.indexOf('href="/auth/signup?utm_content=hero"');

    expect(claim).toBeGreaterThan(-1);
    expect(signup).toBeGreaterThan(claim);
    expect(html.match(/data-vs-cta="primary"/g) ?? []).toHaveLength(1);
    expect(html.match(/data-vs-cta="secondary"/g) ?? []).toHaveLength(1);
  });

  it('gives the shopper and the skeptic a visible way out of the hero', () => {
    const html = renderToStaticMarkup(createElement(LandingHero, { businessCount: 61 }));
    const claim = html.indexOf('href="/directory?claim=unclaimed"');
    const browse = html.indexOf('href="/directory"');

    expect(browse).toBeGreaterThan(claim);
    expect(html.match(/Browse the directory/g) ?? []).toHaveLength(1);
    expect(html.match(/See a live storefront/g) ?? []).toHaveLength(1);
  });

  it('keeps same-site CTAs in the same tab; only external origins open a new one', () => {
    const html = renderToStaticMarkup(createElement(LandingHero, { businessCount: 61 }));
    const blank = [...html.matchAll(/<a[^>]*target="_blank"[^>]*>/g)].map((m) => m[0]);

    expect(blank).toHaveLength(2);
    for (const tag of blank) {
      expect(tag).toMatch(/href="https:\/\/(place-shelf\.visibleshelf\.com|placeshelf\.store)"/);
    }
  });
});
