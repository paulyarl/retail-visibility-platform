/**
 * SKU capacity helper — remaining product slots for a tenant under its tier.
 *
 * Used by bulk ingress paths (POS syncs, CSV/NRS import, supplier import,
 * catalog adoption, clone) to enforce the tier ceiling with "import to cap,
 * skip the rest" semantics. Mirrors the middleware checks in
 * `middleware/sku-limits.ts` and the inline check in `inline-items-crud.ts`,
 * but returns capacity once so callers can decrement per created row instead
 * of querying per item.
 *
 * `posIngress: true` resolves `pos_ingress_max_skus` (migration 380; NULL
 * inherits `max_skus`), matching the directional-pipe model. Everything else
 * uses the catalog cap `max_skus` via `TierService.getTierSKULimit`, which
 * proxies trial tiers to their base tier.
 */

import { prisma } from '../prisma';
import { getTierPosIngressLimit, getTierSKULimit } from '../services/TierService';
import { getSKULimit } from './tier-limits';
import { logger } from '../logger';

export interface SkuCapacity {
  /** Effective ceiling for this tenant (never Infinity today — DB default 500). */
  limit: number;
  /** Non-trashed? No — matches middleware: all inventory_items rows. */
  current: number;
  remaining: number;
}

export async function getSkuCapacity(
  tenantId: string,
  opts: { posIngress?: boolean } = {},
): Promise<SkuCapacity | null> {
  const tenant = await prisma.tenants.findUnique({
    where: { id: tenantId },
    select: {
      subscription_tier: true,
      _count: { select: { inventory_items: true } },
    },
  });
  if (!tenant) return null;

  const tier = tenant.subscription_tier;
  let limit: number;
  try {
    limit = tier
      ? opts.posIngress
        ? await getTierPosIngressLimit(tier)
        : await getTierSKULimit(tier)
      : getSKULimit(null);
  } catch (err) {
    logger.warn('[sku-capacity] TierService limit lookup failed, falling back to static map:', undefined, {
      error: { name: (err as any)?.name || 'Error', message: (err as any)?.message || String(err) },
    });
    limit = getSKULimit(tier);
  }

  const current = tenant._count.inventory_items;
  return { limit, current, remaining: Math.max(0, limit - current) };
}
