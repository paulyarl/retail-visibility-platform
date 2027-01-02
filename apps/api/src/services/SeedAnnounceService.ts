/**
 * SeedAnnounceService — the announce marker + queue for the four-act cascade.
 *
 * The courtesy-window `outreach_state` machine cannot distinguish a delivered
 * announce from any other contact attempt (`owner_contacted` is written for
 * voicemail and no-answer too). The queue therefore reads two explicit marker
 * outcomes on the canonical seed touch ledger:
 *
 *   announce_scheduled  — written at publish (the announce is queued)
 *   announce_delivered  — written when the operator records the actual announce
 *
 * The queue is: status published/invited AND announce_scheduled present AND
 * announce_delivered absent. A `no_response` seed without the delivered marker
 * stays in the queue.
 *
 * Spec: docs/LocalBiz/FOUR_ACT_OUTREACH_CASCADE_SPEC.md §2.0 / §11 B1/B3.
 */

import { BaseService } from './BaseService';
import { prisma } from '../prisma';
import { logger } from '../logger';
import { audit } from '../audit';
import { unifiedConfig } from '../config/unifiedConfig';
import { loadAnnounceBranding } from './PlatformBrandingService';
import { resolveClaimUrlForSeed } from './outreach-openers/outreach-link-vars';
import type { ProfileWebsitePitch } from './directory/profileWebsitePitch';

export interface SeedAnnounceCtx {
  actorType?: 'user' | 'system' | 'integration' | 'customer';
  actorId?: string;
  ip?: string;
  userAgent?: string;
}

/** Same union as the directory_seed_outreach_touches channel CHECK
 *  (migration 426) — the announce marker records the real delivery channel. */
export type AnnounceChannel =
  | 'call' | 'email' | 'sms' | 'whatsapp' | 'messenger' | 'mail'
  | 'form' | 'referral' | 'visit' | 'social_dm' | 'other';

export interface AnnounceQueueRow {
  seedId: string;
  tenantId: string;
  status: string;
  businessName: string | null;
  category: string;
  city: string;
  state: string;
  publishedAt: string | null;
  ageDays: number | null;
  announceScheduledAt: string | null;
  announceDeliveredAt?: string | null;
  touchCount?: number;
  lastTouchOutcome?: string | null;
  channel: string | null;
  claimUrl: string | null;
  placeUrl: string | null;
  ownerPhone: string | null;
  ownerEmail: string | null;
  listingPhone: string | null;
  listingEmail: string | null;
  listingWhatsapp: string | null;
  /** Prospect queue entry id — deep-link anchor for the communications hub. */
  queueEntryId: string | null;
}

export interface ScheduleAnnounceResult {
  scheduled: boolean;
  reason?: 'seed_not_found' | 'seed_not_public' | 'already_scheduled' | 'branding_incomplete';
  channel?: AnnounceChannel;
  claimUrl?: string | null;
  missingRequired?: string[];
}

export interface MarkDeliveredResult {
  delivered: boolean;
  reason?: 'seed_not_found' | 'already_delivered' | 'no_primary_seed';
  channel?: AnnounceChannel;
}

export interface AnnounceEmailDraft {
  seedId: string;
  businessName: string;
  category: string;
  city: string;
  state: string;
  status: string;
  /** Latest `announce_delivered` marker — the modal uses it to decide
   *  announce vs follow-up semantics on surfaces that don't carry queue
   *  state (seed page, campaign page, cascade page). */
  announceDeliveredAt: string | null;
  /** True when the announce marker exists — the draft body/subject switch to
   *  follow-up copy (the announce template verbatim reads wrong as a nudge). */
  isFollowUp: boolean;
  /** True when subject/body come from a linked campaign's analyst
   *  announce_draft artifact rather than the deterministic template —
   *  surfaces can badge the copy source. Never true on the follow-up pass. */
  analystCopy?: boolean;
  to: string;
  subject: string;
  body: string;
  claimUrl: string | null;
  placeUrl: string | null;
  /** Profile-website pitch angle (profileWebsitePitch.ts) — present when
   *  the seed's evidence shows a profile whose website field is missing,
   *  broken, or hijacked (GBP Website button, Facebook page link,
   *  Instagram bio link). `findings` records the per-platform detection
   *  (observed vs inferred); `pitch` is the paragraph already woven into
   *  the body — also offered as the `profile_website_pitch` rail fragment. */
  profileWebsite: {
    pitch: string | null;
    spokenPitch: string | null;
    findings: Array<{
      platform: 'google' | 'facebook' | 'instagram';
      condition: 'missing' | 'broken' | 'hijacked';
      confidence: 'observed' | 'inferred';
      basis: string | null;
    }>;
  } | null;
  /** Insertable copy fragments for the compose rail — listing/claim links,
   *  claim benefits, staged shelves, audit pain facts, sign-off. The modal
   *  inserts them into the body at the cursor (the Composer's Collect step,
   *  scaled to a single send). */
  fragments: Array<{ key: string; label: string; text: string }>;
  contacts: {
    phone: string | null;
    email: string | null;
    website: string | null;
    whatsapp: string | null;
    business_snapshot: Record<string, any> | null;
  };
  /** Chain context — the seed's confirmed location group
   *  (directory_chain_groups). Present when the seed shares a group with
   *  ≥1 other live member. `sharedEmail` is the single distinct member
   *  owner_email — the chain's one owner contact — and already feeds `to`
   *  ahead of the campaign fallback. Member claim links are live tokens
   *  only; minting for siblings stays with the grouped-invite gesture. */
  chain: {
    groupId: string;
    groupName: string;
    memberCount: number;
    sharedEmail: string | null;
    members: Array<{
      seedId: string;
      businessName: string;
      city: string | null;
      state: string | null;
      status: string;
      claimed: boolean;
      isSubject: boolean;
      ownerEmail: string | null;
      placeUrl: string | null;
      claimUrl: string | null;
    }>;
  } | null;
}

export interface SendAnnounceEmailResult {
  sent: boolean;
  delivered: boolean;
  test?: boolean;
  followUp?: boolean;
  reason?: 'seed_not_found' | 'already_delivered';
  to?: string;
}

