import { Router } from 'express';
import { prisma } from '../prisma';
import { authenticateToken, checkTenantAccess } from '../middleware/auth';
import { RefundService } from '../services/refunds/RefundService';
import { generateOrderItemHistoryId } from '../lib/id-generator';
import { generateTrackingUrl } from '../utils/tracking-url-generator';
import { logger } from '../logger';

const router = Router();

// Helper function to generate status change reason
function getStatusChangeReason(status: string, shippingProvider?: string, cancellationReason?: string): string {
  switch (status) {
    case 'processing':
      return 'Order marked as processing';
    case 'shipped':
      return shippingProvider 
        ? `Order shipped via ${shippingProvider}`
        : 'Order shipped';
    case 'fulfilled':
      return 'Order fulfilled and completed';
    case 'cancelled':
      return cancellationReason || 'Order cancelled';
    default:
      return 'Status updated';
  }
}

// GET /api/tenants/:tenantId/orders - Get all orders for a tenant
router.get('/tenants/:tenantId/orders', authenticateToken, checkTenantAccess, async (req, res) => {
  try {
    const { tenantId } = req.params;
    const { 
      status, 
      fulfillmentStatus, 
      fulfillmentMethod,
      search,
      page = '1',
      limit = '20',
      sortBy = 'created_at',
      sortOrder = 'desc',
      archived
    } = req.query;

    // Build where clause
    const where: any = {
      tenant_id: tenantId
    };

    // Build AND conditions array for complex filtering
    const andConditions: any[] = [];

    // Filter by archived status
    // Note: We can only filter FOR archived orders in the query
    // Filtering OUT archived orders needs to be done in post-processing
    // because Prisma's NOT with JSON path doesn't handle null properly
    if (archived === 'true') {
      // Only show archived orders
      andConditions.push({
        metadata: {
          path: ['archived'],
          equals: true
        }
      });
    }

    // Filter by fulfillment status
    if (fulfillmentStatus && typeof fulfillmentStatus === 'string') {
      where.fulfillment_status = fulfillmentStatus;
    }

    // Filter by fulfillment method (stored in metadata)
    if (fulfillmentMethod && typeof fulfillmentMethod === 'string') {
      andConditions.push({
        metadata: {
          path: ['fulfillment_method'],
          equals: fulfillmentMethod
        }
      });
    }

    // Search by order number or customer email
    if (search && typeof search === 'string') {
      andConditions.push({
        OR: [
          { order_number: { contains: search, mode: 'insensitive' } },
          { customer_email: { contains: search, mode: 'insensitive' } },
          { customer_name: { contains: search, mode: 'insensitive' } }
        ]
      });
    }

    // Apply AND conditions if any exist
    if (andConditions.length > 0) {
      where.AND = andConditions;
    }

    // Pagination
    const pageNum = parseInt(page as string, 10);
    const limitNum = parseInt(limit as string, 10);
    const skip = (pageNum - 1) * limitNum;

    // Sorting
    const orderBy: any = {};
    if (sortBy === 'created_at' || sortBy === 'paid_at' || sortBy === 'total_cents') {
      orderBy[sortBy] = sortOrder === 'asc' ? 'asc' : 'desc';
    } else {
      orderBy.created_at = 'desc';
    }

    // Debug logging
    console.log('[Orders API] Query params:', { tenantId, page, limit, archived, fulfillmentStatus });
    console.log('[Orders API] AND conditions count:', andConditions.length);
    console.log('[Orders API] Where clause:', JSON.stringify(where, null, 2));
    console.log('[Orders API] Pagination:', { pageNum, limitNum, skip });

    // Fetch orders with related data
    const [orders, totalCount] = await Promise.all([
      prisma.orders.findMany({
        where,
        include: {
          tenants: {
            select: {
              name: true,
              metadata: true,
            },
          },
          order_items: {
            include: {
              inventory_items: {
                select: {
                  name: true,
                  sku: true,
                  image_url: true,
                  product_type: true,
                },
              },
            },
          },
          payments: {
            select: {
              id: true,
              gateway_transaction_id: true,
              payment_method: true,
              amount_cents: true,
              payment_status: true,
            },
          },
          shipments: {
            select: {
              tracking_number: true,
              carrier: true,
              tracking_url: true,
            },
            orderBy: {
              created_at: 'desc',
            },
            take: 1,
          },
        },
        orderBy,
        skip,
        take: limitNum
      }),
      prisma.orders.count({ where })
    ]);

    console.log('[Orders API] Found orders:', orders.length, 'Total count:', totalCount);

    // Filter out archived orders in post-processing if not explicitly requesting them
    let filteredOrders = orders;
    let adjustedTotalCount = totalCount;
    
    if (archived !== 'true') {
      // Count archived orders in the result set
      const archivedCount = orders.filter(order => {
        const metadata = order.metadata as any || {};
        return metadata.archived === true;
      }).length;
      
      // Filter out archived orders
      filteredOrders = orders.filter(order => {
        const metadata = order.metadata as any || {};
        return metadata.archived !== true;
      });
      
      // Adjust total count (this is approximate since we don't know total archived across all pages)
      // For better accuracy, we should do a separate count query, but this works for now
      if (archivedCount > 0) {
        console.log('[Orders API] Filtered out', archivedCount, 'archived orders from current page');
      }
    }

    console.log('[Orders API] After filtering:', filteredOrders.length, 'orders');

    // Transform orders to response format
    const ordersResponse = filteredOrders.map(order => {
      const payment = order.payments[0];
      const metadata = order.metadata as any || {};
      
      return {
        orderId: order.id,
        orderNumber: order.order_number,
        orderStatus: order.order_status,
        fulfillmentStatus: order.fulfillment_status,
        fulfillmentMethod: metadata.fulfillment_method || null,
        customerName: order.customer_name,
        customerEmail: order.customer_email,
        customerPhone: order.customer_phone,
        shippingAddress: order.shipping_address_line1 ? {
          addressLine1: order.shipping_address_line1,
          addressLine2: order.shipping_address_line2,
          city: order.shipping_city,
          state: order.shipping_state,
          postalCode: order.shipping_postal_code,
          country: order.shipping_country,
        } : null,
        billingAddress: order.billing_address_line1 ? {
          addressLine1: order.billing_address_line1,
          addressLine2: order.billing_address_line2,
          city: order.billing_city,
          state: order.billing_state,
          postalCode: order.billing_postal_code,
          country: order.billing_country,
        } : null,
        subtotal: order.subtotal_cents,
        shipping: order.shipping_cents,
        tax: order.tax_cents,
        total: order.total_cents,
        itemCount: order.order_items.length,
        items: order.order_items.map(item => ({
          id: item.id,
          name: item.inventory_items?.name || item.name,
          sku: item.inventory_items?.sku || item.sku,
          quantity: item.quantity,
          unitPrice: item.unit_price_cents,
          total: item.total_cents,
          imageUrl: item.inventory_items?.image_url || null,
          productType: item.product_type || item.inventory_items?.product_type || 'physical',
          digitalDeliveryStatus: item.digital_delivery_status || undefined,
        })),
        payment: payment ? {
          id: payment.id,
          gatewayTransactionId: payment.gateway_transaction_id,
          method: payment.payment_method,
          amount: payment.amount_cents,
          status: payment.payment_status
        } : null,
        createdAt: order.created_at,
        paidAt: order.paid_at,
        notes: order.notes,
        trackingNumber: order.shipments?.[0]?.tracking_number || null,
        trackingUrl: order.shipments?.[0]?.tracking_url || null,
        carrier: order.shipments?.[0]?.carrier || null
      };
    });

    res.json({
      success: true,
      data: {
        orders: ordersResponse,
        pagination: {
          page: pageNum,
          limit: limitNum,
          total: totalCount,
          totalPages: Math.ceil(totalCount / limitNum)
        }
      }
    });
  } catch (error) {
    logger.error('Error fetching tenant orders:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({
      success: false,
      error: 'internal_error',
      message: 'Failed to fetch orders'
    });
  }
});

