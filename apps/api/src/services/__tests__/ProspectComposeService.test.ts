import { describe, it, expect, vi, beforeEach } from 'vitest';

// ─── Hoisted mocks ────────────────────────────────────────────────────────

const {
  mockQueue, mockCampaigns, mockSeedLinks, mockOutreachLog, mockOpeners, mockPitches,
  mockHeaders, mockClosers, mockContacts, mockManualScripts, mockAnchors, mockPreviewTokens,
  mockDeliverables, mockAudits, mockQueryRaw, mockLogContact, mockSendEmail, mockSendSeedEmail,
  mockGetAnnounceDraft, mockGetAudit,
  mockAssembleCampaign, mockAssembleSeed, mockSuggestHooks, mockGetClaimKit, mockGetReportKit,
  mockBuildLinkVars,
} = vi.hoisted(() => ({
  mockQueue: { findUnique: vi.fn() },
  mockCampaigns: { findUnique: vi.fn(), findMany: vi.fn(), update: vi.fn() },
  mockSeedLinks: { findMany: vi.fn() },
  mockOutreachLog: { findUnique: vi.fn(), findMany: vi.fn(), update: vi.fn() },
  mockOpeners: { findMany: vi.fn() },
  mockPitches: { findMany: vi.fn() },
  mockHeaders: { findMany: vi.fn() },
  mockClosers: { findMany: vi.fn() },
  mockContacts: { findMany: vi.fn() },
  mockManualScripts: { findMany: vi.fn() },
  mockAnchors: { findMany: vi.fn() },
  mockPreviewTokens: { findMany: vi.fn() },
  mockDeliverables: { findFirst: vi.fn(), update: vi.fn() },
  mockAudits: { findMany: vi.fn() },
  mockQueryRaw: vi.fn(),
  mockLogContact: vi.fn(),
  mockSendEmail: vi.fn(),
  mockSendSeedEmail: vi.fn(),
  mockGetAnnounceDraft: vi.fn(),
  mockGetAudit: vi.fn(),
  mockAssembleCampaign: vi.fn(),
  mockAssembleSeed: vi.fn(),
  mockSuggestHooks: vi.fn(),
  mockGetClaimKit: vi.fn(),
  mockGetReportKit: vi.fn(),
  mockBuildLinkVars: vi.fn(),
}));

vi.mock('../../prisma', () => ({
  prisma: {
    mkt_prospect_queue: mockQueue,
    mkt_campaigns_list: mockCampaigns,
    directory_seed_campaign_links: mockSeedLinks,
    mkt_outreach_log: mockOutreachLog,
    mkt_outreach_openers_list: mockOpeners,
    mkt_outreach_pitches_list: mockPitches,
    mkt_outreach_headers_list: mockHeaders,
    mkt_outreach_closers_list: mockClosers,
    mkt_outreach_contacts_list: mockContacts,
    mkt_campaign_manual_scripts: mockManualScripts,
    mkt_outreach_anchors: mockAnchors,
    mkt_deliverable_preview_tokens: mockPreviewTokens,
    mkt_deliverables_list: mockDeliverables,
    mkt_audits_list: mockAudits,
    $queryRaw: mockQueryRaw,
  },
}));

vi.mock('../email-service', () => ({
  emailService: { sendEmail: mockSendEmail },
}));
vi.mock('../email-service.js', () => ({
  emailService: { sendEmail: mockSendEmail },
}));

vi.mock('../../logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock('../MarketingOutreachService', () => ({
  MarketingOutreachService: {
    getInstance: () => ({ logContact: mockLogContact }),
  },
}));

vi.mock('../SeedAnnounceService', () => ({
  default: { getAnnounceEmailDraft: mockGetAnnounceDraft, sendSeedEmail: mockSendSeedEmail },
}));

vi.mock('../deliverable/BusinessContextService', () => ({
  default: { getLatestAuditData: mockGetAudit },
}));

vi.mock('../CallScriptService', () => ({
  default: { assembleForCampaign: mockAssembleCampaign, assembleForSeed: mockAssembleSeed },
}));

vi.mock('../HookSuggestionService', () => ({
  default: { suggestForCampaign: mockSuggestHooks },
}));

vi.mock('../ClaimInviteQrKitService', () => ({
  getClaimInviteKitMeta: mockGetClaimKit,
}));

vi.mock('../intelligence/SeedReportDeliveryService', () => ({
  default: { getReportKitMeta: mockGetReportKit },
}));

