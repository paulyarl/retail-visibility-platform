'use client';

import { useCallback, useEffect, useState } from 'react';
import marketingOpsService, {
  FavoriteEntityType,
  MktFavorite,
} from '@/services/MarketingOpsService';

const keyFor = (entityType: FavoriteEntityType, entityId: string) => `${entityType}:${entityId}`;

/**
 * Shared operator-favorites state (migration 435). Fetches the full
 * favorites list once per consumer page and answers membership + toggle
 * for any seed/business-campaign row. The list is shared across operators
 * — toggle writes are server-side, with optimistic local updates.
 */
export function useMktFavorites() {
  const [favorites, setFavorites] = useState<MktFavorite[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busyKeys, setBusyKeys] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const items = await marketingOpsService.listFavorites();
      setFavorites(items);
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Failed to load favorites');
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const isFavorite = useCallback(
    (entityType: FavoriteEntityType, entityId?: string | null) =>
      !!entityId && favorites.some((f) => f.entity_type === entityType && f.entity_id === entityId),
    [favorites],
  );

  const isBusy = useCallback(
    (entityType: FavoriteEntityType, entityId: string) => busyKeys.has(keyFor(entityType, entityId)),
    [busyKeys],
  );

  const toggle = useCallback(
    async (entityType: FavoriteEntityType, entityId: string) => {
      const key = keyFor(entityType, entityId);
      setBusyKeys((prev) => new Set(prev).add(key));
      setError(null);
      try {
        if (isFavorite(entityType, entityId)) {
          await marketingOpsService.removeFavorite(entityType, entityId);
          setFavorites((prev) => prev.filter((f) => !(f.entity_type === entityType && f.entity_id === entityId)));
        } else {
          const fav = await marketingOpsService.addFavorite(entityType, entityId);
          setFavorites((prev) => [fav, ...prev.filter((f) => !(f.entity_type === entityType && f.entity_id === entityId))]);
        }
      } catch (err: any) {
        setError(err?.message || 'Failed to update favorite');
      } finally {
        setBusyKeys((prev) => {
          const next = new Set(prev);
          next.delete(key);
          return next;
        });
      }
    },
    [isFavorite],
  );

  return { favorites, loaded, isFavorite, isBusy, toggle, refresh, error };
}