/** The announce body → HTML transform — escaped text, blank-line paragraphs
 *  become <p>, single newlines <br/>. Shared by sendAnnounceEmail and the
 *  outbound-automation draft preview so the inspected copy renders exactly
 *  like the send. */
export function announceBodyToHtml(body: string): string {
  return body
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .split(/\n{2,}/)
    .map((para) => `<p>${para.replace(/\n/g, '<br/>')}</p>`)
    .join('\n');
}

interface SeedRow {
  id: string;
  tenant_id: string;
  status: string;
  owner_phone: string | null;
  owner_email: string | null;
  published_at: Date | null;
  business_name: string | null;
  listing_phone: string | null;
  listing_email: string | null;
  slug: string | null;
  category: string;
  city: string;
  state: string;
}

const PUBLIC_STATUSES = new Set(['published', 'invited']);
const TERMINAL_STATES = new Set(['claimed', 'suppressed', 'freshness_verified', 'freshness_failed']);

function baseUrl(): string {
  return (unifiedConfig.frontendUrl || unifiedConfig.webUrl || '').replace(/\/+$/, '');
}

function toTouchChannel(channel: AnnounceChannel): AnnounceChannel {
  return channel;
}

export class SeedAnnounceService extends BaseService {
  private static instance: SeedAnnounceService;

  private constructor() {
    super();
  }

  static getInstance(): SeedAnnounceService {
    if (!SeedAnnounceService.instance) {
      SeedAnnounceService.instance = new SeedAnnounceService();
    }
    return SeedAnnounceService.instance;
  }

  private async loadSeed(seedId: string): Promise<SeedRow | null> {
    const rows = await prisma.$queryRaw<SeedRow[]>`
      SELECT
        dps.id,
        dps.tenant_id,
        dps.status,
        dps.owner_phone,
        dps.owner_email,
        dps.published_at,
        dps.category,
        dps.city,
        dps.state,
        dl.business_name,
        dl.phone AS listing_phone,
        dl.email AS listing_email,
        dl.slug
      FROM directory_presence_seeds dps
      JOIN directory_listings_list dl ON dl.id = dps.listing_id
      WHERE dps.id = ${seedId}
      LIMIT 1
    `;
    return rows[0] ?? null;
  }

  private resolveChannel(seed: SeedRow): AnnounceChannel {
    if (seed.owner_phone || seed.listing_phone) return 'call';
    if (seed.owner_email || seed.listing_email) return 'email';
    return 'other';
  }

  /**
   * Write the `announce_scheduled` marker for a published seed. Idempotent:
   * a seed with a scheduled or delivered marker is skipped.
   */
  async scheduleForSeed(seedId: string, ctx?: SeedAnnounceCtx): Promise<ScheduleAnnounceResult> {
    const seed = await this.loadSeed(seedId);
    if (!seed) return { scheduled: false, reason: 'seed_not_found' };
    if (!PUBLIC_STATUSES.has(seed.status)) {
      return { scheduled: false, reason: 'seed_not_public' };
    }

    const existing = await prisma.$queryRaw<any[]>`
      SELECT outcome FROM directory_seed_outreach_touches
      WHERE seed_id = ${seedId}
        AND outcome IN ('announce_scheduled', 'announce_delivered')
      LIMIT 1
    `;
    if (existing[0]) {
      return { scheduled: false, reason: 'already_scheduled' };
    }

    const branding = await loadAnnounceBranding();
    if (branding.missingRequired.length > 0) {
      logger.warn('SeedAnnounceService: announce blocked — identification incomplete', undefined, {
        seedId,
        missingRequired: branding.missingRequired,
      });
      return { scheduled: false, reason: 'branding_incomplete', missingRequired: branding.missingRequired };
    }

    const channel = this.resolveChannel(seed);
    const claimUrl = await resolveClaimUrlForSeed(seedId).catch(() => null);
    const base = baseUrl();
    const placeUrl = seed.slug ? `${base}/place/${seed.slug}` : null;

    // Report hook — the tracked /re/ short URL resolves only when a
    // published report exists; absent otherwise (never promise a report
    // that isn't there).
    const reportUrl = await (async () => {
      try {
        const { default: reportDelivery } = await import('./intelligence/SeedReportDeliveryService');
        const kit = await reportDelivery.getReportKitMeta(seedId);
        return kit?.qrUrlEmail ?? null;
      } catch {
        return null;
      }
    })();

    const messageParts: string[] = [
      `${branding.platformName} published a listing for ${seed.business_name || 'your business'}${placeUrl ? ` at ${placeUrl}` : ''}.`,
    ];
    if (reportUrl) {
      messageParts.push(`We put together a free report on what we found — see the preview: ${reportUrl}`);
    }
    if (claimUrl) {
      messageParts.push(`If this is your business, claim it to unlock the full report: ${claimUrl}`);
    }
    messageParts.push(
      `Questions? ${branding.contactPhone} · ${branding.contactEmail}`,
    );

    const metadata = {
      trigger_source: 'publish',
      channel,
      claim_url: claimUrl,
      place_url: placeUrl,
      identification: {
        platform_name: branding.platformName,
        contact_email: branding.contactEmail,
        contact_phone: branding.contactPhone,
        contact_address: branding.contactAddress,
        contact_website: branding.contactWebsite,
        socials: branding.socials,
      },
      identification_source: branding.source,
      identification_snapshot_date: branding.snapshotDate,
      missing_social: branding.missingSocial,
      operator_note: claimUrl
        ? null
        : 'No active claim token — use Generate Claim Invite before sending the tracked /qe/ link.',
    };

    const { default: seedService } = await import('./DirectoryPresenceSeedService.js');
    await seedService.addOutreachTouch(
      seedId,
      {
        channel: toTouchChannel(channel),
        outcome: 'announce_scheduled',
        notes: messageParts.join('\n\n'),
        metadata,
      },
      { actorId: ctx?.actorId || 'system', actorType: ctx?.actorType || 'system' },
    );
    await seedService.setOutreachState(seedId, 'outreach_scheduled', {
      actorId: ctx?.actorId || 'system',
      actorType: ctx?.actorType || 'system',
    });

    audit({
      actor: ctx?.actorId || 'system',
      actorType: ctx?.actorType || 'system',
      action: 'directory_presence_seed.announce_scheduled',
      payload: { seedId, channel, claimUrl, placeUrl },
    });

    logger.info('SeedAnnounceService.scheduleForSeed', undefined, {
      seedId,
      channel,
      claimUrl,
      hasBrandingSocial: !branding.missingSocial,
    });

    return { scheduled: true, channel, claimUrl };
  }

