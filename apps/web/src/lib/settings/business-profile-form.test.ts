/**
 * Edit Business Profile form helpers.
 *
 * Regression: the logo upload resolved `data.url || data.dataUrl`, so a failed
 * upload still left the browser data URL in the preview and the PATCH went out
 * without a `logo_url`; social links were saved with their raw keys, so a value
 * stored under `x` never matched the `twitter` key every storefront reads.
 */
import { describe, it, expect } from 'vitest';
import {
  buildInitialFormData,
  extractUploadedLogoUrl,
  isValidSocialUrl,
  normalizeSocialLinks,
  normalizeUrlInput,
  sanitizePhoneDraft,
  toSafeString,
} from './business-profile-form';
import { businessProfileFormSchema, businessProfileSchema, normalizePhoneInput } from '@/lib/validation/businessProfile';

describe('extractUploadedLogoUrl', () => {
  it('reads the upload endpoint response shape', () => {
    expect(extractUploadedLogoUrl({ url: 'https://cdn.example.com/logo.png' })).toBe(
      'https://cdn.example.com/logo.png',
    );
  });

  it('accepts the legacy logo_url and dataUrl shapes', () => {
    expect(extractUploadedLogoUrl({ logo_url: 'https://cdn.example.com/a.png' })).toBe(
      'https://cdn.example.com/a.png',
    );
    expect(extractUploadedLogoUrl({ dataUrl: 'https://cdn.example.com/b.png' })).toBe(
      'https://cdn.example.com/b.png',
    );
  });

  it('returns null when the upload produced no URL', () => {
    expect(extractUploadedLogoUrl(undefined)).toBeNull();
    expect(extractUploadedLogoUrl(null)).toBeNull();
    expect(extractUploadedLogoUrl({ url: '' })).toBeNull();
    expect(extractUploadedLogoUrl({ url: '   ' })).toBeNull();
    expect(extractUploadedLogoUrl({ message: 'Upload failed' })).toBeNull();
  });
});

describe('normalizeSocialLinks', () => {
  it('trims values and keeps the canonical keys', () => {
    expect(
      normalizeSocialLinks({
        facebook: ' https://facebook.com/shelfvisible ',
        linkedin: 'https://linkedin.com/company/visibleshelf',
        youtube: 'https://youtube.com/@shelfvisible',
      }),
    ).toEqual({
      facebook: 'https://facebook.com/shelfvisible',
      linkedin: 'https://linkedin.com/company/visibleshelf',
      youtube: 'https://youtube.com/@shelfvisible',
    });
  });

  it('drops blank values so a cleared field removes the link', () => {
    expect(normalizeSocialLinks({ facebook: '', instagram: 'https://instagram.com/x' })).toEqual({
      instagram: 'https://instagram.com/x',
    });
  });

  it('folds the legacy x key onto twitter', () => {
    expect(normalizeSocialLinks({ x: 'https://x.com/shelfvisible' })).toEqual({
      twitter: 'https://x.com/shelfvisible',
    });
  });

  it('converts the claim-flow array shape into the object readers expect', () => {
    expect(
      normalizeSocialLinks([
        { platform: 'facebook', url: 'https://facebook.com/shelfvisible' },
        { platform: 'x', url: 'https://x.com/shelfvisible' },
        { platform: 'youtube', url: '  ' },
      ]),
    ).toEqual({
      facebook: 'https://facebook.com/shelfvisible',
      twitter: 'https://x.com/shelfvisible',
    });
  });

  it('lets an explicit twitter value win over the x alias', () => {
    expect(
      normalizeSocialLinks({ x: 'https://x.com/old', twitter: 'https://x.com/new' }),
    ).toEqual({ twitter: 'https://x.com/new' });
  });

  it('returns undefined when there is nothing to save', () => {
    expect(normalizeSocialLinks(undefined)).toBeUndefined();
    expect(normalizeSocialLinks(null)).toBeUndefined();
    expect(normalizeSocialLinks({})).toBeUndefined();
    expect(normalizeSocialLinks({ facebook: '   ' })).toBeUndefined();
  });
});

describe('toSafeString', () => {
  it('returns strings as-is and coerces null/undefined/arrays/objects to empty string', () => {
    expect(toSafeString('hello')).toBe('hello');
    expect(toSafeString(null)).toBe('');
    expect(toSafeString(undefined)).toBe('');
    expect(toSafeString(['a', 'b'])).toBe('');
    expect(toSafeString({ a: 1 })).toBe('');
    expect(toSafeString(42)).toBe('');
  });
});

