import { describe, it, expect } from 'vitest';
import { getUpcomingOccasions, type SpecialHoursEntry } from './hours-utils';
import { buildStorefrontSchema } from './storefront-seo';

const iso = (d: Date) => d.toISOString().slice(0, 10);
const daysFromNow = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };

const row = (over: Partial<SpecialHoursEntry>): SpecialHoursEntry => ({
  date: daysFromNow(1),
  isClosed: false,
  open: '10:00',
  close: '18:00',
  ...over,
});

const baseHours = (special: SpecialHoursEntry[]) => ({
  timezone: 'America/Detroit',
  monday: { open: '09:00', close: '21:00' },
  special,
});

describe('getUpcomingOccasions', () => {
  it('returns all periods for today, ordered by period_index', () => {
    const { today } = getUpcomingOccasions(baseHours([
      row({ date: daysFromNow(0), period_index: 1, open: '18:00', close: '23:59' }),
      row({ date: daysFromNow(0), period_index: 0, open: '10:00', close: '14:00' }),
    ]));
    expect(today.map(t => t.open)).toEqual(['10:00', '18:00']);
  });

  it('groups labelled rows into one occasion regardless of the window', () => {
    const { groups } = getUpcomingOccasions(baseHours([
      row({ date: daysFromNow(40), occasion_label: 'Winter holidays' }),
      row({ date: daysFromNow(41), occasion_label: 'Winter holidays', isClosed: true }),
      row({ date: daysFromNow(60), occasion_label: 'Winter holidays' }), // beyond 45d — still included
    ]));
    expect(groups).toHaveLength(1);
    expect(groups[0].label).toBe('Winter holidays');
    expect(groups[0].dates.map(d => d.date)).toEqual([daysFromNow(40), daysFromNow(41), daysFromNow(60)]);
  });

  it('drops ungrouped rows beyond the window; keeps ungrouped rows inside it', () => {
    const { groups } = getUpcomingOccasions(baseHours([
      row({ date: daysFromNow(10) }),
      row({ date: daysFromNow(50) }), // no label, outside 45d → excluded
    ]));
    expect(groups).toHaveLength(1);
    expect(groups[0].label).toBeNull();
    expect(groups[0].dates[0].date).toBe(daysFromNow(10));
  });

  it('keeps multiple periods on one date inside the occasion', () => {
    const { groups } = getUpcomingOccasions(baseHours([
      row({ date: daysFromNow(20), occasion_label: 'NYE', open: '10:00', close: '14:00', period_index: 0 }),
      row({ date: daysFromNow(20), occasion_label: 'NYE', open: '18:00', close: '23:59', period_index: 1 }),
    ]));
    expect(groups[0].dates[0].entries).toHaveLength(2);
  });

  it('sorts groups by first date', () => {
    const { groups } = getUpcomingOccasions(baseHours([
      row({ date: daysFromNow(30), occasion_label: 'Later' }),
      row({ date: daysFromNow(5), occasion_label: 'Sooner' }),
    ]));
    expect(groups.map(g => g.label)).toEqual(['Sooner', 'Later']);
  });
});

describe('buildStorefrontSchema — hours', () => {
  const input = (hours: any) => ({
    type: 'retail',
    businessName: 'Test Shop',
    description: 'Store Catalog from Test Shop.',
    hours,
  });

  it('emits openingHoursSpecification from day-keyed hours', () => {
    const schema = buildStorefrontSchema(input({ monday: { open: '09:00', close: '21:00' }, friday: { open: '09:00', close: '22:00' } }));
    const specs = schema.openingHoursSpecification as any[];
    expect(specs).toHaveLength(2);
    expect(specs[0]).toMatchObject({ dayOfWeek: 'Monday', opens: '09:00', closes: '21:00' });
  });

  it('emits openingHoursSpecification from periods array (string day)', () => {
    const schema = buildStorefrontSchema(input({ periods: [{ day: 'MONDAY', open: '09:00', close: '17:00' }] }));
    expect(schema.openingHoursSpecification).toEqual([
      { '@type': 'OpeningHoursSpecification', dayOfWeek: 'Monday', opens: '09:00', closes: '17:00' },
    ]);
  });

  it('emits specialOpeningHoursSpecification for future non-closed dates; omits closed and past', () => {
    const schema = buildStorefrontSchema(input({
      timezone: 'America/Detroit',
      special: [
        row({ date: daysFromNow(10), open: '10:00', close: '23:59' }),
        row({ date: daysFromNow(11), isClosed: true }),
        row({ date: daysFromNow(-3) }),
      ],
    }));
    const specs = schema.specialOpeningHoursSpecification as any[];
    expect(specs).toHaveLength(1);
    expect(specs[0]).toMatchObject({
      validFrom: daysFromNow(10), validThrough: daysFromNow(10), opens: '10:00', closes: '23:59',
    });
  });

  it('omits both keys when hours has no usable data', () => {
    const schema = buildStorefrontSchema(input({ timezone: 'America/Detroit' }));
    expect(schema.openingHoursSpecification).toBeUndefined();
    expect(schema.specialOpeningHoursSpecification).toBeUndefined();
  });
});
