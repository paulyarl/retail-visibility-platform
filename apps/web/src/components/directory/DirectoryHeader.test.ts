import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import DirectoryHeader from './DirectoryHeader';

describe('DirectoryHeader', () => {
  it('uses the shared public chrome slab rather than the retired gradient banner', () => {
    const html = renderToStaticMarkup(createElement(DirectoryHeader, {}));

    expect(html).toContain('vs-public-chrome');
    expect(html).toContain('data-surface="directory"');
    expect(html).not.toContain('from-blue-600');
    expect(html).not.toContain('to-indigo-700');
  });

  it('links the directory index and home without adding auth actions', () => {
    const html = renderToStaticMarkup(createElement(DirectoryHeader, {}));

    expect(html).toContain('href="/directory"');
    expect(html).toContain('href="/"');
    expect(html).toContain('Browse All');
    expect(html).toContain('Home');
    expect(html).not.toContain('Sign In');
  });
});
