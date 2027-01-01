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
    expect(page).toContain('<ServiceLayerStrip showStatusExamples />');
    expect(page).toContain('<MerchantProofSection />');
    expect(page).toContain('<PackageSelector source="/features/hours" />');
    expect(page).toContain('Your hours are a state, not a string');
    expect(page).toContain('Also appears in');
    expect(page).toContain('Claimed → Visible → Chosen');
    expect(page).toContain('data-artifact-slot="hero-hours"');
    expect(page).toContain('/directory/suggest?source=features_hours');
  });

  it('covers the full hours depth vector', () => {
    for (const heading of [
      'Five states. One live answer.',
      'None of it works until your hours are set',
      'The schedule behind the badge',
      'Holiday hours become part of the answer',
      'Events that outlast the day',
      'One state, projected across the journey',
      'What shoppers see, and what depends on setup',
    ]) {
      expect(sections).toContain(heading);
    }
    expect(sections).toContain('christmas_day');
    expect(sections).toContain('Closed for Christmas Day');
    expect(sections).toContain("When you're closed for a holiday, the next opening skips that date.");
    expect(sections).toContain('Google listing hours');
    expect(sections).toContain('Assistant answers');
    expect(sections).toContain('Directory QR code');
    expect(sections).toContain('Hours not set yet');
    expect(sections).toContain('Hours not listed yet');
    expect(sections).toContain('Multi-day events');
    expect(sections).toContain('48-hour marathon');
    expect(sections).toContain('Closes Sunday at 6:00 PM EST');
    expect(sections).toContain('Multi-location lock');
    expect(sections).toContain('Temporary closure');
    expect(sections).toContain('QR logo and style');
    expect(sections).toContain('Your timezone');
  });

  it('speaks in the merchant voice, not implementation jargon', () => {
    for (const moment of [
      'Should I wait, or come back shortly?',
      'Can I go now?',
      'Can I still make it?',
      'When can I come?',
    ]) {
      expect(sections).toContain(moment);
    }
    for (const jargon of [
      'isOpen stays false',
      'status union',
      'write-back',
      'Franchise lock',
      '403',
      'endpoints',
      'enqueues',
      'source=qr',
      'tenant',
      'status model',
    ]) {
      expect(sections).not.toContain(jargon);
    }
  });

  it('renders the real shared badge states and occasion treatment', () => {
    expect(sections).toContain('HoursStatusBadge');
    expect(sections).toContain("status: 'open'");
    expect(sections).toContain("status: 'closing-soon'");
    expect(sections).toContain("status: 'opening-soon'");
    expect(sections).toContain("status: 'closed'");
    expect(sections).toContain("status: 'unlisted'");
    expect(sections).toContain("occasion: { key: 'christmas_day', label: 'Christmas Day' }");
  });

  it('routes the hub and shared subnav to the hours depth page', () => {
    expect(hub).toContain("href: '/features/hours'");
    expect(hub).toContain('Live Hours');
    expect(hub).toContain('HoursStatusBadge');
    expect(hub).toContain("status: 'open', label: 'Open now • Closes at 9:00 PM EST'");
    expect(hub).toContain('feature_detail_click');
    expect(hub).toContain('Live hours &amp; status');
    expect(hub).toContain('href="/features/visibility"');
    expect(hub).toContain('href="/features/storefront"');
    expect(subnav).toContain("{ href: '/features/hours', label: 'Hours' }");
  });

  it('projects the time dimension after the layer strip and proof, not mid-flow', () => {
    expect(home).toContain('<ShelfAvailability />');
    expect(home).toContain('<ServiceLayerStrip showStatusExamples />');
    expect(home).not.toContain('<HoursSignalBand />');
    const signalIndex = home.indexOf('<ShelfAvailability />');
    expect(signalIndex).toBeGreaterThan(home.indexOf('<ServiceLayerStrip'));
    expect(signalIndex).toBeGreaterThan(home.indexOf('<MerchantProofSection />'));
    expect(homeSignal).toContain('Open, closing soon, or closed: shown before a shopper clicks');
    expect(homeSignal).toContain('href="/features/hours"');
    expect(homeSignal).toContain('Illustrative states from the shared status engine');
  });
});