import { describe, it, expect } from 'vitest';
import {
  merchantVoiceViolations,
  hasMerchantVoiceViolation,
  merchantVoiceCleanup,
} from '../merchant-vocabulary';

describe('merchant-vocabulary', () => {
  it('flags generic-SaaS and internal merchant words', () => {
    expect(merchantVoiceViolations('Unlock seamless growth with our platform solution')).toEqual(
      expect.arrayContaining(['unlock', 'seamless', 'platform', 'solution']),
    );
    expect(merchantVoiceViolations('Your Google listing is missing reviews.')).toEqual([]);
    expect(hasMerchantVoiceViolation('Ask about your tier today')).toBe(true);
    expect(hasMerchantVoiceViolation('Ask about your package today')).toBe(false);
  });

  it('cleans legacy operator-voice jargon for merchant-facing lines', () => {
    const cleaned = merchantVoiceCleanup(
      'The website link on your Google profile leads to a dead end — ensonmarket.com has no HTTPS and returns no content.',
    );
    expect(cleaned).toContain("doesn't load");
    expect(cleaned).not.toContain('HTTPS');
    expect(cleaned).toContain('Google listing');

    const fit = merchantVoiceCleanup(
      'A seeded directory listing gives the lobster counter a category-driven home the GBP lacks.',
    );
    expect(fit).toContain('free directory listing');
    expect(fit).toContain('Google listing');
    expect(fit).not.toContain('GBP');
  });
});
