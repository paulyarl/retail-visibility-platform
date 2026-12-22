import { describe, it, expect, vi, beforeEach } from 'vitest';

// ─── Hoisted mocks ────────────────────────────────────────────────────────
// The aggregator is read-only: it reads mkt_prospect_queue (the prospect
// anchor), mkt_campaigns_list (processed + sibling resolution), mkt_outreach_log
// (post-campaign rows), and directory_seed_outreach_touches (pre-campaign
// rows, reached via the DirectoryPresenceSeedService singleton).

const {
  mockQueue, mockCampaigns, mockOutreachLog, mockSeedTouches, mockSeedCampaignLinks,
  mockListOutreachTouches, mockInbound, mockClaimRequests, mockSeeds, mockPresenceEvents,
  mockQrEvents, mockTriageResults, mockPlaybookCatalog,
} = vi.hoisted(() => ({
  mockQueue: { findUnique: vi.fn(), findMany: vi.fn() },
  mockCampaigns: { findUnique: vi.fn(), findMany: vi.fn() },
  mockOutreachLog: { findMany: vi.fn(), groupBy: vi.fn() },
  mockSeedTouches: { groupBy: vi.fn() },
  mockSeedCampaignLinks: { findMany: vi.fn() },
  mockListOutreachTouches: vi.fn(),
  mockInbound: { findMany: vi.fn(), create: vi.fn() },
  mockClaimRequests: { findMany: vi.fn() },
  mockSeeds: { findUnique: vi.fn() },
  mockPresenceEvents: { findMany: vi.fn() },
  mockQrEvents: { findMany: vi.fn() },
  mockTriageResults: { findMany: vi.fn() },
  mockPlaybookCatalog: { findMany: vi.fn() },
}));

vi.mock('../../prisma', () => ({
  prisma: {
    mkt_prospect_queue: mockQueue,
    mkt_campaigns_list: mockCampaigns,
    mkt_outreach_log: mockOutreachLog,
    directory_seed_outreach_touches: mockSeedTouches,
    directory_seed_campaign_links: mockSeedCampaignLinks,
    mkt_inbound_touches: mockInbound,
    directory_claim_requests: mockClaimRequests,
    directory_presence_seeds: mockSeeds,
    directory_presence_events: mockPresenceEvents,
    qr_scan_events: mockQrEvents,
    mkt_campaign_triage_results: mockTriageResults,
    mkt_playbook_catalog: mockPlaybookCatalog,
  },
}));

vi.mock('../../logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock('../DirectoryPresenceSeedService', () => ({
  default: { listOutreachTouches: mockListOutreachTouches },
}));

import ProspectCommunicationService, { normalizeChannel } from '../ProspectCommunicationService';

// ─── Fixtures ─────────────────────────────────────────────────────────────

const QUEUE_ID = 'pque-001';
const CAMPAIGN_ID = 'mcamp-001';
const SIBLING_ID = 'mcamp-002';
const SEED_ID = 'seed-001';

const queueEntry = (overrides: Partial<any> = {}) => ({
  id: QUEUE_ID,
  business_name: 'Joe Pizza',
  title: 'Joe Pizza',
  category: 'restaurant',
  city: 'Austin',
  state: 'TX',
  status: 'campaign_created',
  priority: 'normal',
  assigned_to: 'uid-1',
  seed_id: SEED_ID,
  processed_campaign_id: CAMPAIGN_ID,
  ...overrides,
});

const campaignRow = (id: string, overrides: Partial<any> = {}) => ({
  id,
  title: id === CAMPAIGN_ID ? 'Joe Pizza — Review' : 'Joe Pizza — Recovery',
  business_name: 'Joe Pizza',
  stage: 'preview_built',
  business_prospect_id: 'bp-001',
  scope: 'business',
  ...overrides,
});