// GET /api/tenants/:tenantId/orders/:orderId - Get single order detail
router.get('/tenants/:tenantId/orders/:orderId', authenticateToken, checkTenantAccess, async (req, res) => {
  try {
    const { tenantId, orderId } = req.params;

    // Get order with all related data
    const order = await prisma.orders.findFirst({
      where: {
        id: orderId,
        tenant_id: tenantId
      },
      include: {
        order_items: {
          include: {
            inventory_items: {
              select: {
                name: true,
                sku: true,
                image_url: true,
                product_type: true
              }
            }
          }
        },
        payments: true,
        shipments: {
          select: {
            tracking_number: true,
            carrier: true,
            tracking_url: true
          },
          orderBy: {
            created_at: 'desc'
          },
          take: 1
        },
        refunds: {
          orderBy: {
            created_at: 'desc'
          }
        },
        order_status_history: {
          orderBy: {
            created_at: 'desc'
          }
        },
        tenants: {
          select: {
            name: true,
            metadata: true
          }
        }
      }
    });

    if (!order) {
      return res.status(404).json({
        success: false,
        error: 'not_found',
        message: 'Order not found'
      });
    }

    const payment = order.payments[0];
    const metadata = order.metadata as any || {};
    const tenantMetadata = order.tenants.metadata as any || {};

    const orderDetail = {
      orderId: order.id,
      orderNumber: order.order_number,
      orderStatus: order.order_status,
      fulfillmentStatus: order.fulfillment_status,
      fulfillmentMethod: metadata.fulfillment_method || null,
      tenantName: order.tenants.name,
      tenantLogo: tenantMetadata.logo_url || null,
      // Tenant contact info from metadata
      tenantAddress: tenantMetadata.address || null,
      tenantCity: tenantMetadata.city || null,
      tenantState: tenantMetadata.state || null,
      tenantPostalCode: tenantMetadata.postal_code || null,
      tenantCountry: tenantMetadata.country || null,
      tenantPhone: tenantMetadata.phone || null,
      tenantEmail: tenantMetadata.email || null,
      customerName: order.customer_name,
      customerEmail: order.customer_email,
      customerPhone: order.customer_phone,
      // Deposit order fields
      checkoutMode: order.checkout_mode || 'full_payment',
      depositCents: order.deposit_cents || 0,
      remainingBalanceCents: order.remaining_balance_cents || 0,
      pickupDeadline: order.pickup_deadline || null,
      depositForfeitedAt: order.deposit_forfeited_at || null,
      shippingAddress: order.shipping_address_line1 ? {
        addressLine1: order.shipping_address_line1,
        addressLine2: order.shipping_address_line2,
        city: order.shipping_city,
        state: order.shipping_state,
        postalCode: order.shipping_postal_code,
        country: order.shipping_country,
      } : null,
      billingAddress: order.billing_address_line1 ? {
        addressLine1: order.billing_address_line1,
        addressLine2: order.billing_address_line2,
        city: order.billing_city,
        state: order.billing_state,
        postalCode: order.billing_postal_code,
        country: order.billing_country,
      } : null,
      subtotal: order.subtotal_cents,
      shipping: order.shipping_cents,
      tax: order.tax_cents,
      discount: order.discount_cents,
      total: order.total_cents,
      items: order.order_items.map(item => ({
        id: item.id,
        name: item.inventory_items?.name || item.name,
        sku: item.inventory_items?.sku || item.sku,
        quantity: item.quantity,
        unitPrice: item.unit_price_cents,
        total: item.total_cents,
        imageUrl: item.inventory_items?.image_url || null,
        productType: item.product_type || item.inventory_items?.product_type || 'physical',
        digitalDeliveryStatus: item.digital_delivery_status || undefined,
      })),
      payment: payment ? {
        id: payment.id,
        gatewayTransactionId: payment.gateway_transaction_id,
        method: payment.payment_method,
        amount: payment.amount_cents,
        status: payment.payment_status
      } : null,
      createdAt: order.created_at,
      paidAt: order.paid_at,
      notes: order.notes,
      internalNotes: order.internal_notes,
      trackingNumber: order.shipments?.[0]?.tracking_number || null,
      trackingUrl: order.shipments?.[0]?.tracking_url || null,
      carrier: order.shipments?.[0]?.carrier || null,
      refunds: order.refunds?.map(refund => ({
        id: refund.id,
        amount: refund.amount_cents,
        status: refund.refund_status,
        reason: refund.refund_reason,
        gatewayRefundId: refund.gateway_refund_id,
        createdAt: refund.created_at,
        completedAt: refund.completed_at
      })) || [],
      statusHistory: order.order_status_history?.map(entry => ({
        id: entry.id,
        from_status: entry.from_status,
        to_status: entry.to_status,
        changed_by_name: entry.changed_by_name,
        reason: entry.reason,
        notes: entry.notes,
        created_at: entry.created_at
      })) || []
    };

    res.json({
      success: true,
      data: orderDetail
    });
  } catch (error) {
    logger.error('Error fetching order detail:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({
      success: false,
      error: 'internal_error',
      message: 'Failed to fetch order detail'
    });
  }
});

