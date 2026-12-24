import { describe, expect, it } from 'vitest';
import { normalizeReferenceCity } from '../intelligence/IntelligenceProfileService';

describe('normalizeReferenceCity — state suffix strip', () => {
  it.each([
    ['Indianapolis, IN', 'IN', 'Indianapolis'],
    ['Indianapolis In', 'IN', 'Indianapolis'],
    ['Indianapolis,In', 'IN', 'Indianapolis'],
    ['Indianapolis Indiana', 'IN', 'Indianapolis'],
    ['indianapolis, indiana', 'Indiana', 'Indianapolis'],
    ['Wayne, In', 'IN', 'Wayne'],
    ['Fort Wayne', 'IN', 'Fort Wayne'],
    ['Kansas City', 'MO', 'Kansas City'],
    ['Michigan City', 'IN', 'Michigan City'],
    ['Indianapolis, TX', 'IN', 'Indianapolis, Tx'],
    ['Delaware', 'DE', 'Delaware'],
    ['austin', 'TX', 'Austin'],
    ['Indianapolis, IN', null, 'Indianapolis, In'],
  ])('%s | %s => %s', (city, state, want) => {
    expect(normalizeReferenceCity(city, state)).toBe(want);
  });
});
