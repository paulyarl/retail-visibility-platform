-- Regulated-category surface policy gating (docs/REGULATED_SURFACE_POLICY_GATING_SPEC.md)
-- Phase 4 (§2.7a/§2.7b): reservation-order stock claims. orders.reservation_code
-- and tenant_commerce_settings.reservation_ttl_hours shipped in migration 437;
-- 'reserve_pickup' is a checkout_mode VALUE on the existing varchar column,
-- not a schema change.

ALTER TABLE inventory_items
  ADD COLUMN IF NOT EXISTS reserved_quantity int NOT NULL DEFAULT 0;

-- Counter lookup by reservation_code (KLZ-7F3)
CREATE INDEX IF NOT EXISTS idx_orders_reservation_code
  ON orders (reservation_code);
