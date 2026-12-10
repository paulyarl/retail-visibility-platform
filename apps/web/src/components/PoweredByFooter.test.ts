import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PoweredByFooter } from './PoweredByFooter';

describe('PoweredByFooter', () => {
  it('preserves the compact platform links without the legacy emoji prefix', () => {
    const html = renderToStaticMarkup(createElement(PoweredByFooter, {}));

    expect(html).toContain('vs-powered-footer');
    expect(html).toContain('Powered by');
    expect(html).not.toContain('⚡');
    expect(html).toContain('href="/terms"');
    expect(html).toContain('href="/privacy"');
    expect(html).toContain('href="/legal"');
    expect(html).toContain('href="/support"');
    expect(html).toContain('href="/place/about"');
    expect(html).toContain('Claim Your Listing');
  });

  it('honors the business-owner link suppression prop', () => {
    const html = renderToStaticMarkup(createElement(PoweredByFooter, { showBusinessOwnersLink: false }));

    expect(html).not.toContain('Claim Your Listing');
  });
});
