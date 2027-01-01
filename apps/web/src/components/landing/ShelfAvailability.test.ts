import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MantineProvider } from '@mantine/core';
import ShelfAvailability from './ShelfAvailability';

describe('ShelfAvailability', () => {
  it('projects all five states from the shared status engine', () => {
    const html = renderToStaticMarkup(
      createElement(MantineProvider, null, createElement(ShelfAvailability)),
    );

    expect(html).toContain('Open, closing soon, or closed: shown before a shopper clicks');
    expect(html).toContain('One schedule, set once in your timezone');
    expect(html).toContain('business status becomes shelf status');
    expect(html).toContain('Opening soon • Opens at 9:00 AM EST');
    expect(html).toContain('Open now • Closes at 9:00 PM EST');
    expect(html).toContain('Closing soon • Closes at 9:00 PM EST');
    expect(html).toContain('Closed • Opens tomorrow at 9:00 AM EST');
    expect(html).toContain('Hours not listed yet');
    expect(html).toContain('Should I wait, or come back shortly?');
    expect(html).toContain('Can I go now?');
    expect(html).toContain('Can I still make it?');
    expect(html).toContain('When can I come?');
    expect(html).toContain('Is it open? Nobody has said.');
    expect(html).toContain('href="/features/hours"');
    expect(html).toContain('Illustrative states from the shared status engine');
  });

  it('carries motion through the real badge animations and stays illustrative', () => {
    const html = renderToStaticMarkup(
      createElement(MantineProvider, null, createElement(ShelfAvailability)),
    );

    expect(html).toContain('animate-pulse');
    expect(html).toContain('vs-soon-ping');
    expect(html).toContain('animate-bounce');
    expect(html).not.toContain('Kloudz');
    expect(html).not.toContain('bg-gradient');
    expect(html).not.toContain('rounded-xl');
  });
});
