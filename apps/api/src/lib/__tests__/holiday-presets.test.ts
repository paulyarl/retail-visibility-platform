import { describe, it, expect } from 'vitest';
import { listHolidayPacks, resolveHolidayDates } from '../holiday-presets';

describe('holiday presets', () => {
  it('resolves fixed dates', () => {
    const dates = resolveHolidayDates('us_federal', 2026);
    expect(dates.find(h => h.holiday_key === 'christmas_day')?.date).toBe('2026-12-25');
    expect(dates.find(h => h.holiday_key === 'independence_day')?.date).toBe('2026-07-04');
  });

  it('resolves nth_weekday (Thanksgiving = 4th Thursday of Nov)', () => {
    const dates = resolveHolidayDates('us_federal', 2026);
    expect(dates.find(h => h.holiday_key === 'thanksgiving')?.date).toBe('2026-11-26');
    expect(dates.find(h => h.holiday_key === 'mlk_day')?.date).toBe('2026-01-19');
  });

  it('resolves last_weekday (Memorial Day = last Monday of May)', () => {
    const dates = resolveHolidayDates('us_federal', 2026);
    expect(dates.find(h => h.holiday_key === 'memorial_day')?.date).toBe('2026-05-25');
    const dates25 = resolveHolidayDates('us_federal', 2025);
    expect(dates25.find(h => h.holiday_key === 'memorial_day')?.date).toBe('2025-05-26');
  });

  it('resolves cross-pack refs (black_friday day_after, cyber_monday weekday_after)', () => {
    const dates = resolveHolidayDates('retail_season', 2026);
    expect(dates.find(h => h.holiday_key === 'black_friday')?.date).toBe('2026-11-27');
    expect(dates.find(h => h.holiday_key === 'cyber_monday')?.date).toBe('2026-11-30');
  });

  it('winter pack spans year-end with occasion_label (Jan 1 of next year)', () => {
    const dates = resolveHolidayDates('winter_holidays', 2026);
    expect(dates.map(h => h.holiday_key)).toEqual([
      'christmas_eve', 'christmas_day', 'new_years_eve', 'new_years_day',
    ]);
    expect(dates.find(h => h.holiday_key === 'new_years_day')?.date).toBe('2027-01-01');
    expect(dates.every(h => h.occasion_label === 'Winter holidays')).toBe(true);
  });

  it('unknown pack resolves empty; packs list is non-empty', () => {
    expect(resolveHolidayDates('nope', 2026)).toEqual([]);
    expect(listHolidayPacks().map(p => p.key)).toContain('us_federal');
  });
});
