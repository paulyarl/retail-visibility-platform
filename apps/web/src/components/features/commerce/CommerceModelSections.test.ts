import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import CommerceModelSections from './CommerceModelSections';

describe('CommerceModelSections', () => {
  it('preserves the extracted commerce teaching copy', () => {
    const html = renderToStaticMarkup(createElement(CommerceModelSections));

    expect(html).toContain('Commitment Commerce: a fairer way to sell');
    expect(html).toContain('Traditional E-commerce');
    expect(html).toContain('Professional E-commerce');
    expect(html).toContain('How the Holding Fee Model Works');
    expect(html).toContain('Fair &amp; Transparent Fee Distribution');
    expect(html).toContain('Shopper Choice, Retailer Control');
    expect(html).toContain('Commitment Path');
    expect(html).toContain('Full Payment Path');
    expect(html).toContain('The Shopper&#x27;s Decision Journey');
  });

  it('uses hard-edged surfaces rather than the legacy gradient card treatment', () => {
    const html = renderToStaticMarkup(createElement(CommerceModelSections));

    expect(html).not.toContain('bg-gradient');
    expect(html).not.toContain('rounded-full');
    expect(html).not.toContain('rounded-xl');
    expect(html).not.toContain('shadow-lg');
  });

  it('is linked from the features hub as the canonical commerce detail destination', () => {
    const source = readFileSync(join(process.cwd(), 'src/app/features/page.tsx'), 'utf8');

    expect(source).toContain('href="/features/commerce"');
    expect(source).not.toContain('{/* Payment Path Choice Section */}');
    expect(source).not.toContain('{/* Commitment Commerce Model Section */}');
  });
});
