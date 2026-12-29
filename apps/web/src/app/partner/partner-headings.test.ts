import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const css = readFileSync(join(process.cwd(), 'src/app/vs-partner.css'), 'utf8');

describe('partner page heading system', () => {
  it('boxes the partner headings and kicker in the Terrazzo plate language', () => {
    expect(css).toContain('Hallmark boxy heading plates');
    expect(css).toContain('.vs-partner-h1,\n.vs-partner-h2,\n.vs-partner-statement {');
    expect(css).toContain('box-shadow: 7px 7px 0 var(--vs-ink);');
    expect(css).toContain('box-shadow: 3px 3px 0 var(--vs-ink);');
  });

  it('keeps the hero heading scale and display font aligned with the feature pages', () => {
    expect(css).toContain('font-size: clamp(2.5rem, 3.6vw, 3.5rem);');
    expect(css).toContain('font-size: clamp(1.9rem, 2.6vw, 2.5rem);');
    expect(css).toContain('font-family: var(--vs-font-display);');
  });
});
