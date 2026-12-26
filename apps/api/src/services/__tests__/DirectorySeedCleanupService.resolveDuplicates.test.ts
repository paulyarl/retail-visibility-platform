/**
 * DirectorySeedCleanupService.resolveDuplicates — suppression coupling.
 *
 * The cleanup panel's duplicate resolve wrote status='suppressed' on the
 * loser seed but left its listing is_published = true — a suppressed seed
 * that still served on every read that only checks the listing flag.
 * Suppression now unpublishes the loser's listing + directory settings in
 * the same transaction (same contract updateStatus enforces).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  mockQueryRaw,
  mockExecuteRaw,
  mockTransaction,
  mockRecordVerdict,
  mockDismissForVerdict,
  mockRemoveMembers,
} = vi.hoisted(() => ({
  mockQueryRaw: vi.fn(),
  mockExecuteRaw: vi.fn(),
  mockTransaction: vi.fn(),
  mockRecordVerdict: vi.fn(),
  mockDismissForVerdict: vi.fn(),
  mockRemoveMembers: vi.fn(),
}));

vi.mock('../../prisma', () => ({
  prisma: {
    $queryRaw: mockQueryRaw,
    $executeRaw: mockExecuteRaw,
    $transaction: mockTransaction,
    mkt_audits_list: { findMany: vi.fn() },
  },
}));

vi.mock('../../logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock('../../audit', () => ({ audit: vi.fn() }));
vi.mock('../../lib/id-generator', () => ({
  generateDirectoryFieldProvenanceId: vi.fn(() => 'dfp-test'),
}));
vi.mock('../DirectoryPresenceSeedService', () => ({ default: {} }));
vi.mock('../DirectorySeedCampaignLinkService', () => ({ default: {} }));
vi.mock('../ProvingGroundDedupService', () => ({
  default: { recordVerdict: mockRecordVerdict },
}));
vi.mock('../DirectoryChainService', () => ({
  default: { dismissForVerdict: mockDismissForVerdict, removeMembers: mockRemoveMembers },
  computeChainSignals: vi.fn(() => null),
}));
vi.mock('../directory/listingAttributes', () => ({
  normalizeAttributeEntry: vi.fn((a: any) => a),
  extractAttributesFromAudits: vi.fn(() => []),
  ATTRIBUTE_AUDIT_PLATFORMS: ['gold_standard_scan', 'business_analysis', 'intelligence_discovery', 'city_analysis'],
}));
vi.mock('../directory/SeedSeoComposer', () => ({
  buildSeoEnrichmentJson: vi.fn(() => ({})),
  DISCLOSURE_SENTENCE: '',
  discoveryProvenanceSameAsUrls: vi.fn(() => []),
}));

import DirectorySeedCleanupService from '../DirectorySeedCleanupService';

const sqlText = (a: any) => (Array.isArray(a) ? a.join('') : String(a));
const calls = () => mockExecuteRaw.mock.calls.map((c) => sqlText(c[0]));

const KEEP = {
  id: 'seed-keep',
  status: 'published',
  phone: '(317) 555-0100',
  address: '1435 W 86th St',
  city: 'Indianapolis',
};
const LOSER = {
  id: 'seed-lose',
  status: 'published',
  phone: '(317) 555-0100',
  address: '1435 W 86th St',
  city: 'Indianapolis',
};

beforeEach(() => {
  vi.clearAllMocks();
  mockExecuteRaw.mockResolvedValue(1);
  mockRecordVerdict.mockResolvedValue(undefined);
  mockDismissForVerdict.mockResolvedValue(undefined);
  mockRemoveMembers.mockResolvedValue({ removed: 0, groupsDismissed: [] });
  // Run the callback against a tx stub sharing the execute mock so the
  // in-transaction writes are observable.
  mockTransaction.mockImplementation((fn: any) =>
    fn({ $executeRaw: mockExecuteRaw, $queryRaw: mockQueryRaw }),
  );
});

describe('resolveDuplicates suppression coupling', () => {
  it('unpublishes the loser listing + settings inside the suppression transaction', async () => {
    mockQueryRaw.mockResolvedValueOnce([KEEP, LOSER]);

    const result = await DirectorySeedCleanupService.resolveDuplicates({
      keepSeedId: 'seed-keep',
      suppressSeedIds: ['seed-lose'],
      matchKey: 'phone',
    });

    expect(result.suppressed).toEqual(['seed-lose']);
    const sql = calls();
    expect(sql.some((s) => s.includes("SET status = 'suppressed'"))).toBe(true);
    expect(
      sql.some((s) => s.includes('UPDATE directory_listings_list') && s.includes('is_published = false')),
    ).toBe(true);
    expect(
      sql.some((s) => s.includes('UPDATE directory_settings_list') && s.includes('is_published = false')),
    ).toBe(true);
    // Claim tokens still revoked in the same transaction.
    expect(sql.some((s) => s.includes('UPDATE directory_claim_tokens'))).toBe(true);
    // Queue rows pointing at the suppressed loser are dismissed in the tx.
    const queueWrite = sql.find((s) => s.includes('UPDATE mkt_prospect_queue'));
    expect(queueWrite).toBeTruthy();
    expect(queueWrite).toContain("dismissed_reason = 'seed_suppressed'");
  });

  it('detaches the losers from chain groups inside the transaction', async () => {
    mockQueryRaw.mockResolvedValueOnce([KEEP, LOSER]);

    await DirectorySeedCleanupService.resolveDuplicates({
      keepSeedId: 'seed-keep',
      suppressSeedIds: ['seed-lose'],
      matchKey: 'phone',
    });

    // Suppressed is terminal — the loser is not a chain location either.
    // The detach must run on the tx client so it commits with the
    // suppression, never as an orphaned post-commit write.
    expect(mockRemoveMembers).toHaveBeenCalledWith(
      ['seed-lose'],
      expect.objectContaining({ $executeRaw: mockExecuteRaw }),
    );
  });

  it('records the same_entity verdict on both satisfied match keys', async () => {
    mockQueryRaw.mockResolvedValueOnce([KEEP, LOSER]);

    await DirectorySeedCleanupService.resolveDuplicates({
      keepSeedId: 'seed-keep',
      suppressSeedIds: ['seed-lose'],
      matchKey: 'phone',
    });

    const keys = mockRecordVerdict.mock.calls.map((c) => c[0].matchKey).sort();
    expect(keys).toEqual(['address_city', 'phone']);
  });

  it('adds a name_city verdict when members share a normalized name + city', async () => {
    mockQueryRaw.mockResolvedValueOnce([
      { ...KEEP, business_name: 'Global Grace Grocery', name_variants: null },
      {
        ...LOSER,
        phone: null,
        address: 'unverified (Southport search)',
        business_name: 'Global Grace Grocery',
        name_variants: ['Grace Foods'],
      },
    ]);

    await DirectorySeedCleanupService.resolveDuplicates({
      keepSeedId: 'seed-keep',
      suppressSeedIds: ['seed-lose'],
      matchKey: 'name_city',
    });

    const keys = mockRecordVerdict.mock.calls.map((c) => c[0].matchKey).sort();
    expect(keys).toEqual(['name_city', 'phone']);
  });

  it('re-homes the loser campaign links onto the keeper inside the transaction', async () => {
    mockQueryRaw.mockResolvedValueOnce([KEEP, LOSER]);

    const result = await DirectorySeedCleanupService.resolveDuplicates({
      keepSeedId: 'seed-keep',
      suppressSeedIds: ['seed-lose'],
      matchKey: 'phone',
    });

    const sql = calls();
    // Loser's primary demotes when the keeper already carries one.
    expect(
      sql.some(
        (s) =>
          s.includes('UPDATE directory_seed_campaign_links') &&
          s.includes("link_role = 'sibling'") &&
          s.includes("link_role = 'primary'"),
      ),
    ).toBe(true);
    // Links the keeper lacks are re-homed …
    expect(
      sql.some(
        (s) =>
          s.includes('UPDATE directory_seed_campaign_links') &&
          s.includes('SET seed_id ='),
      ),
    ).toBe(true);
    // … and the remainder (already-linked campaigns) is dropped.
    expect(sql.some((s) => s.includes('DELETE FROM directory_seed_campaign_links'))).toBe(true);
    // The re-home writes are parameterized with both seed ids.
    const rehome = mockExecuteRaw.mock.calls.find((c) => sqlText(c[0]).includes('SET seed_id ='));
    expect(rehome.slice(1)).toContain('seed-keep');
    expect(rehome.slice(1)).toContain('seed-lose');
    // Result reports the migration count.
    expect(typeof result.linksMigrated).toBe('number');
  });

  it('migrates links for already-suppressed members too (idempotent repair)', async () => {
    mockQueryRaw.mockResolvedValueOnce([KEEP, { ...LOSER, status: 'suppressed' }]);

    await DirectorySeedCleanupService.resolveDuplicates({
      keepSeedId: 'seed-keep',
      suppressSeedIds: ['seed-lose'],
      matchKey: 'phone',
    });

    const sql = calls();
    // No fresh suppression write for the loser …
    expect(
      sql.filter((s) => s.includes("SET status = 'suppressed'")),
    ).toHaveLength(0);
    // … but the link re-home still runs.
    expect(
      sql.some(
        (s) =>
          s.includes('UPDATE directory_seed_campaign_links') &&
          s.includes('SET seed_id ='),
      ),
    ).toBe(true);
  });

  it('refuses to suppress a claimed seed before any write', async () => {
    mockQueryRaw.mockResolvedValueOnce([KEEP, { ...LOSER, status: 'claimed' }]);

    await expect(
      DirectorySeedCleanupService.resolveDuplicates({
        keepSeedId: 'seed-keep',
        suppressSeedIds: ['seed-lose'],
        matchKey: 'phone',
      }),
    ).rejects.toThrow(/claimed_seed_cannot_suppress/);
    expect(mockTransaction).not.toHaveBeenCalled();
  });
});