const outreachLog = (overrides: Partial<any> = {}) => ({
  id: 'olog-001',
  campaign_id: CAMPAIGN_ID,
  stage_at_time: 'preview_built',
  contact_channel: 'phone',
  contact_date: new Date('2026-09-10T00:00:00Z'),
  outcome: 'reached',
  follow_up_date: null,
  follow_up_completed_at: null,
  notes: 'Owner interested',
  contacted_by: 'uid-1',
  message_snapshot: null,
  message_subject: null,
  delivery_status: 'sent',
  call_details: { call_result: 'connected' },
  anchor_snapshot: null,
  verification_results: null,
  ...overrides,
});

const seedTouch = (overrides: Partial<any> = {}) => ({
  id: 'touch-001',
  seed_id: SEED_ID,
  channel: 'call',
  outcome: 'connected',
  notes: 'Verified NAP',
  operator_id: 'uid-2',
  occurred_at: new Date('2026-09-01T00:00:00Z'),
  recording_url: null,
  recording_duration_seconds: null,
  ...overrides,
});

beforeEach(() => {
  vi.clearAllMocks();
  mockCampaigns.findMany.mockResolvedValue([]);
  mockOutreachLog.findMany.mockResolvedValue([]);
  mockSeedCampaignLinks.findMany.mockResolvedValue([]);
  mockListOutreachTouches.mockResolvedValue([]);
  mockInbound.findMany.mockResolvedValue([]);
  mockInbound.create.mockImplementation(async ({ data }: any) => ({
    id: 'inb-001',
    ...data,
    created_at: new Date('2026-09-12T00:00:00Z'),
    updated_at: new Date('2026-09-12T00:00:00Z'),
  }));
  mockClaimRequests.findMany.mockResolvedValue([]);
  mockSeeds.findUnique.mockResolvedValue({ tenant_id: 'tenant-001' });
  mockPresenceEvents.findMany.mockResolvedValue([]);
  mockQrEvents.findMany.mockResolvedValue([]);
  mockTriageResults.findMany.mockResolvedValue([]);
  mockPlaybookCatalog.findMany.mockResolvedValue([]);
});

const seedCampaignLink = (overrides: Partial<any> = {}) => ({
  seed_id: SEED_ID,
  link_role: 'primary',
  created_at: new Date('2026-09-05T00:00:00Z'),
  mkt_campaigns_list: {
    id: 'mcamp-linked',
    title: 'Joe Pizza — Linked',
    business_name: 'Joe Pizza',
    stage: 'seek',
    business_prospect_id: null,
    scope: 'business',
  },
  ...overrides,
});

// ─── Channel normalization ────────────────────────────────────────────────

describe('normalizeChannel', () => {
  it('maps seed-touch channels onto the ecosystem vocabulary', () => {
    expect(normalizeChannel('call')).toBe('phone');
    expect(normalizeChannel('visit')).toBe('in_person');
  });

  it('passes through channels that are already canonical', () => {
    expect(normalizeChannel('email')).toBe('email');
    expect(normalizeChannel('sms')).toBe('sms');
    expect(normalizeChannel('phone')).toBe('phone');
  });

  it('falls back to other for null/undefined', () => {
    expect(normalizeChannel(null)).toBe('other');
    expect(normalizeChannel(undefined)).toBe('other');
  });
});

// ─── getTimeline ──────────────────────────────────────────────────────────

