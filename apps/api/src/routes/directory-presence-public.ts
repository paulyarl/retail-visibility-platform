/**
 * Public Directory Presence Routes
 *
 *   GET  /api/public/directory/claim/:token        — token summary (no auth)
 *   POST /api/public/directory/claim/:token/accept — bind owner (requires auth)
 *   GET  /api/public/directory/places               — categories with published presence listings
 *   GET  /api/public/directory/places/:categorySlug — published presence listings by category
 *   GET  /api/public/directory/places/:categorySlug/:city — filter by city within category
 *   POST /api/public/directory/places/:slug/events       — track one engagement event (Layer 3)
 *   POST /api/public/directory/places/:slug/events/batch — track up to 50 events (Layer 3)
 *   GET  /api/public/directory/legal-documents           — legal doc registry for intake-form consent
 *
 * The Layer 3 event routes serve both entry surfaces (unclaimed seeds at
 * /place/[slug] and claimed tenants at /directory/[slug]) — the slug is the
 * trust boundary; only published listings resolve.
 *
 * The GET claim is fully public so a business owner can see what listing they'd be
 * claiming before authenticating. The POST requires authentication (customer
 * or platform user) to bind the owner identity.
 * The places endpoints are public browse routes for the /place category pages.
 */

import { Router, Request, Response } from 'express';
import { z } from 'zod';
import multer from 'multer';
import DirectoryClaimService from '../services/DirectoryClaimService';
import DirectorySuggestionService, { suggestionInputSchema } from '../services/DirectorySuggestionService';
import DirectoryOwnerSubmissionService, { ownerSubmissionInputSchema } from '../services/DirectoryOwnerSubmissionService';
import DirectoryPresenceSeedService from '../services/DirectoryPresenceSeedService';
import slugSingletonService from '../services/SlugSingletonService';
import GrowthEngineAnalyticsService from '../services/GrowthEngineAnalyticsService';
import { slugify } from '../utils/slug';
import { prisma } from '../prisma';
import { getDirectPool } from '../utils/db-pool';
import { logger } from '../logger';
import { unifiedConfig } from '../config/unifiedConfig';
import {
  buildPlacesSitemap,
  buildProductEntries,
  buildStorefrontEntries,
  renderSitemapIndex,
  renderUrlset,
  resolveSitemapBaseUrl,
  type SitemapEntry,
} from '../lib/sitemap';
import { platformApex } from '../lib/storefront-url';
import { validateAttachment } from '../validators/recovery-intake.schema';
import { optionalCustomerAuth, optionalAuth } from '../middleware/auth';
import CategoryMarketEnrichmentService from '../services/CategoryMarketEnrichmentService';
import LocationMarketEnrichmentService from '../services/LocationMarketEnrichmentService';
import directoryPresenceAnalyticsService, {
  checkDirectoryPresenceRateLimit,
} from '../services/DirectoryPresenceAnalyticsService';
import { seedPublishableSql } from '../services/directory/seedPublishability';
import { US_STATE_SLUG_TOKENS } from '../lib/usStateSlugTokens';
import {
  fetchLiveSlugCandidates,
  matchSeedSlugVariant,
  SLUG_SURFACES,
  type SlugSurface,
} from '../services/directory/seedSlugVariants';
import { resolveSlugAlias } from '../services/directory/slugAliases';
import { CLAIM_LEGAL_DOCUMENTS } from '../lib/legal-documents';
import crypto from 'crypto';

const router = Router();

// ─── Layer 3 — engagement event capture (public, slug-gated) ─────────────
// Mirrors the gallery public event routes: slug-gated, rate-limited,
// fire-and-forget. The slug is the trust boundary (only published seed or
// claimed listings resolve), so no auth is required.

const directoryPresenceEventSchema = z.object({
  sessionId: z.string().max(100).optional(),
  eventType: z.enum([
    'listing_viewed',
    'claim_clicked',
    'call_clicked',
    'directions_clicked',
    'storefront_clicked',
    'qr_scanned',
    'session_heartbeat',
    'session_end',
    // Exit-signal events — traffic leaving the entry surface. `detail`
    // carries the target: keyword text (keyword_clicked),
    // 'category:<name>' | 'city:<name>' | 'shelf:<label>' (category_clicked),
    // destination key 'website' | 'facebook' | 'instagram' | ... (external_link_clicked).
    'keyword_clicked',
    'category_clicked',
    'external_link_clicked',
    'email_clicked',
  ]),
  dwellMs: z.number().int().min(0).max(24 * 60 * 60 * 1000).optional(),
  referrer: z.string().max(500).optional(),
  /** Event-specific detail — keyword text, chip target, or external destination key. */
  detail: z.string().max(255).optional(),
});

const directoryPresenceEventBatchSchema = z.object({
  events: z.array(directoryPresenceEventSchema).min(1).max(50),
});

/**
 * Resolve a published directory entry by slug. Accepts BOTH entry surfaces:
 * unclaimed seeds (served at /place/[slug]) and claimed tenants (served at
 * /directory/[slug]). listing_origin is provenance — a seed listing is
 * identified by its seed row, which also covers the volunteered origins
 * (public_suggestion / owner_submitted / owner_request / chain_spawn).
 * Returns null for unknown / unpublished slugs.
 */
async function resolveEntryListingBySlug(slug: string) {
  if (!slug || typeof slug !== 'string') return null;
  return prisma.directory_listings_list.findFirst({
    where: {
      slug,
      is_published: true,
      OR: [
        { listing_origin: { in: ['directory_seed', 'claimed'] } },
        { directory_presence_seeds: { isNot: null } },
      ],
    },
    select: { id: true, tenant_id: true, slug: true, listing_origin: true },
  });
}

// ─── Layer 3 — shelf surface engagement (public, slug-gated) ─────────────
// Shelf surfaces (category / location / store-type / home) are public browse
// pages with no listing row, so they get their own event route. The surface is
// enum-validated and the ref is slug-shaped; no DB lookup (rate limit bounds
// junk — see AGENTS.md "Directory Presence Traffic Surface").

const SHELF_EVENT_SCHEMA = z.object({
  sessionId: z.string().max(100).optional(),
  eventType: z.enum([
    'shelf_viewed',
    'listing_viewed',
    'listing_clicked',
    'filter_applied',
    'session_heartbeat',
    'session_end',
  ]),
  dwellMs: z.number().int().min(0).max(24 * 60 * 60 * 1000).optional(),
  referrer: z.string().max(500).optional(),
  /** Event-specific detail — e.g. the filter key for `filter_applied`. */
  detail: z.string().max(255).optional(),
});

const shelfEventBatchSchema = z.object({
  events: z.array(SHELF_EVENT_SCHEMA).min(1).max(50),
});

const shelfSurfaceSchema = z.enum([
  'place_category',
  'place_city',
  'directory_category',
  'directory_location',
  'directory_store_type',
  'directory_home',
  'seed_preview',
]);

const shelfRefSchema = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/);

/**
 * Preview storefront events are keyed by the preview tenant (spec §6b/B-3).
 * Resolve the shop slug to its seed_preview demo tenant — null for anything
 * else, so a crafted slug can't attach events to a real tenant.
 */
async function resolveSeedPreviewTenantId(slug: string): Promise<string | null> {
  const tenant = await prisma.tenants.findFirst({
    where: { slug, is_demo: true, demo_template: 'seed_preview' },
    select: { id: true },
  });
  return tenant?.id ?? null;
}

/**
 * POST /api/public/directory/surfaces/:surface/:ref/events
 *
 * Track one shelf engagement event. Public, surface-enum + slug-validated,
 * rate limited, fire-and-forget (always 200 on valid input).
 */
router.post('/surfaces/:surface/:ref/events', async (req: Request, res: Response) => {
  try {
    const surface = shelfSurfaceSchema.safeParse(req.params.surface);
    const ref = shelfRefSchema.safeParse(req.params.ref);
    const parsed = SHELF_EVENT_SCHEMA.safeParse(req.body);
    if (!surface.success || !ref.success || !parsed.success) {
      return res.status(400).json({ success: false, error: 'validation_error' });
    }

    const ip = req.ip || req.connection.remoteAddress || 'unknown';
    if (!checkDirectoryPresenceRateLimit(ip)) {
      return res.status(429).json({ success: false, error: 'rate_limited', message: 'Too many events. Please slow down.' });
    }

    // seed_preview events are keyed by the preview tenant; other shelf
    // surfaces have no tenant and stay null.
    const tenantId =
      surface.data === 'seed_preview' ? await resolveSeedPreviewTenantId(ref.data) : null;
    if (surface.data === 'seed_preview' && !tenantId) {
      return res.status(200).json({ success: true, tracked: false });
    }

    directoryPresenceAnalyticsService.trackEvent({
      tenantId,
      listingId: null,
      slug: ref.data,
      surface: surface.data,
      entityRef: ref.data,
      sessionId: parsed.data.sessionId,
      eventType: parsed.data.eventType,
      dwellMs: parsed.data.dwellMs,
      referrer: parsed.data.referrer,
      detail: parsed.data.detail,
      userAgent: req.headers['user-agent'],
      ip,
    }).catch(() => { /* fire-and-forget */ });

    return res.status(200).json({ success: true, tracked: true });
  } catch (error: any) {
    logger.error('[POST /api/public/directory/surfaces/:surface/:ref/events] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    return res.status(200).json({ success: true, tracked: false });
  }
});

/** POST /api/public/directory/surfaces/:surface/:ref/events/batch — up to 50 events. */
router.post('/surfaces/:surface/:ref/events/batch', async (req: Request, res: Response) => {
  try {
    const surface = shelfSurfaceSchema.safeParse(req.params.surface);
    const ref = shelfRefSchema.safeParse(req.params.ref);
    const parsed = shelfEventBatchSchema.safeParse(req.body);
    if (!surface.success || !ref.success || !parsed.success) {
      return res.status(400).json({ success: false, error: 'validation_error' });
    }

    const ip = req.ip || req.connection.remoteAddress || 'unknown';
    if (!checkDirectoryPresenceRateLimit(ip)) {
      return res.status(429).json({ success: false, error: 'rate_limited', message: 'Too many events. Please slow down.' });
    }

    const tenantId =
      surface.data === 'seed_preview' ? await resolveSeedPreviewTenantId(ref.data) : null;
    if (surface.data === 'seed_preview' && !tenantId) {
      return res.status(200).json({ success: true, tracked: 0 });
    }

    const inputs = parsed.data.events.map((e) => ({
      tenantId,
      listingId: null,
      slug: ref.data,
      surface: surface.data,
      entityRef: ref.data,
      sessionId: e.sessionId,
      eventType: e.eventType,
      dwellMs: e.dwellMs,
      referrer: e.referrer,
      detail: e.detail,
      userAgent: req.headers['user-agent'],
      ip,
    }));

    directoryPresenceAnalyticsService.trackEvents(inputs).catch(() => { /* fire-and-forget */ });

    return res.status(200).json({ success: true, tracked: inputs.length });
  } catch (error: any) {
    logger.error('[POST /api/public/directory/surfaces/:surface/:ref/events/batch] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    return res.status(200).json({ success: true, tracked: 0 });
  }
});

/**
 * POST /api/public/directory/places/:slug/events
 *
 * Track a single engagement event. Public, slug-gated — no auth required.
 * Rate limited 60/min per IP. Always returns 200 on a resolved slug
 * (fire-and-forget) — mirrors the gallery route.
 */
router.post('/places/:slug/events', async (req: Request, res: Response) => {
  try {
    const parsed = directoryPresenceEventSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: 'validation_error', details: parsed.error.issues });
    }

    const ip = req.ip || req.connection.remoteAddress || 'unknown';
    if (!checkDirectoryPresenceRateLimit(ip)) {
      return res.status(429).json({ success: false, error: 'rate_limited', message: 'Too many events. Please slow down.' });
    }

    const listing = await resolveEntryListingBySlug(req.params.slug);
    if (!listing) {
      return res.status(404).json({ success: false, error: 'listing_not_found' });
    }

    directoryPresenceAnalyticsService.trackEvent({
      tenantId: listing.tenant_id,
      listingId: listing.id,
      slug: listing.slug ?? req.params.slug,
      surface: listing.listing_origin === 'directory_seed' ? 'place_entry' : 'directory_entry',
      entityRef: listing.slug ?? req.params.slug,
      sessionId: parsed.data.sessionId,
      eventType: parsed.data.eventType,
      dwellMs: parsed.data.dwellMs,
      referrer: parsed.data.referrer,
      detail: parsed.data.detail,
      userAgent: req.headers['user-agent'],
      ip,
    }).catch(() => { /* fire-and-forget — errors logged in service */ });

    return res.status(200).json({ success: true, tracked: true });
  } catch (error: any) {
    logger.error('[POST /api/public/directory/places/:slug/events] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    return res.status(200).json({ success: true, tracked: false });
  }
});

