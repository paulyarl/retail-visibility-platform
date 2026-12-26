/**
 * DirectoryChainService membership lifecycle — removeMembers/detachMember.
 *
 * A suppressed seed is terminal: its chain membership rows die with it
 * (same contract deleteSeed enforces), and a group that shrinks below two
 * members is dismissed — a one-location chain is a resolved pair, not a
 * chain. detachMember additionally scopes the delete to groups the context
 * seed belongs to, so a member can't reach into an unrelated group.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockQueryRaw, mockExecuteRaw } = vi.hoisted(() => ({
  mockQueryRaw: vi.fn(),
  mockExecuteRaw: vi.fn(),
}));

vi.mock('../../prisma', () => ({
  prisma: {
    $queryRaw: mockQueryRaw,
    $executeRaw: mockExecuteRaw,
  },
}));
vi.mock('../../logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock('../../audit', () => ({ audit: vi.fn() }));
vi.mock('../../lib/id-generator', () => ({
  generateDirectoryChainGroupId: vi.fn(() => 'dcg-test'),
}));

import DirectoryChainService from '../DirectoryChainService';

const sqlText = (a: any) => (Array.isArray(a) ? a.join('') : String(a));
const rawCalls = () => mockQueryRaw.mock.calls.map((c) => sqlText(c[0]));
const execCalls = () => mockExecuteRaw.mock.calls.map((c) => sqlText(c[0]));

beforeEach(() => {
  vi.clearAllMocks();
  mockExecuteRaw.mockResolvedValue(1);
});

describe('removeMembers', () => {
  it('deletes membership rows for the seeds and dismisses groups left under two members', async () => {
    mockQueryRaw
      .mockResolvedValueOnce([{ chain_group_id: 'dcg-1' }]) // affected groups
      .mockResolvedValueOnce([{ id: 'dcg-1' }]);            // shrunken -> dismissed

    const result = await DirectoryChainService.removeMembers(['dps-a', 'dps-b']);

    const deleteSql = execCalls().find((s) => s.includes('DELETE FROM directory_chain_group_members'));
    expect(deleteSql).toBeTruthy();
    const dismissSql = rawCalls().find(
      (s) => s.includes("SET status = 'dismissed'") && s.includes('RETURNING'),
    );
    expect(dismissSql).toBeTruthy();
    expect(dismissSql).toContain('< 2');
    expect(result).toEqual({ removed: 1, groupsDismissed: ['dcg-1'] });
  });

  it('keeps a group with two+ surviving members (the Kloudz case)', async () => {
    mockQueryRaw
      .mockResolvedValueOnce([{ chain_group_id: 'dcg-1' }])
      .mockResolvedValueOnce([]); // still >= 2 members -> nothing dismissed

    const result = await DirectoryChainService.removeMembers(['dps-loser']);

    expect(result.groupsDismissed).toEqual([]);
  });

  it('is a no-op for an empty seed list', async () => {
    const result = await DirectoryChainService.removeMembers([]);
    expect(result).toEqual({ removed: 0, groupsDismissed: [] });
    expect(mockQueryRaw).not.toHaveBeenCalled();
  });

  it('runs on a passed tx client so suppression + detach commit atomically', async () => {
    const txQuery = vi.fn().mockResolvedValue([]);
    const txExec = vi.fn().mockResolvedValue(1);
    await DirectoryChainService.removeMembers(['dps-a'], {
      $queryRaw: txQuery,
      $executeRaw: txExec,
    });
    expect(txExec).toHaveBeenCalled();
    expect(mockExecuteRaw).not.toHaveBeenCalled();
  });
});

describe('detachMember', () => {
  it('scopes the delete to groups shared with the context seed', async () => {
    mockQueryRaw.mockResolvedValueOnce([{ chain_group_id: 'dcg-1' }]).mockResolvedValueOnce([]);

    const result = await DirectoryChainService.detachMember({
      seedId: 'dps-context',
      memberSeedId: 'dps-member',
    });

    const deleteCall = mockQueryRaw.mock.calls[0];
    const deleteSql = sqlText(deleteCall[0]);
    expect(deleteSql).toContain('DELETE FROM directory_chain_group_members');
    expect(deleteSql).toContain('chain_group_id IN');
    expect(deleteCall.slice(1)).toContain('dps-member');
    expect(deleteCall.slice(1)).toContain('dps-context');
    expect(result.removed).toBe(true);
  });

  it('reports not-removed when the seeds share no group', async () => {
    mockQueryRaw.mockResolvedValueOnce([]);
    const result = await DirectoryChainService.detachMember({
      seedId: 'dps-context',
      memberSeedId: 'dps-member',
    });
    expect(result).toEqual({ removed: false, groupsDismissed: [] });
  });
});
