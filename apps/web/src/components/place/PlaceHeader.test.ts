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

  it('links the places index, the directory, and home', () => {
    const html = renderToStaticMarkup(createElement(PlaceHeader, {}));

    expect(html).toContain('href="/place"');
    expect(html).toContain('href="/directory"');
    expect(html).toContain('href="/"');
    expect(html).toContain('Browse All');
    expect(html).toContain('Directory');
    expect(html).toContain('Home');
  });
});
