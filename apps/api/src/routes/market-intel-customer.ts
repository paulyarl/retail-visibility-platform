/**
 * Market Intel Customer Routes (Phase 2 + Phase 3)
 *
 * Authenticated customer routes for the seed page market-intel sidebar.
 *
 * Routes (mounted at /api/customer/place):
 *   GET  /:slug/market-intel/partial  — partial content for logged-in shoppers (§4.2)
 *   GET  /:slug/market-intel/full      — full content for paid/owner (§4.3)
 *   POST /:slug/market-intel/unlock    — checkout: create PI for single-report unlock (§6.2)
 *
 * Auth: `requireCustomerAuth` ONLY. Any logged-in customer qualifies for
 * /partial — do NOT apply `requirePlatformContext` (it 403s storefront-only
 * shoppers; /partial must work for any logged-in customer per spec §4.2).
 * /full and /unlock additionally require paid/owner access (checked inside).
 *
 * Spec: docs/LocalBiz/SEED_MARKET_INTEL_SIDEBAR_SPEC.md (§4.2, §4.3, §6.2, §8.3)
 */
import { Router, Request, Response } from 'express';
import { MarketIntelService } from '../services/MarketIntelService';
import { MarketIntelAccessService, AccessTier } from '../services/MarketIntelAccessService';
import { getSubscriptionBillingService } from '../services/subscription/SubscriptionBillingService';
import { MarketIntelReportPdfService } from '../services/marketing/MarketIntelReportPdfService';
import { logger } from '../logger';
import { requireCustomerAuth } from '../middleware/customer-auth';
import { PostPaymentFulfillment } from '../services/PostPaymentFulfillment';
import { generateOrderId, generateOrderNumber, generateOrderItemId, generatePaymentId, generateItemId } from '../lib/id-generator';
import { prisma } from '../prisma';

const router = Router();
const service = MarketIntelService.getInstance();
const accessService = MarketIntelAccessService.getInstance();

// Demo default price per spec §6.3 — $29 single-report, permanent, per business.
// Operator-overridable via platform_settings_list (unifiedConfig fallback).
const DEFAULT_UNLOCK_PRICE_CENTS = 2900;

// ── Auth middleware (requireCustomerAuth only — no requirePlatformContext) ─

/**
 * GET /api/customer/place/:slug/market-intel/partial
 * Returns partial content (top 2-3 items per card) for logged-in shoppers.
 */
