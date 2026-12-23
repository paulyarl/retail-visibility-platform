import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import PublicFooter from './PublicFooter';

describe('PublicFooter', () => {
  it('renders the shared colophon with canonical platform links', () => {
    const html = renderToStaticMarkup(createElement(PublicFooter, {}));

    expect(html).toContain('vs-public-footer');
    expect(html).toContain('Product');
    expect(html).toContain('About');
    expect(html).toContain('Company');
    expect(html).toContain('href="/features"');
    expect(html).toContain('href="/features#pricing"');
    expect(html).toContain('href="/place/about"');
    expect(html).toContain('href="/place/about#listing-provenance"');
    expect(html).toContain('href="/partner"');
    expect(html).toContain('href="/privacy"');
    expect(html).toContain('href="/terms"');
  });

  it('renders accessible platform icons for social links', () => {
    const html = renderToStaticMarkup(createElement(PublicFooter, {}));

    for (const label of ['Facebook', 'Instagram', 'TikTok', 'X', 'Pinterest', 'LinkedIn', 'Threads']) {
      expect(html).toContain(`aria-label="${label}"`);
    }
    const socialStart = html.indexOf('vs-public-footer-social');
    const socialEnd = html.indexOf('</div>', socialStart);
    const socialHtml = html.slice(socialStart, socialEnd);
    const svgMatches = socialHtml.match(/<svg[^>]*aria-hidden="true"/g) ?? [];
    expect(svgMatches).toHaveLength(7);
  });
});
