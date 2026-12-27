-- Migration 447: Shelf Boost — paid product projection onto public shelf surfaces
--
-- Seeds two new featured_placement_catalog plans on the 'shelf_boost' surface
-- and creates the impressions rollup that tells merchants how often their
-- boosted items were projected (and clicked) on /place*, /place/city/*,
-- /place/category/*, and /directory/products.
--
-- Spec: docs/SHELF_BOOST_SPEC.md

-- ============================================================
-- 1. Catalog plans (admin-tunable; prices follow the surface-tiering model)
-- ============================================================
INSERT INTO featured_placement_catalog (id, plan_key, label, surface, duration_days, price_cents, currency, is_active, sort_order)
VALUES
  ('fpc-shelf-boost-7day',  'shelf_boost_7day',  'Shelf Boost — 7 Days',  'shelf_boost', 7,  2000, 'USD', true, 6),
  ('fpc-shelf-boost-30day', 'shelf_boost_30day', 'Shelf Boost — 30 Days', 'shelf_boost', 30, 6000, 'USD', true, 7)
ON CONFLICT (plan_key) DO NOTHING;

-- ============================================================
-- 2. featured_placement_impressions — daily rollup per purchase per surface key
-- ============================================================
CREATE TABLE IF NOT EXISTS featured_placement_impressions (
  id             VARCHAR(255) PRIMARY KEY,
  purchase_id    VARCHAR(255) NOT NULL REFERENCES featured_placement_purchases(id) ON DELETE CASCADE,
  tenant_id      VARCHAR(255) NOT NULL,
  surface_key    VARCHAR(80)  NOT NULL,  -- e.g. 'place', 'place_city:detroit-mi', 'place_category:smoke-shop', 'directory_products'
  date           DATE         NOT NULL,
  impressions    INT          NOT NULL DEFAULT 0,
  clicks         INT          NOT NULL DEFAULT 0,
  created_at     TIMESTAMPTZ  DEFAULT NOW(),
  updated_at     TIMESTAMPTZ  DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_fpi_unique_day
  ON featured_placement_impressions (purchase_id, surface_key, date);
CREATE INDEX IF NOT EXISTS idx_fpi_tenant_date
  ON featured_placement_impressions (tenant_id, date DESC);
CREATE INDEX IF NOT EXISTS idx_fpi_purchase
  ON featured_placement_impressions (purchase_id);

-- updated_at trigger
CREATE OR REPLACE FUNCTION trigger_set_updated_at_fpi()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DO $$ BEGIN
  CREATE TRIGGER set_updated_at_fpi
    BEFORE UPDATE ON featured_placement_impressions
    FOR EACH ROW
    EXECUTE FUNCTION trigger_set_updated_at_fpi();
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