vi.mock('../outreach-openers/outreach-link-vars', () => ({
  buildOutreachLinkVars: mockBuildLinkVars,
}));

vi.mock('../OutreachChecklistBridgeService', () => ({
  default: { onOutreachArtifactCreated: vi.fn() },
}));

import ProspectComposeService, {
  canonicalToCampaignChannel,
  canonicalToSeedChannel,
} from '../ProspectComposeService';

// ─── Fixtures ─────────────────────────────────────────────────────────────

const PROSPECT_ID = 'pque-001';
const CAMPAIGN_ID = 'mcamp-001';
const SEED_ID = 'seed-001';

const queueEntry = (overrides: Partial<any> = {}) => ({
  id: PROSPECT_ID,
  business_name: 'Joe Pizza',
  title: 'Joe Pizza',
  category: 'restaurant',
  city: 'Austin',
  state: 'TX',
  status: 'campaign_created',
  seed_id: SEED_ID,
  processed_campaign_id: CAMPAIGN_ID,
  business_snapshot: { verified_nap: { phone: '512-555-0100', email: 'joe@pizza.test' } },
  channel_sequence: null,
  ...overrides,
});

const campaignRow = (overrides: Partial<any> = {}) => ({
  id: CAMPAIGN_ID,
  title: 'Joe Pizza — Review',
  business_name: 'Joe Pizza',
  stage: 'preview_built',
  business_prospect_id: null,
  scope: 'business',
  phone: '512-555-0100',
  email: 'joe@pizza.test',
  whatsapp_number: null,
  website_url: 'https://joepizza.test',
  social_profiles: null,
  ...overrides,
});

const composeInput = (overrides: Partial<any> = {}) => ({
  blocks: [
    { kind: 'opener', ref: 'mkt_outreach_openers_list:o1', text: 'Hi Joe — your reviews look great.' },
    { kind: 'link', ref: 'link:claim', text: 'https://app.example.com/place/claim/tok' },
  ],
  channel: 'phone',
  ...overrides,
});

beforeEach(() => {
  vi.clearAllMocks();
  mockQueue.findUnique.mockResolvedValue(queueEntry());
  mockCampaigns.findUnique.mockResolvedValue({ business_prospect_id: null });
  mockCampaigns.findMany.mockResolvedValue([campaignRow()]);
  mockCampaigns.update.mockResolvedValue({});
  mockSeedLinks.findMany.mockResolvedValue([]);
  mockOutreachLog.findMany.mockResolvedValue([]);
  mockOutreachLog.update.mockResolvedValue({});
  mockOpeners.findMany.mockResolvedValue([]);
  mockPitches.findMany.mockResolvedValue([]);
  mockHeaders.findMany.mockResolvedValue([]);
  mockClosers.findMany.mockResolvedValue([]);
  mockContacts.findMany.mockResolvedValue([]);
  mockManualScripts.findMany.mockResolvedValue([]);
  mockAnchors.findMany.mockResolvedValue([]);
  mockPreviewTokens.findMany.mockResolvedValue([]);
  mockDeliverables.findFirst.mockResolvedValue(null);
  mockDeliverables.update.mockResolvedValue({});
  mockAudits.findMany.mockResolvedValue([]);
  mockQueryRaw.mockResolvedValue([]);
  mockSendEmail.mockResolvedValue({ success: true });
  mockSendSeedEmail.mockResolvedValue({ sent: true, touch_id: 'touch-new' });
  mockGetAudit.mockResolvedValue(null);
  mockBuildLinkVars.mockResolvedValue({});
  mockGetClaimKit.mockResolvedValue(null);
  mockGetReportKit.mockResolvedValue(null);
  mockAssembleCampaign.mockRejectedValue(new Error('phone_required'));
  mockAssembleSeed.mockRejectedValue(new Error('seed_not_found'));
  mockSuggestHooks.mockResolvedValue({ suggestions: [] });
  mockGetAnnounceDraft.mockResolvedValue(null);
  mockLogContact.mockImplementation(async (input: any) => ({
    id: 'olog-new',
    campaign_id: input.campaignId,
    contact_channel: input.contactChannel,
    message_snapshot: input.messageSnapshot,
    message_subject: input.messageSubject ?? null,
    delivery_status: input.deliveryStatus,
    composition_refs: input.compositionRefs ?? [],
    notes: input.notes ?? null,
    created_at: new Date('2026-12-17T12:00:00Z'),
  }));
});

