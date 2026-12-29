import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LandingHero, CAPABILITIES } from './LandingHero';

describe('LandingHero rotation', () => {
  it('includes the hours/store status signal in the hero cycle', () => {
    expect(CAPABILITIES).toContain("Show shoppers you're open — before they click.");
    expect(CAPABILITIES).toHaveLength(4);
  });
});

describe('LandingHero chrome ownership', () => {
  it('no longer embeds a second navigation system inside the hero', () => {
    const html = renderToStaticMarkup(createElement(LandingHero, { businessCount: 61 }));

    expect(html).not.toContain('<nav');
    expect(html).toContain('Your shelf, made visible.');
    expect(html).toContain('Create free account');
    expect(html).toContain('Claim your free listing');
    expect(html).toContain('See a live storefront');
    expect(html).toContain('How it works');
    expect(html).toContain('href="/features/hours"');
    expect(html).toContain('Hours &amp; live status');
  });
});
