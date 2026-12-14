import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import PublicChromeHeader from './PublicChromeHeader';

describe('PublicChromeHeader', () => {
  it('renders the shared slab with default public navigation and sign-in action', () => {
    const html = renderToStaticMarkup(createElement(PublicChromeHeader, {}));

    expect(html).toContain('vs-public-chrome');
    expect(html).toContain('Public navigation');
    expect(html).toContain('href="/features"');
    expect(html).toContain('href="/directory"');
    expect(html).toContain('href="/tenant/tid-25we5qgj"');
    expect(html).toContain('href="/support"');
    expect(html).toContain('href="/partner"');
    expect(html).toContain('Sign In');
  });

  it('supports surface labels, custom links, and suppressed actions', () => {
    const html = renderToStaticMarkup(createElement(PublicChromeHeader, {
      surface: 'place',
      surfaceLabel: 'Places Directory',
      brandHref: '/place',
      showActions: false,
      navItems: [{ href: '/place', label: 'Browse All' }],
    }));

    expect(html).toContain('data-surface="place"');
    expect(html).toContain('Places Directory');
    expect(html).toContain('href="/place"');
    expect(html).toContain('Browse All');
    expect(html).not.toContain('Sign In');
  });
});