// ─── Channel normalization (§4.4) ────────────────────────────────────────

describe('channel normalization', () => {
  it('stores the canonical channel verbatim on the campaign ledger (VARCHAR(20), no CHECK)', () => {
    expect(canonicalToCampaignChannel('phone')).toBe('phone');
    expect(canonicalToCampaignChannel('social')).toBe('social');
    expect(canonicalToCampaignChannel('in_person')).toBe('in_person');
    expect(canonicalToCampaignChannel('sms')).toBe('sms');
    expect(canonicalToCampaignChannel('mail')).toBe('mail');
    expect(canonicalToCampaignChannel('form')).toBe('form');
    expect(canonicalToCampaignChannel('referral')).toBe('referral');
  });

  it('maps canonical channels to the seed ledger vocabulary (social collapses to social_dm)', () => {
    expect(canonicalToSeedChannel('phone')).toBe('call');
    expect(canonicalToSeedChannel('social')).toBe('social_dm');
    expect(canonicalToSeedChannel('in_person')).toBe('visit');
    expect(canonicalToSeedChannel('sms')).toBe('sms');
    expect(canonicalToSeedChannel('form')).toBe('form');
  });
});

// ─── compose ─────────────────────────────────────────────────────────────

describe('ProspectComposeService.compose', () => {
  it('creates a pending draft on the primary campaign with provenance + preview token', async () => {
    mockCampaigns.findUnique
      .mockResolvedValueOnce({ business_prospect_id: null }) // scope
      .mockResolvedValueOnce({ id: CAMPAIGN_ID, stage: 'preview_built' }); // compose stage

    const draft = await ProspectComposeService.compose(
      PROSPECT_ID,
      composeInput({
        blocks: [
          { kind: 'opener', ref: 'mkt_outreach_openers_list:o1', text: 'Line one' },
          { kind: 'link', ref: 'link:gallery:tok-9', text: 'https://app.example.com/g/abc' },
        ],
        channel: 'email',
        subject: 'Your listing',
      }) as any,
    );

    expect(mockLogContact).toHaveBeenCalledWith(
      expect.objectContaining({
        campaignId: CAMPAIGN_ID,
        contactChannel: 'email',
        deliveryStatus: 'pending',
        messageSnapshot: 'Line one\n\nhttps://app.example.com/g/abc',
        messageSubject: 'Your listing',
        previewToken: 'tok-9',
        compositionRefs: [
          { kind: 'opener', ref: 'mkt_outreach_openers_list:o1' },
          { kind: 'link', ref: 'link:gallery:tok-9' },
        ],
      }),
      undefined,
    );
    expect(draft.delivery_status).toBe('pending');
    expect(draft.body).toContain('Line one');
    expect(draft.composition_refs).toHaveLength(2);
  });

  it('writes the canonical channel verbatim so it round-trips on reopen', async () => {
    mockCampaigns.findUnique
      .mockResolvedValueOnce({ business_prospect_id: null })
      .mockResolvedValueOnce({ id: CAMPAIGN_ID, stage: 'preview_built' });

    await ProspectComposeService.compose(PROSPECT_ID, composeInput({ channel: 'sms' }) as any);

    expect(mockLogContact).toHaveBeenCalledWith(
      expect.objectContaining({ contactChannel: 'sms', outcome: 'left_message' }),
      undefined,
    );
  });

  it('rejects seed-only prospects (no pending ledger)', async () => {
    mockQueue.findUnique.mockResolvedValue(
      queueEntry({ processed_campaign_id: null, status: 'queued' }),
    );
    await expect(
      ProspectComposeService.compose(PROSPECT_ID, composeInput() as any),
    ).rejects.toThrow(/no_campaign/);
    expect(mockLogContact).not.toHaveBeenCalled();
  });

  it('rejects empty blocks', async () => {
    await expect(
      ProspectComposeService.compose(PROSPECT_ID, composeInput({ blocks: [{ kind: 'x', text: '   ' }] }) as any),
    ).rejects.toThrow(/empty_message/);
    await expect(
      ProspectComposeService.compose(PROSPECT_ID, composeInput({ blocks: [] }) as any),
    ).rejects.toThrow(/blocks are required/);
  });
});

// ─── sendDraft (shared dispatch) ─────────────────────────────────────────

