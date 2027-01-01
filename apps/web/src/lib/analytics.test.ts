import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  trackPublicEvent,
  queueGaEvent,
  emitConversionEvent,
  GA_PENDING_EVENTS_KEY,
} from './analytics';

/**
 * Pins the conversion-beacon contract: events fire live only when the tag is
 * configured on the page (__vs_ga_live set by GtagScript init and the
 * ga-disable opt-out is absent); otherwise they are queued in localStorage
 * for the next tracked page load.
 */
describe('conversion event queue', () => {
  let store: Map<string, string>;

  beforeEach(() => {
    process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID = 'G-TEST';
    store = new Map();
    (globalThis as any).window = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k),
      },
      gtag: vi.fn(),
    };
  });

  afterEach(() => {
    delete (globalThis as any).window;
    delete process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;
  });

  const readQueue = () =>
    store.has(GA_PENDING_EVENTS_KEY) ? JSON.parse(store.get(GA_PENDING_EVENTS_KEY)!) : [];

  it('queueGaEvent appends events in order with params and timestamp', () => {
    queueGaEvent('sign_up', { method: 'auth0' });
    queueGaEvent('claim_completed', { event_category: 'claim' });
    const queue = readQueue();
    expect(queue).toHaveLength(2);
    expect(queue[0].event).toBe('sign_up');
    expect(queue[0].params.method).toBe('auth0');
    expect(queue[0].ts).toBeGreaterThan(0);
    expect(queue[1].event).toBe('claim_completed');
  });

  it('queueGaEvent survives a corrupt stored value... or not: it starts fresh', () => {
    store.set(GA_PENDING_EVENTS_KEY, '{not json');
    expect(() => queueGaEvent('sign_up')).not.toThrow();
  });

  it('emitConversionEvent fires live when __vs_ga_live and not disabled', () => {
    (globalThis as any).window.__vs_ga_live = true;
    emitConversionEvent('sign_up', { method: 'auth0' });
    expect((globalThis as any).window.gtag).toHaveBeenCalledWith('event', 'sign_up', { method: 'auth0' });
    expect(readQueue()).toHaveLength(0);
  });

  it('emitConversionEvent queues when the tag is not live (skipped path)', () => {
    // No __vs_ga_live — e.g. /onboarding, where config never runs.
    emitConversionEvent('sign_up', { method: 'auth0' });
    expect((globalThis as any).window.gtag).not.toHaveBeenCalled();
    expect(readQueue()[0].event).toBe('sign_up');
  });

  it('emitConversionEvent queues when ga-disable was set on a tracked page', () => {
    (globalThis as any).window.__vs_ga_live = true;
    (globalThis as any).window['ga-disable-G-TEST'] = true;
    emitConversionEvent('claim_completed', { event_category: 'claim' });
    expect((globalThis as any).window.gtag).not.toHaveBeenCalled();
    expect(readQueue()[0].event).toBe('claim_completed');
  });

  it('emitConversionEvent is a no-op server-side', () => {
    delete (globalThis as any).window;
    expect(() => emitConversionEvent('sign_up')).not.toThrow();
    expect(() => queueGaEvent('sign_up')).not.toThrow();
    expect(() => trackPublicEvent('cta_click')).not.toThrow();
  });
});
