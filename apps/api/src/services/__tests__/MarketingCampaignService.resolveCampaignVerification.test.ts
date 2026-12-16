/**
 * resolveCampaignVerification — the campaign-scoped record verification.
 *
 * Covers:
 *   - verified NAP is written to the CAMPAIGN record (the canonical)
 *   - the capture is recorded as ATTRIBUTED owner evidence (owner_confirmed)
 *   - the verified facts fan out to every writable path: seed NAP ledger +
 *     provenance + listing columns, owner contact → dps.owner_*, profile
 *     URLs → dl.same_as, verified NAP → queue business_snapshot.verified_nap,
 *     and the call itself → the seed touch ledger (every outcome)
 *   - nothing verified → neither write happens
 *   - missing campaign → throws
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  mockCampaignsList,
  mockEvidenceCreate,
  mockQueryRaw,
  mockExecuteRaw,
  mockExecuteRawUnsafe,
  mockRefreshReport,
  mockComputeFidelity,
} = vi.hoisted(() => ({
  mockCampaignsList: { findUnique: vi.fn(), update: vi.fn() },
  mockEvidenceCreate: vi.fn(),
  mockQueryRaw: vi.fn(),
  mockExecuteRaw: vi.fn(),
  mockExecuteRawUnsafe: vi.fn(),
  mockRefreshReport: vi.fn(),
  mockComputeFidelity: vi.fn(),
}));

vi.mock('../../prisma', () => ({
  prisma: {
    mkt_campaigns_list: mockCampaignsList,
    $queryRaw: mockQueryRaw,
    $executeRaw: mockExecuteRaw,
    $executeRawUnsafe: mockExecuteRawUnsafe,
  },
}));

vi.mock('../../logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock('../../lib/id-generator', () => ({
  generateCampaignId: () => 'mkt-test-001',
  generateStageHistoryId: () => 'msh-test-001',
  generateProspectQueueId: () => 'pque-test-001',
  generateDirectoryFieldProvenanceId: (tenantId: string) => `dfp-${tenantId}-001`,
}));

vi.mock('../IdentityEvidenceService', () => ({
  default: { create: mockEvidenceCreate },
}));

vi.mock('../intelligence/SeedIntelligenceReportService', () => ({
  SeedIntelligenceReportService: {
    getInstance: () => ({ refreshReport: mockRefreshReport }),
  },
}));

vi.mock('../MarketingCategoryToneService', () => ({
  default: { getPresetByCategory: vi.fn().mockResolvedValue(null) },
}));

vi.mock('../MarketingServiceCategoryService', () => ({
  default: { getLabel: vi.fn().mockResolvedValue(null) },
}));

vi.mock('../seed-fidelity', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../seed-fidelity')>()),
  computeAndStoreSeedFidelity: mockComputeFidelity,
}));

import MarketingCampaignService from '../MarketingCampaignService';

describe('resolveCampaignVerification', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCampaignsList.findUnique.mockResolvedValue({ id: 'camp-1', business_name: 'Old Name' });
    mockCampaignsList.update.mockImplementation(({ data }: any) => Promise.resolve({ id: 'camp-1', ...data }));
    mockEvidenceCreate.mockResolvedValue({ id: 'idev-1' });
    // No linked seed by default — the back-fill is a no-op.
    mockQueryRaw.mockResolvedValue([]);
    mockExecuteRaw.mockResolvedValue(1);
    mockExecuteRawUnsafe.mockResolvedValue(1);
    mockRefreshReport.mockResolvedValue(undefined);
    mockComputeFidelity.mockResolvedValue(null);
  });

  it('writes the verified NAP to the campaign and records attributed owner evidence', async () => {
    await MarketingCampaignService.resolveCampaignVerification('camp-1', {
      outcome: 'operational',
      verifiedName: 'Istanbul Super Market',
      verifiedAddress: '745 S Gammon Rd',
      verifiedPhone: '608-555-0100',
      verifiedOwnerName: 'Maria',
      verifiedOwnerPhone: '608-555-0199',
      callNotes: 'Confirmed hours on the call',
    });

    // NAP → the campaign record (the canonical the packet reads).
    const updateArg = mockCampaignsList.update.mock.calls[0][0];
    expect(updateArg.where).toEqual({ id: 'camp-1' });
    expect(updateArg.data.business_name).toBe('Istanbul Super Market');
    expect(updateArg.data.address_line1).toBe('745 S Gammon Rd');
    expect(updateArg.data.phone).toBe('608-555-0100');

    // Owner evidence — attributed, owner_confirmed, corroborating the NAP fields.
    expect(mockEvidenceCreate).toHaveBeenCalledTimes(1);
    const ev = mockEvidenceCreate.mock.calls[0][0];
    expect(ev.campaignId).toBe('camp-1');
    expect(ev.evidenceState).toBe('owner_confirmed');
    expect(ev.tier).toBe('first_party');
    expect(ev.corroborates).toEqual(['name', 'address', 'phone']);
    expect(ev.ownerName).toBe('Maria');
    expect(ev.ownerPhone).toBe('608-555-0199');
    expect(ev.notes).toContain('operational');
  });

  it('splits a combined verifiedAddress into structured columns at the write boundary', async () => {
    // The operator pasted the whole "street, city, state zip" into the street
    // field — the blob must not land in address_line1 alongside separately
    // populated city/state (that doubles them in every composed display).
    await MarketingCampaignService.resolveCampaignVerification('camp-1', {
      outcome: 'operational',
      verifiedAddress: '2605 Independence Avenue, Kansas City, MO 64124',
    });

    const updateArg = mockCampaignsList.update.mock.calls[0][0];
    expect(updateArg.data.address_line1).toBe('2605 Independence Avenue');
    expect(updateArg.data.address_city).toBe('Kansas City');
    expect(updateArg.data.address_state).toBe('MO');
    expect(updateArg.data.address_zip).toBe('64124');
  });

  it('lets explicit verifiedCity/verifiedState/verifiedZip override parsed components', async () => {
    await MarketingCampaignService.resolveCampaignVerification('camp-1', {
      outcome: 'operational',
      verifiedAddress: '2605 Independence Avenue, Kansas City, MO 64124',
      verifiedCity: 'Independence',
      verifiedZip: '64050',
    });

    const updateArg = mockCampaignsList.update.mock.calls[0][0];
    expect(updateArg.data.address_line1).toBe('2605 Independence Avenue');
    expect(updateArg.data.address_city).toBe('Independence');
    expect(updateArg.data.address_state).toBe('MO'); // parsed state kept
    expect(updateArg.data.address_zip).toBe('64050');
  });

  it('writes an unparseable street verbatim into address_line1', async () => {
    await MarketingCampaignService.resolveCampaignVerification('camp-1', {
      outcome: 'operational',
      verifiedAddress: '745 S Gammon Rd',
    });
    expect(mockCampaignsList.update.mock.calls[0][0].data.address_line1).toBe('745 S Gammon Rd');
  });

  it('records owner-only evidence when no NAP field was verified', async () => {
    await MarketingCampaignService.resolveCampaignVerification('camp-1', {
      outcome: 'operational',
      verifiedOwnerName: 'Maria',
    });
    expect(mockCampaignsList.update).not.toHaveBeenCalled();
    expect(mockEvidenceCreate).toHaveBeenCalledTimes(1);
    expect(mockEvidenceCreate.mock.calls[0][0].corroborates).toEqual([]);
  });

  it('writes verified WhatsApp to the campaign and records it as corroborating evidence', async () => {
    await MarketingCampaignService.resolveCampaignVerification('camp-1', {
      outcome: 'operational',
      verifiedPhone: '608-555-0100',
      verifiedWhatsapp: '608-555-0142',
    });

    const updateArg = mockCampaignsList.update.mock.calls[0][0];
    expect(updateArg.data.whatsapp_number).toBe('608-555-0142');
    const ev = mockEvidenceCreate.mock.calls[0][0];
    expect(ev.corroborates).toEqual(['phone', 'whatsapp']);
  });

  it('records the reason on the evidence row when supplied', async () => {
    await MarketingCampaignService.resolveCampaignVerification('camp-1', {
      outcome: 'operational',
      verifiedAddress: '745 S Gammon Rd',
      reason: 'owner corrected the street number on the call',
    });
    expect(mockEvidenceCreate.mock.calls[0][0].notes).toContain('owner corrected the street number');
  });

  it('does neither write when nothing was verified', async () => {
    await MarketingCampaignService.resolveCampaignVerification('camp-1', { outcome: 'unreachable' });
    expect(mockCampaignsList.update).not.toHaveBeenCalled();
    expect(mockEvidenceCreate).not.toHaveBeenCalled();
  });

  it('throws when the campaign does not exist', async () => {
    mockCampaignsList.findUnique.mockResolvedValue(null);
    await expect(
      MarketingCampaignService.resolveCampaignVerification('nope', { outcome: 'operational' }),
    ).rejects.toThrow();
    expect(mockEvidenceCreate).not.toHaveBeenCalled();
  });

  // ── Seed back-fill (the linked seed's NAP ledger mirrors the campaign's
  //    verified facts — same confirmed/corrected split as the anchor path) ──

  // Tagged-template mocks keep the SQL array in call[0]; $executeRawUnsafe
  // passes a plain string. Handle both.
  const sql = (call: any[]) =>
    (typeof call[0] === 'string' ? call[0] : (call[0] as readonly string[]).join(''));
  const callsInto = (mock: any, table: string) =>
    mock.mock.calls.filter((c: any[]) => sql(c).includes(table));

  // $queryRaw call order for a connected verification with a linked seed:
  //   1. directory_seed_campaign_links  — resolveSeedIdForCampaign
  //   2. dps + dl (same_as/contact_status) — applyVerificationEnrichment
  //   3. dps (tenant_id/listing_id)      — applyVerificationBackfill
  //   4. directory_field_provenance      — current values for the split
  //   5. dps (tenant_id)                 — addOutreachTouch tenant lookup
  const linkedSeedChain = (
    seedRows: { tenant_id: string | null; listing_id: string | null },
    provenance: Array<{ field_key: string; value: string }> = [],
  ) => {
    mockQueryRaw
      .mockResolvedValueOnce([{ seed_id: 'seed-1' }])
      .mockResolvedValueOnce([
        {
          tenant_id: seedRows.tenant_id,
          listing_id: seedRows.listing_id,
          contact_status: 'contact_unverified',
          same_as: [],
        },
      ])
      .mockResolvedValueOnce([{ tenant_id: seedRows.tenant_id, listing_id: seedRows.listing_id }])
      .mockResolvedValueOnce(provenance)
      .mockResolvedValueOnce([{ tenant_id: 'ten-1' }]);
  };

  it('back-fills an owner_confirmed verification row when the seed value matches', async () => {
    linkedSeedChain({ tenant_id: 'ten-1', listing_id: 'lst-1' }, [
      { field_key: 'phone', value: '608-555-0100' },
    ]);

    await MarketingCampaignService.resolveCampaignVerification('camp-1', {
      outcome: 'operational',
      verifiedPhone: '608-555-0100',
    });

    const inserts = callsInto(mockExecuteRaw, 'directory_seed_nap_verifications');
    expect(inserts).toHaveLength(1);
    expect(sql(inserts[0])).toContain('FALSE'); // owner_corrected = FALSE
    expect(mockExecuteRaw.mock.calls.some((c) => sql(c).includes('nap_verified_at'))).toBe(true);
    const prov = callsInto(mockExecuteRaw, 'directory_field_provenance');
    expect(prov).toHaveLength(1);
    expect(prov[0].some((a: any) => a === 'owner_confirmed')).toBe(true);
    // No correction → listing untouched; the dps update is only the
    // verified_by_call outreach milestone.
    const unsafeSql = mockExecuteRawUnsafe.mock.calls.map((c: any[]) => sql(c));
    expect(unsafeSql.some((s) => s.includes('directory_listings_list'))).toBe(false);
    expect(unsafeSql.some((s) => s.includes('verified_by_call'))).toBe(true);
    expect(mockRefreshReport).toHaveBeenCalledWith('seed-1');
    // The verification stamped nap_verified_at, which is a wedge-fidelity
    // verdict input — the stored verdict is now stale and must be recomputed
    // or the seed keeps suppressing its claim surfaces.
    expect(mockComputeFidelity).toHaveBeenCalledWith('seed-1');
  });

  it('back-fills an owner_corrected row and syncs the public listing when the value differs', async () => {
    linkedSeedChain({ tenant_id: 'ten-1', listing_id: 'lst-1' }, [
      { field_key: 'phone', value: '608-555-0000' },
    ]);

    await MarketingCampaignService.resolveCampaignVerification('camp-1', {
      outcome: 'operational',
      verifiedPhone: '608-555-0100',
    });

    const inserts = callsInto(mockExecuteRaw, 'directory_seed_nap_verifications');
    expect(inserts).toHaveLength(1);
    expect(sql(inserts[0])).toContain('TRUE'); // owner_corrected = TRUE
    expect(mockExecuteRaw.mock.calls.some((c) => sql(c).includes('nap_owner_corrected'))).toBe(true);
    const prov = callsInto(mockExecuteRaw, 'directory_field_provenance');
    expect(prov).toHaveLength(1);
    expect(prov[0].some((a: any) => a === 'owner_corrected')).toBe(true);
    const listingUpdates = mockExecuteRawUnsafe.mock.calls
      .map((c: any[]) => sql(c))
      .filter((s: string) => s.includes('directory_listings_list'));
    expect(listingUpdates).toHaveLength(1);
    expect(listingUpdates[0]).toContain('phone');
    expect(mockRefreshReport).toHaveBeenCalledWith('seed-1');
    // nap_owner_corrected is a verdict input too — the corrected listing NAP
    // is authoritative, so the verdict must be recomputed against it.
    expect(mockComputeFidelity).toHaveBeenCalledWith('seed-1');
  });

  it('writes no verified facts but still logs the touch when the call did not connect', async () => {
    mockQueryRaw
      .mockResolvedValueOnce([{ seed_id: 'seed-1' }]) // link lookup
      .mockResolvedValueOnce([{ tenant_id: 'ten-1' }]); // touch tenant lookup

    await MarketingCampaignService.resolveCampaignVerification('camp-1', {
      outcome: 'unreachable',
      verifiedPhone: '608-555-0100',
    });

    expect(callsInto(mockExecuteRaw, 'directory_seed_nap_verifications')).toHaveLength(0);
    expect(callsInto(mockExecuteRaw, 'directory_field_provenance')).toHaveLength(0);
    expect(mockExecuteRawUnsafe).not.toHaveBeenCalled();
    // The attempt itself lands on the seed's touch ledger (same as the
    // seed-cockpit path) so the cadence sees the no_answer.
    const touch = callsInto(mockExecuteRaw, 'directory_seed_outreach_touches');
    expect(touch).toHaveLength(1);
    expect(touch[0].some((a: any) => a === 'no_answer')).toBe(true);
    // No contacted signal on the queue snapshot for a dead-end call.
    expect(callsInto(mockExecuteRaw, 'mkt_prospect_queue')).toHaveLength(0);
  });

  it('writes no verified facts on a wrong_business outcome (touch logged as bad_number)', async () => {
    mockQueryRaw
      .mockResolvedValueOnce([{ seed_id: 'seed-1' }])
      .mockResolvedValueOnce([{ tenant_id: 'ten-1' }]);

    await MarketingCampaignService.resolveCampaignVerification('camp-1', {
      outcome: 'wrong_business',
      verifiedPhone: '608-555-0100',
    });

    expect(callsInto(mockExecuteRaw, 'directory_seed_nap_verifications')).toHaveLength(0);
    const touch = callsInto(mockExecuteRaw, 'directory_seed_outreach_touches');
    expect(touch).toHaveLength(1);
    expect(touch[0].some((a: any) => a === 'bad_number')).toBe(true);
    expect(callsInto(mockExecuteRaw, 'mkt_prospect_queue')).toHaveLength(0);
  });

  it('does no seed work at all when the campaign has no linked seed', async () => {
    await MarketingCampaignService.resolveCampaignVerification('camp-1', {
      outcome: 'unreachable',
    });
    // Link lookup only — no enrichment, back-fill, or touch.
    expect(mockQueryRaw).toHaveBeenCalledTimes(1);
    expect(mockExecuteRaw).not.toHaveBeenCalled();
    expect(mockExecuteRawUnsafe).not.toHaveBeenCalled();
  });

  it('skips the seed back-fill when the campaign has no primary seed link', async () => {
    await MarketingCampaignService.resolveCampaignVerification('camp-1', {
      outcome: 'operational',
      verifiedPhone: '608-555-0100',
    });
    expect(mockQueryRaw).toHaveBeenCalledTimes(1); // link lookup only
    // Assert on the method the SEED back-fill actually uses. `executeRawUnsafe`
    // carries the dynamic `directory_listings_list` identifiers; the earlier
    // `expect(mockExecuteRaw).not.toHaveBeenCalled()` was a proxy for "no seed
    // back-fill" that a later, INDEPENDENT caller invalidated — the
    // prospect-queue back-fill (`business_snapshot.campaign_verified_at`),
    // which is about the queue row, not the seed link, and is expected to run.
    expect(mockExecuteRawUnsafe).not.toHaveBeenCalled();
    expect(mockRefreshReport).not.toHaveBeenCalled();
    expect(mockComputeFidelity).not.toHaveBeenCalled();
  });

  // ── Full fan-out (the Verify record is the single write boundary — every
  //    captured fact lands on every writable path) ──

  it('merges verified NAP + owner contact into the queue snapshot', async () => {
    linkedSeedChain({ tenant_id: 'ten-1', listing_id: 'lst-1' });

    await MarketingCampaignService.resolveCampaignVerification('camp-1', {
      outcome: 'operational',
      verifiedEmail: 'info@halalindy.com',
      verifiedOwnerName: 'Hana',
      verifiedOwnerEmail: 'hana@halalindy.com',
    });

    const queueWrites = callsInto(mockExecuteRaw, 'mkt_prospect_queue');
    expect(queueWrites).toHaveLength(1);
    const args = queueWrites[0].slice(1);
    // verified_nap payload carries the business + owner emails.
    const napJson = args.find((a) => typeof a === 'string' && a.includes('owner_email'));
    expect(napJson).toContain('info@halalindy.com');
    expect(napJson).toContain('hana@halalindy.com');
    // The contacted stamp still lands.
    expect(sql(queueWrites[0])).toContain('campaign_verified_at');
    // The UPDATE targets both link modes — the campaign's own queue row and
    // rows bound to the resolved seed.
    expect(sql(queueWrites[0])).toContain('processed_campaign_id');
    expect(sql(queueWrites[0])).toContain('seed_id');
  });

  it('delivers the owner contact to the seed (dps.owner_* + contact_status + verified_by_call)', async () => {
    linkedSeedChain({ tenant_id: 'ten-1', listing_id: 'lst-1' });

    await MarketingCampaignService.resolveCampaignVerification('camp-1', {
      outcome: 'operational',
      verifiedPhone: '608-555-0100',
      verifiedOwnerName: 'Hana',
      verifiedOwnerPhone: '608-555-0199',
      verifiedOwnerEmail: 'hana@halalindy.com',
    });

    const dpsUpdates = mockExecuteRawUnsafe.mock.calls
      .map((c: any[]) => ({ sql: sql(c), args: c.slice(1) }))
      .filter((c) => c.sql.includes('UPDATE directory_presence_seeds'));
    expect(dpsUpdates).toHaveLength(1);
    expect(dpsUpdates[0].sql).toContain('owner_name');
    expect(dpsUpdates[0].sql).toContain('owner_phone');
    expect(dpsUpdates[0].sql).toContain('owner_email');
    expect(dpsUpdates[0].sql).toContain("contact_status = 'contactable'");
    expect(dpsUpdates[0].sql).toContain('verified_by_call');
    expect(dpsUpdates[0].args).toContain('Hana');
    expect(dpsUpdates[0].args).toContain('hana@halalindy.com');
  });

  it('merges verified profile URLs into the listing same_as', async () => {
    // Enrichment SELECT returns an existing facebook URL — instagram merges.
    mockQueryRaw
      .mockResolvedValueOnce([{ seed_id: 'seed-1' }])
      .mockResolvedValueOnce([
        {
          tenant_id: 'ten-1',
          listing_id: 'lst-1',
          contact_status: 'contactable',
          same_as: ['https://facebook.com/theshop'],
        },
      ])
      .mockResolvedValueOnce([{ tenant_id: 'ten-1', listing_id: 'lst-1' }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ tenant_id: 'ten-1' }]);

    await MarketingCampaignService.resolveCampaignVerification('camp-1', {
      outcome: 'operational',
      verifiedSocialProfiles: [
        { platform: 'instagram', url: 'https://instagram.com/theshop' },
        { platform: 'facebook', url: 'https://facebook.com/theshop' },
      ],
    });

    const sameAsWrites = mockExecuteRaw.mock.calls
      .map((c: any[]) => c)
      .filter((c: any[]) => sql(c).includes('SET same_as'));
    expect(sameAsWrites).toHaveLength(1);
    const merged = sameAsWrites[0].slice(1).find((a: any) => Array.isArray(a));
    expect(merged).toEqual([
      'https://facebook.com/theshop',
      'https://instagram.com/theshop',
    ]);
    // The merged list also rides the provenance pairs.
    const prov = callsInto(mockExecuteRaw, 'directory_field_provenance');
    expect(prov[0].some((a: any) => a === 'same_as')).toBe(true);
  });

  it('writes the listing for a tenantless seed (no provenance rows, write-back still lands)', async () => {
    linkedSeedChain({ tenant_id: null, listing_id: 'lst-1' });

    await MarketingCampaignService.resolveCampaignVerification('camp-1', {
      outcome: 'operational',
      verifiedEmail: 'info@halalindy.com',
    });

    // No tenant → no provenance upsert …
    expect(callsInto(mockExecuteRaw, 'directory_field_provenance')).toHaveLength(0);
    // … but the verified email still reaches the public listing — the
    // tenantless seed's listing IS the resolved record.
    const listingUpdates = mockExecuteRawUnsafe.mock.calls
      .map((c: any[]) => sql(c))
      .filter((s: string) => s.includes('directory_listings_list'));
    expect(listingUpdates).toHaveLength(1);
    expect(listingUpdates[0]).toContain('email');
  });

  it('keeps the campaign update and owner evidence when the back-fill fails', async () => {
    mockQueryRaw.mockRejectedValue(new Error('db down'));
    await MarketingCampaignService.resolveCampaignVerification('camp-1', {
      outcome: 'operational',
      verifiedPhone: '608-555-0100',
    });
    expect(mockCampaignsList.update).toHaveBeenCalled();
    expect(mockEvidenceCreate).toHaveBeenCalled();
  });
});
