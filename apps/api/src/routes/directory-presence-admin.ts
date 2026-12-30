/**
 * Admin Directory Presence Seeds Routes
 *
 *   GET    /api/admin/directory/presence-seeds           — list seeds
 *   GET    /api/admin/directory/presence-seeds/seo-preview — compose a campaign's SEO packet (form prefill)
 *   GET    /api/admin/directory-presence/presence-seeds/identity-packet — source-scored Identity Packet for a campaign
 *   POST   /api/admin/directory-presence/presence-seeds/identity-evidence — record an operator-entered ledger source
 *   DELETE /api/admin/directory-presence/presence-seeds/identity-evidence/:id — retract one (and its provenance mirror)
 *   GET    /api/admin/directory/presence-seeds/funnel/cohorts — cohort funnel metrics + benchmark gates
 *   GET    /api/admin/directory-presence/traffic                — cross-seed traffic rollup
 *   GET    /api/admin/directory-presence/presence-seeds/:id/traffic — per-seed traffic readout
 *   GET    /api/admin/directory-presence/engagement             — cross-seed Layer 3 engagement rollup
 *   GET    /api/admin/directory-presence/presence-seeds/:id/engagement — per-seed Layer 3 engagement
 *   GET    /api/admin/directory-presence/presence-seeds/:id/funnel — per-seed claim funnel
 *   GET    /api/admin/directory-presence/surface-engagement     — per-surface engagement (entries + shelves)
 *   POST   /api/admin/directory/presence-seeds/:id/touches — log an outreach touch
 *   GET    /api/admin/directory/presence-seeds/:id/touches — list outreach touches
 *   GET    /api/admin/directory/presence-seeds/:id       — seed detail
 *   POST   /api/admin/directory/presence-seeds           — create seed
 *   POST   /api/admin/directory/presence-seeds/:id/publish — publish listing
 *   POST   /api/admin/directory/presence-seeds/:id/invite — mint claim token
 *   POST   /api/admin/directory/presence-seeds/:id/approve — publish + mint + email claim token
 *   PATCH  /api/admin/directory/presence-seeds/:id/fields — update sourced fields
 *   POST   /api/admin/directory/presence-seeds/:id/resolve-verification — record the shared Verify record modal's outcome against the seed
 *   GET    /api/admin/directory/presence-seeds/:id/banner-qr-style — read the on-page banner QR design
 *   PUT    /api/admin/directory/presence-seeds/:id/banner-qr-style — save the on-page banner QR design
 *   POST   /api/admin/directory/presence-seeds/:id/logo — upload the seed tenant's logo
 *   PATCH  /api/admin/directory/presence-seeds/:id/status — change seed status
 *   POST   /api/admin/directory/presence-seeds/:id/test-claim — testing-only claim switch (full claimed-state flip, no token/owner)
 *   DELETE /api/admin/directory/presence-seeds/:id — permanently delete a seed and its tenant
 *   POST   /api/admin/directory/presence-seeds/:id/tokens/:tokenId/revoke — revoke claim token
 *   POST   /api/admin/directory/presence-seeds/:id/spawn-campaign — spawn a business-scope campaign from the seed's NAP and link it
 *   GET    /api/admin/directory/claim-requests           — list claim requests
 *   POST   /api/admin/directory/claim-requests/:id/approve — approve claim request
 *   POST   /api/admin/directory/claim-requests/:id/reject  — reject claim request
 *
 * All routes require PLATFORM_ADMIN or PLATFORM_SUPPORT auth.
 */

import { Router, Request, Response } from 'express';
import { prisma } from '../prisma';
import { z } from 'zod';
import DirectoryPresenceSeedService from '../services/DirectoryPresenceSeedService';
import DirectoryClaimService from '../services/DirectoryClaimService';
import DirectorySuggestionService from '../services/DirectorySuggestionService';
import DirectorySeedCampaignLinkService from '../services/DirectorySeedCampaignLinkService';
import BatchSeekService from '../services/BatchSeekService';
import SeedFunnelAnalyticsService from '../services/SeedFunnelAnalyticsService';
import DirectoryPresenceTrafficService from '../services/DirectoryPresenceTrafficService';
import DirectoryPresenceAnalyticsService from '../services/DirectoryPresenceAnalyticsService';
import IdentityPacketService from '../services/IdentityPacketService';
import IdentityEvidenceService from '../services/IdentityEvidenceService';
import {
  IDENTITY_EVIDENCE_STATES,
  IDENTITY_FIELD_KEYS,
  IDENTITY_SOURCE_TIERS,
} from '../services/directory/identityScoring';
import ProvingGroundDedupService from '../services/ProvingGroundDedupService';
import DirectorySeedCleanupService from '../services/DirectorySeedCleanupService';
import DirectoryChainService from '../services/DirectoryChainService';
import { SeedOutreachTriggerService } from '../services/SeedOutreachTriggerService';
import SeedAnnounceService from '../services/SeedAnnounceService';
import SeedCascadeService from '../services/SeedCascadeService';
import SeedCascadeCohortService from '../services/SeedCascadeCohortService';
import {
  generateClaimInvitePng,
  generateClaimInvitePostcard,
  getClaimInviteKitMeta,
  type ClaimInviteQrVariant,
} from '../services/ClaimInviteQrKitService';
import SeedReportDeliveryService from '../services/intelligence/SeedReportDeliveryService';
import type { ReportDeliveryChannel } from '../services/intelligence/SeedReportDeliveryService';
import CuratedPublicReviewsService from '../services/CuratedPublicReviewsService';
import { HttpError } from '../middleware/errorHandler';
import { logger } from '../logger';

const router = Router();

// Auth: authenticateToken + requireAdmin applied at mount level in routeRegistry
const requirePlatformStaff = (req: Request, res: Response, next: any) => {
  if (!['PLATFORM_ADMIN', 'PLATFORM_SUPPORT', 'PLATFORM_VIEWER'].includes((req as any).user?.role)) {
    return res.status(403).json({ error: 'forbidden' });
  }
  next();
};

const requirePlatformAdmin = (req: Request, res: Response, next: any) => {
  if ((req as any).user?.role !== 'PLATFORM_ADMIN') {
    return res.status(403).json({ error: 'forbidden' });
  }
  next();
};

/**
 * Spec D5 lazy wedge-fidelity refresh on a claim read.
 *
 * A stored `seed_fidelity` verdict invalidated by a NAP verification or a
 * newer source audit suppresses every claim-token surface, so a stale
 * 'misaligned' 404s the QR kit and degrades the claim link to the inquiry
 * path. The seed detail and the QR-kit meta route are fetched IN PARALLEL by
 * the admin page, so both call this — whichever lands first has to be able to
 * correct the verdict, otherwise the kit answers from the stale row and the
 * page contradicts itself (Active token in one panel, "no active claim token"
 * in the other).
 *
 * Best-effort: the stored verdict is still served if the refresh fails.
 */
async function refreshSeedFidelityQuietly(seedId: string, context: string): Promise<void> {
  try {
    const { refreshSeedFidelityIfStale } = await import('../services/seed-fidelity');
    await refreshSeedFidelityIfStale(seedId);
  } catch (err: any) {
    logger.warn(`[${context}] fidelity refresh failed`, undefined, {
      seedId,
      error: { name: err?.name || 'Error', message: err?.message || String(err) },
    });
  }
}

const createSeedSchema = z.object({
  businessName: z.string().min(1).max(200),
  address: z.string().min(1).max(300),
  city: z.string().min(1).max(100),
  state: z.string().min(1).max(50),
  zipCode: z.string().optional(),
  phone: z.string().optional(),
  website: z.string().url().optional().or(z.literal('')),
  primaryCategory: z.string().min(1).max(100),
  secondaryCategories: z.array(z.string()).optional(),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
  snapEbtReported: z.boolean().optional(),
  snapEbtAsOf: z.string().datetime().optional(),
  snapEbtSource: z.string().optional(),
  snapEbtSourceName: z.string().optional(),
  // OQ1 fulfillment columns (migration 337) — tri-state; null = unobserved.
  deliveryOffered: z.boolean().nullable().optional(),
  pickupOffered: z.boolean().nullable().optional(),
  fulfillmentAsOf: z.string().datetime().optional(),
  fulfillmentSource: z.string().max(32).optional(),
  fulfillmentSourceName: z.string().optional(),
  attributes: z.array(z.object({
    key: z.string().min(1).max(64),
    label: z.string().min(1).max(100),
    sourcePlatform: z.string().max(32).optional(),
    sourceUrl: z.string().url().optional(),
    asOf: z.string().optional(),
  })).optional(),
  seedBatch: z.string().min(1).max(100),
  identityConfidence: z.enum(['high', 'medium']),
  categoryFit: z.enum(['verified', 'probable']),
  notes: z.string().optional(),
  slug: z.string().optional(),
  businessHours: z.any().optional(),
  // SEO enrichment fields (composed by SeedSeoComposer; prefilled by the
  // Create Seed form from the seo-preview endpoint when loading a prospect).
  description: z.string().max(500).optional(),
  keywords: z.array(z.string().max(100)).max(15).optional(),
  sameAs: z.array(z.string().max(500)).max(50).optional(),
  seoEnrichment: z.any().optional(),
  provenance: z.array(z.object({
    fieldKey: z.string(),
    value: z.string().optional(),
    sourceName: z.string().optional(),
    sourceUrl: z.string().optional(),
    accessedAt: z.string().datetime().optional(),
    confidence: z.enum(['high', 'medium', 'low']).optional(),
    showOnPublic: z.boolean().optional(),
  })).optional(),
});

const updateFieldsSchema = z.object({
  snapEbtReported: z.boolean().optional(),
  snapEbtAsOf: z.string().datetime().nullable().optional(),
  snapEbtSource: z.string().nullable().optional(),
  snapEbtSourceName: z.string().nullable().optional(),
  // OQ1 — tri-state; explicit null clears an observed value back to
  // unobserved (migration 337 semantics).
  deliveryOffered: z.boolean().nullable().optional(),
  pickupOffered: z.boolean().nullable().optional(),
  fulfillmentAsOf: z.string().datetime().nullable().optional(),
  fulfillmentSource: z.string().max(32).nullable().optional(),
  fulfillmentSourceName: z.string().nullable().optional(),
  attributes: z.array(z.object({
    key: z.string().min(1).max(64),
    label: z.string().min(1).max(100),
    sourcePlatform: z.string().max(32).optional(),
    sourceUrl: z.string().url().optional(),
    asOf: z.string().optional(),
  })).nullable().optional(),
  phone: z.string().optional(),
  whatsapp: z.string().optional(),
  website: z.string().optional(),
  businessHours: z.any().optional(),
  description: z.string().max(500).nullable().optional(),
  primaryCategory: z.string().nullable().optional(),
  secondaryCategories: z.array(z.string()).optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  zipCode: z.string().optional().nullable(),
  latitude: z.number().optional().nullable(),
  longitude: z.number().optional().nullable(),
  slug: z.string().optional().nullable(),
  provenanceUpdates: z.array(z.object({
    fieldKey: z.string(),
    value: z.string().optional(),
    sourceName: z.string().optional(),
    sourceUrl: z.string().optional(),
    accessedAt: z.string().datetime().optional(),
    confidence: z.enum(['high', 'medium', 'low']).optional(),
    showOnPublic: z.boolean().optional(),
  })).optional(),
});

const updateStatusSchema = z.object({
  status: z.enum(['draft', 'published', 'invited', 'claimed', 'suppressed']),
});

/**
 * GET /api/admin/directory/presence-seeds/funnel/cohorts
 *
 * Cohort funnel metrics + benchmark gates for the seed → claim → paid motion
 * (docs/LocalBiz/seed_funnel_benchmark_gates_and_analytics_spec.md §4–§6).
 *
 * Query params:
 *   campaignIds — comma-separated campaign ids (combined cohort)
 *   category    — case-insensitive contains match on campaign category
 *   city        — case-insensitive contains match on campaign city
 *   state       — case-insensitive contains match on campaign state
 *   focus       — exact match on intelligence_focus (emerging | competitive)
 *
 * Returns per-campaign cohorts plus a combined aggregate (DISTINCT seeds),
 * each with G1–G4 gate results graded directional vs. decision-grade.
 */
router.get('/presence-seeds/funnel/cohorts', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const campaignIdsParam = req.query.campaignIds as string | undefined;
    const campaignIds = campaignIdsParam
      ? campaignIdsParam.split(',').map((s) => s.trim()).filter(Boolean)
      : undefined;

    const report = await SeedFunnelAnalyticsService.getCohortFunnel({
      campaignIds,
      category: req.query.category as string | undefined,
      city: req.query.city as string | undefined,
      state: req.query.state as string | undefined,
      focus: req.query.focus as string | undefined,
    });
    res.json({ success: true, ...report });
  } catch (error) {
    logger.error('[GET /api/admin/directory/presence-seeds/funnel/cohorts] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ success: false, error: 'internal_error', message: (error as any)?.message || String(error) });
  }
});

// ====================
// DIRECTORY TRAFFIC READOUT (Layer 1 — user_behavior_simple)
// docs/LocalBiz/directory_presence_traffic_surface_sprint_plan.md §3, §7
// ====================

const trafficQuerySchema = z.object({
  daysBack: z.preprocess(
    (v) => (v === undefined || v === '' ? undefined : Number(v)),
    z.number().int().optional(),
  ),
  seedBatch: z.string().max(100).optional(),
  status: z.string().max(20).optional(),
  category: z.string().max(100).optional(),
  city: z.string().max(100).optional(),
  state: z.string().max(50).optional(),
  // Layer 2 — restrict to events tagged with an ecosystem surface.
  surface: z.enum(['place', 'directory']).optional(),
});

/**
 * GET /api/admin/directory-presence/traffic
 *
 * Cross-seed traffic rollup: totals, top seeds by views, category breakdown,
 * and an all-seeds daily trend. Read-only — aggregates the page-view events
 * already captured by StoreViewTracker on /place and /directory.
 */
router.get('/traffic', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const validation = trafficQuerySchema.safeParse(req.query);
    if (!validation.success) {
      return res.status(400).json({ success: false, error: 'validation_error', details: validation.error.issues });
    }
    const { daysBack, ...filters } = validation.data;
    const dashboard = await DirectoryPresenceTrafficService.getTrafficDashboard(daysBack, filters);
    res.json({ success: true, ...dashboard });
  } catch (error) {
    logger.error('[GET /api/admin/directory-presence/traffic] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ success: false, error: 'internal_error', message: (error as any)?.message || String(error) });
  }
});

/**
 * GET /api/admin/directory-presence/presence-seeds/:id/traffic
 *
 * Per-seed traffic: views, unique sessions, fixed-window counts, daily
 * timeseries, top referrers, and device split.
 */
router.get('/presence-seeds/:id/traffic', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const daysBack = req.query.daysBack !== undefined ? Number(req.query.daysBack) : undefined;
    const surface =
      req.query.surface === 'place' || req.query.surface === 'directory'
        ? (req.query.surface as string)
        : undefined;
    const traffic = await DirectoryPresenceTrafficService.getSeedTraffic(
      req.params.id,
      Number.isFinite(daysBack) ? daysBack : undefined,
      surface,
    );
    if (!traffic) {
      return res.status(404).json({ success: false, error: 'not_found' });
    }
    res.json({ success: true, traffic });
  } catch (error) {
    logger.error('[GET /api/admin/directory-presence/presence-seeds/:id/traffic] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ success: false, error: 'internal_error', message: (error as any)?.message || String(error) });
  }
});

// ====================
// DIRECTORY ENGAGEMENT READOUT (Layer 3 — directory_presence_events)
// docs/LocalBiz/directory_presence_traffic_surface_sprint_plan.md §5, §7
// ====================

/**
 * GET /api/admin/directory-presence/engagement
 *
 * Cross-seed Layer 3 rollup: per-event-type counts, top seeds by claim
 * clicks, and the aggregate claim funnel (view → claim click → accepted).
 */
router.get('/engagement', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const daysBack = req.query.daysBack !== undefined ? Number(req.query.daysBack) : undefined;
    const dashboard = await DirectoryPresenceAnalyticsService.getDashboardEngagement(
      Number.isFinite(daysBack) ? daysBack : undefined,
    );
    res.json({ success: true, ...dashboard });
  } catch (error) {
    logger.error('[GET /api/admin/directory-presence/engagement] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ success: false, error: 'internal_error', message: (error as any)?.message || String(error) });
  }
});

/**
 * GET /api/admin/directory-presence/presence-seeds/:id/engagement
 *
 * Per-seed Layer 3 engagement: event-type counts, avg dwell, device split,
 * and the recent events feed.
 */
router.get('/presence-seeds/:id/engagement', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const daysBack = req.query.daysBack !== undefined ? Number(req.query.daysBack) : undefined;
    const engagement = await DirectoryPresenceAnalyticsService.getSeedEngagement(
      req.params.id,
      Number.isFinite(daysBack) ? daysBack : undefined,
    );
    if (!engagement) {
      return res.status(404).json({ success: false, error: 'not_found' });
    }
    res.json({ success: true, engagement });
  } catch (error) {
    logger.error('[GET /api/admin/directory-presence/presence-seeds/:id/engagement] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ success: false, error: 'internal_error', message: (error as any)?.message || String(error) });
  }
});

/**
 * GET /api/admin/directory-presence/presence-seeds/:id/funnel
 *
 * Per-seed claim funnel: listing_viewed → claim_clicked → claim accepted
 * (directory_claim_tokens.consumed_at).
 */
router.get('/presence-seeds/:id/funnel', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const daysBack = req.query.daysBack !== undefined ? Number(req.query.daysBack) : undefined;
    const funnel = await DirectoryPresenceAnalyticsService.getSeedClaimFunnel(
      req.params.id,
      Number.isFinite(daysBack) ? daysBack : undefined,
    );
    if (!funnel) {
      return res.status(404).json({ success: false, error: 'not_found' });
    }
    res.json({ success: true, funnel });
  } catch (error) {
    logger.error('[GET /api/admin/directory-presence/presence-seeds/:id/funnel] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ success: false, error: 'internal_error', message: (error as any)?.message || String(error) });
  }
});

/**
 * GET /api/admin/directory-presence/surface-engagement
 *
 * Per-surface engagement rollup spanning entries AND shelves (migration 295):
 * views, sessions, click-throughs, CTA clicks, filters, avg dwell, CTR.
 */
router.get('/surface-engagement', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const daysBack = req.query.daysBack !== undefined ? Number(req.query.daysBack) : undefined;
    const surfaces = await DirectoryPresenceAnalyticsService.getSurfaceEngagement(
      Number.isFinite(daysBack) ? daysBack : undefined,
    );
    res.json({ success: true, surfaces });
  } catch (error) {
    logger.error('[GET /api/admin/directory-presence/surface-engagement] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ success: false, error: 'internal_error', message: (error as any)?.message || String(error) });
  }
});

// ====================
// PROVING GROUND — DEDUP VERDICTS (Migration 262, spec §4.9)
// ====================

/** POST /api/admin/directory/presence-seeds/dedup-verdicts — record a
 *  same_entity / distinct / distinct_chain verdict on a surfaced duplicate
 *  group. distinct_chain additionally links the group into the chain
 *  prospecting feed (Migration 359); a non-chain verdict that covers a
 *  chain group's full membership dismisses it. */
const dedupVerdictSchema = z.object({
  seedIds: z.array(z.string().min(1)).min(2),
  matchKey: z.enum(['phone', 'address_city', 'name_city']),
  verdict: z.enum(['same_entity', 'distinct', 'distinct_chain']),
  mergeInto: z.string().min(1).optional(),
  rationale: z.string().max(2000).optional(),
});

