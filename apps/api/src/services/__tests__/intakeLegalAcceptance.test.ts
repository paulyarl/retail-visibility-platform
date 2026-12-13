/**
 * Intake legal acceptance + per-seed claim activity (migration 404)
 *
 * The public intake forms enforce the same Terms/Privacy contract as the
 * claim page:
 * - owner submissions (Add Your Business) require legalAcceptance; the
 *   consent snapshot is minted atomically with the seed's claim_activity
 *   origin event (customer path) or persisted on the verification row and
 *   carried into the seed at email-verify (anonymous path)
 * - suggestions (Suggest a Business) require legalAcceptance; the snapshot
 *   lands on directory_presence_suggestions.legal_acceptance
 * - appendClaimActivity appends to directory_presence_seeds.claim_activity
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  mockQueryRaw,
  mockQueryRawUnsafe,
  mockExecuteRaw,
  mockLogger,
  mockCreateSeed,
  mockAppendClaimActivity,
  mockTicketCreate,
  mockTicketMessageCreate,
  mockQueueAdd,
} = vi.hoisted(() => ({
  mockQueryRaw: vi.fn(),
  mockQueryRawUnsafe: vi.fn(),
  mockExecuteRaw: vi.fn(),
  mockLogger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  mockCreateSeed: vi.fn().mockResolvedValue({ id: 'seed-1' }),
  mockAppendClaimActivity: vi.fn().mockResolvedValue(undefined),
  mockTicketCreate: vi.fn().mockResolvedValue({ id: 'tkt-1' }),
  mockTicketMessageCreate: vi.fn().mockResolvedValue({}),
  mockQueueAdd: vi.fn().mockResolvedValue({ kind: 'added', entry: { id: 'q-1' } }),
}));

vi.mock('../../prisma', () => ({
  prisma: {
    $queryRaw: mockQueryRaw,
    $queryRawUnsafe: mockQueryRawUnsafe,
    $executeRaw: mockExecuteRaw,
    mkt_prospect_queue: { update: vi.fn().mockResolvedValue({}) },
  },
}));
vi.mock('../../logger', () => ({ logger: mockLogger }));
vi.mock('../email-service', () => ({ emailService: { sendEmail: vi.fn().mockResolvedValue({}) } }));
vi.mock('../DirectoryPresenceSeedService', () => ({
  default: {
    createSeed: mockCreateSeed,
    addOutreachTouch: vi.fn().mockResolvedValue({ id: 'touch-1' }),
    appendClaimActivity: mockAppendClaimActivity,
  },
}));
// Partial mock — the real service loads (its deps are mocked above) so the
// suggestion tests exercise it; only the describeSourcePage helper the
// submission service imports is stubbed.
vi.mock('../DirectorySuggestionService', async (importOriginal) => ({
  ...(await importOriginal() as Record<string, any>),
  describeSourcePage: vi.fn((s?: string | null) => s || 'unknown'),
}));
vi.mock('../CrmTicketService', () => ({
  default: { getInstance: () => ({ create: mockTicketCreate }) },
}));
vi.mock('../CrmTicketMessageService', () => ({
  default: { getInstance: () => ({ create: mockTicketMessageCreate }) },
}));
vi.mock('../MarketingProspectQueueService', () => ({
  default: { addToQueue: mockQueueAdd },
}));

import DirectoryOwnerSubmissionService from '../DirectoryOwnerSubmissionService';
import { CLAIM_LEGAL_DOCUMENTS } from '../../lib/legal-documents';

function ownerInput(overrides: Record<string, any> = {}) {
  return {
    businessName: 'Test Grocery',
    address: '1 Main St',
    city: 'Indianapolis',
    state: 'IN',
    primaryCategory: 'Grocery',
    ownerName: 'Jane Doe',
    ownerEmail: 'jane@example.com',
    contactConsent: true,
    legalAcceptance: {
      accepted: true,
      termsVersion: CLAIM_LEGAL_DOCUMENTS.terms.version,
      privacyVersion: CLAIM_LEGAL_DOCUMENTS.privacy.version,
    },
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockQueryRaw.mockResolvedValue([]);
  mockQueryRawUnsafe.mockResolvedValue([{ total: 0, email_count: 0 }]);
  mockExecuteRaw.mockResolvedValue(1);
  mockCreateSeed.mockResolvedValue({ id: 'seed-1' });
});

describe('DirectoryOwnerSubmissionService — legal consent gate (migration 404)', () => {
  it('rejects a submission without legal acceptance', async () => {
    const result = await DirectoryOwnerSubmissionService.submit(
      ownerInput({ legalAcceptance: undefined }),
      { actorType: 'customer', actorId: 'cust-1' },
    );

    expect(result.error).toBe('legal_acceptance_required');
    expect(result.statusCode).toBe(400);
    expect(mockCreateSeed).not.toHaveBeenCalled();
  });

  it('rejects stale legal document versions', async () => {
    const result = await DirectoryOwnerSubmissionService.submit(
      ownerInput({
        legalAcceptance: {
          accepted: true,
          termsVersion: 'terms-2025-01',
          privacyVersion: CLAIM_LEGAL_DOCUMENTS.privacy.version,
        },
      }),
      { actorType: 'customer', actorId: 'cust-1' },
    );

    expect(result.error).toBe('legal_acceptance_version_mismatch');
    expect(result.statusCode).toBe(409);
    expect(mockCreateSeed).not.toHaveBeenCalled();
  });

  it('mints the consent-of-record on the seed claim_activity (customer path)', async () => {
    const result = await DirectoryOwnerSubmissionService.submit(ownerInput(), {
      actorType: 'customer',
      actorId: 'cust-1',
      ip: '203.0.113.7',
      userAgent: 'intake-test/1.0',
    });

    expect(result.seed).toEqual({ id: 'seed-1' });
    expect(mockCreateSeed).toHaveBeenCalledTimes(1);
    const [seedInput] = mockCreateSeed.mock.calls[0];
    expect(Array.isArray(seedInput.claimActivity)).toBe(true);
    const origin = seedInput.claimActivity[0];
    expect(origin.event).toBe('owner_submission.created');
    expect(origin.actor).toBe('cust-1');
    expect(origin.details.legalAcceptance).toMatchObject({
      termsVersion: 'terms-2026-12',
      privacyVersion: 'privacy-2026-11',
      ip: '203.0.113.7',
      userAgent: 'intake-test/1.0',
    });
    expect(origin.details.legalAcceptance.acceptedAt).toBeTruthy();
    expect(origin.details.contactConsent).toBe(true);
  });
});

describe('DirectorySuggestionService — legal consent gate (migration 404)', () => {
  function suggestionInput(overrides: Record<string, any> = {}) {
    return {
      businessName: 'Suggested Bakery',
      city: 'Indianapolis',
      state: 'IN',
      submitterEmail: 'tip@example.com',
      contactConsent: false,
      legalAcceptance: {
        accepted: true,
        termsVersion: CLAIM_LEGAL_DOCUMENTS.terms.version,
        privacyVersion: CLAIM_LEGAL_DOCUMENTS.privacy.version,
      },
      ...overrides,
    };
  }

  it('rejects a suggestion without legal acceptance', async () => {
    const { default: DirectorySuggestionService } = await import('../DirectorySuggestionService');
    const result = await DirectorySuggestionService.createSuggestion(
      suggestionInput({ legalAcceptance: undefined }),
      '203.0.113.9',
    );

    expect(result.error).toBe('legal_acceptance_required');
    expect(result.statusCode).toBe(400);
  });

  it('persists the consent snapshot on the suggestion row', async () => {
    const { default: DirectorySuggestionService } = await import('../DirectorySuggestionService');
    mockQueryRaw.mockResolvedValueOnce([]); // duplicate lookup
    mockQueryRaw.mockResolvedValueOnce([{ id: 'dpsg-1' }]); // INSERT RETURNING

    const result = await DirectorySuggestionService.createSuggestion(suggestionInput(), '203.0.113.9');

    expect(result.suggestion?.id).toBe('dpsg-1');
    const insert = mockQueryRaw.mock.calls[1];
    const sql = Array.isArray(insert[0]) ? insert[0].join('') : insert[0];
    expect(sql).toContain('legal_acceptance');
    const legalJson = insert.find((a: any) => typeof a === 'string' && a.includes('termsVersion'));
    expect(legalJson).toContain('"termsVersion":"terms-2026-12"');
    expect(legalJson).toContain('"ip":"203.0.113.9"');
  });
});