describe('ProspectCommunicationService.getTimeline', () => {
  it('throws NotFoundError when the prospect does not exist', async () => {
    mockQueue.findUnique.mockResolvedValue(null);
    await expect(ProspectCommunicationService.getTimeline(QUEUE_ID)).rejects.toThrow(/not found/i);
  });

  it('merges seed touches and campaign outreach into one descending timeline', async () => {
    mockQueue.findUnique.mockResolvedValue(queueEntry());
    mockCampaigns.findUnique.mockResolvedValue(campaignRow(CAMPAIGN_ID));
    mockCampaigns.findMany.mockResolvedValue([campaignRow(CAMPAIGN_ID)]);
    mockOutreachLog.findMany.mockResolvedValue([outreachLog()]);
    mockListOutreachTouches.mockResolvedValue([seedTouch()]);

    const timeline = await ProspectCommunicationService.getTimeline(QUEUE_ID);

    expect(timeline.events).toHaveLength(2);
    // Newest first — campaign log (Sep 10) before seed touch (Sep 1).
    expect(timeline.events[0].source).toBe('campaign_outreach');
    expect(timeline.events[1].source).toBe('seed_touch');
    // Seed touch channel 'call' is normalized to 'phone'.
    expect(timeline.events[1].channel).toBe('phone');
    expect(timeline.events[1].raw_channel).toBe('call');
    expect(timeline.events[1].outcome_label).toBe('Connected');
  });

  it('folds sibling campaigns sharing a business_prospect_id into the timeline', async () => {
    mockQueue.findUnique.mockResolvedValue(queueEntry());
    mockCampaigns.findUnique.mockResolvedValue(campaignRow(CAMPAIGN_ID));
    mockCampaigns.findMany.mockResolvedValue([
      campaignRow(CAMPAIGN_ID),
      campaignRow(SIBLING_ID),
    ]);
    mockOutreachLog.findMany.mockResolvedValue([
      outreachLog(),
      outreachLog({ id: 'olog-002', campaign_id: SIBLING_ID, outcome: 'no_answer' }),
    ]);
    mockTriageResults.findMany.mockResolvedValue([
      {
        campaign_id: CAMPAIGN_ID,
        is_operator_accepted: true,
        playbook: { archetype: 'A1', archetype_label: 'A1_REVIEW_GAP' },
        overridden_playbook: null,
      },
      {
        campaign_id: SIBLING_ID,
        is_operator_accepted: true,
        playbook: { archetype: 'A1', archetype_label: 'A1_REVIEW_GAP' },
        overridden_playbook: { archetype: 'A3', archetype_label: 'A3_LISTING_DRIFT' },
      },
    ]);

    const timeline = await ProspectCommunicationService.getTimeline(QUEUE_ID);

    expect(mockOutreachLog.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { campaign_id: { in: expect.arrayContaining([CAMPAIGN_ID, SIBLING_ID]) } },
      }),
    );
    expect(timeline.campaigns).toHaveLength(2);
    expect(timeline.campaigns[0]).toMatchObject({
      id: CAMPAIGN_ID,
      archetype: 'A1',
      archetype_label: 'A1_REVIEW_GAP',
    });
    expect(timeline.campaigns[1]).toMatchObject({
      id: SIBLING_ID,
      archetype: 'A3',
      archetype_label: 'A3_LISTING_DRIFT',
    });
    expect(timeline.summary.by_source.campaign_outreach).toBe(2);
  });

  it('falls back to the declared playbook_code lane when no triage is accepted', async () => {
    mockQueue.findUnique.mockResolvedValue(queueEntry());
    mockCampaigns.findUnique.mockResolvedValue(campaignRow(CAMPAIGN_ID));
    mockCampaigns.findMany.mockResolvedValue([
      campaignRow(CAMPAIGN_ID, { playbook_code: 'PB-01' }),
      campaignRow(SIBLING_ID, { playbook_code: 'PB-07' }),
    ]);
    // Only the primary has an accepted triage — the sibling relies on its
    // declared playbook lane.
    mockTriageResults.findMany.mockResolvedValue([
      {
        campaign_id: CAMPAIGN_ID,
        is_operator_accepted: true,
        playbook: { archetype: 'A1', archetype_label: 'A1_REVIEW_GAP' },
        overridden_playbook: null,
      },
    ]);
    mockPlaybookCatalog.findMany.mockResolvedValue([
      { code: 'PB-07', archetype: 'A7', archetype_label: 'A7_WEBSITE_GAP' },
    ]);

    const timeline = await ProspectCommunicationService.getTimeline(QUEUE_ID);

    expect(mockPlaybookCatalog.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { code: { in: ['PB-07'] } } }),
    );
    expect(timeline.campaigns[0]).toMatchObject({ id: CAMPAIGN_ID, archetype: 'A1' });
    expect(timeline.campaigns[1]).toMatchObject({
      id: SIBLING_ID,
      archetype: 'A7',
      archetype_label: 'A7_WEBSITE_GAP',
    });
  });

  it('computes the summary — last contact, channel breakdown, next open follow-up', async () => {
    mockQueue.findUnique.mockResolvedValue(queueEntry());
    mockCampaigns.findUnique.mockResolvedValue(campaignRow(CAMPAIGN_ID));
    mockCampaigns.findMany.mockResolvedValue([campaignRow(CAMPAIGN_ID)]);
    mockOutreachLog.findMany.mockResolvedValue([
      outreachLog({
        follow_up_date: new Date('2026-09-20T00:00:00Z'),
        follow_up_completed_at: null,
      }),
    ]);
    mockListOutreachTouches.mockResolvedValue([seedTouch()]);

    const timeline = await ProspectCommunicationService.getTimeline(QUEUE_ID);

    expect(timeline.summary.total_events).toBe(2);
    expect(timeline.summary.last_outcome).toBe('Reached');
    expect(timeline.summary.by_channel).toEqual({ phone: 2 });
    expect(timeline.summary.next_follow_up_at).toBe('2026-09-20T00:00:00.000Z');
  });

  it('flags system-generated events (auto follow-ups) and ignores completed follow-ups', async () => {
    mockQueue.findUnique.mockResolvedValue(queueEntry());
    mockCampaigns.findUnique.mockResolvedValue(campaignRow(CAMPAIGN_ID));
    mockCampaigns.findMany.mockResolvedValue([campaignRow(CAMPAIGN_ID)]);
    mockOutreachLog.findMany.mockResolvedValue([
      outreachLog({
        outcome: 'auto_follow_up_scheduled',
        follow_up_date: new Date('2026-09-05T00:00:00Z'),
        follow_up_completed_at: new Date('2026-09-06T00:00:00Z'),
      }),
    ]);

    const timeline = await ProspectCommunicationService.getTimeline(QUEUE_ID);

    expect(timeline.events[0].system_generated).toBe(true);
    // Completed follow-up does not surface as the next open one.
    expect(timeline.summary.next_follow_up_at).toBeNull();
  });

  it('returns a seed-only timeline for a prospect with no campaign yet', async () => {
    mockQueue.findUnique.mockResolvedValue(queueEntry({ status: 'queued', processed_campaign_id: null }));
    mockListOutreachTouches.mockResolvedValue([seedTouch()]);

    const timeline = await ProspectCommunicationService.getTimeline(QUEUE_ID);

    expect(mockCampaigns.findUnique).not.toHaveBeenCalled();
    expect(mockOutreachLog.findMany).not.toHaveBeenCalled();
    expect(timeline.events).toHaveLength(1);
    expect(timeline.campaigns).toEqual([]);
  });

  it('folds a seed-linked business campaign into a still-queued prospect timeline', async () => {
    mockQueue.findUnique.mockResolvedValue(queueEntry({ status: 'queued', processed_campaign_id: null }));
    mockSeedCampaignLinks.findMany.mockResolvedValue([
      seedCampaignLink({
        link_role: 'sibling',
        mkt_campaigns_list: {
          id: 'mcamp-scan',
          title: 'Discovery scan',
          business_name: null,
          stage: 'seek',
          business_prospect_id: null,
          scope: 'intelligence',
        },
      }),
      seedCampaignLink(),
    ]);
    mockCampaigns.findMany.mockResolvedValue([
      {
        id: 'mcamp-linked',
        title: 'Joe Pizza — Linked',
        business_name: 'Joe Pizza',
        stage: 'seek',
        whatsapp_number: null,
      },
    ]);
    mockOutreachLog.findMany.mockResolvedValue([
      outreachLog({ campaign_id: 'mcamp-linked' }),
    ]);

    const timeline = await ProspectCommunicationService.getTimeline(QUEUE_ID);

    expect(mockCampaigns.findUnique).not.toHaveBeenCalled();
    expect(timeline.prospect.campaign_id).toBe('mcamp-linked');
    expect(timeline.prospect.campaign_title).toBe('Joe Pizza — Linked');
    expect(timeline.prospect.campaign_stage).toBe('seek');
    expect(timeline.campaigns.map((c) => c.id)).toEqual(['mcamp-linked']);
    expect(timeline.events.some((e) => e.source === 'campaign_outreach')).toBe(true);
  });

  it('surfaces the raw queue snapshot + verification for the resolve modal', async () => {
    mockQueue.findUnique.mockResolvedValue(queueEntry({
      business_snapshot: { verified_nap: { name: 'Joe Pizza', phone: '512-555-0100' } },
      verification: { requested_at: '2026-09-02T00:00:00.000Z' },
    }));

    const timeline = await ProspectCommunicationService.getTimeline(QUEUE_ID);

    expect(timeline.prospect.business_snapshot).toEqual({
      verified_nap: { name: 'Joe Pizza', phone: '512-555-0100' },
    });
    expect(timeline.prospect.verification).toEqual({ requested_at: '2026-09-02T00:00:00.000Z' });
  });

  // Migration 295 — pre-campaign call recordings live on the seed touch.
  it('surfaces a seed-touch recording url + duration on the timeline event', async () => {
    mockQueue.findUnique.mockResolvedValue(queueEntry({ status: 'queued', processed_campaign_id: null }));
    mockListOutreachTouches.mockResolvedValue([
      seedTouch({
        recording_url: 'https://recordings.example.com/touch-001.mp3',
        recording_duration_seconds: 143,
      }),
    ]);

    const timeline = await ProspectCommunicationService.getTimeline(QUEUE_ID);

    expect(timeline.events[0].recording_url).toBe('https://recordings.example.com/touch-001.mp3');
    expect(timeline.events[0].recording_duration_seconds).toBe(143);
  });

  it('leaves recording fields null when no recording is attached', async () => {
    mockQueue.findUnique.mockResolvedValue(queueEntry({ status: 'queued', processed_campaign_id: null }));
    mockListOutreachTouches.mockResolvedValue([seedTouch()]);

    const timeline = await ProspectCommunicationService.getTimeline(QUEUE_ID);

    expect(timeline.events[0].recording_url).toBeNull();
    expect(timeline.events[0].recording_duration_seconds).toBeNull();
  });

  // Prospect Communications Hub §4.6 — drafts + composition provenance.
  it('flags pending/failed/retrying rows as drafts and excludes them from summary counts', async () => {
    mockQueue.findUnique.mockResolvedValue(queueEntry());
    mockCampaigns.findUnique.mockResolvedValue({ business_prospect_id: 'bp-001' });
    mockCampaigns.findMany.mockResolvedValue([campaignRow(CAMPAIGN_ID), campaignRow(SIBLING_ID)]);
    mockOutreachLog.findMany.mockResolvedValue([
      outreachLog({ id: 'sent-1', delivery_status: 'sent' }),
      outreachLog({
        id: 'draft-1',
        delivery_status: 'pending',
        outcome: 'left_message',
        message_snapshot: 'Hello',
        composition_refs: [{ kind: 'opener', ref: 'mkt_outreach_openers_list:o1' }],
      }),
      outreachLog({ id: 'failed-1', delivery_status: 'failed' }),
    ]);

    const timeline = await ProspectCommunicationService.getTimeline(QUEUE_ID);

    expect(timeline.summary.total_events).toBe(1);
    expect(timeline.drafts.map((d) => d.id).sort()).toEqual(['draft-1', 'failed-1']);
    const draft = timeline.events.find((e) => e.id === 'draft-1')!;
    expect(draft.draft).toBe(true);
    expect(draft.composition_refs).toEqual([{ kind: 'opener', ref: 'mkt_outreach_openers_list:o1' }]);
  });

  it('surfaces metadata.composition_refs on seed touch events', async () => {
    mockQueue.findUnique.mockResolvedValue(queueEntry({ status: 'queued', processed_campaign_id: null }));
    mockListOutreachTouches.mockResolvedValue([
      seedTouch({ metadata: { composition_refs: [{ kind: 'link', ref: 'link:claim' }] } }),
    ]);

    const timeline = await ProspectCommunicationService.getTimeline(QUEUE_ID);

    expect(timeline.events[0].composition_refs).toEqual([{ kind: 'link', ref: 'link:claim' }]);
    expect(timeline.events[0].draft).toBe(false);
  });
});