describe('ProspectComposeService.sendDraft', () => {
  const draftRow = (overrides: Partial<any> = {}) => ({
    id: 'olog-draft',
    campaign_id: CAMPAIGN_ID,
    contact_channel: 'phone',
    outcome: 'left_message',
    delivery_status: 'pending',
    delivery_attempts: 0,
    notes: 'Composed message — pending operator send',
    message_snapshot: 'Hello Joe',
    message_subject: null,
    composition_refs: [],
    ...overrides,
  });

  it('marks a composed non-email draft sent (operator-confirmed)', async () => {
    mockOutreachLog.findUnique.mockResolvedValue(draftRow());

    const result = await ProspectComposeService.sendDraft(PROSPECT_ID, 'olog-draft');

    expect(result.success).toBe(true);
    expect(result.channel).toBe('phone');
    expect(mockOutreachLog.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'olog-draft' },
        data: expect.objectContaining({
          delivery_status: 'sent',
          message_snapshot: 'Hello Joe',
        }),
      }),
    );
    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  it('sends composed email via emailService to the resolved channel recipient', async () => {
    mockOutreachLog.findUnique.mockResolvedValue(
      draftRow({ contact_channel: 'email', message_snapshot: 'Email body', message_subject: 'Hi' }),
    );
    mockCampaigns.findMany.mockResolvedValue([campaignRow({ email: 'channel@right.test' })]);
    mockCampaigns.findUnique.mockResolvedValue({
      business_prospect_id: null,
      business_name: 'Joe Pizza',
      email: 'campaign@fallback.test',
      mkt_dispute_intake: [{ owner_email: 'intake@wrong.test' }],
    });

    const result = await ProspectComposeService.sendDraft(PROSPECT_ID, 'olog-draft');

    expect(result.success).toBe(true);
    expect(result.channel).toBe('email');
    expect(mockSendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'channel@right.test',
        subject: 'Hi',
        text: 'Email body',
      }),
    );
    expect(mockOutreachLog.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ delivery_status: 'sent', message_snapshot: 'Email body' }),
      }),
    );
  });

  it('keeps the recovery recipient chain for intakeKind-stamped rows', async () => {
    mockOutreachLog.findUnique.mockResolvedValue(
      draftRow({
        contact_channel: 'email',
        notes: 'Recovery cascade Day 1: Primary email — pending operator send',
        message_snapshot: '{"body":"Recovery body","intakeKind":"dispute"}',
        message_subject: 'Recovery',
      }),
    );
    mockCampaigns.findUnique.mockResolvedValue({
      business_prospect_id: null,
      business_name: 'Joe Pizza',
      email: 'campaign@fallback.test',
      mkt_dispute_intake: [{ owner_email: 'intake@recovery.test' }],
    });

    const result = await ProspectComposeService.sendDraft(PROSPECT_ID, 'olog-draft');

    expect(result.success).toBe(true);
    expect(mockSendEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'intake@recovery.test', text: 'Recovery body' }),
    );
  });

  it('rejects drafts outside the prospect campaign scope', async () => {
    mockOutreachLog.findUnique.mockResolvedValue(draftRow({ campaign_id: 'other-camp' }));
    await expect(
      ProspectComposeService.sendDraft(PROSPECT_ID, 'olog-draft'),
    ).rejects.toThrow(/not found for this prospect/i);
  });

  it('returns already_sent for sent rows', async () => {
    mockOutreachLog.findUnique.mockResolvedValue(draftRow({ delivery_status: 'sent' }));
    const result = await ProspectComposeService.sendDraft(PROSPECT_ID, 'olog-draft');
    expect(result.success).toBe(false);
    expect(result.error).toBe('already_sent');
  });
});

// ─── sendNow (P2) ────────────────────────────────────────────────────────

