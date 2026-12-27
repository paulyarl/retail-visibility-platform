/**
 * Pure helpers for the Edit Business Profile form. Kept out of the modal so the
 * upload/normalization rules are unit-testable without rendering React.
 */

import type { BusinessProfile } from '@/lib/validation/businessProfile';

/**
 * Coerce any stored value into a safe input string. Legacy rows and merged
 * onboarding blobs occasionally carry arrays, objects, or null where a string
 * is expected — never pass those raw shapes into a controlled input.
 */
export function toSafeString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/**
 * Normalize a website or social URL on blur/submit:
 * - trims whitespace
 * - leaves empty strings empty
 * - auto-prepends `https://` for bare domains (e.g. `example.com` or `www.example.com`)
 * - upgrades `http://` to `https://` for websites when `upgradeHttp` is true
 */
export function normalizeUrlInput(value: unknown, options: { upgradeHttp?: boolean } = {}): string {
  const raw = toSafeString(value).trim();
  if (!raw) return '';

  if (/^https:\/\//i.test(raw)) {
    return 'https://' + raw.slice(8);
  }
  if (/^http:\/\//i.test(raw)) {
    return (options.upgradeHttp ? 'https://' : 'http://') + raw.slice(7);
  }
  // Protocol-relative URL (e.g. //example.com)
  if (raw.startsWith('//')) {
    return 'https:' + raw;
  }
  // Bare domain (must not contain spaces and must have a dot)
  if (!/\s/.test(raw) && raw.includes('.')) {
    return `https://${raw}`;
  }
  return raw;
}

/**
 * Keep phone input easy to edit while typing: strip unexpected characters but
 * allow spaces, dashes, parentheses, and a leading `+` without forcing `+` on
 * an empty field.
 */
export function sanitizePhoneDraft(value: string): string {
  return value.replace(/[^\d+\s()\-]/g, '');
}

/**
 * Logo upload responds `{ url }`; older callers read `logo_url`/`dataUrl`. Accept
 * all three so the modal always stores the server URL — never the local data URL
 * the browser previewed while the upload was in flight.
 */
export function extractUploadedLogoUrl(payload: unknown): string | null {
  const record = payload as Record<string, unknown> | null | undefined;
  const candidate = record?.url || record?.logo_url || record?.dataUrl;
  return typeof candidate === 'string' && candidate.trim() !== '' ? candidate.trim() : null;
}

/** Legacy social key → the key every storefront surface reads. */
const SOCIAL_KEY_ALIASES: Record<string, string> = { x: 'twitter' };

export type SocialLinksInput =
  | Record<string, string | null | undefined | unknown>
  | Array<{ platform?: string; url?: string }>
  | null
  | undefined;

/**
 * Normalize social links for save: trim, drop blanks (a cleared field means "no
 * link" and must not persist as an empty string) and fold legacy aliases onto
 * their canonical key. The PATCH replaces the whole object, so the result is
 * the complete set of links the profile should keep.
 *
 * The claim flow stores `[{ platform, url }]` in the same column, so accept that
 * shape too and hand back the `{ platform: url }` object every reader expects.
 */
export function normalizeSocialLinks(links: SocialLinksInput): Record<string, string> | undefined {
  if (!links || typeof links !== 'object') return undefined;

  const entries: Array<[string, unknown]> = Array.isArray(links)
    ? links.map((entry) => [String(entry?.platform ?? ''), entry?.url])
    : Object.entries(links);

  const normalized: Record<string, string> = {};
  const aliased: Array<[string, string]> = [];

  for (const [rawKey, rawValue] of entries) {
    if (!rawKey || typeof rawValue !== 'string' || rawValue.trim() === '') continue;
    const canonical = SOCIAL_KEY_ALIASES[rawKey];
    const value = rawValue.trim();
    if (canonical) {
      aliased.push([canonical, value]);
    } else {
      normalized[rawKey] = value;
    }
  }

  // Canonical keys win over aliases when both are present.
  for (const [key, value] of aliased) {
    if (!normalized[key]) normalized[key] = value;
  }

  return Object.keys(normalized).length > 0 ? normalized : undefined;
}

export function isValidSocialUrl(value: string): boolean {
  const normalized = normalizeUrlInput(value);
  if (!normalized) return true;
  try {
    const parsed = new URL(normalized);
    return (parsed.protocol === 'https:' || parsed.protocol === 'http:') && parsed.hostname.includes('.');
  } catch {
    return false;
  }
}

export function buildInitialFormData(profile: Partial<BusinessProfile> | null | undefined): Partial<BusinessProfile> {
  const p = profile || {};
  const toCoord = (v: unknown): number | undefined => {
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'string' && v.trim() !== '') {
      const n = Number(v);
      return Number.isFinite(n) ? n : undefined;
    }
    return undefined;
  };

  return {
    business_name: toSafeString(p.business_name),
    address_line1: toSafeString(p.address_line1),
    address_line2: toSafeString(p.address_line2),
    city: toSafeString(p.city),
    state: toSafeString(p.state),
    postal_code: toSafeString(p.postal_code),
    country_code: toSafeString(p.country_code).toUpperCase(),
    phone_number: toSafeString(p.phone_number),
    email: toSafeString(p.email),
    website: toSafeString(p.website),
    contact_person: toSafeString(p.contact_person),
    logo_url: toSafeString(p.logo_url),
    business_description: toSafeString(p.business_description),
    slug: toSafeString(p.slug),
    social_links: normalizeSocialLinks(p.social_links) || {},
    latitude: toCoord(p.latitude),
    longitude: toCoord(p.longitude),
  };
}
