import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const page = readFileSync(join(process.cwd(), 'src/app/features/hours/page.tsx'), 'utf8');
const sections = readFileSync(join(process.cwd(), 'src/components/features/hours/HoursSections.tsx'), 'utf8');
const hub = readFileSync(join(process.cwd(), 'src/app/features/FeaturesPageClient.tsx'), 'utf8');
const subnav = readFileSync(join(process.cwd(), 'src/components/features/FeatureSubnav.tsx'), 'utf8');
const home = readFileSync(join(process.cwd(), 'src/app/(platform)/page.tsx'), 'utf8');
const homeSignal = readFileSync(join(process.cwd(), 'src/components/landing/ShelfAvailability.tsx'), 'utf8');

describe('/features/hours canonical depth page', () => {
  it('uses the shared feature-page shell and metadata', () => {
    expect(page).toContain('FeatureSubnav current="/features/hours"');
    expect(page).toContain('<HoursSections />');
    expect(page).toContain('<ServiceLayerStrip />');
    expect(page).toContain('<MerchantProofSection />');
    expect(page).toContain('<PackageSelector source="/features/hours" />');
    expect(page).toContain('Your hours, computed live');
    expect(page).toContain('data-artifact-slot="hero-hours"');
  });

  it('covers the full hours depth vector', () => {
    for (const heading of [
      'Four states. One live answer.',
      'The schedule behind the badge',
      'Holiday hours become part of the answer',
      'One state, projected across the journey',
      'What is live, and what depends on setup',
    ]) {
      expect(sections).toContain(heading);
    }
    expect(sections).toContain('christmas_day');
    expect(sections).toContain('Closed for Christmas Day');
    expect(sections).toContain('The next-opening search skips a holiday-closed date.');
    expect(sections).toContain('Google write-back');
    expect(sections).toContain('Assistant hours knowledge');
    expect(sections).toContain('Directory QR');
    expect(sections).toContain('Franchise lock');
  });

  it('renders the real shared badge states and occasion treatment', () => {
    expect(sections).toContain('HoursStatusBadge');
    expect(sections).toContain("status: 'open'");
    expect(sections).toContain("status: 'closing-soon'");
    expect(sections).toContain("status: 'opening-soon'");
    expect(sections).toContain("status: 'closed'");
    expect(sections).toContain("occasion: { key: 'christmas_day', label: 'Christmas Day' }");
  });

  it('routes the hub and shared subnav to the hours depth page', () => {
    expect(hub).toContain('href="/features/hours"');
    expect(hub).toContain('Live Hours');
    expect(hub).toContain("from: '/features', to: '/features/hours'");
    expect(subnav).toContain("{ href: '/features/hours', label: 'Hours' }");
  });

  it('projects the time dimension after the layer strip and proof, not mid-flow', () => {
    expect(home).toContain('<ShelfAvailability />');
    expect(home).toContain('<ServiceLayerStrip showStatusExamples />');
    expect(home).not.toContain('<HoursSignalBand />');
    const signalIndex = home.indexOf('<ShelfAvailability />');
    expect(signalIndex).toBeGreaterThan(home.indexOf('<ServiceLayerStrip'));
    expect(signalIndex).toBeGreaterThan(home.indexOf('<MerchantProofSection />'));
    expect(homeSignal).toContain('Your hours are a state, not a string');
    expect(homeSignal).toContain('href="/features/hours"');
    expect(homeSignal).toContain('Illustrative states from the shared status engine');
  });
});