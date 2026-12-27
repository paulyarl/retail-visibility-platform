import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MantineProvider } from '@mantine/core';
import HoursSignalBand from './HoursSignalBand';

describe('HoursSignalBand', () => {
  it('gives platform home a compact, real-badge hours signal', () => {
    const html = renderToStaticMarkup(
      createElement(MantineProvider, null, createElement(HoursSignalBand)),
    );

    expect(html).toContain('Your hours are not a static line');
    expect(html).toContain('Open now');
    expect(html).toContain('Closing soon');
    expect(html).toContain('Christmas Day');
    expect(html).toContain('href="/features/hours"');
    expect(html).toContain('One schedule, several answers');
  });

  it('keeps the homepage signal compact and illustrative', () => {
    const html = renderToStaticMarkup(
      createElement(MantineProvider, null, createElement(HoursSignalBand)),
    );

    expect(html).toContain('Illustrative states from the shared status engine');
    expect(html).not.toContain('Kloudz');
    expect(html).not.toContain('Scan to Share');
    expect(html).not.toContain('bg-gradient');
    expect(html).not.toContain('rounded-xl');
  });
});