/**
 * POST /api/public/directory/places/:slug/events/batch
 *
 * Track up to 50 engagement events in one call (used by the sendBeacon
 * session_end path). Public, slug-gated, rate limited, fire-and-forget.
 */
router.post('/places/:slug/events/batch', async (req: Request, res: Response) => {
  try {
    const parsed = directoryPresenceEventBatchSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: 'validation_error', details: parsed.error.issues });
    }

    const ip = req.ip || req.connection.remoteAddress || 'unknown';
    if (!checkDirectoryPresenceRateLimit(ip)) {
      return res.status(429).json({ success: false, error: 'rate_limited', message: 'Too many events. Please slow down.' });
    }

    const listing = await resolveEntryListingBySlug(req.params.slug);
    if (!listing) {
      return res.status(404).json({ success: false, error: 'listing_not_found' });
    }

    const inputs = parsed.data.events.map((e) => ({
      tenantId: listing.tenant_id,
      listingId: listing.id,
      slug: listing.slug ?? req.params.slug,
      surface: listing.listing_origin === 'directory_seed' ? 'place_entry' : 'directory_entry',
      entityRef: listing.slug ?? req.params.slug,
      sessionId: e.sessionId,
      eventType: e.eventType,
      dwellMs: e.dwellMs,
      referrer: e.referrer,
      detail: e.detail,
      userAgent: req.headers['user-agent'],
      ip,
    }));

    directoryPresenceAnalyticsService.trackEvents(inputs).catch(() => { /* fire-and-forget */ });

    return res.status(200).json({ success: true, tracked: inputs.length });
  } catch (error: any) {
    logger.error('[POST /api/public/directory/places/:slug/events/batch] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    return res.status(200).json({ success: true, tracked: 0 });
  }
});

