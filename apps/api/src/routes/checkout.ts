/**
 * Guest Checkout API Routes
 * For testing checkout flow without authentication
 * 
 * Tier 3 Commitment: Collects 10-15% deposit at checkout, remaining balance at pickup
 * Tier 4 Enterprise: Full payment or deposit option (shopper choice)
 */

import { Router, Request, Response } from 'express';
import { prisma } from '../prisma';
import { CustomerTokenService } from '../services/CustomerTokenService';

const customerTokenService = CustomerTokenService.getInstance();
import { generateOrderNumber, generateOrderItemId, generatePaymentId,generateOrderId } from '../lib/id-generator';
import { calculateLineItem, calculateOrderTotals } from '../utils/order-calculations';
import { customAlphabet } from 'nanoid';
import {
  calculateDeposit,
  CheckoutMode,
} from '../utils/deposit-calculator';
import { taxService } from '../services/TaxService';
import { CouponService } from '../services/CouponService';
import { trackCouponEvent } from '../services/CouponAnalyticsService';
import { socialPixelService } from '../services/SocialPixelService';
import { logger } from '../logger';
import {
  getTenantCommerceCapabilities,
  getCheckoutMode,
  canProcessDeposits,
  getDepositPercentageForOrder,
  validateCheckoutRequest,
} from '../utils/commerce-capabilities';
import { SEED_PREVIEW_TEMPLATE, SEED_PREVIEW_SANDBOX_RESPONSE } from '../lib/seed-preview';

const router = Router();

/**
 * Fetch current platform fee percentage from admin settings
 */
async function getPlatformFeePercentage(): Promise<number> {
  try {
    const { basePrisma } = await import('../prisma');
    const config = await basePrisma.platform_payment_config.findUnique({
      where: { id: 'platform_main' },
      select: { default_platform_fee_percent: true },
    });
    return config?.default_platform_fee_percent ?? 3.0;
  } catch (error) {
    console.warn('[Checkout] Failed to fetch platform fee, using default:', error);
    return 3.0;
  }
}

const RESERVATION_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * §2.7a — counter-readable reservation code (KLZ-7F3 style). Prefix from the
 * tenant's store name so staff can sort slips by store; suffix from the
 * unambiguous alphabet. Raw column (migration 437) — accessed via raw SQL.
 */
