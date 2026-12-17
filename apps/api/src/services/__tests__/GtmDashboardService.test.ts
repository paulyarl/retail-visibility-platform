import { describe, it, expect, vi, beforeEach } from 'vitest';

// ─── Hoisted mocks ────────────────────────────────────────────────────────
// GtmDashboardService reads through BaseService.executeQuery ->
// prisma.$queryRawUnsafe. The mock dispatches canned rows by SQL shape so the
// tests pin the mapping, filter building, summary blocks and CSV escaping.

const { mockQueryRaw, mockCohortFunnel, mockSnapshots } = vi.hoisted(() => ({
  mockQueryRaw: vi.fn(),
  mockCohortFunnel: vi.fn(),
  mockSnapshots: { upsert: vi.fn(), findMany: vi.fn() },
}));

vi.mock('../../prisma', () => ({
  prisma: {
    $queryRawUnsafe: mockQueryRaw,
    mkt_gtm_daily_snapshots: mockSnapshots,
  },
}));

vi.mock('../../logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock('../SeedFunnelAnalyticsService', () => ({
  default: { getCohortFunnel: mockCohortFunnel },
}));

import GtmDashboardService from '../marketing/GtmDashboardService';

// ─── Fixtures ─────────────────────────────────────────────────────────────

const QUEUE_ID = 'pque-001';
const SEED_ID = 'seed-001';
const CAMPAIGN_ID = 'mcamp-001';
const TENANT_ID = 'tenant-001';

const baseRow = (overrides: Partial<any> = {}) => ({
  id: QUEUE_ID,
  business_name: 'Acme Grocery',
  title: 'Acme Grocery',
  category: 'grocery',
  city: 'Austin',
  state: 'TX',
  source_kind: 'intelligence_seek',
  source_campaign_id: null,
  status: 'queued',
  assigned_to: 'uid-1',
  processed_campaign_id: null,
  seed_id: SEED_ID,
  next_touch_at: new Date('2026-12-20T10:00:00Z'),
  created_at: new Date('2026-12-01T10:00:00Z'),
  updated_at: new Date('2026-12-02T10:00:00Z'),
  business_snapshot: { phone: '555-0100', email: 'owner@acme.test', website: 'https://acme.test' },
  verification: {},
  seed_tenant_id: TENANT_ID,
  seed_status: 'published',
  seed_fidelity: 'aligned',
  seed_claimed_at: null,
  listing_id: 'dl-001',
  listing_slug: 'acme-grocery',
  listing_origin: 'directory_seed',
  latest_claim_id: null,
  latest_claim_status: null,
  claim_submitted_at: null,
  claim_reviewed_at: null,
  claim_token_id: null,
  campaign_stage: null,
  campaign_category: null,
  repair_track: null,
  business_prospect_id: null,
  source_campaign_title: null,
  source_campaign_business_name: null,
  ...overrides,
});

type Overrides = {
  total?: number;
  rows?: any[];
  statusRows?: any[];
  sourceRows?: any[];
  claimRows?: any[];
};

