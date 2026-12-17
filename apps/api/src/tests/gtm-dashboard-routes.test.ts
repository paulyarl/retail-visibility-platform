/**
 * GTM Prospect Dashboard Routes — integration tests
 * (docs/LocalBiz/GTM_PROSPECT_DASHBOARD_SPEC.md)
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';

// ── Hoisted mocks ───────────────────────────────────────────────────────────
const { mockGtmService, mockCommService } = vi.hoisted(() => ({
  mockGtmService: {
    getDashboard: vi.fn(),
    exportCsv: vi.fn(),
    getTrends: vi.fn(),
  },
  mockCommService: {
    getTimeline: vi.fn(),
    logInboundTouch: vi.fn(),
  },
}));

vi.mock('../services/marketing/GtmDashboardService', () => ({
  default: mockGtmService,
  GtmDashboardService: mockGtmService,
}));

vi.mock('../services/ProspectCommunicationService', () => ({
  default: mockCommService,
  ProspectCommunicationService: mockCommService,
  INBOUND_CHANNELS: [
    'phone', 'email', 'sms', 'form', 'website', 'social', 'whatsapp', 'messenger', 'other',
  ],
  INBOUND_OUTCOMES: [
    'interested', 'not_interested', 'question', 'callback_requested', 'opt_out', 'spam', 'other',
  ],
}));

vi.mock('../middleware/auth', () => ({
  authenticateToken: (req: any, _res: any, next: any) => {
    req.user = { id: 'admin-1', email: 'admin@platform.com', role: 'PLATFORM_ADMIN' };
    req.ctx = { userId: 'admin-1', tenantId: 'platform' };
    next();
  },
  requirePlatformAdmin: (_req: any, _res: any, next: any) => next(),
}));

vi.mock('../prisma', () => ({ prisma: {} }));
vi.mock('../logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import marketingOpsRouter from '../routes/marketing-ops';
import { NotFoundError } from '../middleware/errorHandler';

const app = express();
app.use(express.json());
app.use('/api/admin/marketing-ops', marketingOpsRouter);

const dashboardPayload = {
  summary: {
    cohort: { total_prospects: 1, by_status: { queued: 1 }, by_source_kind: {}, claims_pending: 0, claims_approved: 0, claims_rejected: 0, claims_withdrawn: 0 },
    activity: { outbound_touches: 0, inbound_touches: 0, outbound_channels: {}, inbound_channels: {}, recordings: 0, total_views: 0, unique_sessions: 0, avg_dwell_seconds: null, ctr_percent: null, qr_scans: 0 },
    pipeline: { active_campaigns: 0, paid_subscriptions: 0, mrr_cents: 0 },
    claim_cohort: { claimed: 0, converted: 0, claim_to_converted_rate: null, retention_90d: null },
  },
  prospects: [],
  pagination: { page: 1, page_size: 50, total: 0, total_pages: 1 },
};

describe('GTM dashboard routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('GET /gtm/dashboard', () => {
    it('returns the dashboard payload and passes parsed filters to the service', async () => {
      mockGtmService.getDashboard.mockResolvedValueOnce(dashboardPayload);

      const res = await request(app)
        .get('/api/admin/marketing-ops/gtm/dashboard')
        .query({
          status: 'queued,in_thread',
          source_kind: 'partner_referral',
          claim_status: 'pending',
          assigned_to: 'me',
          preset: 'needs_outreach',
          search: 'acme',
          page: '2',
          page_size: '25',
          sort: 'views_30d',
          order: 'desc',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.summary.cohort.total_prospects).toBe(1);

      expect(mockGtmService.getDashboard).toHaveBeenCalledWith(
        expect.objectContaining({
          status: ['queued', 'in_thread'],
          source_kind: 'partner_referral',
          claim_status: 'pending',
          assigned_to: 'me',
          caller_id: 'admin-1',
          preset: 'needs_outreach',
          search: 'acme',
          page: 2,
          page_size: 25,
          sort: 'views_30d',
          order: 'desc',
        }),
        expect.anything(),
      );
    });

    it('rejects invalid query params with 400 validation_error', async () => {
      const res = await request(app)
        .get('/api/admin/marketing-ops/gtm/dashboard')
        .query({ claim_status: 'converted' });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('validation_error');
      expect(mockGtmService.getDashboard).not.toHaveBeenCalled();
    });
  });

  describe('GET /gtm/dashboard/export', () => {
    it('returns CSV with attachment headers and forwards filters', async () => {
      mockGtmService.exportCsv.mockResolvedValueOnce('prospect_id,business_name\npque-001,Acme');

      const res = await request(app)
        .get('/api/admin/marketing-ops/gtm/dashboard/export')
        .query({ preset: 'stale_7d' });

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('text/csv');
      expect(res.headers['content-disposition']).toContain('gtm-prospects.csv');
      expect(res.text).toContain('prospect_id,business_name');
      expect(mockGtmService.exportCsv).toHaveBeenCalledWith(
        expect.objectContaining({ preset: 'stale_7d', caller_id: 'admin-1' }),
        expect.anything(),
      );
    });
  });

  describe('GET /gtm/dashboard/trends', () => {
    it('returns trend points and forwards days', async () => {
      mockGtmService.getTrends.mockResolvedValueOnce([
        { snapshot_date: '2026-12-16', total_prospects: 10, outbound_touches: 4, inbound_touches: 2 },
      ]);

      const res = await request(app)
        .get('/api/admin/marketing-ops/gtm/dashboard/trends')
        .query({ days: '14' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveLength(1);
      expect(mockGtmService.getTrends).toHaveBeenCalledWith(14, expect.anything());
    });

    it('defaults to 30 days and rejects out-of-range days', async () => {
      mockGtmService.getTrends.mockResolvedValueOnce([]);
      await request(app).get('/api/admin/marketing-ops/gtm/dashboard/trends');
      expect(mockGtmService.getTrends).toHaveBeenCalledWith(30, expect.anything());

      const bad = await request(app)
        .get('/api/admin/marketing-ops/gtm/dashboard/trends')
        .query({ days: '9999' });
      expect(bad.status).toBe(400);
    });
  });

  describe('GET /prospects/:id/timeline', () => {
    it('parses the include flag into an array', async () => {
      mockCommService.getTimeline.mockResolvedValueOnce({ prospect: { id: 'pque-001' }, events: [] });

      const res = await request(app)
        .get('/api/admin/marketing-ops/prospects/pque-001/timeline')
        .query({ include: 'claims,engagement' });

      expect(res.status).toBe(200);
      expect(mockCommService.getTimeline).toHaveBeenCalledWith(
        'pque-001',
        expect.anything(),
        { include: ['claims', 'engagement'] },
      );
    });

    it('defaults include to undefined when omitted', async () => {
      mockCommService.getTimeline.mockResolvedValueOnce({ prospect: { id: 'pque-001' }, events: [] });

      await request(app).get('/api/admin/marketing-ops/prospects/pque-001/timeline');

      expect(mockCommService.getTimeline).toHaveBeenCalledWith(
        'pque-001',
        expect.anything(),
        { include: undefined },
      );
    });
  });

  describe('POST /prospects/:id/inbound-touches', () => {
    it('creates an inbound touch and returns 201', async () => {
      mockCommService.logInboundTouch.mockResolvedValueOnce({
        id: 'inb-1',
        prospect_id: 'pque-001',
        channel: 'email',
        outcome: 'interested',
      });

      const res = await request(app)
        .post('/api/admin/marketing-ops/prospects/pque-001/inbound-touches')
        .send({
          channel: 'email',
          outcome: 'interested',
          message: 'Please send details',
          contact_email: 'owner@acme.test',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe('inb-1');
      expect(mockCommService.logInboundTouch).toHaveBeenCalledWith(
        'pque-001',
        expect.objectContaining({ channel: 'email', outcome: 'interested', message: 'Please send details' }),
        expect.anything(),
      );
    });

    it('rejects invalid channel/outcome with 400 validation_error', async () => {
      const res = await request(app)
        .post('/api/admin/marketing-ops/prospects/pque-001/inbound-touches')
        .send({ channel: 'pigeon', outcome: 'interested' });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('validation_error');
      expect(mockCommService.logInboundTouch).not.toHaveBeenCalled();
    });

    it('maps a missing prospect to 404', async () => {
      mockCommService.logInboundTouch.mockRejectedValueOnce(new NotFoundError('Prospect missing not found'));

      const res = await request(app)
        .post('/api/admin/marketing-ops/prospects/missing/inbound-touches')
        .send({ channel: 'email', outcome: 'other' });

      expect(res.status).toBe(404);
      expect(res.body.error).toBe('not_found');
    });
  });
});
