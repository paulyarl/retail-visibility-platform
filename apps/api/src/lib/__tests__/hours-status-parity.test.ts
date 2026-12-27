import { describe, it, expect } from 'vitest';
import { computeStoreStatus } from '../hours-utils';
import corpus from '../../../../../shared/hours-status-fixtures.json';

interface Fixture {
  name: string;
  now: string;
  hours: any;
  expected: { isOpen: boolean; status: string; label: string; occasionKey?: string; occasionLabel?: string };
}

const fixtures = (corpus as unknown as { fixtures: Fixture[] }).fixtures;

// Parity contract: apps/web/src/lib/hours-utils.ts mirrors this engine —
// the same corpus file asserts identical results on both sides.
describe('computeStoreStatus parity corpus (shared/hours-status-fixtures.json)', () => {
  for (const f of fixtures) {
    it(f.name, () => {
      const result = computeStoreStatus(f.hours, new Date(f.now));
      expect(result).not.toBeNull();
      expect(result!.isOpen).toBe(f.expected.isOpen);
      expect(result!.status).toBe(f.expected.status);
      expect(result!.label).toBe(f.expected.label);
      if (f.expected.occasionKey || f.expected.occasionLabel) {
        expect(result!.occasion?.key).toBe(f.expected.occasionKey);
        expect(result!.occasion?.label).toBe(f.expected.occasionLabel);
      } else {
        expect(result!.occasion).toBeUndefined();
      }
    });
  }
});