  /**
   * Record the announce as delivered. Idempotent; does not overwrite terminal
   * or freshness states.
   */
  async markDelivered(
    seedId: string,
    input: {
      channel?: AnnounceChannel;
      notes?: string;
      verificationResults?: Array<Record<string, any>>;
      metadata?: Record<string, any>;
    } = {},
    ctx?: SeedAnnounceCtx,
  ): Promise<MarkDeliveredResult> {
    const seed = await this.loadSeed(seedId);
    if (!seed) return { delivered: false, reason: 'seed_not_found' };

    const existing = await prisma.$queryRaw<any[]>`
      SELECT 1 FROM directory_seed_outreach_touches
      WHERE seed_id = ${seedId} AND outcome = 'announce_delivered'
      LIMIT 1
    `;
    if (existing[0]) {
      return { delivered: false, reason: 'already_delivered' };
    }

    const channel = input.channel || this.resolveChannel(seed);
    const metadata = {
      trigger_source: 'operator',
      channel,
      delivered_at: new Date().toISOString(),
      delivered_by: ctx?.actorId || null,
      verification_results: input.verificationResults ?? null,
      ...(input.metadata ?? {}),
    };

    const { default: seedService } = await import('./DirectoryPresenceSeedService.js');
    await seedService.addOutreachTouch(
      seedId,
      {
        channel: toTouchChannel(channel),
        outcome: 'announce_delivered',
        notes: input.notes,
        metadata,
      },
      { actorId: ctx?.actorId || 'system', actorType: ctx?.actorType || 'system' },
    );

    // Keep the courtesy/verification state coherent, but never regress a
    // freshness verdict or a terminal state.
    const current = await prisma.$queryRaw<any[]>`
      SELECT outreach_state FROM directory_presence_seeds WHERE id = ${seedId} LIMIT 1
    `;
    const currentState = current[0]?.outreach_state;
    if (currentState && !TERMINAL_STATES.has(currentState) && currentState !== 'owner_contacted') {
      await seedService.setOutreachState(seedId, 'owner_contacted', {
        actorId: ctx?.actorId || 'system',
        actorType: ctx?.actorType || 'system',
      });
    }

    audit({
      actor: ctx?.actorId || 'system',
      actorType: ctx?.actorType || 'system',
      action: 'directory_presence_seed.announce_delivered',
      payload: { seedId, channel, verificationResults: input.verificationResults ?? null },
    });

    logger.info('SeedAnnounceService.markDelivered', undefined, { seedId, channel });

    return { delivered: true, channel };
  }

  /**
   * Resolve the campaign's primary-linked seed and record delivery. Used by
   * the campaign outreach route when the operator ticks "announce delivered".
   */
  async markDeliveredForCampaign(
    campaignId: string,
    input: {
      channel?: AnnounceChannel;
      notes?: string;
      verificationResults?: Array<Record<string, any>>;
      metadata?: Record<string, any>;
    } = {},
    ctx?: SeedAnnounceCtx,
  ): Promise<MarkDeliveredResult> {
    // The campaign's working seed — 'primary' first, then 'sibling'.
    const { default: DirectorySeedCampaignLinkService } = await import('./DirectorySeedCampaignLinkService.js');
    const seedId = await DirectorySeedCampaignLinkService.resolveSeedIdForCampaign(campaignId);
    if (!seedId) return { delivered: false, reason: 'no_primary_seed' };
    return this.markDelivered(seedId, input, ctx);
  }

  async isAnnounced(seedId: string): Promise<boolean> {
    const rows = await prisma.$queryRaw<any[]>`
      SELECT 1 FROM directory_seed_outreach_touches
      WHERE seed_id = ${seedId} AND outcome = 'announce_delivered'
      LIMIT 1
    `;
    return !!rows[0];
  }

