import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const css = readFileSync(join(process.cwd(), 'src/app/vs-home-redesign.css'), 'utf8');
const read = (p: string) => readFileSync(join(process.cwd(), 'src/app', p), 'utf8');

describe('privacy, terms, legal, FAQ and support heading language', () => {
  it('gives every legal-style page the same boxed kicker and heading plates', () => {
    for (const page of ['privacy/page.tsx', 'terms/page.tsx', 'legal/page.tsx', 'faq/page.tsx', 'support/page.tsx']) {
      expect(read(page)).toContain('vs-page-kicker');
    }
    expect(read('privacy/page.tsx')).toContain('vs-legal-page');
    expect(read('terms/page.tsx')).toContain('vs-legal-page');
    expect(read('legal/page.tsx')).toContain('vs-legal-page');
    expect(css).toContain('.vs-legal-page h1,');
    expect(css).toContain('.vs-faq-page section[class*="bg-gradient"] h1,');
    expect(css).toContain('.vs-support-page h1');
  });

  it('keeps legal and FAQ headings in sentence case', () => {
    expect(read('privacy/page.tsx')).toContain('1. Information we collect');
    expect(read('terms/page.tsx')).toContain('3. Subscription, billing, and trials');
    expect(read('faq/page.tsx')).toContain('Frequently asked questions');
    expect(read('faq/page.tsx')).toContain('category: "Data & privacy"');
    expect(read('faq/page.tsx')).not.toContain('Frequently Asked Questions');
  });
});
