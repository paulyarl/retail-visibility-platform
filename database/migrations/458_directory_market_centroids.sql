-- 458_directory_market_centroids.sql
-- Market centroids for the market-union directory search.
--
-- ?city= on /api/directory/mv/search used to be municipality-exact —
-- 'Lansing' could never see 'East Lansing', even though a shopper means the
-- metro. The search now resolves the queried (city, state) to a centroid
-- and ORs a radius arm onto the exact match, so a market query reaches
-- neighboring municipalities the way a shopper means it.
--
-- Rows are filled lazily by lib/market-centroid.resolveMarketCentroid:
-- the first search for a market geocodes it, then the row persists so
-- repeat searches don't re-hit the geocoder. source='manual' marks an
-- operator correction — the geocode upsert never overwrites it.
--
-- After running: cd apps/api && doppler run --config local -- npx prisma db pull && npx prisma generate

CREATE TABLE IF NOT EXISTS directory_market_centroids (
  market_key  VARCHAR(200) PRIMARY KEY,          -- 'city|state' normalized lowercase
  city        VARCHAR(120) NOT NULL,
  state       VARCHAR(60),
  latitude    DOUBLE PRECISION NOT NULL,
  longitude   DOUBLE PRECISION NOT NULL,
  source      VARCHAR(30) NOT NULL DEFAULT 'geocode',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