describe('ProspectComposeService.sendNow', () => {
  it('seed-only email sends now and records the seed touch', async () => {
    mockQueue.findUnique.mockResolvedValue(
      queueEntry({ processed_campaign_id: null, status: 'queued' }),
    );

    const result = await ProspectComposeService.sendNow(PROSPECT_ID, {
      blocks: [
        { kind: 'opener', ref: 'mkt_outreach_openers_list:o1', text: 'Hello Joe' },
        { kind: 'link', ref: 'link:claim', text: 'https://app.example.com/place/claim/tok' },
      ],
      channel: 'email',
      subject: 'Your listing',
    } as any);

    expect(mockSendSeedEmail).toHaveBeenCalledWith(
      SEED_ID,
      expect.objectContaining({
        to: 'joe@pizza.test',
        subject: 'Your listing',
        body: 'Hello Joe\n\nhttps://app.example.com/place/claim/tok',
        compositionRefs: [
          { kind: 'opener', ref: 'mkt_outreach_openers_list:o1' },
          { kind: 'link', ref: 'link:claim' },
        ],
      }),
      expect.objectContaining({ actorType: 'user' }),
    );
    expect(result).toEqual({ mode: 'send_now', sent: true, touch_id: 'touch-new' });
  });

  it('seed-only send-now requires the email channel', async () => {
    mockQueue.findUnique.mockResolvedValue(
      queueEntry({ processed_campaign_id: null, status: 'queued' }),
    );
    await expect(
      ProspectComposeService.sendNow(PROSPECT_ID, {
        blocks: [{ kind: 'opener', text: 'Hello' }],
        channel: 'phone',
      } as any),
    ).rejects.toThrow(/email_channel_required_for_send_now/);
  });

  it('seed-only send-now requires an email destination', async () => {
    mockQueue.findUnique.mockResolvedValue(
      queueEntry({
        processed_campaign_id: null,
        status: 'queued',
        business_snapshot: {},
      }),
    );
    await expect(
      ProspectComposeService.sendNow(PROSPECT_ID, {
        blocks: [{ kind: 'opener', text: 'Hello' }],
        channel: 'email',
      } as any),
    ).rejects.toThrow(/no_email_destination/);
  });

  it('campaign send-now composes a pending draft then dispatches it', async () => {
    mockCampaigns.findUnique
      .mockResolvedValueOnce({ business_prospect_id: null }) // sendNow scope
      .mockResolvedValueOnce({ business_prospect_id: null }) // compose scope
      .mockResolvedValueOnce({ id: CAMPAIGN_ID, stage: 'preview_built' }) // compose stage
      .mockResolvedValueOnce({ business_prospect_id: null, business_name: 'Joe Pizza', email: null, mkt_dispute_intake: null }); // dispatch campaign
    mockOutreachLog.findUnique.mockResolvedValue({
      id: 'olog-new',
      campaign_id: CAMPAIGN_ID,
      contact_channel: 'phone',
      outcome: 'left_message',
      delivery_status: 'pending',
      delivery_attempts: 0,
      notes: 'Composed message — pending operator send',
      message_snapshot: 'Hello',
      message_subject: null,
      composition_refs: [],
    });

    const result = await ProspectComposeService.sendNow(PROSPECT_ID, {
      blocks: [{ kind: 'opener', ref: 'mkt_outreach_openers_list:o1', text: 'Hello' }],
      channel: 'phone',
    } as any);

    expect(result.mode).toBe('send_now');
    expect(result.sent).toBe(true);
    expect(result.draft?.id).toBe('olog-new');
    expect(mockLogContact).toHaveBeenCalledWith(
      expect.objectContaining({ campaignId: CAMPAIGN_ID, deliveryStatus: 'pending' }),
      undefined,
    );
    expect(mockOutreachLog.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ delivery_status: 'sent' }) }),
    );
  });
});

// ─── testSend (announce-modal Test send pattern) ─────────────────────────

describe('ProspectComposeService.testSend', () => {
  it('sends a [TEST] copy to the test recipient and writes nothing', async () => {
    const result = await ProspectComposeService.testSend(PROSPECT_ID, {
      blocks: [
        { kind: 'opener', ref: 'mkt_outreach_openers_list:o1', text: 'Hello Joe' },
        { kind: 'link', ref: 'link:claim', text: 'https://app.example.com/place/claim/tok' },
      ],
      subject: 'Your listing',
      to: 'you@visibleshelf.com',
    });

    expect(mockSendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'you@visibleshelf.com',
        subject: '[TEST] Your listing',
        text: 'Hello Joe\n\nhttps://app.example.com/place/claim/tok',
      }),
    );
    expect(result).toEqual({ sent: true, test: true, to: 'you@visibleshelf.com' });
    expect(mockLogContact).not.toHaveBeenCalled();
    expect(mockOutreachLog.update).not.toHaveBeenCalled();
    expect(mockSendSeedEmail).not.toHaveBeenCalled();
  });

  it('does not double-prefix an already [TEST] subject', async () => {
    await ProspectComposeService.testSend(PROSPECT_ID, {
      blocks: [{ kind: 'opener', text: 'Hello' }],
      subject: '[TEST] Already marked',
      to: 'you@visibleshelf.com',
    });

    expect(mockSendEmail).toHaveBeenCalledWith(
      expect.objectContaining({ subject: '[TEST] Already marked' }),
    );
  });

  it('requires a test recipient', async () => {
    await expect(
      ProspectComposeService.testSend(PROSPECT_ID, {
        blocks: [{ kind: 'opener', text: 'Hello' }],
        to: '   ',
      }),
    ).rejects.toThrow(/test recipient is required/);
  });

  it('surfaces a provider failure without throwing', async () => {
    mockSendEmail.mockResolvedValue({ success: false, error: 'provider down' });

    const result = await ProspectComposeService.testSend(PROSPECT_ID, {
      blocks: [{ kind: 'opener', text: 'Hello' }],
      to: 'you@visibleshelf.com',
    });

    expect(result).toEqual({ sent: false, test: true, to: 'you@visibleshelf.com', error: 'provider down' });
  });
});

