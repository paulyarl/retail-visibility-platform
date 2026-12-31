/**
 * Open-now derivation for directory listings.
 *
 * `directory_listings_list.business_hours` stores lowercase day keys
 * ("monday"), but computeStoreStatus looks days up capitalized ("Monday").
 * Before normalization the mismatch made every listing read as closed — the
 * /directory "open now" chip counted listings that merely *had* hours, and the
 * ?openNow=true filter returned nothing.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { normalizeListingHours, computeIsOpenFromHours } from './directory-mv';
import { computeStoreStatus } from '../lib/hours-utils';

describe('normalizeListingHours', () => {
  it('capitalizes stored lowercase day keys', () => {
    expect(
      normalizeListingHours({
        monday: { open: '08:00', close: '20:00', closed: false },
        timezone: 'America/New_York',
      }),
    ).toEqual({
      Monday: { open: '08:00', close: '20:00' },
      timezone: 'America/New_York',
    });
  });

  it('parses legacy "9:00 AM - 5:00 PM" strings', () => {
    expect(normalizeListingHours({ monday: '9:00 AM - 5:00 PM' })).toEqual({
      Monday: { open: '09:00', close: '17:00' },
    });
  });

  it('passes a periods array through when there is no day-map', () => {
    const periods = [{ day: 'MONDAY', open: '09:00', close: '17:00' }];
    expect(normalizeListingHours({ periods, timezone: 'UTC' })).toEqual({
      timezone: 'UTC',
      periods,
    });
  });

  it('drops closed days', () => {
    expect(
      normalizeListingHours({
        sunday: { open: '09:00', close: '18:00', closed: true },
      }),
    ).toBeNull();
  });

  it('keeps periods and special overrides alongside the day-map', () => {
    const periods = [{ day: 'MONDAY', open: '09:00', close: '17:00' }];
    const special = [{ date: '2026-12-31', isClosed: true, note: "New Year's Eve" }];
    expect(
      normalizeListingHours({
        monday: { open: '09:00', close: '17:00' },
        periods,
        special,
        timezone: 'America/New_York',
      }),
    ).toEqual({
      timezone: 'America/New_York',
      Monday: { open: '09:00', close: '17:00' },
      periods,
      special,
    });
  });
});

describe('computeIsOpenFromHours', () => {
  afterEach(() => vi.useRealTimers());

  it('reports open during business hours on a lowercase day-map', () => {
    vi.useFakeTimers();
    // Monday 2026-10-26 12:00 UTC = 08:00 EDT
    vi.setSystemTime(new Date('2026-10-26T12:00:00Z'));
    expect(
      computeIsOpenFromHours({
        monday: { open: '08:00', close: '20:00', closed: false },
        timezone: 'America/New_York',
      }),
    ).toBe(true);
  });

  it('reports closed outside business hours', () => {
    vi.useFakeTimers();
    // Sunday 2026-10-25 22:00 EDT — only Monday hours are configured
    vi.setSystemTime(new Date('2026-10-26T02:00:00Z'));
    expect(
      computeIsOpenFromHours({
        monday: { open: '08:00', close: '20:00', closed: false },
        timezone: 'America/New_York',
      }),
    ).toBe(false);
  });

  it('returns null when the listing has no usable hours', () => {
    expect(computeIsOpenFromHours(null)).toBeNull();
    expect(computeIsOpenFromHours({})).toBeNull();
  });

  it('honors special-hours closures over the regular schedule', () => {
    vi.useFakeTimers();
    // Monday 2026-10-26 12:00 UTC = 08:00 EDT — regular hours are open.
    vi.setSystemTime(new Date('2026-10-26T12:00:00Z'));
    expect(
      computeIsOpenFromHours({
        monday: { open: '08:00', close: '20:00', closed: false },
        special: [{ date: '2026-10-26', isClosed: true, note: 'Holiday' }],
        timezone: 'America/New_York',
      }),
    ).toBe(false);
  });

  it('uses the periods array for multi-period days', () => {
    vi.useFakeTimers();
    // Monday 2026-10-26 16:30 UTC = 12:30 EDT — between the two periods.
    vi.setSystemTime(new Date('2026-10-26T16:30:00Z'));
    expect(
      computeIsOpenFromHours({
        monday: { open: '09:00', close: '12:00' },
        periods: [
          { day: 'MONDAY', open: '09:00', close: '12:00' },
          { day: 'MONDAY', open: '13:00', close: '17:00' },
        ],
        timezone: 'America/New_York',
      }),
    ).toBe(false);
  });
});

describe('computeIsOpenFromHours — overnight ranges', () => {
  afterEach(() => vi.useRealTimers());

  // Kloudz Smoke Shop schedule: every day 11:00 AM – 3:00 AM (closes next day).
  const periods = [
    { day: 'SATURDAY', open: '11:00', close: '03:00' },
    { day: 'SUNDAY', open: '11:00', close: '01:00' },
  ];
  const hours = { periods, timezone: 'America/New_York' };

  it('is open during the pre-midnight segment of an overnight window', () => {
    vi.useFakeTimers();
    // Saturday 2026-12-26 23:00 EST
    vi.setSystemTime(new Date('2026-12-27T04:00:00Z'));
    expect(computeIsOpenFromHours(hours)).toBe(true);
  });

  it('is open during the post-midnight tail of yesterday\'s window', () => {
    vi.useFakeTimers();
    // Sunday 2026-12-27 01:30 EST — Saturday's 11:00–03:00 is still running
    vi.setSystemTime(new Date('2026-12-27T06:30:00Z'));
    const status = computeStoreStatus(hours);
    expect(status?.isOpen).toBe(true);
    expect(status?.label).toContain('Closes at 3:00 AM');
  });

  it('is closed in the gap between overnight close and next open', () => {
    vi.useFakeTimers();
    // Sunday 2026-12-27 04:00 EST — Saturday's window ended at 03:00
    vi.setSystemTime(new Date('2026-12-27T09:00:00Z'));
    const status = computeStoreStatus(hours);
    expect(status?.isOpen).toBe(false);
    expect(status?.label).toContain('Opens today at 11:00 AM');
  });

  it('is open during its own day\'s segment even when the close is next-day', () => {
    vi.useFakeTimers();
    // Sunday 2026-12-27 12:00 EST — inside Sunday's 11:00–01:00
    vi.setSystemTime(new Date('2026-12-27T17:00:00Z'));
    expect(computeIsOpenFromHours(hours)).toBe(true);
  });
});
