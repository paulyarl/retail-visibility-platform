import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import CommerceModelSections from './CommerceModelSections';

describe('CommerceModelSections', () => {
  it('explains the merchant commerce flow, payment paths, setup, deposit resolution, and measurement loop', () => {
    const html = renderToStaticMarkup(createElement(CommerceModelSections));

    expect(html).toContain('What happens when a shopper is ready to buy');
    expect(html).toContain('Deposit or full payment: you choose what shoppers see');
    expect(html).toContain('What you set up before the first order');
    expect(html).toContain('What happens after pickup, or if they never arrive');
    expect(html).toContain('You can see what happened after the click');
    expect(html).toContain('Get Sales');
    expect(html).toContain('$149/mo');
    expect(html).toContain('You keep 80% of a forfeited deposit; VisibleShelf keeps 20%.');
  });

  it('uses hard-edged surfaces rather than the legacy gradient card treatment', () => {
    const html = renderToStaticMarkup(createElement(CommerceModelSections));

    expect(html).not.toContain('bg-gradient');
    expect(html).not.toContain('rounded-full');
    expect(html).not.toContain('rounded-xl');
    expect(html).not.toContain('shadow-lg');
  });

  it('keeps the commerce CTA away from the POS contact path', () => {
    const ctaSource = readFileSync(join(process.cwd(), 'src/app/features/commerce/CommerceCta.tsx'), 'utf8');
    const pageSource = readFileSync(join(process.cwd(), 'src/app/features/commerce/page.tsx'), 'utf8');

    expect(ctaSource).not.toContain('href="/contact"');
    expect(ctaSource).toContain('See Get Sales pricing');
    expect(pageSource).toContain('Package required');
    expect(pageSource).toContain('Checkout choice');
  });

  it('is linked from the features hub as the canonical commerce detail destination', () => {
    const source = readFileSync(join(process.cwd(), 'src/app/features/FeaturesPageClient.tsx'), 'utf8');

    expect(source).toContain('href="/features/commerce"');
    expect(source).toContain('Deposit checkout, full online payment, pickup, delivery or shipping, and order management');
    expect(source).not.toContain('Commitment commerce, holding deposits');
  });
});
