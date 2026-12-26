/**
 * Marketing Ops Public Payment Routes (Payment Collection Sprint)
 *
 * Public, token-gated endpoints for Marketing Ops payment collection.
 * No auth required — ptoken is the trust boundary.
 *
 * Routes:
 *   GET  /api/public/marketing/pay           — resolve ptoken → campaign + pricing + service category
 *   POST /api/public/marketing/checkout      — create Stripe PaymentIntent, return client_secret
 *   POST /api/public/marketing/coupons/validate — validate coupon code for discount
 *   POST /api/public/marketing/pay/confirm   — confirm payment, mark campaign paid, upgrade deliverable
 *   POST /api/public/marketing/receipt/:revenueId — download payment receipt PDF
 */

import express from 'express';
import { z } from 'zod';
import { prisma } from '../prisma';
import { logger } from '../logger';
import { unifiedConfig } from '../config/unifiedConfig';
import galleryAnalyticsService, { checkRateLimit } from '../services/GalleryAnalyticsService';
import { GalleryMultiService } from '../services/marketing/GalleryMultiService';
import { getSubscriptionBillingService } from '../services/subscription/SubscriptionBillingService';
import MarketingCampaignService from '../services/MarketingCampaignService';
import { MarketingDeliverableService } from '../services/MarketingDeliverableService';
import { CouponService } from '../services/CouponService';
import MarketingServiceCategoryService from '../services/MarketingServiceCategoryService';
import { MarketingReceiptPdfService } from '../services/marketing/MarketingReceiptPdfService';
import { MarketingReceiptEmailService } from '../services/marketing/MarketingReceiptEmailService';
import { MarketingCustomerService } from '../services/MarketingCustomerService';
import { CustomerAuthService, CustomerAuthResult } from '../services/CustomerAuthService';
import { CustomerTokenService } from '../services/CustomerTokenService';
import ConfirmPageService from '../services/ConfirmPageService';
import { publicBriefingTopic } from '../lib/briefing-topics';

const router = express.Router();

const checkoutSchema = z.object({
  ptoken: z.string().min(1, 'ptoken is required'),
  couponCode: z.string().optional(),
  saveCard: z.boolean().optional(), // §6.3 — opt-in to save card for future portal checkout
});

const couponValidateSchema = z.object({
  ptoken: z.string().min(1, 'ptoken is required'),
  couponCode: z.string().min(1, 'couponCode is required'),
  amountCents: z.number().int().positive(),
});

const payConfirmSchema = z.object({
  ptoken: z.string().min(1, 'ptoken is required'),
  paymentIntentId: z.string().min(1, 'paymentIntentId is required'),
  couponCode: z.string().optional(),
  subscriptionTierId: z.string().optional(),
  email: z.string().email().optional(), // optional email from pay page (§7.1 item 1); falls back to campaign.email
});

async function resolvePreviewToken(ptoken: string) {
  const token = await prisma.mkt_deliverable_preview_tokens.findFirst({
    where: { token: ptoken },
    include: {
      mkt_campaigns_list: true,
    },
  });
  if (!token) {
    return null;
  }
  if (token.expires_at && token.expires_at < new Date()) {
    return null;
  }
  return token;
}

async function resolveSource(token: any): Promise<string> {
  if (token.token_type === 'demo_storefront') return 'demo_storefront';
  if (token.token_type === 'diagnostic_gallery') return 'diagnostic_gallery';
  return 'qr_deliverable';
}

/**
 * Resolve a diagnostic gallery token. Unlike resolvePreviewToken, this
 * returns the token row even when expired (with an expired flag) so the
 * frontend can render the re-activation hook.
 *
 * Returns null if the token does not exist or is not a diagnostic_gallery token.
 */
async function resolveGalleryToken(ptoken: string) {
  const token = await prisma.mkt_deliverable_preview_tokens.findFirst({
    where: { token: ptoken },
    include: {
      mkt_campaigns_list: true,
    },
  });
  if (!token) {
    return null;
  }
  if (token.token_type !== 'diagnostic_gallery') {
    return null;
  }
  const expired = !!(token.expires_at && token.expires_at < new Date());
  return { token, campaign: token.mkt_campaigns_list, expired };
}

// ====================
// DIAGNOSTIC GALLERY (§12 Sprint 3)
// ====================

/**
 * GET /api/public/marketing/gallery/:token
 *
 * Public, token-gated endpoint that returns all data needed to render the
 * diagnostic gallery page. No auth required — the token is the trust boundary.
 *
 * - 404 if token not found or wrong type
 * - 200 with { expired: true, ... } if token expired (frontend renders re-activation hook)
 * - 200 with full gallery payload if active
 *
 * Signed screenshot URLs have a 5-minute TTL (Supabase signed URL).
 */
