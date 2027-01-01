import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { GtagScript, shouldTrackPath, sanitizeGaPath } from './GtagScript';
import { GA_INTERNAL_FLAG, GA_INTERNAL_TTL_MS } from '@/lib/ga-scope';
import { GA_PENDING_EVENTS_KEY } from '@/lib/analytics';

/**
 * Pins the GA4 scope gate: the tag measures the public acquisition funnel,
 * so authenticated tenant-ops surfaces must never send a page_view, and
 * token-bearing funnel paths must not leak secrets into page_path.
 */
describe('shouldTrackPath', () => {
  it('skips tenant ops routes under /t/*', () => {
    expect(shouldTrackPath('/t/tid-sud4ky1c/settings/tenant')).toBe(false);
    expect(shouldTrackPath('/t/tid-sud4ky1c/dashboard')).toBe(false);
    expect(shouldTrackPath('/t/tid-abc')).toBe(false);
    expect(shouldTrackPath('/t')).toBe(false);
  });

  it('keeps public surfaces tracked', () => {
    for (const path of [
      '/',
      '/directory',
      '/directory/some-store',
      '/place',
      '/place/grocery',
      '/place/claim', // bare claim entry (no token) is funnel traffic
      '/products',
      '/products/prod-abc123',
      '/shops',
      '/shops/some-store',
      '/shops/featured',
      '/features',
      '/contact',
      '/tenant/tid-25we5qgj', // public storefront — NOT the /t/* admin shell
      '/tenant/tid-25we5qgj/policies',
      '/g/abc123', // shared diagnostic-gallery shortcode
    ]) {
      expect(shouldTrackPath(path), path).toBe(true);
    }
  });

  it('skips other authenticated/internal surfaces', () => {
    for (const path of [
      '/dashboard', // authenticated PlatformDashboard hub
      '/tenants/tid-abc/users',
      '/settings/profile',
      '/settings/admin/crm/requests',
      '/account',
      '/orders',
      '/my-orders',
      '/cross-tenant',
      '/onboarding',
      '/accept-invitation',
      '/recovery',
      '/auth/login',
      '/auth/callback',
      '/debug',
      '/sentry-example-page',
      '/test-integration',
    ]) {
      expect(shouldTrackPath(path), path).toBe(false);
    }
  });

  it('does not over-match on shared prefixes', () => {
    // /tenant/* is public storefront; must not be caught by the /t/ rule
    expect(shouldTrackPath('/tenant')).toBe(true);
    expect(shouldTrackPath('/tenant/tid-abc')).toBe(true);
  });
});

describe('sanitizeGaPath', () => {
  it('strips claim tokens from the claim funnel path', () => {
    expect(sanitizeGaPath('/directory/claim/clmtok_secret123')).toBe('/directory/claim');
    expect(sanitizeGaPath('/directory/claim/clmtok_secret123/extra')).toBe('/directory/claim');
  });

  it('strips tokens from every token-bearing funnel path', () => {
    const cases: Array<[string, string]> = [
      ['/directory/claim/tok', '/directory/claim'],
      ['/directory/enrich/tok', '/directory/enrich'],
      ['/marketing/claim/tok', '/marketing/claim'],
      ['/place/claim/tok', '/place/claim'],
      ['/preview/tok', '/preview'],
      ['/confirm/tok', '/confirm'],
      ['/prospect-report/tok', '/prospect-report'],
      ['/seed-report/seed-1', '/seed-report'],
    ];
    for (const [input, expected] of cases) {
      expect(sanitizeGaPath(input), input).toBe(expected);
    }
  });

  it('keeps shareable shortcode identifiers in the path', () => {
    // Shortcodes are the public identifier — per-code analytics are useful
    // and nothing secret is exposed by recording them.
    expect(sanitizeGaPath('/g/abc123')).toBe('/g/abc123');
    expect(sanitizeGaPath('/cf/xyz')).toBe('/cf/xyz');
    expect(sanitizeGaPath('/flyer/fl-9')).toBe('/flyer/fl-9');
  });

  it('leaves ordinary paths untouched', () => {
    expect(sanitizeGaPath('/directory')).toBe('/directory');
    expect(sanitizeGaPath('/directory/claim')).toBe('/directory/claim');
    expect(sanitizeGaPath('/directory/claim-verify')).toBe('/directory/claim-verify');
    expect(sanitizeGaPath('/place/grocery')).toBe('/place/grocery');
  });
});

/**
 * Pins the init-script contract: internal-operator suppression
 * (send_page_view:false while the localStorage flag is fresh), the
 * __vs_ga_live marker emitConversionEvent checks, and the queued-conversion
 * drain. The init script is an inline string, so this walks the returned
 * element tree and asserts on its source.
 */
describe('GtagScript init script', () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID = 'G-TEST';
  });

  afterEach(() => {
    delete process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;
  });

  function initScriptSource(): string {
    const el: any = (GtagScript as any)();
    const children = Array.isArray(el?.props?.children) ? el.props.children : [el?.props?.children];
    const init = children.find((c: any) => c?.props?.id === 'gtag-init');
    return String(init?.props?.children ?? '');
  }

  it('returns null without a measurement id', () => {
    delete process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;
    expect((GtagScript as any)()).toBeNull();
  });

  it('suppresses page_view for flagged internal browsers', () => {
    const src = initScriptSource();
    expect(src).toContain(GA_INTERNAL_FLAG);
    expect(src).toContain(String(GA_INTERNAL_TTL_MS));
    expect(src).toContain('send_page_view: false');
  });

  it('marks the tag live and drains queued conversions after config', () => {
    const src = initScriptSource();
    expect(src).toContain('__vs_ga_live = true');
    expect(src).toContain(GA_PENDING_EVENTS_KEY);
    // Drain must come after config so events have a configured target.
    expect(src.indexOf("gtag('config'")).toBeLessThan(src.indexOf(GA_PENDING_EVENTS_KEY));
  });
});
