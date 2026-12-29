import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const hub = readFileSync(join(process.cwd(), 'src/app/features/FeaturesPageClient.tsx'), 'utf8');
const css = readFileSync(join(process.cwd(), 'src/app/vs-home-redesign.css'), 'utf8');
const detailCss = readFileSync(join(process.cwd(), 'src/app/vs-feature-pages.css'), 'utf8');

describe('/features hub heading system', () => {
  it('uses the same kicker-above-heading anatomy in every section', () => {
    for (const [kicker, heading] of [
      ['How you start', 'Three ways in — same account either way'],
      ['Why it happens', 'The invisible shelf problem'],
      ['Where to go deeper', 'Capability chapters'],
      ['Free trial', '14-day free trial'],
      ['What it costs', 'Simple, transparent pricing'],
      ['Partner program', 'Managing stores for clients, not just your own?'],
      ['What&apos;s included', 'Capabilities, not just features'],
      ['The path up', 'Your growth journey'],
      ['Get started', 'Ready to bring your physical shelves online?'],
    ]) {
      const kickerIndex = hub.indexOf(kicker);
      const headingIndex = hub.indexOf(heading, kickerIndex);
      expect(kickerIndex, kicker).toBeGreaterThanOrEqual(0);
      expect(headingIndex, heading).toBeGreaterThan(kickerIndex);
    }
  });

  it('keeps section headings out of the hero scale and off tight line-height', () => {
    expect(css).toContain('.vs-features-page h2:not(.vs-public-footer h2) { font-size: clamp(1.75rem, 2.2vw, 2.25rem) !important; }');
    expect(css).toContain('line-height: 1.12 !important;');
    expect(css).toContain('.vs-features-page .vs-features-section-head');
    expect(css).toContain('.vs-features-page .vs-features-section-fact');
  });

  it('boxes section headings with the Terrazzo plate treatment across hub and home', () => {
    expect(css).toContain('Hallmark boxy heading plates');
    expect(css).toContain('.vs-home-public h1,');
    expect(css).toContain('.vs-home-public h2,');
    expect(css).toContain('box-shadow: 7px 7px 0 var(--vs-ink);');
    expect(css).toContain('.vs-features-page section[class*="bg-neutral-900"] h2');
  });

  it('extends the boxy heading plates to every feature detail sub-page', () => {
    for (const page of [
      '.vs-feature-catalog-page',
      '.vs-feature-visibility-page',
      '.vs-feature-hours-page',
      '.vs-feature-website-page',
      '.vs-feature-storefront-page',
      '.vs-feature-reputation-page',
      '.vs-feature-deposits-page',
      '.vs-feature-commerce-page',
      '.vs-feature-multi-location-page',
      '.vs-why-page',
      '.vs-feature-getting-started-page',
    ]) {
      expect(detailCss).toContain(page);
    }
    expect(detailCss).toContain('Hallmark boxy heading plates');
    expect(detailCss).toContain('box-shadow: 7px 7px 0 var(--vs-ink, #171717);');
  });

  it('drops the legacy uppercase eyebrow and Title Case headings', () => {
    expect(hub).not.toContain('Simple, Transparent Pricing');
    expect(hub).not.toContain('14-Day Free Trial');
    expect(hub).not.toContain('uppercase tracking-widest text-neutral-500 mb-2">Partner program');
  });
});
