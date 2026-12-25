import { Router } from 'express';
import { prisma } from '../../prisma';
import { PostPaymentFulfillment } from '../../services/PostPaymentFulfillment';
import { redeemOrderCoupon } from '../../services/PostPaymentCouponRedemption';
import { randomUUID } from 'crypto';
import { unifiedConfig } from '../../config/unifiedConfig';
import { logger } from '../../logger';
import { isSeedPreviewTenant, SEED_PREVIEW_SANDBOX_RESPONSE } from '../../lib/seed-preview';

const router = Router();

// Note: Square SDK integration removed - using direct API calls instead
// The Square SDK has complex typing issues in this environment
// Process Square payment
const processSquarePayment = async (sourceId: string, amount: number, orderId: string, customerInfo: any) => {
  const accessToken = unifiedConfig.squareAccessToken;
  const locationId = unifiedConfig.squareLocationId;
  const environment = unifiedConfig.squareEnvironment === 'production' ? 'production' : 'sandbox';
  const baseUrl = environment === 'production' 
    ? 'https://connect.squareup.com' 
    : 'https://connect.squareupsandbox.com';

  if (!accessToken || !locationId) {
    // Sandbox test mode - return mock payment
    logger.info('[Square] Missing Square credentials — returning sandbox mock payment', undefined, { environment });
    return {
      payment: {
        id: `sandbox_payment_${randomUUID()}`,
        status: 'COMPLETED',
        amountMoney: {
          amount: amount,
          currency: 'USD',
        },
        createdAt: new Date().toISOString(),
      }
    };
  }

  const response = await fetch(`${baseUrl}/v2/payments`, {
    method: 'POST',
    headers: {
      'Square-Version': '2024-01-18',
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      source_id: sourceId,
      idempotency_key: randomUUID(),
      amount_money: {
        amount: amount,
        currency: 'USD',
      },
      location_id: locationId,
      reference_id: orderId,
      note: `Order ${orderId} - ${customerInfo.firstName} ${customerInfo.lastName}`,
      buyer_email_address: customerInfo.email,
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Square payment failed: ${error}`);
  }

  return await response.json();
};

// Process Square payment
router.post('/process-payment', async (req, res) => {
  try {
    const { 
      orderId, 
      paymentId, 
      sourceId, 
      amount, 
      customerInfo, 
      shippingAddress, 
      cartItems 
    } = req.body;

    // Validate required fields
    if (!orderId || !paymentId || !sourceId || !amount) {
      return res.status(400).json({
        error: 'Missing required fields',
        message: 'orderId, paymentId, sourceId, and amount are required'
      });
    }

    // Seed-preview storefronts: sandbox — no Square payment is processed (spec §5b).
    const orderRecord = await prisma.orders.findUnique({
      where: { id: orderId },
      select: { id: true, tenant_id: true, checkout_mode: true, order_status: true },
    });

    // §2.7a — a reserve_pickup order never reaches Square. The "charge" is the
    // shopper's reservation confirm.
    if (orderRecord) {
      const { confirmReservationOrder } = await import('../../lib/reservation-confirm');
      const reservationResult = await confirmReservationOrder(orderRecord);
      if (reservationResult) return res.json(reservationResult);
    }

    if (await isSeedPreviewTenant(orderRecord?.tenant_id)) {
      return res.status(200).json(SEED_PREVIEW_SANDBOX_RESPONSE);
    }

    // Process payment with Square API
    const result = await processSquarePayment(sourceId, amount, orderId, customerInfo) as any;
    const payment = result.payment;

    if (!payment) {
      throw new Error('Square payment failed - no payment object returned');
    }

    // Update payment record in database
    await prisma.payments.update({
      where: { id: paymentId },
      data: {
        payment_status: 'paid',
        gateway_transaction_id: payment.id,
        gateway_response: JSON.stringify(payment),
        updated_at: new Date(),
      },
    });

    // Update order status
    await prisma.orders.update({
      where: { id: orderId },
      data: {
        order_status: 'paid',
        updated_at: new Date(),
      },
    });

    // Record coupon redemption after successful payment
    await redeemOrderCoupon(orderId);

    // Decrement stock and fulfill digital products via shared coordinator
    await PostPaymentFulfillment.run(orderId);

    logger.info('[Square] Payment processed successfully', undefined, { orderId, paymentId, squarePaymentId: payment.id });

    res.json({
      success: true,
      payment: {
        id: payment.id,
        status: payment.status,
        amount: payment.amountMoney?.amount?.toString(),
        orderId,
        cardDetails: payment.cardDetails ? {
          last4: payment.cardDetails.last4,
          cardBrand: payment.cardDetails.cardBrand,
          expMonth: payment.cardDetails.expMonth,
          expYear: payment.cardDetails.expYear,
        } : undefined,
      },
    });
  } catch (error) {
    logger.error('[Square] Payment processing error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    
    // Update payment record to failed
    if (req.body.paymentId) {
      try {
        await prisma.payments.update({
          where: { id: req.body.paymentId },
          data: {
            payment_status: 'failed',
            gateway_response: JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error' }),
            updated_at: new Date(),
          },
        });
      } catch (dbError) {
        logger.error('[Square] Failed to update payment status:', undefined, { error: { name: (dbError as any)?.name || 'Error', message: (dbError as any)?.message || String(dbError), stack: (dbError as any)?.stack } });
      }
    }

    res.status(500).json({
      error: 'Payment processing failed',
      message: error instanceof Error ? error.message : 'Unknown error occurred',
    });
  }
});

// Webhook handler for Square events
router.post('/webhook', async (req, res) => {
  try {
    const signature = req.headers['x-square-signature'] as string;
    const body = JSON.stringify(req.body);

    // Verify webhook signature
    const webhookSignatureKey = unifiedConfig.squareWebhookSignatureKey;
    if (webhookSignatureKey) {
      const crypto = require('crypto');
      const hmac = crypto.createHmac('sha256', webhookSignatureKey);
      hmac.update(body);
      const hash = hmac.digest('base64');

      if (hash !== signature) {
        logger.error('[Square] Invalid webhook signature', undefined);
        return res.status(401).json({ error: 'Invalid signature' });
      }
    }

    const event = req.body;
    logger.info('[Square] Webhook event received', undefined, { type: event.type });

    // Handle different event types
    switch (event.type) {
      case 'payment.created':
      case 'payment.updated':
        const paymentData = event.data?.object?.payment;
        if (paymentData) {
          // Update payment record
          const payment = await prisma.payments.findFirst({
            where: { gateway_transaction_id: paymentData.id },
          });

          if (payment) {
            const wasPaid = payment.payment_status === 'paid';
            const isNowPaid = paymentData.status === 'COMPLETED';
            
            await prisma.payments.update({
              where: { id: payment.id },
              data: {
                payment_status: isNowPaid ? 'paid' : 'pending',
                gateway_response: JSON.stringify(paymentData),
                updated_at: new Date(),
              },
            });

            // Decrement stock and fulfill digital products when payment status changes to paid
            if (!wasPaid && isNowPaid) {
              await PostPaymentFulfillment.run(payment.order_id);
              logger.info('[Square] Post-payment fulfillment completed', undefined, { orderId: payment.order_id });
            }
          }
        }
        break;

      case 'refund.created':
      case 'refund.updated':
        const refundData = event.data?.object?.refund;
        if (refundData) {
          // Handle refund events
          logger.info('[Square] Refund event received', undefined, { refundId: refundData.id, status: refundData.status });
        }
        break;

      default:
        logger.info('[Square] Unhandled webhook event type', undefined, { type: event.type });
    }

    res.json({ success: true });
  } catch (error) {
    logger.error('[Square] Webhook processing error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({
      error: 'Webhook processing failed',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

export default router;