// ─── listProspects ────────────────────────────────────────────────────────

describe('ProspectCommunicationService.listProspects', () => {
  it('rolls up contact counts and last-contact across seed touches and outreach logs', async () => {
    mockQueue.findMany.mockResolvedValue([
      {
        ...queueEntry(),
        mkt_campaigns_list_mkt_prospect_queue_processed_campaign_idTomkt_campaigns_list: {
          id: CAMPAIGN_ID,
          title: 'Joe Pizza — Review',
          business_name: 'Joe Pizza',
          stage: 'preview_built',
          business_prospect_id: 'bp-001',
        },
      },
    ]);
    mockSeedTouches.groupBy.mockResolvedValue([
      { seed_id: SEED_ID, _count: { _all: 1 }, _max: { occurred_at: new Date('2026-09-01T00:00:00Z') } },
    ]);
    mockOutreachLog.groupBy.mockResolvedValue([
      { campaign_id: CAMPAIGN_ID, _count: { _all: 3 }, _max: { contact_date: new Date('2026-09-10T00:00:00Z') } },
    ]);

    const [prospect] = await ProspectCommunicationService.listProspects({});

    expect(prospect.contact_count).toBe(4);
    expect(prospect.last_contact_at).toBe('2026-09-10T00:00:00.000Z');
    expect(prospect.campaign_id).toBe(CAMPAIGN_ID);
    expect(prospect.business_prospect_id).toBe('bp-001');
  });

  it('returns an empty list without running roll-up queries when there are no entries', async () => {
    mockQueue.findMany.mockResolvedValue([]);
    const result = await ProspectCommunicationService.listProspects({});
    expect(result).toEqual([]);
    expect(mockSeedTouches.groupBy).not.toHaveBeenCalled();
    expect(mockOutreachLog.groupBy).not.toHaveBeenCalled();
  });

  it('filters by seed_id (deep-link from the seed page)', async () => {
    mockQueue.findMany.mockResolvedValue([]);

    await ProspectCommunicationService.listProspects({ seedId: SEED_ID });

    expect(mockQueue.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ seed_id: SEED_ID }) }),
    );
  });

  it('resolves campaign_id to the queue anchor via processed campaign / seed link / siblings', async () => {
    mockQueue.findMany.mockResolvedValue([]);
    mockCampaigns.findUnique.mockResolvedValue({ business_prospect_id: 'bp-001' });
    mockCampaigns.findMany.mockResolvedValue([{ id: CAMPAIGN_ID }, { id: SIBLING_ID }]);
    mockSeedCampaignLinks.findMany.mockResolvedValue([{ seed_id: SEED_ID }]);

    await ProspectCommunicationService.listProspects({ campaignId: CAMPAIGN_ID });

    const arg = mockQueue.findMany.mock.calls[0][0];
    expect(arg.where.AND).toEqual(
      expect.arrayContaining([
        {
          OR: [
            { processed_campaign_id: { in: expect.arrayContaining([CAMPAIGN_ID, SIBLING_ID]) } },
            { seed_id: { in: [SEED_ID] } },
          ],
        },
      ]),
    );
  });

  it('decorates prospects with their proving-ground badge', async () => {
    mockQueue.findMany.mockResolvedValue([{ ...queueEntry(), proving_ground_id: 'pg-1' }]);
    mockCampaigns.findMany.mockResolvedValue([
      {
        id: 'pg-1',
        title: 'Milwaukee Grocers',
        category: 'grocery',
        city: 'Milwaukee',
        campaign_category: 'proving_ground',
        parent_campaign_id: null,
      },
    ]);

    const [prospect] = await ProspectCommunicationService.listProspects({});

    expect(prospect.proving_ground_id).toBe('pg-1');
    expect(prospect.proving_ground).toEqual({
      id: 'pg-1',
      title: 'Milwaukee Grocers',
      category: 'grocery',
      city: 'Milwaukee',
    });
  });

  it('leaves proving_ground null for an ungrouped prospect', async () => {
    mockQueue.findMany.mockResolvedValue([queueEntry()]);

    const [prospect] = await ProspectCommunicationService.listProspects({});

    expect(prospect.proving_ground_id).toBeNull();
    expect(prospect.proving_ground).toBeNull();
  });

  it('hides queue rows whose linked seed is suppressed', async () => {
    mockQueue.findMany.mockResolvedValue([]);

    await ProspectCommunicationService.listProspects({});

    expect(mockQueue.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          AND: expect.arrayContaining([
            {
              OR: [
                { seed_id: null },
                { directory_presence_seeds: { is: { status: { not: 'suppressed' } } } },
              ],
            },
          ]),
        }),
      }),
    );
  });

  it('treats a seed-linked business campaign as the prospect campaign', async () => {
    mockQueue.findMany.mockResolvedValue([
      {
        ...queueEntry({ status: 'queued', processed_campaign_id: null }),
        mkt_campaigns_list_mkt_prospect_queue_processed_campaign_idTomkt_campaigns_list: null,
      },
    ]);
    mockSeedCampaignLinks.findMany.mockResolvedValue([
      seedCampaignLink({
        link_role: 'sibling',
        mkt_campaigns_list: {
          id: 'mcamp-scan',
          title: 'Discovery scan',
          business_name: null,
          stage: 'seek',
          business_prospect_id: null,
          scope: 'intelligence',
        },
      }),
      seedCampaignLink(),
    ]);
    mockSeedTouches.groupBy.mockResolvedValue([]);
    mockOutreachLog.groupBy.mockResolvedValue([
      {
        campaign_id: 'mcamp-linked',
        _count: { _all: 2 },
        _max: { contact_date: new Date('2026-09-10T00:00:00Z') },
      },
    ]);

    const [prospect] = await ProspectCommunicationService.listProspects({});

    expect(prospect.campaign_id).toBe('mcamp-linked');
    expect(prospect.campaign_title).toBe('Joe Pizza — Linked');
    expect(prospect.campaign_stage).toBe('seek');
    expect(prospect.contact_count).toBe(2);
    expect(mockOutreachLog.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ campaign_id: { in: ['mcamp-linked'] } }),
      }),
    );
  });
});

