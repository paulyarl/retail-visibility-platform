/**
 * Reservation Expiry Job (§2.7b)
 *
 * reserve_pickup orders carry a pickup_deadline (tenant reservation_ttl_hours,
 * default 72h). Expired reservations are cancelled, their reserved_quantity
 * claim is released back to stock, and the customer is pinged via
 * fulfillment_notifications so they aren't ghosted.
 *
 * Runs every 15 minutes.
 */

import { prisma } from '../prisma';
import { logger } from '../logger';
import { scheduleJob } from './registry';

const JOB_NAME = 'reservation-expiry';
const CHECK_INTERVAL_MS = 15 * 60 * 1000;
let firstRun = true;

async function runExpiryCheck(): Promise<void> {
  // Draft + confirmed reservations both hold a reserved_quantity claim —
  // either can expire. delivered/cancelled rows are terminal.
  const expired = await prisma.$queryRaw<{ id: string; tenant_id: string; reservation_code: string | null }[]>`
    SELECT id, tenant_id, reservation_code
    FROM orders
    WHERE checkout_mode = 'reserve_pickup'
      AND order_status IN ('draft', 'confirmed')
      AND pickup_deadline IS NOT NULL
      AND pickup_deadline < now()
  `;
  if (expired.length === 0) return;

  console.log(`[reservation-expiry] ${expired.length} expired reservation(s)`);

  for (const order of expired) {
    try {
      const items = await prisma.order_items.findMany({
        where: { order_id: order.id },
        select: { inventory_item_id: true, quantity: true },
      });

      await prisma.orders.update({
        where: { id: order.id },
        data: {
          order_status: 'cancelled',
          fulfillment_status: 'cancelled',
          cancelled_at: new Date(),
          internal_notes: 'reservation expired — pickup deadline passed',
          updated_at: new Date(),
        },
      });

      for (const it of items) {
        if (!it.inventory_item_id) continue;
        await prisma.$executeRaw`
          UPDATE inventory_items
          SET reserved_quantity = GREATEST(0, reserved_quantity - ${it.quantity}), updated_at = now()
          WHERE id = ${it.inventory_item_id}
        `;
      }

      await prisma.order_status_history.create({
        data: {
          id: `osh-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          order_id: order.id,
          from_status: 'confirmed',
          to_status: 'cancelled',
          reason: `Reservation ${order.reservation_code ?? ''} expired`,
        },
      }).catch(() => {});

      // Customer ping via the existing fulfillment-notification channel —
      // same machinery that fires pickup-ready notices (§2.7b: the customer
      // must not be ghosted on expiry).
      try {
        const fn = await prisma.orders.findUnique({
          where: { id: order.id },
          select: { customer_id: true, customer_email: true, customer_name: true },
        });
        await prisma.fulfillment_notifications.create({
          data: {
            id: `fn-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            tenant_id: order.tenant_id,
            order_id: order.id,
            customer_id: fn?.customer_id ?? `guest-${order.id}`,
            notification_type: 'reservation_expired',
            channel: 'email',
            status: 'pending',
            content: `Your pickup reservation ${order.reservation_code ?? ''} has expired — the items were released back to stock.`,
            metadata: { reservation_code: order.reservation_code, reason: 'expired' },
          },
        });
      } catch (fnErr) {
        logger.warn('[reservation-expiry] notification row failed (non-fatal)', undefined, {
          error: { name: (fnErr as any)?.name || 'Error', message: (fnErr as any)?.message || String(fnErr) },
          orderId: order.id,
        });
      }
    } catch (err) {
      logger.error(`[reservation-expiry] failed on order ${order.id}`, undefined, {
        error: { name: (err as any)?.name || 'Error', message: (err as any)?.message || String(err), stack: (err as any)?.stack },
      });
    }
  }
}

export function startReservationExpiryJob(): void {
  scheduleJob({
    name: JOB_NAME,
    description: 'Expires pickup reservations past their TTL; releases reserved stock and notifies the customer',
    scheduleLabel: 'every 15 minutes',
    computeNextDelay: () => (firstRun ? ((firstRun = false), 10_000) : CHECK_INTERVAL_MS),
    handler: async () => runExpiryCheck(),
  });
}
