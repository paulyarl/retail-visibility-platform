/**
 * Public Seed Intelligence Report Route Tests
 *
 * Verifies public eligibility gating and claim-token exposure rules.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';

const { mockReportService, mockQueryRaw, mockGetSeedAuditHighlights, mockGetFullAuditRequest, mockRecordFullAuditRequest, mockAuditLane } = vi.hoisted(() => ({
  mockReportService: {
    getLatestPublishedReport: vi.fn(),
  },
  mockQueryRaw: vi.fn(),
  mockGetSeedAuditHighlights: vi.fn(),
  mockGetFullAuditRequest: vi.fn(),
  mockRecordFullAuditRequest: vi.fn(),
  mockAuditLane: vi.fn(),
}));

vi.mock('../services/intelligence/SeedIntelligenceReportService', () => ({
  SeedIntelligenceReportService: {
    getInstance: () => mockReportService,
  },
}));

vi.mock('../services/intelligence/SeedReportEvidenceService', () => ({
  SeedReportEvidenceService: {
    getInstance: () => ({
      resolveSeedAuditLane: mockAuditLane,
      getSeedAuditHighlights: mockGetSeedAuditHighlights,
      getLatestFullAuditRequest: mockGetFullAuditRequest,
      recordFullAuditRequest: mockRecordFullAuditRequest,
    }),
  },
}));

vi.mock('../prisma', () => ({
  prisma: {
    $queryRaw: mockQueryRaw,
  },
}));

vi.mock('../logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import seedReportPublicRouter from '../routes/seed-report-public';

const report = (overrides: Record<string, any> = {}) => ({
  report_id: 'sir-1',
  seed_id: 'seed-1',
  version: 1,
  status: 'complete',
  generated_at: '2026-09-15T12:00:00.000Z',
  business_identity: {
    business_name: { field: 'business_name', value: 'Acme Market', state: 'observed', confidence: 'high', source_observation_ids: ['obs-1'], owner_verified_at: null, display_note: null },
    address: { field: 'address', value: '1 Main St', state: 'observed', confidence: 'high', source_observation_ids: ['obs-2'], owner_verified_at: null, display_note: null },
    phone: { field: 'phone', value: null, state: 'not_found_during_discovery', confidence: 'unknown', source_observation_ids: [], owner_verified_at: null, display_note: null },
    city: { field: 'city', value: 'Fort Wayne', state: 'observed', confidence: 'high', source_observation_ids: ['obs-3'], owner_verified_at: null, display_note: null },
    state: { field: 'state', value: 'IN', state: 'observed', confidence: 'high', source_observation_ids: ['obs-3'], owner_verified_at: null, display_note: null },
    website: { field: 'website', value: null, state: 'not_found_during_discovery', confidence: 'unknown', source_observation_ids: [], owner_verified_at: null, display_note: null },
    owner_name: { field: 'owner_name', value: null, state: 'not_checked', confidence: 'unknown', source_observation_ids: [], owner_verified_at: null, display_note: null },
    ownership_type: { field: 'ownership_type', value: 'unknown', state: 'probable', confidence: 'low', source_observation_ids: ['obs-1'], owner_verified_at: null, display_note: null },
  },
  source_summary: {
    sources_checked_count: 2,
    sources_with_evidence_count: 2,
    source_types: [],
    identity_signals_count: 2,
    name_variants_count: 1,
    address_variants_count: 1,
    unresolved_count: 2,
  },
  identity_reconciliation: {
    canonical_candidate: null,
    alternate_names: [],
    alternate_addresses: [],
    alternate_phones: [],
    conflicts: [],
    identity_confidence: 'high',
  },
  market_classification: {
    category: 'Grocery Store',
    subcategory: null,
    category_fit: 'verified',
    location_status: 'inside_city',
    ownership_type: 'unknown',
    category_profile_context: null,
    operational_signals: [],
  },
  category_fit: { category: 'Grocery Store', subcategory: null, category_fit: 'verified', basis: [], source_observation_ids: [] },
  platform_presence: { platforms: [] },
  intelligence_signals: { signals: [] },
  verification_activity: { events: [] },
  claim_summary: { claim_status: 'unclaimed', claim_url: null, claim_benefits: ['Verify your business record'], owner_confirmation_count: 0, owner_correction_count: 0 },
  next_actions: { primary_cta: 'Claim your free seed', cta_eligible: true, cta_disabled_reason: null, suggested_actions: [] },
  ...overrides,
});

const app = express();
app.use('/api/public', seedReportPublicRouter);

const auditHighlightsFixture = {
  growth_opportunities: {
    total: 4,
    items: [{ title: 'Add product photos to Google', description: null, impact: 'HIGH' }],
    locked_count: 3,
  },
  signal_checklist: {
    met: 3,
    total: 6,
    signals: [{ signal: 'Answers reviews', met: true, evidence: 'Owner replies observed' }],
  },
};

/** Prisma mock that resolves the seed as claimed (claimed_at present). */
const claimedSeed = () => {
  mockQueryRaw.mockImplementation(async (sql: unknown) => {
    const text = Array.isArray(sql) ? sql.join(' ') : String(sql);
    if (text.includes('claimed_at')) {
      return [{ claimed_at: '2026-09-20T12:00:00.000Z', status: 'claimed' }];
    }
    if (text.includes('secondary_categories')) {
      return [{ secondary_categories: ['Halal Grocery', 'African Goods', 'Grocery Store', 'Halal Grocery'] }];
    }
    return [{ token: 'claim-token', short_code: 'abc123' }];
  });
};