async function generateReservationCode(tenantId: string): Promise<string> {
  const rows = await prisma.$queryRaw<{ name: string | null }[]>`
    SELECT COALESCE(store_name, name) AS name FROM tenants WHERE id = ${tenantId} LIMIT 1
  `;
  const prefix = ((rows[0]?.name || 'VS').toUpperCase().replace(/[^A-Z]/g, '') || 'VS').slice(0, 3);
  for (let attempt = 0; attempt < 8; attempt++) {
    const bytes = require('crypto').randomBytes(3) as Buffer;
    const suffix = [...bytes].map((b) => RESERVATION_CODE_ALPHABET[b % 32]).join('');
    const code = `${prefix}-${suffix}`;
    const dup = await prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM orders WHERE reservation_code = ${code} LIMIT 1
    `;
    if (dup.length === 0) return code;
  }
  return `${prefix}-${Date.now().toString(36).toUpperCase().slice(-3)}`;
}

/** Tenant-set reservation TTL (migration 437 column on tenant_commerce_settings). */
async function reservationDeadline(tenantId: string): Promise<Date> {
  const rows = await prisma.$queryRaw<{ h: number | null }[]>`
    SELECT reservation_ttl_hours AS h FROM tenant_commerce_settings WHERE tenant_id = ${tenantId} LIMIT 1
  `;
  return new Date(Date.now() + (rows[0]?.h ?? 72) * 3600_000);
}

/**
 * POST /api/checkout/reserve-preview
 * Public cart check (§2.7a): would any line force the reserve_pickup
 * downgrade? Lets the checkout page swap card entry for a reservation CTA
 * before the shopper types a single digit.
 */
router.post('/reserve-preview', async (req: Request, res: Response) => {
  try {
    const { tenant_id, item_ids } = req.body as { tenant_id?: string; item_ids?: string[] };
    if (!tenant_id || !Array.isArray(item_ids) || item_ids.length === 0) {
      return res.status(400).json({ success: false, error: 'invalid_request' });
    }
    const { surfacePolicyService } = await import('../services/SurfacePolicyService');
    const flagged = await surfacePolicyService.flaggedItemIdsForChannel(tenant_id, 'payments');
    let reservePickup = flagged.size > 0 && item_ids.some((id) => flagged.has(id));
    // Cart lines can be variant ids — resolve to their inventory_item_id
    // before the flagged-set membership test.
    if (!reservePickup && flagged.size > 0) {
      const variants = await prisma.product_variants.findMany({
        where: { id: { in: item_ids } },
        select: { parent_item_id: true },
      });
      reservePickup = variants.some((v) => flagged.has(v.parent_item_id));
    }
    res.json({ success: true, reserve_pickup: reservePickup });
  } catch (error) {
    logger.error('[Checkout] reserve-preview error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'preview_failed' });
  }
});

/**
 * POST /api/checkout/orders
 * Create a new order without authentication (guest checkout)
 */
router.post('/orders', async (req: Request, res: Response) => {
  try {
    const {
      customer,
      items,
      shipping_address,
      billing_address,
      notes,
      source = 'web',
      fulfillment_method,
      pickup_tenant_id, // Multi-location: selected pickup location
      payment_method,
      customer_id, // Optional: for logged-in customers
      checkout_mode = 'full_payment', // Default to full payment
    } = req.body;
    // console.log('Creating order', req.body);

    // Check for logged-in customer from JWT token, cookie, or request body
    const authHeader = req.headers.authorization;
    let tokenCustomerId: string | null = null;
    if (authHeader?.startsWith('Bearer ')) {
      const token = authHeader.substring(7);
      const payload = customerTokenService.verifyAccessToken(token);
      if (payload) {
        tokenCustomerId = payload.customerId;
      }
    }
    const sessionCustomerId = req.cookies?.customer_session_id;
    const effectiveCustomerId = customer_id || tokenCustomerId || sessionCustomerId || null;

    // Validation
    if (!customer?.email) {
      return res.status(400).json({
        success: false,
        error: 'customer_email_required',
        message: 'Customer email is required',
      });
    }

    if (!items || items.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'items_required',
        message: 'At least one item is required',
      });
    }

    // Extract tenant_id from the first item (all items should be from same tenant)
    let tenant_id: string | null = null;
    
    // Try to get tenant_id from items using reliable SKU-based lookup
    // console.log('Extracting tenant_id from items', items);
    for (const item of items) {
      // console.log('Looking up tenant for item', item);
      if (item.id && item.sku) {
        // Extract parent item ID from variant ID (handle both vid- and variant- prefixes)
        let parentItemId;
        if (item.id.startsWith('vid-')) {
          parentItemId = item.id.substring(4).split('-')[0]; // Remove 'vid-' prefix, get first part
        } else if (item.id.startsWith('variant-')) {
          parentItemId = item.id.substring(8).split('-')[0]; // Remove 'variant-' prefix, get first part
        } else {
          parentItemId = item.id; // Assume it's the parent item ID directly
        }

        // UPDATE: because of an id bug, we're looking up variants by id, sku, tenant-id
        
        const variant = await prisma.product_variants.findFirst({
          where: {
            id: item.id,
            sku: item.sku,
            tenant_id: tenant_id ? { equals: tenant_id } : undefined,
            is_active: true,
          },
          select: { tenant_id: true },
        });
        
        if (variant?.tenant_id) {
          tenant_id = variant.tenant_id;
          break;
        }

        // Fallback: check inventory_items for non-variant items
        const inventoryItem = await prisma.inventory_items.findUnique({
          where: { id: item.id },
          select: { tenant_id: true },
        });
        if (inventoryItem?.tenant_id) {
          tenant_id = inventoryItem.tenant_id;
          break;
        }
      }
    }

    // Multi-location checkout: use pickup_tenant_id if provided
    // This allows orgs with multiple locations to specify pickup location
    if (pickup_tenant_id) {
      // Validate pickup location has all items in stock
      const { checkoutLocationService } = await import('../services/CheckoutLocationService');
      // console.log('Validating location for cart', pickup_tenant_id, items);
      const validation = await checkoutLocationService.validateLocationForCart(
        pickup_tenant_id,
        items.map((item: any) => ({
          inventoryItemId: item.id,
          productSlug: item.productSlug,
          sku: item.sku,
          variantId: item.variantId,
          productId: item.productId,
          productName: item.productName,
          quantity: item.quantity,
        }))
      );
      
      if (!validation.valid) {
        return res.status(400).json({
          success: false,
          error: 'pickup_location_unavailable',
          message: `Selected pickup location does not have all items: ${validation.missingItems.join(', ')}`,
          missingItems: validation.missingItems,
        });
      }
      
      // Use pickup location as the order tenant
      tenant_id = pickup_tenant_id;
    }

    // Route payment through hero location if this is an organization order
    let paymentTenantId = tenant_id;
    if (tenant_id && tenant_id !== 'demo-tenant') {
      const { HeroLocationService } = await import('../services/HeroLocationService');
      const heroLocationService = HeroLocationService.getInstance();
      paymentTenantId = await heroLocationService.routeOrderPayment(tenant_id);
    }

    // Fallback to demo-tenant if no tenant found (for testing)
    if (!tenant_id) {
      tenant_id = 'demo-tenant';
      
      // Create demo tenant if it doesn't exist (using upsert to avoid race conditions)
      await prisma.tenants.upsert({
        where: { id: tenant_id },
        update: {}, // No updates if it exists
        create: {
          id: tenant_id,
          name: 'Demo Store',
          slug: 'demo-store',
          subscription_tier: 'commitment', // Changed to commitment for testing
          subscription_status: 'active',
        },
      });
    }

    // Get tenant subscription tier to determine checkout mode
    const tenant = await prisma.tenants.findUnique({
      where: { id: tenant_id },
      select: { subscription_tier: true, demo_template: true },
    });

    // Seed-preview storefronts demonstrate checkout without taking payment —
    // short-circuit before any order or payment row is written (spec §5b).
    if (tenant?.demo_template === SEED_PREVIEW_TEMPLATE) {
      return res.status(200).json({
        ...SEED_PREVIEW_SANDBOX_RESPONSE,
        order: null,
        payment: { status: 'sandbox' },
      });
    }

    const tenantTier = tenant?.subscription_tier || 'starter';
    
    // Get comprehensive commerce capabilities
    const commerceCapabilities = await getTenantCommerceCapabilities(tenant_id, prisma);
    
    // Validate commerce is enabled
    if (!commerceCapabilities.commerce_enabled) {
      return res.status(403).json({
        success: false,
        error: 'checkout_not_available',
        message: 'This store does not have checkout enabled. Please contact the store directly.',
        tier: commerceCapabilities.tier,
      });
    }
    
    const checkoutCapabilities = getCheckoutMode(commerceCapabilities);

    // ── COUPON VALIDATION (Sprint 3) ────────────────────────────────
    let discountCents = 0;
    let couponResult: any = null;
    const couponService = CouponService.getInstance();

    if (req.body.coupon_code && typeof req.body.coupon_code === 'string') {
      const couponCode = req.body.coupon_code.trim();
      if (couponCode.length > 0) {
        try {
          const validation = await couponService.validateCoupon(
            tenant_id,
            couponCode,
            { subtotalCents: 0, items: [] } // Subtotal will be calculated after item validation
          );
          couponResult = validation;

          if (!validation.valid) {
            // Track fail event
            await trackCouponEvent({
              tenantId: tenant_id,
              couponId: validation.couponId ?? undefined,
              couponCode: validation.code,
              eventType: 'fail',
              surface: 'checkout',
            });

            // Return error for invalid coupon
            return res.status(400).json({
              success: false,
              error: `coupon_${validation.reason || 'invalid'}`,
              message: validation.message || 'Invalid coupon',
              reason: validation.reason,
            });
          }

          // Track validate event for valid coupon
          await trackCouponEvent({
            tenantId: tenant_id,
            couponId: validation.couponId ?? undefined,
            couponCode: validation.code,
            eventType: 'validate',
            surface: 'checkout',
          });
        } catch (err) {
          // Log but don't fail checkout for coupon errors
          logger.warn('[Checkout] Coupon validation error:', undefined, {
            tenantId: tenant_id,
            couponCode: req.body.coupon_code,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
    }

    // Validate items and check stock availability
    // Fetch item details from database - frontend only needs to send id and quantity
    const validatedItems: Array<{
      id: string;
      sku: string;
      name: string;
      quantity: number;
      unit_price_cents: number;
      list_price_cents?: number;
      description?: string;
      image_url?: string;
      variant_id?: string;
      inventory_item_id: string;
      total_price_cents: number;
      product_type: 'physical' | 'digital' | 'hybrid' | 'service';
      flyer_id?: string;
    }> = [];

    // Flyer attribution: verify each submitted flyer_id belongs to this tenant
    // once, then attach to the order line (spec §5 — order_items.metadata.flyer_id).
    const verifiedFlyerIds = new Set<string>();
    const checkedFlyerIds = new Set<string>();

    for (const item of items) {
      // Require id, quantity, and tenant info for reliable lookup
      // console.log(`[Post Order] Purchased item: ${JSON.stringify(item)}`);
      if (!item.id || !item.quantity || !item.sku) {
        return res.status(400).json({
          success: false,
          error: 'invalid_item',
          message: 'Each item must have id, quantity, and sku',
        });
      }

      let inventoryItem;
      let variant;
      let itemData: (typeof validatedItems)[number];

      // Extract parent item ID from variant ID (handle both vid- and variant- prefixes)
      let parentItemId;
      if (item.id.startsWith('vid-')) {
        parentItemId = item.id.substring(4).split('-')[0]; // Remove 'vid-' prefix, get first part
      } else if (item.id.startsWith('variant-')) {
        parentItemId = item.id.substring(8).split('-')[0]; // Remove 'variant-' prefix, get first part
      } else {
        parentItemId = item.id; // Assume it's the parent item ID directly
      }

      // UPDATE: Because of a id bug, were looking up variant by id, sku, tenant-id

      variant = await prisma.product_variants.findFirst({
        where: {
          tenant_id: tenant_id,
          id: item.id,
          sku: item.sku,
          is_active: true,
        },
        include: {
          inventory_items: true,
        },
      });

      // Fallback: cart lines that carry the parent id + explicit variantId
      if (!variant && typeof item.variantId === 'string' && item.variantId) {
        variant = await prisma.product_variants.findFirst({
          where: {
            tenant_id: tenant_id,
            id: item.variantId,
            sku: item.sku,
            is_active: true,
          },
          include: {
            inventory_items: true,
          },
        });
      }

      if (variant) {
        // Flyer promo-only dishes (attributes.no_price) are display items —
        // never orderable; a crafted add-to-cart must not order them at $0
        if ((variant.attributes as any)?.no_price === true) {
          return res.status(400).json({
            success: false,
            error: 'item_not_orderable',
            message: `${variant.variant_name} is a display-only special`,
          });
        }
        // Variant found - use variant data
        // Skip stock check for digital and service products
        const variantProductType = variant.inventory_items?.product_type || 'physical';
        if ((variantProductType === 'digital' || variantProductType === 'service') && variant.stock < item.quantity) {
          console.log(`[Checkout] Skipping stock check for ${variantProductType} item ${variant.sku}`);
        } else if (variant.stock < item.quantity) {
          return res.status(400).json({
            success: false,
            error: 'insufficient_stock',
            message: `Insufficient stock for ${variant.variant_name}. Available: ${variant.stock}, Requested: ${item.quantity}`,
            available_stock: variant.stock,
            requested_quantity: item.quantity,
            variant_info: {
              id: variant.id,
              sku: variant.sku,
              variant_name: variant.variant_name,
            },
          });
        }

        // Use variant data with parent item info
        const isOnSale = variant.sale_price_cents !== null && variant.sale_price_cents !== undefined;
        const unitPriceCents = isOnSale ? variant.sale_price_cents! : (variant.price_cents ?? 0);
        const listPriceCents = variant.price_cents ?? 0;

        itemData = {
          id: variant.id,
          sku: variant.sku,
          name: `${variant.inventory_items.name} - ${variant.variant_name}`,
          quantity: item.quantity,
          unit_price_cents: unitPriceCents,
          list_price_cents: listPriceCents,
          description: variant.inventory_items.description ?? undefined,
          image_url: variant.image_url ?? variant.inventory_items.image_url ?? undefined,
          variant_id: variant.id,
          inventory_item_id: variant.parent_item_id, // For order_items FK constraint
          total_price_cents: unitPriceCents * item.quantity,
          product_type: variantProductType as 'physical' | 'digital' | 'hybrid' | 'service',
        };
        validatedItems.push(itemData);
      } else {
        // No variant found - treat as regular inventory item
        inventoryItem = await prisma.inventory_items.findUnique({
          where: { id: item.id },
        });

        if (!inventoryItem) {
          // console.log(`Item with id ${item.id} not found in inventory`); 
          return res.status(400).json({
            success: false,
            error: 'item_not_found',
            message: `Item with id ${item.id} not found in inventory`,
          });
        }

        // Skip stock check for digital and service products
        const inventoryProductType = inventoryItem.product_type || 'physical';
        if ((inventoryProductType === 'digital' || inventoryProductType === 'service') && inventoryItem.stock < item.quantity) {
          console.log(`[Checkout] Skipping stock check for ${inventoryProductType} item ${inventoryItem.sku}`);
        } else if (inventoryItem.stock < item.quantity) {
          return res.status(400).json({
            success: false,
            error: 'insufficient_stock',
            message: `Insufficient stock for ${inventoryItem.name}. Available: ${inventoryItem.stock}, Requested: ${item.quantity}`,
            available_stock: inventoryItem.stock,
            requested_quantity: item.quantity,
          });
        }

        // Use database values for the order
        // If item is on sale (sale_price_cents is not null), use sale price; otherwise use regular price
        const isOnSale = inventoryItem.sale_price_cents !== null && inventoryItem.sale_price_cents !== undefined;
        const unitPriceCents = isOnSale ? inventoryItem.sale_price_cents! : (inventoryItem.price_cents ?? 0);
        const listPriceCents = inventoryItem.price_cents ?? 0; // Always store original price

        itemData = {
          id: inventoryItem.id,
          sku: inventoryItem.sku,
          name: inventoryItem.name,
          quantity: item.quantity,
          unit_price_cents: unitPriceCents,
          list_price_cents: listPriceCents,
          description: inventoryItem.description ?? undefined,
          image_url: inventoryItem.image_url ?? undefined,
          inventory_item_id: inventoryItem.id, // For order_items FK constraint
          total_price_cents: unitPriceCents * item.quantity,
          product_type: inventoryProductType as 'physical' | 'digital' | 'hybrid' | 'service',
        };
        validatedItems.push(itemData);
      }

      // Flyer attribution — accept flyer_id only if the flyer belongs to this tenant
      const flyerId = typeof item.flyer_id === 'string' ? item.flyer_id : (item.metadata as any)?.flyer_id;
      if (typeof flyerId === 'string' && flyerId.length > 0) {
        if (!checkedFlyerIds.has(flyerId)) {
          checkedFlyerIds.add(flyerId);
          const flyer = await prisma.tenant_flyers.findFirst({
            where: { id: flyerId, tenant_id },
            select: { id: true },
          });
          if (flyer) verifiedFlyerIds.add(flyerId);
        }
        if (verifiedFlyerIds.has(flyerId)) itemData.flyer_id = flyerId;
      }

    }

    // Validate fulfillment_method compatibility with product types
    const orderProductTypes = validatedItems.map(i => i.product_type);
    const isDigitalOnly = orderProductTypes.length > 0 && orderProductTypes.every(t => t === 'digital');
    const isServiceOnly = orderProductTypes.length > 0 && orderProductTypes.every(t => t === 'service');
    if (isDigitalOnly && fulfillment_method && ['pickup', 'delivery', 'shipping'].includes(fulfillment_method)) {
      return res.status(400).json({
        success: false,
        error: 'invalid_fulfillment_method',
        message: 'Digital-only orders do not require a physical fulfillment method',
      });
    }
    if (isServiceOnly && fulfillment_method === 'shipping') {
      return res.status(400).json({
        success: false,
        error: 'invalid_fulfillment_method',
        message: 'Service-only orders cannot use shipping fulfillment',
      });
    }

    // Check stock availability before creating order
    // console.log('[Checkout] Checking stock availability for validated items');
    try {
      const { getStockService } = await import('../services/StockService');
      const stockService = getStockService(prisma);
      
      // Create a temporary order to check stock (we'll delete it after checking)
      const tempOrderId = `temp-stock-check-${Date.now()}`;
      await prisma.orders.create({
        data: {
          id: tempOrderId,
          tenant_id,
          order_number: `TEMP-${Date.now()}`,
          order_status: 'draft',
          payment_status: 'pending',
          fulfillment_status: 'unfulfilled',
          subtotal_cents: 0,
          total_cents: 0,
          customer_email: customer.email,
          created_at: new Date(),
          updated_at: new Date(),
        },
      });

      // Create temporary order items for stock checking
      await prisma.order_items.createMany({
        data: validatedItems.map(item => ({
          id: `temp-item-${Date.now()}-${Math.random()}`,
          order_id: tempOrderId,
          inventory_item_id: item.inventory_item_id,
          variant_id: item.variant_id || null,
          sku: item.sku,
          name: item.name,
          quantity: item.quantity,
          unit_price_cents: item.unit_price_cents,
          subtotal_cents: item.unit_price_cents * item.quantity, // Calculate subtotal
          total_cents: item.total_price_cents,
          created_at: new Date(),
          updated_at: new Date(),
        })),
      });

      // Check stock availability
      const stockCheck = await stockService.checkStockAvailability(tempOrderId);
      
      // Clean up temporary order and items
      await prisma.order_items.deleteMany({ where: { order_id: tempOrderId } });
      await prisma.orders.delete({ where: { id: tempOrderId } });

      if (!stockCheck.sufficient) {
        // console.log('[Checkout] Stock check failed:', stockCheck.issues);
        return res.status(400).json({
          success: false,
          error: 'insufficient_stock',
          message: 'Some items are no longer available in the requested quantity',
          stockIssues: stockCheck.issues,
        });
      }

      // console.log('[Checkout] Stock availability confirmed');
    } catch (stockCheckError) {
      logger.error('[Checkout] Error checking stock availability:', undefined, { error: { name: (stockCheckError as any)?.name || 'Error', message: (stockCheckError as any)?.message || String(stockCheckError), stack: (stockCheckError as any)?.stack } });
      // Don't fail checkout if stock check fails, but log the error
      console.warn('[Checkout] Proceeding with order despite stock check failure');
    }

    // ── §2.7a surface-policy downgrade ──────────────────────────────────
    // A payments-channel policy does not remove the cart — it downgrades the
    // checkout MODE: any line flagged by an enforced payments policy turns
    // the whole order into a no-funds reservation (v1: whole-order downgrade,
    // no partial payment intents; per-line split is a deferred v2 refinement).
    // The processor never sees the goods.
    let reservePickup = false;
    try {
      const { surfacePolicyService } = await import('../services/SurfacePolicyService');
      const flagged = await surfacePolicyService.flaggedItemIdsForChannel(tenant_id!, 'payments');
      if (flagged.size > 0) {
        reservePickup = validatedItems.some((v) => flagged.has(v.inventory_item_id || v.id));
      }
    } catch (policyErr) {
      console.warn('[Checkout] surface-policy check failed (non-fatal):', policyErr);
    }
    const effectiveCheckoutMode = reservePickup
      ? 'reserve_pickup'
      : (checkout_mode || checkoutCapabilities.mode);
    const reservationCode = reservePickup ? await generateReservationCode(tenant_id!) : null;
    const reservationExpiry = reservePickup ? await reservationDeadline(tenant_id!) : null;

    // Generate order number
    const order_number = await generateOrderNumber(tenant_id);

    // Fetch fulfillment settings to check for delivery or shipping fees dynamically
    let shipping_cents = 0;
    try {
      const fulfillmentSettings = await prisma.tenant_fulfillment_settings.findUnique({
        where: { tenant_id },
      });
      if (fulfillmentSettings) {
        if (fulfillment_method === 'delivery' && fulfillmentSettings.delivery_enabled) {
          const deliveryFee = fulfillmentSettings.delivery_fee_cents ?? 0;
          const minFree = fulfillmentSettings.delivery_min_free_cents;
          const itemsSubtotal = validatedItems.reduce((sum, item) => sum + item.total_price_cents, 0);
          
          if (minFree === null || minFree === undefined || itemsSubtotal < minFree) {
            shipping_cents = deliveryFee;
          }
        } else if (fulfillment_method === 'shipping' && fulfillmentSettings.shipping_enabled) {
          const shippingFee = fulfillmentSettings.shipping_flat_rate_cents ?? 0;
          const minFree = fulfillmentSettings.shipping_min_free_cents;
          const itemsSubtotal = validatedItems.reduce((sum, item) => sum + item.total_price_cents, 0);

          if (minFree === null || minFree === undefined || itemsSubtotal < minFree) {
            shipping_cents = shippingFee;
          }
        }
      }
    } catch (fsError) {
      console.warn('[Checkout] Failed to fetch tenant fulfillment settings for fee calculation:', fsError);
    }

    // Calculate totals using validated items from database
    const line_items = validatedItems.map((item) => {
      const calculation = calculateLineItem(item.quantity, item.unit_price_cents);
      return {
        ...calculation,
        sku: item.sku,
        name: item.name,
        description: item.description,
        image_url: item.image_url,
        list_price_cents: item.list_price_cents,
      };
    });
    const totals = calculateOrderTotals(line_items, shipping_cents);

    // Recalculate coupon validation with actual subtotal (Sprint 3 fix)
    if (req.body.coupon_code && couponResult?.valid) {
      try {
        const recalc = await couponService.validateCoupon(
          tenant_id,
          (req.body.coupon_code as string).trim(),
          { subtotalCents: totals.subtotal_cents, items: validatedItems.map(i => ({ productId: i.id, categoryId: undefined, collectionId: undefined })) }
        );
        if (!recalc.valid) {
          await trackCouponEvent({
            tenantId: tenant_id,
            couponId: recalc.couponId ?? undefined,
            couponCode: recalc.code,
            eventType: 'fail',
            surface: 'checkout',
          });
          return res.status(400).json({
            success: false,
            error: `coupon_${recalc.reason || 'invalid'}`,
            message: recalc.message || 'Invalid coupon',
            reason: recalc.reason,
          });
        }
        couponResult = recalc;
        discountCents = recalc.discountCents;
      } catch (recalcErr) {
        logger.warn('[Checkout] Coupon recalculation error:', undefined, {
          tenantId: tenant_id,
          error: recalcErr instanceof Error ? recalcErr.message : String(recalcErr),
        });
      }
    }

    // ── APPLY COUPON DISCOUNT (Sprint 3) ───────────────────────────────
    if (couponResult?.valid && couponResult?.discountCents > 0) {
      discountCents = couponResult.discountCents;
      totals.subtotal_cents = Math.max(0, totals.subtotal_cents - discountCents);
      totals.total_cents = totals.subtotal_cents + totals.tax_cents + totals.shipping_cents;
      // Apply discount to line items proportionally
      const totalBeforeDiscount = line_items.reduce((sum, li) => sum + li.subtotal_cents, 0);
      line_items.forEach(li => {
        const proportion = totalBeforeDiscount > 0 ? li.subtotal_cents / totalBeforeDiscount : 0;
        li.discount_cents = Math.round(discountCents * proportion);
        li.subtotal_cents = Math.max(0, li.subtotal_cents - li.discount_cents);
        li.total_cents = li.subtotal_cents + (li.tax_cents || 0);
      });
      // Fix rounding drift: adjust last item
      const appliedDiscount = line_items.reduce((sum, li) => sum + (li.discount_cents || 0), 0);
      if (appliedDiscount !== discountCents && line_items.length > 0) {
        const lastItem = line_items[line_items.length - 1];
        lastItem.discount_cents += (discountCents - appliedDiscount);
        lastItem.subtotal_cents = Math.max(0, lastItem.subtotal_cents - (discountCents - appliedDiscount));
        lastItem.total_cents = lastItem.subtotal_cents + (lastItem.tax_cents || 0);
      }
    }

    // Calculate sales tax using TaxService (Stripe Tax or manual rate)
    let calculatedTaxCents = totals.tax_cents;
    try {
      const taxAddress = shipping_address ? {
        line1: shipping_address.addressLine1,
        line2: shipping_address.addressLine2,
        city: shipping_address.city,
        state: shipping_address.state,
        postalCode: shipping_address.postalCode,
        country: shipping_address.country || 'US',
      } : null;

      const taxResult = await taxService.calculateTax(
        tenant_id,
        totals.subtotal_cents,
        shipping_cents,
        taxAddress,
        line_items.map(li => ({ amountCents: li.subtotal_cents, reference: li.sku }))
      );

      calculatedTaxCents = taxResult.taxCents;

      // Update line items with tax if provider returned itemized tax
      if (taxResult.lineItems && taxResult.lineItems.length > 0) {
        taxResult.lineItems.forEach((taxLi, idx) => {
          if (line_items[idx]) {
            line_items[idx].tax_cents = taxLi.taxCents;
          }
        });
      } else if (calculatedTaxCents > 0 && line_items.length > 0) {
        // Distribute tax proportionally across line items
        const totalSubtotal = line_items.reduce((sum, li) => sum + li.subtotal_cents, 0);
        let allocatedTax = 0;
        line_items.forEach((li, idx) => {
          if (idx === line_items.length - 1) {
            // Last item gets remainder to avoid rounding drift
            li.tax_cents = calculatedTaxCents - allocatedTax;
          } else {
            const proportion = totalSubtotal > 0 ? li.subtotal_cents / totalSubtotal : 0;
            const itemTax = Math.round(calculatedTaxCents * proportion);
            li.tax_cents = itemTax;
            allocatedTax += itemTax;
          }
        });
      }

      // Recalculate totals with updated tax
      totals.tax_cents = calculatedTaxCents;
      totals.total_cents = totals.subtotal_cents - totals.discount_cents + calculatedTaxCents + totals.shipping_cents;
    } catch (taxError) {
      console.warn('[Checkout] Tax calculation failed, proceeding with zero tax:', taxError);
    }

    // Fetch dynamic platform fee and include in order total (only if non-zero)
    const platformFeePercentage = await getPlatformFeePercentage();
    const platformFeeCents = platformFeePercentage > 0
      ? Math.round(totals.subtotal_cents * (platformFeePercentage / 100))
      : 0;
    const orderTotalCents = totals.total_cents + platformFeeCents;

    // Calculate deposit based on commerce capabilities (using total including platform fee)
    let depositCalculation = null;
    let paymentAmount = orderTotalCents; // Default to full payment
    
    if (checkoutCapabilities.mode === 'deposit_only' || 
        (checkoutCapabilities.mode === 'flexible' && checkout_mode === 'deposit')) {
      const depositPercentage = getDepositPercentageForOrder(commerceCapabilities, orderTotalCents);
      depositCalculation = calculateDeposit(orderTotalCents, depositPercentage);
      paymentAmount = depositCalculation.depositCents;
      
      // console.log('[Checkout] Tier 3 deposit calculation:', {
      //   total: totals.total_cents,
      //   depositPercentage: depositCalculation.depositPercentage,
      //   depositCents: depositCalculation.depositCents,
      //   remainingBalance: depositCalculation.remainingBalanceCents,
      //   pickupDeadline: depositCalculation.pickupDeadline,
      // });
    }

    // ── RESUME EXISTING DRAFT ORDER ────────────────────────────────
    // If the customer already has a recent draft order for this tenant
    // with the same items, reuse it instead of creating another draft.
    const DRAFT_ORDER_WINDOW_HOURS = 24;
    const draftCutoff = new Date(Date.now() - DRAFT_ORDER_WINDOW_HOURS * 60 * 60 * 1000);

    const existingDrafts = await prisma.orders.findMany({
      where: {
        tenant_id,
        order_status: 'draft',
        created_at: { gte: draftCutoff },
        OR: [
          customer.email ? { customer_email: customer.email } : {},
          effectiveCustomerId ? { customer_id: effectiveCustomerId } : {},
        ],
      },
      include: { order_items: true, payments: true },
      orderBy: { created_at: 'desc' },
      take: 5,
    });

    // Helper: build a comparable signature from item list
    const itemSignature = (orderItems: any[]) =>
      orderItems
        .map((i) => `${i.sku}:${i.quantity}`)
        .sort()
        .join(',');

    const requestedSignature = itemSignature(
      validatedItems.map((item) => ({ sku: item.sku, quantity: item.quantity }))
    );

    const matchingDraft = existingDrafts.find((draft) => {
      const draftSignature = itemSignature(draft.order_items);
      return draftSignature === requestedSignature;
    });

    if (matchingDraft) {
      console.log(
        `[Checkout] Resuming existing draft order ${matchingDraft.id} for customer ${customer.email || effectiveCustomerId}`
      );

      // Update shipping / customer details in case they changed
      const updatedOrder = await prisma.orders.update({
        where: { id: matchingDraft.id },
        data: {
          customer_name:
            customer.name || `${customer.firstName || ''} ${customer.lastName || ''}`.trim() || null,
          customer_phone: customer.phone || null,
          shipping_address_line1: shipping_address?.addressLine1,
          shipping_address_line2: shipping_address?.addressLine2,
          shipping_city: shipping_address?.city,
          shipping_state: shipping_address?.state,
          shipping_postal_code: shipping_address?.postalCode,
          shipping_country: shipping_address?.country,
          billing_address_line1: billing_address?.addressLine1 || shipping_address?.addressLine1,
          billing_address_line2: billing_address?.addressLine2 || shipping_address?.addressLine2,
          billing_city: billing_address?.city || shipping_address?.city,
          billing_state: billing_address?.state || shipping_address?.state,
          billing_postal_code: billing_address?.postalCode || shipping_address?.postalCode,
          billing_country: billing_address?.country || shipping_address?.country,
          metadata: {
            ...(matchingDraft.metadata as object || {}),
            ...(fulfillment_method ? { fulfillment_method: reservePickup ? 'pickup' : fulfillment_method } : {}),
            ...(pickup_tenant_id ? { pickup_tenant_id, is_multi_location_order: true } : {}),
            ...(paymentTenantId !== tenant_id ? { payment_tenant_id: paymentTenantId, is_hero_payment: true } : {}),
            ...(platformFeeCents > 0 ? { platform_fee_cents: platformFeeCents, platform_fee_percentage: platformFeePercentage } : {}),
          },
          subtotal_cents: totals.subtotal_cents,
          tax_cents: totals.tax_cents,
          shipping_cents: totals.shipping_cents,
          total_cents: orderTotalCents,
          checkout_mode: effectiveCheckoutMode,
          deposit_percentage: depositCalculation?.depositPercentage || null,
          deposit_cents: depositCalculation?.depositCents || 0,
          remaining_balance_cents: depositCalculation?.remainingBalanceCents || 0,
          pickup_deadline: reservePickup ? reservationExpiry : (depositCalculation?.pickupDeadline || null),
          updated_at: new Date(),
        },
        include: { order_items: true },
      });
      // §2.7a — keep the prior code when the draft was already a reservation
      if (reservePickup) {
        const existing = await prisma.$queryRaw<{ c: string | null }[]>`
          SELECT reservation_code AS c FROM orders WHERE id = ${matchingDraft.id} LIMIT 1
        `;
        if (!existing[0]?.c) {
          await prisma.$executeRaw`
            UPDATE orders SET reservation_code = ${reservationCode} WHERE id = ${matchingDraft.id}
          `;
        }
      }

      // Re-calculate fees for the existing order
      const { PlatformFeeCalculator } = await import('../services/payments/PlatformFeeCalculator');
      const fees = await PlatformFeeCalculator.calculateFees(
        updatedOrder.tenant_id,
        paymentAmount,
        0
      );

      // Find or update the payment record
      let existingPayment = matchingDraft.payments?.[0];
      if (existingPayment) {
        existingPayment = await prisma.payments.update({
          where: { id: existingPayment.id },
          data: {
            gateway_type: payment_method || null,
            payment_method: payment_method || null,
            amount_cents: paymentAmount,
            platform_fee_cents: fees.platformFeeCents,
            platform_fee_percentage: fees.platformFeePercentage,
            gateway_fee_cents: fees.gatewayFeeCents,
            net_amount_cents: fees.netAmountCents,
            total_fees_cents: fees.totalFeesCents,
            fee_waived: fees.feeWaived,
            fee_waived_reason: fees.feeWaivedReason,
            payment_status: 'pending',
            is_deposit_payment: checkoutCapabilities.mode === 'deposit_only' || checkoutCapabilities.mode === 'flexible',
            deposit_percentage: depositCalculation?.depositPercentage || null,
            updated_at: new Date(),
          },
        });
      } else {
        existingPayment = await prisma.payments.create({
          data: {
            id: generatePaymentId(updatedOrder.tenant_id),
            tenant_id: updatedOrder.tenant_id,
            order_id: updatedOrder.id,
            gateway_type: payment_method || null,
            payment_method: payment_method || null,
            amount_cents: paymentAmount,
            platform_fee_cents: fees.platformFeeCents,
            platform_fee_percentage: fees.platformFeePercentage,
            gateway_fee_cents: fees.gatewayFeeCents,
            net_amount_cents: fees.netAmountCents,
            total_fees_cents: fees.totalFeesCents,
            fee_waived: fees.feeWaived,
            fee_waived_reason: fees.feeWaivedReason,
            payment_status: 'pending',
            is_deposit_payment: checkoutCapabilities.mode === 'deposit_only' || checkoutCapabilities.mode === 'flexible',
            deposit_percentage: depositCalculation?.depositPercentage || null,
            updated_at: new Date(),
          },
        });
      }

      return res.status(200).json({
        success: true,
        order: {
          id: updatedOrder.id,
          order_number: updatedOrder.order_number,
          subtotal_cents: updatedOrder.subtotal_cents,
          shipping_cents: updatedOrder.shipping_cents,
          tax_cents: updatedOrder.tax_cents,
          total_cents: updatedOrder.total_cents,
          created_at: updatedOrder.created_at,
          order_items: (updatedOrder as any).order_items,
          checkout_mode: updatedOrder.checkout_mode,
          deposit_cents: updatedOrder.deposit_cents,
          remaining_balance_cents: updatedOrder.remaining_balance_cents,
          pickup_deadline: updatedOrder.pickup_deadline,
        },
        payment: {
          id: existingPayment.id,
          status: existingPayment.payment_status,
          amount_cents: existingPayment.amount_cents,
          is_deposit_payment: existingPayment.is_deposit_payment,
        },
        reservation: reservePickup ? { code: reservationCode, expiresAt: reservationExpiry } : undefined,
        resumed: true,
      });
    }
    // ── END RESUME LOGIC ───────────────────────────────────────────

    // Generate order ID with customer correlation if available
    // Format: order-{tenantKey}-{customerKey}-{nanoid} for logged-in customers
    // Format: order-{tenantKey}-GUEST-{nanoid} for guest checkout
    const orderId = generateOrderId(tenant_id, effectiveCustomerId);

    // Create order
    const order = await prisma.orders.create({
      data: {
        id: orderId,
        order_number,
        tenant_id,
        customer_id: effectiveCustomerId, // Link to customer account if logged in
        customer_email: customer.email,
        customer_name: customer.name || `${customer.firstName || ''} ${customer.lastName || ''}`.trim() || null,
        customer_phone: customer.phone || null,
        shipping_address_line1: shipping_address?.addressLine1,
        shipping_address_line2: shipping_address?.addressLine2,
        shipping_city: shipping_address?.city,
        shipping_state: shipping_address?.state,
        shipping_postal_code: shipping_address?.postalCode,
        shipping_country: shipping_address?.country,
        billing_address_line1: billing_address?.addressLine1 || shipping_address?.addressLine1,
        billing_address_line2: billing_address?.addressLine2 || shipping_address?.addressLine2,
        billing_city: billing_address?.city || shipping_address?.city,
        billing_state: billing_address?.state || shipping_address?.state,
        billing_postal_code: billing_address?.postalCode || shipping_address?.postalCode,
        billing_country: billing_address?.country || shipping_address?.country,
        order_status: 'draft',
        source,
        notes,
        metadata: {
          ...(fulfillment_method ? { fulfillment_method: reservePickup ? 'pickup' : fulfillment_method } : {}),
          ...(pickup_tenant_id ? { pickup_tenant_id, is_multi_location_order: true } : {}),
          ...(paymentTenantId !== tenant_id ? { payment_tenant_id: paymentTenantId, is_hero_payment: true } : {}),
          ...(platformFeeCents > 0 ? { platform_fee_cents: platformFeeCents, platform_fee_percentage: platformFeePercentage } : {}),
          ...(couponResult?.valid ? {
            coupon_code: couponResult.code,
            coupon_id: couponResult.couponId,
            discount_cents: discountCents,
            coupon_discount_type: couponResult.discountType,
          } : {}),
        },
        updated_at: new Date(),
        // Order totals
        subtotal_cents: totals.subtotal_cents,
        discount_cents: discountCents,
        tax_cents: totals.tax_cents,
        shipping_cents: totals.shipping_cents,
        total_cents: orderTotalCents,
        // Tier 3 deposit fields (§2.7a: 'reserve_pickup' for payments-flagged carts)
        checkout_mode: effectiveCheckoutMode,
        deposit_percentage: depositCalculation?.depositPercentage || null,
        deposit_cents: depositCalculation?.depositCents || 0,
        remaining_balance_cents: depositCalculation?.remainingBalanceCents || 0,
        pickup_deadline: reservePickup ? reservationExpiry : (depositCalculation?.pickupDeadline || null),
        // Line items
        order_items: {
          create: line_items.map((item, index) => ({
            id: generateOrderItemId(orderId, tenant_id),
            sku: item.sku,
            name: item.name,
            description: item.description,
            image_url: item.image_url,
            quantity: item.quantity,
            unit_price_cents: item.unit_price_cents,
            list_price_cents: validatedItems[index]?.list_price_cents || null, // Capture original price if on sale
            subtotal_cents: item.subtotal_cents,
            tax_cents: item.tax_cents || 0,
            discount_cents: item.discount_cents || 0,
            total_cents: item.total_cents,
            variant_id: validatedItems[index]?.variant_id || null,
            inventory_item_id: validatedItems[index]?.inventory_item_id || validatedItems[index]?.id, // Link to inventory item (or parent for variants)
            product_type: validatedItems[index]?.product_type || 'physical',
            metadata: validatedItems[index]?.flyer_id ? { flyer_id: validatedItems[index].flyer_id } : {},
            updated_at: new Date(),
          })),
        },
      },
      include: {
        order_items: true,
      },
    });

    // §2.7a — reservation bookkeeping (raw columns): stamp the code and
    // claim stock at ORDER WRITE — a cart is intent, an order is a claim.
    if (reservePickup) {
      await prisma.$executeRaw`
        UPDATE orders SET reservation_code = ${reservationCode} WHERE id = ${order.id}
      `;
      for (const v of validatedItems) {
        const iid = v.inventory_item_id || v.id;
        if (!iid) continue;
        await prisma.$executeRaw`
          UPDATE inventory_items
          SET reserved_quantity = reserved_quantity + ${v.quantity}, updated_at = now()
          WHERE id = ${iid}
        `;
      }
    }

    // Calculate platform fees using tier-based pricing
    const { PlatformFeeCalculator } = await import('../services/payments/PlatformFeeCalculator');
    const fees = await PlatformFeeCalculator.calculateFees(
      order.tenant_id,
      paymentAmount,
      0 // Gateway fee will be updated later
    );

    // Create payment record for the order
    const payment = await prisma.payments.create({
      data: {
        id: generatePaymentId(order.tenant_id),
        tenant_id: order.tenant_id,
        order_id: order.id,
        gateway_type: reservePickup ? null : (payment_method || null),
        payment_method: reservePickup ? 'cash' : (payment_method || null),
        // For deposit orders, collect deposit amount; for full payment, collect total
        amount_cents: paymentAmount,
        platform_fee_cents: fees.platformFeeCents,
        platform_fee_percentage: fees.platformFeePercentage,
        gateway_fee_cents: fees.gatewayFeeCents,
        net_amount_cents: fees.netAmountCents,
        total_fees_cents: fees.totalFeesCents,
        fee_waived: fees.feeWaived,
        fee_waived_reason: fees.feeWaivedReason,
        payment_status: 'pending',
        updated_at: new Date(),
        // Tier 3 deposit payment fields
        is_deposit_payment: checkoutCapabilities.mode === 'deposit_only' || checkoutCapabilities.mode === 'flexible',
        deposit_percentage: depositCalculation?.depositPercentage || null,
      },
    });

    // ── COUPON REDEMPTION deferred to payment success (Sprint 3 fix) ──
    // Redemption is recorded when payment is confirmed in checkout/{stripe,paypal,square}.ts
    // This prevents redeeming a coupon for an order that never gets paid.

    // Send order placed notification (async, don't wait)
    const { getOrderNotificationService } = await import('../services/OrderNotificationService');
    getOrderNotificationService().notifyOrderPlaced({
      tenantId: order.tenant_id,
      orderId: order.id,
      orderNumber: order.order_number,
      customerEmail: customer.email,
      customerName: customer.name || `${customer.firstName || ''} ${customer.lastName || ''}`.trim() || undefined,
      amount: paymentAmount,
    }).catch(err => console.error('[Checkout] Failed to send order notification:', err));

    res.status(201).json({
      success: true,
      order: {
        id: order.id,
        order_number: order.order_number,
        subtotal_cents: order.subtotal_cents,
        shipping_cents: order.shipping_cents,
        tax_cents: order.tax_cents,
        total_cents: order.total_cents,
        created_at: order.created_at,
        order_items: (order as any).order_items,
        // Include deposit info for frontend
        checkout_mode: order.checkout_mode,
        deposit_cents: order.deposit_cents,
        remaining_balance_cents: order.remaining_balance_cents,
        pickup_deadline: order.pickup_deadline,
      },
      reservation: reservePickup ? { code: reservationCode, expiresAt: reservationExpiry } : undefined,
      payment: {
        id: payment.id,
        status: payment.payment_status,
        amount_cents: payment.amount_cents,
        is_deposit_payment: payment.is_deposit_payment,
      },
    });

    // Fire server-side conversion events (async, non-blocking)
    const orderTotal = Number(order.total_cents) / 100;
    const orderCurrency = 'USD';
    const customerEmail = (order as any).customer_email || undefined;
    const userAgent = req.headers['user-agent'] || undefined;
    const pageUrl = `${req.protocol}://${req.get('host')}${req.originalUrl}`;

    // Mark abandoned carts as converted (async, non-blocking)
    if (customerEmail && tenant_id) {
      import('../services/AbandonedCartService')
        .then(({ abandonedCartService }) => {
          abandonedCartService.markCartConvertedByEmail(customerEmail, tenant_id, order.id);
        })
        .catch(() => {});
    }

    socialPixelService.sendMetaConversionEvent(tenant_id, {
      eventName: 'Purchase',
      eventId: order.id,
      value: orderTotal,
      currency: orderCurrency,
      email: customerEmail,
      userAgent,
      url: pageUrl,
    }).catch(() => {});

    socialPixelService.sendTikTokConversionEvent(tenant_id, {
      eventName: 'CompletePayment',
      eventId: order.id,
      value: orderTotal,
      currency: orderCurrency,
      email: customerEmail,
      userAgent,
      url: pageUrl,
    }).catch(() => {});
  } catch (error) {
    logger.error('Checkout order creation error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({
      success: false,
      error: 'order_creation_failed',
      message: 'Failed to create order',
    });
  }
});

/**
 * GET /api/checkout/orders/:id
 * Get order details without authentication
 */
router.get('/orders/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const order = await prisma.orders.findUnique({
      where: { id },
      include: {
        order_items: true,
        payments: true,
      },
    });

    if (!order) {
      return res.status(404).json({
        success: false,
        error: 'order_not_found',
        message: 'Order not found',
      });
    }

    res.json({
      success: true,
      order,
    });
  } catch (error) {
    logger.error('Checkout order retrieval error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({
      success: false,
      error: 'order_retrieval_failed',
      message: 'Failed to retrieve order',
    });
  }
});

export default router;
