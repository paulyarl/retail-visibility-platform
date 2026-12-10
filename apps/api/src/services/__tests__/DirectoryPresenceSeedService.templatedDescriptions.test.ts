/**
 * listTemplatedDescriptionSeeds — template-shape guardrails.
 *
 * The worklist's shape fallback exists for rows whose provenance was stamped
 * by a non-narrative audit lane while the underlying copy stayed boilerplate.
 * Analyst narratives can themselves be clamped to one long sentence, so the
 * SQL must bound the shape check to composer-sized output and exempt the
 * narrative provenance lanes.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockQueryRawUnsafe } = vi.hoisted(() => ({
  mockQueryRawUnsafe: vi.fn(),
}));

vi.mock('../../prisma', () => ({
  prisma: {
    $queryRawUnsafe: mockQueryRawUnsafe,
  },
}));

vi.mock('../../audit', () => ({ audit: vi.fn() }));
vi.mock('../../logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import DirectoryPresenceSeedService from '../DirectoryPresenceSeedService';
import { DESCRIPTION_MAX, DISCLOSURE_SENTENCE } from '../directory/SeedSeoComposer';

describe('listTemplatedDescriptionSeeds', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockQueryRawUnsafe.mockResolvedValue([]);
  });

  it('bounds the literal-template shape fallback to composer-sized, non-narrative copy', async () => {
    await DirectoryPresenceSeedService.listTemplatedDescriptionSeeds();

    const [sql, ...params] = mockQueryRawUnsafe.mock.calls[0] as any[];
    expect(params.slice(0, 3)).toEqual([
      DISCLOSURE_SENTENCE.length,
      DISCLOSURE_SENTENCE,
      DESCRIPTION_MAX,
    ]);
    expect(sql).toContain('length(dl.description) <= $3::int');
    expect(sql).toContain(
      "COALESCE(dfp.source_name, '') NOT IN ('category_identification', 'business_analysis', 'discovery_scan')",
    );
  });

  it('keeps filter parameter positions after the template-shape constants', async () => {
    await DirectoryPresenceSeedService.listTemplatedDescriptionSeeds({
      city: 'Indianapolis',
      status: 'published',
    });

    const [, ...params] = mockQueryRawUnsafe.mock.calls[0] as any[];
    expect(params).toEqual([
      DISCLOSURE_SENTENCE.length,
      DISCLOSURE_SENTENCE,
      DESCRIPTION_MAX,
      'published',
      '%Indianapolis%',
    ]);
  });
});
