import { describe, it, expect, vi, beforeEach } from 'vitest';

// ─── Hoisted mocks ────────────────────────────────────────────────────────

const {
  mockQueue, mockCampaigns, mockSeedLinks, mockOutreachLog, mockOpeners, mockPitches,
  mockHeaders, mockClosers, mockContacts, mockManualScripts, mockAnchors, mockPreviewTokens,
  mockQueryRaw, mockLogContact, mockSendPendingDelivery, mockGetAnnounceDraft, mockGetAudit,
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
  mockQueryRaw: vi.fn(),
  mockLogContact: vi.fn(),
  mockSendPendingDelivery: vi.fn(),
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
    $queryRaw: mockQueryRaw,
  },
}));

vi.mock('../../logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock('../MarketingOutreachService', () => ({
  MarketingOutreachService: {
    getInstance: () => ({ logContact: mockLogContact }),
  },
}));

vi.mock('../RecoveryResolutionService', () => ({
  default: { sendPendingDelivery: mockSendPendingDelivery },
}));

vi.mock('../SeedAnnounceService', () => ({
  default: { getAnnounceEmailDraft: mockGetAnnounceDraft },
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
  mockQueryRaw.mockResolvedValue([]);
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
  it('maps canonical channels to the campaign ledger vocabulary', () => {
    expect(canonicalToCampaignChannel('phone')).toBe('phone');
    expect(canonicalToCampaignChannel('social')).toBe('social');
    expect(canonicalToCampaignChannel('in_person')).toBe('in_person');
    expect(canonicalToCampaignChannel('sms')).toBe('other');
    expect(canonicalToCampaignChannel('mail')).toBe('other');
    expect(canonicalToCampaignChannel('form')).toBe('website');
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

  it('maps the canonical channel to the raw campaign channel', async () => {
    mockCampaigns.findUnique
      .mockResolvedValueOnce({ business_prospect_id: null })
      .mockResolvedValueOnce({ id: CAMPAIGN_ID, stage: 'preview_built' });

    await ProspectComposeService.compose(PROSPECT_ID, composeInput({ channel: 'sms' }) as any);

    expect(mockLogContact).toHaveBeenCalledWith(
      expect.objectContaining({ contactChannel: 'other', outcome: 'left_message' }),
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

// ─── sendDraft (P1) ──────────────────────────────────────────────────────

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
    expect(mockSendPendingDelivery).not.toHaveBeenCalled();
  });

  it('blocks composed email dispatch in P1', async () => {
    mockOutreachLog.findUnique.mockResolvedValue(draftRow({ contact_channel: 'email' }));
    await expect(
      ProspectComposeService.sendDraft(PROSPECT_ID, 'olog-draft'),
    ).rejects.toThrow(/email_dispatch_not_enabled/);
  });

  it('delegates recovery-prefixed rows to sendPendingDelivery', async () => {
    mockOutreachLog.findUnique.mockResolvedValue(
      draftRow({
        contact_channel: 'email',
        notes: 'Recovery cascade Day 1: Primary email — pending operator send',
      }),
    );
    mockSendPendingDelivery.mockResolvedValue({ success: true, attempts: 1, to: 'joe@pizza.test' });

    const result = await ProspectComposeService.sendDraft(PROSPECT_ID, 'olog-draft', { to: 'joe@pizza.test' });

    expect(mockSendPendingDelivery).toHaveBeenCalledWith(
      'olog-draft',
      expect.objectContaining({ campaignId: CAMPAIGN_ID, to: 'joe@pizza.test' }),
      undefined,
    );
    expect(result).toEqual({ success: true, channel: 'email', to: 'joe@pizza.test', attempts: 1, error: undefined });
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

  it('filters by requested kinds', async () => {
    mockGetAudit.mockResolvedValue({ auditId: 'aud-1', auditData: { benefits: ['Faster replies'] } });

    const { fragments } = await ProspectComposeService.listFragments(PROSPECT_ID, ['benefit']);

    expect(fragments.every((f) => f.kind === 'benefit')).toBe(true);
    expect(fragments).toHaveLength(1);
  });
});