describe('Public seed intelligence report routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Default: unclaimed seed — the claim-token query returns a row, the
    // claimed_at query returns a row without claimed_at/status.
    mockQueryRaw.mockResolvedValue([{ token: 'claim-token', short_code: 'abc123' }]);
    mockGetSeedAuditHighlights.mockResolvedValue(null);
    mockAuditLane.mockResolvedValue('full');
    mockGetFullAuditRequest.mockResolvedValue(null);
    mockRecordFullAuditRequest.mockResolvedValue({
      requested_at: '2026-10-01T12:00:00.000Z',
      already_requested: false,
    });
  });

  it('does not expose an internal-only report', async () => {
    mockReportService.getLatestPublishedReport.mockResolvedValueOnce(
      report({ status: 'requires_identity_review' }),
    );

    const response = await request(app).get('/api/public/marketing/seed/seed-1/report/preview');

    expect(response.status).toBe(404);
    expect(mockQueryRaw).not.toHaveBeenCalled();
  });

  // ─── Locked preview (unclaimed) ───────────────────────────────────────

  it('serves the locked teaser preview for an unclaimed seed', async () => {
    mockReportService.getLatestPublishedReport.mockResolvedValueOnce(
      report({
        intelligence_signals: {
          signals: [
            { code: 'A', label: 'Signal A', basis: 'basis a' },
            { code: 'B', label: 'Signal B', basis: 'basis b' },
          ],
        },
      }),
    );
    mockGetSeedAuditHighlights.mockResolvedValueOnce(auditHighlightsFixture);

    const response = await request(app).get('/api/public/marketing/seed/seed-1/report/preview');

    expect(response.status).toBe(200);
    const data = response.body.data;
    expect(data.access).toBe('preview');
    expect(data.claim_token).toBe('claim-token');
    expect(data.teaser.signal_count).toBe(2);
    expect(data.teaser.opportunity.title).toBe('Add product photos to Google');
    const keys = data.locked_sections.map((s: any) => s.key);
    expect(keys).toEqual(
      expect.arrayContaining(['identity', 'sources', 'category', 'focus_market', 'opportunities', 'checklist']),
    );
    // The locked sections stay locked — no section payload ships.
    expect(data.intelligence_signals).toBeUndefined();
    expect(data.platform_presence).toBeUndefined();
    expect(data.market_classification).toBeUndefined();
    expect(data.listing_preview).toBeUndefined();
    expect(data.audit_highlights).toBeUndefined();
    expect(data.narrative).toBeUndefined();
  });

  it('suppresses the claim token when the report CTA is ineligible', async () => {
    mockReportService.getLatestPublishedReport.mockResolvedValueOnce(
      report({ next_actions: { primary_cta: null, cta_eligible: false, cta_disabled_reason: 'owner review required', suggested_actions: [] } }),
    );
    mockGetSeedAuditHighlights.mockResolvedValueOnce(auditHighlightsFixture);

    const response = await request(app).get('/api/public/marketing/seed/seed-1/report/preview');

    expect(response.status).toBe(200);
    expect(response.body.data.access).toBe('preview');
    expect(response.body.data.claim_token).toBeNull();
    expect(response.body.data.claim_short_code).toBeNull();
    // The opportunity teaser is a claim teaser — nothing to tease when
    // the CTA gate is closed.
    expect(response.body.data.teaser.opportunity).toBeNull();
  });

  it('lists pending shelves only as a locked-section teaser while unclaimed', async () => {
    mockReportService.getLatestPublishedReport.mockResolvedValueOnce(report());
    mockQueryRaw.mockImplementation(async (sql: unknown) => {
      const text = Array.isArray(sql) ? sql.join(' ') : String(sql);
      if (text.includes('secondary_categories')) {
        return [{ secondary_categories: ['Halal Grocery', 'African Goods', 'Grocery Store', 'Halal Grocery'] }];
      }
      return [{ token: 'claim-token', short_code: 'abc123' }];
    });

    const response = await request(app).get('/api/public/marketing/seed/seed-1/report/preview');

    expect(response.status).toBe(200);
    const data = response.body.data;
    const category = data.locked_sections.find((s: any) => s.key === 'category');
    // Deduped + primary excluded → 2 pending shelves, named in the
    // unlocked teaser (2 staged + the primary = 3 in the locked blurb).
    expect(category.blurb).toContain('3 shelves');
    expect(data.teaser.pending_shelves).toEqual(['Halal Grocery', 'African Goods']);
    expect(data.teaser.category).toBe('Grocery Store');
    expect(data.listing_preview).toBeUndefined();
  });

  it('unlocks the first signal + sources count in the teaser', async () => {
    mockReportService.getLatestPublishedReport.mockResolvedValueOnce(
      report({
        source_summary: { ...report().source_summary, sources_checked_count: 21 },
        intelligence_signals: {
          signals: [
            { code: 'A', label: 'Signal A', basis: 'basis a' },
            { code: 'B', label: 'Signal B', basis: 'basis b' },
          ],
        },
      }),
    );

    const response = await request(app).get('/api/public/marketing/seed/seed-1/report/preview');

    expect(response.status).toBe(200);
    const data = response.body.data;
    expect(data.teaser.sources_checked).toBe(21);
    expect(data.teaser.signal_count).toBe(2);
    // Only the first signal ships — merchant-voiced, rest stay locked.
    expect(data.teaser.signal).toEqual({ label: 'Signal A', basis: 'basis a' });
    // Focus-area teasers: both test codes fall to the 'market' domain, so
    // the first ships unlocked under its chapter title and the second is
    // the domain's locked remainder.
    expect(data.teaser.focus).toEqual([
      {
        key: 'market',
        title: 'What else we noticed',
        signal_count: 2,
        via: 'signal',
        signal: { label: 'Signal A', basis: 'basis a' },
      },
    ]);
    const signals = data.locked_sections.find((s: any) => s.key === 'focus_market');
    expect(signals.blurb).toContain('1 signal');
  });

  // ─── Full access (claimed) ────────────────────────────────────────────

  it('serves the full report shape once the seed is claimed', async () => {
    claimedSeed();
    mockReportService.getLatestPublishedReport.mockResolvedValueOnce(report());
    mockGetSeedAuditHighlights.mockResolvedValueOnce(auditHighlightsFixture);

    const response = await request(app).get('/api/public/marketing/seed/seed-1/report/preview');

    expect(response.status).toBe(200);
    const data = response.body.data;
    expect(data.access).toBe('full');
    // Deduped, and the resolved primary shelf ('Grocery Store') excluded —
    // it is already the listing's canonical shelf.
    expect(data.listing_preview.secondary_categories).toEqual(['Halal Grocery', 'African Goods']);
    expect(data.audit_highlights.growth_opportunities.items).toHaveLength(1);
    expect(data.audit_highlights.signal_checklist.met).toBe(3);
    // Live claim state wins over the stale baked DTO claim_status.
    expect(data.claim_summary.claim_status).toBe('claimed');
  });

  it('merchant-voices the legacy divergence signal basis once claimed', async () => {
    claimedSeed();
    mockReportService.getLatestPublishedReport.mockResolvedValueOnce(
      report({
        intelligence_signals: {
          signals: [
            {
              code: 'INT_PLATFORM_SIGNAL_DIVERGENCE',
              label: 'Platform signal divergence',
              basis: 'yelp: local signal weight 0.18 diverges from the national estimate (Δ -0.02) — local market diverges from the category norm',
            },
          ],
        },
      }),
    );

    const response = await request(app).get('/api/public/marketing/seed/seed-1/report/preview');

    expect(response.status).toBe(200);
    const signal = response.body.data.intelligence_signals.signals[0];
    expect(signal.label).toBe('How this market differs');
    expect(signal.basis).toContain('Yelp carries less weight');
    expect(signal.basis).not.toContain('signal weight 0.18');
  });

  // ─── Endpoint gates ───────────────────────────────────────────────────

  it('gates the full report endpoint on claim', async () => {
    mockReportService.getLatestPublishedReport.mockResolvedValue(report());

    const locked = await request(app).get('/api/public/marketing/seed/seed-1/report');
    expect(locked.status).toBe(403);
    expect(locked.body.error).toBe('claim_required');

    claimedSeed();
    const open = await request(app).get('/api/public/marketing/seed/seed-1/report');
    expect(open.status).toBe(200);
    expect(open.body.data.claim_summary.claim_status).toBe('claimed');
  });

  it('gates the PDF download on claim', async () => {
    const response = await request(app).get('/api/public/marketing/seed/seed-1/report/pdf');

    expect(response.status).toBe(403);
    expect(response.body.error).toBe('claim_required');
  });

  // ─── Full-audit lane + request hand-raise ─────────────────────────────

  it('carries the audit lane + request state on the locked preview', async () => {
    mockAuditLane.mockResolvedValueOnce('partial');
    mockGetFullAuditRequest.mockResolvedValueOnce({ requested_at: '2026-10-01T12:00:00.000Z' });
    mockReportService.getLatestPublishedReport.mockResolvedValueOnce(report());

    const response = await request(app).get('/api/public/marketing/seed/seed-1/report/preview');

    expect(response.status).toBe(200);
    expect(response.body.data.full_audit).toEqual({
      lane: 'partial',
      requested_at: '2026-10-01T12:00:00.000Z',
    });
  });

  it('carries the audit lane + request state on the claimed full shape', async () => {
    claimedSeed();
    mockAuditLane.mockResolvedValueOnce('partial');
    mockReportService.getLatestPublishedReport.mockResolvedValueOnce(report());

    const response = await request(app).get('/api/public/marketing/seed/seed-1/report/preview');

    expect(response.status).toBe(200);
    expect(response.body.data.full_audit).toEqual({ lane: 'partial', requested_at: null });
  });

  it('records the full-audit request hand-raise', async () => {
    mockAuditLane.mockResolvedValueOnce('partial');
    mockReportService.getLatestPublishedReport.mockResolvedValueOnce(report());

    const response = await request(app)
      .post('/api/public/marketing/seed/seed-1/report/request-full-audit');

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual({
      requested: true,
      already_requested: false,
      requested_at: '2026-10-01T12:00:00.000Z',
    });
    // Lane resolved for pitch context; request recorded against the
    // served report version.
    expect(mockRecordFullAuditRequest).toHaveBeenCalledWith(
      'seed-1',
      { report_id: 'sir-1', version: 1 },
      'partial',
      expect.objectContaining({ region: 'us-east-1' }),
    );
  });

  it('reports already_requested on a repeat click inside the window', async () => {
    mockReportService.getLatestPublishedReport.mockResolvedValueOnce(report());
    mockRecordFullAuditRequest.mockResolvedValueOnce({
      requested_at: '2026-10-01T11:00:00.000Z',
      already_requested: true,
    });

    const response = await request(app)
      .post('/api/public/marketing/seed/seed-1/report/request-full-audit');

    expect(response.status).toBe(200);
    expect(response.body.data.already_requested).toBe(true);
  });

  it('refuses the request when no report is public', async () => {
    mockReportService.getLatestPublishedReport.mockResolvedValueOnce(null);

    const response = await request(app)
      .post('/api/public/marketing/seed/seed-1/report/request-full-audit');

    expect(response.status).toBe(404);
    expect(response.body.error).toBe('no_published_report');
    expect(mockRecordFullAuditRequest).not.toHaveBeenCalled();
  });

  // ─── Visibility grade ────────────────────────────────────────────────

  it('carries the visibility grade on the locked preview', async () => {
    mockReportService.getLatestPublishedReport.mockResolvedValueOnce(report());

    const response = await request(app).get('/api/public/marketing/seed/seed-1/report/preview');

    expect(response.status).toBe(200);
    // Default fixture: high confidence, 2/2 evidence yield, no platform
    // or checklist parts — a perfect read → strong.
    expect(response.body.data.visibility_grade).toEqual({
      key: 'strong',
      label: 'Strong',
      caption: 'Your online presence is close to the gold standard for your category.',
      provisional: false,
      improvement: {
        offering: 'Get Scale',
        pitch: 'Hold the standard while you grow — every tool, all included.',
      },
      score: 1,
      components: [
        {
          key: 'identity',
          label: 'Identity confidence',
          detail: 'high — how sure we are this footprint is yours',
          ratio: 1,
          weight: 0.2,
        },
        {
          key: 'evidence',
          label: 'Evidence yield',
          detail: '2 of 2 sources showed something',
          ratio: 1,
          weight: 0.2,
        },
      ],
    });
  });

  it('weighs the BA checklist and platform coverage into the grade', async () => {
    claimedSeed();
    mockGetSeedAuditHighlights.mockResolvedValueOnce(auditHighlightsFixture);
    mockReportService.getLatestPublishedReport.mockResolvedValueOnce(
      report({
        platform_presence: {
          platforms: [
            { platform: 'Google Maps', presence: 'observed' },
            { platform: 'Yelp', presence: 'not_found' },
            { platform: 'Facebook', presence: 'observed' },
          ],
        },
      }),
    );

    const response = await request(app).get('/api/public/marketing/seed/seed-1/report/preview');

    expect(response.status).toBe(200);
    // checklist 3/6 ×0.5 + platforms 2/3 ×0.3 + confidence 1 ×0.2 +
    // evidence 1 ×0.2 → (0.25+0.2+0.2+0.2)/1.2 ≈ 0.71 → established
    const grade = response.body.data.visibility_grade;
    expect(grade.key).toBe('established');
    expect(grade.provisional).toBe(false);
    expect(grade.improvement.offering).toBe('Get Sales');
  });

  it('grades a thin footprint as hidden with the Get Nearby pointer', async () => {
    mockGetSeedAuditHighlights.mockResolvedValueOnce({
      signal_checklist: { met: 0, total: 6, signals: [] },
    });
    mockReportService.getLatestPublishedReport.mockResolvedValueOnce(
      report({
        source_summary: {
          ...report().source_summary,
          sources_checked_count: 4,
          sources_with_evidence_count: 0,
        },
        identity_reconciliation: {
          ...report().identity_reconciliation,
          identity_confidence: 'low',
        },
        platform_presence: {
          platforms: [
            { platform: 'Google Maps', presence: 'not_found' },
            { platform: 'Yelp', presence: 'not_found' },
            { platform: 'Facebook', presence: 'not_found' },
          ],
        },
      }),
    );

    const response = await request(app).get('/api/public/marketing/seed/seed-1/report/preview');

    expect(response.status).toBe(200);
    // checklist 0 ×0.5 + platforms 0 ×0.3 + confidence 0.2 ×0.2 +
    // evidence 0 ×0.2 → 0.037 → hidden
    const grade = response.body.data.visibility_grade;
    expect(grade.key).toBe('hidden');
    expect(grade.label).toBe('Hidden');
    expect(grade.improvement.offering).toBe('Get Nearby');
  });

  it('marks the grade provisional on the partial lane', async () => {
    mockAuditLane.mockResolvedValueOnce('partial');
    mockReportService.getLatestPublishedReport.mockResolvedValueOnce(report());

    const response = await request(app).get('/api/public/marketing/seed/seed-1/report/preview');

    expect(response.status).toBe(200);
    const grade = response.body.data.visibility_grade;
    expect(grade.provisional).toBe(true);
    expect(grade.caption).toContain('Early read — the full audit sharpens this.');
  });

  it('repitches the improvement when the audit verified online sales', async () => {
    mockGetSeedAuditHighlights.mockResolvedValueOnce({
      ...auditHighlightsFixture,
      commerce: { sells_online: true, sells_online_on: 'owned_site' },
    });
    mockReportService.getLatestPublishedReport.mockResolvedValueOnce(report());

    const response = await request(app).get('/api/public/marketing/seed/seed-1/report/preview');

    expect(response.status).toBe(200);
    const grade = response.body.data.visibility_grade;
    // checklist 3/6 → established; the pitch acknowledges the existing
    // store instead of selling them checkout.
    expect(grade.key).toBe('established');
    expect(grade.improvement.offering).toBe('Get Sales');
    expect(grade.improvement.pitch).toBe(
      'Your checkout is covered — the storefront half isn’t: put your catalog on a designed local shelf.',
    );
  });
});
