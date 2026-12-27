'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Zap, ArrowRight } from 'lucide-react';
import { FeaturedPlacementPurchaseService } from '@/services/FeaturedPlacementPurchaseService';
import { itemsService } from '@/services/ItemsService';

interface ShelfBoostCardProps {
  tenantId: string;
}

/**
 * Dashboard discovery surface for Shelf Boost (docs/SHELF_BOOST_SPEC.md).
 * Tenants with no active boost get the nudge; boosted tenants get status —
 * active count + soonest expiry + a path to renew.
 */
export default function ShelfBoostCard({ tenantId }: ShelfBoostCardProps) {
  const [loaded, setLoaded] = useState(false);
  const [itemCount, setItemCount] = useState(0);
  const [activeBoosts, setActiveBoosts] = useState(0);
  const [soonestExpiry, setSoonestExpiry] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [purchases, itemsData] = await Promise.all([
          FeaturedPlacementPurchaseService.listPurchases(tenantId),
          itemsService.getItems(tenantId, { page: 1, pageSize: 1, search: '' }),
        ]);
        if (cancelled) return;
        const boosts = purchases.filter(
          (p) => p.surface === 'shelf_boost' && p.status === 'active',
        );
        setActiveBoosts(boosts.length);
        const expiries = boosts
          .map((p) => p.expiresAt)
          .filter((e): e is string => !!e)
          .sort();
        setSoonestExpiry(expiries[0] ?? null);
        setItemCount((itemsData as any)?.total ?? (itemsData as any)?.items?.length ?? 0);
      } catch {
        // Card renders nothing on failure — dashboard must not break for a nudge.
      } finally {
        if (!cancelled) setLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tenantId]);

  if (!loaded) return null;

  const daysLeft = soonestExpiry
    ? Math.max(0, Math.ceil((new Date(soonestExpiry).getTime() - Date.now()) / 86400000))
    : null;

  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-5 shadow-sm">
      <div className="flex items-center gap-2 mb-1">
        <span className="p-1.5 rounded-lg bg-violet-50 text-violet-600">
          <Zap className="w-4 h-4" />
        </span>
        <h3 className="font-semibold text-gray-900">Shelf Boost</h3>
      </div>
      {activeBoosts > 0 ? (
        <>
          <p className="text-xs text-gray-500 mb-3">
            {activeBoosts} {activeBoosts === 1 ? 'item' : 'items'} boosted on the public shelves
            {daysLeft !== null ? ` — ${daysLeft} day${daysLeft === 1 ? '' : 's'} left` : ''}
          </p>
          <Link
            href={`/t/${tenantId}/settings/featured-store`}
            className="inline-flex items-center gap-1 text-xs font-semibold text-violet-700 hover:text-violet-800"
          >
            Manage placements <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </>
      ) : itemCount > 0 ? (
        <>
          <p className="text-xs text-gray-500 mb-3">
            Your items are on the shelves — boost one to the front for shoppers to see first.
          </p>
          <Link
            href={`/t/${tenantId}/settings/featured-store`}
            className="inline-flex items-center gap-1 text-xs font-semibold text-violet-700 hover:text-violet-800"
          >
            Boost an item <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </>
      ) : (
        <>
          <p className="text-xs text-gray-500 mb-3">
            Add your first product, then boost it onto the public shelves shoppers browse.
          </p>
          <Link
            href={`/t/${tenantId}/items`}
            className="inline-flex items-center gap-1 text-xs font-semibold text-violet-700 hover:text-violet-800"
          >
            Add a product <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </>
      )}
    </div>
  );
}