router.get('/public/marketing/gallery/:token', async (req, res) => {
  try {
    const { token: ptoken } = req.params;
    if (!ptoken) {
      return res.status(400).json({ success: false, error: 'Token is required' });
    }

    const resolved = await resolveGalleryToken(ptoken);
    if (!resolved) {
      return res.status(404).json({ success: false, error: 'Invalid or unknown token' });
    }

    const { token, campaign, expired } = resolved;

    if (!campaign) {
      return res.status(404).json({ success: false, error: 'Campaign not found' });
    }

    // Expired token — return minimal payload for re-activation hook
    if (expired) {
      return res.json({
        success: true,
        expired: true,
        expiredAt: token.expires_at,
        businessName: campaign.business_name ?? null,
        reactivationUrl: `/marketing/pay?ptoken=${token.token}`,
      });
    }

    // Active token — stamp viewed_at on first view
    if (!token.viewed_at) {
      await prisma.mkt_deliverable_preview_tokens.update({
        where: { id: token.id },
        data: { viewed_at: new Date() },
      });
    }

    // Fetch screenshots (file_type = 'diagnostic_screenshot', ordered by uploaded_at ASC)
    const screenshots = await prisma.mkt_files_list.findMany({
      where: {
        campaign_id: campaign.id,
        file_type: 'diagnostic_screenshot',
      },
      orderBy: { uploaded_at: 'asc' },
      select: {
        id: true,
        file_name: true,
        storage_path: true,
        mime_type: true,
        file_size: true,
        uploaded_at: true,
        briefing_topic: true,
      },
    });

    // Generate signed URLs via Supabase client (5-minute TTL)
    const { createClient } = await import('@supabase/supabase-js');
    const { StorageBuckets } = await import('../storage-config');
    const supabaseUrl = unifiedConfig.supabaseUrl;
    const supabaseKey = unifiedConfig.supabaseServiceRoleKey;

    const screenshotsWithUrls = await Promise.all(
      screenshots.map(async (s) => {
        let signedUrl: string | null = null;
        if (supabaseUrl && supabaseKey) {
          const supabase = createClient(supabaseUrl, supabaseKey);
          const { data, error } = await supabase.storage
            .from(StorageBuckets.DISPUTES.name)
            .createSignedUrl(s.storage_path, 300);
          if (!error && data) {
            signedUrl = data.signedUrl;
          }
        }
        return {
          id: s.id,
          fileName: s.file_name,
          signedUrl,
          // Platform-fronted render path — the prospect's <img> uses this so
          // the raw supabase.co URL never appears in the page. Resolved by
          // the /gallery/:token/screenshots/:fileId endpoint (token-scoped).
          imageUrl: `/preview/${token.token}/img/${s.id}`,
          mimeType: s.mime_type,
          fileSize: s.file_size,
          uploadedAt: s.uploaded_at,
          briefingTopic: publicBriefingTopic(s.briefing_topic),
        };
      })
    );

    // Build gallery payload per §4.3
    return res.json({
      success: true,
      expired: false,
      token: {
        id: token.id,
        expiresAt: token.expires_at,
        viewedAt: token.viewed_at,
      },
      campaign: {
        id: campaign.id,
        businessName: campaign.business_name ?? null,
      },
      gallery: {
        archetype: token.gallery_archetype ?? null,
        title: token.gallery_title ?? null,
        subtitle: token.gallery_subtitle ?? null,
        frictionSummary: token.friction_summary ?? null,
        ctaLabel: token.cta_label ?? null,
        ctaAmountCents: token.cta_amount_cents ?? null,
      },
      screenshots: screenshotsWithUrls,
      payUrl: `/marketing/pay?ptoken=${token.token}`,
    });
  } catch (error: any) {
    logger.error('[marketing-ops-public] GET /gallery/:token error', undefined, { error: error.message });
    return res.status(500).json({ success: false, error: 'Failed to resolve gallery' });
  }
});

// ====================
// DIAGNOSTIC GALLERY — EVENT TRACKING (§12 Sprint 4)
// ====================

const galleryEventSchema = z.object({
  eventType: z.enum([
    'gallery_opened',
    'screenshot_viewed',
    'carousel_next',
    'carousel_prev',
    'cta_clicked',
    'cta_hovered',
    'session_heartbeat',
    'session_end',
    'plan_cta_clicked',
  ]),
  sessionId: z.string().optional(),
  siblingCampaignId: z.string().max(255).optional(),
  // Plan/artifact dimensions (sprint 8.4) — 'gallery' | 'proposal' |
  // 'execution' surface + an artifact id like 'plan:phase:foundation'.
  surface: z.string().max(30).optional(),
  artifact: z.string().max(255).optional(),
  screenshotIndex: z.number().int().optional(),
  screenshotId: z.string().optional(),
  dwellMs: z.number().int().optional(),
  clientWidth: z.number().int().optional(),
  clientHeight: z.number().int().optional(),
  referrer: z.string().optional(),
});

const galleryEventBatchSchema = z.object({
  events: z.array(galleryEventSchema).min(1).max(50),
});

/**
 * POST /api/public/marketing/gallery/:token/events
 *
 * Track a single engagement event. Public, token-gated — no auth required.
 * Rate limited: 60 events/min per IP. Always returns 200 (fire-and-forget).
 *
 * On expired token: gallery_opened still tracked (200), other events → 404.
 */
router.post('/public/marketing/gallery/:token/events', async (req, res) => {
  try {
    const { token: ptoken } = req.params;
    const parsed = galleryEventSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: 'validation_error', details: parsed.error.issues });
    }

    // Rate limit check (IP-based, 60/min)
    const ip = req.ip || req.connection.remoteAddress || 'unknown';
    if (!checkRateLimit(ip)) {
      return res.status(429).json({ success: false, error: 'rate_limited', message: 'Too many events. Please slow down.' });
    }

    // Resolve token
    const resolved = await resolveGalleryToken(ptoken);
    if (!resolved) {
      return res.status(404).json({ success: false, error: 'Invalid or unknown token' });
    }

    const { token, campaign, expired } = resolved;
    if (!campaign) {
      return res.status(404).json({ success: false, error: 'Campaign not found' });
    }

    // On expired token: only gallery_opened is tracked (for re-activation analytics)
    if (expired && parsed.data.eventType !== 'gallery_opened') {
      return res.status(404).json({ success: false, error: 'Token expired' });
    }

    // Fire-and-forget — never block UX on analytics
    galleryAnalyticsService.trackEvent({
      tokenId: token.id,
      campaignId: campaign.id,
      siblingCampaignId: parsed.data.siblingCampaignId,
      surface: parsed.data.surface,
      artifact: parsed.data.artifact,
      eventType: parsed.data.eventType,
      sessionId: parsed.data.sessionId,
      screenshotIndex: parsed.data.screenshotIndex,
      screenshotId: parsed.data.screenshotId,
      dwellMs: parsed.data.dwellMs,
      clientWidth: parsed.data.clientWidth,
      clientHeight: parsed.data.clientHeight,
      referrer: parsed.data.referrer,
      userAgent: req.headers['user-agent'],
      ip,
    }).catch(() => { /* fire-and-forget — errors logged in service */ });

    return res.status(200).json({ success: true, tracked: true });
  } catch (error: any) {
    // Always return 200 for analytics — never block UX
    logger.error('[marketing-ops-public] POST /gallery/:token/events error', undefined, { error: error.message });
    return res.status(200).json({ success: true, tracked: false });
  }
});

/**
 * POST /api/public/marketing/gallery/:token/events/batch
 *
 * Track multiple engagement events in a batch. Public, token-gated.
 * Rate limited: 60 events/min per IP. Always returns 200 (fire-and-forget).
 * Max 50 events per batch.
 */