// ─── listFragments ───────────────────────────────────────────────────────

describe('ProspectComposeService.listFragments', () => {
  it('collects openers, problem pairs, and QR variants from the prospect scope', async () => {
    mockOpeners.findMany.mockResolvedValue([
      { id: 'o1', campaign_id: CAMPAIGN_ID, opener_text: 'Opener copy', archetype: 'A1', close_variant: 'soft', executed_at: new Date('2026-12-12T00:00:00Z'), message_type: null },
    ]);
    mockGetAudit.mockResolvedValue({
      auditId: 'aud-1',
      auditData: {
        outreach_problems: [
          { problem: 'Reviews unanswered', regular: 'You have unanswered reviews.', hook: 'Your reviews are shouting into the void.', solution: 'Reply', evidence: 'x', outreach_use: 'call' },
        ],
        benefits: ['Faster replies'],
      },
    });
    mockGetClaimKit.mockResolvedValue({
      seedId: SEED_ID,
      token: 'tok',
      shortCode: 'abc',
      qrUrl: 'https://app/q',
      qrUrlWalkin: 'https://app/qw',
      qrUrlSocial: 'https://app/qs',
      qrUrlEmail: 'https://app/qe',
      claimUrl: 'https://app/place/claim/tok',
      shortClaimUrl: 'https://app/q/abc',
      businessName: 'Joe Pizza',
      addressLines: [],
      expiresAt: null,
    });
    mockGetReportKit.mockResolvedValue({
      seedId: SEED_ID,
      reportVersion: 1,
      reportStatus: 'published',
      token: 'rtok',
      shortCode: 'r1',
      qrUrlPhone: 'https://app/rp',
      qrUrlEmail: 'https://app/re',
      qrUrlSocial: 'https://app/rs',
      qrUrlInPerson: 'https://app/ri',
      qrUrlText: 'https://app/rt',
      reportPreviewUrl: 'https://app/seed-report/seed-001',
      claimUrl: 'https://app/place/claim/tok',
      businessName: 'Joe Pizza',
      expiresAt: null,
    });

    const { fragments, channels } = await ProspectComposeService.listFragments(PROSPECT_ID);

    const opener = fragments.find((f) => f.kind === 'opener');
    expect(opener?.ref).toBe('mkt_outreach_openers_list:o1');
    expect(opener?.text).toBe('Opener copy');

    const pair = fragments.find((f) => f.kind === 'problem_pair');
    expect(pair?.options?.map((o) => o.label)).toEqual(['Regular', 'Hook']);
    expect(pair?.text).toBe('You have unanswered reviews.');
    expect(pair?.meta?.problem).toBe('Reviews unanswered');

    const benefit = fragments.find((f) => f.kind === 'benefit');
    expect(benefit?.text).toBe('Faster replies');

    const claimKit = fragments.find((f) => f.ref === `claim_qr_kit:${SEED_ID}`);
    expect(claimKit?.variants?.map((v) => v.channel)).toEqual(['mail', 'walkin', 'social', 'email']);

    const reportKit = fragments.find((f) => f.ref === `report_qr_kit:${SEED_ID}`);
    expect(reportKit?.variants?.map((v) => v.channel)).toEqual(['in_person', 'phone', 'email', 'social', 'text']);

    expect(channels.phone).toBe('512-555-0100');
    expect(channels.email).toBe('joe@pizza.test');
    expect(channels.source).toBe('campaign');
  });

  it('never mints a claim token during collect (announce draft is dry-run)', async () => {
    mockGetAnnounceDraft.mockResolvedValue({ subject: 'Live', body: 'Body' });

    await ProspectComposeService.listFragments(PROSPECT_ID, ['announce_draft']);

    expect(mockGetAnnounceDraft).toHaveBeenCalledWith(
      SEED_ID,
      expect.anything(),
      { mint: false },
    );
  });

  it('emits brief_pain fragments from the engagement brief spine — regular/hook/fix options, gate flag, internal rows excluded', async () => {
    mockAudits.findMany.mockResolvedValue([
      {
        id: 'aud-brief-1',
        campaign_id: CAMPAIGN_ID,
        platform: 'engagement_brief',
        audit_data: {
          pains: [
            {
              ref_id: 'p1',
              severity: 'high',
              business_consequence: 'Buyers cannot find the menu online',
              regular: 'Customers searching tonight see no menu.',
              hook: 'Your menu is invisible where people actually look.',
              fix: 'Publish the menu on your VisibleShelf listing.',
              visibility: 'client_safe',
              domain: 'website',
            },
            {
              ref_id: 'p2',
              severity: 'medium',
              business_consequence: 'Claim state unverified',
              regular: 'Your profile claim is pending.',
              visibility: 'internal', // operator-only — never insertable
            },
            {
              ref_id: 'p3',
              severity: 'low',
              business_consequence: 'Old evidence ref',
              regular: 'This should be skipped.',
              provenance_broken: true,
            },
          ],
          verification_gates: [
            { gate: 'Confirm menu URL on the listing', blocks: 'p1', status: 'pending', who_can_answer: 'operator' },
            { gate: 'Answered gate — does not flag', blocks: 'p1', status: 'answered' },
          ],
        },
      },
      // stale sibling brief — only the latest per campaign is read
      {
        id: 'aud-brief-old',
        campaign_id: CAMPAIGN_ID,
        platform: 'engagement_brief',
        audit_data: { pains: [{ ref_id: 'p1', regular: 'STALE — older row' }] },
      },
    ]);
    // findMany returns newest-first; the stale row is deliberately second.
    // (The mock above orders them; the service keys latest per campaign.)

    const { fragments } = await ProspectComposeService.listFragments(PROSPECT_ID, ['brief_pain']);

    expect(fragments).toHaveLength(1);
    const pain = fragments[0];
    expect(pain.kind).toBe('brief_pain');
    expect(pain.ref).toBe('audit_data:aud-brief-1#pain:p1');
    expect(pain.text).toBe('Customers searching tonight see no menu.');
    expect(pain.options?.map((o) => o.label)).toEqual(['Regular', 'Hook', 'Fix']);
    expect(pain.meta?.severity).toBe('high');
    expect(pain.meta?.domain).toBe('website');
    expect(pain.meta?.gated).toBe(true);
    expect(pain.meta?.gate).toBe('Confirm menu URL on the listing');
    expect(pain.title).toContain('gated');
  });

  it('brief_pain skips prospects with no engagement brief', async () => {
    const { fragments } = await ProspectComposeService.listFragments(PROSPECT_ID, ['brief_pain']);
    expect(fragments).toHaveLength(0);
  });

  it('filters by requested kinds', async () => {
    mockGetAudit.mockResolvedValue({ auditId: 'aud-1', auditData: { benefits: ['Faster replies'] } });

    const { fragments } = await ProspectComposeService.listFragments(PROSPECT_ID, ['benefit']);

    expect(fragments.every((f) => f.kind === 'benefit')).toBe(true);
    expect(fragments).toHaveLength(1);
  });

  // ─── Prospect-origin artifacts (§5/§9) — latest audit row wins over the
  //     deterministic floor, per fragment kind. ──────────────────────────

  it('hook fragment prefers the outreach_hooks audit row over HookSuggestionService', async () => {
    mockAudits.findMany.mockImplementation(async ({ where }: any) =>
      where?.platform === 'outreach_hooks'
        ? [{
            id: 'aud-hooks-1',
            campaign_id: CAMPAIGN_ID,
            platform: 'outreach_hooks',
            audit_data: {
              suggestions: [
                { angle: 'website_foundation', label: 'Site gap', body: 'We built you a page already.', subject: 'Your listing' },
                { angle: 'custom', label: 'No body' },
              ],
            },
          }]
        : [],
    );
    mockSuggestHooks.mockResolvedValue({ suggestions: [{ angle: 'nap', label: 'DETERMINISTIC', resolved: { body: 'deterministic floor' } }] });

    const { fragments } = await ProspectComposeService.listFragments(PROSPECT_ID, ['hook']);

    expect(fragments).toHaveLength(1); // the no-body suggestion is dropped
    expect(fragments[0].ref).toBe('audit_data:aud-hooks-1#suggestion:0');
    expect(fragments[0].text).toBe('We built you a page already.');
    expect(fragments[0].options).toEqual([{ label: 'Subject', text: 'Your listing' }]);
    expect(mockSuggestHooks).not.toHaveBeenCalled();
  });

  it('hook fragment falls back to HookSuggestionService when no artifact exists', async () => {
    mockSuggestHooks.mockResolvedValue({
      suggestions: [{ angle: 'nap', label: 'FLOOR', resolved: { body: 'deterministic hook' } }],
    });

    const { fragments } = await ProspectComposeService.listFragments(PROSPECT_ID, ['hook']);

    expect(fragments).toHaveLength(1);
    expect(fragments[0].ref).toBe('hook_library:nap');
    expect(fragments[0].text).toBe('deterministic hook');
  });

  it('call_script_stage prefers call_script audit rows per script_kind, falls back per kind', async () => {
    mockAudits.findMany.mockImplementation(async ({ where }: any) =>
      where?.platform === 'call_script'
        ? [{
            id: 'aud-script-1',
            campaign_id: CAMPAIGN_ID,
            platform: 'call_script',
            audit_data: {
              script_kind: 'campaign',
              stages: {
                verify: { line: 'Am I speaking with the owner?' },
                hook: { line: 'We found you in customs records.' },
                bridge: { line: 'I work with shops like yours.' },
                ask: { line: 'Can I send the rundown?' },
                close: { line: 'Thanks for your time.' },
              },
            },
          }]
        : [],
    );
    mockAssembleSeed.mockResolvedValue({
      stages: {
        verify: 'SEED verify',
        report_hook: 'SEED report hook',
        verification: 'SEED verification',
        pain_probe: null,
        transition: null,
        claim_ask: 'SEED claim ask',
        close: 'SEED close',
      },
    });

    const { fragments } = await ProspectComposeService.listFragments(PROSPECT_ID, ['call_script_stage']);

    const artifactStages = fragments.filter((f) => f.ref.startsWith('audit_data:aud-script-1'));
    expect(artifactStages).toHaveLength(5);
    expect(artifactStages.map((f) => f.ref)).toContain('audit_data:aud-script-1#stage:hook');
    expect(mockAssembleCampaign).not.toHaveBeenCalled();

    // Seed side has no artifact → deterministic floor still emits.
    const seedStages = fragments.filter((f) => f.ref.startsWith(`call_script:seed:${SEED_ID}`));
    expect(seedStages).toHaveLength(5); // pain_probe/transition are null → skipped
    expect(seedStages.map((f) => f.ref)).toContain(`call_script:seed:${SEED_ID}#claim_ask`);
  });

  it('announce_draft prefers the announce_draft audit row and never calls the deterministic service', async () => {
    mockAudits.findMany.mockImplementation(async ({ where }: any) =>
      where?.platform === 'announce_draft'
        ? [{
            id: 'aud-ann-1',
            campaign_id: CAMPAIGN_ID,
            platform: 'announce_draft',
            audit_data: {
              subject: 'Analyst subject',
              body: 'Analyst-authored announce body.',
              provenance_refs: ['trade_manifest_only'],
            },
          }]
        : [],
    );

    const { fragments } = await ProspectComposeService.listFragments(PROSPECT_ID, ['announce_draft']);

    expect(fragments).toHaveLength(1);
    expect(fragments[0].ref).toBe('audit_data:aud-ann-1');
    expect(fragments[0].text).toBe('Analyst-authored announce body.');
    expect(fragments[0].title).toBe('Announce email · Analyst subject');
    expect(mockGetAnnounceDraft).not.toHaveBeenCalled();
  });

  it('announce_draft falls back to the deterministic draft when no artifact exists', async () => {
    mockGetAnnounceDraft.mockResolvedValue({ subject: 'Floor subject', body: 'Floor body' });

    const { fragments } = await ProspectComposeService.listFragments(PROSPECT_ID, ['announce_draft']);

    expect(fragments).toHaveLength(1);
    expect(fragments[0].ref).toBe(`seed_announce:${SEED_ID}`);
    expect(fragments[0].text).toBe('Floor body');
  });
});