// ─── Inbound touches + include flags ──────────────────────────────────────

const inboundRow = (overrides: Partial<any> = {}) => ({
  id: 'inb-001',
  prospect_id: QUEUE_ID,
  seed_id: SEED_ID,
  campaign_id: CAMPAIGN_ID,
  channel: 'email',
  outcome: 'interested',
  contact_name: 'Owner',
  contact_email: 'owner@joepizza.com',
  contact_phone: null,
  message: 'Please send details',
  occurred_at: new Date('2026-09-12T15:00:00Z'),
  logged_by: 'uid-1',
  created_at: new Date('2026-09-12T15:05:00Z'),
  ...overrides,
});

describe('ProspectCommunicationService — inbound + include', () => {
  it('always includes inbound touches with direction=inbound', async () => {
    mockQueue.findUnique.mockResolvedValue(queueEntry({ processed_campaign_id: null, status: 'queued' }));
    mockInbound.findMany.mockResolvedValue([inboundRow()]);

    const timeline = await ProspectCommunicationService.getTimeline(QUEUE_ID);

    expect(timeline.events).toHaveLength(1);
    const ev = timeline.events[0];
    expect(ev.source).toBe('inbound_touch');
    expect(ev.direction).toBe('inbound');
    expect(ev.channel).toBe('email');
    expect(ev.outcome_label).toBe('Interested');
    expect(ev.notes).toBe('Please send details');
    expect(timeline.summary.total_events).toBe(1);
    expect(timeline.summary.by_source.inbound_touch).toBe(1);
  });

  it('appends claim lifecycle events only when include=claims', async () => {
    mockQueue.findUnique.mockResolvedValue(queueEntry({ processed_campaign_id: null, status: 'queued' }));
    mockClaimRequests.findMany.mockResolvedValue([
      {
        id: 'dcr-001',
        seed_id: SEED_ID,
        status: 'approved',
        submitted_at: new Date('2026-09-13T10:00:00Z'),
        reviewed_at: new Date('2026-09-13T12:00:00Z'),
        rejection_reason: null,
        reviewed_by: 'admin-1',
      },
    ]);

    const without = await ProspectCommunicationService.getTimeline(QUEUE_ID);
    expect(without.events).toHaveLength(0);
    expect(mockClaimRequests.findMany).not.toHaveBeenCalled();

    const timeline = await ProspectCommunicationService.getTimeline(QUEUE_ID, undefined, {
      include: ['claims'],
    });
    expect(timeline.events.map((e) => e.outcome)).toEqual(['claim_approved', 'claim_submitted']);
    expect(timeline.events.every((e) => e.direction === 'system')).toBe(true);
    // System events are not counted as contacts.
    expect(timeline.summary.total_events).toBe(0);
  });

  it('appends analytics events when include=engagement', async () => {
    mockQueue.findUnique.mockResolvedValue(queueEntry({ processed_campaign_id: null, status: 'queued' }));
    mockPresenceEvents.findMany.mockResolvedValue([
      { id: 'dpe-1', event_type: 'listing_viewed', created_at: new Date('2026-09-14T10:00:00Z') },
    ]);
    mockQrEvents.findMany.mockResolvedValue([
      { id: 'qrs-1', created_at: new Date('2026-09-14T11:00:00Z') },
    ]);

    const timeline = await ProspectCommunicationService.getTimeline(QUEUE_ID, undefined, {
      include: ['engagement'],
    });

    expect(timeline.events.map((e) => e.source)).toEqual(['analytics', 'analytics']);
    expect(timeline.events.map((e) => e.outcome)).toEqual(['qr_scan', 'listing_viewed']);
    expect(timeline.events.every((e) => e.direction === 'system')).toBe(true);
  });
});