router.get('/:slug/market-intel/partial', requireCustomerAuth, async (req: Request, res: Response) => {
  try {
    const { slug } = req.params;
    const customerId = (req as any).customerId as string;
    if (!slug) return res.status(400).json({ success: false, error: 'slug_required' });

    const partial = await service.getPartialContent(slug, customerId);

    res.json({ success: true, data: partial });
  } catch (error) {
    logger.error('[GET /api/customer/place/:slug/market-intel/partial] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ success: false, error: 'internal_error' });
  }
});

/**
 * GET /api/customer/place/:slug/market-intel/full
 * Returns full content for paid tenants or claimed owners.
 *
 * Access: a `market_intel_unlocks` row for (tenant, slug) OR claimed
 * ownership of this seed (§8.2). Returns 402 `unlock_required` when the
 * customer doesn't have access — the frontend shows the paywall.
 */
router.get('/:slug/market-intel/full', requireCustomerAuth, async (req: Request, res: Response) => {
  try {
    const { slug } = req.params;
    const customerId = (req as any).customerId as string;
    if (!slug) return res.status(400).json({ success: false, error: 'slug_required' });

    const canAccess = await accessService.canAccessFull(customerId, 'place', slug);
    if (!canAccess) {
      return res.status(402).json({
        success: false,
        error: 'unlock_required',
        message: 'Get the full report to view this content.',
      });
    }

    const full = await service.getFullContent(slug);

    res.json({ success: true, data: full });
  } catch (error) {
    logger.error('[GET /api/customer/place/:slug/market-intel/full] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ success: false, error: 'internal_error' });
  }
});

/**
 * GET /api/customer/place/:slug/market-intel/report.pdf
 * Downloads the PDF report for paid tenants or claimed owners.
 *
 * Access: same as /full — a `market_intel_unlocks` row OR claimed
 * ownership. Returns 402 JSON when the customer doesn't have access.
 *
 * Content-Type: application/pdf
 * Content-Disposition: inline; filename="market-intel-report-{slug}.pdf"
 */
router.get('/:slug/market-intel/report.pdf', requireCustomerAuth, async (req: Request, res: Response) => {
  try {
    const { slug } = req.params;
    const customerId = (req as any).customerId as string;
    if (!slug) return res.status(400).json({ success: false, error: 'slug_required' });

    const canAccess = await accessService.canAccessFull(customerId, 'place', slug);
    if (!canAccess) {
      return res.status(402).json({
        success: false,
        error: 'unlock_required',
        message: 'Get the full report to download the PDF.',
      });
    }

    const fullContent = await service.getFullContent(slug);
    const { pdfBuffer, filename } = await MarketIntelReportPdfService.generate({
      businessSlug: slug,
      fullContent,
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    res.send(pdfBuffer);
  } catch (error) {
    logger.error('[GET /api/customer/place/:slug/market-intel/report.pdf] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ success: false, error: 'internal_error' });
  }
});

/**
 * POST /api/customer/place/:slug/market-intel/unlock
 * Checkout: creates a Stripe PaymentIntent for a single-report unlock.
 *
 * Paywall flow (§6.2):
 *   1. Customer must be logged in (requireCustomerAuth).
 *   2. If the customer owns this seed → 200 `already_owner` (free access).
 *   3. Resolve the customer's tenant. If null → 402 `tenant_required`
 *      (paywall step 1: tenant registration).
 *   4. Create a one-time PaymentIntent via SubscriptionBillingService.
 *   5. Return clientSecret — the frontend confirms with Stripe Elements.
 *
 * The actual unlock record + marketing_revenue row are written by a
 * separate confirm endpoint (or inline on confirmation) — this endpoint
 * only creates the PI. Keeping creation and confirmation separate mirrors
 * the marketing-ops-public pay flow and handles SCA fallback.
 */
router.post('/:slug/market-intel/unlock', requireCustomerAuth, async (req: Request, res: Response) => {
  try {
    const { slug } = req.params;
    const customerId = (req as any).customerId as string;
    if (!slug) return res.status(400).json({ success: false, error: 'slug_required' });

    // Owner → free access, no purchase needed.
    const tier = await accessService.getAccessTier(customerId, 'place', slug);
    if (tier === AccessTier.Owner) {
      return res.json({
        success: true,
        data: { alreadyOwner: true, tier: AccessTier.Owner },
      });
    }

    // Already paid → no re-purchase needed.
    if (tier === AccessTier.Paid) {
      return res.json({
        success: true,
        data: { alreadyUnlocked: true, tier: AccessTier.Paid },
      });
    }

    // Resolve tenant for purchase. Null → paywall step 1.
    const tenantId = await accessService.resolveTenantForPurchase(customerId);
    if (!tenantId) {
      return res.status(402).json({
        success: false,
        error: 'tenant_required',
        message: 'A business (store) account is required to purchase a report.',
      });
    }
    // The order/payment lands on the admin-selected seller-of-record tenant
    // (migration 437) when configured; the unlock stays on the buyer's tenant.
    const orderTenantId = (await accessService.resolveReportSellerTenant()) ?? tenantId;

    const amountCents = DEFAULT_UNLOCK_PRICE_CENTS;
    const billingService = getSubscriptionBillingService();
    const piResult = await billingService.createOneTimePaymentIntent({
      amountCents,
      description: `Market Intel Report — ${slug}`,
      campaignId: `market-intel-${slug}`,
      metadata: {
        surface_type: 'place',
        surface_key: slug,
        tenant_id: orderTenantId,
        customer_id: customerId,
        unlock_type: 'single_report',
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
        amountCents,
        tenantId,
      },
    });
  } catch (error) {
    logger.error('[POST /api/customer/place/:slug/market-intel/unlock] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ success: false, error: 'internal_error' });
  }
});

/**
 * POST /api/customer/place/:slug/market-intel/unlock/confirm
 * Confirms a successful payment and records the unlock + revenue row.
 *
 * Called by the frontend after Stripe Elements confirmation succeeds.
 * Verifies the PI status with Stripe, then:
 *   1. recordUnlock (UPSERT on the unique key) — the buyer's entitlement.
 *   2. Orders + payments + PostPaymentFulfillment — the same billing rail
 *      a multi-cart purchase writes (receipt email with a "Download →"
 *      link back to the report page).
 */
router.post('/:slug/market-intel/unlock/confirm', requireCustomerAuth, async (req: Request, res: Response) => {
  try {
    const { slug } = req.params;
    const customerId = (req as any).customerId as string;
    const { paymentIntentId } = req.body ?? {};
    if (!slug || !paymentIntentId) {
      return res.status(400).json({ success: false, error: 'slug_and_paymentIntentId_required' });
    }

    // Verify the PI succeeded with Stripe.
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

    // Resolve tenant (must exist — checked in /unlock).
    const tenantId = await accessService.resolveTenantForPurchase(customerId);
    if (!tenantId) {
      return res.status(402).json({
        success: false,
        error: 'tenant_required',
        message: 'A business (store) account is required to purchase a report.',
      });
    }

    // 1. Record the unlock (UPSERT) — stays on the buyer's tenant; the
    //    access probe reads this key space.
    await accessService.recordUnlock({
      tenantId,
      customerId,
      surfaceType: 'place',
      surfaceKey: slug,
      unlockType: 'single_report',
      paymentIntentId,
    });

    // 2. Billing record — the tenant-orders pattern (same as multi-cart
    //    checkout). The report exists as a PRIVATE digital inventory item
    //    on the seller-of-record tenant (admin-configured, else the
    //    buyer's), and PostPaymentFulfillment's digital path mints an
    //    access grant whose "Download →" link redirects to the report.
    const orderTenantId = (await accessService.resolveReportSellerTenant()) ?? tenantId;
    const baseUrl =
      process.env.API_BASE_URL || process.env.WEB_URL || process.env.FRONTEND_URL || 'http://localhost:3000';
    const reportUrl = `${baseUrl}/place/${slug}`;

    const businessName =
      (await prisma.directory_listings_list.findFirst({
        where: { slug },
        select: { business_name: true },
      }))?.business_name ?? slug;

    const customer = await prisma.customers.findUnique({
      where: { id: customerId },
      select: { email: true, first_name: true, last_name: true },
    });

    const reportSku = `market-intel-report-${slug}`;
    const itemName = `Market Intel Report — ${businessName}`;
    let reportItem = await prisma.inventory_items.findFirst({
      where: { tenant_id: orderTenantId, sku: reportSku },
      select: { id: true },
    });
    if (reportItem) {
      await prisma.inventory_items.update({
        where: { id: reportItem.id },
        data: {
          digital_assets: [{ storage_method: 'external', external_url: reportUrl }] as any,
          updated_at: new Date(),
        },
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
          digital_assets: [{ storage_method: 'external', external_url: reportUrl }] as any,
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
        source: 'market_intel_unlock',
        metadata: { surface_type: 'place', surface_key: slug },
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
            description: 'Full market intel — all sections and recommendations',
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
    // redirects to the report page) and sends the standard receipt email.
    void PostPaymentFulfillment.run(order.id, { baseUrl }).catch((e) => {
      logger.error('[market-intel] fulfillment failed', undefined, { error: (e as Error).message, orderId: order.id });
    });

    res.json({
      success: true,
      data: {
        unlocked: true,
        tier: AccessTier.Paid,
        gatewayTransactionId,
        orderId: order.id,
        orderNumber,
      },
    });
  } catch (error) {
    logger.error('[POST /api/customer/place/:slug/market-intel/unlock/confirm] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ success: false, error: 'internal_error' });
  }
});

export default router;