// PUT /api/tenants/:tenantId/orders/:orderId/fulfillment - Update fulfillment status
router.put('/tenants/:tenantId/orders/:orderId/fulfillment', authenticateToken, checkTenantAccess, async (req, res) => {
  try {
    const { tenantId, orderId } = req.params;
    const { fulfillmentStatus, trackingNumber, cancellationReason, shippingProvider } = req.body;

    // Validate fulfillment status
    const validStatuses = ['pending', 'processing', 'shipped', 'fulfilled', 'cancelled'];
    if (fulfillmentStatus && !validStatuses.includes(fulfillmentStatus)) {
      return res.status(400).json({
        success: false,
        error: 'invalid_status',
        message: 'Invalid fulfillment status'
      });
    }

    // Check if order exists and belongs to tenant
    const existingOrder = await prisma.orders.findFirst({
      where: {
        id: orderId,
        tenant_id: tenantId
      },
      include: {
        payments: {
          where: { is_deposit_payment: true },
          select: {
            id: true,
            amount_cents: true,
            platform_fee_cents: true,
            payment_status: true,
          },
        },
      },
    });

    if (!existingOrder) {
      return res.status(404).json({
        success: false,
        error: 'not_found',
        message: 'Order not found'
      });
    }

    // Update order fulfillment status
    const updateData: any = {};
    if (fulfillmentStatus) {
      updateData.fulfillment_status = fulfillmentStatus;

      if (fulfillmentStatus === 'fulfilled') {
        updateData.fulfilled_at = new Date();
        if (shippingProvider) {
          updateData.shipping_provider = shippingProvider;
        }

        // Record platform revenue for deposit fulfillment
        const depositPayment = existingOrder?.payments?.[0];
        if (depositPayment && depositPayment.platform_fee_cents && depositPayment.platform_fee_cents > 0) {
          try {
            const { stripeConnectService } = await import('../services/payments/StripeConnectService');
            const isActive = await stripeConnectService.isRevenueCollectionActive();
            if (isActive) {
              await stripeConnectService.recordRevenueTransaction({
                tenantId: tenantId,
                orderId: orderId,
                paymentId: depositPayment.id,
                transactionType: 'transaction_fee',
                grossAmountCents: depositPayment.amount_cents,
                platformFeeCents: depositPayment.platform_fee_cents,
                gatewayFeeCents: 0,
                netAmountCents: depositPayment.amount_cents - depositPayment.platform_fee_cents,
              });
              console.log('[Tenant Orders] Recorded deposit revenue:', depositPayment.platform_fee_cents, 'cents');
            }
          } catch (revenueError) {
            logger.error('[Tenant Orders] Failed to record deposit revenue:', undefined, { error: { name: (revenueError as any)?.name || 'Error', message: (revenueError as any)?.message || String(revenueError), stack: (revenueError as any)?.stack } });
          }
        }
      } else if (fulfillmentStatus === 'cancelled') {
        updateData.cancelled_at = new Date();
        const timestamp = new Date().toISOString();
        const reason = cancellationReason || 'No reason provided';
        const cancellationNote = `[${timestamp}] STORE CANCELLATION: ${reason}`;
        const existingNotes = existingOrder.internal_notes || '';
        updateData.internal_notes = existingNotes
          ? `${existingNotes}\n\n${cancellationNote}`
          : cancellationNote;

        const { getOrderNotificationService } = await import('../services/OrderNotificationService');
        getOrderNotificationService().notifyOrderCancelled({
          tenantId: tenantId,
          orderId: orderId,
          customerEmail: existingOrder.customer_email,
          customerName: existingOrder.customer_name || undefined,
          amount: existingOrder.total_cents,
          reason: reason,
          cancelledBy: 'merchant',
        }).catch(err => console.error('[Tenant Orders] Failed to send cancellation notification:', err));

        if (existingOrder.payment_status === 'paid') {
          console.log('[Tenant Orders] Order is paid, initiating refund for order:', orderId);
          const payment = await prisma.payments.findFirst({
            where: { order_id: orderId },
            orderBy: { created_at: 'desc' },
          });
          if (payment) {
            RefundService.processRefund({
              orderId: orderId,
              paymentId: payment.id,
              tenantId: tenantId,
              reason: reason,
              initiatedBy: (req as any).user?.userId || 'tenant',
            }).then(refundResult => {
              if (refundResult.success) {
                console.log('[Tenant Orders] Refund processed successfully:', refundResult.refundId);
              } else {
                logger.error('[Tenant Orders] Refund failed:', undefined, { error: { name: 'Error', message: refundResult.error } });
              }
            }).catch(error => {
              logger.error('[Tenant Orders] Refund processing error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
            });
          } else {
            console.warn('[Tenant Orders] No payment record found for paid order:', orderId);
          }
        }
      }
    } else if (trackingNumber && existingOrder.fulfillment_status === 'unfulfilled') {
      // Auto-set to processing when tracking is added but order is still unfulfilled
      updateData.fulfillment_status = 'processing';
    }

    const updatedOrder = await prisma.orders.update({
      where: { id: orderId },
      data: {
        ...updateData,
        updated_at: new Date(),
      },
    });

    // Create status history entry if fulfillment status changed
    if (fulfillmentStatus && fulfillmentStatus !== existingOrder.fulfillment_status) {
      const user = (req as any).user;
      await prisma.order_status_history.create({
        data: {
          id: generateOrderItemHistoryId(updatedOrder.id, tenantId),
          order_id: updatedOrder.id,
          from_status: existingOrder.fulfillment_status as any,
          to_status: fulfillmentStatus as any,
          changed_by_user_id: user?.userId || null,
          changed_by_name: user?.name || user?.email || 'Tenant User',
          reason: getStatusChangeReason(fulfillmentStatus, shippingProvider, cancellationReason),
          notes: trackingNumber ? `Tracking: ${trackingNumber}` : null,
          metadata: {
            fulfillmentMethod: (existingOrder.metadata as any)?.fulfillment_method || null,
            shippingProvider: shippingProvider || null,
            trackingNumber: trackingNumber || null,
          },
          created_at: new Date(),
        },
      });
    }

    // B7.3: Check hybrid fulfillment completion after physical fulfillment update
    if (fulfillmentStatus === 'fulfilled') {
      try {
        const { hybridFulfillmentCoordinator } = await import('../services/HybridFulfillmentCoordinator');
        await hybridFulfillmentCoordinator.checkHybridFulfillmentComplete(orderId);
      } catch (hybridError) {
        logger.error('[Tenant Orders] Hybrid fulfillment check failed:', undefined, { error: { name: (hybridError as any)?.name || 'Error', message: (hybridError as any)?.message || String(hybridError), stack: (hybridError as any)?.stack } });
      }
    }

    // Restore stock for cancelled orders
    if (fulfillmentStatus === 'cancelled') {
      try {
        const { getStockService } = await import('../services/StockService');
        const stockService = getStockService(prisma);
        await stockService.restoreStockForOrder(orderId);
        console.log(`[Tenant Orders] Stock restored for cancelled order: ${orderId}`);
      } catch (stockError) {
        logger.error(`[Tenant Orders] Failed to restore stock for cancelled order ${orderId}:`, undefined, { error: { name: (stockError as any)?.name || 'Error', message: (stockError as any)?.message || String(stockError), stack: (stockError as any)?.stack } });
        // Don't fail the cancellation if stock restoration fails
      }

      // Revoke digital access grants for cancelled orders
      try {
        const revokedCount = await prisma.digital_access_grants.updateMany({
          where: {
            order_id: orderId,
            status: 'active',
          },
          data: {
            status: 'revoked',
            revoked_at: new Date(),
            revoked_reason: 'Order cancelled by merchant',
            updated_at: new Date(),
          },
        });
        if (revokedCount.count > 0) {
          console.log(`[Tenant Orders] Revoked ${revokedCount.count} digital access grants for cancelled order: ${orderId}`);
        }
      } catch (digitalError) {
        logger.error(`[Tenant Orders] Failed to revoke digital access for cancelled order ${orderId}:`, undefined, { error: { name: (digitalError as any)?.name || 'Error', message: (digitalError as any)?.message || String(digitalError), stack: (digitalError as any)?.stack } });
      }
    }

    // Handle tracking number update (stored in shipments table)
    let shipmentTrackingNumber = null;
    if (trackingNumber !== undefined) {
      // Find or create shipment record
      const existingShipment = await prisma.shipments.findFirst({
        where: {
          order_id: orderId,
          tenant_id: tenantId
        },
        orderBy: {
          created_at: 'desc'
        }
      });

      // Resolve carrier and generate tracking URL (gated by order_tracking capability)
      const carrier = shippingProvider || existingShipment?.carrier || null;
      let trackingUrl: string | null = null;
      try {
        const { checkTierAccessWithOverrides } = await import('../middleware/tier-access');
        const access = await checkTierAccessWithOverrides(tenantId, 'order_tracking');
        if (access.hasAccess) {
          trackingUrl = generateTrackingUrl(carrier, trackingNumber);
        }
      } catch (err) {
        // If capability check fails, still allow manual tracking without auto URL
        console.warn('[Tenant Orders] Order tracking capability check failed, skipping auto URL:', err);
      }

      if (existingShipment) {
        // Update existing shipment
        const updatedShipment = await prisma.shipments.update({
          where: { id: existingShipment.id },
          data: {
            tracking_number: trackingNumber,
            ...(carrier && { carrier }),
            ...(trackingUrl && { tracking_url: trackingUrl }),
            ...(fulfillmentStatus === 'fulfilled' && { shipment_status: 'in_transit', shipped_at: new Date() }),
          }
        });
        shipmentTrackingNumber = updatedShipment.tracking_number;
      } else if (trackingNumber) {
        // Create new shipment record with address from order
        const newShipment = await prisma.shipments.create({
          data: {
            id: `ship_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
            order_id: orderId,
            tenant_id: tenantId,
            tracking_number: trackingNumber,
            carrier: carrier,
            tracking_url: trackingUrl,
            shipment_status: fulfillmentStatus === 'fulfilled' ? 'in_transit' : 'pending',
            ...(fulfillmentStatus === 'fulfilled' && { shipped_at: new Date() }),
            address_line1: existingOrder.shipping_address_line1 || 'N/A',
            address_line2: existingOrder.shipping_address_line2,
            city: existingOrder.shipping_city || 'N/A',
            state: existingOrder.shipping_state || 'N/A',
            postal_code: existingOrder.shipping_postal_code || '00000',
            country: existingOrder.shipping_country || 'US',
            created_at: new Date(),
            updated_at: new Date()
          }
        });
        shipmentTrackingNumber = newShipment.tracking_number;
      }

      // Send order shipped notification for shipping orders with tracking (gated by order_tracking capability)
      const fulfillmentMethod = (existingOrder.metadata as any)?.fulfillment_method;
      if (trackingNumber && carrier && fulfillmentMethod === 'shipping' && trackingUrl) {
        try {
          const { getOrderNotificationService } = await import('../services/OrderNotificationService');
          getOrderNotificationService().notifyOrderShipped({
            tenantId: tenantId,
            orderId: orderId,
            orderNumber: existingOrder.order_number,
            customerEmail: existingOrder.customer_email,
            customerName: existingOrder.customer_name || undefined,
            amount: existingOrder.total_cents,
            trackingNumber: trackingNumber,
            carrier: carrier,
            trackingUrl: trackingUrl || undefined,
          }).catch(err => console.error('[Tenant Orders] Failed to send shipped notification:', err));
        } catch (err) {
          console.warn('[Tenant Orders] Failed to send shipped notification:', err);
        }
      }
    }

    res.json({
      success: true,
      data: {
        orderId: updatedOrder.id,
        fulfillmentStatus: updatedOrder.fulfillment_status,
        trackingNumber: shipmentTrackingNumber
      }
    });
  } catch (error) {
    logger.error('Error updating order fulfillment:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({
      success: false,
      error: 'internal_error',
      message: 'Failed to update order fulfillment'
    });
  }
});

// PUT /api/tenants/:tenantId/orders/:orderId/archive - Archive an order
router.put('/tenants/:tenantId/orders/:orderId/archive', authenticateToken, checkTenantAccess, async (req, res) => {
  try {
    const { tenantId, orderId } = req.params;
    const { archived } = req.body;

    // Verify order exists and belongs to tenant
    const order = await prisma.orders.findFirst({
      where: {
        id: orderId,
        tenant_id: tenantId
      }
    });

    if (!order) {
      return res.status(404).json({
        success: false,
        error: 'not_found',
        message: 'Order not found'
      });
    }

    // Only allow archiving fulfilled or cancelled orders
    if (order.fulfillment_status !== 'fulfilled' && order.fulfillment_status !== 'cancelled') {
      return res.status(400).json({
        success: false,
        error: 'invalid_status',
        message: 'Only fulfilled or cancelled orders can be archived'
      });
    }

    // Update order metadata to mark as archived
    const metadata = (order.metadata as any) || {};
    metadata.archived = archived === true;

    const updatedOrder = await prisma.orders.update({
      where: { id: orderId },
      data: {
        metadata: metadata,
        updated_at: new Date()
      }
    });

    res.json({
      success: true,
      data: {
        orderId: updatedOrder.id,
        archived: metadata.archived
      }
    });
  } catch (error) {
    logger.error('Error archiving order:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({
      success: false,
      error: 'internal_error',
      message: 'Failed to archive order'
    });
  }
});

// GET /api/tenants/:tenantId/orders/:orderId/service-bookings - Get service bookings for an order
router.get('/tenants/:tenantId/orders/:orderId/service-bookings', authenticateToken, checkTenantAccess, async (req, res) => {
  try {
    const { tenantId, orderId } = req.params;

    const order = await prisma.orders.findFirst({
      where: { id: orderId, tenant_id: tenantId },
      select: { id: true },
    });

    if (!order) {
      return res.status(404).json({ success: false, error: 'not_found', message: 'Order not found' });
    }

    const { serviceFulfillmentService } = await import('../services/ServiceFulfillmentService');
    const bookings = await serviceFulfillmentService.getOrderBookings(orderId);

    res.json({ success: true, data: bookings });
  } catch (error) {
    logger.error('Error fetching service bookings:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ success: false, error: 'internal_error', message: 'Failed to fetch service bookings' });
  }
});

// PUT /api/tenants/:tenantId/orders/:orderId/service-bookings/:bookingId - Update a service booking
router.put('/tenants/:tenantId/orders/:orderId/service-bookings/:bookingId', authenticateToken, checkTenantAccess, async (req, res) => {
  try {
    const { tenantId, orderId, bookingId } = req.params;
    const { scheduledDate, scheduledTime, durationMinutes, providerId, providerName, serviceLocation, status, notes } = req.body;

    const booking = await prisma.service_bookings.findFirst({
      where: { id: bookingId, order_id: orderId, tenant_id: tenantId },
    });

    if (!booking) {
      return res.status(404).json({ success: false, error: 'not_found', message: 'Service booking not found' });
    }

    const validStatuses = ['pending', 'confirmed', 'in_progress', 'completed', 'cancelled'];
    if (status && !validStatuses.includes(status)) {
      return res.status(400).json({ success: false, error: 'invalid_status', message: 'Invalid service booking status' });
    }

    const { serviceFulfillmentService } = await import('../services/ServiceFulfillmentService');
    const updated = await serviceFulfillmentService.updateBooking(bookingId, {
      scheduledDate: scheduledDate ? new Date(scheduledDate) : undefined,
      scheduledTime,
      durationMinutes,
      providerId,
      providerName,
      serviceLocation,
      status,
      notes,
    });

    // Send notification on status changes
    if (status && status !== booking.status) {
      try {
        const { getOrderNotificationService } = await import('../services/OrderNotificationService');
        const order = await prisma.orders.findUnique({
          where: { id: orderId },
          select: { order_number: true, customer_email: true, customer_name: true, total_cents: true },
        });
        if (order) {
          if (status === 'completed') {
            await getOrderNotificationService().notifyServiceCompleted({
              tenantId,
              orderId,
              orderNumber: order.order_number,
              customerEmail: order.customer_email,
              customerName: order.customer_name || undefined,
              amount: order.total_cents,
            });
          }
        }
      } catch (notifError) {
        logger.error('[Tenant Orders] Failed to send service notification:', undefined, { error: { name: (notifError as any)?.name || 'Error', message: (notifError as any)?.message || String(notifError), stack: (notifError as any)?.stack } });
      }
    }

    res.json({ success: true, data: updated });
  } catch (error) {
    logger.error('Error updating service booking:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ success: false, error: 'internal_error', message: 'Failed to update service booking' });
  }
});

// POST /api/tenants/:tenantId/orders/:orderId/service-bookings/:bookingId/assign-provider - Assign provider
router.post('/tenants/:tenantId/orders/:orderId/service-bookings/:bookingId/assign-provider', authenticateToken, checkTenantAccess, async (req, res) => {
  try {
    const { tenantId, orderId, bookingId } = req.params;
    const { providerId, providerName } = req.body;

    if (!providerId || !providerName) {
      return res.status(400).json({ success: false, error: 'missing_fields', message: 'providerId and providerName are required' });
    }

    const booking = await prisma.service_bookings.findFirst({
      where: { id: bookingId, order_id: orderId, tenant_id: tenantId },
    });

    if (!booking) {
      return res.status(404).json({ success: false, error: 'not_found', message: 'Service booking not found' });
    }

    const { serviceFulfillmentService } = await import('../services/ServiceFulfillmentService');
    const updated = await serviceFulfillmentService.assignProvider(bookingId, providerId, providerName);

    res.json({ success: true, data: updated });
  } catch (error) {
    logger.error('Error assigning provider:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ success: false, error: 'internal_error', message: 'Failed to assign provider' });
  }
});

// ── §2.7b Reservations — the counter queue ────────────────────────────────
// reserve_pickup orders: no payment intent ever existed; staff redeem at the
// counter by reservation_code. Release of reserved_quantity happens on every
// terminal transition (redeem/cancel/expire).

async function releaseReservationStock(orderItems: { inventory_item_id: string | null; quantity: number }[]) {
  for (const it of orderItems) {
    if (!it.inventory_item_id) continue;
    await prisma.$executeRaw`
      UPDATE inventory_items
      SET reserved_quantity = GREATEST(0, reserved_quantity - ${it.quantity}), updated_at = now()
      WHERE id = ${it.inventory_item_id}
    `;
  }
}

// GET /api/tenants/:tenantId/reservations — pending reservation queue + code lookup
router.get('/tenants/:tenantId/reservations', authenticateToken, checkTenantAccess, async (req, res) => {
  try {
    const { tenantId } = req.params;
    const code = typeof req.query.code === 'string' ? req.query.code.trim().toUpperCase() : null;

    const rows = code
      ? await prisma.$queryRaw<any[]>`
          SELECT o.id, o.order_number, o.reservation_code, o.order_status, o.pickup_deadline,
                 o.customer_name, o.customer_email, o.customer_phone, o.total_cents, o.created_at
          FROM orders o
          WHERE o.tenant_id = ${tenantId}
            AND o.checkout_mode = 'reserve_pickup'
            AND o.order_status = 'confirmed'
            AND o.reservation_code = ${code}
          ORDER BY o.pickup_deadline ASC NULLS LAST, o.created_at DESC
        `
      : await prisma.$queryRaw<any[]>`
          SELECT o.id, o.order_number, o.reservation_code, o.order_status, o.pickup_deadline,
                 o.customer_name, o.customer_email, o.customer_phone, o.total_cents, o.created_at
          FROM orders o
          WHERE o.tenant_id = ${tenantId}
            AND o.checkout_mode = 'reserve_pickup'
            AND o.order_status = 'confirmed'
          ORDER BY o.pickup_deadline ASC NULLS LAST, o.created_at DESC
        `;

    const orders = await prisma.orders.findMany({
      where: { id: { in: rows.map((r) => r.id) } },
      include: { order_items: true },
    });
    const byId = new Map(orders.map((o) => [o.id, o]));

    res.json({
      success: true,
      pendingCount: rows.length,
      reservations: rows.map((r) => ({
        id: r.id,
        orderNumber: r.order_number,
        reservationCode: r.reservation_code,
        orderStatus: r.order_status,
        pickupDeadline: r.pickup_deadline,
        customer: { name: r.customer_name, email: r.customer_email, phone: r.customer_phone },
        totalCents: r.total_cents,
        createdAt: r.created_at,
        items: (byId.get(r.id)?.order_items ?? []).map((it) => ({
          sku: it.sku, name: it.name, quantity: it.quantity, unit_price_cents: it.unit_price_cents,
        })),
      })),
    });
  } catch (error) {
    logger.error('Error listing reservations:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ success: false, error: 'internal_error', message: 'Failed to list reservations' });
  }
});

// POST /api/tenants/:tenantId/orders/:orderId/reservation — redeem | cancel
router.post('/tenants/:tenantId/orders/:orderId/reservation', authenticateToken, checkTenantAccess, async (req, res) => {
  try {
    const { tenantId, orderId } = req.params;
    const { action } = req.body as { action?: string };

    if (action !== 'redeem' && action !== 'cancel') {
      return res.status(400).json({ success: false, error: 'invalid_action', message: "action must be 'redeem' or 'cancel'" });
    }

    const order = await prisma.orders.findUnique({
      where: { id: orderId },
      include: { order_items: true, payments: true },
    });
    if (!order || order.tenant_id !== tenantId) {
      return res.status(404).json({ success: false, error: 'order_not_found', message: 'Order not found' });
    }
    if (order.checkout_mode !== 'reserve_pickup') {
      return res.status(400).json({ success: false, error: 'not_a_reservation', message: 'Order is not a pickup reservation' });
    }
    if (order.order_status !== 'confirmed') {
      return res.status(409).json({ success: false, error: 'already_settled', message: `Reservation already in state ${order.order_status}` });
    }

    const now = new Date();
    const codeRows = await prisma.$queryRaw<{ c: string | null }[]>`
      SELECT reservation_code AS c FROM orders WHERE id = ${orderId} LIMIT 1
    `;
    const reservationCode = codeRows[0]?.c ?? '';
    if (action === 'redeem') {
      // Settlement happened physically at the counter — cash, paid in person.
      await prisma.orders.update({
        where: { id: orderId },
        data: {
          order_status: 'delivered',
          payment_status: 'paid',
          fulfillment_status: 'fulfilled',
          paid_at: now,
          fulfilled_at: now,
          updated_at: now,
        },
      });
      await prisma.payments.updateMany({
        where: { order_id: orderId },
        data: { payment_method: 'cash', payment_status: 'paid', updated_at: now },
      });
      await prisma.order_status_history.create({
        data: {
          id: `osh-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          order_id: orderId,
          from_status: 'confirmed',
          to_status: 'delivered',
          reason: `Reservation ${reservationCode} redeemed at counter — paid in person`,
        },
      }).catch(() => {});
    } else {
      await prisma.orders.update({
        where: { id: orderId },
        data: {
          order_status: 'cancelled',
          fulfillment_status: 'cancelled',
          cancelled_at: now,
          updated_at: now,
        },
      });
      await prisma.order_status_history.create({
        data: {
          id: `osh-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          order_id: orderId,
          from_status: 'confirmed',
          to_status: 'cancelled',
          reason: 'Reservation cancelled by merchant',
        },
      }).catch(() => {});
    }

    // Release the reservation claim on every terminal transition. A redeem
    // means the goods physically left — decrement real stock through the
    // shared service (handles variant-level stock), same as a paid order.
    await releaseReservationStock(order.order_items);
    if (action === 'redeem') {
      try {
        const { getStockService } = await import('../services/StockService');
        await getStockService(prisma).decrementStockForOrder(orderId);
      } catch (stockErr) {
        logger.warn('[Reservations] Stock decrement failed on redeem (non-fatal)', undefined, {
          error: { name: (stockErr as any)?.name || 'Error', message: (stockErr as any)?.message || String(stockErr) },
          orderId,
        });
      }
    }

    res.json({ success: true, orderStatus: action === 'redeem' ? 'delivered' : 'cancelled' });
  } catch (error) {
    logger.error('Error processing reservation action:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ success: false, error: 'internal_error', message: 'Failed to process reservation' });
  }
});

export default router;