function setupDispatcher(ov: Overrides = {}) {
  mockQueryRaw.mockImplementation(async (sql: string, ...params: any[]) => {
    // ── Cohort / count queries ──
    if (/SELECT COUNT\(\*\)::int AS total\s+FROM mkt_prospect_queue/.test(sql)) {
      return [{ total: ov.total ?? (ov.rows ?? []).length }];
    }
    if (/GROUP BY q\.status/.test(sql)) return ov.statusRows ?? [];
    if (/GROUP BY q\.source_kind/.test(sql)) return ov.sourceRows ?? [];
    if (/GROUP BY lc\.status/.test(sql)) return ov.claimRows ?? [];

    // ── Main paginated row query ──
    if (/ORDER BY/.test(sql) && /LIMIT \$\d+ OFFSET \$\d+/.test(sql)) {
      return ov.rows ?? [];
    }

    // ── Activity base rows ──
    if (/SELECT q\.id, q\.seed_id, q\.processed_campaign_id/.test(sql)) {
      return (ov.rows ?? []).map((r) => ({
        id: r.id,
        seed_id: r.seed_id,
        processed_campaign_id: r.processed_campaign_id,
        seed_tenant_id: r.seed_tenant_id,
        business_prospect_id: r.business_prospect_id,
      }));
    }

    // ── Campaign set resolution ──
    if (/SELECT l\.seed_id, c\.id, c\.business_prospect_id/.test(sql)) return [];
    if (/SELECT l\.campaign_id FROM directory_seed_campaign_links/.test(sql)) return [];
    if (/SELECT id, business_prospect_id FROM mkt_campaigns_list/.test(sql)) return [];
    if (/SELECT id FROM mkt_campaigns_list WHERE scope = 'business'/.test(sql)) return [];

    // ── Activity outbound union ──
    if (/SELECT channel, COUNT\(\*\)::int AS n, SUM\(CASE WHEN has_rec/.test(sql)) {
      return [{ channel: 'phone', n: 2, recs: 1 }];
    }

    // ── Outbound aggregates ──
    if (/FROM directory_seed_outreach_touches/.test(sql) && /BOOL_OR\(recording_url/.test(sql)) {
      return [
        { seed_id: SEED_ID, total: 2, last7: 1, last30: 2, last_at: new Date('2026-12-10T10:00:00Z'), has_rec: true },
      ];
    }
    if (/DISTINCT ON \(seed_id\)/.test(sql)) {
      return [{ seed_id: SEED_ID, channel: 'call', outcome: 'connected', occurred_at: new Date('2026-12-10T10:00:00Z') }];
    }
    if (/FROM mkt_outreach_log/.test(sql) && /BOOL_OR\(call_details/.test(sql)) return [];
    if (/DISTINCT ON \(campaign_id\)/.test(sql)) return [];

    // ── Inbound aggregates ──
    if (/FROM mkt_inbound_touches/.test(sql) && /GROUP BY prospect_id/.test(sql)) {
      return [{ prospect_id: QUEUE_ID, total: 1, last7: 1, last30: 1, last_at: new Date('2026-12-11T09:00:00Z') }];
    }
    if (/DISTINCT ON \(prospect_id\)/.test(sql)) {
      return [{ prospect_id: QUEUE_ID, channel: 'email', outcome: 'interested', occurred_at: new Date('2026-12-11T09:00:00Z') }];
    }
    if (/FROM mkt_inbound_touches/.test(sql) && /GROUP BY channel/.test(sql)) {
      return [{ channel: 'email', n: 1 }];
    }

    // ── Claim tokens ──
    if (/FROM directory_claim_tokens/.test(sql)) return [];

    // ── Engagement ──
    if (/FROM user_behavior_simple/.test(sql) && /GROUP BY entity_id/.test(sql)) {
      return [{ tenant_id: TENANT_ID, views: 12, unique_sessions: 8, avg_dwell: 42.5, shelf_referrals: 3 }];
    }
    if (/FROM user_behavior_simple/.test(sql)) {
      return [{ views: 20, unique_sessions: 12, avg_dwell: 50 }];
    }
    if (/FROM directory_presence_events/.test(sql) && /GROUP BY tenant_id/.test(sql)) {
      return [{ tenant_id: TENANT_ID, views: 10, clicks: 2 }];
    }
    if (/FROM directory_presence_events/.test(sql)) {
      return [{ views: 10, clicks: 2 }];
    }
    if (/FROM qr_scan_events/.test(sql)) return [{ n: 3 }];

    // ── Pipeline ──
    if (/FROM mkt_campaigns_list WHERE stage IN/.test(sql)) return [{ n: 5 }];
    if (/JOIN subscription_tiers_list/.test(sql)) return [{ paid: 3, mrr: 118.0 }];

    return [];
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mockCohortFunnel.mockResolvedValue({
    combined: { metrics: { claimed: 10, converted: 2, retention_90d: 1 } },
  });
});

// ─── Tests ────────────────────────────────────────────────────────────────

describe('GtmDashboardService.getDashboard', () => {
  it('maps a prospect row with outbound + inbound counts, contact source and engagement', async () => {
    setupDispatcher({ rows: [baseRow()] });

    const res = await GtmDashboardService.getDashboard({ page: 1, page_size: 50 });

    expect(res.prospects).toHaveLength(1);
    const row = res.prospects[0];
    expect(row.prospect_id).toBe(QUEUE_ID);
    expect(row.business_name).toBe('Acme Grocery');
    expect(row.phone).toBe('555-0100');
    expect(row.email).toBe('owner@acme.test');
    expect(row.listing_slug).toBe('acme-grocery');
    expect(row.listing_origin).toBe('directory_seed');

    // Outbound: 2 seed touches (1 in last 7d, 2 in last 30d) + inbound: 1
    expect(row.total_touches).toBe(3);
    expect(row.inbound_touches_total).toBe(1);
    expect(row.touches_last_7d).toBe(2);
    expect(row.touches_last_30d).toBe(3);
    expect(row.has_recording).toBe(true);
    expect(row.last_inbound_at).toBe('2026-12-11T09:00:00.000Z');

    // Latest contact is the inbound email (Dec 11) — later than the Dec 10 call.
    expect(row.last_contact_at).toBe('2026-12-11T09:00:00.000Z');
    expect(row.last_contact_channel).toBe('email');
    expect(row.last_contact_outcome).toBe('interested');
    expect(row.contact_source).toBe('log');
    expect(row.contacted).toBe(true);

    // Engagement
    expect(row.views_30d).toBe(12);
    expect(row.unique_sessions_30d).toBe(8);
    expect(row.avg_dwell_seconds_30d).toBe(42.5);
    expect(row.shelf_referrals_30d).toBe(3);
    expect(row.ctr_30d).toBe(20);

    expect(res.pagination).toEqual({ page: 1, page_size: 50, total: 1, total_pages: 1 });
  });

  it('derives campaign_pipeline and claim fields from the processed campaign + latest claim', async () => {
    setupDispatcher({
      rows: [
        baseRow({
          processed_campaign_id: CAMPAIGN_ID,
          campaign_stage: 'shown',
          campaign_category: 'profile_repair',
          repair_track: 'escalated',
          business_prospect_id: 'bp-001',
          latest_claim_id: 'dcr-001',
          latest_claim_status: 'approved',
          claim_submitted_at: new Date('2026-12-05T10:00:00Z'),
          claim_reviewed_at: new Date('2026-12-06T10:00:00Z'),
        }),
      ],
    });

    const res = await GtmDashboardService.getDashboard({});
    const row = res.prospects[0];
    expect(row.campaign_pipeline).toBe('recovery');
    expect(row.campaign_stage).toBe('shown');
    expect(row.claim_status).toBe('approved');
    expect(row.claim_submitted_at).toBe('2026-12-05T10:00:00.000Z');
    expect(row.claim_approved_at).toBe('2026-12-06T10:00:00.000Z');
  });

  it('does not populate claim_approved_at when the latest request was rejected', async () => {
    setupDispatcher({
      rows: [
        baseRow({
          latest_claim_id: 'dcr-002',
          latest_claim_status: 'rejected',
          claim_submitted_at: new Date('2026-12-05T10:00:00Z'),
          claim_reviewed_at: new Date('2026-12-06T10:00:00Z'),
        }),
      ],
    });
    const res = await GtmDashboardService.getDashboard({});
    expect(res.prospects[0].claim_status).toBe('rejected');
    expect(res.prospects[0].claim_approved_at).toBeNull();
  });

  it('builds the summary blocks — cohort, direction-split activity, pipeline, global cohort', async () => {
    setupDispatcher({
      rows: [baseRow()],
      statusRows: [{ status: 'queued', n: 1 }],
      sourceRows: [{ source_kind: 'intelligence_seek', n: 1 }],
      claimRows: [{ status: 'pending', n: 2 }, { status: 'approved', n: 1 }],
    });

    const res = await GtmDashboardService.getDashboard({});
    const s = res.summary;

    expect(s.cohort.total_prospects).toBe(1);
    expect(s.cohort.by_status).toEqual({ queued: 1 });
    expect(s.cohort.by_source_kind).toEqual({ intelligence_seek: 1 });
    expect(s.cohort.claims_pending).toBe(2);
    expect(s.cohort.claims_approved).toBe(1);
    expect(s.cohort.claims_rejected).toBe(0);
    expect(s.cohort.claims_withdrawn).toBe(0);

    expect(s.activity.outbound_touches).toBe(2);
    expect(s.activity.inbound_touches).toBe(1);
    expect(s.activity.outbound_channels.phone).toBe(2);
    expect(s.activity.inbound_channels.email).toBe(1);
    expect(s.activity.recordings).toBe(1);
    expect(s.activity.total_views).toBe(20);
    expect(s.activity.unique_sessions).toBe(12);
    expect(s.activity.avg_dwell_seconds).toBe(50);
    expect(s.activity.ctr_percent).toBe(20);
    expect(s.activity.qr_scans).toBe(3);

    expect(s.pipeline.active_campaigns).toBe(5);
    expect(s.pipeline.paid_subscriptions).toBe(3);
    expect(s.pipeline.mrr_cents).toBe(11800);

    expect(s.claim_cohort).toEqual({
      claimed: 10,
      converted: 2,
      claim_to_converted_rate: 0.2,
      retention_90d: 1,
    });
  });

  it('applies status, source_kind, search, claim_status, assigned_to and preset filters', async () => {
    setupDispatcher({ rows: [] });

    await GtmDashboardService.getDashboard({
      status: ['queued', 'in_thread'],
      source_kind: 'partner_referral',
      search: 'acme',
      claim_status: 'pending',
      assigned_to: 'me',
      caller_id: 'uid-42',
      preset: 'needs_outreach',
    });

    const mainCall = mockQueryRaw.mock.calls.find(
      ([sql]) => /ORDER BY/.test(sql) && /LIMIT \$\d+ OFFSET \$\d+/.test(sql),
    ) as any[];
    expect(mainCall).toBeDefined();
    const sql: string = mainCall[0];
    const params: any[] = mainCall.slice(1);
    expect(sql).toContain(`q.status IN (`);
    expect(sql).toContain(`q.source_kind = $`);
    expect(sql).toContain(`q.business_snapshot->>'email' ILIKE`);
    expect(sql).toContain(`lc.status = $`);
    expect(sql).toContain(`q.assigned_to = $`);
    expect(sql).toContain(`q.next_touch_at IS NOT NULL AND q.next_touch_at <= NOW()`);
    expect(params).toEqual(expect.arrayContaining(['queued', 'in_thread', 'partner_referral', '%acme%', 'pending', 'uid-42']));
  });

  it('maps assigned_to=unassigned to an IS NULL predicate and rejects unknown presets', async () => {
    setupDispatcher({ rows: [] });

    await GtmDashboardService.getDashboard({ assigned_to: 'unassigned' });
    const mainCall = mockQueryRaw.mock.calls.find(
      ([sql]) => /ORDER BY/.test(sql) && /LIMIT \$\d+ OFFSET \$\d+/.test(sql),
    ) as any[];
    expect(mainCall[0]).toContain('q.assigned_to IS NULL');

    await expect(GtmDashboardService.getDashboard({ preset: 'bogus' })).rejects.toThrow(/Invalid preset/i);
  });

  it('returns empty rows and zero summary when there are no prospects', async () => {
    setupDispatcher({ rows: [] });
    const res = await GtmDashboardService.getDashboard({});
    expect(res.prospects).toEqual([]);
    expect(res.pagination.total).toBe(0);
    expect(res.pagination.total_pages).toBe(1);
    expect(res.summary.cohort.total_prospects).toBe(0);
    expect(res.summary.activity.outbound_touches).toBe(0);
    expect(res.summary.activity.inbound_touches).toBe(0);
  });
});

describe('GtmDashboardService.snapshotDaily + getTrends', () => {
  it('upserts a snapshot for today (UTC) with the global summary values', async () => {
    setupDispatcher({
      rows: [baseRow()],
      claimRows: [{ status: 'pending', n: 2 }, { status: 'approved', n: 1 }],
    });
    mockSnapshots.upsert.mockResolvedValue({});

    const res = await GtmDashboardService.snapshotDaily();

    expect(res.snapshot_date).toBe(new Date().toISOString().slice(0, 10));
    expect(res.total_prospects).toBe(1);
    expect(mockSnapshots.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { snapshot_date: expect.any(Date) },
        create: expect.objectContaining({
          total_prospects: 1,
          outbound_touches: 2,
          inbound_touches: 1,
          claims_pending: 2,
          claims_approved: 1,
          active_campaigns: 5,
          paid_subscriptions: 3,
          mrr_cents: BigInt(11800),
        }),
        update: expect.objectContaining({ total_prospects: 1 }),
      }),
    );
  });

  it('maps trend rows from the snapshot table', async () => {
    mockSnapshots.findMany.mockResolvedValue([
      {
        snapshot_date: new Date('2026-12-16T00:00:00Z'),
        total_prospects: 10,
        outbound_touches: 4,
        inbound_touches: 2,
        claims_pending: 1,
        claims_approved: 3,
        total_views: BigInt(200),
        ctr_percent: '4.50',
        active_campaigns: 2,
        paid_subscriptions: 5,
        mrr_cents: BigInt(5900),
      },
    ]);

    const trends = await GtmDashboardService.getTrends(14);
    expect(trends).toEqual([
      {
        snapshot_date: '2026-12-16',
        total_prospects: 10,
        outbound_touches: 4,
        inbound_touches: 2,
        claims_pending: 1,
        claims_approved: 3,
        total_views: 200,
        ctr_percent: 4.5,
        active_campaigns: 2,
        paid_subscriptions: 5,
        mrr_cents: 5900,
      },
    ]);
  });
});

describe('GtmDashboardService.exportCsv', () => {
  it('emits a header and escapes commas/quotes', async () => {
    setupDispatcher({
      rows: [baseRow({ business_name: 'Acme, "Best" Grocery' })],
    });

    const csv = await GtmDashboardService.exportCsv({});
    const lines = csv.split('\n');
    expect(lines[0]).toContain('prospect_id,business_name,category');
    expect(lines[1]).toContain('"Acme, ""Best"" Grocery"');
  });
});
