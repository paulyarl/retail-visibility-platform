/**
 * Prospect Report Customer Routes — the claimed-owner paid ladder for the
 * Business Visibility Report (WEBSITE_GAP_OWNER_REPORT_SPEC §5.6, §5.7).
 *
 * Mounted at /api/customer/prospect-report.
 *
 *   GET  /seed/:seedId/offer       — §5.7 offer: seed → family → tier=free
 *                                  banner link + buildable chapters.
 *                                  Public — the free chapter is the teaser;
 *                                  `verifiedOwner`/`fullUrl` carry state.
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
import { getSubscriptionBillingService } from '../services/subscription/SubscriptionBillingService';
import { logger } from '../logger';
import { requireCustomerAuth, getCustomerId } from '../middleware/customer-auth';
import { PostPaymentFulfillment } from '../services/PostPaymentFulfillment';
import { generateOrderId, generateOrderNumber, generateOrderItemId, generatePaymentId, generateItemId } from '../lib/id-generator';
import { prisma } from '../prisma';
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
// Public: the offer is the pitch — the free chapter and the honest pain
// summary are meant to be seen by anyone (including the unclaimed owner
// who hasn't met us yet). What stays gated is PURCHASE: /unlock 403s
// until the viewer is the verified owner — for an unclaimed seed that
// means completing claim verification, which a competitor cannot pass.
// verifiedOwner lets the card switch its CTA without a second probe.

router.get('/seed/:seedId/offer', async (req: Request, res: Response) => {
  try {
    const customerId = getCustomerId(req);
    const { seedId } = req.params;

    const offer = await prospectReportService.resolveSeedOwnerReportOffer(seedId, getCtx(req));
    if (!offer) {
      return res.json({ success: true, data: { available: false } });
    }

    const verifiedOwner =
      !!customerId &&
      ((await accessService.isPlatformAdmin(customerId)) ||
        (await accessService.isSeedOwner(customerId, seedId)));

    // Already unlocked (purchase or operator grant) → the card links the
    // full report directly instead of pitching the paid rung.
    let fullUrl: string | null = null;
    if (verifiedOwner) {
      const claimed = await accessService.resolveProspectClaimedTenant(offer.prospectId);
      const unlocked =
        (claimed ? await accessService.hasUnlock(claimed.tenantId, 'prospect_report', offer.prospectId) : false) ||
        (await accessService.canAccessFull(customerId!, 'prospect_report', offer.prospectId));
      if (unlocked) {
        fullUrl = (await prospectReportService.findOrMintFullUnlockLink(
          offer.prospectId,
          getCtx(req),
          { subjectSeedId: seedId },
        ))?.url ?? null;
      }
    }

    res.json({
      success: true,
      data: {
        available: true,
        url: offer.url,
        prospectId: offer.prospectId,
        chapters: offer.chapters,
        painSummary: offer.painSummary,
        verifiedOwner,
        fullUrl,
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

    // The report is location-scoped — ?seed= names the location when the
    // caller knows it; else the claimed tenant's single primary seed.
    const subjectSeedId = await prospectReportService.resolveSubjectSeedId(prospectId, {
      seedId: typeof req.query.seed === 'string' ? req.query.seed : null,
      tenantId: claimed?.tenantId,
    });

    // Unlocked owner holding an old free link gets the full-tier url back —
    // the banner CTA becomes "View your full report".
    let fullUrl: string | null = null;
    if (unlocked) {
      fullUrl = (await prospectReportService.findOrMintFullUnlockLink(
        prospectId,
        getCtx(req),
        { subjectSeedId: subjectSeedId ?? undefined },
      ))?.url ?? null;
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

    // §5.6: the paid rung requires verified ownership — for an unclaimed
    // seed, completing claim verification is the verification (a
    // competitor can't pass it; no membership needed).
    if (!(await isOwnerOrAdmin(customerId, prospectId))) {
      return res.status(403).json({ success: false, error: 'not_owner', verification: 'required' });
    }

    const claimed = await accessService.resolveProspectClaimedTenant(prospectId);
    const subjectSeedId = await prospectReportService.resolveSubjectSeedId(prospectId, {
      seedId:
        (typeof req.query.seed === 'string' ? req.query.seed : null) ??
        (typeof req.body?.seedId === 'string' ? req.body.seedId : null),
      tenantId: claimed?.tenantId,
    });

    if (await accessService.canAccessFull(customerId, 'prospect_report', prospectId)) {
      const full = await prospectReportService.findOrMintFullUnlockLink(
        prospectId,
        getCtx(req),
        { subjectSeedId: subjectSeedId ?? undefined },
      );
      return res.json({ success: true, data: { alreadyUnlocked: true, url: full?.url ?? null } });
    }

    // The unlock lands on the family's claimed tenant — same key space an
    // operator grant writes to — falling back to the purchase tenant. The
    // order/payment lands on the admin-selected seller-of-record tenant
    // (migration 437) when configured — its commerce settings carry the sale.
    const tenantId =
      claimed?.tenantId ??
      (await accessService.resolveTenantForPurchase(customerId));
    if (!tenantId) {
      return res.status(402).json({
        success: false,
        error: 'tenant_required',
        message: 'A business account is required to purchase reports.',
      });
    }
    const orderTenantId = (await accessService.resolveReportSellerTenant()) ?? tenantId;

    const billingService = getSubscriptionBillingService();
    const piResult = await billingService.createOneTimePaymentIntent({
      amountCents: DEFAULT_UNLOCK_PRICE_CENTS,
      description: `Business Visibility Report — ${prospectId}`,
      campaignId: `prospect-report-${prospectId}`,
      metadata: {
        surfaceType: 'prospect_report',
        surfaceKey: prospectId,
        customerId,
        tenantId: orderTenantId,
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
      return res.status(403).json({ success: false, error: 'not_owner', verification: 'required' });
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

    const claimed = await accessService.resolveProspectClaimedTenant(prospectId);
    const tenantId =
      claimed?.tenantId ??
      (await accessService.resolveTenantForPurchase(customerId));
    if (!tenantId) {
      return res.status(402).json({ success: false, error: 'tenant_required' });
    }
    const orderTenantId = (await accessService.resolveReportSellerTenant()) ?? tenantId;

    await accessService.recordUnlock({
      tenantId,
      customerId,
      surfaceType: 'prospect_report',
      surfaceKey: prospectId,
      unlockType: 'single_report',
      paymentIntentId,
    });

    // Billing record — the tenant-orders pattern (same as multi-cart
    // checkout). The report exists as a PRIVATE digital inventory item on
    // the owning tenant, so the order line is a real catalog reference
    // and PostPaymentFulfillment's digital path mints an access grant —
    // the receipt email's "Download →" link redirects to the full report.
    const subjectSeedId = await prospectReportService.resolveSubjectSeedId(prospectId, {
      seedId:
        (typeof req.query.seed === 'string' ? req.query.seed : null) ??
        (typeof req.body?.seedId === 'string' ? req.body.seedId : null),
      tenantId: claimed?.tenantId,
    });
    const full = await prospectReportService.findOrMintFullUnlockLink(
      prospectId,
      getCtx(req),
      { subjectSeedId: subjectSeedId ?? undefined },
    );
    const baseUrl =
      process.env.API_BASE_URL || process.env.WEB_URL || process.env.FRONTEND_URL || 'http://localhost:3000';

    const businessName =
      (await prisma.mkt_campaigns_list.findFirst({
        where: {
          OR: [{ business_prospect_id: prospectId }, { id: prospectId }],
        } as any,
        orderBy: { created_at: 'asc' },
        select: { business_name: true },
      }))?.business_name ?? prospectId;

    const customer = await prisma.customers.findUnique({
      where: { id: customerId },
      select: { email: true, first_name: true, last_name: true },
    });

    // Find-or-create the report SKU — one per (tenant, prospect); the
    // asset URL carries the CURRENT full link so re-mints stay fresh.
    const reportSku = `prospect-report-${prospectId}`;
    const reportUrl = full?.url ? `${baseUrl}${full.url}` : null;
    const digitalAssets = reportUrl
      ? [{ storage_method: 'external', external_url: reportUrl }]
      : [];
    const itemName = `Business Visibility Report — ${businessName}`;
    let reportItem = await prisma.inventory_items.findFirst({
      where: { tenant_id: orderTenantId, sku: reportSku },
      select: { id: true },
    });
    if (reportItem && reportUrl) {
      await prisma.inventory_items.update({
        where: { id: reportItem.id },
        data: { digital_assets: digitalAssets as any, updated_at: new Date() },
      });
    }
    if (!reportItem) {
      reportItem = await prisma.inventory_items.create({
        data: {
          id: generateItemId(),
          tenant_id: orderTenantId,
          sku: reportSku,
          name: itemName,
          title: itemName,
          brand: 'Visible Shelf',
          price_cents: DEFAULT_UNLOCK_PRICE_CENTS,
          price: (DEFAULT_UNLOCK_PRICE_CENTS / 100).toFixed(2) as any,
          product_type: 'digital',
          digital_delivery_method: 'external_link',
          digital_assets: digitalAssets as any,
          visibility: 'private',
          track_inventory: false,
          updated_at: new Date(),
        },
        select: { id: true },
      });
    }

    const orderId = generateOrderId(orderTenantId, customerId);
    const orderNumber = await generateOrderNumber(orderTenantId);
    const order = await prisma.orders.create({
      data: {
        id: orderId,
        order_number: orderNumber,
        tenant_id: orderTenantId,
        customer_id: customerId,
        customer_email: customer?.email ?? '',
        customer_name: [customer?.first_name, customer?.last_name].filter(Boolean).join(' ') || null,
        order_status: 'paid',
        paid_at: new Date(),
        source: 'prospect_report_unlock',
        metadata: { surface_type: 'prospect_report', prospect_id: prospectId },
        subtotal_cents: DEFAULT_UNLOCK_PRICE_CENTS,
        discount_cents: 0,
        tax_cents: 0,
        shipping_cents: 0,
        total_cents: DEFAULT_UNLOCK_PRICE_CENTS,
        order_items: {
          create: [{
            id: generateOrderItemId(orderId, orderTenantId),
            inventory_item_id: reportItem.id,
            sku: reportSku,
            name: itemName,
            description: 'Full diagnostic — all chapters, fixes and findings',
            quantity: 1,
            unit_price_cents: DEFAULT_UNLOCK_PRICE_CENTS,
            subtotal_cents: DEFAULT_UNLOCK_PRICE_CENTS,
            tax_cents: 0,
            discount_cents: 0,
            total_cents: DEFAULT_UNLOCK_PRICE_CENTS,
            product_type: 'digital',
            updated_at: new Date(),
          }],
        },
      },
    });

    await prisma.payments.create({
      data: {
        id: generatePaymentId(orderTenantId),
        tenant_id: orderTenantId,
        order_id: order.id,
        gateway_type: 'stripe',
        payment_method: 'stripe',
        amount_cents: DEFAULT_UNLOCK_PRICE_CENTS,
        payment_status: 'paid',
        gateway_transaction_id: gatewayTransactionId,
        captured_at: new Date(),
        updated_at: new Date(),
      },
    });

    // Fail-safe coordinator — mints the digital access grant (Download →
    // redirects to the full report) and sends the standard receipt email.
    void PostPaymentFulfillment.run(order.id, { baseUrl }).catch((e) => {
      logger.error('[prospect-report] fulfillment failed', undefined, { error: (e as Error).message, orderId: order.id });
    });

    res.json({ success: true, data: { unlocked: true, url: full?.url ?? null, orderId: order.id, orderNumber } });
  } catch (error) {
    logger.error('[POST /api/customer/prospect-report/:prospectId/unlock/confirm] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ success: false, error: 'internal_error' });
  }
});

export default router;
