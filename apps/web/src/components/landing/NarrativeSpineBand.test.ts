import { describe, expect, it } from 'vitest';
import { STAGES } from './NarrativeSpineBand';

describe('NarrativeSpineBand time thread', () => {
  it('threads the schedule state through the stages it touches', () => {
    const byLabel = Object.fromEntries(STAGES.map((stage) => [stage.label, stage]));

    expect(byLabel.Found.time).toBeUndefined();
    expect(byLabel.Claimed.time?.note).toContain('verify the schedule once');
    expect(byLabel.Connected.time).toBeUndefined();
    expect(byLabel.Visible.time?.status).toEqual({
      status: 'open',
      label: 'Open now • Closes at 9:00 PM EST',
    });
    expect(byLabel.Visible.time?.note).toContain('supported cards and storefronts');
    expect(byLabel.Chosen.time?.note).toContain('before they drive over');
    expect(byLabel.Measured.time).toBeUndefined();
  });
});
