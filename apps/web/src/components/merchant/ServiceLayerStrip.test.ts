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
    expect(withExamples).toContain('Open now, closes 9 PM');
    expect(withExamples).toContain('Opening soon, opens 9 AM');
    expect(withExamples).toContain('Closing soon, closes 9 PM');
    expect(withExamples).toContain('Status chips are illustrative examples.');

    const withoutExamples = renderToStaticMarkup(
      createElement(MantineProvider, null, createElement(ServiceLayerStrip)),
    );
    expect(withoutExamples).not.toContain('Open now, closes 9 PM');
    expect(withoutExamples).not.toContain('Opening soon, opens 9 AM');
    expect(withoutExamples).not.toContain('Status chips are illustrative examples.');
  });
});
