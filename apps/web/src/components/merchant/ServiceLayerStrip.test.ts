import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MantineProvider } from '@mantine/core';
import ServiceLayerStrip from './ServiceLayerStrip';

describe('ServiceLayerStrip status thread', () => {
  it('shows illustrative status examples only when asked', () => {
    const withExamples = renderToStaticMarkup(
      createElement(MantineProvider, null, createElement(ServiceLayerStrip, { showStatusExamples: true })),
    );
    expect(withExamples).toContain('Open now • Closes at 9:00 PM EST');
    expect(withExamples).toContain('Opening soon • Opens at 9:00 AM EST');
    expect(withExamples).toContain('Closing soon • Closes at 9:00 PM EST');
    expect(withExamples).toContain('Status chips are illustrative examples.');

    const withoutExamples = renderToStaticMarkup(
      createElement(MantineProvider, null, createElement(ServiceLayerStrip)),
    );
    expect(withoutExamples).not.toContain('Open now • Closes at 9:00 PM EST');
    expect(withoutExamples).not.toContain('Opening soon • Opens at 9:00 AM EST');
    expect(withoutExamples).not.toContain('Status chips are illustrative examples.');
  });
});
