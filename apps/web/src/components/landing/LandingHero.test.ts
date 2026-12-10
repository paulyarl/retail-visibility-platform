import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LandingHero } from './LandingHero';

describe('LandingHero chrome ownership', () => {
  it('no longer embeds a second navigation system inside the hero', () => {
    const html = renderToStaticMarkup(createElement(LandingHero, { businessCount: 61 }));

    expect(html).not.toContain('<nav');
    expect(html).toContain('Make your products visible.');
    expect(html).toContain('Find your page');
    expect(html).toContain('See a live storefront');
    expect(html).toContain('How it works');
  });
});
