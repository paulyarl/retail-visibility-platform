/**
 * Holiday preset resolver — docs/HOLIDAY_SPECIAL_HOURS_SPEC.md §3.2.
 * Reads shared/holiday-presets.json (JSON is allowed across the api boundary,
 * unlike .ts). All dates are calendar dates ('YYYY-MM-DD') — no tz conversion
 * (same convention as business_hours_special_list: the date IS the label).
 */
import presetCatalog from '../../../../shared/holiday-presets.json';

const WEEKDAY_NUM: Record<string, number> = {
  SUNDAY: 0, MONDAY: 1, TUESDAY: 2, WEDNESDAY: 3, THURSDAY: 4, FRIDAY: 5, SATURDAY: 6,
};

interface HolidayRule {
  key: string;
  label: string;
  rule: 'fixed' | 'nth_weekday' | 'last_weekday' | 'day_after' | 'weekday_after';
  month?: number;
  day?: number;
  weekday?: string;
  n?: number;
  of?: string;
  /** Seasons that straddle year-end (e.g. Jan 1 of "winter 2026-27"). */
  year_offset?: number;
}

interface Pack {
  key: string;
  label: string;
  occasion_label?: string;
  holidays: HolidayRule[];
}

export interface ResolvedHoliday {
  holiday_key: string;
  label: string;
  date: string; // YYYY-MM-DD
  occasion_label?: string;
}

const iso = (d: Date) =>
  `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;

function nthWeekday(year: number, month: number, weekday: number, n: number): Date {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const offset = (weekday - first.getUTCDay() + 7) % 7;
  return new Date(Date.UTC(year, month - 1, 1 + offset + (n - 1) * 7));
}

function lastWeekday(year: number, month: number, weekday: number): Date {
  const d = new Date(Date.UTC(year, month, 0)); // last day of month
  while (d.getUTCDay() !== weekday) d.setUTCDate(d.getUTCDate() - 1);
  return d;
}

function resolveOne(h: HolidayRule, year: number, lookup: (key: string) => Date | undefined): Date {
  const y = year + (h.year_offset ?? 0);
  switch (h.rule) {
    case 'fixed':
      return new Date(Date.UTC(y, (h.month ?? 1) - 1, h.day ?? 1));
    case 'nth_weekday':
      return nthWeekday(y, h.month ?? 1, WEEKDAY_NUM[h.weekday ?? 'MONDAY'] ?? 1, h.n ?? 1);
    case 'last_weekday':
      return lastWeekday(y, h.month ?? 1, WEEKDAY_NUM[h.weekday ?? 'MONDAY'] ?? 1);
    case 'day_after': {
      const base = lookup(h.of ?? '');
      if (!base) throw new Error(`holiday rule "day_after" references unknown key "${h.of}"`);
      const d = new Date(base);
      d.setUTCDate(d.getUTCDate() + 1);
      return d;
    }
    case 'weekday_after': {
      const base = lookup(h.of ?? '');
      if (!base) throw new Error(`holiday rule "weekday_after" references unknown key "${h.of}"`);
      const target = WEEKDAY_NUM[h.weekday ?? 'MONDAY'] ?? 1;
      const d = new Date(base);
      do { d.setUTCDate(d.getUTCDate() + 1); } while (d.getUTCDay() !== target);
      return d;
    }
    default:
      throw new Error(`unknown holiday rule "${(h as HolidayRule).rule}"`);
  }
}

/** All pack keys + labels for the picker. */
export function listHolidayPacks(): Array<{ key: string; label: string }> {
  return (presetCatalog.packs as Pack[]).map(p => ({ key: p.key, label: p.label }));
}

/**
 * Resolve a pack for a given year. Cross-pack references resolve lazily across
 * ALL packs (e.g. retail_season's `day_after 'thanksgiving'` lives in us_federal).
 */
export function resolveHolidayDates(packKey: string, year: number): ResolvedHoliday[] {
  const packs = presetCatalog.packs as Pack[];
  const pack = packs.find(p => p.key === packKey);
  if (!pack) return [];

  const allRules = new Map<string, HolidayRule>();
  for (const p of packs) for (const h of p.holidays) if (!allRules.has(h.key)) allRules.set(h.key, h);
  // Pack-local rules win (e.g. winter_holidays' new_years_day carries
  // year_offset; the same key in us_federal doesn't).
  const packRules = new Map<string, HolidayRule>(pack.holidays.map(h => [h.key, h]));

  const byKey = new Map<string, Date>();
  const resolveKey = (key: string): Date | undefined => {
    const cached = byKey.get(key);
    if (cached) return cached;
    const rule = packRules.get(key) ?? allRules.get(key);
    if (!rule) return undefined;
    const d = resolveOne(rule, year, resolveKey);
    byKey.set(key, d);
    return d;
  };

  return pack.holidays
    .map(h => {
      const d = resolveKey(h.key);
      if (!d) throw new Error(`failed to resolve holiday "${h.key}"`);
      return {
        holiday_key: h.key,
        label: h.label,
        date: iso(d),
        ...(pack.occasion_label ? { occasion_label: pack.occasion_label } : {}),
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}