  /**
   * The announce queue:
   *   - `pending` (default): published/invited with no delivered marker, oldest-first
   *   - `announced`: published/invited with `announce_delivered`, newest-delivered-first
   *   - `all`: both pending and announced
   *
   * `category` / `city` / `usState` are server-side filters (the page used to
   * filter client-side over the first page only, which hid queued seeds).
   * `total` counts the full filtered set; `categories`/`markets` are the
   * facet lists for the current state ignoring those filters, so the page's
   * filter dropdowns always reflect the whole queue.
   */
  async listQueue(
    options: {
      limit?: number;
      offset?: number;
      state?: 'pending' | 'announced' | 'all';
      category?: string;
      city?: string;
      usState?: string;
    } = {},
  ): Promise<{
    rows: AnnounceQueueRow[];
    total: number;
    categories: string[];
    markets: { city: string; state: string; label: string }[];
  }> {
    const limit = Math.min(Math.max(options.limit ?? 100, 1), 500);
    const offset = Math.max(options.offset ?? 0, 0);
    const state = options.state ?? 'pending';
    const category = options.category || null;
    const city = options.city || null;
    const usState = options.usState || null;

    const rows = await prisma.$queryRaw<any[]>`
      SELECT
        dps.id AS seed_id,
        dps.tenant_id,
        dps.status,
        dps.category,
        dps.city,
        dps.state,
        dps.published_at,
        dps.owner_phone,
        dps.owner_email,
        dl.business_name,
        dl.phone AS listing_phone,
        dl.email AS listing_email,
        dl.whatsapp_number AS listing_whatsapp,
        sched.occurred_at AS announce_scheduled_at,
        deliv.occurred_at AS announce_delivered_at,
        COALESCE(touches_agg.touch_count, 0)::int AS touch_count,
        touches_agg.last_outcome AS last_touch_outcome,
        COALESCE(
          deliv.metadata->>'channel',
          sched.metadata->>'channel',
          CASE
            WHEN dps.owner_phone IS NOT NULL OR dl.phone IS NOT NULL THEN 'call'
            WHEN dps.owner_email IS NOT NULL OR dl.email IS NOT NULL THEN 'email'
            ELSE 'other'
          END
        ) AS channel,
        sched.metadata->>'claim_url' AS claim_url,
        sched.metadata->>'place_url' AS place_url,
        pq.id AS queue_entry_id,
        COUNT(*) OVER () AS total_count
      FROM directory_presence_seeds dps
      JOIN directory_listings_list dl ON dl.id = dps.listing_id
      LEFT JOIN LATERAL (
        SELECT id FROM mkt_prospect_queue
        WHERE seed_id = dps.id
        ORDER BY created_at DESC
        LIMIT 1
      ) pq ON true
      LEFT JOIN LATERAL (
        SELECT occurred_at, metadata
        FROM directory_seed_outreach_touches
        WHERE seed_id = dps.id AND outcome = 'announce_scheduled'
        ORDER BY occurred_at DESC
        LIMIT 1
      ) sched ON true
      LEFT JOIN LATERAL (
        SELECT occurred_at, metadata
        FROM directory_seed_outreach_touches
        WHERE seed_id = dps.id AND outcome = 'announce_delivered'
        ORDER BY occurred_at DESC
        LIMIT 1
      ) deliv ON true
      LEFT JOIN LATERAL (
        SELECT
          COUNT(*)::int AS touch_count,
          (ARRAY_AGG(COALESCE(outcome, channel) ORDER BY occurred_at DESC))[1] AS last_outcome
        FROM directory_seed_outreach_touches
        WHERE seed_id = dps.id
          AND (outcome IS NULL OR outcome NOT IN ('announce_scheduled', 'announce_delivered'))
      ) touches_agg ON true
      WHERE dps.status IN ('published', 'invited')
        AND (
          ${state} = 'all'
          OR (${state} = 'pending' AND deliv.occurred_at IS NULL)
          OR (${state} = 'announced' AND deliv.occurred_at IS NOT NULL)
        )
        AND (${category}::text IS NULL OR dps.category = ${category})
        AND (${city}::text IS NULL OR dps.city = ${city})
        AND (${usState}::text IS NULL OR dps.state = ${usState})
      ORDER BY
        CASE WHEN ${state} = 'announced' THEN deliv.occurred_at END DESC NULLS LAST,
        dps.published_at ASC NULLS LAST
      LIMIT ${limit} OFFSET ${offset}
    `;

    const facetRows = await prisma.$queryRaw<any[]>`
      SELECT DISTINCT dps.category, dps.city, dps.state
      FROM directory_presence_seeds dps
      WHERE dps.status IN ('published', 'invited')
        AND (
          ${state} = 'all'
          OR (${state} = 'pending' AND NOT EXISTS (
            SELECT 1 FROM directory_seed_outreach_touches t
            WHERE t.seed_id = dps.id AND t.outcome = 'announce_delivered'
          ))
          OR (${state} = 'announced' AND EXISTS (
            SELECT 1 FROM directory_seed_outreach_touches t
            WHERE t.seed_id = dps.id AND t.outcome = 'announce_delivered'
          ))
        )
    `;

    const categories = Array.from(
      new Set(facetRows.map((r) => r.category).filter(Boolean)),
    ).sort((a, b) => a.localeCompare(b));
    const marketSeen = new Set<string>();
    const markets = facetRows
      .map((r) => ({ city: r.city ?? '', state: r.state ?? '' }))
      .filter((m) => m.city || m.state)
      .filter((m) => {
        const key = `${m.city}|${m.state}`;
        if (marketSeen.has(key)) return false;
        marketSeen.add(key);
        return true;
      })
      .map((m) => ({
        ...m,
        label: m.city && m.state ? `${m.city}, ${m.state}` : m.city || m.state,
      }))
      .sort((a, b) => a.label.localeCompare(b.label));

    const mapped = rows.map((r) => {
      const publishedAt = r.published_at ? new Date(r.published_at) : null;
      const ageDays = publishedAt
        ? Math.max(0, Math.floor((Date.now() - publishedAt.getTime()) / 86_400_000))
        : null;
      return {
        seedId: r.seed_id,
        tenantId: r.tenant_id,
        status: r.status,
        businessName: r.business_name ?? null,
        category: r.category,
        city: r.city,
        state: r.state,
        publishedAt: publishedAt ? publishedAt.toISOString() : null,
        ageDays,
        announceScheduledAt: r.announce_scheduled_at
          ? new Date(r.announce_scheduled_at).toISOString()
          : null,
        announceDeliveredAt: r.announce_delivered_at
          ? new Date(r.announce_delivered_at).toISOString()
          : null,
        touchCount: Number(r.touch_count ?? 0),
        lastTouchOutcome: r.last_touch_outcome ?? null,
        channel: r.channel ?? null,
        claimUrl: r.claim_url ?? null,
        placeUrl: r.place_url ?? null,
        ownerPhone: r.owner_phone ?? null,
        ownerEmail: r.owner_email ?? null,
        listingPhone: r.listing_phone ?? null,
        listingEmail: r.listing_email ?? null,
        listingWhatsapp: r.listing_whatsapp ?? null,
        queueEntryId: r.queue_entry_id ?? null,
      };
    });

    return {
      rows: mapped,
      total: rows.length > 0 ? Number(rows[0].total_count ?? rows.length) : 0,
      categories,
      markets,
    };
  }

