/**
 * §2.7a reservation confirmation — shared by every checkout charge entry
 * point (stripe/square/paypal/payments). A reserve_pickup order never
 * reaches a processor: the "charge" is the shopper's confirm, moving the
 * order draft→confirmed into the merchant's counter queue.
 */

import { prisma } from '../prisma';
import { Prisma } from '@prisma/client';

export interface ReservationConfirmResult {
  success: true;
  reservation: true;
  order: {
    id: string;
    order_number: string;
    order_status: string;
    checkout_mode: string | null;
    reservation_code: string | null;
    pickup_deadline: Date | null;
  };
}

/**
 * If the order is a reserve_pickup order, confirm it (draft→confirmed,
 * once) and return the reservation payload. Returns null for non-reservation
 * orders so callers fall through to their normal gateway path.
 */
export async function confirmReservationOrder(
  order: { id: string; checkout_mode: string | null; order_status: string },
): Promise<ReservationConfirmResult | null> {
  if (order.checkout_mode !== 'reserve_pickup') return null;

  const codeRows = await prisma.$queryRaw<{ c: string | null }[]>`
    SELECT reservation_code AS c FROM orders WHERE id = ${order.id} LIMIT 1
  `;

  const data: Prisma.ordersUpdateInput = { updated_at: new Date() };
  if (order.order_status === 'draft') {
    data.order_status = 'confirmed';
    data.payment_status = 'pending'; // unpaid until redeemed at the counter
    data.confirmed_at = new Date();
  }
  const updated = await prisma.orders.update({ where: { id: order.id }, data });

  if (order.order_status === 'draft') {
    await prisma.order_status_history.create({
      data: {
        id: `osh-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        order_id: order.id,
        from_status: 'draft',
        to_status: 'confirmed',
        reason: 'Reservation confirmed — pay at the counter',
      },
    }).catch(() => {});
  }

  return {
    success: true,
    reservation: true,
    order: {
      id: updated.id,
      order_number: updated.order_number,
      order_status: updated.order_status,
      checkout_mode: updated.checkout_mode,
      reservation_code: codeRows[0]?.c ?? null,
      pickup_deadline: updated.pickup_deadline,
    },
  };
}