describe('normalizeUrlInput', () => {
  it('prepends https:// for bare domains and trims whitespace', () => {
    expect(normalizeUrlInput('  example.com  ')).toBe('https://example.com');
    expect(normalizeUrlInput('www.example.com/shop')).toBe('https://www.example.com/shop');
    expect(normalizeUrlInput('//cdn.example.com/logo.png')).toBe('https://cdn.example.com/logo.png');
  });

  it('upgrades http:// only when upgradeHttp is enabled', () => {
    expect(normalizeUrlInput('http://example.com')).toBe('http://example.com');
    expect(normalizeUrlInput('http://example.com', { upgradeHttp: true })).toBe('https://example.com');
  });

  it('preserves empty and invalid strings cleanly', () => {
    expect(normalizeUrlInput('')).toBe('');
    expect(normalizeUrlInput('   ')).toBe('');
    expect(normalizeUrlInput(null)).toBe('');
    expect(normalizeUrlInput('not a url')).toBe('not a url');
  });
});

describe('phone helpers', () => {
  it('keeps drafts editable without forcing a leading + on empty strings', () => {
    expect(sanitizePhoneDraft('')).toBe('');
    expect(sanitizePhoneDraft('(317) 555-0100')).toBe('(317) 555-0100');
    expect(sanitizePhoneDraft('+1 317 abc 555-0100')).toBe('+1 317  555-0100');
  });

  it('normalizes phone input to E.164 and keeps empty as empty', () => {
    expect(normalizePhoneInput('')).toBe('');
    expect(normalizePhoneInput('+')).toBe('');
    expect(normalizePhoneInput('(317) 555-0100')).toBe('+13175550100');
    expect(normalizePhoneInput('1-317-555-0100')).toBe('+13175550100');
    expect(normalizePhoneInput('+44 20 7946 0958')).toBe('+442079460958');
  });
});

describe('isValidSocialUrl', () => {
  it('accepts empty strings, bare domains, and full URLs', () => {
    expect(isValidSocialUrl('')).toBe(true);
    expect(isValidSocialUrl('facebook.com/myshop')).toBe(true);
    expect(isValidSocialUrl('https://instagram.com/myshop')).toBe(true);
  });

  it('rejects non-URL text', () => {
    expect(isValidSocialUrl('not a link')).toBe(false);
    expect(isValidSocialUrl('justtext')).toBe(false);
  });
});

describe('buildInitialFormData', () => {
  it('sanitizes legacy arrays, nulls, and string coordinates', () => {
    const data = buildInitialFormData({
      business_name: 'Plainfield Store',
      address_line1: '2481 Ascent Way',
      city: 'Plainfield',
      state: 'IN',
      postal_code: '46168',
      country_code: 'us',
      slug: ['bad-array'] as unknown as string,
      social_links: [{ platform: 'x', url: 'https://x.com/shop' }] as unknown as Record<string, string>,
      latitude: '39.707441' as unknown as number,
      longitude: -86.361558,
    });

    expect(data.country_code).toBe('US');
    expect(data.slug).toBe('');
    expect(data.social_links).toEqual({ twitter: 'https://x.com/shop' });
    expect(data.latitude).toBeCloseTo(39.707441);
    expect(data.longitude).toBeCloseTo(-86.361558);
  });
});

describe('businessProfileFormSchema & businessProfileSchema resilience', () => {
  const baseValid = {
    business_name: 'Plainfield Store',
    address_line1: '2481 Ascent Way',
    address_line2: '210',
    city: 'Plainfield',
    state: 'IN',
    postal_code: '46168',
    country_code: 'US',
    phone_number: '(317) 555-0100',
    email: ' OWNER@Example.com ',
    website: 'www.example.com',
    contact_person: null,
    logo_url: null,
    business_description: null,
    latitude: '39.707441',
    longitude: '-86.361558',
  };

  it('validates and normalizes editable fields cleanly even with nulls and bare domains', () => {
    const parsed = businessProfileFormSchema.parse(baseValid);
    expect(parsed.phone_number).toBe('+13175550100');
    expect(parsed.email).toBe('owner@example.com');
    expect(parsed.website).toBe('https://www.example.com');
    expect(parsed.contact_person).toBe('');
    expect(parsed.latitude).toBeCloseTo(39.707441);
    expect(parsed.longitude).toBeCloseTo(-86.361558);
  });

  it('ignores non-string pass-through shapes in businessProfileSchema', () => {
    const parsed = businessProfileSchema.parse({
      ...baseValid,
      hours: { periods: [{ open: '09:00' }], timezone: 'America/Indiana/Indianapolis' },
      seo_tags: ['valid-tag', 123, null],
      slug: ['not-a-string'],
      social_links: [{ platform: 'facebook', url: 'https://facebook.com/shop' }],
    });
    expect(parsed.seo_tags).toEqual(['valid-tag']);
    expect(parsed.slug).toBeUndefined();
    expect(parsed.social_links).toEqual({ facebook: 'https://facebook.com/shop' });
  });
});
