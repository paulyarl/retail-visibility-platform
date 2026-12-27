import { describe, it, expect } from 'vitest';
import {
  tenantCityState,
  tenantLocationLabel,
  locationLabels,
  type TenantItem,
} from './types';

const loc = (over: Partial<TenantItem>): TenantItem => ({
  id: 'tid-x',
  name: 'Kloudz Smoke Shop',
  ...over,
});

describe('tenantCityState', () => {
  it('joins city and state', () => {
    expect(
      tenantCityState(loc({ city: 'East Lansing', state: 'MI' })),
    ).toBe('East Lansing, MI');
  });

  it('handles missing halves', () => {
    expect(tenantCityState(loc({ city: 'Livonia' }))).toBe('Livonia');
    expect(tenantCityState(loc({ state: 'MI' }))).toBe('MI');
    expect(tenantCityState(loc({}))).toBeNull();
  });
});

describe('tenantLocationLabel', () => {
  it('prefers city/state, falls back to street address', () => {
    expect(
      tenantLocationLabel(
        loc({ city: 'Livonia', state: 'MI', addressLine1: '14932 Middlebelt Rd' }),
      ),
    ).toBe('Livonia, MI');
    expect(
      tenantLocationLabel(loc({ addressLine1: '420 Albert Ave' })),
    ).toBe('420 Albert Ave');
    expect(tenantLocationLabel(loc({}))).toBeNull();
  });
});

describe('locationLabels', () => {
  it('labels same-named siblings with city/state', () => {
    const labels = locationLabels([
      loc({ id: 'a', city: 'East Lansing', state: 'MI' }),
      loc({ id: 'b', city: 'Livonia', state: 'MI' }),
    ]);
    expect(labels.get('a')).toBe('East Lansing, MI');
    expect(labels.get('b')).toBe('Livonia, MI');
  });

  it('adds the street address when name + city still collide', () => {
    const labels = locationLabels([
      loc({ id: 'a', city: 'Lansing', state: 'MI', addressLine1: '100 Main St' }),
      loc({ id: 'b', city: 'Lansing', state: 'MI', addressLine1: '200 Main St' }),
    ]);
    expect(labels.get('a')).toBe('100 Main St · Lansing, MI');
    expect(labels.get('b')).toBe('200 Main St · Lansing, MI');
  });

  it('leaves unprofiled locations unlabeled', () => {
    const labels = locationLabels([loc({ id: 'a' }), loc({ id: 'b' })]);
    expect(labels.size).toBe(0);
  });
});
