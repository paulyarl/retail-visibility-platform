/**
 * profileWebsitePitch tests — the "use your free listing as your profile
 * website" invite angle: per-platform field-state detection (GBP Website
 * button, Facebook page link, Instagram bio link), observed-vs-inferred
 * confidence, and the email/spoken copy builders.
 */
import { describe, it, expect } from 'vitest';
import {
  extractProfileWebsiteFindings,
  buildProfileWebsitePitch,
  type ProfileWebsitePitchInput,
} from '../profileWebsitePitch';

const ba = (over: Record<string, any> = {}) => ({
  platforms: {},
  ...over,
});

describe('extractProfileWebsiteFindings', () => {
  it('returns nothing with no evidence', () => {
    expect(extractProfileWebsiteFindings({})).toEqual([]);
    expect(extractProfileWebsiteFindings({ baAuditData: ba() })).toEqual([]);
  });

  it('google — observed GBP with no website field → missing (observed)', () => {
    const findings = extractProfileWebsiteFindings({
      baAuditData: ba({
        platforms: { google: { profile_status: 'unclaimed', displayed_website: null } },
        website: { status: 'none_found' },
      }),
    });
    expect(findings).toEqual([
      expect.objectContaining({ platform: 'google', condition: 'missing', confidence: 'observed' }),
    ]);
  });

  it('google — empty website field still fires when the business HAS a working site', () => {
    // The GBP button is empty even though a site exists — the sharpest
    // version of the pitch: fill the field with the listing URL.
    const findings = extractProfileWebsiteFindings({
      baAuditData: ba({
        platforms: { google: { profile_status: 'claimed', displayed_website: null } },
        website: { status: 'working', url: 'https://example.com' },
      }),
    });
    expect(findings).toEqual([
      expect.objectContaining({ platform: 'google', condition: 'missing', confidence: 'observed' }),
    ]);
  });

  it('google — displayed_website present + working site → no finding', () => {
    const findings = extractProfileWebsiteFindings({
      baAuditData: ba({
        platforms: { google: { profile_status: 'claimed', displayed_website: 'https://example.com' } },
        website: { status: 'working' },
      }),
    });
    expect(findings).toEqual([]);
  });

  it('google — ground-truth packet with no website → missing (observed)', () => {
    const findings = extractProfileWebsiteFindings({
      gbpGroundTruth: { observed: true, website: null },
    });
    expect(findings).toEqual([
      expect.objectContaining({ platform: 'google', condition: 'missing', confidence: 'observed' }),
    ]);
  });

  it('google — ground-truth website present suppresses missing', () => {
    const findings = extractProfileWebsiteFindings({
      baAuditData: ba({ website: { status: 'none_found' } }),
      gbpGroundTruth: { observed: true, website: 'https://example.com' },
    });
    expect(findings).toEqual([]);
  });

  it('google — hijacked site status → hijacked (inferred when no GBP read)', () => {
    const findings = extractProfileWebsiteFindings({
      baAuditData: ba({ website: { status: 'hijacked', url: 'http://spam.example' } }),
    });
    expect(findings).toEqual([
      expect.objectContaining({ platform: 'google', condition: 'hijacked', confidence: 'inferred' }),
    ]);
  });

  it('google — hijacked with displayed_website → observed', () => {
    const findings = extractProfileWebsiteFindings({
      baAuditData: ba({
        platforms: { google: { profile_status: 'claimed', displayed_website: 'http://spam.example' } },
        website: { status: 'hijacked' },
      }),
    });
    expect(findings).toEqual([
      expect.objectContaining({ platform: 'google', condition: 'hijacked', confidence: 'observed' }),
    ]);
  });

  it('google — broken site status → broken', () => {
    const findings = extractProfileWebsiteFindings({
      baAuditData: ba({ website: { status: 'broken' } }),
    });
    expect(findings).toEqual([
      expect.objectContaining({ platform: 'google', condition: 'broken', confidence: 'inferred' }),
    ]);
  });

  it('google — platform-bound WC_DOMAIN_HIJACKED binds to google observed', () => {
    const findings = extractProfileWebsiteFindings({
      baAuditData: ba({
        detected_signals: [{ code: 'WC_DOMAIN_HIJACKED', platforms: ['google'] }],
      }),
    });
    expect(findings).toEqual([
      expect.objectContaining({ platform: 'google', condition: 'hijacked', confidence: 'observed' }),
    ]);
  });

  it('google — gap_analysis website_present gap → missing', () => {
    const findings = extractProfileWebsiteFindings({
      baAuditData: ba({
        platforms: { google: { profile_status: 'unclaimed' } },
        gap_analysis: {
          gaps: [{ platform: 'google', field: 'website_present', expected: true, actual: false }],
        },
      }),
    });
    expect(findings).toEqual([
      expect.objectContaining({ platform: 'google', condition: 'missing', confidence: 'observed' }),
    ]);
  });

  it('unable_to_verify GBP is inert', () => {
    const findings = extractProfileWebsiteFindings({
      baAuditData: ba({
        platforms: { google: { profile_status: 'unable_to_verify' } },
        website: { status: 'none_found' },
      }),
    });
    expect(findings).toEqual([]);
  });

  it('facebook — observed page + no site → missing (inferred)', () => {
    const findings = extractProfileWebsiteFindings({
      baAuditData: ba({
        platforms: { facebook: { profile_status: 'unclaimed' } },
        website: { status: 'none_found' },
      }),
    });
    expect(findings).toEqual([
      expect.objectContaining({ platform: 'facebook', condition: 'missing', confidence: 'inferred' }),
    ]);
  });

  it('facebook — page observed + broken site → broken (inferred)', () => {
    const findings = extractProfileWebsiteFindings({
      baAuditData: ba({
        platforms: { facebook: { profile_status: 'claimed' } },
        website: { status: 'broken' },
      }),
    });
    // Google picks up the site-level broken (dominant surface); facebook
    // carries the same condition as inferred.
    expect(findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ platform: 'facebook', condition: 'broken', confidence: 'inferred' }),
      ]),
    );
  });

  it('facebook — platform-bound WC_BROKEN_WEBSITE → broken (observed); google picks up the site-level condition as inferred', () => {
    const findings = extractProfileWebsiteFindings({
      baAuditData: ba({
        platforms: { facebook: { profile_status: 'claimed' } },
        detected_signals: [{ code: 'WC_BROKEN_WEBSITE', platforms: ['facebook'] }],
      }),
    });
    expect(findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ platform: 'facebook', condition: 'broken', confidence: 'observed' }),
        expect.objectContaining({ platform: 'google', condition: 'broken', confidence: 'inferred' }),
      ]),
    );
  });

  it('facebook — cat-id has_website false → missing (observed)', () => {
    const findings = extractProfileWebsiteFindings({
      catAuditData: {
        digital_footprint: { platforms_found: [{ platform: 'facebook', has_website: false }] },
      },
    });
    expect(findings).toEqual([
      expect.objectContaining({ platform: 'facebook', condition: 'missing', confidence: 'observed' }),
    ]);
  });

  it('facebook — cat-id has_website true suppresses inferred missing', () => {
    const findings = extractProfileWebsiteFindings({
      baAuditData: ba({ website: { status: 'none_found' } }),
      catAuditData: {
        digital_footprint: { platforms_found: [{ platform: 'facebook', has_website: true }] },
      },
    });
    expect(findings.filter((f) => f.platform === 'facebook')).toEqual([]);
  });

  it('instagram — bio observed via social profile + no site → missing (inferred)', () => {
    const findings = extractProfileWebsiteFindings({
      baAuditData: ba({ website: { status: 'none_found' } }),
      socialProfiles: [{ platform: 'instagram', url: 'https://instagram.com/shop' }],
    });
    expect(findings).toEqual([
      expect.objectContaining({ platform: 'instagram', condition: 'missing', confidence: 'inferred' }),
    ]);
  });

  it('instagram — channel scan explicit empty website field → missing (observed)', () => {
    const findings = extractProfileWebsiteFindings({
      baAuditData: ba({
        channels_scanned: [{ channel: 'instagram', url: 'https://instagram.com/shop', rendered: true, website: '' }],
      }),
    });
    expect(findings).toEqual([
      expect.objectContaining({ platform: 'instagram', condition: 'missing', confidence: 'observed' }),
    ]);
  });

  it('unseen facebook/instagram produce no findings', () => {
    const findings = extractProfileWebsiteFindings({
      baAuditData: ba({ website: { status: 'none_found' } }),
    });
    expect(findings).toEqual([]);
  });

  it('multi-platform: google missing + facebook missing → both findings, worst first', () => {
    const findings = extractProfileWebsiteFindings({
      baAuditData: ba({
        platforms: {
          google: { profile_status: 'unclaimed', displayed_website: null },
          facebook: { profile_status: 'unclaimed' },
        },
        website: { status: 'none_found' },
      }),
    });
    expect(findings.map((f) => f.platform)).toEqual(['google', 'facebook']);
    expect(findings.find((f) => f.platform === 'google')?.confidence).toBe('observed');
    expect(findings.find((f) => f.platform === 'facebook')?.confidence).toBe('inferred');
  });

  it('hijacked outranks missing on the same platform', () => {
    const findings = extractProfileWebsiteFindings({
      baAuditData: ba({
        platforms: { google: { profile_status: 'claimed', displayed_website: null } },
        website: { status: 'hijacked' },
      }),
    });
    expect(findings).toEqual([
      expect.objectContaining({ platform: 'google', condition: 'hijacked' }),
    ]);
  });
});