describe('ProspectCommunicationService.logInboundTouch', () => {
  it('creates an inbound touch with derived seed/campaign and logged_by', async () => {
    mockQueue.findUnique.mockResolvedValue({
      id: QUEUE_ID,
      seed_id: SEED_ID,
      processed_campaign_id: CAMPAIGN_ID,
    });

    const created = await ProspectCommunicationService.logInboundTouch(
      QUEUE_ID,
      { channel: 'phone', outcome: 'callback_requested', message: 'Call me back' },
      { region: 'us-east-1', userId: 'uid-9' },
    );

    expect(mockInbound.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          prospect_id: QUEUE_ID,
          seed_id: SEED_ID,
          campaign_id: CAMPAIGN_ID,
          channel: 'phone',
          outcome: 'callback_requested',
          logged_by: 'uid-9',
        }),
      }),
    );
    expect(created.id).toBe('inb-001');
  });

  it('rejects an invalid channel or outcome', async () => {
    mockQueue.findUnique.mockResolvedValue({ id: QUEUE_ID, seed_id: SEED_ID, processed_campaign_id: null });
    await expect(
      ProspectCommunicationService.logInboundTouch(QUEUE_ID, { channel: 'pigeon' as any, outcome: 'other' }),
    ).rejects.toThrow(/Invalid inbound channel/i);
    await expect(
      ProspectCommunicationService.logInboundTouch(QUEUE_ID, { channel: 'email', outcome: 'nope' as any }),
    ).rejects.toThrow(/Invalid inbound outcome/i);
    expect(mockInbound.create).not.toHaveBeenCalled();
  });

  it('throws NotFoundError for an unknown prospect', async () => {
    mockQueue.findUnique.mockResolvedValue(null);
    await expect(
      ProspectCommunicationService.logInboundTouch('missing', { channel: 'email', outcome: 'other' }),
    ).rejects.toThrow(/not found/i);
  });
});
