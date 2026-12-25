import { Router } from 'express';
//import { prisma } from '../prisma';
import { authenticateToken } from '../../middleware/auth';
import { prisma } from '../../prisma';
import { PostPaymentFulfillment } from '../../services/PostPaymentFulfillment';
import { redeemOrderCoupon } from '../../services/PostPaymentCouponRedemption';
import { unifiedConfig } from '../../config/unifiedConfig';
import { logger } from '../../logger';
import { isSeedPreviewTenant, SEED_PREVIEW_SANDBOX_RESPONSE } from '../../lib/seed-preview';

const router = Router();

// Create PayPal order
router.post('/create-order', async (req, res) => {
  try {
    const { orderId, paymentId, amount, customerInfo, shippingAddress, cartItems } = req.body;

    // Validate required fields (shippingAddress is optional for pickup orders)
    if (!orderId || !paymentId || !amount || !customerInfo || !cartItems) {
      return res.status(400).json({
        error: 'Missing required fields',
        message: 'orderId, paymentId, amount, customerInfo, and cartItems are required'
      });
    }

    // Get PayPal credentials from database (you'll need to add these to your payment gateway config)
    // For now, using environment variables as fallback
    const paypalClientId = unifiedConfig.paypalClientId;
    const paypalClientSecret = unifiedConfig.paypalClientSecret;

    if (!paypalClientId || !paypalClientSecret) {
      return res.status(500).json({
        error: 'PayPal configuration missing',
        message: 'PayPal credentials not configured'
      });
    }

    // Get PayPal access token
    const auth = Buffer.from(`${paypalClientId}:${paypalClientSecret}`).toString('base64');
    const tokenResponse = await fetch('https://api-m.sandbox.paypal.com/v1/oauth2/token', {
      method: 'POST',
      headers: {
        'Authorization': `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
    });

    if (!tokenResponse.ok) {
      throw new Error('Failed to get PayPal access token');
    }

    const tokenData = await tokenResponse.json() as { access_token: string };
    const { access_token } = tokenData;

    // Calculate totals from cart items
    const itemTotal = cartItems.reduce((sum: number, item: any) => sum + (item.unitPrice * item.quantity), 0);
    
    // §2.7a — a reserve_pickup order never reaches PayPal. The "charge" is
    // the shopper's reservation confirm. Kept outside the shipping-fee try:
    // a swallowed failure must not fall through to a real charge.
    {
      const reservationOrder = await prisma.orders.findUnique({
        where: { id: orderId },
        select: { id: true, checkout_mode: true, order_status: true },
      });
      if (reservationOrder) {
        const { confirmReservationOrder } = await import('../../lib/reservation-confirm');
        const reservationResult = await confirmReservationOrder(reservationOrder);
        if (reservationResult) return res.json(reservationResult);
      }
    }

    // Retrieve the order's actual shipping_cents from database to enforce correct payment breakdowns
    let shippingCents = 0;
    let orderTenantId: string | null = null;
    try {
      const orderRecord = await prisma.orders.findUnique({
        where: { id: orderId },
        select: { shipping_cents: true, tenant_id: true },
      });
      if (orderRecord) {
        shippingCents = orderRecord.shipping_cents || 0;
        orderTenantId = orderRecord.tenant_id;
      }
    } catch (orderErr) {
      console.warn('[PayPal Checkout] Failed to fetch order record for shipping fee:', orderErr);
    }

    // Seed-preview storefronts: sandbox — no PayPal order is created (spec §5b).
    if (await isSeedPreviewTenant(orderTenantId)) {
      return res.status(200).json(SEED_PREVIEW_SANDBOX_RESPONSE);
    }

    const totalAmount = itemTotal + shippingCents;

    // Build purchase unit with optional shipping
    const purchaseUnit: any = {
      reference_id: orderId,
      amount: {
        currency_code: 'USD',
        value: (totalAmount / 100).toFixed(2), // Convert from cents to dollars
        breakdown: {
          item_total: {
            currency_code: 'USD',
            value: (itemTotal / 100).toFixed(2),
          },
          shipping: {
            currency_code: 'USD',
            value: (shippingCents / 100).toFixed(2),
          },
        },
      },
      description: `Order ${orderId}`,
      items: cartItems.map((item: any) => ({
        name: item.name,
        quantity: item.quantity.toString(),
        unit_amount: {
          currency_code: 'USD',
          value: (item.unitPrice / 100).toFixed(2),
        },
      })),
    };

    // Only add shipping address if provided (not needed for pickup orders)
    if (shippingAddress) {
      purchaseUnit.shipping = {
        address: {
          address_line_1: shippingAddress.addressLine1,
          address_line_2: shippingAddress.addressLine2 || '',
          admin_area_2: shippingAddress.city,
          admin_area_1: shippingAddress.state,
          postal_code: shippingAddress.postalCode,
          country_code: shippingAddress.country,
        },
      };
    }

    // Create PayPal order
    const orderResponse = await fetch('https://api-m.sandbox.paypal.com/v2/checkout/orders', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${access_token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        intent: 'CAPTURE',
        purchase_units: [purchaseUnit],
        // Remove payer info to let user enter any email in PayPal popup
        // This prevents "associated with merchant" errors
      }),
    });

    if (!orderResponse.ok) {
      const errorData = await orderResponse.text();
      logger.error('PayPal order creation failed:', undefined, { error: { name: (errorData as any)?.name || 'Error', message: (errorData as any)?.message || String(errorData), stack: (errorData as any)?.stack } });
      throw new Error('Failed to create PayPal order');
    }

    const paypalOrder = await orderResponse.json() as { id: string };

    // Update payment record with PayPal order ID
    await prisma.payments.update({
      where: { id: paymentId },
      data: {
        gateway_transaction_id: paypalOrder.id,
        payment_method: 'paypal',
        payment_status: 'pending',
      },
    });

    res.json({
      success: true,
      orderId: paypalOrder.id,
    });
  } catch (error) {
    logger.error('PayPal create order error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({
      error: 'Failed to create PayPal order',
      message: 'An error occurred while setting up your payment. Please try again.',
    });
  }
});

// Capture PayPal order
router.post('/capture-order', async (req, res) => {
  try {
    const { orderId, paymentId } = req.body;

    if (!orderId || !paymentId) {
      return res.status(400).json({
        error: 'Missing required fields',
        message: 'orderId and paymentId are required'
      });
    }

    // Get PayPal configuration
    const paypalClientId = unifiedConfig.paypalClientId;
    const paypalClientSecret = unifiedConfig.paypalClientSecret;

    if (!paypalClientId || !paypalClientSecret) {
      return res.status(500).json({
        success: false,
        error: 'paypal_credentials_missing',
        message: 'PayPal credentials are not configured',
      });
    }

    // Get PayPal access token
    const auth = Buffer.from(`${paypalClientId}:${paypalClientSecret}`).toString('base64');
    const tokenResponse = await fetch('https://api-m.sandbox.paypal.com/v1/oauth2/token', {
      method: 'POST',
      headers: {
        'Authorization': `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
    });

    if (!tokenResponse.ok) {
      throw new Error('Failed to get PayPal access token');
    }

    const tokenData = await tokenResponse.json() as { access_token: string };
    const { access_token } = tokenData;

    // Capture PayPal order
    const captureResponse = await fetch(`https://api-m.sandbox.paypal.com/v2/checkout/orders/${orderId}/capture`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${access_token}`,
        'Content-Type': 'application/json',
      },
    });

    if (!captureResponse.ok) {
      const errorData = await captureResponse.text();
      logger.error('PayPal capture failed:', undefined, { error: { name: (errorData as any)?.name || 'Error', message: (errorData as any)?.message || String(errorData), stack: (errorData as any)?.stack } });
      throw new Error('Failed to capture PayPal payment');
    }

    const captureData = await captureResponse.json() as { 
      id: string; 
      payer: { payer_id: string } 
    };

    // Update payment and order status
    await prisma.payments.update({
      where: { id: paymentId },
      data: {
        payment_status: 'paid',
        captured_at: new Date(),
        updated_at: new Date(),
        gateway_response: captureData,
      },
    });

    // Update order status and reduce inventory
    const payment = await prisma.payments.findUnique({
      where: { id: paymentId },
      include: { orders: true },
    });

    // Decrement stock and fulfill digital products via shared coordinator
    if (payment && payment.orders) {
      await PostPaymentFulfillment.run(payment.orders.id);
    }

    // Record platform revenue transaction
    if (payment && payment.platform_fee_cents && payment.platform_fee_cents > 0) {
      try {
        const { stripeConnectService } = await import('../../services/payments/StripeConnectService');
        const isActive = await stripeConnectService.isRevenueCollectionActive();
        if (isActive && payment.orders) {
          await stripeConnectService.recordRevenueTransaction({
            tenantId: payment.orders.tenant_id,
            orderId: payment.orders.id,
            paymentId: payment.id,
            transactionType: 'transaction_fee',
            grossAmountCents: payment.amount_cents,
            platformFeeCents: payment.platform_fee_cents,
            gatewayFeeCents: payment.gateway_fee_cents || 0,
            netAmountCents: payment.net_amount_cents || (payment.amount_cents - payment.platform_fee_cents - (payment.gateway_fee_cents || 0)),
            stripeTransactionId: captureData.id,
          });
          console.log('[PayPal] Recorded revenue transaction:', payment.platform_fee_cents, 'cents');
        }
      } catch (revenueError) {
        logger.error('[PayPal] Failed to record revenue transaction:', undefined, { error: { name: (revenueError as any)?.name || 'Error', message: (revenueError as any)?.message || String(revenueError), stack: (revenueError as any)?.stack } });
        // Don't fail the capture if revenue recording fails
      }
    }

    if (payment?.orders) {
      await prisma.orders.update({
        where: { id: payment.orders.id },
        data: {
          order_status: 'paid',
          paid_at: new Date(),
          updated_at: new Date(),
        },
      });

      // Record coupon redemption after successful payment
      await redeemOrderCoupon(payment.orders.id);

      // Post-payment fulfillment already handled above via PostPaymentFulfillment
    }

    res.json({
      success: true,
      capture: captureData,
    });
  } catch (error) {
    logger.error('PayPal capture order error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({
      error: 'Failed to capture PayPal payment',
      message: 'An error occurred while processing your payment. Please try again.',
    });
  }
});

export default router;