describe('buildProfileWebsitePitch', () => {
  it('null with no findings', () => {
    expect(buildProfileWebsitePitch([], 'https://example.com/place/x')).toEqual({
      pitch: null,
      spokenPitch: null,
    });
  });

  it('email pitch names the observed field and hands the listing URL + claim', () => {
    const { pitch, spokenPitch } = buildProfileWebsitePitch(
      [{ platform: 'google', condition: 'missing', confidence: 'observed', basis: 'x' }],
      'https://platform.test/place/acme-mart',
    );
    expect(pitch).toContain('the Website field on your Google Business Profile is empty');
    expect(pitch).toContain('https://platform.test/place/acme-mart');
    expect(pitch).toContain("claim the listing (it's free)");
    expect(spokenPitch).toContain('the Website field on your Google Business Profile is empty');
    expect(spokenPitch).not.toContain('https://');
    expect(spokenPitch).toContain("I'll send you the link");
  });

  it('hijacked phrasing and multi-platform field naming', () => {
    const { pitch } = buildProfileWebsitePitch(
      [
        { platform: 'google', condition: 'hijacked', confidence: 'observed', basis: 'x' },
        { platform: 'facebook', condition: 'missing', confidence: 'observed', basis: 'x' },
        { platform: 'instagram', condition: 'missing', confidence: 'observed', basis: 'x' },
      ],
      'https://platform.test/place/acme-mart',
    );
    expect(pitch).toContain("opens a page that isn't yours");
    expect(pitch).toContain('your Facebook page has no website link');
    expect(pitch).toContain('your Google profile, your Facebook page, and your Instagram bio');
  });

  it('inferred-only findings compose a definite pitch; mixed confidence hedges the inferred tail', () => {
    const mixed = buildProfileWebsitePitch(
      [
        { platform: 'google', condition: 'missing', confidence: 'observed', basis: 'x' },
        { platform: 'instagram', condition: 'missing', confidence: 'inferred', basis: 'x' },
      ],
      'https://platform.test/place/acme-mart',
    );
    expect(mixed.pitch).toContain('If the website field on your Instagram bio is empty too');

    const inferredOnly = buildProfileWebsitePitch(
      [{ platform: 'facebook', condition: 'missing', confidence: 'inferred', basis: 'x' }],
      'https://platform.test/place/acme-mart',
    );
    expect(inferredOnly.pitch).toContain("couldn't find a working website link on your Facebook page");
    expect(inferredOnly.pitch).not.toContain('the same fix covers it');
  });
});
