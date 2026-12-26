/**
 * Prospect Report Customer Routes — the claimed-owner paid ladder for the
 * Business Visibility Report (WEBSITE_GAP_OWNER_REPORT_SPEC §5.6, §5.7).
 *
 * Mounted at /api/customer/prospect-report.
 *
 *   GET  /seed/:seedId/offer       — §5.7 offer: seed → family → tier=free
 *                                  banner link + buildable chapters.
 *                                  Claimed-owner-only (isSeedOwner or
 *                                  PLATFORM_ADMIN); everyone else → 403.
 *   GET  /:prospectId/access       — paywall probe: { isOwner, unlocked,
 *                                  priceCents, fullUrl? }
 *   POST /:prospectId/unlock       — create the $29 PaymentIntent
 *                                  (single_report, surface 'prospect_report')
 *   POST /:prospectId/unlock/confirm — verify PI → recordUnlock → mint the
 *                                  tier=full 'unlock' link → { url }
 *
 * The free-tier link IS the teaser (chapter 1 rendered + locked chapter
 * teasers); the paid rung is owner-scoped — the claimed owner's own
 * diagnostic, not a shopper surface.
 */
import { Router, Request, Response } from 'express';
import { MarketIntelAccessService } from '../services/MarketIntelAccessService';
import prospectReportService from '../services/ProspectReportService';
import MarketingCampaignService from '../services/MarketingCampaignService';
import { getSubscriptionBillingService } from '../services/subscription/SubscriptionBillingService';
import { logger } from '../logger';
import { requireCustomerAuth } from '../middleware/customer-auth';
import type { RequestCtx } from '../context';

const router = Router();
const accessService = MarketIntelAccessService.getInstance();

/** Same convention as the market-intel single_report unlock. */
const DEFAULT_UNLOCK_PRICE_CENTS = 2900;

function getCtx(req: Request): RequestCtx {
  return {
    region: 'us-east-1',
    userId: (req as any).user?.id,
    correlationId: req.headers['x-correlation-id'] as string | undefined,
  };
}

/**
 * The §5.7 gate on every route here: the viewer must be the claimed
 * owner of the seed's tenant, or a PLATFORM_ADMIN (testing bypass).
 */
async function isOwnerOrAdmin(customerId: string, prospectId: string): Promise<boolean> {
  if (await accessService.isPlatformAdmin(customerId)) return true;
  return accessService.isProspectReportOwner(customerId, prospectId);
}

// ─── §5.7 offer (banner + sidebar card share this) ───────────────────────

