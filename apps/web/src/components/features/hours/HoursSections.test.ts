import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MantineProvider } from '@mantine/core';
import HoursSections from './HoursSections';

function render() {
  return renderToStaticMarkup(createElement(MantineProvider, null, createElement(HoursSections)));
}

describe('HoursSections', () => {
  it('renders the real state machine, occasion badge, and schedule examples', () => {
    const html = render();

    expect(html).toContain('Four states. One live answer.');
    expect(html).toContain('Open now • Closes at 9:00 PM EST');
    expect(html).toContain('Closing soon • Closes at 9:00 PM EST');
    expect(html).toContain('Opening soon • Opens at 9:00 AM EST');
    expect(html).toContain('Closed for Christmas Day');
    expect(html).toContain('Christmas Day');
    expect(html).toContain('11:00 AM – 3:00 AM');
    expect(html).toContain('9:00 AM – 2:00 PM, 5:00 – 11:00 PM');
  });

  it('uses hard-edged Hallmark surfaces rather than legacy gradient cards', () => {
    const html = render();

    expect(html).toContain('border-2 border-neutral-900');
    expect(html).not.toContain('bg-gradient');
    expect(html).not.toContain('rounded-xl');
    expect(html).not.toContain('rounded-2xl');
    expect(html).not.toContain('shadow-lg');
  });

  it('keeps capability and measurement claims conditional', () => {
    const html = render();

    expect(html).toContain('Conditional on a linked, capability-eligible Google Business Profile');
    expect(html).toContain('Scans measure source=qr landings, not proven store visits.');
    expect(html).toContain('Holiday dates are resolved by the server.');
    expect(html).toContain('the preset is not an automatic closure');
  });
});