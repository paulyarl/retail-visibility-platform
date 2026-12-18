import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  mockOutreachLog, mockCampaigns, mockDeliverables, mockSendEmail,
} = vi.hoisted(() => ({
  mockOutreachLog: { findUnique: vi.fn(), update: vi.fn() },
  mockCampaigns: { findUnique: vi.fn(), update: vi.fn() },
  mockDeliverables: { findFirst: vi.fn(), update: vi.fn() },
  mockSendEmail: vi.fn(),
}));

vi.mock('../../prisma', () => ({
  prisma: {
    mkt_outreach_log: mockOutreachLog,
    mkt_campaigns_list: mockCampaigns,
    mkt_deliverables_list: mockDeliverables,
  },
}));

vi.mock('../../logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock('../email-service', () => ({ emailService: { sendEmail: mockSendEmail } }));
vi.mock('../email-service.js', () => ({ emailService: { sendEmail: mockSendEmail } }));

vi.mock('../OutreachChecklistBridgeService', () => ({
  default: { onOutreachArtifactCreated: vi.fn() },
}));

import OutreachDispatchService from '../OutreachDispatchService';

const CAMPAIGN_ID = 'mcamp-001';

const logRow = (overrides: Partial<any> = {}) => ({
  id: 'olog-1',
  campaign_id: CAMPAIGN_ID,
  contact_channel: 'phone',
  outcome: 'left_message',
  delivery_status: 'pending',
  delivery_attempts: 0,
  notes: 'Composed message — pending operator send',
  message_snapshot: 'Hello Joe',
  message_subject: null,
  ...overrides,
});

const campaignRow = (overrides: Partial<any> = {}) => ({
  id: CAMPAIGN_ID,
  business_name: 'Joe Pizza',
  email: 'campaign@joe.test',
  mkt_dispute_intake: [{ owner_email: 'intake@joe.test' }],
  ...overrides,
});

beforeEach(() => {
  vi.clearAllMocks();
  mockOutreachLog.update.mockResolvedValue({});
  mockCampaigns.update.mockResolvedValue({});
  mockCampaigns.findUnique.mockResolvedValue(campaignRow());
  mockDeliverables.findFirst.mockResolvedValue(null);
  mockDeliverables.update.mockResolvedValue({});
  mockSendEmail.mockResolvedValue({ success: true });
});

describe('OutreachDispatchService.dispatchPendingDraft', () => {
  it('composed email uses the passed recipient, honors outcome, keeps plaintext snapshot', async () => {
    mockOutreachLog.findUnique.mockResolvedValue(
      logRow({ contact_channel: 'email', message_snapshot: 'Email body', message_subject: 'Hi' }),
    );

    const result = await OutreachDispatchService.dispatchPendingDraft('olog-1', {
      to: 'owner@right.test',
      outcome: 'interested',
    });

    expect(result.success).toBe(true);
    expect(mockSendEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'owner@right.test', text: 'Email body', subject: 'Hi' }),
    );
    expect(mockOutreachLog.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          delivery_status: 'sent',
          outcome: 'interested',
          message_snapshot: 'Email body',
          retry_after: null,
        }),
      }),
    );
  });

  it('composed failure is terminal (retry_after null)', async () => {
    mockOutreachLog.findUnique.mockResolvedValue(
      logRow({ contact_channel: 'email', message_snapshot: 'Email body', message_subject: 'Hi' }),
    );
    mockSendEmail.mockResolvedValue({ success: false, error: 'provider down' });

    const result = await OutreachDispatchService.dispatchPendingDraft('olog-1', { to: 'owner@right.test' });

    expect(result.success).toBe(false);
    expect(mockOutreachLog.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          delivery_status: 'failed',
          last_delivery_error: 'provider down',
          retry_after: null,
        }),
      }),
    );
  });

  it('recovery row keeps intake recipient, left_message outcome, and retry_after on failure', async () => {
    mockOutreachLog.findUnique.mockResolvedValue(
      logRow({
        contact_channel: 'email',
        notes: 'Recovery resolution delivery — pending operator send',
        message_snapshot: '{"body":"Recovery body"}',
        message_subject: 'Recovery',
      }),
    );
    mockSendEmail.mockResolvedValue({ success: false, error: 'provider down' });

    await OutreachDispatchService.dispatchPendingDraft('olog-1');

    expect(mockSendEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'intake@joe.test', text: 'Recovery body' }),
    );
    expect(mockOutreachLog.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ delivery_status: 'failed' }),
      }),
    );
    const failureData = mockOutreachLog.update.mock.calls[0][0].data;
    expect(failureData.retry_after).toBeInstanceOf(Date);
  });

  it('recovery success rewrites the JSON snapshot and marks the resolution deliverable', async () => {
    mockOutreachLog.findUnique.mockResolvedValue(
      logRow({
        contact_channel: 'email',
        notes: 'Recovery resolution delivery — pending operator send',
        message_snapshot: '{"body":"Recovery body"}',
        message_subject: 'Recovery',
      }),
    );
    mockDeliverables.findFirst.mockResolvedValue({ id: 'del-1' });

    const result = await OutreachDispatchService.dispatchPendingDraft('olog-1');

    expect(result.success).toBe(true);
    const data = mockOutreachLog.update.mock.calls[0][0].data;
    expect(data.outcome).toBe('left_message');
    expect(JSON.parse(data.message_snapshot).body).toBe('Recovery body');
    expect(mockDeliverables.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'del-1' }, data: expect.objectContaining({ delivery_status: 'sent' }) }),
    );
  });

  it('non-email operator-confirmed send marks sent without emailService', async () => {
    mockOutreachLog.findUnique.mockResolvedValue(logRow());

    const result = await OutreachDispatchService.dispatchPendingDraft('olog-1');

    expect(result.success).toBe(true);
    expect(mockSendEmail).not.toHaveBeenCalled();
    expect(mockOutreachLog.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ delivery_status: 'sent' }) }),
    );
  });

  it('returns already_sent for sent rows', async () => {
    mockOutreachLog.findUnique.mockResolvedValue(logRow({ delivery_status: 'sent' }));
    const result = await OutreachDispatchService.dispatchPendingDraft('olog-1');
    expect(result).toEqual({ success: false, attempts: 0, error: 'already_sent' });
  });
});