router.post('/public/marketing/gallery/:token/events/batch', async (req, res) => {
  try {
    const { token: ptoken } = req.params;
    const parsed = galleryEventBatchSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: 'validation_error', details: parsed.error.issues });
    }

    // Rate limit check (IP-based, 60/min)
    const ip = req.ip || req.connection.remoteAddress || 'unknown';
    if (!checkRateLimit(ip)) {
      return res.status(429).json({ success: false, error: 'rate_limited', message: 'Too many events. Please slow down.' });
    }

    // Resolve token
    const resolved = await resolveGalleryToken(ptoken);
    if (!resolved) {
      return res.status(404).json({ success: false, error: 'Invalid or unknown token' });
    }

    const { token, campaign, expired } = resolved;
    if (!campaign) {
      return res.status(404).json({ success: false, error: 'Campaign not found' });
    }

    // Filter out non-gallery_opened events on expired tokens
    const events = expired
      ? parsed.data.events.filter((e) => e.eventType === 'gallery_opened')
      : parsed.data.events;

    if (events.length === 0) {
      return res.status(200).json({ success: true, tracked: 0 });
    }

    // Fire-and-forget
    const inputs = events.map((e) => ({
      tokenId: token.id,
      campaignId: campaign.id,
      siblingCampaignId: e.siblingCampaignId,
      surface: e.surface,
      artifact: e.artifact,
      eventType: e.eventType,
      sessionId: e.sessionId,
      screenshotIndex: e.screenshotIndex,
      screenshotId: e.screenshotId,
      dwellMs: e.dwellMs,
      clientWidth: e.clientWidth,
      clientHeight: e.clientHeight,
      referrer: e.referrer,
      userAgent: req.headers['user-agent'],
      ip,
    }));

    galleryAnalyticsService.trackEvents(inputs).catch(() => { /* fire-and-forget */ });

    return res.status(200).json({ success: true, tracked: events.length });
  } catch (error: any) {
    logger.error('[marketing-ops-public] POST /gallery/:token/events/batch error', undefined, { error: error.message });
    return res.status(200).json({ success: true, tracked: 0 });
  }
});

// ====================
// MULTI-DIAGNOSTIC GALLERY (Sprint 2 — Multi-Archetype)
// ====================

/**
 * GET /api/public/marketing/gallery/multi/:token
 *
 * Public, token-gated endpoint that returns multi-gallery data for all
 * eligible sibling campaigns of a business prospect. No auth required —
 * the token is the trust boundary.
 *
 * - 404 if token not found or wrong type
 * - 200 with { expired: true, ... } if token expired (frontend renders re-activation hook)
 * - 200 with full multi-gallery payload if active
 *
 * The token's metadata.business_prospect_id identifies the prospect group.
 * The GalleryMultiService assembles per-sibling sections at view time.
 */
router.get('/public/marketing/gallery/multi/:token', async (req, res) => {
  try {
    const { token: ptoken } = req.params;
    if (!ptoken) {
      return res.status(400).json({ success: false, error: 'Token is required' });
    }

    // Resolve multi-gallery token
    const token = await prisma.mkt_deliverable_preview_tokens.findFirst({
      where: { token: ptoken },
    });
    if (!token || token.token_type !== 'multi_diagnostic_gallery') {
      return res.status(404).json({ success: false, error: 'Invalid or unknown token' });
    }

    const expired = !!(token.expires_at && token.expires_at < new Date());
    if (expired) {
      return res.json({
        success: true,
        expired: true,
        expiredAt: token.expires_at,
        reactivationUrl: `/marketing/pay?ptoken=${token.token}`,
      });
    }

    // Extract prospect ID from metadata
    const metadata = token.metadata as any;
    const prospectId = metadata?.business_prospect_id;
    if (!prospectId) {
      return res.status(404).json({ success: false, error: 'Token metadata missing prospect ID' });
    }

    // Stamp viewed_at on first view
    if (!token.viewed_at) {
      await prisma.mkt_deliverable_preview_tokens.update({
        where: { id: token.id },
        data: { viewed_at: new Date() },
      });
    }

    // Assemble multi-gallery data from all eligible siblings
    const galleryData = await GalleryMultiService.getInstance().assembleMultiGallery(prospectId);
    if (!galleryData) {
      return res.status(404).json({ success: false, error: 'No eligible sibling galleries found' });
    }

    // Stamp the platform-fronted render path on every screenshot — same
    // /gallery/:token/screenshots/:fileId endpoint, scoped to the prospect's
    // campaigns for multi tokens.
    for (const section of galleryData.siblings ?? []) {
      for (const s of section.screenshots ?? []) {
        s.imageUrl = `/preview/${ptoken}/img/${s.id}`;
      }
    }

    return res.json({
      success: true,
      expired: false,
      token: {
        id: token.id,
        expiresAt: token.expires_at,
        viewedAt: token.viewed_at,
      },
      ...galleryData,
    });
  } catch (error: any) {
    logger.error('[marketing-ops-public] GET /gallery/multi/:token error', undefined, { error: error.message });
    return res.status(500).json({ success: false, error: 'Failed to resolve multi-gallery' });
  }
});

/**
 * GET /api/public/marketing/gallery/:token/screenshots/:fileId
 *
 * Token-scoped screenshot render for the diagnostic gallery. Streams the
 * bytes from the private disputes bucket so the prospect-facing page can
 * use platform URLs (/preview/:token/img/:fileId) instead of raw Supabase
 * signed URLs. The token is the trust boundary — no auth required.
 *
 * - Single-gallery tokens (diagnostic_gallery) are scoped to their campaign.
 * - Multi-gallery tokens (multi_diagnostic_gallery) are scoped to every
 *   campaign sharing the token's business_prospect_id.
 * - 404 invalid/non-gallery token or file outside the token's scope
 * - 410 expired token
 */