  /**
   * Build an operator-editable email draft for a queued seed, pulling
   * reachable contact channels from the seed, listing, linked prospect
   * queue snapshot, and linked campaign record, and minting a claim token
   * if none is active yet.
   */
  async getAnnounceEmailDraft(
    seedId: string,
    ctx?: SeedAnnounceCtx,
    options: { mint?: boolean } = {},
  ): Promise<AnnounceEmailDraft | null> {
    const rows = await prisma.$queryRaw<any[]>`
      SELECT
        dps.id,
        dps.tenant_id,
        dps.status,
        dps.category,
        dps.city,
        dps.state,
        dps.owner_phone,
        dps.owner_email,
        dl.business_name,
        dl.slug,
        dl.secondary_categories,
        dl.phone AS listing_phone,
        dl.email AS listing_email,
        dl.website AS listing_website,
        dl.whatsapp_number AS listing_whatsapp,
        deliv.occurred_at AS announce_delivered_at,
        pq.business_snapshot,
        camp.campaign_email,
        camp.campaign_phone,
        camp.campaign_whatsapp,
        camp.campaign_website
      FROM directory_presence_seeds dps
      JOIN directory_listings_list dl ON dl.id = dps.listing_id
      LEFT JOIN LATERAL (
        SELECT occurred_at
        FROM directory_seed_outreach_touches
        WHERE seed_id = dps.id AND outcome = 'announce_delivered'
        ORDER BY occurred_at DESC
        LIMIT 1
      ) deliv ON true
      LEFT JOIN LATERAL (
        SELECT business_snapshot
        FROM mkt_prospect_queue
        WHERE seed_id = dps.id
        ORDER BY updated_at DESC
        LIMIT 1
      ) pq ON true
      LEFT JOIN LATERAL (
        SELECT mc.email AS campaign_email,
               mc.phone AS campaign_phone,
               mc.whatsapp_number AS campaign_whatsapp,
               mc.website_url AS campaign_website
        FROM directory_seed_campaign_links dscl
        JOIN mkt_campaigns_list mc ON mc.id = dscl.campaign_id
        WHERE dscl.seed_id = dps.id
        ORDER BY
          CASE dscl.link_role WHEN 'primary' THEN 0 WHEN 'sibling' THEN 1 ELSE 2 END,
          dscl.created_at
        LIMIT 1
      ) camp ON true
      WHERE dps.id = ${seedId}
      LIMIT 1
    `;
    const row = rows[0];
    if (!row) return null;

    const webBase = (unifiedConfig.frontendUrl || unifiedConfig.webUrl || '').replace(/\/+$/, '');
    const placeUrl = row.slug
      ? `${webBase}/place/${row.slug}`
      : webBase
        ? `${webBase}/directory`
        : null;

    let claimUrl = await resolveClaimUrlForSeed(seedId);
    if (!claimUrl && options.mint !== false && (row.status === 'published' || row.status === 'invited')) {
      try {
        const { default: seedService } = await import('./DirectoryPresenceSeedService.js');
        const minted = await seedService.inviteSeed(seedId, 90, ctx);
        claimUrl = (await resolveClaimUrlForSeed(seedId))
          ?? (webBase
            ? `${webBase}${minted.shortCode ? `/c/${minted.shortCode}` : `/place/claim/${minted.token}`}`
            : null);
      } catch (err) {
        logger.warn('SeedAnnounceService.getAnnounceEmailDraft: claim mint failed (non-fatal)', undefined, {
          seedId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    // Report hook — the tracked /re/ short URL resolves only when a
    // published report exists; absent otherwise.
    let reportUrl: string | null = null;
    try {
      const { default: reportDelivery } = await import('./intelligence/SeedReportDeliveryService');
      const kit = await reportDelivery.getReportKitMeta(seedId);
      reportUrl = kit?.qrUrlEmail ?? null;
    } catch {
      reportUrl = null;
    }

    // Full-audit hand-raise — the prospect clicked "Request the full
    // audit" on the free report. That's buying intent, so it becomes part
    // of the claim pitch: claiming is the free answer to the request they
    // already made.
    let auditRequestLine: string | null = null;
    try {
      const { SeedReportEvidenceService } = await import('./intelligence/SeedReportEvidenceService');
      const request = await SeedReportEvidenceService.getInstance().getLatestFullAuditRequest(seedId);
      if (request) {
        auditRequestLine = `You asked for the full audit — claim your listing (it's free) and we'll run the deeper dive for you.`;
      }
    } catch {
      auditRequestLine = null;
    }

    // Profile-website pitch angle — when the seed's evidence shows the
    // merchant's GBP/Facebook/Instagram website field missing, broken, or
    // hijacked, the invite leads with "your listing URL IS the website you
    // can paste into that field" and lands on the claim ask. Best-effort:
    // no evidence → no angle, and detection failure never blocks a draft.
    let websitePitch: ProfileWebsitePitch | null = null;
    try {
      const { resolveProfileWebsitePitch } = await import('./directory/profileWebsitePitch');
      websitePitch = await resolveProfileWebsitePitch(seedId, { placeUrl });
    } catch {
      websitePitch = null;
    }
    const websitePitchParagraph = websitePitch?.pitch ?? null;

    const branding = await loadAnnounceBranding().catch(() => ({
      platformName: 'VisibleShelf',
      fromEmail: null,
      replyTo: null,
      ready: false,
      missingRequired: [],
    }));
    const platformName = branding.platformName || 'VisibleShelf';
    const businessName = row.business_name || 'your store';
    const snapshot =
      row.business_snapshot && typeof row.business_snapshot === 'object'
        ? row.business_snapshot
        : null;
    const snapEmail = snapshot?.verified_nap?.email || snapshot?.email || null;
    const snapPhone = snapshot?.verified_nap?.phone || snapshot?.phone || null;
    const snapWebsite = snapshot?.verified_nap?.website || snapshot?.website || null;
    const snapWhatsapp = snapshot?.verified_nap?.whatsapp || snapshot?.whatsapp_number || null;

    // Chain context — the seed's confirmed location group. Sibling
    // storefronts carry their own listing pages, claim links, and often
    // the chain's only bound owner_email: when this seed's own contact
    // fields are empty the group still has a real recipient, and the
    // announce copy can name the other live storefronts instead of
    // pretending this seed is the whole business.
    const chainRows = await prisma.$queryRaw<any[]>`
      SELECT dcg.id AS group_id, dcg.display_name AS group_name,
             dps.id AS member_seed_id, dps.status AS member_status,
             dps.claimed_at, dps.owner_email,
             COALESCE(dl.business_name, 'your business') AS business_name,
             dl.slug,
             COALESCE(dl.city, dps.city) AS city,
             COALESCE(dl.state, dps.state) AS state
      FROM directory_chain_group_members dcgm
      JOIN directory_chain_groups dcg ON dcg.id = dcgm.chain_group_id
      JOIN directory_presence_seeds dps ON dps.id = dcgm.seed_id
      LEFT JOIN directory_listings_list dl ON dl.id = dps.listing_id
      WHERE dcgm.chain_group_id IN (
        SELECT chain_group_id FROM directory_chain_group_members WHERE seed_id = ${seedId}
      )
        AND dcg.status <> 'dismissed'
        AND dps.status <> 'suppressed'
      ORDER BY dps.created_at ASC
    `;

    // One distinct bound owner_email across the group = the chain's owner
    // contact — the same "shared bound_email" criterion as the grouped
    // invite, relaxed: partial coverage still resolves when exactly one
    // address is on file; two distinct addresses stay ambiguous (null).
    const memberEmails = [...new Set(
      chainRows
        .map((r) => String(r.owner_email ?? '').trim().toLowerCase())
        .filter(Boolean),
    )];
    const chainSharedEmail = memberEmails.length === 1 ? memberEmails[0] : null;

    const chainMembers = await Promise.all(
      chainRows.map(async (r) => ({
        seedId: r.member_seed_id as string,
        businessName: r.business_name as string,
        city: (r.city as string | null) ?? null,
        state: (r.state as string | null) ?? null,
        status: r.member_status as string,
        claimed: !!r.claimed_at,
        isSubject: r.member_seed_id === seedId,
        ownerEmail: (r.owner_email as string | null) ?? null,
        placeUrl: r.slug ? `${webBase}/place/${r.slug}` : null,
        claimUrl:
          r.member_seed_id === seedId
            ? claimUrl
            : await resolveClaimUrlForSeed(r.member_seed_id).catch(() => null),
      })),
    );
    const chainSiblings = chainMembers.filter((m) => !m.isSubject);
    const chain = chainMembers.length > 1
      ? {
          groupId: chainRows[0].group_id as string,
          groupName: (chainRows[0].group_name as string | null) || businessName,
          memberCount: chainMembers.length,
          sharedEmail: chainSharedEmail,
          members: chainMembers,
        }
      : null;
    const chainLine = chain && chainSiblings.length
      ? `Your other ${chain.groupName} location${chainSiblings.length === 1 ? ' is' : 's are'} listed separately — ${chainSiblings.map((s) => `${s.businessName}${s.city ? ` (${s.city}${s.state ? `, ${s.state}` : ''})` : ''}`).join('; ')}.`
      : null;

    // The campaign record (mkt_campaigns_list.email) is the canonical contact
    // surface — the Business Contact card + Verify record write it — but none
    // of the seed-side fan-outs are guaranteed to carry it here: the
    // verification back-fill only reaches the listing when the seed has a
    // tenant, and the queue stamp carries no NAP. The linked campaign is the
    // final recipient fallback (SeedOutreachTriggerService precedes this);
    // a chain sibling's bound owner_email precedes it — a confirmed group's
    // owner contact is closer to this seed's identity than the campaign's
    // generic email field.
    const to = row.owner_email || row.listing_email || snapEmail || chainSharedEmail || row.campaign_email || '';
    const location = row.city && row.state ? ` in ${row.city}, ${row.state}` : '';
    const isFollowUp = !!row.announce_delivered_at;
    const subject = isFollowUp
      ? `Following up — your ${businessName} listing on ${platformName}`
      : `Your ${businessName} listing is live on ${platformName}`;
    // Secondary shelf filings are claim-gated — while unclaimed, the listing
    // occupies only its primary category shelf, so the staged extra shelves
    // are pitched as a claim benefit (multi-shelf projection is a platform
    // exclusive most directories don't offer).
    const secondaryShelves = Array.isArray(row.secondary_categories)
      ? row.secondary_categories.filter((c: any) => typeof c === 'string' && c.trim())
      : [];

    // Act-1 pain candidates (the linked campaigns' latest business_analysis
    // audit) — follow-up fragments so the nudge can lead with an observed
    // fact instead of a bare re-pitch. Same derivation as SeedCascadeService.
    const linkRows = await prisma.$queryRaw<any[]>`
      SELECT campaign_id FROM directory_seed_campaign_links WHERE seed_id = ${seedId}
    `;
    const campaignIds = linkRows.map((r) => String(r.campaign_id)).filter(Boolean);
    // Analyst announce_draft artifact (PROSPECT_ORIGIN_ARTIFACT_SURFACES_SPEC):
    // a validated announce_draft audit on a linked campaign supersedes the
    // deterministic copy — but only on the announce pass. The artifact is
    // written for announce semantics, so a follow-up keeps its own nudge
    // framing. Links/token stay service-owned; the artifact supplies copy.
    const announceArtifactRows = !isFollowUp && campaignIds.length
      ? await prisma.$queryRaw<any[]>`
          SELECT audit_data
          FROM mkt_audits_list
          WHERE campaign_id = ANY(${campaignIds}::text[])
            AND platform = 'announce_draft'
          ORDER BY created_at DESC
          LIMIT 1
        `
      : [];
    const announceArtifact = announceArtifactRows[0]?.audit_data ?? null;
    const analystSubject =
      typeof announceArtifact?.subject === 'string' && announceArtifact.subject.trim()
        ? announceArtifact.subject
        : null;
    const analystBody =
      typeof announceArtifact?.body === 'string' && announceArtifact.body.trim()
        ? announceArtifact.body
        : null;
    const auditRows = campaignIds.length
      ? await prisma.$queryRaw<any[]>`
          SELECT audit_data
          FROM mkt_audits_list
          WHERE campaign_id = ANY(${campaignIds}::text[])
            AND platform = 'business_analysis'
          ORDER BY created_at DESC
          LIMIT 1
        `
      : [];
    const auditData = auditRows[0]?.audit_data ?? null;
    const painCandidates: Array<{ label: string; evidence: string | null }> = [];
    if (auditData) {
      const problems = auditData.outreach_problems;
      if (Array.isArray(problems)) {
        for (const p of problems.slice(0, 4)) {
          const label = String(p?.problem ?? p?.hook ?? '').trim();
          if (label) painCandidates.push({ label, evidence: p?.evidence ? String(p.evidence) : null });
        }
      }
      if (!painCandidates.length && Array.isArray(auditData.detected_signals)) {
        for (const s of auditData.detected_signals.slice(0, 4)) {
          const label = String(s ?? '').trim();
          if (label) painCandidates.push({ label, evidence: null });
        }
      }
    }

    const shelvesLine = secondaryShelves.length
      ? `Claiming also unlocks ${secondaryShelves.length} additional category ${secondaryShelves.length === 1 ? 'shelf' : 'shelves'} we've already staged — ${secondaryShelves.join(', ')} — and the final list is yours to shape once you're in. Shelf filing decides which searches you show up in.`
      : null;

    const lines = isFollowUp
      ? [
          `Hi ${businessName} team,`,
          '',
          `A quick follow-up — the free local directory listing we published for ${businessName}${location} on ${platformName} is live and already in front of nearby shoppers.`,
          ...(placeUrl ? ['', `View your public listing:`, `  ${placeUrl}`] : []),
          ...(chainLine ? ['', chainLine] : []),
          '',
          ...(reportUrl
            ? [`We put together a free report on what we found (claiming unlocks the full report):`, `  ${reportUrl}`, '']
            : []),
          ...(auditRequestLine ? [auditRequestLine, ''] : []),
          ...(websitePitchParagraph ? [websitePitchParagraph, ''] : []),
          ...(claimUrl
            ? [
                `Claim it free (includes 5 free product slots — items you add go on the map where shoppers browse products — and your pick of the web address) to post flyers/specials, correct your details, and connect your POS (such as Clover or Square) so your in-stock items show up on Google Maps:`,
                `  ${claimUrl}`,
              ]
            : []),
          ...(shelvesLine ? ['', shelvesLine] : []),
          '',
          `If anything on the listing looks off, reply and we'll fix it — or if this isn't a fit, just let us know and we'll close it out.`,
          `— The ${platformName} Team`,
        ]
      : [
          `Hi ${businessName} team,`,
          '',
          `We published a free local directory listing for ${businessName}${location} on ${platformName} so nearby shoppers can find your store and what you carry.`,
          ...(placeUrl ? ['', `View your public listing:`, `  ${placeUrl}`] : []),
          ...(chainLine ? ['', chainLine] : []),
          '',
          ...(reportUrl
            ? [`We put together a free report on what we found (claiming unlocks the full report):`, `  ${reportUrl}`, '']
            : []),
          ...(auditRequestLine ? [auditRequestLine, ''] : []),
          ...(websitePitchParagraph ? [websitePitchParagraph, ''] : []),
          ...(claimUrl ? [`Claim & manage your listing free (includes 5 free product slots — items go on the map — plus your pick of the web address):`, `  ${claimUrl}`] : []),
          '',
          `Once claimed, your web address is yours to pick and the 5 free product slots put your items on the map where shoppers browse products — and you can post flyers/specials publicly and connect your POS (such as Clover or Square) so your in-stock items show up on Google Maps.`,
          ...(shelvesLine ? [shelvesLine] : []),
          '',
          `Reply to this email anytime if you'd like a quick walkthrough.`,
          `— The ${platformName} Team`,
        ];

    // Compose-rail fragments — same "collect → insert" pattern as the
    // prospect Composer, scoped to this email's artifacts. Mode-aware: a
    // follow-up leads with its own copy (opener, nudge, observed facts,
    // polite close) and puts the announce-pitch fragments last, so the rail
    // matches the email's job instead of re-offering the cold open.
    const fragments: Array<{ key: string; label: string; text: string }> = [];
    if (isFollowUp) {
      fragments.push({
        key: 'followup_opener',
        label: 'Follow-up opener',
        text: `A quick follow-up — the free local directory listing we published for ${businessName}${location} on ${platformName} is live and already in front of nearby shoppers.`,
      });
      fragments.push({
        key: 'followup_nudge',
        label: 'Gentle nudge',
        text: `Just bumping this to the top of your inbox — claiming takes about two minutes and it's completely free.`,
      });
    }
    if (placeUrl) {
      fragments.push({ key: 'place_url', label: 'Listing link', text: `View your public listing:\n  ${placeUrl}` });
    }
    if (claimUrl) {
      fragments.push({ key: 'claim_url', label: 'Claim link + free slots', text: `Claim & manage your listing free (includes 5 free product slots — items go on the map — plus your pick of the web address):\n  ${claimUrl}` });
    }
    if (websitePitchParagraph) {
      fragments.push({
        key: 'profile_website_pitch',
        label: 'Profile website pitch',
        text: websitePitchParagraph,
      });
    }
    if (chain) {
      const withPlace = chain.members.filter((m) => m.placeUrl);
      if (withPlace.length > 1) {
        fragments.push({
          key: 'chain_locations',
          label: `All ${chain.memberCount} locations`,
          text: `Your ${chain.groupName} listings:\n${withPlace.map((m) => `- ${m.businessName}${m.city ? ` — ${m.city}${m.state ? `, ${m.state}` : ''}` : ''}: ${m.placeUrl}`).join('\n')}`,
        });
      }
      for (const s of chainSiblings.filter((m) => m.claimUrl && !m.claimed)) {
        fragments.push({
          key: `chain_claim_${s.seedId}`,
          label: `Sibling claim — ${s.city ?? s.businessName}`,
          text: `Your ${s.city ?? s.businessName} store has its own claim link: ${s.claimUrl}`,
        });
      }
      fragments.push({
        key: 'chain_pitch',
        label: 'Chain pitch',
        text: 'Each location claims free and stays its own listing — claimed storefronts roll into one organization, so you manage every location from one account.',
      });
    }
    for (const [i, c] of painCandidates.entries()) {
      fragments.push({
        key: `fact_${i}`,
        label: 'Observed fact (audit)',
        text: `While pulling your listing together we noticed: ${c.label}${c.evidence ? ` — ${c.evidence}` : ''}.`,
      });
    }
    if (isFollowUp) {
      fragments.push({
        key: 'followup_close',
        label: 'Polite close',
        text: `If anything on the listing looks off, reply and we'll fix it — or if this isn't a fit, just let us know and we'll close it out.`,
      });
    }
    fragments.push({
      key: 'claim_benefits',
      label: isFollowUp ? 'Claim benefits (announce pitch)' : 'Claim benefits',
      text: 'Once claimed, your web address is yours to pick and the 5 free product slots put your items on the map where shoppers browse products — and you can post flyers/specials publicly and connect your POS (such as Clover or Square) so your in-stock items show up on Google Maps.',
    });
    if (shelvesLine) {
      fragments.push({
        key: 'shelves',
        label: isFollowUp ? 'Staged shelves (announce pitch)' : 'Staged shelves',
        text: shelvesLine,
      });
    }
    fragments.push({
      key: 'walkthrough',
      label: 'Walkthrough offer',
      text: `Reply to this email anytime if you'd like a quick walkthrough.`,
    });
    fragments.push({ key: 'signoff', label: 'Sign-off', text: `— The ${platformName} Team` });

    return {
      seedId,
      businessName,
      category: row.category,
      city: row.city,
      state: row.state,
      status: row.status,
      announceDeliveredAt: row.announce_delivered_at
        ? new Date(row.announce_delivered_at).toISOString()
        : null,
      isFollowUp,
      to,
      subject: analystSubject ?? subject,
      body: analystBody ?? lines.join('\n'),
      analystCopy: !!(analystSubject || analystBody),
      claimUrl,
      placeUrl,
      profileWebsite: websitePitch
        ? {
            pitch: websitePitch.pitch,
            spokenPitch: websitePitch.spokenPitch,
            findings: websitePitch.findings,
          }
        : null,
      fragments,
      contacts: {
        phone: row.owner_phone || row.listing_phone || snapPhone || row.campaign_phone || null,
        email: to || null,
        website: row.listing_website || snapWebsite || row.campaign_website || null,
        whatsapp: row.listing_whatsapp || snapWhatsapp || row.campaign_whatsapp || null,
        business_snapshot: snapshot,
      },
      chain,
    };
  }

  /**
   * Operator-triggered announce email dispatch: sends via emailService and
   * records `announce_delivered` (channel: 'email') so the seed exits the queue.
   * When `test: true`, sends a `[TEST]` email without marking delivered.
   */
  async sendAnnounceEmail(
    seedId: string,
    input: { to: string; subject: string; body: string; test?: boolean; followUp?: boolean },
    ctx?: SeedAnnounceCtx,
  ): Promise<SendAnnounceEmailResult> {
    const isTest = Boolean(input.test);
    const isFollowUp = Boolean(input.followUp);
    const existing = await prisma.$queryRaw<any[]>`
      SELECT
        dps.id,
        EXISTS (
          SELECT 1 FROM directory_seed_outreach_touches d
          WHERE d.seed_id = dps.id AND d.outcome = 'announce_delivered'
        ) AS already_delivered
      FROM directory_presence_seeds dps
      WHERE dps.id = ${seedId}
      LIMIT 1
    `;
    const row = existing[0];
    if (!row) return { sent: false, delivered: false, reason: 'seed_not_found' };
    if (!isTest && !isFollowUp && row.already_delivered) {
      return { sent: false, delivered: false, reason: 'already_delivered' };
    }

    const branding = await loadAnnounceBranding().catch(() => ({
      platformName: 'VisibleShelf',
      fromEmail: null,
      replyTo: null,
      ready: false,
      missingRequired: [],
    }));
    const platformName = branding.platformName || 'VisibleShelf';
    const subject =
      isTest && !input.subject.startsWith('[TEST]')
        ? `[TEST] ${input.subject}`
        : input.subject;
    const html = announceBodyToHtml(input.body);

    const { emailService } = await import('./email-service.js');
    await emailService.sendEmail({
      to: input.to,
      from: unifiedConfig.emailReplyTo,
      // No fromName qualifier — the provider merges EMAIL_FROM_NAME with it,
      // and passing the full platform name renders "Visible Shelf Platform
      // VisibleShelf". Omitting it renders the clean base name.
      replyTo: unifiedConfig.emailReplyTo,
      subject,
      html,
      text: input.body,
    });

    if (isTest) {
      return { sent: true, delivered: false, test: true, to: input.to };
    }

    if (row.already_delivered || isFollowUp) {
      const { default: seedService } = await import('./DirectoryPresenceSeedService.js');
      await seedService.addOutreachTouch(
        seedId,
        {
          channel: 'email',
          notes: `Follow-up email sent to ${input.to}: ${subject}`,
          metadata: { to: input.to, subject, trigger_source: 'announce_queue_follow_up' },
        },
        ctx,
      );
      return { sent: true, delivered: true, followUp: true, to: input.to };
    }

    await this.markDelivered(
      seedId,
      {
        channel: 'email',
        notes: `Announce email sent to ${input.to}: ${subject}`,
      },
      ctx,
    );

    return { sent: true, delivered: true, to: input.to };
  }

  /**
   * Generalized seed email send (PROSPECT_COMMUNICATIONS_HUB_SPEC §4.3) —
   * the announce transport without the announce marker. Used by the
   * composer's seed-only send-now path: sends arbitrary subject/body via
   * emailService and records the seed touch itself (channel='email',
   * metadata.message_snapshot + metadata.composition_refs) so provenance
   * survives on the seed ledger.
   */
  async sendSeedEmail(
    seedId: string,
    input: {
      to: string;
      subject: string;
      body: string;
      compositionRefs?: Array<{ kind: string; ref: string }>;
    },
    ctx?: SeedAnnounceCtx,
  ): Promise<{ sent: boolean; touch_id?: string; error?: string }> {
    const rows = await prisma.$queryRaw<any[]>`
      SELECT id, tenant_id FROM directory_presence_seeds WHERE id = ${seedId} LIMIT 1
    `;
    if (!rows[0]) return { sent: false, error: 'seed_not_found' };

    const html = announceBodyToHtml(input.body);

    const { emailService } = await import('./email-service.js');
    const result = await emailService.sendEmail({
      to: input.to,
      from: unifiedConfig.emailReplyTo,
      replyTo: unifiedConfig.emailReplyTo,
      subject: input.subject,
      html,
      text: input.body,
    });
    if (!result.success) {
      return { sent: false, error: result.error || 'Email send failed' };
    }

    const { default: seedService } = await import('./DirectoryPresenceSeedService.js');
    const touch = await seedService.addOutreachTouch(
      seedId,
      {
        channel: 'email',
        notes: `Email sent to ${input.to}: ${input.subject}`,
        metadata: {
          to: input.to,
          subject: input.subject,
          message_snapshot: input.body,
          composition_refs: input.compositionRefs ?? [],
          trigger_source: 'composer',
        },
      },
      ctx,
    );

    return { sent: true, touch_id: touch.id };
  }
}

export default SeedAnnounceService.getInstance();
