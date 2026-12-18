/**
 * DirectoryClaimService — approveClaimRequest minimum-evidence gate
 *
 * The gate must refuse approval unless at least one OPERATOR-grade
 * evidence leg holds:
 *   1. operator verification worksheet saved (phone/email/website/
 *      in_person/document/other), OR
 *   2. ≥1 proof attachment on the request, OR
 *   3. claimant email matches the token's bound email.
 *
 * Claimant-attested stamps ('claimant_session', 'claimant_email' — written
 * at filing by the migration-358 proof-of-inbox gate) must NOT satisfy
 * leg 1: every queued request already passed one of those, so counting
 * them would make the gate a no-op and let a bare inbox-proofed claim
 * be approved with zero operator verification.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  mockQueryRaw,
  mockExecuteRaw,
  mockAudit,
  mockLogger,
  mockTicketCreate,
  mockTicketMessageCreate,
  mockSendWelcome,
} = vi.hoisted(() => ({
  mockQueryRaw: vi.fn(),
  mockExecuteRaw: vi.fn(),
  mockAudit: vi.fn(),
  mockLogger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  mockTicketCreate: vi.fn().mockResolvedValue({ id: 'tkt-1' }),
  mockTicketMessageCreate: vi.fn().mockResolvedValue({}),
  mockSendWelcome: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock('../../prisma', () => ({
  prisma: {
    $queryRaw: mockQueryRaw,
    $executeRaw: mockExecuteRaw,
    crm_support_tickets: { updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
  },
}));

vi.mock('../../logger', () => ({ logger: mockLogger }));
vi.mock('../../audit', () => ({ audit: mockAudit }));

vi.mock('bcryptjs', () => ({
  default: { compare: vi.fn().mockResolvedValue(true) },
}));

vi.mock('../auth/auth.service', () => ({
  authService: {
    generateTokens: vi.fn().mockReturnValue({ accessToken: 'a', refreshToken: 'r' }),
    generateAccessToken: vi.fn().mockReturnValue('a'),
    generateRefreshToken: vi.fn().mockReturnValue('r'),
    hashPassword: vi.fn().mockResolvedValue('hash'),
  },
}));

// NOTE: vi.mock paths resolve relative to THIS file — the specifier must
// match the real module id the service's dynamic imports resolve to.
vi.mock('../CrmTicketService', () => ({
  default: { getInstance: () => ({ create: mockTicketCreate }) },
}));
vi.mock('../CrmTicketMessageService', () => ({
  default: { getInstance: () => ({ create: mockTicketMessageCreate }) },
}));
vi.mock('../DirectoryPresenceUpgradeOptionsService', () => ({
  buildTenantUpgradeOptions: vi.fn().mockResolvedValue(null),
}));
vi.mock('../email/DirectoryClaimEmailService', () => ({
  getDirectoryClaimEmailService: () => ({ sendClaimWelcomeEmail: mockSendWelcome }),
}));
vi.mock('@prisma/client', () => ({
  user_role: { OWNER: 'OWNER', USER: 'USER' },
}));

import DirectoryClaimService from '../DirectoryClaimService';

/** Join prisma tagged-template args into a searchable SQL string. */
function sqlOf(call: any[]): string {
  const first = call[0];
  if (typeof first === 'string') return first;
  if (Array.isArray(first)) return first.join('');
  return '';
}

function requestRow(overrides: Record<string, any> = {}) {
  return {
    id: 'req-1',
    seed_id: 'seed-1',
    tenant_id: 'tnt-1',
    token_id: 'tok-1',
    customer_id: null,
    customer_email: 'claimant@example.com',
    customer_name: 'Claim Ant',
    status: 'pending',
    verification_method: null,
    expires_at: new Date(Date.now() + 86400000),
    consumed_at: null,
    single_use: true,
    bound_email: null,
    seed_status: 'invited',
    ...overrides,
  };
}

/**
 * Route $queryRaw calls by SQL text — positional mockResolvedValueOnce
 * sequencing is brittle because post-claim side effects (report refresh,
 * intel unlock, notifications) also issue raw queries.
 */