router.get('/seed/:seedId/offer', requireCustomerAuth, async (req: Request, res: Response) => {
  try {
    const customerId = (req as any).customerId as string;
    const { seedId } = req.params;

    const allowed =
      (await accessService.isPlatformAdmin(customerId)) ||
      (await accessService.isSeedOwner(customerId, seedId));
    if (!allowed) {
      return res.status(403).json({ success: false, error: 'not_owner' });
    }

    const offer = await prospectReportService.resolveSeedOwnerReportOffer(seedId, getCtx(req));
    if (!offer) {
      return res.json({ success: true, data: { available: false } });
    }
    res.json({
      success: true,
      data: {
        available: true,
        url: offer.url,
        prospectId: offer.prospectId,
        chapters: offer.chapters,
        painSummary: offer.painSummary,
      },
    });
  } catch (error) {
    logger.error('[GET /api/customer/prospect-report/seed/:seedId/offer] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ success: false, error: 'internal_error' });
  }
});

// ─── Paywall probe ────────────────────────────────────────────────────────

router.get('/:prospectId/access', requireCustomerAuth, async (req: Request, res: Response) => {
  try {
    const customerId = (req as any).customerId as string;
    const { prospectId } = req.params;

    const isOwner = await isOwnerOrAdmin(customerId, prospectId);
    // Unlocks (purchase or operator grant) write under the family's
    // claimed tenant; canAccessFull covers the customer's own purchase
    // tenant for any mismatch.
    const claimed = await accessService.resolveProspectClaimedTenant(prospectId);
    const unlocked =
      (claimed ? await accessService.hasUnlock(claimed.tenantId, 'prospect_report', prospectId) : false) ||
      (await accessService.canAccessFull(customerId, 'prospect_report', prospectId));

    // Unlocked owner holding an old free link gets the full-tier url back —
    // the banner CTA becomes "View your full report".
    let fullUrl: string | null = null;
    if (unlocked) {
      fullUrl = (await prospectReportService.findOrMintFullUnlockLink(prospectId, getCtx(req)))?.url ?? null;
    }

    res.json({
      success: true,
      data: { isOwner, unlocked, priceCents: DEFAULT_UNLOCK_PRICE_CENTS, fullUrl },
    });
  } catch (error) {
    logger.error('[GET /api/customer/prospect-report/:prospectId/access] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ success: false, error: 'internal_error' });
  }
});

// ─── Unlock checkout (mirrors the market-intel single_report flow) ────────

router.post('/:prospectId/unlock', requireCustomerAuth, async (req: Request, res: Response) => {
  try {
    const customerId = (req as any).customerId as string;
    const { prospectId } = req.params;

    // §5.6: the paid rung is the claimed owner's diagnostic.
    if (!(await isOwnerOrAdmin(customerId, prospectId))) {
      return res.status(403).json({ success: false, error: 'not_owner' });
    }

    if (await accessService.canAccessFull(customerId, 'prospect_report', prospectId)) {
      const full = await prospectReportService.findOrMintFullUnlockLink(prospectId, getCtx(req));
      return res.json({ success: true, data: { alreadyUnlocked: true, url: full?.url ?? null } });
    }

    // The unlock lands on the family's claimed tenant — same key space an
    // operator grant writes to — falling back to the purchase tenant.
    const tenantId =
      (await accessService.resolveProspectClaimedTenant(prospectId))?.tenantId ??
      (await accessService.resolveTenantForPurchase(customerId));
    if (!tenantId) {
      return res.status(402).json({
        success: false,
        error: 'tenant_required',
        message: 'A business account is required to purchase reports.',
      });
    }

    const billingService = getSubscriptionBillingService();
    const piResult = await billingService.createOneTimePaymentIntent({
      amountCents: DEFAULT_UNLOCK_PRICE_CENTS,
      description: `Business Visibility Report — ${prospectId}`,
      campaignId: `prospect-report-${prospectId}`,
      metadata: {
        surfaceType: 'prospect_report',
        surfaceKey: prospectId,
        customerId,
        tenantId,
      },
    });

    if ('error' in piResult) {
      return res.status(400).json({ success: false, error: piResult.error });
    }

    res.json({
      success: true,
      data: {
        clientSecret: piResult.clientSecret,
        paymentIntentId: piResult.paymentIntentId,
        amountCents: DEFAULT_UNLOCK_PRICE_CENTS,
        tenantId,
      },
    });
  } catch (error) {
    logger.error('[POST /api/customer/prospect-report/:prospectId/unlock] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ success: false, error: 'internal_error' });
  }
});

router.post('/:prospectId/unlock/confirm', requireCustomerAuth, async (req: Request, res: Response) => {
  try {
    const customerId = (req as any).customerId as string;
    const { prospectId } = req.params;
    const { paymentIntentId } = req.body ?? {};
    if (!paymentIntentId) {
      return res.status(400).json({ success: false, error: 'missing_params' });
    }

    if (!(await isOwnerOrAdmin(customerId, prospectId))) {
      return res.status(403).json({ success: false, error: 'not_owner' });
    }

    const billingService = getSubscriptionBillingService();
    const piStatus = await billingService.getPaymentIntentStatus(paymentIntentId);
    if ('error' in piStatus) {
      return res.status(400).json({ success: false, error: piStatus.error });
    }
    if (piStatus.status !== 'succeeded') {
      return res.status(402).json({ success: false, error: 'payment_not_succeeded', status: piStatus.status });
    }

    const charge = piStatus.charges?.[0];
    const gatewayTransactionId = charge?.id || paymentIntentId;

    const tenantId =
      (await accessService.resolveProspectClaimedTenant(prospectId))?.tenantId ??
      (await accessService.resolveTenantForPurchase(customerId));
    if (!tenantId) {
      return res.status(402).json({ success: false, error: 'tenant_required' });
    }

    await accessService.recordUnlock({
      tenantId,
      customerId,
      surfaceType: 'prospect_report',
      surfaceKey: prospectId,
      unlockType: 'single_report',
      paymentIntentId,
    });

    await MarketingCampaignService.recordMarketingRevenue({
      campaignId: `prospect-report-${prospectId}`,
      amountCents: DEFAULT_UNLOCK_PRICE_CENTS,
      discountCents: 0,
      orderId: paymentIntentId,
      gatewayType: 'stripe',
      gatewayTransactionId,
      source: 'market_intel_unlock',
    });

    const full = await prospectReportService.findOrMintFullUnlockLink(prospectId, getCtx(req));

    res.json({ success: true, data: { unlocked: true, url: full?.url ?? null } });
  } catch (error) {
    logger.error('[POST /api/customer/prospect-report/:prospectId/unlock/confirm] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ success: false, error: 'internal_error' });
  }
});

export default router;
