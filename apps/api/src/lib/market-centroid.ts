import { getDirectPool } from '../utils/db-pool';
import { geocodeAddressText } from './geocode-listing';
import { logger } from '../logger';

export interface MarketCentroid {
  lat: number;
  lng: number;
}

/**
 * Normalized lookup key — 'city|state', lowercase + collapsed whitespace.
 * The same normalization is used at read and write.
 */
function marketKey(city: string, state?: string | null): string {
  const c = city.trim().toLowerCase().replace(/\s+/g, ' ');
  const s = (state ?? '').trim().toLowerCase();
  return `${c}|${s}`;
}

// Junk-city searches shouldn't re-hit the geocoder every request — remember
// misses briefly in-process (a persisted row would just be tombstone noise).
const MISS_TTL_MS = 5 * 60 * 1000;
const missCache = new Map<string, number>();

/**
 * Resolve a market (city, state) to a centroid for the radius arm of the
 * directory search's market union. Cache-first: directory_market_centroids
 * is the durable store, a geocoder call fills it once per market. Fail-soft
 * — every error path returns null so the caller falls back to the exact
 * city match.
 */
export async function resolveMarketCentroid(
  city: string,
  state?: string | null,
): Promise<MarketCentroid | null> {
  const key = marketKey(city, state);
  try {
    const pool = getDirectPool();
    const cached = await pool.query(
      `SELECT latitude, longitude FROM directory_market_centroids WHERE market_key = $1`,
      [key],
    );
    const row = cached.rows?.[0];
    if (row) {
      return { lat: Number(row.latitude), lng: Number(row.longitude) };
    }

    const miss = missCache.get(key);
    if (miss && Date.now() - miss < MISS_TTL_MS) return null;

    const loc = await geocodeAddressText(
      [city.trim(), state?.trim(), 'USA'].filter(Boolean).join(', '),
    );
    if (!loc) {
      missCache.set(key, Date.now());
      return null;
    }

    // source='manual' rows are operator corrections — never overwrite.
    await pool.query(
      `INSERT INTO directory_market_centroids (market_key, city, state, latitude, longitude, source)
       VALUES ($1, $2, $3, $4, $5, 'geocode')
       ON CONFLICT (market_key) DO UPDATE
         SET latitude = EXCLUDED.latitude,
             longitude = EXCLUDED.longitude,
             updated_at = now()
       WHERE directory_market_centroids.source = 'geocode'`,
      [key, city.trim(), state?.trim() || null, loc.lat, loc.lng],
    );
    return { lat: loc.lat, lng: loc.lng };
  } catch (err: any) {
    logger.warn('resolveMarketCentroid failed', undefined, {
      city,
      state,
      error: { name: err?.name || 'Error', message: err?.message || String(err) },
    });
    return null;
  }
}