router.get('/public/marketing/gallery/:token/screenshots/:fileId', async (req, res) => {
  try {
    const { token: ptoken, fileId } = req.params;
    const token = await prisma.mkt_deliverable_preview_tokens.findFirst({
      where: { token: ptoken },
      select: { id: true, token_type: true, expires_at: true, campaign_id: true, metadata: true },
    });
    if (!token || (token.token_type !== 'diagnostic_gallery' && token.token_type !== 'multi_diagnostic_gallery')) {
      return res.status(404).json({ success: false, error: 'Invalid or unknown token' });
    }
    if (token.expires_at && token.expires_at < new Date()) {
      return res.status(410).json({ success: false, error: 'Gallery link expired' });
    }

    const file = await prisma.mkt_files_list.findFirst({
      where: {
        id: fileId,
        file_type: 'diagnostic_screenshot',
        ...(token.token_type === 'multi_diagnostic_gallery'
          ? { mkt_campaigns_list: { business_prospect_id: (token.metadata as any)?.business_prospect_id ?? '' } }
          : { campaign_id: token.campaign_id }),
      },
      select: { file_name: true, storage_path: true, mime_type: true },
    });
    if (!file) {
      return res.status(404).json({ success: false, error: 'Screenshot not found' });
    }

    const { createClient } = await import('@supabase/supabase-js');
    const { StorageBuckets } = await import('../storage-config');
    const supabaseUrl = unifiedConfig.supabaseUrl;
    const supabaseKey = unifiedConfig.supabaseServiceRoleKey;
    if (!supabaseUrl || !supabaseKey) {
      return res.status(500).json({ success: false, error: 'Storage not configured' });
    }

    const supabase = createClient(supabaseUrl, supabaseKey);
    const { data, error: downloadError } = await supabase.storage
      .from(StorageBuckets.DISPUTES.name)
      .download(file.storage_path);

    if (downloadError || !data) {
      logger.error('[marketing-ops-public] gallery screenshot download failed', undefined, {
        error: downloadError?.message,
        fileId,
      });
      return res.status(502).json({ success: false, error: 'Screenshot download failed' });
    }

    const buffer = Buffer.from(await data.arrayBuffer());
    res.setHeader('Content-Type', file.mime_type || 'application/octet-stream');
    res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(file.file_name)}`);
    res.setHeader('Content-Length', buffer.length);
    res.setHeader('Cache-Control', 'private, max-age=300');
    return res.send(buffer);
  } catch (error: any) {
    logger.error('[marketing-ops-public] GET /gallery/:token/screenshots/:fileId error', undefined, { error: error.message });
    return res.status(500).json({ success: false, error: 'Failed to render screenshot' });
  }
});

router.get('/public/marketing/pay', async (req, res) => {
  try {
    const ptoken = req.query.ptoken as string;
    if (!ptoken) {
      return res.status(400).json({ success: false, error: 'ptoken is required' });
    }

    const token = await resolvePreviewToken(ptoken);
    if (!token) {
      return res.status(404).json({ success: false, error: 'Invalid or expired token' });
    }

    const campaign = token.mkt_campaigns_list;
    if (!campaign) {
      return res.status(404).json({ success: false, error: 'Campaign not found' });
    }

    if (!token.viewed_at) {
      await prisma.mkt_deliverable_preview_tokens.update({
        where: { id: token.id },
        data: { viewed_at: new Date() },
      });
    }

    const packagePriceCents = campaign.package_price_cents || 0;
    const serviceCategory = campaign.service_category || null;
    const serviceCategoryLabel = await MarketingServiceCategoryService.getLabel(
      serviceCategory || '',
      req.ctx,
    );

    return res.json({
      success: true,
      data: {
        campaignId: campaign.id,
        businessName: campaign.business_name,
        category: campaign.category,
        city: campaign.city,
        serviceCategory,
        serviceCategoryLabel,
        packagePriceCents,
        subscriptionTierId: campaign.subscription_tier_id || null,
        couponCode: campaign.coupon_code || null,
        tokenType: token.token_type,
        deliverableId: token.deliverable_id || null,
        alreadyPaid: token.paid_at !== null || campaign.stage === 'paid' || campaign.stage === 'delivered',
        email: campaign.email || null, // §7.1 item 1: prefill the pay-page email field
      },
    });
  } catch (error) {
    logger.error('[marketing-ops-public] GET /pay error', undefined, { error: (error as Error).message });
    return res.status(500).json({ success: false, error: 'Failed to resolve pay page' });
  }
});

router.post('/public/marketing/checkout', async (req, res) => {
  try {
    const parsed = checkoutSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: 'invalid_payload', details: parsed.error.flatten() });
    }

    const { ptoken, couponCode, saveCard } = parsed.data;
    const token = await resolvePreviewToken(ptoken);
    if (!token) {
      return res.status(404).json({ success: false, error: 'Invalid or expired token' });
    }

    const campaign = token.mkt_campaigns_list;
    if (!campaign) {
      return res.status(404).json({ success: false, error: 'Campaign not found' });
    }

    if (campaign.stage === 'paid' || campaign.stage === 'delivered') {
      return res.status(400).json({ success: false, error: 'Campaign already paid' });
    }

    let amountCents = campaign.package_price_cents || 0;
    let discountCents = 0;

    if (amountCents <= 0) {
      return res.status(400).json({ success: false, error: 'Package price not set. Please contact us.' });
    }

    if (couponCode) {
      try {
        const couponResult = await CouponService.getInstance().validateCoupon(
          campaign.tenant_id || campaign.demo_tenant_id || 'platform',
          couponCode,
          { subtotalCents: amountCents },
        );
        if (couponResult && couponResult.valid && couponResult.discountCents) {
          discountCents = couponResult.discountCents;
          amountCents = Math.max(0, amountCents - discountCents);
        }
      } catch (couponError) {
        logger.warn('[marketing-ops-public] Coupon validation failed', undefined, {
          couponCode,
          error: (couponError as Error).message,
        });
      }
    }

    const serviceCategoryLabel = await MarketingServiceCategoryService.getLabel(
      campaign.service_category || '',
      req.ctx,
    );

    const billingService = getSubscriptionBillingService();
    const result = await billingService.createOneTimePaymentIntent({
      amountCents,
      description: `${serviceCategoryLabel} — ${campaign.business_name}`,
      campaignId: campaign.id,
      serviceCategory: campaign.service_category || undefined,
      couponCode: couponCode || undefined,
      setupFutureUsage: saveCard ? 'off_session' : undefined,
    });

    if ('error' in result) {
      return res.status(400).json({ success: false, error: result.error });
    }

    await prisma.mkt_deliverable_preview_tokens.update({
      where: { id: token.id },
      data: {
        amount_cents: amountCents,
        discount_cents: discountCents,
        coupon_code: couponCode || null,
        subscription_tier_id: campaign.subscription_tier_id || null,
      },
    });

    return res.json({
      success: true,
      data: {
        clientSecret: result.clientSecret,
        paymentIntentId: result.paymentIntentId,
        amountCents,
        discountCents,
        originalPriceCents: campaign.package_price_cents,
      },
    });
  } catch (error) {
    logger.error('[marketing-ops-public] POST /checkout error', undefined, { error: (error as Error).message });
    return res.status(500).json({ success: false, error: 'Failed to create payment intent' });
  }
});

router.post('/public/marketing/coupons/validate', async (req, res) => {
  try {
    const parsed = couponValidateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: 'invalid_payload', details: parsed.error.flatten() });
    }

    const { ptoken, couponCode, amountCents } = parsed.data;
    const token = await resolvePreviewToken(ptoken);
    if (!token) {
      return res.status(404).json({ success: false, error: 'Invalid or expired token' });
    }

    const campaign = token.mkt_campaigns_list;
    if (!campaign) {
      return res.status(404).json({ success: false, error: 'Campaign not found' });
    }

    try {
      const result = await CouponService.getInstance().validateCoupon(
        campaign.tenant_id || campaign.demo_tenant_id || 'platform',
        couponCode,
        { subtotalCents: amountCents },
      );
      return res.json({ success: true, data: result });
    } catch (couponError) {
      return res.status(400).json({
        success: false,
        error: (couponError as Error).message || 'Invalid coupon code',
      });
    }
  } catch (error) {
    logger.error('[marketing-ops-public] POST /coupons/validate error', undefined, { error: (error as Error).message });
    return res.status(500).json({ success: false, error: 'Failed to validate coupon' });
  }
});

router.post('/public/marketing/pay/confirm', async (req, res) => {
  try {
    const parsed = payConfirmSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: 'invalid_payload', details: parsed.error.flatten() });
    }

    const { ptoken, paymentIntentId, couponCode, subscriptionTierId, email } = parsed.data;
    const token = await resolvePreviewToken(ptoken);
    if (!token) {
      return res.status(404).json({ success: false, error: 'Invalid or expired token' });
    }

    const campaign = token.mkt_campaigns_list;
    if (!campaign) {
      return res.status(404).json({ success: false, error: 'Campaign not found' });
    }

    const billingService = getSubscriptionBillingService();
    const piStatus = await billingService.getPaymentIntentStatus(paymentIntentId);
    if ('error' in piStatus) {
      return res.status(400).json({ success: false, error: piStatus.error });
    }

    if (piStatus.status !== 'succeeded') {
      return res.status(400).json({
        success: false,
        error: `Payment not succeeded (status: ${piStatus.status})`,
      });
    }

    const charge = piStatus.charges?.[0];
    const gatewayTransactionId = charge?.id || paymentIntentId;

    const amountCents = token.amount_cents || campaign.package_price_cents || 0;
    const discountCents = token.discount_cents || 0;
    const source = await resolveSource(token);

    const updated = await MarketingCampaignService.markCampaignPaid({
      campaignId: campaign.id,
      amountCents,
      discountCents,
      gatewayType: 'stripe',
      gatewayTransactionId,
      source: source as any,
      couponCode: couponCode || token.coupon_code || undefined,
      subscriptionTierId: subscriptionTierId || token.subscription_tier_id || undefined,
      serviceCategory: campaign.service_category || undefined,
    });

    const deliverableService = MarketingDeliverableService.getInstance();
    await deliverableService.upgradeDeliverableToPaid(campaign.id, token.deliverable_id || undefined);

    await prisma.mkt_deliverable_preview_tokens.update({
      where: { id: token.id },
      data: {
        paid_at: new Date(),
        converted_at: new Date(),
        order_id: paymentIntentId,
      },
    });

    // Fire-and-forget receipt email (§6.6). Failures are logged but never
    // surface to the client. Idempotency via marketing_revenue.receipt_emailed_at.
    void MarketingReceiptEmailService.send({
      campaignId: campaign.id,
      toEmail: email,
      ctx: req.ctx,
    }).catch((e) => {
      logger.error('[marketing-ops-public] Receipt email fire-and-forget failed', undefined, {
        campaignId: campaign.id,
        error: (e as Error).message,
      });
    });

    return res.json({
      success: true,
      data: {
        campaignId: campaign.id,
        stage: updated.stage,
        amountCents,
        gatewayTransactionId,
        receiptUrl: `/api/public/marketing/receipt/${campaign.id}`,
      },
    });
  } catch (error) {
    logger.error('[marketing-ops-public] POST /pay/confirm error', undefined, { error: (error as Error).message });
    return res.status(500).json({ success: false, error: 'Failed to confirm payment' });
  }
});

router.get('/public/marketing/receipt/:campaignId', async (req, res) => {
  try {
    const { campaignId } = req.params;
    const { pdfBuffer, filename } = await MarketingReceiptPdfService.generate({
      campaignId,
      ctx: req.ctx,
    });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    return res.send(pdfBuffer);
  } catch (error: any) {
    const msg = (error as Error).message || 'Failed to generate receipt';
    if (msg.includes('not found') || msg.includes('No payment records')) {
      return res.status(404).json({ success: false, error: msg });
    }
    logger.error('[marketing-ops-public] GET /receipt error', undefined, { error: msg, campaignId: req.params.campaignId });
    return res.status(500).json({ success: false, error: 'Failed to generate receipt' });
  }
});

// ── Claim endpoints (§6.1) ────────────────────────────────────────────────
//
// Path A (ptoken-gated, paid), Path B (email-awareness), and Path B completion.
// All paths funnel through MarketingCustomerService.claimAllEligible(), which
// links every paid, unclaimed campaign matching the verified email (plus the
// ptoken's specific campaign for Path A) to the customer.

const customerAuthService = CustomerAuthService.getInstance();
const customerTokenService = CustomerTokenService.getInstance();

const claimRegisterSchema = z.object({
  ptoken: z.string().min(1, 'ptoken is required'),
  email: z.string().email(),
  password: z.string().min(8).optional(),
  firstName: z.string().optional(),
  lastName: z.string().optional(),
  oauthProvider: z.string().optional(),
  oauthId: z.string().optional(),
});

const claimLoginSchema = z.object({
  ptoken: z.string().min(1, 'ptoken is required'),
  email: z.string().email(),
  password: z.string().min(1, 'password is required'),
});

const claimRequestSchema = z.object({
  email: z.string().email(),
});

const claimCompleteSchema = z.object({
  mode: z.enum(['register', 'login']),
  email: z.string().email().optional(),
  password: z.string().min(8).optional(),
  oauthProvider: z.string().optional(),
  oauthId: z.string().optional(),
  firstName: z.string().optional(),
  lastName: z.string().optional(),
});

/**
 * Path A: POST /api/public/marketing/pay/claim
 *
 * Resolve ptoken → campaign. If email matches an existing verified customer →
 * 409 with `requires_login` (caller should hit /pay/claim/login). Else register
 * (or OAuth-login) the customer, run claimAllEligible with the ptoken's
 * campaign as specificCampaignId, return JWT tokens + claim summary.
 */
router.post('/public/marketing/pay/claim', async (req, res) => {
  try {
    const parsed = claimRegisterSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: 'invalid_payload', details: parsed.error.flatten() });
    }
    const { ptoken, email, password, firstName, lastName, oauthProvider, oauthId } = parsed.data;

    // ptoken must be paid (§6.1 rule: claims before payment are rejected)
    const token = await resolvePreviewToken(ptoken);
    if (!token) {
      return res.status(404).json({ success: false, error: 'Invalid or expired token' });
    }
    if (!token.paid_at) {
      return res.status(402).json({ success: false, error: 'not_paid', message: 'Pay before claiming your account.' });
    }
    const campaign = token.mkt_campaigns_list;
    if (!campaign) {
      return res.status(404).json({ success: false, error: 'Campaign not found' });
    }

    // If email matches an existing VERIFIED customer → require login (Path A
    // only registers new accounts; existing accounts use /pay/claim/login).
    const normalizedEmail = email.toLowerCase().trim();
    const existing = await prisma.customers.findUnique({ where: { email: normalizedEmail } });
    if (existing && existing.email_verified) {
      return res.status(409).json({
        success: false,
        error: 'requires_login',
        message: 'An account already exists for this email. Please log in to claim your purchase.',
      });
    }

    // Register or OAuth-login
    let authResult: CustomerAuthResult;
    if (oauthProvider && oauthId) {
      authResult = await customerAuthService.oauthLogin(
        oauthProvider,
        oauthId,
        normalizedEmail,
        firstName,
        lastName,
        req.headers['user-agent'],
        req.ip || (req.headers['x-forwarded-for'] as string),
      );
    } else {
      if (!password) {
        return res.status(400).json({ success: false, error: 'missing_password', message: 'Password is required.' });
      }
      authResult = await customerAuthService.register({
        email: normalizedEmail,
        password,
        firstName,
        lastName,
      });
    }

    if (!authResult.success || !authResult.customer) {
      return res.status(400).json({ success: false, error: 'registration_failed', message: authResult.error });
    }

    const customerId = authResult.customer.id;

    // Run the claim service (Path A: include the ptoken's specific campaign)
    const claimResult = await MarketingCustomerService.claimAllEligible(customerId, normalizedEmail, {
      via: 'A',
      specificCampaignId: campaign.id,
    });

    const tokens = await customerTokenService.generateTokens(customerId, normalizedEmail);

    return res.status(201).json({
      success: true,
      customer: authResult.customer,
      contexts: authResult.contexts,
      tokens,
      claim: claimResult,
    });
  } catch (error: any) {
    if (error?.code === 'already_claimed_by_other') {
      return res.status(409).json({ success: false, error: 'already_claimed', message: error.message });
    }
    const msg = error instanceof Error ? error.message : String(error);
    logger.error('[marketing-ops-public] POST /pay/claim error', undefined, { error: msg });
    return res.status(500).json({ success: false, error: 'Failed to claim account' });
  }
});

/**
 * Path A, existing account: POST /api/public/marketing/pay/claim/login
 *
 * Login → claimAllEligible (with the ptoken's campaign as specificCampaignId)
 * → return tokens + claim summary.
 */
router.post('/public/marketing/pay/claim/login', async (req, res) => {
  try {
    const parsed = claimLoginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: 'invalid_payload', details: parsed.error.flatten() });
    }
    const { ptoken, email, password } = parsed.data;

    const token = await resolvePreviewToken(ptoken);
    if (!token) {
      return res.status(404).json({ success: false, error: 'Invalid or expired token' });
    }
    if (!token.paid_at) {
      return res.status(402).json({ success: false, error: 'not_paid', message: 'Pay before claiming your account.' });
    }
    const campaign = token.mkt_campaigns_list;
    if (!campaign) {
      return res.status(404).json({ success: false, error: 'Campaign not found' });
    }

    const normalizedEmail = email.toLowerCase().trim();
    const authResult = await customerAuthService.login({
      email: normalizedEmail,
      password,
      deviceInfo: req.headers['user-agent'],
      ipAddress: req.ip || (req.headers['x-forwarded-for'] as string),
    });
    if (!authResult.success || !authResult.customer) {
      return res.status(401).json({ success: false, error: 'login_failed', message: authResult.error });
    }

    const customerId = authResult.customer.id;
    const claimResult = await MarketingCustomerService.claimAllEligible(customerId, normalizedEmail, {
      via: 'A',
      specificCampaignId: campaign.id,
    });

    const tokens = await customerTokenService.generateTokens(customerId, normalizedEmail);

    return res.json({
      success: true,
      customer: authResult.customer,
      contexts: authResult.contexts,
      tokens,
      claim: claimResult,
    });
  } catch (error: any) {
    if (error?.code === 'already_claimed_by_other') {
      return res.status(409).json({ success: false, error: 'already_claimed', message: error.message });
    }
    const msg = error instanceof Error ? error.message : String(error);
    logger.error('[marketing-ops-public] POST /pay/claim/login error', undefined, { error: msg });
    return res.status(500).json({ success: false, error: 'Failed to claim account' });
  }
});

/**
 * Path B: POST /api/public/marketing/claim/request
 *
 * If email matches ≥1 paid, unclaimed campaign → issue a claim token and send
 * the claim email. Always returns the same generic success message
 * (enumeration resistance). Rate-limited per email + IP (basic in-process
 * throttle; production should use Redis).
 */
const claimRequestThrottle = new Map<string, number>();
const CLAIM_REQUEST_THROTTLE_MS = 60 * 1000; // 1 minute per (email+ip)

router.post('/public/marketing/claim/request', async (req, res) => {
  try {
    const parsed = claimRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      // Still return generic success to avoid enumeration via validation errors
      return res.json({ success: true, message: 'If we found any purchases for that email, we sent a claim link.' });
    }
    const { email } = parsed.data;
    const normalizedEmail = email.toLowerCase().trim();
    const ip = (req.ip || (req.headers['x-forwarded-for'] as string) || 'unknown') as string;

    // Throttle: 1 request per email+IP per minute
    const throttleKey = `${normalizedEmail}:${ip}`;
    const last = claimRequestThrottle.get(throttleKey);
    if (last && Date.now() - last < CLAIM_REQUEST_THROTTLE_MS) {
      return res.json({ success: true, message: 'If we found any purchases for that email, we sent a claim link.' });
    }
    claimRequestThrottle.set(throttleKey, Date.now());

    const issued = await MarketingCustomerService.issueClaimToken(normalizedEmail);
    if (issued) {
      // Send the claim email (best-effort; failures logged, not surfaced)
      try {
        await MarketingReceiptEmailService.sendClaimInviteEmail(normalizedEmail, issued.token);
      } catch (e) {
        logger.error('[marketing-ops-public] claim invite email failed', undefined, {
          email: normalizedEmail,
          error: (e as Error).message,
        });
      }
    }

    // Always the same generic message
    return res.json({ success: true, message: 'If we found any purchases for that email, we sent a claim link.' });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    logger.error('[marketing-ops-public] POST /claim/request error', undefined, { error: msg });
    // Never leak error details — return generic success
    return res.json({ success: true, message: 'If we found any purchases for that email, we sent a claim link.' });
  }
});

/**
 * Path B: GET /api/public/marketing/claim/:token
 *
 * Validate claim token → return masked summary for the claim landing page.
 * Never returns full purchase details pre-auth.
 */
router.get('/public/marketing/claim/:token', async (req, res) => {
  try {
    const { token } = req.params;
    const summary = await MarketingCustomerService.getClaimTokenSummary(token);
    if (!summary) {
      return res.status(404).json({ success: false, error: 'invalid_token', message: 'This claim link is invalid.' });
    }
    return res.json({ success: true, summary });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    logger.error('[marketing-ops-public] GET /claim/:token error', undefined, { error: msg });
    return res.status(500).json({ success: false, error: 'Failed to validate claim link' });
  }
});

/**
 * Path B: POST /api/public/marketing/claim/:token/complete
 *
 * Register or login → claimAllEligible links all eligible campaigns → mark
 * token claimed_at → return JWT tokens + claim summary.
 *
 * Register: email is prefilled & locked to the token's email.
 * Login: must match an existing verified account with the token's email.
 */
router.post('/public/marketing/claim/:token/complete', async (req, res) => {
  try {
    const { token } = req.params;
    const parsed = claimCompleteSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: 'invalid_payload', details: parsed.error.flatten() });
    }
    const { mode, password, oauthProvider, oauthId, firstName, lastName } = parsed.data;

    // Validate the token first
    const tokenRow = await prisma.mkt_customer_claim_tokens.findUnique({ where: { token } });
    if (!tokenRow) {
      return res.status(404).json({ success: false, error: 'invalid_token', message: 'This claim link is invalid.' });
    }
    if (tokenRow.claimed_at) {
      return res.status(410).json({ success: false, error: 'token_claimed', message: 'This claim link has already been used.' });
    }
    if (tokenRow.expires_at < new Date()) {
      return res.status(410).json({ success: false, error: 'token_expired', message: 'This claim link has expired.' });
    }

    const normalizedEmail = tokenRow.email; // locked to the token's email

    let authResult: CustomerAuthResult;
    if (mode === 'register') {
      if (oauthProvider && oauthId) {
        authResult = await customerAuthService.oauthLogin(
          oauthProvider,
          oauthId,
          normalizedEmail,
          firstName,
          lastName,
          req.headers['user-agent'],
          req.ip || (req.headers['x-forwarded-for'] as string),
        );
      } else {
        if (!password) {
          return res.status(400).json({ success: false, error: 'missing_password', message: 'Password is required.' });
        }
        authResult = await customerAuthService.register({
          email: normalizedEmail,
          password,
          firstName,
          lastName,
        });
      }
    } else {
      // login mode
      if (!password) {
        return res.status(400).json({ success: false, error: 'missing_password', message: 'Password is required.' });
      }
      authResult = await customerAuthService.login({
        email: normalizedEmail,
        password,
        deviceInfo: req.headers['user-agent'],
        ipAddress: req.ip || (req.headers['x-forwarded-for'] as string),
      });
      // Per spec: login must match a verified account with the token's email
      if (authResult.success && authResult.customer && !authResult.customer.emailVerified) {
        return res.status(403).json({
          success: false,
          error: 'email_not_verified',
          message: 'Please verify your email before claiming your purchases.',
        });
      }
    }

    if (!authResult.success || !authResult.customer) {
      return res.status(400).json({ success: false, error: 'auth_failed', message: authResult.error });
    }

    const customerId = authResult.customer.id;

    // Run the claim service (Path B: no specificCampaignId — link all eligible)
    const claimResult = await MarketingCustomerService.claimAllEligible(customerId, normalizedEmail, {
      via: 'B',
    });

    // Mark the token as consumed
    await MarketingCustomerService.consumeClaimToken(token);

    const tokens = await customerTokenService.generateTokens(customerId, normalizedEmail);

    return res.json({
      success: true,
      customer: authResult.customer,
      contexts: authResult.contexts,
      tokens,
      claim: claimResult,
    });
  } catch (error: any) {
    if (error?.code === 'already_claimed_by_other') {
      return res.status(409).json({ success: false, error: 'already_claimed', message: error.message });
    }
    const msg = error instanceof Error ? error.message : String(error);
    logger.error('[marketing-ops-public] POST /claim/:token/complete error', undefined, { error: msg });
    return res.status(500).json({ success: false, error: 'Failed to complete claim' });
  }
});

const confirmSubmitSchema = z.object({
  operational: z.boolean().optional(),
  painOutcome: z.enum(['confirmed', 'disputed', 'not_asked']).optional(),
  followUpPermission: z.enum(['yes', 'no', 'not_asked']).optional(),
  notes: z.string().max(2000).optional(),
});

/**
 * GET /api/public/marketing/confirm/:token
 *
 * Four-Act dual-role confirm page data. Token-gated; the token is the trust
 * boundary. Returns the desk-picked fact, the gallery/claim links, and the
 * disputed flag (a fact the owner already rejected is suppressed).
 */
router.get('/public/marketing/confirm/:token', async (req, res) => {
  try {
    const data = await ConfirmPageService.resolve(req.params.token);
    if (!data) return res.status(404).json({ success: false, error: 'not_found' });
    return res.json({ success: true, ...data });
  } catch (error: any) {
    logger.error('[marketing-ops-public] GET /confirm/:token error', undefined, {
      error: error instanceof Error ? error.message : String(error),
    });
    return res.status(500).json({ success: false, error: 'Failed to resolve confirm page' });
  }
});

/**
 * POST /api/public/marketing/confirm/:token
 *
 * Confirm-page form submit. Records the structured C1/C3/C4 capture on the
 * seed touch ledger (or the campaign outreach log) and a cascade_confirm scan.
 */
router.post('/public/marketing/confirm/:token', async (req, res) => {
  try {
    const parsed = confirmSubmitSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: 'validation_error', details: parsed.error.issues });
    }
    const result = await ConfirmPageService.submit(req.params.token, parsed.data, {
      actorId: 'confirm_page',
      actorType: 'customer',
      ip: req.ip,
      userAgent: req.get('user-agent') ?? undefined,
    });
    if (!result) return res.status(404).json({ success: false, error: 'not_found' });
    return res.json(result);
  } catch (error: any) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.toLowerCase().includes('expired')) {
      return res.status(410).json({ success: false, error: 'expired', message: msg });
    }
    logger.error('[marketing-ops-public] POST /confirm/:token error', undefined, { error: msg });
    return res.status(500).json({ success: false, error: 'Failed to submit confirm page' });
  }
});


/**
 * POST /api/public/marketing/intel-report-request
 *
 * The any-business "free business intel report on request" hand-raise
 * (ANY_BUSINESS_INTEL_REPORT_SPEC §4/M2). Public callers (signup wizard,
 * directory visitors) land here; the request becomes an
 * intel_report_request row on the prospect queue — the unified operator
 * worklist (spec G1). Seed subjects pre-link seed_id; when the seed also
 * has a published report, the established full-audit-request event chain
 * (claim_activity + CRM alert) fires too.
 */
const intelReportRequestSchema = z.object({
  seedId: z.string().min(1).optional(),
  prospectId: z.string().min(1).optional(),
  business: z.object({
    business_name: z.string().min(1).max(255),
    category: z.string().max(255).optional(),
    city: z.string().max(255).optional(),
    state: z.string().max(255).optional(),
    phone: z.string().max(50).optional(),
    email: z.string().max(255).optional(),
    website_url: z.string().max(500).optional(),
  }).optional(),
  note: z.string().max(2000).optional(),
});

router.post('/public/marketing/intel-report-request', async (req, res) => {
  try {
    const ip = req.ip || 'unknown';
    if (!checkRateLimit(ip)) {
      return res.status(429).json({ success: false, error: 'rate_limited' });
    }
    const parsed = intelReportRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: 'validation_error', details: parsed.error.issues });
    }
    const { seedId, prospectId, business, note } = parsed.data;
    if (!seedId && !business?.business_name) {
      return res.status(400).json({ success: false, error: 'validation_error', message: 'seedId or business.business_name required' });
    }
    const reqCtx = { region: 'us-east-1', ip: req.ip, userAgent: req.get('User-Agent') };

    const { default: reportSubjectService } = await import('../services/ReportSubjectService.js');
    const queued = await reportSubjectService.recordRequest({ seedId, prospectId, business, note }, reqCtx);

    // Seed + published report → the established event chain too
    // (claim_activity ledger + CRM alert). No published report → the queue
    // row alone carries the request.
    let seedEventRecorded = false;
    if (seedId) {
      try {
        const { SeedIntelligenceReportService } = await import('../services/intelligence/SeedIntelligenceReportService.js');
        const { SeedReportEvidenceService } = await import('../services/intelligence/SeedReportEvidenceService.js');
        const reportService = SeedIntelligenceReportService.getInstance();
        const evidenceService = SeedReportEvidenceService.getInstance();
        const report = await reportService.getLatestPublishedReport(seedId);
        if (report && ['provisional', 'complete', 'claimed'].includes(report.status)) {
          const auditLane = await evidenceService.resolveSeedAuditLane(seedId);
          await evidenceService.recordFullAuditRequest(
            seedId, { report_id: report.report_id, version: report.version }, auditLane, reqCtx,
          );
          seedEventRecorded = true;
        }
      } catch (seedErr: any) {
        logger.warn('[public intel-report-request] seed event skipped', undefined, { seedId, error: seedErr?.message });
      }
    }

    return res.json({
      success: true,
      data: {
        kind: queued.kind,
        queueEntryId: queued.kind === 'campaign_exists' ? undefined : queued.entry?.id,
        campaignId: queued.kind === 'campaign_exists' ? queued.campaignId : undefined,
        seed_event_recorded: seedEventRecorded,
      },
    });
  } catch (error: any) {
    logger.error('[public intel-report-request] error', undefined, { error: error?.message });
    return res.status(500).json({ success: false, error: 'internal_error' });
  }
});

export default router;