/** GET /api/public/directory/claim/:token — public token summary */
router.get('/claim/:token', async (req: Request, res: Response) => {
  try {
    const { token } = req.params;
    if (!token || typeof token !== 'string') {
      return res.status(400).json({ error: 'token_required' });
    }

    const summary = await DirectoryClaimService.getTokenSummary(token);
    if (!summary) {
      return res.status(404).json({ error: 'token_not_found' });
    }

    // Don't expose tenant_id in the public summary
    res.json({
      success: true,
      summary: {
        ...summary,
        // keep internal tenantId out of public response
        tenantId: undefined,
      },
    });
  } catch (error) {
    logger.error('[GET /api/public/directory/claim/:token] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** GET /api/public/directory/claim-code/:shortCode — resolve 6-char short code to token */
router.get('/claim-code/:shortCode', async (req: Request, res: Response) => {
  try {
    const { shortCode } = req.params;
    if (!shortCode || !/^[A-Za-z0-9]{4,8}$/.test(shortCode)) {
      return res.status(404).json({ error: 'claim_link_not_found' });
    }

    const resolved = await DirectoryPresenceSeedService.resolveClaimShortCode(shortCode);
    if (!resolved) {
      return res.status(404).json({ error: 'claim_link_not_found' });
    }

    return res.json({ success: true, token: resolved.token });
  } catch (error) {
    logger.error('[GET /api/public/directory/claim-code/:shortCode] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** POST /api/public/directory/suggestions — suggest a missing business */
router.post('/suggestions', async (req: Request, res: Response) => {
  try {
    const parse = suggestionInputSchema.safeParse(req.body || {});
    if (!parse.success) {
      return res.status(400).json({
        error: 'invalid_input',
        issues: parse.error.flatten().fieldErrors,
      });
    }

    // Intake challenge — ALTCHA proof-of-work (math accepted during the
    // transition window). Additive to the service-layer honeypot + rate limiting.
    const { verifyIntakeChallenge } = await import('../services/AltchaService');
    if (!(await verifyIntakeChallenge(req.body))) {
      return res.status(400).json({ error: 'captcha_failed', message: 'Verification failed. Please try again.' });
    }

    const forwarded = req.headers['x-forwarded-for'] as string | undefined;
    const submitterIp = forwarded || req.socket?.remoteAddress || (req as any).ip;

    const result = await DirectorySuggestionService.createSuggestion(parse.data, submitterIp);

    if (result.duplicate) {
      return res.status(409).json({
        error: 'already_listed',
        message: 'This business appears to already be in the directory.',
        existing: {
          id: result.duplicate.id,
          businessName: result.duplicate.businessName,
          slug: result.duplicate.slug,
          city: result.duplicate.city,
          state: result.duplicate.state,
        },
      });
    }

    if (result.error) {
      return res.status(result.statusCode).json({ error: result.error });
    }

    const suggestions = [result.suggestion, ...(result.siblings ?? [])].filter(Boolean);
    res.status(201).json({
      success: true,
      suggestionId: result.suggestion?.id,
      suggestionIds: suggestions.map((s: any) => s.id),
      locationCount: suggestions.length,
      skippedDuplicates: result.skippedDuplicates?.length || undefined,
      message: 'Suggestion received. It will be reviewed before publishing.',
    });
  } catch (error) {
    logger.error('[POST /api/public/directory/suggestions] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * GET /api/public/directory/legal-documents — the current legal document
 * registry (labels, paths, versions). Public intake forms fetch this at
 * render so the acceptance checkbox links to — and the submitted payload
 * pins — the current document versions (same registry the claim page's
 * summary embeds).
 */
router.get('/legal-documents', async (_req: Request, res: Response) => {
  res.json({ legalDocuments: CLAIM_LEGAL_DOCUMENTS });
});

/** POST /api/public/directory/submissions — owner submits their own business to be listed */
router.post('/submissions', optionalCustomerAuth, async (req: Request, res: Response) => {
  try {
    const parse = ownerSubmissionInputSchema.safeParse(req.body || {});
    if (!parse.success) {
      return res.status(400).json({
        error: 'invalid_input',
        issues: parse.error.flatten().fieldErrors,
      });
    }

    // Intake challenge — ALTCHA proof-of-work (math accepted during the
    // transition window). Additive to the service-layer honeypot + rate
    // limiting; required because the pending path sends verification emails.
    const { verifyIntakeChallenge } = await import('../services/AltchaService');
    if (!(await verifyIntakeChallenge(req.body))) {
      return res.status(400).json({ error: 'captcha_failed', message: 'Verification failed. Please try again.' });
    }

    const customer = (req as any).customer;
    const forwarded = req.headers['x-forwarded-for'] as string | undefined;
    const submitterIp = forwarded || req.socket?.remoteAddress || (req as any).ip;

    const actorType = customer?.id ? 'customer' : 'user';
    const actorId = customer?.id || 'anonymous';

    const result = await DirectoryOwnerSubmissionService.submit(parse.data, {
      actorType,
      actorId,
      ip: submitterIp,
      userAgent: req.headers['user-agent'] as string | undefined,
    });

    if (result.duplicate) {
      return res.status(409).json({
        error: 'already_listed',
        message: 'This business appears to already be in the directory.',
        existing: {
          id: result.duplicate.id,
          businessName: result.duplicate.businessName,
          slug: result.duplicate.slug,
          city: result.duplicate.city,
          state: result.duplicate.state,
        },
      });
    }

    if (result.error) {
      return res.status(result.statusCode).json({ error: result.error });
    }

    if (result.seed) {
      res.status(201).json({ success: true, seed: result.seed });
    } else {
      res.status(202).json({
        success: true,
        pending: true,
        message: 'Please check your email to confirm the submission.',
        email: result.pending?.email,
      });
    }
  } catch (error) {
    logger.error('[POST /api/public/directory/submissions] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** POST /api/public/directory/submissions/verify — confirm an email-verified owner submission */
router.post('/submissions/verify', async (req: Request, res: Response) => {
  try {
    const { token } = req.body || {};
    if (!token || typeof token !== 'string') {
      return res.status(400).json({ error: 'token_required' });
    }

    const result = await DirectoryOwnerSubmissionService.verifyToken(token);

    if (result.error) {
      return res.status(result.statusCode).json({ error: result.error });
    }

    res.status(201).json({ success: true, seed: result.seed });
  } catch (error) {
    logger.error('[POST /api/public/directory/submissions/verify] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * Owner claim-time verification payload (migration 274). The claim page
 * requires the owner to confirm categories + attributes before the claim can
 * be initiated — confirmation is a contract of consent minted on the seed.
 * Category labels outside the platform/vocab set are held for operator
 * acceptance (owner_proposed_categories), never written straight through.
 */
const ownerVerificationSchema = z.object({
  primaryCategory: z.string().min(1).max(100),
  secondaryCategories: z.array(z.string().min(1).max(100)).max(20),
  proposedCategories: z.array(z.string().min(1).max(100)).max(20).optional(),
  attributes: z
    .array(
      z.object({
        key: z.string().max(64).optional(),
        label: z.string().min(1).max(100),
      }),
    )
    .max(60),
  confirmed: z.literal(true),
  legalAcceptance: z
    .object({
      accepted: z.boolean(),
      termsVersion: z.string().min(1).max(64),
      privacyVersion: z.string().min(1).max(64),
    })
    .optional(),
});

/** POST /api/public/directory/claim/:token/initiate — initiate claim (sends OTP if required) */
router.post('/claim/:token/initiate', optionalAuth, optionalCustomerAuth, async (req: Request, res: Response) => {
  try {
    const { token } = req.params;
    if (!token || typeof token !== 'string') {
      return res.status(400).json({ error: 'token_required' });
    }

    const ip = req.ip || req.connection.remoteAddress || 'unknown';
    if (!checkDirectoryPresenceRateLimit(ip)) {
      return res.status(429).json({ error: 'rate_limited', message: 'Too many attempts. Please slow down.' });
    }

    // Extract customer info (if authenticated) for operator-approval requests
    let customer = (req as any).customer;
    const platformUser = (req as any).user;

    // Claimant verification fields (from the claim form body)
    const body = req.body || {};
    const claimantFirstName = body.claimantFirstName?.trim() || undefined;
    const claimantMiddleName = body.claimantMiddleName?.trim() || undefined;
    const claimantLastName = body.claimantLastName?.trim() || undefined;
    const claimantPhone = body.claimantPhone?.trim() || undefined;
    const claimantBusinessAddress = body.claimantBusinessAddress?.trim() || undefined;

    // Direct JWT fallback: if optionalCustomerAuth didn't set req.customer,
    // try to parse the customer JWT from the Authorization header directly.
    // PublicApiSingleton may not forward the header through makeDefaultRequest,
    // but if it does, the middleware should have already handled it.
    if (!customer) {
      try {
        const { CustomerTokenService } = await import('../services/CustomerTokenService');
        const tokenService = CustomerTokenService.getInstance();
        const bearerToken = CustomerTokenService.extractBearerToken(req);
        if (bearerToken) {
          const payload = tokenService.verifyAccessToken(bearerToken);
          if (payload?.customerId) {
            // Fetch customer details to get email + name
            const { prisma } = await import('../prisma');
            const custRows = await prisma.$queryRaw<any[]>`
              SELECT id, email, first_name, last_name, email_verified FROM customers WHERE id = ${payload.customerId} LIMIT 1
            `;
            if (custRows[0]) {
              customer = {
                id: custRows[0].id,
                email: custRows[0].email,
                firstName: custRows[0].first_name,
                lastName: custRows[0].last_name,
                email_verified: custRows[0].email_verified,
              };
            }
          }
        }
      } catch {
        // Token invalid or expired — continue with body fallback
      }
    }

    // Use JWT-parsed identity if available; fall back to frontend-provided
    // values (the PublicApiSingleton may not forward the Authorization header
    // through makeDefaultRequest, so optionalCustomerAuth might not set
    // req.customer even when the customer is logged in on the frontend).
    // Final fallback: x-customer-id / x-customer-email headers sent from
    // localStorage customer_identity_cache.
    const headerCustomerId = req.get('x-customer-id') || undefined;
    const headerCustomerEmail = req.get('x-customer-email') || undefined;
    const actorId = customer?.id || platformUser?.id || body.customerId || headerCustomerId || undefined;
    const customerEmail = customer?.email || platformUser?.email || body.customerEmail || headerCustomerEmail || undefined;
    const customerName =
      [customer?.firstName || customer?.first_name, customer?.lastName || customer?.last_name].filter(Boolean).join(' ') ||
      [claimantFirstName, claimantLastName].filter(Boolean).join(' ') ||
      undefined;

    // Proof-of-inbox gate (migration 358): an operator-approval claim files
    // a pending request immediately only when the claimant email is already
    // proven — platform (Auth0) session, or a customer with
    // email_verified=true. Body/header-supplied identity is self-asserted
    // and never counts as verified.
    const claimantEmailVerified =
      !!platformUser || customer?.email_verified === true || customer?.emailVerified === true;

    // Claim-time owner verification (migration 274). Absent on OTP resends —
    // the service only requires it while the seed has no owner_verified_at.
    let verification: any;
    if (body.verification !== undefined) {
      const parsedVerification = ownerVerificationSchema.safeParse(body.verification);
      if (!parsedVerification.success) {
        return res.status(400).json({
          error: 'invalid_verification',
          issues: parsedVerification.error.flatten().fieldErrors,
        });
      }
      verification = parsedVerification.data;
    }

    const result = await DirectoryClaimService.initiateClaim(token, {
      actorType: 'customer',
      actorId,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
      customerEmail,
      customerName,
      claimantFirstName,
      claimantMiddleName,
      claimantLastName,
      claimantPhone,
      claimantBusinessAddress,
      claimantEmailVerified,
    } as any, verification);

    if (result.error) {
      const statusMap: Record<string, number> = {
        invalid_token: 404,
        token_expired: 410,
        already_claimed: 409,
        verification_required: 400,
        verification_not_confirmed: 400,
        legal_acceptance_required: 400,
        legal_acceptance_version_mismatch: 400,
        claimant_email_required: 400,
        email_send_failed: 502,
      };
      return res.status(statusMap[result.error] || 400).json({
        error: result.error,
        ownerVerificationRequired: result.ownerVerificationRequired || undefined,
        legalAcceptanceRequired: result.legalAcceptanceRequired || undefined,
      });
    }

    res.json({
      success: true,
      verificationRequired: result.verificationRequired,
      sentTo: result.sentTo,
      operatorApprovalRequired: result.operatorApprovalRequired,
      claimantVerificationRequired: result.claimantVerificationRequired,
      requestId: result.requestId,
      proposedCategories: result.proposedCategories,
    });
  } catch (error) {
    logger.error('[POST /api/public/directory/claim/:token/initiate] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** POST /api/public/directory/claim/:token/accept — bind owner (requires auth) */
router.post('/claim/:token/accept', optionalAuth, optionalCustomerAuth, async (req: Request, res: Response) => {
  try {
    const { token } = req.params;
    if (!token || typeof token !== 'string') {
      return res.status(400).json({ error: 'token_required' });
    }

    const ip = req.ip || req.connection.remoteAddress || 'unknown';
    if (!checkDirectoryPresenceRateLimit(ip)) {
      return res.status(429).json({ error: 'rate_limited', message: 'Too many attempts. Please slow down.' });
    }

    // Auth: the caller must be authenticated. We accept both customer JWT
    // and platform user auth. The middleware that sets req.user or
    // req.customer should have run before this route.
    const platformUser = (req as any).user;
    const customer = (req as any).customer;
    const userId = platformUser?.id || customer?.id || null;
    const isCustomer = !platformUser && !!customer;

    if (!userId) {
      return res.status(401).json({ error: 'authentication_required' });
    }

    const { otpCode } = req.body || {};

    const result = await DirectoryClaimService.acceptClaim(token, userId, isCustomer, {
      actorType: isCustomer ? 'customer' : 'user',
      actorId: userId,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
      customerEmail: customer?.email || platformUser?.email || (req.body || {}).customerEmail || req.get('x-customer-email') || undefined,
      customerName: [customer?.firstName, customer?.lastName].filter(Boolean).join(' ')
        || [platformUser?.firstName, platformUser?.lastName].filter(Boolean).join(' ')
        || undefined,
    } as any, otpCode);

    if (!result.success) {
      const statusMap: Record<string, number> = {
        invalid_token: 404,
        token_expired: 410,
        already_claimed: 409,
        otp_required: 400,
        otp_not_found: 400,
        otp_expired: 410,
        invalid_otp: 403,
        otp_max_attempts: 429,
        pending_operator_approval: 202,
      };
      return res.status(statusMap[result.message] || 400).json({
        error: result.message,
      });
    }

    res.json({
      success: true,
      tenantId: result.tenantId,
      seedId: result.seedId,
      message: 'claimed',
      userTokens: result.userTokens,
      requiresPasswordSetup: result.requiresPasswordSetup,
      platformUserId: result.platformUserId,
      // Gateway upgrade preview (claim handoff spec) — embedded so the
      // success screen can render package rung cards without a
      // platform (Auth0) session.
      currentTier: result.currentTier,
      isGatewayUpgrade: result.isGatewayUpgrade,
      upgradeOptions: result.upgradeOptions,
      solutions: result.solutions,
    });
  } catch (error) {
    logger.error('[POST /api/public/directory/claim/:token/accept] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * POST /api/public/directory/claim-requests/verify — confirm the claimant's
 * email and file the pending claim request for operator review
 * (migration 358). The verification link is emailed by
 * /claim/:token/initiate when the claim needs operator approval and the
 * claimant's email isn't already proven.
 */
router.post('/claim-requests/verify', async (req: Request, res: Response) => {
  try {
    const { token } = req.body || {};
    if (!token || typeof token !== 'string') {
      return res.status(400).json({ error: 'token_required' });
    }

    const ip = req.ip || req.connection.remoteAddress || 'unknown';
    if (!checkDirectoryPresenceRateLimit(ip)) {
      return res.status(429).json({ error: 'rate_limited', message: 'Too many attempts. Please slow down.' });
    }

    const result = await DirectoryClaimService.verifyClaimRequestEmail(token, {
      ip,
      userAgent: req.get('User-Agent'),
    });

    if (!result.success) {
      const statusMap: Record<string, number> = {
        token_not_found: 404,
        token_already_verified: 410,
        token_expired: 410,
        already_claimed: 409,
      };
      return res.status(statusMap[result.error!] || 400).json({
        error: result.error,
        claimToken: result.claimToken,
      });
    }

    res.json({
      success: true,
      requestId: result.requestId,
      claimToken: result.claimToken,
      businessName: result.businessName,
    });
  } catch (error) {
    logger.error('[POST /api/public/directory/claim-requests/verify] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

// ====================
// Public presence browse endpoints (for /place category pages)
// ====================
// Reuses platform_categories as the canonical category source (same system
// as the tenant directory settings at /t/[tenantId]/settings/directory and
// the GBP category settings at /t/[tenantId]/settings/gbp-category).
// directory_presence_seeds.category is a free-form string that matches
// platform_categories.name; we join to get proper slugs, hierarchy, and
// metadata rather than deriving slugs from the free-form string.

/** GET /api/public/directory/places — categories with published presence listings */
router.get('/places', async (req: Request, res: Response) => {
  try {
    const pool = getDirectPool();
    // Two-way shelf coverage — seeds file on their primary shelf; claimed
    // listings stay on the index via primary_category + secondary_categories
    // (the claim-gated multi-shelf projection). DISTINCT listing+label so a
    // duplicated label in both fields can't double-count a business.
    const result = await pool.query(
      `SELECT
         shelf.category,
         pc.slug AS category_slug,
         pc.id AS category_id,
         pc.icon_emoji,
         pc.parent_id,
         pc.level,
         shelf.city,
         shelf.state,
         COUNT(*) as place_count
       FROM (
         SELECT DISTINCT dll.id AS listing_id, dps.category AS category, dps.city, dps.state
         FROM directory_presence_seeds dps
         JOIN directory_listings_list dll ON dll.id = dps.listing_id
         WHERE dps.status IN ('published', 'invited') AND dll.is_published = true

         UNION ALL

         SELECT DISTINCT dll.id AS listing_id, cat.label AS category, dll.city, dll.state
         FROM directory_listings_list dll
         JOIN LATERAL (
           SELECT dll.primary_category AS label
           UNION SELECT s.label FROM unnest(dll.secondary_categories) s(label)
         ) cat ON true
         WHERE dll.is_published = true
           AND dll.listing_origin = 'claimed'
           AND cat.label IS NOT NULL AND btrim(cat.label) <> ''
       ) shelf
       LEFT JOIN platform_categories pc ON LOWER(pc.name) = LOWER(shelf.category)
       GROUP BY shelf.category, pc.slug, pc.id, pc.icon_emoji, pc.parent_id, pc.level, shelf.city, shelf.state
       ORDER BY shelf.category ASC, shelf.city ASC`,
      [],
    );

    // Group by category with city breakdowns
    const categoryMap: Record<string, {
      category: string;
      slug: string;
      categoryId: string | null;
      iconEmoji: string | null;
      parentId: string | null;
      level: number | null;
      placeCount: number;
      cities: { city: string; state: string; placeCount: number }[];
    }> = {};

    for (const row of result.rows) {
      // Use platform_categories slug if available, otherwise fall back to name-based slug
      const slug = row.category_slug || row.category.toLowerCase().replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, '-');
      if (!categoryMap[slug]) {
        categoryMap[slug] = {
          category: row.category,
          slug,
          categoryId: row.category_id || null,
          iconEmoji: row.icon_emoji || null,
          parentId: row.parent_id || null,
          level: row.level !== null ? parseInt(row.level) : null,
          placeCount: 0,
          cities: [],
        };
      }
      categoryMap[slug].placeCount += parseInt(row.place_count);
      categoryMap[slug].cities.push({
        city: row.city,
        state: row.state,
        placeCount: parseInt(row.place_count),
      });
    }

    const categories = Object.values(categoryMap).sort((a, b) => b.placeCount - a.placeCount);

    res.json({
      success: true,
      categories,
      totalPlaces: categories.reduce((sum, c) => sum + c.placeCount, 0),
    });
  } catch (error) {
    logger.error('[GET /api/public/directory/places] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

const PRODUCT_QUERY_STOP_WORDS = new Set([
  'a', 'an', 'and', 'at', 'buy', 'for', 'in', 'location', 'locator', 'market', 'me',
  'near', 'nearby', 'of', 'product', 'store', 'stores', 'the', 'to', 'where',
]);

/**
 * Reduce a shopper product-availability query to the product evidence terms.
 * “dried fish near me” → “dried fish”; “where to buy taharka ice cream” →
 * “taharka ice cream”. Used only for carried-product attribution matching —
 * never as an inventory/stock predicate.
 */
function productAttributionTerms(q: string): string {
  return q
    .toLowerCase()
    .replace(/[?.!,]+/g, ' ')
    .split(/\s+/)
    .filter((t) => t && !PRODUCT_QUERY_STOP_WORDS.has(t))
    .join(' ')
    .trim();
}

/** GET /api/public/directory/places/search — full-text search across presence listings
 *  NOTE: registered BEFORE /places/:categorySlug — a static sibling must precede a
 *  param route or the param route shadows it (route-lint catchall ordering). */
router.get('/places/search', async (req: Request, res: Response) => {
  try {
    const q = (req.query.q as string || '').trim();
    const category = req.query.category as string | undefined;
    const city = req.query.city as string | undefined;
    const snapEbt = req.query.snapEbt === 'true';
    // OQ1 — public fulfillment filters (migration 337). Only `= true`
    // matches; NULL (unobserved) and false (explicit negative) both exclude.
    const delivery = req.query.delivery === 'true';
    const pickup = req.query.pickup === 'true';
    const sort = (req.query.sort as string) || 'name';
    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    const perPage = Math.min(48, Math.max(1, parseInt(req.query.perPage as string) || 24));
    const offset = (page - 1) * perPage;

    const pool = getDirectPool();

    // Two-way pool — the search covers unclaimed seeds AND claimed listings
    // (claimed rows match q/name/category/city on their listing columns; their
    // secondary_categories filings legitimately match the category filter).
    // Each branch gets its own WHERE over the same shared params.
    const params: any[] = [];
    let paramIdx = 1;

    let productMatchExpr = 'false';
    let qClause = '';
    if (q) {
      const productTerms = productAttributionTerms(q);
      const productParamIdx = paramIdx + 1;
      productMatchExpr = `EXISTS (
        SELECT 1
        FROM jsonb_array_elements(
          CASE WHEN jsonb_typeof(dll.attributes) = 'array' THEN dll.attributes ELSE '[]'::jsonb END
        ) attr
        WHERE COALESCE(attr->>'key', '') LIKE 'carries\\_%'
          AND (
            COALESCE((attr->>'ownerConfirmed')::boolean, false) = true
            OR attr->>'sourcePlatform' IN ('owner_confirmed', 'owner_intake', 'owner_claim')
          )
          AND to_tsvector(
            'english',
            coalesce(attr->>'label', '') || ' ' || replace(coalesce(attr->>'key', ''), '_', ' ')
          ) @@ plainto_tsquery('english', $${productParamIdx})
      )`;
      qClause = ` AND (
        to_tsvector('english', coalesce(dll.business_name,'') || ' ' || coalesce(dll.city,'') || ' ' || coalesce(dll.state,'') || ' ' || coalesce(dll.slug,'')) @@ plainto_tsquery('english', $${paramIdx})
        OR dll.business_name ILIKE '%' || $${paramIdx} || '%'
        OR similarity(dll.business_name, $${paramIdx}) > 0.3
        OR ($${productParamIdx} <> '' AND ${productMatchExpr})
      )`;
      params.push(q, productTerms);
      paramIdx += 2;
    }

    let categoryParamIdx = 0;
    if (category) {
      categoryParamIdx = paramIdx;
      params.push(category);
      paramIdx++;
    }
    let cityParamIdx = 0;
    if (city) {
      cityParamIdx = paramIdx;
      params.push(city);
      paramIdx++;
    }

    const flagClause =
      (snapEbt ? ` AND dll.snap_ebt_reported = true` : '') +
      (delivery ? ` AND dll.delivery_offered = true` : '') +
      (pickup ? ` AND dll.pickup_offered = true` : '');

    const buildWhere = (origin: 'seed' | 'claimed') => {
      let w = origin === 'seed'
        ? `WHERE dps.status IN ('published', 'invited') AND dll.is_published = true`
        : `WHERE dll.is_published = true AND dll.listing_origin = 'claimed'`;
      w += qClause;
      if (categoryParamIdx) {
        w += origin === 'seed'
          ? ` AND LOWER(dps.category) = LOWER($${categoryParamIdx})`
          : ` AND (
               LOWER(dll.primary_category) = LOWER($${categoryParamIdx})
               OR EXISTS (
                 SELECT 1 FROM unnest(dll.secondary_categories) sec(label)
                 WHERE LOWER(sec.label) = LOWER($${categoryParamIdx})
               )
             )`;
      }
      if (cityParamIdx) {
        w += ` AND LOWER(${origin === 'seed' ? 'dps.city' : 'dll.city'}) = LOWER($${cityParamIdx})`;
      }
      return w + flagClause;
    };

    const seedWhere = buildWhere('seed');
    const claimedWhere = buildWhere('claimed');

    // Claimed rows rank above unclaimed seeds on ranked sorts; `recent` stays
    // pure recency (claimed rows emit created_at as their published_at).
    const claimedFirst = `(listing_origin = 'claimed') DESC, `;
    let orderBy = q ? `product_match DESC, ${claimedFirst}business_name ASC` : `${claimedFirst}business_name ASC`;
    if (sort === 'city') orderBy = `${claimedFirst}city ASC, business_name ASC`;
    if (sort === 'recent') orderBy = 'published_at DESC';
    if (sort === 'snap') orderBy = `${claimedFirst}snap_ebt_reported DESC, business_name ASC`;

    const unionSql = `SELECT * FROM (
        SELECT 'directory_seed' AS listing_origin,
          dps.id AS seed_id, dps.status AS seed_status, dps.published_at,
          dll.id, dll.tenant_id, dll.business_name, dll.slug, dll.address,
          dll.city, dll.state, dll.zip_code, dll.phone, dll.latitude, dll.longitude,
          dll.logo_url, dll.description, dll.snap_ebt_reported, dll.snap_ebt_source,
          dll.delivery_offered, dll.pickup_offered,
          dll.attributes, dll.public_disclaimer,
          ${productMatchExpr} AS product_match,
          dps.category, dps.city as seed_city, dps.state as seed_state,
          pc.slug AS category_slug, pc.icon_emoji
        FROM directory_presence_seeds dps
        JOIN directory_listings_list dll ON dll.id = dps.listing_id
        LEFT JOIN platform_categories pc ON LOWER(pc.name) = LOWER(dps.category)
        ${seedWhere}

        UNION ALL

        SELECT 'claimed' AS listing_origin,
          NULL AS seed_id, 'claimed' AS seed_status, dll.created_at AS published_at,
          dll.id, dll.tenant_id, dll.business_name, dll.slug, dll.address,
          dll.city, dll.state, dll.zip_code, dll.phone, dll.latitude, dll.longitude,
          dll.logo_url, dll.description, dll.snap_ebt_reported, dll.snap_ebt_source,
          dll.delivery_offered, dll.pickup_offered,
          dll.attributes, dll.public_disclaimer,
          ${productMatchExpr} AS product_match,
          dll.primary_category AS category, dll.city as seed_city, dll.state as seed_state,
          pc.slug AS category_slug, pc.icon_emoji
        FROM directory_listings_list dll
        LEFT JOIN platform_categories pc ON LOWER(pc.name) = LOWER(dll.primary_category)
        ${claimedWhere}
      ) combined`;

    // Count total
    const countQuery = `SELECT COUNT(*) as total FROM (${unionSql}) u`;
    const countResult = await pool.query(countQuery, params);
    const total = parseInt(countResult.rows[0].total) || 0;

    // Fetch page
    const dataQuery = `${unionSql}
      ORDER BY ${orderBy}
      LIMIT $${paramIdx} OFFSET $${paramIdx + 1}`;
    params.push(perPage, offset);

    const result = await pool.query(dataQuery, params);

    const places = result.rows.map((row: any) => ({
      id: row.id,
      tenantId: row.tenant_id,
      businessName: row.business_name,
      slug: row.slug,
      address: row.address,
      city: row.city || row.seed_city,
      state: row.state || row.seed_state,
      zipCode: row.zip_code,
      phone: row.phone,
      latitude: row.latitude,
      longitude: row.longitude,
      logoUrl: row.logo_url,
      description: row.description,
      snapEbtReported: row.snap_ebt_reported,
      snapEbtSource: row.snap_ebt_source,
      deliveryOffered: row.delivery_offered === true,
      pickupOffered: row.pickup_offered === true,
      attributes: Array.isArray(row.attributes) ? row.attributes : [],
      productMatch: row.product_match === true,
      publicDisclaimer: row.public_disclaimer,
      category: row.category,
      /** Seed lifecycle status — lets callers (e.g. the signup wizard's seed
       *  match) distinguish claimable listings from already-claimed ones. */
      seedStatus: row.seed_status,
      /** directory_presence_seeds.id — the entity the seed-report surfaces
       *  (report CTA, full-audit request) key on; `id` above is the LISTING
       *  id and resolves a different object. */
      seedId: row.seed_id,
      categorySlug: row.category_slug || (row.category || '').toLowerCase().replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, '-'),
      iconEmoji: row.icon_emoji || null,
      listingOrigin: row.listing_origin,
    }));

    res.json({
      success: true,
      query: q,
      places,
      count: places.length,
      total,
      page,
      perPage,
      totalPages: Math.ceil(total / perPage),
    });
  } catch (error) {
    logger.error('[GET /api/public/directory/places/search] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** GET /api/public/directory/places/:categorySlug — published presence listings by category */
router.get('/places/:categorySlug', async (req: Request, res: Response) => {
  try {
    const { categorySlug } = req.params;
    const city = req.query.city as string | undefined;
    const pool = getDirectPool();

    // Decode slug (e.g., african-grocery -> african grocery)
    const decodedSlug = decodeURIComponent(categorySlug);

    // Build query with optional city filter — separate clauses per branch:
    // seeds file by dps.city, claimed listings by dll.city.
    let seedCityClause = '';
    let claimedCityClause = '';
    const params: any[] = [];
    let paramIdx = 1;
    if (city) {
      seedCityClause = `AND dps.city = $${paramIdx}`;
      claimedCityClause = `AND dll.city = $${paramIdx}`;
      params.push(city);
      paramIdx++;
    }

    // Shelf match — same normalization fallbacks applied to any category label
    // column (seed dps.category, claimed dll.primary_category, or a
    // secondary_categories element).
    const catMatch = (col: string) => `(
      pc.slug = $${paramIdx}
      OR LOWER(REGEXP_REPLACE(REGEXP_REPLACE(LOWER(${col}), '[^a-z0-9 ]', '', 'g'), '\\s+', '-', 'g')) = LOWER($${paramIdx})
      OR LOWER(REGEXP_REPLACE(LOWER(${col}), '[^a-z0-9]+', '-', 'g')) = LOWER($${paramIdx})
      OR LOWER(${col}) = LOWER(REPLACE(REPLACE(LOWER($${paramIdx}), '-', ' '), '  ', ' '))
    )`;

    // Two-way shelf: unclaimed seeds occupy their primary shelf; claimed
    // listings stay ON the shelf graph too — matching on primary_category AND
    // their secondary_categories filings (secondary projection was designed
    // to unlock on claim). Claimed rows sort first — a verified/paid presence
    // ranks above unclaimed inventory — then alphabetical. listing_origin is
    // the href discriminator: seeds link /place/{slug}, claimed link
    // /directory/{slug}. Claimed rows never carry a claim token.
    const result = await pool.query(
      `SELECT * FROM (
       SELECT
         dll.id,
         dll.tenant_id,
         dll.business_name,
         dll.slug,
         dll.address,
         dll.city,
         dll.state,
         dll.zip_code,
         dll.phone,
         dll.latitude,
         dll.longitude,
         dll.logo_url,
         dll.description,
         dll.snap_ebt_reported,
         dll.snap_ebt_source,
         dll.delivery_offered,
         dll.pickup_offered,
         dll.attributes,
         dll.public_disclaimer,
         dps.category,
         dps.city as seed_city,
         dps.state as seed_state,
         pc.slug AS category_slug,
         pc.id AS category_id,
         pc.icon_emoji,
         'directory_seed' AS listing_origin,
         (SELECT dct.token FROM directory_claim_tokens dct
          WHERE dct.seed_id = dps.id AND dct.consumed_at IS NULL AND dct.expires_at > now()
          LIMIT 1) as active_claim_token
       FROM directory_presence_seeds dps
       JOIN directory_listings_list dll ON dll.id = dps.listing_id
       LEFT JOIN platform_categories pc ON LOWER(pc.name) = LOWER(dps.category)
       WHERE dps.status IN ('published', 'invited')
         AND dll.is_published = true

         AND ${catMatch('dps.category')}
         ${seedCityClause}

       UNION ALL

       SELECT
         dll.id,
         dll.tenant_id,
         dll.business_name,
         dll.slug,
         dll.address,
         dll.city,
         dll.state,
         dll.zip_code,
         dll.phone,
         dll.latitude,
         dll.longitude,
         dll.logo_url,
         dll.description,
         dll.snap_ebt_reported,
         dll.snap_ebt_source,
         dll.delivery_offered,
         dll.pickup_offered,
         dll.attributes,
         dll.public_disclaimer,
         dll.primary_category AS category,
         dll.city as seed_city,
         dll.state as seed_state,
         pc.slug AS category_slug,
         pc.id AS category_id,
         pc.icon_emoji,
         dll.listing_origin,
         NULL AS active_claim_token
       FROM directory_listings_list dll
       LEFT JOIN platform_categories pc ON LOWER(pc.name) = LOWER(dll.primary_category)
       WHERE dll.is_published = true
         AND dll.listing_origin = 'claimed'
         AND (
           ${catMatch('dll.primary_category')}
           OR EXISTS (
             SELECT 1 FROM unnest(dll.secondary_categories) sec(label)
             WHERE LOWER(REGEXP_REPLACE(REGEXP_REPLACE(LOWER(sec.label), '[^a-z0-9 ]', '', 'g'), '\\s+', '-', 'g')) = LOWER($${paramIdx})
               OR LOWER(REGEXP_REPLACE(LOWER(sec.label), '[^a-z0-9]+', '-', 'g')) = LOWER($${paramIdx})
               OR LOWER(sec.label) = LOWER(REPLACE(REPLACE(LOWER($${paramIdx}), '-', ' '), '  ', ' '))
           )
         )
         ${claimedCityClause}
       ) combined
       ORDER BY (listing_origin = 'claimed') DESC, business_name ASC`,
      [...params, decodedSlug],
    );

    const seenSlugs = new Set<string>();
    const places = result.rows
      .filter((row: any) => {
        if (!row.slug || seenSlugs.has(row.slug)) return false;
        seenSlugs.add(row.slug);
        return true;
      })
      .map((row: any) => ({
        id: row.id,
        tenantId: row.tenant_id,
        businessName: row.business_name,
        slug: row.slug,
        address: row.address,
        city: row.city || row.seed_city,
        state: row.state || row.seed_state,
        zipCode: row.zip_code,
        phone: row.phone,
        latitude: row.latitude,
        longitude: row.longitude,
        logoUrl: row.logo_url,
        description: row.description,
        snapEbtReported: row.snap_ebt_reported,
        snapEbtSource: row.snap_ebt_source,
        deliveryOffered: row.delivery_offered === true,
        pickupOffered: row.pickup_offered === true,
        attributes: Array.isArray(row.attributes) ? row.attributes : [],
        publicDisclaimer: row.public_disclaimer,
        category: row.category,
        categorySlug: row.category_slug || decodedSlug,
        iconEmoji: row.icon_emoji || null,
        listingOrigin: row.listing_origin,
        claimToken: row.active_claim_token,
      }));

    res.json({
      success: true,
      categorySlug: decodedSlug,
      places,
      count: places.length,
    });
  } catch (error) {
    logger.error('[GET /api/public/directory/places/:categorySlug] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * GET /api/public/directory/category-vocab — registered category vocabulary
 *
 * Public read projection of mkt_service_categories_list. The category-
 * identification act flow registers new niche labels there (admin side);
 * this endpoint exposes them to public surfaces (suggestion form category
 * pickers, /place shelf pages) without changing admin semantics.
 *
 * Each row carries a name-derived slug that matches the /places shelf
 * resolution fallback, plus onDirectory flagging whether the label already
 * exists as a platform_categories row (i.e., a canonical shelf).
 */
router.get('/category-vocab', async (_req: Request, res: Response) => {
  try {
    const pool = getDirectPool();
    const result = await pool.query(
      `SELECT
         sc.value,
         sc.label,
         pc.slug AS platform_slug
       FROM mkt_service_categories_list sc
       LEFT JOIN platform_categories pc ON LOWER(pc.name) = LOWER(sc.label)
       WHERE sc.is_active = true
       ORDER BY sc.label ASC`,
      [],
    );

    const categories = result.rows.map((row: any) => ({
      value: row.value,
      label: row.label,
      slug: row.platform_slug || slugify(row.label),
      onDirectory: !!row.platform_slug,
    }));

    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json({ success: true, categories });
  } catch (error) {
    logger.error('[GET /api/public/directory/category-vocab] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * GET /api/public/directory/attribute-definitions?category=<name>
 *
 * Public read of the predefined attribute chips (migration 268). The claim
 * page's owner-verify step offers these as suggested attributes so the owner
 * doesn't have to type free-form labels. Read-only projection — the
 * admin-side CRUD stays behind requirePlatformStaff/Admin.
 */
router.get('/attribute-definitions', async (req: Request, res: Response) => {
  try {
    const category = (req.query.category as string | undefined)?.trim() || null;
    const definitions = await DirectoryPresenceSeedService.listAttributeDefinitions(category);
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json({ success: true, definitions });
  } catch (error) {
    logger.error('[GET /api/public/directory/attribute-definitions] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

// ====================
// City pages, map data, sitemap (Sprint 5)
// ====================

// Trailing-segment tokens that mark the state in a "{city}-{state}" shelf
// slug. The token must map here to count as a state, so multi-word city
// names never mis-split ('south-bend' stays a bare city; 'bluefield-west-
// virginia' → 'bluefield' + 'wv'). The map lives in lib/usStateSlugTokens so
// the seed slug-variant resolver shares it.
const CITY_SLUG_STATE_TOKENS = US_STATE_SLUG_TOKENS;

/** 'Coeur d'Alene' ⇄ 'coeur-d-alene' — slug and DB form share one normalization. */
function normalizeCityForMatch(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Parse a /place/city shelf slug. Canonical form is "{city}-{state}"
 * ('indianapolis-in'); a bare city slug ('springfield') is the legacy form —
 * it resolves to the market's modal state and `canonicalSlug` in the response
 * carries the disambiguated URL the page 308s to. State suffix is checked
 * longest-first so two-word state names parse before their last word does.
 */
function parseCityShelfSlug(rawSlug: string): { cityName: string; stateCode: string | null; stateVariants: string[] | null } {
  const decoded = decodeURIComponent(rawSlug).toLowerCase().trim();
  const parts = decoded.split('-');
  for (const n of [2, 1]) {
    if (parts.length <= n) continue;
    const token = parts.slice(-n).join(' ');
    const code = CITY_SLUG_STATE_TOKENS[token];
    if (code) {
      const cityName = normalizeCityForMatch(parts.slice(0, -n).join('-'));
      if (cityName) {
        return {
          cityName,
          stateCode: code,
          // Match both storage conventions — the code and the raw token
          // ('in' + 'indiana', 'wv' + 'west virginia').
          stateVariants: Array.from(new Set([code, token])),
        };
      }
    }
  }
  return { cityName: normalizeCityForMatch(decoded), stateCode: null, stateVariants: null };
}

/** GET /api/public/directory/places/city/:citySlug — all presence listings in a city, grouped by category */
router.get('/places/city/:citySlug', async (req: Request, res: Response) => {
  try {
    const { citySlug } = req.params;
    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    const perPage = Math.min(48, Math.max(1, parseInt(req.query.perPage as string) || 24));
    const offset = (page - 1) * perPage;
    const sort = (req.query.sort as string) || 'name';

    const pool = getDirectPool();
    const decodedSlug = decodeURIComponent(citySlug);
    const { cityName, stateVariants } = parseCityShelfSlug(citySlug);
    // State-qualified slugs filter on dps.state too; bare city slugs keep the
    // legacy city-only match. The city compare is punctuation-insensitive so
    // slugified punctuation ('Coeur d'Alene' → 'coeur-d-alene') still matches.
    // Two-way pool — seeds file by dps.city/dps.state; claimed listings by
    // dll.city/dll.state (same punctuation-insensitive compare).
    const cityClauseFor = (col: string) => `btrim(regexp_replace(lower(${col}), '[^a-z0-9]+', ' ', 'g')) = $1`;
    const stateClauseFor = (col: string) => (stateVariants ? ` AND lower(${col}) = ANY($2::text[])` : '');
    const marketParams: any[] = stateVariants ? [cityName, stateVariants] : [cityName];

    // Claimed rows rank above unclaimed seeds on name/snap sorts; `recent`
    // stays pure recency (claimed rows emit created_at as published_at).
    const claimedFirst = `(listing_origin = 'claimed') DESC, `;
    let orderBy = `${claimedFirst}business_name ASC`;
    if (sort === 'recent') orderBy = 'published_at DESC';
    if (sort === 'snap') orderBy = `${claimedFirst}snap_ebt_reported DESC, business_name ASC`;

    const marketUnionSql = `SELECT * FROM (
       SELECT 'directory_seed' AS listing_origin, dps.category, dps.city AS seed_city, dps.state AS seed_state,
         dps.published_at, dps.id AS seed_id,
         dll.id, dll.tenant_id, dll.business_name, dll.slug, dll.address,
         dll.city, dll.state, dll.zip_code, dll.phone, dll.latitude, dll.longitude,
         dll.logo_url, dll.description, dll.snap_ebt_reported, dll.snap_ebt_source,
         dll.delivery_offered, dll.pickup_offered,
         dll.attributes, dll.public_disclaimer,
         NULL::text[] AS secondary_categories,
         pc.slug AS category_slug, pc.id AS category_id, pc.icon_emoji
       FROM directory_presence_seeds dps
       JOIN directory_listings_list dll ON dll.id = dps.listing_id
       LEFT JOIN platform_categories pc ON LOWER(pc.name) = LOWER(dps.category)
       WHERE dps.status IN ('published', 'invited') AND dll.is_published = true
         AND ${cityClauseFor('dps.city')}${stateClauseFor('dps.state')}

       UNION ALL

       SELECT 'claimed' AS listing_origin, dll.primary_category AS category, dll.city AS seed_city, dll.state AS seed_state,
         dll.created_at AS published_at, NULL AS seed_id,
         dll.id, dll.tenant_id, dll.business_name, dll.slug, dll.address,
         dll.city, dll.state, dll.zip_code, dll.phone, dll.latitude, dll.longitude,
         dll.logo_url, dll.description, dll.snap_ebt_reported, dll.snap_ebt_source,
         dll.delivery_offered, dll.pickup_offered,
         dll.attributes, dll.public_disclaimer,
         dll.secondary_categories,
         pc.slug AS category_slug, pc.id AS category_id, pc.icon_emoji
       FROM directory_listings_list dll
       LEFT JOIN platform_categories pc ON LOWER(pc.name) = LOWER(dll.primary_category)
       WHERE dll.is_published = true AND dll.listing_origin = 'claimed'
         AND ${cityClauseFor('dll.city')}${stateClauseFor('dll.state')}
     ) combined`;

    // Count total
    const countResult = await pool.query(
      `SELECT COUNT(*) as total FROM (${marketUnionSql}) u`,
      marketParams,
    );
    const total = parseInt(countResult.rows[0].total) || 0;

    // Resolve the market's dominant seed row — a bare city slug can't
    // disambiguate same-name cities across states, so the modal state wins
    // deterministically (a state-qualified slug already pins it). The DB
    // spelling also wins over the slug-derived lowercase name
    // ('kansas-city' → 'kansas city'), so the page never renders a lowercase
    // city. Then the location enrichment packet (same row the
    // /directory/location page renders) for SEO metadata + on-page copy.
    const stateResult = await pool.query(
      `SELECT combined.city AS city, combined.state AS state, COUNT(*) AS cnt
       FROM (${marketUnionSql}) combined
       GROUP BY combined.city, combined.state
       ORDER BY cnt DESC
       LIMIT 1`,
      marketParams,
    );
    const cityState: string | null = stateResult.rows[0]?.state ?? null;
    const displayCity: string = stateResult.rows[0]?.city || cityName;
    // Canonical "{city}-{state}" slug — only emitted when the stored state
    // maps to a code, so the page never redirects to a slug that won't parse.
    const canonicalStateCode = cityState
      ? CITY_SLUG_STATE_TOKENS[cityState.trim().toLowerCase()] ?? null
      : null;
    const canonicalSlug = slugify(displayCity) + (canonicalStateCode ? `-${canonicalStateCode}` : '');

    let enrichment: any = null;
    if (cityState) {
      try {
        const market = await LocationMarketEnrichmentService.getLocation(displayCity, cityState);
        if (market) {
          enrichment = {
            market: { city: market.city, state: market.state, locationName: market.locationName },
            effective: {
              metaTitle: market.effective.metaTitle,
              description: market.effective.description,
              keywords: market.effective.keywords,
              schemaTypeHint: market.effective.schemaTypeHint,
              secondaryCategories: market.effective.secondaryCategories,
            },
            overridden: {
              description: market.override.description !== null,
              metaTitle: market.override.metaTitle !== null,
              keywords: market.override.keywords !== null,
            },
            enrichedAt: market.enrichedAt?.toISOString?.() ?? null,
            bodyCopy: market.bodyCopy,
            topCategories: market.topCategories,
            shopperGuide: market.shopperGuide,
            faq: market.faq,
            areaBreakdown: market.areaBreakdown,
            context: market.context,
          };
        }
      } catch {
        // Enrichment is additive — never fail the shelf for it.
      }
    }

    const result = await pool.query(
      `${marketUnionSql}
       ORDER BY ${orderBy}
       LIMIT $${marketParams.length + 1} OFFSET $${marketParams.length + 2}`,
      [...marketParams, perPage, offset],
    );

    const places = result.rows.map((row: any) => ({
      id: row.id,
      tenantId: row.tenant_id,
      businessName: row.business_name,
      slug: row.slug,
      address: row.address,
      city: row.city || row.seed_city,
      state: row.state || row.seed_state,
      zipCode: row.zip_code,
      phone: row.phone,
      latitude: row.latitude,
      longitude: row.longitude,
      logoUrl: row.logo_url,
      description: row.description,
      snapEbtReported: row.snap_ebt_reported,
      snapEbtSource: row.snap_ebt_source,
      deliveryOffered: row.delivery_offered === true,
      pickupOffered: row.pickup_offered === true,
      attributes: Array.isArray(row.attributes) ? row.attributes : [],
      publicDisclaimer: row.public_disclaimer,
      category: row.category,
      // Secondary shelves unlock on claim — claimed rows carry their real
      // filings; seeds project their primary shelf only.
      secondaryCategories: Array.isArray(row.secondary_categories) ? row.secondary_categories : [],
      categorySlug: row.category_slug || (row.category || '').toLowerCase().replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, '-'),
      iconEmoji: row.icon_emoji || null,
      listingOrigin: row.listing_origin,
    }));

    // Group by category — seeds file on the primary shelf only; claimed rows
    // also project each secondary filing as its own shelf group.
    const categoryMap: Record<string, { category: string; slug: string; iconEmoji: string | null; places: any[] }> = {};
    for (const p of places) {
      const seen = new Set<string>();
      const shelfCats = [
        { name: p.category, slug: p.categorySlug, iconEmoji: p.iconEmoji },
        ...(p.secondaryCategories as string[]).map((label: string) => ({
          name: label,
          slug: (label || '').toLowerCase().replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, '-'),
          iconEmoji: null as string | null,
        })),
      ];
      for (const shelf of shelfCats) {
        if (!shelf.name || seen.has(shelf.name)) continue;
        seen.add(shelf.name);
        if (!categoryMap[shelf.name]) {
          categoryMap[shelf.name] = { category: shelf.name, slug: shelf.slug, iconEmoji: shelf.iconEmoji, places: [] };
        }
        categoryMap[shelf.name].places.push(p);
      }
    }

    res.json({
      success: true,
      city: displayCity,
      state: cityState,
      citySlug: decodedSlug,
      canonicalSlug,
      categories: Object.values(categoryMap),
      places,
      total,
      page,
      perPage,
      totalPages: Math.ceil(total / perPage),
      enrichment,
    });
  } catch (error) {
    logger.error('[GET /api/public/directory/places/city/:citySlug] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * GET /api/public/directory/slug-variant/:slug?surface=place|directory|tenant
 * Dead-slug recovery for every public slug surface. A slug that no longer
 * resolves (republished seed, slug edit, tenant rename, old market push) is
 * checked against the live records on that surface's source table; when
 * exactly ONE live record can explain it (name / name-variant / geo / legal
 * tokens) the response carries its slug and the page 308s to it. Zero or
 * ambiguous matches return null — the 404 stands.
 *
 * Response: { slug: string | null, candidates: number, via: 'alias'|'variant'|null }
 */
async function slugVariantPayload(requested: string, surface: SlugSurface) {
  // Deterministic first: a recorded rename trail (migration 375) resolves
  // even full renames to different tokens. Inference is the backstop for
  // drift that predates the trail.
  const aliasSlug = await resolveSlugAlias(requested, surface);
  if (aliasSlug) return { slug: aliasSlug, candidates: 1, via: 'alias' as const };
  const candidates = await fetchLiveSlugCandidates(requested, surface);
  const slug = matchSeedSlugVariant(requested, candidates);
  return { slug, candidates: candidates.length, via: slug ? ('variant' as const) : null };
}

router.get('/slug-variant/:slug', async (req: Request, res: Response) => {
  try {
    const requested = decodeURIComponent(req.params.slug).trim().toLowerCase();
    const surfaceParam = String(req.query.surface ?? 'place') as SlugSurface;
    const surface: SlugSurface = SLUG_SURFACES.includes(surfaceParam) ? surfaceParam : 'place';
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json(await slugVariantPayload(requested, surface));
  } catch (error) {
    logger.error('[GET /api/public/directory/slug-variant/:slug] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ slug: null });
  }
});

/**
 * GET /api/public/directory/seed-slug-variant/:slug — /place-only form of the
 * generic resolver above (kept for the deployed place layout).
 */
router.get('/seed-slug-variant/:slug', async (req: Request, res: Response) => {
  try {
    const requested = decodeURIComponent(req.params.slug).trim().toLowerCase();
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json(await slugVariantPayload(requested, 'place'));
  } catch (error) {
    logger.error('[GET /api/public/directory/seed-slug-variant/:slug] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ slug: null });
  }
});

/** GET /api/public/directory/places-map — lightweight geo data for map pins */
router.get('/places-map', async (req: Request, res: Response) => {
  try {
    const category = req.query.category as string | undefined;
    const city = req.query.city as string | undefined;
    const pool = getDirectPool();

    // Two-way pool — claimed listings pin too; their secondary_categories
    // filings match the category filter (the claim-gated projection).
    const params: any[] = [];
    let paramIdx = 1;

    let categoryParamIdx = 0;
    if (category) {
      categoryParamIdx = paramIdx;
      params.push(category);
      paramIdx++;
    }
    let cityParamIdx = 0;
    if (city) {
      cityParamIdx = paramIdx;
      params.push(city);
      paramIdx++;
    }

    const buildWhere = (origin: 'seed' | 'claimed') => {
      let w = origin === 'seed'
        ? `WHERE dps.status IN ('published', 'invited') AND dll.is_published = true`
        : `WHERE dll.is_published = true AND dll.listing_origin = 'claimed'`;
      w += ` AND dll.latitude IS NOT NULL AND dll.longitude IS NOT NULL`;
      if (categoryParamIdx) {
        w += origin === 'seed'
          ? ` AND LOWER(dps.category) = LOWER($${categoryParamIdx})`
          : ` AND (
               LOWER(dll.primary_category) = LOWER($${categoryParamIdx})
               OR EXISTS (
                 SELECT 1 FROM unnest(dll.secondary_categories) sec(label)
                 WHERE LOWER(sec.label) = LOWER($${categoryParamIdx})
               )
             )`;
      }
      if (cityParamIdx) {
        w += ` AND LOWER(${origin === 'seed' ? 'dps.city' : 'dll.city'}) = LOWER($${cityParamIdx})`;
      }
      return w;
    };

    const result = await pool.query(
      `SELECT * FROM (
         SELECT 'directory_seed' AS listing_origin,
           dll.id, dll.business_name, dll.slug, dll.latitude, dll.longitude,
           dll.address, dll.city, dll.state, dll.snap_ebt_reported,
           dps.category,
           pc.slug AS category_slug
         FROM directory_presence_seeds dps
         JOIN directory_listings_list dll ON dll.id = dps.listing_id
         LEFT JOIN platform_categories pc ON LOWER(pc.name) = LOWER(dps.category)
         ${buildWhere('seed')}

         UNION ALL

         SELECT 'claimed' AS listing_origin,
           dll.id, dll.business_name, dll.slug, dll.latitude, dll.longitude,
           dll.address, dll.city, dll.state, dll.snap_ebt_reported,
           dll.primary_category AS category,
           pc.slug AS category_slug
         FROM directory_listings_list dll
         LEFT JOIN platform_categories pc ON LOWER(pc.name) = LOWER(dll.primary_category)
         ${buildWhere('claimed')}
       ) combined
       ORDER BY (listing_origin = 'claimed') DESC
       LIMIT 500`,
      params,
    );

    const pins = result.rows.map((row: any) => ({
      id: row.id,
      businessName: row.business_name,
      slug: row.slug,
      lat: parseFloat(row.latitude),
      lng: parseFloat(row.longitude),
      address: row.address,
      city: row.city,
      state: row.state,
      snapEbt: row.snap_ebt_reported,
      category: row.category,
      categorySlug: row.category_slug || (row.category || '').toLowerCase().replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, '-'),
      listingOrigin: row.listing_origin,
    }));

    res.json({ success: true, pins, count: pins.length });
  } catch (error) {
    logger.error('[GET /api/public/directory/places-map] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

// ─── Sitemaps (docs/LocalBiz/PLACES_SEO_INDEXING_SPEC.md §4.2, §4.7–4.8) ───
//
// One producer, split into a <sitemapindex> over per-surface files. Every URL is
// the surface's CANONICAL URL: seeds at /place, claimed tenants at /directory,
// storefronts and products on the owning tenant's ladder-resolved host. The
// origin comes from config, never the request host (RC1).

const SITEMAP_CACHE_CONTROL = 'public, max-age=3600';
const PRODUCT_SITEMAP_CHUNK = 20000;
/** Name of the ladder-resolved custom-domain join, aliased as `cd`. */
const TENANT_LADDER_JOIN = `
  LEFT JOIN LATERAL (
    SELECT d.domain
    FROM custom_domains d
    WHERE d.tenant_id = t.id AND d.status = 'active'
    ORDER BY d.is_primary DESC, d.created_at ASC
    LIMIT 1
  ) cd ON true`;

function sendSitemap(res: Response, xml: string) {
  res.set('Content-Type', 'application/xml');
  res.set('Cache-Control', SITEMAP_CACHE_CONTROL);
  res.send(xml);
}

function sitemapBaseUrlOrNull(res: Response, label: string): string | null {
  const baseUrl = resolveSitemapBaseUrl(unifiedConfig.webUrl);
  if (!baseUrl) {
    logger.error(
      `[${label}] Refusing to emit sitemap: WEB_URL is missing or points at the API host`,
    );
    res.status(500).json({ error: 'sitemap_origin_unconfigured' });
    return null;
  }
  return baseUrl;
}

/** Product count under the same gates as loadProductEntries. */
async function countPublicProducts(pool: any): Promise<number> {
  const result = await pool.query(
    `SELECT COUNT(*)::int AS total
     FROM inventory_items ii
     JOIN tenants t ON t.id = ii.tenant_id
     WHERE ii.item_status = 'active'
       AND ii.visibility = 'public'
       AND t.is_demo IS NOT TRUE
       AND (t.location_status IS NULL OR t.location_status = 'active')`,
  );
  return Number(result.rows[0]?.total) || 0;
}

async function loadPlacesEntries(pool: any, baseUrl: string) {
  // §4.8 — only enriched seeds belong in the sitemap. Thin template pages stay
  // live (claimable, browsable) but are no longer advertised to crawlers.
  const publishable = seedPublishableSql('dll', 'dps');

  const listingsResult = await pool.query(
    `SELECT dll.slug, dll.updated_at
     FROM directory_presence_seeds dps
     JOIN directory_listings_list dll ON dll.id = dps.listing_id
     WHERE dps.status IN ('published', 'invited') AND dll.is_published = true
      
       AND ${publishable}
     ORDER BY dll.slug`,
  );

  // Shelf categories — primary only while unclaimed (secondary shelves are
  // the claim incentive; a sitemap must not advertise empty secondary
  // shelves). Vocab-registered labels with no platform_categories row keep
  // the name-derived slug fallback, matching /places/:categorySlug.
  const categoriesResult = await pool.query(
    `SELECT DISTINCT shelf.category, pc.slug AS category_slug
     FROM (
       SELECT dps.category AS category
       FROM directory_presence_seeds dps
       JOIN directory_listings_list dll ON dll.id = dps.listing_id
       WHERE dps.status IN ('published', 'invited') AND dll.is_published = true
        
         AND ${publishable}
     ) shelf
     LEFT JOIN platform_categories pc ON LOWER(pc.name) = LOWER(shelf.category)
     ORDER BY shelf.category`,
  );

  // Markets — the canonical "/place/city/{city}-{state}" slug disambiguates
  // same-name cities across states. The shelf page noindexes itself below 3
  // listings (generateMetadata `total >= 3` gate), and a sitemap must only
  // list indexable URLs — so the count here uses the PAGE's predicate (all
  // published seeds, not just publishable) with the same >= 3 floor.
  const citiesResult = await pool.query(
    `SELECT LOWER(dps.city) AS city_slug, LOWER(dps.state) AS state_slug
     FROM directory_presence_seeds dps
     JOIN directory_listings_list dll ON dll.id = dps.listing_id
     WHERE dps.status IN ('published', 'invited') AND dll.is_published = true
      
     GROUP BY city_slug, state_slug
     HAVING COUNT(*) >= 3
     ORDER BY city_slug, state_slug`,
  );

  // City-scoped category shelves — /place/category/{slug}?city={city}&state={state}.
  // The scoped page noindexes below 3 listings (same floor as the city page),
  // so only pairs that clear it are advertised. `city` is the stored market
  // name — the page's ?city= filter is an exact match on dps.city.
  //
  // Whole-shelf pairs are also excluded: when the market holds the shelf's
  // entire inventory the scoped page is the national page verbatim, and
  // Google clusters it as a duplicate ("chose different canonical"). The page
  // canonicalizes to the national shelf in that case — advertising it here
  // would put a non-canonical <loc> in the file. A second market joining the
  // shelf restores the pair automatically.
  const cityCategoriesResult = await pool.query(
    `SELECT shelf.category, pc.slug AS category_slug, shelf.city, shelf.state
     FROM (
       SELECT dps.category, dps.city, dps.state
       FROM directory_presence_seeds dps
       JOIN directory_listings_list dll ON dll.id = dps.listing_id
       WHERE dps.status IN ('published', 'invited') AND dll.is_published = true
        
         AND dps.city IS NOT NULL AND dps.city != ''
     ) shelf
     LEFT JOIN platform_categories pc ON LOWER(pc.name) = LOWER(shelf.category)
     JOIN (
       SELECT dps.category, COUNT(*) AS shelf_total
       FROM directory_presence_seeds dps
       JOIN directory_listings_list dll ON dll.id = dps.listing_id
       WHERE dps.status IN ('published', 'invited') AND dll.is_published = true
       GROUP BY dps.category
     ) totals ON totals.category = shelf.category
     GROUP BY shelf.category, pc.slug, shelf.city, shelf.state, totals.shelf_total
     HAVING COUNT(*) >= 3
        AND COUNT(*) < totals.shelf_total
     ORDER BY shelf.category, shelf.city`,
  );

  const categories = categoriesResult.rows.map((row: any) => ({
    slug: row.category_slug || slugify(row.category),
  }));

  const cities = citiesResult.rows.map((row: any) => {
    const stateCode = row.state_slug
      ? CITY_SLUG_STATE_TOKENS[(row.state_slug as string).trim()] ?? null
      : null;
    return {
      slug: slugify(row.city_slug as string) + (stateCode ? `-${stateCode}` : ''),
    };
  });

  return buildPlacesSitemap({
    baseUrl,
    categories,
    cities,
    cityCategories: cityCategoriesResult.rows.map((row: any) => ({
      slug: row.category_slug || slugify(row.category),
      city: row.city,
      state: row.state,
    })),
    seeds: listingsResult.rows.map((row: any) => ({ slug: row.slug, updatedAt: row.updated_at })),
    // The claimed listings live in directory.xml; the places file is seeds only.
    claimed: [],
    includeIndexPages: false,
  });
}

/** Claimed/tenant listings — the /directory/{slug} surface. */
async function loadDirectoryEntries(pool: any, baseUrl: string) {
  // Unclaimed seeds live on /place and only land in directory.xml once
  // claimed, so the two sets are disjoint — keyed on the seed row's claim
  // state, not listing_origin (volunteered origins carry their own stamps).
  // Demo tenants are sample storefronts, not inventory.
  const result = await pool.query(
    `SELECT dll.slug, dll.updated_at
     FROM directory_listings_list dll
     LEFT JOIN tenants t ON t.id = dll.tenant_id
     WHERE dll.is_published = true
       AND NOT EXISTS (
         SELECT 1 FROM directory_presence_seeds dps
         WHERE dps.listing_id = dll.id
           AND dps.status IN ('published', 'invited')
       )
       AND t.is_demo IS NOT TRUE
     ORDER BY dll.slug`,
  );

  return buildPlacesSitemap({
    baseUrl,
    categories: [],
    cities: [],
    seeds: [],
    claimed: result.rows.map((row: any) => ({ slug: row.slug, updatedAt: row.updated_at })),
    includeIndexPages: false,
  }).entries;
}

/** Tenant storefront homes, ladder-resolved (custom → subdomain → path). */
async function loadStorefrontEntries(pool: any, baseUrl: string) {
  // Declared storefront predicate (spec §13.4): a storefront exists when the
  // tenant is real — not demo, active location — and not an UNCLAIMED seed
  // (org_standing_mode = 'directory_seed' is the unclaimed-seed marker; it
  // flips on claim for every seed-born origin). Claiming flips the mode →
  // the storefront turns on. Inventory is deliberately absent from the gate:
  // flyers-only and zero-item storefronts are legitimate visibility
  // surfaces. google_only pages carry noindex, so they are never advertised.
  const result = await pool.query(
    `SELECT t.id AS tenant_id, t.subdomain, cd.domain AS custom_domain
     FROM tenants t
     ${TENANT_LADDER_JOIN}
     WHERE t.is_demo IS NOT TRUE
       AND (t.location_status IS NULL OR t.location_status = 'active')
       AND t.subscription_tier IS DISTINCT FROM 'google_only'
       AND t.org_standing_mode IS DISTINCT FROM 'directory_seed'
     ORDER BY t.id`,
  );

  return buildStorefrontEntries({
    baseUrl,
    apex: platformApex(),
    tenants: result.rows.map((row: any) => ({
      tenantId: row.tenant_id,
      subdomain: row.subdomain,
      customDomain: row.custom_domain,
    })),
  });
}

/** One product chunk — deterministic order so successive crawls see stable files. */
async function loadProductEntries(pool: any, baseUrl: string, page: number) {
  const offset = (page - 1) * PRODUCT_SITEMAP_CHUNK;
  const result = await pool.query(
    `SELECT ii.id, ii.updated_at, t.subdomain, cd.domain AS custom_domain
     FROM inventory_items ii
     JOIN tenants t ON t.id = ii.tenant_id
     ${TENANT_LADDER_JOIN}
     WHERE ii.item_status = 'active'
       AND ii.visibility = 'public'
       AND t.is_demo IS NOT TRUE
       AND (t.location_status IS NULL OR t.location_status = 'active')
     ORDER BY ii.id
     LIMIT $1 OFFSET $2`,
    [PRODUCT_SITEMAP_CHUNK, offset],
  );

  return buildProductEntries({
    baseUrl,
    apex: platformApex(),
    products: result.rows.map((row: any) => ({
      id: row.id,
      updatedAt: row.updated_at,
      subdomain: row.subdomain,
      customDomain: row.custom_domain,
    })),
  });
}

/** GET /api/public/directory/sitemap.xml — the <sitemapindex> (§4.8). */
router.get('/sitemap.xml', async (_req: Request, res: Response) => {
  const label = 'GET /api/public/directory/sitemap.xml';
  try {
    const baseUrl = sitemapBaseUrlOrNull(res, label);
    if (!baseUrl) return;

    const pool = getDirectPool();
    const productCount = await countPublicProducts(pool);
    const productFiles = Math.ceil(productCount / PRODUCT_SITEMAP_CHUNK);

    const files = ['core', 'places', 'directory', 'storefronts'].map(
      (name) => `${baseUrl}/sitemaps/${name}.xml`,
    );
    for (let page = 1; page <= productFiles; page += 1) {
      files.push(`${baseUrl}/sitemaps/products-${page}.xml`);
    }

    sendSitemap(res, renderSitemapIndex(files.map((loc) => ({ loc }))));
  } catch (error) {
    logger.error(`[${label}] Error:`, undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** GET /api/public/directory/sitemap/:file — one <urlset> per surface (§4.7–4.8). */
router.get('/sitemap/:file', async (req: Request, res: Response) => {
  const label = 'GET /api/public/directory/sitemap/:file';
  try {
    const baseUrl = sitemapBaseUrlOrNull(res, label);
    if (!baseUrl) return;

    const file = String(req.params.file || '').replace(/\.xml$/i, '');
    const pool = getDirectPool();
    let entries: SitemapEntry[] = [];

    if (file === 'core') {
      // Canonical platform marketing/system routes (spec §16 Slice 5.5).
      // `/directory/about` is excluded — it 308s to `/place/about`.
      entries = [
        { loc: `${baseUrl}/`, changefreq: 'weekly', priority: 1 },
        { loc: `${baseUrl}/place`, changefreq: 'daily', priority: 1 },
        { loc: `${baseUrl}/place/about`, changefreq: 'monthly', priority: 0.9 },
        { loc: `${baseUrl}/features`, changefreq: 'weekly', priority: 0.9 },
        { loc: `${baseUrl}/features/catalog`, changefreq: 'monthly', priority: 0.7 },
        { loc: `${baseUrl}/features/visibility`, changefreq: 'monthly', priority: 0.7 },
        { loc: `${baseUrl}/features/hours`, changefreq: 'monthly', priority: 0.7 },
        { loc: `${baseUrl}/features/storefront`, changefreq: 'monthly', priority: 0.7 },
        { loc: `${baseUrl}/features/commerce`, changefreq: 'monthly', priority: 0.7 },
        { loc: `${baseUrl}/features/multi-location`, changefreq: 'monthly', priority: 0.7 },
        { loc: `${baseUrl}/why-visibleshelf`, changefreq: 'monthly', priority: 0.8 },
        { loc: `${baseUrl}/directory`, changefreq: 'daily', priority: 0.9 },
        { loc: `${baseUrl}/shops`, changefreq: 'weekly', priority: 0.8 },
      ];
    } else if (file === 'places') {
      const { entries: placeEntries, excludedCategorySlugs } = await loadPlacesEntries(pool, baseUrl);
      entries = placeEntries;
      // Free-text shelf labels cost index quality — surface what the §4.6
      // filter dropped so the operator can see it in the logs.
      if (excludedCategorySlugs.length > 0) {
        logger.info(`[${label}] Excluded free-text shelf slugs`, undefined, {
          count: excludedCategorySlugs.length,
          slugs: excludedCategorySlugs.slice(0, 20),
        });
      }
    } else if (file === 'directory') {
      entries = await loadDirectoryEntries(pool, baseUrl);
    } else if (file === 'storefronts') {
      entries = await loadStorefrontEntries(pool, baseUrl);
    } else {
      const match = /^products-(\d+)$/.exec(file);
      if (!match) return res.status(404).json({ error: 'sitemap_not_found' });
      entries = await loadProductEntries(pool, baseUrl, parseInt(match[1], 10));
    }

    sendSitemap(res, renderUrlset(entries));
  } catch (error) {
    logger.error(`[${label}] Error:`, undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * GET /api/public/directory/places-sitemap.xml — deprecated single-file sitemap.
 * Kept alive for a release so an existing Search Console submission or external
 * reference lands somewhere valid; delete after the index is accepted.
 */
router.get('/places-sitemap.xml', (_req: Request, res: Response) => {
  res.redirect(301, '/api/public/directory/sitemap.xml');
});

/** POST /api/public/directory/search-demand — log a search demand event (public, no auth) */
router.post('/search-demand', async (req: Request, res: Response) => {
  try {
    const { searchQuery, resolvedCategory, resolvedCity, resultCount } = req.body || {};
    if (!searchQuery || typeof searchQuery !== 'string') {
      return res.status(400).json({ error: 'search_query_required' });
    }

    // Hash IP for dedup (not for tracking)
    const ip = req.ip || '';
    const ipHash = ip ? crypto.createHash('sha256').update(ip).digest('hex').slice(0, 32) : null;
    const userAgent = req.get('User-Agent') || '';
    const userAgentHash = userAgent ? crypto.createHash('sha256').update(userAgent).digest('hex').slice(0, 32) : null;

    await GrowthEngineAnalyticsService.logSearchDemand({
      searchQuery: searchQuery.slice(0, 255),
      resolvedCategory: resolvedCategory || null,
      resolvedCity: resolvedCity || null,
      resultCount: typeof resultCount === 'number' ? resultCount : 0,
      ipHash,
      userAgentHash,
    });

    res.json({ success: true });
  } catch (error) {
    logger.error('[POST /api/public/directory/search-demand] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

// Multipart upload config for claim proof attachments
const claimUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: unifiedConfig.recoveryMaxAttachmentBytes },
});

/** POST /api/public/directory/claim/:token/proof — upload proof of ownership (multipart) */
router.post(
  '/claim/:token/proof',
  claimUpload.single('file'),
  async (req: Request, res: Response) => {
    try {
      const { token } = req.params;
      if (!token || typeof token !== 'string') {
        return res.status(400).json({ success: false, error: 'token_required' });
      }

      const ip = req.ip || req.connection.remoteAddress || 'unknown';
      if (!checkDirectoryPresenceRateLimit(ip)) {
        return res.status(429).json({ success: false, error: 'rate_limited', message: 'Too many attempts. Please slow down.' });
      }

      if (!req.file) {
        return res.status(400).json({ success: false, error: 'No file uploaded' });
      }

      const validation = validateAttachment({
        mimetype: req.file.mimetype,
        size: req.file.size,
        originalname: req.file.originalname,
      });
      if (!validation.valid) {
        return res.status(400).json({ success: false, error: validation.error });
      }

      const result = await DirectoryClaimService.uploadProofAttachment(token, {
        buffer: req.file.buffer,
        mimetype: req.file.mimetype,
        size: req.file.size,
        originalname: req.file.originalname,
      });

      res.json({
        success: true,
        attachmentId: result.attachmentId,
        fileName: result.fileName,
        fileType: result.fileType,
        fileSize: result.fileSize,
      });
    } catch (error: any) {
      const msg = (error as Error).message;
      if (msg.includes('expired') || msg.includes('No pending') || msg.includes('consumed')) {
        return res.status(400).json({ success: false, error: msg });
      }
      logger.error('[POST /api/public/directory/claim/:token/proof] Error:', undefined, {
        error: { name: (error as any)?.name || 'Error', message: msg },
      });
      res.status(500).json({ success: false, error: 'Failed to upload proof' });
    }
  },
);

const socialLinkSchema = z.object({
  platform: z.string(),
  url: z.string(),
});

const claimListingUpdateSchema = z.object({
  address: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  zipCode: z.string().optional().or(z.literal('').transform(() => null)).or(z.null()),
  phone: z.string().optional().or(z.null()),
  email: z.string().email().optional().or(z.literal('')).or(z.null()),
  website: z.string().optional().or(z.literal('')).or(z.null()),
  latitude: z.number().optional().or(z.null()),
  longitude: z.number().optional().or(z.null()),
  businessHours: z.any().optional(),
  primaryCategory: z.string().optional().or(z.literal('').transform(() => null)).or(z.null()),
  secondaryCategories: z.array(z.string()).optional(),
  notes: z.string().optional().or(z.null()),
  socialLinks: z.array(socialLinkSchema).optional(),
  slug: z.string().optional(),
});

/** PUT /api/public/directory/claim/:token/listing — owner pre-approval edits (token auth) */
router.put('/claim/:token/listing', optionalAuth, optionalCustomerAuth, async (req: Request, res: Response) => {
  try {
    const { token } = req.params;
    const summary = await DirectoryClaimService.getTokenSummary(token);
    if (!summary) return res.status(404).json({ error: 'token_not_found' });
    if (summary.isExpired) return res.status(410).json({ error: 'token_expired' });
    if (summary.isConsumed) return res.status(409).json({ error: 'already_claimed' });

    const validation = claimListingUpdateSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ error: 'invalid_input', details: validation.error.issues });
    }

    const data = validation.data;
    const fields: any = {};
    if (data.address !== undefined) fields.address = data.address;
    if (data.city !== undefined) fields.city = data.city;
    if (data.state !== undefined) fields.state = data.state;
    if (data.zipCode !== undefined) fields.zipCode = data.zipCode;
    if (data.phone !== undefined) fields.phone = data.phone;
    if (data.email !== undefined) fields.email = data.email || null;
    if (data.website !== undefined) fields.website = data.website || null;
    if (data.latitude !== undefined) fields.latitude = data.latitude;
    if (data.longitude !== undefined) fields.longitude = data.longitude;
    if (data.businessHours !== undefined) fields.businessHours = data.businessHours;
    if (data.primaryCategory !== undefined) fields.primaryCategory = data.primaryCategory;
    if (data.secondaryCategories !== undefined) fields.secondaryCategories = data.secondaryCategories;
    if (data.slug !== undefined) fields.slug = data.slug;

    if (data.slug) {
      // Normalize exactly as ensureUniqueSlug does, then require the value to
      // be free across the shared slug namespace (listings + settings +
      // tenants) and not a reserved /place/ name — the owner explicitly chose
      // this slug, so silently suffixing it would be the wrong contract.
      const normalizedSlug = data.slug
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .substring(0, 80);
      if (!normalizedSlug) {
        delete fields.slug;
      } else {
        const availability = await slugSingletonService.checkPlaceSlugAvailability(
          normalizedSlug,
          summary.tenantId
        );
        if (!availability.available) {
          return res.status(409).json({ error: 'slug_taken' });
        }
        fields.slug = normalizedSlug;

        await prisma.directory_settings_list.upsert({
          where: { tenant_id: summary.tenantId },
          update: { slug: normalizedSlug, updated_at: new Date() },
          create: {
            id: `${summary.tenantId}_settings`,
            tenant_id: summary.tenantId,
            slug: normalizedSlug,
            updated_at: new Date(),
          },
        });
      }
    }

    await DirectoryPresenceSeedService.updateFields(summary.seedId, fields, [], {
      actorType: 'customer',
      // Best-effort actor capture — the token is the capability, so edits
      // work unauthenticated, but a signed-in claimant's id is stamped into
      // the audit trail + provenance override fields when present.
      actorId: (req as any).customer?.id || (req as any).user?.id || undefined,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
    });

    // Delegate owner-provided email/social to the canonical tenant business
    // profile, mirroring the Edit Business Profile pattern.
    const profileUpdate: any = {};
    if (data.email !== undefined) profileUpdate.email = data.email || null;
    if (data.socialLinks !== undefined) profileUpdate.social_links = data.socialLinks || [];

    if (Object.keys(profileUpdate).length > 0) {
      await prisma.tenant_business_profiles_list.upsert({
        where: { tenant_id: summary.tenantId },
        update: { ...profileUpdate, updated_at: new Date() },
        create: {
          tenant_id: summary.tenantId,
          business_name: summary.businessName || '',
          business_description: '',
          address_line1: summary.address || '',
          city: summary.city || '',
          state: summary.state || null,
          postal_code: summary.zipCode || '',
          country_code: summary.state ? 'US' : null,
          phone_number: summary.phone || null,
          website: summary.website || null,
          ...profileUpdate,
          updated_at: new Date(),
        },
      });
    }

    // Store free-form correction notes on the seed for operator review.
    if (data.notes !== undefined) {
      await prisma.$executeRaw`
        UPDATE directory_presence_seeds
        SET notes = ${data.notes || null}, updated_at = now()
        WHERE id = ${summary.seedId}
      `;
    }

    res.json({ success: true });
  } catch (error: any) {
    logger.error('[PUT /api/public/directory/claim/:token/listing] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

const claimLogoUploadSchema = z.object({
  dataUrl: z.string().min(1),
  contentType: z.string().min(1),
});

/** POST /api/public/directory/claim/:token/logo — owner logo upload (token auth).
 *  Same trust level as the /listing PUT: the claim token is the capability, so
 *  the write lands on the tenant business profile + listing immediately —
 *  exactly the destination the tenant-facing logo endpoint uses. */
router.post('/claim/:token/logo', optionalAuth, optionalCustomerAuth, async (req: Request, res: Response) => {
  try {
    const { token } = req.params;
    const summary = await DirectoryClaimService.getTokenSummary(token);
    if (!summary) return res.status(404).json({ error: 'token_not_found' });
    if (summary.isExpired) return res.status(410).json({ error: 'token_expired' });
    if (summary.isConsumed) return res.status(409).json({ error: 'already_claimed' });

    const validation = claimLogoUploadSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ error: 'invalid_input', details: validation.error.issues });
    }

    const { dataUrl, contentType } = validation.data;
    const result = await DirectoryPresenceSeedService.uploadSeedLogo(summary.seedId, dataUrl, contentType, {
      actorType: 'customer',
      actorId: (req as any).customer?.id || (req as any).user?.id || undefined,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
    });

    res.json({ success: true, url: result.logoUrl });
  } catch (error: any) {
    if (error?.message === 'invalid_content_type') return res.status(400).json({ error: 'invalid_content_type' });
    if (error?.message === 'file_too_large') return res.status(400).json({ error: 'file_too_large' });
    if (error?.message === 'seed_not_found') return res.status(404).json({ error: 'seed_not_found' });
    logger.error('[POST /api/public/directory/claim/:token/logo] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** GET /api/public/directory/claim/:token/slug-patterns — available slug patterns */
router.get('/claim/:token/slug-patterns', async (req: Request, res: Response) => {
  try {
    const { token } = req.params;
    const summary = await DirectoryClaimService.getTokenSummary(token);
    if (!summary) return res.status(404).json({ error: 'token_not_found' });
    if (summary.isExpired) return res.status(410).json({ error: 'token_expired' });
    if (summary.isConsumed) return res.status(409).json({ error: 'already_claimed' });

    // The shared 'place' oracle — the same patterns + availability ruleset the
    // operator's seed-edit picker uses: candidates across the shared slug
    // namespace (directory_listings_list + directory_settings_list +
    // tenants.slug), reserved /place/ names refused, the seed's own slug
    // reading isOwnSlug, and the canonical 4-char tenant key as the unique-ID
    // pattern instead of a raw ID tail.
    const patterns = await slugSingletonService.getAllSlugPatterns(
      summary.businessName,
      {
        city: summary.city || undefined,
        state: summary.state || undefined,
      },
      summary.tenantId,
      'place'
    );

    res.json({ success: true, patterns });
  } catch (error: any) {
    logger.error('[GET /api/public/directory/claim/:token/slug-patterns] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** GET /api/public/directory/claim/:token/slug-check — token-gated free-text
 *  availability for the picker's "type your own" entry. Same oracle the
 *  generated patterns use (shared slug namespace + reserved /place/ names);
 *  normalizes like ensureUniqueSlug so the value checked is the value the
 *  listing PUT writes. */
router.get('/claim/:token/slug-check', async (req: Request, res: Response) => {
  try {
    const { token } = req.params;
    const summary = await DirectoryClaimService.getTokenSummary(token);
    if (!summary) return res.status(404).json({ error: 'token_not_found' });
    if (summary.isExpired) return res.status(410).json({ error: 'token_expired' });
    if (summary.isConsumed) return res.status(409).json({ error: 'already_claimed' });

    const slug = String(req.query.slug || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .substring(0, 80);
    if (!slug) return res.status(400).json({ error: 'invalid_slug' });

    const result = await slugSingletonService.checkPlaceSlugAvailability(slug, summary.tenantId);
    res.json({
      success: true,
      slug,
      isAvailable: result.available,
      isOwnSlug: result.ownedByCurrentUser ?? false,
      code: result.code,
    });
  } catch (error: any) {
    logger.error('[GET /api/public/directory/claim/:token/slug-check] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** GET /api/public/directory/category-enrichment — effective category SEO for category pages */
router.get('/category-enrichment', async (req: Request, res: Response) => {
  try {
    const category = req.query.category as string | undefined;
    const city = req.query.city as string | undefined;
    const state = req.query.state as string | undefined;

    if (!category || !city) {
      return res.json({ market: null });
    }

    const market = await CategoryMarketEnrichmentService.getInstance().getMarket(category, city, state);
    if (!market) {
      return res.json({ market: null });
    }

    res.json({
      success: true,
      market: {
        categoryName: market.categoryName,
        city: market.city,
        state: market.state,
      },
      effective: {
        metaTitle: market.effective.metaTitle,
        description: market.effective.description,
        keywords: market.effective.keywords,
        schemaTypeHint: market.effective.schemaTypeHint,
        secondaryCategories: market.effective.secondaryCategories,
        synonyms: market.synonyms,
      },
      overridden: {
        description: market.override.description !== null,
        metaTitle: market.override.metaTitle !== null,
        keywords: market.override.keywords !== null,
      },
      enrichedAt: market.enrichedAt.toISOString(),
      bodyCopy: market.bodyCopy,
      shopperGuide: market.shopperGuide,
      faq: market.faq,
      context: market.context,
    });
  } catch (error) {
    logger.error('[GET /api/public/directory/category-enrichment] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** GET /api/public/directory/category-enrichment-roster — all national ('__all__') category packets in one call */
router.get('/category-enrichment-roster', async (req: Request, res: Response) => {
  try {
    const markets = await CategoryMarketEnrichmentService.getInstance().getNationalRoster();
    res.json({
      success: true,
      markets: markets.map((m) => ({
        market: {
          categoryName: m.categoryName,
          categoryKey: m.categoryKey,
        },
        effective: {
          metaTitle: m.effective.metaTitle,
          description: m.effective.description,
          keywords: m.effective.keywords,
          schemaTypeHint: m.effective.schemaTypeHint,
          secondaryCategories: m.effective.secondaryCategories,
        },
        bodyCopy: m.bodyCopy,
        context: m.context,
        enrichedAt: m.enrichedAt.toISOString(),
      })),
    });
  } catch (error) {
    logger.error('[GET /api/public/directory/category-enrichment-roster] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/** GET /api/public/directory/location-enrichment — effective location SEO for city pages */
router.get('/location-enrichment', async (req: Request, res: Response) => {
  try {
    const city = req.query.city as string | undefined;
    const state = req.query.state as string | undefined;

    if (!city || !state) {
      return res.json({ market: null });
    }

    const market = await LocationMarketEnrichmentService.getLocation(city, state);
    if (!market) {
      return res.json({ market: null });
    }

    res.json({
      success: true,
      market: {
        city: market.city,
        state: market.state,
        locationName: market.locationName,
      },
      effective: {
        metaTitle: market.effective.metaTitle,
        description: market.effective.description,
        keywords: market.effective.keywords,
        schemaTypeHint: market.effective.schemaTypeHint,
        secondaryCategories: market.effective.secondaryCategories,
      },
      overridden: {
        description: market.override.description !== null,
        metaTitle: market.override.metaTitle !== null,
        keywords: market.override.keywords !== null,
      },
      enrichedAt: market.enrichedAt.toISOString(),
      bodyCopy: market.bodyCopy,
      topCategories: market.topCategories,
      shopperGuide: market.shopperGuide,
      faq: market.faq,
      areaBreakdown: market.areaBreakdown,
      context: market.context,
    });
  } catch (error) {
    logger.error('[GET /api/public/directory/location-enrichment] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

export default router;
