/**
 * Directions short links — /{place|directory}/{slug}/directions.
 *
 * The contract: the rendered href is a short platform URL (what the status
 * bar shows), the handler 307s to the right Google intent (dir vs map), and
 * every hit is recorded server-side as directions_clicked with the visitor's
 * forwarded headers (the same scanTrackingHeaders path the QR short codes
 * use — without it the API records the web host's UA/IP).
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';

const mocks = vi.hoisted(() => ({
  getConsolidated: vi.fn(),
  trackEvent: vi.fn(),
}));

vi.mock('@/services/DirectorySingletonService', () => ({
  directoryService: { getDirectoryConsolidated: mocks.getConsolidated },
}));
vi.mock('@/services/DirectoryPresencePublicService', () => ({
  default: { trackEvent: mocks.trackEvent },
}));
// next/headers runs outside a request scope in tests — the real helper
// degrades to {}, which is what this stub returns.
vi.mock('next/headers', () => ({ headers: vi.fn(async () => new Map()) }));

import {
  resolveDirectionsTarget,
  directionsRedirectResponse,
} from './directions-redirect';

const LISTING = {
  listing: {
    businessName: 'La Fuente Supermarket',
    address: '9421 E Washington St',
    city: 'Indianapolis',
    state: 'IN',
    zipCode: '46229',
    slug: 'la-fuente-supermarket',
  },
};

const req = (path: string) =>
  ({ url: `https://visibleshelf.store${path}`, nextUrl: new URL(`https://visibleshelf.store${path}`) }) as unknown as NextRequest;

describe('resolveDirectionsTarget', () => {
  beforeEach(() => vi.clearAllMocks());

  it('builds a /maps/dir/ destination from name + formatted address', async () => {
    mocks.getConsolidated.mockResolvedValue(LISTING);
    const url = await resolveDirectionsTarget('la-fuente-supermarket');
    expect(url).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=' +
        encodeURIComponent('La Fuente Supermarket, 9421 E Washington St, Indianapolis, IN 46229'),
    );
  });

  it('view=map resolves to the /maps/search/ place result', async () => {
    mocks.getConsolidated.mockResolvedValue(LISTING);
    const url = await resolveDirectionsTarget('la-fuente-supermarket', 'map');
    expect(url).toContain('https://www.google.com/maps/search/?api=1&query=');
  });

  it('returns null when the listing or address is missing', async () => {
    mocks.getConsolidated.mockResolvedValue(null);
    expect(await resolveDirectionsTarget('gone')).toBeNull();
    mocks.getConsolidated.mockResolvedValue({ listing: { businessName: 'No Addr' } });
    expect(await resolveDirectionsTarget('no-addr')).toBeNull();
  });
});

describe('directionsRedirectResponse', () => {
  beforeEach(() => vi.clearAllMocks());

  it('307s to Google and records directions_clicked server-side', async () => {
    mocks.getConsolidated.mockResolvedValue(LISTING);
    const res = await directionsRedirectResponse(req('/place/la-fuente-supermarket/directions'), 'place', 'la-fuente-supermarket');
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toContain('google.com/maps/dir/');
    expect(mocks.trackEvent).toHaveBeenCalledWith(
      'la-fuente-supermarket',
      expect.objectContaining({ eventType: 'directions_clicked' }),
      expect.anything(),
    );
  });

  it('bounces back to the entry page when the slug cannot resolve', async () => {
    mocks.getConsolidated.mockResolvedValue(null);
    const res = await directionsRedirectResponse(req('/directory/gone/directions'), 'directory', 'gone');
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('https://visibleshelf.store/directory/gone');
  });
});
