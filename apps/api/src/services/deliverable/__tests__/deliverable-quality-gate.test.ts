/**
 * Unit tests for the deliverable quality + repetition gates.
 *
 * Spec: docs/LocalBiz/marketing_ops_deliverable_source_material_spec.md §5.5, §7.4
 */

import { describe, it, expect } from 'vitest';
import { runDeliverableQualityGate, runRepetitionGate } from '../deliverable-quality-gate';

const CLEAN = 'Your Google profile lists an outdated phone number. Correct it once here and we use that single record to update Google, Yelp, and Facebook so customers reach you.';

describe('runDeliverableQualityGate', () => {
  it('passes clean owner-facing copy', () => {
    expect(runDeliverableQualityGate('nap_report', CLEAN).passed).toBe(true);
  });

  it('fails empty content', () => {
    const r = runDeliverableQualityGate('nap_report', '');
    expect(r.passed).toBe(false);
    expect(r.issues).toContain('content is empty');
  });

  it('flags exclamation marks', () => {
    const r = runDeliverableQualityGate('seo_content', `${CLEAN} Great news!`);
    expect(r.passed).toBe(false);
    expect(r.issues.some((i) => /exclamation/i.test(i))).toBe(true);
  });

  it('flags hype superlatives', () => {
    const r = runDeliverableQualityGate('lead_magnet', `${CLEAN} We are the best in town.`);
    expect(r.passed).toBe(false);
    expect(r.issues.some((i) => /superlative/i.test(i))).toBe(true);
  });

  it('flags pricing absent from the source material', () => {
    const r = runDeliverableQualityGate('service_menu', `${CLEAN} Plans start at $99.`, 'no prices here');
    expect(r.passed).toBe(false);
    expect(r.issues.some((i) => /pricing not present/i.test(i))).toBe(true);
  });

  it('allows pricing present in the source material', () => {
    const r = runDeliverableQualityGate('service_menu', `${CLEAN} Plans start at $99.`, 'tier: $99');
    expect(r.issues.some((i) => /pricing not present/i.test(i))).toBe(false);
  });

  it('flags suspiciously short content', () => {
    const r = runDeliverableQualityGate('gbp_audit', 'Short.');
    expect(r.issues.some((i) => /very short/i.test(i))).toBe(true);
  });

  // Platform-compliance checks apply only to review_responses — the type
  // whose output gets posted to Google/Yelp. Other deliverable types are
  // owner-facing documents where the same phrases are legitimate.
  it('flags review solicitation in review_responses', () => {
    const r = runDeliverableQualityGate('review_responses', `${CLEAN} Please leave us a review on Google.`);
    expect(r.passed).toBe(false);
    expect(r.issues.some((i) => /solicits a review/i.test(i))).toBe(true);
  });

  it('flags AI authorship disclosure in review_responses', () => {
    const r = runDeliverableQualityGate('review_responses', `${CLEAN} This reply was AI-generated for convenience.`);
    expect(r.passed).toBe(false);
    expect(r.issues.some((i) => /AI authorship/i.test(i))).toBe(true);
  });

  it('flags promotional offers in review_responses', () => {
    const r = runDeliverableQualityGate('review_responses', `${CLEAN} Mention this reply for 10% off your next visit.`);
    expect(r.passed).toBe(false);
    expect(r.issues.some((i) => /promotional offer/i.test(i))).toBe(true);
  });

  it('does not apply platform-compliance checks to other deliverable types', () => {
    // A service menu legitimately lists free consultations and a strategy doc
    // may advise asking for reviews — these must not flag.
    const menu = runDeliverableQualityGate('service_menu', `${CLEAN} Free consultation for new customers. Ask happy customers to leave a review.`);
    expect(menu.issues.some((i) => /promotional offer|solicits a review|AI authorship/i.test(i))).toBe(false);
  });
});

describe('runRepetitionGate', () => {
  it('passes when there is no prior outreach', () => {
    expect(runRepetitionGate(CLEAN, '').passed).toBe(true);
  });

  it('flags near-verbatim reuse of an opener line', () => {
    const prior = 'Opener: When customers search for your category, Google Maps sends them to a competitor because your profile phone number is out of date.';
    const content = `${CLEAN}\nWhen customers search for your category, Google Maps sends them to a competitor because your profile phone number is out of date.`;
    const r = runRepetitionGate(content, prior);
    expect(r.passed).toBe(false);
    expect(r.issues[0]).toMatch(/repeats prior outreach/i);
  });

  it('passes distinct copy', () => {
    const prior = 'Opener: Your Yelp listing shows a disconnected number.';
    const r = runRepetitionGate(CLEAN, prior);
    expect(r.passed).toBe(true);
  });
});