router.post('/presence-seeds/dedup-verdicts', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const validation = dedupVerdictSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ error: 'invalid_input', details: validation.error.issues });
    }
    const row = await ProvingGroundDedupService.recordVerdict({
      seedIds: validation.data.seedIds,
      matchKey: validation.data.matchKey,
      verdict: validation.data.verdict,
      mergeInto: validation.data.mergeInto,
      rationale: validation.data.rationale,
    }, {
      userId: (req as any).user?.userId || (req as any).user?.id,
      actorType: 'user',
    } as any);
    let chainGroup: any = null;
    let chainError: string | null = null;
    if (validation.data.verdict === 'distinct_chain') {
      // The verdict already landed — a link failure must not 500 the
      // request; report it so the operator can retry from the feed.
      try {
        chainGroup = await DirectoryChainService.linkFromVerdict({
          seedIds: validation.data.seedIds,
          resolvedBy: (req as any).user?.userId || (req as any).user?.id,
        });
      } catch (err: any) {
        chainError = err?.message || 'chain_link_failed';
        logger.error('[POST dedup-verdicts] chain link failed', undefined, {
          error: { name: err?.name || 'Error', message: chainError },
        });
      }
    } else {
      // Non-chain verdict on a chain-linked group dismisses it.
      await DirectoryChainService.dismissForVerdict(validation.data.seedIds).catch(() => []);
    }
    res.status(201).json({ success: true, verdict: row, chainGroup, chainError });
  } catch (error: any) {
    logger.error('[POST /api/admin/directory/presence-seeds/dedup-verdicts] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** POST /api/admin/directory/presence-seeds/dedup-groups/request-verification —
 *  "needs a call" action on an open duplicate group: routes each member's
 *  queue entry into verify_then_outreach so an operator's call can settle
 *  merge / distinct / chain with evidence. Defers the verdict — records
 *  none. */
const groupVerificationSchema = z.object({
  seedIds: z.array(z.string().min(1)).min(2),
});

router.post('/presence-seeds/dedup-groups/request-verification', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const validation = groupVerificationSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ error: 'invalid_input', details: validation.error.issues });
    }
    const result = await DirectorySeedCleanupService.requestVerificationForGroup({
      seedIds: validation.data.seedIds,
      requestedBy: (req as any).user?.userId || (req as any).user?.id,
    }, {
      actorType: 'user',
      actorId: (req as any).user?.userId || (req as any).user?.id,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
    } as any);
    res.status(201).json({ success: true, ...result });
  } catch (error: any) {
    logger.error('[POST /api/admin/directory/presence-seeds/dedup-groups/request-verification] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** GET /api/admin/directory/presence-seeds/chain-groups — the chain
 *  prospecting feed (Migration 359, spec §5.2): groups + members +
 *  copy-ready pitch hooks. */
router.get('/presence-seeds/chain-groups', requirePlatformStaff, async (_req: Request, res: Response) => {
  try {
    const groups = await DirectoryChainService.listFeed();
    res.json({ success: true, chainGroups: groups });
  } catch (error: any) {
    logger.error('[GET /api/admin/directory/presence-seeds/chain-groups] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** POST /api/admin/directory/presence-seeds/chain-groups/:id/campaigns —
 *  the §7.2 1-click prospect build: promotes each live member's queue
 *  entry (idempotent — already-promoted members return their existing
 *  campaign), groups the campaigns under one business_prospect_id, and
 *  seed-links each member. From there the normal campaign pipelines
 *  (comms, diagnostics, VAST, log contact) take over. */
router.post('/presence-seeds/chain-groups/:id/campaigns', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const result = await DirectoryChainService.buildCampaignsForGroup({
      chainGroupId: req.params.id,
      actorId: (req as any).user?.userId || (req as any).user?.id,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
    });
    res.status(201).json({ success: true, ...result });
  } catch (error: any) {
    const statusMap: Record<string, number> = {
      chain_group_not_found: 404,
      chain_group_dismissed: 409,
      chain_group_empty: 409,
    };
    const status = statusMap[error?.message] || 500;
    if (status === 500) {
      logger.error('[POST /api/admin/directory/presence-seeds/chain-groups/:id/campaigns] Error:', undefined, {
        error: { name: error?.name || 'Error', message: error?.message || String(error) },
      });
    }
    res.status(status).json({ error: error?.message || 'internal_error' });
  }
});

/** GET /api/admin/directory/presence-seeds/dedup-verdicts — audit view. */
router.get('/presence-seeds/dedup-verdicts', requirePlatformStaff, async (_req: Request, res: Response) => {
  try {
    const rows = await ProvingGroundDedupService.listVerdicts();
    res.json({ success: true, verdicts: rows });
  } catch (error: any) {
    logger.error('[GET /api/admin/directory/presence-seeds/dedup-verdicts] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

// ====================
// CLEANUP PANEL — post-batch-publish verification
// ====================

/**
 * GET /api/admin/directory/presence-seeds/cleanup-report?seedBatch=<batch>
 *
 * Post-batch verification surface: duplicate groups (same normalizers as
 * the funnel detection — verdicts recorded here clear its gate) + per-seed
 * completeness (canonical provenance, SEO enrichment, attributes, hours).
 * Batch-scoped groups still compare against ALL live seeds. Declared
 * before /presence-seeds/:id so 'cleanup-report' isn't swallowed as an id.
 */
router.get('/presence-seeds/cleanup-report', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const seedBatch = typeof req.query.seedBatch === 'string' && req.query.seedBatch.trim()
      ? req.query.seedBatch.trim()
      : undefined;
    const report = await DirectorySeedCleanupService.getCleanupReport(seedBatch);
    res.json({ success: true, ...report });
  } catch (error: any) {
    logger.error('[GET /api/admin/directory/presence-seeds/cleanup-report] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * POST /api/admin/directory/presence-seeds/resolve-duplicates
 *
 * Atomic group resolve: keep one seed, suppress the losers, revoke their
 * live claim tokens, re-home their campaign links and suggestion rows
 * onto the keeper, and record the same_entity verdict (merge_into =
 * keeper) so the identity ledger accumulates and the funnel gate clears.
 * Claimed seeds may be the keeper but can never be suppressed here.
 */
const resolveDuplicatesSchema = z.object({
  keepSeedId: z.string().min(1),
  suppressSeedIds: z.array(z.string().min(1)).min(1),
  matchKey: z.enum(['phone', 'address_city', 'name_city']),
  rationale: z.string().max(2000).optional(),
});

router.post('/presence-seeds/resolve-duplicates', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const validation = resolveDuplicatesSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ error: 'invalid_input', details: validation.error.issues });
    }
    const result = await DirectorySeedCleanupService.resolveDuplicates(validation.data, {
      actorType: 'user',
      actorId: (req as any).user?.userId || (req as any).user?.id,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
    });
    res.json({ success: true, ...result });
  } catch (error: any) {
    const msg = error?.message || '';
    if (msg === 'keep_seed_not_found' || msg.startsWith('seeds_not_found:')) {
      return res.status(404).json({ error: 'seed_not_found', details: msg });
    }
    if (msg === 'keep_seed_suppressed' || msg === 'nothing_to_suppress') {
      return res.status(400).json({ error: msg });
    }
    if (msg.startsWith('claimed_seed_cannot_suppress:')) {
      return res.status(409).json({
        error: 'claimed_seed_cannot_suppress',
        claimedSeedIds: msg.split(':')[1]?.split(',') ?? [],
      });
    }
    logger.error('[POST /api/admin/directory/presence-seeds/resolve-duplicates] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * POST /api/admin/directory/presence-seeds/backfill-enrichment
 *
 * Bring thin seeds up to the createFromCampaign birth standard: decomposes
 * a full single-line address out of the street column (fills zip_code when
 * empty), canonical provenance (insert-only, never clobbers
 * operator/owner rows), sourced attributes from the linked queue snapshot,
 * then the shared resharpen lane for SEO per primary-linked campaign.
 */
const backfillEnrichmentSchema = z.object({
  seedIds: z.array(z.string().min(1)).min(1).max(500),
});

router.post('/presence-seeds/backfill-enrichment', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const validation = backfillEnrichmentSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ error: 'invalid_input', details: validation.error.issues });
    }
    const result = await DirectorySeedCleanupService.backfillEnrichment(validation.data, {
      actorType: 'user',
      actorId: (req as any).user?.userId || (req as any).user?.id,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
    });
    res.json({ success: true, ...result });
  } catch (error: any) {
    logger.error('[POST /api/admin/directory/presence-seeds/backfill-enrichment] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * POST /api/admin/directory/presence-seeds/:id/touches
 *
 * Log an outreach touch (call / email / sms / mail / form / referral / visit /
 * other) with optional outcome and notes. Feeds the CAC numerator for G5
 * (spec §7 gap 4, W1). Channel + outcome sets mirror the
 * directory_seed_outreach_touches CHECK constraints (migrations 259, 262, 273).
 */
const touchSchema = z.object({
  channel: z.enum(['call', 'email', 'sms', 'whatsapp', 'messenger', 'mail', 'form', 'referral', 'visit', 'social_dm', 'other']),
  outcome: z.enum([
    'connected', 'no_response', 'no_answer', 'no_reply', 'voicemail',
    'bad_number', 'bounce', 'unread', 'read_no_reply', 'form_submitted',
    'referral_asked', 'claimed', 'not_interested',
  ]).optional(),
  notes: z.string().max(2000).optional(),
  occurredAt: z.string().datetime().optional(),
  // Migration 295 — optional call recording captured with the touch.
  recordingUrl: z.string().max(2000).optional(),
  recordingDurationSeconds: z.number().int().nonnegative().optional(),
  recordingProvider: z.string().max(40).optional(),
  // Four-Act cascade — C3 pain / C4 permission (stored on touch metadata).
  verification_results: z.array(z.record(z.string(), z.any())).optional(),
  // TOUCH LADDER §7.5 — pre-campaign recon intel rides touch metadata as
  // recon_* keys (no campaign worksheet exists for seeds).
  recon: z.object({
    contact_reached_role: z.enum(['owner', 'manager', 'staffer', 'answering_service', 'none']).nullable().optional(),
    phone_reachability: z.enum(['answered_live', 'voicemail', 'dead_air', 'wrong_number', 'disconnected']).nullable().optional(),
    owner_presence_timing: z.string().max(255).nullable().optional(),
    can_act_at_floor: z.boolean().nullable().optional(),
    owner_contact_hint: z.string().max(255).nullable().optional(),
    gatekeeper_relationship: z.enum(['ally', 'neutral', 'blocker', 'unknown']).nullable().optional(),
    gatekeeper_name: z.string().max(255).nullable().optional(),
    contact_digital_literacy: z.enum(['low', 'moderate', 'high', 'unknown']).nullable().optional(),
    preferred_contact_channel: z.string().max(50).nullable().optional(),
  }).optional(),
});

/**
 * POST /api/admin/directory/presence-seeds/recompose-enrichment
 *
 * Batch recompose: overwrite SEO copy for a filtered seed set. Backfill fills
 * gaps; this replaces stale copy — a disclosure sentence or narrative written
 * before the directives changed. Same body shape as backfill-enrichment.
 */
const recomposeEnrichmentSchema = z.object({
  seedIds: z.array(z.string().min(1)).min(1).max(500),
});

router.post('/presence-seeds/recompose-enrichment', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const validation = recomposeEnrichmentSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ success: false, error: 'validation_error', details: validation.error.issues });
    }
    const result = await DirectorySeedCleanupService.recomposeEnrichment(validation.data, {
      actorType: 'user',
      actorId: (req as any).user?.userId || (req as any).user?.id,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
    } as any);
    return res.json({ success: true, data: result });
  } catch (error: any) {
    logger.error('[POST /api/admin/directory/presence-seeds/recompose-enrichment] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    return res.status(500).json({ success: false, error: 'recompose_enrichment_failed' });
  }
});

router.post('/presence-seeds/:id/touches', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const parsed = touchSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'validation_error', details: parsed.error.flatten() });
    }
    const ctx = {
      actorId: (req as any).user?.id,
      actorType: 'user' as const,
    };
    // §7.5 — flatten recon intel onto metadata.recon_* keys (the key set
    // CallScriptService.latestReconFromSeedTouches aggregates).
    const recon = parsed.data.recon;
    const reconMeta = recon
      ? Object.fromEntries(
          Object.entries({
            recon_contact_reached_role: recon.contact_reached_role,
            recon_phone_reachability: recon.phone_reachability,
            recon_owner_presence_timing: recon.owner_presence_timing,
            recon_can_act_at_floor: recon.can_act_at_floor,
            recon_owner_contact_hint: recon.owner_contact_hint,
            recon_gatekeeper_relationship: recon.gatekeeper_relationship,
            recon_gatekeeper_name: recon.gatekeeper_name,
            recon_contact_digital_literacy: recon.contact_digital_literacy,
            recon_preferred_contact_channel: recon.preferred_contact_channel,
          }).filter(([, v]) => v !== undefined && v !== null),
        )
      : {};
    const metadata =
      parsed.data.verification_results || Object.keys(reconMeta).length > 0
        ? {
            ...(parsed.data.verification_results ? { verification_results: parsed.data.verification_results } : {}),
            ...reconMeta,
          }
        : undefined;
    const result = await DirectoryPresenceSeedService.addOutreachTouch(
      req.params.id,
      {
        channel: parsed.data.channel,
        outcome: parsed.data.outcome,
        notes: parsed.data.notes,
        occurredAt: parsed.data.occurredAt ? new Date(parsed.data.occurredAt) : undefined,
        recordingUrl: parsed.data.recordingUrl,
        recordingDurationSeconds: parsed.data.recordingDurationSeconds,
        recordingProvider: parsed.data.recordingProvider,
        metadata,
      },
      ctx,
    );
    res.json({ success: true, touchId: result.id });
  } catch (error) {
    if ((error as Error).message === 'seed_not_found') {
      return res.status(404).json({ error: 'seed_not_found' });
    }
    logger.error('[POST /api/admin/directory/presence-seeds/:id/touches] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * GET /api/admin/directory-presence/presence-seeds/:id/owner-requests
 * Anonymous claim/takedown requests resolved to this seed (migration 322) —
 * each row carries the asserted intent/role, the server-computed credibility
 * summary, and sla_due_at (set only for intent='remove').
 */
router.get('/presence-seeds/:id/owner-requests', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const [requests, suggestions, publicSuggestions] = await Promise.all([
      DirectoryPresenceSeedService.listOwnerRequests(req.params.id),
      // Owner-aware asks — the seed often already knows the owner, so the
      // panel shows what to proactively request, not just inbound traffic.
      DirectoryPresenceSeedService.ownerAskSuggestions(req.params.id),
      // Public suggestions tied to this seed (minted / chain-tagged /
      // name+city possible matches) — a public "suggest a business" is a
      // second inbound channel the panel should not be blind to.
      DirectoryPresenceSeedService.listLinkedPublicSuggestions(req.params.id),
    ]);
    const { TAKEDOWN_SLA_HOURS } = await import('../services/DirectoryPresenceSeedService');
    res.json({ success: true, requests, suggestions, publicSuggestions, takedownSlaHours: TAKEDOWN_SLA_HOURS });
  } catch (error) {
    logger.error('[GET /api/admin/directory-presence/presence-seeds/:id/owner-requests] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

const ownerRequestTriageSchema = z.object({
  action: z.enum(['acknowledge', 'actioned', 'dismiss_spam', 'dismiss_not_credible']),
  note: z.string().max(2000).optional(),
});

/**
 * POST /api/admin/directory-presence/presence-seeds/:id/owner-requests/:requestId/triage
 * Record the operator verdict. Terminal actions resolve the linked
 * crm_inquiries row and log an outreach touch.
 */
router.post('/presence-seeds/:id/owner-requests/:requestId/triage', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const parsed = ownerRequestTriageSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'validation_error', details: parsed.error.flatten() });
    }
    const ctx = { actorId: (req as any).user?.id, actorType: 'user' as const };
    const result = await DirectoryPresenceSeedService.triageOwnerRequest(
      req.params.id,
      req.params.requestId,
      parsed.data.action,
      parsed.data.note,
      ctx,
    );
    res.json({ success: true, ...result });
  } catch (error) {
    if ((error as Error).message === 'owner_request_not_found') {
      return res.status(404).json({ error: 'owner_request_not_found' });
    }
    logger.error('[POST /api/admin/directory-presence/presence-seeds/:id/owner-requests/:requestId/triage] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * GET /api/admin/directory-presence/presence-seeds/:id/demo-window
 *
 * Active in-store demo window (null when none) plus recent windows (migration 317).
 */
router.get('/presence-seeds/:id/demo-window', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const [active, windows] = await Promise.all([
      DirectoryPresenceSeedService.getActiveDemoWindow(req.params.id),
      DirectoryPresenceSeedService.listDemoWindows(req.params.id),
    ]);
    res.json({ success: true, active, windows });
  } catch (error) {
    logger.error('[GET /api/admin/directory-presence/presence-seeds/:id/demo-window] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

const demoWindowSchema = z.object({
  durationMinutes: z.number().int().min(5).max(120),
});

/**
 * POST /api/admin/directory-presence/presence-seeds/:id/demo-window
 *
 * Start an in-store demo window. Expires automatically at durationMinutes.
 */
router.post('/presence-seeds/:id/demo-window', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const parsed = demoWindowSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'validation_error', details: parsed.error.flatten() });
    }
    const ctx = { actorId: (req as any).user?.id, actorType: 'user' as const };
    const result = await DirectoryPresenceSeedService.startDemoWindow(
      req.params.id,
      parsed.data.durationMinutes,
      ctx,
    );
    res.json({ success: true, ...result });
  } catch (error) {
    if ((error as Error).message === 'seed_not_found') {
      return res.status(404).json({ error: 'seed_not_found' });
    }
    if ((error as Error).message === 'demo_window_active') {
      return res.status(409).json({ error: 'demo_window_active' });
    }
    logger.error('[POST /api/admin/directory-presence/presence-seeds/:id/demo-window] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * POST /api/admin/directory-presence/presence-seeds/:id/demo-window/stop
 *
 * Stop the active demo window early. Expiry needs no call; the window
 * closes on its own at demo_window_expected_end_at.
 */
router.post('/presence-seeds/:id/demo-window/stop', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const ctx = { actorId: (req as any).user?.id, actorType: 'user' as const };
    const result = await DirectoryPresenceSeedService.stopDemoWindow(req.params.id, ctx);
    res.json({ success: true, ...result });
  } catch (error) {
    if ((error as Error).message === 'demo_window_not_active') {
      return res.status(409).json({ error: 'demo_window_not_active' });
    }
    logger.error('[POST /api/admin/directory-presence/presence-seeds/:id/demo-window/stop] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * POST /api/admin/directory-presence/presence-seeds/:id/demo-storefront
 *
 * Generate a seed-preview storefront for a PB-08-eligible seed
 * (docs/LocalBiz/SEED_PREVIEW_STOREFRONT_SPEC.md §3). Idempotent — a live
 * preview returns { existing: true } rather than duplicating.
 */
router.post('/presence-seeds/:id/demo-storefront', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const { default: demoTenantService } = await import('../services/DemoTenantService');
    const result = await demoTenantService.createFromSeed(req.params.id, {
      createdBy: (req as any).user?.id,
    });
    if (!result.ok) {
      const status = result.code === 'seed_not_found' ? 404 : 409;
      return res.status(status).json({ error: result.code, message: result.reason });
    }

    // §6b — log the preview generation as a seed touch (best-effort).
    if (!result.existing) {
      try {
        await DirectoryPresenceSeedService.addOutreachTouch(req.params.id, {
          channel: 'other',
          notes: `preview_storefront_generated tenant_id=${result.tenantId} url=${result.storefrontUrl}`,
        }, { actorId: (req as any).user?.id, actorType: 'user' });
      } catch (touchErr) {
        logger.warn('[POST demo-storefront] touch log failed (non-fatal)', undefined, {
          error: { name: (touchErr as any)?.name || 'Error', message: String(touchErr) },
        });
      }
    }

    const { ok, code: _code, reason: _reason, ...data } = result as any;
    res.status(result.existing ? 200 : 201).json({ success: true, ...data });
  } catch (error) {
    logger.error('[POST /api/admin/directory-presence/presence-seeds/:id/demo-storefront] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * GET /api/admin/directory-presence/presence-seeds/:id/demo-storefront
 *
 * Preview status for the seed-page/campaign UI: PB-08 eligibility plus any
 * live preview's URL/expiry/extension state.
 */
router.get('/presence-seeds/:id/demo-storefront', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const { default: demoTenantService } = await import('../services/DemoTenantService');
    const status = await demoTenantService.getSeedPreviewStatus(req.params.id);
    if (!status.found) {
      return res.status(404).json({ error: 'seed_not_found' });
    }
    res.json({ success: true, ...status });
  } catch (error) {
    logger.error('[GET /api/admin/directory-presence/presence-seeds/:id/demo-storefront] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * POST /api/admin/directory-presence/presence-seeds/:id/demo-storefront/expire
 *
 * Retire the live preview now — same end state as natural expiry (§5e).
 */
router.post('/presence-seeds/:id/demo-storefront/expire', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const { default: demoTenantService } = await import('../services/DemoTenantService');
    const status = await demoTenantService.getSeedPreviewStatus(req.params.id);
    if (!status.found) {
      return res.status(404).json({ error: 'seed_not_found' });
    }
    if (!status.preview) {
      return res.status(409).json({ error: 'no_live_preview' });
    }
    const result = await demoTenantService.expireDemoTenant(status.preview.tenantId);
    res.json({ success: result.expired, reason: result.reason });
  } catch (error) {
    logger.error('[POST /api/admin/directory-presence/presence-seeds/:id/demo-storefront/expire] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * POST /api/admin/directory-presence/presence-seeds/:id/demo-storefront/extend
 *
 * Extend the live preview +7 days per call, max 2 extensions, 28-day hard
 * cap from creation (D-4).
 */
router.post('/presence-seeds/:id/demo-storefront/extend', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const { default: demoTenantService } = await import('../services/DemoTenantService');
    const result = await demoTenantService.extendSeedPreview(req.params.id);
    if (!result.ok) {
      const status = result.code === 'seed_not_found' ? 404 : 409;
      return res.status(status).json({ error: result.code, message: result.reason, extensionsUsed: result.extensionsUsed, expiresAt: result.expiresAt });
    }
    res.json({ success: true, expiresAt: result.expiresAt, extensionsUsed: result.extensionsUsed });
  } catch (error) {
    logger.error('[POST /api/admin/directory-presence/presence-seeds/:id/demo-storefront/extend] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * POST /api/admin/directory/presence-seeds/:id/touches/:touchId/recording
 *
 * Attach (or replace) a call recording on an existing touch (migration 295).
 * Recordings usually land after the touch is logged, so this is a separate
 * write from the touch POST.
 */
const touchRecordingSchema = z.object({
  recordingUrl: z.string().min(1).max(2000),
  recordingDurationSeconds: z.number().int().nonnegative().optional(),
  recordingProvider: z.string().max(40).optional(),
});

router.post('/presence-seeds/:id/touches/:touchId/recording', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const parsed = touchRecordingSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'validation_error', details: parsed.error.flatten() });
    }
    const result = await DirectoryPresenceSeedService.attachTouchRecording(
      req.params.id,
      req.params.touchId,
      parsed.data,
      { actorId: (req as any).user?.id, actorType: 'user' as const },
    );
    res.json({ success: true, touchId: result.id });
  } catch (error) {
    if ((error as Error).message === 'touch_not_found') {
      return res.status(404).json({ error: 'touch_not_found' });
    }
    logger.error('[POST /api/admin/directory/presence-seeds/:id/touches/:touchId/recording] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * GET /api/admin/directory/presence-seeds/:id/touches
 *
 * List outreach touches for a seed, newest first.
 */
router.get('/presence-seeds/:id/touches', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const touches = await DirectoryPresenceSeedService.listOutreachTouches(req.params.id);
    res.json({ success: true, touches });
  } catch (error) {
    logger.error('[GET /api/admin/directory/presence-seeds/:id/touches] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** GET /api/admin/directory/presence-seeds — list seeds */
router.get('/presence-seeds', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const seedBatch = req.query.seedBatch as string | undefined;
    const status = req.query.status as string | undefined;
    const city = req.query.city as string | undefined;
    const state = req.query.state as string | undefined;
    const category = req.query.category as string | undefined;
    const identityConfidence = req.query.identityConfidence as string | undefined;
    const categoryFit = req.query.categoryFit as string | undefined;
    const hasClaimToken = req.query.hasClaimToken as string | undefined;
    const outreachState = req.query.outreachState as string | undefined;

    const seeds = await DirectoryPresenceSeedService.listSeeds({
      seedBatch,
      status,
      city,
      state,
      category,
      identityConfidence,
      categoryFit,
      hasClaimToken,
      outreachState,
    });
    res.json({ success: true, seeds });
  } catch (error) {
    logger.error('[GET /api/admin/directory/presence-seeds] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * GET /api/admin/directory/presence-seeds/announce-queue
 *
 * Four-Act cascade announce queue (migration 348): published/invited seeds
 * with an `announce_scheduled` marker and no `announce_delivered` marker,
 * oldest-first by published_at. The predicate is marker-based, not
 * outreach_state-based — `owner_contacted` covers voicemail/no-answer too.
 */
router.get('/presence-seeds/announce-queue', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const limit = parseInt(String(req.query.limit ?? ''), 10) || 100;
    const offset = parseInt(String(req.query.offset ?? ''), 10) || 0;
    const rawState = String(req.query.state ?? 'pending');
    const state =
      rawState === 'announced' || rawState === 'all' ? rawState : 'pending';
    const str = (v: unknown) =>
      typeof v === 'string' && v.trim() ? v.trim() : undefined;
    const result = await SeedAnnounceService.listQueue({
      limit,
      offset,
      state,
      category: str(req.query.category),
      city: str(req.query.city),
      usState: str(req.query.usState),
    });
    res.json({
      success: true,
      queue: result.rows,
      total: result.total,
      categories: result.categories,
      markets: result.markets,
    });
  } catch (error) {
    logger.error('[GET /api/admin/directory/presence-seeds/announce-queue] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

const announceDeliveredSchema = z.object({
  channel: z.enum([
    'call', 'whatsapp', 'messenger', 'social_dm', 'email', 'sms',
    'mail', 'form', 'referral', 'visit', 'other',
  ]).optional(),
  notes: z.string().max(4000).optional(),
  verification_results: z.array(z.record(z.string(), z.any())).optional(),
});

/**
 * POST /api/admin/directory/presence-seeds/:id/announce-delivered
 *
 * Record the announce as delivered (writes the `announce_delivered` marker).
 * Idempotent. `verification_results` carries the C3/C4 capture for
 * campaign-less seeds (spec §11 B4).
 */
router.post('/presence-seeds/:id/announce-delivered', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const parsed = announceDeliveredSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: 'validation_error', details: parsed.error.flatten() });
    }
    const result = await SeedAnnounceService.markDelivered(
      req.params.id,
      {
        channel: parsed.data.channel,
        notes: parsed.data.notes,
        verificationResults: parsed.data.verification_results,
      },
      {
        actorType: 'user',
        actorId: (req as any).user?.userId || (req as any).user?.id,
        ip: req.ip,
        userAgent: req.get('User-Agent'),
      },
    );
    if (!result.delivered && result.reason === 'seed_not_found') {
      return res.status(404).json({ error: 'seed_not_found' });
    }
    res.json({ success: true, ...result });
  } catch (error) {
    logger.error('[POST /api/admin/directory/presence-seeds/:id/announce-delivered] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * GET /api/admin/directory/presence-seeds/:id/announce-email-draft
 *
 * Returns reachable contact channels + a pre-filled announce email draft
 * (auto-minting a claim token if none is active) for the operator modal.
 */
router.get('/presence-seeds/:id/announce-email-draft', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const draft = await SeedAnnounceService.getAnnounceEmailDraft(req.params.id, {
      actorType: 'user',
      actorId: (req as any).user?.userId || (req as any).user?.id,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
    });
    if (!draft) {
      return res.status(404).json({ error: 'seed_not_found' });
    }
    res.json({ success: true, draft });
  } catch (error) {
    logger.error('[GET /api/admin/directory/presence-seeds/:id/announce-email-draft] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

const sendAnnounceEmailSchema = z.object({
  to: z.string().trim().email(),
  subject: z.string().trim().min(1).max(300),
  body: z.string().trim().min(1).max(10000),
  test: z.boolean().optional(),
  followUp: z.boolean().optional(),
});

/**
 * POST /api/admin/directory/presence-seeds/:id/announce-email
 *
 * Operator-triggered announce email: sends via emailService and records
 * `announce_delivered` (channel: 'email').
 */
router.post('/presence-seeds/:id/announce-email', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const parsed = sendAnnounceEmailSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: 'validation_error', details: parsed.error.flatten() });
    }
    const result = await SeedAnnounceService.sendAnnounceEmail(
      req.params.id,
      parsed.data,
      {
        actorType: 'user',
        actorId: (req as any).user?.userId || (req as any).user?.id,
        ip: req.ip,
        userAgent: req.get('User-Agent'),
      },
    );
    if (!result.sent && result.reason === 'seed_not_found') {
      return res.status(404).json({ error: 'seed_not_found' });
    }
    if (!result.sent && result.reason === 'already_delivered') {
      return res.status(409).json({ error: 'already_delivered' });
    }
    res.json({ success: true, ...result });
  } catch (error) {
    logger.error('[POST /api/admin/directory/presence-seeds/:id/announce-email] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * GET /api/admin/directory/presence-seeds/cascade-cohort
 *
 * Cohort funnel measurement for the Four-Act cascade. Filter by seed batch or
 * an explicit seed-id list (comma-separated). Cohort 1 is 20 prospects.
 */
router.get('/presence-seeds/cascade-cohort', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const seedBatch = (req.query.seedBatch as string | undefined)?.trim() || undefined;
    const seedIds = (req.query.seedIds as string | undefined)
      ?.split(',')
      .map((id) => id.trim())
      .filter(Boolean);
    if (!seedBatch && (!seedIds || seedIds.length === 0)) {
      return res.status(400).json({ error: 'cohort_filter_required' });
    }
    const summary = await SeedCascadeCohortService.getCohortSummary({ seedBatch, seedIds });
    res.json({ success: true, cohort: summary });
  } catch (error) {
    logger.error('[GET /api/admin/directory/presence-seeds/cascade-cohort] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * GET /api/admin/directory/presence-seeds/cascade-batch?seedIds=a,b,c
 *
 * Batch cascade summaries for the PG VAST board (one request for the
 * proving ground's seeded prospects).
 */
router.get('/presence-seeds/cascade-batch', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const seedIds = (req.query.seedIds as string | undefined)
      ?.split(',')
      .map((id) => id.trim())
      .filter(Boolean);
    if (!seedIds || seedIds.length === 0) {
      return res.status(400).json({ error: 'seed_ids_required' });
    }
    const summaries = await SeedCascadeService.getSummaries(seedIds);
    res.json({ success: true, summaries });
  } catch (error) {
    logger.error('[GET /api/admin/directory/presence-seeds/cascade-batch] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * GET /api/admin/directory/presence-seeds/:id/cascade
 *
 * Per-prospect four-act position + act-3 gate summary. Reads the seed touch
 * ledger, linked campaign outreach logs, gallery events, and tagged scans.
 */
router.get('/presence-seeds/:id/cascade', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const summary = await SeedCascadeService.getSummary(req.params.id);
    if (!summary) return res.status(404).json({ error: 'seed_not_found' });
    res.json({ success: true, cascade: summary });
  } catch (error) {
    logger.error('[GET /api/admin/directory/presence-seeds/:id/cascade] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * GET /api/admin/directory-presence/attribute-definitions?category=<name>
 *
 * Predefined attribute chips for the seed editor's attribute picker
 * (migration 268). Universal definitions always return; category-specific
 * definitions are included when the category name (case-insensitive) or its
 * platform_categories slug appears in applies_to_categories.
 */
router.get('/attribute-definitions', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const all = req.query.all === 'true';
    const category = (req.query.category as string | undefined)?.trim() || null;
    const definitions = all
      ? await DirectoryPresenceSeedService.listAllAttributeDefinitions()
      : await DirectoryPresenceSeedService.listAttributeDefinitions(category);
    res.json({ success: true, definitions });
  } catch (error) {
    logger.error('[GET /api/admin/directory-presence/attribute-definitions] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

const attributeDefinitionCreateSchema = z.object({
  attributeKey: z.string().min(1).max(64).regex(/^[a-z0-9_]+$/, 'lowercase letters, numbers, underscores only'),
  label: z.string().min(1).max(100),
  groupKey: z.enum(['payments', 'accessibility', 'ownership', 'service_options', 'certifications', 'product_lines', 'other']),
  appliesToCategories: z.array(z.string().min(1).max(100)).max(50).nullable().optional(),
  defaultSourcePlatform: z.string().max(32).nullable().optional(),
  sortOrder: z.number().int().min(0).max(9999).optional(),
});

const attributeDefinitionUpdateSchema = z.object({
  label: z.string().min(1).max(100).optional(),
  groupKey: z.enum(['payments', 'accessibility', 'ownership', 'service_options', 'certifications', 'product_lines', 'other']).optional(),
  appliesToCategories: z.array(z.string().min(1).max(100)).max(50).nullable().optional(),
  defaultSourcePlatform: z.string().max(32).nullable().optional(),
  sortOrder: z.number().int().min(0).max(10000).optional(),
  isActive: z.boolean().optional(),
});

/** POST /api/admin/directory-presence/attribute-definitions — create/reactivate a preset */
router.post('/attribute-definitions', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const validation = attributeDefinitionCreateSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ error: 'validation_error', details: validation.error.issues });
    }
    // Product-line vocabulary contract: everything downstream (tenant settings
    // writeback, search relevance, place-page rendering) identifies carried
    // product lines by the carries_ prefix.
    if (validation.data.groupKey === 'product_lines'
        && !validation.data.attributeKey.startsWith('carries_')) {
      return res.status(400).json({
        error: 'validation_error',
        details: [{ message: 'product_lines keys must start with carries_' }],
      });
    }
    const definition = await DirectoryPresenceSeedService.createAttributeDefinition(validation.data);
    res.json({ success: true, definition: definition });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'validation_error', details: error.issues });
    }
    if (error instanceof HttpError) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    logger.error('[POST /api/admin/directory-presence/attribute-definitions] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(error?.message?.includes('attribute_key') ? 400 : 500).json({ error: error?.message || 'internal_error' });
  }
});

/** PATCH /api/admin/directory-presence/attribute-definitions/:id — update a definition */
router.patch('/attribute-definitions/:id', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const validation = attributeDefinitionUpdateSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ error: 'validation_error', details: validation.error.issues });
    }
    await DirectoryPresenceSeedService.updateAttributeDefinition(req.params.id, validation.data);
    res.json({ success: true });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'validation_error', details: error.issues });
    }
    logger.error('[PATCH /api/admin/directory-presence/attribute-definitions/:id] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** DELETE /api/admin/directory-presence/attribute-definitions/:id — delete a preset */
router.delete('/attribute-definitions/:id', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    await DirectoryPresenceSeedService.deleteAttributeDefinition(req.params.id);
    res.json({ success: true });
  } catch (error) {
    logger.error('[DELETE /api/admin/directory-presence/attribute-definitions/:id] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * GET /api/admin/directory-presence/presence-seeds/:id/attribute-suggestions
 *
 * Sourced attribute suggestions for a seed, mined from intelligence audits
 * (gold-standard scans, business audits, intelligence discovery) linked to
 * the seed's campaigns or sharing its category. Each suggestion carries the
 * analyst-recorded evidence (source platform + URL + as_of).
 */
router.get('/presence-seeds/:id/attribute-suggestions', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const result = await DirectoryPresenceSeedService.listAttributeSuggestions(id);
    res.json({ success: true, ...result });
  } catch (error) {
    logger.error('[GET /api/admin/directory-presence/presence-seeds/:id/attribute-suggestions] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * GET /api/admin/directory-presence/presence-seeds/seo-preview?campaignId=<id>
 *
 * Compose the SEO packet (meta title, description, keywords, secondary
 * categories, same_as) the campaign's audits would contribute to a seed —
 * full lane from business_analysis, partial lane from a reachable
 * category_identification audit — without creating anything. The manual Create Seed
 * form prefills its SEO Enrichment section from this when the operator loads
 * a campaign prospect (or a queue entry with a source campaign). Declared
 * before /presence-seeds/:id so 'seo-preview' is not swallowed as an id.
 */
router.get('/presence-seeds/seo-preview', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const campaignId = (req.query.campaignId as string | undefined)?.trim();
    if (!campaignId) {
      return res.status(400).json({ error: 'campaignId_required' });
    }
    const preview = await DirectoryPresenceSeedService.previewCampaignSeo(campaignId);
    if (!preview) return res.status(404).json({ error: 'campaign_not_found' });
    res.json({ success: true, ...preview });
  } catch (error: any) {
    logger.error('[GET /api/admin/directory/presence-seeds/seo-preview] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * GET /api/admin/directory-presence/presence-seeds/identity-packet?campaignId=<id>
 *
 * Assemble the source-scored Identity Packet for a business-scope campaign:
 * the per-field evidence ledger, identity + operational-recency scores, hard
 * vetoes, QC signals, and a Push/Wait recommendation band. Advisory only —
 * the operator decides whether to push the draft seed. Declared before
 * /presence-seeds/:id so 'identity-packet' is not swallowed as an id.
 */
router.get('/presence-seeds/identity-packet', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const campaignId = (req.query.campaignId as string | undefined)?.trim();
    if (!campaignId) {
      return res.status(400).json({ error: 'campaignId_required' });
    }
    const packet = await IdentityPacketService.buildForCampaign(campaignId);
    res.json({ success: true, packet });
  } catch (error: any) {
    logger.error('[GET /api/admin/directory-presence/presence-seeds/identity-packet] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * POST /api/admin/directory-presence/presence-seeds/identity-packet/decision
 *
 * Persist the operator's seed decision for a campaign — 'wait' records that
 * the operator chose not to seed yet; 'clear' retracts a recorded decision.
 * Advisory only: it never blocks Push. The rebuilt packet is returned so the
 * Identity tab re-renders with the stored decision. Declared before
 * /presence-seeds/:id so 'identity-packet' is not swallowed as an id.
 */
const seedDecisionSchema = z.object({
  campaignId: z.string().min(1).max(255),
  decision: z.enum(['wait', 'clear']),
});

router.post('/presence-seeds/identity-packet/decision', requirePlatformStaff, async (req: Request, res: Response) => {
  const parsed = seedDecisionSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res.status(400).json({ error: 'invalid_input', details: parsed.error.flatten() });
  }
  try {
    const by = (req as any).user?.userId || (req as any).user?.id || null;
    const seedDecision = await IdentityPacketService.setSeedDecision(
      parsed.data.campaignId,
      parsed.data.decision,
      by,
    );
    const packet = await IdentityPacketService.buildForCampaign(parsed.data.campaignId);
    res.json({ success: true, seedDecision, packet });
  } catch (error: any) {
    logger.error('[POST /api/admin/directory-presence/presence-seeds/identity-packet/decision] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * POST /api/admin/directory-presence/presence-seeds/identity-evidence
 *
 * Record an operator-entered source on the Identity Packet ledger (see
 * IdentityEvidenceService). Rows are shared across the campaign's business
 * prospect group. A row may corroborate identity fields and/or carry the
 * owner's name/phone/email for owner outreach. Declared before
 * /presence-seeds/:id so 'identity-evidence' is not swallowed as an id.
 */
const identityEvidenceSchema = z.object({
  campaignId: z.string().min(1).max(255),
  sourceName: z.string().min(1).max(200),
  sourceUrl: z.string().max(1000).optional().nullable(),
  tier: z.enum(IDENTITY_SOURCE_TIERS as unknown as [string, ...string[]]).optional(),
  evidenceState: z.enum(IDENTITY_EVIDENCE_STATES as unknown as [string, ...string[]]).optional(),
  corroborates: z.array(z.enum(IDENTITY_FIELD_KEYS as unknown as [string, ...string[]])).max(8).optional(),
  ownerName: z.string().max(255).optional().nullable(),
  ownerPhone: z.string().max(40).optional().nullable(),
  ownerEmail: z.string().max(255).optional().nullable(),
  accessedAt: z.string().max(40).optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
});

router.post('/presence-seeds/identity-evidence', requirePlatformStaff, async (req: Request, res: Response) => {
  const parsed = identityEvidenceSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res.status(400).json({ error: 'invalid_input', details: parsed.error.flatten() });
  }
  try {
    const evidence = await IdentityEvidenceService.create({
      ...parsed.data,
      tier: parsed.data.tier as any,
      evidenceState: parsed.data.evidenceState as any,
      corroborates: parsed.data.corroborates as any,
      createdBy: (req as any).user?.userId || (req as any).user?.id || null,
    });
    const packet = await IdentityPacketService.buildForCampaign(parsed.data.campaignId);
    res.json({ success: true, evidence, packet });
  } catch (error: any) {
    if (String(error?.message ?? '').startsWith('evidence_empty')) {
      return res.status(400).json({ error: 'evidence_empty' });
    }
    logger.error('[POST /api/admin/directory-presence/presence-seeds/identity-evidence] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * DELETE /api/admin/directory-presence/presence-seeds/identity-evidence/:id
 *
 * Retract an operator-entered source (typo, wrong business) and the provenance
 * rows it mirrored in. The packet is returned so the Identity tab re-renders
 * the corrected scores.
 */
router.delete('/presence-seeds/identity-evidence/:id', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const removed = await IdentityEvidenceService.remove(req.params.id);
    if (!removed) return res.status(404).json({ error: 'not_found' });
    const campaignId = (req.query.campaignId as string | undefined)?.trim();
    const packet = campaignId ? await IdentityPacketService.buildForCampaign(campaignId) : null;
    res.json({ success: true, packet });
  } catch (error: any) {
    logger.error('[DELETE /api/admin/directory-presence/presence-seeds/identity-evidence/:id] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** GET /api/admin/directory/presence-seeds/by-campaign/:campaignId
 *  Reverse lookup: list all presence seeds spawned from / linked to a
 *  campaign (via directory_seed_campaign_links). Powers the campaign
 *  overview "Spawned Place Listings" section so an operator can re-open
 *  a seed created via the audit tab's "Add to place listing" action on
 *  a later visit. Registered before /presence-seeds/:id so 'by-campaign'
 *  is not swallowed as an id. */
router.get('/presence-seeds/by-campaign/:campaignId', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const { campaignId } = req.params;
    const seeds = await DirectorySeedCampaignLinkService.listSeedsForCampaign(campaignId);
    res.json({ success: true, seeds });
  } catch (error: any) {
    logger.error('[GET /api/admin/directory/presence-seeds/by-campaign/:campaignId] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** GET /api/admin/directory/presence-seeds/templated-descriptions
 *  Worklist: live seeds whose listing description is still the composer's
 *  deterministic template. Each row carries the seed's linked campaigns
 *  (with real-audit flags) so the operator can spawn a business-scope
 *  campaign (POST /:id/spawn-campaign), run the business_analysis audit
 *  there, and let the post-audit resharpen write the enriched copy.
 *  Registered before /presence-seeds/:id so the subpath is not swallowed. */
router.get('/presence-seeds/templated-descriptions', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const seeds = await DirectoryPresenceSeedService.listTemplatedDescriptionSeeds({
      status: req.query.status as string | undefined,
      city: req.query.city as string | undefined,
      state: req.query.state as string | undefined,
      category: req.query.category as string | undefined,
      seedBatch: req.query.seedBatch as string | undefined,
      pgCampaignId: req.query.pgCampaignId as string | undefined,
    });
    res.json({ success: true, seeds });
  } catch (error: any) {
    logger.error('[GET /api/admin/directory/presence-seeds/templated-descriptions] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** GET /api/admin/directory/presence-seeds/owner-invite-status?seedId=&batchId=&campaignId= — invite-email tracking for the shared operator modal */
router.get('/presence-seeds/owner-invite-status', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const { seedId, batchId, campaignId } = req.query as any;
    let where = '1=1';
    const params: any[] = [];
    if (seedId) { params.push(seedId); where = `dps.id = $${params.length}`; }
    else if (batchId) { params.push(batchId); where = `dps.seed_batch = $${params.length}`; }
    else if (campaignId) { params.push(campaignId); where = `dps.id IN (SELECT seed_id FROM directory_seed_campaign_links WHERE campaign_id = $${params.length})`; }
    const rows = await prisma.$queryRawUnsafe<any[]>(`
      SELECT dps.id, dl.business_name, dl.slug, dps.status, dps.owner_email, dps.claimed_at,
             dps.invite_email_sent_at, dps.invite_email_sent_to,
             EXISTS (SELECT 1 FROM directory_claim_tokens dct WHERE dct.seed_id = dps.id AND dct.consumed_at IS NULL AND dct.expires_at > now()) AS has_live_token
      FROM directory_presence_seeds dps
      LEFT JOIN directory_listings_list dl ON dl.id = dps.listing_id
      WHERE ${where} AND dps.status IN ('published','invited')
      ORDER BY dps.invite_email_sent_at DESC NULLS LAST LIMIT 200
    `, ...params);
    const summary = {
      total: rows.length,
      sent: rows.filter((r) => r.invite_email_sent_at).length,
      claimable: rows.filter((r) => r.owner_email && !r.claimed_at && !r.invite_email_sent_at).length,
      noEmail: rows.filter((r) => !r.owner_email && !r.claimed_at).length,
      claimed: rows.filter((r) => r.claimed_at).length,
    };
    res.json({ summary, rows });
  } catch (error: any) {
    logger.error('[GET owner-invite-status] Error:', undefined, { error: { message: error?.message || String(error) } });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** GET /api/admin/directory/presence-seeds/:id — seed detail */
router.get('/presence-seeds/:id', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    await refreshSeedFidelityQuietly(id, 'GET /api/admin/directory/presence-seeds/:id');
    const detail = await DirectoryPresenceSeedService.getSeed(id);
    if (!detail) return res.status(404).json({ error: 'seed_not_found' });

    // Report readiness — operator confidence for the free intel report.
    // auditLane 'full' ⇔ a real business_analysis audit is reachable via
    // the link family (the only input a robust report needs — the
    // resharpen fires a report refresh automatically); 'partial' = scan
    // audits only. fullAuditRequestedAt carries the prospect's
    // "request the full audit" hand-raise — claim-pitch ammunition.
    const { SeedReportEvidenceService } = await import(
      '../services/intelligence/SeedReportEvidenceService.js'
    );
    const { SeedIntelligenceReportService } = await import(
      '../services/intelligence/SeedIntelligenceReportService.js'
    );
    const evidenceService = SeedReportEvidenceService.getInstance();
    const [auditLane, fullAuditRequest, versions] = await Promise.all([
      evidenceService.resolveSeedAuditLane(id),
      evidenceService.getLatestFullAuditRequest(id),
      SeedIntelligenceReportService.getInstance().listReportVersions(id).catch(() => []),
    ]);
    const latestReport = versions[0] ?? null;

    res.json({
      success: true,
      ...detail,
      auditLane,
      latestReport: latestReport
        ? {
            version: latestReport.version,
            status: latestReport.status,
            generatedAt: latestReport.generated_at,
            publishedAt: latestReport.published_at,
          }
        : null,
      fullAuditRequestedAt: fullAuditRequest?.requested_at ?? null,
    });
  } catch (error) {
    logger.error('[GET /api/admin/directory/presence-seeds/:id] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** POST /api/admin/directory/presence-seeds — create seed */
router.post('/presence-seeds', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const validation = createSeedSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ error: 'validation_error', details: validation.error.issues });
    }

    const input = validation.data;
    const seed = await DirectoryPresenceSeedService.createSeed({
      businessName: input.businessName,
      address: input.address,
      city: input.city,
      state: input.state,
      zipCode: input.zipCode,
      phone: input.phone,
      website: input.website || undefined,
      primaryCategory: input.primaryCategory,
      secondaryCategories: input.secondaryCategories,
      latitude: input.latitude,
      longitude: input.longitude,
      snapEbtReported: input.snapEbtReported,
      snapEbtAsOf: input.snapEbtAsOf ? new Date(input.snapEbtAsOf) : undefined,
      snapEbtSource: input.snapEbtSource,
      snapEbtSourceName: input.snapEbtSourceName,
      deliveryOffered: input.deliveryOffered,
      pickupOffered: input.pickupOffered,
      fulfillmentAsOf: input.fulfillmentAsOf ? new Date(input.fulfillmentAsOf) : undefined,
      // Operator-entered fulfillment defaults to 'ops_review' provenance.
      fulfillmentSource:
        input.fulfillmentSource ??
        (input.deliveryOffered != null || input.pickupOffered != null ? 'ops_review' : undefined),
      fulfillmentSourceName: input.fulfillmentSourceName,
      attributes: input.attributes,
      description: input.description,
      keywords: input.keywords,
      sameAs: input.sameAs,
      seoEnrichment: input.seoEnrichment,
      seedBatch: input.seedBatch,
      identityConfidence: input.identityConfidence,
      categoryFit: input.categoryFit,
      notes: input.notes,
      slug: input.slug || undefined,
      businessHours: input.businessHours,
      provenance: input.provenance?.map((p) => ({
        fieldKey: p.fieldKey,
        value: p.value,
        sourceName: p.sourceName,
        sourceUrl: p.sourceUrl,
        accessedAt: p.accessedAt ? new Date(p.accessedAt) : undefined,
        confidence: p.confidence,
        showOnPublic: p.showOnPublic,
      })),
    }, {
      actorType: 'user',
      actorId: (req as any).user?.id,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
    } as any);

    res.status(201).json({ success: true, seed });
  } catch (error) {
    logger.error('[POST /api/admin/directory/presence-seeds] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** POST /api/admin/directory/presence-seeds/:id/publish — publish listing */
router.post('/presence-seeds/:id/publish', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const ctx = {
      actorType: 'user' as const,
      actorId: (req as any).user?.id,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
    };
    await DirectoryPresenceSeedService.publishSeed(id, ctx as any);

    // ★ Seed Outreach Courtesy Window: seeds are now parked in 'draft' at
    // creation (operator QC gate), so the courtesy-window trigger fires here
    // on operator publish instead. Scoped to seeds with a primary campaign
    // link (the "Add to place listing" / spawn-campaign paths) — batch and
    // non-campaign seeds stay quiet. Idempotent by seed_id; fire-and-forget.
    try {
      const links = await DirectorySeedCampaignLinkService.listLinks(id);
      const primary = links.find((l) => l.linkRole === 'primary');
      if (primary) {
        await SeedOutreachTriggerService.getInstance().onSeedCreated({
          campaignId: primary.campaignId,
          seedId: id,
          ctx,
        });
      } else {
        // Four-Act cascade (migration 348): campaign-less seeds still get an
        // announce marker on the canonical seed touch ledger. The queue reads
        // the marker, not outreach_state.
        const announce = await SeedAnnounceService.scheduleForSeed(id, ctx);
        if (!announce.scheduled && announce.reason !== 'already_scheduled') {
          logger.info('SeedAnnounceService.scheduleForSeed skipped on publish', undefined, {
            seedId: id,
            reason: announce.reason,
            missingRequired: announce.missingRequired,
          });
        }
      }
    } catch (err) {
      logger.warn('SeedOutreachTriggerService.onSeedCreated failed on publish', undefined, {
        seedId: id,
        error: err instanceof Error ? err.message : String(err),
      });
    }

    res.json({ success: true });
  } catch (error: any) {
    if (error?.message === 'seed_not_found') return res.status(404).json({ error: 'seed_not_found' });
    if (error?.message === 'seed_already_claimed') return res.status(409).json({ error: 'seed_already_claimed' });
    if (String(error?.message).startsWith('seed_not_publishable:')) {
      return res.status(409).json({
        error: 'seed_not_publishable',
        blockers: String(error.message).split(':')[1]?.split(',') ?? [],
      });
    }
    logger.error('[POST /api/admin/directory/presence-seeds/:id/publish] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** POST /api/admin/directory/presence-seeds/:id/invite — mint claim token (group-aware: volunteered group mints all unclaimed members + one grouped send) */
router.post('/presence-seeds/:id/invite', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const expiresInDays = parseInt(req.body?.expiresInDays as string) || 90;
    const ctx = {
      actorType: 'user',
      actorId: (req as any).user?.id,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
    } as any;
    // §7.2 — grouped seed + shared bound_email: mint/refresh tokens for all
    // unclaimed members and emit the single grouped send. Ungrouped seeds
    // fall through to the per-seed mint unchanged.
    const grouped = await DirectoryPresenceSeedService.inviteSeedGroupAware(id, expiresInDays, ctx);
    if (grouped.grouped) {
      return res.status(201).json({
        success: true,
        grouped: true,
        emailedTo: grouped.emailedTo,
        sendSuppressed: grouped.sendSuppressed === true,
        minted: grouped.minted,
        token: grouped.seedToken?.token,
        shortCode: grouped.seedToken?.shortCode,
        expiresAt: grouped.seedToken?.expiresAt,
      });
    }
    const result = await DirectoryPresenceSeedService.inviteSeed(id, expiresInDays, ctx);
    res.status(201).json({ success: true, token: result.token, shortCode: result.shortCode, expiresAt: result.expiresAt });
  } catch (error: any) {
    if (error?.message === 'seed_not_found') return res.status(404).json({ error: 'seed_not_found' });
    if (error?.message === 'seed_already_claimed') return res.status(409).json({ error: 'seed_already_claimed' });
    logger.error('[POST /api/admin/directory/presence-seeds/:id/invite] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** POST /api/admin/directory/presence-seeds/:id/approve — publish, mint, and email claim token */
router.post('/presence-seeds/:id/approve', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const result = await DirectoryPresenceSeedService.approveAndInvite(id, {
      actorType: 'user',
      actorId: (req as any).user?.id,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
    } as any);
    res.json({ success: true, token: result.token, expiresAt: result.expiresAt, claimUrl: result.claimUrl });
  } catch (error: any) {
    if (error?.message === 'seed_not_found') return res.status(404).json({ error: 'seed_not_found' });
    if (error?.message === 'seed_already_claimed') return res.status(409).json({ error: 'seed_already_claimed' });
    logger.error('[POST /api/admin/directory/presence-seeds/:id/approve] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

// On-page banner QR design — stored on the seed's tenant in
// tenant_storefront_qr_settings (the storefront_qr capability module's
// per-tenant style row; no tier gate — operator-authored platform styling).
const bannerQrStyleSchema = z.object({
  // Enable flags — applying a banner design activates styled QR on the
  // tenant's row so it survives claim; tier resolution still governs
  // what renders post-claim.
  qr_enabled: z.boolean().optional(),
  qr_styled_enabled: z.boolean().optional(),
  qr_directory: z.boolean().optional(),
  qr_dot_type: z.string().max(30).optional(),
  qr_corner_type: z.string().max(30).optional(),
  qr_corner_dot_type: z.string().max(30).optional(),
  qr_dot_color: z.string().max(20).optional(),
  qr_corner_color: z.string().max(20).optional(),
  qr_corner_dot_color: z.string().max(20).optional(),
  qr_bg_color: z.string().max(20).optional(),
  qr_custom_colors_enabled: z.boolean().optional(),
  qr_gradient_enabled: z.boolean().optional(),
  qr_gradient_start: z.string().max(20).optional(),
  qr_gradient_end: z.string().max(20).optional(),
  qr_gradient_on_dots: z.boolean().optional(),
  qr_gradient_on_corners: z.boolean().optional(),
  qr_gradient_on_corner_dots: z.boolean().optional(),
  qr_logo: z.boolean().optional(),
  qr_logo_shape: z.string().max(20).optional(),
});

// Seed QR designs — ONE shared design per kit, persisted on the seed
// (directory_presence_seeds.report_qr_style / .claim_qr_style). Stored as the
// camelCase PersistedQrStyle projection the card previews + the cards'
// PNG/postcard downloads consume (@/lib/qr-engine). The report and claim kits
// are independent artifacts, so each has its own row/column.
const seedQrStyleSchema = z.object({
  dotType: z.string().max(30).optional(),
  cornerType: z.string().max(30).optional(),
  cornerDotType: z.string().max(30).optional(),
  dotColor: z.string().max(20).optional(),
  cornerColor: z.string().max(20).optional(),
  cornerDotColor: z.string().max(20).optional(),
  bgColor: z.string().max(20).optional(),
  customColorsEnabled: z.boolean().optional(),
  gradientEnabled: z.boolean().optional(),
  gradientStart: z.string().max(20).optional(),
  gradientEnd: z.string().max(20).optional(),
  gradientOnDots: z.boolean().optional(),
  gradientOnCorners: z.boolean().optional(),
  gradientOnCornerDots: z.boolean().optional(),
  logo: z.boolean().optional(),
  logoShape: z.string().max(20).optional(),
});

const seedLogoSchema = z.object({
  dataUrl: z.string().min(1),
  contentType: z.string().min(1),
});

/** POST /api/admin/directory/presence-seeds/:id/logo — upload the seed tenant's
 *  logo (same storage + profile write as the tenant-facing logo endpoint). The
 *  uploaded logo becomes the business logo everywhere — place page, banner QR,
 *  and post-claim QR surfaces. */
router.post('/presence-seeds/:id/logo', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const validation = seedLogoSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ error: 'validation_error', details: validation.error.issues });
    }
    const { dataUrl, contentType } = validation.data;
    const result = await DirectoryPresenceSeedService.uploadSeedLogo(
      req.params.id,
      dataUrl,
      contentType,
      {
        actorType: 'user',
        actorId: (req as any).user?.id,
        ip: req.ip,
        userAgent: req.get('User-Agent'),
      } as any,
    );
    res.json({ success: true, url: result.logoUrl });
  } catch (error: any) {
    if (error?.message === 'seed_not_found') return res.status(404).json({ error: 'seed_not_found' });
    if (error?.message === 'invalid_content_type') return res.status(400).json({ error: 'invalid_content_type' });
    if (error?.message === 'file_too_large') return res.status(400).json({ error: 'file_too_large' });
    logger.error('[POST /api/admin/directory/presence-seeds/:id/logo] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** GET /api/admin/directory/presence-seeds/:id/banner-qr-style — designer prefill */
router.get('/presence-seeds/:id/banner-qr-style', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const style = await DirectoryPresenceSeedService.getBannerQrStyle(req.params.id);
    res.json({ success: true, style });
  } catch (error: any) {
    logger.error('[GET /api/admin/directory/presence-seeds/:id/banner-qr-style] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** PUT /api/admin/directory/presence-seeds/:id/banner-qr-style — save banner QR design */
router.put('/presence-seeds/:id/banner-qr-style', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const validation = bannerQrStyleSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ error: 'validation_error', details: validation.error.issues });
    }
    await DirectoryPresenceSeedService.updateBannerQrStyle(req.params.id, validation.data, {
      actorType: 'user',
      actorId: (req as any).user?.id,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
    } as any);
    res.json({ success: true });
  } catch (error: any) {
    if (error?.message === 'seed_not_found') return res.status(404).json({ error: 'seed_not_found' });
    logger.error('[PUT /api/admin/directory/presence-seeds/:id/banner-qr-style] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** GET /api/admin/directory/presence-seeds/:id/report-qr-style — designer prefill
 *  for the shared report-delivery QR design (card preview + downloads read it). */
router.get('/presence-seeds/:id/report-qr-style', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const style = await DirectoryPresenceSeedService.getReportQrStyle(req.params.id);
    res.json({ success: true, style });
  } catch (error: any) {
    logger.error('[GET /api/admin/directory/presence-seeds/:id/report-qr-style] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** PUT /api/admin/directory/presence-seeds/:id/report-qr-style — save the shared
 *  report-delivery QR design. Drives every delivery card's preview, QR PNG, and
 *  Postcard PDF. */
router.put('/presence-seeds/:id/report-qr-style', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const validation = seedQrStyleSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ error: 'validation_error', details: validation.error.issues });
    }
    await DirectoryPresenceSeedService.updateReportQrStyle(req.params.id, validation.data, {
      actorType: 'user',
      actorId: (req as any).user?.id,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
    } as any);
    res.json({ success: true });
  } catch (error: any) {
    if (error?.message === 'seed_not_found') return res.status(404).json({ error: 'seed_not_found' });
    logger.error('[PUT /api/admin/directory/presence-seeds/:id/report-qr-style] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** GET /api/admin/directory/presence-seeds/:id/claim-qr-style — designer prefill
 *  for the shared claim-invite QR design (claim kit card preview + downloads). */
router.get('/presence-seeds/:id/claim-qr-style', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const style = await DirectoryPresenceSeedService.getClaimQrStyle(req.params.id);
    res.json({ success: true, style });
  } catch (error: any) {
    logger.error('[GET /api/admin/directory/presence-seeds/:id/claim-qr-style] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** PUT /api/admin/directory/presence-seeds/:id/claim-qr-style — save the shared
 *  claim-invite QR design. Drives every claim variant card's preview, QR PNG,
 *  and Postcard PDF. */
router.put('/presence-seeds/:id/claim-qr-style', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const validation = seedQrStyleSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ error: 'validation_error', details: validation.error.issues });
    }
    await DirectoryPresenceSeedService.updateClaimQrStyle(req.params.id, validation.data, {
      actorType: 'user',
      actorId: (req as any).user?.id,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
    } as any);
    res.json({ success: true });
  } catch (error: any) {
    if (error?.message === 'seed_not_found') return res.status(404).json({ error: 'seed_not_found' });
    logger.error('[PUT /api/admin/directory/presence-seeds/:id/claim-qr-style] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** PATCH /api/admin/directory/presence-seeds/:id/fields — update sourced fields */
router.patch('/presence-seeds/:id/fields', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const validation = updateFieldsSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ error: 'validation_error', details: validation.error.issues });
    }

    const data = validation.data;
    await DirectoryPresenceSeedService.updateFields(
      id,
      {
        snapEbtReported: data.snapEbtReported,
        snapEbtAsOf: data.snapEbtAsOf ? new Date(data.snapEbtAsOf) : data.snapEbtAsOf === null ? null : undefined,
        snapEbtSource: data.snapEbtSource,
        snapEbtSourceName: data.snapEbtSourceName,
        deliveryOffered: data.deliveryOffered,
        pickupOffered: data.pickupOffered,
        fulfillmentAsOf: data.fulfillmentAsOf ? new Date(data.fulfillmentAsOf) : data.fulfillmentAsOf === null ? null : undefined,
        fulfillmentSource:
          data.fulfillmentSource ??
          (data.deliveryOffered !== undefined || data.pickupOffered !== undefined ? 'ops_review' : undefined),
        fulfillmentSourceName: data.fulfillmentSourceName,
        attributes: data.attributes !== undefined ? (data.attributes ?? []) : undefined,
        phone: data.phone,
        whatsapp: data.whatsapp,
        website: data.website,
        businessHours: data.businessHours,
        description: data.description,
        primaryCategory: data.primaryCategory,
        secondaryCategories: data.secondaryCategories,
        address: data.address,
        city: data.city,
        state: data.state,
        zipCode: data.zipCode,
        latitude: data.latitude,
        longitude: data.longitude,
        slug: data.slug || undefined,
      },
      data.provenanceUpdates?.map((p) => ({
        fieldKey: p.fieldKey,
        value: p.value,
        sourceName: p.sourceName,
        sourceUrl: p.sourceUrl,
        accessedAt: p.accessedAt ? new Date(p.accessedAt) : undefined,
        confidence: p.confidence,
        showOnPublic: p.showOnPublic,
      })),
      {
        actorType: 'user',
        actorId: (req as any).user?.id,
        ip: req.ip,
        userAgent: req.get('User-Agent'),
      } as any
    );
    res.json({ success: true });
  } catch (error: any) {
    if (error?.message === 'seed_not_found') return res.status(404).json({ error: 'seed_not_found' });
    if (error?.message === 'description_too_long') return res.status(400).json({ error: 'description_too_long' });
    logger.error('[PATCH /api/admin/directory/presence-seeds/:id/fields] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * POST /api/admin/directory/presence-seeds/:id/resolve-verification
 *
 * Seed-scoped record verification — the cockpit's Verify record modal (the
 * same shared modal the campaign Identity tab uses, mode 'seed'). Verified
 * facts land on the seed's NAP ledger + provenance via
 * DirectoryPresenceSeedService.resolveVerification (the campaign path
 * back-fills a linked seed through the same helper); social/directory
 * profile URLs merge into the listing's same_as; owner contact fields feed
 * the claim-invite binding; the call itself logs a touch.
 */
const resolveSeedVerificationSchema = z.object({
  outcome: z.enum([
    'operational', 'closed', 'closed_temporarily', 'relocated', 'unreachable', 'wrong_business',
  ]),
  verifiedName: z.string().max(500).optional(),
  verifiedPhone: z.string().max(100).optional(),
  verifiedWhatsapp: z.string().max(100).optional(),
  verifiedAddress: z.string().max(500).optional(),
  verifiedCity: z.string().max(255).optional(),
  verifiedState: z.string().max(100).optional(),
  verifiedZip: z.string().max(20).optional(),
  verifiedWebsite: z.string().max(2000).optional(),
  verifiedEmail: z.string().max(255).optional(),
  verifiedCategory: z.string().max(255).optional(),
  verifiedHours: z.record(z.string(), z.any()).optional(),
  verifiedSocialProfiles: z
    .array(z.object({ platform: z.string().max(60), url: z.string().max(2000) }))
    .max(50)
    .optional(),
  verifiedDirectoryProfiles: z
    .array(z.object({ platform: z.string().max(60), url: z.string().max(2000) }).passthrough())
    .max(50)
    .optional(),
  verifiedOwnerName: z.string().max(255).optional(),
  verifiedOwnerPhone: z.string().max(40).optional(),
  verifiedOwnerEmail: z.string().max(255).optional(),
  ownerReceptivity: z.enum(['interested', 'neutral', 'defensive', 'no_answer']).optional(),
  callNotes: z.string().max(4000).optional(),
  reason: z.string().max(2000).optional(),
  channel: z.enum(['call', 'email', 'sms', 'visit', 'other']).optional(),
  // Cascade capture (spec §2.0 Variant A) — the verification contact can carry
  // C2 (announce-by-call), C3 (pain fact), and C4 (follow-up permission).
  announced: z.boolean().optional(),
  painOutcome: z.enum(['not_asked', 'confirmed', 'disputed']).optional(),
  painFactField: z.string().max(120).optional(),
  painFactValue: z.string().max(500).optional(),
  followUpPermission: z.enum(['not_asked', 'yes', 'no']).optional(),
});

router.post('/presence-seeds/:id/resolve-verification', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const validation = resolveSeedVerificationSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ error: 'validation_error', details: validation.error.issues });
    }
    await DirectoryPresenceSeedService.resolveVerification(req.params.id, validation.data, {
      actorType: 'user',
      actorId: (req as any).user?.id,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
    } as any);
    res.json({ success: true });
  } catch (error: any) {
    if (error?.message === 'seed_not_found') return res.status(404).json({ error: 'seed_not_found' });
    logger.error('[POST /api/admin/directory/presence-seeds/:id/resolve-verification] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** PATCH /api/admin/directory/presence-seeds/:id/status — change seed status */
router.patch('/presence-seeds/:id/status', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const validation = updateStatusSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ error: 'validation_error', details: validation.error.issues });
    }

    await DirectoryPresenceSeedService.updateStatus(id, validation.data.status, {
      actorType: 'user',
      actorId: (req as any).user?.id,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
    } as any);
    res.json({ success: true });
  } catch (error: any) {
    if (error?.message === 'seed_not_found') return res.status(404).json({ error: 'seed_not_found' });
    if (error?.message === 'invalid_status') return res.status(400).json({ error: 'invalid_status' });
    // updateStatus delegates 'published' to publishSeed — surface its errors
    // the same way the publish endpoint does.
    if (error?.message === 'seed_already_claimed') return res.status(409).json({ error: 'seed_already_claimed' });
    if (String(error?.message).startsWith('seed_not_publishable:')) {
      return res.status(409).json({
        error: 'seed_not_publishable',
        blockers: String(error.message).split(':')[1]?.split(',') ?? [],
      });
    }
    logger.error('[PATCH /api/admin/directory/presence-seeds/:id/status] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * POST /api/admin/directory/presence-seeds/:id/test-claim
 *
 * Testing-only claim switch — flips a live seed to the full claimed state
 * (org_standing_mode + listing_origin + claim grants) without a claim
 * token or an owner, and reverts back when `claimed:false`. Unlike the
 * bookkeeping-only PATCH /status 'claimed' write, this is the state that
 * actually makes public + tenant surfaces treat the tenant as claimed.
 */
const testClaimSchema = z.object({ claimed: z.boolean() });

router.post('/presence-seeds/:id/test-claim', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const validation = testClaimSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ error: 'validation_error', details: validation.error.issues });
    }

    const result = await DirectoryClaimService.setTestClaimed(id, validation.data.claimed, {
      actorType: 'user',
      actorId: (req as any).user?.id,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
    });
    res.json({ success: true, ...result });
  } catch (error: any) {
    const message = error?.message || 'internal_error';
    if (message === 'seed_not_found') return res.status(404).json({ error: 'seed_not_found' });
    if (message === 'already_claimed') return res.status(409).json({ error: 'already_claimed' });
    if (message === 'seed_not_live') {
      return res.status(409).json({ error: 'seed_not_live', message: 'Only published or invited seeds can be test-claimed' });
    }
    if (message === 'seed_not_claimed') return res.status(409).json({ error: 'seed_not_claimed' });
    if (message === 'real_claim_present') {
      return res.status(409).json({
        error: 'real_claim_present',
        message: 'This seed was claimed by a real owner — the test switch cannot revert it',
      });
    }
    logger.error('[POST /api/admin/directory/presence-seeds/:id/test-claim] Error:', undefined, {
      error: { name: error?.name || 'Error', message },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * PATCH /api/admin/directory/presence-seeds/:id/community-pick
 *
 * Operator "community pick" switch (migration 451) — the rare manual
 * assertion that a seed is community-sourced even though it didn't arrive
 * through the suggestion mint (canonical case: a suggestion-minted seed
 * loses a dedupe resolve and the pick belongs on the survivor). Writes
 * dps.community_pick, which the public community_suggested projection ORs
 * alongside seed_batch='public_suggestion' and linked suggestion rows —
 * seed_batch stays untouched so campaign attribution is preserved.
 */
const communityPickSchema = z.object({ enabled: z.boolean() });

router.patch('/presence-seeds/:id/community-pick', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const validation = communityPickSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ error: 'validation_error', details: validation.error.issues });
    }
    await DirectoryPresenceSeedService.setCommunityPick(req.params.id, validation.data.enabled, {
      actorType: 'user',
      actorId: (req as any).user?.id,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
    } as any);
    res.json({ success: true });
  } catch (error: any) {
    if (error?.message === 'seed_not_found') return res.status(404).json({ error: 'seed_not_found' });
    logger.error('[PATCH /api/admin/directory/presence-seeds/:id/community-pick] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * POST /api/admin/directory/presence-seeds/:id/proposed-categories/decision
 *
 * Operator accept/reject of an owner-proposed category label (migration
 * 274). Owner-typed categories are held on the seed's
 * owner_proposed_categories until an operator accepts — 'accepted' registers
 * the label into the service-category vocab and mints it on the listing.
 */
const proposedCategoryDecisionSchema = z.object({
  label: z.string().min(1).max(100),
  decision: z.enum(['accepted', 'rejected']),
});

router.post('/presence-seeds/:id/proposed-categories/decision', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const validation = proposedCategoryDecisionSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ error: 'validation_error', details: validation.error.issues });
    }

    const result = await DirectoryPresenceSeedService.decideProposedCategory(
      id,
      validation.data.label,
      validation.data.decision,
      {
        actorType: 'user',
        actorId: (req as any).user?.userId || (req as any).user?.id,
        ip: req.ip,
        userAgent: req.get('User-Agent'),
      },
    );
    res.json({ success: true, ...result });
  } catch (error: any) {
    if (error?.message === 'seed_not_found') return res.status(404).json({ error: 'seed_not_found' });
    if (error?.message === 'proposal_not_found') return res.status(404).json({ error: 'proposal_not_found' });
    logger.error('[POST /api/admin/directory/presence-seeds/:id/proposed-categories/decision] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** DELETE /api/admin/directory/presence-seeds/:id — permanently delete a seed and its tenant */
router.delete('/presence-seeds/:id', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const result = await DirectoryPresenceSeedService.deleteSeed(id, {
      actorType: 'user',
      actorId: (req as any).user?.userId || (req as any).user?.id,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
    } as any);

    if (!result.deleted) {
      const statusMap: Record<string, number> = {
        seed_not_found: 404,
        seed_already_claimed: 409,
      };
      return res.status(statusMap[result.reason || ''] || 400).json({ error: result.reason });
    }
    res.json({ success: true });
  } catch (error: any) {
    logger.error('[DELETE /api/admin/directory/presence-seeds/:id] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** POST /api/admin/directory/presence-seeds/:id/tokens/:tokenId/revoke — revoke a claim token */
router.post('/presence-seeds/:id/tokens/:tokenId/revoke', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const { id, tokenId } = req.params;
    await DirectoryPresenceSeedService.revokeToken(id, tokenId, {
      actorType: 'user',
      actorId: (req as any).user?.id,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
    } as any);
    res.json({ success: true });
  } catch (error: any) {
    if (error?.message === 'token_not_found') return res.status(404).json({ error: 'token_not_found' });
    if (error?.message === 'token_already_consumed') return res.status(409).json({ error: 'token_already_consumed' });
    logger.error('[POST /api/admin/directory/presence-seeds/:id/tokens/:tokenId/revoke] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** PATCH /api/admin/directory/presence-seeds/:id/outreach — update outreach status + owner info */
const outreachSchema = z.object({
  status: z.enum(['unverified', 'outreach_attempted', 'verified_by_call', 'verified_by_email', 'enrichment_sent', 'enrichment_pending_review', 'enriched']),
  notes: z.string().nullable().optional(),
  ownerName: z.string().nullable().optional(),
  ownerEmail: z.string().nullable().optional(),
  ownerPhone: z.string().nullable().optional(),
});

router.patch('/presence-seeds/:id/outreach', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const validation = outreachSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ error: 'invalid_input', details: validation.error.issues });
    }

    const result = await DirectoryPresenceSeedService.updateOutreachStatus(id, validation.data, {
      actorType: 'user',
      actorId: (req as any).user?.userId || (req as any).user?.id,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
    });

    if (!result.success) {
      const statusMap: Record<string, number> = {
        seed_not_found: 404,
        invalid_status: 400,
      };
      return res.status(statusMap[result.error || ''] || 400).json({ error: result.error });
    }

    // Owner-invite automation — firing point 2 (operator contact hunting).
    // Fire-and-forget: the evaluator gates on published status + email and
    // is idempotent per (seed, email).
    if (validation.data.ownerEmail) {
      import('../services/SeedOwnerInviteService')
        .then((m) => m.seedOwnerInviteService.maybeFireOwnerInvite(id, { actorType: 'user', actorId: (req as any).user?.id }))
        .catch(() => undefined);
    }
    res.json({ success: true });
  } catch (error: any) {
    logger.error('[PATCH /api/admin/directory/presence-seeds/:id/outreach] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** POST /api/admin/directory/presence-seeds/:id/send-owner-invite — evaluate + fire the automated owner invite for one seed */
router.post('/presence-seeds/:id/send-owner-invite', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const { seedOwnerInviteService } = await import('../services/SeedOwnerInviteService');
    const result = await seedOwnerInviteService.maybeFireOwnerInvite(req.params.id, {
      actorType: 'user',
      actorId: (req as any).user?.id,
    });
    res.json(result);
  } catch (error: any) {
    logger.error('[POST /api/admin/directory/presence-seeds/:id/send-owner-invite] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** POST /api/admin/directory/presence-seeds/owner-invite-sweep — scoped sweep: { batchId?, campaignId? } or full backfill when empty */
router.post('/presence-seeds/owner-invite-sweep', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const scope = {
      batchId: typeof req.body?.batchId === 'string' ? req.body.batchId : undefined,
      campaignId: typeof req.body?.campaignId === 'string' ? req.body.campaignId : undefined,
    };
    const limit = Math.min(Number(req.body?.limit) || 200, 500);
    const { seedOwnerInviteService } = await import('../services/SeedOwnerInviteService');
    const result = await seedOwnerInviteService.sweepScope(scope, limit);
    logger.info('owner-invite sweep completed', undefined, { scope, evaluated: result.evaluated, fired: result.fired });
    res.json(result);
  } catch (error: any) {
    logger.error('[POST /api/admin/directory/presence-seeds/owner-invite-sweep] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** POST /api/admin/directory/presence-seeds/:id/enrichment-token — generate enrichment token */
router.post('/presence-seeds/:id/enrichment-token', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const result = await DirectoryPresenceSeedService.generateEnrichmentToken(id, {
      actorType: 'user',
      actorId: (req as any).user?.userId || (req as any).user?.id,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
    });

    if ('error' in result) {
      const statusMap: Record<string, number> = {
        seed_not_found: 404,
      };
      return res.status(statusMap[result.error] || 400).json({ error: result.error });
    }

    res.json({ success: true, token: result.token, tokenId: result.tokenId, expiresAt: result.expiresAt });
  } catch (error: any) {
    logger.error('[POST /api/admin/directory/presence-seeds/:id/enrichment-token] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

// ====================
// Batch operations (Sprint 4)
// ====================

/** POST /api/admin/directory/presence-seeds/batch-create — create seeds from multiple queue entries */
const batchCreateSchema = z.object({
  queueEntryIds: z.array(z.string()).min(1).max(200),
  seedBatch: z.string().min(1).max(100),
});

router.post('/presence-seeds/batch-create', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const validation = batchCreateSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ error: 'invalid_input', details: validation.error.issues });
    }

    const result = await DirectoryPresenceSeedService.createSeedsFromBatch(
      validation.data.queueEntryIds,
      validation.data.seedBatch,
      {
        actorType: 'user',
        actorId: (req as any).user?.userId || (req as any).user?.id,
        ip: req.ip,
        userAgent: req.get('User-Agent'),
      },
    );

    res.json({ success: true, ...result });
  } catch (error: any) {
    logger.error('[POST /api/admin/directory/presence-seeds/batch-create] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** POST /api/admin/directory/presence-seeds/proving-ground-seed — seed queue
 *  entries for a proving-ground run (Migration 262, spec §4.4).
 *  Unlike batch-create: links each seed to its source intelligence campaign,
 *  mints a claim token, stamps queue.seed_id, and leaves the row 'queued'. */
router.post('/presence-seeds/proving-ground-seed', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const validation = batchCreateSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ error: 'invalid_input', details: validation.error.issues });
    }

    const result = await DirectoryPresenceSeedService.createSeedsForProvingGround(
      validation.data.queueEntryIds,
      validation.data.seedBatch,
      {
        actorType: 'user',
        actorId: (req as any).user?.userId || (req as any).user?.id,
        ip: req.ip,
        userAgent: req.get('User-Agent'),
      },
    );

    res.json({ success: true, ...result });
  } catch (error: any) {
    logger.error('[POST /api/admin/directory/presence-seeds/proving-ground-seed] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** POST /api/admin/directory/presence-seeds/batch-publish — publish multiple seeds */
const batchPublishSchema = z.object({
  seedIds: z.array(z.string()).min(1).max(200),
});

router.post('/presence-seeds/batch-publish', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const validation = batchPublishSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ error: 'invalid_input', details: validation.error.issues });
    }

    const result = await DirectoryPresenceSeedService.publishBatch(
      validation.data.seedIds,
      {
        actorType: 'user',
        actorId: (req as any).user?.userId || (req as any).user?.id,
        ip: req.ip,
        userAgent: req.get('User-Agent'),
      },
    );

    res.json({ success: true, ...result });
  } catch (error: any) {
    logger.error('[POST /api/admin/directory/presence-seeds/batch-publish] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** POST /api/admin/directory/presence-seeds/batch-invite — invite (mint claim tokens) for multiple seeds */
const batchInviteSchema = z.object({
  seedIds: z.array(z.string()).min(1).max(200),
  expiresInDays: z.number().min(1).max(365).optional(),
});

router.post('/presence-seeds/batch-invite', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const validation = batchInviteSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ error: 'invalid_input', details: validation.error.issues });
    }

    const result = await DirectoryPresenceSeedService.inviteBatch(
      validation.data.seedIds,
      validation.data.expiresInDays || 90,
      {
        actorType: 'user',
        actorId: (req as any).user?.userId || (req as any).user?.id,
        ip: req.ip,
        userAgent: req.get('User-Agent'),
      },
    );

    res.json({ success: true, ...result });
  } catch (error: any) {
    logger.error('[POST /api/admin/directory/presence-seeds/batch-invite] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** GET /api/admin/directory/seed-batches — list seed batches with metrics */
router.get('/seed-batches', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const result = await BatchSeekService.listSeedBatches({
      seedBatch: req.query.seedBatch as string | undefined,
      city: req.query.city as string | undefined,
      category: req.query.category as string | undefined,
      dateFrom: req.query.dateFrom as string | undefined,
      dateTo: req.query.dateTo as string | undefined,
      focus: req.query.focus as string | undefined,
      seekBatch: req.query.seekBatch as string | undefined,
    });
    res.json({ success: true, batches: result });
  } catch (error: any) {
    logger.error('[GET /api/admin/directory/seed-batches] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** DELETE /api/admin/directory/seed-batches/:label — dissolve a seed-batch cohort
 *  (clears the label on its seeds; the seeds themselves are untouched) */
router.delete('/seed-batches/:label', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const result = await BatchSeekService.unbatchSeeds(decodeURIComponent(req.params.label), {
      actorType: 'user',
      actorId: (req as any).user?.userId || (req as any).user?.id,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
    });
    res.json({ success: true, ...result });
  } catch (error: any) {
    logger.error('[DELETE /api/admin/directory/seed-batches/:label] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** GET /api/admin/directory/seek-batches — list seek batches with metrics */
router.get('/seek-batches', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const result = await BatchSeekService.listBatches({
      status: req.query.status as string | undefined,
      batch: req.query.batch as string | undefined,
      city: req.query.city as string | undefined,
      category: req.query.category as string | undefined,
      focus: req.query.focus as string | undefined,
      dateFrom: req.query.dateFrom as string | undefined,
      dateTo: req.query.dateTo as string | undefined,
    });
    res.json({ success: true, batches: result });
  } catch (error: any) {
    logger.error('[GET /api/admin/directory/seek-batches] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** GET /api/admin/directory/seek-batches/:id — seek batch detail with per-city breakdown */
router.get('/seek-batches/:id', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const result = await BatchSeekService.getBatchStatus(id);
    if (!result) {
      return res.status(404).json({ error: 'batch_not_found' });
    }
    res.json({ success: true, batch: result });
  } catch (error: any) {
    logger.error('[GET /api/admin/directory/seek-batches/:id] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** POST /api/admin/directory/seek-batches — create a seek batch */
const createBatchEntrySchema = z.object({
  profileId: z.string(),
  profileVersion: z.number().optional(),
  nicheCategory: z.string(),
  city: z.string(),
  state: z.string().optional(),
  intelligenceFocus: z.enum(['emerging', 'competitive']).optional(),
  /** Proving ground the entry's discovery run belongs to (select PG >
   *  select profile > add to queue). Validated against the PG market at
   *  create; inherited at launch (adopt the PG's child, else create+attach). */
  provingGroundId: z.string().optional(),
});

const createBatchSchema = z.object({
  profileId: z.string(),
  profileVersion: z.number().optional(),
  nicheCategory: z.string(),
  intelligenceFocus: z.enum(['emerging', 'competitive']).optional(),
  cities: z.array(z.string()).min(1).max(10),
  state: z.string().optional(),
  entries: z.array(createBatchEntrySchema).max(20).optional(),
}).refine(
  (data) => data.entries || (data.profileId && data.nicheCategory && data.cities.length > 0),
  { message: 'Either entries[] or (profileId + nicheCategory + cities) must be provided' },
);

router.post('/seek-batches', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const validation = createBatchSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ error: 'invalid_input', details: validation.error.issues });
    }

    const result = await BatchSeekService.createBatch(validation.data, {
      actorType: 'user',
      actorId: (req as any).user?.userId || (req as any).user?.id,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
    });

    res.json({ success: true, batch: result });
  } catch (error: any) {
    if (error instanceof HttpError) {
      return res.status(error.statusCode).json({ error: error.code, message: error.message });
    }
    logger.error('[POST /api/admin/directory/seek-batches] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** DELETE /api/admin/directory/seek-batches/:id — delete a seek batch + its entries,
 *  unlinking seek_batch_id from campaigns, queue prospects, and seeds (those
 *  artifacts keep living; the batch record was coordination, not ownership) */
router.delete('/seek-batches/:id', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const result = await BatchSeekService.deleteSeekBatch(req.params.id, {
      actorType: 'user',
      actorId: (req as any).user?.userId || (req as any).user?.id,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
    });
    if (!result.deleted) {
      return res.status(404).json({ error: 'batch_not_found' });
    }
    res.json({ success: true, ...result });
  } catch (error: any) {
    logger.error('[DELETE /api/admin/directory/seek-batches/:id] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** POST /api/admin/directory/seek-batches/:id/launch — launch a seek batch (creates campaigns) */
router.post('/seek-batches/:id/launch', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const result = await BatchSeekService.launchBatch(id, {
      actorType: 'user',
      actorId: (req as any).user?.userId || (req as any).user?.id,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
    });

    if (!result.success) {
      const statusMap: Record<string, number> = {
        batch_not_found: 404,
        batch_already_launched: 409,
      };
      return res.status(statusMap[result.error || ''] || 400).json({ error: result.error });
    }

    res.json({ success: true, campaignIds: result.campaignIds });
  } catch (error: any) {
    logger.error('[POST /api/admin/directory/seek-batches/:id/launch] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

// ====================
// Seed ↔ Campaign links (Migration 230)
// ====================

const linkCampaignSchema = z.object({
  campaignId: z.string().min(1).max(255),
  role: z.enum(['primary', 'sibling', 'recovery']).default('primary'),
});

const syncFieldsSchema = z.object({
  fields: z.array(z.enum([
    'name',
    'address',
    'hours',
    'phone',
    'whatsapp',
    'website',
    'primaryCategory',
    'secondaryCategories',
    'description',
    'originCountry',
    'originRegion',
    'neighborhood',
    'directoryProfile',
  ])).min(0).max(20),
});

/** GET /api/admin/directory/presence-seeds/:id/campaign-links — list linked campaigns */
router.get('/presence-seeds/:id/campaign-links', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    // Lazy family repair: prospects seeded before sibling auto-linking
    // have only the primary attached. Same lazy-repair precedent as
    // refreshSeedFidelityIfStale — idempotent, non-fatal.
    try {
      await DirectorySeedCampaignLinkService.ensureProspectSiblingLinks(id, {
        actorType: 'user',
        actorId: (req as any).user?.userId || (req as any).user?.id,
        ip: req.ip,
        userAgent: req.get('User-Agent'),
      });
    } catch (err) {
      logger.warn('ensureProspectSiblingLinks lazy repair failed (non-fatal)', undefined, {
        seedId: id,
        error: err instanceof Error ? err.message : String(err),
      });
    }
    const links = await DirectorySeedCampaignLinkService.listLinks(id);
    res.json({ success: true, links });
  } catch (error: any) {
    logger.error('[GET /api/admin/directory/presence-seeds/:id/campaign-links] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** GET /api/admin/directory/presence-seeds/:id/chain-candidates — §7.3 "Find
 *  siblings": fragment-matched seed candidates (name/owner-contact/domain/
 *  phone) labelled chain_candidate vs same_entity for the Chain
 *  Associations panel. */
router.get('/presence-seeds/:id/chain-candidates', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const result = await DirectoryChainService.chainCandidatesForSeed(req.params.id);
    if (!result.seed) return res.status(404).json({ error: 'seed_not_found' });
    res.json({ success: true, ...result });
  } catch (error: any) {
    logger.error('[GET /api/admin/directory/presence-seeds/:id/chain-candidates] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** POST /api/admin/directory/presence-seeds/:id/spawn-seed — §7.3 "Add chain
 *  location": create a sibling seed (identity from source, location from
 *  body) + distinct_chain verdict + linkFromVerdict in one gesture. */
const spawnSeedSchema = z.object({
  address: z.string().min(1).max(500),
  city: z.string().min(1).max(200),
  state: z.string().min(1).max(100),
  zipCode: z.string().max(20).optional(),
  phone: z.string().max(50).optional(),
  whatsapp: z.string().max(50).optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  businessHours: z.any().optional(),
  businessName: z.string().max(300).optional(),
  notes: z.string().max(2000).optional(),
});

router.post('/presence-seeds/:id/spawn-seed', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const validation = spawnSeedSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ error: 'invalid_input', details: validation.error.issues });
    }
    const result = await DirectoryChainService.spawnSeed(
      { sourceSeedId: req.params.id, ...validation.data },
      {
        actorId: (req as any).user?.userId || (req as any).user?.id,
        actorType: 'user',
      },
    );
    if ('error' in result) {
      const statusMap: Record<string, number> = { source_not_found: 404, same_entity_collision: 409 };
      return res.status(statusMap[result.error] || 400).json({ error: result.error, existingSeedId: result.existingSeedId });
    }
    res.status(201).json({ success: true, ...result });
  } catch (error: any) {
    logger.error('[POST /api/admin/directory/presence-seeds/:id/spawn-seed] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** DELETE /api/admin/directory/presence-seeds/:id/chain-members/:memberSeedId —
 *  "Remove from group": detach memberSeedId from the chain group(s) shared
 *  with seed :id. No verdict, no suppression — the repair path for a
 *  wrongly-linked sibling. A group left under two members is dismissed. */
router.delete('/presence-seeds/:id/chain-members/:memberSeedId', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const { id, memberSeedId } = req.params;
    const result = await DirectoryChainService.detachMember({
      seedId: id,
      memberSeedId,
      actorId: (req as any).user?.userId || (req as any).user?.id,
    });
    if (!result.removed) {
      return res.status(404).json({ error: 'chain_membership_not_found' });
    }
    res.json({ success: true, groupsDismissed: result.groupsDismissed });
  } catch (error: any) {
    logger.error('[DELETE /api/admin/directory/presence-seeds/:id/chain-members/:memberSeedId] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** GET /api/admin/directory/presence-seeds/:id/campaign-candidates — search unlinked campaigns */
router.get('/presence-seeds/:id/campaign-candidates', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const query = req.query.query as string | undefined;
    const limit = Math.min(parseInt(req.query.limit as string) || 20, 50);
    const campaigns = await DirectorySeedCampaignLinkService.findCandidateCampaigns(id, query, limit);
    res.json({ success: true, campaigns });
  } catch (error: any) {
    logger.error('[GET /api/admin/directory/presence-seeds/:id/campaign-candidates] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** GET /api/admin/directory/presence-seeds/:id/campaign-links/:campaignId/diff — per-field diff */
router.get('/presence-seeds/:id/campaign-links/:campaignId/diff', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const { id, campaignId } = req.params;
    const diff = await DirectorySeedCampaignLinkService.buildDiff(id, campaignId);
    res.json({ success: true, diff });
  } catch (error: any) {
    logger.error('[GET /api/admin/directory/presence-seeds/:id/campaign-links/:campaignId/diff] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** POST /api/admin/directory/presence-seeds/:id/campaign-links — link a campaign */
router.post('/presence-seeds/:id/campaign-links', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const validation = linkCampaignSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ error: 'validation_error', details: validation.error.issues });
    }

    const result = await DirectorySeedCampaignLinkService.linkCampaign(
      id,
      validation.data.campaignId,
      validation.data.role,
      {
        actorType: 'user',
        actorId: (req as any).user?.userId || (req as any).user?.id,
        ip: req.ip,
        userAgent: req.get('User-Agent'),
      },
    );

    res.status(201).json({
      success: true,
      link: result.link,
      autoProjected: result.autoProjected,
      napMatch: result.napMatch,
    });
  } catch (error: any) {
    const statusMap: Record<string, number> = {
      seed_not_found: 404,
      campaign_not_found: 404,
      primary_link_already_exists: 409,
      non_primary_sibling: 409,
      campaign_primary_elsewhere: 409,
    };
    const status = statusMap[error?.message] || 500;
    if (status === 500) {
      logger.error('[POST /api/admin/directory/presence-seeds/:id/campaign-links] Error:', undefined, {
        error: { name: error?.name || 'Error', message: error?.message || String(error) },
      });
    }
    const errorMessages: Record<string, string> = {
      non_primary_sibling:
        'This campaign is a non-primary sibling and cannot be linked as primary. Link it with role "sibling" instead, or link the primary sibling campaign.',
      primary_link_already_exists:
        'This seed already has a primary business-scope campaign linked. Link this campaign as "sibling" or "recovery", or unlink the existing primary first.',
      campaign_primary_elsewhere:
        'This campaign is already the primary link on another live seed. Unlink it there or suppress that seed first — or link this campaign as "sibling".',
    };
    res.status(status).json({
      error: error?.message || 'internal_error',
      ...(errorMessages[error?.message] ? { message: errorMessages[error.message] } : {}),
    });
  }
});

/** DELETE /api/admin/directory/presence-seeds/:id/campaign-links/:campaignId — unlink a campaign */
router.delete('/presence-seeds/:id/campaign-links/:campaignId', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const { id, campaignId } = req.params;
    await DirectorySeedCampaignLinkService.unlinkCampaign(id, campaignId, {
      actorType: 'user',
      actorId: (req as any).user?.userId || (req as any).user?.id,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
    });
    res.json({ success: true });
  } catch (error: any) {
    const statusMap: Record<string, number> = {
      link_not_found: 404,
    };
    const status = statusMap[error?.message] || 500;
    if (status === 500) {
      logger.error('[DELETE /api/admin/directory/presence-seeds/:id/campaign-links/:campaignId] Error:', undefined, {
        error: { name: error?.name || 'Error', message: error?.message || String(error) },
      });
    }
    res.status(status).json({ error: error?.message || 'internal_error' });
  }
});

/** POST /api/admin/directory/presence-seeds/:id/campaign-links/:campaignId/sync — project fields */
router.post('/presence-seeds/:id/campaign-links/:campaignId/sync', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const { id, campaignId } = req.params;
    const validation = syncFieldsSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ error: 'validation_error', details: validation.error.issues });
    }

    const result = await DirectorySeedCampaignLinkService.syncFromCampaign(
      id,
      campaignId,
      validation.data.fields,
      {
        actorType: 'user',
        actorId: (req as any).user?.userId || (req as any).user?.id,
        ip: req.ip,
        userAgent: req.get('User-Agent'),
      },
    );

    res.json({ success: true, ...result });
  } catch (error: any) {
    const statusMap: Record<string, number> = {
      seed_or_campaign_not_found: 404,
    };
    const status = statusMap[error?.message] || 500;
    if (status === 500) {
      logger.error('[POST /api/admin/directory/presence-seeds/:id/campaign-links/:campaignId/sync] Error:', undefined, {
        error: { name: error?.name || 'Error', message: error?.message || String(error) },
      });
    }
    res.status(status).json({ error: error?.message || 'internal_error' });
  }
});

// ====================
// Claim Requests (operator approval flow — Migration 246)
// ====================

/** POST /api/admin/directory/presence-seeds/:id/claim-requests — operator-filed
 *  claim request (operator presence path). When the operator is live with the
 *  owner, their verification IS the evidence: files the pending request with
 *  the worksheet pre-satisfied, skipping the proof-of-inbox round-trip. The
 *  owner still authenticates before approve binds the claim. */
const operatorFileSchema = z.object({
  method: z.enum(['in_person', 'phone']),
  notes: z.string().max(2000).optional(),
  customerEmail: z.string().email().optional(),
  customerName: z.string().max(200).optional(),
  customerPhone: z.string().max(40).optional(),
});

router.post('/presence-seeds/:id/claim-requests', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const validation = operatorFileSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ error: 'validation_error', details: validation.error.issues });
    }

    const adminUserId = (req as any).user?.userId || (req as any).user?.id;
    const result = await DirectoryClaimService.fileClaimRequestForSeed({
      seedId: req.params.id,
      adminUserId,
      method: validation.data.method,
      notes: validation.data.notes,
      customerEmail: validation.data.customerEmail,
      customerName: validation.data.customerName,
      customerPhone: validation.data.customerPhone,
    });

    if (!result.success) {
      const statusMap: Record<string, number> = {
        seed_not_found: 404,
        already_claimed: 409,
        no_live_claim_token: 409,
      };
      return res.status(statusMap[result.message] || 400).json({ error: result.message });
    }

    res.json({ success: true, requestId: result.requestId, message: result.message });
  } catch (error: any) {
    logger.error('[POST /api/admin/directory/presence-seeds/:id/claim-requests] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** GET /api/admin/directory/claim-requests — list claim requests (default: pending) */
router.get('/claim-requests', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const status = (req.query.status as string) || 'pending';
    const requests = await DirectoryClaimService.listClaimRequests({ status });
    res.json({ success: true, requests });
  } catch (error: any) {
    logger.error('[GET /api/admin/directory/claim-requests] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** POST /api/admin/directory/claim-requests/:id/approve — approve a pending claim request */
router.post('/claim-requests/:id/approve', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const adminUserId = (req as any).user?.userId || (req as any).user?.id;
    const result = await DirectoryClaimService.approveClaimRequest(id, adminUserId, {
      actorType: 'user',
      actorId: adminUserId,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
    });

    if (!result.success) {
      const statusMap: Record<string, number> = {
        request_not_found: 404,
        request_already_reviewed: 409,
        already_claimed: 409,
        token_expired: 410,
        verification_required: 409,
      };
      return res.status(statusMap[result.message] || 400).json({ error: result.message });
    }

    res.json({
      success: true,
      tenantId: result.tenantId,
      seedId: result.seedId,
      message: 'approved',
      platformUserId: result.platformUserId,
    });
  } catch (error: any) {
    logger.error('[POST /api/admin/directory/claim-requests/:id/approve] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** POST /api/admin/directory/claim-requests/:id/reject — reject a pending claim request */
const rejectSchema = z.object({
  reason: z.string().min(1).max(500).optional(),
});

router.post('/claim-requests/:id/reject', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const validation = rejectSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ error: 'validation_error', details: validation.error.issues });
    }

    const adminUserId = (req as any).user?.userId || (req as any).user?.id;
    const result = await DirectoryClaimService.rejectClaimRequest(id, adminUserId, validation.data.reason || '', {
      actorType: 'user',
      actorId: adminUserId,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
    });

    if (!result.success) {
      const statusMap: Record<string, number> = {
        request_not_found: 404,
        request_already_reviewed: 409,
      };
      return res.status(statusMap[result.message] || 400).json({ error: result.message });
    }

    res.json({ success: true });
  } catch (error: any) {
    logger.error('[POST /api/admin/directory/claim-requests/:id/reject] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** POST /api/admin/directory/claim-requests/:id/link-customer — retroactively link a customer to an approved claim */
const linkCustomerSchema = z.object({
  customerId: z.string().min(1).max(255),
});

router.post('/claim-requests/:id/link-customer', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const validation = linkCustomerSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ error: 'validation_error', details: validation.error.issues });
    }

    const adminUserId = (req as any).user?.userId || (req as any).user?.id;
    const result = await DirectoryClaimService.linkCustomerToClaimRequest(id, validation.data.customerId, adminUserId, {
      actorType: 'user',
      actorId: adminUserId,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
    });

    if (!result.success) {
      const statusMap: Record<string, number> = {
        request_not_found: 404,
        request_not_approved: 400,
        request_already_linked: 409,
        customer_not_found: 404,
      };
      return res.status(statusMap[result.message] || 400).json({ error: result.message });
    }

    res.json({
      success: true,
      tenantId: result.tenantId,
      seedId: result.seedId,
      message: 'linked',
      platformUserId: result.platformUserId,
    });
  } catch (error: any) {
    logger.error('[POST /api/admin/directory/claim-requests/:id/link-customer] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** GET /api/admin/directory/claim-requests/:id/attachments — list proof attachments */
router.get('/claim-requests/:id/attachments', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const attachments = await DirectoryClaimService.listProofAttachments(id);
    res.json({
      success: true,
      data: attachments.map((a) => ({
        id: a.id,
        fileName: a.file_name,
        fileType: a.file_type,
        fileSize: a.file_size,
        uploadedAt: a.uploaded_at,
      })),
    });
  } catch (error: any) {
    logger.error('[GET /api/admin/directory/claim-requests/:id/attachments] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** GET /api/admin/directory/claim-requests/attachments/:attachmentId — download proof attachment */
router.get('/claim-requests/attachments/:attachmentId', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const { attachmentId } = req.params;
    const result = await DirectoryClaimService.downloadProofAttachment(attachmentId);
    if (!result) {
      return res.status(404).json({ error: 'attachment_not_found' });
    }

    const contentTypeMap: Record<string, string> = {
      pdf: 'application/pdf',
      png: 'image/png',
      jpeg: 'image/jpeg',
    };
    const contentType = contentTypeMap[result.fileType] || 'application/octet-stream';

    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `inline; filename="${result.fileName}"`);
    return res.send(result.buffer);
  } catch (error: any) {
    logger.error('[GET /api/admin/directory/claim-requests/attachments/:attachmentId] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** POST /api/admin/directory/claim-requests/:id/verify — save operator verification worksheet */
const verifySchema = z.object({
  method: z.enum(['phone', 'email', 'website', 'in_person', 'document', 'other']),
  notes: z.string().max(2000).optional(),
});

router.post('/claim-requests/:id/verify', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const validation = verifySchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ error: 'validation_error', details: validation.error.issues });
    }

    const adminUserId = (req as any).user?.userId || (req as any).user?.id;
    const result = await DirectoryClaimService.saveVerification(
      id,
      adminUserId,
      validation.data.method,
      validation.data.notes || '',
    );

    if (!result.success) {
      const statusMap: Record<string, number> = {
        request_not_found: 404,
        request_already_reviewed: 409,
      };
      return res.status(statusMap[result.message] || 400).json({ error: result.message });
    }

    res.json({ success: true });
  } catch (error: any) {
    logger.error('[POST /api/admin/directory/claim-requests/:id/verify] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** POST /api/admin/directory-presence/presence-seeds/from-campaign/:campaignId — create a seed from a campaign audit */
const fromCampaignSchema = z.object({
  publish: z.boolean().optional().default(false),
  // 'guarded' evaluates the seed gate server-side (the Identity tab's Push);
  // 'manual' (default) is the raw capability for back channels — deliberately
  // unguarded. See CATEGORY_PLATFORM_SIGNAL_WEIGHT_SPEC §6.
  lane: z.enum(['guarded', 'manual']).optional().default('manual'),
});

router.post('/presence-seeds/from-campaign/:campaignId', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const { campaignId } = req.params;
    const validation = fromCampaignSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ error: 'validation_error', details: validation.error.issues });
    }

    const result = await DirectoryPresenceSeedService.createFromCampaign(
      campaignId,
      { publish: validation.data.publish, lane: validation.data.lane },
      {
        actorType: 'user',
        actorId: (req as any).user?.userId || (req as any).user?.id,
        ip: req.ip,
        userAgent: req.get('User-Agent'),
      },
    );

    res.status(result.created ? 201 : 200).json({ success: true, ...result });
  } catch (error: any) {
    const statusMap: Record<string, number> = {
      campaign_not_found: 404,
      business_analysis_audit_not_found: 400,
      identity_mismatch: 409,
      incomplete_nap: 400,
      gate_blocked: 409,
      non_primary_sibling: 409,
    };
    const status = statusMap[error?.message] || 500;
    if (status === 500) {
      logger.error('[POST /api/admin/directory-presence/presence-seeds/from-campaign/:campaignId] Error:', undefined, {
        error: { name: error?.name || 'Error', message: error?.message || String(error) },
      });
    }
    // gate_blocked carries the gate + vetoes so the UI can render why;
    // non_primary_sibling carries the primary sibling's campaign id so the
    // UI can deep-link to the campaign that owns this prospect's seed.
    res.status(status).json({
      error: error?.message || 'internal_error',
      ...(error?.gate ? { gate: error.gate, vetoes: error.vetoes ?? [] } : {}),
      ...(error?.message === 'non_primary_sibling'
        ? {
            message: 'Directory seeds graduate from the primary sibling campaign — this prospect already has a primary sibling that owns its listing.',
            primaryCampaignId: error.primaryCampaignId ?? null,
            primaryCampaignDisplayId: error.primaryCampaignDisplayId ?? null,
          }
        : {}),
    });
  }
});

/** POST /api/admin/directory/presence-seeds/:id/spawn-campaign
 *  Spawn a business-scope marketing campaign from a seed's NAP and link it.
 *  Reverse of /from-campaign — lets an operator leverage the marketing
 *  architecture (audit prompts, enrichment, SEO composition, recovery
 *  playbooks) for a seed that has no campaign yet. */
const spawnCampaignSchema = z.object({
  category: z.string().max(100).optional(),
  notes: z.string().max(2000).optional(),
  linkRole: z.enum(['primary', 'sibling', 'recovery']).optional().default('primary'),
});

router.post('/presence-seeds/:id/spawn-campaign', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const validation = spawnCampaignSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ error: 'validation_error', details: validation.error.issues });
    }

    const result = await DirectoryPresenceSeedService.createCampaignFromSeed(
      id,
      {
        category: validation.data.category,
        notes: validation.data.notes,
        linkRole: validation.data.linkRole,
      },
      {
        actorType: 'user',
        actorId: (req as any).user?.userId || (req as any).user?.id,
        ip: req.ip,
        userAgent: req.get('User-Agent'),
      },
    );

    res.status(201).json({
      success: true,
      campaign: result.campaign,
      link: result.link,
      autoProjected: result.autoProjected,
      napMatch: result.napMatch,
    });
  } catch (error: any) {
    // Typed HTTP errors (ConflictError from the structural-duplicate
    // guardrail, ValidationError from prerequisites) carry their own status.
    if (error instanceof HttpError) {
      return res.status(error.statusCode).json({ error: error.code, message: error.message });
    }
    const statusMap: Record<string, number> = {
      seed_not_found: 404,
      listing_not_found: 404,
      incomplete_nap: 400,
      primary_link_already_exists: 409,
    };
    const status = statusMap[error?.message] || 500;
    if (status === 500) {
      logger.error('[POST /api/admin/directory/presence-seeds/:id/spawn-campaign] Error:', undefined, {
        error: { name: error?.name || 'Error', message: error?.message || String(error) },
      });
    }
    res.status(status).json({ error: error?.message || 'internal_error' });
  }
});

/* ====================
   Suggestions queue (public submissions)
   ==================== */

/** GET /api/admin/directory-presence/suggestions — list public suggestions */
router.get('/suggestions', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const { status, city, state, primaryCategory, limit, offset } = req.query;
    const result = await DirectorySuggestionService.listSuggestions({
      status: (status as string) || undefined,
      city: (city as string) || undefined,
      state: (state as string) || undefined,
      primaryCategory: (primaryCategory as string) || undefined,
      limit: limit ? parseInt(limit as string, 10) : undefined,
      offset: offset ? parseInt(offset as string, 10) : undefined,
    });
    res.json({ success: true, ...result });
  } catch (error) {
    logger.error('[GET /api/admin/directory-presence/suggestions] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** GET /api/admin/directory-presence/suggestions/analytics — submission counts and trends
 *  NOTE: registered BEFORE /suggestions/:id — a static sibling must precede a
 *  param route or the param route shadows it (route-lint catchall ordering). */
router.get('/suggestions/analytics', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const analytics = await DirectorySuggestionService.getAnalytics();
    res.json({ success: true, ...analytics });
  } catch (error) {
    logger.error('[GET /api/admin/directory-presence/suggestions/analytics] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** GET /api/admin/directory-presence/suggestions/:id — suggestion detail */
router.get('/suggestions/:id', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const suggestion = await DirectorySuggestionService.getSuggestion(id);
    if (!suggestion) {
      return res.status(404).json({ error: 'suggestion_not_found' });
    }
    res.json({ success: true, suggestion });
  } catch (error) {
    logger.error('[GET /api/admin/directory-presence/suggestions/:id] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

const updateSuggestionStatusSchema = z.object({
  status: z.enum(['submitted', 'under_review', 'approved', 'rejected', 'duplicate']),
  seedId: z.string().optional(),
});

/** POST /api/admin/directory-presence/suggestions/:id/status — review action */
router.post('/suggestions/:id/status', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const parse = updateSuggestionStatusSchema.safeParse(req.body || {});
    if (!parse.success) {
      return res.status(400).json({
        error: 'invalid_input',
        issues: parse.error.flatten().fieldErrors,
      });
    }

    const actorId = (req as any).user?.id || 'system';

    if (parse.data.status === 'approved') {
      const result = await DirectorySuggestionService.approve(id, actorId);
      if (!result) {
        return res.status(404).json({ error: 'suggestion_not_found' });
      }
      return res.json({
        success: true,
        suggestion: result.suggestion,
        seed: result.seed,
        token: result.token,
        expiresAt: result.expiresAt,
        claimUrl: result.claimUrl,
      });
    }

    const suggestion = await DirectorySuggestionService.updateStatus(
      id,
      parse.data.status,
      actorId,
      parse.data.seedId,
    );
    if (!suggestion) {
      return res.status(404).json({ error: 'suggestion_not_found' });
    }
    res.json({ success: true, suggestion });
  } catch (error) {
    logger.error('[POST /api/admin/directory-presence/suggestions/:id/status] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** PATCH /api/admin/directory-presence/suggestions/:id/chain-tag — migration 441.
 *  Point a pending suggestion at an existing seed; on approve the minted
 *  seed is verdicted 'distinct_chain' + linked into the target's group. */
const chainTagSchema = z.object({
  seedId: z.string().min(1).nullable(),
});

router.patch('/suggestions/:id/chain-tag', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const parse = chainTagSchema.safeParse(req.body || {});
    if (!parse.success) {
      return res.status(400).json({ error: 'invalid_input', issues: parse.error.flatten().fieldErrors });
    }
    const actorId = (req as any).user?.id || 'system';
    const result = await DirectorySuggestionService.setChainTag(req.params.id, parse.data.seedId, actorId);
    if (!result.success) {
      const statusMap: Record<string, number> = {
        suggestion_not_found: 404,
        target_seed_not_found: 404,
        suggestion_not_pending: 409,
      };
      return res.status(statusMap[result.error || ''] || 400).json({ error: result.error });
    }
    res.json({ success: true });
  } catch (error) {
    logger.error('[PATCH /api/admin/directory-presence/suggestions/:id/chain-tag] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** GET /api/admin/directory-presence/suggestions/:id/reply-draft — §7.4.
 *  Operator-editable draft for the suggestion reply modal: same target
 *  resolution as /respond (seed → claim/report/listing links, pending
 *  siblings, covering copy) but composes without sending. */
router.get('/suggestions/:id/reply-draft', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const actorId = (req as any).user?.id || 'system';
    const seedId = (req.query.seedId as string | undefined)?.trim() || undefined;
    const draft = await DirectorySuggestionService.getSuggestionReplyDraft(req.params.id, { seedId }, actorId);
    if (draft.error) {
      const statusMap: Record<string, number> = {
        suggestion_not_found: 404,
        seed_not_found: 404,
        no_matching_seed: 404,
        no_consenting_email: 409,
        seed_claimed: 409,
        seed_not_live: 409,
      };
      return res.status(statusMap[draft.error] || 400).json({ success: false, error: draft.error, seedId: draft.seedId });
    }
    res.json({ success: true, draft });
  } catch (error) {
    logger.error('[GET /api/admin/directory-presence/suggestions/:id/reply-draft] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** POST /api/admin/directory-presence/suggestions/:id/respond — §7.4.
 *  The seed-base reply: acknowledges the suggestion to a consenting
 *  submitter and delivers the live listing + claim + report links for the
 *  seed it maps to. Optional seedId override; otherwise resolves stored
 *  links or an exact name+city match. Pending suggestions get linked +
 *  resolved 'duplicate' by the same gesture. The reply modal posts the
 *  operator-edited to/subject/body; test sends a [TEST] copy without
 *  bookkeeping. */
const respondSchema = z.object({
  seedId: z.string().min(1).optional(),
  to: z.string().trim().email().optional(),
  subject: z.string().trim().min(1).max(300).optional(),
  body: z.string().trim().min(1).max(10000).optional(),
  test: z.boolean().optional(),
});

router.post('/suggestions/:id/respond', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const parse = respondSchema.safeParse(req.body || {});
    if (!parse.success) {
      return res.status(400).json({ error: 'invalid_input', issues: parse.error.flatten().fieldErrors });
    }
    const actorId = (req as any).user?.id || 'system';
    const result = await DirectorySuggestionService.respondToSuggestion(req.params.id, parse.data, actorId);
    if (!result.emailed) {
      const statusMap: Record<string, number> = {
        suggestion_not_found: 404,
        seed_not_found: 404,
        no_matching_seed: 404,
        no_consenting_email: 409,
        seed_claimed: 409,
        seed_not_live: 409,
        send_failed: 502,
      };
      return res.status(statusMap[result.error || ''] || 400).json({ success: false, error: result.error, seedId: result.seedId });
    }
    res.json({ success: true, ...result });
  } catch (error) {
    logger.error('[POST /api/admin/directory-presence/suggestions/:id/respond] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** POST /api/admin/directory-presence/suggestions/approve-as-chain — §7.3
 *  same-submitter cluster gesture: create+publish all seeds, record the
 *  distinct_chain verdict + linkFromVerdict, then the grouped invite send.
 *  The association exists BEFORE any claim link is sent. */
const approveAsChainSchema = z.object({
  suggestionIds: z.array(z.string().min(1)).min(2).max(20),
});

router.post('/suggestions/approve-as-chain', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const parse = approveAsChainSchema.safeParse(req.body || {});
    if (!parse.success) {
      return res.status(400).json({ error: 'invalid_input', issues: parse.error.flatten().fieldErrors });
    }
    const actorId = (req as any).user?.id || 'system';
    const result = await DirectorySuggestionService.approveAsChain(parse.data.suggestionIds, actorId);
    res.json({ success: true, ...result });
  } catch (error) {
    logger.error('[POST /api/admin/directory-presence/suggestions/approve-as-chain] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/* ====================
   Claim-invite QR kit (W10)
   ==================== */

/** GET /api/admin/directory/presence-seeds/:id/qr-kit — kit metadata (token, URLs, expiry) */
router.get('/presence-seeds/:id/qr-kit', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    await refreshSeedFidelityQuietly(id, 'GET /api/admin/directory/presence-seeds/:id/qr-kit');
    const kit = await getClaimInviteKitMeta(id);
    if (!kit) return res.status(404).json({ error: 'no_active_claim_token' });
    res.json({
      success: true,
      seedId: kit.seedId,
      token: kit.token,
      shortCode: kit.shortCode,
      qrUrl: kit.qrUrl,
      qrUrlWalkin: kit.qrUrlWalkin,
      qrUrlSocial: kit.qrUrlSocial,
      qrUrlEmail: kit.qrUrlEmail,
      claimUrl: kit.claimUrl,
      shortClaimUrl: kit.shortClaimUrl,
      businessName: kit.businessName,
      addressLines: kit.addressLines,
      expiresAt: kit.expiresAt,
    });
  } catch (error: any) {
    logger.error('[GET /api/admin/directory/presence-seeds/:id/qr-kit] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** Parse the qr-kit ?variant= query param; anything unrecognized falls back
 *  to 'mail' so a bad param can't produce a misattributed artifact. */
function parseQrVariant(raw: unknown): ClaimInviteQrVariant {
  return raw === 'walkin' || raw === 'social' || raw === 'email' ? raw : 'mail';
}

/** GET /api/admin/directory/presence-seeds/:id/qr-kit/png — downloadable QR PNG.
 *  ?variant=walkin|social encodes that channel's tracked URL
 *  (surface='claim_invite_walkin' / 'claim_invite_social') instead of the
 *  default mailed-invite URL (surface='claim_invite'). */
router.get('/presence-seeds/:id/qr-kit/png', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const variant = parseQrVariant(req.query.variant);
    const { pngBuffer, filename } = await generateClaimInvitePng(id, variant);
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', pngBuffer.length);
    return res.send(pngBuffer);
  } catch (error: any) {
    if (error?.message === 'no_active_claim_token') {
      return res.status(404).json({ error: 'no_active_claim_token' });
    }
    logger.error('[GET /api/admin/directory/presence-seeds/:id/qr-kit/png] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** GET /api/admin/directory/presence-seeds/:id/qr-kit/postcard — downloadable postcard PDF.
 *  ?variant=walkin|social renders that channel's variant (tracked URL +
 *  badge label on the printed card). */
router.get('/presence-seeds/:id/qr-kit/postcard', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const variant = parseQrVariant(req.query.variant);
    const { pdfBuffer, filename } = await generateClaimInvitePostcard(id, variant);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    res.setHeader('Content-Length', pdfBuffer.length);
    return res.send(pdfBuffer);
  } catch (error: any) {
    if (error?.message === 'no_active_claim_token') {
      return res.status(404).json({ error: 'no_active_claim_token' });
    }
    logger.error('[GET /api/admin/directory/presence-seeds/:id/qr-kit/postcard] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** POST /api/admin/directory/presence-seeds/:id/qr-kit/postcard — styled postcard.
 *  Body: { variant?, qrDataUrl? }. The admin QR designer (ClaimQrDesignerModal)
 *  posts its client-rendered styled QR (data:image/png;base64,...) so the
 *  printed postcard carries the same styled code the operator previewed.
 *  qrDataUrl is optional — omitting it yields the classic B/W render. */
router.post('/presence-seeds/:id/qr-kit/postcard', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const variant = parseQrVariant(req.body?.variant ?? req.query.variant);
    const qrDataUrl = typeof req.body?.qrDataUrl === 'string' ? req.body.qrDataUrl : undefined;
    if (
      qrDataUrl &&
      (!qrDataUrl.startsWith('data:image/png;base64,') || qrDataUrl.length > 8_000_000)
    ) {
      return res.status(400).json({ error: 'invalid_qr_data_url' });
    }
    const { pdfBuffer, filename } = await generateClaimInvitePostcard(id, variant, qrDataUrl);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', pdfBuffer.length);
    return res.send(pdfBuffer);
  } catch (error: any) {
    if (error?.message === 'no_active_claim_token') {
      return res.status(404).json({ error: 'no_active_claim_token' });
    }
    logger.error('[POST /api/admin/directory/presence-seeds/:id/qr-kit/postcard] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/* ====================
   Report-delivery QR kit (Phase 5 — spec §13.6)
   ==================== */

/** Parse the report-qr-kit ?channel= query param; anything unrecognized falls
 *  back to 'in_person' so a bad param can't produce a misattributed artifact. */
function parseReportChannel(raw: unknown): ReportDeliveryChannel {
  return raw === 'phone' || raw === 'email' || raw === 'social' || raw === 'text' ? raw : 'in_person';
}

/** GET /api/admin/directory/presence-seeds/:id/report-qr-kit — report delivery kit metadata */
router.get('/presence-seeds/:id/report-qr-kit', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const kit = await SeedReportDeliveryService.getReportKitMeta(id);
    if (!kit) return res.status(404).json({ error: 'no_published_report' });
    res.json({
      success: true,
      seedId: kit.seedId,
      reportVersion: kit.reportVersion,
      reportStatus: kit.reportStatus,
      token: kit.token,
      shortCode: kit.shortCode,
      qrUrlPhone: kit.qrUrlPhone,
      qrUrlEmail: kit.qrUrlEmail,
      qrUrlSocial: kit.qrUrlSocial,
      qrUrlInPerson: kit.qrUrlInPerson,
      qrUrlText: kit.qrUrlText,
      reportPreviewUrl: kit.reportPreviewUrl,
      claimUrl: kit.claimUrl,
      businessName: kit.businessName,
      expiresAt: kit.expiresAt,
    });
  } catch (error: any) {
    logger.error('[GET /api/admin/directory/presence-seeds/:id/report-qr-kit] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** GET /api/admin/directory/presence-seeds/:id/report-qr-kit/png — downloadable report QR PNG.
 *  ?channel=phone|email|social|in_person encodes that channel's tracked URL. */
router.get('/presence-seeds/:id/report-qr-kit/png', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const channel = parseReportChannel(req.query.channel);
    const { pngBuffer, filename } = await SeedReportDeliveryService.generateReportQrPng(id, channel);
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', pngBuffer.length);
    return res.send(pngBuffer);
  } catch (error: any) {
    if (error?.message === 'no_published_report') {
      return res.status(404).json({ error: 'no_published_report' });
    }
    logger.error('[GET /api/admin/directory/presence-seeds/:id/report-qr-kit/png] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** GET /api/admin/directory/presence-seeds/:id/report-qr-kit/postcard — downloadable postcard PDF.
 *  ?channel=phone|email|social|in_person renders that channel's variant. */
router.get('/presence-seeds/:id/report-qr-kit/postcard', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const channel = parseReportChannel(req.query.channel);
    const { pdfBuffer, filename } = await SeedReportDeliveryService.generateReportPostcard(id, channel);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    res.setHeader('Content-Length', pdfBuffer.length);
    return res.send(pdfBuffer);
  } catch (error: any) {
    if (error?.message === 'no_published_report') {
      return res.status(404).json({ error: 'no_published_report' });
    }
    logger.error('[GET /api/admin/directory/presence-seeds/:id/report-qr-kit/postcard] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** POST /api/admin/directory/presence-seeds/:id/report-qr-kit/postcard — styled postcard.
 *  Body: { channel?, qrDataUrl? }. The admin QR designer (ReportQrDesignerModal)
 *  posts its client-rendered styled QR so the printed postcard carries the same
 *  styled code the operator previewed. */
router.post('/presence-seeds/:id/report-qr-kit/postcard', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const channel = parseReportChannel(req.body?.channel ?? req.query.channel);
    const qrDataUrl = typeof req.body?.qrDataUrl === 'string' ? req.body.qrDataUrl : undefined;
    if (
      qrDataUrl &&
      (!qrDataUrl.startsWith('data:image/png;base64,') || qrDataUrl.length > 8_000_000)
    ) {
      return res.status(400).json({ error: 'invalid_qr_data_url' });
    }
    const { pdfBuffer, filename } = await SeedReportDeliveryService.generateReportPostcard(id, channel, qrDataUrl);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', pdfBuffer.length);
    return res.send(pdfBuffer);
  } catch (error: any) {
    if (error?.message === 'no_published_report') {
      return res.status(404).json({ error: 'no_published_report' });
    }
    logger.error('[POST /api/admin/directory/presence-seeds/:id/report-qr-kit/postcard] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** GET /api/admin/directory/presence-seeds/:id/report-pdf — downloadable report PDF (spec §14.2).
 *  ?mode=preview renders the locked teaser the unclaimed recipient sees;
 *  default 'full' is the complete 10-section report. */
router.get('/presence-seeds/:id/report-pdf', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const version = req.query.version ? parseInt(String(req.query.version), 10) : undefined;
    const mode = req.query.mode === 'preview' ? ('preview' as const) : ('full' as const);
    const { generateSeedReportPdf } = await import(
      '../services/intelligence/SeedReportPdfService.js'
    );
    const { pdfBuffer, filename } = await generateSeedReportPdf({
      seedId: id,
      version: version && !isNaN(version) ? version : undefined,
      mode,
    });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    res.send(pdfBuffer);
  } catch (error: any) {
    if (error?.message === 'No published report found for this seed') {
      return res.status(404).json({ error: 'no_published_report' });
    }
    logger.error('[GET /api/admin/directory/presence-seeds/:id/report-pdf] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * POST /api/admin/directory/presence-seeds/:id/report/refresh
 * Operator-initiated report refresh (spec §5.1, §13.1). Builds a report
 * version from the existing substrate; idempotent — reuses the latest
 * version when report-visible inputs are unchanged (§22.3).
 */
router.post('/presence-seeds/:id/report/refresh', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const { SeedIntelligenceReportService } = await import(
      '../services/intelligence/SeedIntelligenceReportService.js'
    );
    const result = await SeedIntelligenceReportService.getInstance().refreshReport(
      req.params.id,
      { userId: (req as any).user?.id, ip: req.ip, region: 'us-east-1' },
    );
    res.status(result.reused ? 200 : 201).json({
      success: true,
      data: {
        report_id: result.reportId,
        version: result.version,
        status: result.report.status,
        report_mode: result.report.report_mode,
        published: result.report ? result.persisted : false,
        lint_passed: result.lint.passed,
        lint_findings: result.lint.findings,
        reused: result.reused,
      },
    });
  } catch (error: any) {
    if (error?.name === 'NotFoundError' || /Seed not found/.test(error?.message ?? '')) {
      return res.status(404).json({ error: 'seed_not_found' });
    }
    logger.error('[POST /api/admin/directory/presence-seeds/:id/report/refresh] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** GET /api/admin/directory/presence-seeds/:id/report/versions — operator version history (spec §13.1). */
router.get('/presence-seeds/:id/report/versions', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const { SeedIntelligenceReportService } = await import(
      '../services/intelligence/SeedIntelligenceReportService.js'
    );
    const versions = await SeedIntelligenceReportService.getInstance().listReportVersions(req.params.id);
    res.json({ success: true, data: versions });
  } catch (error: any) {
    logger.error('[GET /api/admin/directory/presence-seeds/:id/report/versions] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * GET /api/admin/directory/presence-seeds/:id/report/reengagement
 * Re-engagement suggestion (spec §5.4) — evaluates delivery, view,
 * claim state, delta meaningfulness, and the courtesy/follow-up window.
 */
router.get('/presence-seeds/:id/report/reengagement', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const { SeedIntelligenceReportService } = await import(
      '../services/intelligence/SeedIntelligenceReportService.js'
    );
    const suggestion = await SeedIntelligenceReportService.getInstance().getReEngagementSuggestion(
      req.params.id,
      { userId: (req as any).user?.id, ip: req.ip, region: 'us-east-1' },
    );
    res.json({ success: true, data: suggestion });
  } catch (error: any) {
    logger.error('[GET /api/admin/directory/presence-seeds/:id/report/reengagement] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

// ─── Outreach Anchors (spec §11, §12.4) ─────────────────────────────────

/** GET /api/admin/directory-presence/presence-seeds/:id/outreach-anchors — list anchors for a seed. */
router.get('/presence-seeds/:id/outreach-anchors', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const { default: manualOutreachAnchorService } = await import(
      '../services/intelligence/ManualOutreachAnchorService.js'
    );
    const anchors = await manualOutreachAnchorService.listAnchorsForSeed(req.params.id);
    res.json({ success: true, data: anchors });
  } catch (error: any) {
    logger.error('[GET /api/admin/directory-presence/presence-seeds/:id/outreach-anchors] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** POST /api/admin/directory-presence/presence-seeds/:id/outreach-anchors — create a seed-scoped anchor. */
router.post('/presence-seeds/:id/outreach-anchors', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const { default: manualOutreachAnchorService } = await import(
      '../services/intelligence/ManualOutreachAnchorService.js'
    );
    const anchor = await manualOutreachAnchorService.createAnchor(
      { ...req.body, seedId: req.params.id },
      { userId: (req as any).user?.id, ip: req.ip, region: 'us-east-1' },
    );
    res.status(201).json({ success: true, data: anchor });
  } catch (error: any) {
    if (error?.name === 'ValidationError') {
      return res.status(400).json({ error: error.message });
    }
    logger.error('[POST /api/admin/directory-presence/presence-seeds/:id/outreach-anchors] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * POST /api/admin/directory-presence/presence-seeds/:id/outreach-anchors/suggest
 * Sibling-aware variant anchors: for every campaign linked to the seed
 * (primary/sibling/recovery), draft anchors from that campaign's briefing
 * variant + audit outreach_problems. Dual-scoped drafts (seed + campaign);
 * idempotent via evidence_refs provenance + observed_issue dedupe.
 */
router.post('/presence-seeds/:id/outreach-anchors/suggest', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const { default: manualOutreachAnchorService } = await import(
      '../services/intelligence/ManualOutreachAnchorService.js'
    );
    const result = await manualOutreachAnchorService.suggestVariantsForSeed(
      req.params.id,
      { userId: (req as any).user?.id, ip: req.ip, region: 'us-east-1' },
    );
    res.status(201).json({ success: true, data: result });
  } catch (error: any) {
    if (error?.name === 'ValidationError') {
      return res.status(400).json({ error: error.message });
    }
    logger.error('[POST /api/admin/directory-presence/presence-seeds/:id/outreach-anchors/suggest] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** GET /api/admin/directory-presence/outreach-anchors/:anchorId — get a single anchor. */
router.get('/outreach-anchors/:anchorId', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const { default: manualOutreachAnchorService } = await import(
      '../services/intelligence/ManualOutreachAnchorService.js'
    );
    const anchor = await manualOutreachAnchorService.getAnchor(req.params.anchorId);
    res.json({ success: true, data: anchor });
  } catch (error: any) {
    if (error?.name === 'NotFoundError') {
      return res.status(404).json({ error: 'anchor_not_found' });
    }
    logger.error('[GET /api/admin/directory-presence/outreach-anchors/:anchorId] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** PATCH /api/admin/directory-presence/outreach-anchors/:anchorId — update a draft anchor. */
router.patch('/outreach-anchors/:anchorId', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const { default: manualOutreachAnchorService } = await import(
      '../services/intelligence/ManualOutreachAnchorService.js'
    );
    const anchor = await manualOutreachAnchorService.updateAnchor(
      req.params.anchorId,
      req.body,
      { userId: (req as any).user?.id, ip: req.ip, region: 'us-east-1' },
    );
    res.json({ success: true, data: anchor });
  } catch (error: any) {
    if (error?.name === 'NotFoundError') {
      return res.status(404).json({ error: 'anchor_not_found' });
    }
    if (error?.name === 'ConflictError' || error?.name === 'ValidationError') {
      return res.status(409).json({ error: error.message });
    }
    logger.error('[PATCH /api/admin/directory-presence/outreach-anchors/:anchorId] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** POST /api/admin/directory-presence/outreach-anchors/:anchorId/activate — activate a draft anchor. */
router.post('/outreach-anchors/:anchorId/activate', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const { default: manualOutreachAnchorService } = await import(
      '../services/intelligence/ManualOutreachAnchorService.js'
    );
    const anchor = await manualOutreachAnchorService.activateAnchor(
      req.params.anchorId,
      { userId: (req as any).user?.id, ip: req.ip, region: 'us-east-1' },
    );
    res.json({ success: true, data: anchor });
  } catch (error: any) {
    if (error?.name === 'NotFoundError') {
      return res.status(404).json({ error: 'anchor_not_found' });
    }
    if (error?.name === 'ConflictError') {
      return res.status(409).json({ error: error.message });
    }
    logger.error('[POST /api/admin/directory-presence/outreach-anchors/:anchorId/activate] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** POST /api/admin/directory-presence/outreach-anchors/:anchorId/retire — retire an anchor. */
router.post('/outreach-anchors/:anchorId/retire', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const { default: manualOutreachAnchorService } = await import(
      '../services/intelligence/ManualOutreachAnchorService.js'
    );
    const anchor = await manualOutreachAnchorService.retireAnchor(
      req.params.anchorId,
      { userId: (req as any).user?.id, ip: req.ip, region: 'us-east-1' },
    );
    res.json({ success: true, data: anchor });
  } catch (error: any) {
    if (error?.name === 'NotFoundError') {
      return res.status(404).json({ error: 'anchor_not_found' });
    }
    if (error?.name === 'ConflictError') {
      return res.status(409).json({ error: error.message });
    }
    logger.error('[POST /api/admin/directory-presence/outreach-anchors/:anchorId/retire] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * POST /api/admin/directory-presence/outreach-anchors/:anchorId/contact
 * Record a seed-scoped contact event that used an anchor (§11.6, §12.5).
 * Writes verification results to directory_seed_outreach_touches +
 * directory_seed_nap_verifications for corrected facts.
 */
router.post('/outreach-anchors/:anchorId/contact', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const { default: manualOutreachAnchorService } = await import(
      '../services/intelligence/ManualOutreachAnchorService.js'
    );
    const { seedId, callResult, channel, verificationResults, contactEventId, notes } = req.body;
    if (!seedId || !callResult) {
      return res.status(400).json({ error: 'seedId and callResult are required' });
    }
    const result = await manualOutreachAnchorService.recordContactWithAnchor(
      {
        anchorId: req.params.anchorId,
        seedId,
        channel,
        callResult,
        verificationResults: verificationResults ?? [],
        contactEventId,
        notes,
      },
      { userId: (req as any).user?.id, ip: req.ip, region: 'us-east-1' },
    );
    res.status(201).json({ success: true, data: result });
  } catch (error: any) {
    if (error?.name === 'NotFoundError') {
      return res.status(404).json({ error: 'anchor_not_found' });
    }
    logger.error('[POST /api/admin/directory-presence/outreach-anchors/:anchorId/contact] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * GET /api/admin/directory-presence/presence-seeds/:id/call-script?anchorId=&kind=
 * Assemble the seed-side verification call script (spec §13.3 seed path).
 * anchorId is optional — the selected anchor's verification question, pain
 * probe, and recommended transition drive the middle stages.
 * kind='recon' returns the pre-campaign recon script (TOUCH LADDER §3/§7.5)
 * — gap state aggregated from the seed's touch metadata.
 */
router.get('/presence-seeds/:id/call-script', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const { default: callScriptService } = await import('../services/CallScriptService.js');
    const ctx = { userId: (req as any).user?.id, ip: req.ip, region: 'us-east-1' };
    const script = req.query.kind === 'recon'
      ? await callScriptService.assembleReconForSeed(req.params.id, ctx as any)
      : await callScriptService.assembleForSeed(
          req.params.id,
          req.query.anchorId as string | undefined,
          ctx as any,
        );
    res.json({ success: true, data: script });
  } catch (error: any) {
    if (error?.name === 'NotFoundError') {
      return res.status(404).json({ error: 'seed_not_found' });
    }
    logger.error('[GET /api/admin/directory-presence/presence-seeds/:id/call-script] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * POST /api/admin/directory-presence/presence-seeds/:id/compose
 * Return the deterministic composed enrichment for a seed. Seeds with a
 * primary-linked campaign compose through the campaign packet path (latest
 * audit narrative included); unlinked seeds get the audit: null market profile.
 */
router.post('/presence-seeds/:id/compose', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const result = await DirectoryPresenceSeedService.getComposedEnrichment(id, {
      region: 'us-east-1',
      userId: (req as any).user?.id,
      ip: req.ip || undefined,
      userAgent: req.get('User-Agent') || undefined,
    });
    res.json({ success: true, result });
  } catch (error: any) {
    const status = error?.message === 'seed_not_found' ? 404 : 500;
    if (status === 500) {
      logger.error('[POST /api/admin/directory-presence/presence-seeds/:id/compose] Error:', undefined, {
        error: { name: error?.name || 'Error', message: error?.message || String(error) },
      });
    }
    res.status(status).json({ error: error?.message || 'internal_error' });
  }
});

/**
 * POST /api/admin/directory-presence/presence-seeds/:id/reset
 * Reset a seed's description/keywords to the composed enrichment (campaign
 * packet for linked seeds, market profile otherwise) and clear operator override.
 */
router.post('/presence-seeds/:id/reset', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const result = await DirectoryPresenceSeedService.resetEnrichment(id, {
      actorType: 'user',
      actorId: (req as any).user?.id,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
    } as any);
    res.json({ success: true, result });
  } catch (error: any) {
    const status = error?.message === 'seed_not_found' ? 404 : 500;
    if (status === 500) {
      logger.error('[POST /api/admin/directory-presence/presence-seeds/:id/reset] Error:', undefined, {
        error: { name: error?.name || 'Error', message: error?.message || String(error) },
      });
    }
    res.status(status).json({ error: error?.message || 'internal_error' });
  }
});

// ─── Curated Public Reviews manage endpoints (spec §5.3) ──────────────────────
// Spec: docs/LocalBiz/CURATED_PUBLIC_REVIEWS_PROJECTION_SPEC.md

/** GET /api/admin/directory-presence/presence-seeds/:id/curated-reviews —
 *  projected reviews for the seed detail page's compact list. */
router.get('/presence-seeds/:id/curated-reviews', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const reviews = await CuratedPublicReviewsService.listForSeed(req.params.id);
    res.json({ success: true, reviews });
  } catch (error: any) {
    logger.error('[GET /api/admin/directory-presence/presence-seeds/:id/curated-reviews] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

const curatedReviewPatchSchema = z.object({
  showOnPublic: z.boolean().optional(),
  surfaces: z.array(z.enum(['place', 'directory', 'storefront'])).min(1).optional(),
  displayOrder: z.number().int().min(0).optional(),
  sourceUrl: z.string().url().max(2000).nullish(),
});

/** PATCH /api/admin/directory-presence/curated-reviews/:id —
 *  toggle visibility, reorder, retarget surfaces, fix the attribution link. */
router.patch('/curated-reviews/:id', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const parsed = curatedReviewPatchSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ error: 'validation_error', details: parsed.error.issues });
    }
    const review = await CuratedPublicReviewsService.update(req.params.id, parsed.data, {
      region: 'us-east-1',
      userId: (req as any).user?.id,
    });
    res.json({ success: true, review });
  } catch (error: any) {
    if (error instanceof HttpError) {
      return res.status(error.statusCode).json({ error: error.code, message: error.message });
    }
    logger.error('[PATCH /api/admin/directory-presence/curated-reviews/:id] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** DELETE /api/admin/directory-presence/curated-reviews/:id — remove a curated review. */
router.delete('/curated-reviews/:id', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    await CuratedPublicReviewsService.remove(req.params.id, {
      region: 'us-east-1',
      userId: (req as any).user?.id,
    });
    res.json({ success: true });
  } catch (error: any) {
    if (error instanceof HttpError) {
      return res.status(error.statusCode).json({ error: error.code, message: error.message });
    }
    logger.error('[DELETE /api/admin/directory-presence/curated-reviews/:id] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** GET /api/admin/directory-presence/presence-seeds/:id/curated-review-candidates —
 *  verbatim evidence pool for a seed (linked campaign intake/audits +
 *  prospect-queue snapshot platforms). Market-deployment dressing path. */
router.get('/presence-seeds/:id/curated-review-candidates', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const data = await CuratedPublicReviewsService.listCandidatesForSeed(req.params.id, {
      region: 'us-east-1',
      userId: (req as any).user?.id,
    });
    res.json({ success: true, data });
  } catch (error: any) {
    if (error instanceof HttpError) {
      return res.status(error.statusCode).json({ error: error.code, message: error.message });
    }
    logger.error('[GET /api/admin/directory-presence/presence-seeds/:id/curated-review-candidates] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

const seedCuratedReviewSchema = z.object({
  platform: z.string().min(1).max(40),
  authorName: z.string().max(255).nullish(),
  rating: z.number().min(1).max(5).nullish(),
  reviewText: z.string().min(1),
  reviewDate: z.string().max(40).nullish(),
  reviewDateLabel: z.string().max(80).nullish(),
  ownerResponse: z.string().nullish(),
  sourceKind: z.enum(['review_intake', 'audit_payload', 'analyst_entry', 'prospect_snapshot']).nullish(),
  sourceUrl: z.string().max(2000).nullish(),
  sourceExecutionId: z.string().max(255).nullish(),
  sourceAuditId: z.string().max(255).nullish(),
  accessedAt: z.string().max(40).nullish(),
  displayOrder: z.number().int().min(0).optional(),
});

const seedPersistSchema = z.object({
  surfaces: z.array(z.enum(['place', 'directory', 'storefront'])).min(1).optional(),
  reviews: z.array(seedCuratedReviewSchema).min(1),
});

/** POST /api/admin/directory-presence/presence-seeds/:id/curated-reviews —
 *  project the selected reviews onto this seed's public surfaces. */
router.post('/presence-seeds/:id/curated-reviews', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const parsed = seedPersistSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ error: 'validation_error', details: parsed.error.issues });
    }
    const result = await CuratedPublicReviewsService.persistForSeed(req.params.id, {
      surfaces: parsed.data.surfaces,
      reviews: parsed.data.reviews.map((r) => ({ ...r, sourceKind: r.sourceKind ?? 'analyst_entry' })),
    }, {
      region: 'us-east-1',
      userId: (req as any).user?.id,
    });
    res.status(201).json({ success: true, data: result });
  } catch (error: any) {
    if (error instanceof HttpError) {
      return res.status(error.statusCode).json({ error: error.code, message: error.message });
    }
    logger.error('[POST /api/admin/directory-presence/presence-seeds/:id/curated-reviews] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

export default router;
