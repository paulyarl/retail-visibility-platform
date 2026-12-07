import { describe, expect, it } from 'vitest';
import { summarizePlaceCoverage } from './place-coverage';

const place = (city: string, state: string, index: number) => ({
  id: `${city}-${index}`,
  businessName: `${city} ${index}`,
  slug: `${city.toLowerCase()}-${index}`,
  city,
  state,
});

describe('summarizePlaceCoverage', () => {
  it('builds Indianapolis-area copy from unique live listings', () => {
    const coverage = summarizePlaceCoverage([
      ...Array.from({ length: 3 }, (_, index) => place('Indianapolis', 'IN', index)),
      place('Greenwood', 'IN', 0),
    ] as any, 2);

    expect(coverage).toMatchObject({
      totalPlaces: 4,
      totalCities: 2,
      totalStates: 1,
      title: 'Local Businesses in Indianapolis, IN — VisibleShelf',
      heroTitle: 'Local Businesses in Indianapolis, IN',
      panelHeading: 'Indiana coverage',
    });
    expect(coverage?.description).toContain(
      '4 local businesses in Indianapolis and 1 nearby Indiana community across 2 categories',
    );
  });

  it('uses multi-state copy when listings span states', () => {
    const coverage = summarizePlaceCoverage([
      place('Indianapolis', 'IN', 0),
      place('Columbus', 'OH', 0),
    ] as any, 1);

    expect(coverage?.title).toBe('Local Businesses Across 2 States — VisibleShelf');
    expect(coverage?.panelHeading).toBe('2-state coverage');
    expect(coverage?.description).toContain('across 2 markets in 2 states');
  });

  it('returns null when no listings carry a usable city', () => {
    expect(summarizePlaceCoverage([])).toBeNull();
  });
});
