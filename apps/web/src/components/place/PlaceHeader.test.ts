import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import PlaceHeader from './PlaceHeader';

describe('PlaceHeader', () => {
  it('uses the shared public chrome slab rather than the retired gradient banner', () => {
    const html = renderToStaticMarkup(createElement(PlaceHeader, {}));

    expect(html).toContain('vs-public-chrome');
    expect(html).toContain('data-surface="place"');
    expect(html).not.toContain('from-violet-600');
    expect(html).not.toContain('to-indigo-700');
  });

  it('links home and one directory browse destination', () => {
    const html = renderToStaticMarkup(createElement(PlaceHeader, {}));

    expect(html).toContain('href="/place"');
    expect(html).not.toContain('href="/directory"');
    expect(html).toContain('href="/"');
    expect(html).not.toContain('Browse All');
    expect(html).toContain('Directory');
    expect(html).toContain('Home');
  });
});
