'use client';

import { Loader2, Star } from 'lucide-react';

interface FavoriteStarProps {
  active: boolean;
  busy?: boolean;
  onToggle: () => void;
  /** Accessible label / tooltip — describe the entity ("Favorite this seed"). */
  title?: string;
  className?: string;
}

/**
 * Small star toggle for the shared operator-favorites list (migration 435).
 * Presentational only — state comes from useMktFavorites. Click is swallowed
 * (preventDefault + stopPropagation) so it is safe inside linked table rows
 * and cards.
 */
export default function FavoriteStar({ active, busy, onToggle, title, className }: FavoriteStarProps) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onToggle();
      }}
      disabled={busy}
      title={title ?? (active ? 'Remove from favorites' : 'Add to favorites')}
      aria-label={title ?? (active ? 'Remove from favorites' : 'Add to favorites')}
      className={`inline-flex items-center justify-center p-0.5 rounded transition-colors disabled:opacity-50 ${
        active
          ? 'text-amber-400 hover:text-amber-500'
          : 'text-gray-300 hover:text-amber-400 dark:text-neutral-600 dark:hover:text-amber-400'
      } ${className ?? ''}`}
    >
      {busy ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
      ) : (
        <Star className={`w-3.5 h-3.5 ${active ? 'fill-amber-400' : ''}`} />
      )}
    </button>
  );
}