function stubQueries(opts: { requestRow?: any; attachmentCount?: number }) {
  mockQueryRaw.mockImplementation((...args: any[]) => {
    const sql = sqlOf(args);
    if (sql.includes('directory_claim_attachments')) {
      return Promise.resolve([{ attachments: opts.attachmentCount ?? 0 }]);
    }
    if (sql.includes('FROM directory_claim_requests')) {
      return Promise.resolve(opts.requestRow ? [opts.requestRow] : []);
    }
    return Promise.resolve([]);
  });
}

function tokenConsumeUpdate(): any[] | undefined {
  return mockExecuteRaw.mock.calls.find(
    (c: any[]) =>
      sqlOf(c).includes('UPDATE directory_claim_tokens') && sqlOf(c).includes('consumed_at'),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mockExecuteRaw.mockResolvedValue(1);
});

describe('approveClaimRequest — evidence gate', () => {
  it('refuses when the only evidence is a claimant self-proof (claimant_email)', async () => {
    stubQueries({
      requestRow: requestRow({ verification_method: 'claimant_email' }),
      attachmentCount: 0,
    });

    const result = await DirectoryClaimService.approveClaimRequest('req-1', 'admin-1');

    expect(result.success).toBe(false);
    expect(result.message).toBe('verification_required');
    expect(tokenConsumeUpdate()).toBeUndefined();
  });

  it('refuses when the only evidence is an authenticated session (claimant_session)', async () => {
    stubQueries({
      requestRow: requestRow({ verification_method: 'claimant_session' }),
      attachmentCount: 0,
    });

    const result = await DirectoryClaimService.approveClaimRequest('req-1', 'admin-1');

    expect(result.success).toBe(false);
    expect(result.message).toBe('verification_required');
    expect(tokenConsumeUpdate()).toBeUndefined();
  });

  it('refuses a bare request with no verification at all', async () => {
    stubQueries({
      requestRow: requestRow({ verification_method: null }),
      attachmentCount: 0,
    });

    const result = await DirectoryClaimService.approveClaimRequest('req-1', 'admin-1');

    expect(result.success).toBe(false);
    expect(result.message).toBe('verification_required');
    expect(tokenConsumeUpdate()).toBeUndefined();
  });

  it('refuses a claimant self-proof even when the bound email differs', async () => {
    stubQueries({
      requestRow: requestRow({
        verification_method: 'claimant_email',
        bound_email: 'real-owner@business.com',
      }),
      attachmentCount: 0,
    });

    const result = await DirectoryClaimService.approveClaimRequest('req-1', 'admin-1');

    expect(result.success).toBe(false);
    expect(result.message).toBe('verification_required');
    expect(tokenConsumeUpdate()).toBeUndefined();
  });

  it('approves on an operator worksheet method (phone)', async () => {
    stubQueries({
      requestRow: requestRow({ verification_method: 'phone' }),
      attachmentCount: 0,
    });

    const result = await DirectoryClaimService.approveClaimRequest('req-1', 'admin-1');

    expect(result.success).toBe(true);
    expect(tokenConsumeUpdate()).toBeDefined();
  });

  it('approves on an operator-filed method (in_person)', async () => {
    stubQueries({
      requestRow: requestRow({ verification_method: 'in_person' }),
      attachmentCount: 0,
    });

    const result = await DirectoryClaimService.approveClaimRequest('req-1', 'admin-1');

    expect(result.success).toBe(true);
    expect(tokenConsumeUpdate()).toBeDefined();
  });

  it('approves a claimant self-proof when a proof attachment exists', async () => {
    stubQueries({
      requestRow: requestRow({ verification_method: 'claimant_email' }),
      attachmentCount: 2,
    });

    const result = await DirectoryClaimService.approveClaimRequest('req-1', 'admin-1');

    expect(result.success).toBe(true);
    expect(tokenConsumeUpdate()).toBeDefined();
  });

  it('approves a claimant self-proof when the claimant email matches the bound email', async () => {
    stubQueries({
      requestRow: requestRow({
        verification_method: 'claimant_email',
        bound_email: 'claimant@example.com',
      }),
      attachmentCount: 0,
    });

    const result = await DirectoryClaimService.approveClaimRequest('req-1', 'admin-1');

    expect(result.success).toBe(true);
    expect(tokenConsumeUpdate()).toBeDefined();
  });
});
