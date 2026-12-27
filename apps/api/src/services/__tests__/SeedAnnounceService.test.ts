/**
 * SeedAnnounceService tests — Four-Act cascade announce markers + queue.
 *
 * The queue must read explicit `announce_delivered` markers, not
 * `outreach_state` (owner_contacted also covers voicemail/no-answer).
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';

const {
  mockQueryRaw,
  mockAddTouch,
  mockSetState,
  mockResolveClaimUrlForSeed,
  mockLoadBranding,
} = vi.hoisted(() => ({
  mockQueryRaw: vi.fn(),
  mockAddTouch: vi.fn(),
  mockSetState: vi.fn(),
  mockResolveClaimUrlForSeed: vi.fn(),
  mockLoadBranding: vi.fn(),
}));

vi.mock('../../prisma', () => ({
  prisma: {
    $queryRaw: mockQueryRaw,
  },
}));

vi.mock('../DirectoryPresenceSeedService.js', () => ({
  default: {
    addOutreachTouch: mockAddTouch,
    setOutreachState: mockSetState,
  },
}));

vi.mock('../outreach-openers/outreach-link-vars', () => ({
  resolveClaimUrlForSeed: mockResolveClaimUrlForSeed,
}));

vi.mock('../PlatformBrandingService', () => ({
  loadAnnounceBranding: mockLoadBranding,
}));

vi.mock('../../config/unifiedConfig', () => ({
  unifiedConfig: {
    frontendUrl: 'https://example.com',
    webUrl: 'https://example.com',
  },
}));

vi.mock('../../audit', () => ({
  audit: vi.fn(),
}));

import announceService from '../SeedAnnounceService';

const seedRow = {
  id: 'seed-001',
  tenant_id: 'tenant-001',
  status: 'published',
  owner_phone: '317-555-0100',
  owner_email: 'owner@example.com',
  published_at: new Date('2026-10-01T00:00:00Z'),
  business_name: 'Maria’s Market',
  listing_phone: '317-555-0100',
  listing_email: null,
  slug: 'marias-market',
  category: 'grocery',
  city: 'Indianapolis',
  state: 'IN',
};

function branding(overrides: Record<string, any> = {}) {
  return {
    platformName: 'VisibleShelf',
    contactEmail: 'hello@visibleshelf.store',
    contactPhone: '(913) 703-6157',
    contactAddress: '913 Main St',
    contactWebsite: 'https://visibleshelf.store',
    socials: [{ platform: 'instagram', handle: '@visibleshelf' }],
    snapshotDate: '2026-10-19',
    source: 'platform_settings' as const,
    missingRequired: [] as string[],
    missingSocial: false,
    ...overrides,
  };
}

function sqlText(sql: any): string {
  return Array.isArray(sql) ? sql.join('?') : String(sql);
}

function queryResult(sql: any): any[] {
  const s = sqlText(sql);
  if (s.includes('JOIN LATERAL')) return [{
    seed_id: 'seed-001',
    tenant_id: 'tenant-001',
    status: 'published',
    category: 'grocery',
    city: 'Indianapolis',
    state: 'IN',
    published_at: new Date(Date.now() - 5 * 86_400_000),
    owner_phone: '317-555-0100',
    owner_email: null,
    business_name: 'Maria’s Market',
    listing_phone: '317-555-0100',
    listing_email: null,
    announce_scheduled_at: new Date(),
    channel: 'call',
    claim_url: 'https://example.com/place/claim/TOKEN',
    place_url: 'https://example.com/place/marias-market',
  }];
  if (s.includes('WHERE dps.id =')) return [seedRow];
  if (s.includes("outcome IN ('announce_scheduled', 'announce_delivered')")) return [];
  if (s.includes("outcome = 'announce_delivered'")) return [];
  if (s.includes('SELECT outreach_state')) return [{ outreach_state: 'outreach_scheduled' }];
  return [];
}

describe('SeedAnnounceService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockQueryRaw.mockImplementation((sql: any) => Promise.resolve(queryResult(sql)));
    mockAddTouch.mockResolvedValue({ id: 'touch-001' });
    mockSetState.mockResolvedValue(undefined);
    mockResolveClaimUrlForSeed.mockResolvedValue('https://example.com/place/claim/TOKEN');
    mockLoadBranding.mockResolvedValue(branding());
  });

  describe('scheduleForSeed', () => {
    it('writes announce_scheduled and sets outreach_scheduled', async () => {
      const result = await announceService.scheduleForSeed('seed-001');

      expect(result.scheduled).toBe(true);
      expect(result.channel).toBe('call');
      expect(mockAddTouch).toHaveBeenCalledWith(
        'seed-001',
        expect.objectContaining({
          channel: 'call',
          outcome: 'announce_scheduled',
        }),
        expect.anything(),
      );
      expect(mockSetState).toHaveBeenCalledWith(
        'seed-001',
        'outreach_scheduled',
        expect.anything(),
      );
      const metadata = mockAddTouch.mock.calls[0][1].metadata;
      expect(metadata.claim_url).toBe('https://example.com/place/claim/TOKEN');
      expect(metadata.identification.contact_phone).toBe('(913) 703-6157');
      expect(metadata.identification_snapshot_date).toBe('2026-10-19');
    });

    it('is idempotent when a marker already exists', async () => {
      mockQueryRaw.mockImplementation((sql: any) => {
        const s = sqlText(sql);
        if (s.includes('WHERE dps.id =')) return Promise.resolve([seedRow]);
        if (s.includes("outcome IN ('announce_scheduled', 'announce_delivered')")) {
          return Promise.resolve([{ outcome: 'announce_scheduled' }]);
        }
        return Promise.resolve([]);
      });

      const result = await announceService.scheduleForSeed('seed-001');
      expect(result).toEqual({ scheduled: false, reason: 'already_scheduled' });
      expect(mockAddTouch).not.toHaveBeenCalled();
    });

    it('blocks when required identification is missing', async () => {
      mockLoadBranding.mockResolvedValue(
        branding({ missingRequired: ['contact_phone'] }),
      );

      const result = await announceService.scheduleForSeed('seed-001');
      expect(result.scheduled).toBe(false);
      expect(result.reason).toBe('branding_incomplete');
      expect(result.missingRequired).toEqual(['contact_phone']);
      expect(mockAddTouch).not.toHaveBeenCalled();
    });

    it('does not schedule a draft seed', async () => {
      mockQueryRaw.mockImplementation((sql: any) => {
        const s = sqlText(sql);
        if (s.includes('WHERE dps.id =')) {
          return Promise.resolve([{ ...seedRow, status: 'draft' }]);
        }
        return Promise.resolve([]);
      });

      const result = await announceService.scheduleForSeed('seed-001');
      expect(result).toEqual({ scheduled: false, reason: 'seed_not_public' });
    });
  });

  describe('markDelivered', () => {
    it('writes announce_delivered and sets owner_contacted', async () => {
      const result = await announceService.markDelivered('seed-001', {
        channel: 'call',
        verificationResults: [{ type: 'pain_confirmed' }],
      });

      expect(result).toEqual({ delivered: true, channel: 'call' });
      expect(mockAddTouch).toHaveBeenCalledWith(
        'seed-001',
        expect.objectContaining({
          channel: 'call',
          outcome: 'announce_delivered',
        }),
        expect.anything(),
      );
      const metadata = mockAddTouch.mock.calls[0][1].metadata;
      expect(metadata.verification_results).toEqual([{ type: 'pain_confirmed' }]);
      expect(mockSetState).toHaveBeenCalledWith(
        'seed-001',
        'owner_contacted',
        expect.anything(),
      );
    });

    it('is idempotent', async () => {
      mockQueryRaw.mockImplementation((sql: any) => {
        const s = sqlText(sql);
        if (s.includes('WHERE dps.id =')) return Promise.resolve([seedRow]);
        if (s.includes("outcome = 'announce_delivered'")) return Promise.resolve([{ '?column?': 1 }]);
        return Promise.resolve([]);
      });

      const result = await announceService.markDelivered('seed-001');
      expect(result).toEqual({ delivered: false, reason: 'already_delivered' });
      expect(mockAddTouch).not.toHaveBeenCalled();
    });

    it('does not regress freshness_verified', async () => {
      mockQueryRaw.mockImplementation((sql: any) => {
        const s = sqlText(sql);
        if (s.includes('WHERE dps.id =')) return Promise.resolve([seedRow]);
        if (s.includes('SELECT outreach_state')) {
          return Promise.resolve([{ outreach_state: 'freshness_verified' }]);
        }
        return Promise.resolve([]);
      });

      const result = await announceService.markDelivered('seed-001');
      expect(result.delivered).toBe(true);
      expect(mockSetState).not.toHaveBeenCalled();
    });
  });

  describe('listQueue', () => {
    it('maps the queue row and computes age', async () => {
      const result = await announceService.listQueue();
      expect(result.rows).toHaveLength(1);
      expect(result.total).toBe(1);
      expect(result.rows[0].seedId).toBe('seed-001');
      expect(result.rows[0].channel).toBe('call');
      expect(result.rows[0].claimUrl).toBe('https://example.com/place/claim/TOKEN');
      expect(result.rows[0].ageDays).toBeGreaterThanOrEqual(4);
    });

    it('uses LEFT JOIN so published seeds without a scheduled marker are included', async () => {
      await announceService.listQueue();
      const sqls = mockQueryRaw.mock.calls.map((call) =>
        Array.isArray(call[0]) ? call[0].join('?') : String(call[0]),
      );
      expect(sqls.some((s) => s.includes('LEFT JOIN LATERAL'))).toBe(true);
    });

    it('applies server-side category/city/state filters and returns facets', async () => {
      const result = await announceService.listQueue({
        category: 'grocery',
        city: 'Indianapolis',
        usState: 'IN',
      });
      const mainSql = mockQueryRaw.mock.calls[0][0];
      const text = Array.isArray(mainSql) ? mainSql.join('?') : String(mainSql);
      expect(text).toContain('dps.category =');
      expect(text).toContain('dps.city =');
      expect(text).toContain('dps.state =');
      const values = mockQueryRaw.mock.calls[0].slice(1);
      expect(values).toContain('grocery');
      expect(values).toContain('Indianapolis');
      expect(values).toContain('IN');
      expect(result).toHaveProperty('categories');
      expect(result).toHaveProperty('markets');
    });
  });

  describe('isAnnounced', () => {
    it('returns false without a delivered marker', async () => {
      await expect(announceService.isAnnounced('seed-001')).resolves.toBe(false);
    });

    it('returns true with a delivered marker', async () => {
      mockQueryRaw.mockImplementation((sql: any) => {
        const s = sqlText(sql);
        if (s.includes("outcome = 'announce_delivered'")) return Promise.resolve([{ '?column?': 1 }]);
        return Promise.resolve([]);
      });
      await expect(announceService.isAnnounced('seed-001')).resolves.toBe(true);
    });
  });

  describe('getAnnounceEmailDraft', () => {
    // Mirrors the Hana Market case: the email lives only on the linked
    // campaign record (Business Contact card) — seed, listing, and queue
    // snapshot all carry none.
    const draftRow = {
      id: 'seed-001',
      tenant_id: 'tenant-001',
      status: 'published',
      category: 'grocery',
      city: 'Indianapolis',
      state: 'IN',
      owner_phone: null,
      owner_email: null,
      business_name: 'Hana Market',
      slug: 'hana-market-2',
      listing_phone: '(317) 381-0244',
      listing_email: null,
      listing_website: 'https://halalsupermarketindy.com/',
      listing_whatsapp: '(317) 654-9872',
      announce_delivered_at: null,
      business_snapshot: null,
      campaign_email: 'info@halalindy.com',
      campaign_phone: '(317) 381-0244',
      campaign_whatsapp: null,
      campaign_website: 'https://halalsupermarketindy.com/',
    };

    // The draft query is the only one that selects business_snapshot.
    function draftMock(row: any) {
      return (sql: any) =>
        Promise.resolve(sqlText(sql).includes('business_snapshot') ? [row] : []);
    }

    it('falls back to the linked campaign email when seed/listing/snapshot carry none', async () => {
      mockQueryRaw.mockImplementation(draftMock(draftRow));

      const draft = await announceService.getAnnounceEmailDraft('seed-001');

      expect(draft?.to).toBe('info@halalindy.com');
      expect(draft?.contacts.email).toBe('info@halalindy.com');
      expect(draft?.contacts.phone).toBe('(317) 381-0244');
      expect(draft?.contacts.whatsapp).toBe('(317) 654-9872');
      expect(draft?.contacts.website).toBe('https://halalsupermarketindy.com/');
    });

    it('still prefers owner_email over the linked campaign email', async () => {
      mockQueryRaw.mockImplementation(
        draftMock({ ...draftRow, owner_email: 'owner@hana.com' }),
      );

      const draft = await announceService.getAnnounceEmailDraft('seed-001');

      expect(draft?.to).toBe('owner@hana.com');
    });

    it('prefers the queue snapshot email over the campaign email', async () => {
      mockQueryRaw.mockImplementation(
        draftMock({
          ...draftRow,
          business_snapshot: { verified_nap: { email: 'nap@hana.com' } },
        }),
      );

      const draft = await announceService.getAnnounceEmailDraft('seed-001');

      expect(draft?.to).toBe('nap@hana.com');
    });

    // PROSPECT_ORIGIN_ARTIFACT_SURFACES_SPEC — a validated announce_draft
    // audit on a linked campaign supersedes the deterministic announce copy;
    // links/token stay service-owned and the follow-up pass keeps its own
    // nudge framing.
    it('prefers the linked campaign\'s announce_draft artifact on the announce pass', async () => {
      mockQueryRaw.mockImplementation((sql: any) => {
        const s = sqlText(sql);
        if (s.includes("platform = 'announce_draft'")) {
          return Promise.resolve([{
            audit_data: {
              subject: 'A note from VisibleShelf',
              body: 'Analyst-written announce copy.',
              provenance_refs: [],
            },
          }]);
        }
        if (s.includes('SELECT campaign_id FROM directory_seed_campaign_links')) {
          return Promise.resolve([{ campaign_id: 'camp-001' }]);
        }
        if (s.includes('business_snapshot')) return Promise.resolve([draftRow]);
        return Promise.resolve([]);
      });

      const draft = await announceService.getAnnounceEmailDraft('seed-001');

      expect(draft?.subject).toBe('A note from VisibleShelf');
      expect(draft?.body).toBe('Analyst-written announce copy.');
      expect(draft?.analystCopy).toBe(true);
      // Links stay service-owned — the artifact supplies copy only.
      expect(draft?.claimUrl).toBe('https://example.com/place/claim/TOKEN');
    });

    // Chain context — a seed in a confirmed location group exposes siblings
    // (their listing/claim links) and the group's shared owner email as a
    // recipient fallback between the snapshot and the campaign record.
    const chainRows = [
      {
        group_id: 'dcg-1',
        group_name: 'Kloudz Smoke',
        member_seed_id: 'seed-001',
        member_status: 'published',
        claimed_at: null,
        owner_email: null,
        business_name: 'Kloudz Smoke Shop (Smoky Supplies)',
        slug: 'kloudz-east-lansing',
        city: 'East Lansing',
        state: 'MI',
      },
      {
        group_id: 'dcg-1',
        group_name: 'Kloudz Smoke',
        member_seed_id: 'seed-002',
        member_status: 'invited',
        claimed_at: null,
        owner_email: 'owner@blazecore.com',
        business_name: 'Kloudz Smoke Shop',
        slug: 'kloudz-livonia',
        city: 'Livonia',
        state: 'MI',
      },
    ];

    function chainDraftMock(row: any, members: any[] = chainRows) {
      return (sql: any) => {
        const s = sqlText(sql);
        if (s.includes('directory_chain_group_members')) return Promise.resolve(members);
        return Promise.resolve(s.includes('business_snapshot') ? [row] : []);
      };
    }

    it('resolves the chain group — siblings, shared owner email, live claim links', async () => {
      mockResolveClaimUrlForSeed.mockImplementation((seedId: string) =>
        Promise.resolve(
          seedId === 'seed-002'
            ? 'https://example.com/c/SIBLING'
            : 'https://example.com/place/claim/TOKEN',
        ),
      );
      mockQueryRaw.mockImplementation(chainDraftMock(draftRow));

      const draft = await announceService.getAnnounceEmailDraft('seed-001');

      expect(draft?.chain).not.toBeNull();
      expect(draft?.chain?.groupName).toBe('Kloudz Smoke');
      expect(draft?.chain?.memberCount).toBe(2);
      expect(draft?.chain?.sharedEmail).toBe('owner@blazecore.com');
      const sibling = draft?.chain?.members.find((m) => m.seedId === 'seed-002');
      expect(sibling?.placeUrl).toBe('https://example.com/place/kloudz-livonia');
      expect(sibling?.claimUrl).toBe('https://example.com/c/SIBLING');
      // The announce body names the sibling storefront.
      expect(draft?.body).toContain('Kloudz Smoke Shop (Livonia, MI)');
      // Fragments carry the sibling listing + claim links.
      expect(draft?.fragments.some((f) => f.key === 'chain_locations')).toBe(true);
      expect(
        draft?.fragments.some((f) => f.key === 'chain_claim_seed-002' && f.text.includes('https://example.com/c/SIBLING')),
      ).toBe(true);
    });

    it('falls back to the chain shared owner email ahead of the campaign email', async () => {
      mockQueryRaw.mockImplementation(chainDraftMock(draftRow));

      const draft = await announceService.getAnnounceEmailDraft('seed-001');

      expect(draft?.to).toBe('owner@blazecore.com');
      expect(draft?.contacts.email).toBe('owner@blazecore.com');
    });

    it('keeps the seed\'s own owner_email ahead of the chain email', async () => {
      mockQueryRaw.mockImplementation(
        chainDraftMock({ ...draftRow, owner_email: 'owner@hana.com' }),
      );

      const draft = await announceService.getAnnounceEmailDraft('seed-001');

      expect(draft?.to).toBe('owner@hana.com');
    });

    it('treats two distinct member emails as ambiguous — no sharedEmail, no to fallback', async () => {
      mockQueryRaw.mockImplementation(
        chainDraftMock(draftRow, [
          chainRows[0],
          { ...chainRows[1], owner_email: 'other@blazecore.com' },
          { ...chainRows[0], member_seed_id: 'seed-003', owner_email: 'first@blazecore.com' },
        ]),
      );

      const draft = await announceService.getAnnounceEmailDraft('seed-001');

      expect(draft?.chain?.sharedEmail).toBeNull();
      expect(draft?.to).toBe('info@halalindy.com');
    });

    it('returns null chain for ungrouped seeds', async () => {
      mockQueryRaw.mockImplementation(draftMock(draftRow));

      const draft = await announceService.getAnnounceEmailDraft('seed-001');

      expect(draft?.chain).toBeNull();
    });

    it('keeps deterministic follow-up copy even when an announce_draft artifact exists', async () => {
      mockQueryRaw.mockImplementation((sql: any) => {
        const s = sqlText(sql);
        if (s.includes('SELECT campaign_id FROM directory_seed_campaign_links')) {
          return Promise.resolve([{ campaign_id: 'camp-001' }]);
        }
        if (s.includes('business_snapshot')) {
          return Promise.resolve([{ ...draftRow, announce_delivered_at: new Date() }]);
        }
        return Promise.resolve([]);
      });

      const draft = await announceService.getAnnounceEmailDraft('seed-001');

      expect(draft?.isFollowUp).toBe(true);
      expect(draft?.analystCopy).toBeFalsy();
      expect(draft?.subject).toContain('Following up');
    });
  });

  describe('markDeliveredForCampaign', () => {
    it('resolves the primary seed and marks it delivered', async () => {
      mockQueryRaw.mockImplementation((sql: any) => {
        const s = sqlText(sql);
        if (s.includes('FROM directory_seed_campaign_links')) {
          return Promise.resolve([{ seed_id: 'seed-001' }]);
        }
        if (s.includes('WHERE dps.id =')) return Promise.resolve([seedRow]);
        return Promise.resolve([]);
      });

      const result = await announceService.markDeliveredForCampaign('camp-001', {
        channel: 'call',
      });

      expect(result).toEqual({ delivered: true, channel: 'call' });
      expect(mockAddTouch).toHaveBeenCalledWith(
        'seed-001',
        expect.objectContaining({ outcome: 'announce_delivered' }),
        expect.anything(),
      );
    });

    it('returns no_primary_seed when the campaign has no primary link', async () => {
      mockQueryRaw.mockImplementation((sql: any) => {
        const s = sqlText(sql);
        if (s.includes('FROM directory_seed_campaign_links')) return Promise.resolve([]);
        return Promise.resolve([]);
      });

      const result = await announceService.markDeliveredForCampaign('camp-001');
      expect(result).toEqual({ delivered: false, reason: 'no_primary_seed' });
      expect(mockAddTouch).not.toHaveBeenCalled();
    });
  });
});
